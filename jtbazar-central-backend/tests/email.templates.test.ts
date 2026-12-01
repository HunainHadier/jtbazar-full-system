import type { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { encryptSecret } from '../src/modules/auth/crypto';
import { escapeHtml, renderEmail } from '../src/modules/notifications/templates';

function otpPayload(purpose: string, code = '482913', expiresInSeconds = 600): Prisma.JsonObject {
  return { purpose, encryptedCode: encryptSecret(code), expiresInSeconds };
}

describe('JTBazar branded email templates', () => {
  it('uses the shared branding on every template', () => {
    const samples = [
      renderEmail(otpPayload('LOGIN_OTP')),
      renderEmail(otpPayload('PASSWORD_RESET')),
      renderEmail({ event: 'order_placed', order_number: 'JT-20261130-ABC', total: 1250 }),
      renderEmail({ event: 'welcome', name: 'Ayesha' }),
      renderEmail({ event: 'security_notification', title: 'New sign-in' }),
    ];

    for (const email of samples) {
      expect(email.html).toContain('background:#f4f6f3');
      expect(email.html).toContain('font-family:Arial,sans-serif');
      expect(email.html).toContain('background:#173f32');
      expect(email.html).toContain('Your marketplace, your choice');
      expect(email.html).toContain('border:1px solid #e7ece7');
      expect(email.html).toContain('© JTBazar. All rights reserved.');
      expect(email.text).toContain('JTBazar');
      expect(email.text).not.toContain('<div');
    }
  });

  it('renders the login OTP from the encrypted outbox payload', () => {
    const email = renderEmail(otpPayload('LOGIN_OTP', '135790'));

    expect(email.template).toBe('otp:login_otp');
    expect(email.subject).toBe('Your JTBazar verification code');
    expect(email.html).toContain('135790');
    expect(email.html).toContain('Your Verification Code');
    expect(email.html).toContain('can only be used once');
    expect(email.text).toContain('Code: 135790');
    expect(email.text).not.toContain('<span');
  });

  it('renders the password reset OTP with reset-specific copy', () => {
    const email = renderEmail(otpPayload('PASSWORD_RESET', '246801'));

    expect(email.template).toBe('otp:password_reset');
    expect(email.subject).toBe('Reset your JTBazar password');
    expect(email.html).toContain('Reset Your Password');
    expect(email.html).toContain('246801');
    expect(email.text).toContain('Your current password will stay unchanged.');
  });

  it('escapes dynamic HTML values and keeps the plain text readable', () => {
    const injection = '<script>alert("x")</script> & \'onload\'';
    const email = renderEmail({ event: 'support_reply', ticket_id: injection, message: injection }, 'JTBazar support: test');

    expect(email.html).toContain(escapeHtml(injection));
    expect(email.html).not.toContain('<script>');
    expect(email.html).not.toContain('"onload"');
    expect(email.text).toContain(injection);
    expect(email.subject).toBe('JTBazar support: test');
  });

  it('renders order, welcome and security details without using OTP copy', () => {
    const order = renderEmail({
      event: 'order_placed',
      order_id: 'order-1',
      order_number: 'JT-20261130-XYZ',
      total: 2450,
      item_count: 3,
      platform: 'website',
    });
    expect(order.html).toContain('Your Order Is Confirmed');
    expect(order.html).toContain('JT-20261130-XYZ');
    expect(order.html).toContain('2450');
    expect(order.html).not.toContain('six-digit code');

    const welcome = renderEmail({ event: 'welcome', name: 'Ayesha' }, 'Welcome to JTBazar');
    expect(welcome.html).toContain('Welcome to JTBazar');
    expect(welcome.html).toContain('Ayesha');

    const security = renderEmail({ event: 'password_changed' }, 'Your password was changed');
    expect(security.html).toContain('Your Password Was Changed');
    expect(security.subject).toBe('Your password was changed');
    expect(security.html).not.toContain('Verification Code');
  });

  it('renders refund, cancellation and vendor/admin events with their own details', () => {
    const refund = renderEmail({ event: 'refund', order_number: 'JT-REFUND-1', status: 'APPROVED', amount: 500 }, 'Refund updated');
    expect(refund.html).toContain('Your Refund Update');
    expect(refund.html).toContain('APPROVED');
    expect(refund.html).toContain('500');

    const cancellation = renderEmail({ event: 'order_cancelled', order_number: 'JT-CANCEL-1', reason: 'Requested by customer' });
    expect(cancellation.html).toContain('Your Order Was Cancelled');
    expect(cancellation.html).toContain('Requested by customer');

    const vendor = renderEmail({ event: 'vendor_notification', title: 'Payout ready', message: 'Your payout is ready.' });
    expect(vendor.html).toContain('Payout ready');
    expect(vendor.text).toContain('Your payout is ready.');

    const admin = renderEmail({ event: 'admin_notification', title: 'Review queue', message: 'New tickets pending.' });
    expect(admin.html).toContain('Review queue');
    expect(admin.text).toContain('New tickets pending.');
  });

  it('renders seller approval and rejection messages with the reviewed outcome', () => {
    const approved = renderEmail({ event: 'seller_approved', name: 'Shop owner' });
    expect(approved.html).toContain('Your Seller Application Was Approved');
    expect(approved.text).toContain('Shop owner');
    const rejected = renderEmail({ event: 'seller_rejected', name: 'Shop owner', message: 'Please provide a clearer business document.' });
    expect(rejected.html).toContain('Your Seller Application Needs an Update');
    expect(rejected.text).toContain('Please provide a clearer business document.');
  });

  it('never decrypts or displays a code supplied outside encryptedCode', () => {
    const email = renderEmail({ event: 'order_placed', code: '123456', encryptedCode: '' });
    expect(email.html).not.toContain('123456');
    expect(email.template).toBe('event:order_placed');
  });
});
