import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/database', () => {
  const methods = new Map<string, ReturnType<typeof vi.fn>>();
  const model = () => {
    const fns: Record<string, ReturnType<typeof vi.fn>> = {};
    return new Proxy(fns, {
      get(target, key) {
        if (key === 'then') return undefined;
        const name = typeof key === 'string' ? key : String(key);
        if (!target[name]) target[name] = vi.fn();
        return target[name];
      },
    });
  };
  const cache: Record<string, unknown> = {};
  const db = new Proxy(
    {
      $transaction: vi.fn(),
      $executeRaw: vi.fn().mockResolvedValue(1),
      $queryRaw: vi.fn().mockResolvedValue([]),
      checkDatabase: vi.fn(),
      disconnectDatabase: vi.fn(),
    } as Record<string, unknown>,
    {
      get(target, key) {
        if (typeof key === 'string' && key in target) return target[key];
        const name = typeof key === 'string' ? key : String(key);
        if (!cache[name]) cache[name] = model();
        return cache[name];
      },
    },
  );
  void methods;
  return { prisma: db, checkDatabase: db.checkDatabase, disconnectDatabase: db.disconnectDatabase };
});

vi.mock('../src/config/protectedIds', () => ({
  assertNotProtected: vi.fn(),
  protectedUserIds: new Set<string>(),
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
  ALLOWED_BUCKETS: [
    'customer-avatars', 'vendor-documents', 'product-images', 'product-drafts',
    'product-videos', 'shop-images', 'public-media', 'complaint-evidence',
    'driver-documents', 'delivery-proofs',
  ],
  saveBase64Upload: vi.fn(),
  removeUpload: vi.fn(),
  deleteUpload: vi.fn(),
  readUpload: vi.fn(),
  uploadSignature: vi.fn(),
}));

import { prisma } from '../src/config/database';
import { assertNotProtected } from '../src/config/protectedIds';
import { createApp } from '../src/app';
import { signAccessToken } from '../src/modules/auth/tokens';
import { deleteUpload, saveBase64Upload, uploadSignature } from '../src/modules/storage/localStorage';

const db = prisma as unknown as Record<string, any>;
const app = createApp();
const adminId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const sellerId = '33333333-3333-4333-8333-333333333333';
const sellerUserId = '11111111-1111-4111-8111-111111111111';
const protectedCustomerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const productId = '44444444-4444-4444-8444-444444444444';
const orderId = '55555555-5555-4555-8555-555555555555';
const itemId = '66666666-6666-4666-8666-666666666666';
const caseId = '77777777-7777-4777-8777-777777777777';
const otherProductId = '88888888-8888-4888-8888-888888888888';
const inventoryId = '99999999-9999-4999-8999-999999999999';
const buyerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function token(overrides: Partial<Parameters<typeof signAccessToken>[0]> = {}) {
  return `Bearer ${signAccessToken({
    userId: adminId,
    sessionId: 'admin-session',
    roles: ['ADMIN'],
    aal: 'aal2',
    mfaVerified: true,
    ...overrides,
  })}`;
}

const models = [
  'user', 'userRole', 'sellerProfile', 'product', 'productMedia', 'productVariant',
  'inventory', 'inventoryMovement', 'category', 'homepageHero', 'promotion',
  'productCampaign', 'productCampaignItem', 'review', 'productDeletionRequest',
  'order', 'orderItem', 'paymentTransaction', 'adminOrderNote', 'orderCancellationRequest',
  'vendorPickup', 'deliveryBatch', 'deliveryBatchOrder', 'driverApplication',
  'driverAssignment', 'driverEvent', 'customerDriverAccess', 'deliveryOtpSecret',
  'case', 'refundRecord', 'settlementBatch', 'settlementItem', 'supportTicket',
  'supportMessage', 'notification', 'pushToken', 'notificationOutbox', 'auditLog',
  'storageObject', 'storageCleanupJob', 'appSetting',
];

beforeEach(() => {
  vi.clearAllMocks();
  db.$transaction.mockImplementation(async (input: unknown) =>
    typeof input === 'function' ? input(db) : Promise.all(input as unknown[]),
  );
  for (const name of models) {
    db[name].findMany.mockResolvedValue([]);
    db[name].count.mockResolvedValue(0);
    db[name].findUnique.mockResolvedValue(null);
    db[name].findFirst.mockResolvedValue(null);
    db[name].create.mockResolvedValue({ id: `${name}-1` });
    db[name].update.mockResolvedValue({ id: `${name}-1` });
    db[name].updateMany.mockResolvedValue({ count: 1 });
    db[name].upsert.mockResolvedValue({ id: `${name}-1` });
    db[name].delete.mockResolvedValue({ id: `${name}-1` });
    db[name].createMany.mockResolvedValue({ count: 1 });
    db[name].aggregate.mockResolvedValue({ _sum: {} });
    db[name].groupBy.mockResolvedValue([]);
  }
  db.user.findUnique.mockResolvedValue({ status: 'ACTIVE' });
  db.user.findMany.mockResolvedValue([]);
  db.refreshToken.findFirst.mockResolvedValue({
    aal: 'aal2',
    mfaVerified: true,
    expiresAt: new Date(Date.now() + 3_600_000),
    user: { status: 'ACTIVE' },
  });
  db.sellerProfile.findUnique.mockResolvedValue({
    id: sellerId,
    userId: sellerUserId,
    shopName: 'Test Shop',
    status: 'APPROVED',
    commissionEnabled: true,
  });
  db.orderItem.findMany.mockResolvedValue([]);
  db.deliveryOtpSecret.upsert.mockResolvedValue({ id: 'otp-1' });
  (saveBase64Upload as ReturnType<typeof vi.fn>).mockResolvedValue({
    bucket: 'public-media', key: `${adminId}/a.png`, url: `/files/public-media/${adminId}/a.png`,
  });
  (uploadSignature as ReturnType<typeof vi.fn>).mockReturnValue('checksum');
  (deleteUpload as ReturnType<typeof vi.fn>).mockResolvedValue({ existed: true, deleted: true });
});

