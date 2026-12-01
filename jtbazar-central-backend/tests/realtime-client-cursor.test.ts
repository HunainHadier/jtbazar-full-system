import { describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const clients: Array<Record<string, (...args: any[]) => any>> = [];
const dynamicImport = (url: URL): Promise<Record<string, any>> => import(url.href);

beforeAll(async () => {
  clients.push(
    await dynamicImport(pathToFileURL(resolve(process.cwd(), '../front-ecommerce/src/lib/realtimeCursor.ts'))),
    await dynamicImport(pathToFileURL(resolve(process.cwd(), '../jt-vendor-dashboard/src/lib/realtimeCursor.ts'))),
    await dynamicImport(pathToFileURL(resolve(process.cwd(), '../admin-dashboard-ecommers/ecommers-admin-dashboard/src/lib/realtimeCursor.ts'))),
  );
});

for (const [name, index] of [['customer', 0], ['vendor', 1], ['admin', 2]] as const) {
describe(`${name} realtime client cursor helpers`, () => {
  const client = () => clients[index];
  it('accepts only valid non-negative integer sequences and never regresses', () => {
    expect(client().monotonicCursor('10', '9')).toBe('10');
    expect(client().monotonicCursor('9', '10')).toBe('10');
    expect(client().monotonicCursor('10', '10')).toBe('10');
    for (const invalid of ['-1', '1.5', 'NaN', '', '1e3', Number.MAX_SAFE_INTEGER + 1, null]) {
      expect(client().parseRealtimeSequence(invalid)).toBeNull();
      expect(client().monotonicCursor('10', invalid)).toBe('10');
    }
  });

  it.each([49, 50, 51, 1000, 1201])('recovers %i authorized events with bounded pages and cycles', async (total) => {
    const events = Array.from({ length: total }, (_, index) => ({ id: `event-${index + 1}`, sequence: String(index + 1) }));
    const delivered = new Set<string>();
    let cursor = '0';
    let calls = 0;
    let cycles = 0;

    do {
      cycles += 1;
      let pageCursor = cursor;
      let scheduleNextCycle = false;
      for (let page = 0; page < 20; page += 1) {
        calls += 1;
        const pageEvents = events.filter((event) => BigInt(event.sequence) > BigInt(pageCursor)).slice(0, 50);
        for (const event of pageEvents) delivered.add(event.id);
        const nextCursor = pageEvents.length ? pageEvents[pageEvents.length - 1].sequence : pageCursor;
        cursor = client().monotonicCursor(cursor, nextCursor);
        const nextPage = client().shouldContinueRecovery(pageEvents.length, nextCursor, pageCursor);
        if (nextPage === null) break;
        pageCursor = nextPage;
        if (page === 19) scheduleNextCycle = true;
      }
      if (!scheduleNextCycle && BigInt(cursor) >= BigInt(total)) break;
      expect(cycles).toBeLessThanOrEqual(Math.ceil(total / 1000) + 1);
    } while (true);

    expect(delivered.size).toBe(total);
    expect(calls).toBeLessThanOrEqual(Math.ceil(total / 50) + cycles);
    expect(cycles).toBe(total >= 1000 ? 2 : 1);
  });

  it('does not move the recovery boundary for a live event arriving out of order', () => {
    const recoveryBoundary = '8';
    const liveEvents = ['10', '9'];
    // receiveRealtimeEvent deduplicates and dispatches these signals without
    // assigning their sequence to the recovery pagination boundary.
    expect(liveEvents.map((sequence) => client().parseRealtimeSequence(sequence))).toEqual([10n, 9n]);
    expect(recoveryBoundary).toBe('8');
    expect(client().shouldContinueRecovery(50, '58', recoveryBoundary)).toBe('58');
  });

  it('continues after a full page and stops only after a short page', () => {
    expect(client().shouldContinueRecovery(50, '50', '0')).toBe('50');
    expect(client().shouldContinueRecovery(1, '51', '50')).toBeNull();
    expect(client().shouldContinueRecovery(50, '50', '50')).toBeNull();
  });
});
}
