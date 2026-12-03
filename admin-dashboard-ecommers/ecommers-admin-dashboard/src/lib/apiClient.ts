const DEFAULT_API_BASE_URL = 'http://localhost:4000/api/v1'
const ACCESS_TOKEN_KEY = 'jtbazar_admin_access_token'
const REFRESH_TOKEN_KEY = 'jtbazar_admin_refresh_token'

const configuredBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim()
export const API_BASE_URL = (configuredBaseUrl || DEFAULT_API_BASE_URL).replace(/\/$/, '')
export const API_ORIGIN = API_BASE_URL.replace(/\/api\/v1$/, '')
export const isApiConfigured = Boolean(API_BASE_URL)

export interface SessionTokens {
  accessToken: string
  refreshToken: string
  expiresInSeconds: number
  refreshExpiresInSeconds: number
  aal: 'aal1' | 'aal2'
  mfaVerified: boolean
}

export class ApiRequestError extends Error {
  readonly status: number
  readonly code: string
  readonly details: unknown
  readonly traceId?: string

  constructor(status: number, code: string, message: string, details: unknown = null, traceId?: string) {
    super(message)
    this.name = 'ApiRequestError'
    this.status = status
    this.code = code
    this.details = details
    this.traceId = traceId
  }
}

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function restoreLegacyAdminTokens(): { accessToken: string | null; refreshToken: string | null } {
  try {
    const accessToken = window.localStorage.getItem('jtbazar_access_token')
    const refreshToken = window.localStorage.getItem('jtbazar_refresh_token')
    if (!accessToken || !refreshToken) return { accessToken: null, refreshToken: null }
    const segment = accessToken.split('.')[1]
    if (!segment) return { accessToken: null, refreshToken: null }
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(segment.length / 4) * 4, '=')
    const claims = JSON.parse(atob(normalized)) as { roles?: unknown }
    if (!Array.isArray(claims.roles) || !claims.roles.includes('ADMIN')) return { accessToken: null, refreshToken: null }
    window.localStorage.setItem(ACCESS_TOKEN_KEY, accessToken)
    window.localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken)
    return { accessToken, refreshToken }
  } catch {
    return { accessToken: null, refreshToken: null }
  }
}

function safeSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Ignore storage failures; this tab can still work in memory.
  }
}

function safeRemove(key: string): void {
  try {
    window.localStorage.removeItem(key)
  } catch {
    // Ignore storage failures.
  }
}

const legacyAdminTokens = restoreLegacyAdminTokens()
let accessTokenMemory = safeGet(ACCESS_TOKEN_KEY) ?? legacyAdminTokens.accessToken
let refreshTokenMemory = safeGet(REFRESH_TOKEN_KEY) ?? legacyAdminTokens.refreshToken
let refreshInFlight: Promise<SessionTokens> | null = null
const accessTokenListeners = new Set<(accessToken: string | null) => void>()

export function onStoredAccessTokenChanged(listener: (accessToken: string | null) => void): () => void {
  accessTokenListeners.add(listener)
  return () => accessTokenListeners.delete(listener)
}

function notifyAccessTokenChanged(): void {
  for (const listener of accessTokenListeners) listener(accessTokenMemory)
}

export function getStoredSession(): { accessToken: string | null; refreshToken: string | null } {
  return { accessToken: accessTokenMemory, refreshToken: refreshTokenMemory }
}

export function storeSession(session: SessionTokens): void {
  accessTokenMemory = session.accessToken
  refreshTokenMemory = session.refreshToken
  safeSet(ACCESS_TOKEN_KEY, session.accessToken)
  safeSet(REFRESH_TOKEN_KEY, session.refreshToken)
  notifyAccessTokenChanged()
}

export function clearSession(): void {
  accessTokenMemory = null
  refreshTokenMemory = null
  safeRemove(ACCESS_TOKEN_KEY)
  safeRemove(REFRESH_TOKEN_KEY)
  notifyAccessTokenChanged()
}

const SESSION_END_CODES = new Set(['SESSION_REVOKED', 'ACCOUNT_NOT_ACTIVE', 'ACCOUNT_DELETED'])
const STEP_UP_CODES = new Set(['STEP_UP_REQUIRED', 'MFA_REQUIRED'])

