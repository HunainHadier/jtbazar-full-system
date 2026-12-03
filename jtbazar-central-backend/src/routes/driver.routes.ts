import { Router, type Request } from 'express';
import { DriverAssignmentStatus, DriverEventType, DriverFailureReason, OrderStatus, VendorFulfillmentStatus } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../config/database';
import { requireAuth, requireRole } from '../middleware/auth';
import { ApiError } from '../middleware/errorHandler';
import { validate } from '../middleware/validate';
import { apiMoney } from '../modules/checkout/money';
import { collectCod, driverMilestone, type DriverMilestone } from '../modules/orderManagement/orderManagement.service';
import { constantTimeEqual, hashOtp } from '../modules/auth/crypto';
import { deleteUpload, saveBase64Upload } from '../modules/storage/localStorage';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();
const lower = (value: unknown) => (typeof value === 'string' ? value.toLowerCase() : null);
const iso = (value: unknown) => (value instanceof Date ? value.toISOString() : null);

router.use(requireAuth, requireRole('DRIVER'));
router.use(asyncHandler(async (req, _res, next) => {
  const eligible = await prisma.driverApplication.findFirst({
    where: {
      userId: req.auth!.userId,
      status: 'APPROVED',
      user: { status: 'ACTIVE', roles: { some: { role: 'DRIVER' } } },
    },
    select: { id: true },
  });
  if (!eligible) throw new ApiError(403, 'DRIVER_NOT_APPROVED', 'An active, approved Driver account is required.');
  next();
}));


router.get('/me', asyncHandler(async (req, res) => {
  const application = await prisma.driverApplication.findUnique({
    where: { userId: req.auth!.userId },
    include: { user: { select: { id: true, email: true, fullName: true, phone: true, avatarUrl: true, status: true } } },
  });
  if (!application) throw new ApiError(404, 'DRIVER_PROFILE_NOT_FOUND', 'Driver profile not found.');
  res.json({
    driver: {
      id: application.id,
      user_id: application.userId,
      full_name: application.fullName,
      phone: application.phone,
      email: application.user.email,
      avatar_url: application.user.avatarUrl,
      account_status: lower(application.user.status),
      application_status: lower(application.status),
      vehicle_type: application.vehicleType,
      company_name: application.companyName,
      current_address: application.currentAddress,
      current_lat: application.currentLat === null ? null : Number(application.currentLat),
      current_lng: application.currentLng === null ? null : Number(application.currentLng),
      is_available: application.isAvailable,
      last_location_at: iso(application.lastLocationAt),
    },
  });
}));

router.patch('/availability', validate(z.object({
  body: z.object({ available: z.boolean() }),
})), asyncHandler(async (req, res) => {
  const { available } = (req.parsed as { body: { available: boolean } }).body;
  const application = await prisma.driverApplication.update({
    where: { userId: req.auth!.userId },
    data: { isAvailable: available },
    select: { isAvailable: true, updatedAt: true },
  });
  res.json({ available: application.isAvailable, updated_at: application.updatedAt.toISOString() });
}));

router.patch('/location', validate(z.object({
  body: z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
  }),
})), asyncHandler(async (req, res) => {
  const { latitude, longitude } = (req.parsed as { body: { latitude: number; longitude: number } }).body;
  const now = new Date();
  const application = await prisma.driverApplication.update({
    where: { userId: req.auth!.userId },
    data: { currentLat: latitude, currentLng: longitude, lastLocationAt: now },
    select: { currentLat: true, currentLng: true, lastLocationAt: true },
  });
  res.json({
    latitude: application.currentLat === null ? null : Number(application.currentLat),
    longitude: application.currentLng === null ? null : Number(application.currentLng),
    updated_at: iso(application.lastLocationAt),
  });
}));

function requestKey(req: Request): string | undefined {
  const fromBody = req.body?.idempotency_key;
  if (typeof fromBody === 'string' && fromBody.trim().length >= 8) return fromBody.trim().slice(0, 120);
  const fromHeader = req.header('idempotency-key');
  return fromHeader && fromHeader.trim().length >= 8 ? fromHeader.trim().slice(0, 120) : undefined;
}

