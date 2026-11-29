import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  prisma: {
    refreshToken: { findFirst: vi.fn() },
    user: { findUniqueOrThrow: vi.fn(), update: vi.fn() },
  },
}));

vi.mock('../src/config/database', () => ({
  checkDatabase: vi.fn(),
  disconnectDatabase: vi.fn(),
  prisma: h.prisma,
}));

import { createApp } from '../src/app';
import { signAccessToken } from '../src/modules/auth/tokens';

const app = createApp();
const userId = '44444444-4444-4444-8444-444444444444';
const token = signAccessToken({
  userId,
  sessionId: 'avatar-session',
  roles: ['CUSTOMER'],
  aal: 'aal2',
  mfaVerified: true,
});

function updatedRow(data: Record<string, unknown>) {
  return {
    id: userId,
    fullName: 'Test Customer',
    phone: null,
    avatarUrl: data.avatarUrl ?? null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.prisma.refreshToken.findFirst.mockResolvedValue({
    aal: 'aal2',
    mfaVerified: true,
    revokedAt: null,
    expiresAt: new Date(Date.now() + 3_600_000),
    user: { status: 'ACTIVE' },
  });
  h.prisma.user.findUniqueOrThrow.mockImplementation(async () => updatedRow({}));
  h.prisma.user.update.mockImplementation(async (input: { data: Record<string, unknown> }) => updatedRow(input.data));
});

describe('Profile avatar URL validation', () => {
  it('stores a safe JTBazar image URL', async () => {
    const avatarUrl = 'https://app.jtbazar.example/files/customer-avatars/user/photo.jpg';
    const response = await request(app)
      .post('/api/v1/account/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ avatarUrl });

    expect(response.status).toBe(200);
    expect(response.body.profile.avatar_url).toBe(avatarUrl);
    expect(h.prisma.user.update).toHaveBeenCalledWith({
      where: { id: userId },
      data: { avatarUrl },
    });
  });

  it.each([
    'javascript:alert(1)',
    'data:image/png;base64,iVBORw0KGgo=',
    'https://user:pass@lh3.googleusercontent.com/a/avatar',
    'https://lh3.googleusercontent.com/a/avatar\njavascript:alert(1)',
  ])('rejects an unsafe avatar URL (%s)', async (avatarUrl) => {
    const response = await request(app)
      .post('/api/v1/account/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ avatarUrl });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(h.prisma.user.update).not.toHaveBeenCalled();
  });
});
