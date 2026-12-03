import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/database', () => ({
  checkDatabase: vi.fn(),
  disconnectDatabase: vi.fn(),
  prisma: {
    $transaction: vi.fn(),
    $executeRaw: vi.fn().mockResolvedValue(1),
    refreshToken: { findFirst: vi.fn() },
    user: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn() },
    sellerProfile: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
    mfaFactor: { findUnique: vi.fn() },
    product: { count: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    inventory: { count: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), deleteMany: vi.fn() },
    inventoryMovement: { findMany: vi.fn(), create: vi.fn() },
    orderItem: { count: vi.fn(), groupBy: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
    case: { count: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
    category: { findMany: vi.fn(), findUnique: vi.fn() },
    appSetting: { findMany: vi.fn() },
    auditLog: { create: vi.fn() },
    productVariant: { findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), count: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn(), delete: vi.fn() },
    productMedia: { findMany: vi.fn(), count: vi.fn(), create: vi.fn(), delete: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    storageObject: { create: vi.fn(), upsert: vi.fn(), updateMany: vi.fn(), findFirst: vi.fn() },
    vendorPickup: { findMany: vi.fn(), findUnique: vi.fn(), upsert: vi.fn() },
    settlementBatch: { findMany: vi.fn(), count: vi.fn(), aggregate: vi.fn() },
    promotion: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    vendorBannerRequest: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    vendorBannerRequestEvent: { create: vi.fn() },
    productCampaign: { findUnique: vi.fn() },
    review: { findMany: vi.fn() },
    supportTicket: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    supportMessage: { findMany: vi.fn(), create: vi.fn() },
    notificationOutbox: { create: vi.fn() },
  },
}));

vi.mock('../src/modules/auth/service', () => ({
  registerCustomer: vi.fn(),
  verifyPasswordOnly: vi.fn(),
  getAuthMethod: vi.fn(),
  sendEmailOtp: vi.fn(),
  verifyEmailOtp: vi.fn(),
  requestPasswordRecovery: vi.fn(),
  updatePassword: vi.fn(),
  createMfaChallengeForUser: vi.fn(),
  startPasswordLogin: vi.fn(),
  verifyOtpChallenge: vi.fn(),
  verifyMfaChallenge: vi.fn(),
  startGoogleLogin: vi.fn(),
  refreshSession: vi.fn(),
  logoutSession: vi.fn(),
  setupMfa: vi.fn(),
  enableMfa: vi.fn(),
  disableMfa: vi.fn(),
  resetPassword: vi.fn(),
  currentUser: vi.fn(),
}));

vi.mock('../src/modules/storage/localStorage', () => ({
  ALLOWED_BUCKETS: ['customer-avatars', 'vendor-documents', 'product-images', 'shop-images', 'complaint-evidence'],
  saveBase64Upload: vi.fn(),
  removeUpload: vi.fn(),
  readUpload: vi.fn(),
  uploadSignature: vi.fn(),
}));

import { prisma } from '../src/config/database';
import * as authService from '../src/modules/auth/service';
import { readUpload, saveBase64Upload, uploadSignature } from '../src/modules/storage/localStorage';
import { createApp } from '../src/app';
import { signAccessToken } from '../src/modules/auth/tokens';

const db = prisma as unknown as Record<string, any>;
const auth = authService as unknown as Record<string, ReturnType<typeof vi.fn>>;
const storage = {
  saveBase64Upload: saveBase64Upload as ReturnType<typeof vi.fn>,
  readUpload: readUpload as ReturnType<typeof vi.fn>,
  uploadSignature: uploadSignature as ReturnType<typeof vi.fn>,
};
const app = createApp();

const userId = '11111111-1111-4111-8111-111111111111';
const otherUserId = '22222222-2222-4222-8222-222222222222';
const sellerId = '33333333-3333-4333-8333-333333333333';
const buyerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const productId = '44444444-4444-4444-8444-444444444444';
const orderId = '55555555-5555-4555-8555-555555555555';
const caseId = '66666666-6666-4666-8666-666666666666';

const seller = {
  id: sellerId,
  userId,
  shopName: 'Test Shop',
  slug: 'test-shop',
  status: 'APPROVED',
  vendorLocked: false,
  allowPublishingWithoutReview: false,
  commissionEnabled: true,
  phone: '03001234567',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
};

function accessToken(overrides: Partial<Parameters<typeof signAccessToken>[0]> = {}) {
  db.refreshToken.findFirst.mockResolvedValue({
    aal: overrides.aal ?? 'aal2',
    mfaVerified: overrides.mfaVerified ?? true,
    expiresAt: new Date(Date.now() + 3_600_000),
    user: { status: 'ACTIVE' },
  });
  return `Bearer ${signAccessToken({
    userId,
    sessionId: 'vendor-session',
    roles: ['SELLER'],
    aal: 'aal2',
    mfaVerified: true,
    ...overrides,
  })}`;
}

