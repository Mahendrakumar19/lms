import { requireControl } from '../middleware/systemControls';
import { Router, Response } from 'express';
import { authenticate, optionalAuth, AuthRequest } from '../middleware/auth';
import { createHash, randomUUID } from 'crypto';
import axios from 'axios';
import { razorpay } from '../services/razorpay';
import { lmsDB } from '../dbPostgres';
import { requireAdmin } from '../middleware/role';
import { orgOf, belongsToOrg, crossOrg, loadCourseInOrg } from '../services/tenant';
import { verifyHmacSignature, processVerifiedWebhookEvent } from '../services/razorpayWebhook';
import { coursePriceInPaise } from '../services/coursePricing';
import { applyRecurringEvent } from '../services/recurringBilling';

const router = Router();

// POST /api/payments/create-order
router.post(['/create-order', '/create-order-direct'], optionalAuth, requireControl('payments'), async (req: AuthRequest, res: Response) => {
  const { courseId, amount: customAmount, currency = 'INR', receipt: customReceipt } = req.body;

  try {
    let amount = 0;
    let course: any = null;
    const hasCustomAmount = customAmount !== undefined;
    if (currency !== 'INR' || (hasCustomAmount && (!Number.isFinite(Number(customAmount)) || Number(customAmount) <= 0))) {
      res.status(400).json({ success: false, error: 'Invalid amount or currency.' });
      return;
    }
    if (!hasCustomAmount && !req.user) {
      res.status(401).json({ success: false, error: 'Login required for course checkout.' });
      return;
    }

    if (courseId) {
      if (req.user) {
        const found = await loadCourseInOrg(courseId, orgOf(req));
        // A caller-supplied amount may reference a program that is not in the catalogue yet.
        if (found.failure && !(found.failure.status === 404 && customAmount)) {
          res.status(found.failure.status).json(found.failure.body);
          return;
        }
        course = found.course || null;
      } else {
        const found = await lmsDB.getCourseById(courseId);
        course = found?.isPublished && belongsToOrg(found, orgOf(req)) ? found : null;
      }
    }

    if (!hasCustomAmount && !course?.isPublished) {
      res.status(404).json({ success: false, error: 'Course not found.' });
      return;
    }
    if (hasCustomAmount) {
      amount = Math.round(Number(customAmount) * 100);
    } else if (course) {
      amount = coursePriceInPaise(course);
    }

    if (!Number.isSafeInteger(amount) || amount < 100) {
      res.status(400).json({ success: false, error: 'Minimum order amount must be at least ₹1.00.' });
      return;
    }

    const options = {
      amount,
      currency: currency.toUpperCase(),
      receipt: typeof customReceipt === 'string' ? customReceipt : randomUUID(),
    };

    let order;
    try {
      order = await razorpay.orders.create(options);
    } catch (e: any) {
      console.warn('Razorpay order creation failed:', e.statusCode);
      res.status(502).json({ success: false, error: 'Payment provider could not create an order.' });
      return;
    }

    // Bind the order to its buyer, course and organization now, so that /verify and the webhook
    // can look them up instead of trusting the caller. An order with a caller-chosen amount is
    // recorded without a course: it must not unlock one.
    if (req.user) {
      await lmsDB.createPayment({
        userId: req.user.userId,
        courseId: hasCustomAmount ? null : course?.id,
        organizationId: orgOf(req),
        razorpayOrderId: order.id,
        amount,
        currency: options.currency,
        status: 'CREATED',
      });
    }

    res.json({
      success: true,
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
      data: {
        id: order.id,
        order_id: order.id,
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        key: process.env.RAZORPAY_KEY_ID || ''
      }
    });
  } catch (err: any) {
    console.error('Razorpay Order Creation Error:', err);
    res.status(err.status === 403 ? 403 : 500).json({ success: false, error: err.message || 'Failed to initiate checkout.', code: err.code });
  }
});

