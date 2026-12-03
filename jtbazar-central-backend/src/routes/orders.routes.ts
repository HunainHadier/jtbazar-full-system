import {
  DeliveryStatus,
  DriverAssignmentStatus,
  OrderStatus,
  OutboxChannel,
  PaymentMethod,
  PaymentStatus,
  ReviewStatus,
  ReviewTarget,
  CaseKind,
  CaseStatus,
  ConfirmationStatus,
  StockReportDecision,
} from '@prisma/client';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { prisma } from '../config/database';
import { encryptSecret, hashOtp, numericCode } from '../modules/auth/crypto';
import {
  assertReplayFingerprint,
  checkoutFingerprint,
  executeCheckout,
  isIdempotencyUniqueError,
  newOrderNumber,
  replayResponse,
  type CheckoutBody,
} from '../modules/checkout/checkout.service';
import {
  issueDeliveryQuote,
  resolveDeliveryPricing,
  type DeliveryQuoteResponse,
} from '../modules/checkout/deliveryQuote';
import { apiMoney } from '../modules/checkout/money';
import { logEvent } from '../modules/logging';
import {
  applyCancellation,
  createCancellationRequest,
  decideOutOfStock,
  decidePlatformTakeover,
  getReplacementQuote,
  type Actor,
} from '../modules/orderManagement/orderManagement.service';
import { requireAuth } from '../middleware/auth';
import { ApiError } from '../middleware/errorHandler';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();
router.use(requireAuth);

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function json(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

function asNumber(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

const addressSchema = z.object({
  recipient_name: z.string().trim().min(1).max(150),
  phone: z.string().trim().min(1).max(32),
  address_line_1: z.string().trim().min(1).max(240),
  address_line_2: z.string().trim().max(240).nullable().optional(),
  city: z.string().trim().min(1).max(120),
  province: z.string().trim().max(120).nullable().optional(),
  postal_code: z.string().trim().max(32).nullable().optional(),
  delivery_instructions: z.string().trim().max(500).nullable().optional(),
  location_label: z.string().trim().max(60).nullable().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
});

const checkoutLineSchema = z.object({
  product_id: z.string().uuid(),
  variant_id: z.string().uuid().nullable().optional(),
  quantity: z.number().int().min(1).max(99),
  food_configuration: z.object({
    selections: z.array(z.object({ group_id: z.string().min(1).max(80), option_ids: z.array(z.string().min(1).max(80)).max(50) })).max(30).default([]),
    special_instructions: z.string().max(500).optional(),
  }).optional(),
});

const placeOrderSchema = z.object({
  body: z.object({
    customer_name: z.string().trim().min(1).max(150),
    customer_phone: z.string().trim().regex(/^(?:03\d{9}|\+923\d{9})$/, 'Enter exactly 03001234567 or +923001234567.'),
    customer_email: z.email().nullable().optional(),
    shipping_address: addressSchema,
    address_id: z.string().uuid().optional(),
    items: z.array(checkoutLineSchema).min(1).max(50),
    expected_lines: z.array(checkoutLineSchema.extend({
      unit_price: z.number().min(0).nullable().optional(),
    })).max(50).optional(),
    idempotency_key: z.string().trim().min(8).max(120),
    delivery_quote_token: z.string().trim().max(2000).optional(),
    customer_note: z.string().trim().max(1000).nullable().optional(),
    delivery_lat: z.number().min(-90).max(90).nullable().optional(),
    delivery_lng: z.number().min(-180).max(180).nullable().optional(),
    delivery_location_name: z.string().trim().max(300).nullable().optional(),
    delivery_location_captured_at: z.string().max(40).nullable().optional(),
    coupon_code: z.string().trim().max(80).nullable().optional(),
    // Legacy clients may echo the platform. Only website checkout is served by
    // this endpoint; other values are rejected with the original guard string.
    platform: z.enum(['website'], {
      error: 'This checkout endpoint is reserved for the website.',
    }).optional(),
  }),
});

router.get('/delivery-quote', asyncHandler(async (req, res) => {
  const lat = req.query.lat === undefined ? null : Number(req.query.lat);
  const lng = req.query.lng === undefined ? null : Number(req.query.lng);
  if (
    (lat !== null && (!Number.isFinite(lat) || lat < -90 || lat > 90)) ||
    (lng !== null && (!Number.isFinite(lng) || lng < -180 || lng > 180)) ||
    (lat === null) !== (lng === null)
  ) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Delivery coordinates are not valid.');
  }

  const pricing = await resolveDeliveryPricing(prisma, lat, lng);
  const response: DeliveryQuoteResponse = issueDeliveryQuote(req.auth!.userId, pricing, lat, lng);
  res.json(response);
}));

function mapOrder(row: {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  shippingAddress: unknown;
  customerNote: string | null;
  currency: string;
  subtotal: unknown;
  deliveryFee: unknown;
  discountAmount: unknown;
  total: unknown;
  orderStatus: OrderStatus;
  confirmationStatus: ConfirmationStatus;
  confirmedAt: Date | null;
  confirmationNote: string | null;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  deliveryLat: unknown;
  deliveryLng: unknown;
  deliveryLocationName: string | null;
  deliveryLocationCapturedAt: Date | null;
  expectedDeliveryDate: Date | null;
  deliveryWindowStart: string | null;
  deliveryWindowEnd: string | null;
  deliveryNote: string | null;
  deliveryTimingConfirmedAt: Date | null;
  pricingBreakdown?: unknown;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: row.id,
    order_number: row.orderNumber,
    customer_name: row.customerName,
    customer_phone: row.customerPhone,
    customer_email: row.customerEmail,
    shipping_address_snapshot: json(row.shippingAddress),
    customer_note: row.customerNote,
    currency: row.currency,
    subtotal: apiMoney(row.subtotal),
    delivery_fee: apiMoney(row.deliveryFee),
    discount_amount: apiMoney(row.discountAmount),
    total: apiMoney(row.total),
    pricing_breakdown: json(row.pricingBreakdown ?? null),
    order_status: row.orderStatus.toLowerCase(),
    confirmation_status: row.confirmationStatus.toLowerCase(),
    confirmed_at: iso(row.confirmedAt),
    confirmation_note: row.confirmationNote,
    payment_method: row.paymentMethod.toLowerCase(),
    payment_status: row.paymentStatus.toLowerCase(),
    delivery_lat: asNumber(row.deliveryLat),
    delivery_lng: asNumber(row.deliveryLng),
    delivery_location_name: row.deliveryLocationName,
    delivery_location_captured_at: iso(row.deliveryLocationCapturedAt),
    expected_delivery_date: row.expectedDeliveryDate ? row.expectedDeliveryDate.toISOString().slice(0, 10) : null,
    delivery_window_start: row.deliveryWindowStart,
    delivery_window_end: row.deliveryWindowEnd,
    delivery_note: row.deliveryNote,
    delivery_timing_confirmed_at: iso(row.deliveryTimingConfirmedAt),
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
  };
}

function mapOrderItem(row: {
  id: string;
  orderId: string;
  productId: string | null;
  variantId: string | null;
  sellerId: string | null;
  sellerNameSnapshot?: string | null;
  productNameSnapshot: string;
  skuSnapshot: string | null;
  variantSnapshot: unknown;
  productSnapshot: unknown;
  quantity: number;
  unitPrice: unknown;
  lineTotal: unknown;
  grossLineTotal?: unknown;
  discountAmount?: unknown;
  cancelledQuantity: number;
  replacesOrderItemId?: string | null;
  stockUnavailableAt?: Date | null;
  stockArrangedDeadlineAt?: Date | null;
  stockUnavailableNote?: string | null;
  vendorFulfillmentStatus: string;
  deliveryStatus: string;
  suborder?: { id: string; suborderNumber: string; fulfillmentStatus: string } | null;
}, imageUrl: string | null) {
  const remaining = Math.max(0, row.quantity - row.cancelledQuantity);
  return {
    id: row.id,
    order_id: row.orderId,
    product_id: row.productId,
    product_image_url: imageUrl,
    variant_id: row.variantId,
    seller_id: row.sellerId,
    seller_name_snapshot: row.sellerNameSnapshot ?? null,
    product_name_snapshot: row.productNameSnapshot,
    sku_snapshot: row.skuSnapshot,
    variant_snapshot: json(row.variantSnapshot),
    product_snapshot: json(row.productSnapshot),
    quantity: row.quantity,
    remaining_quantity: remaining,
    cancelled_quantity: row.cancelledQuantity,
    gross_line_total: apiMoney(row.grossLineTotal ?? row.lineTotal),
    discount_amount: apiMoney(row.discountAmount ?? 0),
    unit_price: apiMoney(row.unitPrice),
    line_total: apiMoney(row.lineTotal),
    vendor_fulfillment_status: row.vendorFulfillmentStatus.toLowerCase(),
    delivery_status: row.deliveryStatus.toLowerCase(),
    suborder_id: row.suborder?.id ?? null,
    suborder_number: row.suborder?.suborderNumber ?? null,
    suborder_fulfillment_status: row.suborder?.fulfillmentStatus.toLowerCase() ?? null,
    replaces_order_item_id: row.replacesOrderItemId ?? null,
    stock_unavailable_at: iso(row.stockUnavailableAt ?? null),
    stock_arranged_deadline_at: iso(row.stockArrangedDeadlineAt ?? null),
    stock_unavailable_note: row.stockUnavailableNote ?? null,
    can_cancel: remaining > 0,
  };
}

async function itemImageUrls(productIds: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (!productIds.length) return result;
  const rows = await prisma.productMedia.findMany({
    where: { productId: { in: productIds }, kind: 'IMAGE' },
    orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
  });
  for (const row of rows) {
    if (!result.has(row.productId)) result.set(row.productId, row.url);
  }
  return result;
}

async function orderWhere(userId: string, userEmail: string | null) {
  return userEmail
    ? { OR: [{ customerId: userId }, { customerId: null, customerEmail: userEmail }] }
    : { customerId: userId };
}

function customerActor(req: Request): Actor {
  return { id: req.auth!.userId, role: 'CUSTOMER' };
}

function requestActor(req: Request): Actor {
  const roles = req.auth!.roles;
  const role: Actor['role'] = roles.includes('ADMIN')
    ? 'ADMIN'
    : roles.includes('VENDOR')
      ? 'VENDOR'
      : roles.includes('DRIVER')
        ? 'DRIVER'
        : 'CUSTOMER';
  return { id: req.auth!.userId, role };
}

function requestKey(req: Request): string | undefined {
  const fromBody = (req.body as { idempotency_key?: unknown } | undefined)?.idempotency_key;
  if (typeof fromBody === 'string' && fromBody.trim().length >= 8) return fromBody.trim().slice(0, 120);
  const fromHeader = req.header('idempotency-key');
  return fromHeader && fromHeader.trim().length >= 8 ? fromHeader.trim().slice(0, 120) : undefined;
}

async function ownedOrder(req: Request) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, select: { email: true } });
  const order = await prisma.order.findFirst({
    where: { id: req.params.id, ...(await orderWhere(req.auth!.userId, user.email)) },
  });
  if (!order) throw new ApiError(404, 'NOT_FOUND', 'Order not found.');
  return order;
}

