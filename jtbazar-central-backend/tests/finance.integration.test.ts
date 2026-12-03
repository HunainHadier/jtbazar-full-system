import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/database', () => {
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
      $queryRaw: vi.fn(),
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
  return { prisma: db, checkDatabase: db.checkDatabase, disconnectDatabase: db.disconnectDatabase };
});

vi.mock('../src/config/protectedIds', () => ({
  assertNotProtected: vi.fn(),
  protectedUserIds: new Set<string>(),
}));

vi.mock('../src/modules/auth/service', () => ({
  registerCustomer: vi.fn(), verifyPasswordOnly: vi.fn(), getAuthMethod: vi.fn(),
  sendEmailOtp: vi.fn(), verifyEmailOtp: vi.fn(), requestPasswordRecovery: vi.fn(),
  updatePassword: vi.fn(), createMfaChallengeForUser: vi.fn(), startPasswordLogin: vi.fn(),
  verifyOtpChallenge: vi.fn(), verifyMfaChallenge: vi.fn(), startGoogleLogin: vi.fn(),
  refreshSession: vi.fn(), logoutSession: vi.fn(), setupMfa: vi.fn(), enableMfa: vi.fn(),
  disableMfa: vi.fn(), resetSession: vi.fn(), resetPassword: vi.fn(), currentUser: vi.fn(),
}));

vi.mock('../src/modules/storage/localStorage', () => ({
  ALLOWED_BUCKETS: [
    'customer-avatars', 'vendor-documents', 'product-images', 'product-drafts',
    'product-videos', 'shop-images', 'public-media', 'complaint-evidence',
    'driver-documents', 'delivery-proofs',
  ],
  saveBase64Upload: vi.fn(), removeUpload: vi.fn(), deleteUpload: vi.fn(),
  readUpload: vi.fn(), uploadSignature: vi.fn(),
}));

import { prisma } from '../src/config/database';
import { createApp } from '../src/app';
import { signAccessToken } from '../src/modules/auth/tokens';
import { itemAmounts } from '../src/modules/finance/settlements.service';

const db = prisma as unknown as Record<string, any>;
const app = createApp();
const adminId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const sellerId = '33333333-3333-4333-8333-333333333333';
const buyerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const orderId = '55555555-5555-4555-8555-555555555555';
const itemId = '66666666-6666-4666-8666-666666666666';
const caseId = '77777777-7777-4777-8777-777777777777';
const refundId = '12121212-1212-4121-8121-121212121212';
const batchId = '13131313-1313-4131-8131-131313131313';

function token(roles: string[] = ['ADMIN']) {
  return `Bearer ${signAccessToken({
    userId: adminId, sessionId: 'admin-session', roles, aal: 'aal2', mfaVerified: true,
  })}`;
}

const refundCase = {
  id: caseId,
  orderId,
  buyerId,
  sellerId,
  status: 'APPROVED',
  caseKind: 'REFUND',
  evidence: [{ path: `${adminId}/proof.png` }],
  order: { id: orderId, paymentStatus: 'PAID', orderStatus: 'DELIVERED' },
  buyer: { id: buyerId },
  orderItem: {
    id: itemId, orderId, sellerId, deliveryStatus: 'DELIVERED',
    lineTotal: 1000, quantity: 2, cancelledQuantity: 0,
  },
  refunds: [] as any[],
};

const payableItem = {
  id: itemId,
  orderId,
  sellerId,
  productNameSnapshot: 'Test product',
  deliveryStatus: 'DELIVERED',
  quantity: 2,
  cancelledQuantity: 0,
  lineTotal: 1000,
  grossLineTotal: 1200,
  vendorBasePriceSnapshot: 600,
  commissionPercentSnapshot: 10,
  commissionAmountSnapshot: 120,
  order: { orderNumber: 'JT-100', createdAt: new Date(), deliveredAt: new Date() },
  seller: { shopName: 'Test Shop' },
  refunds: [] as any[],
  settlements: [] as any[],
};

