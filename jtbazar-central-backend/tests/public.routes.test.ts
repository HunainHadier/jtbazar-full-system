import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/database', () => ({
  checkDatabase: vi.fn(),
  disconnectDatabase: vi.fn(),
  prisma: {
    refreshToken: { findFirst: vi.fn() },
    review: { findMany: vi.fn() },
    user: { findUniqueOrThrow: vi.fn(), update: vi.fn() },
  },
}));

import { prisma } from '../src/config/database';
import { createApp } from '../src/app';
import { signAccessToken } from '../src/modules/auth/tokens';

const db = prisma as unknown as Record<string, any>;
const app = createApp();
const userId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const targetId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

function auth(roles: string[] = ['CUSTOMER']) {
  return `Bearer ${signAccessToken({
    userId,
    sessionId: 'public-session',
    roles,
    aal: 'aal2',
    mfaVerified: true,
  })}`;
}

beforeEach(() => {
  vi.clearAllMocks();
  db.refreshToken.findFirst.mockResolvedValue({
    aal: 'aal2',
    mfaVerified: true,
    expiresAt: new Date(Date.now() + 3_600_000),
    user: { status: 'ACTIVE' },
  });
  db.review.findMany.mockResolvedValue([{
    id: 'review-1',
    productId: targetId,
    sellerId: null,
    orderId: 'order-1',
    buyerId: 'buyer-1',
    buyer: { fullName: 'Buyer' },
    rating: 5,
    title: 'Great',
    comment: 'Works well',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
  }]);
  db.user.findUniqueOrThrow.mockResolvedValue({
    id: userId,
    fullName: 'Buyer',
    phone: '+923001234567',
    avatarUrl: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  });
  db.user.update.mockResolvedValue({
    id: userId,
    fullName: 'Updated Buyer',
    phone: null,
    avatarUrl: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-03T00:00:00.000Z'),
  });
});

describe('Public review and account API contracts', () => {
  it('returns only approved public product reviews', async () => {
    const response = await request(app).get(`/api/v1/reviews?target=product&targetId=${targetId}`);
    expect(response.status).toBe(200);
    expect(response.body.reviews[0].buyer_name).toBe('Buyer');
    expect(db.review.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        status: 'APPROVED',
        targetType: 'PRODUCT',
        productId: targetId,
      }),
    }));

    const invalid = await request(app).get('/api/v1/reviews?targetId=not-a-uuid');
    expect(invalid.status).toBe(400);
  });

  it('protects profile reads and writes with the access token', async () => {
    const denied = await request(app).get('/api/v1/account/profile');
    expect(denied.status).toBe(401);

    const profile = await request(app).get('/api/v1/account/profile').set('Authorization', auth());
    expect(profile.status).toBe(200);
    expect(profile.body.profile.full_name).toBe('Buyer');

    const updated = await request(app)
      .post('/api/v1/account/profile')
      .set('Authorization', auth())
      .send({ fullName: 'Updated Buyer', phone: null });
    expect(updated.status).toBe(200);
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: userId },
      data: { fullName: 'Updated Buyer', phone: null },
    });
  });

  it('reports admin status from signed roles', async () => {
    const customer = await request(app).get('/api/v1/account/admin-status').set('Authorization', auth());
    expect(customer.body.isAdmin).toBe(false);

    const admin = await request(app).get('/api/v1/account/admin-status').set('Authorization', auth(['ADMIN']));
    expect(admin.body.isAdmin).toBe(true);
  });
});
