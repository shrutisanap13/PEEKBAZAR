import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export const config = {
  env: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT || 3001),
  dbPath: process.env.DATABASE_PATH
    ? path.resolve(process.cwd(), process.env.DATABASE_PATH)
    : path.resolve(process.cwd(), 'data', 'peekbazar.sqlite'),
  uploadDir: process.env.UPLOAD_DIR
    ? path.resolve(process.cwd(), process.env.UPLOAD_DIR)
    : path.resolve(process.cwd(), 'data', 'uploads'),
  documentDir: process.env.DOCUMENT_DIR
    ? path.resolve(process.cwd(), process.env.DOCUMENT_DIR)
    : path.resolve(process.cwd(), 'data', 'documents'),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  sessionTtlMs: Number(process.env.SESSION_TTL_HOURS || 168) * 60 * 60 * 1000, // 7 days default
  otpTtlMs: 5 * 60 * 1000, // 5 minutes
  otpCooldownMs: 45 * 1000, // 45 seconds
  otpMaxAttempts: 5,
  listingExpiryDays: Number(process.env.LISTING_EXPIRY_DAYS || 30),
  maxUploadBytes: 5 * 1024 * 1024, // 5 MB
  allowedOrigins: (process.env.CORS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  // Never expose dev OTP in production or when explicitly disabled
  exposeDevOtp:
    process.env.NODE_ENV !== 'production' &&
    process.env.EXPOSE_DEV_OTP !== 'false' &&
    !process.env.SMS_PROVIDER_API_KEY,
  cookieName: 'pb_session',
};
