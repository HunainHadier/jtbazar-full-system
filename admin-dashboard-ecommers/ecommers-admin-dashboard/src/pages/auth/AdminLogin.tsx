import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'

export function AdminLogin() {
  const { configured, signIn, isAdminFullySignedIn } = useAuth()
  const { push } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const arrivalMessage = new URLSearchParams(location.search).get('auth_message') ?? ''
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [saving, setSaving] = useState(false)

  if (isAdminFullySignedIn) return <Navigate to="/admin" replace />

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    try {
      await signIn(email.trim(), password)
      push('Password verified. A 6-digit email code has been sent.', 'success')
      navigate('/admin-email-otp', { replace: true })
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Administrator sign-in failed.', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="admin-screen admin-screen--center">
      <section className="admin-login">
        <div className="admin-brand admin-brand--dark">
          <span className="admin-brand-mark">M</span>
          <span>JTBazar<small>ADMIN STUDIO</small></span>
        </div>
        <p className="admin-kicker">Authorized access only</p>
        <h1>Sign in to JTBazar Admin</h1>
        {arrivalMessage && <p role="alert" style={{ margin: '0 0 16px', color: '#8e4034', fontSize: 12 }}>{arrivalMessage}</p>}
        {!configured ? (
          <p>Configure the central API address in <code>.env.local</code> before signing in.</p>
        ) : (
          <form className="admin-form" onSubmit={(event) => void submit(event)}>
            <label>
              Email address
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="username"
                required
              />
            </label>
            <label>
              Password
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
            </label>
            <button className="admin-button" disabled={saving}>
              {saving ? 'Verifying password…' : 'Continue with email verification'}
            </button>
            <Link className="admin-inline-link" to="/admin-forgot-password">Forgot password?</Link>
          </form>
        )}
        <p className="admin-login-note">
          Administrator access requires your password, a 6-digit email verification code, and an authenticator code.
        </p>
      </section>
    </main>
  )
}
