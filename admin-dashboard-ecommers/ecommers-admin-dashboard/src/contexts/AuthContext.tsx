import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { apiGet, isApiConfigured } from '../lib/apiClient'
import { decodeClaims, readAuthMethods, type Session, type User } from '../lib/authSession'
import {
  restoreAdminSession,
  sendAdminLoginOtp,
  signOutAdmin,
  syncAdminSession,
  verifyAdminPassword,
} from '../lib/authService'
import type { Database } from '../types/database'
import { connectRealtime, disconnectRealtime } from '../lib/realtime'

type Profile = Database['public']['Tables']['profiles']['Row']

type AuthValue = {
  session: Session | null
  user: User | null
  profile: Profile | null
  isAdmin: boolean
  loading: boolean
  configured: boolean
  error: string | null
  displayName: string | null
  /** Email whose password was verified, available before a session is issued. */
  passwordEmail: string | null
  /** Single source of truth for administrator sign-in progress. */
  passwordVerified: boolean
  emailOtpVerified: boolean
  aal2: boolean
  isAdminFullySignedIn: boolean
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  syncSession: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)

type PasswordProgress = { email: string; verifiedAt: number }
type MfaStatus = { isAdmin: boolean; aal: string; factorId: string | null; mfaEnabled: boolean }
const PASSWORD_PROGRESS_KEY = 'jtbazar:admin-password-progress'

function readPasswordProgress(): PasswordProgress | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(PASSWORD_PROGRESS_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as PasswordProgress
    if (!parsed || typeof parsed.email !== 'string' || typeof parsed.verifiedAt !== 'number') return null
    return parsed
  } catch {
    return null
  }
}

function savePasswordProgress(email: string): PasswordProgress {
  const next: PasswordProgress = { email: email.trim().toLowerCase(), verifiedAt: Date.now() }
  try {
    window.sessionStorage.setItem(PASSWORD_PROGRESS_KEY, JSON.stringify(next))
  } catch {
    // Session storage can be unavailable in private browsing; in-memory state still works.
  }
  return next
}

function clearPasswordProgress() {
  try {
    window.sessionStorage.removeItem(PASSWORD_PROGRESS_KEY)
  } catch {
    // Ignore storage failures; clearing in-memory state is still handled by the caller.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [mfaStatus, setMfaStatus] = useState<MfaStatus | null>(null)
  const [mfaChecked, setMfaChecked] = useState(false)
  const [sessionReady, setSessionReady] = useState(false)
  const [profileLoading, setProfileLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [passwordProgress, setPasswordProgress] = useState<PasswordProgress | null>(() => readPasswordProgress())

  useEffect(() => {
    let active = true
    void restoreAdminSession()
      .then((next) => {
        if (!active) return
        setSession(next)
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Session could not be loaded.')
      })
      .finally(() => {
        if (active) setSessionReady(true)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    if (!sessionReady) return () => { active = false }
    if (!session?.user) {
      setProfile(null)
      setIsAdmin(false)
      setMfaStatus(null)
      setMfaChecked(false)
      setProfileLoading(false)
      return () => { active = false }
    }
    setProfileLoading(true)
    void Promise.all([
      apiGet<{ profile: Partial<Profile> }>('/account/profile').catch(() => ({ profile: {} as Partial<Profile> })),
      // The server re-reads the session row for role and assurance, so JWT
      // claims are never authoritative for administrator access.
      apiGet<MfaStatus>('/auth/mfa/status').catch(() => null),
    ]).then(([profileResult, statusResult]) => {
      if (!active) return
      setProfile({
        id: profileResult.profile.id ?? session.user.id,
        full_name: profileResult.profile.full_name ?? session.user.fullName ?? null,
        phone: profileResult.profile.phone ?? session.user.phone ?? null,
        avatar_url: profileResult.profile.avatar_url ?? session.user.avatarUrl ?? null,
        created_at: profileResult.profile.created_at ?? session.user.createdAt ?? null,
        updated_at: profileResult.profile.updated_at ?? null,
      } as Profile)
      setIsAdmin(statusResult?.isAdmin === true)
      setMfaStatus(statusResult)
      setError(null)
    }).catch((cause: unknown) => {
      if (active) {
        setError(cause instanceof Error ? cause.message : 'Account details could not be loaded.')
        setIsAdmin(false)
      }
    }).finally(() => {
      if (active) {
        setMfaChecked(true)
        setProfileLoading(false)
      }
    })
    return () => { active = false }
  }, [sessionReady, session?.user?.id, session?.access_token])

  const authMethods = useMemo(() => readAuthMethods(session?.access_token), [session?.access_token])
  const claims = useMemo(() => decodeClaims(session?.access_token ?? ''), [session?.access_token])
  const passwordEmail = passwordProgress?.email ?? null
  const aal2 = Boolean(session && mfaStatus?.aal === 'aal2')
  const emailOtpVerified = authMethods.includes('otp') || aal2
  // Password verification happens before a session exists. Keep browser-scoped proof and
  // bind it to the same email/token generation before the email-code step. Once a session
  // exists, the server-issued OTP token itself proves the password step completed.
  const passwordProgressMatches = Boolean(
    passwordProgress &&
    (session?.user?.email?.trim().toLowerCase() || passwordProgress.email) &&
    (session?.user?.email?.trim().toLowerCase() || passwordProgress.email) === passwordProgress.email &&
    (() => {
      if (!session) return true
      const issuedAt = claims.iat
      return typeof issuedAt !== 'number' || passwordProgress.verifiedAt <= issuedAt * 1000 + 60_000
    })(),
  )
  const passwordVerified = authMethods.includes('password') || emailOtpVerified || passwordProgressMatches
  const securityLoading = Boolean(sessionReady && !profileLoading && session?.user && isAdmin && !mfaChecked)
  const loading = !sessionReady || profileLoading || securityLoading
  const mfaReady = mfaStatus?.mfaEnabled === true
  const isAdminFullySignedIn = Boolean(
    session?.user &&
    isAdmin &&
    passwordVerified &&
    emailOtpVerified &&
    aal2 &&
    mfaReady,
  )

  useEffect(() => {
    if (session?.access_token && isAdminFullySignedIn) connectRealtime()
    else disconnectRealtime()
    return () => disconnectRealtime()
  }, [session?.access_token, isAdminFullySignedIn])

  const value = useMemo<AuthValue>(() => ({
    session,
    user: session?.user ?? null,
    profile,
    isAdmin,
    loading,
    configured: isApiConfigured,
    error,
    displayName: profile?.full_name ?? session?.user?.fullName ?? session?.user?.email?.split('@')[0] ?? null,
    passwordEmail,
    passwordVerified,
    emailOtpVerified,
    aal2,
    isAdminFullySignedIn,
    signIn: async (email, password) => {
      clearPasswordProgress()
      setPasswordProgress(null)
      const cleanEmail = email.trim().toLowerCase()
      await verifyAdminPassword(cleanEmail, password)
      await sendAdminLoginOtp(cleanEmail)
      setPasswordProgress(savePasswordProgress(cleanEmail))
    },
    signOut: async () => {
      clearPasswordProgress()
      setPasswordProgress(null)
      setSession(null)
      setProfile(null)
      setIsAdmin(false)
      setMfaStatus(null)
      setMfaChecked(false)
      await signOutAdmin()
    },
    syncSession: async () => {
      const next = session ? await syncAdminSession() : await restoreAdminSession()
      setSession(next)
      setSessionReady(true)
    },
  }), [session, profile, isAdmin, loading, error, passwordEmail, passwordVerified, emailOtpVerified, aal2, passwordProgress, mfaStatus, mfaReady])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}
