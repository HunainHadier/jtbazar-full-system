import { clearSession, getStoredSession, onStoredTokensChanged, storeSession, type SessionTokens } from './apiClient'

/**
 * Backend-backed session types shaped like the previous Supabase session so that
 * existing screens keep working without changing their UI or route behaviour.
 */
export interface AuthUser {
  id: string
  email: string
  fullName?: string | null
  phone?: string | null
  avatarUrl?: string | null
  roles: string[]
  mfaEnabled: boolean
  status: string
  createdAt?: string
  user_metadata: Record<string, unknown>
  app_metadata: Record<string, unknown>
  identities: Array<{ provider?: string; created_at?: string | null }>
  email_confirmed_at: string | null
  last_sign_in_at: string | null
}

export interface AuthSession {
  access_token: string
  refresh_token: string
  expires_in: number
  expires_at: number
  token_type: 'bearer'
  user: AuthUser
}

type Listener = (event: 'SIGNED_IN' | 'SIGNED_OUT' | 'TOKEN_REFRESHED' | 'USER_UPDATED', session: AuthSession | null) => void

let currentSession: AuthSession | null = null
const listeners = new Set<Listener>()

function decodeClaims(token: string): { userId?: string; roles?: string[]; aal?: string; mfaVerified?: boolean; exp?: number } {
  try {
    const segment = token.split('.')[1]
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(segment.length / 4) * 4, '=')
    return JSON.parse(atob(normalized)) as { userId?: string; roles?: string[]; aal?: string; mfaVerified?: boolean; exp?: number }
  } catch {
    return {}
  }
}

export function makeUser(input: {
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
}): AuthUser {
  const roles = input.roles ?? ['CUSTOMER']
  const providers = input.authMethods?.length ? input.authMethods : ['email']
  return {
    id: input.id,
    email: input.email,
    fullName: input.fullName ?? null,
    phone: input.phone ?? null,
    avatarUrl: input.avatarUrl ?? null,
    roles,
    mfaEnabled: input.mfaEnabled ?? false,
    status: input.status ?? 'ACTIVE',
    createdAt: input.createdAt,
    user_metadata: {
      ...(input.fullName ? { full_name: input.fullName, name: input.fullName } : {}),
      ...(input.avatarUrl ? { avatar_url: input.avatarUrl, picture: input.avatarUrl } : {}),
    },
    app_metadata: { providers },
    identities: providers.map((provider) => ({ provider, created_at: input.createdAt ?? null })),
    email_confirmed_at: input.createdAt ?? new Date().toISOString(),
    last_sign_in_at: new Date().toISOString(),
  }
}

export function applyTokens(tokens: SessionTokens, user: AuthUser): AuthSession {
  // applyTokens is the single place that publishes a verified session to both
  // React state and the API client. No caller can publish a session whose
  // Bearer token is missing from the HTTP client's store.
  storeSession(tokens)
  const claims = decodeClaims(tokens.accessToken)
  const session: AuthSession = {
    access_token: tokens.accessToken,
    refresh_token: tokens.refreshToken,
    expires_in: tokens.expiresInSeconds,
    expires_at: claims.exp ?? Math.floor(Date.now() / 1000) + tokens.expiresInSeconds,
    token_type: 'bearer',
    user: {
      ...user,
      roles: claims.roles?.length ? claims.roles : user.roles,
      mfaEnabled: claims.mfaVerified === true || user.mfaEnabled,
    },
  }
  currentSession = session
  notify('SIGNED_IN')
  return session
}

export function setUser(user: AuthUser): AuthSession | null {
  if (!currentSession) return null
  currentSession = { ...currentSession, user }
  notify('USER_UPDATED')
  return currentSession
}

export function getSession(): AuthSession | null {
  return currentSession
}

export function requireCurrentUser(): AuthUser {
  const user = currentSession?.user
  if (!user) throw new Error('Please sign in to continue.')
  return user
}

export function requireUserId(): string {
  return requireCurrentUser().id
}

export function signOutLocal(): void {
  clearSession()
  currentSession = null
  notify('SIGNED_OUT')
}

export function onAuthStateChange(listener: Listener): { data: { subscription: { unsubscribe: () => void } } } {
  listeners.add(listener)
  return { data: { subscription: { unsubscribe: () => listeners.delete(listener) } } }
}

function notify(event: 'SIGNED_IN' | 'SIGNED_OUT' | 'TOKEN_REFRESHED' | 'USER_UPDATED') {
  for (const listener of listeners) listener(event, currentSession)
}

// The API client refreshes tokens before protected requests. Mirror the new
// tokens into the React session so outbound calls and session state never
// diverge (Web Push registration and sign-out use session.access_token).
onStoredTokensChanged((tokens) => {
  if (!currentSession) return
  const claims = decodeClaims(tokens.accessToken)
  currentSession = {
    ...currentSession,
    access_token: tokens.accessToken,
    refresh_token: tokens.refreshToken,
    expires_in: tokens.expiresInSeconds,
    expires_at: claims.exp ?? Math.floor(Date.now() / 1000) + tokens.expiresInSeconds,
    user: {
      ...currentSession.user,
      roles: claims.roles?.length ? claims.roles : currentSession.user.roles,
    },
  }
  notify('TOKEN_REFRESHED')
})

/** Restore a persisted session and validate its user with the backend. */
export async function restoreSession(loadUser: (userId: string) => Promise<AuthUser>): Promise<AuthSession | null> {
  const stored = getStoredSession()
  if (!stored.accessToken || !stored.refreshToken) return null
  const claims = decodeClaims(stored.accessToken)
  if (!claims.userId) {
    signOutLocal()
    return null
  }
  try {
    const user = await loadUser(claims.userId)
    currentSession = {
      access_token: stored.accessToken,
      refresh_token: stored.refreshToken,
      expires_in: Math.max(0, (claims.exp ?? 0) - Math.floor(Date.now() / 1000)),
      expires_at: claims.exp ?? 0,
      token_type: 'bearer',
      user: { ...user, roles: claims.roles?.length ? claims.roles : user.roles },
    }
    notify('SIGNED_IN')
    return currentSession
  } catch {
    signOutLocal()
    return null
  }
}