const suborderSelect = {
  id: true,
  suborderNumber: true,
  fulfillmentStatus: true,
} as const;

const replaySelect = {
  id: true,
  orderNumber: true,
  subtotal: true,
  discountAmount: true,
  deliveryFee: true,
  total: true,
  pricingBreakdown: true,
  idempotencyResponse: true,
  idempotencyFingerprint: true,
} as const;

async function findCheckoutByIdempotencyKey(userId: string, key: string) {
  return prisma.order.findFirst({
    where: { customerId: userId, idempotencyKey: key },
    select: replaySelect,
  });
}

router.post('/', validate(placeOrderSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof placeOrderSchema>).body as CheckoutBody;
  const userId = req.auth!.userId;
  if ((body.delivery_lat == null) !== (body.delivery_lng == null)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Delivery coordinates are not valid.');
  }
  const fingerprint = checkoutFingerprint(userId, body);

  const existing = await findCheckoutByIdempotencyKey(userId, body.idempotency_key);
  if (existing) {
    assertReplayFingerprint(existing, fingerprint);
    res.json(replayResponse(existing));
    return;
  }

  let result;
  try {
    result = await prisma.$transaction((tx) =>
      executeCheckout(tx, userId, body, fingerprint, newOrderNumber()));
  } catch (error) {
    if (isIdempotencyUniqueError(error)) {
      const replayed = await findCheckoutByIdempotencyKey(userId, body.idempotency_key);
      if (replayed) {
        assertReplayFingerprint(replayed, fingerprint);
        res.json(replayResponse(replayed));
        return;
      }
    }
    throw error;
  }

  res.status(201).json(result);
  const placed = result as { orderId?: string };
  logEvent({
    eventType: 'order.created',
    category: 'analytics',
    severity: 'info',
    actorId: userId,
    actorType: 'customer',
    entityType: 'order',
    entityId: placed.orderId ?? null,
    action: 'place_order',
    status: 'success',
    metadata: { channel: 'website' },
  });
}));