beforeEach(() => {
  vi.clearAllMocks();
  db.$transaction.mockImplementation(async (input: unknown) =>
    typeof input === 'function' ? input(db) : Promise.all(input as unknown[]));
  db.$queryRaw.mockResolvedValue([]);
  for (const name of ['case', 'refundRecord', 'settlementBatch', 'settlementItem', 'auditLog', 'orderItem', 'sellerProfile']) {
    db[name].findMany.mockResolvedValue([]);
    db[name].count.mockResolvedValue(0);
    db[name].findUnique.mockResolvedValue(null);
    db[name].findFirst.mockResolvedValue(null);
    db[name].create.mockResolvedValue({ id: `${name}-1` });
    db[name].update.mockResolvedValue({ id: `${name}-1` });
    db[name].createMany.mockResolvedValue({ count: 1 });
    db[name].aggregate.mockResolvedValue({ _sum: {} });
  }
  db.user.findUnique.mockResolvedValue({ status: 'ACTIVE' });
  db.refreshToken.findFirst.mockResolvedValue({
    aal: 'aal2', mfaVerified: true, expiresAt: new Date(Date.now() + 3_600_000), user: { status: 'ACTIVE' },
  });
  db.sellerProfile.findUnique.mockResolvedValue({ id: sellerId, status: 'APPROVED' });
  db.sellerProfile.findMany.mockResolvedValue([{ id: sellerId, shopName: 'Test Shop' }]);
  db.case.findUnique.mockResolvedValue(refundCase);
  db.orderItem.findMany.mockResolvedValue([]);
  db.refundRecord.create.mockResolvedValue({ id: refundId, amount: 500, status: 'PENDING', method: 'CASH' });
  db.refundRecord.update.mockResolvedValue({ id: refundId, status: 'COMPLETED', method: 'CASH' });
  db.settlementBatch.create.mockResolvedValue({ id: batchId, amount: 1080, status: 'PAID', method: 'BANK_TRANSFER' });
});

