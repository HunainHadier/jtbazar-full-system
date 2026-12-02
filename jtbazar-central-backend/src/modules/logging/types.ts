/**
 * Dedicated Supabase logging contracts.
 *
 * These records are observability data only. They are never read back by core
 * business flows and must never become a source of truth for orders, users,
 * inventory, payments or any other MySQL-owned domain.
 */
export const LOG_CATEGORIES = [
  'auth',
  'audit',
  'email',
  'notification',
  'error',
  'integration',
  'analytics',
  'job',
] as const;

export type LogCategory = (typeof LOG_CATEGORIES)[number];

export const LOG_SEVERITIES = ['debug', 'info', 'warn', 'error', 'critical'] as const;

export type LogSeverity = (typeof LOG_SEVERITIES)[number];

export interface LogEventInput {
  /** Stable, lower-case dot/colon separated event name, e.g. `auth.login.succeeded`. */
  eventType: string;
  category: LogCategory;
  severity?: LogSeverity;
  actorId?: string | null;
  actorType?: string | null;
  traceId?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  action?: string | null;
  status?: string | number | null;
  durationMs?: number | null;
  /** Free-form, already-safe or redaction-eligible metadata. */
  metadata?: Record<string, unknown>;
  /** Optional idempotency key. Generated automatically when omitted. */
  dedupeKey?: string;
  occurredAt?: Date;
}

export interface LogRecord {
  id: string;
  occurred_at: string;
  category: LogCategory;
  event_type: string;
  severity: LogSeverity;
  source: string;
  environment: string;
  actor_type: string | null;
  actor_id: string | null;
  trace_id: string | null;
  entity_type: string | null;
  entity_id: string | null;
  action: string | null;
  status: string | null;
  duration_ms: number | null;
  dedupe_key: string;
  metadata: Record<string, unknown>;
}

export interface LoggingStats {
  queued: number;
  sent: number;
  failed: number;
  dropped: number;
  rejected: number;
  duplicates: number;
  lastError: string | null;
}
