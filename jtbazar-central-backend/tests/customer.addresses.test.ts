import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const tx = {
  address: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
  },
};

vi.mock('../src/config/database', () => ({
  checkDatabase: vi.fn(),
  disconnectDatabase: vi.fn(),
  prisma: {
    $transaction: vi.fn(),
    refreshToken: { findFirst: vi.fn() },
    user: { findUniqueOrThrow: vi.fn() },
    address: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    wishlistItem: { findMany: vi.fn() },
    cartItem: { findMany: vi.fn() },
    product: { findMany: vi.fn() },
    productVariant: { findMany: vi.fn() },
    inventory: { findMany: vi.fn() },
    notification: { findMany: vi.fn() },
    supportTicket: { findMany: vi.fn(), findFirst: vi.fn() },
    pushToken: { findFirst: vi.fn() },
    sellerProfile: { findUnique: vi.fn() },
  },
}));

vi.mock('../src/modules/storage/localStorage', () => ({
  ALLOWED_BUCKETS: ['customer-avatars', 'vendor-documents', 'product-images', 'complaint-evidence'],
  saveBase64Upload: vi.fn(),
  removeUpload: vi.fn(),
  readUpload: vi.fn(),
  uploadSignature: vi.fn(),
}));

import { createApp } from '../src/app';
import { prisma } from '../src/config/database';
import { signAccessToken } from '../src/modules/auth/tokens';

const db = prisma as unknown as Record<string, any>;
const app = createApp();
const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const addressA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const addressB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const addressC = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

type Row = Record<string, any>;
const rows = new Map<string, Row>();
let failNextCreate = false;

