import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const tx = {
  address: { findFirst: vi.fn(), findMany: vi.fn(), updateMany: vi.fn(), update: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
  cartItem: { findFirst: vi.fn(), update: vi.fn(), create: vi.fn(), deleteMany: vi.fn(), createMany: vi.fn() },
  supportTicket: { create: vi.fn() },
  notificationOutbox: { create: vi.fn() },
};

vi.mock('../src/config/database', () => ({
  checkDatabase: vi.fn(),
  disconnectDatabase: vi.fn(),
  prisma: {
    $transaction: vi.fn(),
    refreshToken: { findFirst: vi.fn() },
    address: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), deleteMany: vi.fn(), updateMany: vi.fn() },
    wishlistItem: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), deleteMany: vi.fn(), upsert: vi.fn() },
    notification: { findMany: vi.fn(), updateMany: vi.fn() },
    supportTicket: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    supportMessage: { findMany: vi.fn(), create: vi.fn() },
    cartItem: { findMany: vi.fn(), deleteMany: vi.fn(), createMany: vi.fn() },
    product: { findMany: vi.fn() },
    productVariant: { findMany: vi.fn() },
    inventory: { findMany: vi.fn() },
    pushToken: { upsert: vi.fn(), deleteMany: vi.fn(), findFirst: vi.fn() },
    user: { findUniqueOrThrow: vi.fn(), findFirst: vi.fn() },
    sellerProfile: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    notificationOutbox: { create: vi.fn() },
    customerDriverAccess: { findUnique: vi.fn() },
    driverApplication: { findUnique: vi.fn(), create: vi.fn() },
  },
}));

vi.mock('../src/modules/storage/localStorage', () => ({
  ALLOWED_BUCKETS: ['customer-avatars', 'vendor-documents', 'product-images', 'complaint-evidence'],
  saveBase64Upload: vi.fn(),
  removeUpload: vi.fn(),
  readUpload: vi.fn(),
  uploadSignature: vi.fn(),
}));

import { prisma } from '../src/config/database';
import { saveBase64Upload, removeUpload, readUpload } from '../src/modules/storage/localStorage';
import { createApp } from '../src/app';
import { signAccessToken } from '../src/modules/auth/tokens';

