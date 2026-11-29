import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const tx = {
  address: { updateMany: vi.fn(), update: vi.fn() },
  cartItem: { findFirst: vi.fn(), update: vi.fn(), create: vi.fn() },
  supportTicket: { create: vi.fn() },
  notificationOutbox: { create: vi.fn() },
};

vi.mock('../src/config/database', () => ({
  checkDatabase: vi.fn(),
  disconnectDatabase: vi.fn(),
  prisma: {
    $transaction: vi.fn(),
    refreshToken: { findFirst: vi.fn() },
    address: { findMany: vi.fn(), findFirst: vi.fn(), update: vi.fn(), deleteMany: vi.fn(), updateMany: vi.fn() },
    wishlistItem: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
    notification: { findMany: vi.fn(), updateMany: vi.fn() },
    supportTicket: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    supportMessage: { findMany: vi.fn(), create: vi.fn() },
    cartItem: { findMany: vi.fn(), deleteMany: vi.fn() },
    pushToken: { upsert: vi.fn(), deleteMany: vi.fn(), findFirst: vi.fn() },
    user: { findUniqueOrThrow: vi.fn() },
    sellerProfile: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    notificationOutbox: { create: vi.fn() },
  },
}));

vi.mock('../src/modules/storage/localStorage', () => ({
  ALLOWED_BUCKETS: ['customer-avatars', 'vendor-documents', 'product-images', 'complaint-evidence'],
  saveBase64Upload: vi.fn(),
  removeUpload: vi.fn(),
  readUpload: vi.fn(),
  uploadSignature: vi.fn(),
}));

import { prisma } from '../src/config/database';
import { saveBase64Upload, removeUpload } from '../src/modules/storage/localStorage';
import { createApp } from '../src/app';
import { signAccessToken } from '../src/modules/auth/tokens';

const db = prisma as unknown as Record<string, any>;
const storage = { saveBase64Upload: saveBase64Upload as ReturnType<typeof vi.fn>, removeUpload: removeUpload as ReturnType<typeof vi.fn> };
const app = createApp();
const userId = '44444444-4444-4444-8444-444444444444';
const otherUserId = '55555555-5555-4555-8555-555555555555';
const productId = '66666666-6666-4666-8666-666666666666';

function auth(overrides: Partial<Parameters<typeof signAccessToken>[0]> = {}) {
  return `Bearer ${signAccessToken({
    userId,
    sessionId: 'customer-session',
    roles: ['CUSTOMER'],
    aal: 'aal2',
    mfaVerified: true,
    ...overrides,
  })}`;
}

beforeEach(() => {
  vi.clearAllMocks();
  db.$transaction.mockImplementation(async (input: unknown) =>
    typeof input === 'function' ? input(tx) : Promise.all(input as unknown[]),
  );
  db.refreshToken.findFirst.mockResolvedValue({
    aal: 'aal2',
    mfaVerified: true,
    expiresAt: new Date(Date.now() + 3_600_000),
    user: { status: 'ACTIVE' },
  });
  db.user.findUniqueOrThrow.mockResolvedValue({
    id: userId,
    email: 'buyer@example.com',
    fullName: 'Buyer',
  });
  db.address.findMany.mockResolvedValue([]);
  db.address.findFirst.mockResolvedValue(null);
  db.wishlistItem.findMany.mockResolvedValue([]);
  db.wishlistItem.findFirst.mockResolvedValue(null);
  db.notification.findMany.mockResolvedValue([]);
  db.supportTicket.findMany.mockResolvedValue([]);
  db.supportTicket.findFirst.mockResolvedValue(null);
  db.cartItem.findMany.mockResolvedValue([]);
  db.cartItem.deleteMany.mockResolvedValue({ count: 0 });
  db.pushToken.findFirst.mockResolvedValue(null);
  db.sellerProfile.findUnique.mockResolvedValue(null);
  storage.saveBase64Upload.mockResolvedValue({ bucket: 'customer-avatars', key: `${userId}/a.png`, url: `/files/customer-avatars/${userId}/a.png` });
  tx.cartItem.findFirst.mockResolvedValue(null);
  tx.supportTicket.create.mockResolvedValue({
    id: 'ticket-1',
    requesterId: userId,
    requesterName: 'Buyer',
    requesterEmail: 'buyer@example.com',
    subject: 'Need help',
    message: 'Please assist',
    status: 'OPEN',
    adminResponse: null,
    kind: 'CUSTOMER',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  });
});

