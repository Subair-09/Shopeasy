import axios from 'axios';
import crypto from 'crypto';
import { ENV } from '../config/env';
import { StoreSettings } from '../models/StoreSettings';

export interface InitializePaymentParams {
  email: string;
  amountKobo: number;
  reference: string;
  callbackUrl?: string;
  metadata?: Record<string, any>;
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

export class PaystackService {
  private static baseURL = 'https://api.paystack.co';

  /**
   * Resolves the active Paystack keys from MongoDB StoreSettings (Admin Dashboard)
   * or falls back to backend environment variables.
   */
  static async getActiveKeys(): Promise<{
    secretKey: string;
    publicKey: string;
    configured: boolean;
    mode: 'live' | 'test' | 'unconfigured';
  }> {
    let secretKey = '';
    let publicKey = '';

    // 1. Prefer keys explicitly saved in Admin Dashboard → Settings → Paystack Gateway
    const settings = await StoreSettings.findOne().select('paystackSecretKey paystackPublicKey');
    if (settings?.paystackSecretKey && !isPlaceholderKey(settings.paystackSecretKey)) {
      secretKey = settings.paystackSecretKey.trim();
    }
    if (settings?.paystackPublicKey && !isPlaceholderKey(settings.paystackPublicKey)) {
      publicKey = settings.paystackPublicKey.trim();
    }

    // 2. Fallback to environment variables if not set in Admin Settings
    if (!secretKey && !isPlaceholderKey(ENV.PAYSTACK_SECRET_KEY)) {
      secretKey = ENV.PAYSTACK_SECRET_KEY.trim();
    }
    if (!publicKey && !isPlaceholderKey(ENV.PAYSTACK_PUBLIC_KEY)) {
      publicKey = ENV.PAYSTACK_PUBLIC_KEY.trim();
    }

    const configured = Boolean(secretKey && (secretKey.startsWith('sk_test_') || secretKey.startsWith('sk_live_')));
    const mode: 'live' | 'test' | 'unconfigured' = !configured
      ? 'unconfigured'
      : secretKey.startsWith('sk_live_')
      ? 'live'
      : 'test';

    return { secretKey, publicKey, configured, mode };
  }

  static async initializePayment(params: InitializePaymentParams) {
    const { secretKey, publicKey, configured } = await this.getActiveKeys();

    if (!configured) {
      throw new Error(
        'Paystack is not configured yet. Please add your Paystack Secret Key (sk_test_... or sk_live_...) in Admin Dashboard → Settings → Paystack Gateway or in Vercel Environment Variables.'
      );
    }

    const amountInt = Math.round(params.amountKobo);
    if (!Number.isFinite(amountInt) || amountInt < 100) {
      throw new Error('Order amount must be at least ₦1.00 (100 kobo) for Paystack checkout.');
    }

    try {
      const response = await axios.post(
        `${this.baseURL}/transaction/initialize`,
        {
          email: params.email,
          amount: amountInt,
          currency: 'NGN',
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
        throw new Error(response.data?.message || 'Paystack failed to initialize transaction.');
      }

      return {
        ...response.data.data,
        publicKey,
      };
    } catch (error: any) {
      const apiMsg = error.response?.data?.message || error.message;
      console.error('[Paystack Init Error]', apiMsg);
      throw new Error(`Paystack initialization failed: ${apiMsg}`);
    }
  }

  static async verifyPayment(reference: string) {
    const { secretKey, configured } = await this.getActiveKeys();

    if (!configured) {
      throw new Error(
        'Paystack Secret Key is not configured. Cannot verify transaction.'
      );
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
        throw new Error(response.data?.message || 'Unable to verify Paystack transaction.');
      }

      return response.data.data;
    } catch (error: any) {
      const apiMsg = error.response?.data?.message || error.message;
      console.error('[Paystack Verify Error]', apiMsg);
      throw new Error(`Paystack verification failed: ${apiMsg}`);
    }
  }

  static async verifyWebhookSignature(rawPayload: string, signature?: string): Promise<boolean> {
    if (!signature || !rawPayload) return false;
    const { secretKey, configured } = await this.getActiveKeys();
    if (!configured) return false;

    const hash = crypto
      .createHmac('sha512', secretKey)
      .update(rawPayload)
      .digest('hex');

    try {
      return crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(signature));
    } catch {
      return false;
    }
  }
}

export const paystackService = PaystackService;
