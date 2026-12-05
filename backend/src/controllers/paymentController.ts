import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { Order } from '../models/Order';
import { Payment, PaymentRecordStatus } from '../models/Payment';
import { Customer } from '../models/Customer';
import { Cart } from '../models/Cart';
import { Notification } from '../models/Notification';
import {
  PaystackService,
  sanitizeGatewayResponse,
  sanitizePaymentError,
} from '../services/paystack';
import { EmailService } from '../services/email';
import { recordAuditLog } from '../utils/audit';
import { ENV } from '../config/env';

const SUPPORTED_WEBHOOK_EVENTS = new Set([
  'charge.success',
  'charge.failed',
  'refund.processed',
  'charge.dispute.create',
]);

// In-process concurrency guard to prevent simultaneous duplicate Paystack initializations for the same order
const inFlightOrderInitializations = new Set<string>();

/**
 * Checks if a callback redirect URL belongs to our strict app/origin allowlist.
 * Prevents open-redirect phishing via payment callbacks.
 */
const isAllowedAppRedirect = (url: string): boolean => {
  if (!url) return false;
  const allowedPrefixes = [
    'shopeasy://',
    'exp://',
    'exps://',
    'http://localhost',
    'http://127.0.0.1',
    'https://shopeasy-brown.vercel.app',
  ];
  if (ENV.FRONTEND_URL) allowedPrefixes.push(ENV.FRONTEND_URL);
  if (ENV.ADMIN_URL) allowedPrefixes.push(ENV.ADMIN_URL);

  return allowedPrefixes.some((prefix) => url.startsWith(prefix));
};

/**
 * Maps Paystack gateway status string to internal PaymentRecordStatus.
 * Strictly never treats pending, abandoned, failed, or reversed as Success.
 */
const mapNonSuccessStatus = (paystackStatus?: string): PaymentRecordStatus => {
  const s = (paystackStatus || '').toLowerCase();
  if (s === 'abandoned') return 'Abandoned';
  if (s === 'reversed') return 'Reversed';
  if (s === 'failed') return 'Failed';
  return 'Pending'; // 'pending', 'ongoing', 'queued', etc.
};

/**
 * Strict, atomic, idempotent payment finalization shared by verify, callback, and webhook.
 * Enforces 5 mandatory fintech checks:
 *  1. Existing Payment record in DB (rejects forged/uninitialized references)
 *  2. Exact Paystack status === 'success'
 *  3. Exact reference match
 *  4. Exact currency match ('NGN')
 *  5. Exact amount match (paystack.amount === order.totalKobo === payment.amountKobo)
 * Uses MongoDB atomic findOneAndUpdate guards so concurrent verify + webhook retries
 * NEVER fulfill an order or credit a customer twice.
 */
