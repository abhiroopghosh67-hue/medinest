import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

export function getEmailStatus() {
  return {
    configured: Boolean(env.smtp.host && env.smtp.user && env.smtp.pass),
    host: env.smtp.host || 'Not configured',
    from: env.smtp.from,
  };
}

export function getWhatsAppStatus() {
  return {
    configured: Boolean(env.whatsapp.enabled && env.whatsapp.phoneNumberId && env.whatsapp.accessToken),
    enabled: env.whatsapp.enabled,
    message:
      env.whatsapp.enabled && env.whatsapp.phoneNumberId && env.whatsapp.accessToken
        ? 'WhatsApp Cloud API connected.'
        : 'Awaiting WhatsApp Business API credentials.',
  };
}

export async function sendEmailIfConfigured({ to, subject, text, html }) {
  const status = getEmailStatus();
  if (!status.configured || !to) {
    return { sent: false, reason: 'SMTP credentials not configured or missing recipient.' };
  }
  const transporter = nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.secure,
    auth: {
      user: env.smtp.user,
      pass: env.smtp.pass,
    },
  });
  await transporter.sendMail({
    from: env.smtp.from,
    to,
    subject,
    text,
    html,
  });
  return { sent: true };
}