describe('Admin API authorization', () => {
  it('requires a bearer token', async () => {
    const response = await request(app).get('/api/v1/admin/overview');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('rejects a non-admin role', async () => {
    const response = await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', token({ roles: ['CUSTOMER'] }));
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('rejects an aal1 session', async () => {
    db.refreshToken.findFirst.mockResolvedValue({
      aal: 'aal1',
      mfaVerified: false,
      expiresAt: new Date(Date.now() + 3_600_000),
      user: { status: 'ACTIVE' },
    });
    const response = await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', token({ aal: 'aal1' }));
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('STEP_UP_REQUIRED');
  });

  it('rejects an aal2 session without stored MFA verification', async () => {
    db.refreshToken.findFirst.mockResolvedValue({
      aal: 'aal2',
      mfaVerified: false,
      expiresAt: new Date(Date.now() + 3_600_000),
      user: { status: 'ACTIVE' },
    });
    const response = await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', token({ mfaVerified: false }));
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('MFA_REQUIRED');
  });

  it('rejects an inactive admin account', async () => {
    db.refreshToken.findFirst.mockResolvedValue({
      aal: 'aal2',
      mfaVerified: true,
      expiresAt: new Date(Date.now() + 3_600_000),
      user: { status: 'SUSPENDED' },
    });
    const response = await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', token());
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('ACCOUNT_NOT_ACTIVE');
  });

  it('returns dashboard counters for a fully authorized admin', async () => {
    const response = await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', token());
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      total_orders: 0,
      total_products: 0,
      total_customers: 0,
      revenue: 0,
    });
  });
});

describe('Admin catalogue and merchandising', () => {
  it('returns live aggregated marketing counts from the Admin API', async () => {
    db.productCampaign.count.mockResolvedValueOnce(2).mockResolvedValueOnce(1).mockResolvedValueOnce(3).mockResolvedValueOnce(4);
    db.homepageHero.count.mockResolvedValueOnce(5).mockResolvedValueOnce(6);
    db.promotion.count.mockResolvedValueOnce(7).mockResolvedValueOnce(8);
    db.vendorBannerRequest.count.mockResolvedValueOnce(9).mockResolvedValueOnce(10);
    const response = await request(app).get('/api/v1/admin/marketing/overview').set('Authorization', token());
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ active_campaigns: 2, scheduled_campaigns: 1, expired_campaigns: 3, draft_campaigns: 4, active_heroes: 5, scheduled_heroes: 6, published_banners: 7, scheduled_banners: 8, pending_vendor_requests: 9, returned_vendor_requests: 10 });
  });

  it('requires a mandatory reason when rejecting a vendor homepage request', async () => {
    db.vendorBannerRequest.findUnique.mockResolvedValue({
      id: productId, status: 'SUBMITTED', desktopImageUrl: '/files/shop-images/banner.webp',
      ctaDestination: '/shop', startsAt: new Date('2026-12-10T00:00:00Z'), endsAt: new Date('2026-12-11T00:00:00Z'),
      campaignId: null,
    });
    const response = await request(app).post(`/api/v1/admin/vendor-banner-requests/${productId}/review`)
      .set('Authorization', token()).send({ status: 'rejected' });
    expect(response.status).toBe(400);
    expect(response.body.error.message).toContain('reason is required');
    expect(db.vendorBannerRequest.updateMany).not.toHaveBeenCalled();
  });

  it('keeps homepage banner review restricted to admins', async () => {
    const response = await request(app).get('/api/v1/admin/vendor-banner-requests')
      .set('Authorization', token({ roles: ['CUSTOMER'] }));
    expect(response.status).toBe(403);
  });

  it('validates product input and audits a created product', async () => {
    const invalid = await request(app)
      .post('/api/v1/admin/products')
      .set('Authorization', token())
      .send({ name: '' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');

    db.product.create.mockResolvedValue({ id: productId, name: 'Test product' });
    const created = await request(app)
      .post('/api/v1/admin/products')
      .set('Authorization', token())
      .send({ name: 'Test product', slug: 'test-product', price: 100 });
    expect(created.status).toBe(201);
    expect(db.auditLog.create).toHaveBeenCalled();
  });

  it('limits bulk hot-deal discounts to platform products', async () => {
    const response = await request(app)
      .patch('/api/v1/admin/products/hot-deal')
      .set('Authorization', token())
      .send({ product_ids: [productId], discount_percent: 10 });
    expect(response.status).toBe(200);
    expect(db.product.updateMany).toHaveBeenCalledWith({
      where: { id: { in: [productId] }, sellerId: null },
      data: { discountPercent: 10 },
    });
  });

  it('preserves vendor promotion placement when an admin edits the campaign', async () => {
    db.promotion.findUnique.mockResolvedValueOnce({ sellerId });

    const response = await request(app)
      .patch(`/api/v1/admin/promotions/${productId}`)
      .set('Authorization', token())
      .send({
        title: 'Vendor campaign',
        description: 'Updated details',
        display_position: 'shop_top',
        status: 'approved',
        is_platform_wide: true,
      });

    expect(response.status).toBe(200);
    expect(db.promotion.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.not.objectContaining({
        displayPosition: expect.anything(),
      }),
    }));
  });

  it('validates promotion date order and records reviewer metadata', async () => {
    const invalid = await request(app)
      .post('/api/v1/admin/promotions')
      .set('Authorization', token())
      .send({
        title: 'Campaign',
        start_date: '2026-02-02T00:00:00.000Z',
        end_date: '2026-02-01T00:00:00.000Z',
      });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.message).toContain('end date must be after');

    const reviewed = await request(app)
      .post(`/api/v1/admin/promotions/${productId}/review`)
      .set('Authorization', token())
      .send({ status: 'rejected', rejection_reason: 'Wrong placement' });
    expect(reviewed.status).toBe(200);
    expect(db.promotion.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ reviewedById: adminId, rejectionReason: 'Wrong placement' }),
    }));
  });
});

