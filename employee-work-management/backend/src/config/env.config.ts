export interface AppEnvConfig {
  nodeEnv: string;
  port: number;
  corsOrigin: string;
  jwtAccessSecret: string;
  jwtAccessTtlSeconds: number;
  sessionRefreshTtlDays: number;
  otpHmacPepper: string;
  otpTtlSeconds: number;
  otpMaxAttempts: number;
  otpResendCooldownSeconds: number;
  otpRateLimitMaxRequests: number;
  otpRateLimitWindowSeconds: number;
  smsProvider: 'mock' | 'webhook';
  smsWebhookUrl: string;
  smsWebhookApiKey: string;
  smsSenderId: string;
  allowInitialSuperAdminBootstrap: boolean;
  superAdminSetupToken: string;
}

const DEV_JWT_FALLBACK = 'DEV_ONLY_FALLBACK_JWT_SECRET_DO_NOT_USE_IN_PRODUCTION_64CHARS';
const DEV_PEPPER_FALLBACK = 'DEV_ONLY_FALLBACK_OTP_PEPPER_DO_NOT_USE_IN_PRODUCTION_64CHARS';

export function loadAppConfig(): AppEnvConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const isProd = nodeEnv === 'production';

  const jwtAccessSecret = process.env.JWT_ACCESS_SECRET || (isProd ? '' : DEV_JWT_FALLBACK);
  const otpHmacPepper = process.env.OTP_HMAC_PEPPER || (isProd ? '' : DEV_PEPPER_FALLBACK);
  const smsProviderRaw = (process.env.SMS_PROVIDER || 'mock').toLowerCase();
  const smsProvider: 'mock' | 'webhook' = smsProviderRaw === 'webhook' ? 'webhook' : 'mock';

  if (isProd) {
    if (!jwtAccessSecret || jwtAccessSecret.length < 32 || jwtAccessSecret.includes('CHANGE_ME')) {
      throw new Error('SECURITY FATAL: JWT_ACCESS_SECRET must be at least 32 characters in production.');
    }
    if (!otpHmacPepper || otpHmacPepper.length < 32 || otpHmacPepper.includes('CHANGE_ME')) {
      throw new Error('SECURITY FATAL: OTP_HMAC_PEPPER must be at least 32 characters in production.');
    }
    if (smsProvider === 'mock') {
      throw new Error('SECURITY FATAL: SMS_PROVIDER=mock is disallowed in production.');
    }
  }

  return {
    nodeEnv,
    port: Number(process.env.PORT || 4000),
    corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:3000',
    jwtAccessSecret,
    jwtAccessTtlSeconds: Number(process.env.JWT_ACCESS_TTL_SECONDS || 900),
    sessionRefreshTtlDays: Number(process.env.SESSION_REFRESH_TTL_DAYS || 7),
    otpHmacPepper,
    otpTtlSeconds: Number(process.env.OTP_TTL_SECONDS || 300),
    otpMaxAttempts: Number(process.env.OTP_MAX_ATTEMPTS || 5),
    otpResendCooldownSeconds: Number(process.env.OTP_RESEND_COOLDOWN_SECONDS || 60),
    otpRateLimitMaxRequests: Number(process.env.OTP_RATE_LIMIT_MAX_REQUESTS || 5),
    otpRateLimitWindowSeconds: Number(process.env.OTP_RATE_LIMIT_WINDOW_SECONDS || 900),
    smsProvider,
    smsWebhookUrl: process.env.SMS_WEBHOOK_URL || '',
    smsWebhookApiKey: process.env.SMS_WEBHOOK_API_KEY || '',
    smsSenderId: process.env.SMS_SENDER_ID || 'EWMSYS',
    allowInitialSuperAdminBootstrap: process.env.ALLOW_INITIAL_SUPER_ADMIN_BOOTSTRAP === 'true',
    superAdminSetupToken: process.env.SUPER_ADMIN_SETUP_TOKEN || ''
  };
}
