import type { Prisma } from '@prisma/client';
import { decryptSecret } from '../auth/crypto';

/**
 * Central JTBazar transactional email design.
 *
 * Every email delivered by the outbox worker is rendered through this module:
 * one branded layout (header/body/footer), purpose-specific copy and a
 * plain-text alternative. All dynamic values are escaped before HTML output.
 */

type DynamicValue = string | number | boolean | null | undefined;

export interface EmailDetail {
  label: string;
  value: DynamicValue;
}

interface EmailBody {
  heading: string;
  paragraphs: string[];
  details?: EmailDetail[];
  code?: string;
  codeCaption?: string;
  expirySeconds?: number;
  note?: string;
}

export interface RenderedEmail {
  template: string;
  subject: string;
  html: string;
  text: string;
}

const S = {
  outer: 'margin:0;padding:35px 15px;background:#f4f6f3;font-family:Arial,sans-serif;color:#26352d;',
  card: 'max-width:560px;width:100%;box-sizing:border-box;margin:auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e7ece7;',
  header: 'background:#173f32;padding:28px;text-align:center;',
  brand: 'margin:0;color:#ffffff;font-size:27px;',
  tagline: 'margin:8px 0 0;color:#d8e7dc;font-size:13px;',
  body: 'padding:35px 30px;text-align:center;',
  heading: 'color:#173f32;margin:0 0 15px;font-size:22px;line-height:1.35;',
  paragraph: 'color:#647168;line-height:1.7;font-size:14px;margin:0 0 12px;',
  codeBox: 'display:inline-block;background:#f0f5f1;border:1px dashed #173f32;border-radius:10px;padding:18px 30px;margin:20px 0;',
  code: 'font-size:32px;font-weight:bold;letter-spacing:9px;color:#173f32;',
  expiry: 'color:#647168;line-height:1.7;font-size:13px;',
  detailsBox: 'margin:22px 0;padding:14px 18px;background:#f7f9f7;border:1px solid #e7ece7;border-radius:10px;text-align:left;',
  detailRow: 'padding:5px 0;color:#647168;font-size:13px;line-height:1.5;',
  detailLabel: 'color:#173f32;font-weight:bold;',
  note: 'margin-top:25px;color:#89938c;font-size:12px;line-height:1.6;',
  footer: 'background:#f7f9f7;padding:18px;text-align:center;color:#89938c;font-size:12px;',
} as const;

