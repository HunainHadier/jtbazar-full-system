/**
 * Resolve the configured vendor dashboard origin.
 *
 * Only an absolute http(s) URL is accepted, and query strings, hashes and
 * credentials are intentionally dropped so auth tokens can never be forwarded
 * to the dashboard through this link.
 */
export function getVendorDashboardUrl(): string | null {
  const raw = import.meta.env.VITE_VENDOR_DASHBOARD_URL?.trim()
  if (!raw) return null
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    if (url.username || url.password) return null
    const path = url.pathname.replace(/\/+$/, '')
    return `${url.origin}${path}`
  } catch {
    return null
  }
}
