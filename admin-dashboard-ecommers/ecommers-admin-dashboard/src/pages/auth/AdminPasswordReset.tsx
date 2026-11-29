import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import {
  requestAdminPasswordRecovery,
  resetAdminPassword,
  verifyAdminRecoveryOtp,
  type PasswordResetIntent,
} from '../../lib/authService'
import { isValidEmail } from '../../utils/contactValidation'
import { ADMIN_PASSWORD_RULE, validateAdminPassword } from '../../utils/passwordPolicy'

function AuthCard({ children }: { children: ReactNode }) {
  return (
    <main className="admin-screen admin-screen--center">
      <section className="admin-login">
        <div className="admin-brand admin-brand--dark">
          <span className="admin-brand-mark">M</span>
          <span>JTBazar<small>ADMIN STUDIO</small></span>
        </div>
        {children}
      </section>
    </main>
  )
}

export function AdminForgotPassword() {
  const { configured, isAdminFullySignedIn } = useAuth()
  const { push } = useToast()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)

  if (isAdminFullySignedIn) return <Navigate to="/admin" replace />

  async function submit(event: FormEvent) {
    event.preventDefault()
    const cleanEmail = email.trim()
    if (!isValidEmail(cleanEmail)) { push('Enter a valid administrator email address.', 'error'); return }
    setBusy(true)
    try {
      if (!configured) throw new Error('The central API is not configured for this admin dashboard.')
      await requestAdminPasswordRecovery(cleanEmail)
      push('If this address belongs to an administrator, a 6-digit recovery code has been emailed.', 'success')
      navigate('/admin-reset-password', { replace: true, state: { email: cleanEmail } })
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Password reset could not be requested.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return <AuthCard>
    <p className="admin-kicker">Account recovery</p>
    <h1>Reset administrator password</h1>
    <p className="admin-copy">Enter the email address used by your administrator account. We will send a one-time recovery code; no password is changed until you confirm it here.</p>
    <form className="admin-form" onSubmit={(event) => void submit(event)}>
      <label>Administrator email
        <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" required />
      </label>
      <button className="admin-button" disabled={busy || !configured}>{busy ? 'Sending recovery code…' : 'Send recovery code'}</button>
    </form>
    <Link className="admin-button admin-button--outline" to="/login">Back to sign in</Link>
  </AuthCard>
}

export function AdminResetPassword() {
  const { configured, signOut } = useAuth()
  const { push } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState(() => String((location.state as { email?: string } | null)?.email ?? '').trim())
  const [code, setCode] = useState('')
  const [intent, setIntent] = useState<PasswordResetIntent | null>(null)
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [totpCode, setTotpCode] = useState('')
  const [recoveryCode, setRecoveryCode] = useState('')
  const [busy, setBusy] = useState(false)

  async function requestCode(event: FormEvent) {
    event.preventDefault()
    const cleanEmail = email.trim()
    if (!isValidEmail(cleanEmail)) { push('Enter a valid administrator email address.', 'error'); return }
    setBusy(true)
    try {
      await requestAdminPasswordRecovery(cleanEmail)
      setEmail(cleanEmail)
      push('Recovery code sent.', 'success')
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Recovery code could not be sent.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault()
    if (!configured) { push('The central API is not configured for this admin dashboard.', 'error'); return }
    setBusy(true)
    try {
      const result = await verifyAdminRecoveryOtp(email.trim(), code)
      setIntent(result)
      setCode('')
      push('Email verified. Choose a new password.', 'success')
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Recovery code could not be verified.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!configured) { push('The central API is not configured for this admin dashboard.', 'error'); return }
    const error = validateAdminPassword(password)
    if (error) { push(error, 'error'); return }
    if (password !== confirmPassword) { push('The two passwords do not match.', 'error'); return }
    if (!intent) { push('Verify the recovery code before choosing a new password.', 'error'); return }
    const factorCode = totpCode.trim()
    const singleUseCode = recoveryCode.trim()
    if (intent.mfaRequired && !factorCode && !singleUseCode) {
      push('Enter a 6-digit authenticator code or an unused recovery code.', 'error')
      return
    }
    setBusy(true)
    try {
      await resetAdminPassword({
        resetToken: intent.resetToken,
        password,
        ...(factorCode ? { totpCode: factorCode } : {}),
        ...(singleUseCode ? { recoveryCode: singleUseCode } : {}),
      })
      await signOut()
      push('Password saved. Sign in again to complete email and authenticator checks.', 'success')
      navigate('/login?auth_message=Password%20updated.%20Please%20sign%20in%20again.', { replace: true })
    } catch (cause) {
      const apiError = cause as { code?: string; message?: string }
      push(apiError.code === 'MFA_REQUIRED'
        ? 'A 6-digit authenticator code or an unused recovery code is required.'
        : apiError.message ?? 'Password could not be updated.', 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!configured) return <AuthCard><h1>Reset unavailable</h1><p className="admin-copy">Configure the central API address in <code>.env.local</code> before resetting a password.</p><Link className="admin-button" to="/login">Back to sign in</Link></AuthCard>

  if (!email) return <AuthCard>
    <p className="admin-kicker">Account recovery</p>
    <h1>Request a recovery code</h1>
    <p className="admin-copy">Enter the email address used by your administrator account.</p>
    <form className="admin-form" onSubmit={(event) => void requestCode(event)}>
      <label>Administrator email
        <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" required />
      </label>
      <button className="admin-button" disabled={busy}>{busy ? 'Sending…' : 'Send recovery code'}</button>
    </form>
    <Link className="admin-button admin-button--outline" to="/login">Back to sign in</Link>
  </AuthCard>

  if (!intent) return <AuthCard>
    <p className="admin-kicker">Account recovery</p>
    <h1>Verify your recovery code</h1>
    <p className="admin-copy">Enter the six-digit code sent to <strong>{email}</strong>. This verifies your email but does not sign you in.</p>
    <form className="admin-form" onSubmit={(event) => void verifyCode(event)}>
      <label>Recovery code
        <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" required />
      </label>
      <button className="admin-button" disabled={busy || code.length !== 6}>{busy ? 'Verifying…' : 'Verify code'}</button>
    </form>
    <button className="admin-button admin-button--outline" onClick={(event) => void requestCode(event)}>Send a new code</button>
    <Link className="admin-button admin-button--outline" to="/login">Cancel and sign in</Link>
  </AuthCard>

  return <AuthCard>
    <p className="admin-kicker">Account recovery</p>
    <h1>Set a new password</h1>
    <p className="admin-copy">{ADMIN_PASSWORD_RULE}. Enter the six-digit code sent to <strong>{email}</strong>. After saving, you will sign in again and repeat the email code and authenticator checks.</p>
    <form className="admin-form" onSubmit={(event) => void submit(event)}>
      {intent.mfaRequired && <label>Authenticator code
        <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={totpCode} onChange={(event) => setTotpCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" />
      </label>}
      {intent.mfaRequired && <label>Recovery code
        <input autoComplete="off" value={recoveryCode} onChange={(event) => setRecoveryCode(event.target.value)} placeholder="Unused one-time code" />
      </label>}
      <label>New password
        <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" required />
      </label>
      <label>Confirm new password
        <input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" required />
      </label>
      <button className="admin-button" disabled={busy}>{busy ? 'Saving password…' : 'Save new password'}</button>
    </form>
    <Link className="admin-button admin-button--outline" to="/login">Cancel and sign in</Link>
  </AuthCard>
}