router.get('/', asyncHandler(async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, select: { email: true } });
  const rows = await prisma.order.findMany({
    where: await orderWhere(req.auth!.userId, user.email),
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  res.json({ orders: rows.map(mapOrder) });
}));

router.get('/by-number/:orderNumber', asyncHandler(async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, select: { email: true } });
  const row = await prisma.order.findFirst({
    where: { ...(await orderWhere(req.auth!.userId, user.email)), orderNumber: req.params.orderNumber },
  });
  if (!row) {
    res.json({ order: null });
    return;
  }
  const items = await prisma.orderItem.findMany({
    where: { orderId: row.id },
    include: { suborder: { select: suborderSelect } },
    orderBy: { createdAt: 'asc' },
  });
  const images = await itemImageUrls(items.map((item) => item.productId).filter((id): id is string => Boolean(id)));
  res.json({
    order: {
      ...mapOrder(row),
      items: items.map((item) => mapOrderItem(item, item.productId ? images.get(item.productId) ?? null : null)),
    },
  });
}));

router.get('/items', asyncHandler(async (req, res) => {
  const raw = String(req.query.orderIds ?? '');
  const orderIds = raw.split(',').map((id) => id.trim()).filter(Boolean).slice(0, 100);
  if (!orderIds.length) {
    res.json({ items: {} });
    return;
  }
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, select: { email: true } });
  const allowed = await prisma.order.findMany({
    where: { id: { in: orderIds }, ...(await orderWhere(req.auth!.userId, user.email)) },
    select: { id: true },
  });
  const rows = await prisma.orderItem.findMany({
    where: { orderId: { in: allowed.map((order) => order.id) } },
    include: { suborder: { select: suborderSelect } },
    orderBy: { createdAt: 'asc' },
  });
  const images = await itemImageUrls(rows.map((item) => item.productId).filter((id): id is string => Boolean(id)));
  const grouped: Record<string, ReturnType<typeof mapOrderItem>[]> = {};
  for (const row of rows) {
    if (!grouped[row.orderId]) grouped[row.orderId] = [];
    grouped[row.orderId].push(mapOrderItem(row, row.productId ? images.get(row.productId) ?? null : null));
  }
  res.json({ items: grouped });
}));

router.get('/:id/items', asyncHandler(async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, select: { email: true } });
  const order = await prisma.order.findFirst({
    where: { id: req.params.id, ...(await orderWhere(req.auth!.userId, user.email)) },
    select: { id: true },
  });
  if (!order) throw new ApiError(404, 'NOT_FOUND', 'Order not found.');
  const rows = await prisma.orderItem.findMany({
    where: { orderId: order.id },
    include: { suborder: { select: suborderSelect } },
    orderBy: { createdAt: 'asc' },
  });
  const images = await itemImageUrls(rows.map((item) => item.productId).filter((id): id is string => Boolean(id)));
  res.json({ items: rows.map((row) => mapOrderItem(row, row.productId ? images.get(row.productId) ?? null : null)) });
}));

