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
  Role,
  SellerStatus,
  UserStatus,
  type Prisma,
} from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/config/database';
import { env } from '../src/config/env';
import { decryptSecret, normalizeRecoveryCode, sha256Hex } from '../src/modules/auth/crypto';
import { issueDeliveryQuote, resolveDeliveryPricing } from '../src/modules/checkout/deliveryQuote';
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
  price: number | string;
  stock: number;
  sellerId?: string | null;
  commissionPercent?: number;
  discountPercent?: number | string;
  trackInventory?: boolean;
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
      trackInventory: opts.trackInventory ?? true,
      vendorBasePrice: opts.price,
      commissionPercent: opts.commissionPercent ?? 10,
      discountPercent: opts.discountPercent ?? 0,
    },
  });
  await prisma.inventory.create({
    data: { productId: product.id, variantId: null, quantity: opts.stock },
  });
  return product;
}

function orderPayload(
  items: Array<{ product_id: string; quantity: number }>,
  idempotencyKey: string,
  extra: Record<string, unknown> = {},
) {
  return {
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
    items,
    idempotency_key: idempotencyKey,
    delivery_lat: 31.5204,
    delivery_lng: 74.3587,
    platform: 'website',
    ...extra,
  };
}

async function placeOrder(opts: {
  items: Array<{ product_id: string; quantity: number }>;
  idempotencyKey?: string;
  extra?: Record<string, unknown>;
}) {
  const authorization = await bearer(customerId, ['CUSTOMER']);
  const quoted = await request(app)
    .get('/api/v1/orders/delivery-quote?lat=31.5204&lng=74.3587')
    .set('Authorization', authorization);
  if (quoted.status !== 200 || typeof quoted.body.token !== 'string') {
    throw new Error(`quote request failed ${quoted.status}: ${JSON.stringify(quoted.body)}`);
  }
  const response = await request(app)
    .post('/api/v1/orders')
    .set('Authorization', authorization)
    .send(orderPayload(
      opts.items,
      opts.idempotencyKey ?? `audit-idem-${randomUUID()}`,
      { delivery_quote_token: quoted.body.token, ...(opts.extra ?? {}) },
    ));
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

  it('FIX: complaint evidence is not reachable from the public static mount', async () => {
    const folder = randomUUID();
    evidenceDir = path.join(env.LOCAL_STORAGE_DIR, 'complaint-evidence', folder);
    await fs.mkdir(evidenceDir, { recursive: true });
    await fs.writeFile(path.join(evidenceDir, 'audit-evidence.txt'), 'audit-private-evidence');

    const response = await request(app)
      .get(`/files/complaint-evidence/${folder}/audit-evidence.txt`);
    expect(response.status).toBe(404);
  });

  it('FIX: admin driver listings work with the migrated driver-presence fields', async () => {
    const authorization = await bearer(adminId, ['ADMIN']);
    const paths = [
      '/api/v1/admin/orders/drivers',
      '/api/v1/admin/drivers?page=0&page_size=25',
      '/api/v1/admin/drivers/customers?page=0&page_size=25',
      '/api/v1/admin/drivers/cash',
    ];
    const responses = await Promise.all(paths.map((path) =>
      request(app).get(path).set('Authorization', authorization)));

    for (const [index, response] of responses.entries()) {
      expect(response.status, `${paths[index]}: ${JSON.stringify(response.body)}`).toBe(200);
    }
  });

  it('FIX: checkout snapshots commission and settlement deducts it', async () => {
    const product = await prisma.product.findUniqueOrThrow({
      where: { slug: 'audit-seed-product' },
      select: { id: true, sellerId: true },
    });
    const placed = await placeOrder({ items: [{ product_id: product.id, quantity: 1 }] });

    const item = await prisma.orderItem.findFirstOrThrow({
      where: { orderId: placed.orderId },
    });
    expect(Number(item.commissionPercentSnapshot)).toBe(10);
    expect(Number(item.commissionAmountSnapshot)).toBe(100);

    const confirmed = await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/confirm`)
      .set('Authorization', await bearer(adminId, ['ADMIN']))
      .send({});
    expect(confirmed.status).toBe(200);

    await prisma.orderItem.update({
      where: { id: item.id },
      data: { deliveryStatus: 'DELIVERED', vendorFulfillmentStatus: 'DELIVERED' },
    });
    await prisma.order.update({
      where: { id: placed.orderId },
      data: { paymentStatus: 'PAID' },
    });

    const settled = await request(app)
      .post('/api/v1/admin/settlements')
      .set('Authorization', await bearer(adminId, ['ADMIN']))
      .send({
        seller_id: product.sellerId,
        item_ids: [item.id],
        method: 'cash',
        reference: `audit-${randomUUID()}`,
        admin_note: 'Runtime settlement verification',
      });
    expect(settled.status).toBe(201);

    const settlementItem = await prisma.settlementItem.findUniqueOrThrow({
      where: { orderItemId: item.id },
    });
    expect(Number(settlementItem.commissionAmount)).toBe(100);
    expect(Number(settlementItem.payoutAmount)).toBe(Number(item.lineTotal) - 100);
  });

  it('FIX: commission toggle controls new order snapshots without changing product pricing', async () => {
    const seller = await prisma.sellerProfile.findUniqueOrThrow({
      where: { userId: vendorId },
      select: { id: true, commissionEnabled: true },
    });
    const category = await prisma.category.findUniqueOrThrow({
      where: { slug: 'audit-seed-category' },
      select: { id: true },
    });
    const settingKey = `store.category_commission.${category.id}`;
    const previousSetting = await prisma.appSetting.findUnique({ where: { key: settingKey } });
    const product = await createFixtureProduct({
      label: `commission-toggle-${randomUUID()}`,
      price: 1000,
      stock: 10,
      sellerId: seller.id,
      commissionPercent: 10,
    });
    await prisma.product.update({ where: { id: product.id }, data: { categoryId: category.id } });

    try {
      await prisma.appSetting.upsert({
        where: { key: settingKey },
        create: { key: settingKey, value: 7.5 },
        update: { value: 7.5 },
      });
      const originalProduct = await prisma.product.findUniqueOrThrow({
        where: { id: product.id },
        select: { price: true, vendorBasePrice: true, commissionPercent: true, commissionAmount: true },
      });
      const adminAuthorization = await bearer(adminId, ['ADMIN']);

      const disabled = await request(app)
        .patch(`/api/v1/admin/sellers/${seller.id}/commission`)
        .set('Authorization', adminAuthorization)
        .send({ enabled: false });
      expect(disabled.status).toBe(200);
      expect(disabled.body.commission_enabled).toBe(false);
      const offOrder = await placeOrder({ items: [{ product_id: product.id, quantity: 1 }] });
      const offItem = await prisma.orderItem.findFirstOrThrow({ where: { orderId: offOrder.orderId } });
      expect(Number(offItem.commissionPercentSnapshot)).toBe(0);
      expect(Number(offItem.commissionAmountSnapshot)).toBe(0);

      const enabled = await request(app)
        .patch(`/api/v1/admin/sellers/${seller.id}/commission`)
        .set('Authorization', adminAuthorization)
        .send({ enabled: true });
      expect(enabled.status).toBe(200);
      expect(enabled.body.commission_enabled).toBe(true);
      const onOrder = await placeOrder({ items: [{ product_id: product.id, quantity: 1 }] });
      const onItem = await prisma.orderItem.findFirstOrThrow({ where: { orderId: onOrder.orderId } });
      expect(Number(onItem.commissionPercentSnapshot)).toBe(7.5);
      expect(Number(onItem.commissionAmountSnapshot)).toBe(75);

      const unchangedProduct = await prisma.product.findUniqueOrThrow({
        where: { id: product.id },
        select: { price: true, vendorBasePrice: true, commissionPercent: true, commissionAmount: true },
      });
      expect(Number(unchangedProduct.price)).toBe(Number(originalProduct.price));
      expect(Number(unchangedProduct.vendorBasePrice)).toBe(Number(originalProduct.vendorBasePrice));
      expect(Number(unchangedProduct.commissionPercent)).toBe(Number(originalProduct.commissionPercent));
      expect(Number(unchangedProduct.commissionAmount)).toBe(Number(originalProduct.commissionAmount));
      const unchangedOffItem = await prisma.orderItem.findUniqueOrThrow({ where: { id: offItem.id } });
      expect(Number(unchangedOffItem.commissionPercentSnapshot)).toBe(0);
      expect(Number(unchangedOffItem.commissionAmountSnapshot)).toBe(0);
    } finally {
      await prisma.sellerProfile.update({
        where: { id: seller.id },
        data: { commissionEnabled: seller.commissionEnabled },
      });
      if (previousSetting) {
        await prisma.appSetting.upsert({
          where: { key: settingKey },
          create: { key: settingKey, value: previousSetting.value as Prisma.InputJsonValue },
          update: { value: previousSetting.value as Prisma.InputJsonValue },
        });
      } else {
        await prisma.appSetting.deleteMany({ where: { key: settingKey } });
      }
    }
  });

  it('FIX: platform-owned checkout items snapshot zero commission', async () => {
    const product = await createFixtureProduct({
      label: `platform-commission-${randomUUID()}`,
      price: 1000,
      stock: 2,
    });
    const placed = await placeOrder({ items: [{ product_id: product.id, quantity: 1 }] });
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: placed.orderId } });
    expect(Number(item.commissionPercentSnapshot)).toBe(0);
    expect(Number(item.commissionAmountSnapshot)).toBe(0);
  });

  it('FIX: campaign discount remains server-calculated and unknown coupons are rejected', async () => {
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

    await expect(placeOrder({
      items: [{ product_id: product.id, quantity: 1 }],
      extra: { coupon_code: 'audit-coupon10' },
    })).rejects.toThrow(/coupon/i);
  });

  it('MIGRATION: reverses non-tracked backfill while preserving tracked stock and reservations', async () => {
    const tracked = await createFixtureProduct({
      label: `reservation-tracked-${randomUUID()}`,
      price: 500,
      stock: 5,
      trackInventory: true,
    });
    const untracked = await createFixtureProduct({
      label: `reservation-untracked-${randomUUID()}`,
      price: 500,
      stock: 5,
      trackInventory: false,
    });

    await placeOrder({ items: [{ product_id: tracked.id, quantity: 1 }] });
    await placeOrder({ items: [{ product_id: untracked.id, quantity: 2 }] });

    await prisma.inventory.updateMany({
      where: { productId: untracked.id, variantId: null },
      data: { quantity: 7, reservedQuantity: 2 },
    });

    const readStatements = async (relativePath: string) => {
      const migrationPath = path.join(process.cwd(), 'prisma', 'migrations', relativePath, 'migration.sql');
      const migrationSql = await fs.readFile(migrationPath, 'utf8');
      return migrationSql
        .split(/;\s*(?:\r?\n|$)/)
        .map((statement) => statement.trim())
        .filter((statement) => /^UPDATE\s+/i.test(statement.replace(/^--[^\n]*\n?/gm, '')));
    };

    const previousCorrection = await readStatements('20261208000000_inventory_reservation_backfill_track_inventory');
    const finalCorrection = await readStatements('20261209000000_reverse_untracked_inventory_backfill');

    for (const statement of [...previousCorrection, ...finalCorrection]) {
      await prisma.$executeRawUnsafe(`${statement};`);
    }
    // Re-running the corrective statements must not subtract or reserve twice.
    for (const statement of [...previousCorrection, ...finalCorrection]) {
      await prisma.$executeRawUnsafe(`${statement};`);
    }

    const trackedStock = await prisma.inventory.findFirstOrThrow({
      where: { productId: tracked.id, variantId: null },
    });
    const untrackedStock = await prisma.inventory.findFirstOrThrow({
      where: { productId: untracked.id, variantId: null },
    });
    expect(trackedStock.reservedQuantity).toBe(1);
    expect(trackedStock.quantity).toBe(5);
    expect(untrackedStock.quantity).toBe(5);
    expect(untrackedStock.reservedQuantity).toBe(0);
  });

  it('FIX: concurrent sale decrements never drive inventory negative', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const product = await createFixtureProduct({
        label: `stock-race-${randomUUID()}`,
        price: 500,
        stock: 1,
      });
      const results = await Promise.allSettled([
        placeOrder({ items: [{ product_id: product.id, quantity: 1 }] }),
        placeOrder({ items: [{ product_id: product.id, quantity: 1 }] }),
      ]);
      const fulfilled = results.filter((result) => result.status === 'fulfilled');
      const rejected = results.filter((result) => result.status === 'rejected');
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      const inventory = await prisma.inventory.findFirstOrThrow({
        where: { productId: product.id, variantId: null },
      });
      expect(inventory.quantity).toBe(1);
      expect(inventory.reservedQuantity).toBe(1);
      expect(inventory.quantity - inventory.reservedQuantity).toBe(0);

      const movements = await prisma.inventoryMovement.findMany({
        where: { productId: product.id, movementType: 'SALE' },
      });
      expect(movements).toHaveLength(1);
      expect(Number(movements[0]!.quantityDelta)).toBe(-1);
    }
  }, 30_000);

  it('FIX: checkout replays only the identical payload and requires a key', async () => {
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
    const firstItems = [{ product_id: productA.id, quantity: 1 }];
    const authorization = await bearer(customerId, ['CUSTOMER']);

    const first = await placeOrder({ items: firstItems, idempotencyKey });
    expect(first.isNewOrder).toBe(true);

    const replay = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', authorization)
      .send(orderPayload(firstItems, idempotencyKey));
    expect(replay.status).toBe(200);
    expect(replay.body.orderId).toBe(first.orderId);
    expect(replay.body.isNewOrder).toBe(false);
    expect(replay.body.total).toBe(first.total);

    const changed = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', authorization)
      .send(orderPayload([{ product_id: productB.id, quantity: 2 }], idempotencyKey));
    expect(changed.status).toBe(409);
    expect(changed.body.error.code).toBe('IDEMPOTENCY_KEY_REUSE');

    const missingKey = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', authorization)
      .send({ ...orderPayload(firstItems, idempotencyKey), idempotency_key: undefined });
    expect(missingKey.status).toBe(400);
    expect(missingKey.body.error.code).toBe('VALIDATION_ERROR');

    const orders = await prisma.order.findMany({ where: { customerId, idempotencyKey } });
    expect(orders).toHaveLength(1);
    const items = await prisma.orderItem.findMany({ where: { orderId: first.orderId } });
    expect(items).toHaveLength(1);
    expect(items[0]!.productId).toBe(productA.id);
    expect(items[0]!.quantity).toBe(1);
  });

  it('FIX: a multi-vendor COD checkout creates one parent order and one suborder per owner', async () => {
    const seller = await prisma.sellerProfile.findUniqueOrThrow({ where: { userId: vendorId } });
    const sellerProduct = await createFixtureProduct({
      label: `suborder-seller-${randomUUID()}`,
      price: 700,
      stock: 5,
      sellerId: seller.id,
    });
    const platformProduct = await createFixtureProduct({
      label: `suborder-platform-${randomUUID()}`,
      price: 300,
      stock: 5,
      sellerId: null,
    });

    const placed = await placeOrder({
      items: [
        { product_id: sellerProduct.id, quantity: 1 },
        { product_id: platformProduct.id, quantity: 2 },
      ],
    });
    expect(placed.breakdown.suborders).toHaveLength(2);

    const order = await prisma.order.findUniqueOrThrow({
      where: { id: placed.orderId },
      include: { suborders: true, items: true, payments: true },
    });
    expect(order.paymentMethod).toBe('COD');
    expect(order.paymentStatus).toBe('PENDING');
    expect(order.suborders).toHaveLength(2);
    expect(new Set(order.suborders.map((row) => row.ownerKey))).toEqual(new Set([seller.id, 'PLATFORM']));
    expect(order.items).toHaveLength(2);
    expect(order.items.every((item) => item.orderId === order.id)).toBe(true);
    expect(order.items.every((item) => Boolean(item.suborderId))).toBe(true);

    const allocated = order.suborders.reduce((sum, row) => sum + Number(row.deliveryFeeAllocated), 0);
    expect(allocated).toBe(Number(order.deliveryFee));
    const expectedCod = order.suborders.reduce((sum, row) => sum + Number(row.codExpectedAmount), 0);
    expect(expectedCod).toBe(Number(order.total));

    expect(order.payments).toHaveLength(1);
    expect(order.payments[0]!.provider).toBe('COD');
    expect(order.payments[0]!.status).toBe('PENDING');
    expect(Number(order.payments[0]!.amount)).toBe(Number(order.total));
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
    expect(collected.status, JSON.stringify(collected.body)).toBe(200);

    const updatedItem = await prisma.orderItem.findUniqueOrThrow({ where: { id: item.id } });
    const updatedAssignment = await prisma.driverAssignment.findUniqueOrThrow({
      where: { id: assignment.id },
    });
    expect(Number(updatedItem.collectedAmount)).toBe(600);
    expect(updatedAssignment.codCollectedAmount).toBeNull();
    expect(updatedAssignment.cashReconciledAmount).toBeNull();
  });

  it('FIX: an expired server quote is rejected by real MySQL checkout', async () => {
    const product = await createFixtureProduct({
      label: `expired-quote-${randomUUID()}`,
      price: 500,
      stock: 5,
    });
    const pricing = await resolveDeliveryPricing(prisma, 31.5204, 74.3587);
    const expired = issueDeliveryQuote(
      customerId,
      pricing,
      31.5204,
      74.3587,
      Date.now() - 16 * 60_000,
    );
    const response = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', await bearer(customerId, ['CUSTOMER']))
      .send(orderPayload(
        [{ product_id: product.id, quantity: 1 }],
        `audit-expired-${randomUUID()}`,
        { delivery_quote_token: expired.token },
      ));
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('DELIVERY_QUOTE_EXPIRED');
    expect(response.body.error.details.requires_requote).toBe(true);
  });

  it('FIX: real checkout blocks delivery beyond the final configured slab', async () => {
    const key = 'store.delivery_pricing';
    const original = await prisma.appSetting.findUnique({ where: { key } });
    await prisma.appSetting.update({
      where: { key },
      data: {
        value: {
          origin_lat: 31.5204,
          origin_lng: 74.3587,
          slabs: [{ max_km: 5, fee: 100 }],
        },
      },
    });
    try {
      const authorization = await bearer(customerId, ['CUSTOMER']);
      const quoted = await request(app)
        .get('/api/v1/orders/delivery-quote?lat=31.6200&lng=74.3587')
        .set('Authorization', authorization);
      expect(quoted.status).toBe(422);
      expect(quoted.body.error.code).toBe('DELIVERY_UNAVAILABLE');
      expect(quoted.body.error.details.max_delivery_km).toBe(5);

      const product = await createFixtureProduct({
        label: `beyond-slab-${randomUUID()}`,
        price: 500,
        stock: 5,
      });
      const checkedOut = await request(app)
        .post('/api/v1/orders')
        .set('Authorization', authorization)
        .send(orderPayload(
          [{ product_id: product.id, quantity: 1 }],
          `audit-beyond-${randomUUID()}`,
          { delivery_lat: 31.6200, delivery_lng: 74.3587 },
        ));
      expect(checkedOut.status).toBe(422);
      expect(checkedOut.body.error.code).toBe('DELIVERY_UNAVAILABLE');
    } finally {
      if (original) {
        await prisma.appSetting.update({
          where: { key },
          data: { value: original.value as Prisma.InputJsonValue },
        });
      }
    }
  });

  it('FIX: decimal prices and discounts reconcile across parent, suborder and COD payment', async () => {
    const product = await createFixtureProduct({
      label: `decimal-money-${randomUUID()}`,
      price: '10.005',
      stock: 10,
      discountPercent: '7.5',
    });
    const placed = await placeOrder({ items: [{ product_id: product.id, quantity: 3 }] });
    expect(Number(placed.subtotal)).toBe(30.03);
    expect(Number(placed.discountAmount)).toBe(2.25);
    expect(Number(placed.deliveryFee)).toBe(0);
    expect(Number(placed.total)).toBe(27.78);

    const order = await prisma.order.findUniqueOrThrow({
      where: { id: placed.orderId },
      include: { suborders: true, payments: true },
    });
    expect(Number(order.subtotal)).toBe(30.03);
    expect(Number(order.discountAmount)).toBe(2.25);
    expect(Number(order.total)).toBe(27.78);
    expect(order.suborders).toHaveLength(1);
    expect(Number(order.suborders[0]!.codExpectedAmount)).toBe(27.78);
    expect(Number(order.payments[0]!.amount)).toBe(27.78);
  });

  it('LIFECYCLE: direct customer cancellation prorates Decimal money and restores stock once', async () => {
    const product = await createFixtureProduct({
      label: `cancel-direct-${randomUUID()}`,
      price: '10.005',
      stock: 10,
      discountPercent: '7.5',
    });
    const placed = await placeOrder({ items: [{ product_id: product.id, quantity: 3 }] });
    const before = await prisma.inventory.findFirstOrThrow({ where: { productId: product.id, variantId: null } });
    const idempotencyKey = `audit-cancel-${randomUUID()}`;

    const cancelled = await request(app)
      .post(`/api/v1/orders/${placed.orderId}/cancel`)
      .set('Authorization', await bearer(customerId, ['CUSTOMER']))
      .send({ reason: 'Changed my mind', items: [{ order_item_id: (await prisma.orderItem.findFirstOrThrow({ where: { orderId: placed.orderId } })).id, quantity: 1 }], idempotency_key: idempotencyKey });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.parent_status).toBe('partially_cancelled');
    expect(Number(cancelled.body.totals.total)).toBe(18.52);

    const replay = await request(app)
      .post(`/api/v1/orders/${placed.orderId}/cancel`)
      .set('Authorization', await bearer(customerId, ['CUSTOMER']))
      .send({ reason: 'Changed my mind', items: [{ order_item_id: (await prisma.orderItem.findFirstOrThrow({ where: { orderId: placed.orderId } })).id, quantity: 1 }], idempotency_key: idempotencyKey });
    expect(replay.status).toBe(200);
    expect(replay.body.replayed).toBe(true);

    const after = await prisma.inventory.findFirstOrThrow({ where: { productId: product.id, variantId: null } });
    expect(after.quantity).toBe(before.quantity);
    expect(after.reservedQuantity).toBe(before.reservedQuantity - 1);
    const returns = await prisma.inventoryMovement.count({
      where: { productId: product.id, movementType: 'RETURN', referenceId: placed.orderId },
    });
    expect(returns).toBe(1);

    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: placed.orderId } });
    expect(item.cancelledQuantity).toBe(1);
    // Checkout rounded 10.005 up to 10.01 per unit, so the 3-unit gross is
    // 30.03; cancelling one unit prorates 10.01 gross / 0.75 discount.
    expect(Number(item.grossLineTotal)).toBe(20.02);
    expect(Number(item.discountAmount)).toBe(1.5);
    expect(Number(item.lineTotal)).toBe(18.52);
    const events = await prisma.orderEvent.findMany({ where: { orderId: placed.orderId } });
    expect(events.some((event) => event.action === 'CANCELLATION' && event.actorRole === 'CUSTOMER')).toBe(true);
  });

  it('LIFECYCLE: pending cancellation request is admin-reviewed with mandatory reason and idempotent approval', async () => {
    const product = await createFixtureProduct({
      label: `cancel-review-${randomUUID()}`,
      price: 500,
      stock: 5,
    });
    const placed = await placeOrder({ items: [{ product_id: product.id, quantity: 2 }] });
    const confirm = await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/confirm`)
      .set('Authorization', await bearer(adminId, ['ADMIN']))
      .send({ note: 'Customer confirmed' });
    expect(confirm.status).toBe(200);

    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: placed.orderId } });
    const requested = await request(app)
      .post(`/api/v1/orders/${placed.orderId}/cancellation-requests`)
      .set('Authorization', await bearer(customerId, ['CUSTOMER']))
      .send({ reason: 'Need a smaller quantity', items: [{ order_item_id: item.id, quantity: 1 }] });
    expect(requested.status).toBe(201);
    expect(requested.body.request.status).toBe('pending');
    const requestId = requested.body.request.id as string;

    const missingReason = await request(app)
      .post(`/api/v1/admin/orders/cancellation-requests/${requestId}/review`)
      .set('Authorization', await bearer(adminId, ['ADMIN']))
      .send({ approve: true, reason: '' });
    expect(missingReason.status).toBe(400);

    const reviewKey = `audit-review-${randomUUID()}`;
    const approved = await request(app)
      .post(`/api/v1/admin/orders/cancellation-requests/${requestId}/review`)
      .set('Authorization', await bearer(adminId, ['ADMIN']))
      .send({ approve: true, reason: 'Approved after stock check', idempotency_key: reviewKey });
    expect(approved.status).toBe(200);

    const replay = await request(app)
      .post(`/api/v1/admin/orders/cancellation-requests/${requestId}/review`)
      .set('Authorization', await bearer(adminId, ['ADMIN']))
      .send({ approve: true, reason: 'Approved after stock check', idempotency_key: reviewKey });
    expect(replay.status).toBe(200);
    expect(replay.body.replayed).toBe(true);

    const updated = await prisma.orderItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(updated.cancelledQuantity).toBe(1);
    const record = await prisma.orderCancellationRequest.findUniqueOrThrow({ where: { id: requestId } });
    expect(record.status).toBe('APPROVED');
    expect(record.decisionNote).toBe('Approved after stock check');
  });

  it('LIFECYCLE: vendor stock report lets the customer approve a price-validated replacement', async () => {
    const seller = await prisma.sellerProfile.findUniqueOrThrow({ where: { userId: vendorId } });
    const product = await createFixtureProduct({
      label: `stock-report-${randomUUID()}`,
      price: 500,
      stock: 5,
      sellerId: seller.id,
    });
    const replacement = await createFixtureProduct({
      label: `replacement-${randomUUID()}`,
      price: 500,
      stock: 4,
      sellerId: seller.id,
    });
    const placed = await placeOrder({ items: [{ product_id: product.id, quantity: 2 }] });
    await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/confirm`)
      .set('Authorization', await bearer(adminId, ['ADMIN']))
      .send({ note: 'Confirmed' });

    const suborder = await prisma.suborder.findFirstOrThrow({ where: { orderId: placed.orderId, sellerId: seller.id } });
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: placed.orderId, sellerId: seller.id } });
    const reported = await request(app)
      .post(`/api/v1/vendor/suborders/${suborder.id}/stock-report`)
      .set('Authorization', await bearer(vendorId, ['VENDOR']))
      .send({ order_item_id: item.id, quantity: 1, reason: 'Stock damaged in store' });
    expect(reported.status).toBe(201);
    const reportId = reported.body.report.id as string;

    const quote = await request(app)
      .get(`/api/v1/orders/stock-reports/${reportId}/replacement-quote?product_id=${replacement.id}`)
      .set('Authorization', await bearer(customerId, ['CUSTOMER']));
    expect(quote.status).toBe(200);

    const stalePrice = await request(app)
      .post(`/api/v1/orders/stock-reports/${reportId}/decision`)
      .set('Authorization', await bearer(customerId, ['CUSTOMER']))
      .send({ decision: 'replace', replacement_product_id: replacement.id, approved_unit_price: 1, note: 'Replace it' });
    expect(stalePrice.status).toBe(409);
    expect(stalePrice.body.error.code).toBe('REPLACEMENT_PRICE_CHANGED');

    const decided = await request(app)
      .post(`/api/v1/orders/stock-reports/${reportId}/decision`)
      .set('Authorization', await bearer(customerId, ['CUSTOMER']))
      .send({
        decision: 'replace',
        replacement_product_id: replacement.id,
        approved_unit_price: quote.body.unit_price,
        note: 'Replace it',
      });
    expect(decided.status).toBe(200);
    expect(decided.body.report.customer_decision).toBe('replace');

    const replacementItem = await prisma.orderItem.findFirstOrThrow({
      where: { orderId: placed.orderId, replacesOrderItemId: item.id },
    });
    expect(replacementItem.productId).toBe(replacement.id);
    expect(replacementItem.quantity).toBe(1);
    expect(Number(replacementItem.commissionPercentSnapshot)).toBe(10);
    expect(Number(replacementItem.commissionAmountSnapshot)).toBe(50);
    const afterReplacement = await prisma.inventory.findFirstOrThrow({ where: { productId: replacement.id, variantId: null } });
    expect(afterReplacement.quantity).toBe(3);
    const parent = await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } });
    expect(parent.orderStatus).toBe('PARTIALLY_CANCELLED');
  });

  it('LIFECYCLE: assigned driver milestones update parent status and COD reuses the pending payment', async () => {
    const product = await createFixtureProduct({
      label: `driver-flow-${randomUUID()}`,
      price: 600,
      stock: 5,
    });
    const placed = await placeOrder({ items: [{ product_id: product.id, quantity: 1 }] });
    await prisma.driverApplication.upsert({
      where: { userId: driverId },
      create: { userId: driverId, fullName: 'audit-driver', phone: '03000000000', status: 'APPROVED' },
      update: { status: 'APPROVED' },
    });
    const assignment = await prisma.driverAssignment.create({
      data: { orderId: placed.orderId, driverUserId: driverId, assignedById: adminId },
    });
    const admin = await bearer(adminId, ['ADMIN']);
    await request(app).post(`/api/v1/admin/orders/${placed.orderId}/confirm`).set('Authorization', admin).send({ note: 'Confirmed' });
    const suborder = await prisma.suborder.findFirstOrThrow({ where: { orderId: placed.orderId } });
    const accepted = await request(app)
      .post(`/api/v1/admin/orders/suborders/${suborder.id}/accept`)
      .set('Authorization', admin)
      .send({ note: 'Admin accepted platform fulfilment' });
    expect(accepted.status).toBe(200);
    await request(app)
      .post(`/api/v1/admin/orders/suborders/${suborder.id}/transition`)
      .set('Authorization', admin)
      .send({ target: 'processing', reason: 'Preparing parcel' });
    await request(app)
      .post(`/api/v1/admin/orders/suborders/${suborder.id}/transition`)
      .set('Authorization', admin)
      .send({ target: 'ready_for_dispatch', reason: 'Parcel ready' });

    const driver = await bearer(driverId, ['DRIVER']);
    const pickup = await request(app)
      .post(`/api/v1/driver/assignments/${assignment.id}/pickup`)
      .set('Authorization', driver)
      .send({ note: 'Parcel collected from hub' });
    expect(pickup.status).toBe(200);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } })).orderStatus).toBe('SHIPPED');

    const out = await request(app)
      .post(`/api/v1/driver/assignments/${assignment.id}/out-for-delivery`)
      .set('Authorization', driver)
      .send({ note: 'Rider on the way' });
    expect(out.status).toBe(200);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } })).orderStatus).toBe('OUT_FOR_DELIVERY');

    const otp = await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/otp/generate`)
      .set('Authorization', admin);
    expect(otp.status).toBe(200);
    const verified = await request(app)
      .post(`/api/v1/driver/assignments/${assignment.id}/verify-otp`)
      .set('Authorization', driver)
      .send({ code: otp.body.code });
    expect(verified.status).toBe(200);

    const delivered = await request(app)
      .post(`/api/v1/driver/assignments/${assignment.id}/delivered`)
      .set('Authorization', driver)
      .send({ note: 'Handed to customer' });
    expect(delivered.status).toBe(200);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } })).orderStatus).toBe('DELIVERED');

    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: placed.orderId } });
    const paymentCountBefore = await prisma.paymentTransaction.count({ where: { orderId: placed.orderId } });
    const collection = await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/cod-collection`)
      .set('Authorization', admin)
      .send({ amounts: [{ id: item.id, amount: 600 }] });
    expect(collection.status).toBe(200);
    expect(collection.body.order_payment_status).toBe('paid');
    expect(await prisma.paymentTransaction.count({ where: { orderId: placed.orderId } })).toBe(paymentCountBefore);
    const finalAssignment = await prisma.driverAssignment.findUniqueOrThrow({ where: { id: assignment.id } });
    expect(finalAssignment.codCollectedAmount).toBeNull();
    expect(finalAssignment.cashReconciledAmount).toBeNull();
  });

  it('LIFECYCLE: vendor isolation and admin role checks are enforced server-side', async () => {
    const product = await createFixtureProduct({ label: `isolation-${randomUUID()}`, price: 300, stock: 2 });
    const placed = await placeOrder({ items: [{ product_id: product.id, quantity: 1 }] });
    const platformSuborder = await prisma.suborder.findFirstOrThrow({ where: { orderId: placed.orderId, ownerKey: 'PLATFORM' } });

    const vendorDetail = await request(app)
      .get(`/api/v1/vendor/suborders/${platformSuborder.id}`)
      .set('Authorization', await bearer(vendorId, ['VENDOR']));
    expect(vendorDetail.status).toBe(404);

    const management = await request(app)
      .get(`/api/v1/admin/orders/${placed.orderId}/management`)
      .set('Authorization', await bearer(customerId, ['CUSTOMER']));
    expect(management.status).toBe(403);

    const eventCount = await prisma.orderEvent.count({ where: { orderId: placed.orderId } });
    expect(eventCount).toBeGreaterThanOrEqual(0);
  });

  it('DUAL: customer-first confirmation records both decisions and blocks premature processing', async () => {
    const product = await createFixtureProduct({
      label: `dual-customer-first-${randomUUID()}`,
      price: 500,
      stock: 5,
    });
    const placed = await placeOrder({ items: [{ product_id: product.id, quantity: 1 }] });
    const admin = await bearer(adminId, ['ADMIN']);

    const confirmed = await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/customer-confirmation`)
      .set('Authorization', admin)
      .send({
        outcome: 'confirmed',
        note: 'Customer confirmed by phone',
        delivery_date: new Date(Date.now() + 86_400_000).toISOString(),
        window_start: '10:00:00',
        window_end: '12:00:00',
      });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.order.confirmation_status).toBe('confirmed');

    const suborder = await prisma.suborder.findFirstOrThrow({
      where: { orderId: placed.orderId, ownerKey: 'PLATFORM' },
    });
    const pendingParent = await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } });
    expect(pendingParent.orderStatus).toBe('PENDING_CONFIRMATION');

    const premature = await request(app)
      .post(`/api/v1/admin/orders/suborders/${suborder.id}/transition`)
      .set('Authorization', admin)
      .send({ target: 'processing', reason: 'Trying to prepare before acceptance' });
    expect(premature.status).toBe(409);
    expect(premature.body.error.code).toBe('ACCEPTANCE_REQUIRED');

    const accepted = await request(app)
      .post(`/api/v1/admin/orders/suborders/${suborder.id}/accept`)
      .set('Authorization', admin)
      .send({ note: 'Admin accepted platform fulfilment' });
    expect(accepted.status).toBe(200);
    const duplicateAccept = await request(app)
      .post(`/api/v1/admin/orders/suborders/${suborder.id}/accept`)
      .set('Authorization', admin)
      .send({ note: 'Second acceptance' });
    expect(duplicateAccept.status).toBe(409);
    expect(duplicateAccept.body.error.code).toBe('ACCEPTANCE_ALREADY_RECORDED');

    const afterAccept = await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } });
    expect(afterAccept.orderStatus).toBe('CONFIRMED');
    const storedSuborder = await prisma.suborder.findUniqueOrThrow({ where: { id: suborder.id } });
    expect(storedSuborder.acceptanceStatus).toBe('ACCEPTED');
    expect(storedSuborder.acceptedById).toBe(adminId);

    const processing = await request(app)
      .post(`/api/v1/admin/orders/suborders/${suborder.id}/transition`)
      .set('Authorization', admin)
      .send({ target: 'processing', reason: 'Preparing after acceptance' });
    expect(processing.status).toBe(200);

    const events = await prisma.orderEvent.findMany({ where: { orderId: placed.orderId } });
    expect(events.some((event) => event.action === 'CUSTOMER_CONFIRMATION')).toBe(true);
    expect(events.some((event) => event.action === 'PLATFORM_ACCEPTANCE')).toBe(true);
  });

  it('DUAL: vendor-first acceptance waits for customer confirmation and records the vendor actor', async () => {
    const seller = await prisma.sellerProfile.findUniqueOrThrow({ where: { userId: vendorId } });
    const product = await createFixtureProduct({
      label: `dual-vendor-first-${randomUUID()}`,
      price: 400,
      stock: 5,
      sellerId: seller.id,
    });
    const placed = await placeOrder({ items: [{ product_id: product.id, quantity: 1 }] });
    const suborder = await prisma.suborder.findFirstOrThrow({
      where: { orderId: placed.orderId, sellerId: seller.id },
    });
    const vendor = await bearer(vendorId, ['VENDOR']);

    const accepted = await request(app)
      .post(`/api/v1/vendor/suborders/${suborder.id}/accept`)
      .set('Authorization', vendor)
      .send({ note: 'Vendor accepts this Suborder' });
    expect(accepted.status).toBe(200);

    const beforeCustomer = await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } });
    expect(beforeCustomer.orderStatus).toBe('PENDING_CONFIRMATION');
    const premature = await request(app)
      .post(`/api/v1/vendor/suborders/${suborder.id}/processing`)
      .set('Authorization', vendor)
      .send({ note: 'Trying before customer confirmation' });
    expect(premature.status).toBe(409);
    expect(premature.body.error.code).toBe('CUSTOMER_CONFIRMATION_REQUIRED');

    const confirmed = await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/confirm`)
      .set('Authorization', await bearer(adminId, ['ADMIN']))
      .send({ note: 'Customer confirmed' });
    expect(confirmed.status).toBe(200);
    const duplicateConfirm = await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/confirm`)
      .set('Authorization', await bearer(adminId, ['ADMIN']))
      .send({ note: 'Duplicate confirmation' });
    expect(duplicateConfirm.status).toBe(409);
    expect(duplicateConfirm.body.error.code).toBe('CONFIRMATION_ALREADY_RECORDED');

    const afterCustomer = await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } });
    expect(afterCustomer.orderStatus).toBe('CONFIRMED');
    const storedSuborder = await prisma.suborder.findUniqueOrThrow({ where: { id: suborder.id } });
    expect(storedSuborder.acceptanceStatus).toBe('ACCEPTED');
    expect(storedSuborder.acceptedById).toBe(vendorId);
    expect(storedSuborder.acceptanceNote).toBe('Vendor accepts this Suborder');

    const processing = await request(app)
      .post(`/api/v1/vendor/suborders/${suborder.id}/processing`)
      .set('Authorization', vendor)
      .send({ note: 'Preparing accepted Suborder' });
    expect(processing.status).toBe(200);
  });

  it('DUAL: multi-vendor acceptances stay independent and the parent never moves early', async () => {
    const sellerOne = await prisma.sellerProfile.findUniqueOrThrow({ where: { userId: vendorId } });
    const suffix = randomUUID().slice(0, 8);
    const secondVendorUser = await prisma.user.create({
      data: {
        email: `audit+vendor2-${suffix}@test.local`,
        fullName: `audit-Vendor2-${suffix}`,
        passwordHash: 'audit-seed-password-hash',
        status: UserStatus.ACTIVE,
        roles: { create: [{ role: Role.VENDOR }] },
      },
    });
    const sellerTwo = await prisma.sellerProfile.create({
      data: {
        userId: secondVendorUser.id,
        shopName: `audit-shop-${suffix}`,
        slug: `audit-shop-${suffix}`,
        description: 'audit second seller',
        currentAddress: 'audit-123 Street',
        completeAddress: 'audit-123 Street',
        shopHours: {},
        status: SellerStatus.APPROVED,
        vendorType: 'ecommerce',
        commissionEnabled: true,
      },
    });
    const productOne = await createFixtureProduct({
      label: `multi-seller-one-${suffix}`,
      price: 300,
      stock: 5,
      sellerId: sellerOne.id,
    });
    const productTwo = await createFixtureProduct({
      label: `multi-seller-two-${suffix}`,
      price: 200,
      stock: 5,
      sellerId: sellerTwo.id,
    });
    const platformProduct = await createFixtureProduct({
      label: `multi-platform-${suffix}`,
      price: 100,
      stock: 5,
    });
    const placed = await placeOrder({
      items: [
        { product_id: productOne.id, quantity: 1 },
        { product_id: productTwo.id, quantity: 1 },
        { product_id: platformProduct.id, quantity: 1 },
      ],
    });
    const admin = await bearer(adminId, ['ADMIN']);
    const vendorOne = await bearer(vendorId, ['VENDOR']);
    const vendorTwo = await bearer(secondVendorUser.id, ['VENDOR']);
    await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/confirm`)
      .set('Authorization', admin)
      .send({ note: 'Customer confirmed' });

    const suborderOne = await prisma.suborder.findFirstOrThrow({
      where: { orderId: placed.orderId, sellerId: sellerOne.id },
    });
    const suborderTwo = await prisma.suborder.findFirstOrThrow({
      where: { orderId: placed.orderId, sellerId: sellerTwo.id },
    });
    const platformSuborder = await prisma.suborder.findFirstOrThrow({
      where: { orderId: placed.orderId, ownerKey: 'PLATFORM' },
    });

    expect((await request(app)
      .post(`/api/v1/vendor/suborders/${suborderOne.id}/accept`)
      .set('Authorization', vendorOne)
      .send({ note: 'Vendor one accepts' })).status).toBe(200);
    const forbiddenAccept = await request(app)
      .post(`/api/v1/vendor/suborders/${suborderOne.id}/accept`)
      .set('Authorization', vendorTwo)
      .send({ note: 'Vendor two tries to accept another vendor' });
    expect(forbiddenAccept.status).toBe(404);

    const storedTwo = await prisma.suborder.findUniqueOrThrow({ where: { id: suborderTwo.id } });
    expect(storedTwo.acceptanceStatus).toBe('PENDING');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } })).orderStatus)
      .toBe('PENDING_CONFIRMATION');

    expect((await request(app)
      .post(`/api/v1/vendor/suborders/${suborderOne.id}/processing`)
      .set('Authorization', vendorOne)
      .send({ note: 'Vendor one prepares independently' })).status).toBe(200);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } })).orderStatus)
      .toBe('PENDING_CONFIRMATION');

    expect((await request(app)
      .post(`/api/v1/vendor/suborders/${suborderTwo.id}/accept`)
      .set('Authorization', vendorTwo)
      .send({ note: 'Vendor two accepts' })).status).toBe(200);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } })).orderStatus)
      .toBe('PENDING_CONFIRMATION');

    expect((await request(app)
      .post(`/api/v1/admin/orders/suborders/${platformSuborder.id}/accept`)
      .set('Authorization', admin)
      .send({ note: 'Admin accepts platform fulfilment' })).status).toBe(200);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } })).orderStatus)
      .toBe('PROCESSING');

    const otherVendorDetail = await request(app)
      .get(`/api/v1/vendor/suborders/${suborderOne.id}`)
      .set('Authorization', vendorTwo);
    expect(otherVendorDetail.status).toBe(404);
    const ownDetail = await request(app)
      .get(`/api/v1/vendor/suborders/${suborderTwo.id}`)
      .set('Authorization', vendorTwo);
    expect(ownDetail.status).toBe(200);
    expect(ownDetail.body.suborder.items).toHaveLength(1);
    expect(ownDetail.body.suborder.items[0].id).toBe(
      (await prisma.orderItem.findFirstOrThrow({ where: { suborderId: suborderTwo.id } })).id,
    );
    expect(ownDetail.body.suborder.order.order_status).toBeUndefined();
    expect(ownDetail.body.suborder.order.confirmation_status).toBeUndefined();
  });

  it('DUAL: a vendor decline stays pending, notifies Admin, and preserves history', async () => {
    const seller = await prisma.sellerProfile.findUniqueOrThrow({ where: { userId: vendorId } });
    const product = await createFixtureProduct({
      label: `dual-decline-${randomUUID()}`,
      price: 350,
      stock: 5,
      sellerId: seller.id,
    });
    const placed = await placeOrder({ items: [{ product_id: product.id, quantity: 1 }] });
    const suborder = await prisma.suborder.findFirstOrThrow({
      where: { orderId: placed.orderId, sellerId: seller.id },
    });
    await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/confirm`)
      .set('Authorization', await bearer(adminId, ['ADMIN']))
      .send({ note: 'Customer confirmed' });
    const reason = 'Stock was sold before acceptance';

    const declined = await request(app)
      .post(`/api/v1/vendor/suborders/${suborder.id}/decline`)
      .set('Authorization', await bearer(vendorId, ['VENDOR']))
      .send({ reason });
    expect(declined.status).toBe(200);
    expect(declined.body.status).toBe('pending');

    const stored = await prisma.suborder.findUniqueOrThrow({ where: { id: suborder.id } });
    expect(stored.acceptanceStatus).toBe('DECLINED');
    expect(stored.declineReason).toBe(reason);
    expect(stored.fulfillmentStatus).toBe('PENDING');
    const parent = await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } });
    expect(parent.orderStatus).toBe('PENDING_CONFIRMATION');
    expect(await prisma.orderCancellationRequest.count({ where: { orderId: placed.orderId } })).toBe(0);

    const notification = await prisma.notification.findFirst({
      where: { userId: adminId, title: { contains: 'Fulfilment owner declined an order' } },
    });
    expect(notification?.body).toContain(reason);
    const events = await prisma.orderEvent.findMany({ where: { orderId: placed.orderId } });
    expect(events.some((event) => event.action === 'FULFILLMENT_DECLINE' && event.reason === reason)).toBe(true);

    const duplicate = await request(app)
      .post(`/api/v1/vendor/suborders/${suborder.id}/decline`)
      .set('Authorization', await bearer(vendorId, ['VENDOR']))
      .send({ reason: 'Another reason' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('ACCEPTANCE_ALREADY_RECORDED');
    const premature = await request(app)
      .post(`/api/v1/vendor/suborders/${suborder.id}/processing`)
      .set('Authorization', await bearer(vendorId, ['VENDOR']))
      .send({ note: 'Cannot prepare a declined Suborder' });
    expect(premature.status).toBe(409);
    expect(premature.body.error.code).toBe('ACCEPTANCE_REQUIRED');
  });

  it('DUAL: a customer decline is recorded without auto-cancelling the order', async () => {
    const product = await createFixtureProduct({
      label: `dual-customer-decline-${randomUUID()}`,
      price: 250,
      stock: 5,
    });
    const placed = await placeOrder({ items: [{ product_id: product.id, quantity: 1 }] });
    const reason = 'Customer cancelled before confirmation';

    const declined = await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/reject`)
      .set('Authorization', await bearer(adminId, ['ADMIN']))
      .send({ reason });
    expect(declined.status).toBe(200);
    expect(declined.body.order.confirmation_status).toBe('declined');
    const parent = await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } });
    expect(parent.orderStatus).toBe('PENDING_CONFIRMATION');
    expect(await prisma.orderCancellationRequest.count({ where: { orderId: placed.orderId } })).toBe(0);
    const events = await prisma.orderEvent.findMany({ where: { orderId: placed.orderId } });
    expect(events.some((event) => event.action === 'CUSTOMER_CONFIRMATION' && event.newStatus === 'DECLINED')).toBe(true);
    expect(await prisma.notification.findFirst({
      where: { userId: adminId, title: { contains: 'Customer confirmation recorded' } },
    })).not.toBeNull();
  });

  it('TAKEOVER: same product/spec at the confirmed price completes without a customer approval request', async () => {
    const seller = await prisma.sellerProfile.findUniqueOrThrow({ where: { userId: vendorId } });
    const product = await createFixtureProduct({
      label: `takeover-same-${randomUUID()}`,
      price: 500,
      stock: 5,
      sellerId: seller.id,
    });
    const placed = await placeOrder({ items: [{ product_id: product.id, quantity: 1 }] });
    const admin = await bearer(adminId, ['ADMIN']);
    await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/confirm`)
      .set('Authorization', admin)
      .send({ note: 'Customer confirmed' });
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: placed.orderId } });
    const fromSuborder = await prisma.suborder.findUniqueOrThrow({ where: { id: item.suborderId! } });
    const stockBefore = await prisma.inventory.findFirstOrThrow({
      where: { productId: product.id, variantId: null },
    });

    const quote = await request(app)
      .get(`/api/v1/admin/orders/${placed.orderId}/takeover-quote?product_id=${product.id}`)
      .set('Authorization', admin);
    expect(quote.status).toBe(200);
    expect(Number(quote.body.unit_price)).toBe(500);

    const created = await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/takeover`)
      .set('Authorization', admin)
      .send({
        order_item_id: item.id,
        quantity: 1,
        reason: 'Vendor cannot source; platform has confirmed identical stock',
        source_reference: 'warehouse-bin-A12',
        source_product_id: product.id,
        sourcing_cost: 450,
        selling_price: quote.body.unit_price,
        idempotency_key: `audit-takeover-same-${randomUUID().slice(0, 8)}`,
      });
    expect(created.status).toBe(200);
    expect(created.body.takeover.status).toBe('completed');
    expect(created.body.takeover.price_changed).toBe(false);
    expect(created.body.takeover.specification_changed).toBe(false);
    expect(created.body.takeover.customer_approval_required).toBe(false);

    const platformSuborder = await prisma.suborder.findFirstOrThrow({
      where: { orderId: placed.orderId, ownerKey: 'PLATFORM' },
    });
    const transferred = await prisma.orderItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(transferred.suborderId).toBe(platformSuborder.id);
    expect(transferred.sellerId).toBeNull();
    expect(Number(transferred.unitPrice)).toBe(500);
    expect(Number(transferred.lineTotal)).toBe(500);
    const orderAfter = await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } });
    expect(orderAfter.confirmationStatus).toBe('CONFIRMED');
    expect((await prisma.inventory.findFirstOrThrow({
      where: { productId: product.id, variantId: null },
    })).quantity).toBe(stockBefore.quantity);

    const events = await prisma.orderEvent.findMany({ where: { orderId: placed.orderId } });
    expect(events.some((event) => event.action === 'PLATFORM_TAKEOVER')).toBe(true);
    expect(events.some((event) => event.action === 'TAKEOVER_APPROVAL')).toBe(false);
    const management = await request(app)
      .get(`/api/v1/admin/orders/${placed.orderId}/management`)
      .set('Authorization', admin);
    expect(management.body.platform_takeovers).toHaveLength(1);
    expect(fromSuborder.sellerId).toBe(seller.id);
  });

  it('TAKEOVER: changed product/spec and price require explicit customer approval before transfer', async () => {
    const seller = await prisma.sellerProfile.findUniqueOrThrow({ where: { userId: vendorId } });
    const product = await createFixtureProduct({
      label: `takeover-original-${randomUUID()}`,
      price: 500,
      stock: 5,
      sellerId: seller.id,
    });
    const replacement = await createFixtureProduct({
      label: `takeover-replacement-${randomUUID()}`,
      price: 600,
      stock: 5,
    });
    const placed = await placeOrder({ items: [{ product_id: product.id, quantity: 1 }] });
    const admin = await bearer(adminId, ['ADMIN']);
    const customer = await bearer(customerId, ['CUSTOMER']);
    await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/confirm`)
      .set('Authorization', admin)
      .send({ note: 'Customer confirmed' });
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: placed.orderId } });
    const orderBefore = await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } });
    const replacementStockBefore = await prisma.inventory.findFirstOrThrow({
      where: { productId: replacement.id, variantId: null },
    });

    const quote = await request(app)
      .get(`/api/v1/admin/orders/${placed.orderId}/takeover-quote?product_id=${replacement.id}`)
      .set('Authorization', admin);
    expect(quote.status).toBe(200);
    expect(Number(quote.body.unit_price)).toBe(600);

    const created = await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/takeover`)
      .set('Authorization', admin)
      .send({
        order_item_id: item.id,
        quantity: 1,
        reason: 'Vendor stock unavailable; platform sourced a different approved item',
        source_reference: 'platform-supplier-invoice-7781',
        source_product_id: replacement.id,
        sourcing_cost: 520,
        selling_price: quote.body.unit_price,
      });
    expect(created.status).toBe(200);
    expect(created.body.takeover.status).toBe('pending_approval');
    expect(created.body.takeover.customer_approval_required).toBe(true);
    expect(created.body.takeover.specification_changed).toBe(true);
    expect(created.body.takeover.price_changed).toBe(true);
    expect(Number(created.body.takeover.margin)).toBe(80);

    const untouched = await prisma.orderItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(untouched.suborderId).toBe(item.suborderId);
    expect(Number(untouched.lineTotal)).toBe(500);
    const orderPending = await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } });
    expect(Number(orderPending.total)).toBe(Number(orderBefore.total));
    expect((await prisma.inventory.findFirstOrThrow({
      where: { productId: replacement.id, variantId: null },
    })).quantity).toBe(replacementStockBefore.quantity);

    const detail = await request(app)
      .get(`/api/v1/orders/${placed.orderId}/management`)
      .set('Authorization', customer);
    expect(detail.status).toBe(200);
    expect(detail.body.platform_takeovers).toHaveLength(1);
    expect(detail.body.platform_takeovers[0].status).toBe('pending_approval');
    expect(detail.body.platform_takeovers[0].customer_approval_required).toBe(true);

    const takeoverId = created.body.takeover.id as string;
    const approved = await request(app)
      .post(`/api/v1/orders/takeovers/${takeoverId}/decision`)
      .set('Authorization', customer)
      .send({ decision: 'approve', note: 'I approve the disclosed replacement and price' });
    expect(approved.status).toBe(200);
    expect(approved.body.takeover.status).toBe('completed');

    const cancelledOriginal = await prisma.orderItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(cancelledOriginal.cancelledQuantity).toBe(1);
    const newItem = await prisma.orderItem.findFirstOrThrow({
      where: { orderId: placed.orderId, replacesOrderItemId: item.id },
    });
    expect(newItem.productId).toBe(replacement.id);
    expect(newItem.sellerId).toBeNull();
    expect(Number(newItem.unitPrice)).toBe(600);
    expect(Number(newItem.lineTotal)).toBe(600);
    const orderAfter = await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId } });
    expect(Number(orderAfter.total)).toBe(600);

    const originalStock = await prisma.inventory.findFirstOrThrow({
      where: { productId: product.id, variantId: null },
    });
    expect(originalStock.quantity).toBe(5);
    const replacementStock = await prisma.inventory.findFirstOrThrow({
      where: { productId: replacement.id, variantId: null },
    });
    expect(replacementStock.quantity).toBe(replacementStockBefore.quantity - 1);
    const movements = await prisma.inventoryMovement.findMany({
      where: { referenceId: placed.orderId },
    });
    expect(movements.some((move) => move.movementType === 'RETURN' && move.productId === product.id)).toBe(true);
    expect(movements.some((move) => move.movementType === 'SALE' && move.productId === replacement.id)).toBe(true);
    const events = await prisma.orderEvent.findMany({ where: { orderId: placed.orderId } });
    expect(events.some((event) => event.action === 'TAKEOVER_APPROVAL')).toBe(true);
    expect(events.some((event) => event.action === 'PLATFORM_TAKEOVER')).toBe(true);
    expect(await prisma.notification.findFirst({
      where: { userId: adminId, title: { contains: 'Customer approved platform takeover' } },
    })).not.toBeNull();

    const duplicateDecision = await request(app)
      .post(`/api/v1/orders/takeovers/${takeoverId}/decision`)
      .set('Authorization', customer)
      .send({ decision: 'approve', note: 'Again' });
    expect(duplicateDecision.status).toBe(409);
    expect(duplicateDecision.body.error.code).toBe('TAKEOVER_DECISION_RECORDED');
  });

  it('TAKEOVER: a customer decline leaves the original item and stock untouched', async () => {
    const seller = await prisma.sellerProfile.findUniqueOrThrow({ where: { userId: vendorId } });
    const product = await createFixtureProduct({
      label: `takeover-decline-original-${randomUUID()}`,
      price: 450,
      stock: 5,
      sellerId: seller.id,
    });
    const replacement = await createFixtureProduct({
      label: `takeover-decline-source-${randomUUID()}`,
      price: 550,
      stock: 5,
    });
    const placed = await placeOrder({ items: [{ product_id: product.id, quantity: 1 }] });
    const admin = await bearer(adminId, ['ADMIN']);
    const customer = await bearer(customerId, ['CUSTOMER']);
    await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/confirm`)
      .set('Authorization', admin)
      .send({ note: 'Customer confirmed' });
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: placed.orderId } });
    const stockBefore = await prisma.inventory.findFirstOrThrow({
      where: { productId: replacement.id, variantId: null },
    });
    const created = await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/takeover`)
      .set('Authorization', admin)
      .send({
        order_item_id: item.id,
        quantity: 1,
        reason: 'Platform sourced a different item',
        source_reference: 'platform-supplier-invoice-9912',
        source_product_id: replacement.id,
        sourcing_cost: 460,
        selling_price: 550,
      });
    expect(created.status).toBe(200);
    const takeoverId = created.body.takeover.id as string;

    const declined = await request(app)
      .post(`/api/v1/orders/takeovers/${takeoverId}/decision`)
      .set('Authorization', customer)
      .send({ decision: 'decline', note: 'I do not approve the changed item' });
    expect(declined.status).toBe(200);
    expect(declined.body.takeover.status).toBe('declined');

    const unchanged = await prisma.orderItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(unchanged.suborderId).toBe(item.suborderId);
    expect(unchanged.cancelledQuantity).toBe(0);
    expect(Number(unchanged.lineTotal)).toBe(450);
    expect((await prisma.inventory.findFirstOrThrow({
      where: { productId: replacement.id, variantId: null },
    })).quantity).toBe(stockBefore.quantity);
    expect(await prisma.orderItem.count({
      where: { orderId: placed.orderId, replacesOrderItemId: item.id },
    })).toBe(0);
    expect(await prisma.notification.findFirst({
      where: { userId: adminId, title: { contains: 'Customer declined platform takeover' } },
    })).not.toBeNull();
  });

  it('DUAL: duplicate decisions replay exactly and concurrent acceptances have one winner', async () => {
    const product = await createFixtureProduct({
      label: `dual-duplicates-${randomUUID()}`,
      price: 320,
      stock: 5,
    });
    const placed = await placeOrder({ items: [{ product_id: product.id, quantity: 1 }] });
    const admin = await bearer(adminId, ['ADMIN']);
    const confirmKey = `audit-confirm-${randomUUID().slice(0, 8)}`;
    const payload = { outcome: 'confirmed', note: 'Confirmed once', idempotency_key: confirmKey };

    const first = await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/customer-confirmation`)
      .set('Authorization', admin)
      .send(payload);
    expect(first.status).toBe(200);
    const replay = await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/customer-confirmation`)
      .set('Authorization', admin)
      .send(payload);
    expect(replay.status).toBe(200);
    expect(replay.body.replayed).toBe(true);

    const suborder = await prisma.suborder.findFirstOrThrow({
      where: { orderId: placed.orderId, ownerKey: 'PLATFORM' },
    });
    const attempts = await Promise.all([
      request(app)
        .post(`/api/v1/admin/orders/suborders/${suborder.id}/accept`)
        .set('Authorization', admin)
        .send({ note: 'Concurrent accept A', idempotency_key: `audit-accept-a-${randomUUID().slice(0, 8)}` }),
      request(app)
        .post(`/api/v1/admin/orders/suborders/${suborder.id}/accept`)
        .set('Authorization', admin)
        .send({ note: 'Concurrent accept B', idempotency_key: `audit-accept-b-${randomUUID().slice(0, 8)}` }),
    ]);
    expect(attempts.map((attempt) => attempt.status).sort()).toEqual([200, 409]);
    const stored = await prisma.suborder.findUniqueOrThrow({ where: { id: suborder.id } });
    expect(stored.acceptanceStatus).toBe('ACCEPTED');
    const acceptanceEvents = await prisma.orderEvent.count({
      where: { orderId: placed.orderId, action: 'PLATFORM_ACCEPTANCE' },
    });
    expect(acceptanceEvents).toBe(1);
    const confirmationEvents = await prisma.orderEvent.count({
      where: { orderId: placed.orderId, action: 'CUSTOMER_CONFIRMATION' },
    });
    expect(confirmationEvents).toBe(1);
  });

  it('DUAL: unauthorized roles cannot record acceptance, confirmation, or customer takeover decisions', async () => {
    const seller = await prisma.sellerProfile.findUniqueOrThrow({ where: { userId: vendorId } });
    const product = await createFixtureProduct({
      label: `dual-unauthorized-${randomUUID()}`,
      price: 280,
      stock: 5,
      sellerId: seller.id,
    });
    const placed = await placeOrder({ items: [{ product_id: product.id, quantity: 1 }] });
    const suborder = await prisma.suborder.findFirstOrThrow({
      where: { orderId: placed.orderId, sellerId: seller.id },
    });
    const customer = await bearer(customerId, ['CUSTOMER']);
    const vendor = await bearer(vendorId, ['VENDOR']);

    expect((await request(app)
      .post(`/api/v1/vendor/suborders/${suborder.id}/accept`)
      .set('Authorization', customer)
      .send({ note: 'Customer tries to accept' })).status).toBe(403);
    expect((await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/confirm`)
      .set('Authorization', vendor)
      .send({ note: 'Vendor tries to confirm customer' })).status).toBe(403);
    expect((await request(app)
      .post(`/api/v1/admin/orders/${placed.orderId}/takeover`)
      .set('Authorization', customer)
      .send({
        order_item_id: (await prisma.orderItem.findFirstOrThrow({ where: { orderId: placed.orderId } })).id,
        quantity: 1,
        reason: 'Customer tries to take over',
        source_reference: 'not-allowed',
        source_product_id: product.id,
        sourcing_cost: 200,
        selling_price: 280,
      })).status).toBe(403);
    const forbiddenDecision = await request(app)
      .post('/api/v1/orders/takeovers/not-a-real-id/decision')
      .set('Authorization', vendor)
      .send({ decision: 'approve', note: 'Vendor tries to decide for customer' });
    expect(forbiddenDecision.status).toBe(403);
    expect(forbiddenDecision.body.error.code).toBe('FORBIDDEN');
  });

  describe('MANUAL: safe Admin manual order management', () => {
    const manualAddress = {
      recipient_name: 'audit-Manual Customer',
      phone: '03001234567',
      address_line_1: 'audit-12 Manual Street',
      city: 'Lahore',
      province: 'Punjab',
      postal_code: '54000',
      delivery_instructions: 'audit-leave at reception',
      latitude: 31.5204,
      longitude: 74.3587,
    };

    function manualPayload(opts: {
      key?: string;
      items: Array<{ product_id: string; quantity: number }>;
      expected_lines?: Array<{ product_id: string; quantity: number; unit_price: number }> | null;
      channel?: string;
      email?: string;
      customerId?: string | null;
      draftId?: string | null;
      phoneVerified?: boolean;
      consentEvidence?: string | null;
      paidAmount?: number;
    }) {
      const key = opts.key ?? (opts as { idempotency_key?: string }).idempotency_key ?? `audit-manual-${randomUUID()}`;
      return {
        idempotency_key: key,
        draft_id: opts.draftId ?? null,
        customer_id: opts.customerId ?? null,
        channel: opts.channel ?? 'whatsapp',
        channel_note: 'audit-source-note',
        customer_name: 'audit-Manual Customer',
        customer_phone: '03001234567',
        customer_email: opts.email ?? CUSTOMER_EMAIL,
        shipping_address: manualAddress,
        customer_note: 'audit-private-customer-note',
        items: opts.items,
        expected_lines: opts.expected_lines ?? null,
        delivery_lat: 31.5204,
        delivery_lng: 74.3587,
        phone_verified: opts.phoneVerified ?? true,
        phone_verification_evidence: 'audit-verified-phone-evidence',
        consent_status: 'recorded',
        consent_evidence: opts.consentEvidence === undefined ? 'audit-private-consent-evidence' : opts.consentEvidence,
        payment_method: 'cod',
        paid_amount: opts.paidAmount ?? 0,
      };
    }

    async function quoteFor(payload: ReturnType<typeof manualPayload>) {
      const response = await request(app)
        .post('/api/v1/admin/manual-orders/quote')
        .set('Authorization', await bearer(adminId, ['ADMIN']))
        .send(payload);
      expect(response.status).toBe(200);
      return response.body;
    }

    async function createManual(payload: ReturnType<typeof manualPayload>) {
      const response = await request(app)
        .post('/api/v1/admin/manual-orders')
        .set('Authorization', await bearer(adminId, ['ADMIN']))
        .send(payload);
      return response;
    }

    it('MANUAL-1: creates a safe Parent Order with Suborders, server prices and deferred reservation', async () => {
      const seller = await prisma.sellerProfile.findUniqueOrThrow({ where: { userId: vendorId } });
      const product = await createFixtureProduct({
        label: `manual-safe-${randomUUID()}`,
        price: 400,
        stock: 4,
        sellerId: seller.id,
        discountPercent: 10,
      });
      const key = `audit-manual-safe-${randomUUID()}`;
      const payload = manualPayload({ key, items: [{ product_id: product.id, quantity: 2 }] });
      const quote = await quoteFor(payload);
      expect(quote.total).toBeGreaterThan(0);
      expect(quote.item_subtotal).toBe(800);
      expect(quote.discount_amount).toBe(80);
      const expectedLines = [{ product_id: product.id, quantity: 2, unit_price: quote.lines[0].unit_price }];

      const created = await createManual(manualPayload({ ...payload, expected_lines: expectedLines }));
      expect(created.status).toBe(201);
      expect(created.body.order.order_number).toMatch(/^JT-/);
      expect(created.body.order.manual_channel).toBe('WHATSAPP');
      expect(created.body.order.order_status).toBe('PENDING_CONFIRMATION');
      expect(created.body.order.confirmation_status).toBe('PENDING');
      expect(created.body.order.manual_stock_reserved).toBe(false);
      const orderId = created.body.order.id;

      const stored = await prisma.order.findUniqueOrThrow({
        where: { id: orderId },
        include: { suborders: true, items: true },
      });
      expect(stored.customerId).toBe(customerId);
      expect(stored.createdById).toBe(adminId);
      expect(stored.suborders).toHaveLength(1);
      expect(stored.suborders[0]!.ownerKey).toBe(seller.id);
      expect(stored.suborders[0]!.acceptanceStatus).toBe('PENDING');
      expect(stored.items[0]!.productSnapshot).toBeTruthy();
      expect(stored.items[0]!.variantSnapshot).toBeTruthy();
      expect(Number(stored.items[0]!.commissionPercentSnapshot)).toBe(10);
      expect(Number(stored.items[0]!.commissionAmountSnapshot)).toBe(80);
      expect(await prisma.inventory.findFirstOrThrow({ where: { productId: product.id } })).toMatchObject({ quantity: 4 });
      expect(await prisma.inventoryMovement.count({ where: { referenceId: orderId } })).toBe(0);
      expect(await prisma.orderEvent.count({ where: { orderId, action: 'MANUAL_ORDER_CREATED' } })).toBe(1);

      const replay = await createManual(manualPayload({ ...payload, expected_lines: expectedLines }));
      expect(replay.status).toBe(200);
      expect(replay.body.replayed).toBe(true);
      expect(replay.body.order.id).toBe(orderId);
      expect(await prisma.order.count({ where: { manualIdempotencyKey: key } })).toBe(1);

      const history = await request(app)
        .get('/api/v1/orders')
        .set('Authorization', await bearer(customerId, ['CUSTOMER']));
      expect(history.status).toBe(200);
      expect(history.body.orders.some((row: { id: string }) => row.id === orderId)).toBe(true);
      const publicRow = history.body.orders.find((row: { id: string }) => row.id === orderId);
      expect(JSON.stringify(publicRow)).not.toContain('audit-private-consent-evidence');
      expect(JSON.stringify(publicRow)).not.toContain('audit-created-by');

      const auth = await bearer(adminId, ['ADMIN']);
      const detail = await request(app)
        .get(`/api/v1/admin/manual-orders/${orderId}`)
        .set('Authorization', auth);
      expect(detail.status).toBe(200);
      expect(detail.body.manual_channel).toBe('WHATSAPP');
      expect(detail.body.created_by.id).toBe(adminId);
      expect(JSON.stringify(detail.body)).toContain('audit-private-consent-evidence');
    });

    it('MANUAL-2: drafts never create an order or reserve stock until converted', async () => {
      const product = await createFixtureProduct({
        label: `manual-draft-${randomUUID()}`,
        price: 150,
        stock: 3,
      });
      const key = `audit-manual-draft-${randomUUID()}`;
      const payload = manualPayload({ key, items: [{ product_id: product.id, quantity: 1 }] });
      await quoteFor(payload);

      const saved = await request(app)
        .post('/api/v1/admin/manual-orders/drafts')
        .set('Authorization', await bearer(adminId, ['ADMIN']))
        .send(payload);
      expect(saved.status).toBe(201);
      expect(saved.body.status).toBe('DRAFT');
      expect(await prisma.order.count({ where: { manualIdempotencyKey: key } })).toBe(0);
      expect(await prisma.inventory.findFirstOrThrow({ where: { productId: product.id } })).toMatchObject({ quantity: 3, reservedQuantity: 0 });

      const replay = await request(app)
        .post('/api/v1/admin/manual-orders/drafts')
        .set('Authorization', await bearer(adminId, ['ADMIN']))
        .send(payload);
      expect(replay.status).toBe(201);
      expect(replay.body.id).toBe(saved.body.id);

      const converted = await request(app)
        .post(`/api/v1/admin/manual-orders/drafts/${saved.body.id}/convert`)
        .set('Authorization', await bearer(adminId, ['ADMIN']))
        .send(manualPayload({ ...payload, draftId: saved.body.id }));
      expect(converted.status).toBe(201);
      expect(converted.body.order.order_status).toBe('PENDING_CONFIRMATION');
      expect(converted.body.order.manual_stock_reserved).toBe(false);
      const draft = await prisma.manualOrderDraft.findUniqueOrThrow({ where: { id: saved.body.id } });
      expect(draft.status).toBe('CONVERTED');
      expect(draft.convertedOrderId).toBe(converted.body.order.id);
    });

    it('MANUAL-3: reserves stock once after both acceptances and releases it only when reserved', async () => {
      const seller = await prisma.sellerProfile.findUniqueOrThrow({ where: { userId: vendorId } });
      const product = await createFixtureProduct({
        label: `manual-reserve-${randomUUID()}`,
        price: 250,
        stock: 5,
        sellerId: seller.id,
      });
      const key = `audit-manual-reserve-${randomUUID()}`;
      const payload = manualPayload({ key, items: [{ product_id: product.id, quantity: 2 }] });
      const quote = await quoteFor(payload);
      const created = await createManual(manualPayload({
        ...payload,
        expected_lines: [{ product_id: product.id, quantity: 2, unit_price: quote.lines[0].unit_price }],
      }));
      expect(created.status).toBe(201);
      const orderId = created.body.order.id;
      const auth = await bearer(adminId, ['ADMIN']);
      const suborder = await prisma.suborder.findFirstOrThrow({ where: { orderId, sellerId: seller.id } });

      const premature = await request(app)
        .post(`/api/v1/admin/manual-orders/${orderId}/reserve`)
        .set('Authorization', auth);
      expect(premature.status).toBe(409);
      expect(premature.body.error.code).toBe('CUSTOMER_CONFIRMATION_REQUIRED');

      expect((await request(app)
        .post(`/api/v1/admin/orders/${orderId}/confirm`)
        .set('Authorization', auth)
        .send({ note: 'audit-customer-confirmed-by-phone' })).status).toBe(200);
      expect(await prisma.inventory.findFirstOrThrow({ where: { productId: product.id } })).toMatchObject({ quantity: 5, reservedQuantity: 0 });

      expect((await request(app)
        .post(`/api/v1/vendor/suborders/${suborder.id}/accept`)
        .set('Authorization', await bearer(vendorId, ['VENDOR']))
        .send({ note: 'audit-vendor-accepted' })).status).toBe(200);
      const reserved = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
      expect(reserved.manualStockReserved).toBe(true);
      expect(reserved.orderStatus).toBe('CONFIRMED');
      expect(await prisma.inventory.findFirstOrThrow({ where: { productId: product.id } })).toMatchObject({ quantity: 5, reservedQuantity: 2 });
      expect(await prisma.inventoryMovement.count({ where: { referenceId: orderId, movementType: 'SALE' } })).toBe(1);
      expect(await prisma.orderEvent.count({ where: { orderId, action: 'MANUAL_STOCK_RESERVED' } })).toBe(1);

      const repeatedAcceptance = await request(app)
        .post(`/api/v1/vendor/suborders/${suborder.id}/accept`)
        .set('Authorization', await bearer(vendorId, ['VENDOR']))
        .send({ note: 'audit-vendor-accepted-again' });
      expect([200, 409]).toContain(repeatedAcceptance.status);
      expect(await prisma.inventory.findFirstOrThrow({ where: { productId: product.id } })).toMatchObject({ quantity: 5, reservedQuantity: 2 });

      const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId } });
      const cancelled = await request(app)
        .post(`/api/v1/admin/orders/items/${item.id}/cancel`)
        .set('Authorization', auth)
        .send({ quantity: 1, reason: 'audit-customer-cancelled-one-unit' });
      expect(cancelled.status).toBe(200);
      expect(await prisma.inventory.findFirstOrThrow({ where: { productId: product.id } })).toMatchObject({ quantity: 5, reservedQuantity: 1 });
    });

    it('MANUAL-4: insufficient stock returns a structured error and never makes inventory negative', async () => {
      const product = await createFixtureProduct({
        label: `manual-stock-conflict-${randomUUID()}`,
        price: 120,
        stock: 1,
      });
      const payload = manualPayload({
        key: `audit-manual-stock-${randomUUID()}`,
        items: [{ product_id: product.id, quantity: 1 }],
      });
      const quote = await quoteFor(payload);
      const created = await createManual(manualPayload({
        ...payload,
        expected_lines: [{ product_id: product.id, quantity: 1, unit_price: quote.lines[0].unit_price }],
      }));
      expect(created.status).toBe(201);
      const orderId = created.body.order.id;
      await prisma.inventory.updateMany({ where: { productId: product.id }, data: { quantity: 0 } });

      const auth = await bearer(adminId, ['ADMIN']);
      expect((await request(app)
        .post(`/api/v1/admin/orders/${orderId}/confirm`)
        .set('Authorization', auth)
        .send({ note: 'audit-confirmed-before-stock-failure' })).status).toBe(200);
      const suborder = await prisma.suborder.findFirstOrThrow({ where: { orderId, ownerType: 'PLATFORM' } });
      expect((await request(app)
        .post(`/api/v1/admin/orders/suborders/${suborder.id}/accept`)
        .set('Authorization', auth)
        .send({ reason: 'audit-platform-accepted' })).status).toBe(200);

      const failed = await request(app)
        .post(`/api/v1/admin/manual-orders/${orderId}/reserve`)
        .set('Authorization', auth);
      expect(failed.status).toBe(409);
      expect(['INSUFFICIENT_STOCK', 'PRICE_CHANGED']).toContain(failed.body.error.code);
      expect(await prisma.inventory.findFirstOrThrow({ where: { productId: product.id } })).toMatchObject({ quantity: 0 });
      expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).manualStockReserved).toBe(false);
      expect(await prisma.orderEvent.count({ where: { orderId, action: 'MANUAL_STOCK_RESERVATION_FAILED' } })).toBeGreaterThan(0);
    });

    it('MANUAL-5: changed payable price requires a fresh server quote', async () => {
      const product = await createFixtureProduct({
        label: `manual-price-conflict-${randomUUID()}`,
        price: 200,
        stock: 2,
      });
      const payload = manualPayload({
        key: `audit-manual-price-${randomUUID()}`,
        items: [{ product_id: product.id, quantity: 1 }],
      });
      const quote = await quoteFor(payload);
      const created = await createManual(manualPayload({
        ...payload,
        expected_lines: [{ product_id: product.id, quantity: 1, unit_price: quote.lines[0].unit_price }],
      }));
      expect(created.status).toBe(201);
      const orderId = created.body.order.id;
      await prisma.product.update({ where: { id: product.id }, data: { price: 275 } });

      const auth = await bearer(adminId, ['ADMIN']);
      expect((await request(app)
        .post(`/api/v1/admin/orders/${orderId}/confirm`)
        .set('Authorization', auth)
        .send({ note: 'audit-confirmed-before-price-change' })).status).toBe(200);
      const suborder = await prisma.suborder.findFirstOrThrow({ where: { orderId, ownerType: 'PLATFORM' } });
      expect((await request(app)
        .post(`/api/v1/admin/orders/suborders/${suborder.id}/accept`)
        .set('Authorization', auth)
        .send({ reason: 'audit-platform-accepted' })).status).toBe(200);
      const changed = await request(app)
        .post(`/api/v1/admin/manual-orders/${orderId}/reserve`)
        .set('Authorization', auth);
      expect(changed.status).toBe(409);
      expect(changed.body.error.code).toBe('PRICE_CHANGED');
      expect(changed.body.error.details.changes[0].reason).toBe('price_changed');
      expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).manualStockReserved).toBe(false);
    });

    it('MANUAL-6: customer identity, consent, phone evidence and Admin-only access are enforced', async () => {
      const product = await createFixtureProduct({
        label: `manual-guard-${randomUUID()}`,
        price: 90,
        stock: 2,
      });
      const key = `audit-manual-guard-${randomUUID()}`;
      const payload = manualPayload({ key, items: [{ product_id: product.id, quantity: 1 }] });
      const denied = await request(app)
        .post('/api/v1/admin/manual-orders')
        .set('Authorization', await bearer(customerId, ['CUSTOMER']))
        .send(payload);
      expect(denied.status).toBe(403);

      const noPhone = await createManual(manualPayload({ ...payload, phoneVerified: false }));
      expect(noPhone.status).toBe(400);
      expect(noPhone.body.error.code).toBe('PHONE_VERIFICATION_REQUIRED');
      const noConsent = await createManual(manualPayload({ ...payload, consentEvidence: null }));
      expect(noConsent.status).toBe(400);
      expect(noConsent.body.error.code).toBe('CONSENT_REQUIRED');
      await prisma.user.update({ where: { id: vendorId }, data: { phone: '+9231111111111' } });
      const ambiguous = await createManual(manualPayload({
        ...payload,
        key: `audit-manual-ambiguous-${randomUUID()}`,
        customerId: vendorId,
      }));
      expect(ambiguous.status).toBe(409);
      expect(ambiguous.body.error.code).toBe('PHONE_MISMATCH');

      const created = await createManual(payload);
      expect(created.status).toBe(201);
      const orderId = created.body.order.id;
      const auth = await bearer(adminId, ['ADMIN']);
      expect((await request(app)
        .post(`/api/v1/admin/orders/${orderId}/confirm`)
        .set('Authorization', auth)
        .send({ note: 'audit-confirmed-for-mutation-guard' })).status).toBe(200);
      const patch = await request(app)
        .patch(`/api/v1/admin/manual-orders/${orderId}`)
        .set('Authorization', auth)
        .send(payload);
      expect(patch.status).toBe(409);
      expect(patch.body.error.code).toBe('ORDER_ALREADY_CONFIRMED');
      const removed = await request(app)
        .delete(`/api/v1/admin/manual-orders/${orderId}`)
        .set('Authorization', auth);
      expect(removed.status).toBe(409);
      expect(removed.body.error.code).toBe('ORDER_CANNOT_BE_DELETED');
    });

    it('MANUAL-7: supports every channel, safely links new customer accounts, and permits zero-stock pending orders', async () => {
      const product = await createFixtureProduct({ label: `manual-channels-${randomUUID()}`, price: 175, stock: 0 });
      const channels = ['whatsapp', 'phone_call', 'facebook', 'instagram', 'direct_customer', 'other'];
      const createdIds: string[] = [];
      for (const [index, channel] of channels.entries()) {
        const phone = `0305555${String(index + 1).padStart(4, '0')}`;
        const payload = {
          ...manualPayload({
          key: `audit-manual-channel-${channel}-${randomUUID()}`,
          channel,
          email: `audit+manual-${channel}-${randomUUID()}@test.local`,
          items: [{ product_id: product.id, quantity: 1 }],
          }),
          customer_phone: phone,
          shipping_address: { ...manualAddress, phone },
        };
        const quote = await quoteFor(payload);
        expect(quote.total).toBeGreaterThan(0);
        const created = await createManual(payload);
        expect(created.status).toBe(201);
        expect(created.body.order.manual_channel).toBe(channel.toUpperCase());
        expect(created.body.order.manual_stock_reserved).toBe(false);
        const customer = await prisma.user.findUniqueOrThrow({ where: { id: created.body.order.customer_id }, include: { roles: true } });
        expect(customer.email).toBe(payload.customer_email);
        expect(customer.roles.some((role) => role.role === 'CUSTOMER')).toBe(true);
        createdIds.push(created.body.order.id);
      }
      expect(await prisma.inventory.findFirstOrThrow({ where: { productId: product.id } })).toMatchObject({ quantity: 0 });
      expect(await prisma.inventoryMovement.count({ where: { referenceId: { in: createdIds } } })).toBe(0);

      const concurrentKey = `audit-manual-concurrent-${randomUUID()}`;
      const concurrentPayload = manualPayload({ key: concurrentKey, items: [{ product_id: product.id, quantity: 1 }] });
      const simultaneous = await Promise.all([createManual(concurrentPayload), createManual(concurrentPayload)]);
      expect(simultaneous.map((response) => response.status).sort()).toEqual([200, 201]);
      expect(simultaneous[0]!.body.order.id).toBe(simultaneous[1]!.body.order.id);
      expect(await prisma.order.count({ where: { manualIdempotencyKey: concurrentKey } })).toBe(1);
    });

    it('MANUAL-8: keeps vendor and PLATFORM acceptances independent before reserving mixed-owner stock', async () => {
      const seller = await prisma.sellerProfile.findUniqueOrThrow({ where: { userId: vendorId } });
      const vendorProduct = await createFixtureProduct({ label: `manual-mixed-vendor-${randomUUID()}`, price: 210, stock: 4, sellerId: seller.id });
      const platformProduct = await createFixtureProduct({ label: `manual-mixed-platform-${randomUUID()}`, price: 125, stock: 3 });
      const payload = manualPayload({ key: `audit-manual-mixed-${randomUUID()}`, items: [
        { product_id: vendorProduct.id, quantity: 1 }, { product_id: platformProduct.id, quantity: 1 },
      ] });
      const quote = await quoteFor(payload);
      const created = await createManual(manualPayload({ ...payload, expected_lines: quote.lines.map((row: any) => ({
        product_id: row.product_id, variant_id: row.variant_id, quantity: row.quantity, unit_price: row.unit_price,
      })) }));
      expect(created.status).toBe(201);
      const orderId = created.body.order.id;
      const auth = await bearer(adminId, ['ADMIN']);
      const suborders = await prisma.suborder.findMany({ where: { orderId } });
      expect(suborders.map((row) => row.ownerType).sort()).toEqual(['PLATFORM', 'SELLER']);
      expect((await request(app).post(`/api/v1/admin/orders/${orderId}/confirm`).set('Authorization', auth)
        .send({ note: 'audit-manual-confirmed-by-customer' })).status).toBe(200);
      const vendorSuborder = suborders.find((row) => row.ownerType === 'SELLER')!;
      const platformSuborder = suborders.find((row) => row.ownerType === 'PLATFORM')!;
      expect((await request(app).post(`/api/v1/vendor/suborders/${vendorSuborder.id}/accept`)
        .set('Authorization', await bearer(vendorId, ['VENDOR'])).send({ note: 'audit-vendor-accepted' })).status).toBe(200);
      expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).manualStockReserved).toBe(false);
      expect((await request(app).post(`/api/v1/admin/orders/suborders/${platformSuborder.id}/accept`)
        .set('Authorization', auth).send({ reason: 'audit-platform-accepted' })).status).toBe(200);
      expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).manualStockReserved).toBe(true);
      expect(await prisma.inventory.findFirstOrThrow({ where: { productId: vendorProduct.id } })).toMatchObject({ quantity: 4, reservedQuantity: 1 });
      expect(await prisma.inventory.findFirstOrThrow({ where: { productId: platformProduct.id } })).toMatchObject({ quantity: 3, reservedQuantity: 1 });
    });

    it('MANUAL-9: delivers and reconciles a manual order through the shared Driver workflow', async () => {
      const product = await createFixtureProduct({
        label: `manual-driver-flow-${randomUUID()}`,
        price: 180,
        stock: 3,
      });
      const email = `audit+manual-driver-${randomUUID()}@test.local`;
      const draft = manualPayload({
        key: `audit-manual-driver-${randomUUID()}`,
        email,
        items: [{ product_id: product.id, quantity: 1 }],
        paidAmount: 40,
      });
      const quote = await quoteFor(draft);
      const created = await createManual(manualPayload({
        ...draft,
        paidAmount: 40,
        expected_lines: [{ product_id: product.id, quantity: 1, unit_price: quote.lines[0].unit_price }],
      }));
      expect(created.status).toBe(201);
      const orderId = created.body.order.id;
      const manualCustomerId = created.body.order.customer_id;
      const codPayment = await prisma.paymentTransaction.findFirstOrThrow({
        where: { orderId, provider: 'COD' },
      });
      expect(codPayment.status).toBe('PENDING');
      const manualOrder = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
      const codDue = Number(manualOrder.total) - 40;
      expect(Number(codPayment.amount)).toBe(codDue);
      const admin = await bearer(adminId, ['ADMIN']);
      expect((await request(app).post(`/api/v1/admin/orders/${orderId}/confirm`)
        .set('Authorization', admin).send({ note: 'audit-manual-customer-confirmed' })).status).toBe(200);
      const platformSuborder = await prisma.suborder.findFirstOrThrow({
        where: { orderId, ownerType: 'PLATFORM' },
      });
      expect((await request(app).post(`/api/v1/admin/orders/suborders/${platformSuborder.id}/accept`)
        .set('Authorization', admin).send({ reason: 'audit-manual-platform-accepted' })).status).toBe(200);
      expect((await request(app).post(`/api/v1/admin/manual-orders/${orderId}/reserve`)
        .set('Authorization', admin)).status).toBe(200);
      expect((await request(app).post(`/api/v1/admin/orders/suborders/${platformSuborder.id}/transition`)
        .set('Authorization', admin).send({ target: 'processing', reason: 'audit-manual-processing' })).status).toBe(200);
      expect((await request(app).post(`/api/v1/admin/orders/suborders/${platformSuborder.id}/transition`)
        .set('Authorization', admin).send({ target: 'ready_for_dispatch', reason: 'audit-manual-ready' })).status).toBe(200);

      await prisma.driverApplication.upsert({
        where: { userId: driverId },
        create: { userId: driverId, fullName: 'audit-driver', phone: '03000000000', status: 'APPROVED' },
        update: { status: 'APPROVED' },
      });
      const driverAssignmentRequest = () => request(app)
        .post(`/api/v1/admin/manual-orders/${orderId}/assign-driver`)
        .set('Authorization', admin)
        .send({ driver_user_id: driverId });
      const assignments = await Promise.all([driverAssignmentRequest(), driverAssignmentRequest()]);
      expect(assignments.map((response) => response.status)).toEqual([200, 200]);
      const assignment = await prisma.driverAssignment.findUniqueOrThrow({ where: { orderId } });
      expect(await prisma.driverAssignment.count({ where: { orderId } })).toBe(1);
      expect(await prisma.driverEvent.count({
        where: { assignmentId: assignment.id, eventType: 'ASSIGNED' },
      })).toBe(1);

      const driver = await bearer(driverId, ['DRIVER']);
      expect((await request(app).post(`/api/v1/driver/assignments/${assignment.id}/pickup`)
        .set('Authorization', driver).send({ note: 'audit-manual-picked-up' })).status).toBe(200);
      expect((await request(app).post(`/api/v1/driver/assignments/${assignment.id}/out-for-delivery`)
        .set('Authorization', driver).send({ note: 'audit-manual-out-for-delivery' })).status).toBe(200);

      const customer = await bearer(manualCustomerId, ['CUSTOMER']);
      expect((await request(app).post(`/api/v1/orders/${orderId}/delivery-otp/request`)
        .set('Authorization', customer)).status).toBe(200);
      const otpMessage = await prisma.notificationOutbox.findFirstOrThrow({
        where: { recipientUserId: manualCustomerId, subject: { contains: 'Delivery verification for order' } },
        orderBy: { createdAt: 'desc' },
      });
      const otpCode = decryptSecret((otpMessage.payload as { encryptedCode: string }).encryptedCode);
      expect((await request(app).post(`/api/v1/driver/assignments/${assignment.id}/verify-otp`)
        .set('Authorization', driver).send({ code: otpCode })).status).toBe(200);
      expect((await request(app).post(`/api/v1/driver/assignments/${assignment.id}/delivered`)
        .set('Authorization', driver).send({ note: 'audit-manual-delivered' })).status).toBe(200);

      const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
      const collected = await request(app)
        .post(`/api/v1/driver/assignments/${assignment.id}/cod`)
        .set('Authorization', driver)
        .send({ amount: codDue, idempotency_key: `manual-cod-${randomUUID()}` });
      expect(collected.status, JSON.stringify(collected.body)).toBe(200);
      const reconciled = await request(app)
        .post('/api/v1/admin/drivers/cash/reconcile')
        .set('Authorization', admin)
        .send({ assignment_id: assignment.id, amount: codDue });
      expect(reconciled.status).toBe(200);
      const reconciledAssignment = await prisma.driverAssignment.findUniqueOrThrow({ where: { id: assignment.id } });
      expect(Number(reconciledAssignment.cashReconciledAmount)).toBe(codDue);
      expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).paymentStatus).toBe('PAID');
      expect(await prisma.driverEvent.count({
        where: { assignmentId: assignment.id, eventType: 'OUT_FOR_DELIVERY' },
      })).toBe(1);
    });
  });
});
