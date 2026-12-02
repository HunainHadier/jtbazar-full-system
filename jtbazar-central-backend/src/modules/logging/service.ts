import { randomUUID } from 'node:crypto';
import { LOG_CATEGORIES, LOG_SEVERITIES, type LogCategory, type LogEventInput, type LogRecord, type LogSeverity, type LoggingStats } from './types';
import { sanitizeMetadata } from './redact';

export interface LoggingServiceConfig {
  enabled: boolean;
  url: string;
  serviceRoleKey: string;
  table: string;
  timeoutMs: number;
  maxAttempts: number;
  maxQueue: number;
  retryBaseMs: number;
  source: string;
  environment: string;
}

export interface LoggingServiceDeps {
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  onError?: (message: string) => void;
}

const EVENT_TYPE = /^[a-z0-9][a-z0-9_.:-]{2,119}$/;
const DEFAULT_TABLE = 'system_logs';

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
  });
}

function positiveNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

function nonNegativeNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function cleanString(value: unknown, max = 120): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

export function buildLogRecord(
  input: LogEventInput,
  config: Pick<LoggingServiceConfig, 'source' | 'environment'>,
): { record: LogRecord } | { error: string } {
  if (!input || typeof input !== 'object') return { error: 'event payload is required' };
  const eventType = typeof input.eventType === 'string' ? input.eventType.trim().toLowerCase() : '';
  if (!EVENT_TYPE.test(eventType)) return { error: 'eventType is invalid' };
  if (!LOG_CATEGORIES.includes(input.category)) return { error: 'category is invalid' };
  const severity: LogSeverity = LOG_SEVERITIES.includes(input.severity ?? 'info') ? (input.severity ?? 'info') : 'info';
  const occurredAt = input.occurredAt instanceof Date && Number.isFinite(input.occurredAt.getTime())
    ? input.occurredAt
    : new Date();
  const durationMs = typeof input.durationMs === 'number' && Number.isFinite(input.durationMs) && input.durationMs >= 0
    ? Math.min(Math.round(input.durationMs), 86_400_000)
    : null;

  return {
    record: {
      id: randomUUID(),
      occurred_at: occurredAt.toISOString(),
      category: input.category as LogCategory,
      event_type: eventType,
      severity,
      source: cleanString(config.source, 80) ?? 'central-backend',
      environment: cleanString(config.environment, 40) ?? 'unknown',
      actor_type: cleanString(input.actorType, 40),
      actor_id: cleanString(input.actorId, 64),
      trace_id: cleanString(input.traceId, 64),
      entity_type: cleanString(input.entityType, 80),
      entity_id: cleanString(input.entityId, 64),
      action: cleanString(input.action, 160),
      status: input.status === undefined || input.status === null ? null : cleanString(String(input.status), 120),
      duration_ms: durationMs,
      dedupe_key: cleanString(input.dedupeKey, 200) ?? randomUUID(),
      metadata: sanitizeMetadata(input.metadata),
    },
  };
}

export interface LoggingService {
  readonly enabled: boolean;
  emit(input: LogEventInput): void;
  flush(): Promise<void>;
  stats(): LoggingStats;
}

export function createLoggingService(config: LoggingServiceConfig, deps: LoggingServiceDeps = {}): LoggingService {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const sleep = deps.sleep ?? defaultSleep;
  const configuredUrl = typeof config.url === 'string' ? config.url : '';
  const serviceRoleKey = typeof config.serviceRoleKey === 'string' ? config.serviceRoleKey : '';
  const configuredTable = typeof config.table === 'string' ? config.table : '';
  const table = /^[a-z_][a-z0-9_]*$/.test(configuredTable) ? configuredTable : DEFAULT_TABLE;
  const endpoint = `${configuredUrl.replace(/\/+$/, '')}/rest/v1/${table}?on_conflict=dedupe_key`;
  const enabled = Boolean(config.enabled && configuredUrl.trim() && serviceRoleKey.trim());
  const timeoutMs = positiveNumber(config.timeoutMs, 3_000);
  const maxAttempts = Math.min(positiveNumber(config.maxAttempts, 3), 10);
  const maxQueue = positiveNumber(config.maxQueue, 500);
  const retryBaseMs = nonNegativeNumber(config.retryBaseMs, 250);

  const queue: LogRecord[] = [];
  const pendingKeys = new Set<string>();
  let sent = 0;
  let failed = 0;
  let dropped = 0;
  let rejected = 0;
  let duplicates = 0;
  let lastError: string | null = null;
  let drainPromise: Promise<void> | null = null;
  let scheduled = false;

  function schedule(): void {
    if (scheduled || !enabled) return;
    scheduled = true;
    const timer = setTimeout(() => {
      scheduled = false;
      void drain();
    }, 0);
    timer.unref?.();
  }

  async function sendOnce(record: LogRecord): Promise<boolean> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    timer.unref?.();
    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          apikey: serviceRoleKey,
          authorization: `Bearer ${serviceRoleKey}`,
          prefer: 'resolution=ignore-duplicates,return=minimal',
        },
        body: JSON.stringify(record),
        signal: controller.signal,
      });
      // 409 means the dedupe key already exists. That is the desired idempotent result.
      if (response.ok || response.status === 409) return true;
      lastError = `HTTP ${response.status}`;
      return false;
    } catch (error) {
      lastError = error instanceof Error ? error.name : 'NetworkError';
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  async function sendWithRetries(record: LogRecord): Promise<boolean> {
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (await sendOnce(record)) return true;
      if (attempt < maxAttempts) await sleep(retryBaseMs * 2 ** (attempt - 1));
    }
    return false;
  }

  function drain(): Promise<void> {
    if (drainPromise) return drainPromise;
    if (!enabled) return Promise.resolve();
    drainPromise = (async () => {
      try {
        while (queue.length > 0) {
          const record = queue.shift();
          if (!record) continue;
          pendingKeys.delete(record.dedupe_key);
          const ok = await sendWithRetries(record);
          if (ok) sent += 1;
          else {
            failed += 1;
            deps.onError?.(lastError ?? 'Log delivery failed');
          }
        }
      } finally {
        drainPromise = null;
      }
    })();
    return drainPromise;
  }

  return {
    enabled,
    emit(input) {
      if (!enabled) return;
      try {
        const built = buildLogRecord(input, config);
        if ('error' in built) {
          rejected += 1;
          return;
        }
        if (pendingKeys.has(built.record.dedupe_key)) {
          duplicates += 1;
          return;
        }
        if (queue.length >= maxQueue) {
          const evicted = queue.shift();
          if (evicted) pendingKeys.delete(evicted.dedupe_key);
          dropped += 1;
        }
        pendingKeys.add(built.record.dedupe_key);
        queue.push(built.record);
        schedule();
      } catch {
        // Logging must never propagate into a caller's request path.
        rejected += 1;
      }
    },
    async flush() {
      // Bounded so a misbehaving sink or a burst of new events can never make
      // shutdown loop forever.
      for (let pass = 0; pass < 10 && (queue.length > 0 || drainPromise); pass += 1) {
        if (drainPromise) await drainPromise;
        else await drain();
      }
      if (drainPromise) await drainPromise;
    },
    stats() {
      return {
        queued: queue.length,
        sent,
        failed,
        dropped,
        rejected,
        duplicates,
        lastError,
      };
    },
  };
}