function mapAssignment(row: Record<string, any>) {
  return {
    id: row.id,
    status: lower(row.status),
    assigned_at: iso(row.assignedAt),
    picked_up_at: iso(row.pickedUpAt),
    delivered_at: iso(row.deliveredAt),
    failure_reason: row.failedReason ? lower(row.failedReason) : null,
    failure_note: row.failedNote,
    delivery_proof_path: row.deliveryProofPath,
    cod_collected_amount: row.codCollectedAmount === null ? null : apiMoney(row.codCollectedAmount),
    cash_reconciled_amount: row.cashReconciledAmount === null ? null : apiMoney(row.cashReconciledAmount),
    order: row.order ? {
      id: row.order.id,
      order_number: row.order.orderNumber,
      order_status: lower(row.order.orderStatus),
      payment_status: lower(row.order.paymentStatus),
      total: apiMoney(row.order.total),
      shipping_address: row.order.shippingAddress,
    } : null,
    items: (row.order?.items ?? []).map((item: Record<string, any>) => ({
      id: item.id,
      product_name_snapshot: item.productNameSnapshot,
      quantity: item.quantity,
      remaining_quantity: Math.max(0, item.quantity - item.cancelledQuantity),
      vendor_fulfillment_status: lower(item.vendorFulfillmentStatus),
    })),
    suborders: (row.order?.suborders ?? []).map((suborder: Record<string, any>) => ({
      id: suborder.id,
      suborder_number: suborder.suborderNumber,
      fulfillment_status: lower(suborder.fulfillmentStatus),
    })),
  };
}

async function ownedAssignment(req: Request) {
  const assignment = await prisma.driverAssignment.findUnique({
    where: { id: req.params.id },
    include: {
      order: {
        select: {
          id: true,
          orderNumber: true,
          orderStatus: true,
          paymentStatus: true,
          total: true,
          shippingAddress: true,
          items: { select: { id: true, productNameSnapshot: true, quantity: true, cancelledQuantity: true, vendorFulfillmentStatus: true } },
          suborders: { select: { id: true, suborderNumber: true, fulfillmentStatus: true } },
        },
      },
    },
  });
  if (!assignment || assignment.driverUserId !== req.auth!.userId) {
    throw new ApiError(404, 'NOT_FOUND', 'Delivery assignment not found.');
  }
  return assignment;
}

const listSchema = z.object({
  query: z.object({
    page: z.coerce.number().int().min(0).default(0),
    page_size: z.coerce.number().int().min(1).max(50).default(20),
    status: z.string().trim().max(40).default('all'),
  }),
});

router.get('/assignments', validate(listSchema), asyncHandler(async (req, res) => {
  const q = (req.parsed as z.infer<typeof listSchema>).query;
  const where: Record<string, unknown> = { driverUserId: req.auth!.userId };
  if (q.status !== 'all') {
    const status = q.status.toUpperCase();
    if (!Object.values(DriverAssignmentStatus).includes(status as DriverAssignmentStatus)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Unknown assignment status.');
    }
    where.status = status;
  }
  const include = {
    order: {
      select: {
        id: true,
        orderNumber: true,
        orderStatus: true,
        paymentStatus: true,
        total: true,
        shippingAddress: true,
        items: { select: { id: true, productNameSnapshot: true, quantity: true, cancelledQuantity: true, vendorFulfillmentStatus: true } },
        suborders: { select: { id: true, suborderNumber: true, fulfillmentStatus: true } },
      },
    },
  };
  const [rows, total] = await Promise.all([
    prisma.driverAssignment.findMany({
      where: where as never,
      include,
      orderBy: { assignedAt: 'desc' },
      skip: q.page * q.page_size,
      take: q.page_size,
    }),
    prisma.driverAssignment.count({ where: where as never }),
  ]);
  res.json({ assignments: rows.map(mapAssignment), total, page: q.page, page_size: q.page_size });
}));

router.get('/assignments/:id', asyncHandler(async (req, res) => {
  const assignment = await ownedAssignment(req);
  const events = await prisma.driverEvent.findMany({
    where: { assignmentId: assignment.id },
    orderBy: { createdAt: 'asc' },
    take: 100,
  });
  res.json({
    assignment: mapAssignment(assignment),
    timeline: events.map((event) => ({
      event_type: lower(event.eventType),
      details: event.details,
      created_at: event.createdAt.toISOString(),
    })),
  });
}));

const noteSchema = z.object({
  body: z.object({
    note: z.string().trim().max(1000).optional(),
    idempotency_key: z.string().trim().min(8).max(120).optional(),
  }).passthrough(),
});

