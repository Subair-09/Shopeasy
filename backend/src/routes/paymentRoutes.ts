import { Router } from 'express';
import {
  getPaystackConfig,
  initializeOrderPayment,
  verifyOrderPayment,
  paystackCallbackHandler,
  paystackWebhookHandler,
} from '../controllers/paymentController';
import { authenticateCustomer } from '../middleware/auth';

const router = Router();

// Public config status (no secrets exposed)
router.get('/config', getPaystackConfig);

// Paystack browser callback redirect (deep-links back to Expo mobile app)
router.get('/callback', paystackCallbackHandler);

// Webhook endpoint (called directly by Paystack with x-paystack-signature)
router.post('/webhook/paystack', paystackWebhookHandler);

// Verification endpoint
router.get('/verify/:reference', verifyOrderPayment);

// Initialization endpoint (requires authenticated customer)
router.post('/initialize', authenticateCustomer, initializeOrderPayment);

export default router;
