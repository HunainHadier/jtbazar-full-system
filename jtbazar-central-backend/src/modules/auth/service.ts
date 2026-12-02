import { ChallengeKind, MfaFactorType, Role, UserStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import { env } from '../../config/env';
import { prisma } from '../../config/database';
import { ApiError } from '../../middleware/errorHandler';
import {
  constantTimeEqual,
  decryptSecret,
  encryptSecret,
  hashOtp,
  maskedEmail,
  normalizeRecoveryCode,
  numericCode,
  opaqueToken,
  recoveryCode,
  sha256Hex,
} from './crypto';
import { buildOtpAuthUri, generateTotpSecret, verifyTotp } from './totp';
import { signAccessToken } from './tokens';
import { enqueueEmail } from '../notifications/outbox';
import { logEvent } from '../logging';
import { resolveGoogleAvatar, safeGoogleAvatarUrl } from '../../utils/avatarUrl';

interface RequestContext {
  ip?: string;
  device?: string;
}

interface SessionTokens {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  refreshExpiresInSeconds: number;
  aal: 'aal1' | 'aal2';
  mfaVerified: boolean;
}

interface LoginResult extends SessionTokens {
  mfaRequired: boolean;
  challengeToken?: string;
  maskedEmail?: string;
}

interface PasswordResetIntent {
  passwordResetRequired: true;
  resetToken: string;
  expiresInSeconds: number;
  mfaRequired: boolean;
  mfaMethods: Array<'totp' | 'recovery_code'>;
}

const durationUnits = {
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
} as const;

function durationMs(value: string, fallbackMs: number): number {
  const match = /^(\d+)([smhd])$/.exec(value);
  if (!match) return fallbackMs;
  return Number(match[1]) * durationUnits[match[2] as keyof typeof durationUnits];
}

async function userRoles(userId: string): Promise<string[]> {
  const rows = await prisma.userRole.findMany({
    where: { userId },
    select: { role: true },
  });
  return rows.map((row) => String(row.role));
}

async function hasTotp(userId: string): Promise<boolean> {
  const factor = await prisma.mfaFactor.findUnique({
    where: { userId_type: { userId, type: MfaFactorType.TOTP } },
    select: { enabled: true },
  });
  return factor?.enabled === true;
}

async function issueSession(
  userId: string,
  options: { aal: 'aal1' | 'aal2'; mfaVerified: boolean; method?: 'otp' | 'oauth' },
): Promise<SessionTokens> {
  const sessionId = opaqueToken(16);
  const refreshToken = opaqueToken(48);
  const refreshMs = durationMs(env.REFRESH_TOKEN_TTL, 7 * 86_400_000);

  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: sha256Hex(refreshToken),
      familyId: sessionId,
      aal: options.aal,
      mfaVerified: options.mfaVerified,
      expiresAt: new Date(Date.now() + refreshMs),
    },
  });

  return {
    accessToken: signAccessToken({
      userId,
      sessionId,
      roles: await userRoles(userId),
      aal: options.aal,
      mfaVerified: options.mfaVerified,
      amr: [{ method: options.method ?? 'otp' }],
    }),
    refreshToken,
    expiresInSeconds: Math.floor(durationMs(env.ACCESS_TOKEN_TTL, 900_000) / 1000),
    refreshExpiresInSeconds: Math.floor(refreshMs / 1000),
    aal: options.aal,
    mfaVerified: options.mfaVerified,
  };
}

async function createOtpChallenge(
  userId: string,
  email: string,
  kind: ChallengeKind,
  context: RequestContext = {},
): Promise<string> {
  const token = opaqueToken();
  const code = numericCode(6);

  await prisma.authChallenge.create({
    data: {
      userId,
      kind,
      tokenHash: sha256Hex(token),
      codeHash: hashOtp(kind, code),
      expiresAt: new Date(Date.now() + env.OTP_TTL_SECONDS * 1000),
      ipHash: context.ip ? sha256Hex(context.ip) : null,
      deviceHash: context.device ? sha256Hex(context.device) : null,
    },
  });

  // The plaintext code is encrypted before it enters the outbox. No HTTP response
  // and no database column ever contains the cleartext value.
  await enqueueEmail({
    recipientUserId: userId,
    recipientEmail: email,
    subject: 'Your JTBazar verification code',
    payload: {
      purpose: kind,
      encryptedCode: encryptSecret(code),
      expiresInSeconds: env.OTP_TTL_SECONDS,
    },
  });

  return token;
}

