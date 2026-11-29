import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const tx = {
  order: { create: vi.fn() },
  orderItem: { create: vi.fn() },
  product: { findUniqueOrThrow: vi.fn() },
  inventory: { updateMany: vi.fn() },
  inventoryMovement: { create: vi.fn() },
  paymentTransaction: { create: vi.fn() },
  notification: { create: vi.fn() },
  notificationOutbox: { create: vi.fn() },
};

vi.mock('../src/config/database', () => ({
  checkDatabase: vi.fn(),
  disconnectDatabase: vi.fn(),
  prisma: {
    $transaction: vi.fn(),
    refreshToken: { findFirst: vi.fn() },
    appSetting: { findUnique: vi.fn() },
    user: { findUniqueOrThrow: vi.fn() },
    order: { findFirst: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
    orderItem: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn() },
    product: { findMany: vi.fn(), findUnique: vi.fn() },
    productVariant: { findMany: vi.fn() },
    inventory: { findMany: vi.fn() },
    productCampaign: { findMany: vi.fn() },
    sellerProfile: { findUnique: vi.fn() },
    productMedia: { findMany: vi.fn() },
    deliveryOtpSecret: { findMany: vi.fn() },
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

let pricing: unknown = null;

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
    shipping_address: { recipient_name: 'Buyer', address_line_1: 'Street 1', city: 'Lahore' },
    items: [{ product_id: productId, quantity: 2 }],
    idempotency_key: 'idempotency-key-123',
    delivery_lat: 31.5204,
    delivery_lng: 74.3587,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  pricing = null;
  db.$transaction.mockImplementation(async (input: unknown) =>
    typeof input === 'function' ? input(tx) : Promise.all(input as unknown[]),
  );
  db.refreshToken.findFirst.mockResolvedValue({
    aal: 'aal2',
    mfaVerified: true,
    expiresAt: new Date(Date.now() + 3_600_000),
    user: { status: 'ACTIVE' },
  });
  db.appSetting.findUnique.mockImplementation(async ({ where }: { where: { key: string } }) => {
    if (where.key === 'store.delivery_fee') return { value: 250 };
    if (where.key === 'store.free_delivery_enabled') return { value: false };
    if (where.key === 'store.delivery_pricing') return pricing ? { value: pricing } : null;
    return null;
  });
  db.user.findUniqueOrThrow.mockResolvedValue({ id: userId, email: 'buyer@example.com' });
  db.order.findFirst.mockResolvedValue(null);
  db.order.findMany.mockResolvedValue([]);
  db.order.findUnique.mockResolvedValue(null);
  db.product.findMany.mockResolvedValue([{
    id: productId,
    slug: 'notebook',
    name: 'Notebook',
    shortDescription: 'A notebook',
    price: 100,
    discountPercent: 0,
    sku: 'SKU-1',
    sellerId: null,
    seller: null,
    publicationStatus: 'PUBLISHED',
    moderationStatus: 'APPROVED',
    vendorHidden: false,
    trackInventory: false,
    isDailyItem: false,
  }]);
  db.product.findUnique.mockResolvedValue({ sellerId: null });
  db.productVariant.findMany.mockResolvedValue([]);
  db.inventory.findMany.mockResolvedValue([]);
  db.productCampaign.findMany.mockResolvedValue([]);
  db.sellerProfile.findUnique.mockResolvedValue(null);
  db.productMedia.findMany.mockResolvedValue([]);
  db.orderItem.findFirst.mockResolvedValue({ id: itemId, orderId, sellerId: null });
  db.deliveryOtpSecret.findMany.mockResolvedValue([]);
  db.case.findMany.mockResolvedValue([]);
  db.review.findMany.mockResolvedValue([]);

  tx.order.create.mockResolvedValue({
    id: orderId,
    orderNumber: 'JT-20261129-TEST1234',
    subtotal: 200,
    deliveryFee: 250,
    total: 450,
  });
  tx.orderItem.create.mockResolvedValue({ id: itemId });
  tx.product.findUniqueOrThrow.mockResolvedValue({ trackInventory: false });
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

  it('enforces the 50-line and 99-quantity checkout limits', async () => {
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
  });

  it('places a website COD order with server-derived fee and no client-controlled payment', async () => {
    const response = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', auth())
      .send(placeOrderBody());
    expect(response.status).toBe(201);
    expect(response.body).toEqual(expect.objectContaining({
      orderId,
      isNewOrder: true,
      subtotal: 200,
      deliveryFee: 250,
      total: 450,
    }));
    expect(tx.order.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        source: 'WEBSITE',
        platform: 'website',
        customerId: userId,
        paymentMethod: 'COD',
        paymentStatus: 'PENDING',
        deliveryFee: 250,
      }),
    }));
    expect(response.body.code).toBeUndefined();
    expect(response.body.otp).toBeUndefined();
    expect(response.body.delivery_otp).toBeUndefined();
  });

  it('quotes distance-based fees from AppSetting slabs without a duplicate table', async () => {
    pricing = {
      origin_lat: 33.6844,
      origin_lng: 73.0479,
      slabs: [{ max_km: 5, fee: 180 }, { max_km: 10, fee: 350 }],
    };
    const response = await request(app)
      .get('/api/v1/orders/delivery-quote?lat=33.7600&lng=73.1500')
      .set('Authorization', auth());
    expect(response.status).toBe(200);
    expect(response.body.pricing_mode).toBe('distance');
    expect(response.body.delivery_fee).toBe(350);
    expect(Number(response.body.distance_km)).toBeGreaterThan(0);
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
      orderNumber: 'JT-20261129-TEST1234',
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
      orderNumber: 'JT-20261129-TEST1234',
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
      orderNumber: 'JT-20261129-TEST1234',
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
});