router.get('/:id/management', asyncHandler(async (req, res) => {
  const order = await ownedOrder(req);
  const [suborders, items, events, cancellationRequests, stockReports, platformTakeovers] = await Promise.all([
    prisma.suborder.findMany({ where: { orderId: order.id }, orderBy: { createdAt: 'asc' } }),
    prisma.orderItem.findMany({
      where: { orderId: order.id },
      include: { suborder: { select: suborderSelect } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.orderEvent.findMany({ where: { orderId: order.id }, orderBy: { createdAt: 'asc' } }),
    prisma.orderCancellationRequest.findMany({ where: { orderId: order.id }, orderBy: { createdAt: 'desc' } }),
    prisma.stockUnavailableReport.findMany({ where: { orderId: order.id }, orderBy: { createdAt: 'desc' } }),
    prisma.platformTakeover.findMany({ where: { orderId: order.id }, orderBy: { createdAt: 'desc' } }),
  ]);
  const images = await itemImageUrls(items.map((item) => item.productId).filter((id): id is string => Boolean(id)));
  res.json({
    order: mapOrder(order),
    suborders: suborders.map((row) => ({
      id: row.id,
      suborder_number: row.suborderNumber,
      owner_type: row.ownerType,
      owner_key: row.ownerKey,
      seller_id: row.sellerId,
      seller_name_snapshot: row.sellerNameSnapshot,
      item_subtotal: apiMoney(row.itemSubtotal),
      discount_amount: apiMoney(row.discountAmount),
      delivery_fee_allocated: apiMoney(row.deliveryFeeAllocated),
      cod_expected_amount: apiMoney(row.codExpectedAmount),
      total: apiMoney(row.total),
      item_count: row.itemCount,
      fulfillment_status: row.fulfillmentStatus.toLowerCase(),
      acceptance_status: row.acceptanceStatus.toLowerCase(),
      accepted_at: iso(row.acceptedAt),
      acceptance_note: row.acceptanceNote,
      decline_reason: row.declineReason,
    })),
    items: items.map((row) => mapOrderItem(row, row.productId ? images.get(row.productId) ?? null : null)),
    timeline: events.map((row) => ({
      id: row.id,
      action: row.action.toLowerCase(),
      actor_id: row.actorId,
      actor_role: row.actorRole.toLowerCase(),
      previous_status: row.previousStatus,
      new_status: row.newStatus,
      reason: row.reason,
      metadata: json(row.metadata),
      suborder_id: row.suborderId,
      order_item_id: row.orderItemId,
      created_at: row.createdAt.toISOString(),
    })),
    cancellation_requests: cancellationRequests.map((row) => ({
      id: row.id,
      suborder_id: row.suborderId,
      order_item_id: row.orderItemId,
      quantity: row.quantity,
      request_type: row.requestType.toLowerCase(),
      requester_role: row.requesterRole.toLowerCase(),
      reason: row.reason,
      status: row.status.toLowerCase(),
      decision_note: row.decisionNote,
      created_at: row.createdAt.toISOString(),
      decided_at: iso(row.decidedAt),
      completed_at: iso(row.completedAt),
    })),
    stock_reports: stockReports.map((row) => ({
      id: row.id,
      suborder_id: row.suborderId,
      order_item_id: row.orderItemId,
      quantity: row.quantity,
      reason: row.reason,
      status: row.status.toLowerCase(),
      customer_decision: row.customerDecision?.toLowerCase() ?? null,
      decision_note: row.decisionNote,
      replacement_product_id: row.replacementProductId,
      replacement_variant_id: row.replacementVariantId,
      replacement_quantity: row.replacementQuantity,
      replacement_unit_price: row.replacementUnitPrice == null ? null : apiMoney(row.replacementUnitPrice),
      restock_eta: iso(row.restockEta),
      created_at: row.createdAt.toISOString(),
      decided_at: iso(row.decidedAt),
    })),
    customer_confirmation: {
      status: order.confirmationStatus.toLowerCase(),
      confirmed_at: iso(order.confirmedAt),
      note: order.confirmationNote,
    },
    platform_takeovers: platformTakeovers.map((row) => ({
      id: row.id,
      order_item_id: row.orderItemId,
      from_suborder_id: row.fromSuborderId,
      to_suborder_id: row.toSuborderId,
      quantity: row.quantity,
      reason: row.reason,
      source_reference: row.sourceReference,
      source_product_id: row.sourceProductId,
      source_variant_id: row.sourceVariantId,
      sourcing_cost: apiMoney(row.sourcingCost),
      original_unit_price: apiMoney(row.originalUnitPrice),
      approved_unit_price: apiMoney(row.approvedUnitPrice),
      margin: apiMoney(row.margin),
      specification_changed: row.specificationChanged,
      price_changed: row.priceChanged,
      customer_approval_required: row.customerApprovalRequired,
      status: row.status.toLowerCase(),
      customer_decision_note: row.customerDecisionNote,
      customer_decided_at: iso(row.customerDecidedAt),
      created_at: row.createdAt.toISOString(),
      completed_at: iso(row.completedAt),
    })),
  });
}));

router.post('/delivery-otp-eligible', asyncHandler(async (req, res) => {
  const ids = Array.isArray(req.body?.orderIds) ? req.body.orderIds.map(String).slice(0, 100) : [];
  if (!ids.length) {
    res.json({ orderIds: [] });
    return;
  }
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, select: { email: true } });
  const rows = await prisma.deliveryOtpSecret.findMany({
    where: {
      orderId: { in: ids },
      order: await orderWhere(req.auth!.userId, user.email),
      assignment: { status: { in: [DriverAssignmentStatus.PICKED_UP, DriverAssignmentStatus.DELIVERED] } },
    },
    select: { orderId: true },
  });
  res.json({ orderIds: [...new Set(rows.map((row) => row.orderId))] });
}));

const cancelBodySchema = z.object({
  body: z.object({
    reason: z.string().trim().min(3).max(500).optional(),
    items: z.array(z.object({
      order_item_id: z.string().uuid(),
      quantity: z.number().int().min(1).max(99).optional(),
    })).max(50).optional(),
    idempotency_key: z.string().trim().min(8).max(120).optional(),
  }).passthrough(),
});

const cancellationRequestSchema = z.object({
  body: z.object({
    reason: z.string().trim().min(3).max(500),
    items: z.array(z.object({
      order_item_id: z.string().uuid(),
      quantity: z.number().int().min(1).max(99).optional(),
    })).max(1).optional(),
    idempotency_key: z.string().trim().min(8).max(120).optional(),
  }).passthrough(),
});

async function ownedStockReport(req: Request) {
  const report = await prisma.stockUnavailableReport.findUnique({ where: { id: req.params.reportId } });
  if (!report) throw new ApiError(404, 'NOT_FOUND', 'Stock report not found.');
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, select: { email: true } });
  const order = await prisma.order.findFirst({
    where: { id: report.orderId, ...(await orderWhere(req.auth!.userId, user.email)) },
    select: { id: true },
  });
  if (!order) throw new ApiError(404, 'NOT_FOUND', 'Stock report not found.');
  return report;
}

