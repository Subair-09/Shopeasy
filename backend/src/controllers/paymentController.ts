import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { Order } from '../models/Order';
import { Payment } from '../models/Payment';
import { Notification } from '../models/Notification';
import { PaystackService } from '../services/paystack';
import { EmailService } from '../services/email';

/**
 * Shared idempotent helper to finalize a verified Paystack transaction
 * in MongoDB (Order + Payment + Notification + Order Confirmation Email).
 */
const finalizePaidTransaction = async (
  reference: string,
  paystackData: any,
  source: 'verify' | 'webhook' | 'callback'
) => {
  const paymentRecord = await Payment.findOne({ reference });
  const metadataOrderId = paystackData?.metadata?.orderId;
  const targetOrderId = paymentRecord?.orderId || metadataOrderId;

  let order = targetOrderId && mongoose.Types.ObjectId.isValid(String(targetOrderId))
    ? await Order.findById(targetOrderId)
    : null;

  if (!order && paystackData?.metadata?.orderNumber) {
    order = await Order.findOne({ orderNumber: paystackData.metadata.orderNumber });
  }

  // Ensure paid amount matches or exceeds order total
  if (order && typeof paystackData.amount === 'number' && paystackData.amount < order.totalKobo) {
    throw new Error(
      `Paid amount (₦${(paystackData.amount / 100).toLocaleString()}) is less than order total (₦${(
        order.totalKobo / 100
      ).toLocaleString()}).`
    );
  }

  const paidAt = paystackData.paid_at ? new Date(paystackData.paid_at) : new Date();
  const channel = paystackData.channel || 'card';

  if (paymentRecord) {
    paymentRecord.status = 'Success';
    paymentRecord.channel = channel;
    paymentRecord.paidAt = paidAt;
    paymentRecord.gatewayResponse = paystackData;
    await paymentRecord.save();
  } else if (order) {
    await Payment.create({
      orderId: order._id,
      orderNumber: order.orderNumber || order.orderId,
      customerId: order.customer || order.customerId,
      reference,
      amountKobo: paystackData.amount || order.totalKobo,
      currency: paystackData.currency || 'NGN',
      channel,
      status: 'Success',
      paidAt,
      gatewayResponse: paystackData,
    });
  }

  if (order && order.paymentStatus !== 'Paid') {
    order.paymentStatus = 'Paid';
    order.paymentReference = reference;
    if (order.orderStatus === 'Pending') {
      order.orderStatus = 'Processing';
    }

    const note =
      source === 'webhook'
        ? `Paystack webhook confirmed payment (${channel}). Ref: ${reference}`
        : `Payment verified via Paystack (${channel}). Ref: ${reference}`;

    order.timeline.push({
      status: order.orderStatus,
      timestamp: new Date(),
      note,
      updatedBy: source === 'webhook' ? 'Paystack Webhook' : 'Paystack',
    });

    await order.save();

    // Send customer in-app notification
    const customerId = order.customer || order.customerId;
    if (customerId) {
      await Notification.create({
        recipientType: 'customer',
        customer: customerId,
        title: `Payment Confirmed for #${order.orderNumber}`,
        message: `Your Paystack payment of ₦${Math.round(order.totalKobo / 100).toLocaleString()} was successful. Your order is now being processed.`,
        type: 'payment',
        data: { orderId: order._id.toString(), reference },
      }).catch(() => {});
    }

    // Send order confirmation email via Resend
    const recipientEmail = order.customerEmail || paystackData?.customer?.email;
    if (recipientEmail) {
      EmailService.sendOrderConfirmation(
        recipientEmail,
        order.orderNumber || order.orderId,
        `₦${Math.round(order.totalKobo / 100).toLocaleString()}`
      ).catch(() => {});
    }
  }

  return order;
};

/**
 * GET /api/v1/payments/config
 * Public endpoint returning non-secret Paystack configuration status.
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
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/v1/payments/initialize
 * Initializes a real Paystack checkout session for a customer order.
 */
export const initializeOrderPayment = async (req: any, res: Response): Promise<void> => {
  try {
    const { orderId, callbackUrl } = req.body;
    const customer = req.customer;

    if (!orderId) {
      res.status(400).json({ success: false, message: 'orderId is required to initialize payment.' });
      return;
    }

    const orderLookup: any[] = [{ orderNumber: orderId }, { orderId }];
    if (mongoose.Types.ObjectId.isValid(String(orderId))) {
      orderLookup.unshift({ _id: orderId });
    }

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
      res.status(400).json({ success: false, message: 'This order has already been paid for.' });
      return;
    }

    const orderRef = order.orderNumber || order.orderId;
    const reference = `PAY_${orderRef}_${Date.now()}`;

    // Build backend callback URL so Paystack redirects smoothly back into the mobile app
    const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const host = req.headers['x-forwarded-host'] || req.get('host');
    const backendCallbackBase = `${protocol}://${host}/api/v1/payments/callback`;
    const paystackCallbackUrl = callbackUrl
      ? `${backendCallbackBase}?appRedirect=${encodeURIComponent(callbackUrl)}`
      : backendCallbackBase;

    const paystackResponse = await PaystackService.initializePayment({
      email: customer.email,
      amountKobo: order.totalKobo,
      reference,
      callbackUrl: paystackCallbackUrl,
      metadata: {
        orderId: order._id.toString(),
        orderNumber: orderRef,
        customerId: customer._id.toString(),
        customerName: customer.name,
      },
    });

    // Record pending payment using the exact PaymentSchema fields
    await Payment.create({
      orderId: order._id,
      orderNumber: orderRef,
      customerId: customer._id,
      reference: paystackResponse.reference || reference,
      amountKobo: order.totalKobo,
      currency: 'NGN',
      channel: 'paystack',
      status: 'Pending',
    });

    order.paymentReference = paystackResponse.reference || reference;
    await order.save();

    res.json({
      success: true,
      data: {
        authorizationUrl: paystackResponse.authorization_url,
        accessCode: paystackResponse.access_code,
        reference: paystackResponse.reference || reference,
        amountKobo: order.totalKobo,
        publicKey: paystackResponse.publicKey,
      },
    });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
};

