import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import {
  CampaignStatus,
  CampaignType,
  ChallengeKind,
  OutboxChannel,
  PromotionStatus,
  type Prisma,
} from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/config/database';
import { env } from '../src/config/env';
import { decryptSecret, normalizeRecoveryCode, sha256Hex } from '../src/modules/auth/crypto';
import { signAccessToken } from '../src/modules/auth/tokens';
import { totpAt } from '../src/modules/auth/totp';
import { cleanup, seed } from './seed';

const app = createApp();
const PASSWORD = 'AuditTest123!';
const NEW_PASSWORD = 'AuditNewPass123!';
const CUSTOMER_EMAIL = 'audit+customer@test.local';
const VENDOR_EMAIL = 'audit+vendor@test.local';
const ADMIN_EMAIL = 'audit+admin@test.local';
const DRIVER_EMAIL = 'audit+driver@test.local';
const SUSPENDED_EMAIL = 'audit+suspended@test.local';
const TOTP_EMAIL = 'audit+totp@test.local';
const RESET_TOTP_EMAIL = 'audit+reset-totp@test.local';
const RESET_RECOVERY_EMAIL = 'audit+reset-recovery@test.local';
const RESET_PLAIN_EMAIL = 'audit+reset-plain@test.local';
const RESET_SESSION_EMAIL = 'audit+reset-session@test.local';
const PASSWORD_CHANGE_EMAIL = 'audit+password-change@test.local';
const SUSPEND_TARGET_EMAIL = 'audit+suspend-target@test.local';
const MFA_ENABLE_EMAIL = 'audit+mfa-enable@test.local';
const MFA_DISABLE_EMAIL = 'audit+mfa-disable@test.local';
const GOOGLE_ONLY_EMAIL = 'audit+google-only@test.local';
const UNKNOWN_RECOVERY_EMAIL = 'audit+unknown-recovery@test.local';

let customerId = '';
let vendorId = '';
let adminId = '';
let driverId = '';
let suspendedId = '';
let suspendTargetId = '';
let evidenceDir: string | null = null;

beforeAll(async () => {
  await seed();
  const users = await Promise.all(
    [
      CUSTOMER_EMAIL, VENDOR_EMAIL, ADMIN_EMAIL, DRIVER_EMAIL, SUSPENDED_EMAIL, TOTP_EMAIL,
      RESET_TOTP_EMAIL, RESET_RECOVERY_EMAIL, RESET_PLAIN_EMAIL, RESET_SESSION_EMAIL,
      PASSWORD_CHANGE_EMAIL, SUSPEND_TARGET_EMAIL, MFA_ENABLE_EMAIL, MFA_DISABLE_EMAIL,
    ].map((email) => prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true, email: true } })),
  );
  const byEmail = new Map(users.map((row) => [row.email, row.id]));
  customerId = byEmail.get(CUSTOMER_EMAIL)!;
  vendorId = byEmail.get(VENDOR_EMAIL)!;
  adminId = byEmail.get(ADMIN_EMAIL)!;
  driverId = byEmail.get(DRIVER_EMAIL)!;
  suspendedId = byEmail.get(SUSPENDED_EMAIL)!;
  suspendTargetId = byEmail.get(SUSPEND_TARGET_EMAIL)!;
}, 60_000);

afterAll(async () => {
  if (evidenceDir) {
    await fs.rm(evidenceDir, { recursive: true, force: true });
  }
  await cleanup();
  await prisma.$disconnect();
});

/**
 * Creates a real refresh-token family so the hardened middleware can resolve
 * stored assurance and revocation state. The raw update is only needed while
 * the Step 1 migration is not applied yet; pre-migration runs use token claims.
 */
async function createSession(
  userId: string,
  roles: string[],
  options: { aal?: 'aal1' | 'aal2'; mfaVerified?: boolean } = {},
) {
  const aal = options.aal ?? 'aal2';
  const mfaVerified = options.mfaVerified ?? aal === 'aal2';
  const familyId = randomUUID();
  const row = await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: sha256Hex(`audit-session-${randomUUID()}`),
      familyId,
      expiresAt: new Date(Date.now() + 3_600_000),
    },
  });
  try {
    await prisma.$executeRaw`UPDATE RefreshToken SET aal = ${aal}, mfaVerified = ${mfaVerified} WHERE id = ${row.id}`;
  } catch {
    // Pre-migration: legacy middleware only reads the signed token claims.
  }
  return {
    familyId,
    accessToken: signAccessToken({
      userId,
      sessionId: familyId,
      roles,
      aal,
      mfaVerified,
    }),
  };
}