// POST /api/payments/verify - Verify signature and enroll
router.post(['/verify', '/verify-payment'], optionalAuth, async (req: AuthRequest, res: Response) => {
  const {
    razorpay_payment_id, razorpay_order_id, razorpay_signature,
    razorpayPaymentId, razorpayOrderId, razorpaySignature, courseId
  } = req.body;

  const paymentId = razorpay_payment_id || razorpayPaymentId;
  const orderId = razorpay_order_id || razorpayOrderId;
  const signature = razorpay_signature || razorpaySignature;

  if (!paymentId || !orderId || typeof paymentId !== 'string' || typeof orderId !== 'string') {
    res.status(400).json({ success: false, error: 'Missing payment_id or order_id.' });
    return;
  }

  try {
    const recorded = await lmsDB.findPaymentByRazorpayOrderId(orderId);
    if (recorded) {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Login required to confirm this payment.', code: 'AUTH_MISSING_TOKEN' });
        return;
      }
      if (!belongsToOrg(recorded, orgOf(req))) {
        const denied = crossOrg();
        res.status(denied.status).json(denied.body);
        return;
      }
      if (recorded.user_id !== req.user.userId) {
        res.status(403).json({ success: false, error: 'This payment belongs to another account.', code: 'PAY_FORBIDDEN' });
        return;
      }
    }

    let course: any = null;
    if (courseId && req.user) {
      const found = await loadCourseInOrg(courseId, orgOf(req));
      if (found.failure) {
        res.status(found.failure.status).json(found.failure.body);
        return;
      }
      course = found.course;
    }

    // Razorpay's HMAC-SHA256 signature is the only proof of payment, so it is always required
    if (!process.env.RAZORPAY_KEY_SECRET) {
      res.status(503).json({ success: false, error: 'Payment verification is not configured.', code: 'PAY_NOT_CONFIGURED' });
      return;
    }
    if (!verifyHmacSignature(`${orderId}|${paymentId}`, signature, process.env.RAZORPAY_KEY_SECRET)) {
      res.status(400).json({ success: false, error: 'Payment signature verification failed.', code: 'PAY_001' });
      return;
    }

    if (!recorded && course) {
      res.status(404).json({ success: false, error: 'Payment order not found.' });
      return;
    }

    let captured;
    try {
      captured = await razorpay.payments.fetch(paymentId);
    } catch {
      res.status(502).json({ success: false, error: 'Payment provider could not verify capture.' });
      return;
    }
    if (captured.order_id !== orderId || captured.status !== 'captured') {
      res.status(409).json({ success: false, error: 'Payment has not been captured.' });
      return;
    }

    if (req.user && (recorded || course)) {
      const result = await lmsDB.settlePayment({
        orderId,
        paymentId,
        signature,
        expect: { userId: req.user.userId, organizationId: orgOf(req), courseId: course?.id, amount: Number(captured.amount), currency: captured.currency },
      });
      if (!result.ok) {
        const status = ({ PAYMENT_NOT_FOUND: 404, TENANT_MISMATCH: 403, OWNER_MISMATCH: 403 } as Record<string, number>)[result.reason!] || 409;
        res.status(status).json({ success: false, error: 'Payment could not be confirmed for this order.', code: result.reason });
        return;
      }

      res.json({
        success: true,
        data: { paymentId: result.payment.id, courseId: result.payment.courseId, userId: req.user.userId },
        message: result.payment.courseId ? 'Payment verified and enrollment successful.' : 'Payment verified.'
      });
      return;
    }

    res.json({
      success: true,
      message: 'Payment signature verified successfully.',
      data: { orderId, paymentId }
    });
  } catch (err: any) {
    console.error('Payment Verification Error:', err);
    res.status(500).json({ success: false, error: 'Payment confirmation failed.' });
  }
});