beforeEach(() => {
  vi.clearAllMocks();
  db.$transaction.mockImplementation(async (input: unknown) =>
    typeof input === 'function' ? input(db) : Promise.all(input as unknown[]),
  );
  db.user.findUnique.mockResolvedValue({ status: 'ACTIVE', suspensionReason: null });
  db.user.findUniqueOrThrow.mockResolvedValue({ email: 'seller@example.com', fullName: 'Seller' });
  db.sellerProfile.findUnique.mockResolvedValue(seller);
  db.sellerProfile.findFirst.mockResolvedValue({ id: sellerId, slug: 'test-shop' });
  db.mfaFactor.findUnique.mockResolvedValue(null);
  auth.currentUser.mockResolvedValue({
    id: userId,
    email: 'seller@example.com',
    fullName: 'Seller',
    phone: null,
    avatarUrl: null,
    roles: ['SELLER'],
    mfaEnabled: false,
    status: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00.000Z',
    authMethods: ['email'],
  });
  db.product.count.mockResolvedValue(0);
  db.orderItem.count.mockResolvedValue(0);
  db.orderItem.groupBy.mockResolvedValue([]);
  db.case.count.mockResolvedValue(0);
  db.product.findMany.mockResolvedValue([]);
  db.category.findMany.mockResolvedValue([]);
  db.category.findUnique.mockResolvedValue(null);
  db.appSetting.findMany.mockResolvedValue([]);
  db.product.findUnique.mockResolvedValue(null);
  db.product.findFirst.mockResolvedValue({ id: productId, slug: 'test-product', commissionPercent: 5 });
  db.product.create.mockResolvedValue({ ...seller, id: productId, name: 'Test product', commissionPercent: 5 });
  db.product.update.mockResolvedValue({ id: productId, commissionPercent: 5, slug: 'test-product' });
  db.inventory.count.mockResolvedValue(0);
  db.inventory.findMany.mockResolvedValue([]);
  db.inventory.findFirst.mockResolvedValue(null);
  db.inventory.create.mockResolvedValue({ id: 'inventory-1' });
  db.inventory.update.mockResolvedValue({ id: 'inventory-1' });
  db.inventoryMovement.create.mockResolvedValue({ id: 'movement-1' });
  db.inventoryMovement.findMany.mockResolvedValue([]);
  db.productVariant.findMany.mockResolvedValue([]);
  db.productVariant.findFirst.mockResolvedValue(null);
  db.productVariant.count.mockResolvedValue(0);
  db.productVariant.findUnique.mockResolvedValue({ id: 'variant-1', updatedAt: new Date('2026-01-01T00:00:00.000Z') });
  db.productVariant.create.mockResolvedValue({ id: 'variant-1', optionLabel: 'Size', optionValue: 'Small', sortOrder: 0, updatedAt: new Date('2026-01-01T00:00:00.000Z') });
  db.productVariant.update.mockResolvedValue({ id: 'variant-1' });
  db.productVariant.updateMany.mockResolvedValue({ count: 0 });
  db.productMedia.findMany.mockResolvedValue([]);
  db.productMedia.count.mockResolvedValue(0);
  db.productMedia.create.mockResolvedValue({ id: 'image-1', productId, url: '/files/product-images/a.png', storageKey: `${userId}/a.png`, sortOrder: 0, isPrimary: true });
  db.storageObject.create.mockResolvedValue({ id: 'storage-1' });
  db.storageObject.upsert.mockResolvedValue({ id: 'storage-1' });
  db.storageObject.updateMany.mockResolvedValue({ count: 1 });
  db.vendorPickup.findMany.mockResolvedValue([]);
  db.vendorPickup.findUnique.mockResolvedValue(null);
  db.vendorPickup.upsert.mockResolvedValue({ id: 'pickup-1', status: 'READY_FOR_PICKUP' });
  db.settlementBatch.findMany.mockResolvedValue([]);
  db.settlementBatch.count.mockResolvedValue(0);
  db.settlementBatch.aggregate.mockResolvedValue({ _sum: { amount: null } });
  db.orderItem.findMany.mockResolvedValue([]);
  db.orderItem.findFirst.mockResolvedValue(null);
  db.orderItem.update.mockResolvedValue({ id: 'item-1' });
  db.case.findMany.mockResolvedValue([]);
  db.case.findFirst.mockResolvedValue({ id: caseId, status: 'OPEN' });
  db.case.update.mockResolvedValue({ id: caseId, status: 'SELLER_RESPONDED', sellerResponse: 'Checked' });
  db.promotion.findMany.mockResolvedValue([]);
  db.promotion.findFirst.mockResolvedValue({ id: 'promo-1' });
  db.promotion.create.mockResolvedValue({ id: 'promo-1', title: 'Sale', isPlatformWide: false, sellerId, status: 'PENDING_REVIEW', createdAt: new Date() });
  db.promotion.update.mockResolvedValue({ id: 'promo-1', title: 'Sale', isPlatformWide: false, sellerId, status: 'PENDING_REVIEW', createdAt: new Date() });
  db.promotion.delete.mockResolvedValue({ id: 'promo-1' });
  db.review.findMany.mockResolvedValue([]);
  db.supportTicket.findMany.mockResolvedValue([]);
  db.supportTicket.findFirst.mockResolvedValue({ id: 'ticket-1', status: 'OPEN' });
  db.supportTicket.create.mockResolvedValue({
    id: 'ticket-1', requesterId: userId, sellerId, requesterName: 'Seller', requesterEmail: 'seller@example.com',
    subject: 'Need help', message: 'Please assist', status: 'OPEN', kind: 'SELLER', createdAt: new Date(), updatedAt: new Date(),
  });
  db.supportTicket.update.mockResolvedValue({ id: 'ticket-1' });
  db.supportMessage.findMany.mockResolvedValue([]);
  db.supportMessage.create.mockResolvedValue({
    id: 'message-1', ticketId: 'ticket-1', senderId: userId, senderRole: 'VENDOR', message: 'Hello', createdAt: new Date(),
  });
  db.notificationOutbox.create.mockResolvedValue({ id: 'outbox-1' });
  db.auditLog.create.mockResolvedValue({ id: 'audit-1' });
  storage.saveBase64Upload.mockResolvedValue({ bucket: 'shop-images', key: `${userId}/a.png`, url: `/files/shop-images/${userId}/a.png` });
  storage.uploadSignature.mockReturnValue('checksum');
});