describe('Admin seller, customer and case controls', () => {
  it('filters the paged seller directory by validated business type', async () => {
    db.sellerProfile.findMany.mockResolvedValueOnce([]);
    db.sellerProfile.count.mockResolvedValueOnce(0);
    const filtered = await request(app)
      .get('/api/v1/admin/sellers?business_type=restaurant&page=0&page_size=12')
      .set('Authorization', token());
    expect(filtered.status).toBe(200);
    expect(db.sellerProfile.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ businessType: 'restaurant' }),
      skip: 0,
      take: 12,
    }));

    const invalid = await request(app)
      .get('/api/v1/admin/sellers?business_type=unknown')
      .set('Authorization', token());
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns customer totals with the Central Backend customer list', async () => {
    db.user.findMany.mockResolvedValueOnce([{
      id: buyerId,
      fullName: 'Test Customer',
      email: 'customer@example.test',
      phone: '03000000000',
      status: 'ACTIVE',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      ordersCustomer: [
        { total: 1200, orderStatus: 'DELIVERED' },
        { total: 500, orderStatus: 'CANCELLED' },
      ],
    }]);
    db.user.count.mockResolvedValueOnce(1);
    const response = await request(app)
      .get('/api/v1/admin/customers?page=0&page_size=12')
      .set('Authorization', token());
    expect(response.status).toBe(200);
    expect(response.body.items[0]).toMatchObject({ id: buyerId, order_count: 2, lifetime_value: 1200 });
    expect(response.body.items[0]).not.toHaveProperty('orders_customer');
  });

  it('calls the protected-account guard before suspending a seller', async () => {
    const response = await request(app)
      .patch(`/api/v1/admin/sellers/${sellerId}/review`)
      .set('Authorization', token())
      .send({ status: 'suspended', reason: 'Policy breach' });
    expect(response.status).toBe(200);
    expect(assertNotProtected).toHaveBeenCalledWith(sellerUserId);
  });

  it('toggles seller commission without rewriting product commission settings', async () => {
    db.sellerProfile.update.mockResolvedValue({
      id: sellerId,
      userId: sellerUserId,
      commissionEnabled: false,
    });
    const response = await request(app)
      .patch(`/api/v1/admin/sellers/${sellerId}/commission`)
      .set('Authorization', token())
      .send({ enabled: false });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id: sellerId, commission_enabled: false });
    expect(db.$transaction).toHaveBeenCalled();
    expect(db.sellerProfile.update).toHaveBeenCalledWith({
      where: { id: sellerId },
      data: { commissionEnabled: false },
    });
    expect(db.product.updateMany).not.toHaveBeenCalled();
    expect(db.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: adminId,
        action: 'UPDATE',
        entity: 'SellerCommission',
        entityId: sellerId,
        details: { enabled: false },
      }),
    });
  });

  it('calls the protected-account guard before suspending a customer', async () => {
    const response = await request(app)
      .patch(`/api/v1/admin/customers/${protectedCustomerId}/suspension`)
      .set('Authorization', token())
      .send({ suspended: true, reason: 'Fraud' });
    expect(response.status).toBe(200);
    expect(assertNotProtected).toHaveBeenCalledWith(protectedCustomerId);
  });

  it('rejects an approved return case without delivered evidence', async () => {
    db.case.findUnique.mockResolvedValue({
      id: caseId,
      buyerId: protectedCustomerId,
      orderId: orderId,
      caseKind: 'RETURN',
      status: 'OPEN',
      evidence: [],
      orderItem: { id: itemId, deliveryStatus: 'PENDING' },
    });
    const response = await request(app)
      .patch(`/api/v1/admin/cases/${caseId}/decision`)
      .set('Authorization', token())
      .send({ decision: 'approved', admin_decision: 'Approved after review' });
    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe('Returns must reference a delivered order item and include required evidence.');
  });

  it('rejects a refund above the delivered item value', async () => {
    db.case.findUnique.mockResolvedValue({
      id: caseId,
      buyerId: protectedCustomerId,
      orderId: orderId,
      caseKind: 'REFUND',
      status: 'APPROVED',
      evidence: [{ path: `${adminId}/proof.png` }],
      order: { id: orderId, paymentStatus: 'PAID' },
      buyer: { id: protectedCustomerId },
      orderItem: { id: itemId, orderId, sellerId: null, deliveryStatus: 'DELIVERED', lineTotal: 100, quantity: 1, cancelledQuantity: 0 },
      refunds: [],
    });
    const response = await request(app)
      .post('/api/v1/admin/refunds')
      .set('Authorization', token())
      .send({ case_id: caseId, amount: 500, method: 'cash', note: 'Refund approved' });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('REFUND_EXCEEDS_ELIGIBLE_AMOUNT');
  });
});

describe('Admin orders, documents and settings', () => {
  it('keeps delivery OTP availability tied to a picked-up driver assignment', async () => {
    const response = await request(app)
      .get(`/api/v1/admin/manual-orders/${orderId}/otp`)
      .set('Authorization', token());
    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe(
      'There is no active picked-up delivery for this order. OTP becomes available after the assigned driver picks up the parcel.',
    );
  });

  it('only returns delivered, unsettled seller items as settlement candidates', async () => {
    const response = await request(app)
      .get('/api/v1/admin/settlements/candidates')
      .set('Authorization', token());
    expect(response.status).toBe(200);
    expect(db.orderItem.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        deliveryStatus: 'DELIVERED',
        settlements: { none: {} },
      }),
    }));
  });

  it('rejects unsupported store setting keys', async () => {
    const response = await request(app)
      .patch('/api/v1/admin/store-settings')
      .set('Authorization', token())
      .send({ values: { 'secret.admin_password': 'x' } });
    expect(response.status).toBe(400);
    expect(response.body.error.message).toContain('not editable');
  });

  it('creates a signed file URL through the local storage boundary', async () => {
    const response = await request(app)
      .get(`/api/v1/admin/file-url?bucket=public-media&path=${adminId}/a.png`)
      .set('Authorization', token());
    expect(response.status).toBe(200);
    expect(response.body.url).toContain('/files/signed?bucket=public-media');
    expect(response.body.url).toContain('token=');
  });

  it('returns a bounded, filterable audit log', async () => {
    const response = await request(app)
      .get('/api/v1/admin/audit-log?entity=Product&page=0&page_size=10')
      .set('Authorization', token());
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ page: 0, page_size: 10, count: 0 });
    expect(db.auditLog.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 10 }));
  });
});

