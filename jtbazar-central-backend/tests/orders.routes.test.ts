import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const tx = {
  $executeRaw: vi.fn(),
  $queryRaw: vi.fn(),
  order: { create: vi.fn() },
  suborder: { create: vi.fn() },
  orderItem: { create: vi.fn(), findFirst: vi.fn(), findMany: vi.fn() },
  user: { findUniqueOrThrow: vi.fn() },
  address: { findFirst: vi.fn() },
  appSetting: { findUnique: vi.fn() },
  product: { findMany: vi.fn(), findUnique: vi.fn(), findUniqueOrThrow: vi.fn() },
  productVariant: { findMany: vi.fn() },
  inventory: { findMany: vi.fn(), updateMany: vi.fn() },
  productCampaign: { findMany: vi.fn() },
  sellerProfile: { findUnique: vi.fn() },
  inventoryMovement: { create: vi.fn() },
  paymentTransaction: { create: vi.fn() },
  notification: { create: vi.fn() },
  notificationOutbox: { create: vi.fn() },
  driverAssignment: { findUnique: vi.fn() },
  deliveryOtpSecret: { findUnique: vi.fn(), upsert: vi.fn() },
};

vi.mock('../src/config/database', () => ({
  checkDatabase: vi.fn(),
  disconnectDatabase: vi.fn(),
  prisma: {
    $transaction: vi.fn(),
    $executeRaw: vi.fn(),
    refreshToken: { findFirst: vi.fn() },
    appSetting: { findUnique: vi.fn() },
    user: { findUniqueOrThrow: vi.fn() },
    address: { findFirst: vi.fn() },
    order: { findFirst: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
    suborder: { create: vi.fn() },
    orderItem: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn() },
    product: { findMany: vi.fn(), findUnique: vi.fn() },
    productVariant: { findMany: vi.fn() },
    inventory: { findMany: vi.fn() },
    productCampaign: { findMany: vi.fn() },
    sellerProfile: { findUnique: vi.fn() },
    productMedia: { findMany: vi.fn() },
    deliveryOtpSecret: { findMany: vi.fn() },
    driverAssignment: { findUnique: vi.fn() },
    case: { findMany: vi.fn(), create: vi.fn() },
    review: { findMany: vi.fn(), create: vi.fn() },
    notificationOutbox: { create: vi.fn() },
  },
}));

import { prisma } from '../src/config/database';
import { createApp } from '../src/app';
import { signAccessToken } from '../src/modules/auth/tokens';

const db = prisma as unknown as Record<string, any>;
const app = createApp();
const userId = '77777777-7777-4777-8777-777777777777';
const orderId = '88888888-8888-4888-8888-888888888888';
const itemId = '99999999-9999-4999-8999-999999999999';
const productId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const otherProductId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const variantId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const addressId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const sellerId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const orderNumber = 'JT-20261130-TEST1234';

let pricing: unknown = null;
let deliveryFee: unknown = 250;

function auth() {
  return `Bearer ${signAccessToken({
    userId,
    sessionId: 'order-session',
    roles: ['CUSTOMER'],
    aal: 'aal2',
    mfaVerified: true,
  })}`;
}

function placeOrderBody(overrides: Record<string, unknown> = {}) {
  return {
    customer_name: 'Buyer',
    customer_phone: '03001234567',
    customer_email: 'buyer@example.com',
    shipping_address: {
      recipient_name: 'Buyer',
      phone: '03001234567',
      address_line_1: 'Street 1',
      city: 'Lahore',
    },
    items: [{ product_id: productId, quantity: 2 }],
    idempotency_key: 'idempotency-key-123',
    delivery_lat: 31.5204,
    delivery_lng: 74.3587,
    ...overrides,
  };
}

