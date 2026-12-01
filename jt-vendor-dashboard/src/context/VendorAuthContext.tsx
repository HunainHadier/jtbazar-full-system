import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { apiGet, isApiConfigured } from '../lib/apiClient'
import { restoreVendorSession, signOutVendor } from '../lib/authService'
import { getSession, onAuthStateChange, type AuthSession, type AuthUser } from '../lib/authSession'
import { connectRealtime, disconnectRealtime } from '../lib/realtime'

export interface VendorAuthValue {
  user: AuthUser | null
  session: AuthSession | null
  seller: Record<string, any> | null
  suspensionReason: string | null
  suspensionUnverified: boolean
  loading: boolean
  configured: boolean
  refreshSeller: () => Promise<void>
  setSellerProfile: (profile: Record<string, any>) => void
  signOut: () => Promise<void>
}

const VendorAuthContext = createContext<VendorAuthValue | null>(null)

export function VendorAuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(getSession())
  const [seller, setSeller] = useState<Record<string, any> | null>(null)
  const [suspensionReason, setSuspensionReason] = useState<string | null>(null)
  const [suspensionUnverified, setSuspensionUnverified] = useState(false)
  const [loading, setLoading] = useState(isApiConfigured)

  const clearSeller = useCallback(() => {
    setSeller(null)
    setSuspensionReason(null)
    setSuspensionUnverified(false)
  }, [])

  /** Load seller and suspension state together from the shared vendor identity endpoint. */
  const refreshSeller = useCallback(async () => {
    if (!getSession()) {
      clearSeller()
      return
    }
    try {
      const me = await apiGet<{
        seller: Record<string, any> | null
        suspension_reason: string | null
        suspension_unverified: boolean
      }>('/vendor/me')
      setSeller(me.seller ?? null)
      setSuspensionReason(me.suspension_reason ?? null)
      setSuspensionUnverified(me.suspension_unverified === true)
    } catch {
      clearSeller()
      setSuspensionUnverified(true)
    }
  }, [clearSeller])

  useEffect(() => {
    let active = true
    let loadedUserId: string | null = null

    const syncSeller = async (nextSession: AuthSession | null, force = false) => {
      if (!active) return
      const nextUserId = nextSession?.user.id ?? null
      setSession(nextSession)
      if (!nextUserId || !nextSession) {
        loadedUserId = null
        clearSeller()
        setLoading(false)
        return
      }
      if (!force && loadedUserId === nextUserId) {
        setLoading(false)
        return
      }
      loadedUserId = nextUserId
      setLoading(true)
      try {
        await refreshSeller()
      } finally {
        if (active) setLoading(false)
      }
    }

    const { data: { subscription } } = onAuthStateChange((event, nextSession) => {
      if (!active) return
      if (event === 'SIGNED_OUT') {
        void syncSeller(null)
        return
      }
      if (event === 'SIGNED_IN' || event === 'USER_UPDATED') void syncSeller(nextSession)
    })

    void (async () => {
      const restored = await restoreVendorSession()
      if (!active) return
      await syncSeller(restored)
    })()

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [clearSeller, refreshSeller])

  const refreshSellerForCurrentUser = useCallback(async () => {
    if (!getSession()) {
      clearSeller()
      return
    }
    await refreshSeller()
  }, [refreshSeller, clearSeller])

  const lastFocusRefresh = useRef(0)
  const focusRefreshing = useRef(false)
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible' || focusRefreshing.current) return
      const now = Date.now()
      if (now - lastFocusRefresh.current < 60_000) return
      lastFocusRefresh.current = now
      focusRefreshing.current = true
      void refreshSellerForCurrentUser().catch(() => undefined).finally(() => { focusRefreshing.current = false })
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [refreshSellerForCurrentUser])

  useEffect(() => {
    if (session?.access_token) connectRealtime()
    else disconnectRealtime()
    return () => disconnectRealtime()
  }, [session?.access_token])

  const setSellerProfile = useCallback((profile: Record<string, any>) => {
    setSeller(profile)
  }, [])

  const signOut = useCallback(async () => {
    await signOutVendor()
  }, [])

  const value = useMemo<VendorAuthValue>(() => ({
    user: session?.user ?? null,
    session,
    seller,
    suspensionReason,
    suspensionUnverified,
    loading,
    configured: isApiConfigured,
    refreshSeller: refreshSellerForCurrentUser,
    setSellerProfile,
    signOut,
  }), [session, seller, suspensionReason, suspensionUnverified, loading, refreshSellerForCurrentUser, setSellerProfile, signOut])

  return <VendorAuthContext.Provider value={value}>{children}</VendorAuthContext.Provider>
}

export function useVendorAuth() {
  const value = useContext(VendorAuthContext)
  if (!value) throw new Error('useVendorAuth must be used inside VendorAuthProvider')
  return value
}
