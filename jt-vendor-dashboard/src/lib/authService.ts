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

export async function applyVendorSession(tokens: SessionTokens, signal?: AbortSignal): Promise<AuthSession> {
  storeSession(tokens)
  const user = await loadUserFromToken(tokens.accessToken, signal)
  return applyTokens(tokens, user)
}

async function loadUserFromToken(accessToken: string, signal?: AbortSignal): Promise<AuthUser> {
  const response = await apiGet<{ user: BackendUser }>('/auth/me', {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  })
  return makeUser(response.user)
}

export interface GoogleBridgeResult {
  session: AuthSession
  mfaRequired: boolean
  challengeToken: string | null
}

export async function completeGoogleCallback(): Promise<GoogleBridgeResult> {
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 20_000)
  try {
    const tokens = await apiPost<SessionTokens & { mfaRequired: boolean; challengeToken: string | null }>(
      '/auth/google/consume',
      undefined,
      { auth: false, retry: false, signal: controller.signal },
    )
    const session = await applyVendorSession(tokens, controller.signal)
    return {
      session,
      mfaRequired: tokens.mfaRequired === true,
      challengeToken: tokens.challengeToken ?? null,
    }
  } catch (cause) {
    if (controller.signal.aborted) {
      clearSession()
      signOutLocal()
      throw new Error('Google sign-in timed out while connecting to JTBazar. Please try again.')
    }
    throw cause
  } finally {
    window.clearTimeout(timeout)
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
