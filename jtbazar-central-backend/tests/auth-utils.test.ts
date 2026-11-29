import { describe, expect, it } from 'vitest';
import {
  constantTimeEqual,
  decryptSecret,
  encryptSecret,
  hashOtp,
  numericCode,
  sha256Hex,
} from '../src/modules/auth/crypto';
import { buildOtpAuthUri, generateTotpSecret, totpAt, verifyTotp } from '../src/modules/auth/totp';
import { signAccessToken, verifyAccessToken } from '../src/modules/auth/tokens';

describe('Auth security primitives', () => {
  it('hashes tokens and OTPs irreversibly and compares in constant time', () => {
    expect(sha256Hex('token')).toMatch(/^[a-f0-9]{64}$/);
    expect(sha256Hex('token')).toBe(sha256Hex('token'));
    expect(hashOtp('LOGIN_OTP', '123456')).toBe(hashOtp('LOGIN_OTP', '123456'));
    expect(hashOtp('LOGIN_OTP', '123456')).not.toBe(hashOtp('MFA', '123456'));
    expect(constantTimeEqual('abc', 'abc')).toBe(true);
    expect(constantTimeEqual('abc', 'abd')).toBe(false);
  });

  it('encrypts secrets with authenticated encryption and a fresh IV', () => {
    const first = encryptSecret('JBSWY3DPEHPK3PXP');
    const second = encryptSecret('JBSWY3DPEHPK3PXP');

    expect(first).not.toBe(second);
    expect(first).toMatch(/^v1\./);
    expect(decryptSecret(first)).toBe('JBSWY3DPEHPK3PXP');
    expect(() => decryptSecret('v1.bad.payload')).toThrow();
  });

  it('generates six-digit numeric OTPs', () => {
    const code = numericCode();
    expect(code).toMatch(/^\d{6}$/);
  });

  it('matches RFC 6238 TOTP vectors and tolerates one step of drift', () => {
    const rfcSecret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    expect(totpAt(rfcSecret, 1)).toBe('287082');
    expect(verifyTotp(rfcSecret, '287082', 1, 59_000)).toBe(true);
    expect(verifyTotp(rfcSecret, '000000', 1, 59_000)).toBe(false);
  });

  it('builds an otpauth URI for authenticator setup', () => {
    const secret = generateTotpSecret();
    const uri = buildOtpAuthUri(secret, 'buyer@example.com');
    expect(uri).toContain('otpauth://totp/');
    expect(uri).toContain(secret);
    expect(uri).toContain('JTBazar');
  });

  it('signs and verifies access-token claims', () => {
    const claims = {
      userId: '11111111-1111-4111-8111-111111111111',
      sessionId: 'session-1',
      roles: ['CUSTOMER'],
      aal: 'aal2' as const,
      mfaVerified: false,
    };
    const verified = verifyAccessToken(signAccessToken(claims));
    expect(verified).toEqual(claims);
  });
});
