import { API_BASE_URL, apiGet, apiPost, clearSession, getStoredSession, storeSession, type SessionTokens } from './apiClient'
import { applyTokens, getSession, makeUser, restoreSession, signOutLocal, type AuthSession, type AuthUser } from './authSession'

type BackendUser = {
  id: string
  email: string
  fullName: string | null
  phone: string | null
  avatarUrl: string | null
  roles: string[]
  mfaEnabled: boolean
  status: string
  createdAt: string
  authMethods?: string[]
}

async function loadUser(userId: string): Promise<AuthUser> {
  const response = await apiGet<{ user: BackendUser }>('/auth/me')
  if (response.user.id !== userId) throw new Error('The signed-in account has changed.')
  return makeUser(response.user)
}

export async function restoreVendorSession(): Promise<AuthSession | null> {
  return restoreSession(loadUser)
}

export async function applyVendorSession(tokens: SessionTokens): Promise<AuthSession> {
  storeSession(tokens)
  const user = await loadUserFromToken(tokens.accessToken)
  return applyTokens(tokens, user)
}

async function loadUserFromToken(accessToken: string): Promise<AuthUser> {
  const response = await apiGet<{ user: BackendUser }>('/auth/me', {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  return makeUser(response.user)
}

export interface GoogleBridgeResult {
  session: AuthSession
  mfaRequired: boolean
  challengeToken: string | null
}

export async function completeGoogleCallback(): Promise<GoogleBridgeResult> {
  const tokens = await apiPost<SessionTokens & { mfaRequired: boolean; challengeToken: string | null }>(
    '/auth/google/consume',
    undefined,
    { auth: false, retry: false },
  )
  const session = await applyVendorSession(tokens)
  return {
    session,
    mfaRequired: tokens.mfaRequired === true,
    challengeToken: tokens.challengeToken ?? null,
  }
}

export async function signOutVendor(): Promise<void> {
  const stored = getStoredSession()
  if (stored.refreshToken) {
    try {
      await apiPost('/auth/logout', { refreshToken: stored.refreshToken }, { auth: false })
    } catch {
      // Local sign-out still succeeds when the server cannot be reached.
    }
  }
  clearSession()
  signOutLocal()
}

export function startVendorGoogleRedirect(redirectPath = '/auth/callback'): void {
  const callback = new URL(redirectPath, window.location.origin).toString()
  window.location.assign(`${API_BASE_URL}/auth/google/start?redirect=${encodeURIComponent(callback)}`)
}

export function getVendorSession(): AuthSession | null {
  return getSession()
}