function productRow(overrides: Record<string, unknown> = {}) {
  return {
    id: productId,
    slug: 'notebook',
    name: 'Notebook',
    shortDescription: 'A notebook',
    price: 100,
    discountPercent: 0,
    sku: 'SKU-1',
    sellerId: null,
    seller: null,
    categoryId: null,
    publicationStatus: 'PUBLISHED',
    moderationStatus: 'APPROVED',
    vendorHidden: false,
    stockVerificationStatus: null,
    vendorLocked: false,
    shopIsOpen: true,
    trackInventory: false,
    isDailyItem: false,
    dailyStatus: null,
    dailyAvailableOn: null,
    dailyAvailableQuantity: 0,
    dailyMinimumQuantity: 1,
    foodSellingUnit: null,
    foodUnitPrice: null,
    foodQuantityIncrement: null,
    foodMinimumQuantity: 0,
    commissionPercent: 0,
    ...overrides,
  };
}

function appSettingValue(key: string) {
  if (key === 'store.delivery_fee') return { value: deliveryFee };
  if (key === 'store.free_delivery_enabled') return { value: false };
  if (key === 'store.cod_enabled') return { value: true };
  if (key === 'store.delivery_pricing') return pricing ? { value: pricing } : null;
  return null;
}

function savedAddressRow() {
  return {
    id: addressId,
    recipientName: 'Saved Buyer',
    phone: '03009876543',
    line1: 'Saved Street 2',
    line2: 'Suite 3',
    city: 'Karachi',
    province: 'Sindh',
    postalCode: '74000',
    deliveryInstructions: 'Leave at gate',
    locationLabel: 'Home',
    latitude: 24.8607,
    longitude: 67.0011,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  pricing = null;
  deliveryFee = 250;
  db.$transaction.mockImplementation(async (input: unknown) =>
    typeof input === 'function' ? input(tx) : Promise.all(input as unknown[]),
  );
  db.refreshToken.findFirst.mockResolvedValue({
    aal: 'aal2',
    mfaVerified: true,
    expiresAt: new Date(Date.now() + 3_600_000),
    user: { status: 'ACTIVE' },
  });
  db.appSetting.findUnique.mockImplementation(async ({ where }: { where: { key: string } }) => appSettingValue(where.key));
  tx.appSetting.findUnique.mockImplementation(async ({ where }: { where: { key: string } }) => appSettingValue(where.key));
  db.user.findUniqueOrThrow.mockResolvedValue({ id: userId, email: 'buyer@example.com' });
  tx.user.findUniqueOrThrow.mockResolvedValue({ id: userId, email: 'buyer@example.com' });
  db.address.findFirst.mockResolvedValue(null);
  tx.address.findFirst.mockResolvedValue(null);
  db.order.findFirst.mockResolvedValue(null);
  db.order.findMany.mockResolvedValue([]);
  db.order.findUnique.mockResolvedValue(null);
  tx.product.findMany.mockResolvedValue([productRow()]);
  tx.product.findUnique.mockResolvedValue({ trackInventory: false });
  tx.product.findUniqueOrThrow.mockResolvedValue({ trackInventory: false });
  tx.productVariant.findMany.mockResolvedValue([]);
  tx.inventory.findMany.mockResolvedValue([]);
  tx.inventory.updateMany.mockResolvedValue({ count: 1 });
  tx.$executeRaw.mockResolvedValue(1);
  tx.$queryRaw.mockResolvedValue([]);
  tx.driverAssignment.findUnique.mockResolvedValue({ status: 'PICKED_UP' });
  tx.deliveryOtpSecret.findUnique.mockResolvedValue(null);
  tx.deliveryOtpSecret.upsert.mockResolvedValue({ id: 'delivery-otp' });
  tx.productCampaign.findMany.mockResolvedValue([]);
  tx.sellerProfile.findUnique.mockResolvedValue(null);
  db.product.findMany.mockResolvedValue([productRow()]);
  db.product.findUnique.mockResolvedValue({ sellerId: null });
  db.productVariant.findMany.mockResolvedValue([]);
  db.inventory.findMany.mockResolvedValue([]);
  db.productCampaign.findMany.mockResolvedValue([]);
  db.productMedia.findMany.mockResolvedValue([]);
  db.orderItem.findFirst.mockResolvedValue({ id: itemId, orderId, sellerId: null });
  db.deliveryOtpSecret.findMany.mockResolvedValue([]);
  db.case.findMany.mockResolvedValue([]);
  db.review.findMany.mockResolvedValue([]);

  tx.order.create.mockResolvedValue({
    id: orderId,
    orderNumber,
    subtotal: 200,
    discountAmount: 0,
    deliveryFee: 250,
    total: 450,
  });
  tx.suborder.create.mockResolvedValue({ id: 'suborder-id' });
  tx.orderItem.create.mockResolvedValue({ id: itemId });
  tx.inventoryMovement.create.mockResolvedValue({});
  tx.paymentTransaction.create.mockResolvedValue({});
  tx.notification.create.mockResolvedValue({});
  tx.notificationOutbox.create.mockResolvedValue({});
});

