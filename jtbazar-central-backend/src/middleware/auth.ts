import type { RequestHandler } from 'express';
import { UserStatus } from '@prisma/client';
import { prisma } from '../config/database';
import { verifyAccessToken } from '../modules/auth/tokens';
import { asyncHandler } from '../utils/asyncHandler';
import { ApiError } from './errorHandler';

/**
 * Every authenticated request resolves the refresh-token family named by the
 * access token's `sid`. The stored family is the authority for assurance,
 * revocation and account status; signed token claims alone are never enough.
 */
export const requireAuth: RequestHandler = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    next(new ApiError(401, 'UNAUTHENTICATED', 'A bearer access token is required.'));
    return;
  }

  let claims;
  try {
    claims = verifyAccessToken(header.slice('Bearer '.length).trim());
  } catch {
    next(new ApiError(401, 'INVALID_ACCESS_TOKEN', 'The access token is invalid or expired.'));
    return;
  }

  const session = await prisma.refreshToken.findFirst({
    where: {
      familyId: claims.sessionId,
      userId: claims.userId,
    },
    orderBy: { createdAt: 'desc' },
    select: {
      aal: true,
      mfaVerified: true,
      revokedAt: true,
      expiresAt: true,
      user: { select: { status: true } },
    },
  });

  if (!session) {
    next(new ApiError(401, 'SESSION_REVOKED', 'The session has been revoked or has expired.'));
    return;
  }

  // Account status is checked before revocation so a suspended or deleted
  // user always receives 403, even after suspension revoked their family.
  if (session.user.status !== UserStatus.ACTIVE) {
    next(
      new ApiError(
        403,
        session.user.status === UserStatus.DELETED ? 'ACCOUNT_DELETED' : 'ACCOUNT_NOT_ACTIVE',
        'This JTBazar account is not active.',
      ),
    );
    return;
  }

  if (session.revokedAt || session.expiresAt.getTime() <= Date.now()) {
    next(new ApiError(401, 'SESSION_REVOKED', 'The session has been revoked or has expired.'));
    return;
  }

  req.auth = {
    userId: claims.userId,
    sessionId: claims.sessionId,
    roles: claims.roles,
    aal: session.aal === 'aal2' ? 'aal2' : 'aal1',
    mfaVerified: session.mfaVerified,
  };
  next();
});

export function requireRole(...allowed: string[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) {
      next(new ApiError(401, 'UNAUTHENTICATED', 'Authentication is required.'));
      return;
    }

    const hasRole = req.auth.roles.some((role) => allowed.includes(role));
    if (!hasRole) {
      next(new ApiError(403, 'FORBIDDEN', 'This account does not have the required role.'));
      return;
    }

    next();
  };
}

export const requireAal2: RequestHandler = (req, _res, next) => {
  if (!req.auth) {
    next(new ApiError(401, 'UNAUTHENTICATED', 'Authentication is required.'));
    return;
  }

  if (req.auth.aal !== 'aal2') {
    next(new ApiError(403, 'STEP_UP_REQUIRED', 'A second authentication factor is required.'));
    return;
  }

  next();
};

export const requireMfaVerified: RequestHandler = (req, _res, next) => {
  if (!req.auth) {
    next(new ApiError(401, 'UNAUTHENTICATED', 'Authentication is required.'));
    return;
  }

  if (!req.auth.mfaVerified) {
    next(new ApiError(403, 'MFA_REQUIRED', 'JTBazar authenticator verification is required.'));
    return;
  }

  next();
};