describe('refund financial calculations', () => {
  it('caps a full refund at the customer line value and records relationships', async () => {
    db.orderItem.findMany.mockResolvedValue([{ id: itemId, lineTotal: 1000, refunds: [] }]);
    const response = await request(app)
      .post('/api/v1/admin/refunds')
      .set('Authorization', token())
      .send({ case_id: caseId, amount: 1000, method: 'cash', note: 'Full refund after return' });

    expect(response.status).toBe(201);
    expect(db.refundRecord.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        caseId, orderId, orderItemId: itemId, buyerId, createdById: adminId, status: 'PENDING',
      }),
    }));
    expect(db.auditLog.create.mock.calls[0][0].data.details).toMatchObject({
      event: 'created', case_id: caseId, order_item_id: itemId, amount: 1000,
    });
  });

  it('accepts a partial refund below the eligible balance', async () => {
    db.orderItem.findMany.mockResolvedValue([{ id: itemId, lineTotal: 1000, refunds: [] }]);
    const response = await request(app)
      .post('/api/v1/admin/refunds')
      .set('Authorization', token())
      .send({ case_id: caseId, amount: 250.25, method: 'bank_transfer', note: 'Partial goodwill refund' });
    expect(response.status).toBe(201);
  });

  it('rejects a refund above the remaining eligible item amount', async () => {
    db.orderItem.findMany.mockResolvedValue([{ id: itemId, lineTotal: 1000, refunds: [] }]);
    const response = await request(app)
      .post('/api/v1/admin/refunds')
      .set('Authorization', token())
      .send({ case_id: caseId, amount: 1000.01, method: 'cash', note: 'Too large' });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('REFUND_EXCEEDS_ELIGIBLE_AMOUNT');
    expect(db.refundRecord.create).not.toHaveBeenCalled();
  });

  it('rejects a second partial refund that exceeds the balance already reserved', async () => {
    db.case.findUnique.mockResolvedValue({
      ...refundCase,
      refunds: [{ id: 'refund-1', amount: 750, status: 'COMPLETED' }],
    });
    db.orderItem.findMany.mockResolvedValue([{ id: itemId, lineTotal: 1000, refunds: [{ amount: 750, status: 'COMPLETED' }] }]);
    const response = await request(app)
      .post('/api/v1/admin/refunds')
      .set('Authorization', token())
      .send({ case_id: caseId, amount: 300, method: 'cash', note: 'Second partial refund' });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('REFUND_EXCEEDS_ELIGIBLE_AMOUNT');
  });

  it('returns the original record for an idempotent replay', async () => {
    db.refundRecord.findFirst.mockResolvedValue({ id: refundId, status: 'PENDING', method: 'CASH' });
    const response = await request(app)
      .post('/api/v1/admin/refunds')
      .set('Authorization', token())
      .set('Idempotency-Key', 'refund-key-12345')
      .send({ case_id: caseId, amount: 100, method: 'cash', note: 'Duplicate submission' });
    expect(response.status).toBe(200);
    expect(response.body.id).toBe(refundId);
    expect(db.refundRecord.create).not.toHaveBeenCalled();
  });

  it('rejects refunds on unpaid orders and invalid case states', async () => {
    db.case.findUnique.mockResolvedValue({ ...refundCase, order: { id: orderId, paymentStatus: 'UNPAID' } });
    const unpaid = await request(app)
      .post('/api/v1/admin/refunds')
      .set('Authorization', token())
      .send({ case_id: caseId, amount: 10, method: 'cash', note: 'Invalid payment state' });
    expect(unpaid.status).toBe(400);
    expect(unpaid.body.error.code).toBe('INVALID_PAYMENT_STATE');

    db.case.findUnique.mockResolvedValue({ ...refundCase, status: 'OPEN' });
    const openCase = await request(app)
      .post('/api/v1/admin/refunds')
      .set('Authorization', token())
      .send({ case_id: caseId, amount: 10, method: 'cash', note: 'Not decided yet' });
    expect(openCase.status).toBe(400);
    expect(openCase.body.error.code).toBe('INVALID_CASE');
  });

  it('rolls back a failed refund write without writing an audit record', async () => {
    db.refundRecord.create.mockRejectedValueOnce(new Error('database unavailable'));
    const response = await request(app)
      .post('/api/v1/admin/refunds')
      .set('Authorization', token())
      .send({ case_id: caseId, amount: 100, method: 'cash', note: 'Will fail' });
    expect(response.status).toBe(500);
    expect(db.auditLog.create).not.toHaveBeenCalled();
  });

  it('exposes refund details and audit history to admins only', async () => {
    db.refundRecord.findUnique.mockResolvedValue({ id: refundId, status: 'PENDING', method: 'CASH' });
    db.auditLog.findMany.mockResolvedValue([{ id: 'audit-1', action: 'REFUND', details: { event: 'created' } }]);
    const detail = await request(app).get(`/api/v1/admin/refunds/${refundId}`).set('Authorization', token());
    expect(detail.status).toBe(200);
    expect(detail.body.status).toBe('pending');
    const history = await request(app).get(`/api/v1/admin/refunds/${refundId}/history`).set('Authorization', token());
    expect(history.status).toBe(200);
    expect(history.body[0].details.event).toBe('created');

    const denied = await request(app).get(`/api/v1/admin/refunds/${refundId}`).set('Authorization', token(['CUSTOMER']));
    expect(denied.status).toBe(403);
  });

  it('persists the reference and note when a pending refund is completed', async () => {
    db.refundRecord.findUnique.mockResolvedValue({ id: refundId, status: 'PENDING', method: 'CASH', amount: 100, orderId });
    db.order.findUnique.mockResolvedValue({ id: orderId, total: 1000, paymentStatus: 'PAID' });
    db.refundRecord.findMany.mockResolvedValue([{ amount: 100, status: 'COMPLETED' }]);
    const response = await request(app)
      .patch(`/api/v1/admin/refunds/${refundId}/status`)
      .set('Authorization', token())
      .send({ status: 'completed', reference: 'CASH-RECEIPT-1', note: 'Handed over manually' });
    expect(response.status).toBe(200);
    expect(db.refundRecord.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'COMPLETED', reference: 'CASH-RECEIPT-1', adminNote: 'Handed over manually' }),
    }));
    expect(db.auditLog.create.mock.calls[0][0].data.details).toMatchObject({
      event: 'status_changed', to: 'completed', recorded_manually: true,
    });
  });

  it('marks the order refunded when completing the final item refund', async () => {
    db.refundRecord.findUnique.mockResolvedValue({
      id: refundId, status: 'PENDING', method: 'CASH', amount: 1000,
      orderId, orderItemId: itemId,
    });
    db.order.findUnique.mockResolvedValue({
      id: orderId,
      total: 1000,
      paymentStatus: 'PAID',
      items: [{ id: itemId, lineTotal: 1000, refunds: [] }],
    });
    const response = await request(app)
      .patch(`/api/v1/admin/refunds/${refundId}/status`)
      .set('Authorization', token())
      .send({ status: 'completed', reference: 'CASH-REFUND-1', note: 'Final refund completed manually' });
    expect(response.status).toBe(200);
    expect(db.order.update).toHaveBeenCalledWith({
      where: { id: orderId },
      data: { paymentStatus: 'REFUNDED' },
    });
  });
});