function stockDecision(value: string): StockReportDecision {
  const map: Record<string, StockReportDecision> = {
    remove: StockReportDecision.REMOVE,
    replace: StockReportDecision.REPLACE,
    wait: StockReportDecision.WAIT,
    cancel_all: StockReportDecision.CANCEL_ALL,
  };
  const decision = map[value];
  if (!decision) throw new ApiError(400, 'VALIDATION_ERROR', 'Unknown stock decision.');
  return decision;
}

router.post('/:id/cancel', validate(cancelBodySchema), asyncHandler(async (req, res) => {
  const order = await ownedOrder(req);
  const b = (req.parsed as z.infer<typeof cancelBodySchema>).body;
  const result = await prisma.$transaction((tx) => applyCancellation(tx, {
    orderId: order.id,
    actor: customerActor(req),
    reason: b.reason ?? 'Cancelled by customer',
    lines: b.items ?? [],
    idempotencyKey: b.idempotency_key ?? requestKey(req),
    mode: 'direct',
  }));
  res.json({
    cancelled: true,
    replayed: result.replayed,
    parent_status: result.parentStatus?.toLowerCase() ?? null,
    cancelled_lines: result.cancelledLines,
    totals: result.totals ? {
      subtotal: apiMoney(result.totals.subtotal),
      discount_amount: apiMoney(result.totals.discount),
      delivery_fee: apiMoney(result.totals.deliveryFee),
      total: apiMoney(result.totals.total),
    } : null,
  });
}));

router.post('/:id/cancellation-requests', validate(cancellationRequestSchema), asyncHandler(async (req, res) => {
  const order = await ownedOrder(req);
  const b = (req.parsed as z.infer<typeof cancellationRequestSchema>).body;
  const result = await prisma.$transaction((tx) => createCancellationRequest(tx, {
    orderId: order.id,
    actor: customerActor(req),
    reason: b.reason,
    lines: b.items ?? [],
    idempotencyKey: b.idempotency_key ?? requestKey(req),
  }));
  res.status(result.replayed ? 200 : 201).json({
    replayed: result.replayed,
    request: {
      id: result.request.id,
      order_id: result.request.orderId,
      order_item_id: result.request.orderItemId,
      quantity: result.request.quantity,
      request_type: result.request.requestType.toLowerCase(),
      reason: result.request.reason,
      status: result.request.status.toLowerCase(),
      created_at: result.request.createdAt.toISOString(),
    },
  });
}));

const replacementQuoteSchema = z.object({
  query: z.object({
    product_id: z.string().uuid(),
    variant_id: z.string().uuid().optional(),
  }),
});

router.get('/stock-reports/:reportId/replacement-quote', validate(replacementQuoteSchema), asyncHandler(async (req, res) => {
  await ownedStockReport(req);
  const { product_id, variant_id } = (req.parsed as z.infer<typeof replacementQuoteSchema>).query;
  const quote = await prisma.$transaction((tx) => getReplacementQuote(tx, {
    productId: product_id,
    variantId: variant_id ?? null,
  }));
  res.json(quote);
}));

const stockDecisionSchema = z.object({
  body: z.object({
    decision: z.enum(['remove', 'replace', 'wait', 'cancel_all']),
    note: z.string().trim().max(1000).optional(),
    quantity: z.number().int().min(1).max(99).optional(),
    replacement_product_id: z.string().uuid().optional(),
    replacement_variant_id: z.string().uuid().optional(),
    approved_unit_price: z.number().min(0).optional(),
    accept_price_change: z.boolean().optional(),
    restock_eta: z.string().min(4).max(40).optional(),
    idempotency_key: z.string().trim().min(8).max(120).optional(),
  }).passthrough(),
});

