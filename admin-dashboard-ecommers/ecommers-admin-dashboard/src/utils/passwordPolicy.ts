export const ADMIN_PASSWORD_RULE = 'Use 12–72 characters with uppercase, lowercase, a number and a symbol.'

/** Shared rule for administrator password recovery. No whitespace-only secrets. */
export function validateAdminPassword(password: string): string | null {
  if (password.length < 12 || password.length > 72) return 'Password must be between 12 and 72 characters.'
  if (!/[A-Z]/.test(password)) return 'Password must include an uppercase letter.'
  if (!/[a-z]/.test(password)) return 'Password must include a lowercase letter.'
  if (!/[0-9]/.test(password)) return 'Password must include a number.'
  if (!/[^A-Za-z0-9]/.test(password)) return 'Password must include a symbol.'
  return null
}