// GET /api/payments/my-payments - Get authenticated user's payments
router.get('/my-payments', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const payments = await lmsDB.getPaymentsByUser(req.user!.userId, orgOf(req));
    res.json({ success: true, data: payments });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/payments/webhook - Razorpay server-to-server events. Authenticated by signature only.
router.post('/webhook', async (req: AuthRequest & { rawBody?: Buffer }, res: Response) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) {
    console.error('[Webhook] Rejected: RAZORPAY_WEBHOOK_SECRET is not configured');
    res.status(503).json({ success: false, error: 'Webhook is not configured.', code: 'WEBHOOK_NOT_CONFIGURED' });
    return;
  }
  if (!req.rawBody || !verifyHmacSignature(req.rawBody, req.headers['x-razorpay-signature'], secret)) {
    res.status(400).json({ success: false, error: 'Invalid webhook signature.', code: 'WEBHOOK_INVALID_SIGNATURE' });
    return;
  }

  try {
    if (typeof req.body?.event === 'string' && req.body.event.startsWith('subscription.')) {
      res.json({ success: true, processed: await applyRecurringEvent(req.body) });
      return;
    }
    const result = await processVerifiedWebhookEvent(req.body);
    if (!result.processed && result.reason !== 'EVENT_IGNORED') {
      console.warn('[Webhook] Event not applied:', req.body?.event, result.reason);
    }
    // 200 even when not applied: a retry of the same event could not change the outcome.
    res.json({ success: true, ...result });
  } catch (err: any) {
    console.error('[Webhook] Processing error:', err);
    res.status(500).json({ success: false, error: 'Webhook processing failed.' });
  }
});

// GET /api/payments/admin/all - Admin: payments of the admin's own organization
router.get('/admin/all', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const payments = await lmsDB.getAllPayments(orgOf(req));
    res.json({ success: true, data: payments });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/payments/:id - Payment detail: the payer, or an admin of the same organization
router.post('/:id/refund', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const payment = await lmsDB.getPaymentById(String(req.params.id));
    if (!payment) {
      res.status(404).json({ success: false, error: 'Payment not found.' });
      return;
    }
    if (!belongsToOrg(payment, orgOf(req))) {
      const denied = crossOrg();
      res.status(denied.status).json(denied.body);
      return;
    }
    if (payment.status !== 'PAID' || !payment.razorpay_payment_id) {
      res.status(409).json({ success: false, error: 'Only a captured payment can be refunded in full.' });
      return;
    }
    const { RAZORPAY_KEY_ID: username, RAZORPAY_KEY_SECRET: password, RAZORPAY_WEBHOOK_SECRET: webhookSecret } = process.env;
    if (!username || !password || !webhookSecret) {
      res.status(503).json({ success: false, error: 'Refund processing is unavailable.' });
      return;
    }
    const idempotencyKey = createHash('sha256').update(`full-refund:${payment.id}:${payment.razorpay_payment_id}`).digest('hex');
    const { data: refund } = await axios.post(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(payment.razorpay_payment_id)}/refund`,
      { amount: Number(payment.amount), speed: 'normal' },
      { auth: { username, password }, headers: { 'X-Refund-Idempotency': idempotencyKey }, timeout: 10000 }
    );
    res.status(202).json({ success: true, data: { refundId: refund.id, status: refund.status } });
  } catch (err: any) {
    const inProgress = err.response?.status === 409;
    res.status(inProgress ? 409 : 502).json({ success: false, error: 'Refund could not be confirmed. Retry the same payment to check the request.' });
  }
});

router.get('/:id', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const payment = await lmsDB.getPaymentById(String(req.params.id));
    if (!payment) {
      res.status(404).json({ success: false, error: 'Payment not found.' });
      return;
    }
    if (!belongsToOrg(payment, orgOf(req))) {
      const denied = crossOrg();
      res.status(denied.status).json(denied.body);
      return;
    }
    if (req.user!.role !== 'admin' && payment.user_id !== req.user!.userId) {
      res.status(403).json({ success: false, error: 'This payment belongs to another account.', code: 'PAY_FORBIDDEN' });
      return;
    }
    res.json({ success: true, data: payment });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