router.post('/stock-reports/:reportId/decision', validate(stockDecisionSchema), asyncHandler(async (req, res) => {
  await ownedStockReport(req);
  const b = (req.parsed as z.infer<typeof stockDecisionSchema>).body;
  const result = await prisma.$transaction((tx) => decideOutOfStock(tx, {
    reportId: req.params.reportId,
    actor: customerActor(req),
    decision: stockDecision(b.decision),
    note: b.note ?? null,
    quantity: b.quantity ?? null,
    replacementProductId: b.replacement_product_id ?? null,
    replacementVariantId: b.replacement_variant_id ?? null,
    approvedUnitPrice: b.approved_unit_price ?? null,
    acceptPriceChange: b.accept_price_change === true,
    restockEta: b.restock_eta ?? null,
    idempotencyKey: b.idempotency_key ?? requestKey(req),
  }));
  res.json({ replayed: result.replayed, report: {
    id: result.report.id,
    status: result.report.status.toLowerCase(),
    customer_decision: result.report.customerDecision?.toLowerCase() ?? null,
    decision_note: result.report.decisionNote,
    decided_at: result.report.decidedAt?.toISOString() ?? null,
  } });
}));

async function ownedPlatformTakeover(req: Request) {
  const takeover = await prisma.platformTakeover.findUnique({
    where: { id: req.params.takeoverId },
    include: { order: { select: { customerId: true, customerEmail: true } } },
  });
  if (!takeover) throw new ApiError(404, 'NOT_FOUND', 'Platform takeover not found.');
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: req.auth!.userId },
    select: { id: true, email: true },
  });
  const owned = await prisma.order.findFirst({
    where: { id: takeover.orderId, ...(await orderWhere(user.id, user.email)) },
    select: { id: true },
  });
  if (!owned) throw new ApiError(404, 'NOT_FOUND', 'Platform takeover not found.');
  return takeover;
}

const takeoverDecisionSchema = z.object({
  body: z.object({
    decision: z.enum(['approve', 'decline']),
    note: z.string().trim().max(1000).optional(),
    idempotency_key: z.string().trim().min(8).max(120).optional(),
  }).passthrough(),
});

router.post('/takeovers/:takeoverId/decision', validate(takeoverDecisionSchema), asyncHandler(async (req, res) => {
  const actor = requestActor(req);
  if (actor.role !== 'CUSTOMER') {
    throw new ApiError(403, 'FORBIDDEN', 'Only the customer may decide on a platform takeover.');
  }
  await ownedPlatformTakeover(req);
  const b = (req.parsed as z.infer<typeof takeoverDecisionSchema>).body;
  const result = await prisma.$transaction((tx) => decidePlatformTakeover(tx, {
    takeoverId: req.params.takeoverId,
    actor,
    decision: b.decision,
    note: b.note ?? null,
    idempotencyKey: b.idempotency_key ?? requestKey(req),
  }));
  res.json({ replayed: result.replayed, takeover: {
    id: result.takeover.id,
    status: result.takeover.status.toLowerCase(),
    customer_decision_note: result.takeover.customerDecisionNote,
    customer_decided_at: iso(result.takeover.customerDecidedAt),
    completed_at: iso(result.takeover.completedAt),
  } });
}));

router.post('/:id/delivery-otp/request', asyncHandler(async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, select: { email: true } });
  const order = await prisma.order.findFirst({
    where: { id: req.params.id, ...(await orderWhere(req.auth!.userId, user.email)) },
    include: { assignments: { select: { id: true, status: true } } },
  });
  if (!order) throw new ApiError(404, 'NOT_FOUND', 'Order not found.');
  const assignment = order.assignments.find((row) => row.status === DriverAssignmentStatus.PICKED_UP);
  if (!assignment) {
    throw new ApiError(
      400,
      'DELIVERY_OTP_UNAVAILABLE',
      'There is no active picked-up delivery for this order. OTP becomes available after the assigned driver picks up the parcel.',
    );
  }
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT \`id\` FROM \`DriverAssignment\` WHERE \`id\` = ${assignment.id} FOR UPDATE`;
    const activeAssignment = await tx.driverAssignment.findUnique({ where: { id: assignment.id }, select: { status: true } });
    if (!activeAssignment || activeAssignment.status !== DriverAssignmentStatus.PICKED_UP) {
      throw new ApiError(409, 'DELIVERY_OTP_UNAVAILABLE', 'The delivery is no longer active.');
    }
    const now = new Date();
    const existing = await tx.deliveryOtpSecret.findUnique({ where: { assignmentId: assignment.id } });
    if (
      existing?.verifiedAt ||
      (existing && existing.expiresAt > now && existing.attempts < 5)
    ) return;

    const code = numericCode(6);
    const expiresAt = new Date(now.getTime() + 30 * 60_000);
    await tx.deliveryOtpSecret.upsert({
      where: { assignmentId: assignment.id },
      create: { assignmentId: assignment.id, orderId: order.id, otpHash: hashOtp('delivery', code), expiresAt },
      update: { otpHash: hashOtp('delivery', code), expiresAt, attempts: 0, verifiedAt: null },
    });
    await tx.notificationOutbox.create({
      data: {
        channel: OutboxChannel.EMAIL,
        dedupeKey: `delivery-otp-request:${assignment.id}:${expiresAt.getTime()}`,
        recipientUserId: req.auth!.userId,
        recipientEmail: user.email,
        subject: `Delivery verification for order ${order.orderNumber}`,
        payload: {
          purpose: 'delivery',
          encryptedCode: encryptSecret(code),
          expiresInSeconds: 30 * 60,
          order_id: order.id,
          order_number: order.orderNumber,
          platform: order.source.toLowerCase(),
        },
      },
    });
  });
  res.json({ accepted: true });
}));

