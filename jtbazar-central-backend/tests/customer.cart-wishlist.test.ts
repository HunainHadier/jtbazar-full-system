import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const tx = {
  cartItem: {
    deleteMany: vi.fn(),
    createMany: vi.fn(),
  },
};

vi.mock('../src/config/database', () => ({
  checkDatabase: vi.fn(),
  disconnectDatabase: vi.fn(),
  prisma: {
    $transaction: vi.fn(),
    refreshToken: { findFirst: vi.fn() },
    user: { findUniqueOrThrow: vi.fn() },
    address: { findMany: vi.fn(), findFirst: vi.fn(), update: vi.fn(), deleteMany: vi.fn(), updateMany: vi.fn() },
    wishlistItem: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), deleteMany: vi.fn(), upsert: vi.fn() },
    notification: { findMany: vi.fn(), updateMany: vi.fn() },
    supportTicket: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    supportMessage: { findMany: vi.fn(), create: vi.fn() },
    cartItem: { findMany: vi.fn(), deleteMany: vi.fn(), createMany: vi.fn() },
    product: { findMany: vi.fn() },
    productVariant: { findMany: vi.fn() },
    inventory: { findMany: vi.fn() },
    pushToken: { upsert: vi.fn(), deleteMany: vi.fn(), findFirst: vi.fn() },
    sellerProfile: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    notificationOutbox: { create: vi.fn() },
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
const userId = '11111111-1111-4111-8111-111111111111';
const otherUserId = '22222222-2222-4222-8222-222222222222';
const productId = '33333333-3333-4333-8333-333333333333';
const secondProductId = '44444444-4444-4444-8444-444444444444';
const variantProductId = '55555555-5555-4555-8555-555555555555';
const variantId = '66666666-6666-4666-8666-666666666666';
const emptyVariantId = '77777777-7777-4777-8777-777777777777';
const draftProductId = '88888888-8888-4888-8888-888888888888';
const pausedProductId = '99999999-9999-4999-8999-999999999999';
const noInventoryProductId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

type ProductRow = Record<string, any>;
type VariantRow = Record<string, any>;
type InventoryRow = { productId: string; variantId: string | null; quantity: number };
type CartRow = { userId: string; productId: string; variantId: string | null; variantKey: string; quantity: number };
type WishlistRow = { userId: string; productId: string; variantId: string | null; variantKey: string };

const products = new Map<string, ProductRow>();
const variants = new Map<string, VariantRow>();
let inventories: InventoryRow[] = [];
const cartRows = new Map<string, CartRow>();
const wishlistRows = new Map<string, WishlistRow>();

function makeProduct(id: string, overrides: Record<string, unknown> = {}): ProductRow {
  return {
    id,
    name: `Product ${id.slice(0, 8)}`,
    slug: `product-${id}`,
    sku: null,
    sellerId: 'seller-1',
    seller: { id: 'seller-1', shopName: 'First shop' },
    price: '100.00',
    discountPercent: '0',
    foodSellingUnit: null,
    foodUnitPrice: null,
    foodQuantityIncrement: null,
    publicationStatus: 'PUBLISHED',
    moderationStatus: 'APPROVED',
    vendorHidden: false,
    trackInventory: true,
    stockVerificationStatus: 'UNVERIFIED',
    isDailyItem: false,
    dailyStatus: 'AVAILABLE',
    dailyAvailableQuantity: 0,
    media: [{ url: `/files/product-images/${id}.png` }],
    variants: [],
    ...overrides,
  };
}

function makeVariant(id: string, productId: string, overrides: Record<string, unknown> = {}): VariantRow {
  return {
    id,
    productId,
    optionLabel: 'Size',
    optionValue: 'Medium',
    sku: `SKU-${id.slice(0, 8)}`,
    priceOverride: null,
    isActive: true,
    ...overrides,
  };
}

function cartKey(row: Pick<CartRow, 'userId' | 'productId' | 'variantKey'>): string {
  return `${row.userId}|${row.productId}|${row.variantKey}`;
}

function wishlistKey(row: Pick<WishlistRow, 'userId' | 'productId' | 'variantKey'>): string {
  return `${row.userId}|${row.productId}|${row.variantKey}`;
}

function auth(overrides: Partial<Parameters<typeof signAccessToken>[0]> = {}): string {
  return `Bearer ${signAccessToken({
    userId,
    sessionId: 'customer-session',
    roles: ['CUSTOMER'],
    aal: 'aal2',
    mfaVerified: true,
    ...overrides,
  })}`;
}

function seedData(): void {
  products.clear();
  variants.clear();
  inventories = [];
  cartRows.clear();
  wishlistRows.clear();

  products.set(productId, makeProduct(productId));
  products.set(
    secondProductId,
    makeProduct(secondProductId, {
      sellerId: 'seller-2',
      seller: { id: 'seller-2', shopName: 'Second shop' },
      price: '250.00',
    }),
  );
  products.set(
    variantProductId,
    makeProduct(variantProductId, {
      price: '500.00',
      variants: [{ id: variantId, sku: 'SKU-V1' }, { id: emptyVariantId, sku: 'SKU-V2' }],
    }),
  );
  variants.set(variantId, makeVariant(variantId, variantProductId, { priceOverride: '450.00', optionValue: 'Medium' }));
  variants.set(emptyVariantId, makeVariant(emptyVariantId, variantProductId, { priceOverride: '600.00', optionValue: 'Large' }));
  products.set(draftProductId, makeProduct(draftProductId, { publicationStatus: 'DRAFT' }));
  products.set(pausedProductId, makeProduct(pausedProductId, { stockVerificationStatus: 'PAUSED' }));
  products.set(noInventoryProductId, makeProduct(noInventoryProductId));

  inventories.push(
    { productId, variantId: null, quantity: 5 },
    { productId: secondProductId, variantId: null, quantity: 2 },
    { productId: variantProductId, variantId: variantId, quantity: 3 },
    { productId: variantProductId, variantId: emptyVariantId, quantity: 0 },
    { productId: draftProductId, variantId: null, quantity: 10 },
    { productId: pausedProductId, variantId: null, quantity: 10 },
  );
}

function applyCartDelete(where: Record<string, any>): void {
  const conditions: Array<Record<string, any>> = where.OR ?? [where];
  for (const [key, row] of cartRows) {
    if (
      conditions.some(
        (condition) =>
          (!condition.userId || condition.userId === row.userId) &&
          (!condition.productId || condition.productId === row.productId) &&
          (condition.variantKey === undefined || condition.variantKey === row.variantKey),
      )
    ) {
      cartRows.delete(key);
    }
  }
}

function applyWishlistDelete(where: Record<string, any>): void {
  for (const [key, row] of wishlistRows) {
    if (
      row.userId === where.userId &&
      (!where.productId || where.productId === row.productId) &&
      (where.variantKey === undefined || where.variantKey === row.variantKey)
    ) {
      wishlistRows.delete(key);
    }
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  seedData();

  db.$transaction.mockImplementation(async (input: unknown) =>
    typeof input === 'function' ? (input as (client: unknown) => unknown)(tx) : Promise.all(input as unknown[]),
  );
  db.refreshToken.findFirst.mockResolvedValue({
    aal: 'aal2',
    mfaVerified: true,
    expiresAt: new Date(Date.now() + 3_600_000),
    user: { status: 'ACTIVE' },
  });
  db.user.findUniqueOrThrow.mockResolvedValue({ id: userId, email: 'buyer@example.com', fullName: 'Buyer' });
  db.sellerProfile.findUnique.mockResolvedValue(null);
  db.pushToken.findFirst.mockResolvedValue(null);
  db.address.findMany.mockResolvedValue([]);
  db.address.findFirst.mockResolvedValue(null);
  db.notification.findMany.mockResolvedValue([]);
  db.supportTicket.findMany.mockResolvedValue([]);
  db.supportTicket.findFirst.mockResolvedValue(null);

  db.product.findMany.mockImplementation(async (args: Record<string, any>) => {
    const ids = args.where.id.in as string[];
    return ids.map((id) => products.get(id)).filter((row): row is ProductRow => Boolean(row));
  });
  db.productVariant.findMany.mockImplementation(async (args: Record<string, any>) => {
    const ids = args.where.id.in as string[];
    return ids.map((id) => variants.get(id)).filter((row): row is VariantRow => Boolean(row));
  });
  db.inventory.findMany.mockImplementation(async (args: Record<string, any>) => {
    const productIds = args.where.OR[0].productId.in as string[];
    const variantIds = args.where.OR[1].variantId.in as string[];
    return inventories.filter(
      (row) => productIds.includes(row.productId) && (row.variantId === null || variantIds.includes(row.variantId)),
    );
  });

  db.cartItem.findMany.mockImplementation(async (args: Record<string, any>) => {
    return [...cartRows.values()]
      .filter((row) => !args.where.userId || row.userId === args.where.userId)
      .map((row) => ({ productId: row.productId, variantId: row.variantId, quantity: row.quantity }));
  });
  db.cartItem.deleteMany.mockImplementation(async (args: Record<string, any>) => {
    applyCartDelete(args.where);
    return { count: 1 };
  });
  tx.cartItem.deleteMany.mockImplementation(async (args: Record<string, any>) => {
    applyCartDelete(args.where);
    return { count: 1 };
  });
  tx.cartItem.createMany.mockImplementation(async (args: Record<string, any>) => {
    for (const row of args.data as CartRow[]) {
      cartRows.set(cartKey(row), { ...row });
    }
    return { count: (args.data as CartRow[]).length };
  });

  db.wishlistItem.findMany.mockImplementation(async (args: Record<string, any>) => {
    return [...wishlistRows.values()]
      .filter((row) => !args.where.userId || row.userId === args.where.userId)
      .map((row) => ({ productId: row.productId, variantId: row.variantId }));
  });
  db.wishlistItem.upsert.mockImplementation(async (args: Record<string, any>) => {
    wishlistRows.set(wishlistKey(args.create), { ...args.create });
    return args.create;
  });
  db.wishlistItem.deleteMany.mockImplementation(async (args: Record<string, any>) => {
    applyWishlistDelete(args.where);
    return { count: 1 };
  });
});

describe('Customer cart and wishlist', () => {
  it('adds, persists, updates, removes and clears the caller cart', async () => {
    const added = await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [{ productId, quantity: 2 }] });
    expect(added.status).toBe(200);
    expect(added.body.items[0]).toMatchObject({
      productId,
      variantId: null,
      quantity: 2,
      productName: `Product ${productId.slice(0, 8)}`,
      sellerId: 'seller-1',
      unitPrice: 100,
      lineTotal: 200,
    });
    expect([...cartRows.values()]).toMatchObject([{ userId, productId, variantId: null, quantity: 2 }]);

    const listed = await request(app).get('/api/v1/customer/cart').set('Authorization', auth());
    expect(listed.status).toBe(200);
    expect(listed.body.items).toHaveLength(1);
    expect(listed.body.items[0].quantity).toBe(2);

    const updated = await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [{ productId, quantity: 3 }] });
    expect(updated.status).toBe(200);
    expect([...cartRows.values()][0].quantity).toBe(3);

    const removed = await request(app)
      .delete('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [{ productId }] });
    expect(removed.status).toBe(204);
    expect(cartRows.size).toBe(0);

    await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [{ productId, quantity: 1 }] });
    const cleared = await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [] });
    expect(cleared.status).toBe(200);
    expect(cartRows.size).toBe(0);
  });

  it('merges duplicate cart lines in one request', async () => {
    const response = await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [{ productId, quantity: 1 }, { productId, quantity: 2 }] });
    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0].quantity).toBe(3);
    expect(cartRows.size).toBe(1);
  });

  it('validates variants, requires a variant for variant products and stores the chosen option', async () => {
    const selected = await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [{ productId: variantProductId, variantId, quantity: 1 }] });
    expect(selected.status).toBe(200);
    expect(selected.body.items[0]).toMatchObject({
      variantId,
      unitPrice: 450,
      lineTotal: 450,
      variantLabel: { label: 'Size', value: 'Medium' },
      sellerId: 'seller-1',
    });
    expect([...cartRows.values()][0].variantKey).toBe(variantId);

    const missingVariant = await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [{ productId: variantProductId, quantity: 1 }] });
    expect(missingVariant.status).toBe(400);
    expect(missingVariant.body.error.code).toBe('PRODUCT_VARIANT_REQUIRED');

    const foreignVariant = await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [{ productId: secondProductId, variantId, quantity: 1 }] });
    expect(foreignVariant.status).toBe(400);
    expect(foreignVariant.body.error.code).toBe('PRODUCT_UNAVAILABLE');

    variants.get(variantId)!.isActive = false;
    const inactiveVariant = await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [{ productId: variantProductId, variantId, quantity: 1 }] });
    expect(inactiveVariant.status).toBe(400);
    expect(inactiveVariant.body.error.code).toBe('PRODUCT_UNAVAILABLE');
  });

  it('enforces stock limits and rejects missing inventory', async () => {
    const overStock = await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [{ productId, quantity: 6 }] });
    expect(overStock.status).toBe(409);
    expect(overStock.body.error.code).toBe('INSUFFICIENT_STOCK');
    expect(cartRows.size).toBe(0);

    const secondOverStock = await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [{ productId: secondProductId, quantity: 3 }] });
    expect(secondOverStock.status).toBe(409);

    const emptyVariantStock = await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [{ productId: variantProductId, variantId: emptyVariantId, quantity: 1 }] });
    expect(emptyVariantStock.status).toBe(409);

    inventories = inventories.filter((row) => row.productId !== noInventoryProductId);
    const noInventory = await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [{ productId: noInventoryProductId, quantity: 1 }] });
    expect(noInventory.status).toBe(409);
    expect(noInventory.body.error.code).toBe('INSUFFICIENT_STOCK');
  });

  it('rejects unpublished, paused and unavailable daily products', async () => {
    const draft = await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [{ productId: draftProductId, quantity: 1 }] });
    expect(draft.status).toBe(400);
    expect(draft.body.error.code).toBe('PRODUCT_UNAVAILABLE');

    const paused = await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [{ productId: pausedProductId, quantity: 1 }] });
    expect(paused.status).toBe(409);
    expect(paused.body.error.code).toBe('INSUFFICIENT_STOCK');

    const daily = products.get(productId)!;
    daily.isDailyItem = true;
    daily.dailyStatus = 'NOT_TODAY';
    const notToday = await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [{ productId, quantity: 1 }] });
    expect(notToday.status).toBe(409);
    expect(notToday.body.error.code).toBe('INSUFFICIENT_STOCK');
  });

  it('uses the current server price instead of any client price', async () => {
    products.get(productId)!.price = '120.00';
    const response = await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [{ productId, quantity: 2, price: 1, unitPrice: 1 }] });
    expect(response.status).toBe(200);
    expect(response.body.items[0].unitPrice).toBe(120);
    expect(response.body.items[0].lineTotal).toBe(240);
  });

  it('keeps multiple sellers in one basket with seller metadata', async () => {
    const response = await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({
        items: [
          { productId, quantity: 1 },
          { productId: secondProductId, quantity: 1 },
        ],
      });
    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(2);
    expect(response.body.items.map((item: { sellerId: string }) => item.sellerId).sort()).toEqual([
      'seller-1',
      'seller-2',
    ]);
    expect(cartRows.size).toBe(2);
  });

  it('scopes cart and wishlist data to the signed-in customer', async () => {
    await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [{ productId, quantity: 1 }] });
    await request(app)
      .post('/api/v1/customer/wishlist')
      .set('Authorization', auth())
      .send({ productId });
    await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth({ userId: otherUserId }))
      .send({ items: [{ productId: secondProductId, quantity: 1 }] });
    await request(app)
      .post('/api/v1/customer/wishlist')
      .set('Authorization', auth({ userId: otherUserId }))
      .send({ productId: secondProductId });

    const firstCart = await request(app).get('/api/v1/customer/cart').set('Authorization', auth());
    const secondCart = await request(app)
      .get('/api/v1/customer/cart')
      .set('Authorization', auth({ userId: otherUserId }));
    expect(firstCart.body.items.map((item: { productId: string }) => item.productId)).toEqual([productId]);
    expect(secondCart.body.items.map((item: { productId: string }) => item.productId)).toEqual([secondProductId]);

    const firstWishlist = await request(app).get('/api/v1/customer/wishlist').set('Authorization', auth());
    const secondWishlist = await request(app)
      .get('/api/v1/customer/wishlist')
      .set('Authorization', auth({ userId: otherUserId }));
    expect(firstWishlist.body.items.map((item: { productId: string }) => item.productId)).toEqual([productId]);
    expect(secondWishlist.body.items.map((item: { productId: string }) => item.productId)).toEqual([secondProductId]);
  });

  it('keeps concurrent cart replacements atomic', async () => {
    const [first, second] = await Promise.all([
      request(app)
        .post('/api/v1/customer/cart')
        .set('Authorization', auth())
        .send({ items: [{ productId, quantity: 1 }] }),
      request(app)
        .post('/api/v1/customer/cart')
        .set('Authorization', auth())
        .send({ items: [{ productId: secondProductId, quantity: 1 }] }),
    ]);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(cartRows.size).toBe(1);
    expect([...cartRows.values()][0].userId).toBe(userId);
  });

  it('rejects invalid identifiers and quantities', async () => {
    const invalidId = await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [{ productId: 'not-a-uuid', quantity: 1 }] });
    expect(invalidId.status).toBe(400);
    expect(invalidId.body.error.code).toBe('VALIDATION_ERROR');

    const invalidQuantity = await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [{ productId, quantity: 0 }] });
    expect(invalidQuantity.status).toBe(400);

    const invalidDelete = await request(app)
      .delete('/api/v1/customer/wishlist')
      .set('Authorization', auth())
      .send({ productId: 'not-a-uuid' });
    expect(invalidDelete.status).toBe(400);
  });

  it('adds, de-duplicates and removes wishlist entries without losing variants', async () => {
    const added = await request(app)
      .post('/api/v1/customer/wishlist')
      .set('Authorization', auth())
      .send({ productId });
    expect(added.status).toBe(201);
    expect(added.body).toEqual({ added: true });

    const duplicate = await request(app)
      .post('/api/v1/customer/wishlist')
      .set('Authorization', auth())
      .send({ productId, variantId: null });
    expect(duplicate.status).toBe(201);
    expect(wishlistRows.size).toBe(1);

    const listed = await request(app).get('/api/v1/customer/wishlist').set('Authorization', auth());
    expect(listed.status).toBe(200);
    expect(listed.body.items).toHaveLength(1);
    expect(listed.body.items[0]).toMatchObject({ productId, variantId: null, isPublished: true });

    const removed = await request(app)
      .delete('/api/v1/customer/wishlist')
      .set('Authorization', auth())
      .send({ productId });
    expect(removed.status).toBe(204);
    expect(wishlistRows.size).toBe(0);

    await request(app)
      .post('/api/v1/customer/wishlist')
      .set('Authorization', auth())
      .send({ productId: variantProductId, variantId });
    await request(app)
      .post('/api/v1/customer/wishlist')
      .set('Authorization', auth())
      .send({ productId: variantProductId, variantId: emptyVariantId });
    const variantsListed = await request(app).get('/api/v1/customer/wishlist').set('Authorization', auth());
    expect(variantsListed.body.items).toHaveLength(2);

    const removedAllProductVariants = await request(app)
      .delete('/api/v1/customer/wishlist')
      .set('Authorization', auth())
      .send({ productId: variantProductId });
    expect(removedAllProductVariants.status).toBe(204);
    expect(wishlistRows.size).toBe(0);
  });

  it('handles unavailable and deleted wishlist products safely', async () => {
    const unavailableSave = await request(app)
      .post('/api/v1/customer/wishlist')
      .set('Authorization', auth())
      .send({ productId: draftProductId });
    expect(unavailableSave.status).toBe(400);
    expect(unavailableSave.body.error.code).toBe('PRODUCT_UNAVAILABLE');

    await request(app)
      .post('/api/v1/customer/wishlist')
      .set('Authorization', auth())
      .send({ productId });
    products.delete(productId);
    const listed = await request(app).get('/api/v1/customer/wishlist').set('Authorization', auth());
    expect(listed.status).toBe(200);
    expect(listed.body.items[0]).toMatchObject({
      productId,
      variantId: null,
      isPublished: false,
      availabilityStatus: 'unavailable',
    });

    const removed = await request(app)
      .delete('/api/v1/customer/wishlist')
      .set('Authorization', auth())
      .send({ productId });
    expect(removed.status).toBe(204);
    expect(wishlistRows.size).toBe(0);
  });
});