async function createMfaChallenge(userId: string, context: RequestContext = {}): Promise<string> {
  const token = opaqueToken();
  await prisma.authChallenge.create({
    data: {
      userId,
      kind: ChallengeKind.MFA,
      tokenHash: sha256Hex(token),
      expiresAt: new Date(Date.now() + env.OTP_TTL_SECONDS * 1000),
      ipHash: context.ip ? sha256Hex(context.ip) : null,
      deviceHash: context.device ? sha256Hex(context.device) : null,
    },
  });
  return token;
}

async function createPasswordResetChallenge(userId: string): Promise<string> {
  const token = opaqueToken();
  await prisma.authChallenge.create({
    data: {
      userId,
      kind: ChallengeKind.PASSWORD_RESET,
      tokenHash: sha256Hex(token),
      expiresAt: new Date(Date.now() + env.OTP_TTL_SECONDS * 1000),
    },
  });
  return token;
}

async function loadChallenge(token: string, kind: ChallengeKind) {
  const challenge = await prisma.authChallenge.findUnique({
    where: { tokenHash: sha256Hex(token) },
  });

  if (
    !challenge ||
    challenge.kind !== kind ||
    challenge.consumedAt ||
    challenge.expiresAt.getTime() <= Date.now()
  ) {
    throw new ApiError(400, 'INVALID_CHALLENGE', 'The verification challenge is invalid or expired.');
  }

  if (challenge.attempts >= env.OTP_MAX_ATTEMPTS) {
    throw new ApiError(429, 'TOO_MANY_ATTEMPTS', 'Too many verification attempts. Request a new code.');
  }

  return challenge;
}

async function failChallenge(challengeId: string): Promise<never> {
  await prisma.authChallenge.update({
    where: { id: challengeId },
    data: { attempts: { increment: 1 } },
  });
  logEvent({
    eventType: 'auth.challenge.failed',
    category: 'auth',
    severity: 'warn',
    actorType: 'anonymous',
    entityType: 'auth_challenge',
    status: 'failed',
    metadata: { reason: 'invalid_code' },
  });
  throw new ApiError(400, 'INVALID_CODE', 'The verification code is invalid.');
}

export async function registerCustomer(input: {
  email: string;
  password: string;
  fullName?: string;
  context?: RequestContext;
}) {
  const email = input.email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new ApiError(409, 'EMAIL_IN_USE', 'An account with this email already exists.');
  }

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: await bcrypt.hash(input.password, 12),
      fullName: input.fullName,
      roles: { create: { role: Role.CUSTOMER } },
    },
    select: { id: true, email: true, fullName: true, status: true },
  });

  await createOtpChallenge(user.id, user.email, ChallengeKind.EMAIL_VERIFY, input.context);

  return { ...user, roles: ['CUSTOMER'] };
}

export async function verifyPasswordOnly(input: {
  email: string;
  password: string;
}): Promise<{ valid: true }> {
  const email = input.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.status !== UserStatus.ACTIVE || !user.passwordHash) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  }
  if (!(await bcrypt.compare(input.password, user.passwordHash))) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  }
  return { valid: true };
}

export interface EmailOtpResult {
  sent: boolean;
  challengeCreated: boolean;
  maskedEmail: string | null;
  expiresInSeconds: number;
}

