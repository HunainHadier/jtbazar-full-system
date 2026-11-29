import {
  apiGet,
  apiPost,
  clearSession,
  getStoredSession,
  refreshSession,
  storeSession,
  type SessionTokens,
} from './apiClient'
import {
  applyTokens,
  decodeClaims,
  getSession,
  makeUser,
  restoreSession,
  setUser,
  signOutLocal,
  type AuthSession,
  type AuthUser,
} from './authSession'

type BackendUser = {
  id: string
  email: string
  fullName?: string | null
  phone?: string | null
  avatarUrl?: string | null
  roles?: string[]
  mfaEnabled?: boolean
  status?: string
  createdAt?: string
  authMethods?: string[]
}

type LoginResult = SessionTokens & {
  mfaRequired?: boolean
  challengeToken?: string
  maskedEmail?: string
}

function toCamel(value: string): string {
  return value.replace(/_([a-z])/g, (_match, letter: string) => letter.toUpperCase())
}

function normalizeUser(value: BackendUser): AuthUser {
  const row = Object.fromEntries(Object.entries(value).map(([key, item]) => [toCamel(key), item])) as BackendUser
  return makeUser({
    id: row.id,
    email: row.email,
    fullName: row.fullName ?? null,
    phone: row.phone ?? null,
    avatarUrl: row.avatarUrl ?? null,
    roles: row.roles,
    mfaEnabled: row.mfaEnabled,
    status: row.status,
    createdAt: row.createdAt,
    authMethods: row.authMethods,
  })
}

async function loadUser(userId: string): Promise<AuthUser> {
  const response = await apiGet<{ user: BackendUser }>('/auth/me')
  if (response.user.id !== userId) throw new Error('The signed-in account has changed.')
  return normalizeUser(response.user)
}

export async function restoreAdminSession(): Promise<AuthSession | null> {
  return restoreSession(loadUser)
}

export async function applyAdminSession(tokens: SessionTokens): Promise<AuthSession> {
  storeSession(tokens)
  const response = await apiGet<{ user: BackendUser }>('/auth/me', {
    headers: { Authorization: `Bearer ${tokens.accessToken}` },
    retry: false,
  })
  return applyTokens(tokens, normalizeUser(response.user))
}

export async function syncAdminSession(): Promise<AuthSession | null> {
  const session = getSession()
  if (!session) return restoreAdminSession()
  const response = await apiGet<{ user: BackendUser }>('/auth/me')
  const next = setUser(normalizeUser(response.user))
  const stored = getStoredSession()
  if (!next || !stored.accessToken || !stored.refreshToken) return next
  const claims = decodeClaims(stored.accessToken)
  return setUser({
    ...next.user,
    ...(claims.roles?.length ? { roles: claims.roles } : {}),
    mfaEnabled: claims.mfaVerified === true || next.user.mfaEnabled,
  })
}

export async function refreshAdminSession(): Promise<AuthSession | null> {
  await refreshSession()
  const stored = getStoredSession()
  if (!stored.accessToken || !stored.refreshToken) return null
  const response = await apiGet<{ user: BackendUser }>('/auth/me')
  return applyTokens({
    accessToken: stored.accessToken,
    refreshToken: stored.refreshToken,
    expiresInSeconds: Math.max(0, (decodeClaims(stored.accessToken).exp ?? 0) - Math.floor(Date.now() / 1000)),
    refreshExpiresInSeconds: 0,
    aal: decodeClaims(stored.accessToken).aal === 'aal2' ? 'aal2' : 'aal1',
    mfaVerified: decodeClaims(stored.accessToken).mfaVerified === true,
  }, normalizeUser(response.user))
}

export function getAdminSession(): AuthSession | null {
  return getSession()
}

export async function signOutAdmin(): Promise<void> {
  const stored = getStoredSession()
  if (stored.refreshToken) {
    try {
      await apiPost('/auth/logout', { refreshToken: stored.refreshToken }, { auth: false, retry: false })
    } catch {
      // Local sign-out still succeeds when the server cannot be reached.
    }
  }
  clearSession()
  signOutLocal()
}

export async function verifyAdminPassword(email: string, password: string): Promise<{ valid: true }> {
  return apiPost('/auth/password/verify', { email, password }, { auth: false, retry: false })
}

export async function sendAdminLoginOtp(email: string): Promise<{ sent: true; maskedEmail: string }> {
  return apiPost('/auth/otp/send', { email, purpose: 'login' }, { auth: false, retry: false })
}

export async function verifyAdminLoginOtp(email: string, code: string): Promise<{
  session: AuthSession
  mfaRequired: boolean
  challengeToken: string | null
}> {
  const result = await apiPost<LoginResult>(
    '/auth/otp/verify-email',
    { email, token: code, purpose: 'login' },
    { auth: false, retry: false },
  )
  const session = await applyAdminSession(result)
  return { session, mfaRequired: result.mfaRequired === true, challengeToken: result.challengeToken ?? null }
}

export async function createAdminMfaChallenge(): Promise<{ challengeToken: string; expiresInSeconds: number }> {
  return apiPost('/auth/mfa/challenge')
}

export async function verifyAdminMfa(challengeToken: string, code: string): Promise<AuthSession> {
  const tokens = await apiPost<SessionTokens>('/auth/mfa/verify', { challengeToken, code }, { auth: false, retry: false })
  return applyAdminSession(tokens)
}

export async function getAdminMfaStatus(): Promise<{ isAdmin: boolean; aal: string; factorId: string | null; mfaEnabled: boolean }> {
  return apiGet('/auth/mfa/status')
}

export async function setupAdminMfa(): Promise<{ otpauthUri: string; secret: string }> {
  return apiPost('/auth/mfa/setup')
}

export async function enableAdminMfa(code: string): Promise<SessionTokens & { enabled: true; recoveryCodes: string[] }> {
  const tokens = await apiPost<SessionTokens & { enabled: true; recoveryCodes: string[] }>(
    '/auth/mfa/enable',
    { code },
    { retry: false },
  )
  await applyAdminSession(tokens)
  return tokens
}

export async function requestAdminPasswordRecovery(email: string): Promise<{ sent: true; maskedEmail: string }> {
  return apiPost('/auth/recovery/request', { email }, { auth: false, retry: false })
}

export interface PasswordResetIntent {
  passwordResetRequired: true
  resetToken: string
  expiresInSeconds: number
  mfaRequired: boolean
  mfaMethods: Array<'totp' | 'recovery_code'>
}

/** Recovery verification authorizes a reset; it never creates a session. */
export async function verifyAdminRecoveryOtp(email: string, code: string): Promise<PasswordResetIntent> {
  return apiPost<PasswordResetIntent>(
    '/auth/otp/verify-email',
    { email, token: code, purpose: 'recovery' },
    { auth: false, retry: false },
  )
}

export async function resetAdminPassword(input: {
  resetToken: string
  password: string
  totpCode?: string
  recoveryCode?: string
}): Promise<void> {
  await apiPost('/auth/password/reset', input, { auth: false, retry: false })
}

export async function updateAdminPassword(password: string, currentPassword: string): Promise<void> {
  await apiPost('/auth/password/update', { currentPassword, password }, { retry: false })
}