const db = prisma as unknown as Record<string, any>;
const storage = {
  saveBase64Upload: saveBase64Upload as ReturnType<typeof vi.fn>,
  removeUpload: removeUpload as ReturnType<typeof vi.fn>,
  readUpload: readUpload as ReturnType<typeof vi.fn>,
};
const app = createApp();
const userId = '44444444-4444-4444-8444-444444444444';
const otherUserId = '55555555-5555-4555-8555-555555555555';
const productId = '66666666-6666-4666-8666-666666666666';
const addressId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function publicProduct(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    name: 'Test product',
    slug: `test-product-${id}`,
    sku: null,
    sellerId: 'seller-1',
    seller: { id: 'seller-1', shopName: 'Test shop' },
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

function auth(overrides: Partial<Parameters<typeof signAccessToken>[0]> = {}) {
  return `Bearer ${signAccessToken({
    userId,
    sessionId: 'customer-session',
    roles: ['CUSTOMER'],
    aal: 'aal2',
    mfaVerified: true,
    ...overrides,
  })}`;
}

beforeEach(() => {
  vi.clearAllMocks();
  db.$transaction.mockImplementation(async (input: unknown) =>
    typeof input === 'function' ? input(tx) : Promise.all(input as unknown[]),
  );
  db.refreshToken.findFirst.mockResolvedValue({
    aal: 'aal2',
    mfaVerified: true,
    expiresAt: new Date(Date.now() + 3_600_000),
    user: { status: 'ACTIVE' },
  });
  db.user.findUniqueOrThrow.mockResolvedValue({
    id: userId,
    email: 'buyer@example.com',
    fullName: 'Buyer',
  });
  db.address.findMany.mockResolvedValue([]);
  db.address.findFirst.mockResolvedValue(null);
  tx.address.findFirst.mockResolvedValue(null);
  tx.address.findMany.mockResolvedValue([]);
  tx.address.create.mockResolvedValue({
    id: addressId,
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
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  });
  tx.address.update.mockResolvedValue({
    id: addressId,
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
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  });
  db.wishlistItem.findMany.mockResolvedValue([]);
  db.wishlistItem.findFirst.mockResolvedValue(null);
  db.notification.findMany.mockResolvedValue([]);
  db.supportTicket.findMany.mockResolvedValue([]);
  db.supportTicket.findFirst.mockResolvedValue(null);
  db.cartItem.findMany.mockResolvedValue([]);
  db.cartItem.deleteMany.mockResolvedValue({ count: 0 });
  db.cartItem.createMany.mockResolvedValue({ count: 1 });
  db.product.findMany.mockResolvedValue([publicProduct(productId)]);
  db.productVariant.findMany.mockResolvedValue([]);
  db.inventory.findMany.mockResolvedValue([{ productId, variantId: null, quantity: 10 }]);
  db.wishlistItem.upsert.mockResolvedValue({ id: 'wishlist-1' });
  tx.cartItem.deleteMany.mockResolvedValue({ count: 0 });
  tx.cartItem.createMany.mockResolvedValue({ count: 1 });
  db.pushToken.findFirst.mockResolvedValue(null);
  db.sellerProfile.findUnique.mockResolvedValue(null);
  db.user.findFirst.mockResolvedValue({ id: userId });
  db.customerDriverAccess.findUnique.mockResolvedValue({ enabled: true });
  db.driverApplication.findUnique.mockResolvedValue(null);
  db.driverApplication.create.mockResolvedValue({
    id: 'driver-application-id',
    status: 'PENDING',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
  });
  storage.readUpload.mockResolvedValue({ buffer: Buffer.from('document'), mimeType: 'image/jpeg' });
  storage.saveBase64Upload.mockResolvedValue({ bucket: 'customer-avatars', key: `${userId}/a.png`, url: `/files/customer-avatars/${userId}/a.png` });
  tx.cartItem.findFirst.mockResolvedValue(null);
  tx.supportTicket.create.mockResolvedValue({
    id: 'ticket-1',
    requesterId: userId,
    requesterName: 'Buyer',
    requesterEmail: 'buyer@example.com',
    subject: 'Need help',
    message: 'Please assist',
    status: 'OPEN',
    adminResponse: null,
    kind: 'CUSTOMER',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  });
});

describe('Customer API contracts', () => {
  it('requires authentication for every customer endpoint', async () => {
    const response = await request(app).get('/api/v1/customer/cart');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('prevents a customer without Admin-enabled access from applying as a Driver', async () => {
    db.customerDriverAccess.findUnique.mockResolvedValue({ enabled: false });
    const response = await request(app)
      .post('/api/v1/customer/driver/application')
      .set('Authorization', auth())
      .send({
        full_name: 'Buyer Driver',
        phone: '03001234567',
        vehicle_type: 'Motorcycle',
        current_address: 'Street 1, Lahore',
        cnic_front_path: `${userId}/front.jpg`,
        cnic_back_path: `${userId}/back.jpg`,
        vehicle_plate_image_path: `${userId}/plate.jpg`,
      });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('DRIVER_APPLICATION_NOT_ENABLED');
    expect(db.driverApplication.create).not.toHaveBeenCalled();
  });

  it('submits one application using only the customer own private documents', async () => {
    const response = await request(app)
      .post('/api/v1/customer/driver/application')
      .set('Authorization', auth())
      .send({
        full_name: 'Buyer Driver',
        phone: '03001234567',
        vehicle_type: 'Motorcycle',
        current_address: 'Street 1, Lahore',
        cnic_front_path: `${userId}/front.jpg`,
        cnic_back_path: `${userId}/back.jpg`,
        vehicle_plate_image_path: `${userId}/plate.jpg`,
      });
    expect(response.status).toBe(201);
    expect(response.body.application.status).toBe('PENDING');
    expect(storage.readUpload).toHaveBeenCalledTimes(3);
    expect(db.driverApplication.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ userId, fullName: 'Buyer Driver' }),
    }));
  });

  it('rejects Driver application document paths owned by another account', async () => {
    const response = await request(app)
      .post('/api/v1/customer/driver/application')
      .set('Authorization', auth())
      .send({
        full_name: 'Buyer Driver',
        phone: '03001234567',
        vehicle_type: 'Motorcycle',
        current_address: 'Street 1, Lahore',
        cnic_front_path: `${otherUserId}/front.jpg`,
        cnic_back_path: `${userId}/back.jpg`,
        vehicle_plate_image_path: `${userId}/plate.jpg`,
      });
    expect(response.status).toBe(403);
    expect(storage.readUpload).not.toHaveBeenCalled();
    expect(db.driverApplication.create).not.toHaveBeenCalled();
  });

  it('rejects duplicate Driver applications', async () => {
    db.driverApplication.findUnique.mockResolvedValue({ id: 'existing', status: 'REJECTED' });
    const response = await request(app)
      .post('/api/v1/customer/driver/application')
      .set('Authorization', auth())
      .send({
        full_name: 'Buyer Driver',
        phone: '03001234567',
        vehicle_type: 'Motorcycle',
        current_address: 'Street 1, Lahore',
        cnic_front_path: `${userId}/front.jpg`,
        cnic_back_path: `${userId}/back.jpg`,
        vehicle_plate_image_path: `${userId}/plate.jpg`,
      });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('DUPLICATE_APPLICATION');
    expect(db.driverApplication.create).not.toHaveBeenCalled();
  });

  it('scopes addresses to the signed-in account', async () => {
    const response = await request(app).get('/api/v1/customer/addresses').set('Authorization', auth());
    expect(response.status).toBe(200);
    expect(db.address.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId } }));

    const denied = await request(app)
      .put(`/api/v1/customer/addresses/${addressId}`)
      .set('Authorization', auth())
      .send({ recipient_name: 'Buyer', phone: '03001234567', address_line_1: 'Street 1', city: 'Lahore' });
    expect(denied.status).toBe(404);
    expect(tx.address.findFirst).toHaveBeenCalledWith({ where: { id: addressId, userId } });

    const invalid = await request(app)
      .delete('/api/v1/customer/addresses/not-a-uuid')
      .set('Authorization', auth());
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('validates wishlist input and scopes writes to the caller', async () => {
    const invalid = await request(app)
      .post('/api/v1/customer/wishlist')
      .set('Authorization', auth())
      .send({ productId: 'not-a-uuid' });
    expect(invalid.status).toBe(400);

    const accepted = await request(app)
      .post('/api/v1/customer/wishlist')
      .set('Authorization', auth())
      .send({ productId: productId });
    expect(accepted.status).toBe(201);
    expect(db.wishlistItem.upsert).toHaveBeenCalledWith({
      where: {
        userId_productId_variantKey: {
          userId,
          productId,
          variantKey: '',
        },
      },
      create: { userId, productId, variantId: null, variantKey: '' },
      update: {},
    });
  });

  it('replaces the cart only inside the caller scope', async () => {
    const response = await request(app)
      .post('/api/v1/customer/cart')
      .set('Authorization', auth())
      .send({ items: [{ productId, quantity: 2 }] });
    expect(response.status).toBe(200);
    expect(db.cartItem.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId } }));
    expect(tx.cartItem.deleteMany).toHaveBeenCalledWith({ where: { userId } });
    expect(tx.cartItem.createMany).toHaveBeenCalledWith({
      data: [{ userId, productId, variantId: null, variantKey: '', quantity: 2 }],
    });
  });

  it('rejects uploads and signed links outside the caller-owned path', async () => {
    const upload = await request(app)
      .post('/api/v1/customer/uploads')
      .set('Authorization', auth())
      .send({ bucket: 'customer-avatars', key: `${otherUserId}/x.png`, mimeType: 'image/png', base64: 'aGVsbG8=' });
    expect(upload.status).toBe(403);
    expect(storage.saveBase64Upload).not.toHaveBeenCalled();

    const link = await request(app)
      .get(`/api/v1/customer/file-url?bucket=customer-avatars&path=${encodeURIComponent(`${otherUserId}/x.png`)}`)
      .set('Authorization', auth());
    expect(link.status).toBe(403);

    const signed = await request(app)
      .get(`/api/v1/customer/file-url?bucket=customer-avatars&path=${encodeURIComponent(`${userId}/x.png`)}`)
      .set('Authorization', auth());
    expect(signed.status).toBe(200);
    expect(signed.body.url).toContain('/files/signed?');
  });

  it('creates a support ticket with an email outbox event', async () => {
    const response = await request(app)
      .post('/api/v1/customer/support/tickets')
      .set('Authorization', auth())
      .send({ subject: 'Need help', message: 'Please assist' });
    expect(response.status).toBe(201);
    expect(tx.notificationOutbox.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        channel: 'EMAIL',
        recipientUserId: userId,
        dedupeKey: expect.stringContaining('support-ticket:'),
      }),
    }));
  });

  it('requires the seller email to match the signed-in account', async () => {
    const response = await request(app)
      .post('/api/v1/customer/seller-profile')
      .set('Authorization', auth())
      .send({
        shop_name: 'Paperloom',
        slug: 'paperloom',
        description: 'Stationery',
        current_address: 'Lahore',
        complete_address: 'Lahore',
        contact_email: 'someone-else@example.com',
        phone: '03001234567',
      });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('EMAIL_MISMATCH');
    expect(db.sellerProfile.create).not.toHaveBeenCalled();
  });

  it('does not queue a push test for an unregistered token', async () => {
    const response = await request(app)
      .post('/api/v1/customer/push-test')
      .set('Authorization', auth())
      .send({ token: 'unregistered-token' });
    expect(response.status).toBe(404);
    expect(db.notificationOutbox.create).not.toHaveBeenCalled();
  });
});
