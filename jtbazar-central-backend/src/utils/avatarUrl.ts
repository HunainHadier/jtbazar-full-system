/**
 * Avatar URLs are rendered by web and mobile clients, so only plain http(s)
 * links from the trusted image hosts may ever be persisted or displayed.
 */
const MAX_AVATAR_URL_LENGTH = 512;

// Google serves verified profile photos from these lh*.googleusercontent.com
// hosts. Anything else (including lookalike domains) is treated as untrusted.
const GOOGLE_AVATAR_HOSTS = new Set([
  'lh3.googleusercontent.com',
  'lh4.googleusercontent.com',
  'lh5.googleusercontent.com',
  'lh6.googleusercontent.com',
]);

function parseHttpUrl(value: unknown): URL | null {
  if (typeof value !== 'string') return null;
  if (/[\s\\]/u.test(value)) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_AVATAR_URL_LENGTH) return null;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username || url.password) return null;
  return url;
}

/** Accepts only ordinary http(s) image links (e.g. JTBazar's own file URLs). */
export function isSafeAvatarUrl(value: unknown): value is string {
  return parseHttpUrl(value) !== null;
}

/**
 * Validates the `picture` claim from a Google-verified ID token. The claim is
 * already cryptographically verified, but it is still an external URL and must
 * never be accepted as-is (no javascript:, data:, credentials or lookalikes).
 */
export function safeGoogleAvatarUrl(value: unknown): string | null {
  const url = parseHttpUrl(value);
  if (!url || url.protocol !== 'https:') return null;
  if (!GOOGLE_AVATAR_HOSTS.has(url.hostname.toLowerCase())) return null;
  if (!url.pathname || url.pathname === '/') return null;
  return (value as string).trim();
}

/** True only for a Google-hosted avatar previously synced from Google. */
export function isGoogleAvatarUrl(value: unknown): boolean {
  return safeGoogleAvatarUrl(value) !== null;
}

/**
 * Decide whether a verified Google picture may replace the stored avatar.
 * Custom/uploaded or otherwise unrecognised avatars are never overwritten.
 */
export function resolveGoogleAvatar(
  currentAvatarUrl: string | null | undefined,
  googlePicture: unknown,
): string | null {
  const next = safeGoogleAvatarUrl(googlePicture);
  if (!next) return null;
  if (!currentAvatarUrl) return next;
  if (!isGoogleAvatarUrl(currentAvatarUrl)) return null;
  return currentAvatarUrl === next ? null : next;
}
