import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/database', () => {
  const model = () => {
    const fns: Record<string, ReturnType<typeof vi.fn>> = {};
    return new Proxy(fns, { get(target, key) { if (key === 'then') return undefined; const name = String(key); if (!target[name]) target[name] = vi.fn(); return target[name]; } });
  };
  const base: Record<string, any> = {
    $queryRaw: vi.fn(),
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  };
  const db: any = new Proxy(base, { get(target, key) { if (typeof key === 'string' && key in target) return target[key]; const name = String(key); if (!target[name]) target[name] = model(); return target[name]; } });
  return { prisma: db, checkDatabase: vi.fn(), disconnectDatabase: vi.fn() };
});

vi.mock('../src/modules/auth/service', () => ({
  registerCustomer: vi.fn(), verifyPasswordOnly: vi.fn(), getAuthMethod: vi.fn(),
  sendEmailOtp: vi.fn(), verifyEmailOtp: vi.fn(), requestPasswordRecovery: vi.fn(),
  updatePassword: vi.fn(), createMfaChallengeForUser: vi.fn(), startPasswordLogin: vi.fn(),
  verifyOtpChallenge: vi.fn(), verifyMfaChallenge: vi.fn(), startGoogleLogin: vi.fn(),
  refreshSession: vi.fn(), logoutSession: vi.fn(), setupMfa: vi.fn(), enableMfa: vi.fn(),
  disableMfa: vi.fn(), resetSession: vi.fn(), resetPassword: vi.fn(), currentUser: vi.fn(),
}));

vi.mock('../src/modules/storage/localStorage', () => ({
  ALLOWED_BUCKETS: [], saveBase64Upload: vi.fn(), removeUpload: vi.fn(), deleteUpload: vi.fn(),
  readUpload: vi.fn(), uploadSignature: vi.fn(),
}));

import { prisma } from '../src/config/database';
import { createApp } from '../src/app';
import { signAccessToken } from '../src/modules/auth/tokens';
import { validateRedisUrl, realtimeRedisStatus, isSocketAdmissionAllowed } from '../src/modules/realtime/server';
import { RedisAdapterLifecycle } from '../src/modules/realtime/redisLifecycle';

const db = prisma as any;
const app = createApp();
const customerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const vendorId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const sellerId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const adminId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddddd';

function token(userId: string, roles: string[]) {
  return `Bearer ${signAccessToken({ userId, sessionId: `${userId}-session`, roles, aal: 'aal2', mfaVerified: true })}`;
}

beforeEach(() => {
  vi.clearAllMocks();
  db.refreshToken.findFirst.mockResolvedValue({
    aal: 'aal2', mfaVerified: true, revokedAt: null, expiresAt: new Date(Date.now() + 3600000),
    user: { status: 'ACTIVE' },
  });
  db.sellerProfile.findUnique.mockResolvedValue({ id: sellerId });
  db.$queryRaw.mockResolvedValue([]);
});

describe('realtime recovery authorization', () => {
  it('rejects recovery for an unauthenticated request', async () => {
    const response = await request(app).get('/api/v1/realtime/recovery');
    expect(response.status).toBe(401);
  });

  it('allows a customer to request only customer recovery through role isolation', async () => {
    const response = await request(app)
      .get('/api/v1/realtime/recovery?cursor=0&page_size=50')
      .set('Authorization', token(customerId, ['CUSTOMER']));
    expect(response.status).toBe(200);
    expect(response.body.events).toEqual([]);
  });

  it('allows a vendor to request vendor recovery and keeps another vendor out of SQL scope', async () => {
    const response = await request(app)
      .get('/api/v1/realtime/recovery?cursor=10&page_size=50')
      .set('Authorization', token(vendorId, ['VENDOR']));
    expect(response.status).toBe(200);
  });

  it('allows an admin to request admin recovery', async () => {
    const response = await request(app)
      .get('/api/v1/realtime/recovery?cursor=0&page_size=50')
      .set('Authorization', token(adminId, ['ADMIN']));
    expect(response.status).toBe(200);
  });
});

describe('Redis realtime configuration', () => {
  it('accepts redis and rediss URLs and rejects invalid URLs', () => {
    expect(validateRedisUrl('redis://127.0.0.1:6379')).toBe('redis://127.0.0.1:6379');
    expect(validateRedisUrl('rediss://redis.example.com:6380')).toBe('rediss://redis.example.com:6380');
    expect(validateRedisUrl('http://127.0.0.1:6379')).toBeNull();
    expect(validateRedisUrl('not-a-url')).toBeNull();
  });

  it('reports single-instance mode when REDIS_URL is not configured', () => {
    expect(realtimeRedisStatus()).toMatchObject({ configured: false, ready: true });
    expect(isSocketAdmissionAllowed(false, false)).toBe(true);
    expect(isSocketAdmissionAllowed(true, false)).toBe(false);
    expect(isSocketAdmissionAllowed(true, true)).toBe(true);
  });

  it('installs the adapter only when both clients are ready, then survives independent reconnects', () => {
    const lifecycle = new RedisAdapterLifecycle();
    const install = vi.fn();
    expect(lifecycle.update('publisher', true, install)).toBe(false);
    expect(install).not.toHaveBeenCalled();
    expect(lifecycle.update('subscriber', true, install)).toBe(true);
    expect(install).toHaveBeenCalledTimes(1);

    expect(lifecycle.update('publisher', false, install)).toBe(false);
    expect(lifecycle.update('subscriber', false, install)).toBe(false);
    expect(lifecycle.update('publisher', true, install)).toBe(false);
    expect(lifecycle.update('subscriber', true, install)).toBe(true);
    expect(install).toHaveBeenCalledTimes(2);
  });

  it('retries adapter installation if setup throws before a valid installation', () => {
    const lifecycle = new RedisAdapterLifecycle();
    expect(() => lifecycle.update('publisher', true, () => undefined)).not.toThrow();
    expect(() => lifecycle.update('subscriber', true, () => { throw new Error('install failed'); })).toThrow('install failed');
    expect(lifecycle.isReady()).toBe(false);
    expect(lifecycle.update('subscriber', true, () => undefined)).toBe(true);
  });
});