describe('Admin catalogue and merchandising contract details', () => {
  it('rejects a category that is its own parent and audits a valid create', async () => {
    const invalid = await request(app)
      .patch(`/api/v1/admin/categories/${productId}`)
      .set('Authorization', token())
      .send({ name: 'Invalid', parent_id: productId });
    expect(invalid.status).toBe(400);

    const created = await request(app)
      .post('/api/v1/admin/categories')
      .set('Authorization', token())
      .send({ name: 'Electronics', slug: 'electronics', is_active: true, sort_order: 2 });
    expect(created.status).toBe(201);
    expect(db.category.create).toHaveBeenCalled();
    expect(db.auditLog.create).toHaveBeenCalled();
  });

  it('requires a hero image and audits a delete', async () => {
    const invalid = await request(app)
      .post('/api/v1/admin/heroes')
      .set('Authorization', token())
      .send({ title: 'No image' });
    expect(invalid.status).toBe(400);

    const response = await request(app)
      .delete(`/api/v1/admin/heroes/${productId}`)
      .set('Authorization', token());
    expect(response.status).toBe(204);
    expect(db.homepageHero.delete).toHaveBeenCalledWith({ where: { id: productId } });
    expect(db.auditLog.create).toHaveBeenCalled();
  });

  it('reorders product images with an audit record', async () => {
    db.productMedia.findMany.mockResolvedValue([{ id: productId, productId }]);
    const response = await request(app)
      .patch('/api/v1/admin/products/images/sort')
      .set('Authorization', token())
      .send({ product_id: productId, ids: [productId] });
    expect(response.status).toBe(200);
    expect(db.productMedia.update).toHaveBeenCalledWith({ where: { id: productId }, data: { sortOrder: 0, isPrimary: true } });
    expect(db.auditLog.create).toHaveBeenCalled();
  });

  it('rejects image sort requests that cross product boundaries', async () => {
    db.productMedia.findMany.mockResolvedValue([{ id: productId, productId: otherProductId }]);
    const response = await request(app)
      .patch('/api/v1/admin/products/images/sort')
      .set('Authorization', token())
      .send({ product_id: productId, ids: [productId] });
    expect(response.status).toBe(404);
    expect(db.productMedia.update).not.toHaveBeenCalled();
  });

  it('keeps product seller ownership unchanged on admin edits', async () => {
    db.product.findUnique.mockResolvedValue({ id: productId, sellerId });
    const response = await request(app)
      .patch(`/api/v1/admin/products/${productId}`)
      .set('Authorization', token())
      .send({ name: 'Changed', seller_id: otherProductId });
    expect(response.status).toBe(400);
    expect(db.product.update).not.toHaveBeenCalled();
  });

  it('rejects a variant update that targets another product', async () => {
    const response = await request(app)
      .patch(`/api/v1/admin/products/variants/${otherProductId}`)
      .set('Authorization', token())
      .send({ product_id: productId, option_label: 'Size', option_value: 'Large' });
    expect(response.status).toBe(404);
    expect(db.productVariant.updateMany).not.toHaveBeenCalled();
  });

  it('returns a conflict when a variant changed since the editor loaded it', async () => {
    db.productVariant.findFirst
      .mockResolvedValueOnce({ id: otherProductId })
      .mockResolvedValueOnce({
        id: otherProductId,
        productId,
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      });
    db.productVariant.updateMany.mockResolvedValueOnce({ count: 0 });
    const response = await request(app)
      .patch(`/api/v1/admin/products/variants/${otherProductId}`)
      .set('Authorization', token())
      .send({
        product_id: productId,
        option_label: 'Size',
        option_value: 'Large',
        expected_updated_at: '2025-12-31T00:00:00.000Z',
      });
    expect(response.status).toBe(409);
    expect(db.productVariant.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: otherProductId,
        productId,
        updatedAt: new Date('2025-12-31T00:00:00.000Z'),
      }),
    }));
  });

  it('deactivates a variant without deleting inventory history', async () => {
    db.productVariant.findFirst.mockResolvedValueOnce({ id: otherProductId });
    db.productVariant.updateMany.mockResolvedValueOnce({ count: 1 });
    const response = await request(app)
      .patch(`/api/v1/admin/products/variants/${otherProductId}/deactivate`)
      .set('Authorization', token())
      .send({ product_id: productId });
    expect(response.status).toBe(204);
    expect(db.productVariant.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { isActive: false },
    }));
    expect(db.productVariant.delete).not.toHaveBeenCalled();
    expect(db.inventory.deleteMany).not.toHaveBeenCalled();
    expect(db.inventoryMovement.deleteMany).not.toHaveBeenCalled();
  });

  it('creates a variant without loading or replacing the whole variant list', async () => {
    db.product.findUnique.mockResolvedValueOnce({ id: productId });
    db.productVariant.create.mockResolvedValueOnce({ id: otherProductId, optionLabel: 'Color', optionValue: 'Red' });
    const response = await request(app)
      .post(`/api/v1/admin/products/${productId}/variants`)
      .set('Authorization', token())
      .send({ option_label: 'Color', option_value: 'Red', is_active: true });
    expect(response.status).toBe(201);
    expect(db.productVariant.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      productId,
      optionLabel: 'Color',
      optionValue: 'Red',
    }) });
    expect(db.productVariant.findMany).not.toHaveBeenCalled();
    expect(db.productVariant.deleteMany).not.toHaveBeenCalled();
  });

  it('accepts inventory-scoped stock adjustments', async () => {
    db.inventory.findUnique.mockResolvedValue({ id: inventoryId, productId, variantId: null, quantity: 5 });
    db.inventory.update.mockResolvedValue({ id: inventoryId, productId, variantId: null, quantity: 10 });
    const response = await request(app)
      .post('/api/v1/admin/inventory/adjust')
      .set('Authorization', token())
      .send({ inventory_id: inventoryId, quantity: 10, note: 'Stock count' });
    expect(response.status).toBe(200);
    expect(db.inventoryMovement.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ productId, quantityDelta: 5 }),
    }));
  });

  it('persists the product editor fields through the central product contract', async () => {
    db.product.create.mockResolvedValue({ id: productId, name: 'Editor product' });
    const response = await request(app)
      .post('/api/v1/admin/products')
      .set('Authorization', token())
      .send({
        name: 'Editor product', slug: 'editor-product', price: 100,
        food_quantity_increment: 250, food_minimum_quantity: 2, daily_minimum_quantity: 3,
        daily_available_on: '2026-11-30T00:00:00.000Z', weight_grams: 500,
        vendor_hidden: true, stock_verification_status: 'verified',
      });
    expect(response.status).toBe(201);
    expect(db.product.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      foodQuantityIncrement: 250, foodMinimumQuantity: 2, dailyMinimumQuantity: 3,
      dailyAvailableOn: new Date('2026-11-30T00:00:00.000Z'), weightGrams: 500,
      vendorHidden: true, stockVerificationStatus: 'VERIFIED',
    }) });
  });

  it('creates campaign items transactionally and changes status', async () => {
    const created = await request(app)
      .post('/api/v1/admin/campaigns')
      .set('Authorization', token())
      .send({
        name: 'Eid sale', campaign_type: 'flash_sale', display_title: 'Eid deals',
        discount_percent: 15, product_ids: [productId],
      });
    expect(created.status).toBe(201);
    expect(db.productCampaignItem.createMany).toHaveBeenCalled();

    const status = await request(app)
      .patch(`/api/v1/admin/campaigns/${productId}/status`)
      .set('Authorization', token())
      .send({ status: 'paused' });
    expect(status.status).toBe(200);
    expect(db.productCampaign.update).toHaveBeenCalledWith({ where: { id: productId }, data: { status: 'PAUSED' } });
  });

  it('keeps a campaign status unchanged when an edit omits it', async () => {
    db.productCampaign.update.mockResolvedValueOnce({ id: productId, name: 'Paused sale', status: 'PAUSED' });
    db.productCampaign.findUnique.mockResolvedValueOnce({
      id: productId,
      name: 'Paused sale',
      status: 'PAUSED',
      items: [{ productId }],
    });
    const response = await request(app)
      .patch(`/api/v1/admin/campaigns/${productId}`)
      .set('Authorization', token())
      .send({ name: 'Paused sale', campaign_type: 'flash_sale', display_title: 'Deals', product_ids: [productId] });
    expect(response.status).toBe(200);
    const updateCall = (db.productCampaign.update as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(updateCall.data).not.toHaveProperty('status');
    expect(response.body.items).toEqual([{ product_id: productId }]);
  });

  it('returns the selected products from campaign create responses', async () => {
    db.productCampaign.findUnique.mockResolvedValueOnce({
      id: productId,
      name: 'Eid sale',
      items: [{ productId }],
    });
    const created = await request(app)
      .post('/api/v1/admin/campaigns')
      .set('Authorization', token())
      .send({
        name: 'Eid sale', campaign_type: 'flash_sale', display_title: 'Eid deals',
        discount_percent: 15, product_ids: [productId],
      });
    expect(created.status).toBe(201);
    expect(created.body.items).toEqual([{ product_id: productId }]);
  });

  it('enqueues durable media cleanup and preserves history when a product is deleted', async () => {
    const storageKey = `${adminId}/image.png`;
    const videoKey = `${adminId}/clip.mp4`;
    db.productMedia.findMany.mockResolvedValueOnce([
      { storageKey, url: `/files/product-images/${storageKey}`, kind: 'IMAGE' },
      { storageKey: videoKey, url: `/files/product-videos/${videoKey}`, kind: 'VIDEO' },
    ]);
    db.storageObject.upsert
      .mockResolvedValueOnce({ id: 'storage-1' })
      .mockResolvedValueOnce({ id: 'storage-2' });
    db.storageCleanupJob.findFirst.mockResolvedValue(null);
    db.storageCleanupJob.create.mockResolvedValue({ id: 'job-1' });
    const response = await request(app)
      .delete(`/api/v1/admin/products/${productId}`)
      .set('Authorization', token());
    expect(response.status).toBe(204);
    expect(db.storageObject.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ status: 'PENDING_DELETE', storageKey }),
    }));
    expect(db.storageObject.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ status: 'PENDING_DELETE', storageKey: videoKey }),
    }));
    expect(db.storageCleanupJob.create).toHaveBeenCalledWith({ data: { objectId: 'storage-1' } });
    expect(db.storageCleanupJob.create).toHaveBeenCalledWith({ data: { objectId: 'storage-2' } });
    expect(db.productDeletionRequest.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'APPROVED' }),
    }));
    expect(db.product.delete).toHaveBeenCalledWith({ where: { id: productId } });
    expect(db.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      details: { cleanup_files: 2 },
    }) });
  });

  it('preserves the deletion request when approval permanently removes a product', async () => {
    db.productDeletionRequest.findUnique.mockResolvedValueOnce({ id: orderId, productId });
    db.productMedia.findMany.mockResolvedValueOnce([]);
    const response = await request(app)
      .patch(`/api/v1/admin/product-deletion-requests/${orderId}/review`)
      .set('Authorization', token())
      .send({ approve: true });
    expect(response.status).toBe(200);
    expect(db.product.delete).toHaveBeenCalledWith({ where: { id: productId } });
    expect(db.productDeletionRequest.delete).not.toHaveBeenCalled();
    expect(db.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      entity: 'ProductDeletionRequest',
    }) });
  });

  it('does not physically delete files when the product delete transaction fails', async () => {
    db.productMedia.findMany.mockResolvedValueOnce([
      { storageKey: `${adminId}/image.png`, url: `/files/product-images/${adminId}/image.png`, kind: 'IMAGE' },
    ]);
    db.product.delete.mockRejectedValueOnce(new Error('database unavailable'));
    db.storageCleanupJob.findMany.mockResolvedValue([
      {
        id: 'job-1', objectId: 'storage-1', attempts: 0, status: 'PENDING',
        object: { bucket: 'product-images', storageKey: `${adminId}/image.png` },
      },
    ]);
    const response = await request(app)
      .delete(`/api/v1/admin/products/${productId}`)
      .set('Authorization', token());
    expect(response.status).toBe(500);
    expect(deleteUpload).not.toHaveBeenCalled();
  });
});