const exceptionSchema = z.object({
  body: z.object({
    failure_reason: z.enum([
      'CUSTOMER_UNAVAILABLE',
      'ADDRESS_ISSUE',
      'CUSTOMER_REFUSED',
      'DELIVERY_FAILED',
    ]),
    note: z.string().trim().min(3).max(1000),
    idempotency_key: z.string().trim().min(8).max(120).optional(),
  }).passthrough(),
});

async function applyMilestone(req: Request, milestone: DriverMilestone) {
  const assignment = await ownedAssignment(req);
  const body = req.parsed ? (req.parsed as any).body : req.body;
  const result = await prisma.$transaction(async (tx) => {
    if (milestone === 'delivered') {
      if (!assignment.deliveryProofPath) {
        throw new ApiError(403, 'DELIVERY_PROOF_REQUIRED', 'Upload delivery proof before completing this delivery.');
      }
      const otp = await tx.deliveryOtpSecret.findUnique({ where: { assignmentId: assignment.id } });
      if (!otp?.verifiedAt) throw new ApiError(403, 'DELIVERY_OTP_REQUIRED', 'A valid delivery OTP must be verified before completing delivery.');
    }
    return driverMilestone(tx, {
      orderId: assignment.orderId,
      driverId: req.auth!.userId,
      milestone,
      reason: body?.note ?? null,
      proofPath: milestone === 'delivered' ? assignment.deliveryProofPath : null,
      failureReason: body?.failure_reason as DriverFailureReason | undefined,
      idempotencyKey: requestKey(req),
    });
  });
  return result;
}

router.post('/assignments/:id/pickup', validate(noteSchema), asyncHandler(async (req, res) => {
  const result = await applyMilestone(req, 'picked_up');
  res.json({ replayed: result.replayed, status: lower(result.assignment.status), order_status: lower(result.order.orderStatus) as OrderStatus | null });
}));

router.post('/assignments/:id/out-for-delivery', validate(noteSchema), asyncHandler(async (req, res) => {
  const result = await applyMilestone(req, 'out_for_delivery');
  res.json({ replayed: result.replayed, status: lower(result.assignment.status), order_status: lower(result.order.orderStatus) as OrderStatus | null });
}));

router.post('/assignments/:id/verify-otp', validate(z.object({
  body: z.object({ code: z.string().regex(/^\d{6}$/) }),
})), asyncHandler(async (req, res) => {
  const assignment = await ownedAssignment(req);
  if (assignment.status !== DriverAssignmentStatus.PICKED_UP) {
    throw new ApiError(409, 'INVALID_STATUS', 'The delivery must be picked up before OTP verification.');
  }
  const { code } = (req.parsed as { body: { code: string } }).body;
  const result = await prisma.$transaction(async (tx) => {
    const secret = await tx.deliveryOtpSecret.findUnique({ where: { assignmentId: assignment.id } });
    const now = new Date();
    if (!secret || secret.verifiedAt || secret.expiresAt <= now || secret.attempts >= 5) {
      return { kind: 'invalid' as const };
    }
    if (!constantTimeEqual(secret.otpHash, hashOtp('delivery', code))) {
      await tx.deliveryOtpSecret.updateMany({
        where: { id: secret.id, verifiedAt: null, expiresAt: { gt: now }, attempts: { lt: 5 } },
        data: { attempts: { increment: 1 } },
      });
      return { kind: 'invalid' as const };
    }
    const claimed = await tx.deliveryOtpSecret.updateMany({
      where: { id: secret.id, verifiedAt: null, expiresAt: { gt: now }, attempts: { lt: 5 } },
      data: { verifiedAt: now },
    });
    if (claimed.count !== 1) return { kind: 'already_used' as const };
    await tx.driverEvent.create({
      data: {
        assignmentId: assignment.id,
        orderId: assignment.orderId,
        driverUserId: req.auth!.userId,
        eventType: DriverEventType.OTP_VERIFIED,
      },
    });
    return { kind: 'verified' as const };
  });
  if (result.kind === 'invalid') throw new ApiError(400, 'INVALID_DELIVERY_OTP', 'The delivery OTP is invalid, expired, or already used.');
  if (result.kind === 'already_used') throw new ApiError(409, 'DELIVERY_OTP_ALREADY_USED', 'The delivery OTP has already been used.');
  res.json({ verified: true });
}));

const proofSchema = z.object({
  body: z.object({
    mime_type: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
    base64: z.string().min(1).max(7_000_000),
  }),
});

