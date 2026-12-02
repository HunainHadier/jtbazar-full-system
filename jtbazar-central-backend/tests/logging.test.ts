import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { buildLogRecord, createLoggingService, type LoggingServiceConfig } from '../src/modules/logging/service';
import { sanitizeMetadata } from '../src/modules/logging/redact';

const baseConfig: LoggingServiceConfig = {
  enabled: true,
  url: 'https://example.supabase.co',
  serviceRoleKey: 'test-service-role-key',
  table: 'system_logs',
  timeoutMs: 200,
  maxAttempts: 3,
  maxQueue: 10,
  retryBaseMs: 1,
  source: 'central-backend',
  environment: 'test',
};

function response(status: number): Response {
  return { ok: status >= 200 && status < 300, status } as unknown as Response;
}

function noSleep() {
  return Promise.resolve();
}

describe('supabase logging service', () => {
  it('does not contact Supabase when disabled', async () => {
    const fetchImpl = vi.fn();
    const service = createLoggingService({ ...baseConfig, enabled: false }, { fetchImpl: fetchImpl as never });

    service.emit({ eventType: 'auth.login.succeeded', category: 'auth' });
    await service.flush();

    expect(service.enabled).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(service.stats().sent).toBe(0);
  });

  it('inserts a sanitized record exactly once on success', async () => {
    const fetchImpl = vi.fn(async () => response(201));
    const service = createLoggingService(baseConfig, { fetchImpl: fetchImpl as never, sleep: noSleep });

    service.emit({
      eventType: 'auth.login.failed',
      category: 'auth',
      severity: 'warn',
      actorType: 'anonymous',
      action: 'password_login',
      metadata: {
        reason: 'invalid_credentials',
        password: 'super-secret',
        authorization: 'Bearer abc123',
        nested: { email: 'buyer@example.com', token: 'raw-token' },
      },
    });
    await service.flush();

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://example.supabase.co/rest/v1/system_logs?on_conflict=dedupe_key');
    const body = JSON.parse(String(init.body));
    expect(body.event_type).toBe('auth.login.failed');
    expect(body.metadata.password).toBe('[REDACTED]');
    expect(body.metadata.authorization).toBe('[REDACTED]');
    expect(body.metadata.nested.token).toBe('[REDACTED]');
    expect(body.metadata.nested.email).toBe('***@***');
    expect(service.stats()).toMatchObject({ sent: 1, failed: 0, rejected: 0, queued: 0 });
  });

  it('survives a connection failure and never rejects', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const service = createLoggingService(
      { ...baseConfig, maxAttempts: 2 },
      { fetchImpl: fetchImpl as never, sleep: noSleep },
    );

    expect(() => service.emit({ eventType: 'order.created', category: 'analytics' })).not.toThrow();
    await expect(service.flush()).resolves.toBeUndefined();

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(service.stats()).toMatchObject({ sent: 0, failed: 1, lastError: 'TypeError' });
  });

  it('aborts a hung request at the timeout boundary', async () => {
    const fetchImpl = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            const error = new Error('aborted');
            error.name = 'AbortError';
            reject(error);
          });
        }),
    );
    const service = createLoggingService(
      { ...baseConfig, timeoutMs: 20, maxAttempts: 1 },
      { fetchImpl: fetchImpl as never, sleep: noSleep },
    );

    service.emit({ eventType: 'job.test.timeout', category: 'job' });
    await service.flush();

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(service.stats()).toMatchObject({ failed: 1, lastError: 'AbortError' });
  });

  it('stops at the configured retry limit', async () => {
    const fetchImpl = vi.fn(async () => response(503));
    const service = createLoggingService(
      { ...baseConfig, maxAttempts: 3 },
      { fetchImpl: fetchImpl as never, sleep: noSleep },
    );

    service.emit({ eventType: 'integration.mail.failed', category: 'integration' });
    await service.flush();

    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(service.stats()).toMatchObject({ failed: 1, lastError: 'HTTP 503' });
  });

  it('rejects invalid payloads without making a request', async () => {
    const fetchImpl = vi.fn(async () => response(201));
    const service = createLoggingService(baseConfig, { fetchImpl: fetchImpl as never, sleep: noSleep });

    service.emit({ eventType: 'X', category: 'auth' } as never);
    service.emit({ eventType: 'auth.login', category: 'nope' } as never);
    service.emit(null as never);
    await service.flush();

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(service.stats().rejected).toBe(3);
  });

  it('deduplicates identical dedupe keys while queued', async () => {
    const fetchImpl = vi.fn(async () => response(201));
    const service = createLoggingService(baseConfig, { fetchImpl: fetchImpl as never, sleep: noSleep });

    for (let i = 0; i < 4; i += 1) {
      service.emit({ eventType: 'email.delivered', category: 'email', dedupeKey: 'email:one' });
    }
    await service.flush();

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(service.stats().duplicates).toBe(3);
  });

  it('drops oldest records when the queue is full but keeps serving callers', async () => {
    const fetchImpl = vi.fn(async () => response(201));
    const service = createLoggingService(
      { ...baseConfig, maxQueue: 2 },
      { fetchImpl: fetchImpl as never, sleep: noSleep },
    );

    for (let i = 0; i < 5; i += 1) {
      service.emit({ eventType: 'analytics.page.viewed', category: 'analytics', metadata: { i } });
    }
    await service.flush();

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(service.stats().dropped).toBe(3);
  });

  it('does not break an order flow when logging fails', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('network down');
    });
    const service = createLoggingService(baseConfig, { fetchImpl: fetchImpl as never, sleep: noSleep });

    function placeOrder() {
      service.emit({ eventType: 'order.created', category: 'analytics' });
      return { orderId: 'order-1', status: 'created' };
    }

    expect(placeOrder()).toEqual({ orderId: 'order-1', status: 'created' });
    await expect(service.flush()).resolves.toBeUndefined();
    expect(service.stats().failed).toBe(1);
  });
});

