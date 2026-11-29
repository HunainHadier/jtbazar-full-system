import { ApiError } from '../middleware/errorHandler';
import { env } from './env';

export const protectedUserIds = new Set(
  env.PROTECTED_USER_IDS.split(',')
    .map((value) => value.trim())
    .filter(Boolean),
);

export function assertNotProtected(userId: string): void {
  if (protectedUserIds.has(userId)) {
    throw new ApiError(
      403,
      'PROTECTED_ACCOUNT',
      'The JTBazar owner account is permanently protected and cannot be suspended.',
    );
  }
}