describe('Customer API contracts', () => {
  it('requires authentication for every customer endpoint', async () => {
    const response = await request(app).get('/api/v1/customer/cart');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('scopes addresses to the signed-in account', async () => {
    const response = await request(app).get('/api/v1/customer/addresses').set('Authorization', auth());
    expect(response.status).toBe(200);
    expect(db.address.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId } }));

    const denied = await request(app)
      .put('/api/v1/customer/addresses/other-address')
      .set('Authorization', auth())
      .send({ recipient_name: 'Buyer', phone: '03001234567', address_line_1: 'Street 1', city: 'Lahore' });
    expect(denied.status).toBe(404);
    expect(db.address.findFirst).toHaveBeenCalledWith({ where: { id: 'other-address', userId } });
  });

  it('validates wishlist input and scopes writes to the caller', async () => {
    const invalid = await request(app)
      .post('/api/v1/customer/wishlist')
      .set('Authorization', auth())
      .send({ productId: 'not-a-uuid' });
    expect(invalid.status).toBe(400);

    const accepted = await request(app)
      .post('/api/v1/customer/wishlist')
      .set('Authorization', auth())
      .send({ productId: productId });
    expect(accepted.status).toBe(201);
    expect(db.wishlistItem.create).toHaveBeenCalledWith({
      data: { userId, productId, variantId: null },
    });
  });

  it('replaces the cart only inside the caller scope', async () => {
    const response = await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [{ productId, quantity: 2 }] });
    expect(response.status).toBe(200);
    expect(db.cartItem.findMany).toHaveBeenCalledWith({ where: { userId } });
    expect(tx.cartItem.create).toHaveBeenCalledWith({
      data: { userId, productId, variantId: null, quantity: 2 },
    });
  });

  it('rejects uploads and signed links outside the caller-owned path', async () => {
    const upload = await request(app)
      .post('/api/v1/customer/uploads')
      .set('Authorization', auth())
      .send({ bucket: 'customer-avatars', key: `${otherUserId}/x.png`, mimeType: 'image/png', base64: 'aGVsbG8=' });
    expect(upload.status).toBe(403);
    expect(storage.saveBase64Upload).not.toHaveBeenCalled();

    const link = await request(app)
      .get(`/api/v1/customer/file-url?bucket=customer-avatars&path=${encodeURIComponent(`${otherUserId}/x.png`)}`)
      .set('Authorization', auth());
    expect(link.status).toBe(403);

    const signed = await request(app)
      .get(`/api/v1/customer/file-url?bucket=customer-avatars&path=${encodeURIComponent(`${userId}/x.png`)}`)
      .set('Authorization', auth());
    expect(signed.status).toBe(200);
    expect(signed.body.url).toContain('/files/signed?');
  });

  it('creates a support ticket with an email outbox event', async () => {
    const response = await request(app)
      .post('/api/v1/customer/support/tickets')
      .set('Authorization', auth())
      .send({ subject: 'Need help', message: 'Please assist' });
    expect(response.status).toBe(201);
    expect(tx.notificationOutbox.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        channel: 'EMAIL',
        recipientUserId: userId,
        dedupeKey: expect.stringContaining('support-ticket:'),
      }),
    }));
  });

  it('requires the seller email to match the signed-in account', async () => {
    const response = await request(app)
      .post('/api/v1/customer/seller-profile')
      .set('Authorization', auth())
      .send({
        shop_name: 'Paperloom',
        slug: 'paperloom',
        description: 'Stationery',
        current_address: 'Lahore',
        complete_address: 'Lahore',
        contact_email: 'someone-else@example.com',
        phone: '03001234567',
      });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('EMAIL_MISMATCH');
    expect(db.sellerProfile.create).not.toHaveBeenCalled();
  });

  it('does not queue a push test for an unregistered token', async () => {
    const response = await request(app)
      .post('/api/v1/customer/push-test')
      .set('Authorization', auth())
      .send({ token: 'unregistered-token' });
    expect(response.status).toBe(404);
    expect(db.notificationOutbox.create).not.toHaveBeenCalled();
  });
});
