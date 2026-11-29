import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../../config/env';

export interface AccessTokenClaims {
  userId: string;
  sessionId: string;
  roles: string[];
  aal: 'aal1' | 'aal2';
  mfaVerified: boolean;
  amr?: Array<{ method: string }>;
}

const issuer = 'jtbazar-central-backend';
const audience = 'jtbazar-clients';

export function signAccessToken(claims: AccessTokenClaims): string {
  const options: SignOptions = {
    expiresIn: env.ACCESS_TOKEN_TTL as SignOptions['expiresIn'],
    issuer,
    audience,
  };
  // `sid` is the refresh-token family id. Assurance is re-read from the stored
  // family on every request, so the token itself is never authoritative.
  return jwt.sign({ ...claims, sid: claims.sessionId }, env.JWT_ACCESS_SECRET, options);
}

export function verifyAccessToken(token: string): AccessTokenClaims {
  const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { issuer, audience });
  if (typeof payload === 'string') throw new Error('Invalid access token');

  const claims: AccessTokenClaims = {
    userId: String(payload.userId),
    sessionId: String(payload.sid ?? payload.sessionId),
    roles: Array.isArray(payload.roles) ? payload.roles.map(String) : [],
    aal: payload.aal === 'aal2' ? 'aal2' : 'aal1',
    mfaVerified: payload.mfaVerified === true,
  };
  if (Array.isArray(payload.amr)) {
    claims.amr = payload.amr.flatMap((entry) =>
      entry && typeof entry === 'object' && typeof entry.method === 'string'
        ? [{ method: entry.method }]
        : [],
    );
  }
  return claims;
}