async function bearer(
  userId: string,
  roles: string[],
  options: { aal?: 'aal1' | 'aal2'; mfaVerified?: boolean } = {},
) {
  return `Bearer ${(await createSession(userId, roles, options)).accessToken}`;
}

async function latestOtpCode(email: string): Promise<string> {
  const rows = await prisma.notificationOutbox.findMany({
    where: { recipientEmail: email, channel: OutboxChannel.EMAIL },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 10,
  });
  for (const row of rows) {
    const payload = row.payload as Prisma.JsonObject;
    const encrypted = payload.encryptedCode;
    if (typeof encrypted === 'string' && encrypted) return decryptSecret(encrypted);
  }
  throw new Error('No OTP code was found in the tagged outbox fixtures.');
}

async function passwordLogin(email: string, password = PASSWORD) {
  const started = await request(app)
    .post('/api/v1/auth/login/password')
    .send({ email, password });
  expect(started.status).toBe(200);
  const code = await latestOtpCode(email);
  const verified = await request(app)
    .post('/api/v1/auth/otp/verify')
    .send({ challengeToken: started.body.challengeToken, code });
  expect(verified.status).toBe(200);
  return verified.body;
}

async function totpCodeFor(email: string): Promise<string> {
  const user = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  const factor = await prisma.mfaFactor.findUniqueOrThrow({
    where: { userId_type: { userId: user.id, type: 'TOTP' } },
  });
  return totpAt(decryptSecret(factor.secretEncrypted), Math.floor(Date.now() / 30_000));
}

async function requestRecovery(email: string) {
  const requested = await request(app)
    .post('/api/v1/auth/recovery/request')
    .send({ email });
  expect(requested.status).toBe(200);
  const code = await latestOtpCode(email);
  const verified = await request(app)
    .post('/api/v1/auth/otp/verify-email')
    .send({ email, token: code, purpose: 'recovery' });
  expect(verified.status).toBe(200);
  return verified.body;
}

async function createFixtureProduct(opts: {
  label: string;
  price: number;
  stock: number;
  sellerId?: string | null;
  commissionPercent?: number;
}) {
  const slug = `audit-${opts.label}-${randomUUID()}`;
  const product = await prisma.product.create({
    data: {
      name: slug,
      slug,
      sku: `audit-sku-${randomUUID()}`,
      price: opts.price,
      sellerId: opts.sellerId ?? null,
      publicationStatus: 'PUBLISHED',
      moderationStatus: 'APPROVED',
      trackInventory: true,
      vendorBasePrice: opts.price,
      commissionPercent: opts.commissionPercent ?? 10,
    },
  });
  await prisma.inventory.create({
    data: { productId: product.id, variantId: null, quantity: opts.stock },
  });
  return product;
}

async function placeOrder(opts: {
  items: Array<{ product_id: string; quantity: number }>;
  idempotencyKey?: string;
  extra?: Record<string, unknown>;
}) {
  const response = await request(app)
    .post('/api/v1/orders')
    .set('Authorization', await bearer(customerId, ['CUSTOMER']))
    .send({
      customer_name: 'audit-Customer',
      customer_phone: '03001234567',
      customer_email: CUSTOMER_EMAIL,
      shipping_address: {
        recipient_name: 'audit-Customer',
        phone: '03001234567',
        address_line_1: 'audit-123 Street',
        city: 'Lahore',
        province: 'Punjab',
        postal_code: '54000',
        latitude: 31.5204,
        longitude: 74.3587,
      },
      items: opts.items,
      idempotency_key: opts.idempotencyKey ?? `audit-idem-${randomUUID()}`,
      delivery_lat: 31.5204,
      delivery_lng: 74.3587,
      platform: 'website',
      ...(opts.extra ?? {}),
    });
  if (![200, 201].includes(response.status)) {
    throw new Error(`order request failed ${response.status}: ${JSON.stringify(response.body)}`);
  }
  return response.body;
}

