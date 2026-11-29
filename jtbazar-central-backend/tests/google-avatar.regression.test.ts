import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  payload: null as null | Record<string, unknown>,
  verifyIdToken: vi.fn(),
  prisma: {
    user: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    userRole: { findMany: vi.fn(), create: vi.fn() },
    mfaFactor: { findUnique: vi.fn() },
    refreshToken: { create: vi.fn() },
    authChallenge: { create: vi.fn(), updateMany: vi.fn() },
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

import { env } from '../src/config/env';
import { startGoogleLogin } from '../src/modules/auth/service';
import {
  isGoogleAvatarUrl,
  resolveGoogleAvatar,
  safeGoogleAvatarUrl,
} from '../src/utils/avatarUrl';

env.GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';

const userId = '33333333-3333-4333-8333-333333333333';
const email = 'avatar+google@test.local';
const googleSub = 'google-avatar-subject';
const googlePhoto = 'https://lh3.googleusercontent.com/a/ACg8ocAvatarOne=s96-c';
const nextGooglePhoto = 'https://lh3.googleusercontent.com/a/ACg8ocAvatarTwo=s96-c';
const customPhoto = 'https://app.jtbazar.example/files/customer-avatars/user/photo.jpg';

const baseUser = {
  id: userId,
  email,
  status: 'ACTIVE',
  passwordHash: 'existing-password-hash',
  googleSubject: null as string | null,
  avatarUrl: null as string | null,
};

function setExistingUser(overrides: Partial<typeof baseUser> = {}) {
  h.prisma.user.findUnique.mockResolvedValue({ ...baseUser, ...overrides });
}

beforeEach(() => {
  vi.clearAllMocks();
  h.payload = { sub: googleSub, email, email_verified: true, picture: googlePhoto };
  h.verifyIdToken.mockImplementation(async () => ({ getPayload: () => h.payload }));
  setExistingUser();
  h.prisma.user.create.mockImplementation(async (input: { data: Record<string, unknown> }) => ({
    ...baseUser,
    ...input.data,
  }));
  h.prisma.user.update.mockImplementation(async (input: { data: Record<string, unknown> }) => ({
    ...baseUser,
    ...input.data,
  }));
  h.prisma.userRole.findMany.mockResolvedValue([{ role: 'CUSTOMER' }]);
  h.prisma.mfaFactor.findUnique.mockResolvedValue(null);
  h.prisma.refreshToken.create.mockResolvedValue({});
});

describe('Google profile picture URL validation', () => {
  it('accepts a verified Google photo from an allowed Google host', () => {
    expect(safeGoogleAvatarUrl(googlePhoto)).toBe(googlePhoto);
    expect(isGoogleAvatarUrl(googlePhoto)).toBe(true);
  });

  it.each([
    ['javascript scheme', 'javascript:alert(1)'],
    ['data URL', 'data:image/png;base64,iVBORw0KGgo='],
    ['plain HTTP', 'http://lh3.googleusercontent.com/a/avatar'],
    ['lookalike host', 'https://lh3.googleusercontent.com.evil.example/a/avatar'],
    ['path-only lookalike', 'https://evil.example/lh3.googleusercontent.com/a/avatar'],
    ['embedded credentials', 'https://user:pass@lh3.googleusercontent.com/a/avatar'],
    ['whitespace', `  ${googlePhoto}\n`],
    ['overlong value', `https://lh3.googleusercontent.com/${'a'.repeat(600)}`],
    ['non-string payload', { url: googlePhoto }],
  ])('rejects %s', (_label, value) => {
    expect(safeGoogleAvatarUrl(value)).toBeNull();
    expect(isGoogleAvatarUrl(value)).toBe(false);
  });

  it('never treats a JTBazar upload as a Google-managed avatar', () => {
    expect(isGoogleAvatarUrl(customPhoto)).toBe(false);
    expect(resolveGoogleAvatar(customPhoto, googlePhoto)).toBeNull();
  });
});

describe('Google avatar integration in startGoogleLogin', () => {
  it('sets the Google photo on a newly registered customer', async () => {
    h.prisma.user.findUnique.mockResolvedValue(null);

    await startGoogleLogin('stub-id-token');

    expect(h.prisma.user.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ avatarUrl: googlePhoto }),
    }));
    expect(h.prisma.user.update).not.toHaveBeenCalled();
  });

  it('does not persist an unsafe Google picture claim for a new customer', async () => {
    h.prisma.user.findUnique.mockResolvedValue(null);
    h.payload = { ...h.payload, picture: 'https://evil.example/tracking.png' };

    await startGoogleLogin('stub-id-token');

    expect(h.prisma.user.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ avatarUrl: null }),
    }));
    expect(JSON.stringify(h.prisma.user.create.mock.calls)).not.toContain('evil.example');
  });

  it('adopts the Google photo for an existing customer who has no avatar', async () => {
    await startGoogleLogin('stub-id-token');

    expect(h.prisma.user.update).toHaveBeenCalledWith({
      where: { id: userId },
      data: { googleSubject: googleSub, avatarUrl: googlePhoto },
    });
  });

  it('preserves a custom uploaded photo when the customer signs in again', async () => {
    setExistingUser({ avatarUrl: customPhoto });

    await startGoogleLogin('stub-id-token');

    expect(h.prisma.user.update).toHaveBeenCalledWith({
      where: { id: userId },
      data: { googleSubject: googleSub },
    });
    expect(JSON.stringify(h.prisma.user.update.mock.calls)).not.toContain('lh3.googleusercontent.com');
  });

  it('refreshes a Google-managed avatar when the Google picture changes', async () => {
    setExistingUser({ googleSubject: googleSub, avatarUrl: googlePhoto });
    h.payload = { ...h.payload, picture: nextGooglePhoto };

    await startGoogleLogin('stub-id-token');

    expect(h.prisma.user.update).toHaveBeenCalledWith({
      where: { id: userId },
      data: { avatarUrl: nextGooglePhoto },
    });
  });

  it('leaves a Google avatar untouched when the picture is unchanged or missing', async () => {
    setExistingUser({ googleSubject: googleSub, avatarUrl: googlePhoto });

    await startGoogleLogin('stub-id-token');
    expect(h.prisma.user.update).not.toHaveBeenCalled();

    h.payload = { sub: googleSub, email, email_verified: true };
    await startGoogleLogin('stub-id-token');
    expect(h.prisma.user.update).not.toHaveBeenCalled();
  });

  it('uses the existing fallback when Google provides no valid photo', async () => {
    h.prisma.user.findUnique.mockResolvedValue(null);
    h.payload = { sub: googleSub, email, email_verified: true, picture: 'javascript:alert(1)' };

    await startGoogleLogin('stub-id-token');

    expect(h.prisma.user.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ avatarUrl: null }),
    }));
  });
});