describe('Order API contracts', () => {
  it('rejects non-website checkout calls with the legacy guard message', async () => {
    const response = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody({ platform: 'android' }));
    expect(response.status).toBe(400);
    expect(JSON.stringify(response.body)).toContain('This checkout endpoint is reserved for the website.');
    expect(tx.order.create).not.toHaveBeenCalled();
  });

  it('enforces the 50-line and 99-quantity checkout limits and requires a key', async () => {
    const tooManyUnits = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody({ items: [{ product_id: productId, quantity: 100 }] }));
    expect(tooManyUnits.status).toBe(400);

    const tooManyLines = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody({ items: Array.from({ length: 51 }, () => ({ product_id: productId, quantity: 1 })) }));
    expect(tooManyLines.status).toBe(400);

    const missingKey = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody({ idempotency_key: undefined }));
    expect(missingKey.status).toBe(400);
    expect(tx.order.create).not.toHaveBeenCalled();
  });

  it('places a website COD order with server-derived fee, breakdown and no client-controlled payment', async () => {
    const response = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody({
        payment_method: 'CARD',
        payment_status: 'PAID',
        total: 1,
        discount_amount: 9999,
      }));
    expect(response.status).toBe(201);
    expect(response.body).toEqual(expect.objectContaining({
      orderNumber: expect.stringMatching(/^JT-\d{8}-[A-F0-9]{8}$/),
      isNewOrder: true,
      subtotal: 200,
      discountAmount: 0,
      deliveryFee: 250,
      total: 450,
    }));
    expect(response.body.breakdown).toEqual(expect.objectContaining({
      item_subtotal: 200,
      discount_amount: 0,
      delivery_fee: 250,
      total: 450,
      currency: 'PKR',
    }));
    expect(response.body.breakdown.delivery).toEqual(expect.objectContaining({
      pricing_mode: 'standard',
      delivery_fee: 250,
    }));
    expect(response.body.code).toBeUndefined();
    expect(response.body.otp).toBeUndefined();
    expect(response.body.delivery_otp).toBeUndefined();

    expect(tx.order.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        source: 'WEBSITE',
        platform: 'website',
        customerId: userId,
        paymentMethod: 'COD',
        paymentStatus: 'PENDING',
        subtotal: 200,
        discountAmount: 0,
        deliveryFee: 250,
        total: 450,
        idempotencyFingerprint: expect.stringMatching(/^[a-f0-9]{64}$/),
      }),
    }));
    expect(tx.suborder.create).toHaveBeenCalledTimes(1);
    expect(tx.suborder.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        ownerKey: 'PLATFORM',
        itemSubtotal: 200,
        deliveryFeeAllocated: 250,
        codExpectedAmount: 450,
        total: 450,
        itemCount: 2,
      }),
    }));
    expect(tx.paymentTransaction.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        provider: 'COD',
        amount: 450,
        status: 'PENDING',
        safeMetadata: expect.objectContaining({ expected_cod_amount: 450 }),
      }),
    }));
  });

  it('uses the owned saved address as an immutable snapshot instead of client text', async () => {
    tx.address.findFirst.mockResolvedValueOnce(savedAddressRow());
    const response = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody({ address_id: addressId }));
    expect(response.status).toBe(201);
    expect(tx.address.findFirst).toHaveBeenCalledWith({
      where: { id: addressId, userId },
      select: {
        recipientName: true,
        phone: true,
        line1: true,
        line2: true,
        city: true,
        province: true,
        postalCode: true,
        deliveryInstructions: true,
        locationLabel: true,
        latitude: true,
        longitude: true,
      },
    });
    expect(tx.order.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        customerId: userId,
        shippingAddress: {
          recipient_name: 'Saved Buyer',
          phone: '03009876543',
          address_line_1: 'Saved Street 2',
          address_line_2: 'Suite 3',
          city: 'Karachi',
          province: 'Sindh',
          postal_code: '74000',
          delivery_instructions: 'Leave at gate',
          location_label: 'Home',
          latitude: 24.8607,
          longitude: 67.0011,
        },
      }),
    }));
  });

  it('rejects another customer address id before creating an order', async () => {
    tx.address.findFirst.mockResolvedValueOnce(null);
    const response = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody({ address_id: addressId }));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('ADDRESS_NOT_OWNED');
    expect(tx.order.create).not.toHaveBeenCalled();
  });

  it('validates saved address ids in checkout payloads', async () => {
    const response = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody({ address_id: 'not-a-uuid' }));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(tx.order.create).not.toHaveBeenCalled();
  });

  it('replays the original result for the same key and payload but conflicts on a changed payload', async () => {
    const body = placeOrderBody();
    const first = await request(app).post('/api/v1/orders').set('Authorization', auth()).send(body);
    expect(first.status).toBe(201);
    expect(tx.order.create).toHaveBeenCalledTimes(1);

    const fingerprint = tx.order.create.mock.calls[0]![0].data.idempotencyFingerprint;
    db.order.findFirst.mockResolvedValue({
      id: orderId,
      orderNumber,
      subtotal: 200,
      discountAmount: 0,
      deliveryFee: 250,
      total: 450,
      pricingBreakdown: first.body.breakdown,
      idempotencyResponse: first.body,
      idempotencyFingerprint: fingerprint,
    });

    const replay = await request(app).post('/api/v1/orders').set('Authorization', auth()).send(body);
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual({ ...first.body, isNewOrder: false });

    const changed = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody({ items: [{ product_id: otherProductId, quantity: 1 }] }));
    expect(changed.status).toBe(409);
    expect(changed.body.error.code).toBe('IDEMPOTENCY_KEY_REUSE');
    expect(tx.order.create).toHaveBeenCalledTimes(1);
  });

  it('creates one suborder per fulfilment owner and allocates the combined delivery fee once', async () => {
    tx.product.findMany.mockResolvedValue([
      productRow({
        id: productId,
        sellerId,
        seller: { id: sellerId, status: 'APPROVED', vendorLocked: false, shopIsOpen: true, shopName: 'Vendor One' },
      }),
      productRow({ id: otherProductId, slug: 'pen', name: 'Pen', sku: 'SKU-2', sellerId: null, seller: null }),
    ]);
    tx.suborder.create
      .mockResolvedValueOnce({ id: 'suborder-seller' })
      .mockResolvedValueOnce({ id: 'suborder-platform' });

    const response = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody({
        items: [
          { product_id: productId, quantity: 1 },
          { product_id: otherProductId, quantity: 2 },
        ],
      }));
    expect(response.status).toBe(201);
    expect(response.body.breakdown.suborders).toHaveLength(2);
    const calls = tx.suborder.create.mock.calls.map((call: any) => call[0].data);
    expect(calls).toEqual(expect.arrayContaining([
      expect.objectContaining({ ownerKey: sellerId, ownerType: 'SELLER' }),
      expect.objectContaining({ ownerKey: 'PLATFORM', ownerType: 'PLATFORM' }),
    ]));
    const allocated = calls.map((call: any) => call.deliveryFeeAllocated);
    expect(allocated.filter((value: number) => value === 250)).toHaveLength(1);
    expect(allocated.filter((value: number) => value === 0)).toHaveLength(1);

    const itemCalls = tx.orderItem.create.mock.calls.map((call: any) => call[0].data);
    expect(itemCalls.find((item: any) => item.sellerId === sellerId).suborderId).toBe('suborder-seller');
    expect(itemCalls.find((item: any) => item.sellerId === null).suborderId).toBe('suborder-platform');
  });

  it('rounds decimal product and variant prices half-up at the line boundary', async () => {
    tx.product.findMany.mockResolvedValue([
      productRow({ id: productId, price: '10.005', discountPercent: 0 }),
      productRow({
        id: otherProductId,
        slug: 'decimal-variant',
        name: 'Decimal variant',
        price: 100,
        discountPercent: '7.5',
      }),
    ]);
    tx.productVariant.findMany.mockResolvedValue([{
      id: variantId,
      productId: otherProductId,
      priceOverride: '12.345',
      isActive: true,
      sku: 'SKU-DECIMAL',
      optionLabel: 'Size',
      optionValue: 'A4',
    }]);

    const response = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody({
        items: [
          { product_id: productId, quantity: 3 },
          { product_id: otherProductId, variant_id: variantId, quantity: 2 },
        ],
      }));
    expect(response.status).toBe(201);
    expect(response.body.subtotal).toBe(54.73);
    expect(response.body.discountAmount).toBe(1.85);
    expect(response.body.deliveryFee).toBe(250);
    expect(response.body.total).toBe(302.88);
    expect(response.body.breakdown.lines).toEqual(expect.arrayContaining([
      expect.objectContaining({ unit_price: 10.01, gross_line_total: 30.03, line_total: 30.03 }),
      expect.objectContaining({ unit_price: 11.43, gross_line_total: 24.7, discount: 1.85, line_total: 22.85 }),
    ]));

    const orderData = tx.order.create.mock.calls[0]![0].data;
    expect(orderData.subtotal).toBe(54.73);
    expect(orderData.discountAmount).toBe(1.85);
    expect(orderData.total).toBe(302.88);
    expect(tx.paymentTransaction.create.mock.calls[0]![0].data.amount).toBe(302.88);
  });

  it('reconciles decimal multi-vendor totals, combined fee and COD expectations exactly', async () => {
    deliveryFee = '123.455';
    tx.product.findMany.mockResolvedValue([
      productRow({
        id: productId,
        sellerId,
        seller: { id: sellerId, status: 'APPROVED', vendorLocked: false, shopIsOpen: true, shopName: 'Vendor One' },
        price: '7.995',
        discountPercent: 0,
      }),
      productRow({
        id: otherProductId,
        slug: 'decimal-platform',
        name: 'Decimal platform',
        sellerId: null,
        seller: null,
        price: '19.995',
        discountPercent: '10',
      }),
    ]);
    tx.suborder.create
      .mockResolvedValueOnce({ id: 'suborder-decimal-seller' })
      .mockResolvedValueOnce({ id: 'suborder-decimal-platform' });

    const response = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody({
        items: [
          { product_id: productId, quantity: 2 },
          { product_id: otherProductId, quantity: 2 },
        ],
      }));
    expect(response.status).toBe(201);
    expect(response.body.subtotal).toBe(56);
    expect(response.body.discountAmount).toBe(4);
    expect(response.body.deliveryFee).toBe(123.46);
    expect(response.body.total).toBe(175.46);

    const suborders = tx.suborder.create.mock.calls.map((call: any) => call[0].data);
    const allocated = suborders.reduce((sum: number, row: any) => sum + row.deliveryFeeAllocated, 0);
    const expectedCod = suborders.reduce((sum: number, row: any) => sum + row.codExpectedAmount, 0);
    const totals = suborders.reduce((sum: number, row: any) => sum + row.total, 0);
    expect(allocated).toBe(123.46);
    expect(expectedCod).toBe(175.46);
    expect(totals).toBe(175.46);
    expect(tx.paymentTransaction.create.mock.calls[0]![0].data.amount).toBe(175.46);
    expect(tx.paymentTransaction.create.mock.calls[0]![0].data.safeMetadata.expected_cod_amount).toBe(175.46);
  });

  it('rejects insufficient stock before creating anything and uses a conditional stock update', async () => {
    const unavailable = productRow({ trackInventory: true });
    tx.product.findMany.mockResolvedValue([unavailable]);
    tx.inventory.findMany.mockResolvedValue([{ productId, variantId: null, quantity: 1 }]);

    const stale = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody({ items: [{ product_id: productId, quantity: 2 }] }));
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('INSUFFICIENT_STOCK');
    expect(tx.order.create).not.toHaveBeenCalled();
    expect(tx.inventory.updateMany).not.toHaveBeenCalled();

    tx.inventory.findMany.mockResolvedValue([{ productId, variantId: null, quantity: 2 }]);
    tx.product.findUnique.mockResolvedValueOnce({ trackInventory: true });
    tx.inventory.updateMany.mockResolvedValueOnce({ count: 0 });
    tx.$executeRaw.mockResolvedValueOnce(0);
    const raced = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody({ items: [{ product_id: productId, quantity: 2 }] }));
    expect(raced.status).toBe(409);
    expect(raced.body.error.code).toBe('INSUFFICIENT_STOCK');
    expect(tx.$executeRaw).toHaveBeenCalled();
    expect(tx.inventoryMovement.create).not.toHaveBeenCalled();
    expect(tx.paymentTransaction.create).not.toHaveBeenCalled();
  });

  it('refuses checkout when COD is disabled server-side', async () => {
    tx.appSetting.findUnique.mockImplementation(async ({ where }: { where: { key: string } }) =>
      where.key === 'store.cod_enabled' ? { value: false } : appSettingValue(where.key));
    const response = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody());
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('COD_DISABLED');
    expect(tx.order.create).not.toHaveBeenCalled();
  });

  it('rejects a stale expected price with reviewable changes', async () => {
    const response = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody({
        expected_lines: [{ product_id: productId, variant_id: null, quantity: 2, unit_price: 50 }],
      }));
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('PRICE_CHANGED');
    expect(response.body.error.details.changes[0]).toEqual(expect.objectContaining({
      product_id: productId,
      reason: 'price_changed',
      current_unit_price: 100,
    }));
    expect(tx.order.create).not.toHaveBeenCalled();
  });

  it('accepts a lower server price without stale-price review failure', async () => {
    const response = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody({
        expected_lines: [{ product_id: productId, variant_id: null, quantity: 2, unit_price: 150 }],
      }));
    expect(response.status).toBe(201);
    expect(response.body.total).toBe(450);
    expect(tx.order.create).toHaveBeenCalledTimes(1);
  });

  it('requires a verified server quote token for distance-based checkout', async () => {
    pricing = {
      origin_lat: 33.6844,
      origin_lng: 73.0479,
      slabs: [{ max_km: 5, fee: 180 }, { max_km: 10, fee: 350 }],
    };
    const coords = { delivery_lat: 33.7200, delivery_lng: 73.1000 };
    const quoted = await request(app)
      .get('/api/v1/orders/delivery-quote?lat=33.7200&lng=73.1000')
      .set('Authorization', auth());
    expect(quoted.status).toBe(200);
    expect(typeof quoted.body.token).toBe('string');

    const missing = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody({ ...coords, idempotency_key: 'quote-missing-key' }));
    expect(missing.status).toBe(409);
    expect(missing.body.error.code).toBe('DELIVERY_QUOTE_REQUIRED');

    const valid = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody({
        ...coords,
        idempotency_key: 'quote-valid-key',
        delivery_quote_token: quoted.body.token,
      }));
    expect(valid.status).toBe(201);
    expect(valid.body.deliveryFee).toBe(350);
    expect(valid.body.total).toBe(550);

    // A refreshed short-lived quote is not a changed business payload, so the
    // same idempotency key must still replay the original order.
    const refreshedQuote = await request(app)
      .get('/api/v1/orders/delivery-quote?lat=33.7200&lng=73.1000')
      .set('Authorization', auth());
    db.order.findFirst.mockResolvedValueOnce({
      id: orderId,
      orderNumber,
      subtotal: valid.body.subtotal,
      discountAmount: valid.body.discountAmount,
      deliveryFee: valid.body.deliveryFee,
      total: valid.body.total,
      pricingBreakdown: valid.body.breakdown,
      idempotencyResponse: valid.body,
      idempotencyFingerprint: tx.order.create.mock.calls.at(-1)![0].data.idempotencyFingerprint,
    });
    const replayWithFreshQuote = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody({
        ...coords,
        idempotency_key: 'quote-valid-key',
        delivery_quote_token: refreshedQuote.body.token,
      }));
    expect(replayWithFreshQuote.status).toBe(200);
    expect(replayWithFreshQuote.body.isNewOrder).toBe(false);

    const alteredToken = `${quoted.body.token.slice(0, -1)}X`;
    const altered = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody({
        ...coords,
        idempotency_key: 'quote-altered-key',
        delivery_quote_token: alteredToken,
      }));
    expect(altered.status).toBe(409);
    expect(altered.body.error.code).toBe('DELIVERY_QUOTE_INVALID');

    pricing = {
      origin_lat: 33.6844,
      origin_lng: 73.0479,
      slabs: [{ max_km: 5, fee: 180 }, { max_km: 10, fee: 360 }],
    };
    const changedConfig = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody({
        ...coords,
        idempotency_key: 'quote-config-key',
        delivery_quote_token: quoted.body.token,
      }));
    expect(changedConfig.status).toBe(409);
    expect(changedConfig.body.error.code).toBe('DELIVERY_CONFIG_CHANGED');
  });

  it('quotes distance-based fees from AppSetting slabs without a duplicate table', async () => {
    pricing = {
      origin_lat: 33.6844,
      origin_lng: 73.0479,
      slabs: [{ max_km: 5, fee: 180 }, { max_km: 10, fee: 350 }],
    };
    const response = await request(app)
      .get('/api/v1/orders/delivery-quote?lat=33.7200&lng=73.1000')
      .set('Authorization', auth());
    expect(response.status).toBe(200);
    expect(response.body.pricing_mode).toBe('distance');
    expect(response.body.delivery_fee).toBe(350);
    expect(Number(response.body.distance_km)).toBeGreaterThan(5);
    expect(typeof response.body.token).toBe('string');
    expect(response.body.valid_for_seconds).toBe(900);
  });

  it('blocks delivery beyond the final configured slab instead of repeating its price', async () => {
    pricing = {
      origin_lat: 33.6844,
      origin_lng: 73.0479,
      slabs: [{ max_km: 5, fee: 180 }, { max_km: 10, fee: 350 }],
    };
    const response = await request(app)
      .get('/api/v1/orders/delivery-quote?lat=33.7600&lng=73.1500')
      .set('Authorization', auth());
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('DELIVERY_UNAVAILABLE');
    expect(response.body.error.details.max_delivery_km).toBe(10);
  });

  it('rejects invalid coordinates before pricing delivery', async () => {
    const invalidRange = await request(app)
      .get('/api/v1/orders/delivery-quote?lat=91&lng=73')
      .set('Authorization', auth());
    expect(invalidRange.status).toBe(400);
    expect(invalidRange.body.error.code).toBe('VALIDATION_ERROR');

    const halfCoordinate = await request(app)
      .get('/api/v1/orders/delivery-quote?lat=33.7')
      .set('Authorization', auth());
    expect(halfCoordinate.status).toBe(400);
  });

  it('scopes order reads to the caller and hides other orders', async () => {
    const list = await request(app).get('/api/v1/orders').set('Authorization', auth());
    expect(list.status).toBe(200);
    expect(db.order.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { OR: [{ customerId: userId }, { customerId: null, customerEmail: 'buyer@example.com' }] },
    }));

    db.order.findFirst.mockResolvedValueOnce(null);
    const other = await request(app).get('/api/v1/orders/by-number/JT-OTHER').set('Authorization', auth());
    expect(other.status).toBe(200);
    expect(other.body.order).toBeNull();
  });

  it('keeps delivery OTP availability gated on driver pickup and never returns a code', async () => {
    db.order.findFirst.mockResolvedValueOnce({
      id: orderId,
      orderNumber,
      orderStatus: 'CONFIRMED',
      assignments: [{ status: 'ASSIGNED' }],
    });
    const response = await request(app)
      .post(`/api/v1/orders/${orderId}/delivery-otp/request`)
      .set('Authorization', auth());
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('DELIVERY_OTP_UNAVAILABLE');
    expect(response.body.error.message).toBe(
      'There is no active picked-up delivery for this order. OTP becomes available after the assigned driver picks up the parcel.',
    );
    const { traceId: _traceId, ...errorWithoutTrace } = response.body.error;
    expect(errorWithoutTrace).not.toHaveProperty('otp');
    expect(JSON.stringify(errorWithoutTrace)).not.toMatch(/\d{6}/);
  });

  it('filters delivery OTP eligibility by own order and picked-up assignment', async () => {
    db.deliveryOtpSecret.findMany.mockResolvedValueOnce([{ orderId }]);
    const response = await request(app)
      .post('/api/v1/orders/delivery-otp-eligible')
      .set('Authorization', auth())
      .send({ orderIds: [orderId, 'other'] });
    expect(response.status).toBe(200);
    expect(response.body.orderIds).toEqual([orderId]);
    expect(db.deliveryOtpSecret.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        orderId: { in: [orderId, 'other'] },
        assignment: { status: { in: ['PICKED_UP', 'DELIVERED'] } },
      }),
    }));
  });

  it('requires a delivered order item and evidence for returns', async () => {
    const noEvidence = await request(app)
      .post('/api/v1/orders/cases')
      .set('Authorization', auth())
      .send({
        order_id: orderId,
        order_item_id: itemId,
        case_type: 'return',
        reason: 'Damaged product',
      });
    expect(noEvidence.status).toBe(400);
    expect(noEvidence.body.error.code).toBe('EVIDENCE_REQUIRED');
    expect(noEvidence.body.error.message).toBe(
      'Returns must reference a delivered order item and include required evidence.',
    );

    db.order.findFirst.mockResolvedValueOnce({
      id: orderId,
      orderNumber,
      orderStatus: 'CONFIRMED',
    });
    const notDelivered = await request(app)
      .post('/api/v1/orders/cases')
      .set('Authorization', auth())
      .send({
        order_id: orderId,
        order_item_id: itemId,
        case_type: 'return',
        reason: 'Damaged product',
        evidence_path: `${userId}/${orderId}-proof.jpg`,
      });
    expect(notDelivered.status).toBe(400);
    expect(notDelivered.body.error.code).toBe('CASE_NOT_ELIGIBLE');
    expect(notDelivered.body.error.message).toBe(
      'Returns must reference a delivered order item and include required evidence.',
    );
  });

  it('requires a delivered order before accepting a review', async () => {
    db.order.findFirst.mockResolvedValueOnce({
      id: orderId,
      orderNumber,
      orderStatus: 'CONFIRMED',
    });
    const response = await request(app)
      .post('/api/v1/orders/reviews')
      .set('Authorization', auth())
      .send({ order_id: orderId, product_id: productId, rating: 5 });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('REVIEW_NOT_ELIGIBLE');
    expect(db.review.create).not.toHaveBeenCalled();
  });

  it('creates a hashed, encrypted, expiring delivery OTP for an active picked-up order', async () => {
    db.order.findFirst.mockResolvedValue({
      id: orderId,
      orderNumber,
      source: 'WEBSITE',
      assignments: [{ id: 'delivery-assignment', status: 'PICKED_UP' }],
    });

    const response = await request(app)
      .post(`/api/v1/orders/${orderId}/delivery-otp/request`)
      .set('Authorization', auth());

    expect(response.status).toBe(200);
    expect(response.body.accepted).toBe(true);
    expect(tx.deliveryOtpSecret.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { assignmentId: 'delivery-assignment' },
      create: expect.objectContaining({
        orderId,
        otpHash: expect.stringMatching(/^[a-f0-9]{64}$/),
        expiresAt: expect.any(Date),
      }),
    }));
    const outboxData = tx.notificationOutbox.create.mock.calls[0][0].data;
    expect(outboxData.payload).toEqual(expect.objectContaining({
      purpose: 'delivery',
      encryptedCode: expect.any(String),
      expiresInSeconds: 1800,
    }));
    expect(outboxData.payload).not.toHaveProperty('code');
  });
});