export async function sendEmailOtp(
  input: { email: string; purpose: 'login' | 'signup' | 'recovery' },
  context: RequestContext = {},
): Promise<EmailOtpResult> {
  const email = input.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.status !== UserStatus.ACTIVE) {
    if (input.purpose === 'recovery') {
      // Same response as an ineligible account: no OTP, no account disclosure.
      return { sent: false, challengeCreated: false, maskedEmail: null, expiresInSeconds: 0 };
    }
    throw new ApiError(404, 'ACCOUNT_NOT_FOUND', 'No active account uses this email address.');
  }

  // Password-reset eligibility is tied to a real password credential, not to
  // mere account existence. Google-only accounts have passwordHash = null.
  if (input.purpose === 'recovery' && !user.passwordHash) {
    return { sent: false, challengeCreated: false, maskedEmail: null, expiresInSeconds: 0 };
  }

  const kind =
    input.purpose === 'signup'
      ? ChallengeKind.EMAIL_VERIFY
      : input.purpose === 'recovery'
        ? ChallengeKind.PASSWORD_RESET
        : ChallengeKind.LOGIN_OTP;

  await createOtpChallenge(user.id, user.email, kind, context);
  return {
    sent: true,
    challengeCreated: true,
    maskedEmail: maskedEmail(user.email),
    expiresInSeconds: env.OTP_TTL_SECONDS,
  };
}

function findUsableChallenge(
  challenges: Array<{
    id: string;
    userId: string;
    kind: ChallengeKind;
    codeHash: string | null;
    attempts: number;
    expiresAt: Date;
    consumedAt: Date | null;
  }>,
  code: string,
) {
  const candidate = challenges.find(
    (challenge) =>
      !challenge.consumedAt &&
      challenge.expiresAt.getTime() > Date.now() &&
      challenge.attempts < env.OTP_MAX_ATTEMPTS &&
      Boolean(challenge.codeHash) &&
      constantTimeEqual(challenge.codeHash!, hashOtp(challenge.kind, code)),
  );
  return candidate;
}

export async function verifyEmailOtp(
  input: { email: string; token: string; purpose: 'login' | 'signup' | 'recovery' },
  context: RequestContext = {},
): Promise<LoginResult | PasswordResetIntent> {
  const email = input.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.status !== UserStatus.ACTIVE) {
    throw new ApiError(400, 'INVALID_CODE', 'The verification code is invalid.');
  }
  if (input.purpose === 'recovery' && !user.passwordHash) {
    throw new ApiError(400, 'INVALID_CODE', 'The verification code is invalid.');
  }

  const kind =
    input.purpose === 'signup'
      ? ChallengeKind.EMAIL_VERIFY
      : input.purpose === 'recovery'
        ? ChallengeKind.PASSWORD_RESET
        : ChallengeKind.LOGIN_OTP;

  const challenges = await prisma.authChallenge.findMany({
    where: { userId: user.id, kind },
    orderBy: { createdAt: 'desc' },
    take: 8,
  });
  const matched = findUsableChallenge(challenges, input.token);
  if (!matched) {
    const newest = challenges.find((challenge) => !challenge.consumedAt);
    if (newest && newest.attempts < env.OTP_MAX_ATTEMPTS) {
      await prisma.authChallenge.update({
        where: { id: newest.id },
        data: { attempts: { increment: 1 } },
      });
    }
    throw new ApiError(400, 'INVALID_CODE', 'The verification code is invalid.');
  }

  await prisma.authChallenge.update({
    where: { id: matched.id },
    data: { consumedAt: new Date() },
  });

  if (input.purpose === 'recovery') {
    const mfaEnabled = await hasTotp(user.id);
    const mfaMethods: Array<'totp' | 'recovery_code'> = mfaEnabled
      ? ['totp', 'recovery_code']
      : [];
    return {
      passwordResetRequired: true,
      resetToken: await createPasswordResetChallenge(user.id),
      expiresInSeconds: env.OTP_TTL_SECONDS,
      mfaRequired: mfaEnabled,
      mfaMethods,
    };
  }

  if (await hasTotp(user.id)) {
    return {
      ...(await issueSession(user.id, { aal: 'aal1', mfaVerified: false })),
      mfaRequired: true,
      challengeToken: await createMfaChallenge(user.id, context),
    };
  }

  return {
    ...(await issueSession(user.id, { aal: 'aal2', mfaVerified: false })),
    mfaRequired: false,
  };
}