function makeAddress(id: string, userId: string, overrides: Record<string, unknown> = {}): Row {
  return {
    id,
    userId,
    recipientName: 'Buyer',
    phone: '+923001234567',
    line1: 'Street 1',
    line2: null,
    city: 'Lahore',
    province: null,
    postalCode: null,
    deliveryInstructions: null,
    locationLabel: null,
    latitude: null,
    longitude: null,
    isDefault: false,
    defaultScopeKey: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

function matches(row: Row, where: Record<string, any> = {}): boolean {
  if (where.userId !== undefined && row.userId !== where.userId) return false;
  if (where.isDefault !== undefined && row.isDefault !== where.isDefault) return false;
  if (where.defaultScopeKey !== undefined && row.defaultScopeKey !== where.defaultScopeKey) return false;
  if (where.id !== undefined) {
    if (typeof where.id === 'string' && row.id !== where.id) return false;
    if (where.id && typeof where.id === 'object' && where.id.not !== undefined && row.id === where.id.not) return false;
  }
  return true;
}

function applyData(store: Map<string, Row>, row: Row, data: Record<string, any>): Row {
  if (data.defaultScopeKey !== undefined && data.defaultScopeKey !== null) {
    const conflict = [...store.values()].some(
      (candidate) =>
        candidate.id !== row.id && candidate.defaultScopeKey === data.defaultScopeKey,
    );
    if (conflict) {
      const error = new Error('Unique constraint failed on defaultScopeKey') as Error & { code: string };
      error.code = 'P2002';
      throw error;
    }
  }
  Object.assign(row, data, { updatedAt: new Date() });
  return row;
}

function pick(row: Row, select?: Record<string, boolean>): Row {
  if (!select) return { ...row };
  return Object.fromEntries(Object.keys(select).map((key) => [key, row[key]]));
}

function addressDelegate(store: Map<string, Row> = rows) {
  return {
    findMany: vi.fn(async (args: Record<string, any> = {}) => {
      const found = [...store.values()].filter((row) => matches(row, args.where));
      return found
        .sort((left, right) => {
          if (left.isDefault !== right.isDefault) return left.isDefault ? -1 : 1;
          return right.createdAt.getTime() - left.createdAt.getTime();
        })
        .map((row) => pick(row));
    }),
    findFirst: vi.fn(async (args: Record<string, any> = {}) => {
      const row = [...store.values()].find((candidate) => matches(candidate, args.where));
      return row ? pick(row, args.select) : null;
    }),
    create: vi.fn(async (args: Record<string, any>) => {
      if (failNextCreate) {
        failNextCreate = false;
        throw new Error('database write failed');
      }
      const row = makeAddress(randomUUID(), args.data.userId, args.data);
      applyData(store, row, args.data);
      store.set(row.id, row);
      return pick(row);
    }),
    update: vi.fn(async (args: Record<string, any>) => {
      const row = store.get(args.where.id);
      if (!row) throw new Error('Address not found');
      return pick(applyData(store, row, args.data));
    }),
    updateMany: vi.fn(async (args: Record<string, any>) => {
      let count = 0;
      for (const row of store.values()) {
        if (matches(row, args.where)) {
          applyData(store, row, args.data);
          count += 1;
        }
      }
      return { count };
    }),
    deleteMany: vi.fn(async (args: Record<string, any>) => {
      let count = 0;
      for (const [id, row] of store) {
        if (matches(row, args.where)) {
          store.delete(id);
          count += 1;
        }
      }
      return { count };
    }),
  };
}

function commitTransaction(local: Map<string, Row>): void {
  for (const row of local.values()) {
    if (!row.defaultScopeKey) continue;
    const conflict = [...rows.values()].some((candidate) => {
      if (candidate.id === row.id || candidate.defaultScopeKey !== row.defaultScopeKey) return false;
      const localCounterpart = local.get(candidate.id);
      return localCounterpart !== undefined && localCounterpart.defaultScopeKey === candidate.defaultScopeKey;
    });
    if (conflict) {
      const error = new Error('Unique constraint failed on defaultScopeKey') as Error & { code: string };
      error.code = 'P2002';
      throw error;
    }
  }
  rows.clear();
  for (const [id, row] of local) rows.set(id, { ...row });
}

function auth(userId = userA): string {
  return `Bearer ${signAccessToken({
    userId,
    sessionId: 'address-session',
    roles: ['CUSTOMER'],
    aal: 'aal2',
    mfaVerified: true,
  })}`;
}

function body(overrides: Record<string, unknown> = {}) {
  return {
    recipient_name: 'Buyer',
    phone: '03001234567',
    address_line_1: 'Street 1',
    city: 'Lahore',
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  failNextCreate = false;
  rows.clear();
  rows.set(addressA, makeAddress(addressA, userA));
  rows.set(addressB, makeAddress(addressB, userA, {
    recipientName: 'Work buyer',
    line1: 'Street 2',
    city: 'Karachi',
    createdAt: new Date('2026-02-01T00:00:00.000Z'),
  }));
  rows.set(addressC, makeAddress(addressC, userB, { recipientName: 'Other buyer' }));

  const delegate = addressDelegate();
  for (const key of Object.keys(delegate) as Array<keyof typeof delegate>) {
    db.address[key].mockImplementation(delegate[key]);
    tx.address[key].mockImplementation(delegate[key]);
  }

  db.$transaction.mockImplementation(async (input: unknown) => {
    if (typeof input !== 'function') return Promise.all(input as unknown[]);
    const local = new Map<string, Row>([...rows].map(([id, row]) => [id, { ...row }]));
    const result = await (input as (client: unknown) => unknown)({ address: addressDelegate(local) });
    commitTransaction(local);
    return result;
  });
  db.refreshToken.findFirst.mockResolvedValue({
    aal: 'aal2',
    mfaVerified: true,
    expiresAt: new Date(Date.now() + 3_600_000),
    user: { status: 'ACTIVE' },
  });
  db.user.findUniqueOrThrow.mockResolvedValue({ id: userA, email: 'buyer@example.com', fullName: 'Buyer' });
  db.sellerProfile.findUnique.mockResolvedValue(null);
  db.pushToken.findFirst.mockResolvedValue(null);
  db.notification.findMany.mockResolvedValue([]);
  db.supportTicket.findMany.mockResolvedValue([]);
  db.supportTicket.findFirst.mockResolvedValue(null);
  db.cartItem.findMany.mockResolvedValue([]);
  db.product.findMany.mockResolvedValue([]);
  db.productVariant.findMany.mockResolvedValue([]);
  db.inventory.findMany.mockResolvedValue([]);
  db.wishlistItem.findMany.mockResolvedValue([]);
});

describe('Customer addresses', () => {
  it('creates and lists addresses for the signed-in customer only', async () => {
    const created = await request(app)
      .post('/api/v1/customer/addresses')
      .set('Authorization', auth())
      .send(body({ is_default: true, location_label: 'Home', latitude: 31.52, longitude: 74.35 }));
    expect(created.status).toBe(201);
    expect(created.body.address).toMatchObject({
      recipient_name: 'Buyer',
      phone: '+923001234567',
      address_line_1: 'Street 1',
      city: 'Lahore',
      is_default: true,
    });

    const listed = await request(app).get('/api/v1/customer/addresses').set('Authorization', auth());
    expect(listed.status).toBe(200);
    expect(listed.body.addresses.length).toBe(3);
    expect(listed.body.addresses.filter((item: { is_default: boolean }) => item.is_default)).toHaveLength(1);
    expect(listed.body.addresses.every((item: { userId?: string }) => item.userId === undefined)).toBe(true);
  });

  it('updates an owned address without discarding omitted fields or default status', async () => {
    rows.get(addressA)!.isDefault = true;
    rows.get(addressA)!.defaultScopeKey = userA;
    const updated = await request(app)
      .patch(`/api/v1/customer/addresses/${addressA}`)
      .set('Authorization', auth())
      .send({ city: 'Islamabad' });
    expect(updated.status).toBe(200);
    expect(updated.body.address).toMatchObject({
      id: addressA,
      recipient_name: 'Buyer',
      city: 'Islamabad',
      is_default: true,
    });
  });

  it('deletes an owned address and promotes another address when the default is removed', async () => {
    rows.get(addressA)!.isDefault = true;
    rows.get(addressA)!.defaultScopeKey = userA;
    const removed = await request(app)
      .delete(`/api/v1/customer/addresses/${addressA}`)
      .set('Authorization', auth());
    expect(removed.status).toBe(204);
    expect(rows.has(addressA)).toBe(false);
    const promoted = [...rows.values()].find((row) => row.userId === userA && row.isDefault);
    expect(promoted?.id).toBe(addressB);
  });

  it('sets and switches the default address with exactly one default remaining', async () => {
    const first = await request(app)
      .post(`/api/v1/customer/addresses/${addressA}/default`)
      .set('Authorization', auth());
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ updated: true, address: { id: addressA, is_default: true } });

    const second = await request(app)
      .patch(`/api/v1/customer/addresses/${addressB}/default`)
      .set('Authorization', auth());
    expect(second.status).toBe(200);
    const defaults = [...rows.values()].filter((row) => row.userId === userA && row.isDefault);
    expect(defaults).toHaveLength(1);
    expect(defaults[0].id).toBe(addressB);
    expect(defaults[0].defaultScopeKey).toBe(userA);
  });

  it('keeps concurrent default changes consistent', async () => {
    const [first, second] = await Promise.all([
      request(app).post(`/api/v1/customer/addresses/${addressA}/default`).set('Authorization', auth()),
      request(app).post(`/api/v1/customer/addresses/${addressB}/default`).set('Authorization', auth()),
    ]);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    const defaults = [...rows.values()].filter((row) => row.userId === userA && row.isDefault);
    expect(defaults).toHaveLength(1);
  });

  it('blocks cross-customer reads, edits, deletes and defaults', async () => {
    const listed = await request(app).get('/api/v1/customer/addresses').set('Authorization', auth(userB));
    expect(listed.body.addresses.map((item: { id: string }) => item.id)).toEqual([addressC]);

    const updated = await request(app)
      .put(`/api/v1/customer/addresses/${addressA}`)
      .set('Authorization', auth(userB))
      .send(body());
    expect(updated.status).toBe(404);

    const defaulted = await request(app)
      .post(`/api/v1/customer/addresses/${addressA}/default`)
      .set('Authorization', auth(userB));
    expect(defaulted.status).toBe(404);

    const deleted = await request(app)
      .delete(`/api/v1/customer/addresses/${addressA}`)
      .set('Authorization', auth(userB));
    expect(deleted.status).toBe(404);
    expect(rows.has(addressA)).toBe(true);
  });

  it('validates phone, required fields and address ids', async () => {
    const badPhone = await request(app)
      .post('/api/v1/customer/addresses')
      .set('Authorization', auth())
      .send(body({ phone: '12345' }));
    expect(badPhone.status).toBe(400);
    expect(badPhone.body.error.code).toBe('VALIDATION_ERROR');

    const missingCity = await request(app)
      .post('/api/v1/customer/addresses')
      .set('Authorization', auth())
      .send({ recipient_name: 'Buyer', phone: '03001234567', address_line_1: 'Street 1' });
    expect(missingCity.status).toBe(400);

    const badId = await request(app)
      .delete('/api/v1/customer/addresses/not-a-uuid')
      .set('Authorization', auth());
    expect(badId.status).toBe(400);
    expect(badId.body.error.code).toBe('VALIDATION_ERROR');

    const badUpdateId = await request(app)
      .put('/api/v1/customer/addresses/not-a-uuid')
      .set('Authorization', auth())
      .send(body());
    expect(badUpdateId.status).toBe(400);
  });

  it('handles a customer with zero saved addresses', async () => {
    for (const id of [addressA, addressB]) rows.delete(id);
    const listed = await request(app).get('/api/v1/customer/addresses').set('Authorization', auth());
    expect(listed.status).toBe(200);
    expect(listed.body.addresses).toEqual([]);

    const missing = await request(app)
      .post(`/api/v1/customer/addresses/${addressA}/default`)
      .set('Authorization', auth());
    expect(missing.status).toBe(404);
  });

  it('does not leave a partial default change when a transaction fails', async () => {
    rows.get(addressA)!.isDefault = true;
    rows.get(addressA)!.defaultScopeKey = userA;
    failNextCreate = true;
    const failed = await request(app)
      .post('/api/v1/customer/addresses')
      .set('Authorization', auth())
      .send(body({ is_default: true }));
    expect(failed.status).toBe(500);
    const defaults = [...rows.values()].filter((row) => row.userId === userA && row.isDefault);
    expect(defaults).toHaveLength(1);
    expect(defaults[0].id).toBe(addressA);
  });

  it('keeps cart and wishlist reads scoped while address routes are active', async () => {
    const cart = await request(app).get('/api/v1/customer/cart').set('Authorization', auth());
    const wishlist = await request(app).get('/api/v1/customer/wishlist').set('Authorization', auth());
    expect(cart.status).toBe(200);
    expect(wishlist.status).toBe(200);
    expect(db.cartItem.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: userA } }));
    expect(db.wishlistItem.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: userA } }));
  });
});
