import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as customerApi from '@customer-api-client';
import * as vendorApi from '@vendor-api-client';
import * as adminApi from '@admin-api-client';

const socketMock = vi.hoisted(() => ({ current: null as any }));
vi.mock('socket.io-client', () => ({ io: vi.fn(() => socketMock.current) }));

const cases = [
  ['customer', 'jtbazar-realtime'],
  ['vendor', 'jtbazar-vendor-realtime'],
  ['admin', 'jtbazar-admin-realtime'],
] as const;

const apis = { customer: customerApi, vendor: vendorApi, admin: adminApi };
const response = (events: unknown[], nextCursor: string, status = 200) => new Response(
  JSON.stringify({ events, next_cursor: nextCursor }),
  { status, headers: { 'Content-Type': 'application/json' } },
);

for (const [name, eventName] of cases) {
  describe(`${name} realtime client`, () => {
    let socket: any;
    let client: any;
    let dispatched: CustomEvent[];

    beforeEach(async () => {
      client?.disconnectRealtime();
      vi.restoreAllMocks();
      vi.useRealTimers();
      dispatched = [];
      socket = {
        connected: false,
        handlers: {} as Record<string, (...args: any[]) => void>,
        on(name: string, handler: (...args: any[]) => void) { this.handlers[name] = handler; return this; },
        onAny(handler: (...args: any[]) => void) { this.anyHandler = handler; return this; },
        emit: vi.fn(),
        disconnect() { this.connected = false; },
      };
      socketMock.current = socket;
      vi.stubGlobal('window', {
        dispatchEvent: (event: CustomEvent) => { dispatched.push(event); return true; },
        setTimeout: (...args: Parameters<typeof setTimeout>) => globalThis.setTimeout(...args),
        clearTimeout: (handle: number) => globalThis.clearTimeout(handle),
      });
      vi.stubGlobal('fetch', vi.fn());
      apis[name].storeSession({ accessToken: 'access-token', refreshToken: 'refresh-token', expiresInSeconds: 900, refreshExpiresInSeconds: 3600, aal: 'aal1', mfaVerified: false });
      switch (name) {
        case 'customer': client = await import('@customer-realtime-client'); break;
        case 'vendor': client = await import('@vendor-realtime-client'); break;
        case 'admin': client = await import('@admin-realtime-client'); break;
      }
      client.connectRealtime();
      socket.connected = true;
    });

    it('deduplicates stable event IDs and does not advance recovery on out-of-order live events', async () => {
      const fetchMock = vi.mocked(fetch);
      fetchMock.mockImplementation(async () => response([{ id: 'event-9', sequence: '9', name: 'x', payload: {} }], '9'));
      client.receiveRealtimeEvent({ id: 'event-10', sequence: '10', name: 'x', payload: {} });
      client.receiveRealtimeEvent({ id: 'event-10', sequence: '8', name: 'x', payload: {} });
      expect(dispatched).toHaveLength(1);

      await client.recoverRealtimeEvents();
      expect(dispatched.filter((event) => event.type === eventName)).toHaveLength(2);
      await client.recoverRealtimeEvents();
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(String(fetchMock.mock.calls[0][0])).toContain('cursor=0');
      expect(String(fetchMock.mock.calls[1][0])).toContain('cursor=9');
      expect(dispatched.filter((event) => event.type === eventName)).toHaveLength(2);
    });

    it('refreshes once after a 401 and retries with the refreshed token', async () => {
      const fetchMock = vi.mocked(fetch);
      fetchMock.mockImplementation(async (input) => {
        const url = String(input);
        if (url.endsWith('/auth/refresh')) {
          return new Response(JSON.stringify({ accessToken: 'refreshed-token', refreshToken: 'refresh-token-2', expiresInSeconds: 900, refreshExpiresInSeconds: 3600, aal: 'aal1', mfaVerified: false }), { status: 200 });
        }
        if (url.includes('/realtime/recovery')) return fetchMock.mock.calls.filter(([callUrl]) => String(callUrl).includes('/realtime/recovery')).length === 1
          ? response([], '0', 401)
          : response([], '0');
        throw new Error(`Unexpected request: ${url}`);
      });
      await client.recoverRealtimeEvents();
      expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/auth/refresh'))).toHaveLength(1);
      expect(fetchMock.mock.calls[0][1]?.headers).toEqual({ Authorization: 'Bearer access-token' });
      expect(fetchMock.mock.calls[2][1]?.headers).toEqual({ Authorization: 'Bearer refreshed-token' });
    });

    it('cancels an in-flight page after disconnect', async () => {
      let resolveFetch!: (value: Response) => void;
      vi.mocked(fetch).mockImplementation(() => new Promise((resolveResponse) => { resolveFetch = resolveResponse; }));
      const pending = client.recoverRealtimeEvents();
      client.disconnectRealtime();
      resolveFetch(response([{ id: 'late-event', sequence: '1', name: 'x', payload: {} }], '1'));
      await pending;
      expect(dispatched).toHaveLength(0);
    });

    it('recovers 1,201 events across bounded cycles and schedules only one continuation', async () => {
      vi.useFakeTimers();
      const allEvents = Array.from({ length: 1201 }, (_, index) => ({ id: `page-event-${index + 1}`, sequence: String(index + 1), name: 'x', payload: {} }));
      const fetchMock = vi.mocked(fetch).mockImplementation(async (input) => {
        const url = new URL(String(input));
        const cursor = BigInt(url.searchParams.get('cursor') ?? '0');
        const events = allEvents.filter((event) => BigInt(event.sequence) > cursor).slice(0, 50);
        return response(events, events.at(-1)?.sequence ?? cursor.toString());
      });

      await client.recoverRealtimeEvents();
      expect(fetchMock).toHaveBeenCalledTimes(20);
      expect(fetchMock.mock.calls.every(([input]) => new URL(String(input)).searchParams.get('page_size') === '50')).toBe(true);
      expect(dispatched.filter((event) => event.type === eventName)).toHaveLength(1000);

      await vi.advanceTimersByTimeAsync(500);
      expect(fetchMock).toHaveBeenCalledTimes(25);
      expect(dispatched.filter((event) => event.type === eventName)).toHaveLength(1201);
      expect(new Set(dispatched.map((event) => (event.detail as { id: string }).id)).size).toBe(1201);
    });

    it('coalesces concurrent recovery calls and retries network failure with backoff', async () => {
      vi.useFakeTimers();
      const fetchMock = vi.mocked(fetch);
      fetchMock.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(response([], '0'));
      const first = client.recoverRealtimeEvents();
      const concurrent = client.recoverRealtimeEvents();
      await Promise.all([first, concurrent]);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(1000);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('cancels a scheduled retry on logout or disconnect', async () => {
      vi.useFakeTimers();
      const fetchMock = vi.mocked(fetch).mockRejectedValue(new Error('offline'));
      await client.recoverRealtimeEvents();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      client.disconnectRealtime();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });
}
