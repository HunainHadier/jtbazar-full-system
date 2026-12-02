const MAX_DEPTH = 4;
const MAX_KEYS = 40;
const MAX_ARRAY = 20;
const MAX_STRING = 500;

const REDACTED = '[REDACTED]';
const TRUNCATED = '[TRUNCATED]';

const EXACT_SENSITIVE_KEYS = new Set(
  [
    'password',
    'passwordHash',
    'passwd',
    'pass',
    'pwd',
    'token',
    'accessToken',
    'refreshToken',
    'idToken',
    'bearerToken',
    'authorization',
    'cookie',
    'setCookie',
    'otp',
    'otpCode',
    'code',
    'secret',
    'clientSecret',
    'apiKey',
    'serviceRoleKey',
    'privateKey',
    'credential',
    'credentials',
    'cardNumber',
    'cvv',
    'cvc',
    'pan',
    'iban',
    'ssn',
    'resetToken',
    'sessionId',
    'tokenHash',
    'codeHash',
    'otpHash',
  ].map(normalizeKey),
);

const CONTAINS_SENSITIVE = [
  'password',
  'passwd',
  'secret',
  'token',
  'authorization',
  'cookie',
  'otp',
  'credential',
  'apikey',
  'privatekey',
  'servicerole',
  'cardnumber',
  'cvv',
];

function normalizeKey(key: string): string {
  return key.replace(/[_\-\s]/g, '').toLowerCase();
}

export function isSensitiveKey(key: string): boolean {
  const normalized = normalizeKey(key);
  return EXACT_SENSITIVE_KEYS.has(normalized) || CONTAINS_SENSITIVE.some((part) => normalized.includes(part));
}

/** Masks email-shaped strings so operational metadata never stores addresses. */
export function redactText(value: string): string {
  return value.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '***@***');
}

function sanitizeValue(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return redactText(value).slice(0, MAX_STRING);
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (typeof value !== 'object') return String(value).slice(0, MAX_STRING);
  if (depth >= MAX_DEPTH) return TRUNCATED;
  if (seen.has(value)) return '[CIRCULAR]';
  seen.add(value);

  if (Array.isArray(value)) {
    return value.slice(0, MAX_ARRAY).map((item) => sanitizeValue(item, depth + 1, seen));
  }

  const output: Record<string, unknown> = {};
  let count = 0;
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (count >= MAX_KEYS) {
      output.__truncated = true;
      break;
    }
    count += 1;
    output[key.slice(0, 120)] = isSensitiveKey(key) ? REDACTED : sanitizeValue(item, depth + 1, seen);
  }
  return output;
}

/** Returns a bounded, secret-free copy of arbitrary metadata. */
export function sanitizeMetadata(value: unknown): Record<string, unknown> {
  const sanitized = sanitizeValue(value ?? {}, 0, new WeakSet());
  return sanitized && typeof sanitized === 'object' && !Array.isArray(sanitized)
    ? (sanitized as Record<string, unknown>)
    : {};
}

/** Strips query strings and replaces identifier-shaped path segments. */
export function safeRoutePath(url: string): string {
  const pathOnly = url.split('?')[0].split('#')[0];
  return pathOnly
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?=\/|$)/gi, '/:id')
    .replace(/\/[^/]*@[^/]*(?=\/|$)/g, '/:value')
    .replace(/\/\d{4,}(?=\/|$)/g, '/:n')
    .slice(0, 180);
}
