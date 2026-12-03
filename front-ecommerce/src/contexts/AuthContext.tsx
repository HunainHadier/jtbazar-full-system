import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { authService, restoreStoredSession, subscribeToAuth } from '../services/auth/authService'
import type { AuthSession, AuthUser } from '../lib/authSession'
import type { Database } from '../types/database'
import { disableWebPush, enableWebPush } from '../services/notifications/webPush'
import { isSafeAvatarUrl } from '../utils/avatarUrl'
import { connectRealtime, disconnectRealtime } from '../lib/realtime'
import { getSignedFileUrl } from '../lib/upload'

type Profile = Database['public']['Tables']['profiles']['Row']

async function resolveUploadedAvatar(profile: Profile | null): Promise<Profile | null> {
  const avatarUrl = profile?.avatar_url
  if (!profile || !avatarUrl) return profile
  try {
    const marker = '/files/customer-avatars/'
    const pathname = new URL(avatarUrl, window.location.origin).pathname
    const markerIndex = pathname.indexOf(marker)
    if (markerIndex < 0) return profile
    const path = decodeURIComponent(pathname.slice(markerIndex + marker.length))
    const signedUrl = await getSignedFileUrl('customer-avatars', path)
    return signedUrl ? { ...profile, avatar_url: signedUrl } : profile
  } catch {
    return profile
  }
}

interface AuthValue {
  session: AuthSession | null
  user: AuthUser | null
  profile: Profile | null
  emailConfirmed: boolean
  isAdmin: boolean
  loading: boolean
  configured: boolean
  error: string | null
  avatarUrl: string | null
  displayName: string | null
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const accessTokenRef = useRef<string | null>(null)

  useEffect(() => {
    let active = true
    const subscription = subscribeToAuth((_event, nextSession) => {
      if (!active) return
      accessTokenRef.current = nextSession?.access_token ?? null
      setSession(nextSession)
      if (!nextSession?.user) {
        setProfile(null)
        setIsAdmin(false)
        setError(null)
      }
      setLoading(false)
    })

    void restoreStoredSession().finally(() => { if (active) setLoading(false) })
    return () => { active = false; subscription.data.subscription.unsubscribe() }
  }, [])

  useEffect(() => {
    if (session?.access_token) connectRealtime()
    else disconnectRealtime()
    return () => disconnectRealtime()
  }, [session?.access_token])

  useEffect(() => {
    const token = accessTokenRef.current
    if (!token || typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    void enableWebPush(token).catch((cause: unknown) => console.warn('JTBazar push token registration failed:', cause))
  }, [session?.user?.id])

  useEffect(() => {
    let active = true
    if (!session?.user) {
      setProfile(null)
      setIsAdmin(false)
      return () => { active = false }
    }

    setProfile(null)
    setIsAdmin(false)
    setError(null)

    void Promise.all([authService.getOwnProfile(), authService.isCurrentUserAdmin()])
      .then(async ([profileResult, adminResult]) => {
        if (!active) return
        if (profileResult.error) throw profileResult.error
        if (adminResult.error) throw adminResult.error
        let currentProfile = profileResult.data

        const metaAvatar = [session.user.user_metadata?.avatar_url, session.user.user_metadata?.picture].find(isSafeAvatarUrl)
        const metaName = session.user.user_metadata?.full_name as string | undefined
        if (metaAvatar && !isSafeAvatarUrl(currentProfile?.avatar_url)) {
          try {
            await authService.updateOwnProfile({
              avatarUrl: metaAvatar,
              ...(!currentProfile?.full_name && metaName ? { fullName: metaName } : {}),
            })
            if (currentProfile) {
              currentProfile = {
                ...currentProfile,
                avatar_url: metaAvatar,
                full_name: currentProfile.full_name || metaName || null,
              }
            }
          } catch {
            // non-critical: avatarUrl fallback handles it
          }
        }

        setProfile(await resolveUploadedAvatar(currentProfile))
        setIsAdmin(Boolean(adminResult.data))
        setError(null)
      })
      .catch((cause: unknown) => {
        if (!active) return
        setProfile(null)
        setIsAdmin(false)
        setError(cause instanceof Error ? cause.message : 'Account details could not be loaded.')
      })

    return () => { active = false }
  }, [session?.user?.id])

  const avatarCandidate = profile?.avatar_url ||
    (session?.user?.user_metadata?.avatar_url as string | undefined) ||
    (session?.user?.user_metadata?.picture as string | undefined)
  const avatarUrl = isSafeAvatarUrl(avatarCandidate) ? avatarCandidate.trim() : null

  const displayName = profile?.full_name ||
    (session?.user?.user_metadata?.full_name as string | undefined) ||
    (session?.user?.user_metadata?.name as string | undefined) ||
    (session?.user?.email ? session.user.email.split('@')[0] : null)

  const signOut = useCallback(async () => {
    const token = accessTokenRef.current
    if (token && typeof Notification !== 'undefined' && Notification.permission === 'granted') await disableWebPush(token)
    const { error: signOutError } = await authService.signOut()
    if (signOutError) throw signOutError
  }, [])

  const refreshProfile = useCallback(async () => {
    if (!session?.user) return
    const [profileResult, adminResult] = await Promise.all([authService.getOwnProfile(), authService.isCurrentUserAdmin()])
    if (profileResult.error) throw profileResult.error
    if (adminResult.error) throw adminResult.error
    setProfile(await resolveUploadedAvatar(profileResult.data))
    setIsAdmin(Boolean(adminResult.data))
    setError(null)
  }, [session?.user?.id])

  const value = useMemo<AuthValue>(() => ({
    session,
    user: session?.user ?? null,
    profile,
    emailConfirmed: true,
    isAdmin,
    loading,
    configured: true,
    error,
    avatarUrl,
    displayName,
    signOut,
    refreshProfile,
  }), [session, profile, isAdmin, loading, error, avatarUrl, displayName, signOut, refreshProfile])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
