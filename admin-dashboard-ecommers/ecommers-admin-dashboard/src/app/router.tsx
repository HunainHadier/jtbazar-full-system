import { Navigate, Route, Routes } from 'react-router-dom'
import { AdminPage } from '../pages/AdminPages'
import { AdminLogin } from '../pages/auth/AdminLogin'
import { AdminMfa } from '../pages/auth/AdminMfa'
import { AdminEmailOtp } from '../pages/auth/AdminEmailOtp'
import { AdminForgotPassword, AdminResetPassword } from '../pages/auth/AdminPasswordReset'

export function AppRouter() {
  return <Routes>
    <Route path="/login" element={<AdminLogin />} />
    <Route path="/admin-forgot-password" element={<AdminForgotPassword />} />
    <Route path="/admin-reset-password" element={<AdminResetPassword />} />
    <Route path="/admin-email-otp" element={<AdminEmailOtp />} />
    <Route path="/admin-mfa" element={<AdminMfa />} />
    <Route path="/admin/*" element={<AdminPage />} />
    <Route path="*" element={<Navigate to="/admin" replace />} />
  </Routes>
}
