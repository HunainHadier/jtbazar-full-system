import type { RequestHandler } from 'express';
import { UserStatus } from '@prisma/client';
import { prisma } from '../config/database';
import { ApiError } from './errorHandler';
import { requireAal2, requireAuth, requireMfaVerified, requireRole } from './auth';

const adminRole = requireRole('ADMIN');

/**
 * Admin Dashboard access boundary.
 *
 * The browser guard is UX only. Every /api/v1/admin route re-verifies the
 * signed access token, ADMIN role, active account state and aal2 session.
 */
export const requireAdmin: RequestHandler[] = [
  requireAuth,
  adminRole,
  requireAal2,
  requireMfaVerified,
  async (req, _res, next) => {
    try {
      const user = await prisma.user.findUnique({
        where: { id: req.auth!.userId },
        select: { status: true },
      });
      if (!user || user.status !== UserStatus.ACTIVE) {
        next(new ApiError(403, 'ACCOUNT_NOT_ACTIVE', 'This account is not active.'));
        return;
      }
      next();
    } catch {
      next(new ApiError(401, 'UNAUTHENTICATED', 'The session could not be verified.'));
    }
  },
];
