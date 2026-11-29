import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import {
  createAdminMfaChallenge,
  enableAdminMfa,
  getAdminMfaStatus,
  setupAdminMfa,
  verifyAdminMfa,
} from '../../lib/authService'

const MFA_CHALLENGE_KEY = 'jtbazar:admin-mfa-challenge'

type Factor = { id: string; status: string }

export function AdminMfa() {
  const { user, isAdmin, loading, passwordVerified, emailOtpVerified, isAdminFullySignedIn, signOut, syncSession } = useAuth()
  const { push } = useToast()
  const navigate = useNavigate()
  const [factor, setFactor] = useState<Factor | null>(null)
  const [factorId, setFactorId] = useState('')
  const [otpauthUri, setOtpauthUri] = useState('')
  const [secret, setSecret] = useState('')
  const [code, setCode] = useState('')
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([])
  const [showRecovery, setShowRecovery] = useState(false)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    if (!user) return
    void (async () => {
      try {
        const status = await getAdminMfaStatus()
        if (!active) return
        if (status.factorId && status.mfaEnabled) setFactor({ id: status.factorId, status: 'verified' })
        else if (status.factorId) setFactorId(status.factorId)
        setReady(true)
      } catch (cause) {
        if (active) {
          push(cause instanceof Error ? cause.message : 'Could not load MFA status.', 'error')
          setReady(true)
        }
      }
    })()
    return () => { active = false }
  }, [user?.id, push])

  if (loading || !ready) return <main className="admin-screen admin-screen--center">Checking administrator security…</main>
  if (!user) return <Navigate to="/login" replace />
  if (!isAdmin) return <main className="admin-screen admin-screen--center"><section className="admin-login"><h1>Access denied</h1><p>This account is not an authorized JTBazar administrator.</p><p className="admin-login-note">Sign in with the JTBazar administrator account, or return to the storefront.</p><div className="admin-screen-actions"><button className="admin-button admin-button--outline" onClick={async () => { await signOut(); navigate('/login', { replace: true }) }}>← Back to sign in</button><Link className="admin-button admin-button--outline" to="/">Return to storefront</Link></div></section></main>
  if (!passwordVerified) return <Navigate to="/login" replace />
  if (!emailOtpVerified) return <Navigate to="/admin-email-otp" replace />
  if (isAdminFullySignedIn) return <Navigate to="/admin" replace />

  async function enroll() {
    setBusy(true)
    try {
      const result = await setupAdminMfa()
      setFactorId((await getAdminMfaStatus()).factorId ?? factorId)
      setOtpauthUri(result.otpauthUri)
      setSecret(result.secret)
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'MFA setup failed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      if (!factor) {
        const result = await enableAdminMfa(code)
        setRecoveryCodes(result.recoveryCodes ?? [])
        setCode('')
        setSecret('')
        setOtpauthUri('')
        sessionStorage.removeItem(MFA_CHALLENGE_KEY)
        setShowRecovery(true)
        return
      }
      const stored = sessionStorage.getItem(MFA_CHALLENGE_KEY)
      const challengeToken = stored ?? (await createAdminMfaChallenge()).challengeToken
      await verifyAdminMfa(challengeToken, code)
      sessionStorage.removeItem(MFA_CHALLENGE_KEY)
      await syncSession()
      push('Authenticator verified.', 'success')
      navigate('/admin', { replace: true })
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Authenticator verification failed.'
      push(message, 'error')
    } finally {
      setBusy(false)
    }
  }

  async function copyRecoveryCodes() {
    try {
      await navigator.clipboard.writeText(recoveryCodes.join('\n'))
    } catch {
      push('Copying was blocked. Select the codes and copy them manually.', 'error')
    }
  }

  function downloadRecoveryCodes() {
    const url = URL.createObjectURL(new Blob([recoveryCodes.join('\n') + '\n'], { type: 'text/plain' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'jtbazar-admin-recovery-codes.txt'
    link.click()
    URL.revokeObjectURL(url)
  }

  async function finishRecovery() {
    await syncSession()
    push('Authenticator verified.', 'success')
    navigate('/admin', { replace: true })
  }

  if (showRecovery) return <main className="admin-screen admin-screen--center"><section className="admin-login"><div className="admin-brand admin-brand--dark"><span className="admin-brand-mark">M</span><span>JTBazar<small>ADMIN STUDIO</small></span></div><p className="admin-kicker">One-time recovery codes</p><h1>Save your recovery codes</h1><p className="admin-copy">These {recoveryCodes.length || 8} codes are shown once. Copy or download them and keep them somewhere safe. There is no endpoint to fetch them again; each code works once if you lose access to your authenticator.</p><div className="admin-mfa-setup"><ul style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, margin: 0, padding: 0, listStyle: 'none' }}>{recoveryCodes.map((value) => <li key={value}><code>{value}</code></li>)}</ul></div><div className="admin-screen-actions"><button className="admin-button admin-button--outline" onClick={() => void copyRecoveryCodes()}>Copy codes</button><button className="admin-button admin-button--outline" onClick={downloadRecoveryCodes}>Download</button></div><button className="admin-button" onClick={() => void finishRecovery()}>I saved them</button></section></main>

  return <main className="admin-screen admin-screen--center"><section className="admin-login"><div className="admin-brand admin-brand--dark"><span className="admin-brand-mark">M</span><span>JTBazar<small>ADMIN STUDIO</small></span></div><div className="admin-mfa-icon"><ShieldCheck size={28}/></div><p className="admin-kicker">Mandatory administrator security</p><h1>Authenticator verification</h1><p>Password alone is not enough. Verify your authenticator to access JTBazar Admin.</p>{!factor && !factorId ? <button className="admin-button" disabled={busy} onClick={() => void enroll()}>{busy ? 'Preparing…' : 'Set up authenticator'}</button> : <>{otpauthUri && <div className="admin-mfa-setup"><code className="admin-mfa-uri">{otpauthUri}</code><p>Open this setup URI in Google Authenticator or Microsoft Authenticator.</p><label>Manual setup key<code>{secret}</code></label></div>}<form className="admin-form" onSubmit={(event) => void verify(event)}><label>6-digit authenticator code<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} required/></label><button className="admin-button" disabled={busy || code.length !== 6}>{busy ? 'Verifying…' : 'Verify and continue'}</button></form></>}<button className="admin-button admin-button--outline" onClick={async () => { await signOut(); navigate('/login', { replace: true }) }}>Sign out</button></section></main>
}