/** Escape every dynamic value before it is placed into an HTML email. */
export function escapeHtml(value: DynamicValue): string {
  if (value === null || value === undefined) return '';
  let text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (text.length > 2000) text = `${text.slice(0, 2000)}…`;
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function minutesFrom(seconds?: number): number {
  const value = typeof seconds === 'number' && Number.isFinite(seconds) ? seconds : 600;
  return Math.max(1, Math.ceil(value / 60));
}

function renderLayout(body: EmailBody): { html: string; text: string } {
  const paragraphs = body.paragraphs.filter((line) => line.trim().length > 0);
  const details = (body.details ?? []).filter((detail) => detail.value !== null && detail.value !== undefined && String(detail.value).length > 0);

  const htmlParts: string[] = [
    '<!doctype html><html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<style type="text/css">@media only screen and (max-width:600px){' +
      '.jtb-outer{padding:16px 8px!important}.jtb-body{padding:26px 18px!important}' +
      '.jtb-code{font-size:26px!important;letter-spacing:5px!important}}</style>',
    '</head><body>',
    `<div class="jtb-outer" style="${S.outer}">`,
    `<div style="${S.card}">`,
    `<div style="${S.header}">`,
    `<h1 style="${S.brand}">JTBazar</h1>`,
    `<p style="${S.tagline}">Your marketplace, your choice</p>`,
    '</div>',
    `<div class="jtb-body" style="${S.body}">`,
    `<h2 style="${S.heading}">${escapeHtml(body.heading)}</h2>`,
  ];

  for (const paragraph of paragraphs) {
    htmlParts.push(`<p style="${S.paragraph}">${escapeHtml(paragraph)}</p>`);
  }

  if (body.code) {
    if (body.codeCaption) {
      htmlParts.push(`<p style="${S.paragraph}">${escapeHtml(body.codeCaption)}</p>`);
    }
    htmlParts.push(
      `<div style="${S.codeBox}"><span class="jtb-code" style="${S.code}">${escapeHtml(body.code)}</span></div>`,
    );
    htmlParts.push(
      `<p style="${S.expiry}">This code expires in ${minutesFrom(body.expirySeconds)} minutes and can only be used once.</p>`,
    );
  }

  if (details.length) {
    htmlParts.push(`<div style="${S.detailsBox}">`);
    for (const detail of details) {
      htmlParts.push(
        `<div style="${S.detailRow}"><span style="${S.detailLabel}">${escapeHtml(detail.label)}:</span> ${escapeHtml(detail.value)}</div>`,
      );
    }
    htmlParts.push('</div>');
  }

  if (body.note) {
    htmlParts.push(`<p style="${S.note}">${escapeHtml(body.note)}</p>`);
  }

  htmlParts.push('</div>', `<div style="${S.footer}">© JTBazar. All rights reserved.</div>`, '</div>', '</div>', '</body></html>');

  const textParts = ['JTBazar', 'Your marketplace, your choice', '', body.heading, ''];
  for (const paragraph of paragraphs) textParts.push(paragraph, '');
  if (body.code) {
    if (body.codeCaption) textParts.push(body.codeCaption, '');
    textParts.push(`Code: ${body.code}`);
    textParts.push(`This code expires in ${minutesFrom(body.expirySeconds)} minutes and can only be used once.`, '');
  }
  if (details.length) {
    textParts.push('Details:');
    for (const detail of details) textParts.push(`- ${detail.label}: ${String(detail.value)}`);
    textParts.push('');
  }
  if (body.note) textParts.push(body.note, '');
  textParts.push('© JTBazar. All rights reserved.');

  return { html: htmlParts.join(''), text: textParts.join('\n') };
}

function value(record: Record<string, unknown>, key: string): string {
  const raw = record[key];
  return typeof raw === 'string' ? raw : raw === undefined || raw === null ? '' : String(raw);
}

function otpBody(kind: string, code: string, expirySeconds?: number): EmailBody {
  const note = 'If you did not request this code, please ignore this email. Your account remains secure.';

  switch (kind) {
    case 'password_reset':
      return {
        heading: 'Reset Your Password',
        paragraphs: ['We received a request to reset your JTBazar password. Enter the six-digit code below to create a new password.'],
        code,
        expirySeconds,
        note: 'If you did not request a password reset, you can ignore this email. Your current password will stay unchanged.',
      };
    case 'email_verify':
      return {
        heading: 'Verify Your Email',
        paragraphs: ['Welcome to JTBazar! Use the six-digit code below to confirm your email address and finish setting up your account.'],
        code,
        expirySeconds,
        note,
      };
    case 'mfa':
      return {
        heading: 'Your Authenticator Verification Code',
        paragraphs: ['Use the six-digit code below to complete secure verification for your JTBazar account.'],
        code,
        expirySeconds,
        note: 'Never share this code with anyone. If you did not request it, ignore this email and contact support.',
      };
    case 'delivery':
      return {
        heading: 'Confirm Your Delivery',
        paragraphs: ['Give this six-digit code to your delivery driver to confirm that your order was handed over.'],
        code,
        expirySeconds,
        note: 'Only share this code when you have received your order. JTBazar staff will never ask for it by phone.',
      };
    case 'google_bridge':
    case 'password_verify':
      return {
        heading: 'Confirm Your Sign-In',
        paragraphs: ['Use the six-digit code below to confirm this action on your JTBazar account.'],
        code,
        expirySeconds,
        note,
      };
    default:
      return {
        heading: 'Your Verification Code',
        paragraphs: ['Welcome back to JTBazar! Use the six-digit code below to securely sign in to your account.'],
        code,
        expirySeconds,
        note,
      };
  }
}

const otpSubjects: Record<string, string> = {
  login_otp: 'Your JTBazar verification code',
  email_verify: 'Verify your JTBazar email',
  password_reset: 'Reset your JTBazar password',
  password_verify: 'Confirm your JTBazar sign-in',
  mfa: 'Your JTBazar authenticator code',
  delivery: 'Your JTBazar delivery verification code',
  google_bridge: 'Confirm your JTBazar sign-in',
};

function eventBody(event: string, record: Record<string, unknown>): EmailBody | null {
  const orderNumber = value(record, 'order_number') || value(record, 'orderNumber');
  const orderId = value(record, 'order_id');
  const status = value(record, 'status');
  const amount = value(record, 'amount') || value(record, 'total') || value(record, 'total_amount');
  const reason = value(record, 'reason');
  const message = value(record, 'message');
  const title = value(record, 'title');

  switch (event) {
    case 'order_placed':
      return {
        heading: 'Your Order Is Confirmed',
        paragraphs: ['Thank you for shopping with JTBazar. We have received your order and will keep you updated as it moves forward.'],
        details: [
          { label: 'Order number', value: orderNumber || orderId },
          { label: 'Platform', value: value(record, 'platform') },
          { label: 'Items', value: value(record, 'item_count') },
          { label: 'Total', value: amount },
        ],
        note: 'You can review your order any time in your JTBazar account.',
      };
    case 'order_status':
    case 'order_status_updated':
      return {
        heading: 'Your Order Status Has Changed',
        paragraphs: ['There is an update on your JTBazar order.'],
        details: [
          { label: 'Order number', value: orderNumber || orderId },
          { label: 'New status', value: status },
        ],
        note: 'Open your JTBazar account to see the full order details.',
      };
    case 'order_cancelled':
    case 'cancellation':
      return {
        heading: 'Your Order Was Cancelled',
        paragraphs: ['Your JTBazar order has been cancelled.'],
        details: [
          { label: 'Order number', value: orderNumber || orderId },
          { label: 'Reason', value: reason },
        ],
        note: 'If you believe this was a mistake, contact JTBazar support.',
      };
    case 'refund':
    case 'refund_updated':
      return {
        heading: 'Your Refund Update',
        paragraphs: ['We have an update about your refund for a JTBazar order.'],
        details: [
          { label: 'Order number', value: orderNumber || orderId },
          { label: 'Refund status', value: status },
          { label: 'Amount', value: amount },
        ],
        note: 'Refunds are returned to the original payment method after approval.',
      };
    case 'welcome':
    case 'registration':
      return {
        heading: 'Welcome to JTBazar',
        paragraphs: ['Your JTBazar account is ready. Explore the marketplace and enjoy shopping your way.'],
        details: [{ label: 'Name', value: value(record, 'name') }],
        note: 'Keep your account secure and never share your sign-in codes.',
      };
    case 'password_changed':
      return {
        heading: 'Your Password Was Changed',
        paragraphs: ['The password for your JTBazar account was changed successfully.'],
        note: 'If this was not you, contact JTBazar support immediately.',
      };
    case 'security_notification':
    case 'account_security':
      return {
        heading: title || 'Important Account Security Notice',
        paragraphs: [message || 'There was a security-related change on your JTBazar account.'],
        note: 'If this was not you, contact JTBazar support immediately.',
      };
    case 'vendor_notification':
      return {
        heading: title || 'JTBazar Seller Update',
        paragraphs: [message || 'There is an update about your JTBazar seller account.'],
        note: 'Open your seller dashboard for full details.',
      };
    case 'seller_approved':
      return {
        heading: 'Your Seller Application Was Approved',
        paragraphs: [message || 'Your seller application has been approved.'],
        details: [{ label: 'Seller', value: value(record, 'name') }],
        note: 'Open your vendor dashboard to manage your shop and products.',
      };
    case 'seller_rejected':
      return {
        heading: 'Your Seller Application Needs an Update',
        paragraphs: [message || 'Your seller application was not approved.'],
        details: [{ label: 'Seller', value: value(record, 'name') }],
        note: 'Contact JTBazar support if you need help understanding this decision.',
      };
    case 'admin_notification':
      return {
        heading: title || 'JTBazar Admin Update',
        paragraphs: [message || 'There is an update for your JTBazar admin account.'],
        note: 'Open the admin dashboard for full details.',
      };
    case 'support_ticket_created':
      return {
        heading: 'We Received Your Support Request',
        paragraphs: ['Thanks for reaching out. The JTBazar support team has your request and will reply here.'],
        details: [
          { label: 'Ticket', value: value(record, 'ticket_id') },
          { label: 'Subject', value: value(record, 'ticket_subject') },
          { label: 'Request type', value: value(record, 'ticket_kind') },
        ],
        note: 'You do not need to reply to this email to track your request.',
      };
    case 'support_reply':
      return {
        heading: 'A Reply From JTBazar Support',
        paragraphs: [message || 'There is a new reply on your JTBazar support request.'],
        details: [{ label: 'Ticket', value: value(record, 'ticket_id') }],
        note: 'Open your JTBazar account to continue the conversation.',
      };
    case 'delivery_otp':
      return {
        heading: 'Delivery Verification Requested',
        paragraphs: ['A delivery verification was requested for your JTBazar order. Follow the verification steps shown in your account to complete handover.'],
        details: [
          { label: 'Order number', value: orderNumber || value(record, 'order_number') || orderId },
          { label: 'Platform', value: value(record, 'platform') },
        ],
        note: 'If you did not request this verification, ignore this email. Your order remains secure.',
      };
    default:
      return null;
  }
}

function asRecord(value: Prisma.JsonValue | null): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * Render an outbox row into a branded HTML email plus its plain-text alternative.
 * OTP codes are read from the encrypted outbox payload only; cleartext codes are
 * never stored, logged or accepted from another payload field.
 */
export function renderEmail(payload: Prisma.JsonValue | null, fallbackSubject?: string | null): RenderedEmail {
  const record = asRecord(payload);
  const encryptedCode = typeof record.encryptedCode === 'string' ? record.encryptedCode : '';

  if (encryptedCode) {
    const code = decryptSecret(encryptedCode);
    const kind = value(record, 'purpose').trim().toLowerCase().replaceAll(' ', '_');
    const seconds = typeof record.expiresInSeconds === 'number' ? record.expiresInSeconds : undefined;
    const body = otpBody(kind, code, seconds);
    const rendered = renderLayout(body);
    return {
      template: `otp:${kind || 'generic'}`,
      subject: otpSubjects[kind] ?? 'Your JTBazar verification code',
      ...rendered,
    };
  }

  const event = value(record, 'event').trim().toLowerCase();
  const legacyMessage = !event && typeof record.message === 'string' ? 'support_reply' : '';
  const resolvedEvent = event || legacyMessage;
  const body = eventBody(resolvedEvent, record) ?? {
    heading: 'A JTBazar Update',
    paragraphs: [value(record, 'message') || 'There is an update about your JTBazar account.'],
    note: 'If you did not expect this email, you can safely ignore it.',
  };
  const rendered = renderLayout(body);
  return {
    template: `event:${resolvedEvent || 'generic'}`,
    subject: fallbackSubject?.trim() || 'Your JTBazar account update',
    ...rendered,
  };
}
