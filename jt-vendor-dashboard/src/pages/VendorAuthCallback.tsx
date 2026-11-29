import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { completeVendorGoogleSignIn } from '../services/marketplaceApi'

function googleErrorMessage(code: string | null): string {
  switch (code) {
    case 'access_denied': return 'Google sign-in was cancelled.'
    case 'INVALID_GOOGLE_TOKEN': return 'Your Google email is not verified. Verify it with Google and try again.'
    case 'GOOGLE_ADMIN_NOT_ALLOWED': return 'Administrator accounts must sign in with their password and authenticator app.'
    case 'ACCOUNT_NOT_ACTIVE': return 'This account is not active. Please contact support.'
    case 'ACCOUNT_DELETED': return 'This account is no longer available. Please contact support.'
    case 'GOOGLE_ACCOUNT_MISMATCH': return 'This email is linked to another Google account. Sign in with that account instead.'
    case 'GOOGLE_SIGNIN_DISABLED': return 'Google sign-in is not configured. Please sign in with email and password.'
    case 'INVALID_OAUTH_STATE': return 'The Google sign-in request expired or was started in another browser. Please try again.'
    case 'INVALID_REDIRECT': return 'The sign-in redirect was not allowed. Please start sign-in from JTBazar.'
    case 'GOOGLE_TOKEN_EXCHANGE_FAILED':
    case 'GOOGLE_TOKEN_MISSING': return 'Google could not confirm your identity. Please try again.'
    case 'GOOGLE_SESSION_EXPIRED':
    case 'GOOGLE_SESSION_INVALID': return 'The Google sign-in session expired or was already used. Please try again.'
    case 'MFA_REQUIRED': return 'JTBazar authenticator verification is required. Continue to the verification step.'
    default: return 'Google sign-in could not be completed. Please use email and password instead.'
  }
}

export function VendorAuthCallbackPage() {
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const startedRef = useRef(false)

  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    // Capture any provider error before clearing the address bar; tokens are
    // delivered by a short-lived backend bridge cookie, never in the URL.
    const capturedSearch = window.location.search.replace(/^\?/, '')
    const capturedHash = window.location.hash.replace(/^#/, '')
    // Never leave an OAuth code, provider error or hash fragment in the address bar.
    const cleanUrl = new URL(window.location.href)
    cleanUrl.search = ''
    cleanUrl.hash = ''
    window.history.replaceState({}, document.title, cleanUrl.pathname)
    let active = true
    async function finish() {
      try {
        const query = new URLSearchParams(capturedSearch)
        const hash = new URLSearchParams(capturedHash)
        const providerError = query.get('error_description') || query.get('error') || hash.get('error_description') || hash.get('error')
        if (providerError) throw new Error(googleErrorMessage(providerError.replace(/\+/g, ' ')))
        const authError = query.get('auth_error')
        if (authError) throw new Error(googleErrorMessage(authError))
        const expectedEmailKey = 'jtbazar_vendor_google_expected_email'
        const expectedEmail = window.sessionStorage.getItem(expectedEmailKey) || ''
        window.sessionStorage.removeItem(expectedEmailKey)
        const result = await completeVendorGoogleSignIn(expectedEmail)
        if (active) navigate('/', { replace: true, state: { mfaRequired: result.mfaRequired } })
      } catch (cause) {
        window.sessionStorage.removeItem('jtbazar_vendor_google_expected_email')
        if (active) setError(cause instanceof Error ? cause.message : 'Google sign-in could not be completed.')
      }
    }
    void finish()
    return () => { active = false }
  }, [navigate])

  return <main className="min-h-screen bg-cream-50 px-4 py-12 text-ink"><section className="mx-auto max-w-md rounded-3xl border border-line bg-white p-7 shadow-soft"><h1 className="font-display text-2xl font-semibold text-forest">Completing secure sign-in</h1>{error ? <><p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p><button onClick={() => navigate('/vendor-login', { replace: true })} className="mt-5 h-11 w-full rounded-xl bg-forest px-4 text-sm font-semibold text-white">Back to Vendor Center login</button></> : <p className="mt-3 text-sm text-muted">Verifying your JTBazar account and authenticator status…</p>}</section></main>
}
