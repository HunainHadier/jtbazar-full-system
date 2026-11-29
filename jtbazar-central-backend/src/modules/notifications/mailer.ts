import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../../config/env';

let transporter: Transporter | null = null;

export function isEmailDeliveryConfigured(): boolean {
  return (
    env.EMAIL_DELIVERY_ENABLED &&
    Boolean(env.SMTP_HOST.trim()) &&
    Boolean(env.SMTP_USER.trim()) &&
    Boolean(env.SMTP_PASSWORD)
  );
}

function getTransporter(): Transporter {
  if (!isEmailDeliveryConfigured()) {
    throw new Error('SMTP delivery is not configured. Set EMAIL_DELIVERY_ENABLED, SMTP_HOST, SMTP_USER and SMTP_PASSWORD.');
  }
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST.trim(),
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: {
        user: env.SMTP_USER.trim(),
        pass: env.SMTP_PASSWORD,
      },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }
  return transporter;
}

export interface OutboundEmail {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export async function sendEmail(message: OutboundEmail): Promise<void> {
  await getTransporter().sendMail({
    from: env.SMTP_FROM,
    to: message.to,
    subject: message.subject,
    text: message.text,
    html: message.html,
  });
}