router.post('/assignments/:id/proof', validate(proofSchema), asyncHandler(async (req, res) => {
  const assignment = await ownedAssignment(req);
  if (assignment.status !== DriverAssignmentStatus.PICKED_UP) {
    throw new ApiError(409, 'INVALID_STATUS', 'Delivery proof can only be uploaded for an active picked-up delivery.');
  }
  if (assignment.deliveryProofPath) throw new ApiError(409, 'PROOF_ALREADY_UPLOADED', 'Delivery proof has already been uploaded.');
  const { mime_type: mimeType, base64 } = (req.parsed as z.infer<typeof proofSchema>).body;
  const extension = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : mimeType === 'image/avif' ? 'avif' : 'jpg';
  const key = `${assignment.id}/${req.auth!.userId}-${randomUUID()}.${extension}`;
  const upload = await saveBase64Upload('delivery-proofs', key, base64, mimeType, 5 * 1024 * 1024);
  try {
    await prisma.$transaction(async (tx) => {
      const updated = await tx.driverAssignment.updateMany({
        where: { id: assignment.id, driverUserId: req.auth!.userId, deliveryProofPath: null, status: DriverAssignmentStatus.PICKED_UP },
        data: { deliveryProofPath: upload.key },
      });
      if (updated.count !== 1) throw new ApiError(409, 'PROOF_ALREADY_UPLOADED', 'Delivery proof has already been uploaded or the assignment is no longer active.');
      await tx.driverEvent.create({
        data: {
          assignmentId: assignment.id,
          orderId: assignment.orderId,
          driverUserId: req.auth!.userId,
          eventType: DriverEventType.PROOF_UPLOADED,
          details: { proof_path: upload.key },
        },
      });
    });
  } catch (error) {
    await deleteUpload('delivery-proofs', upload.key);
    throw error;
  }
  res.status(201).json({ uploaded: true });
}));

router.post('/assignments/:id/delivered', validate(noteSchema), asyncHandler(async (req, res) => {
  const result = await applyMilestone(req, 'delivered');
  res.json({ replayed: result.replayed, status: lower(result.assignment.status), order_status: lower(result.order.orderStatus) as OrderStatus | null });
}));

router.post('/assignments/:id/failed', validate(exceptionSchema), asyncHandler(async (req, res) => {
  const result = await applyMilestone(req, 'failed');
  res.json({ replayed: result.replayed, status: lower(result.assignment.status), order_status: lower(result.order.orderStatus) as OrderStatus | null });
}));

router.post('/assignments/:id/refused', validate(exceptionSchema), asyncHandler(async (req, res) => {
  const result = await applyMilestone(req, 'refused');
  res.json({ replayed: result.replayed, status: lower(result.assignment.status), order_status: lower(result.order.orderStatus) as OrderStatus | null });
}));

router.post('/assignments/:id/cod', validate(z.object({
  body: z.object({ amount: z.coerce.number().positive(), idempotency_key: z.string().trim().min(8).max(120) }),
})), asyncHandler(async (req, res) => {
  const assignment = await ownedAssignment(req);
  if (assignment.status !== DriverAssignmentStatus.DELIVERED) {
    throw new ApiError(409, 'INVALID_STATUS', 'COD can only be recorded after delivery.');
  }
  const { amount, idempotency_key: idempotencyKey } = (req.parsed as { body: { amount: number; idempotency_key: string } }).body;
  const result = await prisma.$transaction(async (tx) => {
    const collected = await collectCod(tx, {
      orderId: assignment.orderId,
      actor: { id: req.auth!.userId, role: 'DRIVER' },
      amount,
      idempotencyKey,
    });
    if (collected.replayed) return { replayed: true, amount: assignment.codCollectedAmount === null ? null : apiMoney(assignment.codCollectedAmount) };
    const total = collected.payment ? apiMoney(collected.payment.amount) : amount;
    await tx.driverAssignment.update({
      where: { id: assignment.id },
      data: { codCollectedAmount: total, codCollectedAt: new Date() },
    });
    await tx.driverEvent.create({
      data: {
        assignmentId: assignment.id,
        orderId: assignment.orderId,
        driverUserId: req.auth!.userId,
        eventType: DriverEventType.COD_COLLECTED,
        details: { amount, total_collected: total },
      },
    });
    return { replayed: false, amount: total };
  });
  res.json(result);
}));

export default router;
