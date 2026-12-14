import dotenv from 'dotenv';
dotenv.config();

export const ENV = {
  PORT: process.env.PORT || '5000',
  NODE_ENV: process.env.NODE_ENV || 'development',
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/shopeasy',
  JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET || 'shopeasy_super_secret_jwt_access_key_2026_x7a9',
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET || 'shopeasy_super_secret_jwt_refresh_key_2026_q2b1',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '1d',
  JWT_REFRESH_EXPIRES_IN: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME || '',
  CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY || '',
  CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET || '',
  // Paystack (configure in Vercel Environment Variables for production isolation)
  PAYSTACK_SECRET_KEY: process.env.PAYSTACK_SECRET_KEY || '',
  PAYSTACK_PUBLIC_KEY: process.env.PAYSTACK_PUBLIC_KEY || '',
  ENFORCE_LIVE_PAYSTACK: process.env.ENFORCE_LIVE_PAYSTACK === 'true',
  ENFORCE_ENV_ONLY_PAYSTACK: process.env.ENFORCE_ENV_ONLY_PAYSTACK === 'true',
  ENFORCE_HTTPS: process.env.ENFORCE_HTTPS === 'true',
  PAYMENT_ENCRYPTION_KEY: process.env.PAYMENT_ENCRYPTION_KEY || '',
  // Upstash Redis REST API (optional; falls back automatically to MongoDB Atlas distributed locks/rate-limits)
  UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL || '',
  UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN || '',
  // Resend Transactional Email (strictly via environment variable — no hardcoded fallback)
  RESEND_API_KEY: process.env.RESEND_API_KEY || '',
  EMAIL_FROM: process.env.EMAIL_FROM || 'Medicare <noreply@medicare.name.ng>',
  // Google Maps & Places API (server-side proxy key — configure in Vercel Environment Variables)
  GOOGLE_MAPS_API_KEY: process.env.GOOGLE_MAPS_API_KEY || '',
  FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:5173',
  ADMIN_URL: process.env.ADMIN_URL || 'http://localhost:5173',
};
