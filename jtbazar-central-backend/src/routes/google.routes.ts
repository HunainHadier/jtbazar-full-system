import { ChallengeKind } from '@prisma/client';
import { Router, type Request } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { ApiError } from '../middleware/errorHandler';
import { validate } from '../middleware/validate';
import { constantTimeEqual, opaqueToken, sha256Hex } from '../modules/auth/crypto';
import { startGoogleLogin } from '../modules/auth/service';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

const STATE_COOKIE = 'jtbazar_google_state';
const BRIDGE_COOKIE = 'jtbazar_google_bridge';
const STATE_ISSUER = 'jtbazar-google-oauth';
const BRIDGE_ISSUER = 'jtbazar-google-bridge';
const BRIDGE_AUDIENCE = 'jtbazar-clients';
const STATE_MAX_AGE_MS = 10 * 60_000;
const BRIDGE_MAX_AGE_MS = 60_000;

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: env.NODE_ENV === 'production',
    path: '/api/v1/auth/google',
    maxAge,
  };
}

function clearCookieOptions() {
  const { maxAge: _maxAge, ...options } = cookieOptions(0);
  return options;
}

function readCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() === name) {
      try {
        return decodeURIComponent(part.slice(separator + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

const startSchema = z.object({
  query: z.object({ redirect: z.string().min(1).max(1000) }),
});

const callbackSchema = z.object({
  query: z.object({
    code: z.string().min(1).max(512),
    state: z.string().min(20).max(2048),
  }),
});

/** Only exact, plain browser origins from the configured allowlist are accepted. */
function allowedRedirect(raw: string): string {
  const invalid = () => new ApiError(400, 'INVALID_REDIRECT', 'The sign-in redirect is not allowed.');
  // Encoded slashes are legitimate inside callback query strings (e.g. next=%2Faccount).
  // Host-spoofing attempts that use one (e.g. http://localhost:3000%2F@evil.example)
  // are still rejected by the credential and origin checks below.
  if (!raw || raw !== raw.trim() || /[\s\\]|%5c|%0a|%0d|%00/i.test(raw)) throw invalid();

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw invalid();
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw invalid();
  if (url.username || url.password) throw invalid();

  const allowed = env.CORS_ALLOWED_ORIGINS.split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      try {
        return new URL(entry).origin;
      } catch {
        return '';
      }
    })
    .filter(Boolean);
  if (env.NODE_ENV === 'development') {
    allowed.push(
      'http://localhost:3000',
      'http://localhost:3002',
      'http://localhost:5173',
      'http://localhost:5174',
      'http://localhost:5175',
    );
  }
  if (!allowed.includes(url.origin)) throw invalid();
  return url.toString();
}

function callbackUrl(req: Request): string {
  return `${req.protocol}://${req.get('host')}/api/v1/auth/google/callback`;
}

router.get(
  '/start',
  validate(startSchema),
  asyncHandler(async (req, res) => {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      throw new ApiError(503, 'GOOGLE_SIGNIN_DISABLED', 'Google sign-in is not configured.');
    }
    const { redirect } = (req.parsed as z.infer<typeof startSchema>).query;
    const state = jwt.sign(
      { redirect: allowedRedirect(redirect) },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '10m', issuer: STATE_ISSUER, audience: BRIDGE_AUDIENCE },
    );
    // The state value itself lives in an HttpOnly cookie. A callback without
    // the matching browser cookie (or with a different state) is rejected.
    res.cookie(STATE_COOKIE, state, cookieOptions(STATE_MAX_AGE_MS));

    const params = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: callbackUrl(req),
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
      access_type: 'online',
    });
    res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
  }),
);

async function exchangeGoogleCode(code: string, redirectUri: string): Promise<string> {
  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }).toString(),
  });
  if (!tokenResponse.ok) {
    throw new ApiError(401, 'GOOGLE_TOKEN_EXCHANGE_FAILED', 'Google sign-in could not be completed. Please try again.');
  }
  const tokenPayload = (await tokenResponse.json()) as { id_token?: string };
  if (!tokenPayload.id_token) {
    throw new ApiError(401, 'GOOGLE_TOKEN_MISSING', 'Google did not return a verified identity.');
  }
  return tokenPayload.id_token;
}

