import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/database', () => {
  const cache: Record<string, Record<string, ReturnType<typeof vi.fn>>> = {};
  const model = (name: string) => {
    if (!cache[name]) cache[name] = new Proxy({} as Record<string, ReturnType<typeof vi.fn>>, {
      get(target, key) {
        const method = String(key);
        if (method === 'then') return undefined;
        if (!(method in target)) target[method] = vi.fn();
        return target[method];
      },
    }) as Record<string, ReturnType<typeof vi.fn>>;
    return cache[name];
  };
  const db = new Proxy({
    $transaction: vi.fn(),
    checkDatabase: vi.fn(),
    disconnectDatabase: vi.fn(),
  } as Record<string, unknown>, {
    get(target, key) {
      if (typeof key === 'string' && key in target) return target[key];
      return model(String(key));
    },
  });
  return { prisma: db, checkDatabase: db.checkDatabase, disconnectDatabase: db.disconnectDatabase };
});

vi.mock('../src/modules/orderManagement/orderManagement.service', () => ({
  collectCod: vi.fn(),
  driverMilestone: vi.fn(),
}));

vi.mock('../src/modules/storage/localStorage', () => ({
  deleteUpload: vi.fn(),
  saveBase64Upload: vi.fn(),
}));

import { prisma } from '../src/config/database';
import { createApp } from '../src/app';
import { signAccessToken } from '../src/modules/auth/tokens';
import { hashOtp } from '../src/modules/auth/crypto';
import { collectCod, driverMilestone } from '../src/modules/orderManagement/orderManagement.service';
import { deleteUpload, saveBase64Upload } from '../src/modules/storage/localStorage';

const db = prisma as unknown as Record<string, any>;
const app = createApp();
const driverId = '11111111-1111-4111-8111-111111111111';
const otherDriverId = '22222222-2222-4222-8222-222222222222';
const assignmentId = '33333333-3333-4333-8333-333333333333';
const orderId = '44444444-4444-4444-8444-444444444444';

const assignment = {
  id: assignmentId,
  orderId,
  driverUserId: driverId,
  status: 'PICKED_UP',
  deliveryProofPath: null,
  codCollectedAmount: null,
  order: {
    id: orderId,
    orderNumber: 'JT-100',
    orderStatus: 'OUT_FOR_DELIVERY',
    paymentStatus: 'PENDING',
    total: 25,
    shippingAddress: {},
    items: [],
    suborders: [],
  },
};

function auth(userId = driverId) {
  return `Bearer ${signAccessToken({
    userId,
    sessionId: `driver-session-${userId}`,
    roles: ['DRIVER', 'CUSTOMER'],
    aal: 'aal1',
    mfaVerified: false,
  })}`;
}

beforeEach(() => {
  vi.clearAllMocks();
  db.$transaction.mockImplementation(async (input: unknown) =>
    typeof input === 'function' ? input(db) : Promise.all(input as unknown[]),
  );
  db.refreshToken.findFirst.mockResolvedValue({
    aal: 'aal1',
    mfaVerified: false,
    expiresAt: new Date(Date.now() + 3_600_000),
    user: { status: 'ACTIVE' },
  });
  db.driverApplication.findFirst.mockResolvedValue({ id: 'approved-application' });
  db.driverAssignment.findUnique.mockResolvedValue(assignment);
  db.driverAssignment.findMany.mockResolvedValue([]);
  db.driverAssignment.count.mockResolvedValue(0);
  db.deliveryOtpSecret.findUnique.mockResolvedValue(null);
  db.deliveryOtpSecret.updateMany.mockResolvedValue({ count: 1 });
  db.driverEvent.create.mockResolvedValue({ id: 'driver-event' });
  db.driverAssignment.update.mockResolvedValue({ ...assignment, codCollectedAmount: 25 });
  db.driverAssignment.updateMany.mockResolvedValue({ count: 1 });
  vi.mocked(driverMilestone).mockResolvedValue({
    replayed: false,
    order: { orderStatus: 'DELIVERED' },
    assignment: { status: 'DELIVERED' },
  } as never);
  vi.mocked(collectCod).mockResolvedValue({
    replayed: false,
    payment: { amount: 25 },
  } as never);
  vi.mocked(saveBase64Upload).mockResolvedValue({
    bucket: 'delivery-proofs',
    key: `${assignmentId}/${driverId}/proof.jpg`,
    url: '/files/delivery-proofs/proof.jpg',
  });
  vi.mocked(deleteUpload).mockResolvedValue({ existed: true, deleted: true });
});

