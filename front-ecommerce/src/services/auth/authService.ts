import { API_BASE_URL, ApiRequestError, apiGet, apiPost, clearSession, getStoredSession, refreshSession, storeSession, type SessionTokens } from '../../lib/apiClient'
import { applyTokens, getSession, makeUser, onAuthStateChange, restoreSession, setUser, signOutLocal, type AuthSession, type AuthUser } from '../../lib/authSession'
import { isStrongPassword, PASSWORD_POLICY_MESSAGE } from '../../utils/passwordPolicy'
import { sendCommerceEmail } from '../account/commerceEmailService'

export const OTP_LENGTH = 6

type AuthError = { message: string; code?: string; status?: number }

function toAuthError(cause: unknown): AuthError {
  if (cause instanceof ApiRequestError) return { message: cause.message, code: cause.code, status: cause.status }
  if (cause instanceof Error) return { message: cause.message }
  return { message: 'The authentication request could not be completed. Please try again.' }
}

function errorResult<T extends object>(data: T): T & { error: null } {
  return { ...data, error: null }
}

function failResult(error: AuthError) {
  return { error, data: { user: null, session: null }, session: null, user: null }
}

function sessionUser(user: AuthUser) {
  return user
}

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

async function loadCurrentUser(userId: string): Promise<AuthUser> {
  const response = await apiGet<{ user: BackendUser }>('/auth/me')
  if (response.user.id !== userId) throw new ApiRequestError(401, 'USER_MISMATCH', 'The signed-in account has changed.')
  return makeUser(response.user)
}

export async function restoreStoredSession(): Promise<AuthSession | null> {
  return restoreSession(loadCurrentUser)
}

export function subscribeToAuth(listener: Parameters<typeof onAuthStateChange>[0]) {
  return onAuthStateChange(listener)
}

export async function verifyPassword(email: string, password: string) {
  try {
    await apiPost('/auth/password/verify', { email, password }, { auth: false })
    return errorResult({ verified: true })
  } catch (cause) {
    return { error: toAuthError(cause), verified: false }
  }
}

export async function sendLoginOtp(email: string) {
  try {
    await apiPost('/auth/otp/send', { email, purpose: 'login' }, { auth: false })
    return errorResult({ sent: true })
  } catch (cause) {
    return { error: toAuthError(cause), sent: false }
  }
}

export async function verifyLoginOtp(email: string, token: string) {
  let tokensStored = false
  try {
    const response = await apiPost<SessionTokens & { challengeToken?: string; mfaRequired: boolean }>('/auth/otp/verify-email', { email, token, purpose: 'login' }, { auth: false })
    // Persist tokens in the API client first: MfaGate calls authenticated
    // endpoints immediately after this function resolves. Keeping the React
    // session and the Bearer-token store in sync avoids a token-less first
    // /auth/mfa/status request.
    storeSession(response)
    tokensStored = true
    const user = await loadCurrentUserFromToken(response.accessToken)
    const session = applyTokens(response, user)
    // When MFA is required the backend issues an aal1 session. MfaGate performs
    // the step-up challenge before protected screens are rendered.
    return errorResult({ data: { user, session }, session, user })
  } catch (cause) {
    if (tokensStored) clearSession()
    return { ...failResult(toAuthError(cause)), data: { user: null, session: null } }
  }
}

export async function verifySignupOtp(email: string, token: string) {
  try {
    await apiPost('/auth/otp/verify-email', { email, token, purpose: 'signup' }, { auth: false })
    return errorResult({ data: { user: null, session: null }, session: null, user: null })
  } catch (cause) {
    return { ...failResult(toAuthError(cause)), data: { user: null, session: null } }
  }
}

export interface PasswordResetIntent {
  passwordResetRequired: true
  resetToken: string
  expiresInSeconds: number
  mfaRequired: boolean
  mfaMethods: Array<'totp' | 'recovery_code'>
}

/** Recovery verification authorizes a reset; it never creates a session. */
export async function verifyRecoveryOtp(email: string, token: string) {
  try {
    const response = await apiPost<PasswordResetIntent>('/auth/otp/verify-email', { email, token, purpose: 'recovery' }, { auth: false })
    if (response.passwordResetRequired !== true || !response.resetToken) {
      throw new ApiRequestError(400, 'INVALID_RESET_TOKEN', 'The password reset authorization could not be created.')
    }
    return errorResult({ data: { intent: response }, intent: response, user: null, session: null })
  } catch (cause) {
    return { error: toAuthError(cause), data: { intent: null }, intent: null, user: null, session: null }
  }
}

