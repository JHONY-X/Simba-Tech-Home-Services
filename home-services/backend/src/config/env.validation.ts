import { z } from 'zod';

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1, 'is required'),
  DIRECT_URL: z.string().optional(),
  JWT_SECRET: z.string().min(32, 'must contain at least 32 characters'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(30),
  CORS_ORIGINS: z.string().default('http://localhost:5173,http://localhost:3000'),
  OTP_MODE: z.enum(['mock', 'sms']).default('mock'),
  OTP_TTL_MINUTES: z.coerce.number().int().positive().default(5),
  OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().positive().default(60),
  OTP_RESEND_LIMIT: z.coerce.number().int().positive().default(5),
  UPLOAD_MAX_MB: z.coerce.number().int().positive().max(10).default(10),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  SEED_ADMIN_PASSWORD: z.string().min(8).optional(),
  SEED_CUSTOMER_PASSWORD: z.string().min(8).optional(),
  SEED_PROVIDER_PASSWORD: z.string().min(8).optional(),
  SEED_COMPANY_PASSWORD: z.string().min(8).optional(),
});

export function validateEnv(config: Record<string, unknown>): Record<string, unknown> {
  const result = environmentSchema.safeParse(config);
  if (!result.success) {
    const details = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return result.data;
}
