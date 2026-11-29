import type { RequestHandler } from 'express';
import { MfaFactorType, SellerStatus, UserStatus } from '@prisma/client';
import { prisma } from '../config/database';
import { ApiError } from './errorHandler';
import { asyncHandler } from '../utils/asyncHandler';

/**
 * Shared vendor authorization. One central identity is used for customers and
 * sellers; vendor access is granted only after an approved, unlocked seller
 * profile exists. Ownership of individual records is enforced inside each
 * vendor route using req.vendor.id.
 */
export const requireVendor: RequestHandler = asyncHandler(async (req, _res, next) => {
  if (!req.auth) {
    next(new ApiError(401, 'UNAUTHENTICATED', 'A bearer access token is required.'));
    return;
  }

  const user = await prisma.user.findUnique({
    where: { id: req.auth.userId },
    select: { status: true },
  });
  if (!user || user.status !== UserStatus.ACTIVE) {
    throw new ApiError(403, 'ACCOUNT_SUSPENDED', 'This JTBazar account is suspended.');
  }

  const seller = await prisma.sellerProfile.findUnique({
    where: { userId: req.auth.userId },
    select: { id: true, userId: true, status: true, vendorLocked: true },
  });
  if (!seller || seller.status !== SellerStatus.APPROVED || seller.vendorLocked) {
    throw new ApiError(403, 'SELLER_NOT_APPROVED', 'An approved JTBazar seller profile is required.');
  }

  const factor = await prisma.mfaFactor.findUnique({
    where: { userId_type: { userId: req.auth.userId, type: MfaFactorType.TOTP } },
    select: { enabled: true },
  });
  if (factor?.enabled && req.auth.aal !== 'aal2') {
    throw new ApiError(403, 'STEP_UP_REQUIRED', 'JTBazar authenticator verification is required.');
  }

  req.vendor = { id: seller.id, userId: seller.userId };
  next();
});