export async function resetPassword(input: { resetToken: string; password: string; totpCode?: string; recoveryCode?: string }) {
  try {
    if (!isStrongPassword(input.password)) throw new Error(PASSWORD_POLICY_MESSAGE)
    await apiPost('/auth/password/reset', input, { auth: false })
    return errorResult({ updated: true })
  } catch (cause) {
    return { error: toAuthError(cause), updated: false }
  }
}

async function loadCurrentUserFromToken(accessToken: string): Promise<AuthUser> {
  const response = await apiGet<{ user: BackendUser }>('/auth/me', {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  return makeUser(response.user)
}

/** Legacy link-based verification is not used by the central backend. */
export async function verifySignupTokenHash(_tokenHash: string) {
  return { error: { message: 'Use the six-digit code from your email instead.', code: 'LEGACY_LINK_UNSUPPORTED' } as AuthError, data: { user: null, session: null } }
}

export async function verifyRecoveryTokenHash(_tokenHash: string) {
  return { error: { message: 'Use the six-digit code from your email instead.', code: 'LEGACY_LINK_UNSUPPORTED' } as AuthError, data: { user: null, session: null } }
}

export function isGoogleBlockedForUser(user: AuthUser): boolean {
  const identities = user.identities ?? []
  return identities.some((identity) => identity.provider === 'email') && identities.some((identity) => identity.provider === 'google')
}

export const authService = {
  async getAccountAuthMethod(email: string) {
    try {
      const response = await apiPost<{ method: string }>('/auth/auth-method', { email: email.trim().toLowerCase() }, { auth: false })
      return errorResult({ data: response.method })
    } catch (cause) {
      return { error: toAuthError(cause), data: 'none' }
    }
  },

  async signInWithPassword(email: string, password: string) {
    try {
      const response = await apiPost<{ challengeToken: string; expiresInSeconds: number; maskedEmail: string }>('/auth/login/password', { email, password }, { auth: false })
      return errorResult({ data: { ...response, user: null, session: null }, session: null, user: null })
    } catch (cause) {
      return { ...failResult(toAuthError(cause)), data: null }
    }
  },

  async signUp(email: string, password: string, fullName: string) {
    if (!isStrongPassword(password)) throw new Error(PASSWORD_POLICY_MESSAGE)
    try {
      await apiPost('/auth/register', { email, password, fullName }, { auth: false })
      // The central backend always requires an email OTP before a session exists.
      return errorResult({ data: { user: { identities: [] }, session: null } })
    } catch (cause) {
      return { error: toAuthError(cause), data: { user: null, session: null } }
    }
  },

  async resendSignupConfirmation(email: string) {
    try {
      await apiPost('/auth/otp/send', { email, purpose: 'signup' }, { auth: false })
      return errorResult({ sent: true })
    } catch (cause) {
      return { error: toAuthError(cause), sent: false }
    }
  },

  async exchangeCodeForSession(_code: string) {
    return { error: { message: 'Use the six-digit code from your email instead.', code: 'LEGACY_LINK_UNSUPPORTED' } as AuthError, data: { session: null, user: null } }
  },

  async setSession(accessToken: string, refreshToken: string, tokens?: SessionTokens) {
    try {
      storeSession({
        accessToken,
        refreshToken,
        expiresInSeconds: tokens?.expiresInSeconds ?? 900,
        refreshExpiresInSeconds: tokens?.refreshExpiresInSeconds ?? 604800,
        aal: tokens?.aal ?? 'aal2',
        mfaVerified: tokens?.mfaVerified ?? false,
      })
      const user = await loadCurrentUserFromToken(accessToken)
      const session = applyTokens(getStoredSession() as never, user)
      return errorResult({ data: { session, user }, session, user })
    } catch (cause) {
      clearSession()
      return { ...failResult(toAuthError(cause)), data: { session: null, user: null } }
    }
  },

  /** Exchange the short-lived HttpOnly bridge cookie set by the backend callback. */
  async completeGoogleCallback() {
    try {
      const bridge = await apiPost<SessionTokens & { mfaRequired: boolean; challengeToken: string | null }>('/auth/google/consume', undefined, {
        auth: false,
        credentials: 'include',
        retry: false,
      })
      const response = await this.setSession(bridge.accessToken, bridge.refreshToken, bridge)
      return {
        ...response,
        mfaRequired: bridge.mfaRequired,
        challengeToken: bridge.challengeToken,
      }
    } catch (cause) {
      return { ...failResult(toAuthError(cause)), data: { session: null, user: null }, mfaRequired: false, challengeToken: null }
    }
  },

  async getCurrentUser() {
    const session = getSession()
    if (!session) return { data: { user: null }, error: { message: 'No active session.', code: 'NO_SESSION' } as AuthError }
    try {
      const user = await loadCurrentUser(session.user.id)
      setUser(user)
      return errorResult({ data: { user } })
    } catch (cause) {
      return { data: { user: null }, error: toAuthError(cause) }
    }
  },

  verifyPassword,
  sendLoginOtp,
  verifyLoginOtp,
  verifySignupOtp,
  verifyRecoveryOtp,
  resetPassword,

  async sendPasswordRecovery(email: string) {
    try {
      const response = await apiPost<{
        sent?: boolean
        challengeCreated?: boolean
        maskedEmail?: string | null
        expiresInSeconds?: number
      }>('/auth/recovery/request', { email }, { auth: false })
      // The OTP screen is only permitted when the backend confirms that a
      // password-reset challenge was actually generated and queued.
      if (response.challengeCreated !== true) {
        throw new ApiRequestError(
          200,
          'PASSWORD_RECOVERY_NOT_ISSUED',
          'If an eligible account uses that email, a six-digit password reset code has been sent.',
        )
      }
      return errorResult({
        sent: true,
        challengeCreated: true,
        maskedEmail: response.maskedEmail ?? null,
        expiresInSeconds: response.expiresInSeconds ?? 0,
      })
    } catch (cause) {
      return { error: toAuthError(cause), sent: false, challengeCreated: false }
    }
  },

  async updatePassword(password: string, currentPassword: string) {
    if (!isStrongPassword(password)) throw new Error(PASSWORD_POLICY_MESSAGE)
    try {
      await apiPost('/auth/password/update', { currentPassword, password })
      void sendCommerceEmail({ event: 'security_password_changed', platform: 'website', event_id: crypto.randomUUID() })
      return errorResult({ updated: true })
    } catch (cause) {
      return { error: toAuthError(cause), updated: false }
    }
  },

  signInWithGoogle(redirectPath = '/account') {
    const callback = new URL('/auth/callback', window.location.origin)
    callback.searchParams.set('next', redirectPath)
    callback.searchParams.set('provider', 'google')
    window.location.assign(`${API_BASE_URL}/auth/google/start?redirect=${encodeURIComponent(callback.toString())}`)
    return Promise.resolve(errorResult({ started: true }))
  },

  isGoogleBlockedForUser,

  async getOwnProfile() {
    try {
      const response = await apiGet<{ profile: { id: string; full_name: string | null; phone: string | null; avatar_url: string | null; created_at: string; updated_at: string } }>('/account/profile')
      return errorResult({ data: response.profile })
    } catch (cause) {
      return { data: null, error: toAuthError(cause) }
    }
  },

  async updateOwnProfile(input: { fullName?: string; phone?: string; avatarUrl?: string | null }) {
    const response = await apiPost<{ profile: { id: string; full_name: string | null; phone: string | null; avatar_url: string | null; created_at: string; updated_at: string } }>('/account/profile', input)
    return response.profile
  },

  async isCurrentUserAdmin() {
    const session = getSession()
    if (!session) return errorResult({ data: false })
    return errorResult({ data: session.user.roles.includes('ADMIN') })
  },

  async signOut() {
    const stored = getStoredSession()
    if (stored.refreshToken) {
      try { await apiPost('/auth/logout', { refreshToken: stored.refreshToken }, { auth: false }) } catch { /* local sign-out still succeeds */ }
    }
    signOutLocal()
    return errorResult({ signedOut: true })
  },

  async signOutLocal() {
    signOutLocal()
    return errorResult({ signedOut: true })
  },

  refreshSession,
}

export { getSession, setUser, applyTokens, makeUser, sessionUser }
