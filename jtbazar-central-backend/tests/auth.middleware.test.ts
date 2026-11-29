import express, { type RequestHandler } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/database', () => ({
  checkDatabase: vi.fn(),
  disconnectDatabase: vi.fn(),
  prisma: { refreshToken: { findFirst: vi.fn() } },
}));

import { prisma } from '../src/config/database';
import { errorHandler } from '../src/middleware/errorHandler';
import { requireAal2, requireAuth, requireMfaVerified, requireRole } from '../src/middleware/auth';
import { signAccessToken } from '../src/modules/auth/tokens';

const db = prisma as unknown as { refreshToken: { findFirst: ReturnType<typeof vi.fn> } };

function token(overrides: Partial<Parameters<typeof signAccessToken>[0]> = {}) {
  db.refreshToken.findFirst.mockResolvedValue({
    aal: overrides.aal ?? 'aal2',
    mfaVerified: overrides.mfaVerified ?? true,
    expiresAt: new Date(Date.now() + 3_600_000),
    user: { status: 'ACTIVE' },
  });
  return signAccessToken({
    userId: '11111111-1111-4111-8111-111111111111',
    sessionId: 'session-1',
    roles: ['VENDOR'],
    aal: 'aal2',
    mfaVerified: true,
    ...overrides,
  });
}

function guardedApp(...guards: RequestHandler[]) {
  const app = express();
  app.get('/guarded', requireAuth, ...guards, (req, res) => res.json({ auth: req.auth }));
  app.use(errorHandler);
  return app;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Authorization middleware', () => {
  it('rejects missing and invalid bearer tokens', async () => {
    const app = guardedApp();

    const missing = await request(app).get('/guarded');
    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe('UNAUTHENTICATED');

    const invalid = await request(app).get('/guarded').set('Authorization', 'Bearer not-a-token');
    expect(invalid.status).toBe(401);
    expect(invalid.body.error.code).toBe('INVALID_ACCESS_TOKEN');
  });

  it('enforces roles, AAL2 and TOTP verification', async () => {
    const app = guardedApp(requireRole('VENDOR'), requireAal2, requireMfaVerified);
    const response = await request(app).get('/guarded').set('Authorization', `Bearer ${token()}`);

    expect(response.status).toBe(200);
    expect(response.body.auth.roles).toEqual(['VENDOR']);
    expect(response.body.auth.aal).toBe('aal2');
    expect(db.refreshToken.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ familyId: 'session-1' }),
    }));
  });

  it('denies a valid account without the required role', async () => {
    const app = guardedApp(requireRole('ADMIN'));
    const response = await request(app).get('/guarded').set('Authorization', `Bearer ${token()}`);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('requires a second factor and explicit authenticator verification', async () => {
    const aal1App = guardedApp(requireAal2);
    const aal1 = await request(aal1App)
      .get('/guarded')
      .set('Authorization', `Bearer ${token({ aal: 'aal1' })}`);
    expect(aal1.status).toBe(403);
    expect(aal1.body.error.code).toBe('STEP_UP_REQUIRED');

    const mfaApp = guardedApp(requireMfaVerified);
    const mfa = await request(mfaApp)
      .get('/guarded')
      .set('Authorization', `Bearer ${token({ mfaVerified: false })}`);
    expect(mfa.status).toBe(403);
    expect(mfa.body.error.code).toBe('MFA_REQUIRED');
    expect(mfa.body.error.message).toBe('JTBazar authenticator verification is required.');
  });

  it('rejects a token whose refresh family has been revoked', async () => {
    const app = guardedApp();
    db.refreshToken.findFirst.mockResolvedValue(null);
    const response = await request(app)
      .get('/guarded')
      .set('Authorization', `Bearer ${signAccessToken({
        userId: '11111111-1111-4111-8111-111111111111',
        sessionId: 'revoked-session',
        roles: ['VENDOR'],
        aal: 'aal2',
        mfaVerified: true,
      })}`);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('SESSION_REVOKED');
  });

  it('rejects a valid token for a suspended account on every request', async () => {
    const app = guardedApp();
    db.refreshToken.findFirst.mockResolvedValue({
      aal: 'aal2',
      mfaVerified: true,
      expiresAt: new Date(Date.now() + 3_600_000),
      user: { status: 'SUSPENDED' },
    });
    const response = await request(app)
      .get('/guarded')
      .set('Authorization', `Bearer ${signAccessToken({
        userId: '11111111-1111-4111-8111-111111111111',
        sessionId: 'suspended-session',
        roles: ['VENDOR'],
        aal: 'aal2',
        mfaVerified: true,
      })}`);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('ACCOUNT_NOT_ACTIVE');
  });
});
