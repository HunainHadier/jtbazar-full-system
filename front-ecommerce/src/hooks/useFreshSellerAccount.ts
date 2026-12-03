import { useCallback, useEffect, useRef, useState } from 'react'
import { getMyAccountSuspensionReason } from '../services/account/notificationService'
import { clearOwnSellerProfileCache, getOwnSellerProfile, type SellerProfile } from '../services/marketplace/vendorService'

type AuthUser = { id: string; banned_until?: string | null }

/**
 * Seller profile and suspension state are refreshed when the tab becomes visible
 * again. Location changes made in the vendor dashboard must not stay stale behind
 * the in-memory profile cache. This is focus-driven, never polling.
 */
export function useFreshSellerAccount(user: AuthUser | null) {
  const [profile, setProfile] = useState<SellerProfile | null>(null)
  const [suspensionReason, setSuspensionReason] = useState<string | null>(null)
  const [profileError, setProfileError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null)
  const loadedUserRef = useRef<string | null>(null)
  const inFlight = useRef(false)
  const lastFocusRefresh = useRef(0)

  const load = useCallback(async (fresh: boolean) => {
    if (!user) {
      setProfile(null)
      setSuspensionReason(null)
      setProfileError(false)
      setLoading(false)
      setLoadedUserId(null)
      loadedUserRef.current = null
      return
    }
    if (inFlight.current) return
    inFlight.current = true
    // Keep an already-rendered application form mounted during focus refreshes.
    // Opening the native file picker fires focus/visibility events; replacing
    // the page with a loading screen here discarded the applicant's form and files.
    if (loadedUserRef.current !== user.id) setLoading(true)
    setProfileError(false)
    if (fresh) clearOwnSellerProfileCache()
    try {
      const [profileResult, suspensionResult] = await Promise.allSettled([
        getOwnSellerProfile(user.id),
        getMyAccountSuspensionReason(user),
      ])
      setProfile(profileResult.status === 'fulfilled' ? profileResult.value : null)
      setProfileError(profileResult.status === 'rejected')
      setSuspensionReason(suspensionResult.status === 'fulfilled' ? suspensionResult.value : null)
    } finally {
      inFlight.current = false
      setLoading(false)
      setLoadedUserId(user.id)
      loadedUserRef.current = user.id
    }
  }, [user?.id, user?.banned_until])

  useEffect(() => {
    setLoading(true)
    void load(true)
  }, [load])

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible' || inFlight.current) return
      const now = Date.now()
      if (now - lastFocusRefresh.current < 3000) return
      lastFocusRefresh.current = now
      void load(true)
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [load])

  return { profile, suspensionReason, loading: loading || loadedUserId !== (user?.id ?? null), profileError, refresh: () => load(true) }
}