export async function getAuthMethod(email: string): Promise<{ method: 'none' | 'password' | 'google' | 'mixed' }> {
  const user = await prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: { passwordHash: true, googleSubject: true },
  });
  if (!user) return { method: 'none' };
  const hasPassword = Boolean(user.passwordHash);
  const hasGoogle = Boolean(user.googleSubject);
  return {
    method: hasPassword && hasGoogle ? 'mixed' : hasPassword ? 'password' : 'google',
  };
}

export type PasswordRecoveryResult =
  | { sent: true; challengeCreated: true; maskedEmail: string; expiresInSeconds: number }
  | { sent: false; challengeCreated: false; maskedEmail: null };

export async function requestPasswordRecovery(
  input: { email: string },
  context: RequestContext = {},
): Promise<PasswordRecoveryResult> {
  const email = input.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, status: true, passwordHash: true },
  });

  // Uniform response for unknown, inactive and Google-only accounts so the
  // endpoint cannot be used to enumerate accounts. Only a real password
  // credential makes an account eligible for a password-reset challenge.
  if (!user || user.status !== UserStatus.ACTIVE || !user.passwordHash) {
    return { sent: false, challengeCreated: false, maskedEmail: null };
  }

  await createOtpChallenge(user.id, user.email, ChallengeKind.PASSWORD_RESET, context);
  logEvent({
    eventType: 'auth.password.recovery_requested',
    category: 'auth',
    severity: 'info',
    actorId: user.id,
    actorType: 'user',
    entityType: 'user_credential',
    entityId: user.id,
    action: 'password_recovery',
    status: 'pending',
  });
  return {
    sent: true,
    challengeCreated: true,
    maskedEmail: maskedEmail(user.email),
    expiresInSeconds: env.OTP_TTL_SECONDS,
  };
}

export async function updatePassword(
  userId: string,
  currentPassword: string,
  password: string,
): Promise<{ updated: true }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  });
  if (!user?.passwordHash || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw new ApiError(401, 'INVALID_CURRENT_PASSWORD', 'The current password is incorrect.');
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
    prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);
  return { updated: true };
}

export async function resetPassword(input: {
  resetToken: string;
  password: string;
  totpCode?: string;
  recoveryCode?: string;
}): Promise<{ updated: true }> {
  const challenge = await prisma.authChallenge.findUnique({
    where: { tokenHash: sha256Hex(input.resetToken) },
  });
  if (
    !challenge ||
    challenge.kind !== ChallengeKind.PASSWORD_RESET ||
    challenge.codeHash !== null ||
    challenge.consumedAt ||
    challenge.expiresAt.getTime() <= Date.now()
  ) {
    throw new ApiError(400, 'INVALID_RESET_TOKEN', 'The password reset authorization is invalid or expired.');
  }
  if (challenge.attempts >= env.OTP_MAX_ATTEMPTS) {
    throw new ApiError(429, 'TOO_MANY_ATTEMPTS', 'Too many verification attempts. Request a new reset code.');
  }

  const user = await prisma.user.findUnique({ where: { id: challenge.userId } });
  if (!user || user.status !== UserStatus.ACTIVE) {
    throw new ApiError(403, 'ACCOUNT_NOT_ACTIVE', 'This JTBazar account is not active.');
  }

  if (await hasTotp(user.id)) {
    if (input.totpCode) {
      const factor = await prisma.mfaFactor.findUnique({
        where: { userId_type: { userId: user.id, type: MfaFactorType.TOTP } },
      });
      if (!factor?.enabled || !verifyTotp(decryptSecret(factor.secretEncrypted), input.totpCode)) {
        return failChallenge(challenge.id);
      }
    } else if (input.recoveryCode) {
      const codeHash = sha256Hex(normalizeRecoveryCode(input.recoveryCode));
      const recovery = await prisma.mfaRecoveryCode.findFirst({
        where: { userId: user.id, codeHash, usedAt: null },
      });
      if (!recovery) return failChallenge(challenge.id);
      const used = await prisma.mfaRecoveryCode.updateMany({
        where: { id: recovery.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (used.count !== 1) return failChallenge(challenge.id);
    } else {
      throw new ApiError(
        400,
        'MFA_REQUIRED',
        'A TOTP or one-time recovery code is required to reset this password.',
      );
    }
  }

  const consumed = await prisma.authChallenge.updateMany({
    where: { id: challenge.id, consumedAt: null },
    data: { consumedAt: new Date() },
  });
  if (consumed.count !== 1) {
    throw new ApiError(400, 'INVALID_RESET_TOKEN', 'The password reset authorization is invalid or expired.');
  }

  const passwordHash = await bcrypt.hash(input.password, 12);
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash } }),
    prisma.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);
  logEvent({
    eventType: 'auth.password.reset',
    category: 'auth',
    severity: 'info',
    actorId: user.id,
    actorType: 'user',
    entityType: 'user_credential',
    entityId: user.id,
    action: 'password_reset',
    status: 'success',
  });
  return { updated: true };
}

