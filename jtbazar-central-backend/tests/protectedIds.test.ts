import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/env', () => ({
  env: { PROTECTED_USER_IDS: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' },
}));

const protectedUserId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

import { assertNotProtected } from '../src/config/protectedIds';

describe('Protected account configuration', () => {
  it('blocks the configured JTBazar owner account', () => {
    expect(() => assertNotProtected(protectedUserId)).toThrowError(
      'The JTBazar owner account is permanently protected and cannot be suspended.',
    );
    try {
      assertNotProtected(protectedUserId);
    } catch (error) {
      expect((error as { code?: string }).code).toBe('PROTECTED_ACCOUNT');
      expect((error as { status?: number }).status).toBe(403);
    }
  });

  it('allows ordinary accounts', () => {
    expect(() => assertNotProtected('ffffffff-ffff-4fff-8fff-ffffffffffff')).not.toThrow();
  });
});