router.get(
  '/callback',
  validate(callbackSchema),
  asyncHandler(async (req, res) => {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      throw new ApiError(503, 'GOOGLE_SIGNIN_DISABLED', 'Google sign-in is not configured.');
    }
    const { code, state } = (req.parsed as z.infer<typeof callbackSchema>).query;
    const stateCookie = readCookie(req.headers.cookie, STATE_COOKIE);
    if (!stateCookie || !constantTimeEqual(stateCookie, state)) {
      throw new ApiError(400, 'INVALID_OAUTH_STATE', 'The Google sign-in request expired or was started in another browser. Please try again.');
    }

    let redirect: string;
    try {
      const verified = jwt.verify(state, env.JWT_ACCESS_SECRET, {
        issuer: STATE_ISSUER,
        audience: BRIDGE_AUDIENCE,
      });
      if (typeof verified === 'string' || typeof verified.redirect !== 'string') {
        throw new Error('Invalid state');
      }
      redirect = allowedRedirect(verified.redirect);
    } catch {
      throw new ApiError(400, 'INVALID_OAUTH_STATE', 'The Google sign-in request is invalid or expired. Please try again.');
    }
    res.clearCookie(STATE_COOKIE, clearCookieOptions());

    try {
      const idToken = await exchangeGoogleCode(code, callbackUrl(req));
      const session = await startGoogleLogin(idToken, {
        ip: req.ip,
        device: Array.isArray(req.headers['user-agent']) ? req.headers['user-agent'][0] : req.headers['user-agent'],
      });

      // The handoff is recorded server-side so the bridge can be consumed once.
      // Replaying a copied cookie cannot issue a second session.
      const nonce = opaqueToken(24);
      await prisma.authChallenge.create({
        data: {
          userId: session.userId,
          kind: ChallengeKind.GOOGLE_BRIDGE,
          tokenHash: sha256Hex(nonce),
          expiresAt: new Date(Date.now() + BRIDGE_MAX_AGE_MS),
        },
      });

      const bridge = jwt.sign(
        {
          nonce,
          accessToken: session.accessToken,
          refreshToken: session.refreshToken,
          expiresInSeconds: session.expiresInSeconds,
          refreshExpiresInSeconds: session.refreshExpiresInSeconds,
          aal: session.aal,
          mfaVerified: session.mfaVerified,
          mfaRequired: session.mfaRequired,
          challengeToken: session.challengeToken ?? null,
        },
        env.JWT_ACCESS_SECRET,
        { expiresIn: '60s', issuer: BRIDGE_ISSUER, audience: BRIDGE_AUDIENCE },
      );
      res.cookie(BRIDGE_COOKIE, bridge, cookieOptions(BRIDGE_MAX_AGE_MS));
      res.redirect(redirect);
    } catch (error) {
      // Rejections are shown by the web app as friendly messages, never as a
      // blank callback page or a token in the URL.
      const target = new URL(redirect);
      target.searchParams.set('auth_error', error instanceof ApiError ? error.code : 'GOOGLE_SIGNIN_FAILED');
      res.redirect(target.toString());
    }
  }),
);

router.post('/consume', asyncHandler(async (req, res) => {
  const raw = readCookie(req.headers.cookie, BRIDGE_COOKIE);
  if (!raw) {
    throw new ApiError(401, 'GOOGLE_SESSION_EXPIRED', 'The Google sign-in session expired. Please try again.');
  }

  let payload: jwt.JwtPayload;
  try {
    const verified = jwt.verify(raw, env.JWT_ACCESS_SECRET, {
      issuer: BRIDGE_ISSUER,
      audience: BRIDGE_AUDIENCE,
    });
    if (typeof verified === 'string') throw new Error('Invalid bridge payload');
    payload = verified;
  } catch {
    throw new ApiError(401, 'GOOGLE_SESSION_INVALID', 'The Google sign-in session is invalid. Please try again.');
  }

  const nonce = typeof payload.nonce === 'string' ? payload.nonce : '';
  const accessToken = typeof payload.accessToken === 'string' ? payload.accessToken : '';
  const refreshToken = typeof payload.refreshToken === 'string' ? payload.refreshToken : '';
  if (!nonce || !accessToken || !refreshToken) {
    throw new ApiError(401, 'GOOGLE_SESSION_INVALID', 'The Google sign-in session is invalid. Please try again.');
  }

  const challenge = await prisma.authChallenge.findUnique({
    where: { tokenHash: sha256Hex(nonce) },
  });
  if (
    !challenge ||
    challenge.kind !== ChallengeKind.GOOGLE_BRIDGE ||
    challenge.consumedAt ||
    challenge.expiresAt.getTime() <= Date.now()
  ) {
    throw new ApiError(401, 'GOOGLE_SESSION_INVALID', 'The Google sign-in session was already used or has expired. Please try again.');
  }
  const consumed = await prisma.authChallenge.updateMany({
    where: { id: challenge.id, consumedAt: null, expiresAt: { gt: new Date() } },
    data: { consumedAt: new Date() },
  });
  if (consumed.count !== 1) {
    throw new ApiError(401, 'GOOGLE_SESSION_INVALID', 'The Google sign-in session was already used. Please try again.');
  }

  res.clearCookie(BRIDGE_COOKIE, clearCookieOptions());
  res.json({
    accessToken,
    refreshToken,
    expiresInSeconds: Number(payload.expiresInSeconds) || 900,
    refreshExpiresInSeconds: Number(payload.refreshExpiresInSeconds) || 604800,
    aal: payload.aal === 'aal2' ? 'aal2' : 'aal1',
    mfaVerified: payload.mfaVerified === true,
    mfaRequired: payload.mfaRequired === true,
    challengeToken: typeof payload.challengeToken === 'string' ? payload.challengeToken : null,
  });
}));

export default router;
