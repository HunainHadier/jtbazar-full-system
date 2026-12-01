import 'dotenv/config';
import { z } from 'zod';

const booleanFromString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),

  DATABASE_URL: z
    .url()
    .refine((value) => value.startsWith('mysql://'), {
      message: 'DATABASE_URL must be a mysql:// URL',
    }),

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  OTP_PEPPER: z.string().min(32, 'OTP_PEPPER must be at least 32 characters'),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL: z.string().default('7d'),
  GOOGLE_CLIENT_ID: z.string().optional().default(''),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(''),
  OTP_TTL_SECONDS: z.coerce.number().int().positive().default(600),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),

  // Email delivery is opt-in. Credentials never enter business responses or logs.
  EMAIL_DELIVERY_ENABLED: booleanFromString,
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: booleanFromString,
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASSWORD: z.string().optional().default(''),
  SMTP_FROM: z.string().default('JTBazar <no-reply@localhost>'),
  OUTBOX_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(15_000),
  OUTBOX_BATCH_SIZE: z.coerce.number().int().positive().max(100).default(20),

  PROTECTED_USER_IDS: z.string().optional().default(''),

  CORS_ALLOWED_ORIGINS: z.string().default(''),
  SOCKET_ALLOWED_ORIGINS: z.string().default(''),
  REDIS_URL: z.string().optional().default(''),

  STORAGE_DRIVER: z.enum(['local', 'r2']).default('local'),
  LOCAL_STORAGE_DIR: z.string().default('./var/storage'),
  STORAGE_CLEANUP_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(15_000),
  STORAGE_CLEANUP_BATCH_SIZE: z.coerce.number().int().positive().max(100).default(20),
  STORAGE_CLEANUP_MAX_ATTEMPTS: z.coerce.number().int().positive().max(20).default(5),

  R2_ENABLED: booleanFromString,
  R2_ACCOUNT_ID: z.string().optional().default(''),
  R2_ACCESS_KEY_ID: z.string().optional().default(''),
  R2_SECRET_ACCESS_KEY: z.string().optional().default(''),
  R2_BUCKET: z.string().optional().default(''),
  R2_PUBLIC_BASE_URL: z.string().optional().default(''),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
  throw new Error(`Invalid environment configuration:\n${issues.join('\n')}`);
}

export const env = parsed.data;