/**
 * GET /api/v1/payments/callback
 * Paystack redirects here after the customer completes (or cancels) payment in browser.
 * Verifies the payment and redirects back to the mobile app deep link (WebBrowser.openAuthSessionAsync).
 */
export const paystackCallbackHandler = async (req: Request, res: Response): Promise<void> => {
  const reference = String(req.query.reference || req.query.trxref || '').trim();
  const appRedirect = String(req.query.appRedirect || '').trim();

  let paymentStatus = 'pending';

  if (reference) {
    try {
      const verification = await PaystackService.verifyPayment(reference);
      if (verification?.status === 'success') {
        await finalizePaidTransaction(reference, verification, 'callback');
        paymentStatus = 'success';
      } else {
        paymentStatus = verification?.status || 'failed';
      }
    } catch (err: any) {
      console.error('[Paystack Callback Verify Error]', err.message);
      paymentStatus = 'failed';
    }
  }

  // Safe deep-link / app redirect allowlist (Expo Go exp://, shopeasy://, http://localhost, https://)
  const isAllowedRedirect =
    appRedirect.startsWith('shopeasy://') ||
    appRedirect.startsWith('exp://') ||
    appRedirect.startsWith('exps://') ||
    appRedirect.startsWith('http://localhost') ||
    appRedirect.startsWith('http://127.0.0.1') ||
    appRedirect.startsWith('https://');

  if (isAllowedRedirect) {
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
    .ref { background: #EEEAFE; color: #5135ED; padding: 8px 12px; border-radius: 10px; font-weight: 700; font-size: 12px; display: inline-block; margin-top: 12px; }
  </style>
</head>
<body>
  <div class="card">
    <h2>${paymentStatus === 'success' ? 'Payment Confirmed!' : 'Payment Status Updated'}</h2>
    <p>You can now close this window and return to the ShopEasy mobile app.</p>
    ${reference ? `<div class="ref">Ref: ${reference}</div>` : ''}
  </div>
</body>
</html>`);
};

/**
 * GET /api/v1/payments/verify/:reference
 * Verifies a Paystack transaction directly with Paystack API and updates Order & Payment.
 */
export const verifyOrderPayment = async (req: Request, res: Response): Promise<void> => {
  try {
    const reference = String(req.params.reference || '').trim();
    if (!reference) {
      res.status(400).json({ success: false, message: 'Payment reference is required.' });
      return;
    }

    const verification: any = await PaystackService.verifyPayment(reference);

    if (!verification || verification.status !== 'success') {
      const failedStatus = verification?.status || 'failed';
      if (failedStatus === 'failed' || failedStatus === 'abandoned') {
        await Payment.findOneAndUpdate(
          { reference },
          { status: 'Failed', gatewayResponse: verification }
        );
      }

      res.status(200).json({
        success: false,
        paid: false,
        status: failedStatus,
        message: verification?.gateway_response || 'Payment has not been completed yet.',
        data: {
          reference,
          status: failedStatus,
        },
      });
      return;
    }

    const order = await finalizePaidTransaction(reference, verification, 'verify');

    res.json({
      success: true,
      paid: true,
      status: 'success',
      message: 'Payment verified successfully!',
      data: {
        reference,
        status: verification.status,
        channel: verification.channel || 'card',
        amountKobo: verification.amount,
        amountNaira: Math.round((verification.amount || 0) / 100),
        paidAt: verification.paid_at,
        order,
      },
    });
  } catch (error: any) {
    res.status(400).json({ success: false, paid: false, message: error.message });
  }
};

/**
 * POST /api/v1/payments/webhook/paystack
 * Receives asynchronous Paystack webhook events with HMAC-SHA512 signature verification.
 */
export const paystackWebhookHandler = async (req: any, res: Response): Promise<void> => {
  try {
    const signature = req.headers['x-paystack-signature'] as string | undefined;
    const rawBody = req.rawBody || JSON.stringify(req.body);

    const isValidSignature = await PaystackService.verifyWebhookSignature(rawBody, signature);
    if (!isValidSignature) {
      res.status(401).json({ success: false, message: 'Invalid Paystack webhook signature.' });
      return;
    }

    const event = req.body;

    if (event.event === 'charge.success' && event.data?.reference) {
      await finalizePaidTransaction(event.data.reference, event.data, 'webhook');
    } else if (event.event === 'charge.failed' && event.data?.reference) {
      await Payment.findOneAndUpdate(
        { reference: event.data.reference },
        {
          status: 'Failed',
          gatewayResponse: event.data,
        }
      );
    }

    res.sendStatus(200);
  } catch (error: any) {
    console.error('[Paystack Webhook Error]', error.message);
    res.status(500).json({ success: false, message: error.message });
  }
};
