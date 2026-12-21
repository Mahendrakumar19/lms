import crypto from 'crypto';
import { lmsDB } from '../dbPostgres';
import { dispatchOrgWebhook } from '../routes/integrations';

/** Constant-time comparison of a hex HMAC-SHA256 signature. An empty secret never verifies. */
export function verifyHmacSignature(payload: Buffer | string, signature: unknown, secret: string | undefined): boolean {
  if (!secret || typeof signature !== 'string' || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest();
  return crypto.timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

export interface WebhookResult {
  processed: boolean;
  reason?: string;
}

/**
 * Applies a webhook event whose signature has ALREADY been verified.
 * The payment, its owner and its organization are resolved from our own row for the Razorpay order;
 * nothing in the event (notes included) can choose them.
 */
export async function processVerifiedWebhookEvent(event: any): Promise<WebhookResult> {
  const type = event?.event;
  if (type !== 'payment.captured' && type !== 'order.paid' && type !== 'payment.failed' && type !== 'refund.processed') {
    return { processed: false, reason: 'EVENT_IGNORED' };
  }

  const payment = event?.payload?.payment?.entity;
  if (typeof payment?.id !== 'string' || typeof payment?.order_id !== 'string') {
    return { processed: false, reason: 'MALFORMED_EVENT' };
  }

  if (type === 'refund.processed') {
    const refund = event?.payload?.refund?.entity;
    if (refund?.status !== 'processed' || refund.payment_id !== payment.id || refund.currency !== payment.currency ||
        !Number.isSafeInteger(payment.amount) || !Number.isSafeInteger(payment.amount_refunded) ||
        payment.amount_refunded <= 0 || payment.amount_refunded > payment.amount) {
      return { processed: false, reason: 'MALFORMED_EVENT' };
    }
    const updated = await lmsDB.applyPaymentRefund(payment.order_id, payment.id, payment.amount, payment.currency, payment.amount_refunded === payment.amount);
    return updated ? { processed: true } : { processed: false, reason: 'PAYMENT_NOT_FOUND_OR_NOT_CAPTURED' };
  }

  if (type === 'payment.failed') {
    const updated = await lmsDB.markPaymentFailed(payment.order_id, payment.id, payment.error_code, payment.error_description);
    return updated ? { processed: true } : { processed: false, reason: 'PAYMENT_NOT_FOUND_OR_SETTLED' };
  }

  if (payment.status !== 'captured' || payment.amount === undefined || typeof payment.currency !== 'string') {
    return { processed: false, reason: 'MALFORMED_EVENT' };
  }
  if (type === 'order.paid' && event?.payload?.order?.entity?.id !== payment.order_id) {
    return { processed: false, reason: 'ORDER_MISMATCH' };
  }

  const result = await lmsDB.settlePayment({
    orderId: payment.order_id,
    paymentId: payment.id,
    expect: { amount: Number(payment.amount), currency: payment.currency },
  });
  if (result.ok) {
    const orgId = (result as any).payment?.organization_id || 'default-org';
    void dispatchOrgWebhook(orgId, 'payment.captured', {
      orderId: payment.order_id,
      paymentId: payment.id,
      amount: Number(payment.amount),
      currency: payment.currency,
    });
  }
  return result.ok ? { processed: true } : { processed: false, reason: result.reason };
}
