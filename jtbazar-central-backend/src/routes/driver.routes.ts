import { Router, type Request } from 'express';
import { DriverAssignmentStatus, DriverFailureReason, OrderStatus, VendorFulfillmentStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/database';
import { requireAuth, requireRole } from '../middleware/auth';
import { ApiError } from '../middleware/errorHandler';
import { validate } from '../middleware/validate';
import { apiMoney } from '../modules/checkout/money';
import { driverMilestone, type DriverMilestone } from '../modules/orderManagement/orderManagement.service';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();
router.use(requireAuth, requireRole('DRIVER'));

const lower = (value: unknown) => (typeof value === 'string' ? value.toLowerCase() : null);
const iso = (value: unknown) => (value instanceof Date ? value.toISOString() : null);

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
    proof_path: z.string().trim().max(512).optional(),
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
  const result = await prisma.$transaction((tx) => driverMilestone(tx, {
    orderId: assignment.orderId,
    driverId: req.auth!.userId,
    milestone,
    reason: body?.note ?? null,
    proofPath: body?.proof_path ?? null,
    failureReason: body?.failure_reason as DriverFailureReason | undefined,
    idempotencyKey: requestKey(req),
  }));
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

export default router;