export async function disableMfa(
  userId: string,
  currentPassword: string,
  code: string,
): Promise<{ disabled: true }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  });
  if (!user?.passwordHash || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw new ApiError(401, 'INVALID_CURRENT_PASSWORD', 'The current password is incorrect.');
  }

  const factor = await prisma.mfaFactor.findUnique({
    where: { userId_type: { userId, type: MfaFactorType.TOTP } },
  });
  if (!factor?.enabled) {
    throw new ApiError(404, 'MFA_NOT_ENABLED', 'Authenticator verification is not enabled.');
  }
  if (!verifyTotp(decryptSecret(factor.secretEncrypted), code)) {
    throw new ApiError(400, 'INVALID_CODE', 'The authenticator code is invalid.');
  }

  await prisma.$transaction([
    prisma.mfaFactor.delete({ where: { id: factor.id } }),
    prisma.mfaRecoveryCode.deleteMany({ where: { userId } }),
    prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);
  return { disabled: true };
}

export async function createMfaChallengeForUser(
  userId: string,
  context: RequestContext = {},
): Promise<{ challengeToken: string; expiresInSeconds: number }> {
  return {
    challengeToken: await createMfaChallenge(userId, context),
    expiresInSeconds: env.OTP_TTL_SECONDS,
  };
}

export async function startPasswordLogin(
  input: { email: string; password: string },
  context: RequestContext = {},
): Promise<{ challengeToken: string; expiresInSeconds: number; maskedEmail: string }> {
  const email = input.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user || user.status !== UserStatus.ACTIVE || !user.passwordHash) {
    logEvent({
      eventType: 'auth.login.failed',
      category: 'auth',
      severity: 'warn',
      actorType: 'anonymous',
      entityType: 'auth_session',
      action: 'password_login',
      status: 'failed',
      metadata: { reason: 'invalid_credentials' },
    });
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  }

  const passwordMatches = await bcrypt.compare(input.password, user.passwordHash);
  if (!passwordMatches) {
    logEvent({
      eventType: 'auth.login.failed',
      category: 'auth',
      severity: 'warn',
      actorType: 'anonymous',
      entityType: 'auth_session',
      action: 'password_login',
      status: 'failed',
      metadata: { reason: 'invalid_credentials' },
    });
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  }

  logEvent({
    eventType: 'auth.login.otp_requested',
    category: 'auth',
    severity: 'info',
    actorId: user.id,
    actorType: 'user',
    entityType: 'auth_session',
    action: 'password_login',
    status: 'pending',
  });

  return {
    challengeToken: await createOtpChallenge(user.id, user.email, ChallengeKind.LOGIN_OTP, context),
    expiresInSeconds: env.OTP_TTL_SECONDS,
    maskedEmail: maskedEmail(user.email),
  };
}

