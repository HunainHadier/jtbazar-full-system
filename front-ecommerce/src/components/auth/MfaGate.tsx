import { Fragment, useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { ApiRequestError, apiGet, apiPost, clearSession, getStoredSession, refreshSession, storeSession, type SessionTokens } from '../../lib/apiClient'
import { applyTokens, getSession } from '../../lib/authSession'

type GateMode = 'checking' | 'enroll' | 'challenge' | 'recovery' | 'error' | 'complete'

interface MfaStatus {
  isAdmin: boolean
  aal: 'aal1' | 'aal2'
  factorId: string | null
  mfaEnabled: boolean
}

export function MfaGate({ children }: { children: ReactNode }) {
  const { session, signOut } = useAuth()
  const [mode, setMode] = useState<GateMode>('checking')
  const [secret, setSecret] = useState('')
  const [code, setCode] = useState('')
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [isAdmin, setIsAdmin] = useState(false)
  const [needsReauth, setNeedsReauth] = useState(false)
  const [verifiedChildrenKey, setVerifiedChildrenKey] = useState(0)

  useEffect(() => {
    let active = true
    if (!session?.user) {
      setMode('complete')
      return () => { active = false }
    }

    const prepare = async () => {
      setMode('checking')
      setError('')
      setNeedsReauth(false)
      // A restored session can have an expired access token. Refresh once
      // before calling an authenticated endpoint; never bypass the MFA check.
      if (!getStoredSession().accessToken) {
        if (!getStoredSession().refreshToken) {
          throw new ApiRequestError(401, 'UNAUTHENTICATED', 'Your session has expired. Please sign in again.')
        }
        await refreshSession()
      }
      const loadStatus = () => apiGet<MfaStatus>('/auth/mfa/status')
      const status = await loadStatus().catch(async (cause: unknown) => {
        if (cause instanceof ApiRequestError && cause.status === 401 && getStoredSession().refreshToken) {
          await refreshSession()
          return loadStatus()
        }
        throw cause
      })
      if (!active) return
      setIsAdmin(status.isAdmin)
      if (status.aal === 'aal2' || (!status.isAdmin && !status.mfaEnabled)) {
        setMode('complete')
        return
      }
      if (status.mfaEnabled) {
        setSecret('')
        setCode('')
        setMode('challenge')
        return
      }
      const setup = await apiPost<{ otpauthUri: string; secret: string }>('/auth/mfa/setup')
      if (!active) return
      setSecret(setup.secret)
      setCode('')
      setMode('enroll')
    }

    void prepare().catch((cause: unknown) => {
      if (!active) return
      const authFailure = cause instanceof ApiRequestError && cause.status === 401
      if (authFailure) {
        // Missing/expired token: drop the unusable session and require a fresh
        // email OTP sign-in. Security requirements are unchanged.
        clearSession()
        setNeedsReauth(true)
        setError('Your session has expired. Please sign in again to verify your account.')
      } else {
        setError(cause instanceof Error ? cause.message : 'Security verification could not be initialized.')
      }
      setMode('error')
    })
    return () => { active = false }
  }, [session?.user?.id, session?.access_token, attempt])

  const verify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the 6-digit code from your authenticator app.')
      return
    }
    setBusy(true)
    setError('')
    try {
      if (mode === 'enroll') {
        const result = await apiPost<SessionTokens & { enabled: true; recoveryCodes?: string[] }>('/auth/mfa/enable', { code })
        // enableMfa revokes the old refresh family; install the new AAL2 tokens
        // in the API client before publishing them to React state.
        storeSession(result)
        const current = getSession()
        if (current) applyTokens(result, current.user)
        setRecoveryCodes(result.recoveryCodes ?? [])
        setCode('')
        setSecret('')
        setMode('recovery')
        return
      } else {
        const challenge = await apiPost<{ challengeToken: string; expiresInSeconds: number }>('/auth/mfa/challenge')
        const result = await apiPost<SessionTokens>('/auth/mfa/verify', { challengeToken: challenge.challengeToken, code })
        storeSession(result)
        const current = getSession()
        if (current) applyTokens(result, current.user)
      }
      setCode('')
      setSecret('')
      setVerifiedChildrenKey((key) => key + 1)
      setMode('complete')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The verification code was not accepted.')
    } finally {
      setBusy(false)
    }
  }

  const copyRecoveryCodes = async () => {
    try {
      await navigator.clipboard.writeText(recoveryCodes.join('\n'))
      setError('')
    } catch {
      setError('Copying was blocked. Select the codes and copy them manually.')
    }
  }
  const downloadRecoveryCodes = () => {
    const url = URL.createObjectURL(new Blob([recoveryCodes.join('\n') + '\n'], { type: 'text/plain' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'jtbazar-recovery-codes.txt'
    link.click()
    URL.revokeObjectURL(url)
  }

  if (mode === 'recovery') return <main style={shell}>
    <section style={panel}>
      <div style={mark}>JT</div>
      <p style={eyebrow}>One-time recovery codes</p>
      <h1 style={heading}>Save your recovery codes</h1>
      <p style={copy}>These {recoveryCodes.length || 8} codes are shown once. Copy or download them and keep them somewhere safe. There is no endpoint to fetch them again; each code works once if you lose access to your authenticator.</p>
      <ul style={recoveryList}>{recoveryCodes.map((value) => <li key={value}><code>{value}</code></li>)}</ul>
      <div style={recoveryActions}>
        <button type="button" onClick={() => void copyRecoveryCodes()} style={secondaryButton}>Copy codes</button>
        <button type="button" onClick={downloadRecoveryCodes} style={secondaryButton}>Download</button>
      </div>
      {error && <p role="alert" style={errorStyle}>{error}</p>}
      <button type="button" onClick={() => {
        setVerifiedChildrenKey((key) => key + 1)
        setMode('complete')
      }} style={primaryButton}>I saved them</button>
    </section>
  </main>

  if (mode === 'complete') return verifiedChildrenKey ? <Fragment key={verifiedChildrenKey}>{children}</Fragment> : <>{children}</>
  // Keep the storefront available while the role/factor check runs; protected data remains server-gated.
  if (mode === 'checking') return <>{children}</>

  return <main style={shell}>
    <section style={panel}>
      <div style={mark}>JT</div>
      <p style={eyebrow}>{isAdmin ? 'Mandatory administrator security' : 'Authenticator verification'}</p>
      <h1 style={heading}>{mode === 'enroll' ? 'Secure your admin account' : mode === 'challenge' ? 'Verify it’s you' : 'Security verification required'}</h1>
      <p style={copy}>{mode === 'enroll'
        ? 'JTBazar administrators must secure their accounts with an authenticator app. Add this secret key to Google Authenticator, Microsoft Authenticator, 1Password or another TOTP app.'
        : mode === 'challenge'
          ? 'Enter the current 6-digit code from your authenticator app to continue.'
          : 'We could not start secure verification. Please retry or sign out and contact support.'}</p>
      {mode === 'enroll' && secret && <details style={secretBox} open><summary>Authenticator secret key</summary><code style={{ wordBreak: 'break-all' }}>{secret}</code></details>}
      {mode === 'error' ? (needsReauth
        ? <button type="button" onClick={() => void signOut().finally(() => {
            window.location.assign(`/login?auth_message=${encodeURIComponent('Sign in again to verify your account.')}`)
          })} style={primaryButton}>Sign in again</button>
        : <button type="button" onClick={() => setAttempt((value) => value + 1)} style={primaryButton}>Retry security setup</button>
      ) : <form onSubmit={verify} style={{ display: 'grid', gap: 14 }}>
        {(mode === 'enroll' || mode === 'challenge') && <label style={label}>6-digit authenticator code
          <input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" style={codeInput} required />
        </label>}
        {error && <p role="alert" style={errorStyle}>{error}</p>}
        <button type="submit" disabled={busy || code.length !== 6} style={primaryButton}>
          {busy ? 'Verifying…' : mode === 'enroll' ? 'Verify and secure admin account' : 'Verify and continue'}
        </button>
      </form>}
      {mode === 'error' && error && <p role="alert" style={errorStyle}>{error}</p>}
      <button type="button" onClick={() => void signOut()} style={secondaryButton}>Sign out</button>
      <p style={footnote}>Email OTP remains required for every account. Administrator access also requires authenticator verification.</p>
    </section>
  </main>
}

const shell: CSSProperties = { minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, background: '#f7f5ef' }
const panel: CSSProperties = { width: 'min(100%, 480px)', padding: 32, border: '1px solid #e6e1d7', borderRadius: 16, background: '#fff', boxShadow: '0 24px 70px rgba(31,36,29,.09)' }
const mark: CSSProperties = { width: 48, height: 48, display: 'grid', placeItems: 'center', borderRadius: 13, color: '#fff', background: '#27382d', fontWeight: 800, letterSpacing: '-.04em' }
const eyebrow: CSSProperties = { margin: '22px 0 8px', color: '#9b634a', fontSize: 11, fontWeight: 800, letterSpacing: '.13em', textTransform: 'uppercase' }
const heading: CSSProperties = { margin: 0, color: '#202820', fontSize: 30, lineHeight: 1.12, letterSpacing: '-.04em' }
const copy: CSSProperties = { margin: '12px 0 22px', color: '#697168', fontSize: 14, lineHeight: 1.7 }
const secretBox: CSSProperties = { margin: '0 0 18px', padding: 12, borderRadius: 8, background: '#f7f5ef', color: '#394238', fontSize: 12 }
const recoveryList: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, margin: '0 0 18px', padding: 14, borderRadius: 8, background: '#f7f5ef', color: '#394238', fontSize: 12, listStyle: 'none' }
const recoveryActions: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, marginBottom: 12 }
const label: CSSProperties = { display: 'grid', gap: 8, color: '#394238', fontSize: 12, fontWeight: 700 }
const codeInput: CSSProperties = { width: '100%', padding: '14px 16px', border: '1px solid #d9dcd4', borderRadius: 9, outlineColor: '#9b634a', fontSize: 24, fontWeight: 700, letterSpacing: '.35em', textAlign: 'center' }
const primaryButton: CSSProperties = { minHeight: 48, border: 0, borderRadius: 9, color: '#fff', background: '#27382d', fontSize: 13, fontWeight: 800, cursor: 'pointer' }
const secondaryButton: CSSProperties = { width: '100%', marginTop: 10, minHeight: 42, border: '1px solid #e6e1d7', borderRadius: 9, color: '#4e594f', background: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }
const errorStyle: CSSProperties = { margin: 0, padding: 11, borderRadius: 8, color: '#9a3f35', background: '#fff0ed', fontSize: 12 }
const footnote: CSSProperties = { margin: '18px 0 0', color: '#92988f', fontSize: 11, lineHeight: 1.5 }