const caseSchema = z.object({
  body: z.object({
    order_id: z.string().uuid(),
    order_item_id: z.string().uuid(),
    seller_id: z.string().uuid().nullable().optional(),
    case_type: z.enum(['return', 'refund', 'complaint']),
    reason: z.string().trim().min(3).max(2000),
    evidence_path: z.string().max(300).nullable().optional(),
  }),
});

function caseKind(value: 'return' | 'refund' | 'complaint'): CaseKind {
  return value === 'return' ? CaseKind.RETURN : value === 'refund' ? CaseKind.REFUND : CaseKind.COMPLAINT;
}

async function mapCase(row: {
  id: string;
  orderId: string;
  orderItemId: string | null;
  buyerId: string;
  sellerId: string | null;
  caseKind: CaseKind;
  status: CaseStatus;
  reason: string;
  evidence: unknown;
  sellerResponse: string | null;
  adminDecision: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  const [order, item] = await Promise.all([
    prisma.order.findUnique({ where: { id: row.orderId }, select: { orderNumber: true } }),
    row.orderItemId
      ? prisma.orderItem.findUnique({
        where: { id: row.orderItemId },
        select: { productId: true, productNameSnapshot: true, skuSnapshot: true, variantSnapshot: true, quantity: true, unitPrice: true, lineTotal: true },
      })
      : Promise.resolve(null),
  ]);
  const evidence = Array.isArray(row.evidence) ? row.evidence : [];
  const evidencePath = typeof evidence[0] === 'string' ? evidence[0] : null;
  const images = await itemImageUrls(item?.productId ? [item.productId] : []);
  return {
    id: row.id,
    order_id: row.orderId,
    order_item_id: row.orderItemId,
    buyer_id: row.buyerId,
    seller_id: row.sellerId,
    case_type: row.caseKind.toLowerCase(),
    status: row.status.toLowerCase(),
    reason: row.reason,
    evidence_path: evidencePath,
    seller_response: row.sellerResponse,
    admin_decision: row.adminDecision,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
    order_number: order?.orderNumber ?? row.orderId,
    product_name: item?.productNameSnapshot ?? null,
    product_sku: item?.skuSnapshot ?? null,
    product_variant: item ? json(item.variantSnapshot) : null,
    product_quantity: item?.quantity ?? null,
    product_unit_price: item ? apiMoney(item.unitPrice) : null,
    product_line_total: item ? apiMoney(item.lineTotal) : null,
    product_image_url: item?.productId ? images.get(item.productId) ?? null : null,
    evidence_url: evidencePath ? `/api/v1/customer/evidence-url?path=${encodeURIComponent(evidencePath)}` : null,
  };
}

router.get('/cases/mine', asyncHandler(async (req, res) => {
  const rows = await prisma.case.findMany({
    where: { buyerId: req.auth!.userId },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  const cases = [];
  for (const row of rows) cases.push(await mapCase(row));
  res.json({ cases });
}));

router.post('/cases', validate(caseSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof caseSchema>).body;
  if (body.case_type !== 'refund' && !body.evidence_path) {
    throw new ApiError(400, 'EVIDENCE_REQUIRED', 'Returns must reference a delivered order item and include required evidence.');
  }
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, select: { email: true } });
  const order = await prisma.order.findFirst({
    where: { id: body.order_id, ...(await orderWhere(req.auth!.userId, user.email)) },
  });
  const item = await prisma.orderItem.findFirst({ where: { id: body.order_item_id, orderId: body.order_id } });
  if (!order || !item || (order.orderStatus !== OrderStatus.DELIVERED && item.deliveryStatus !== DeliveryStatus.DELIVERED)) {
    throw new ApiError(400, 'CASE_NOT_ELIGIBLE', 'Returns must reference a delivered order item and include required evidence.');
  }
  if (body.evidence_path && !body.evidence_path.startsWith(`${req.auth!.userId}/${body.order_id}-`)) {
    throw new ApiError(400, 'EVIDENCE_REQUIRED', 'A valid product evidence image is required.');
  }
  const row = await prisma.case.create({
    data: {
      orderId: order.id,
      orderItemId: item.id,
      buyerId: req.auth!.userId,
      sellerId: body.seller_id ?? item.sellerId,
      caseKind: caseKind(body.case_type),
      status: CaseStatus.OPEN,
      reason: body.reason,
      evidence: body.evidence_path ? [body.evidence_path] : [],
    },
  });
  res.status(201).json({ case: await mapCase(row) });
}));

const reviewSchema = z.object({
  body: z.object({
    product_id: z.string().uuid().optional(),
    seller_id: z.string().uuid().optional(),
    order_id: z.string().uuid(),
    rating: z.number().int().min(1).max(5),
    title: z.string().trim().max(120).nullable().optional(),
    comment: z.string().trim().max(2000).nullable().optional(),
  }),
});