export async function verifyOtpChallenge(
  input: { challengeToken: string; code: string },
  context: RequestContext = {},
): Promise<LoginResult> {
  const challenge = await loadChallenge(input.challengeToken, ChallengeKind.LOGIN_OTP);
  if (!challenge.codeHash || !constantTimeEqual(challenge.codeHash, hashOtp(challenge.kind, input.code))) {
    await failChallenge(challenge.id);
  }

  await prisma.authChallenge.update({
    where: { id: challenge.id },
    data: { consumedAt: new Date() },
  });

  if (await hasTotp(challenge.userId)) {
    logEvent({
      eventType: 'auth.mfa.challenge_required',
      category: 'auth',
      severity: 'info',
      actorId: challenge.userId,
      actorType: 'user',
      entityType: 'auth_session',
      action: 'login_otp_verified',
      status: 'pending',
    });
    return {
      ...(await issueSession(challenge.userId, { aal: 'aal1', mfaVerified: false })),
      mfaRequired: true,
      challengeToken: await createMfaChallenge(challenge.userId, context),
    };
  }

  logEvent({
    eventType: 'auth.login.succeeded',
    category: 'auth',
    severity: 'info',
    actorId: challenge.userId,
    actorType: 'user',
    entityType: 'auth_session',
    action: 'login_otp_verified',
    status: 'success',
  });

  return {
    ...(await issueSession(challenge.userId, { aal: 'aal2', mfaVerified: false })),
    mfaRequired: false,
    maskedEmail: undefined,
  };
}

export async function verifyMfaChallenge(
  input: { challengeToken: string; code: string },
): Promise<SessionTokens> {
  const challenge = await loadChallenge(input.challengeToken, ChallengeKind.MFA);
  const factor = await prisma.mfaFactor.findUnique({
    where: { userId_type: { userId: challenge.userId, type: MfaFactorType.TOTP } },
  });

  if (!factor?.enabled) {
    throw new ApiError(403, 'MFA_REQUIRED', 'JTBazar authenticator verification is required.');
  }

  if (!verifyTotp(decryptSecret(factor.secretEncrypted), input.code)) {
    await failChallenge(challenge.id);
  }

  await prisma.authChallenge.update({
    where: { id: challenge.id },
    data: { consumedAt: new Date() },
  });

  logEvent({
    eventType: 'auth.mfa.succeeded',
    category: 'auth',
    severity: 'info',
    actorId: challenge.userId,
    actorType: 'user',
    entityType: 'auth_session',
    action: 'mfa_verified',
    status: 'success',
  });

  return issueSession(challenge.userId, { aal: 'aal2', mfaVerified: true });
}

type GoogleLoginResult = LoginResult & { userId: string };

function googleStatusError(status: UserStatus): ApiError {
  return status === UserStatus.DELETED
    ? new ApiError(403, 'ACCOUNT_DELETED', 'This JTBazar account has been deleted.')
    : new ApiError(403, 'ACCOUNT_NOT_ACTIVE', 'This JTBazar account is not active. Sign in was blocked.');
}

function isUniqueViolation(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && (error as { code?: string }).code === 'P2002');
}

