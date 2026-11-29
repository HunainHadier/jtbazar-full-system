import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { LoaderCircle, ShieldCheck } from 'lucide-react'
import { apiGet, apiPost } from '../../lib/apiClient'
import { applyVendorSession } from '../../lib/authService'
import { useVendorAuth } from '../../context/VendorAuthContext'
import { Button } from '../ui'

type GateMode = 'checking' | 'challenge' | 'error' | 'complete'

type BackendSessionTokens = {
  accessToken: string
  refreshToken: string
  expiresInSeconds: number
  refreshExpiresInSeconds: number
  aal: 'aal1' | 'aal2'
  mfaVerified: boolean
}

/**
 * Vendor Center MFA gate. Seller data requires AAL2 whenever a verified TOTP
 * factor exists; login and email OTP are untouched.
 */
export function VendorMfaGate({ children }: { children: ReactNode }) {
  const { session, signOut } = useVendorAuth()
  const [mode, setMode] = useState<GateMode>('checking')
  const [challengeToken, setChallengeToken] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    if (!session?.user) {
      setMode('complete')
      return () => { active = false }
    }

    const prepare = async () => {
      setMode('checking')
      setError('')
      const status = await apiGet<{
        isAdmin: boolean
        aal: 'aal1' | 'aal2'
        factorId: string | null
        mfaEnabled: boolean
      }>('/auth/mfa/status')

      if (status.aal === 'aal2') {
        if (active) setMode('complete')
        return
      }

      if (!status.mfaEnabled || !status.factorId) {
        if (active) {
          if (status.isAdmin) {
            setError('Administrator accounts require an authenticator app. Set one up on the JTBazar website, then sign in again.')
            setMode('error')
          } else {
            setMode('complete')
          }
        }
        return
      }

      const challenge = await apiPost<{ challengeToken: string; expiresInSeconds: number }>('/auth/mfa/challenge')
      if (!challenge.challengeToken) throw new Error('JTBazar authenticator verification is required.')
      if (active) {
        setChallengeToken(challenge.challengeToken)
        setCode('')
        setMode('challenge')
      }
    }

    void prepare().catch((cause: unknown) => {
      if (!active) return
      setError(cause instanceof Error ? cause.message : 'Second-factor verification could not be started.')
      setMode('error')
    })

    return () => { active = false }
  }, [session?.user?.id, attempt])

  const verify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!challengeToken || !/^\d{6}$/.test(code)) {
      setError('Enter the 6-digit code from your authenticator app.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const tokens = await apiPost<BackendSessionTokens>('/auth/mfa/verify', {
        challengeToken,
        code,
      })
      if (tokens.aal !== 'aal2' || !tokens.mfaVerified) {
        throw new Error('Second-factor verification was not confirmed. Please try again.')
      }
      await applyVendorSession(tokens)
      setCode('')
      setChallengeToken('')
      setMode('complete')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The verification code was not accepted.')
    } finally {
      setBusy(false)
    }
  }

  if (mode === 'checking') {
    return (
      <main className="grid min-h-screen place-items-center bg-cream-50 px-4 text-sm text-muted">
        <span className="flex items-center gap-2"><LoaderCircle size={16} className="animate-spin" />Checking your authenticator verification…</span>
      </main>
    )
  }

  if (mode === 'complete') return <>{children}</>

  return (
    <main className="grid min-h-screen place-items-center bg-cream-50 px-4 py-12">
      <section className="w-full max-w-md rounded-2xl border border-line bg-white p-7 shadow-soft">
        <span className="grid h-11 w-11 place-items-center rounded-xl bg-forest text-cream-50"><ShieldCheck size={20} /></span>
        <p className="mt-5 text-[9px] font-bold uppercase tracking-[0.18em] text-clay-700">Vendor Center security</p>
        <h1 className="mt-2 font-display text-2xl font-semibold text-forest">Verify it’s you</h1>
        <p className="mt-3 text-xs leading-6 text-muted">
          {mode === 'error'
            ? 'Your account security check could not be completed. Review the message below or sign out and try again.'
            : 'This account has an authenticator app enabled. Enter the current 6-digit code to continue to your shop.'}
        </p>
        {mode === 'error' ? (
          <Button variant="primary" className="mt-5 w-full" onClick={() => setAttempt((value) => value + 1)}>Retry security check</Button>
        ) : (
          <form className="mt-5 grid gap-3" onSubmit={(event) => void verify(event)}>
            <label className="text-[10px] font-semibold text-muted">
              6-digit authenticator code
              <input
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="mt-1 h-12 w-full rounded-xl border border-line bg-white px-4 text-center text-xl font-semibold tracking-[0.35em] text-ink outline-none focus:border-sage-600"
                required
              />
            </label>
            {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-[10px] text-red-700">{error}</p> : null}
            <Button type="submit" variant="primary" disabled={busy || code.length !== 6} className="w-full">
              {busy ? <LoaderCircle size={14} className="animate-spin" /> : <ShieldCheck size={14} />}Verify and continue
            </Button>
          </form>
        )}
        {mode === 'error' && error ? <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-[10px] text-red-700">{error}</p> : null}
        <Button variant="ghost" className="mt-3 w-full" onClick={() => void signOut()}>Sign out</Button>
        <p className="mt-4 text-[9px] leading-relaxed text-muted">Email OTP remains required for sign-in. This extra check protects seller data when an authenticator app is enabled.</p>
      </section>
    </main>
  )
}
