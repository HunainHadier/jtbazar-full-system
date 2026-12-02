import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Mocked route harness: validates guards and request contracts only. Real
 * state transitions, stock and COD behaviour are covered by the tagged
 * jtbazar_dev integration suite in runtime-integration.test.ts. */

vi.mock('../src/config/database', () => {
  const model = () => {
    const fns: Record<string, ReturnType<typeof vi.fn>> = {};
    return new Proxy(fns, {
      get(target, key) {
        if (key === 'then') return undefined;
        const name = typeof key === 'string' ? key : String(key);
        if (!target[name]) target[name] = vi.fn();
        return target[name];
      },
    });
  };
  const cache: Record<string, unknown> = {};
  const db = new Proxy(
    {
      $transaction: vi.fn(),
      checkDatabase: vi.fn(),
      disconnectDatabase: vi.fn(),
    } as Record<string, unknown>,
    {
      get(target, key) {
        if (typeof key === 'string' && key in target) return target[key];
        const name = typeof key === 'string' ? key : String(key);
        if (!cache[name]) cache[name] = model();
        return cache[name];
      },
    },
  );
  return { prisma: db, checkDatabase: db.checkDatabase, disconnectDatabase: db.disconnectDatabase };
});

vi.mock('../src/config/protectedIds', () => ({
  assertNotProtected: vi.fn(),
  protectedUserIds: new Set<string>(),
}));

vi.mock('../src/modules/auth/service', () => ({
  registerCustomer: vi.fn(),
  verifyPasswordOnly: vi.fn(),
  getAuthMethod: vi.fn(),
  sendEmailOtp: vi.fn(),
  verifyEmailOtp: vi.fn(),
  requestPasswordRecovery: vi.fn(),
  updatePassword: vi.fn(),
  createMfaChallengeForUser: vi.fn(),
  startPasswordLogin: vi.fn(),
  verifyOtpChallenge: vi.fn(),
  verifyMfaChallenge: vi.fn(),
  startGoogleLogin: vi.fn(),
  refreshSession: vi.fn(),
  logoutSession: vi.fn(),
  setupMfa: vi.fn(),
  enableMfa: vi.fn(),
  disableMfa: vi.fn(),
  resetPassword: vi.fn(),
  currentUser: vi.fn(),
}));

vi.mock('../src/modules/storage/localStorage', () => ({
  ALLOWED_BUCKETS: [
    'customer-avatars', 'vendor-documents', 'product-images', 'product-drafts',
    'product-videos', 'shop-images', 'public-media', 'complaint-evidence',
    'driver-documents', 'delivery-proofs',
  ],
  saveBase64Upload: vi.fn(),
  removeUpload: vi.fn(),
  deleteUpload: vi.fn(),
  readUpload: vi.fn(),
  uploadSignature: vi.fn(),
}));

import { prisma } from '../src/config/database';
import { createApp } from '../src/app';
import { signAccessToken } from '../src/modules/auth/tokens';

const db = prisma as unknown as Record<string, any>;
const app = createApp();
const customerId = '11111111-4111-4111-8111-111111111111';
const vendorUserId = '22222222-4222-4222-8222-222222222222';
const adminId = '33333333-4333-4333-8333-333333333333';
const driverId = '44444444-4444-4444-8444-444444444444';
const sellerId = '55555555-4555-4555-8555-555555555555';
const orderId = '66666666-4666-4666-8666-666666666666';
const suborderId = '77777777-4777-4777-8777-777777777777';
const assignmentId = '88888888-4888-4888-8888-888888888888';

function token(userId: string, role: string) {
  return `Bearer ${signAccessToken({
    userId,
    sessionId: `${role.toLowerCase()}-session`,
    roles: [role],
    aal: 'aal2',
    mfaVerified: true,
  })}`;
}

beforeEach(() => {
  vi.clearAllMocks();
  db.$transaction.mockImplementation(async (input: unknown) =>
    typeof input === 'function' ? input(db) : Promise.all(input as unknown[]),
  );
  db.refreshToken.findFirst.mockResolvedValue({
    aal: 'aal2',
    mfaVerified: true,
    revokedAt: null,
    expiresAt: new Date(Date.now() + 3_600_000),
    user: { status: 'ACTIVE' },
  });
  db.user.findUnique.mockResolvedValue({ status: 'ACTIVE' });
  db.user.findUniqueOrThrow.mockResolvedValue({ email: 'buyer@example.com' });
  db.driverApplication.findFirst.mockResolvedValue({ id: 'approved-driver-application' });
  db.sellerProfile.findUnique.mockResolvedValue({
    id: sellerId,
    userId: vendorUserId,
    status: 'APPROVED',
    vendorLocked: false,
  });
  db.mfaFactor.findUnique.mockResolvedValue(null);
});

describe('Order Management route guards (mocked Prisma)', () => {
  it('does not expose another customer’s management detail', async () => {
    db.order.findFirst.mockResolvedValue(null);
    const response = await request(app)
      .get(`/api/v1/orders/${orderId}/management`)
      .set('Authorization', token(customerId, 'CUSTOMER'));
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('does not expose a Suborder the vendor does not own', async () => {
    db.suborder.findFirst.mockResolvedValue(null);
    const response = await request(app)
      .get(`/api/v1/vendor/suborders/${suborderId}`)
      .set('Authorization', token(vendorUserId, 'VENDOR'));
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('rejects a non-admin Parent transition before touching the database', async () => {
    const response = await request(app)
      .post(`/api/v1/admin/orders/${orderId}/transition`)
      .set('Authorization', token(customerId, 'CUSTOMER'))
      .send({ target: 'confirmed', reason: 'Not allowed' });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('requires a mandatory reason for admin transitions', async () => {
    const response = await request(app)
      .post(`/api/v1/admin/orders/${orderId}/transition`)
      .set('Authorization', token(adminId, 'ADMIN'))
      .send({ target: 'confirmed', reason: '' });
    expect(response.status).toBe(400);
  });

  it('requires a reasoned cancellation request', async () => {
    const response = await request(app)
      .post(`/api/v1/orders/${orderId}/cancellation-requests`)
      .set('Authorization', token(customerId, 'CUSTOMER'))
      .send({ reason: 'no' });
    expect(response.status).toBe(400);
  });

  it('requires a mandatory reason for cancellation review', async () => {
    const response = await request(app)
      .post(`/api/v1/admin/orders/cancellation-requests/${orderId}/review`)
      .set('Authorization', token(adminId, 'ADMIN'))
      .send({ approve: true, reason: '' });
    expect(response.status).toBe(400);
  });

  it('requires a failure reason for a driver exception', async () => {
    const response = await request(app)
      .post(`/api/v1/driver/assignments/${assignmentId}/failed`)
      .set('Authorization', token(driverId, 'DRIVER'))
      .send({ note: 'Could not deliver' });
    expect(response.status).toBe(400);
  });

  it('requires an approved vendor stock-report reason', async () => {
    const response = await request(app)
      .post(`/api/v1/vendor/suborders/${suborderId}/stock-report`)
      .set('Authorization', token(vendorUserId, 'VENDOR'))
      .send({ order_item_id: orderId, reason: '' });
    expect(response.status).toBe(400);
  });
});
