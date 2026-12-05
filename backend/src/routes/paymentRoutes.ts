import { Router, Request, Response, NextFunction } from 'express';
import {
  getPaystackConfig,
  initializeOrderPayment,
  verifyOrderPayment,
  paystackCallbackHandler,
  paystackWebhookHandler,
} from '../controllers/paymentController';
import { authenticateCustomer } from '../middleware/auth';
import { ENV } from '../config/env';

const router = Router();

// Enforce HTTPS on payment endpoints in production
const enforceHttpsInProduction = (req: Request, res: Response, next: NextFunction): void => {
  const proto = req.headers['x-forwarded-proto'] || req.protocol;
  const host = req.get('host') || '';
  const isLocal = host.includes('localhost') || host.includes('127.0.0.1');

  if ((ENV.NODE_ENV === 'production' || ENV.ENFORCE_HTTPS) && !isLocal && proto === 'http') {
    res.status(403).json({
      success: false,
      message: 'HTTPS is required for all payment transactions.',
    });
    return;
  }
  next();
};

router.use(enforceHttpsInProduction);

// Public config status (no secrets exposed)
router.get('/config', getPaystackConfig);

// Paystack browser callback redirect (strictly allowlisted app deep links only)
router.get('/callback', paystackCallbackHandler);

// Webhook endpoint (strictly verified via HMAC-SHA512 x-paystack-signature against rawBody)
router.post('/webhook/paystack', paystackWebhookHandler);

// Authenticated customer payment verification (enforces user ownership)
router.get('/verify/:reference', authenticateCustomer, verifyOrderPayment);

// Authenticated customer payment initialization (server-calculated amounts only)
router.post('/initialize', authenticateCustomer, initializeOrderPayment);

export default router;
