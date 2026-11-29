import { loadAuditTestEnv } from './auditDbGuard';

// Fail closed before any app module can create a Prisma client.
loadAuditTestEnv();

process.env.NODE_ENV = 'test';
process.env.PORT = process.env.PORT || '4000';

for (const key of [
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'OTP_PEPPER',
] as const) {
  if (!process.env[key] || process.env[key]!.length < 32) {
    throw new Error(`BLOCKED: ${key} must be at least 32 characters in .env.test.`);
  }
}

process.env.ACCESS_TOKEN_TTL = process.env.ACCESS_TOKEN_TTL || '15m';
process.env.REFRESH_TOKEN_TTL = process.env.REFRESH_TOKEN_TTL || '7d';
process.env.GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
process.env.OTP_TTL_SECONDS = process.env.OTP_TTL_SECONDS || '600';
process.env.OTP_MAX_ATTEMPTS = process.env.OTP_MAX_ATTEMPTS || '5';
process.env.PROTECTED_USER_IDS = process.env.PROTECTED_USER_IDS || '';
process.env.CORS_ALLOWED_ORIGINS = process.env.CORS_ALLOWED_ORIGINS || 'http://localhost:5173';
process.env.STORAGE_DRIVER = process.env.STORAGE_DRIVER || 'local';
process.env.LOCAL_STORAGE_DIR = process.env.LOCAL_STORAGE_DIR || './var/storage';
process.env.R2_ENABLED = 'false';
