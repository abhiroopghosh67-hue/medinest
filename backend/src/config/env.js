import dotenv from 'dotenv';

dotenv.config();

const parseOrigins = (raw) =>
  (raw || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT || 5000),
  corsOrigins: parseOrigins(process.env.CORS_ORIGINS),
  firebase: {
    projectId: process.env.FIREBASE_PROJECT_ID || 'medinext-b01ab',
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL || '',
    privateKey: (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || 'medinext-b01ab.firebasestorage.app',
    credentialsPath: process.env.GOOGLE_APPLICATION_CREDENTIALS || '',
  },
  mainAdmin: {
    email: process.env.MAIN_ADMIN_EMAIL || '',
    password: process.env.MAIN_ADMIN_PASSWORD || '',
    name: process.env.MAIN_ADMIN_NAME || 'MediNest Main Admin',
  },
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'MediNest Hospital <abhiroopghosh67@gmail.com>',
  },
  whatsapp: {
    enabled: process.env.WHATSAPP_API_ENABLED === 'true',
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN || '',
  },
  razorpay: {
    enabled: process.env.RAZORPAY_ENABLED === 'true',
    keyId: process.env.RAZORPAY_KEY_ID || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET || '',
  },
};
