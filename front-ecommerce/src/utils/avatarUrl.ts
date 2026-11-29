/**
 * Avatar URLs end up in <img src>. Accept only plain http(s) links plus local
 * blob previews so an untrusted value can never be rendered as a URL scheme.
 */
export function isSafeAvatarUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !value) return false
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 2048 || /[\s\\]/u.test(trimmed)) return false

  if (/^blob:/i.test(trimmed)) return true

  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return false
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false
  return !url.username && !url.password
}
