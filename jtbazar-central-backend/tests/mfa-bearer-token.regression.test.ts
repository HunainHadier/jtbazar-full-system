import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Regression coverage for the customer storefront MFA bearer-token bug.
 * The frontend apps have no test runner, so the real frontend modules are
 * exercised here with a stubbed fetch to verify the exact failing sequence:
 * password -> email OTP -> /auth/mfa/status with a Bearer header.
 * Paths are dynamic so backend tsc does not pull frontend DOM sources in.
 */

interface FrontendSessionTokens {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  refreshExpiresInSeconds: number;
  aal: 'aal1' | 'aal2';
  mfaVerified: boolean;
}

interface ApiClientModule {
  clearSession: () => void;
  storeSession: (tokens: FrontendSessionTokens) => void;
  getStoredSession: () => { accessToken: string | null; refreshToken: string | null };
  apiGet: <T>(path: string) => Promise<T>;
  refreshSession: () => Promise<FrontendSessionTokens>;
}

interface AuthSessionModule {
  makeUser: (input: Record<string, unknown>) => { id: string };
  applyTokens: (tokens: FrontendSessionTokens, user: { id: string }) => { access_token: string };
  getSession: () => { access_token: string } | null;
  onAuthStateChange: (listener: (event: string) => void) => { data: { subscription: { unsubscribe: () => void } } };
}

interface AuthServiceModule {
  verifyLoginOtp: (email: string, token: string) => Promise<{ error: unknown }>;
}

interface FetchCall {
  url: string;
  headers: Record<string, string>;
}

const calls: FetchCall[] = [];
let statusRequests = 0;

const apiClientPath = '@frontend-api-client';
const authSessionPath = '@frontend-auth-session';
const authServicePath = '@frontend-auth-service';

async function loadApiClient(): Promise<ApiClientModule> {
  return import(/* @vite-ignore */ apiClientPath) as Promise<ApiClientModule>;
}

async function loadAuthSession(): Promise<AuthSessionModule> {
  return import(/* @vite-ignore */ authSessionPath) as Promise<AuthSessionModule>;
}

function fakeJwt(aal: 'aal1' | 'aal2'): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({
    userId: 'user-1',
    roles: ['CUSTOMER'],
    aal,
    mfaVerified: false,
    exp: Math.floor(Date.now() / 1000) + 900,
  })).toString('base64url');
  return `${header}.${payload}.signature`;
}

function jsonResponse(payload: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(payload),
  };
}

const otpTokens: FrontendSessionTokens = {
  accessToken: fakeJwt('aal1'),
  refreshToken: 'refresh-1',
  expiresInSeconds: 900,
  refreshExpiresInSeconds: 604800,
  aal: 'aal1',
  mfaVerified: false,
};

const refreshedTokens: FrontendSessionTokens = { ...otpTokens, accessToken: fakeJwt('aal2'), aal: 'aal2' };

const backendUser = {
  id: 'user-1',
  email: 'buyer@example.com',
  fullName: 'Buyer',
  phone: null,
  avatarUrl: null,
  roles: ['CUSTOMER'],
  mfaEnabled: true,
  status: 'ACTIVE',
  createdAt: new Date().toISOString(),
};

beforeEach(() => {
  calls.length = 0;
  statusRequests = 0;
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, key) => { headers[key] = value; });
    calls.push({ url, headers });

    if (url.endsWith('/auth/otp/verify-email')) return jsonResponse({ ...otpTokens, mfaRequired: true });
    if (url.endsWith('/auth/me')) return jsonResponse({ user: backendUser });
    if (url.endsWith('/auth/mfa/status')) {
      statusRequests += 1;
      if (!headers.authorization) {
        return jsonResponse({ error: { code: 'UNAUTHENTICATED', message: 'A bearer access token is required.' } }, 401);
      }
      return jsonResponse({ isAdmin: false, aal: 'aal1', factorId: 'factor-1', mfaEnabled: true });
    }
    if (url.endsWith('/auth/refresh')) return jsonResponse(refreshedTokens);
    return jsonResponse({});
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('customer MFA bearer-token regression', () => {
  it('attaches the OTP-login access token to the first MFA status request', async () => {
    const apiClient = await loadApiClient();
    const authService = await import(/* @vite-ignore */ authServicePath) as AuthServiceModule;

    apiClient.clearSession();
    const result = await authService.verifyLoginOtp('buyer@example.com', '123456');

    expect(result.error).toBeNull();
    expect(apiClient.getStoredSession().accessToken).toBe(otpTokens.accessToken);

    const status = await apiClient.apiGet<{ mfaEnabled: boolean }>('/auth/mfa/status');
    expect(status.mfaEnabled).toBe(true);
    expect(statusRequests).toBe(1);

    const statusCall = calls.find((call) => call.url.endsWith('/auth/mfa/status'));
    expect(statusCall?.headers.authorization).toBe(`Bearer ${otpTokens.accessToken}`);
    expect(statusCall?.headers.authorization).not.toBe('Bearer undefined');
  });

  it('keeps React session tokens in the API client store', async () => {
    const apiClient = await loadApiClient();
    const authSession = await loadAuthSession();

    apiClient.clearSession();
    const user = authSession.makeUser(backendUser);
    authSession.applyTokens(otpTokens, user);

    expect(apiClient.getStoredSession().accessToken).toBe(otpTokens.accessToken);
    expect(authSession.getSession()?.access_token).toBe(otpTokens.accessToken);
  });

  it('mirrors refreshed tokens into the React session', async () => {
    const apiClient = await loadApiClient();
    const authSession = await loadAuthSession();

    apiClient.storeSession(otpTokens);
    authSession.applyTokens(otpTokens, authSession.makeUser(backendUser));
    const events: string[] = [];
    const subscription = authSession.onAuthStateChange((event) => { events.push(event); });

    const refreshed = await apiClient.refreshSession();

    expect(refreshed.accessToken).toBe(refreshedTokens.accessToken);
    expect(authSession.getSession()?.access_token).toBe(refreshedTokens.accessToken);
    expect(events).toContain('TOKEN_REFRESHED');
    subscription.data.subscription.unsubscribe();
  });

  it('surfaces UNAUTHENTICATED when no Bearer token is available', async () => {
    const apiClient = await loadApiClient();

    apiClient.clearSession();
    await expect(apiClient.apiGet('/auth/mfa/status')).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHENTICATED',
      message: 'A bearer access token is required.',
    });
    expect(calls.find((call) => call.url.endsWith('/auth/mfa/status'))?.headers.authorization).toBeUndefined();
  });
});