export async function startGoogleLogin(
  idToken: string,
  context: RequestContext = {},
): Promise<GoogleLoginResult> {
  if (!env.GOOGLE_CLIENT_ID) {
    throw new ApiError(503, 'GOOGLE_SIGNIN_DISABLED', 'Google sign-in is not configured.');
  }

  const client = new OAuth2Client(env.GOOGLE_CLIENT_ID);
  const ticket = await client.verifyIdToken({ idToken, audience: env.GOOGLE_CLIENT_ID });
  const payload = ticket.getPayload();

  if (!payload?.sub || !payload.email || payload.email_verified !== true) {
    throw new ApiError(401, 'INVALID_GOOGLE_TOKEN', 'This Google email is not verified. Please verify it with Google and try again.');
  }

  const email = payload.email.trim().toLowerCase();
  // The ID token is verified first; its picture claim is still an external URL
  // and is only used after host/protocol validation.
  const googleAvatarUrl = safeGoogleAvatarUrl(payload.picture);
  let user = await prisma.user.findUnique({ where: { email } });

  if (user?.googleSubject && user.googleSubject !== payload.sub) {
    throw new ApiError(403, 'GOOGLE_ACCOUNT_MISMATCH', 'This email is linked to a different Google account. Sign in with that account instead.');
  }
  if (user && (await userRoles(user.id)).includes('ADMIN')) {
    throw new ApiError(403, 'GOOGLE_ADMIN_NOT_ALLOWED', 'Admin accounts must sign in with their password and authenticator.');
  }
  if (user && user.status !== UserStatus.ACTIVE) {
    throw googleStatusError(user.status);
  }

  if (!user) {
    // A Google-only account has no password credential. NULL is the single
    // source of truth for provider/password eligibility across all auth flows.
    try {
      user = await prisma.user.create({
        data: {
          email,
          googleSubject: payload.sub,
          passwordHash: null,
          avatarUrl: googleAvatarUrl,
          roles: { create: { role: Role.CUSTOMER } },
        },
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // Concurrent signup: re-read and apply the same checks to the winner.
      user = await prisma.user.findUnique({ where: { email } });
      if (!user) throw error;
      if (user.googleSubject && user.googleSubject !== payload.sub) {
        throw new ApiError(403, 'GOOGLE_ACCOUNT_MISMATCH', 'This email is linked to a different Google account.');
      }
      if ((await userRoles(user.id)).includes('ADMIN')) {
        throw new ApiError(403, 'GOOGLE_ADMIN_NOT_ALLOWED', 'Admin accounts must sign in with their password and authenticator.');
      }
      if (user.status !== UserStatus.ACTIVE) throw googleStatusError(user.status);
    }
  }

  const avatarUrl = resolveGoogleAvatar(user.avatarUrl, googleAvatarUrl);
  const linkGoogleSubject = !user.googleSubject;
  if (avatarUrl || linkGoogleSubject) {
    // A Google photo is adopted only when there is no avatar yet or the stored
    // avatar is itself a Google photo. Custom uploads are never overwritten.
    user = await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(linkGoogleSubject ? { googleSubject: payload.sub } : {}),
        ...(avatarUrl ? { avatarUrl } : {}),
      },
    });
  }

  const mfaEnabled = await hasTotp(user.id);
  // Google is a single factor. It never raises assurance, even when the email
  // belongs to an existing password account with no authenticator yet.
  return {
    ...(await issueSession(user.id, { aal: 'aal1', mfaVerified: false, method: 'oauth' })),
    userId: user.id,
    mfaRequired: mfaEnabled,
    challengeToken: mfaEnabled ? await createMfaChallenge(user.id, context) : undefined,
    maskedEmail: undefined,
  };
}

export async function setupMfa(userId: string) {
  const secret = generateTotpSecret();
  const encryptedSecret = encryptSecret(secret);

  await prisma.mfaFactor.upsert({
    where: { userId_type: { userId, type: MfaFactorType.TOTP } },
    create: { userId, type: MfaFactorType.TOTP, secretEncrypted: encryptedSecret, enabled: false },
    update: { secretEncrypted: encryptedSecret, enabled: false, verifiedAt: null },
  });

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true },
  });

  // Shown once. The client must not persist or display it after enablement.
  return { otpauthUri: buildOtpAuthUri(secret, user.email), secret };
}