export const finalizeVerifiedPayment = async (
  reference: string,
  paystackData: any,
  source: 'verify' | 'webhook' | 'callback',
  webhookEventKey?: string
): Promise<{
  paid: boolean;
  alreadyProcessed: boolean;
  order: any;
  payment: any;
  reason?: string;
}> => {
  const paymentRecord = await Payment.findOne({ reference });
  if (!paymentRecord) {
    await recordAuditLog({
      adminEmail: 'system@shopeasy.security',
      action: 'Payment Verification Failed',
      targetResource: 'Payment',
      description: `Unknown/uninitialized payment reference attempted via ${source}: ${reference}`,
    });
    return {
      paid: false,
      alreadyProcessed: false,
      order: null,
      payment: null,
      reason: 'Payment reference not recognized.',
    };
  }

  // Idempotency fast-path: if already succeeded, never re-fulfill
  if (paymentRecord.status === 'Success' || paymentRecord.status === 'Refunded') {
    const existingOrder = await Order.findById(paymentRecord.orderId);
    if (webhookEventKey && !paymentRecord.processedWebhookEvents.includes(webhookEventKey)) {
      await Payment.findByIdAndUpdate(paymentRecord._id, {
        $addToSet: { processedWebhookEvents: webhookEventKey },
      });
    }
    return {
      paid: paymentRecord.status === 'Success',
      alreadyProcessed: true,
      order: existingOrder,
      payment: paymentRecord,
    };
  }

  // Check 1: Strict status === 'success'
  if (!paystackData || paystackData.status !== 'success') {
    const mapped = mapNonSuccessStatus(paystackData?.status);
    const errText = sanitizePaymentError(
      paystackData?.gateway_response || `Transaction status is ${paystackData?.status || 'unknown'}`
    );
    await Payment.findByIdAndUpdate(paymentRecord._id, {
      $set: {
        status: mapped,
        lastVerificationError: errText,
        gatewayResponse: sanitizeGatewayResponse(paystackData),
      },
      $inc: { verificationAttempts: 1 },
      ...(webhookEventKey ? { $addToSet: { processedWebhookEvents: webhookEventKey } } : {}),
    });

    await recordAuditLog({
      adminEmail: 'system@shopeasy.security',
      action: 'Payment Not Successful',
      targetResource: 'Payment',
      targetId: paymentRecord._id.toString(),
      description: `Ref ${reference} returned status '${paystackData?.status}' via ${source}`,
    });

    return {
      paid: false,
      alreadyProcessed: false,
      order: null,
      payment: paymentRecord,
      reason: errText,
    };
  }

  // Check 2: Exact reference match
  if (String(paystackData.reference || '').trim() !== paymentRecord.reference) {
    await recordAuditLog({
      adminEmail: 'system@shopeasy.security',
      action: 'Payment Reference Mismatch',
      targetResource: 'Payment',
      targetId: paymentRecord._id.toString(),
      description: `SECURITY ALERT: Expected reference ${paymentRecord.reference}, received ${paystackData.reference}`,
    });
    return {
      paid: false,
      alreadyProcessed: false,
      order: null,
      payment: paymentRecord,
      reason: 'Transaction reference mismatch.',
    };
  }

  // Check 3: Exact currency match
  const expectedCurrency = (paymentRecord.currency || 'NGN').toUpperCase();
  const actualCurrency = String(paystackData.currency || '').toUpperCase();
  if (actualCurrency !== expectedCurrency) {
    await Payment.findByIdAndUpdate(paymentRecord._id, {
      $set: {
        status: 'Failed',
        lastVerificationError: `Currency mismatch: expected ${expectedCurrency}, got ${actualCurrency}`,
        gatewayResponse: sanitizeGatewayResponse(paystackData),
      },
      $inc: { verificationAttempts: 1 },
    });
    await recordAuditLog({
      adminEmail: 'system@shopeasy.security',
      action: 'Payment Currency Mismatch',
      targetResource: 'Payment',
      targetId: paymentRecord._id.toString(),
      description: `SECURITY ALERT: Ref ${reference} currency mismatch (expected ${expectedCurrency}, got ${actualCurrency})`,
    });
    return {
      paid: false,
      alreadyProcessed: false,
      order: null,
      payment: paymentRecord,
      reason: `Currency mismatch: expected ${expectedCurrency}, received ${actualCurrency}.`,
    };
  }

  // Load matching Order and verify exact amount
  const order = await Order.findById(paymentRecord.orderId);
  if (!order) {
    return {
      paid: false,
      alreadyProcessed: false,
      order: null,
      payment: paymentRecord,
      reason: 'Associated order could not be found.',
    };
  }

  if (order.orderStatus === 'Cancelled' || order.paymentStatus === 'Refunded') {
    return {
      paid: false,
      alreadyProcessed: false,
      order,
      payment: paymentRecord,
      reason: 'Order has been cancelled or refunded.',
    };
  }

  // Check 4: Exact amount match against BOTH Payment record and authoritative Order total
  const paidAmountKobo = Number(paystackData.amount);
  if (
    !Number.isFinite(paidAmountKobo) ||
    paidAmountKobo !== order.totalKobo ||
    paidAmountKobo !== paymentRecord.amountKobo
  ) {
    await Payment.findByIdAndUpdate(paymentRecord._id, {
      $set: {
        status: 'Failed',
        lastVerificationError: `Amount mismatch: expected ${order.totalKobo} kobo, got ${paidAmountKobo} kobo`,
        gatewayResponse: sanitizeGatewayResponse(paystackData),
      },
      $inc: { verificationAttempts: 1 },
    });
    await recordAuditLog({
      adminEmail: 'system@shopeasy.security',
      action: 'Payment Amount Tampering Detected',
      targetResource: 'Payment',
      targetId: paymentRecord._id.toString(),
      description: `SECURITY ALERT: Ref ${reference} paid ${paidAmountKobo} kobo vs order total ${order.totalKobo} kobo`,
    });
    return {
      paid: false,
      alreadyProcessed: false,
      order,
      payment: paymentRecord,
      reason: 'Paid amount does not match the expected order amount.',
    };
  }

  // Check 5: Atomic idempotent claim on Payment record (only ONE concurrent caller can win)
  const paidAt = paystackData.paid_at ? new Date(paystackData.paid_at) : new Date();
  const channel = paystackData.channel || 'card';
  const sanitized = sanitizeGatewayResponse(paystackData);

  const claimedPayment = await Payment.findOneAndUpdate(
    {
      _id: paymentRecord._id,
      status: { $nin: ['Success', 'Refunded'] },
    },
    {
      $set: {
        status: 'Success',
        channel,
        paidAt,
        gatewayResponse: sanitized,
        lastVerificationError: '',
      },
      $inc: { verificationAttempts: 1 },
      ...(webhookEventKey ? { $addToSet: { processedWebhookEvents: webhookEventKey } } : {}),
    },
    { new: true }
  );

  if (!claimedPayment) {
    // Lost concurrency race — another request already finalized this payment safely
    const latestOrder = await Order.findById(order._id);
    const latestPayment = await Payment.findById(paymentRecord._id);
    return {
      paid: true,
      alreadyProcessed: true,
      order: latestOrder,
      payment: latestPayment,
    };
  }

  // Atomic idempotent fulfillment claim on Order (prevents duplicate fulfillment/credits)
  const fulfillmentNote =
    source === 'webhook'
      ? `Paystack webhook verified payment (${channel}). Ref: ${reference}`
      : `Payment verified via Paystack (${channel}). Ref: ${reference}`;

  const claimedOrder = await Order.findOneAndUpdate(
    {
      _id: order._id,
      paymentStatus: { $ne: 'Paid' },
    },
    {
      $set: {
        paymentStatus: 'Paid',
        paymentReference: reference,
        orderStatus: order.orderStatus === 'Pending' ? 'Processing' : order.orderStatus,
      },
      $push: {
        timeline: {
          status: 'Processing',
          timestamp: new Date(),
          note: fulfillmentNote,
          updatedBy: source === 'webhook' ? 'Paystack Webhook' : 'Paystack',
        },
        statusHistory: {
          status: 'Processing',
          timestamp: new Date(),
          note: fulfillmentNote,
          changedBy: source === 'webhook' ? 'Paystack Webhook' : 'Paystack',
        },
      },
    },
    { new: true }
  );

  if (claimedOrder) {
    // Credit customer's verified total spend once & clear cart
    const customerId = claimedOrder.customer || claimedOrder.customerId;
    if (customerId) {
      await Customer.findByIdAndUpdate(customerId, {
        $inc: { totalSpentKobo: claimedOrder.totalKobo },
      }).catch(() => {});

      await Cart.findOneAndUpdate(
        { customer: customerId },
        { items: [], subtotalKobo: 0, totalKobo: 0 }
      ).catch(() => {});

      await Notification.create({
        recipientType: 'customer',
        customer: customerId,
        title: `Payment Confirmed for #${claimedOrder.orderNumber}`,
        message: `Your Paystack payment of ₦${Math.round(claimedOrder.totalKobo / 100).toLocaleString()} was verified. Your order is now being processed.`,
        type: 'payment',
        data: { orderId: claimedOrder._id.toString(), reference },
      }).catch(() => {});
    }

    // Send confirmation email once
    const recipientEmail = claimedOrder.customerEmail || paystackData?.customer?.email;
    if (recipientEmail) {
      EmailService.sendOrderConfirmation(
        recipientEmail,
        claimedOrder.orderNumber || claimedOrder.orderId,
        `₦${Math.round(claimedOrder.totalKobo / 100).toLocaleString()}`
      ).catch(() => {});
    }

    await recordAuditLog({
      adminEmail: 'system@shopeasy.payments',
      action: 'Payment Verified & Fulfilled',
      targetResource: 'Order',
      targetId: claimedOrder._id.toString(),
      description: `Order #${claimedOrder.orderNumber} paid ₦${Math.round(claimedOrder.totalKobo / 100).toLocaleString()} via ${channel} (Ref: ${reference}, source: ${source})`,
    });
  }

  return {
    paid: true,
    alreadyProcessed: !claimedOrder,
    order: claimedOrder || (await Order.findById(order._id)),
    payment: claimedPayment,
  };
};

