import { randomUUID } from 'node:crypto';
import { execute, queryOne } from '../config/database';
import { razorpay } from './razorpay';

let schema: Promise<unknown> | undefined;
export function ensureRecurringBilling() {
  return schema ??= execute(`
    CREATE TABLE IF NOT EXISTS recurring_subscriptions (
      id uuid PRIMARY KEY,
      organization_id text NOT NULL,
      user_id text NOT NULL,
      plan_id text NOT NULL,
      provider_plan_id text NOT NULL,
      amount_paise integer NOT NULL,
      provider_id text UNIQUE,
      checkout_url text,
      status text NOT NULL DEFAULT 'creating',
      paid_until timestamptz,
      status_event_at bigint NOT NULL DEFAULT 0,
      cancel_requested boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS recurring_one_open_subscription
      ON recurring_subscriptions(organization_id, user_id)
      WHERE status NOT IN ('cancelled', 'completed', 'expired', 'rejected');
  `).catch(error => { schema = undefined; throw error; });
}

export function recurringPlan(slug: string) {
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET || !process.env.RAZORPAY_WEBHOOK_SECRET) return null;
  let mappings;
  try { mappings = JSON.parse(process.env.RAZORPAY_RECURRING_PLANS || '{}'); }
  catch { return null; }
  const entry = mappings && Object.prototype.hasOwnProperty.call(mappings, slug) ? mappings[slug] : null;
  return entry && /^plan_[A-Za-z0-9]+$/.test(entry.id) &&
    Number.isInteger(entry.cycles) && entry.cycles > 1 && entry.cycles <= 120
    ? { id: entry.id as string, cycles: entry.cycles as number } : null;
}

export async function createRecurringCheckout(organizationId: string, userId: string, planId: string, price: string, plan: { id: string; cycles: number }) {
  await ensureRecurringBilling();
  const normalizedPrice = price.replace(/[₹,\s]/g, '');
  const amount = /^\d+(?:\.\d{1,2})?$/.test(normalizedPrice) ? Math.round(Number(normalizedPrice) * 100) : 0;
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 2_147_483_647) throw new Error('Invalid recurring plan price.');
  const providerPlan = await razorpay.plans.fetch(plan.id);
  if (providerPlan.item.currency !== 'INR' || Number(providerPlan.item.amount) !== amount) {
    throw new Error('Recurring plan price does not match Razorpay.');
  }
  const intent = await queryOne(`INSERT INTO recurring_subscriptions (id, organization_id, user_id, plan_id, provider_plan_id, amount_paise)
    VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING RETURNING id`, [randomUUID(), organizationId, userId, planId, plan.id, amount]);
  if (!intent) {
    const existing = await queryOne(`SELECT plan_id, status, checkout_url FROM recurring_subscriptions
      WHERE organization_id = $1 AND user_id = $2 AND status NOT IN ('cancelled', 'completed', 'expired', 'rejected')`,
    [organizationId, userId]);
    return existing?.plan_id === planId && ['created', 'authenticated'].includes(existing.status)
      ? existing.checkout_url as string | null : null;
  }
  try {
    const subscription = await razorpay.subscriptions.create({
      plan_id: plan.id, total_count: plan.cycles, customer_notify: true,
      notes: { ng_lms_checkout: intent.id },
    });
    const url = new URL(subscription.short_url);
    if (url.protocol !== 'https:' || !['rzp.io', 'rzp.in', 'razorpay.com', 'checkout.razorpay.com'].includes(url.hostname)) {
      throw new Error('Unexpected hosted checkout URL');
    }
    await execute(`UPDATE recurring_subscriptions SET provider_id = $1, checkout_url = $2,
      status = CASE WHEN status = 'creating' THEN 'created' ELSE status END
      WHERE id = $3 AND (provider_id IS NULL OR provider_id = $1)`, [subscription.id, url.href, intent.id]);
    return url.href;
  } catch (error) {
    // An ambiguous provider response can represent a created subscription. Keep the intent until reconciled.
    const status = (error as { statusCode?: number }).statusCode;
    if (status === 400 || status === 401 || status === 403) {
      await execute("UPDATE recurring_subscriptions SET status = 'rejected' WHERE id = $1 AND provider_id IS NULL", [intent.id]);
    }
    throw error;
  }
}

export async function applyRecurringEvent(body: any) {
  const sub = body?.payload?.subscription?.entity;
  const reference = sub?.notes?.ng_lms_checkout;
  const eventAt = body?.created_at;
  if (typeof sub?.id !== 'string' || typeof sub.plan_id !== 'string' ||
      !Number.isSafeInteger(eventAt) || eventAt <= 0 || typeof sub.status !== 'string') return false;
  const referenceId = typeof reference === 'string' && /^[a-f0-9-]{36}$/i.test(reference) ? reference : null;
  const payment = body?.payload?.payment?.entity;
  const paidUntil = body.event === 'subscription.charged' && payment?.status === 'captured' && payment.currency === 'INR' &&
    Number.isSafeInteger(sub.current_end) && sub.current_end > eventAt && sub.current_end < 10_000_000_000
    ? new Date(sub.current_end * 1000) : null;
  await ensureRecurringBilling();
  const updated = await execute(`UPDATE recurring_subscriptions SET
    provider_id = $1,
    status = CASE WHEN ($2 > status_event_at OR ($2 = status_event_at AND $3 IN ('cancelled', 'completed', 'expired')))
      AND status NOT IN ('cancelled', 'completed', 'expired') THEN $3 ELSE status END,
    status_event_at = GREATEST(status_event_at, $2),
    paid_until = CASE WHEN amount_paise = $7 THEN GREATEST(paid_until, $4::timestamptz) ELSE paid_until END
    WHERE provider_plan_id = $5 AND (provider_id = $1 OR (provider_id IS NULL AND id::text = $6))`,
  [sub.id, eventAt, sub.status, paidUntil, sub.plan_id, referenceId,
    Number.isInteger(payment?.amount) && payment.amount > 0 && payment.amount <= 2_147_483_647 ? payment.amount : null]);
  return (updated.rowCount ?? 0) > 0;
}
