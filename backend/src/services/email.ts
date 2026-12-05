import axios from 'axios';
import { ENV } from '../config/env';

export class EmailService {
  static async sendEmail(to: string, subject: string, html: string): Promise<{ success: boolean; error?: string }> {
    if (!ENV.RESEND_API_KEY || ENV.RESEND_API_KEY.includes('dummy')) {
      console.warn('[Email Service] RESEND_API_KEY is not configured in environment variables.');
      return {
        success: false,
        error: 'Email service is not configured. Please set RESEND_API_KEY in backend environment variables.',
      };
    }

    try {
      const res = await axios.post(
        'https://api.resend.com/emails',
        {
          from: ENV.EMAIL_FROM || 'Medicare <noreply@medicare.name.ng>',
          to: [to],
          subject,
          html,
        },
        {
          headers: {
            Authorization: `Bearer ${ENV.RESEND_API_KEY}`,
            'Content-Type': 'application/json',
          },
        }
      );
      console.log(`[Resend Email Sent] ID: ${res.data?.id} to ${to}`);
      return { success: true };
    } catch (error: any) {
      const errorMsg = error.response?.data?.message || error.message;
      console.error('[Resend Email Error]', errorMsg);
      return { success: false, error: errorMsg };
    }
  }

  static async sendOTPEmail(email: string, otpCode: string, name?: string): Promise<{ success: boolean; error?: string }> {
    const greeting = name ? `Hello ${name},` : 'Hello,';
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 32px 24px; background-color: #FFFFFF; border-radius: 16px; border: 1px solid #E8E7F0;">
        <div style="text-align: center; margin-bottom: 24px;">
          <h1 style="color: #5135ED; font-size: 26px; font-weight: 800; margin: 0; letter-spacing: -0.5px;">ShopEasy</h1>
          <p style="color: #77778D; font-size: 13px; margin: 4px 0 0;">Shop Smart. Live Better.</p>
        </div>
        <div style="background-color: #F7F7FC; border-radius: 12px; padding: 24px; text-align: center; margin-bottom: 24px;">
          <p style="color: #15152D; font-size: 15px; font-weight: 600; margin: 0 0 8px;">${greeting}</p>
          <p style="color: #77778D; font-size: 13px; margin: 0 0 20px; line-height: 1.5;">
            Use the verification code below to complete your authentication on ShopEasy:
          </p>
          <div style="background-color: #EEEAFE; border-radius: 12px; padding: 16px 24px; display: inline-block; letter-spacing: 8px; font-size: 32px; font-weight: 900; color: #5135ED; margin: 0 auto;">
            ${otpCode}
          </div>
          <p style="color: #E94B59; font-size: 12px; font-weight: 600; margin: 16px 0 0;">
            Code expires in 10 minutes
          </p>
        </div>
        <p style="color: #77778D; font-size: 12px; line-height: 1.5; margin: 0 0 16px; text-align: center;">
          If you did not request this verification code, please ignore this email or contact support if you suspect unauthorized access.
        </p>
        <div style="border-top: 1px solid #E8E7F0; padding-top: 16px; text-align: center;">
          <p style="color: #A0A0B0; font-size: 11px; margin: 0;">© 2026 ShopEasy Inc. All rights reserved.</p>
        </div>
      </div>
    `;

    return this.sendEmail(email, `${otpCode} is your ShopEasy Verification Code`, html);
  }

  static async sendOrderConfirmation(email: string, orderId: string, amount: string) {
    const html = `
      <div style="font-family: sans-serif; padding: 20px; color: #15152D;">
        <h2 style="color: #5135ED;">Order Confirmed!</h2>
        <p>Thank you for shopping with ShopEasy.</p>
        <p>Your Order <strong>#${orderId}</strong> for <strong>${amount}</strong> has been received and is being prepared.</p>
        <p>Best regards,<br/>The ShopEasy Team</p>
      </div>
    `;
    return this.sendEmail(email, `Order Confirmation #${orderId} - ShopEasy`, html);
  }

  static async sendStatusUpdate(email: string, orderId: string, status: string) {
    const html = `
      <div style="font-family: sans-serif; padding: 20px; color: #15152D;">
        <h2 style="color: #5135ED;">Order Status Update</h2>
        <p>Your Order <strong>#${orderId}</strong> status is now: <strong style="color: #5135ED;">${status}</strong>.</p>
        <p>Track your shipment directly in the ShopEasy mobile app.</p>
      </div>
    `;
    return this.sendEmail(email, `Update on Order #${orderId}: ${status}`, html);
  }
}