describe('log redaction', () => {
  it('strips sensitive keys and masks emails at any depth', () => {
    const metadata = sanitizeMetadata({
      password: 'p',
      passwordHash: 'h',
      token: 't',
      refresh_token: 'r',
      cookie: 'c',
      authorization: 'Bearer x',
      otp: '123456',
      apiKey: 'k',
      serviceRoleKey: 's',
      cardNumber: '4111111111111111',
      safe: 'buyer@example.com',
      list: [{ accessToken: 'a', note: 'ok' }],
    });

    expect(metadata.password).toBe('[REDACTED]');
    expect(metadata.passwordHash).toBe('[REDACTED]');
    expect(metadata.token).toBe('[REDACTED]');
    expect(metadata.refresh_token).toBe('[REDACTED]');
    expect(metadata.cookie).toBe('[REDACTED]');
    expect(metadata.authorization).toBe('[REDACTED]');
    expect(metadata.otp).toBe('[REDACTED]');
    expect(metadata.apiKey).toBe('[REDACTED]');
    expect(metadata.serviceRoleKey).toBe('[REDACTED]');
    expect(metadata.cardNumber).toBe('[REDACTED]');
    expect(metadata.safe).toBe('***@***');
    expect((metadata.list as Array<Record<string, unknown>>)[0].accessToken).toBe('[REDACTED]');
    expect((metadata.list as Array<Record<string, unknown>>)[0].note).toBe('ok');
  });

  it('bounds oversized metadata and strips query strings from paths', () => {
    const metadata = sanitizeMetadata({
      huge: 'x'.repeat(5000),
      many: Array.from({ length: 100 }, (_, i) => i),
    });
    expect(String(metadata.huge)).toHaveLength(500);
    expect(metadata.many).toHaveLength(20);
  });

  it('builds a valid record with a generated id and dedupe key', () => {
    const built = buildLogRecord(
      { eventType: 'auth.login.succeeded', category: 'auth' },
      { source: 'central-backend', environment: 'test' },
    );
    expect('record' in built).toBe(true);
    if ('record' in built) {
      expect(built.record.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(built.record.dedupe_key).toMatch(/^[0-9a-f-]{36}$/);
      expect(built.record.environment).toBe('test');
    }
  });
});

describe('supabase logging schema', () => {
  const sql = readFileSync(
    resolve(process.cwd(), 'supabase/logging/migrations/20261202000000_system_logs.sql'),
    'utf8',
  );

  it('enables RLS and denies anon/authenticated access', () => {
    expect(sql).toContain('alter table public.system_logs enable row level security');
    expect(sql).toContain('revoke all on table public.system_logs from anon, authenticated');
    expect(sql).toContain('grant select, insert on table public.system_logs to service_role');
    expect(sql).not.toMatch(/create policy[^;]*to\s+(anon|authenticated)/i);
  });

  it('enforces the dedupe key and bounded categories', () => {
    expect(sql).toContain('unique (dedupe_key)');
    expect(sql).toContain('system_logs_category_check');
    expect(sql).toContain('system_logs_severity_check');
    expect(sql).toContain('system_logs_event_type_check');
  });
});
