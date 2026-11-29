import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useToast } from '../../contexts/ToastContext'
import { useAuth } from '../../contexts/AuthContext'
import { verifyAdminLoginOtp } from '../../lib/authService'

const MFA_CHALLENGE_KEY = 'jtbazar:admin-mfa-challenge'

export function AdminEmailOtp() {
  const navigate = useNavigate()
  const { push } = useToast()
  const { user, passwordEmail, isAdmin, loading, passwordVerified, emailOtpVerified, signOut, syncSession } = useAuth()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)

  const email = user?.email ?? passwordEmail ?? ''

  if (loading) return <main className="admin-screen admin-screen--center">Checking administrator access…</main>
  if (!passwordEmail) return <Navigate to="/login" replace />
  if (user && !isAdmin) return <main className="admin-screen admin-screen--center"><section className="admin-login"><h1>Access denied</h1><p>This account is not an authorized JTBazar administrator.</p><p className="admin-login-note">Sign in with the JTBazar administrator account, or return to the storefront.</p><div className="admin-screen-actions"><button className="admin-button admin-button--outline" onClick={async () => { await signOut(); navigate('/login', { replace: true }) }}>← Back to sign in</button><Link className="admin-button admin-button--outline" to="/">Return to storefront</Link></div></section></main>
  if (!passwordVerified) return <Navigate to="/login" replace />
  if (emailOtpVerified && user) return <Navigate to="/admin-mfa" replace />

  async function verify(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      const result = await verifyAdminLoginOtp(email, code)
      if (result.challengeToken) sessionStorage.setItem(MFA_CHALLENGE_KEY, result.challengeToken)
      else sessionStorage.removeItem(MFA_CHALLENGE_KEY)
      await syncSession()
      push('Email OTP verified. Now verify your authenticator.', 'success')
      navigate('/admin-mfa', { replace: true })
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Email OTP verification failed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return <main className="admin-screen admin-screen--center"><section className="admin-login">
    <div className="admin-brand admin-brand--dark"><span className="admin-brand-mark">M</span><span>JTBazar<small>ADMIN STUDIO</small></span></div>
    <p className="admin-kicker">Security step 2 of 3</p><h1>Verify your email</h1>
    <p>Enter the six-digit code sent to <strong>{email}</strong>. Your password has already been verified.</p>
    <form className="admin-form" onSubmit={(event) => void verify(event)}>
      <label>Email verification code<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" required /></label>
      <button className="admin-button" disabled={busy || code.length !== 6}>{busy ? 'Verifying…' : 'Verify email and continue'}</button>
    </form>
    <button className="admin-button admin-button--outline" onClick={async () => { await signOut(); navigate('/login', { replace: true }) }}>Cancel and sign out</button>
  </section></main>
}