describe('Vendor API contracts', () => {
  it('requires authentication for every vendor endpoint', async () => {
    const response = await request(app).get('/api/v1/vendor/overview');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('rejects a customer account without an approved seller profile', async () => {
    db.sellerProfile.findUnique.mockResolvedValue(null);
    const response = await request(app).get('/api/v1/vendor/overview').set('Authorization', accessToken());
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('SELLER_NOT_APPROVED');
  });

  it('rejects pending, rejected and locked seller profiles', async () => {
    for (const profile of [
      { ...seller, status: 'PENDING' },
      { ...seller, status: 'REJECTED' },
      { ...seller, status: 'SUSPENDED' },
      { ...seller, vendorLocked: true },
    ]) {
      db.sellerProfile.findUnique.mockResolvedValue(profile);
      const response = await request(app).get('/api/v1/vendor/overview').set('Authorization', accessToken());
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('SELLER_NOT_APPROVED');
    }
  });

  it('requires authenticator step-up when an enabled TOTP factor exists', async () => {
    db.mfaFactor.findUnique.mockResolvedValue({ enabled: true });
    const denied = await request(app).get('/api/v1/vendor/overview').set('Authorization', accessToken({ aal: 'aal1' }));
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('STEP_UP_REQUIRED');
    expect(denied.body.error.message).toBe('JTBazar authenticator verification is required.');

    const allowed = await request(app).get('/api/v1/vendor/overview').set('Authorization', accessToken());
    expect(allowed.status).toBe(200);
  });

  it('returns vendor session and suspension state from the shared identity', async () => {
    const response = await request(app).get('/api/v1/vendor/me').set('Authorization', accessToken());
    expect(response.status).toBe(200);
    expect(response.body.seller_status).toBe('approved');
    expect(response.body.vendor_locked).toBe(false);
  });

  it('returns only the authenticated vendor settlement history with recorded paid totals', async () => {
    db.settlementBatch.findMany.mockResolvedValueOnce([{
      id: 'batch-1', sellerId, amount: 420, status: 'PAID', method: 'BANK_TRANSFER',
      items: [{ id: 'settlement-item-1', sellerId, payoutAmount: 420, order: { orderNumber: 'JT-100' } }],
    }]);
    db.settlementBatch.count.mockResolvedValueOnce(1);
    db.settlementBatch.aggregate.mockResolvedValueOnce({ _sum: { amount: 420 } });
    const response = await request(app).get('/api/v1/vendor/settlements?page=0&page_size=10').set('Authorization', accessToken());
    expect(response.status).toBe(200);
    expect(response.body.paid_total).toBe(420);
    expect(response.body.batches).toHaveLength(1);
    expect(db.settlementBatch.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { sellerId }, skip: 0, take: 10,
      include: { items: { include: { order: { select: { orderNumber: true } } } } },
    }));
    expect(db.settlementBatch.aggregate).toHaveBeenCalledWith(expect.objectContaining({ where: { sellerId, status: 'PAID' } }));
  });

  it('derives commission and customer price on the server when creating a product', async () => {
    db.appSetting.findMany.mockResolvedValue([{ key: 'store.commission_percent', value: 5 }]);
    const response = await request(app)
      .post('/api/v1/vendor/products')
      .set('Authorization', accessToken())
      .send({
        category_id: null,
        name: 'Test product',
        slug: 'test-product',
        sku: null,
        price: 100,
        supplier_cost: null,
        weight_grams: null,
        seo_title: null,
        seo_description: null,
        commission_percent: 99,
        commission_amount: 99,
      });
    expect(response.status).toBe(201);
    expect(db.product.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        sellerId,
        price: 105,
        commissionPercent: 5,
        commissionAmount: 5,
      }),
    }));
    const data = db.product.create.mock.calls[0][0].data as Record<string, unknown>;
    expect(data).not.toHaveProperty('commission_percent');
    expect(data).not.toHaveProperty('commission_amount');
  });

  it('rejects every row when a SKU is duplicated within one CSV import', async () => {
    const response = await request(app)
      .post('/api/v1/vendor/products/csv-import')
      .set('Authorization', accessToken())
      .send({ rows: [
        { row: 2, name: 'CSV one', sku: 'DUP-1', price: 10, provided_fields: [] },
        { row: 3, name: 'CSV two', sku: 'dup-1', price: 20, provided_fields: [] },
      ] });
    expect(response.status).toBe(200);
    expect(response.body.results).toHaveLength(2);
    expect(response.body.results.every((row: { ok: boolean }) => !row.ok)).toBe(true);
    expect(db.product.create).not.toHaveBeenCalled();
  });

  it('rejects protected CSV fields instead of silently accepting ownership changes', async () => {
    const response = await request(app)
      .post('/api/v1/vendor/products/csv-import')
      .set('Authorization', accessToken())
      .send({ rows: [{ row: 2, name: 'CSV one', sku: 'SKU-1', price: 10, provided_fields: [], seller_id: otherUserId }] });
    expect(response.status).toBe(400);
  });

  it('preserves optional fields omitted from an SKU update', async () => {
    const existing = { id: productId, categoryId: null, description: 'keep description', shortDescription: 'keep short', weightGrams: 750, inventories: [{ quantity: 4 }] };
    db.product.findFirst.mockResolvedValueOnce(existing).mockResolvedValueOnce(null);
    const response = await request(app).post('/api/v1/vendor/products/csv-import').set('Authorization', accessToken()).send({ rows: [
      { row: 2, name: 'Updated name', sku: 'SKU-KEEP', price: 200, provided_fields: [] },
    ] });
    expect(response.status).toBe(200);
    expect(response.body.results[0]).toMatchObject({ ok: true, action: 'updated' });
    const update = db.product.update.mock.calls.at(-1)?.[0].data;
    expect(update).not.toHaveProperty('description');
    expect(update).not.toHaveProperty('shortDescription');
    expect(update).not.toHaveProperty('weightGrams');
  });

  it('uses SKU matching as retry idempotency and never assigns another vendor product', async () => {
    const existing = { id: productId, categoryId: null, description: null, shortDescription: '', weightGrams: null, inventories: [{ quantity: 0 }] };
    db.product.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce(existing).mockResolvedValueOnce(null);
    const input = { rows: [{ row: 2, name: 'Retryable product', sku: 'RETRY-1', price: 300, provided_fields: [] }] };
    const first = await request(app).post('/api/v1/vendor/products/csv-import').set('Authorization', accessToken()).send(input);
    const second = await request(app).post('/api/v1/vendor/products/csv-import').set('Authorization', accessToken()).send(input);
    expect(first.body.results[0].action).toBe('created');
    expect(second.body.results[0].action).toBe('updated');
    expect(db.product.create).toHaveBeenCalledTimes(1);
    expect(db.product.update).toHaveBeenCalledTimes(1);

    db.product.findFirst.mockReset().mockResolvedValueOnce(null).mockResolvedValueOnce({ sellerId: otherUserId });
    const foreign = await request(app).post('/api/v1/vendor/products/csv-import').set('Authorization', accessToken()).send({ rows: [
      { row: 2, name: 'Foreign conflict', sku: 'FOREIGN-1', price: 100, provided_fields: [] },
    ] });
    expect(foreign.body.results[0]).toMatchObject({ ok: false, message: 'SKU belongs to another vendor.' });
  });

  it('unchanged CSV retry preserves approved moderation status', async () => {
    db.product.findFirst.mockResolvedValueOnce({
      id: productId, categoryId: null, name: 'CSV approved', vendorBasePrice: 100,
      description: null, shortDescription: '', weightGrams: null, inventories: [{ quantity: 0, reservedQuantity: 0 }],
    }).mockResolvedValueOnce(null);
    const input = { rows: [{ row: 2, name: 'CSV approved', sku: 'APPROVED-RETRY', price: 100, provided_fields: [] }] };
    const response = await request(app).post('/api/v1/vendor/products/csv-import').set('Authorization', accessToken()).send(input);
    expect(response.status).toBe(200);
    expect(db.product.update.mock.calls.at(-1)?.[0].data).not.toHaveProperty('moderationStatus');
  });

  it('stock-only CSV update preserves approved moderation status', async () => {
    db.product.findFirst.mockResolvedValueOnce({
      id: productId, categoryId: null, name: 'CSV stock', vendorBasePrice: 100,
      description: null, shortDescription: '', weightGrams: null, inventories: [{ quantity: 5, reservedQuantity: 0 }],
    }).mockResolvedValueOnce(null);
    const response = await request(app).post('/api/v1/vendor/products/csv-import').set('Authorization', accessToken()).send({ rows: [
      { row: 2, name: 'CSV stock', sku: 'STOCK-ONLY', price: 100, stock_quantity: 5, provided_fields: ['stock_quantity'] },
    ] });
    expect(response.status).toBe(200);
    expect(db.product.update.mock.calls.at(-1)?.[0].data).not.toHaveProperty('moderationStatus');
  });

  it('non-sensitive omitted CSV field updates preserve approved moderation status', async () => {
    db.product.findFirst.mockResolvedValueOnce({
      id: productId, categoryId: null, name: 'CSV approved', vendorBasePrice: 100,
      description: null, shortDescription: '', weightGrams: null, inventories: [{ quantity: 0, reservedQuantity: 0 }],
    }).mockResolvedValueOnce(null);
    const response = await request(app).post('/api/v1/vendor/products/csv-import').set('Authorization', accessToken()).send({ rows: [
      { row: 2, name: 'CSV approved', sku: 'NON-SENSITIVE', price: 100, provided_fields: [] },
    ] });
    expect(response.status).toBe(200);
    expect(db.product.update.mock.calls.at(-1)?.[0].data).not.toHaveProperty('moderationStatus');
  });

  it('sensitive CSV product field changes follow pending-review policy', async () => {
    db.product.findFirst.mockResolvedValueOnce({
      id: productId, categoryId: null, name: 'Old name', vendorBasePrice: 100,
      description: null, shortDescription: '', weightGrams: null, inventories: [{ quantity: 0, reservedQuantity: 0 }],
    }).mockResolvedValueOnce(null);
    const response = await request(app).post('/api/v1/vendor/products/csv-import').set('Authorization', accessToken()).send({ rows: [
      { row: 2, name: 'Sensitive name', sku: 'SENSITIVE-CHANGE', price: 100, provided_fields: [] },
    ] });
    expect(response.status).toBe(200);
    expect(db.product.update.mock.calls.at(-1)?.[0].data).toHaveProperty('moderationStatus', 'PENDING_REVIEW');
  });

  it('protected CSV moderation and approval fields cannot be overridden', async () => {
    for (const protectedField of ['moderation_status', 'approved', 'publication_status', 'seller_id']) {
      const response = await request(app).post('/api/v1/vendor/products/csv-import').set('Authorization', accessToken()).send({ rows: [
        { row: 2, name: 'Protected CSV', sku: 'PROTECTED-FIELD', price: 100, provided_fields: [], [protectedField]: 'approved' },
      ] });
      expect(response.status).toBe(400);
    }
  });

  it('paginates CSV export beyond the old 500 product cap', async () => {
    db.product.count.mockResolvedValue(501);
    db.product.findMany.mockResolvedValue([]);
    const response = await request(app).get('/api/v1/vendor/products/csv-export').set('Authorization', accessToken());
    expect(response.status).toBe(200);
    expect(db.product.findMany).toHaveBeenCalledTimes(2);
    expect(db.product.findMany.mock.calls.map((call: any[]) => call[0].skip)).toEqual([0, 500]);
  });

  it('restricts daily availability and food details to food-category products', async () => {
    db.product.findFirst.mockResolvedValueOnce({ id: productId, categoryId: 'category-1' });
    db.category.findUnique.mockResolvedValueOnce({ isFoodCategory: false });
    const rejected = await request(app)
      .patch(`/api/v1/vendor/products/${productId}/daily-availability`)
      .set('Authorization', accessToken())
      .send({ is_daily_item: true, available_quantity: 8, minimum_quantity: 1 });
    expect(rejected.status).toBe(400);
    expect(rejected.body.error.code).toBe('FOOD_CATEGORY_REQUIRED');

    db.product.findFirst.mockResolvedValueOnce({ id: productId, categoryId: 'category-1' });
    db.category.findUnique.mockResolvedValueOnce({ isFoodCategory: false });
    const rejectedDetails = await request(app)
      .patch(`/api/v1/vendor/products/${productId}/food-details`)
      .set('Authorization', accessToken())
      .send({
        selling_unit: 'portion', unit_price: 250, quantity_increment: 1, minimum_quantity: 1,
        is_daily_item: true, daily_status: 'available', daily_available_quantity: 8,
        food_product_type: 'meal', ingredients: ['rice'],
      });
    expect(rejectedDetails.status).toBe(400);
    expect(rejectedDetails.body.error.code).toBe('FOOD_CATEGORY_REQUIRED');
    expect(db.product.update).not.toHaveBeenCalled();
  });

  it('saves food unit pricing and ingredients using the vendor-owned food product', async () => {
    db.product.findFirst.mockResolvedValueOnce({ id: productId, categoryId: 'food-category' });
    db.category.findUnique.mockResolvedValueOnce({ isFoodCategory: true });
    db.appSetting.findMany.mockResolvedValue([{ key: 'store.commission_percent', value: 5 }]);
    db.product.update.mockResolvedValueOnce({
      id: productId, commissionPercent: 5, foodUnitPrice: 262.5,
      foodMetadata: { ingredients: ['flour', 'sugar'] },
    });
    const response = await request(app)
      .patch(`/api/v1/vendor/products/${productId}/food-details`)
      .set('Authorization', accessToken())
      .send({
        selling_unit: 'piece', unit_price: 250, quantity_increment: 2, minimum_quantity: 2,
        is_daily_item: true, daily_status: 'available', daily_available_quantity: 12,
        food_product_type: 'baked', ingredients: ['flour', 'sugar'],
      });
    expect(response.status).toBe(200);
    expect(db.product.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: productId },
      data: expect.objectContaining({
        foodSellingUnit: 'piece', foodUnitPrice: 262.5, foodQuantityIncrement: 2,
        foodMinimumQuantity: 2, foodProductType: 'baked',
        foodMetadata: { ingredients: ['flour', 'sugar'] },
      }),
    }));
  });

  it('returns 404 for another seller product or promotion instead of allowing a cross-vendor write', async () => {
    db.product.findFirst.mockResolvedValue(null);
    const product = await request(app)
      .patch('/api/v1/vendor/products/other-product')
      .set('Authorization', accessToken())
      .send({
        category_id: null, name: 'Hijack', slug: 'hijack', sku: null, price: 10,
        supplier_cost: null, weight_grams: null, seo_title: null, seo_description: null,
      });
    expect(product.status).toBe(404);
    expect(db.product.update).not.toHaveBeenCalled();

    db.promotion.findFirst.mockResolvedValue(null);
    const promotion = await request(app).delete('/api/v1/vendor/promotions/other-promo').set('Authorization', accessToken());
    expect(promotion.status).toBe(404);
    expect(db.promotion.delete).not.toHaveBeenCalled();
  });

  it('rejects a duplicate variant SKU and saves stock changes on the granular endpoint', async () => {
    db.productVariant.findFirst.mockResolvedValueOnce({ id: 'existing-variant' });
    const duplicate = await request(app)
      .post('/api/v1/vendor/products/' + productId + '/variants')
      .set('Authorization', accessToken())
      .send({ option_label: 'Size', option_value: 'Large', sku: 'SAME', price_override: 12, quantity: 1 });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('SKU_IN_USE');
    expect(db.productVariant.create).not.toHaveBeenCalled();

    const saved = await request(app)
      .post('/api/v1/vendor/products/' + productId + '/variants')
      .set('Authorization', accessToken())
      .send({ option_label: 'Size', option_value: 'Small', sku: 'SMALL', price_override: 10, quantity: 2 });
    expect(saved.status).toBe(201);
    expect(db.inventory.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ productId, variantId: 'variant-1', quantity: 2 }),
    }));
    expect(db.inventoryMovement.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ quantityDelta: 2, movementType: 'ADJUSTMENT' }),
    }));
  });

  it('rejects a vendor variant update for another seller product and reports stale edits', async () => {
    db.product.findFirst.mockResolvedValueOnce(null);
    const foreign = await request(app)
      .patch('/api/v1/vendor/products/variants/variant-1')
      .set('Authorization', accessToken())
      .send({ product_id: productId, option_label: 'Size', option_value: 'Large', price_override: null, quantity: 1 });
    expect(foreign.status).toBe(404);
    expect(db.productVariant.updateMany).not.toHaveBeenCalled();

    db.productVariant.findFirst.mockResolvedValueOnce({ id: 'variant-1' });
    db.productVariant.updateMany.mockResolvedValueOnce({ count: 0 });
    db.productVariant.findFirst.mockResolvedValueOnce({
      id: 'variant-1', productId, isActive: true, updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    });
    const stale = await request(app)
      .patch('/api/v1/vendor/products/variants/variant-1')
      .set('Authorization', accessToken())
      .send({
        product_id: productId, option_label: 'Size', option_value: 'Large', price_override: null,
        quantity: 1, expected_updated_at: '2026-01-01T00:00:00.000Z',
      });
    expect(stale.status).toBe(409);
    expect(db.inventory.update).not.toHaveBeenCalled();
  });

  it('soft-deactivates a vendor variant without deleting inventory history', async () => {
    db.productVariant.findFirst.mockResolvedValueOnce({ id: 'variant-1' });
    db.productVariant.updateMany.mockResolvedValueOnce({ count: 1 });
    const response = await request(app)
      .patch('/api/v1/vendor/products/variants/variant-1/deactivate')
      .set('Authorization', accessToken())
      .send({ product_id: productId });
    expect(response.status).toBe(204);
    expect(db.productVariant.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { isActive: false },
    }));
    expect(db.productVariant.delete).not.toHaveBeenCalled();
    expect(db.inventory.deleteMany).not.toHaveBeenCalled();
  });

  it('bounds bulk stock changes to 100 records and records a reason', async () => {
    const tooMany = await request(app)
      .post('/api/v1/vendor/inventory/bulk')
      .set('Authorization', accessToken())
      .send({ product_id: productId, changes: Array.from({ length: 101 }, () => ({ variant_id: null, quantity: 1 })), note: 'Restock' });
    expect(tooMany.status).toBe(400);

    db.productVariant.findFirst.mockResolvedValue({ id: 'variant-1' });
    const accepted = await request(app)
      .post('/api/v1/vendor/inventory/bulk')
      .set('Authorization', accessToken())
      .send({ product_id: productId, changes: [
        { variant_id: null, quantity: 1 },
        { variant_id: 'variant-1', quantity: 2 },
      ], note: 'Restock' });
    expect(accepted.status).toBe(200);
    expect(db.inventory.create).toHaveBeenCalledTimes(2);
    expect(db.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'UPDATE', entity: 'Inventory' }),
    }));
  });

  it('pages by order, caps pages at 12 and never returns customer contact or payment data', async () => {
    db.orderItem.groupBy
      .mockResolvedValueOnce([{ orderId }])
      .mockResolvedValueOnce([{ orderId }, { orderId: 'order-2' }]);
    db.orderItem.findMany.mockResolvedValue([
      {
        id: 'item-1', orderId: orderId, quantity: 1, unitPrice: 100, lineTotal: 100,
        productNameSnapshot: 'Test product', skuSnapshot: 'SKU', variantSnapshot: {},
        vendorFulfillmentStatus: 'PENDING', deliveryStatus: 'PENDING', createdAt: new Date(),
        order: { orderNumber: 'JT-1', createdAt: new Date(), orderStatus: 'CONFIRMED', confirmationStatus: 'CONFIRMED' },
      },
      {
        id: 'item-2', orderId: orderId, quantity: 2, unitPrice: 100, lineTotal: 200,
        productNameSnapshot: 'Second product', skuSnapshot: 'SKU-2', variantSnapshot: {},
        vendorFulfillmentStatus: 'PENDING', deliveryStatus: 'PENDING', createdAt: new Date(),
        order: { orderNumber: 'JT-1', createdAt: new Date(), orderStatus: 'CONFIRMED', confirmationStatus: 'CONFIRMED' },
      },
    ]);
    db.vendorPickup.findMany.mockResolvedValue([{ orderId, status: 'AWAITING_VENDOR' }]);
    const response = await request(app)
      .get('/api/v1/vendor/orders?page=0&page_size=12&status=all')
      .set('Authorization', accessToken());
    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(2);
    expect(response.body.items[0].total_orders).toBe(2);
    expect(response.body.items[0].pickup_status).toBe('awaiting_vendor');
    expect(db.orderItem.groupBy).toHaveBeenCalledWith(expect.objectContaining({ by: ['orderId'], take: 12, skip: 0 }));
    expect(db.orderItem.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ orderId: { in: [orderId] } }),
    }));
    expect(response.body.items[0]).not.toHaveProperty('customer_name');
    expect(response.body.items[0]).not.toHaveProperty('customer_phone');
    expect(response.body.items[0]).not.toHaveProperty('payment_method');
    expect(response.body.items[0]).not.toHaveProperty('delivery_location_name');

    const oversized = await request(app)
      .get('/api/v1/vendor/orders?page_size=13')
      .set('Authorization', accessToken());
    expect(oversized.status).toBe(400);
  });

  it('reports an order awaiting vendor dispatch when no pickup record exists', async () => {
    db.orderItem.groupBy
      .mockResolvedValueOnce([{ orderId }])
      .mockResolvedValueOnce([{ orderId }]);
    db.orderItem.findMany.mockResolvedValue([{
      id: 'item-1', orderId: orderId, quantity: 1, unitPrice: 100, lineTotal: 100,
      productNameSnapshot: 'Test product', skuSnapshot: 'SKU', variantSnapshot: {},
      vendorFulfillmentStatus: 'PENDING', deliveryStatus: 'PENDING', createdAt: new Date(),
      order: { orderNumber: 'JT-2', createdAt: new Date(), orderStatus: 'CONFIRMED', confirmationStatus: 'CONFIRMED' },
    }]);
    db.vendorPickup.findMany.mockResolvedValue([]);
    const response = await request(app)
      .get('/api/v1/vendor/orders')
      .set('Authorization', accessToken());
    expect(response.status).toBe(200);
    expect(response.body.items[0].pickup_status).toBe('awaiting_vendor');
  });

  it('keeps the guarded pickup message when an order is not confirmed', async () => {
    db.orderItem.findMany.mockResolvedValue([{
      id: 'item-1', vendorFulfillmentStatus: 'PENDING',
      order: { confirmationStatus: 'PENDING', orderStatus: 'PENDING' },
    }]);
    const response = await request(app)
      .post('/api/v1/vendor/orders/' + orderId + '/ready')
      .set('Authorization', accessToken())
      .send({ note: 'Ready' });
    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe('Vendor product must be collected by JTBazar before it can be scheduled for customer delivery.');
    expect(db.vendorPickup.upsert).not.toHaveBeenCalled();
  });

  it('scopes case replies and evidence links to the seller own cases', async () => {
    db.case.findFirst.mockResolvedValue(null);
    const deniedReply = await request(app)
      .post('/api/v1/vendor/cases/' + caseId + '/reply')
      .set('Authorization', accessToken())
      .send({ seller_response: 'Checked' });
    expect(deniedReply.status).toBe(404);

    db.case.findFirst.mockResolvedValue({ id: caseId, status: 'OPEN' });
    const replied = await request(app)
      .post('/api/v1/vendor/cases/' + caseId + '/reply')
      .set('Authorization', accessToken())
      .send({ seller_response: 'Checked' });
    expect(replied.status).toBe(200);

    const path = `${buyerId}/evidence.png`;
    db.case.findMany.mockResolvedValue([{ id: caseId, buyerId, evidence: [path] }]);
    const signed = await request(app)
      .get('/api/v1/vendor/case-evidence-url?path=' + encodeURIComponent(path))
      .set('Authorization', accessToken());
    expect(signed.status).toBe(200);
    expect(signed.body.url).toContain('/files/signed?bucket=complaint-evidence');
    expect(db.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'VIEW_VENDOR_DOCUMENT' }),
    }));

    const foreign = await request(app)
      .get('/api/v1/vendor/case-evidence-url?path=' + encodeURIComponent(`${otherUserId}/evidence.png`))
      .set('Authorization', accessToken());
    expect(foreign.status).toBe(403);
  });

  it('forces shop-only pending promotions and rejects unknown positions', async () => {
    const invalid = await request(app)
      .post('/api/v1/vendor/promotions')
      .set('Authorization', accessToken())
      .send({ title: 'Sale', display_position: 'homepage' });
    expect(invalid.status).toBe(400);

    const valid = await request(app)
      .post('/api/v1/vendor/promotions')
      .set('Authorization', accessToken())
      .send({ title: 'Sale', display_position: 'shop_top', discount_percent: null, start_date: null, end_date: null, banner_image_url: null });
    expect(valid.status).toBe(201);
    expect(db.promotion.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        sellerId,
        status: 'PENDING_REVIEW',
        isPlatformWide: false,
        displayPosition: 'SHOP_TOP',
      }),
    }));
  });

  it('submits homepage requests using the authenticated vendor and local owned artwork', async () => {
    db.storageObject.findFirst.mockResolvedValue({ id: 'storage-1', mimeType: 'image/png' });
    storage.readUpload.mockResolvedValue({ buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), mimeType: 'image/png' });
    db.vendorBannerRequest.create.mockResolvedValue({
      id: 'banner-request-1', sellerId, title: 'Summer picks', description: 'A seasonal homepage offer',
      desktopImageUrl: `/files/shop-images/${userId}/banner.webp`, mobileImageUrl: null,
      ctaText: 'Shop now', ctaDestination: '/shop/summer', placement: 'HERO_BANNER',
      startsAt: new Date('2026-12-10T00:00:00.000Z'), endsAt: new Date('2026-12-15T00:00:00.000Z'),
      campaignId: null, productIds: [], vendorNotes: null, status: 'SUBMITTED', adminFeedback: null,
      reviewedAt: null, createdAt: new Date(), events: [], resultingPromotion: null,
    });
    const response = await request(app).post('/api/v1/vendor/banner-requests')
      .set('Authorization', accessToken())
      .send({
        title: 'Summer picks', description: 'A seasonal homepage offer',
        desktop_image_url: `/files/shop-images/${userId}/banner.webp`, mobile_image_url: null,
        cta_text: 'Shop now', cta_destination: '/shop/summer', placement: 'hero_banner',
        starts_at: '2026-12-10T00:00:00.000Z', ends_at: '2026-12-15T00:00:00.000Z', product_ids: [],
      });
    expect(response.status).toBe(201);
    expect(db.vendorBannerRequest.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ sellerId, createdById: userId, status: 'SUBMITTED' }),
    }));
    expect(db.storageObject.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ ownerUserId: userId, bucket: 'shop-images' }) }));
  });

  it('allows a vendor to edit and resubmit a pending homepage request', async () => {
    const requestId = '77777777-7777-4777-8777-777777777777';
    const existing = {
      id: requestId,
      sellerId,
      title: 'Old banner',
      description: 'Old description',
      desktopImageUrl: `/files/shop-images/${userId}/banner.webp`,
      mobileImageUrl: null,
      ctaText: 'Shop now',
      ctaDestination: '/shop',
      placement: 'HERO_BANNER',
      startsAt: new Date('2026-12-10T00:00:00.000Z'),
      endsAt: new Date('2026-12-15T00:00:00.000Z'),
      campaignId: null,
      productIds: [],
      vendorNotes: null,
      status: 'SUBMITTED',
      adminFeedback: null,
      reviewedAt: null,
      createdAt: new Date(),
      events: [],
      resultingPromotion: null,
    };
    db.vendorBannerRequest.findFirst.mockResolvedValue(existing);
    db.vendorBannerRequest.update.mockResolvedValue({
      ...existing,
      title: 'Updated banner',
      status: 'SUBMITTED',
    });
    db.storageObject.findFirst.mockResolvedValue({ id: 'storage-1', mimeType: 'image/png' });
    storage.readUpload.mockResolvedValue({
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      mimeType: 'image/png',
    });

    const response = await request(app)
      .patch(`/api/v1/vendor/banner-requests/${requestId}`)
      .set('Authorization', accessToken())
      .send({
        title: 'Updated banner',
        description: 'Updated campaign message',
        desktop_image_url: `/files/shop-images/${userId}/banner.webp`,
        mobile_image_url: null,
        cta_text: 'Shop now',
        cta_destination: '/shop',
        placement: 'hero_banner',
        starts_at: '2026-12-10T00:00:00.000Z',
        ends_at: '2026-12-15T00:00:00.000Z',
        product_ids: [],
      });

    expect(response.status).toBe(200);
    expect(db.vendorBannerRequest.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: requestId },
      data: expect.objectContaining({ title: 'Updated banner', status: 'SUBMITTED' }),
    }));
    expect(db.vendorBannerRequestEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        requestId,
        action: 'RESUBMITTED',
        fromStatus: 'SUBMITTED',
        toStatus: 'SUBMITTED',
      }),
    }));
  });

  it('rejects external CTAs for vendor homepage banner requests', async () => {
    const response = await request(app).post('/api/v1/vendor/banner-requests')
      .set('Authorization', accessToken())
      .send({
        title: 'Summer picks', description: 'Offer', desktop_image_url: `/files/shop-images/${userId}/banner.webp`,
        cta_text: 'Visit', cta_destination: 'https://example.com', placement: 'hero_banner',
        starts_at: '2026-12-10T00:00:00.000Z', ends_at: '2026-12-15T00:00:00.000Z', product_ids: [],
      });
    expect(response.status).toBe(400);
    expect(db.vendorBannerRequest.create).not.toHaveBeenCalled();
  });

  it('rejects banner uploads whose stored bytes do not match their declared image MIME type', async () => {
    db.storageObject.findFirst.mockResolvedValue({ id: 'storage-1', mimeType: 'image/png' });
    storage.readUpload.mockResolvedValue({ buffer: Buffer.from('not a PNG'), mimeType: 'image/png' });
    const response = await request(app).post('/api/v1/vendor/banner-requests')
      .set('Authorization', accessToken())
      .send({
        title: 'Summer picks', description: 'Offer', desktop_image_url: `/files/shop-images/${userId}/banner.webp`,
        cta_text: 'Shop now', cta_destination: '/shop', placement: 'hero_banner',
        starts_at: '2026-12-10T00:00:00.000Z', ends_at: '2026-12-15T00:00:00.000Z', product_ids: [],
      });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_FILE_TYPE');
    expect(db.vendorBannerRequest.create).not.toHaveBeenCalled();
  });

  it('queues a seller support email through the transactional outbox', async () => {
    const response = await request(app)
      .post('/api/v1/vendor/support/tickets')
      .set('Authorization', accessToken())
      .send({ subject: 'Need help', message: 'Please assist' });
    expect(response.status).toBe(201);
    expect(db.notificationOutbox.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        dedupeKey: 'support-ticket:ticket-1:created',
        recipientEmail: 'seller@example.com',
        payload: expect.objectContaining({ ticket_kind: 'seller', event: 'support_ticket_created' }),
      }),
    }));
  });

  it('keeps uploads and signed links inside the caller-owned path', async () => {
    const foreign = await request(app)
      .post('/api/v1/vendor/uploads')
      .set('Authorization', accessToken())
      .send({ bucket: 'shop-images', key: `${otherUserId}/x.png`, mime_type: 'image/png', base64: 'aGVsbG8=' });
    expect(foreign.status).toBe(403);
    expect(storage.saveBase64Upload).not.toHaveBeenCalled();

    const accepted = await request(app)
      .post('/api/v1/vendor/uploads')
      .set('Authorization', accessToken())
      .send({ bucket: 'shop-images', key: `${userId}/x.png`, mime_type: 'image/png', base64: 'aGVsbG8=' });
    expect(accepted.status).toBe(201);
    expect(storage.saveBase64Upload).toHaveBeenCalled();

    const signed = await request(app)
      .get('/api/v1/vendor/file-url?bucket=vendor-documents&path=' + encodeURIComponent(`${userId}/doc.pdf`))
      .set('Authorization', accessToken());
    expect(signed.status).toBe(200);
    expect(signed.body.url).toContain('/files/signed?bucket=vendor-documents');
  });
});