describe('Driver delivery routes', () => {
  it('blocks an unapproved or suspended Driver even with a DRIVER token claim', async () => {
    db.driverApplication.findFirst.mockResolvedValue(null);
    const response = await request(app)
      .get('/api/v1/driver/assignments')
      .set('Authorization', auth());
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('DRIVER_NOT_APPROVED');
  });

  it('does not expose another driver assignment', async () => {
    db.driverAssignment.findUnique.mockResolvedValue({ ...assignment, driverUserId: otherDriverId });
    const response = await request(app)
      .get(`/api/v1/driver/assignments/${assignmentId}`)
      .set('Authorization', auth());
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('increments OTP attempts for an incorrect code and rejects expired codes', async () => {
    db.deliveryOtpSecret.findUnique.mockResolvedValue({
      id: 'otp-id',
      otpHash: hashOtp('delivery', '123456'),
      expiresAt: new Date(Date.now() + 60_000),
      verifiedAt: null,
      attempts: 0,
    });
    const wrong = await request(app)
      .post(`/api/v1/driver/assignments/${assignmentId}/verify-otp`)
      .set('Authorization', auth())
      .send({ code: '654321' });
    expect(wrong.status).toBe(400);
    expect(db.deliveryOtpSecret.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { attempts: { increment: 1 } },
    }));

    vi.clearAllMocks();
    db.deliveryOtpSecret.findUnique.mockResolvedValue({
      id: 'otp-id',
      otpHash: hashOtp('delivery', '123456'),
      expiresAt: new Date(Date.now() - 1_000),
      verifiedAt: null,
      attempts: 0,
    });
    const expired = await request(app)
      .post(`/api/v1/driver/assignments/${assignmentId}/verify-otp`)
      .set('Authorization', auth())
      .send({ code: '123456' });
    expect(expired.status).toBe(400);
    expect(db.deliveryOtpSecret.updateMany).not.toHaveBeenCalled();
  });

  it('verifies a valid OTP once and records the verification event', async () => {
    db.deliveryOtpSecret.findUnique.mockResolvedValue({
      id: 'otp-id',
      otpHash: hashOtp('delivery', '123456'),
      expiresAt: new Date(Date.now() + 60_000),
      verifiedAt: null,
      attempts: 0,
    });
    const response = await request(app)
      .post(`/api/v1/driver/assignments/${assignmentId}/verify-otp`)
      .set('Authorization', auth())
      .send({ code: '123456' });
    expect(response.status).toBe(200);
    expect(response.body.verified).toBe(true);
    expect(db.deliveryOtpSecret.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { verifiedAt: expect.any(Date) },
    }));
    expect(db.driverEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ eventType: 'OTP_VERIFIED', driverUserId: driverId }),
    }));
  });

  it('rejects a replayed OTP without updating or recording a second verification', async () => {
    db.deliveryOtpSecret.findUnique.mockResolvedValue({
      id: 'otp-id',
      otpHash: hashOtp('delivery', '123456'),
      expiresAt: new Date(Date.now() + 60_000),
      verifiedAt: new Date(),
      attempts: 0,
    });
    const response = await request(app)
      .post(`/api/v1/driver/assignments/${assignmentId}/verify-otp`)
      .set('Authorization', auth())
      .send({ code: '123456' });
    expect(response.status).toBe(400);
    expect(db.deliveryOtpSecret.updateMany).not.toHaveBeenCalled();
    expect(db.driverEvent.create).not.toHaveBeenCalled();
  });

  it('does not accept further guesses after the OTP attempt limit', async () => {
    db.deliveryOtpSecret.findUnique.mockResolvedValue({
      id: 'otp-id',
      otpHash: hashOtp('delivery', '123456'),
      expiresAt: new Date(Date.now() + 60_000),
      verifiedAt: null,
      attempts: 5,
    });
    const response = await request(app)
      .post(`/api/v1/driver/assignments/${assignmentId}/verify-otp`)
      .set('Authorization', auth())
      .send({ code: '123456' });
    expect(response.status).toBe(400);
    expect(db.deliveryOtpSecret.updateMany).not.toHaveBeenCalled();
  });

  it('requires an OTP before marking an assignment delivered', async () => {
    db.deliveryOtpSecret.findUnique.mockResolvedValue(null);
    const response = await request(app)
      .post(`/api/v1/driver/assignments/${assignmentId}/delivered`)
      .set('Authorization', auth())
      .send({ idempotency_key: 'delivery-test-key' });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('DELIVERY_OTP_REQUIRED');
    expect(driverMilestone).not.toHaveBeenCalled();
  });

  it('uploads proof to a server-generated private path for the owned assignment', async () => {
    const response = await request(app)
      .post(`/api/v1/driver/assignments/${assignmentId}/proof`)
      .set('Authorization', auth())
      .send({ mime_type: 'image/jpeg', base64: Buffer.from('proof').toString('base64') });
    expect(response.status).toBe(201);
    expect(saveBase64Upload).toHaveBeenCalledWith(
      'delivery-proofs',
      expect.stringMatching(new RegExp(`^${assignmentId}/${driverId}-`)),
      expect.any(String),
      'image/jpeg',
      5 * 1024 * 1024,
    );
    expect(db.driverAssignment.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ driverUserId: driverId, deliveryProofPath: null }),
    }));
  });

  it('records COD through the shared payment service and does not duplicate replayed collections', async () => {
    db.driverAssignment.findUnique.mockResolvedValue({ ...assignment, status: 'DELIVERED', codCollectedAmount: 25 });
    const response = await request(app)
      .post(`/api/v1/driver/assignments/${assignmentId}/cod`)
      .set('Authorization', auth())
      .send({ amount: 25, idempotency_key: 'cod-payment-123' });
    expect(response.status).toBe(200);
    expect(response.body.amount).toBe(25);
    expect(collectCod).toHaveBeenCalled();
    expect(vi.mocked(collectCod).mock.calls[0][1]).toEqual(expect.objectContaining({
      orderId,
      actor: { id: driverId, role: 'DRIVER' },
      amount: 25,
      idempotencyKey: 'cod-payment-123',
    }));
    expect(db.driverEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ eventType: 'COD_COLLECTED' }),
    }));

    vi.clearAllMocks();
    db.$transaction.mockImplementation(async (input: unknown) =>
      typeof input === 'function' ? input(db) : Promise.all(input as unknown[]),
    );
    db.refreshToken.findFirst.mockResolvedValue({
      aal: 'aal1',
      mfaVerified: false,
      expiresAt: new Date(Date.now() + 3_600_000),
      user: { status: 'ACTIVE' },
    });
    db.driverApplication.findFirst.mockResolvedValue({ id: 'approved-application' });
    db.driverAssignment.findUnique.mockResolvedValue({ ...assignment, status: 'DELIVERED', codCollectedAmount: 25 });
    vi.mocked(collectCod).mockResolvedValue({ replayed: true, payment: null } as never);
    const replay = await request(app)
      .post(`/api/v1/driver/assignments/${assignmentId}/cod`)
      .set('Authorization', auth())
      .send({ amount: 25, idempotency_key: 'cod-payment-123' });
    expect(replay.status).toBe(200);
    expect(replay.body.replayed).toBe(true);
    expect(db.driverEvent.create).not.toHaveBeenCalled();
  });
});