router.post('/reviews', validate(reviewSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof reviewSchema>).body;
  if (!body.product_id && !body.seller_id) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Select a product or seller to review.');
  }
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, select: { email: true } });
  const order = await prisma.order.findFirst({
    where: { id: body.order_id, ...(await orderWhere(req.auth!.userId, user.email)) },
  });
  const targetType = body.product_id ? ReviewTarget.PRODUCT : ReviewTarget.SELLER;
  let productId: string | null = body.product_id ?? null;
  let sellerId: string | null = body.seller_id ?? null;
  const ownSeller = await prisma.sellerProfile.findUnique({ where: { userId: req.auth!.userId }, select: { id: true } });
  if (body.product_id) {
    const product = await prisma.product.findUnique({
      where: { id: body.product_id },
      select: { sellerId: true },
    });
    if (!product) throw new ApiError(404, 'NOT_FOUND', 'Product not found.');
    sellerId = product.sellerId;
    if (product.sellerId && product.sellerId === ownSeller?.id) {
      throw new ApiError(400, 'OWN_REVIEW', 'You cannot review your own product.');
    }
  } else if (body.seller_id && body.seller_id === ownSeller?.id) {
    throw new ApiError(400, 'OWN_REVIEW', 'You cannot review your own seller account.');
  }
  const item = await prisma.orderItem.findFirst({
    where: {
      orderId: body.order_id,
      ...(productId ? { productId } : {}),
      ...(sellerId ? { sellerId } : {}),
    },
  });
  if (!order || order.orderStatus !== OrderStatus.DELIVERED || !item) {
    throw new ApiError(400, 'REVIEW_NOT_ELIGIBLE', 'You can review this after a delivered order containing it.');
  }
  if (targetType === ReviewTarget.SELLER) {
    productId = item.productId;
  }
  const row = await prisma.review.create({
    data: {
      targetType,
      productId,
      sellerId,
      orderId: body.order_id,
      buyerId: req.auth!.userId,
      rating: body.rating,
      title: body.title ?? null,
      comment: body.comment ?? null,
      status: ReviewStatus.APPROVED,
    },
  });
  res.status(201).json({
    review: {
      id: row.id,
      product_id: row.productId,
      order_id: row.orderId,
      buyer_id: row.buyerId,
      seller_id: row.sellerId,
      rating: row.rating,
      title: row.title,
      comment: row.comment,
      created_at: row.createdAt.toISOString(),
    },
  });
}));

router.get('/reviews', asyncHandler(async (req, res) => {
  const target = String(req.query.target ?? 'product');
  const targetId = String(req.query.targetId ?? '');
  if (!targetId) {
    res.json({ reviews: [] });
    return;
  }
  const rows = await prisma.review.findMany({
    where: {
      status: ReviewStatus.APPROVED,
      ...(target === 'seller' ? { sellerId: targetId } : { productId: targetId }),
    },
    orderBy: { createdAt: 'desc' },
  });
  res.json({
    reviews: rows.map((row) => ({
      id: row.id,
      product_id: row.productId,
      order_id: row.orderId,
      buyer_id: row.buyerId,
      seller_id: row.sellerId,
      rating: row.rating,
      title: row.title,
      comment: row.comment,
      created_at: row.createdAt.toISOString(),
    })),
  });
}));

router.get('/reviews/reviewable', asyncHandler(async (req, res) => {
  const productId = String(req.query.productId ?? '');
  const sellerId = String(req.query.sellerId ?? '');
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, select: { email: true } });
  const orders = await prisma.order.findMany({
    where: { ...(await orderWhere(req.auth!.userId, user.email)), orderStatus: OrderStatus.DELIVERED },
    select: { id: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });
  if (!orders.length) {
    res.json({ orderId: null });
    return;
  }
  const items = await prisma.orderItem.findMany({
    where: {
      orderId: { in: orders.map((order) => order.id) },
      ...(productId ? { productId } : {}),
      ...(sellerId ? { sellerId } : {}),
    },
    select: { orderId: true },
  });
  const eligible = new Set(items.map((item) => item.orderId));
  const existing = await prisma.review.findMany({
    where: {
      buyerId: req.auth!.userId,
      orderId: { in: [...eligible] },
      ...(productId ? { productId } : { sellerId }),
    },
    select: { orderId: true },
  });
  const reviewed = new Set(existing.map((row) => row.orderId));
  res.json({ orderId: orders.find((order) => eligible.has(order.id) && !reviewed.has(order.id))?.id ?? null });
}));

const reviewOwnershipSchema = z.object({
  query: z.object({
    productId: z.string().uuid().optional(),
    sellerId: z.string().uuid().optional(),
  }),
});

router.get('/reviews/ownership', validate(reviewOwnershipSchema), asyncHandler(async (req, res) => {
  const { productId, sellerId } = (req.parsed as z.infer<typeof reviewOwnershipSchema>).query;
  const ownSeller = await prisma.sellerProfile.findUnique({
    where: { userId: req.auth!.userId },
    select: { id: true },
  });
  let targetSellerId = sellerId ?? null;
  if (productId) {
    const product = await prisma.product.findUnique({
      where: { id: productId },
      select: { sellerId: true },
    });
    targetSellerId = product?.sellerId ?? null;
  }
  res.json({ isOwn: Boolean(targetSellerId && targetSellerId === ownSeller?.id) });
}));

export default router;