describe('runtime integration probes against guarded jtbazar_dev', () => {
  it('fix-1: an AAL1 admin refresh stays AAL1 and is rejected by /admin', async () => {
    const aal1 = await passwordLogin(TOTP_EMAIL);
    expect(aal1.aal).toBe('aal1');
    expect(aal1.mfaRequired).toBe(true);

    const refreshed = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: aal1.refreshToken });
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.aal).toBe('aal1');
    expect(refreshed.body.mfaVerified).toBe(false);

    const admin = await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${refreshed.body.accessToken}`);
    expect(admin.status).toBe(403);
    expect(admin.body.error.code).toBe('STEP_UP_REQUIRED');
  }, 30_000);

  it('fix-1: a real MFA admin session still works', async () => {
    const aal1 = await passwordLogin(TOTP_EMAIL);
    const code = await totpCodeFor(TOTP_EMAIL);
    const mfa = await request(app)
      .post('/api/v1/auth/mfa/verify')
      .send({ challengeToken: aal1.challengeToken, code });
    expect(mfa.status).toBe(200);
    expect(mfa.body.aal).toBe('aal2');
    expect(mfa.body.mfaVerified).toBe(true);

    const admin = await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${mfa.body.accessToken}`);
    expect(admin.status).toBe(200);
  }, 30_000);

  it('fix-2: a recovery email code does not create a login session', async () => {
    const reset = await requestRecovery(RESET_TOTP_EMAIL);
    expect(reset.accessToken).toBeUndefined();
    expect(reset.refreshToken).toBeUndefined();
    expect(reset.passwordResetRequired).toBe(true);
    expect(reset.resetToken).toBeTruthy();
    expect(reset.mfaRequired).toBe(true);
  }, 30_000);

  it('fix-google-only: recovery issues no OTP for a Google-only account', async () => {
    const user = await prisma.user.findUniqueOrThrow({
      where: { email: GOOGLE_ONLY_EMAIL },
      select: { id: true },
    });
    const beforeOutbox = await prisma.notificationOutbox.count({
      where: { recipientEmail: GOOGLE_ONLY_EMAIL },
    });
    const beforeChallenges = await prisma.authChallenge.count({
      where: { userId: user.id, kind: ChallengeKind.PASSWORD_RESET },
    });

    const requested = await request(app)
      .post('/api/v1/auth/recovery/request')
      .send({ email: GOOGLE_ONLY_EMAIL });
    expect(requested.status).toBe(200);
    expect(requested.body).toMatchObject({
      sent: false,
      challengeCreated: false,
      maskedEmail: null,
    });

    const afterOutbox = await prisma.notificationOutbox.count({
      where: { recipientEmail: GOOGLE_ONLY_EMAIL },
    });
    const afterChallenges = await prisma.authChallenge.count({
      where: { userId: user.id, kind: ChallengeKind.PASSWORD_RESET },
    });
    expect(afterOutbox).toBe(beforeOutbox);
    expect(afterChallenges).toBe(beforeChallenges);

    const method = await request(app)
      .post('/api/v1/auth/auth-method')
      .send({ email: GOOGLE_ONLY_EMAIL });
    expect(method.status).toBe(200);
    expect(method.body.method).toBe('google');

    const manualRegistration = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: GOOGLE_ONLY_EMAIL, password: 'AuditAnother123!' });
    expect(manualRegistration.status).toBe(409);
    expect(manualRegistration.body.error.code).toBe('EMAIL_IN_USE');
  }, 30_000);

  it('fix-google-only: invalid and unknown recovery requests stay safe', async () => {
    const invalid = await request(app)
      .post('/api/v1/auth/recovery/request')
      .send({ email: 'not-an-email' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');

    const beforeOutbox = await prisma.notificationOutbox.count({
      where: { recipientEmail: UNKNOWN_RECOVERY_EMAIL },
    });
    const unknown = await request(app)
      .post('/api/v1/auth/recovery/request')
      .send({ email: UNKNOWN_RECOVERY_EMAIL });
    expect(unknown.status).toBe(200);
    expect(unknown.body).toMatchObject({
      sent: false,
      challengeCreated: false,
      maskedEmail: null,
    });
    const afterOutbox = await prisma.notificationOutbox.count({
      where: { recipientEmail: UNKNOWN_RECOVERY_EMAIL },
    });
    expect(afterOutbox).toBe(beforeOutbox);
  }, 30_000);

  it('fix-2: a recovery code alone does not create a session', async () => {
    const user = await prisma.user.findUniqueOrThrow({
      where: { email: RESET_TOTP_EMAIL },
      select: { id: true },
    });
    const code = `AUDIT${randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase()}`;
    const codeHash = sha256Hex(normalizeRecoveryCode(code));
    await prisma.mfaRecoveryCode.create({ data: { userId: user.id, codeHash } });
    const before = await prisma.refreshToken.count({ where: { userId: user.id } });

    const denied = await request(app)
      .post('/api/v1/auth/password/reset')
      .send({ recoveryCode: code, password: `${NEW_PASSWORD}x` });
    expect(denied.status).toBe(400);
    expect(denied.body.accessToken).toBeUndefined();
    expect(denied.body.refreshToken).toBeUndefined();

    const after = await prisma.refreshToken.count({ where: { userId: user.id } });
    expect(after).toBe(before);
    const stored = await prisma.mfaRecoveryCode.findUniqueOrThrow({ where: { codeHash } });
    expect(stored.usedAt).toBeNull();
  }, 30_000);

  it('fix-2: a TOTP account cannot reset with the email code alone', async () => {
    const reset = await requestRecovery(RESET_TOTP_EMAIL);
    const denied = await request(app)
      .post('/api/v1/auth/password/reset')
      .send({ resetToken: reset.resetToken, password: NEW_PASSWORD });
    expect(denied.status).toBe(400);
    expect(denied.body.error.code).toBe('MFA_REQUIRED');
  }, 30_000);

  it('fix-2: a TOTP account can reset with the TOTP code', async () => {
    const reset = await requestRecovery(RESET_TOTP_EMAIL);
    const code = await totpCodeFor(RESET_TOTP_EMAIL);
    const response = await request(app)
      .post('/api/v1/auth/password/reset')
      .send({ resetToken: reset.resetToken, password: NEW_PASSWORD, totpCode: code });
    expect(response.status).toBe(200);

    const verified = await request(app)
      .post('/api/v1/auth/password/verify')
      .send({ email: RESET_TOTP_EMAIL, password: NEW_PASSWORD });
    expect(verified.status).toBe(200);
  }, 30_000);

  it('fix-2: an account without TOTP can reset with the email code alone', async () => {
    const reset = await requestRecovery(RESET_PLAIN_EMAIL);
    expect(reset.mfaRequired).toBe(false);
    const response = await request(app)
      .post('/api/v1/auth/password/reset')
      .send({ resetToken: reset.resetToken, password: NEW_PASSWORD });
    expect(response.status).toBe(200);

    const verified = await request(app)
      .post('/api/v1/auth/password/verify')
      .send({ email: RESET_PLAIN_EMAIL, password: NEW_PASSWORD });
    expect(verified.status).toBe(200);
  }, 30_000);

  it('fix-2 fix-13: enabling TOTP returns one-time recovery codes and revokes the old family', async () => {
    const login = await passwordLogin(MFA_ENABLE_EMAIL);
    expect(login.aal).toBe('aal2');
    expect(login.mfaVerified).toBe(false);

    const setup = await request(app)
      .post('/api/v1/auth/mfa/setup')
      .set('Authorization', `Bearer ${login.accessToken}`);
    expect(setup.status).toBe(200);
    const code = totpAt(setup.body.secret, Math.floor(Date.now() / 30_000));
    const enabled = await request(app)
      .post('/api/v1/auth/mfa/enable')
      .set('Authorization', `Bearer ${login.accessToken}`)
      .send({ code });
    expect(enabled.status).toBe(200);
    expect(enabled.body.recoveryCodes).toHaveLength(8);

    const oldSession = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${login.accessToken}`);
    expect(oldSession.status).toBe(401);

    const reset = await requestRecovery(MFA_ENABLE_EMAIL);
    expect(reset.mfaRequired).toBe(true);
    const firstReset = await request(app)
      .post('/api/v1/auth/password/reset')
      .send({
        resetToken: reset.resetToken,
        password: NEW_PASSWORD,
        recoveryCode: enabled.body.recoveryCodes[0],
      });
    expect(firstReset.status).toBe(200);
    expect(firstReset.body.accessToken).toBeUndefined();
    expect(firstReset.body.refreshToken).toBeUndefined();

    const secondReset = await requestRecovery(MFA_ENABLE_EMAIL);
    const reused = await request(app)
      .post('/api/v1/auth/password/reset')
      .send({
        resetToken: secondReset.resetToken,
        password: `${NEW_PASSWORD}x`,
        recoveryCode: enabled.body.recoveryCodes[0],
      });
    expect(reused.status).toBe(400);
    expect(reused.body.error.code).toBe('INVALID_CODE');
  }, 60_000);

  it('fix-13: disabling MFA revokes the current session family', async () => {
    const aal1 = await passwordLogin(MFA_DISABLE_EMAIL);
    const code = await totpCodeFor(MFA_DISABLE_EMAIL);
    const mfa = await request(app)
      .post('/api/v1/auth/mfa/verify')
      .send({ challengeToken: aal1.challengeToken, code });
    expect(mfa.status).toBe(200);

    const disabled = await request(app)
      .post('/api/v1/auth/mfa/disable')
      .set('Authorization', `Bearer ${mfa.body.accessToken}`)
      .send({ password: PASSWORD, code: await totpCodeFor(MFA_DISABLE_EMAIL) });
    expect(disabled.status).toBe(200);

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${mfa.body.accessToken}`);
    expect(me.status).toBe(401);
  }, 30_000);

  it('fix-12: a suspended user gets 403 on customer and order routes', async () => {
    const token = await bearer(suspendedId, ['CUSTOMER']);

    const addresses = await request(app)
      .get('/api/v1/customer/addresses')
      .set('Authorization', token);
    expect(addresses.status).toBe(403);
    expect(addresses.body.error.code).toBe('ACCOUNT_NOT_ACTIVE');

    const orders = await request(app)
      .get('/api/v1/orders')
      .set('Authorization', token);
    expect(orders.status).toBe(403);
    expect(orders.body.error.code).toBe('ACCOUNT_NOT_ACTIVE');
  }, 30_000);

  it('fix-13: logout makes the access token fail', async () => {
    const session = await passwordLogin(CUSTOMER_EMAIL);
    const logout = await request(app)
      .post('/api/v1/auth/logout')
      .send({ refreshToken: session.refreshToken });
    expect(logout.status).toBe(204);

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${session.accessToken}`);
    expect(me.status).toBe(401);
    expect(me.body.error.code).toBe('SESSION_REVOKED');
  }, 30_000);

  it('fix-13: password change requires the current password and revokes all sessions', async () => {
    const session = await passwordLogin(PASSWORD_CHANGE_EMAIL);

    const missing = await request(app)
      .post('/api/v1/auth/password/update')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ password: NEW_PASSWORD });
    expect(missing.status).toBe(400);

    const wrong = await request(app)
      .post('/api/v1/auth/password/update')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ currentPassword: 'wrong-password', password: NEW_PASSWORD });
    expect(wrong.status).toBe(401);

    const changed = await request(app)
      .post('/api/v1/auth/password/update')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ currentPassword: PASSWORD, password: NEW_PASSWORD });
    expect(changed.status).toBe(200);

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${session.accessToken}`);
    expect(me.status).toBe(401);

    const oldLogin = await request(app)
      .post('/api/v1/auth/login/password')
      .send({ email: PASSWORD_CHANGE_EMAIL, password: PASSWORD });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app)
      .post('/api/v1/auth/login/password')
      .send({ email: PASSWORD_CHANGE_EMAIL, password: NEW_PASSWORD });
    expect(newLogin.status).toBe(200);
  }, 30_000);

  it('fix-13: password reset revokes old sessions', async () => {
    const session = await passwordLogin(RESET_SESSION_EMAIL);
    const reset = await requestRecovery(RESET_SESSION_EMAIL);
    const response = await request(app)
      .post('/api/v1/auth/password/reset')
      .send({ resetToken: reset.resetToken, password: NEW_PASSWORD });
    expect(response.status).toBe(200);

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${session.accessToken}`);
    expect(me.status).toBe(401);

    const refreshed = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: session.refreshToken });
    expect(refreshed.status).toBe(401);
  }, 30_000);

  it('fix-13: admin suspension revokes the refresh family', async () => {
    const session = await passwordLogin(SUSPEND_TARGET_EMAIL);
    const adminToken = await bearer(adminId, ['ADMIN']);
    const suspended = await request(app)
      .patch(`/api/v1/admin/customers/${suspendTargetId}/suspension`)
      .set('Authorization', adminToken)
      .send({ suspended: true, reason: 'audit-suspension' });
    expect(suspended.status).toBe(200);

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${session.accessToken}`);
    // Suspension revokes the family, but the account-status check runs first
    // so a suspended user always receives 403.
    expect(me.status).toBe(403);
    expect(me.body.error.code).toBe('ACCOUNT_NOT_ACTIVE');

    const refreshed = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: session.refreshToken });
    expect(refreshed.status).toBe(401);
  }, 30_000);

  it('CONFIRMED: complaint evidence is reachable from the public static mount', async () => {
    const folder = randomUUID();
    evidenceDir = path.join(env.LOCAL_STORAGE_DIR, 'complaint-evidence', folder);
    await fs.mkdir(evidenceDir, { recursive: true });
    await fs.writeFile(path.join(evidenceDir, 'audit-evidence.txt'), 'audit-private-evidence');

    await prisma.storageObject.create({
      data: {
        bucket: 'complaint-evidence',
        storageKey: `audit-${folder}/audit-evidence.txt`,
        ownerUserId: customerId,
        mimeType: 'text/plain',
        status: 'ACTIVE',
      },
    });

    const response = await request(app)
      .get(`/files/complaint-evidence/${folder}/audit-evidence.txt`);
    expect(response.status).toBe(200);
    expect(response.text).toContain('audit-private-evidence');
  });

  it('CONFIRMED: checkout omits commission snapshots and settlement pays 100%', async () => {
    const product = await prisma.product.findUniqueOrThrow({
      where: { slug: 'audit-seed-product' },
      select: { id: true, sellerId: true },
    });
    const placed = await placeOrder({ items: [{ product_id: product.id, quantity: 1 }] });

    const item = await prisma.orderItem.findFirstOrThrow({
      where: { orderId: placed.orderId },
    });
    expect(item.commissionPercentSnapshot).toBeNull();
    expect(item.commissionAmountSnapshot).toBeNull();

    const confirmed = await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/confirm`)
      .set('Authorization', await bearer(adminId, ['ADMIN']))
      .send({});
    expect(confirmed.status).toBe(200);

    await prisma.orderItem.update({
      where: { id: item.id },
      data: { deliveryStatus: 'DELIVERED', vendorFulfillmentStatus: 'DELIVERED' },
    });

    const settled = await request(app)
      .post('/api/v1/admin/settlements')
      .set('Authorization', await bearer(adminId, ['ADMIN']))
      .send({
        seller_id: product.sellerId,
        item_ids: [item.id],
        method: 'cash',
        reference: `audit-${randomUUID()}`,
      });
    expect(settled.status).toBe(201);

    const settlementItem = await prisma.settlementItem.findUniqueOrThrow({
      where: { orderItemId: item.id },
    });
    expect(Number(settlementItem.commissionAmount)).toBe(0);
    expect(Number(settlementItem.payoutAmount)).toBe(Number(item.lineTotal));
  });

  it('MIXED: campaign applies but coupon and order-level discount stay zero', async () => {
    const product = await createFixtureProduct({
      label: `coupon-${randomUUID()}`,
      price: 1000,
      stock: 10,
    });
    await prisma.productCampaign.create({
      data: {
        name: `audit-campaign-${randomUUID()}`,
        campaignType: CampaignType.FLASH_SALE,
        status: CampaignStatus.ACTIVE,
        displayTitle: 'audit-20-off',
        discountPercent: 20,
        items: { create: { productId: product.id } },
      },
    });
    await prisma.promotion.create({
      data: {
        title: `audit-coupon-${randomUUID()}`,
        status: PromotionStatus.APPROVED,
        couponCode: `audit-coupon-${randomUUID()}`,
        discountPercent: 10,
      },
    });

    const placed = await placeOrder({
      items: [{ product_id: product.id, quantity: 1 }],
      extra: { coupon_code: 'audit-coupon10' },
    });
    // The active campaign is applied at line level, but the coupon is ignored.
    expect(Number(placed.subtotal)).toBe(800);
    expect(Number(placed.deliveryFee)).toBe(0);
    expect(Number(placed.total)).toBe(800);

    // Order-level discountAmount stays hard-coded to zero; no coupon redemption exists.
    const order = await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } });
    expect(Number(order.discountAmount)).toBe(0);
  });

  it('CONFIRMED: concurrent sale stock decrements can drive inventory negative', async () => {
    let observedNegative = false;

    // The route checks stock before the transaction, then decrements without a
    // quantity predicate. Parallel checkouts for the last unit expose the race.
    for (let attempt = 0; attempt < 5 && !observedNegative; attempt += 1) {
      const product = await createFixtureProduct({
        label: `negative-stock-${randomUUID()}`,
        price: 500,
        stock: 1,
      });
      const results = await Promise.allSettled([
        placeOrder({ items: [{ product_id: product.id, quantity: 1 }] }),
        placeOrder({ items: [{ product_id: product.id, quantity: 1 }] }),
      ]);
      if (results.some((result) => result.status === 'rejected')) continue;

      const inventory = await prisma.inventory.findFirstOrThrow({
        where: { productId: product.id, variantId: null },
      });
      observedNegative = inventory.quantity === -1;
    }

    expect(observedNegative).toBe(true);
  }, 30_000);

  it('CONFIRMED: idempotency key is nullable and payload changes are ignored', async () => {
    const productA = await createFixtureProduct({
      label: `idem-a-${randomUUID()}`,
      price: 700,
      stock: 10,
    });
    const productB = await createFixtureProduct({
      label: `idem-b-${randomUUID()}`,
      price: 900,
      stock: 10,
    });
    const idempotencyKey = `audit-idem-${randomUUID()}`;

    const first = await placeOrder({
      items: [{ product_id: productA.id, quantity: 1 }],
      idempotencyKey,
    });
    const second = await placeOrder({
      items: [{ product_id: productB.id, quantity: 2 }],
      idempotencyKey,
    });

    expect(second.orderId).toBe(first.orderId);
    expect(second.isNewOrder).toBe(false);

    const items = await prisma.orderItem.findMany({ where: { orderId: first.orderId } });
    expect(items).toHaveLength(1);
    expect(items[0]!.quantity).toBe(1);

    const nullable = await prisma.order.create({
      data: {
        orderNumber: `JT-AU-${randomUUID().slice(0, 30)}`,
        customerId,
        customerName: 'audit-Customer',
        customerPhone: '+923001234567',
        shippingAddress: { recipient_name: 'audit-Customer' },
        subtotal: 0,
        total: 0,
        idempotencyKey: null,
      },
    });
    expect(nullable.idempotencyKey).toBeNull();
  });

  it('CONFIRMED: admin COD collection does not populate driver COD reconciliation fields', async () => {
    const product = await createFixtureProduct({
      label: `cod-${randomUUID()}`,
      price: 600,
      stock: 5,
    });
    const placed = await placeOrder({ items: [{ product_id: product.id, quantity: 1 }] });
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: placed.orderId } });
    const assignment = await prisma.driverAssignment.create({
      data: {
        orderId: placed.orderId,
        driverUserId: driverId,
        assignedById: adminId,
      },
    });

    const collected = await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/cod-collection`)
      .set('Authorization', await bearer(adminId, ['ADMIN']))
      .send({ amounts: [{ id: item.id, amount: 600 }] });
    expect(collected.status).toBe(200);

    const updatedItem = await prisma.orderItem.findUniqueOrThrow({ where: { id: item.id } });
    const updatedAssignment = await prisma.driverAssignment.findUniqueOrThrow({
      where: { id: assignment.id },
    });
    expect(Number(updatedItem.collectedAmount)).toBe(600);
    expect(updatedAssignment.codCollectedAmount).toBeNull();
    expect(updatedAssignment.cashReconciledAmount).toBeNull();
  });
});