describe('Admin operations contract details', () => {
  it('records an inventory movement with a non-negative stock adjustment', async () => {
    const invalid = await request(app)
      .post(`/api/v1/admin/products/${productId}/inventory`)
      .set('Authorization', token())
      .send({ quantity: -1 });
    expect(invalid.status).toBe(400);

    const response = await request(app)
      .post(`/api/v1/admin/products/${productId}/inventory`)
      .set('Authorization', token())
      .send({ quantity: 25, note: 'Stock count' });
    expect(response.status).toBe(200);
    expect(db.inventoryMovement.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ quantityDelta: 25, movementType: 'ADJUSTMENT' }),
    }));
  });

  it('rejects a Driver application without suspending the customer account', async () => {
    db.driverApplication.findUnique.mockResolvedValue({
      id: productId,
      userId: protectedCustomerId,
      status: 'PENDING',
      user: { status: 'ACTIVE' },
    });
    db.driverApplication.update.mockResolvedValue({ id: productId, userId: protectedCustomerId, status: 'REJECTED' });
    db.userRole.findUnique.mockResolvedValue({ userId: protectedCustomerId });
    const response = await request(app)
      .patch(`/api/v1/admin/drivers/applications/${productId}/review`)
      .set('Authorization', token())
      .send({ status: 'rejected', note: 'Documents not valid' });
    expect(response.status).toBe(200);
    expect(db.userRole.delete).toHaveBeenCalledWith({
      where: { userId_role: { userId: protectedCustomerId, role: 'DRIVER' } },
    });
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it('enqueues an email reply when an admin answers a support ticket', async () => {
    db.supportTicket.findUnique.mockResolvedValue({
      requesterId: protectedCustomerId,
      requesterEmail: 'customer@example.test',
      subject: 'Delivery question',
    });
    db.supportMessage.create.mockResolvedValue({ id: itemId, ticketId: productId, message: 'We are checking this.' });
    const response = await request(app)
      .post(`/api/v1/admin/support/tickets/${productId}/messages`)
      .set('Authorization', token())
      .send({ message: 'We are checking this.' });
    expect(response.status).toBe(201);
    expect(db.notificationOutbox.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ channel: 'EMAIL', recipientEmail: 'customer@example.test' }),
    }));
  });

  it('seller document selection returns only cnic_front', async () => {
    db.sellerProfile.findUnique.mockResolvedValue({
      id: sellerId, documentPath: 'vendor-documents/business.pdf',
      cnicFrontPath: 'vendor-documents/front.jpg', cnicBackPath: 'vendor-documents/back.jpg',
    });
    const response = await request(app)
      .get(`/api/v1/admin/sellers/${sellerId}/document-url?document_type=cnic_front`)
      .set('Authorization', token());
    expect(response.status).toBe(200);
    expect(response.body.url).toContain('path=front.jpg');
    expect(response.body.url).not.toContain('back.jpg');
  });

  it('seller document selection returns only cnic_back', async () => {
    db.sellerProfile.findUnique.mockResolvedValue({
      id: sellerId, documentPath: 'vendor-documents/business.pdf',
      cnicFrontPath: 'vendor-documents/front.jpg', cnicBackPath: 'vendor-documents/back.jpg',
    });
    const response = await request(app)
      .get(`/api/v1/admin/sellers/${sellerId}/document-url?document_type=cnic_back`)
      .set('Authorization', token());
    expect(response.status).toBe(200);
    expect(response.body.url).toContain('path=back.jpg');
    expect(response.body.url).not.toContain('front.jpg');
  });

  it('seller document selection returns only the business document', async () => {
    db.sellerProfile.findUnique.mockResolvedValue({
      id: sellerId, documentPath: 'vendor-documents/business.pdf',
      cnicFrontPath: 'vendor-documents/front.jpg', cnicBackPath: 'vendor-documents/back.jpg',
    });
    const response = await request(app)
      .get(`/api/v1/admin/sellers/${sellerId}/document-url?document_type=business_document`)
      .set('Authorization', token());
    expect(response.status).toBe(200);
    expect(response.body.url).toContain('path=business.pdf');
  });

  it('invalid seller document types return validation errors', async () => {
    const response = await request(app)
      .get(`/api/v1/admin/sellers/${sellerId}/document-url?document_type=tax_certificate`)
      .set('Authorization', token());
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('missing requested seller document does not fall back to another document', async () => {
    db.sellerProfile.findUnique.mockResolvedValue({
      id: sellerId, documentPath: 'vendor-documents/business.pdf',
      cnicFrontPath: null, cnicBackPath: 'vendor-documents/back.jpg',
    });
    const response = await request(app)
      .get(`/api/v1/admin/sellers/${sellerId}/document-url?document_type=cnic_front`)
      .set('Authorization', token());
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('seller private documents remain protected from unauthenticated access', async () => {
    const response = await request(app)
      .get(`/api/v1/admin/sellers/${sellerId}/document-url?document_type=business_document`);
    expect(response.status).toBe(401);
  });

  it('product notification URL uses the encoded slug route', async () => {
    db.product.findUnique.mockResolvedValue({ id: productId, slug: 'phone & camera' });
    db.user.findMany.mockResolvedValue([{ id: buyerId }]);
    db.notification.createMany.mockResolvedValue({ count: 1 });
    const response = await request(app)
      .post('/api/v1/admin/notifications/broadcast')
      .set('Authorization', token())
      .send({ product_id: productId, recipient_user_ids: [buyerId], title: 'New deal', body: 'View the product' });
    expect(response.status).toBe(200);
    const data = db.notification.createMany.mock.calls.at(-1)?.[0].data;
    expect(data[0].linkUrl).toBe('/products/phone%20%26%20camera');
    expect(data[0].linkUrl).not.toContain('/slug/');
    expect(data[0].linkUrl).not.toContain('/products/slug/product-name');
  });

  it('product notification missing slug follows safe null-link behaviour', async () => {
    db.product.findUnique.mockResolvedValue({ id: productId, slug: '' });
    db.user.findMany.mockResolvedValue([{ id: buyerId }]);
    db.notification.createMany.mockResolvedValue({ count: 1 });
    const response = await request(app)
      .post('/api/v1/admin/notifications/broadcast')
      .set('Authorization', token())
      .send({ product_id: productId, recipient_user_ids: [buyerId], title: 'Update', body: 'Check details' });
    expect(response.status).toBe(200);
    const data = db.notification.createMany.mock.calls.at(-1)?.[0].data;
    expect(data[0].linkUrl).toBeNull();
  });

  it('issues a signed case-evidence URL only for a listed path', async () => {
    db.case.findUnique.mockResolvedValue({ id: caseId, evidence: [`${adminId}/proof.jpg`] });
    const missing = await request(app)
      .get(`/api/v1/admin/cases/${caseId}/evidence-url?path=other.jpg`)
      .set('Authorization', token());
    expect(missing.status).toBe(404);

    const found = await request(app)
      .get(`/api/v1/admin/cases/${caseId}/evidence-url?path=${adminId}/proof.jpg`)
      .set('Authorization', token());
    expect(found.status).toBe(200);
    expect(found.body.url).toContain('/files/signed?bucket=complaint-evidence');
  });

  it('uploads through the local storage boundary and records a storage object', async () => {
    const response = await request(app)
      .post('/api/v1/admin/uploads')
      .set('Authorization', token())
      .send({
        bucket: 'public-media', file_name: 'banner.png', mime_type: 'image/png',
        base64: Buffer.from('image').toString('base64'), owner_type: 'admin',
      });
    expect(response.status).toBe(201);
    expect(response.body.url).toContain('/files/public-media/');
    expect(db.storageObject.create).toHaveBeenCalled();
    expect(db.auditLog.create).toHaveBeenCalled();
  });

  it('applies bounded filters to lists without trusting unknown query keys', async () => {
    db.auditLog.findMany.mockResolvedValue([]);
    const response = await request(app)
      .get('/api/v1/admin/audit-log?page=2&page_size=5&action=REFUND&entity=RefundRecord')
      .set('Authorization', token());
    expect(response.status).toBe(200);
    expect(db.auditLog.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 10, take: 5 }));
    expect(db.auditLog.count).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ action: 'REFUND', entity: expect.anything() }),
    }));
  });

  it('grants only the DRIVER role on approval and revokes existing sessions', async () => {
    const applicationId = 'aaaaaaaa-1111-4111-8111-111111111111';
    db.driverApplication.findUnique.mockResolvedValue({
      id: applicationId,
      userId: sellerUserId,
      status: 'PENDING',
      user: { status: 'ACTIVE' },
    });
    db.driverApplication.update.mockResolvedValue({ id: applicationId, userId: sellerUserId, status: 'APPROVED' });
    db.userRole.findUnique.mockResolvedValue(null);

    const response = await request(app)
      .patch(`/api/v1/admin/drivers/applications/${applicationId}/review`)
      .set('Authorization', token())
      .send({ status: 'approved' });

    expect(response.status).toBe(200);
    expect(db.userRole.create).toHaveBeenCalledWith({
      data: { userId: sellerUserId, role: 'DRIVER', assignedById: adminId },
    });
    expect(db.refreshToken.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: sellerUserId, revokedAt: null },
    }));
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it('revokes DRIVER access without suspending the customer account on suspension', async () => {
    const applicationId = 'bbbbbbbb-1111-4111-8111-111111111111';
    db.driverApplication.findUnique.mockResolvedValue({
      id: applicationId,
      userId: sellerUserId,
      status: 'APPROVED',
      user: { status: 'ACTIVE' },
    });
    db.driverApplication.update.mockResolvedValue({ id: applicationId, userId: sellerUserId, status: 'SUSPENDED' });
    db.userRole.findUnique.mockResolvedValue({ userId: sellerUserId });

    const response = await request(app)
      .patch(`/api/v1/admin/drivers/applications/${applicationId}/review`)
      .set('Authorization', token())
      .send({ status: 'suspended', note: 'Driver access suspended' });

    expect(response.status).toBe(200);
    expect(db.userRole.delete).toHaveBeenCalledWith({
      where: { userId_role: { userId: sellerUserId, role: 'DRIVER' } },
    });
    expect(db.refreshToken.updateMany).toHaveBeenCalled();
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it('requires an explanation when reconciled cash differs from reported COD', async () => {
    db.driverAssignment.findUnique.mockResolvedValue({
      id: inventoryId,
      orderId,
      driverUserId: sellerUserId,
      codCollectedAmount: 25,
      cashReconciledAmount: null,
      cashReconciledAt: null,
      cashReconciliationNote: null,
    });
    const response = await request(app)
      .post('/api/v1/admin/drivers/cash/reconcile')
      .set('Authorization', token())
      .send({ assignment_id: inventoryId, amount: 20 });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('RECONCILIATION_NOTE_REQUIRED');
    expect(db.driverAssignment.update).not.toHaveBeenCalled();
  });

  it('reconciles cash with a note and treats an identical retry as a replay', async () => {
    const reconciledAt = new Date();
    db.driverAssignment.findUnique.mockResolvedValue({
      id: inventoryId,
      orderId,
      driverUserId: sellerUserId,
      codCollectedAmount: 25,
      cashReconciledAmount: null,
      cashReconciledAt: null,
      cashReconciliationNote: null,
    });
    db.driverAssignment.update.mockResolvedValue({
      id: inventoryId,
      orderId,
      driverUserId: sellerUserId,
      codCollectedAmount: 25,
      cashReconciledAmount: 20,
      cashReconciledAt: reconciledAt,
      cashReconciliationNote: 'Short by five',
    });
    const response = await request(app)
      .post('/api/v1/admin/drivers/cash/reconcile')
      .set('Authorization', token())
      .send({ assignment_id: inventoryId, amount: 20, note: 'Short by five' });
    expect(response.status).toBe(200);
    expect(db.driverEvent.create).toHaveBeenCalledTimes(1);

    vi.clearAllMocks();
    db.$transaction.mockImplementation(async (input: unknown) =>
      typeof input === 'function' ? input(db) : Promise.all(input as unknown[]),
    );
    db.refreshToken.findFirst.mockResolvedValue({
      aal: 'aal2',
      mfaVerified: true,
      expiresAt: new Date(Date.now() + 3_600_000),
      user: { status: 'ACTIVE' },
    });
    db.driverAssignment.findUnique.mockResolvedValue({
      id: inventoryId,
      orderId,
      driverUserId: sellerUserId,
      codCollectedAmount: 25,
      cashReconciledAmount: 20,
      cashReconciledAt: reconciledAt,
      cashReconciliationNote: 'Short by five',
    });
    const replay = await request(app)
      .post('/api/v1/admin/drivers/cash/reconcile')
      .set('Authorization', token())
      .send({ assignment_id: inventoryId, amount: 20, note: 'Short by five' });
    expect(replay.status).toBe(200);
    expect(replay.body.replayed).toBe(true);
    expect(db.driverEvent.create).not.toHaveBeenCalled();
  });

  it('rejects reconciliation above the driver-reported collected amount', async () => {
    db.driverAssignment.findUnique.mockResolvedValue({
      id: inventoryId,
      orderId,
      driverUserId: sellerUserId,
      codCollectedAmount: 25,
      cashReconciledAmount: null,
      cashReconciledAt: null,
      cashReconciliationNote: null,
    });
    const response = await request(app)
      .post('/api/v1/admin/drivers/cash/reconcile')
      .set('Authorization', token())
      .send({ assignment_id: inventoryId, amount: 30, note: 'Over-collected' });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('RECONCILIATION_ABOVE_COLLECTED');
    expect(db.driverAssignment.update).not.toHaveBeenCalled();
    expect(db.driverEvent.create).not.toHaveBeenCalled();
  });

  it('rejects a conflicting second reconciliation without writing duplicate financial records', async () => {
    const reconciledAt = new Date();
    db.driverAssignment.findUnique.mockResolvedValue({
      id: inventoryId,
      orderId,
      driverUserId: sellerUserId,
      codCollectedAmount: 25,
      cashReconciledAmount: 20,
      cashReconciledAt: reconciledAt,
      cashReconciliationNote: 'Short by five',
    });
    const response = await request(app)
      .post('/api/v1/admin/drivers/cash/reconcile')
      .set('Authorization', token())
      .send({ assignment_id: inventoryId, amount: 25, note: 'Different amount' });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('ALREADY_RECONCILED');
    expect(db.driverAssignment.update).not.toHaveBeenCalled();
    expect(db.driverEvent.create).not.toHaveBeenCalled();
    expect(db.auditLog.create).not.toHaveBeenCalled();
  });

  it('returns 404 when the driver assignment does not exist', async () => {
    db.driverAssignment.findUnique.mockResolvedValue(null);
    const response = await request(app)
      .post('/api/v1/admin/drivers/cash/reconcile')
      .set('Authorization', token())
      .send({ assignment_id: inventoryId, amount: 10 });
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('removes the unused legacy orders/drivers/cash/reconcile endpoint', async () => {
    const response = await request(app)
      .post('/api/v1/admin/orders/drivers/cash/reconcile')
      .set('Authorization', token())
      .send({ assignment_id: inventoryId, amount: 10 });
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
    expect(db.driverAssignment.update).not.toHaveBeenCalled();
  });

  it('only assigns manual orders to active approved Drivers', async () => {
    db.order.findFirst.mockResolvedValue({ id: orderId });
    db.$queryRaw.mockResolvedValue([
      { orderStatus: 'READY_FOR_DISPATCH' },
    ]);
    db.driverApplication.findUnique.mockResolvedValue({
      status: 'APPROVED',
      user: { status: 'ACTIVE', roles: [{ role: 'DRIVER' }] },
    });
    db.driverAssignment.findUnique.mockResolvedValue(null);

    const response = await request(app)
      .post(`/api/v1/admin/manual-orders/${orderId}/assign-driver`)
      .set('Authorization', token())
      .send({ driver_user_id: sellerUserId });

    expect(response.status).toBe(200);
    expect(db.driverAssignment.create).toHaveBeenCalledWith({
      data: { orderId, driverUserId: sellerUserId, assignedById: adminId },
    });
    expect(db.driverEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ eventType: 'ASSIGNED', driverUserId: sellerUserId }),
    }));
  });

  it('generates only a hashed, expiring OTP for an active website delivery', async () => {
    db.driverAssignment.findUnique.mockResolvedValue({ id: inventoryId, status: 'PICKED_UP' });
    const response = await request(app)
      .post(`/api/v1/admin/orders/${orderId}/otp/generate`)
      .set('Authorization', token());

    expect(response.status).toBe(200);
    expect(response.body.code).toMatch(/^\d{6}$/);
    expect(db.deliveryOtpSecret.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { assignmentId: inventoryId },
      create: expect.objectContaining({
        orderId,
        otpHash: expect.stringMatching(/^[a-f0-9]{64}$/),
        expiresAt: expect.any(Date),
      }),
    }));
    expect(db.deliveryOtpSecret.upsert.mock.calls[0][0].create).not.toHaveProperty('code');
  });
});
