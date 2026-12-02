import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { createLoggingService, type LoggingService } from './service';
import type { LogEventInput } from './types';

const service: LoggingService = createLoggingService(
  {
    enabled: env.SUPABASE_LOGGING_ENABLED,
    url: env.SUPABASE_URL,
    serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
    table: env.SUPABASE_LOGGING_TABLE,
    timeoutMs: env.SUPABASE_LOGGING_TIMEOUT_MS,
    maxAttempts: env.SUPABASE_LOGGING_MAX_ATTEMPTS,
    maxQueue: env.SUPABASE_LOGGING_MAX_QUEUE,
    retryBaseMs: env.SUPABASE_LOGGING_RETRY_BASE_MS,
    source: env.SUPABASE_LOGGING_SOURCE,
    environment: env.NODE_ENV,
  },
  {
    // A failed log write is reported locally at most once per failed record and
    // never rethrown into the request or worker that produced the event.
    onError: (message) => logger.warn('Supabase log delivery failed', { reason: message }),
  },
);

/**
 * Fire-and-forget operational log event.
 *
 * This is intentionally synchronous from the caller's perspective: it only
 * enqueues in memory and returns. It must never be awaited on a request path
 * and any failure is swallowed by the underlying service.
 */
export function logEvent(input: LogEventInput): void {
  service.emit(input);
}

/** Convenience wrapper for caught errors. Metadata is still sanitized. */
export function logErrorEvent(
  input: Omit<LogEventInput, 'category' | 'severity'> & {
    category?: LogEventInput['category'];
    severity?: LogEventInput['severity'];
  },
  error: unknown,
): void {
  const reason =
    error instanceof Error ? `${error.name}: ${error.message}`.slice(0, 500) : 'UnknownError';
  logEvent({
    ...input,
    category: input.category ?? 'error',
    severity: input.severity ?? 'error',
    metadata: { ...(input.metadata ?? {}), reason },
  });
}

/** Used on graceful shutdown so queued records are not lost. */
export async function flushLogs(): Promise<void> {
  try {
    await service.flush();
  } catch {
    // Shutdown must not fail because of the non-authoritative log sink.
  }
}

export function loggingEnabled(): boolean {
  return service.enabled;
}

export function loggingStats() {
  return service.stats();
}

export type { LogEventInput };
