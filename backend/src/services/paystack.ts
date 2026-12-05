import axios from 'axios';
import crypto from 'crypto';
import { ENV } from '../config/env';
import { StoreSettings } from '../models/StoreSettings';
import { decryptSecret } from '../utils/crypto';

export interface InitializePaymentParams {
  email: string;
  amountKobo: number;
  currency?: string;
  reference: string;
  callbackUrl?: string;
  metadata?: Record<string, any>;
}

export interface InitiateRefundParams {
  transactionReference: string;
  amountKobo?: number;
  currency?: string;
  customerNote?: string;
  merchantNote?: string;
}

const isPlaceholderKey = (key?: string): boolean => {
  if (!key) return true;
  const trimmed = key.trim();
  if (!trimmed) return true;
  return (
    trimmed.includes('dummy') ||
    trimmed.includes('shopeasy_paystack') ||
    trimmed.includes('demo_key') ||
    trimmed.includes('••••')
  );
};

/**
 * Strips any secret keys or bearer tokens from error messages before logging or responding.
 */
export const sanitizePaymentError = (msg?: string): string => {
  if (!msg) return 'Payment gateway error occurred. Please try again.';
  return String(msg)
    .replace(/sk_(live|test)_[A-Za-z0-9]+/gi, '[REDACTED_SECRET]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
};

/**
 * Extracts strictly non-PCI summary fields from a Paystack transaction payload.
 * Never persists PINs, CVVs, full card numbers, or raw authorization tokens.
 */
export const sanitizeGatewayResponse = (data: any) => {
  if (!data || typeof data !== 'object') return undefined;
  return {
    transactionId: data.id,
    status: data.status,
    reference: data.reference,
    amount: data.amount,
    currency: data.currency,
    channel: data.channel,
    gatewayResponse: data.gateway_response,
    paidAt: data.paid_at,
    cardBrand: data.authorization?.brand || data.authorization?.card_type,
    cardLast4: data.authorization?.last4,
    bank: data.authorization?.bank,
  };
};

export class PaystackService {
  private static baseURL = 'https://api.paystack.co';

  /**
   * Resolves active Paystack keys with strict Environment-Variable-First priority:
   *  1. Backend Environment Variables (PAYSTACK_SECRET_KEY / PAYSTACK_PUBLIC_KEY) — Recommended for production
   *  2. Encrypted MongoDB StoreSettings fallback (disabled when ENFORCE_ENV_ONLY_PAYSTACK=true)
   * Enforces live-only keys when ENFORCE_LIVE_PAYSTACK=true.
   */
  static async getActiveKeys(): Promise<{
    secretKey: string;
    publicKey: string;
    configured: boolean;
    mode: 'live' | 'test' | 'unconfigured';
    source: 'env' | 'database' | 'none';
    hasDbSecretKey: boolean;
  }> {
    let secretKey = '';
    let publicKey = '';
    let source: 'env' | 'database' | 'none' = 'none';

    const settings = await StoreSettings.findOne().select('paystackSecretKey paystackPublicKey');
    const rawDbSecret = settings?.paystackSecretKey ? decryptSecret(settings.paystackSecretKey).trim() : '';
    const hasDbSecretKey = Boolean(rawDbSecret && !isPlaceholderKey(rawDbSecret));

    // 1. Prioritize Vercel / host Environment Variables for maximum production isolation
    if (!isPlaceholderKey(ENV.PAYSTACK_SECRET_KEY)) {
      secretKey = ENV.PAYSTACK_SECRET_KEY.trim();
      source = 'env';
    }
    if (!isPlaceholderKey(ENV.PAYSTACK_PUBLIC_KEY)) {
      publicKey = ENV.PAYSTACK_PUBLIC_KEY.trim();
    }

    // 2. Fallback to encrypted MongoDB StoreSettings unless ENFORCE_ENV_ONLY_PAYSTACK=true
    if (!secretKey && !ENV.ENFORCE_ENV_ONLY_PAYSTACK && hasDbSecretKey) {
      secretKey = rawDbSecret;
      source = 'database';
    }
    if (!publicKey && settings?.paystackPublicKey && !isPlaceholderKey(settings.paystackPublicKey)) {
      publicKey = settings.paystackPublicKey.trim();
    }

    const validFormat = Boolean(
      secretKey && (secretKey.startsWith('sk_test_') || secretKey.startsWith('sk_live_'))
    );

    if (validFormat && ENV.ENFORCE_LIVE_PAYSTACK && !secretKey.startsWith('sk_live_')) {
      return {
        secretKey: '',
        publicKey: '',
        configured: false,
        mode: 'unconfigured',
        source: 'none',
        hasDbSecretKey,
      };
    }

    const mode: 'live' | 'test' | 'unconfigured' = !validFormat
      ? 'unconfigured'
      : secretKey.startsWith('sk_live_')
      ? 'live'
      : 'test';

    return {
      secretKey,
      publicKey,
      configured: validFormat,
      mode,
      source: validFormat ? source : 'none',
      hasDbSecretKey,
    };
  }

  static generateSecureReference(orderRef: string): string {
    const cleanOrder = orderRef.replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
    const randomHex = crypto.randomBytes(6).toString('hex').toUpperCase();
    return `SEPAY_${cleanOrder}_${Date.now()}_${randomHex}`;
  }

  static async initializePayment(params: InitializePaymentParams) {
    const { secretKey, publicKey, configured, mode } = await this.getActiveKeys();

    if (!configured) {
      throw new Error(
        ENV.ENFORCE_LIVE_PAYSTACK
          ? 'Live Paystack Secret Key is required in production mode.'
          : 'Paystack is not configured. Please add your Paystack Secret Key in Admin Settings or environment variables.'
      );
    }

    const amountInt = Math.round(params.amountKobo);
    if (!Number.isInteger(amountInt) || amountInt < 100) {
      throw new Error('Payment amount must be at least ₦1.00 (100 kobo).');
    }

    const currency = (params.currency || 'NGN').toUpperCase();

    try {
      const response = await axios.post(
        `${this.baseURL}/transaction/initialize`,
        {
          email: params.email,
          amount: amountInt,
          currency,
          reference: params.reference,
          callback_url: params.callbackUrl,
          channels: ['card', 'bank', 'ussd', 'qr', 'mobile_money', 'bank_transfer'],
          metadata: params.metadata,
        },
        {
          headers: {
            Authorization: `Bearer ${secretKey}`,
            'Content-Type': 'application/json',
          },
          timeout: 15000,
        }
      );

      if (!response.data?.status || !response.data?.data?.authorization_url) {
        throw new Error('Paystack gateway rejected transaction initialization.');
      }

      return {
        ...response.data.data,
        publicKey,
        mode,
      };
    } catch (error: any) {
      const safeMsg = sanitizePaymentError(error.response?.data?.message || error.message);
      console.error('[Paystack Init Error]', safeMsg);
      if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
        throw new Error('Payment gateway timed out. Please try again.');
      }
      throw new Error(`Payment initialization failed: ${safeMsg}`);
    }
  }

  static async verifyPayment(reference: string) {
    const { secretKey, configured } = await this.getActiveKeys();

    if (!configured) {
      throw new Error('Payment verification unavailable: Paystack gateway is not configured.');
    }

    try {
      const response = await axios.get(
        `${this.baseURL}/transaction/verify/${encodeURIComponent(reference)}`,
        {
          headers: {
            Authorization: `Bearer ${secretKey}`,
          },
          timeout: 15000,
        }
      );

      if (!response.data?.status || !response.data?.data) {
        throw new Error('Transaction could not be verified with Paystack.');
      }

      return response.data.data;
    } catch (error: any) {
      const safeMsg = sanitizePaymentError(error.response?.data?.message || error.message);
      console.error('[Paystack Verify Error]', safeMsg);
      if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
        throw new Error('Payment verification timed out. Do not assume payment succeeded; please retry.');
      }
      throw new Error(`Payment verification failed: ${safeMsg}`);
    }
  }

  static async initiateRefund(params: InitiateRefundParams) {
    const { secretKey, configured } = await this.getActiveKeys();

    if (!configured) {
      throw new Error('Paystack gateway is not configured for refunds.');
    }

    const body: Record<string, any> = {
      transaction: params.transactionReference,
      currency: (params.currency || 'NGN').toUpperCase(),
    };

    if (params.amountKobo !== undefined) {
      body.amount = Math.round(params.amountKobo);
    }
    if (params.customerNote) body.customer_note = params.customerNote;
    if (params.merchantNote) body.merchant_note = params.merchantNote;

    try {
      const response = await axios.post(`${this.baseURL}/refund`, body, {
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
        timeout: 15000,
      });

      if (!response.data?.status) {
        throw new Error(response.data?.message || 'Paystack rejected refund request.');
      }

      return response.data.data;
    } catch (error: any) {
      const safeMsg = sanitizePaymentError(error.response?.data?.message || error.message);
      console.error('[Paystack Refund Error]', safeMsg);
      throw new Error(`Paystack refund failed: ${safeMsg}`);
    }
  }

  static async verifyWebhookSignature(rawPayload: string, signature?: string): Promise<boolean> {
    if (!signature || !rawPayload) return false;
    const { secretKey, configured } = await this.getActiveKeys();
    if (!configured) return false;

    const computedHash = crypto
      .createHmac('sha512', secretKey)
      .update(rawPayload)
      .digest('hex');

    const expectedBuf = Buffer.from(computedHash, 'utf8');
    const receivedBuf = Buffer.from(String(signature).trim(), 'utf8');

    if (expectedBuf.length !== receivedBuf.length) {
      return false;
    }

    return crypto.timingSafeEqual(expectedBuf, receivedBuf);
  }
}

export const paystackService = PaystackService;