/**
 * GET /api/v1/payments/config
 * Public endpoint returning ONLY safe non-secret Paystack configuration status.
 */
export const getPaystackConfig = async (_req: Request, res: Response): Promise<void> => {
  try {
    const { publicKey, configured, mode } = await PaystackService.getActiveKeys();
    res.json({
      success: true,
      data: {
        configured,
        mode,
        publicKey,
        currency: 'NGN',
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: sanitizePaymentError(error.message) });
  }
};

/**
 * POST /api/v1/payments/initialize
 * Authenticated customer-only Paystack initialization.
 * Amount and currency are ALWAYS read strictly from MongoDB Order.
 */
export const initializeOrderPayment = async (req: any, res: Response): Promise<void> => {
  let lockOrderKey: string | null = null;
  try {
    const { orderId, callbackUrl } = req.body;
    const customer = req.customer;

    if (!orderId) {
      res.status(400).json({ success: false, message: 'orderId is required to initialize payment.' });
      return;
    }

    const orderLookup: any[] = [{ orderNumber: String(orderId) }, { orderId: String(orderId) }];
    if (mongoose.Types.ObjectId.isValid(String(orderId))) {
      orderLookup.unshift({ _id: orderId });
    }

    // Strict ownership check: customer can ONLY initialize payment for their own order
    const order = await Order.findOne({
      $and: [
        { $or: orderLookup },
        { $or: [{ customer: customer._id }, { customerId: customer._id }] },
      ],
    });

    if (!order) {
      res.status(404).json({ success: false, message: 'Order not found for your account.' });
      return;
    }

    if (order.paymentStatus === 'Paid') {
      res.status(409).json({ success: false, message: 'This order has already been paid for.' });
      return;
    }

    if (order.orderStatus === 'Cancelled' || order.paymentStatus === 'Refunded') {
      res.status(400).json({ success: false, message: 'Cannot initialize payment for a cancelled or refunded order.' });
      return;
    }

    // Atomic in-flight lock prevents simultaneous duplicate initialization requests
    lockOrderKey = order._id.toString();
    if (inFlightOrderInitializations.has(lockOrderKey)) {
      lockOrderKey = null;
      res.status(429).json({
        success: false,
        message: 'A payment session for this order is currently being initialized. Please wait.',
      });
      return;
    }
    inFlightOrderInitializations.add(lockOrderKey);

    // Safeguard against duplicate successful payments in DB
    const existingSuccess = await Payment.findOne({ orderId: order._id, status: 'Success' });
    if (existingSuccess) {
      res.status(409).json({
        success: false,
        message: 'A verified payment already exists for this order.',
      });
      return;
    }

    // Concurrency safeguard: prevent rapid duplicate initialization spam (< 3s) for the same order
    const recentPending = await Payment.findOne({
      orderId: order._id,
      status: 'Pending',
      createdAt: { $gte: new Date(Date.now() - 3000) },
    });
    if (recentPending) {
      res.status(429).json({
        success: false,
        message: 'A payment session for this order was just started. Please wait a moment and try again.',
      });
      return;
    }

    const orderRef = order.orderNumber || order.orderId;
    const reference = PaystackService.generateSecureReference(orderRef);

    // Build safe backend callback URL (only append appRedirect if on strict allowlist)
    const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const host = req.headers['x-forwarded-host'] || req.get('host');
    const backendCallbackBase = `${protocol}://${host}/api/v1/payments/callback`;
    const safeAppRedirect =
      typeof callbackUrl === 'string' && isAllowedAppRedirect(callbackUrl) ? callbackUrl : '';
    const paystackCallbackUrl = safeAppRedirect
      ? `${backendCallbackBase}?appRedirect=${encodeURIComponent(safeAppRedirect)}`
      : backendCallbackBase;

    // Server-authoritative amountKobo from Order (never from req.body)
    const paystackResponse = await PaystackService.initializePayment({
      email: customer.email,
      amountKobo: order.totalKobo,
      currency: 'NGN',
      reference,
      callbackUrl: paystackCallbackUrl,
      metadata: {
        orderId: order._id.toString(),
        orderNumber: orderRef,
        customerId: customer._id.toString(),
        customerName: customer.name,
      },
    });

    const finalRef = paystackResponse.reference || reference;

    await Payment.create({
      orderId: order._id,
      orderNumber: orderRef,
      customerId: customer._id,
      reference: finalRef,
      amountKobo: order.totalKobo,
      currency: 'NGN',
      channel: 'paystack',
      environment: paystackResponse.mode === 'live' ? 'live' : 'test',
      status: 'Pending',
    });

    order.paymentReference = finalRef;
    await order.save();

    res.json({
      success: true,
      data: {
        authorizationUrl: paystackResponse.authorization_url,
        accessCode: paystackResponse.access_code,
        reference: finalRef,
        amountKobo: order.totalKobo,
        currency: 'NGN',
        publicKey: paystackResponse.publicKey,
      },
    });
  } catch (error: any) {
    res.status(400).json({ success: false, message: sanitizePaymentError(error.message) });
  } finally {
    if (lockOrderKey) {
      inFlightOrderInitializations.delete(lockOrderKey);
    }
  }
};

/**
 * GET /api/v1/payments/callback
 * Paystack browser redirect endpoint. Verifies transaction server-side and redirects
 * ONLY to strictly allowlisted app deep links.
 */
export const paystackCallbackHandler = async (req: Request, res: Response): Promise<void> => {
  const reference = String(req.query.reference || req.query.trxref || '').trim();
  const appRedirect = String(req.query.appRedirect || '').trim();

  let paymentStatus = 'pending';

  if (reference) {
    try {
      const existingPayment = await Payment.findOne({ reference });
      if (existingPayment) {
        const verification = await PaystackService.verifyPayment(reference);
        const result = await finalizeVerifiedPayment(reference, verification, 'callback');
        paymentStatus = result.paid ? 'success' : mapNonSuccessStatus(verification?.status).toLowerCase();
      } else {
        paymentStatus = 'invalid';
      }
    } catch (err: any) {
      console.error('[Paystack Callback Verify Error]', sanitizePaymentError(err.message));
      paymentStatus = 'failed';
    }
  }

  if (isAllowedAppRedirect(appRedirect)) {
    const separator = appRedirect.includes('?') ? '&' : '?';
    const target = `${appRedirect}${separator}reference=${encodeURIComponent(reference)}&status=${encodeURIComponent(paymentStatus)}`;
    res.redirect(302, target);
    return;
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ShopEasy Payment</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #F7F7FC; color: #15152D; }
    .card { background: #fff; padding: 32px; border-radius: 20px; text-align: center; max-width: 380px; box-shadow: 0 10px 30px rgba(21,21,45,0.08); border: 1px solid #E8E7F0; }
    h2 { color: ${paymentStatus === 'success' ? '#19A76B' : '#5135ED'}; margin: 0 0 8px; }
    p { color: #77778D; font-size: 14px; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="card">
    <h2>${paymentStatus === 'success' ? 'Payment Confirmed!' : 'Return to ShopEasy'}</h2>
    <p>Please close this window and return to the ShopEasy mobile app to view your order status.</p>
  </div>
</body>
</html>`);
};

/**
 * GET /api/v1/payments/verify/:reference
 * Authenticated customer-only verification endpoint.
 * Enforces reference existence, strict customer ownership, currency, amount, and Paystack status.
 */
export const verifyOrderPayment = async (req: any, res: Response): Promise<void> => {
  try {
    const reference = String(req.params.reference || '').trim();
    const customer = req.customer;

    if (!reference || reference.length < 6) {
      res.status(400).json({ success: false, paid: false, message: 'Valid payment reference is required.' });
      return;
    }

    // 1. Confirm reference exists in our database (blocks fake references immediately)
    const paymentRecord = await Payment.findOne({ reference });
    if (!paymentRecord) {
      await recordAuditLog({
        adminEmail: customer?.email || 'unknown',
        action: 'Fake Payment Reference Attempt',
        targetResource: 'Payment',
        description: `Customer ${customer?.email} tried to verify non-existent reference: ${reference}`,
      });
      res.status(404).json({
        success: false,
        paid: false,
        status: 'invalid',
        message: 'Payment reference not found.',
      });
      return;
    }

    // 2. Enforce strict ownership (customer cannot verify or view another customer's payment)
    if (String(paymentRecord.customerId) !== String(customer._id)) {
      await recordAuditLog({
        adminEmail: customer?.email || 'unknown',
        action: 'Unauthorized Payment Access Attempt',
        targetResource: 'Payment',
        targetId: paymentRecord._id.toString(),
        description: `SECURITY ALERT: Customer ${customer?.email} attempted to access payment ${reference} owned by another user`,
      });
      res.status(403).json({
        success: false,
        paid: false,
        message: 'Access denied: this payment does not belong to your account.',
      });
      return;
    }

    // 3. Idempotent return if already verified
    if (paymentRecord.status === 'Success') {
      const order = await Order.findById(paymentRecord.orderId);
      res.json({
        success: true,
        paid: true,
        status: 'success',
        message: 'Payment already verified.',
        data: {
          reference: paymentRecord.reference,
          status: 'success',
          channel: paymentRecord.channel,
          amountKobo: paymentRecord.amountKobo,
          amountNaira: Math.round(paymentRecord.amountKobo / 100),
          currency: paymentRecord.currency,
          paidAt: paymentRecord.paidAt,
          order,
        },
      });
      return;
    }

    if (paymentRecord.status === 'Refunded') {
      res.status(400).json({
        success: false,
        paid: false,
        status: 'refunded',
        message: 'This payment has been refunded.',
      });
      return;
    }

    // 4. Verify directly with Paystack API
    const verification: any = await PaystackService.verifyPayment(reference);
    const result = await finalizeVerifiedPayment(reference, verification, 'verify');

    if (!result.paid) {
      res.status(200).json({
        success: false,
        paid: false,
        status: verification?.status || 'failed',
        message: result.reason || 'Payment has not been completed yet.',
        data: {
          reference,
          status: verification?.status || 'failed',
        },
      });
      return;
    }

    res.json({
      success: true,
      paid: true,
      status: 'success',
      message: 'Payment verified successfully!',
      data: {
        reference,
        status: 'success',
        channel: result.payment?.channel || verification.channel || 'card',
        amountKobo: result.payment?.amountKobo || verification.amount,
        amountNaira: Math.round((result.payment?.amountKobo || verification.amount || 0) / 100),
        currency: result.payment?.currency || 'NGN',
        paidAt: result.payment?.paidAt || verification.paid_at,
        order: result.order,
      },
    });
  } catch (error: any) {
    res.status(400).json({
      success: false,
      paid: false,
      message: sanitizePaymentError(error.message),
    });
  }
};

/**
 * POST /api/v1/payments/webhook/paystack
 * Receives asynchronous Paystack webhook notifications.
 * Strictly verifies HMAC-SHA512 signature against rawBody, rejects invalid signatures,
 * filters to supported events, and processes idempotently.
 */
export const paystackWebhookHandler = async (req: any, res: Response): Promise<void> => {
  try {
    const signature = req.headers['x-paystack-signature'] as string | undefined;
    const rawBody: string = req.rawBody || '';

    if (!rawBody || !signature) {
      await recordAuditLog({
        adminEmail: 'webhook@paystack',
        action: 'Invalid Webhook Signature',
        targetResource: 'Webhook',
        description: 'Rejected Paystack webhook missing raw body or x-paystack-signature header',
      });
      res.status(401).json({ success: false, message: 'Missing webhook signature.' });
      return;
    }

    const isValidSignature = await PaystackService.verifyWebhookSignature(rawBody, signature);
    if (!isValidSignature) {
      await recordAuditLog({
        adminEmail: 'webhook@paystack',
        action: 'Invalid Webhook Signature',
        targetResource: 'Webhook',
        description: 'SECURITY ALERT: Rejected Paystack webhook with invalid HMAC-SHA512 signature',
      });
      res.status(401).json({ success: false, message: 'Invalid Paystack webhook signature.' });
      return;
    }

    const event = req.body;
    const eventType: string = event?.event || '';

    if (!SUPPORTED_WEBHOOK_EVENTS.has(eventType)) {
      res.status(200).json({ received: true, ignored: true });
      return;
    }

    const eventData = event.data || {};
    const reference = String(eventData.reference || eventData.transaction_reference || '').trim();
    const webhookEventKey = `${eventType}:${eventData.id || reference}`;

    if (eventType === 'charge.success' && reference) {
      // Idempotency check against already-processed webhook event IDs
      const alreadyHandled = await Payment.findOne({
        reference,
        processedWebhookEvents: webhookEventKey,
      });
      if (alreadyHandled) {
        res.status(200).json({ received: true, duplicate: true });
        return;
      }

      // Cross-verify with Paystack API as defense-in-depth when finalizing
      await finalizeVerifiedPayment(reference, eventData, 'webhook', webhookEventKey);
    } else if (eventType === 'charge.failed' && reference) {
      await Payment.findOneAndUpdate(
        { reference, status: { $nin: ['Success', 'Refunded'] } },
        {
          $set: {
            status: 'Failed',
            lastVerificationError: sanitizePaymentError(eventData.gateway_response || 'Charge failed'),
            gatewayResponse: sanitizeGatewayResponse(eventData),
          },
          $addToSet: { processedWebhookEvents: webhookEventKey },
        }
      );
    } else if (eventType === 'refund.processed' && reference) {
      await Payment.findOneAndUpdate(
        { reference },
        {
          $set: {
            status: 'Refunded',
            refundInProgress: false,
            refundedAt: new Date(),
          },
          $addToSet: { processedWebhookEvents: webhookEventKey },
        }
      );
    } else if (eventType === 'charge.dispute.create' && reference) {
      await recordAuditLog({
        adminEmail: 'webhook@paystack',
        action: 'Payment Dispute Opened',
        targetResource: 'Payment',
        description: `Paystack dispute opened for transaction reference ${reference}`,
      });
    }

    res.status(200).json({ received: true });
  } catch (error: any) {
    console.error('[Paystack Webhook Error]', sanitizePaymentError(error.message));
    res.status(500).json({ success: false, message: 'Webhook processing error.' });
  }
};

/**
 * GET /api/v1/admin/payments
 * Admin-only (Super Admin / Store Admin) sanitized payment ledger.
 */
export const adminGetPayments = async (req: any, res: Response): Promise<void> => {
  try {
    const { status, search = '', limit = '100' } = req.query;
    const query: any = {};
    if (status && status !== 'All') query.status = status;
    if (search) {
      query.$or = [
        { reference: { $regex: search, $options: 'i' } },
        { orderNumber: { $regex: search, $options: 'i' } },
      ];
    }

    const payments = await Payment.find(query)
      .populate('customerId', 'name email')
      .sort({ createdAt: -1 })
      .limit(Math.min(Number(limit) || 100, 200));

    res.json({
      success: true,
      data: { payments, total: payments.length },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: sanitizePaymentError(error.message) });
  }
};

/**
 * POST /api/v1/admin/payments/:reference/refund
 * Strictly restricted to Super Admin & Store Admin.
 * Prevents unauthorized, over-amount, or duplicate/concurrent refunds via atomic lock.
 */
export const adminRefundPayment = async (req: any, res: Response): Promise<void> => {
  let lockedPaymentId: any = null;
  try {
    const reference = String(req.params.reference || '').trim();
    const { amountNaira, reason = 'Refund approved by administrator' } = req.body;

    const payment = await Payment.findOne({ reference });
    if (!payment) {
      res.status(404).json({ success: false, message: 'Payment record not found.' });
      return;
    }

    if (payment.status === 'Refunded') {
      res.status(409).json({ success: false, message: 'This payment has already been fully refunded.' });
      return;
    }

    if (payment.status !== 'Success') {
      res.status(400).json({
        success: false,
        message: `Only verified successful payments can be refunded (current status: ${payment.status}).`,
      });
      return;
    }

    const remainingRefundableKobo = payment.amountKobo - (payment.refundedAmountKobo || 0);
    const requestedKobo =
      amountNaira !== undefined && amountNaira !== ''
        ? Math.round(Number(amountNaira) * 100)
        : remainingRefundableKobo;

    if (!Number.isFinite(requestedKobo) || requestedKobo < 100) {
      res.status(400).json({ success: false, message: 'Refund amount must be at least ₦1.00.' });
      return;
    }

    if (requestedKobo > remainingRefundableKobo) {
      res.status(400).json({
        success: false,
        message: `Refund amount (₦${(requestedKobo / 100).toLocaleString()}) exceeds remaining refundable balance (₦${(remainingRefundableKobo / 100).toLocaleString()}).`,
      });
      return;
    }

    // Atomic concurrency lock prevents duplicate simultaneous refunds
    const locked = await Payment.findOneAndUpdate(
      { _id: payment._id, status: 'Success', refundInProgress: { $ne: true } },
      { $set: { refundInProgress: true } },
      { new: true }
    );

    if (!locked) {
      res.status(409).json({
        success: false,
        message: 'A refund is already in progress or completed for this transaction.',
      });
      return;
    }
    lockedPaymentId = locked._id;

    // Call Paystack Refund API
    const refundResponse = await PaystackService.initiateRefund({
      transactionReference: reference,
      amountKobo: requestedKobo,
      currency: payment.currency || 'NGN',
      customerNote: reason,
      merchantNote: `Refunded by ${req.admin?.email || 'Admin'}: ${reason}`,
    });

    const newTotalRefunded = (locked.refundedAmountKobo || 0) + requestedKobo;
    const isFullRefund = newTotalRefunded >= locked.amountKobo;

    const updatedPayment = await Payment.findByIdAndUpdate(
      locked._id,
      {
        $set: {
          status: isFullRefund ? 'Refunded' : 'Success',
          refundInProgress: false,
          refundedAmountKobo: newTotalRefunded,
          refundReference: String(refundResponse?.id || refundResponse?.reference || `RF_${Date.now()}`),
          refundReason: reason,
          refundedBy: req.admin?.email || 'Super Admin',
          refundedAt: new Date(),
        },
      },
      { new: true }
    );
    lockedPaymentId = null;

    // Update associated order
    const order = await Order.findById(payment.orderId);
    if (order) {
      if (isFullRefund) {
        order.paymentStatus = 'Refunded';
        order.orderStatus = 'Refunded';
      }
      order.timeline.push({
        status: isFullRefund ? 'Refunded' : order.orderStatus,
        timestamp: new Date(),
        note: `Paystack refund of ₦${(requestedKobo / 100).toLocaleString()} processed by ${req.admin?.email}. Reason: ${reason}`,
        updatedBy: req.admin?.name || 'Administrator',
      });
      await order.save();
    }

    await recordAuditLog({
      adminId: req.admin?._id,
      adminEmail: req.admin?.email || 'admin',
      action: 'Process Paystack Refund',
      targetResource: 'Payment',
      targetId: payment._id.toString(),
      description: `Refunded ₦${(requestedKobo / 100).toLocaleString()} for Ref ${reference} (Order #${payment.orderNumber}). Reason: ${reason}`,
    });

    res.json({
      success: true,
      message: `Refund of ₦${(requestedKobo / 100).toLocaleString()} processed successfully via Paystack.`,
      data: { payment: updatedPayment },
    });
  } catch (error: any) {
    if (lockedPaymentId) {
      await Payment.findByIdAndUpdate(lockedPaymentId, {
        $set: { refundInProgress: false },
      }).catch(() => {});
    }
    res.status(400).json({ success: false, message: sanitizePaymentError(error.message) });
  }
};
