import { ChallengeKind } from '@prisma/client';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  payload: null as null | Record<string, unknown>,
  verifyIdToken: vi.fn(),
  prisma: {
    user: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    userRole: { findMany: vi.fn(), create: vi.fn() },
    mfaFactor: { findUnique: vi.fn() },
    refreshToken: { create: vi.fn() },
    authChallenge: { findUnique: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
  },
}));

vi.mock('google-auth-library', () => ({
  OAuth2Client: class {
    async verifyIdToken() {
      return h.verifyIdToken();
    }
  },
}));

vi.mock('../src/config/database', () => ({
  checkDatabase: vi.fn(),
  disconnectDatabase: vi.fn(),
  prisma: h.prisma,
}));

import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { sha256Hex } from '../src/modules/auth/crypto';
import { startGoogleLogin } from '../src/modules/auth/service';

env.GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';
env.GOOGLE_CLIENT_SECRET = 'test-client-secret';

const app = createApp();
const userId = '22222222-2222-4222-8222-222222222222';
const email = 'audit+googlefix@test.local';
const googleSub = 'google-test-subject';

const user = {
  id: userId,
  email,
  status: 'ACTIVE',
  passwordHash: 'existing-password-hash',
  googleSubject: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  h.payload = { sub: googleSub, email, email_verified: true };
  h.verifyIdToken.mockImplementation(async () => ({ getPayload: () => h.payload }));
  h.prisma.user.findUnique.mockResolvedValue({ ...user });
  h.prisma.user.create.mockResolvedValue({ ...user, googleSubject: googleSub });
  h.prisma.user.update.mockImplementation(async (input: { data: Record<string, unknown> }) => ({
    ...user,
    ...input.data,
  }));
  h.prisma.userRole.findMany.mockResolvedValue([{ role: 'CUSTOMER' }]);
  h.prisma.mfaFactor.findUnique.mockResolvedValue(null);
  h.prisma.refreshToken.create.mockResolvedValue({});
  h.prisma.authChallenge.create.mockResolvedValue({});
  h.prisma.authChallenge.findUnique.mockResolvedValue(null);
  h.prisma.authChallenge.updateMany.mockResolvedValue({ count: 1 });
});

describe('Google sign-in fixes', () => {
  it('accepts an allowed callback URL with encoded values in its query string', async () => {
    const callback = new URL('http://localhost:3000/auth/callback');
    callback.searchParams.set('next', '/account');
    callback.searchParams.set('provider', 'google');

    const response = await request(app)
      .get('/api/v1/auth/google/start')
      .query({ redirect: callback.toString() });

    expect(response.status).toBe(302);
    expect(response.headers.location).toMatch(/^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/);
    const cookies = response.headers['set-cookie'];
    expect(Array.isArray(cookies) && cookies.some((cookie: string) => cookie.startsWith('jtbazar_google_state='))).toBe(true);
  });

  it('rejects a redirect to an origin outside the allowlist', async () => {
    const response = await request(app)
      .get('/api/v1/auth/google/start')
      .query({ redirect: 'https://evil.example/auth/callback?next=%2Faccount' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_REDIRECT');
  });

  it('rejects a credential-based redirect that only looks allowed', async () => {
    const response = await request(app)
      .get('/api/v1/auth/google/start')
      .query({ redirect: 'http://localhost:3000%2F@evil.example/auth/callback' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_REDIRECT');
  });

  it('rejects an unverified Google email before touching the database', async () => {
    h.payload = { sub: googleSub, email, email_verified: false };

    await expect(startGoogleLogin('stub-id-token')).rejects.toMatchObject({ code: 'INVALID_GOOGLE_TOKEN' });
    expect(h.prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('keeps an existing TOTP account at aal1 and issues an MFA challenge', async () => {
    h.prisma.mfaFactor.findUnique.mockResolvedValue({ enabled: true });

    const result = await startGoogleLogin('stub-id-token');

    expect(result).toMatchObject({ aal: 'aal1', mfaVerified: false, mfaRequired: true });
    expect(result.challengeToken).toBeTruthy();
    expect(h.prisma.user.update).toHaveBeenCalledWith({
      where: { id: userId },
      data: { googleSubject: googleSub },
    });
    expect(h.prisma.userRole.create).not.toHaveBeenCalled();
    expect(h.prisma.refreshToken.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ aal: 'aal1', mfaVerified: false }),
    }));
  });

  it('refuses an ADMIN account instead of granting a Google session', async () => {
    h.prisma.userRole.findMany.mockResolvedValue([{ role: 'ADMIN' }]);

    await expect(startGoogleLogin('stub-id-token')).rejects.toMatchObject({ code: 'GOOGLE_ADMIN_NOT_ALLOWED' });
    expect(h.prisma.refreshToken.create).not.toHaveBeenCalled();
  });

  it('creates a Google-only account with no password credential', async () => {
    h.prisma.user.findUnique.mockResolvedValue(null);

    await startGoogleLogin('stub-id-token');

    expect(h.prisma.user.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        email,
        googleSubject: googleSub,
        passwordHash: null,
      }),
    }));
  });

  it('rejects replay of a one-time Google bridge cookie', async () => {
    const nonce = 'nonce-with-more-than-twenty-characters';
    const challenge = {
      id: 'bridge-challenge',
      kind: ChallengeKind.GOOGLE_BRIDGE,
      tokenHash: sha256Hex(nonce),
      consumedAt: null as Date | null,
      expiresAt: new Date(Date.now() + 60_000),
    };
    let consumed = false;
    h.prisma.authChallenge.findUnique.mockImplementation(async () => ({ ...challenge, consumedAt: challenge.consumedAt }));
    h.prisma.authChallenge.updateMany.mockImplementation(async () => {
      if (consumed) return { count: 0 };
      consumed = true;
      challenge.consumedAt = new Date();
      return { count: 1 };
    });

    const bridge = jwt.sign({
      nonce,
      accessToken: 'audit-access-token',
      refreshToken: 'audit-refresh-token',
      expiresInSeconds: 900,
      refreshExpiresInSeconds: 604800,
      aal: 'aal1',
      mfaVerified: false,
      mfaRequired: false,
      challengeToken: null,
    }, env.JWT_ACCESS_SECRET, {
      expiresIn: '60s',
      issuer: 'jtbazar-google-bridge',
      audience: 'jtbazar-clients',
    });
    const cookie = `jtbazar_google_bridge=${encodeURIComponent(bridge)}`;

    const first = await request(app).post('/api/v1/auth/google/consume').set('Cookie', cookie);
    expect(first.status).toBe(200);
    expect(first.body.accessToken).toBe('audit-access-token');

    const replay = await request(app).post('/api/v1/auth/google/consume').set('Cookie', cookie);
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('GOOGLE_SESSION_INVALID');
  });
});
