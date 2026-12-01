import { describe, expect, it, vi } from 'vitest';
import {
  availableQuantity,
  consumeInventoryReservation,
  releaseInventoryReservation,
  reserveInventory,
  setPhysicalStock,
} from '../src/modules/inventory/inventory.service';

function stockClient(initial: { quantity: number; reservedQuantity: number }) {
  const state = { ...initial };
  const inventory = {
    findFirst: vi.fn().mockResolvedValue({ id: 'inventory-1', ...state }),
  };
  const client: any = {
    inventory,
    $executeRaw: vi.fn(async (query: any, ...rest: unknown[]) => {
      const sql = String(query?.text ?? query?.strings?.join('?') ?? '');
      const values = Array.isArray(query?.values) ? query.values : rest;
      if (sql.includes('reservedQuantity = reservedQuantity +')) {
        const quantity = Number(values[0]);
        if (state.quantity - state.reservedQuantity < quantity) return 0;
        state.reservedQuantity += quantity;
        return 1;
      }
      if (sql.includes('quantity = quantity -') && sql.includes('reservedQuantity = reservedQuantity -')) {
        const quantity = Number(values[0]);
        if (state.quantity < quantity || state.reservedQuantity < quantity) return 0;
        state.quantity -= quantity;
        state.reservedQuantity -= quantity;
        return 1;
      }
      if (sql.includes('reservedQuantity = reservedQuantity -')) {
        const quantity = Number(values[0]);
        if (state.reservedQuantity < quantity) return 0;
        state.reservedQuantity -= quantity;
        return 1;
      }
      if (sql.includes('GREATEST')) {
        const quantity = Number(values[0]);
        state.quantity = Math.max(quantity, state.reservedQuantity);
        return 1;
      }
      return 0;
    }),
  };
  return { client, state };
}

describe('inventory reservation safety', () => {
  it('vendor stock edit preserves active reservations', async () => {
    const { client, state } = stockClient({ quantity: 12, reservedQuantity: 5 });
    await setPhysicalStock(client, { productId: 'p1', variantId: null, quantity: 20 });
    expect(state.quantity).toBe(20);
    expect(state.reservedQuantity).toBe(5);
    expect(availableQuantity(state)).toBe(15);
  });

  it('vendor bulk stock update clamps below active reservations', async () => {
    const { client, state } = stockClient({ quantity: 12, reservedQuantity: 5 });
    await setPhysicalStock(client, { productId: 'p1', variantId: null, quantity: 3 });
    expect(state.quantity).toBe(5);
    expect(availableQuantity(state)).toBe(0);
  });

  it('checkout cannot reserve more than available stock', async () => {
    const { client, state } = stockClient({ quantity: 10, reservedQuantity: 8 });
    expect(await reserveInventory(client, { productId: 'p1', variantId: null, quantity: 3 })).toBe(false);
    expect(state.reservedQuantity).toBe(8);
  });

  it('cancellation releases the reserved quantity correctly', async () => {
    const { client, state } = stockClient({ quantity: 10, reservedQuantity: 4 });
    expect(await releaseInventoryReservation(client, { productId: 'p1', variantId: null, quantity: 3 })).toBe(true);
    expect(state.reservedQuantity).toBe(1);
    expect(availableQuantity(state)).toBe(9);
  });

  it('repeated cancellation retry does not release stock twice', async () => {
    const { client, state } = stockClient({ quantity: 10, reservedQuantity: 4 });
    expect(await releaseInventoryReservation(client, { productId: 'p1', variantId: null, quantity: 4 })).toBe(true);
    expect(await releaseInventoryReservation(client, { productId: 'p1', variantId: null, quantity: 4 })).toBe(false);
    expect(state.reservedQuantity).toBe(0);
    expect(availableQuantity(state)).toBe(10);
  });

  it('concurrent stock update and reservation cannot oversell', async () => {
    const { client, state } = stockClient({ quantity: 5, reservedQuantity: 0 });
    await Promise.all([
      reserveInventory(client, { productId: 'p1', variantId: null, quantity: 3 }),
      reserveInventory(client, { productId: 'p1', variantId: null, quantity: 3 }),
    ]);
    expect(state.reservedQuantity).toBeLessThanOrEqual(state.quantity);
    expect(availableQuantity(state)).toBeGreaterThanOrEqual(0);
  });

  it('delivered stock is consumed from on-hand and reservations exactly once', async () => {
    const { client, state } = stockClient({ quantity: 10, reservedQuantity: 4 });
    expect(await consumeInventoryReservation(client, { productId: 'p1', variantId: null, quantity: 4 })).toBe(true);
    expect(state.quantity).toBe(6);
    expect(state.reservedQuantity).toBe(0);
  });
});