describe('settlement calculations and writes', () => {
  it('calculates commission, refunds and previous settlements with Decimal-safe math', () => {
    const amounts = itemAmounts(payableItem, [{ amount: 300, status: 'COMPLETED' }]);
    expect(String(amounts.gross)).toBe('1200');
    expect(String(amounts.commission)).toBe('120');
    expect(String(amounts.refundAdjustment)).toBe('324');
    expect(String(amounts.payout)).toBe('756');
  });

  it('rejects missing commission snapshots instead of silently treating them as zero', () => {
    expect(() => itemAmounts({
      ...payableItem,
      commissionPercentSnapshot: null,
      commissionAmountSnapshot: null,
    }, [])).toThrow('missing commission snapshots');
  });

  it('accepts an explicit zero-percent commission snapshot', () => {
    const amounts = itemAmounts({
      ...payableItem,
      commissionPercentSnapshot: 0,
      commissionAmountSnapshot: null,
    }, []);
    expect(String(amounts.commission)).toBe('0');
  });

  it('returns authoritative vendor balances with refunds, settlements and platform exclusion', async () => {
    db.orderItem.findMany.mockResolvedValue([
      { ...payableItem, refunds: [{ amount: 300, status: 'COMPLETED' }], settlements: [{ payoutAmount: 200 }] },
      { ...payableItem, id: 'platform-item', sellerId: null, refunds: [], settlements: [] },
    ]);
    const response = await request(app).get('/api/v1/admin/settlements/balances').set('Authorization', token());
    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0]).toMatchObject({
      seller_id: sellerId,
      gross_sales: 1200,
      commission_amount: 120,
      refund_adjustment: 324,
      previously_settled: 200,
      net_payable: 556,
      eligible_items: 1,
    });
  });

  it('excludes fully refunded items from settlement candidates', async () => {
    db.orderItem.findMany.mockResolvedValue([
      payableItem,
      { ...payableItem, id: 'refunded-item', refunds: [{ amount: 1000, status: 'COMPLETED' }] },
    ]);
    const response = await request(app)
      .get(`/api/v1/admin/settlements/candidates?seller_id=${sellerId}`)
      .set('Authorization', token());
    expect(response.status).toBe(200);
    expect(response.body.count).toBe(1);
    expect(response.body.items[0]).toMatchObject({
      order_item_id: itemId, gross_amount: 1200, commission_amount: 120, payout_amount: 1080,
    });
  });

  it('records a settlement using server-calculated amounts', async () => {
    db.orderItem.findMany.mockResolvedValue([payableItem]);
    const response = await request(app)
      .post('/api/v1/admin/settlements')
      .set('Authorization', token())
      .send({ seller_id: sellerId, item_ids: [itemId], method: 'bank_transfer', admin_note: 'Verified payout', reference: 'TXN-1' });
    expect(response.status).toBe(201);
    expect(db.settlementBatch.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ sellerId, reference: 'TXN-1', createdById: adminId }),
    }));
    expect(String(db.settlementBatch.create.mock.calls[0][0].data.amount)).toBe('1080');
    expect(db.settlementItem.createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: [expect.objectContaining({ orderItemId: itemId })],
    }));
    const savedItem = db.settlementItem.createMany.mock.calls[0][0].data[0];
    expect([String(savedItem.grossAmount), String(savedItem.commissionAmount), String(savedItem.payoutAmount)])
      .toEqual(['1200', '120', '1080']);
    expect(db.auditLog.create.mock.calls[0][0].data.details).toMatchObject({
      event: 'created', amount: 1080, recorded_manually: true,
    });
  });

  it('reduces a settlement after a partial refund', async () => {
    db.orderItem.findMany.mockResolvedValue([{ ...payableItem, refunds: [{ amount: 300, status: 'PENDING' }] }]);
    const response = await request(app)
      .post('/api/v1/admin/settlements')
      .set('Authorization', token())
      .send({ seller_id: sellerId, item_ids: [itemId], method: 'cash', admin_note: 'Adjusted payout' });
    expect(response.status).toBe(201);
    expect(String(db.settlementBatch.create.mock.calls[0][0].data.amount)).toBe('756');
  });

  it('rejects overpayment on an item with no remaining payable amount', async () => {
    db.orderItem.findMany.mockResolvedValue([{ ...payableItem, refunds: [{ amount: 1000, status: 'COMPLETED' }] }]);
    const response = await request(app)
      .post('/api/v1/admin/settlements')
      .set('Authorization', token())
      .send({ seller_id: sellerId, item_ids: [itemId], method: 'cash', admin_note: 'Fully refunded item' });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('NO_PAYABLE_AMOUNT');
    expect(db.settlementBatch.create).not.toHaveBeenCalled();
  });

  it('replays an identical settlement request instead of paying twice', async () => {
    db.orderItem.findMany.mockResolvedValue([payableItem]);
    db.settlementBatch.findFirst.mockResolvedValue({ id: batchId, status: 'PAID' });
    const response = await request(app)
      .post('/api/v1/admin/settlements')
      .set('Authorization', token())
      .set('Idempotency-Key', 'settlement-key-12345')
      .send({ seller_id: sellerId, item_ids: [itemId], method: 'cash', admin_note: 'Duplicate payout' });
    expect(response.status).toBe(200);
    expect(response.body.id).toBe(batchId);
    expect(db.settlementBatch.create).not.toHaveBeenCalled();
    expect(db.settlementItem.createMany).not.toHaveBeenCalled();
  });

  it('maps a duplicate order-item constraint to a controlled conflict', async () => {
    db.orderItem.findMany.mockResolvedValue([payableItem]);
    db.settlementBatch.create.mockRejectedValueOnce({ code: 'P2002', meta: { target: ['SettlementItem_orderItemId_key'] } });
    const response = await request(app)
      .post('/api/v1/admin/settlements')
      .set('Authorization', token())
      .send({ seller_id: sellerId, item_ids: [itemId], method: 'cash', admin_note: 'Concurrent payout' });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('DUPLICATE_SETTLEMENT');
    expect(db.auditLog.create).not.toHaveBeenCalled();
  });

  it('exposes settlement details and audit history', async () => {
    db.settlementBatch.findUnique.mockResolvedValue({
      id: batchId, sellerId, amount: 1080, items: [], seller: { shopName: 'Test Shop' },
    });
    db.auditLog.findMany.mockResolvedValue([{ id: 'audit-1', action: 'SETTLEMENT', details: { event: 'created' } }]);
    const detail = await request(app).get(`/api/v1/admin/settlements/batches/${batchId}`).set('Authorization', token());
    expect(detail.status).toBe(200);
    expect(detail.body.seller_id).toBe(sellerId);
    const history = await request(app).get(`/api/v1/admin/settlements/batches/${batchId}/history`).set('Authorization', token());
    expect(history.status).toBe(200);
    expect(history.body[0].details.event).toBe('created');
  });

  it('requires an admin session for every financial endpoint', async () => {
    const endpoints = [
      '/api/v1/admin/refunds',
      '/api/v1/admin/settlements/balances',
      '/api/v1/admin/settlements/candidates',
      '/api/v1/admin/settlements/batches',
    ];
    for (const endpoint of endpoints) {
      const anonymous = await request(app).get(endpoint);
      expect(anonymous.status).toBe(401);
      const vendor = await request(app).get(endpoint).set('Authorization', token(['SELLER']));
      expect(vendor.status).toBe(403);
    }
  });
});
