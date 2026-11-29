import { ChallengeKind } from '@prisma/client';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { env } from '../src/config/env';

vi.mock('../src/config/database', () => ({
  checkDatabase: vi.fn(),
  disconnectDatabase: vi.fn(),
  prisma: {
    refreshToken: { findFirst: vi.fn() },
    authChallenge: { findUnique: vi.fn(), updateMany: vi.fn() },
  },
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

import { prisma } from '../src/config/database';
import * as authService from '../src/modules/auth/service';
import { createApp } from '../src/app';
import { sha256Hex } from '../src/modules/auth/crypto';
import { signAccessToken } from '../src/modules/auth/tokens';

const db = prisma as unknown as {
  refreshToken: { findFirst: ReturnType<typeof vi.fn> };
  authChallenge: { findUnique: ReturnType<typeof vi.fn>; updateMany: ReturnType<typeof vi.fn> };
};
const auth = authService as unknown as Record<string, ReturnType<typeof vi.fn>>;
const app = createApp();

const session = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  expiresInSeconds: 900,
  refreshExpiresInSeconds: 604800,
  aal: 'aal2' as const,
  mfaVerified: false,
};

const userId = '11111111-1111-4111-8111-111111111111';

function accessToken(overrides: Partial<Parameters<typeof signAccessToken>[0]> = {}) {
  db.refreshToken.findFirst.mockResolvedValue({
    aal: overrides.aal ?? 'aal2',
    mfaVerified: overrides.mfaVerified ?? true,
    expiresAt: new Date(Date.now() + 3_600_000),
    user: { status: 'ACTIVE' },
  });
  return signAccessToken({
    userId,
    sessionId: 'session-1',
    roles: ['CUSTOMER'],
    aal: 'aal2',
    mfaVerified: true,
    ...overrides,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  auth.registerCustomer.mockResolvedValue({
    id: userId,
    email: 'buyer@example.com',
    fullName: 'Buyer',
    status: 'ACTIVE',
    roles: ['CUSTOMER'],
  });
  auth.verifyPasswordOnly.mockResolvedValue({ verified: true });
  auth.getAuthMethod.mockResolvedValue({ methods: ['password', 'otp', 'oauth'] });
  auth.sendEmailOtp.mockResolvedValue({ accepted: true, maskedEmail: 'b***r@example.com' });
  auth.verifyEmailOtp.mockResolvedValue({ verified: true });
  auth.requestPasswordRecovery.mockResolvedValue({ accepted: true });
  auth.updatePassword.mockResolvedValue({ updated: true });
  auth.createMfaChallengeForUser.mockResolvedValue({
    challengeToken: 'mfa-challenge-with-enough-length',
    expiresInSeconds: 600,
  });
  auth.startPasswordLogin.mockResolvedValue({
    challengeToken: 'challenge-token-with-enough-length',
    expiresInSeconds: 600,
    maskedEmail: 'b***r@example.com',
  });
  auth.verifyOtpChallenge.mockResolvedValue({
    ...session,
    mfaRequired: true,
    challengeToken: 'mfa-challenge-with-enough-length',
  });
  auth.verifyMfaChallenge.mockResolvedValue(session);
  auth.startGoogleLogin.mockResolvedValue({ ...session, mfaRequired: false });
  auth.refreshSession.mockResolvedValue(session);
  auth.logoutSession.mockResolvedValue(undefined);
  auth.setupMfa.mockResolvedValue({ otpauthUri: 'otpauth://totp/JTBazar:buyer%40example.com?secret=TEST' });
  auth.enableMfa.mockResolvedValue({ enabled: true });
  auth.disableMfa.mockResolvedValue({ disabled: true });
  auth.resetPassword.mockResolvedValue({ updated: true });
  auth.currentUser.mockResolvedValue({
    id: userId,
    email: 'buyer@example.com',
    fullName: 'Buyer',
    avatarUrl: null,
    status: 'ACTIVE',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    roles: ['CUSTOMER'],
    mfaEnabled: false,
  });
});

describe('Auth API', () => {
  it('registers a customer and validates email/password input', async () => {
    const created = await request(app).post('/api/v1/auth/register').send({
      email: 'buyer@example.com',
      password: 'a-very-strong-password',
      fullName: 'Buyer',
    });
    expect(created.status).toBe(201);
    expect(created.body.user.roles).toEqual(['CUSTOMER']);

    const invalid = await request(app).post('/api/v1/auth/register').send({
      email: 'not-an-email',
      password: 'short',
    });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('never returns a plaintext OTP or encrypted payload from login', async () => {
    const response = await request(app).post('/api/v1/auth/login/password').send({
      email: 'buyer@example.com',
      password: 'a-very-strong-password',
    });

    expect(response.status).toBe(200);
    expect(response.body.challengeToken).toBeDefined();
    expect(response.body.maskedEmail).toContain('***');
    expect(response.body.code).toBeUndefined();
    expect(response.body.encryptedCode).toBeUndefined();
    expect(JSON.stringify(response.body)).not.toMatch(/\d{6}/);
  });

  it('reports MFA requirement and rotates refresh tokens', async () => {
    const otp = await request(app).post('/api/v1/auth/otp/verify').send({
      challengeToken: 'challenge-token-with-enough-length',
      code: '123456',
    });
    expect(otp.status).toBe(200);
    expect(otp.body.mfaRequired).toBe(true);
    expect(otp.body.code).toBeUndefined();

    const refreshed = await request(app).post('/api/v1/auth/refresh').send({
      refreshToken: 'refresh-token-with-enough-length',
    });
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.refreshToken).toBe('refresh-token');
    expect(refreshed.body.accessToken).toBe('access-token');
  });

  it('protects MFA setup with AAL2 and returns the otpauth URI once', async () => {
    const denied = await request(app)
      .post('/api/v1/auth/mfa/setup')
      .set('Authorization', `Bearer ${accessToken({ aal: 'aal1' })}`);
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('STEP_UP_REQUIRED');
    expect(auth.setupMfa).not.toHaveBeenCalled();

    const allowed = await request(app)
      .post('/api/v1/auth/mfa/setup')
      .set('Authorization', `Bearer ${accessToken()}`);
    expect(allowed.status).toBe(200);
    expect(allowed.body.otpauthUri).toContain('otpauth://');
    expect(auth.setupMfa).toHaveBeenCalledWith(userId);
  });

  it('returns the current account only to authenticated callers', async () => {
    const denied = await request(app).get('/api/v1/auth/me');
    expect(denied.status).toBe(401);

    const response = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken()}`);
    expect(response.status).toBe(200);
    expect(response.body.user.email).toBe('buyer@example.com');
    expect(auth.currentUser).toHaveBeenCalledWith(userId);
  });

  it('verifies passwords without issuing a session or secret', async () => {
    const response = await request(app).post('/api/v1/auth/password/verify').send({
      email: 'buyer@example.com',
      password: 'a-very-strong-password',
    });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ verified: true });
  });

  it('never returns an email OTP, recovery token or MFA code', async () => {
    const otp = await request(app).post('/api/v1/auth/otp/send').send({
      email: 'buyer@example.com',
      purpose: 'login',
    });
    expect(otp.status).toBe(200);
    expect(otp.body.code).toBeUndefined();
    expect(otp.body.token).toBeUndefined();
    expect(JSON.stringify(otp.body)).not.toMatch(/\d{6}/);

    const recovery = await request(app).post('/api/v1/auth/recovery/request').send({
      email: 'buyer@example.com',
    });
    expect(recovery.status).toBe(200);
    expect(recovery.body.token).toBeUndefined();

    const challenge = await request(app)
      .post('/api/v1/auth/mfa/challenge')
      .set('Authorization', `Bearer ${accessToken()}`);
    expect(challenge.status).toBe(200);
    expect(challenge.body.code).toBeUndefined();
    expect(challenge.body.challengeToken).toBeDefined();
  });

  it('exposes auth methods and requires the current password for an update', async () => {
    const methods = await request(app).post('/api/v1/auth/auth-method').send({
      email: 'buyer@example.com',
    });
    expect(methods.status).toBe(200);
    expect(methods.body.methods).toContain('oauth');

    const missing = await request(app)
      .post('/api/v1/auth/password/update')
      .set('Authorization', `Bearer ${accessToken()}`)
      .send({ password: 'a-new-very-strong-password' });
    expect(missing.status).toBe(400);

    const updated = await request(app)
      .post('/api/v1/auth/password/update')
      .set('Authorization', `Bearer ${accessToken()}`)
      .send({
        currentPassword: 'a-very-strong-password',
        password: 'a-new-very-strong-password',
      });
    expect(updated.status).toBe(200);
    expect(auth.updatePassword).toHaveBeenCalledWith(
      userId,
      'a-very-strong-password',
      'a-new-very-strong-password',
    );
  });

  it('resets a password from a recovery reset token without a login session', async () => {
    const response = await request(app)
      .post('/api/v1/auth/password/reset')
      .send({
        resetToken: 'reset-token-with-enough-length',
        password: 'a-new-very-strong-password',
        totpCode: '123456',
      });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ updated: true });
    expect(auth.resetPassword).toHaveBeenCalledWith({
      resetToken: 'reset-token-with-enough-length',
      password: 'a-new-very-strong-password',
      totpCode: '123456',
    });
  });

  it('requires stored MFA verification and a password to disable MFA', async () => {
    const denied = await request(app)
      .post('/api/v1/auth/mfa/disable')
      .set('Authorization', `Bearer ${accessToken({ mfaVerified: false })}`)
      .send({ password: 'a-very-strong-password', code: '123456' });
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('MFA_REQUIRED');

    const disabled = await request(app)
      .post('/api/v1/auth/mfa/disable')
      .set('Authorization', `Bearer ${accessToken()}`)
      .send({ password: 'a-very-strong-password', code: '123456' });
    expect(disabled.status).toBe(200);
    expect(disabled.body).toEqual({ disabled: true });
    expect(auth.disableMfa).toHaveBeenCalledWith(
      userId,
      'a-very-strong-password',
      '123456',
    );
  });

  it('consumes the Google bridge cookie without requiring tokens in the URL', async () => {
    const nonce = 'nonce-with-more-than-twenty-characters';
    db.authChallenge.findUnique.mockResolvedValue({
      id: 'bridge-challenge',
      kind: ChallengeKind.GOOGLE_BRIDGE,
      tokenHash: sha256Hex(nonce),
      consumedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    });
    db.authChallenge.updateMany.mockResolvedValue({ count: 1 });
    const bridge = jwt.sign({ ...session, nonce }, env.JWT_ACCESS_SECRET, {
      expiresIn: '60s',
      issuer: 'jtbazar-google-bridge',
      audience: 'jtbazar-clients',
    });
    const response = await request(app)
      .post('/api/v1/auth/google/consume')
      .set('Cookie', `jtbazar_google_bridge=${encodeURIComponent(bridge)}`);
    expect(response.status).toBe(200);
    expect(response.body.accessToken).toBe(session.accessToken);
    expect(response.body.refreshToken).toBe(session.refreshToken);
    expect(String(response.headers['set-cookie'] ?? '')).toContain('jtbazar_google_bridge=;');

    const denied = await request(app)
      .post('/api/v1/auth/google/consume')
      .set('Cookie', 'jtbazar_google_bridge=not-a-valid-jwt');
    expect(denied.status).toBe(401);
    expect(denied.body.error.code).toBe('GOOGLE_SESSION_INVALID');
  });
});
