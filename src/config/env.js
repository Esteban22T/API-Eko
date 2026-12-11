import 'dotenv/config';

const parseCorsOrigins = (rawOrigin) => {
  if (!rawOrigin || rawOrigin.trim() === '*') return '*';
  return rawOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
};

const parseBoolean = (value, defaultValue = false) => {
  if (value === undefined || value === null || value.trim() === '') {
    return defaultValue;
  }
  return ['true', '1', 'yes', 'on'].includes(value.trim().toLowerCase());
};

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 3000,
  databaseUrl: process.env.DATABASE_URL || '',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  corsOrigin: parseCorsOrigins(process.env.CORS_ORIGIN),
  appTimezone: process.env.APP_TIMEZONE || 'America/Bogota',
  smtpHost: process.env.SMTP_HOST || '',
  smtpPort: Number(process.env.SMTP_PORT) || 587,
  smtpSecure: parseBoolean(process.env.SMTP_SECURE),
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  mailFrom: process.env.MAIL_FROM || '',
  devExposeResetCode: parseBoolean(process.env.DEV_EXPOSE_RESET_CODE),
};

export function assertRequiredEnv() {
  if (!env.databaseUrl) {
    throw new Error('Falta la variable de entorno DATABASE_URL.');
  }
  if (!env.jwtSecret) {
    throw new Error('Falta la variable de entorno JWT_SECRET.');
  }
}