function sessionEndMessage(code: string): string {
  if (code === 'ACCOUNT_DELETED') return 'This account is no longer available. Please contact support.'
  if (code === 'ACCOUNT_NOT_ACTIVE') return 'This account is not active. Please contact support.'
  return 'Your session ended. Please sign in again.'
}

/** Session loss and admin step-up are handled once for every protected request. */
function handleAdminResponse(path: string, status: number, code: string): void {
  if (SESSION_END_CODES.has(code)) {
    clearSession()
    if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
      const target = new URL('/login', window.location.origin)
      target.searchParams.set('auth_message', sessionEndMessage(code))
      window.location.replace(target.toString())
    }
    return
  }
  if (status === 403 && path.startsWith('/admin/') && STEP_UP_CODES.has(code)) {
    if (typeof window !== 'undefined' && window.location.pathname !== '/admin-mfa') {
      window.location.replace('/admin-mfa')
    }
  }
}

async function parseResponse(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined
  const text = await response.text()
  if (!text) return undefined
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

export async function refreshSession(): Promise<SessionTokens> {
  if (!refreshTokenMemory) throw new ApiRequestError(401, 'NO_REFRESH_TOKEN', 'No refresh token is stored.')

  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ refreshToken: refreshTokenMemory }),
      })
      const payload = await parseResponse(response)
      if (!response.ok) {
        const error = payload as { error?: { code?: string; message?: string; details?: unknown; traceId?: string } } | undefined
        const code = error?.error?.code ?? 'REFRESH_FAILED'
        if (SESSION_END_CODES.has(code)) handleAdminResponse('/auth/refresh', response.status, code)
        else clearSession()
        throw new ApiRequestError(
          response.status,
          code,
          error?.error?.message ?? 'Session refresh failed.',
          error?.error?.details ?? null,
          error?.error?.traceId,
        )
      }
      const session = payload as SessionTokens
      storeSession(session)
      return session
    })().finally(() => {
      refreshInFlight = null
    })
  }

  return refreshInFlight
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown
  auth?: boolean
  retry?: boolean
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { body, auth = true, retry = true, headers, ...rest } = options
  const requestHeaders = new Headers(headers)

  if (body !== undefined && !requestHeaders.has('Content-Type')) {
    requestHeaders.set('Content-Type', 'application/json')
  }
  if (auth && accessTokenMemory) {
    requestHeaders.set('Authorization', `Bearer ${accessTokenMemory}`)
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    credentials: 'include',
    headers: requestHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
  })

  const payload = await parseResponse(response)

  if (!response.ok) {
    const error = payload as { error?: { code?: string; message?: string; details?: unknown; traceId?: string } } | undefined
    const code = error?.error?.code ?? 'API_ERROR'

    handleAdminResponse(path, response.status, code)

    if (
      response.status === 401 &&
      retry &&
      auth &&
      refreshTokenMemory &&
      !path.startsWith('/auth/refresh') &&
      !path.startsWith('/auth/logout')
    ) {
      await refreshSession()
      return apiRequest<T>(path, { ...options, retry: false })
    }

    throw new ApiRequestError(
      response.status,
      code,
      error?.error?.message ?? 'The request could not be completed.',
      error?.error?.details ?? null,
      error?.error?.traceId,
    )
  }

  return payload as T
}

export const apiGet = <T>(path: string, options: ApiRequestOptions = {}) =>
  apiRequest<T>(path, { ...options, method: 'GET' })

export const apiPost = <T>(path: string, body?: unknown, options: ApiRequestOptions = {}) =>
  apiRequest<T>(path, { ...options, method: 'POST', body })

export const apiPatch = <T>(path: string, body?: unknown, options: ApiRequestOptions = {}) =>
  apiRequest<T>(path, { ...options, method: 'PATCH', body })

export const apiPut = <T>(path: string, body?: unknown, options: ApiRequestOptions = {}) =>
  apiRequest<T>(path, { ...options, method: 'PUT', body })

export const apiDelete = <T>(path: string, body?: unknown, options: ApiRequestOptions = {}) =>
  apiRequest<T>(path, { ...options, method: 'DELETE', body })