export async function enableMfa(userId: string, code: string) {
  const factor = await prisma.mfaFactor.findUnique({
    where: { userId_type: { userId, type: MfaFactorType.TOTP } },
  });

  if (!factor) {
    throw new ApiError(404, 'MFA_NOT_SETUP', 'Authenticator setup must be started first.');
  }

  if (!verifyTotp(decryptSecret(factor.secretEncrypted), code)) {
    throw new ApiError(400, 'INVALID_CODE', 'The authenticator code is invalid.');
  }

  const recoveryCodes = Array.from({ length: 8 }, () => recoveryCode());
  const recoveryHashes = recoveryCodes.map((value) => sha256Hex(normalizeRecoveryCode(value)));

  await prisma.$transaction([
    prisma.mfaFactor.update({
      where: { id: factor.id },
      data: { enabled: true, verifiedAt: new Date() },
    }),
    prisma.mfaRecoveryCode.deleteMany({ where: { userId } }),
    prisma.mfaRecoveryCode.createMany({
      data: recoveryHashes.map((codeHash) => ({ userId, codeHash })),
    }),
    prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);

  return {
    enabled: true,
    recoveryCodes,
    ...(await issueSession(userId, { aal: 'aal2', mfaVerified: true })),
  };
}

export async function refreshSession(refreshToken: string): Promise<SessionTokens> {
  const tokenHash = sha256Hex(refreshToken);
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: { select: { status: true } } },
  });

  if (!stored || stored.revokedAt || stored.expiresAt.getTime() <= Date.now()) {
    if (stored?.revokedAt) {
      await prisma.refreshToken.updateMany({
        where: { familyId: stored.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    throw new ApiError(401, 'INVALID_REFRESH_TOKEN', 'The refresh token is invalid or expired.');
  }

  if (stored.user.status !== UserStatus.ACTIVE) {
    await prisma.refreshToken.updateMany({
      where: { familyId: stored.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw new ApiError(403, 'ACCOUNT_NOT_ACTIVE', 'This JTBazar account is not active.');
  }

  const nextRefreshToken = opaqueToken(48);
  const refreshMs = durationMs(env.REFRESH_TOKEN_TTL, 7 * 86_400_000);
  const aal: 'aal1' | 'aal2' = stored.aal === 'aal2' ? 'aal2' : 'aal1';

  // Rotation must copy the stored assurance unchanged. Refresh is never a
  // step-up and must not consult the current MFA enrollment state.
  const rotated = await prisma.refreshToken.updateMany({
    where: { id: stored.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (rotated.count !== 1) {
    await prisma.refreshToken.updateMany({
      where: { familyId: stored.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw new ApiError(401, 'INVALID_REFRESH_TOKEN', 'The refresh token is invalid or expired.');
  }

  await prisma.refreshToken.create({
    data: {
      userId: stored.userId,
      tokenHash: sha256Hex(nextRefreshToken),
      familyId: stored.familyId,
      aal,
      mfaVerified: stored.mfaVerified,
      expiresAt: new Date(Date.now() + refreshMs),
    },
  });

  return {
    accessToken: signAccessToken({
      userId: stored.userId,
      sessionId: stored.familyId,
      roles: await userRoles(stored.userId),
      aal,
      mfaVerified: stored.mfaVerified,
      amr: [{ method: 'otp' }],
    }),
    refreshToken: nextRefreshToken,
    expiresInSeconds: Math.floor(durationMs(env.ACCESS_TOKEN_TTL, 900_000) / 1000),
    refreshExpiresInSeconds: Math.floor(refreshMs / 1000),
    aal,
    mfaVerified: stored.mfaVerified,
  };
}

export async function logoutSession(refreshToken: string): Promise<void> {
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: sha256Hex(refreshToken) },
  });
  if (!stored) return;

  await prisma.refreshToken.updateMany({
    where: { familyId: stored.familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  logEvent({
    eventType: 'auth.logout',
    category: 'auth',
    severity: 'info',
    actorId: stored.userId,
    actorType: 'user',
    entityType: 'auth_session',
    action: 'logout',
    status: 'success',
  });
}

export async function currentUser(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      fullName: true,
      phone: true,
      avatarUrl: true,
      status: true,
      createdAt: true,
      passwordHash: true,
      googleSubject: true,
    },
  });

  const authMethods: string[] = [];
  if (user.passwordHash) authMethods.push('email');
  if (user.googleSubject) authMethods.push('google');

  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    avatarUrl: user.avatarUrl,
    status: user.status,
    createdAt: user.createdAt,
    roles: await userRoles(userId),
    mfaEnabled: await hasTotp(userId),
    authMethods,
  };
}
