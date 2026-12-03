import { createHash } from 'node:crypto';
import {
  CancellationRequesterRole,
  CancellationRequestStatus,
  CancellationRequestType,
  ConfirmationStatus,
  DeliveryStatus,
  DriverAssignmentStatus,
  DriverEventType,
  DriverFailureReason,
  FulfillmentAcceptanceStatus,
  InventoryMovementType,
  NotificationAudience,
  NotificationKind,
  OrderEventAction,
  OrderSource,
  OrderStatus,
  PaymentStatus,
  PlatformTakeoverStatus,
  StockReportDecision,
  StockReportStatus,
  VendorFulfillmentStatus,
  VendorPickupStatus,
  Prisma,
} from '@prisma/client';
import { ApiError } from '../../middleware/errorHandler';
import { priceLines, reserveStock } from '../checkout/checkout.service';
import { apiMoney, decimal, money, sumMoney } from '../checkout/money';
import { enqueueRealtimeEvent } from '../realtime/events';
import { availableQuantity, consumeInventoryReservation, releaseInventoryReservation, restockInventory } from '../inventory/inventory.service';

export type Tx = Prisma.TransactionClient;

export type Actor = {
  id: string;
  role: 'CUSTOMER' | 'VENDOR' | 'ADMIN' | 'DRIVER' | 'SYSTEM';
};

export type CancelLine = { order_item_id: string; quantity?: number };

const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: [OrderStatus.PENDING_CONFIRMATION, OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
  PENDING_CONFIRMATION: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED, OrderStatus.PARTIALLY_CANCELLED],
  CONFIRMED: [OrderStatus.PROCESSING, OrderStatus.CANCELLED, OrderStatus.PARTIALLY_CANCELLED],
  PROCESSING: [OrderStatus.READY_FOR_DISPATCH, OrderStatus.CANCELLED, OrderStatus.PARTIALLY_CANCELLED, OrderStatus.FAILED],
  READY_FOR_DISPATCH: [OrderStatus.SHIPPED, OrderStatus.OUT_FOR_DELIVERY, OrderStatus.CANCELLED, OrderStatus.FAILED],
  SHIPPED: [OrderStatus.OUT_FOR_DELIVERY, OrderStatus.DELIVERED, OrderStatus.FAILED, OrderStatus.RETURNED],
  OUT_FOR_DELIVERY: [OrderStatus.DELIVERED, OrderStatus.FAILED, OrderStatus.RETURNED],
  PARTIALLY_DELIVERED: [OrderStatus.DELIVERED, OrderStatus.FAILED, OrderStatus.RETURNED],
  DELIVERED: [OrderStatus.RETURNED],
  FAILED: [OrderStatus.RETURNED],
  RETURNED: [],
  CANCELLED: [],
  PARTIALLY_CANCELLED: [
    OrderStatus.CONFIRMED,
    OrderStatus.PROCESSING,
    OrderStatus.READY_FOR_DISPATCH,
    OrderStatus.SHIPPED,
    OrderStatus.OUT_FOR_DELIVERY,
    OrderStatus.CANCELLED,
    OrderStatus.DELIVERED,
    OrderStatus.RETURNED,
    OrderStatus.FAILED,
  ],
};

const SUBORDER_TRANSITIONS: Record<VendorFulfillmentStatus, VendorFulfillmentStatus[]> = {
  PENDING: [
    VendorFulfillmentStatus.ACCEPTED,
    VendorFulfillmentStatus.PROCESSING,
    // Vendors may hand a parcel over without an explicit processing step.
    // The acceptance + customer-confirmation guards are still enforced below.
    VendorFulfillmentStatus.READY_FOR_DISPATCH,
    VendorFulfillmentStatus.CANCELLED,
  ],
  ACCEPTED: [
    VendorFulfillmentStatus.PROCESSING,
    VendorFulfillmentStatus.READY_FOR_DISPATCH,
    VendorFulfillmentStatus.CANCELLED,
  ],
  PROCESSING: [VendorFulfillmentStatus.READY_FOR_DISPATCH, VendorFulfillmentStatus.CANCELLED, VendorFulfillmentStatus.FAILED],
  READY_FOR_DISPATCH: [
    VendorFulfillmentStatus.SHIPPED,
    VendorFulfillmentStatus.OUT_FOR_DELIVERY,
    VendorFulfillmentStatus.CANCELLED,
    VendorFulfillmentStatus.FAILED,
  ],
  SHIPPED: [
    VendorFulfillmentStatus.OUT_FOR_DELIVERY,
    VendorFulfillmentStatus.DELIVERED,
    VendorFulfillmentStatus.FAILED,
    VendorFulfillmentStatus.RETURNED,
  ],
  OUT_FOR_DELIVERY: [
    VendorFulfillmentStatus.DELIVERED,
    VendorFulfillmentStatus.FAILED,
    VendorFulfillmentStatus.RETURNED,
  ],
  DELIVERED: [VendorFulfillmentStatus.RETURNED],
  FAILED: [VendorFulfillmentStatus.RETURNED],
  RETURNED: [],
  CANCELLED: [],
  PARTIALLY_CANCELLED: [
    VendorFulfillmentStatus.CANCELLED,
    VendorFulfillmentStatus.DELIVERED,
    VendorFulfillmentStatus.FAILED,
    VendorFulfillmentStatus.RETURNED,
  ],
};

const VENDOR_TARGETS = new Set<VendorFulfillmentStatus>([
  VendorFulfillmentStatus.ACCEPTED,
  VendorFulfillmentStatus.PROCESSING,
  VendorFulfillmentStatus.READY_FOR_DISPATCH,
]);

function fail(status: number, code: string, message: string, details: unknown = null): never {
  throw new ApiError(status, code, message, details);
}

/**
 * Stable, bounded idempotency scope. Raw keys arrive from API clients and can
 * be long; MySQL event/request columns are VARCHAR(120). Hashing keeps the
 * scope deterministic while guaranteeing the persisted value fits the column.
 */
function idempotencyScope(kind: string, id: string, key?: string | null): string | undefined {
  if (!key) return undefined;
  const digest = createHash('sha256').update(`${kind}:${id}:${key}`).digest('hex').slice(0, 48);
  return `${kind}:${digest}`;
}

/** The exact key `recordEvent` writes; use it for replay lookups. */
function eventKey(orderId: string, key?: string | null): string | undefined {
  return idempotencyScope('event', orderId, key);
}

export async function recordEvent(
  tx: Tx,
  input: {
    orderId: string;
    actor: Actor;
    action: OrderEventAction;
    previousStatus?: string | null;
    newStatus?: string | null;
    reason?: string | null;
    suborderId?: string | null;
    orderItemId?: string | null;
    metadata?: Record<string, unknown>;
    idempotencyKey?: string | null;
  },
) {
  const key = idempotencyScope('event', input.orderId, input.idempotencyKey);
  if (key) {
    const existing = await tx.orderEvent.findUnique({ where: { idempotencyKey: key } });
    if (existing) return existing;
  }
  return tx.orderEvent.create({
    data: {
      orderId: input.orderId,
      suborderId: input.suborderId ?? null,
      orderItemId: input.orderItemId ?? null,
      actorId: input.actor.role === 'SYSTEM' ? null : input.actor.id,
      actorRole: input.actor.role,
      action: input.action,
      previousStatus: input.previousStatus ?? null,
      newStatus: input.newStatus ?? null,
      reason: input.reason?.slice(0, 1000) ?? null,
      metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
      idempotencyKey: key ?? null,
    },
  });
}

async function notifyUsers(
  tx: Tx,
  userIds: string[],
  input: { title: string; body: string; orderId: string; linkUrl: string; audience: NotificationAudience; dedupeKey: string },
) {
  const unique = [...new Set(userIds)].filter(Boolean);
  for (const userId of unique) {
    const existing = await tx.notification.findFirst({
      where: { userId, title: input.title, body: input.body, relatedOrderId: input.orderId },
      select: { id: true },
    });
    if (existing) continue;
    await tx.notification.create({
      data: {
        userId,
        kind: NotificationKind.ORDER,
        title: input.title.slice(0, 180),
        body: input.body.slice(0, 2000),
        relatedOrderId: input.orderId,
        audience: input.audience,
        linkUrl: input.linkUrl.slice(0, 512),
      },
    });
  }
  await tx.notificationOutbox.upsert({
    where: { dedupeKey: input.dedupeKey },
    create: {
      channel: 'EMAIL' as const,
      dedupeKey: input.dedupeKey,
      subject: input.title.slice(0, 200),
      payload: { order_id: input.orderId, link: input.linkUrl } as Prisma.InputJsonValue,
    },
    update: {},
  });
}

export async function notifyAdmins(
  tx: Tx,
  orderId: string,
  title: string,
  body: string,
  dedupeKey: string,
  linkUrl = '/admin/orders',
) {
  const admins = await tx.user.findMany({
    where: { roles: { some: { role: 'ADMIN' } } },
    select: { id: true },
  });
  await notifyUsers(tx, admins.map((row) => row.id), {
    title,
    body,
    orderId,
    linkUrl,
    audience: NotificationAudience.ADMIN,
    dedupeKey,
  });
}

export async function notifyCustomer(
  tx: Tx,
  orderId: string,
  customerId: string | null,
  customerEmail: string | null,
  title: string,
  body: string,
  dedupeKey: string,
) {
  if (!customerId) return;
  const order = await tx.order.findUnique({ where: { id: orderId }, select: { orderNumber: true } });
  await notifyUsers(tx, [customerId], {
    title,
    body,
    orderId,
    linkUrl: `/order-confirmation/${order?.orderNumber ?? orderId}`,
    audience: NotificationAudience.CUSTOMER,
    dedupeKey,
  });
  if (customerEmail) {
    await tx.notificationOutbox.upsert({
      where: { dedupeKey: `${dedupeKey}:email` },
      create: {
        channel: 'EMAIL' as const,
        dedupeKey: `${dedupeKey}:email`,
        recipientUserId: customerId,
        recipientEmail: customerEmail,
        subject: title.slice(0, 200),
        payload: { order_id: orderId } as Prisma.InputJsonValue,
      },
      update: {},
    });
  }
}

function remainingQuantity(item: { quantity: number; cancelledQuantity: number }): number {
  return Math.max(0, item.quantity - item.cancelledQuantity);
}

function itemStatusForSuborder(status: VendorFulfillmentStatus): VendorFulfillmentStatus {
  return status;
}

function deliveryStatusForSuborder(status: VendorFulfillmentStatus): DeliveryStatus | undefined {
  if (status === VendorFulfillmentStatus.DELIVERED) return DeliveryStatus.DELIVERED;
  if (
    status === VendorFulfillmentStatus.READY_FOR_DISPATCH ||
    status === VendorFulfillmentStatus.SHIPPED ||
    status === VendorFulfillmentStatus.OUT_FOR_DELIVERY
  ) {
    return DeliveryStatus.READY;
  }
  return undefined;
}

/**
 * Manual orders reserve stock only after both customer confirmation and every
 * required fulfilment acceptance exist. Failures are recorded as events and do
 * not roll back the acceptance that triggered this check; the admin can retry
 * with an explicit structured error response.
 */
async function maybeReserveManualStock(tx: Tx, orderId: string, actor: Actor): Promise<boolean> {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    include: { items: true, suborders: { include: { items: true } } },
  });
  if (!order || order.source !== OrderSource.MANUAL || !order.manualStockRequired || order.manualStockReserved) return false;
  if (order.confirmationStatus !== ConfirmationStatus.CONFIRMED) return false;
  const active = order.suborders.filter((suborder) =>
    suborder.items.some((item) => remainingQuantity(item) > 0)
    && suborder.fulfillmentStatus !== VendorFulfillmentStatus.CANCELLED);
  if (!active.length || active.some((suborder) => suborder.acceptanceStatus !== FulfillmentAcceptanceStatus.ACCEPTED)) return false;
  try {
    const items = order.items
      .filter((item) => item.productId && remainingQuantity(item) > 0)
      .map((item) => ({
        product_id: item.productId!,
        variant_id: item.variantId,
        quantity: item.quantity - item.cancelledQuantity,
      }));
    const numbers = new Map(active.map((suborder, index) => [suborder.ownerKey, `${order.orderNumber}-S${index + 1}`]));
    await priceLines(tx, order.customerId ?? actor.id, items, items.map((item) => ({
      ...item,
      unit_price: order.items.find((row) =>
        row.productId === item.product_id && (row.variantId ?? null) === (item.variant_id ?? null))?.unitPrice.toNumber() ?? null,
    })), numbers);
    await reserveStock(
      tx,
      items.map((item) => ({ productId: item.product_id, variantId: item.variant_id ?? null, quantity: item.quantity })),
      order.id,
      `Manual order ${order.orderNumber}`,
      actor.role === 'SYSTEM' ? null : actor.id,
    );
    await tx.order.update({ where: { id: order.id }, data: { manualStockReserved: true } });
    await recordEvent(tx, {
      orderId: order.id,
      actor,
      action: OrderEventAction.MANUAL_STOCK_RESERVED,
      reason: 'Stock reserved after customer and fulfilment acceptance',
      metadata: { automatic: true },
      idempotencyKey: `manual-reserve:${order.id}`,
    });
    return true;
  } catch (error) {
    const apiError = error instanceof ApiError ? error : null;
    await recordEvent(tx, {
      orderId: order.id,
      actor,
      action: OrderEventAction.MANUAL_STOCK_RESERVATION_FAILED,
      reason: apiError?.message ?? 'Manual stock reservation failed',
      metadata: { code: apiError?.code ?? 'UNKNOWN', details: apiError?.details ?? null },
      idempotencyKey: `manual-reserve-failed:${order.id}`,
    });
    return false;
  }
}

/** Parent status is never taken from a single Suborder. */
export async function deriveParentStatus(
  tx: Tx,
  orderId: string,
  actor: Actor = { id: 'system', role: 'SYSTEM' },
  reason = 'Derived from Suborder states',
  idempotencyKey?: string | null,
): Promise<OrderStatus> {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    select: {
      orderStatus: true,
      confirmationStatus: true,
      manualStockRequired: true,
      manualStockReserved: true,
    },
  });
  if (!order) fail(404, 'NOT_FOUND', 'Order not found.');
  const reservedByHook = await maybeReserveManualStock(tx, orderId, actor);

  const suborders = await tx.suborder.findMany({
    where: { orderId },
    include: {
      items: { select: { quantity: true, cancelledQuantity: true } },
    },
  });
  const active = suborders.filter((suborder) => {
    const hasRemaining = suborder.items.some((item) => remainingQuantity(item) > 0);
    return hasRemaining && suborder.fulfillmentStatus !== VendorFulfillmentStatus.CANCELLED;
  });
  if (!active.length) {
    return updateParentStatus(tx, orderId, order.orderStatus, OrderStatus.CANCELLED, actor, reason, {
      cancelled_all: true,
    }, idempotencyKey ? `${idempotencyKey}:parent` : undefined);
  }

  const statuses = active.map((suborder) => suborder.fulfillmentStatus);
  const hasCancelledLine = suborders.some((suborder) =>
    suborder.items.some((item) => item.cancelledQuantity > 0));
  const awaiting = statuses.every((status) =>
    status === VendorFulfillmentStatus.PENDING || status === VendorFulfillmentStatus.ACCEPTED);
  let derived: OrderStatus;
  if (statuses.every((status) => status === VendorFulfillmentStatus.DELIVERED)) {
    derived = hasCancelledLine ? OrderStatus.PARTIALLY_CANCELLED : OrderStatus.DELIVERED;
  } else if (statuses.every((status) => status === VendorFulfillmentStatus.RETURNED)) {
    derived = OrderStatus.RETURNED;
  } else if (statuses.every((status) => status === VendorFulfillmentStatus.FAILED || status === VendorFulfillmentStatus.RETURNED)) {
    derived = OrderStatus.FAILED;
  } else if (statuses.some((status) => status === VendorFulfillmentStatus.OUT_FOR_DELIVERY)) {
    derived = OrderStatus.OUT_FOR_DELIVERY;
  } else if (statuses.some((status) => status === VendorFulfillmentStatus.SHIPPED)) {
    derived = OrderStatus.SHIPPED;
  } else if (statuses.some((status) => status === VendorFulfillmentStatus.READY_FOR_DISPATCH)) {
    derived = OrderStatus.READY_FOR_DISPATCH;
  } else if (statuses.some((status) => status === VendorFulfillmentStatus.PROCESSING)) {
    derived = OrderStatus.PROCESSING;
  } else if (statuses.some((status) => status === VendorFulfillmentStatus.FAILED)) {
    derived = OrderStatus.FAILED;
  } else if (awaiting && hasCancelledLine) {
    derived = OrderStatus.PARTIALLY_CANCELLED;
  } else if (statuses.some((status) => status === VendorFulfillmentStatus.RETURNED)) {
    derived = OrderStatus.RETURNED;
  } else {
    derived = order.confirmationStatus === ConfirmationStatus.CONFIRMED
      ? OrderStatus.CONFIRMED
      : OrderStatus.PENDING_CONFIRMATION;
  }

  const acceptanceComplete = active.every(
    (suborder) => suborder.acceptanceStatus === FulfillmentAcceptanceStatus.ACCEPTED,
  );
  const reservationReady = !order.manualStockRequired || order.manualStockReserved || reservedByHook;
  const coordinationComplete = order.confirmationStatus === ConfirmationStatus.CONFIRMED && acceptanceComplete && reservationReady;
  const forwardParentStatuses = new Set<OrderStatus>([
    OrderStatus.CONFIRMED,
    OrderStatus.PROCESSING,
    OrderStatus.READY_FOR_DISPATCH,
    OrderStatus.SHIPPED,
    OrderStatus.OUT_FOR_DELIVERY,
    OrderStatus.PARTIALLY_DELIVERED,
  ]);
  if (!coordinationComplete && forwardParentStatuses.has(derived)) {
    derived = OrderStatus.PENDING_CONFIRMATION;
  }

  return updateParentStatus(tx, orderId, order.orderStatus, derived, actor, reason, {
    suborder_statuses: statuses,
    has_cancelled_lines: hasCancelledLine,
    customer_confirmation: order.confirmationStatus.toLowerCase(),
    acceptance_complete: acceptanceComplete,
    manual_stock_reservation_ready: reservationReady,
    pending_confirmation_reason: coordinationComplete
      ? null
      : reservationReady ? 'awaiting_dual_acceptance' : 'manual_stock_reservation_pending',
  }, idempotencyKey ? `${idempotencyKey}:parent` : undefined);
}

async function updateParentStatus(
  tx: Tx,
  orderId: string,
  previous: OrderStatus,
  next: OrderStatus,
  actor: Actor,
  reason: string,
  metadata: Record<string, unknown>,
  idempotencyKey?: string,
): Promise<OrderStatus> {
  if (previous === next) return previous;
  await tx.order.update({ where: { id: orderId }, data: { orderStatus: next } });
  await recordEvent(tx, {
    orderId,
    actor,
    action: OrderEventAction.STATUS_TRANSITION,
    previousStatus: previous,
    newStatus: next,
    reason,
    metadata,
    idempotencyKey,
  });
  return next;
}

export async function transitionOrder(
  tx: Tx,
  input: {
    orderId: string;
    target: OrderStatus;
    actor: Actor;
    reason: string;
    idempotencyKey?: string | null;
  },
) {
  if (input.actor.role !== 'ADMIN' && input.actor.role !== 'SYSTEM') {
    fail(403, 'FORBIDDEN', 'Only an administrator may change the Parent Order status.');
  }
  if (input.idempotencyKey) {
    const existing = await tx.orderEvent.findUnique({
      where: { idempotencyKey: idempotencyScope('event', input.orderId, input.idempotencyKey) },
    });
    if (existing) return tx.order.findUniqueOrThrow({ where: { id: input.orderId } });
  }
  const order = await tx.order.findUnique({ where: { id: input.orderId } });
  if (!order) fail(404, 'NOT_FOUND', 'Order not found.');
  if (!ORDER_TRANSITIONS[order.orderStatus].includes(input.target)) {
    fail(409, 'INVALID_TRANSITION', `${order.orderStatus} cannot move to ${input.target}.`, {
      current_status: order.orderStatus.toLowerCase(),
      allowed: ORDER_TRANSITIONS[order.orderStatus].map((status) => status.toLowerCase()),
    });
  }
  await tx.order.update({ where: { id: input.orderId }, data: { orderStatus: input.target } });
  await recordEvent(tx, {
    orderId: input.orderId,
    actor: input.actor,
    action: OrderEventAction.STATUS_TRANSITION,
    previousStatus: order.orderStatus,
    newStatus: input.target,
    reason: input.reason,
    metadata: { manual: true },
    idempotencyKey: input.idempotencyKey,
  });
  return tx.order.findUniqueOrThrow({ where: { id: input.orderId } });
}

export async function transitionSuborder(
  tx: Tx,
  input: {
    suborderId: string;
    target: VendorFulfillmentStatus;
    actor: Actor;
    reason?: string | null;
    note?: string | null;
    idempotencyKey?: string | null;
    allowedVendorTargets?: VendorFulfillmentStatus[];
  },
) {
  const suborder = await tx.suborder.findUnique({ where: { id: input.suborderId } });
  if (!suborder) fail(404, 'NOT_FOUND', 'Suborder not found.');
  if (input.idempotencyKey) {
    const existing = await tx.orderEvent.findUnique({
      where: { idempotencyKey: idempotencyScope('event', suborder.orderId, input.idempotencyKey) },
    });
    if (existing) return suborder;
  }
  if (input.actor.role === 'VENDOR') {
    const allowed = input.allowedVendorTargets
      ? (Array.isArray(input.allowedVendorTargets) ? input.allowedVendorTargets : [input.allowedVendorTargets])
      : [...VENDOR_TARGETS];
    if (!allowed.includes(input.target)) {
      fail(403, 'FORBIDDEN', 'This vendor fulfilment action is not permitted.');
    }
  }
  if (input.target === VendorFulfillmentStatus.ACCEPTED) {
    fail(409, 'USE_ACCEPTANCE_ENDPOINT', 'Acceptance must be recorded through the dedicated acceptance endpoint.');
  }
  if (!SUBORDER_TRANSITIONS[suborder.fulfillmentStatus].includes(input.target)) {
    fail(409, 'INVALID_TRANSITION', `${suborder.fulfillmentStatus} cannot move to ${input.target}.`, {
      current_status: suborder.fulfillmentStatus.toLowerCase(),
      allowed: SUBORDER_TRANSITIONS[suborder.fulfillmentStatus].map((status) => status.toLowerCase()),
    });
  }
  const guardedTargets = new Set<VendorFulfillmentStatus>([
    VendorFulfillmentStatus.PROCESSING,
    VendorFulfillmentStatus.READY_FOR_DISPATCH,
    VendorFulfillmentStatus.SHIPPED,
    VendorFulfillmentStatus.OUT_FOR_DELIVERY,
    VendorFulfillmentStatus.DELIVERED,
  ]);
  if (guardedTargets.has(input.target)) {
    if (suborder.acceptanceStatus !== FulfillmentAcceptanceStatus.ACCEPTED) {
      fail(409, 'ACCEPTANCE_REQUIRED', 'This fulfilment group has not been accepted by its owner.', {
        suborder_id: suborder.id,
        acceptance_status: suborder.acceptanceStatus.toLowerCase(),
      });
    }
    const order = await tx.order.findUnique({
      where: { id: suborder.orderId },
      select: { confirmationStatus: true },
    });
    if (order?.confirmationStatus !== ConfirmationStatus.CONFIRMED) {
      fail(409, 'CUSTOMER_CONFIRMATION_REQUIRED', 'The customer has not confirmed this order yet.', {
        order_id: suborder.orderId,
      });
    }
  }

  const updated = await tx.suborder.update({
    where: { id: suborder.id },
    data: { fulfillmentStatus: itemStatusForSuborder(input.target) },
  });
  const deliveryStatus = deliveryStatusForSuborder(input.target);
  await tx.orderItem.updateMany({
    where: {
      suborderId: suborder.id,
      cancelledQuantity: { lt: 1000000000 },
      NOT: { vendorFulfillmentStatus: VendorFulfillmentStatus.CANCELLED },
    },
    data: {
      vendorFulfillmentStatus: itemStatusForSuborder(input.target),
      ...(deliveryStatus ? { deliveryStatus } : {}),
      ...(input.note ? { vendorNote: input.note.slice(0, 1000), vendorUpdatedAt: new Date() } : {}),
    },
  });
  const terminalStockTargets = new Set<VendorFulfillmentStatus>([
    VendorFulfillmentStatus.DELIVERED,
    VendorFulfillmentStatus.CANCELLED,
    VendorFulfillmentStatus.FAILED,
    VendorFulfillmentStatus.RETURNED,
  ]);
  if (terminalStockTargets.has(input.target)) {
    const items = await tx.orderItem.findMany({
      where: { suborderId: suborder.id },
      select: { id: true, productId: true, variantId: true, quantity: true, cancelledQuantity: true },
    });
    for (const item of items) {
      const quantity = remainingQuantity(item);
      if (!item.productId || quantity <= 0) continue;
      const product = await tx.product.findUnique({ where: { id: item.productId }, select: { trackInventory: true } });
      if (!product?.trackInventory) continue;
      if (input.target === VendorFulfillmentStatus.DELIVERED) {
        if (await consumeInventoryReservation(tx, { productId: item.productId, variantId: item.variantId, quantity })) {
          await tx.inventoryMovement.create({ data: {
            productId: item.productId, variantId: item.variantId, quantityDelta: -quantity,
            movementType: InventoryMovementType.SALE, referenceId: suborder.orderId,
            note: `Delivered order ${suborder.orderId}`, actorId: input.actor.role === 'SYSTEM' ? null : input.actor.id,
          } });
        }
      } else if (input.target === VendorFulfillmentStatus.RETURNED
        && suborder.fulfillmentStatus === VendorFulfillmentStatus.DELIVERED) {
        if (await restockInventory(tx, { productId: item.productId, variantId: item.variantId, quantity })) {
          await tx.inventoryMovement.create({ data: {
            productId: item.productId, variantId: item.variantId, quantityDelta: quantity,
            movementType: InventoryMovementType.RETURN, referenceId: suborder.orderId,
            note: `Returned order ${suborder.orderId}`, actorId: input.actor.role === 'SYSTEM' ? null : input.actor.id,
          } });
        }
      } else if (await releaseInventoryReservation(tx, { productId: item.productId, variantId: item.variantId, quantity })) {
        await tx.inventoryMovement.create({ data: {
          productId: item.productId, variantId: item.variantId, quantityDelta: quantity,
          movementType: InventoryMovementType.RETURN, referenceId: suborder.orderId,
          note: `${input.target === VendorFulfillmentStatus.CANCELLED ? 'Cancelled' : input.target === VendorFulfillmentStatus.FAILED ? 'Failed' : 'Returned'} order ${suborder.orderId}`,
          actorId: input.actor.role === 'SYSTEM' ? null : input.actor.id,
        } });
      }
    }
  }
  await recordEvent(tx, {
    orderId: suborder.orderId,
    suborderId: suborder.id,
    actor: input.actor,
    action: OrderEventAction.STATUS_TRANSITION,
    previousStatus: suborder.fulfillmentStatus,
    newStatus: input.target,
    reason: input.reason ?? null,
    metadata: { scope: 'suborder' },
    idempotencyKey: input.idempotencyKey,
  });
  await deriveParentStatus(tx, suborder.orderId, input.actor, 'Derived from updated Suborder status', input.idempotencyKey);
  const order = await tx.order.findUnique({ where: { id: suborder.orderId }, select: { customerId: true } });
  const customerEventName = input.target === VendorFulfillmentStatus.PROCESSING
    ? 'order.processing'
    : input.target === VendorFulfillmentStatus.READY_FOR_DISPATCH
      ? 'order.ready'
      : input.target === VendorFulfillmentStatus.SHIPPED
        ? 'order.shipped'
        : input.target === VendorFulfillmentStatus.DELIVERED
          ? 'order.delivered'
          : 'order.confirmed';
  if (order?.customerId) {
    await enqueueRealtimeEvent(tx, {
      name: customerEventName,
      dedupeKey: `realtime:${customerEventName}:${suborder.id}:${input.target}`,
      audience: NotificationAudience.CUSTOMER,
      userId: order.customerId,
      orderId: suborder.orderId,
      suborderId: suborder.id,
      payload: { order_id: suborder.orderId, suborder_id: suborder.id, status: input.target.toLowerCase() },
    });
  }
  await enqueueRealtimeEvent(tx, {
    name: 'admin.vendor.order.updated',
    dedupeKey: `realtime:admin.vendor.order.updated:${suborder.id}:${input.target}`,
    audience: NotificationAudience.ADMIN,
    orderId: suborder.orderId,
    suborderId: suborder.id,
    payload: { order_id: suborder.orderId, suborder_id: suborder.id, status: input.target.toLowerCase() },
  });
  if (suborder.sellerId) {
    await enqueueRealtimeEvent(tx, {
      name: 'vendor.order.updated',
      dedupeKey: `realtime:vendor.order.updated:${suborder.id}:${input.target}`,
      audience: NotificationAudience.VENDOR,
      sellerId: suborder.sellerId,
      orderId: suborder.orderId,
      suborderId: suborder.id,
      payload: { order_id: suborder.orderId, suborder_id: suborder.id, status: input.target.toLowerCase() },
    });
  }
  return updated;
}

/** Customer confirmation is recorded by an Admin who contacted the customer. */
export async function recordCustomerConfirmation(
  tx: Tx,
  input: {
    orderId: string;
    outcome: ConfirmationStatus;
    actor: Actor;
    reason?: string | null;
    idempotencyKey?: string | null;
    deliveryDate?: string | null;
    windowStart?: string | null;
    windowEnd?: string | null;
  },
) {
  if (input.actor.role !== 'ADMIN' && input.actor.role !== 'SYSTEM') {
    fail(403, 'FORBIDDEN', 'Only an administrator may record customer confirmation.');
  }
  const allowed = new Set<ConfirmationStatus>([
    ConfirmationStatus.CONFIRMED,
    ConfirmationStatus.DECLINED,
    ConfirmationStatus.NOT_REACHABLE,
  ]);
  if (!allowed.has(input.outcome)) fail(400, 'VALIDATION_ERROR', 'Unknown customer confirmation outcome.');
  if (input.outcome !== ConfirmationStatus.CONFIRMED && (!input.reason || input.reason.trim().length < 3)) {
    fail(400, 'VALIDATION_ERROR', 'A reason is required when the customer declines or is unreachable.');
  }

  const key = eventKey(input.orderId, input.idempotencyKey);
  if (key) {
    const existing = await tx.orderEvent.findUnique({ where: { idempotencyKey: key } });
    if (existing) {
      return {
        order: await tx.order.findUniqueOrThrow({ where: { id: input.orderId } }),
        replayed: true,
      };
    }
  }

  const order = await tx.order.findUnique({ where: { id: input.orderId } });
  if (!order) fail(404, 'NOT_FOUND', 'Order not found.');
  const data: Prisma.OrderUncheckedUpdateInput = {
    confirmationStatus: input.outcome,
    confirmedAt: new Date(),
    confirmedById: input.actor.role === 'SYSTEM' ? null : input.actor.id,
    confirmationNote: input.reason?.slice(0, 1000) ?? null,
    ...(input.outcome === ConfirmationStatus.CONFIRMED
      ? {
          ...(input.deliveryDate ? { expectedDeliveryDate: new Date(input.deliveryDate) } : {}),
          ...(input.windowStart !== undefined ? { deliveryWindowStart: input.windowStart?.slice(0, 8) ?? null } : {}),
          ...(input.windowEnd !== undefined ? { deliveryWindowEnd: input.windowEnd?.slice(0, 8) ?? null } : {}),
        }
      : {}),
  };
  const claimed = await tx.order.updateMany({
    where: { id: order.id, confirmationStatus: ConfirmationStatus.PENDING },
    data,
  });
  if (claimed.count !== 1) {
    fail(409, 'CONFIRMATION_ALREADY_RECORDED', 'A customer confirmation outcome has already been recorded.');
  }

  await recordEvent(tx, {
    orderId: order.id,
    actor: input.actor,
    action: OrderEventAction.CUSTOMER_CONFIRMATION,
    previousStatus: order.confirmationStatus,
    newStatus: input.outcome,
    reason: input.reason ?? null,
    metadata: {
      customer_confirmation: input.outcome.toLowerCase(),
      delivery_date: input.deliveryDate ?? null,
      window_start: input.windowStart ?? null,
      window_end: input.windowEnd ?? null,
    },
    idempotencyKey: input.idempotencyKey,
  });
  await deriveParentStatus(
    tx,
    order.id,
    input.actor,
    'Derived after customer confirmation was recorded',
    input.idempotencyKey ? `${input.idempotencyKey}:parent` : undefined,
  );
  await notifyAdmins(
    tx,
    order.id,
    'Customer confirmation recorded',
    `${order.orderNumber}: ${input.outcome.toLowerCase()}`,
    `customer-confirmation:${order.id}:${input.actor.id}`,
    '/admin/orders',
  );
  return {
    order: await tx.order.findUniqueOrThrow({ where: { id: order.id } }),
    replayed: false,
  };
}

/** Each fulfilment owner accepts or declines only their own Suborder. */
export async function recordFulfillmentAcceptance(
  tx: Tx,
  input: {
    suborderId: string;
    outcome: FulfillmentAcceptanceStatus;
    actor: Actor;
    reason?: string | null;
    idempotencyKey?: string | null;
  },
) {
  const allowed = new Set<FulfillmentAcceptanceStatus>([
    FulfillmentAcceptanceStatus.ACCEPTED,
    FulfillmentAcceptanceStatus.DECLINED,
    FulfillmentAcceptanceStatus.NOT_REACHABLE,
  ]);
  if (!allowed.has(input.outcome)) fail(400, 'VALIDATION_ERROR', 'Unknown fulfilment acceptance outcome.');
  if (input.outcome !== FulfillmentAcceptanceStatus.ACCEPTED && (!input.reason || input.reason.trim().length < 3)) {
    fail(400, 'VALIDATION_ERROR', 'A reason is required when a fulfilment owner declines.');
  }
  if (input.actor.role !== 'VENDOR' && input.actor.role !== 'ADMIN') {
    fail(403, 'FORBIDDEN', 'Only the fulfilment owner may record acceptance.');
  }

  const suborder = await tx.suborder.findUnique({ where: { id: input.suborderId } });
  if (!suborder) fail(404, 'NOT_FOUND', 'Suborder not found.');
  if (input.actor.role === 'VENDOR') {
    const seller = await tx.sellerProfile.findUnique({
      where: { userId: input.actor.id },
      select: { id: true },
    });
    if (!seller || suborder.sellerId !== seller.id) {
      fail(404, 'NOT_FOUND', 'Suborder not found.');
    }
  }
  if (input.actor.role === 'ADMIN' && suborder.ownerType !== 'PLATFORM') {
    fail(403, 'VENDOR_ACCEPTANCE_REQUIRED', 'Only the vendor may accept a vendor-owned Suborder.');
  }

  const key = eventKey(suborder.orderId, input.idempotencyKey);
  if (key) {
    const existing = await tx.orderEvent.findUnique({ where: { idempotencyKey: key } });
    if (existing) {
      return {
        suborder: await tx.suborder.findUniqueOrThrow({ where: { id: suborder.id } }),
        replayed: true,
      };
    }
  }
  if (suborder.acceptanceStatus !== FulfillmentAcceptanceStatus.PENDING) {
    fail(409, 'ACCEPTANCE_ALREADY_RECORDED', 'This fulfilment owner has already recorded an acceptance outcome.');
  }

  const accepted = input.outcome === FulfillmentAcceptanceStatus.ACCEPTED;
  const data: Prisma.SuborderUncheckedUpdateInput = {
    acceptanceStatus: input.outcome,
    acceptedAt: new Date(),
    acceptedById: input.actor.id,
    acceptanceNote: input.reason?.slice(0, 1000) ?? null,
    declineReason: accepted ? null : input.reason?.slice(0, 1000) ?? null,
    ...(accepted && suborder.fulfillmentStatus === VendorFulfillmentStatus.PENDING
      ? { fulfillmentStatus: VendorFulfillmentStatus.ACCEPTED }
      : {}),
  };
  const claimed = await tx.suborder.updateMany({
    where: { id: suborder.id, acceptanceStatus: FulfillmentAcceptanceStatus.PENDING },
    data,
  });
  if (claimed.count !== 1) {
    fail(409, 'ACCEPTANCE_ALREADY_RECORDED', 'This fulfilment owner has already recorded an acceptance outcome.');
  }
  const updated = await tx.suborder.findUniqueOrThrow({ where: { id: suborder.id } });
  if (accepted && suborder.fulfillmentStatus === VendorFulfillmentStatus.PENDING) {
    await tx.orderItem.updateMany({
      where: {
        suborderId: suborder.id,
        cancelledQuantity: { lt: 1000000000 },
        NOT: { vendorFulfillmentStatus: VendorFulfillmentStatus.CANCELLED },
      },
      data: { vendorFulfillmentStatus: VendorFulfillmentStatus.ACCEPTED },
    });
  }

  await recordEvent(tx, {
    orderId: suborder.orderId,
    suborderId: suborder.id,
    actor: input.actor,
    action: accepted
      ? suborder.ownerType === 'PLATFORM'
        ? OrderEventAction.PLATFORM_ACCEPTANCE
        : OrderEventAction.FULFILLMENT_ACCEPTANCE
      : OrderEventAction.FULFILLMENT_DECLINE,
    previousStatus: suborder.acceptanceStatus,
    newStatus: input.outcome,
    reason: input.reason ?? null,
    metadata: {
      owner_type: suborder.ownerType.toLowerCase(),
      owner_key: suborder.ownerKey.toLowerCase(),
      suborder_number: suborder.suborderNumber,
      fulfilment_status: updated.fulfillmentStatus.toLowerCase(),
    },
    idempotencyKey: input.idempotencyKey,
  });
  await deriveParentStatus(
    tx,
    suborder.orderId,
    input.actor,
    'Derived after fulfilment acceptance was recorded',
    input.idempotencyKey ? `${input.idempotencyKey}:parent` : undefined,
  );
  if (!accepted) {
    await notifyAdmins(
      tx,
      suborder.orderId,
      'Fulfilment owner declined an order',
      `${suborder.suborderNumber}: ${input.reason}`,
      `fulfilment-decline:${suborder.id}:${input.actor.id}`,
      '/admin/orders',
    );
  }
  const order = await tx.order.findUnique({ where: { id: suborder.orderId }, select: { customerId: true } });
  if (order?.customerId) {
    await enqueueRealtimeEvent(tx, {
      name: accepted ? 'order.accepted' : 'order.cancelled',
      dedupeKey: `realtime:fulfilment:${accepted ? 'accepted' : 'declined'}:${suborder.id}:${input.idempotencyKey ?? 'default'}`,
      audience: NotificationAudience.CUSTOMER,
      userId: order.customerId,
      orderId: suborder.orderId,
      suborderId: suborder.id,
      payload: { order_id: suborder.orderId, suborder_id: suborder.id, outcome: accepted ? 'accepted' : 'rejected' },
    });
  }
  await enqueueRealtimeEvent(tx, {
    name: accepted ? 'vendor.order.accepted' : 'vendor.order.rejected',
    dedupeKey: `realtime:vendor:${accepted ? 'accepted' : 'rejected'}:${suborder.id}:${input.idempotencyKey ?? 'default'}`,
    audience: suborder.sellerId ? NotificationAudience.VENDOR : NotificationAudience.ADMIN,
    sellerId: suborder.sellerId,
    orderId: suborder.orderId,
    suborderId: suborder.id,
    payload: { order_id: suborder.orderId, suborder_id: suborder.id, outcome: accepted ? 'accepted' : 'rejected' },
  });
  await enqueueRealtimeEvent(tx, {
    name: 'admin.vendor.order.updated',
    dedupeKey: `realtime:admin.vendor:${accepted ? 'accepted' : 'rejected'}:${suborder.id}:${input.idempotencyKey ?? 'default'}`,
    audience: NotificationAudience.ADMIN,
    orderId: suborder.orderId,
    suborderId: suborder.id,
    payload: { order_id: suborder.orderId, suborder_id: suborder.id, outcome: accepted ? 'accepted' : 'rejected' },
  });
  return { suborder: updated, replayed: false };
}

async function ensurePlatformSuborder(tx: Tx, orderId: string, actor: Actor, idempotencyKey?: string | null) {
  const existing = await tx.suborder.findFirst({ where: { orderId, ownerKey: 'PLATFORM' } });
  if (existing) {
    if (existing.acceptanceStatus === FulfillmentAcceptanceStatus.PENDING) {
      await recordFulfillmentAcceptance(tx, {
        suborderId: existing.id,
        outcome: FulfillmentAcceptanceStatus.ACCEPTED,
        actor: { id: actor.id, role: 'ADMIN' },
        reason: 'Admin accepted PLATFORM fulfilment responsibility',
        idempotencyKey: idempotencyKey ? `${idempotencyKey}:platform-accept` : undefined,
      });
    } else if (existing.acceptanceStatus !== FulfillmentAcceptanceStatus.ACCEPTED) {
      fail(409, 'PLATFORM_NOT_ACCEPTED', 'The PLATFORM fulfilment group has not been accepted.');
    }
    return tx.suborder.findUniqueOrThrow({ where: { id: existing.id } });
  }
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { orderNumber: true },
  });
  const created = await tx.suborder.create({
    data: {
      orderId,
      suborderNumber: `${order.orderNumber}-PLATFORM`,
      ownerType: 'PLATFORM',
      ownerKey: 'PLATFORM',
      sellerId: null,
      sellerNameSnapshot: 'JTBazar',
      itemSubtotal: 0,
      discountAmount: 0,
      deliveryFeeAllocated: 0,
      codExpectedAmount: 0,
      total: 0,
      itemCount: 0,
      fulfillmentStatus: VendorFulfillmentStatus.PENDING,
    },
  });
  await recordFulfillmentAcceptance(tx, {
    suborderId: created.id,
    outcome: FulfillmentAcceptanceStatus.ACCEPTED,
    actor: { id: actor.id, role: 'ADMIN' },
    reason: 'Admin accepted new PLATFORM fulfilment group',
    idempotencyKey: idempotencyKey ? `${idempotencyKey}:platform-accept` : undefined,
  });
  return tx.suborder.findUniqueOrThrow({ where: { id: created.id } });
}

async function completePlatformTakeoverTransfer(
  tx: Tx,
  input: {
    takeoverId: string;
    orderId: string;
    orderNumber: string;
    itemId: string;
    fromSuborderId: string;
    platformSuborderId: string;
    quantity: number;
    sourceProductId: string;
    sourceVariantId: string | null;
    unitPrice: ReturnType<typeof money>;
    productName: string;
    sku: string | null;
    exactProduct: boolean;
    actor: Actor;
    reason: string;
    idempotencyKey?: string | null;
  },
) {
  const platform = await tx.suborder.findUniqueOrThrow({ where: { id: input.platformSuborderId } });
  const item = await tx.orderItem.findUniqueOrThrow({ where: { id: input.itemId } });
  if (input.exactProduct) {
    const note = [item.vendorNote, `PLATFORM takeover: ${input.reason}`].filter(Boolean).join(' | ').slice(0, 1000);
    await tx.orderItem.update({
      where: { id: item.id },
      data: {
        suborderId: platform.id,
        sellerId: null,
        vendorFulfillmentStatus: platform.fulfillmentStatus,
        vendorNote: note,
        vendorUpdatedAt: new Date(),
      },
    });
  } else {
    await applyCancellation(tx, {
      orderId: input.orderId,
      actor: input.actor,
      reason: `Product transferred to PLATFORM fulfilment: ${input.reason}`,
      lines: [{ order_item_id: item.id, quantity: input.quantity }],
      idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}:takeover-cancel` : undefined,
      mode: 'admin_approved',
    });
    await deductInventory(tx, {
      productId: input.sourceProductId,
      variantId: input.sourceVariantId,
      quantity: input.quantity,
      orderId: input.orderId,
      actor: input.actor,
      reason: 'PLATFORM takeover allocation',
    });
    const gross = money(input.unitPrice.mul(input.quantity));
    await tx.orderItem.create({
      data: {
        orderId: input.orderId,
        suborderId: platform.id,
        sellerId: null,
        productId: input.sourceProductId,
        variantId: input.sourceVariantId,
        productNameSnapshot: input.productName.slice(0, 240),
        skuSnapshot: input.sku?.slice(0, 120) ?? null,
        variantSnapshot: (item.variantSnapshot ?? {}) as Prisma.InputJsonValue,
        productSnapshot: (item.productSnapshot ?? {}) as Prisma.InputJsonValue,
        quantity: input.quantity,
        unitPrice: apiMoney(input.unitPrice),
        grossLineTotal: apiMoney(gross),
        discountAmount: 0,
        lineTotal: apiMoney(gross),
        commissionPercentSnapshot: 0,
        commissionAmountSnapshot: 0,
        replacesOrderItemId: item.id,
        vendorFulfillmentStatus: platform.fulfillmentStatus,
        vendorNote: `PLATFORM takeover: ${input.reason}`.slice(0, 1000),
        vendorUpdatedAt: new Date(),
      },
    });
  }

  await recalculateOrderMoney(tx, input.orderId);
  const activeLines = await tx.orderItem.findMany({
    where: { suborderId: input.fromSuborderId },
    select: { quantity: true, cancelledQuantity: true },
  });
  const hasActive = activeLines.some((line) => remainingQuantity(line) > 0);
  if (!hasActive) {
    const from = await tx.suborder.findUniqueOrThrow({ where: { id: input.fromSuborderId } });
    if (from.fulfillmentStatus !== VendorFulfillmentStatus.CANCELLED) {
      await tx.suborder.update({
        where: { id: from.id },
        data: { fulfillmentStatus: VendorFulfillmentStatus.CANCELLED },
      });
      await recordEvent(tx, {
        orderId: input.orderId,
        suborderId: from.id,
        actor: input.actor,
        action: OrderEventAction.PLATFORM_TAKEOVER,
        previousStatus: from.fulfillmentStatus,
        newStatus: VendorFulfillmentStatus.CANCELLED,
        reason: `All items transferred to PLATFORM fulfilment: ${input.reason}`,
        metadata: { emptied_suborder: true, takeover_id: input.takeoverId },
        idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}:empty-suborder` : undefined,
      });
    }
  }

  const completed = await tx.platformTakeover.update({
    where: { id: input.takeoverId },
    data: { status: PlatformTakeoverStatus.COMPLETED, completedAt: new Date() },
  });
  await recordEvent(tx, {
    orderId: input.orderId,
    suborderId: platform.id,
    orderItemId: item.id,
    actor: input.actor,
    action: OrderEventAction.PLATFORM_TAKEOVER,
    previousStatus: null,
    newStatus: 'completed',
    reason: input.reason,
    metadata: {
      takeover_id: input.takeoverId,
      from_suborder_id: input.fromSuborderId,
      to_suborder_id: platform.id,
      source_product_id: input.sourceProductId,
      source_variant_id: input.sourceVariantId,
      exact_product: input.exactProduct,
    },
    idempotencyKey: input.idempotencyKey,
  });
  await deriveParentStatus(
    tx,
    input.orderId,
    input.actor,
    'Derived after platform takeover completed',
    input.idempotencyKey ? `${input.idempotencyKey}:parent` : undefined,
  );
  return completed;
}

export async function createPlatformTakeover(
  tx: Tx,
  input: {
    orderId: string;
    orderItemId: string;
    quantity: number;
    reason: string;
    sourceReference: string;
    sourceProductId: string;
    sourceVariantId?: string | null;
    sourcingCost: number;
    sellingPrice: number;
    actor: Actor;
    idempotencyKey?: string | null;
  },
) {
  if (input.actor.role !== 'ADMIN') {
    fail(403, 'FORBIDDEN', 'Only an administrator may take over fulfilment.');
  }
  if (!input.reason || input.reason.trim().length < 3) fail(400, 'VALIDATION_ERROR', 'A mandatory takeover reason is required.');
  if (!input.sourceReference || input.sourceReference.trim().length < 3) {
    fail(400, 'VALIDATION_ERROR', 'Source and availability confirmation is required.');
  }
  if (!Number.isFinite(input.sourcingCost) || input.sourcingCost < 0 ||
      !Number.isFinite(input.sellingPrice) || input.sellingPrice <= 0) {
    fail(400, 'VALIDATION_ERROR', 'A valid sourcing cost and selling price are required.');
  }

  const scopeKey = idempotencyScope('takeover', input.orderId, input.idempotencyKey);
  if (scopeKey) {
    const replayed = await tx.platformTakeover.findUnique({ where: { idempotencyKey: scopeKey } });
    if (replayed) return { takeover: replayed, replayed: true };
  }

  const item = await tx.orderItem.findUnique({ where: { id: input.orderItemId } });
  if (!item || item.orderId !== input.orderId || !item.suborderId) {
    fail(404, 'NOT_FOUND', 'Order item not found.');
  }
  const available = remainingQuantity(item);
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > available) {
    fail(409, 'INVALID_QUANTITY', 'The takeover quantity is not available.');
  }
  const from = await tx.suborder.findUniqueOrThrow({ where: { id: item.suborderId } });
  if (from.ownerType !== 'SELLER' || !from.sellerId) {
    fail(409, 'TAKEOVER_NOT_ALLOWED', 'Only vendor-owned items can be taken over.');
  }
  const order = await tx.order.findUniqueOrThrow({ where: { id: input.orderId } });
  if (order.confirmationStatus !== ConfirmationStatus.CONFIRMED) {
    fail(409, 'CUSTOMER_CONFIRMATION_REQUIRED', 'Customer confirmation must be recorded before takeover.');
  }
  const existing = await tx.platformTakeover.findFirst({
    where: {
      orderItemId: item.id,
      status: { notIn: [PlatformTakeoverStatus.DECLINED, PlatformTakeoverStatus.CANCELLED] },
    },
  });
  if (existing) fail(409, 'TAKEOVER_EXISTS', 'This item already has an active platform takeover.');

  const quote = await getReplacementQuote(tx, {
    productId: input.sourceProductId,
    variantId: input.sourceVariantId ?? null,
  });
  const sourceProduct = await tx.product.findUnique({
    where: { id: input.sourceProductId },
    select: { trackInventory: true },
  });
  if (sourceProduct?.trackInventory) {
    const sourceStock = await tx.inventory.findFirst({
      where: {
        productId: input.sourceProductId,
        variantId: input.sourceVariantId ?? null,
      },
      select: { quantity: true, reservedQuantity: true },
    });
    if (!sourceStock || availableQuantity(sourceStock) < input.quantity) {
      fail(409, 'INSUFFICIENT_STOCK', 'The confirmed source does not have enough stock for this takeover.', {
        product_id: input.sourceProductId,
        variant_id: input.sourceVariantId ?? null,
      });
    }
  }
  const sellingPrice = money(input.sellingPrice);
  if (!sellingPrice.equals(money(quote.unit_price))) {
    fail(409, 'SELLING_PRICE_MISMATCH', 'Selling price must match the confirmed source quote.', {
      quoted_unit_price: quote.unit_price,
    });
  }
  const originalUnitPrice = money(item.unitPrice);
  const specificationChanged = input.sourceProductId !== item.productId ||
    (input.sourceVariantId ?? null) !== (item.variantId ?? null);
  const priceChanged = !sellingPrice.equals(originalUnitPrice);
  const approvalRequired = specificationChanged || priceChanged;
  const sourcingCost = money(input.sourcingCost);
  const margin = money(sellingPrice.minus(sourcingCost));
  const platform = await ensurePlatformSuborder(tx, input.orderId, input.actor, input.idempotencyKey);

  const takeover = await tx.platformTakeover.create({
    data: {
      orderId: input.orderId,
      orderItemId: item.id,
      fromSuborderId: from.id,
      fromSellerId: from.sellerId,
      toSuborderId: platform.id,
      quantity: input.quantity,
      reason: input.reason.slice(0, 1000),
      sourceReference: input.sourceReference.slice(0, 1000),
      sourceProductId: input.sourceProductId,
      sourceVariantId: input.sourceVariantId ?? null,
      sourcingCost: apiMoney(sourcingCost),
      originalUnitPrice: apiMoney(originalUnitPrice),
      approvedUnitPrice: apiMoney(sellingPrice),
      margin: apiMoney(margin),
      specificationChanged,
      priceChanged,
      customerApprovalRequired: approvalRequired,
      status: approvalRequired ? PlatformTakeoverStatus.PENDING_APPROVAL : PlatformTakeoverStatus.COMPLETED,
      originalProductSnapshot: (item.productSnapshot ?? {}) as Prisma.InputJsonValue,
      originalVariantSnapshot: (item.variantSnapshot ?? {}) as Prisma.InputJsonValue,
      actorId: input.actor.id,
      idempotencyKey: scopeKey ?? null,
      ...(approvalRequired ? {} : { completedAt: new Date() }),
    },
  });

  if (!approvalRequired) {
    await completePlatformTakeoverTransfer(tx, {
      takeoverId: takeover.id,
      orderId: order.id,
      orderNumber: order.orderNumber,
      itemId: item.id,
      fromSuborderId: from.id,
      platformSuborderId: platform.id,
      quantity: input.quantity,
      sourceProductId: input.sourceProductId,
      sourceVariantId: input.sourceVariantId ?? null,
      unitPrice: sellingPrice,
      productName: quote.product_name,
      sku: quote.sku,
      exactProduct: true,
      actor: input.actor,
      reason: input.reason,
      idempotencyKey: input.idempotencyKey,
    });
  } else {
    await recordEvent(tx, {
      orderId: order.id,
      suborderId: from.id,
      orderItemId: item.id,
      actor: input.actor,
      action: OrderEventAction.PLATFORM_TAKEOVER,
      previousStatus: null,
      newStatus: PlatformTakeoverStatus.PENDING_APPROVAL,
      reason: input.reason,
      metadata: {
        takeover_id: takeover.id,
        source_reference: input.sourceReference,
        sourcing_cost: apiMoney(sourcingCost),
        selling_price: apiMoney(sellingPrice),
        margin: apiMoney(margin),
        approval_required: true,
        specification_changed: specificationChanged,
        price_changed: priceChanged,
      },
      idempotencyKey: input.idempotencyKey,
    });
    await notifyCustomer(
      tx,
      order.id,
      order.customerId,
      order.customerEmail,
      'Approval required for your order',
      `${order.orderNumber}: JTBazar proposed a PLATFORM fulfilment change that needs your approval.`,
      `takeover-approval:${takeover.id}`,
    );
    await notifyAdmins(
      tx,
      order.id,
      'Platform takeover awaiting customer approval',
      `${order.orderNumber}: ${input.reason}`,
      `takeover-pending:${takeover.id}`,
      '/admin/orders',
    );
  }
  return { takeover: await tx.platformTakeover.findUniqueOrThrow({ where: { id: takeover.id } }), replayed: false };
}

export async function decidePlatformTakeover(
  tx: Tx,
  input: {
    takeoverId: string;
    actor: Actor;
    decision: 'approve' | 'decline';
    note?: string | null;
    idempotencyKey?: string | null;
  },
) {
  if (input.actor.role !== 'CUSTOMER') {
    fail(403, 'FORBIDDEN', 'Only the customer may approve or decline a platform takeover.');
  }
  if (input.decision === 'decline' && (!input.note || input.note.trim().length < 3)) {
    fail(400, 'VALIDATION_ERROR', 'A reason is required when declining a platform takeover.');
  }
  const takeover = await tx.platformTakeover.findUnique({ where: { id: input.takeoverId } });
  if (!takeover) fail(404, 'NOT_FOUND', 'Platform takeover not found.');
  const key = eventKey(takeover.orderId, input.idempotencyKey);
  if (key) {
    const existing = await tx.orderEvent.findUnique({ where: { idempotencyKey: key } });
    if (existing) {
      return { takeover, replayed: true };
    }
  }
  if (takeover.status !== PlatformTakeoverStatus.PENDING_APPROVAL) {
    fail(409, 'TAKEOVER_DECISION_RECORDED', 'This platform takeover no longer awaits customer approval.');
  }

  const next = input.decision === 'approve'
    ? PlatformTakeoverStatus.APPROVED
    : PlatformTakeoverStatus.DECLINED;
  const claimed = await tx.platformTakeover.updateMany({
    where: { id: takeover.id, status: PlatformTakeoverStatus.PENDING_APPROVAL },
    data: {
      status: next,
      customerDecisionNote: input.note?.slice(0, 1000) ?? null,
      customerDecidedAt: new Date(),
      customerDecidedById: input.actor.id,
    },
  });
  if (claimed.count !== 1) {
    fail(409, 'TAKEOVER_DECISION_RECORDED', 'This platform takeover no longer awaits customer approval.');
  }
  const order = await tx.order.findUniqueOrThrow({ where: { id: takeover.orderId } });
  await recordEvent(tx, {
    orderId: order.id,
    suborderId: takeover.fromSuborderId,
    orderItemId: takeover.orderItemId,
    actor: input.actor,
    action: OrderEventAction.TAKEOVER_APPROVAL,
    previousStatus: takeover.status,
    newStatus: next,
    reason: input.note ?? null,
    metadata: { takeover_id: takeover.id, decision: input.decision },
    idempotencyKey: input.idempotencyKey,
  });

  if (input.decision === 'approve') {
    const quote = await getReplacementQuote(tx, {
      productId: takeover.sourceProductId,
      variantId: takeover.sourceVariantId,
    });
    if (!money(takeover.approvedUnitPrice).equals(money(quote.unit_price))) {
      fail(409, 'REPLACEMENT_PRICE_CHANGED', 'The source price changed after approval. Request a refreshed takeover.', {
        server_unit_price: quote.unit_price,
      });
    }
    await completePlatformTakeoverTransfer(tx, {
      takeoverId: takeover.id,
      orderId: order.id,
      orderNumber: order.orderNumber,
      itemId: takeover.orderItemId,
      fromSuborderId: takeover.fromSuborderId,
      platformSuborderId: takeover.toSuborderId,
      quantity: takeover.quantity,
      sourceProductId: takeover.sourceProductId,
      sourceVariantId: takeover.sourceVariantId,
      unitPrice: money(takeover.approvedUnitPrice),
      productName: quote.product_name,
      sku: quote.sku,
      exactProduct: false,
      actor: { id: input.actor.id, role: 'CUSTOMER' },
      reason: 'Customer approved the platform takeover',
      idempotencyKey: input.idempotencyKey,
    });
    await notifyAdmins(
      tx,
      order.id,
      'Customer approved platform takeover',
      `${order.orderNumber}: fulfilment transferred to PLATFORM.`,
      `takeover-approved:${takeover.id}`,
      '/admin/orders',
    );
  } else {
    await notifyAdmins(
      tx,
      order.id,
      'Customer declined platform takeover',
      `${order.orderNumber}: ${input.note}`,
      `takeover-declined:${takeover.id}`,
      '/admin/orders',
    );
  }
  return {
    takeover: await tx.platformTakeover.findUniqueOrThrow({ where: { id: takeover.id } }),
    replayed: false,
  };
}

async function releaseInventory(
  tx: Tx,
  item: { productId: string | null; variantId: string | null; orderId: string },
  quantity: number,
  actor: Actor,
  reason: string,
) {
  if (!item.productId || quantity <= 0) return;
  const product = await tx.product.findUnique({
    where: { id: item.productId },
    select: { trackInventory: true },
  });
  if (!product?.trackInventory) return;
  const released = await releaseInventoryReservation(tx, {
    productId: item.productId,
    variantId: item.variantId,
    quantity,
  });
  if (!released) return;
  await tx.inventoryMovement.create({
    data: {
      productId: item.productId,
      variantId: item.variantId,
      quantityDelta: quantity,
      movementType: InventoryMovementType.RETURN,
      referenceId: item.orderId,
      note: `${reason.slice(0, 300)} (item ${item.orderId}:${item.productId})`,
      actorId: actor.role === 'SYSTEM' ? null : actor.id,
    },
  });
}

async function deductInventory(
  tx: Tx,
  input: { productId: string; variantId: string | null; quantity: number; orderId: string; actor: Actor; reason: string },
) {
  const product = await tx.product.findUnique({
    where: { id: input.productId },
    select: { trackInventory: true },
  });
  if (product?.trackInventory) {
    const variantWhere = input.variantId === null
      ? Prisma.sql`variantId IS NULL`
      : Prisma.sql`variantId = ${input.variantId}`;
    const updated = await tx.$executeRaw(Prisma.sql`
      UPDATE Inventory
      SET quantity = quantity - ${input.quantity}, updatedAt = NOW(6)
      WHERE productId = ${input.productId}
        AND ${variantWhere}
        AND quantity - reservedQuantity >= ${input.quantity}
    `);
    if (updated !== 1) {
      fail(409, 'INSUFFICIENT_STOCK', 'Replacement stock changed. Review availability and try again.', {
        product_id: input.productId,
        variant_id: input.variantId,
      });
    }
    await tx.inventoryMovement.create({
      data: {
        productId: input.productId,
        variantId: input.variantId,
        quantityDelta: -input.quantity,
        movementType: InventoryMovementType.SALE,
        referenceId: input.orderId,
        note: `${input.reason.slice(0, 300)} (replacement product ${input.productId})`,
        actorId: input.actor.role === 'SYSTEM' ? null : input.actor.id,
      },
    });
  }
}

async function recalculateOrderMoney(tx: Tx, orderId: string) {
  const order = await tx.order.findUnique({ where: { id: orderId } });
  if (!order) fail(404, 'NOT_FOUND', 'Order not found.');
  const items = await tx.orderItem.findMany({ where: { orderId } });
  const active = items.filter((item) => remainingQuantity(item) > 0);

  const subtotal = sumMoney(active.map((item) => money(item.lineTotal).plus(money(item.discountAmount))));
  const discount = sumMoney(active.map((item) => money(item.discountAmount)));
  const deliveryFee = active.length ? money(order.deliveryFee) : money(0);
  const total = money(subtotal.minus(discount).plus(deliveryFee));

  await tx.order.update({
    where: { id: orderId },
    data: {
      subtotal: apiMoney(subtotal),
      discountAmount: apiMoney(discount),
      deliveryFee: apiMoney(deliveryFee),
      total: apiMoney(total),
    },
  });

  const groups = new Map<string, typeof active>();
  for (const item of active) {
    if (!item.suborderId) continue;
    const rows = groups.get(item.suborderId) ?? [];
    rows.push(item);
    groups.set(item.suborderId, rows);
  }
  for (const suborder of await tx.suborder.findMany({ where: { orderId } })) {
    const rows = groups.get(suborder.id) ?? [];
    const itemSubtotal = sumMoney(rows.map((item) => money(item.lineTotal).plus(money(item.discountAmount))));
    const itemDiscount = sumMoney(rows.map((item) => money(item.discountAmount)));
    const allocated = rows.length ? money(suborder.deliveryFeeAllocated) : money(0);
    const suborderTotal = money(itemSubtotal.minus(itemDiscount).plus(allocated));
    await tx.suborder.update({
      where: { id: suborder.id },
      data: {
        itemSubtotal: apiMoney(itemSubtotal),
        discountAmount: apiMoney(itemDiscount),
        deliveryFeeAllocated: apiMoney(allocated),
        codExpectedAmount: apiMoney(suborderTotal),
        total: apiMoney(suborderTotal),
        itemCount: rows.reduce((sum, item) => sum + remainingQuantity(item), 0),
      },
    });
  }

  await tx.paymentTransaction.updateMany({
    where: { orderId, status: { in: [PaymentStatus.PENDING, PaymentStatus.PARTIALLY_PAID] } },
    data: { amount: apiMoney(total), safeMetadata: { platform: 'website', expected_cod_amount: apiMoney(total) } },
  });
  return { subtotal, discount, deliveryFee, total };
}

export async function applyCancellation(
  tx: Tx,
  input: {
    orderId: string;
    actor: Actor;
    reason: string;
    lines: CancelLine[];
    idempotencyKey?: string | null;
    approvalRequestId?: string | null;
    mode: 'direct' | 'admin_approved' | 'stock_resolution';
  },
) {
  const scopeKey = idempotencyScope('cancel', input.orderId, input.idempotencyKey);
  if (scopeKey) {
    const existing = await tx.orderCancellationRequest.findFirst({
      where: { orderId: input.orderId, requestedBy: input.actor.id, idempotencyKey: scopeKey },
    });
    if (existing) return { cancellationRequest: existing, cancelledLines: [], totals: null as Awaited<ReturnType<typeof recalculateOrderMoney>> | null, replayed: true };
  }

  const order = await tx.order.findUnique({
    where: { id: input.orderId },
    include: { assignments: { select: { status: true } } },
  });
  if (!order) fail(404, 'NOT_FOUND', 'Order not found.');
  const allowed: OrderStatus[] = input.mode === 'direct'
    ? [OrderStatus.PENDING, OrderStatus.PENDING_CONFIRMATION]
    : input.mode === 'stock_resolution'
      ? [OrderStatus.PENDING_CONFIRMATION, OrderStatus.CONFIRMED, OrderStatus.PROCESSING, OrderStatus.PARTIALLY_CANCELLED]
      : [OrderStatus.PENDING, OrderStatus.PENDING_CONFIRMATION, OrderStatus.CONFIRMED, OrderStatus.PROCESSING, OrderStatus.READY_FOR_DISPATCH, OrderStatus.PARTIALLY_CANCELLED];
  if (!allowed.includes(order.orderStatus)) {
    fail(409, 'ORDER_NOT_CANCELLABLE', 'This order can no longer be cancelled directly.', {
      current_status: order.orderStatus.toLowerCase(),
    });
  }
  if (order.assignments.some((assignment) => assignment.status === 'PICKED_UP' || assignment.status === 'DELIVERED')) {
    fail(409, 'ORDER_NOT_CANCELLABLE', 'This order has already entered customer delivery.');
  }

  const allItems = await tx.orderItem.findMany({ where: { orderId: input.orderId } });
  const selected = input.lines.length
    ? input.lines
    : allItems
      .filter((item) => remainingQuantity(item) > 0)
      .map((item) => ({ order_item_id: item.id, quantity: remainingQuantity(item) }));
  if (!selected.length) fail(400, 'VALIDATION_ERROR', 'Select at least one item to cancel.');

  const cancelledLines: Array<{ id: string; quantity: number; amount: number }> = [];
  for (const line of selected) {
    const item = allItems.find((candidate) => candidate.id === line.order_item_id);
    if (!item) fail(404, 'NOT_FOUND', 'An order item was not found.');
    const available = remainingQuantity(item);
    const quantity = line.quantity ?? available;
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > available) {
      fail(409, 'INVALID_CANCEL_QUANTITY', 'The requested cancellation quantity is not available.', {
        order_item_id: item.id,
        available,
        requested: quantity,
      });
    }
    const remainingBefore = remainingQuantity(item);
    const grossBefore = money(item.grossLineTotal ?? item.lineTotal);
    const discountBefore = money(item.discountAmount);
    const grossCancelled = money(grossBefore.mul(quantity).div(remainingBefore));
    const discountCancelled = money(discountBefore.mul(quantity).div(remainingBefore));
    const cancelledAmount = money(grossCancelled.minus(discountCancelled));
    const remainingAfter = remainingBefore - quantity;
    const grossAfter = money(grossBefore.minus(grossCancelled));
    const discountAfter = money(discountBefore.minus(discountCancelled));
    const updated = await tx.orderItem.updateMany({
      where: { id: item.id, cancelledQuantity: item.cancelledQuantity },
      data: {
        cancelledQuantity: item.cancelledQuantity + quantity,
        grossLineTotal: apiMoney(grossAfter),
        discountAmount: apiMoney(discountAfter),
        lineTotal: apiMoney(grossAfter.minus(discountAfter)),
        vendorFulfillmentStatus:
          remainingAfter === 0
            ? VendorFulfillmentStatus.CANCELLED
            : VendorFulfillmentStatus.PARTIALLY_CANCELLED,
      },
    });
    if (updated.count !== 1) fail(409, 'CONCURRENT_CANCELLATION', 'This item changed while it was being cancelled.');
    // Unreserved manual orders must not return stock that was never deducted.
    if (!order.manualStockRequired || order.manualStockReserved) {
      await releaseInventory(tx, item, quantity, input.actor, `Cancellation ${input.reason}`);
    }
    cancelledLines.push({ id: item.id, quantity, amount: apiMoney(cancelledAmount) });
  }

  const requestType = input.lines.length === 0
    ? CancellationRequestType.CANCEL_ORDER
    : selected.length === 1 && (selected[0]?.quantity ?? 0) < (allItems.find((item) => item.id === selected[0]?.order_item_id)?.quantity ?? 0)
      ? CancellationRequestType.CANCEL_QUANTITY
      : CancellationRequestType.CANCEL_ITEM;

  let cancellationRequest;
  if (input.approvalRequestId) {
    const existingRequest = await tx.orderCancellationRequest.findUniqueOrThrow({
      where: { id: input.approvalRequestId },
    });
    cancellationRequest = await tx.orderCancellationRequest.update({
      where: { id: existingRequest.id },
      data: {
        status: CancellationRequestStatus.APPROVED,
        decisionById: input.actor.id,
        decisionNote: input.reason.slice(0, 1000),
        decidedAt: new Date(),
        completedAt: new Date(),
        idempotencyKey: scopeKey ?? existingRequest.idempotencyKey,
      },
    });
  } else {
    cancellationRequest = await tx.orderCancellationRequest.create({
      data: {
        orderId: input.orderId,
        orderItemId: selected.length === 1 ? selected[0]!.order_item_id : null,
        suborderId: selected.length === 1 ? allItems.find((item) => item.id === selected[0]!.order_item_id)?.suborderId ?? null : null,
        quantity: selected.length === 1 ? selected[0]?.quantity ?? null : null,
        requestedBy: input.actor.id,
        requesterRole: input.actor.role === 'ADMIN'
          ? CancellationRequesterRole.ADMIN
          : input.actor.role === 'VENDOR'
            ? CancellationRequesterRole.VENDOR
            : CancellationRequesterRole.CUSTOMER,
        requestType,
        reason: input.reason.slice(0, 500),
        status: CancellationRequestStatus.APPROVED,
        decisionById: input.actor.role === 'ADMIN' ? input.actor.id : null,
        decisionNote: input.actor.role === 'ADMIN' ? input.reason.slice(0, 1000) : null,
        decidedAt: new Date(),
        completedAt: new Date(),
        idempotencyKey: scopeKey ?? null,
      },
    });
  }

  await recordEvent(tx, {
    orderId: input.orderId,
    actor: input.actor,
    action: OrderEventAction.CANCELLATION,
    previousStatus: order.orderStatus,
    newStatus: null,
    reason: input.reason,
    metadata: { lines: cancelledLines, scope: requestType.toLowerCase() },
    idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}:cancel-event` : undefined,
  });

  const totals = await recalculateOrderMoney(tx, input.orderId);
  const parentStatus = await deriveParentStatus(tx, input.orderId, input.actor, 'Derived after cancellation', input.idempotencyKey);
  await notifyCustomer(
    tx,
    input.orderId,
    order.customerId,
    order.customerEmail,
    'Order cancellation updated',
    `Cancellation for order ${order.orderNumber} was recorded.`,
    `cancel:${input.orderId}:${cancellationRequest.id}`,
  );
  await notifyAdmins(
    tx,
    input.orderId,
    'Order cancellation recorded',
    `${order.orderNumber}: ${input.reason}`,
    `cancel-admin:${input.orderId}:${cancellationRequest.id}`,
  );
  return { cancellationRequest, cancelledLines, totals, parentStatus };
}

export async function createCancellationRequest(
  tx: Tx,
  input: {
    orderId: string;
    actor: Actor;
    lines: CancelLine[];
    reason: string;
    idempotencyKey?: string | null;
  },
) {
  const scopeKey = idempotencyScope('request', input.orderId, input.idempotencyKey);
  if (scopeKey) {
    const existing = await tx.orderCancellationRequest.findFirst({
      where: { orderId: input.orderId, requestedBy: input.actor.id, idempotencyKey: scopeKey },
    });
    if (existing) return { request: existing, replayed: true };
  }
  const order = await tx.order.findUnique({ where: { id: input.orderId } });
  if (!order) fail(404, 'NOT_FOUND', 'Order not found.');
  const allowedStatuses: OrderStatus[] = [
    OrderStatus.PENDING_CONFIRMATION,
    OrderStatus.CONFIRMED,
    OrderStatus.PROCESSING,
  ];
  if (!allowedStatuses.includes(order.orderStatus)) {
    fail(409, 'CANCELLATION_REQUEST_NOT_ALLOWED', 'Cancellation requests are available after confirmation and before dispatch.');
  }
  if (input.lines.length > 1) {
    fail(400, 'VALIDATION_ERROR', 'Submit one item, or omit items to request cancellation of the whole order.');
  }
  const items = await tx.orderItem.findMany({ where: { orderId: input.orderId } });
  const selected = input.lines.map((line) => {
    const item = items.find((candidate) => candidate.id === line.order_item_id);
    if (!item || item.orderId !== input.orderId) fail(404, 'NOT_FOUND', 'An order item was not found.');
    const quantity = line.quantity ?? remainingQuantity(item);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > remainingQuantity(item)) {
      fail(409, 'INVALID_CANCEL_QUANTITY', 'The requested cancellation quantity is not available.');
    }
    return { item, quantity };
  });

  const request = await tx.orderCancellationRequest.create({
    data: {
      orderId: input.orderId,
      orderItemId: selected[0]?.item.id ?? null,
      suborderId: selected[0]?.item.suborderId ?? null,
      quantity: selected[0]?.quantity ?? null,
      requestedBy: input.actor.id,
      requesterRole: CancellationRequesterRole.CUSTOMER,
      requestType: input.lines.length === 0
        ? CancellationRequestType.CANCEL_ALL
        : selected[0]!.quantity < selected[0]!.item.quantity
          ? CancellationRequestType.CANCEL_QUANTITY
          : CancellationRequestType.CANCEL_ITEM,
      reason: input.reason.slice(0, 500),
      status: CancellationRequestStatus.PENDING,
      idempotencyKey: scopeKey ?? null,
    },
  });
  await recordEvent(tx, {
    orderId: input.orderId,
    actor: input.actor,
    action: OrderEventAction.CANCELLATION,
    previousStatus: order.orderStatus,
    newStatus: order.orderStatus,
    reason: input.reason,
    metadata: { pending_admin_review: true, lines: selected.map((entry) => ({ id: entry.item.id, quantity: entry.quantity })) },
    idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}:request-event` : undefined,
  });
  await notifyAdmins(
    tx,
    input.orderId,
    'Cancellation request submitted',
    `${order.orderNumber}: ${input.reason}`,
    `cancel-request:${input.orderId}:${request.id}`,
  );
  return { request, replayed: false };
}

export async function reviewCancellationRequest(
  tx: Tx,
  input: { requestId: string; actor: Actor; approve: boolean; reason: string; idempotencyKey?: string | null },
) {
  const request = await tx.orderCancellationRequest.findUnique({ where: { id: input.requestId } });
  if (!request) fail(404, 'NOT_FOUND', 'Cancellation request not found.');
  if (input.idempotencyKey) {
    const decided = await tx.orderEvent.findUnique({
      where: { idempotencyKey: eventKey(request.orderId, input.idempotencyKey) },
    });
    if (decided) return { replayed: true, request };
  }
  if (request.status !== CancellationRequestStatus.PENDING) {
    fail(409, 'REQUEST_ALREADY_DECIDED', 'This cancellation request has already been reviewed.');
  }
  if (!input.reason || input.reason.trim().length < 3) {
    fail(400, 'VALIDATION_ERROR', 'A decision reason is required.');
  }
  const claimed = await tx.orderCancellationRequest.updateMany({
    where: { id: request.id, status: CancellationRequestStatus.PENDING },
    data: {
      status: input.approve ? CancellationRequestStatus.APPROVED : CancellationRequestStatus.REJECTED,
      decisionById: input.actor.id,
      decisionNote: input.reason.slice(0, 1000),
      decidedAt: new Date(),
      completedAt: input.approve ? new Date() : null,
    },
  });
  if (claimed.count !== 1) fail(409, 'REQUEST_ALREADY_DECIDED', 'This cancellation request has already been reviewed.');
  const updated = await tx.orderCancellationRequest.findUniqueOrThrow({ where: { id: request.id } });
  await recordEvent(tx, {
    orderId: request.orderId,
    orderItemId: request.orderItemId,
    actor: input.actor,
    action: OrderEventAction.CANCELLATION,
    previousStatus: CancellationRequestStatus.PENDING,
    newStatus: updated.status,
    reason: input.reason,
    metadata: { request_id: request.id, approved: input.approve },
    idempotencyKey: input.idempotencyKey,
  });
  if (input.approve) {
    await applyCancellation(tx, {
      orderId: request.orderId,
      actor: { id: input.actor.id, role: 'ADMIN' },
      reason: input.reason,
      lines: request.orderItemId
        ? [{ order_item_id: request.orderItemId, quantity: request.quantity ?? undefined }]
        : [],
      idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}:apply` : undefined,
      approvalRequestId: request.id,
      mode: 'admin_approved',
    });
  }
  return { request: updated, replayed: false };
}

export async function reportOutOfStock(
  tx: Tx,
  input: {
    suborderId: string;
    orderItemId: string;
    sellerId: string;
    actor: Actor;
    quantity: number;
    reason: string;
    idempotencyKey?: string | null;
  },
) {
  const scopeKey = idempotencyScope('stock', input.suborderId, input.idempotencyKey);
  if (scopeKey) {
    const existing = await tx.stockUnavailableReport.findUnique({
      where: { sellerId_idempotencyKey: { sellerId: input.sellerId, idempotencyKey: scopeKey } },
    });
    if (existing) return { report: existing, replayed: true };
  }
  const item = await tx.orderItem.findUnique({ where: { id: input.orderItemId } });
  if (!item || item.suborderId !== input.suborderId || item.sellerId !== input.sellerId) {
    fail(404, 'NOT_FOUND', 'Order item not found in this Suborder.');
  }
  const available = remainingQuantity(item);
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > available) {
    fail(409, 'INVALID_QUANTITY', 'The reported quantity is not available in this Suborder.');
  }
  if (!input.reason || input.reason.trim().length < 3) fail(400, 'VALIDATION_ERROR', 'A mandatory reason is required.');
  const existing = await tx.stockUnavailableReport.findUnique({ where: { orderItemId: item.id } });
  if (existing) fail(409, 'STOCK_REPORT_EXISTS', 'This item already has an out-of-stock report.');

  const report = await tx.stockUnavailableReport.create({
    data: {
      orderId: item.orderId,
      suborderId: item.suborderId!,
      orderItemId: item.id,
      sellerId: item.sellerId ?? '',
      reportedBy: input.actor.id,
      quantity: input.quantity,
      reason: input.reason.slice(0, 500),
      status: StockReportStatus.PENDING_CUSTOMER_DECISION,
      idempotencyKey: scopeKey ?? null,
    },
  });
  await tx.orderItem.update({
    where: { id: item.id },
    data: { stockUnavailableAt: new Date(), stockUnavailableNote: input.reason.slice(0, 1000) },
  });
  await recordEvent(tx, {
    orderId: item.orderId,
    suborderId: item.suborderId,
    orderItemId: item.id,
    actor: input.actor,
    action: OrderEventAction.STOCK_REPORT,
    previousStatus: item.vendorFulfillmentStatus,
    newStatus: item.vendorFulfillmentStatus,
    reason: input.reason,
    metadata: { quantity: input.quantity, report_id: report.id },
    idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}:event` : undefined,
  });
  await notifyAdmins(
    tx,
    report.orderId,
    'Vendor reported unavailable stock',
    `${item.productNameSnapshot}: ${input.reason}`,
    `stock-report:${report.orderId}:${report.id}`,
  );
  return { report, replayed: false };
}

export async function getReplacementQuote(tx: Tx, input: { productId: string; variantId?: string | null }) {
  const product = await tx.product.findUnique({
    where: { id: input.productId },
    include: { variants: input.variantId ? { where: { id: input.variantId } } : false },
  });
  if (!product || product.publicationStatus !== 'PUBLISHED' || product.moderationStatus !== 'APPROVED') {
    fail(404, 'PRODUCT_UNAVAILABLE', 'The replacement product is not available.');
  }
  if (input.variantId && (!product.variants || product.variants.length === 0 || !product.variants[0]!.isActive)) {
    fail(404, 'VARIANT_UNAVAILABLE', 'The replacement variant is not available.');
  }
  const variant = input.variantId ? product.variants![0]! : null;
  const base = money(variant?.priceOverride ?? product.price);
  const unitPrice = money(base.mul(decimal(1).minus(decimal(product.discountPercent).div(100))));
  return {
    product_id: product.id,
    variant_id: variant?.id ?? null,
    product_name: product.name,
    sku: variant?.sku ?? product.sku,
    unit_price: apiMoney(unitPrice),
    currency: product.currency,
  };
}

export async function decideOutOfStock(
  tx: Tx,
  input: {
    reportId: string;
    actor: Actor;
    decision: StockReportDecision;
    note?: string | null;
    quantity?: number | null;
    replacementProductId?: string | null;
    replacementVariantId?: string | null;
    approvedUnitPrice?: number | null;
    acceptPriceChange?: boolean;
    restockEta?: string | null;
    restockResponsibleId?: string | null;
    idempotencyKey?: string | null;
  },
) {
  const report = await tx.stockUnavailableReport.findUnique({ where: { id: input.reportId } });
  if (!report) fail(404, 'NOT_FOUND', 'Out-of-stock report not found.');
  if (input.idempotencyKey) {
    const existingEvent = await tx.orderEvent.findUnique({
      where: { idempotencyKey: eventKey(report.orderId, input.idempotencyKey) },
    });
    if (existingEvent) return { report, replayed: true };
  }
  if (report.customerDecision || report.status === StockReportStatus.COMPLETED || report.status === StockReportStatus.CANCELLED) {
    fail(409, 'DECISION_ALREADY_RECORDED', 'A decision has already been recorded for this report.');
  }
  const order = await tx.order.findUnique({ where: { id: report.orderId } });
  if (!order) fail(404, 'NOT_FOUND', 'Order not found.');
  const item = await tx.orderItem.findUniqueOrThrow({ where: { id: report.orderItemId } });
  const quantity = input.quantity ?? report.quantity;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > remainingQuantity(item)) {
    fail(409, 'INVALID_QUANTITY', 'The decision quantity is not available.');
  }

  let replacement: Awaited<ReturnType<typeof getReplacementQuote>> | null = null;
  if (input.decision === StockReportDecision.REPLACE) {
    if (!input.replacementProductId) fail(400, 'VALIDATION_ERROR', 'Select a replacement product.');
    replacement = await getReplacementQuote(tx, {
      productId: input.replacementProductId,
      variantId: input.replacementVariantId ?? null,
    });
    if (input.approvedUnitPrice === null || input.approvedUnitPrice === undefined ||
        Math.abs(apiMoney(replacement.unit_price) - input.approvedUnitPrice) > 0.001) {
      fail(409, 'REPLACEMENT_PRICE_CHANGED', 'Refresh the replacement quote before approving.', {
        server_unit_price: replacement.unit_price,
      });
    }
    if (money(replacement.unit_price).greaterThan(money(item.unitPrice)) && input.acceptPriceChange !== true) {
      fail(409, 'PRICE_APPROVAL_REQUIRED', 'Explicitly approve the replacement price difference.', {
        original_unit_price: apiMoney(item.unitPrice),
        replacement_unit_price: replacement.unit_price,
      });
    }
  }
  let restockEta: Date | null = null;
  if (input.decision === StockReportDecision.WAIT) {
    if (!input.restockEta || Number.isNaN(Date.parse(input.restockEta))) {
      fail(400, 'VALIDATION_ERROR', 'A revised restock date and time is required.');
    }
    restockEta = new Date(input.restockEta);
  }

  if (
    input.decision === StockReportDecision.REMOVE ||
    input.decision === StockReportDecision.CANCEL_ALL ||
    input.decision === StockReportDecision.REPLACE
  ) {
    const lines = input.decision === StockReportDecision.CANCEL_ALL
      ? []
      : [{ order_item_id: item.id, quantity }];
    await applyCancellation(tx, {
      orderId: report.orderId,
      actor: { id: input.actor.id, role: 'CUSTOMER' },
      reason: input.note || `Customer chose ${input.decision.toLowerCase()} for unavailable stock`,
      lines,
      idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}:cancel` : undefined,
      mode: 'stock_resolution',
    });
  }

  if (replacement) {
    await deductInventory(tx, {
      productId: replacement.product_id,
      variantId: replacement.variant_id,
      quantity,
      orderId: report.orderId,
      actor: input.actor,
      reason: 'Approved replacement',
    });
    const unitPrice = money(replacement.unit_price);
    const gross = money(unitPrice.mul(quantity));
    const commissionPercentSnapshot = item.sellerId ? item.commissionPercentSnapshot : 0;
    const commissionAmountSnapshot = item.sellerId && commissionPercentSnapshot != null
      ? apiMoney(gross.mul(decimal(commissionPercentSnapshot).div(100)))
      : item.sellerId ? null : 0;
    await tx.orderItem.create({
      data: {
        orderId: report.orderId,
        suborderId: report.suborderId,
        sellerId: item.sellerId,
        productId: replacement.product_id,
        variantId: replacement.variant_id,
        productNameSnapshot: replacement.product_name.slice(0, 240),
        skuSnapshot: replacement.sku?.slice(0, 120) ?? null,
        variantSnapshot: (item.variantSnapshot ?? {}) as Prisma.InputJsonValue,
        productSnapshot: (item.productSnapshot ?? {}) as Prisma.InputJsonValue,
        quantity,
        unitPrice: apiMoney(unitPrice),
        grossLineTotal: apiMoney(gross),
        discountAmount: 0,
        lineTotal: apiMoney(gross),
        vendorBasePriceSnapshot: item.sellerId ? apiMoney(unitPrice) : null,
        commissionPercentSnapshot,
        commissionAmountSnapshot,
        replacesOrderItemId: item.id,
        vendorFulfillmentStatus: VendorFulfillmentStatus.PENDING,
      },
    });
    await recalculateOrderMoney(tx, report.orderId);
    await deriveParentStatus(
      tx,
      report.orderId,
      input.actor,
      'Derived after approved replacement item was added',
      input.idempotencyKey ? `${input.idempotencyKey}:replacement` : undefined,
    );
  }

  if (restockEta) {
    await tx.orderItem.update({
      where: { id: item.id },
      data: { stockArrangedDeadlineAt: restockEta },
    });
  }

  const status = input.decision === StockReportDecision.REPLACE
    ? StockReportStatus.REPLACEMENT_PROPOSED
    : input.decision === StockReportDecision.WAIT
      ? StockReportStatus.WAITING_FOR_RESTOCK
      : StockReportStatus.COMPLETED;
  const updated = await tx.stockUnavailableReport.update({
    where: { id: report.id },
    data: {
      status,
      customerDecision: input.decision,
      decisionBy: input.actor.id,
      decisionNote: input.note?.slice(0, 1000) ?? null,
      decidedAt: new Date(),
      replacementProductId: replacement?.product_id ?? null,
      replacementVariantId: replacement?.variant_id ?? null,
      replacementQuantity: replacement ? quantity : null,
      replacementUnitPrice: replacement ? replacement.unit_price : null,
      restockEta,
      restockResponsibleId: input.restockResponsibleId ?? null,
    },
  });
  await recordEvent(tx, {
    orderId: report.orderId,
    suborderId: report.suborderId,
    orderItemId: report.orderItemId,
    actor: input.actor,
    action: OrderEventAction.CUSTOMER_DECISION,
    previousStatus: report.status,
    newStatus: status,
    reason: input.note ?? null,
    metadata: {
      decision: input.decision.toLowerCase(),
      quantity,
      replacement: replacement ? { product_id: replacement.product_id, unit_price: replacement.unit_price } : null,
      restock_eta: restockEta?.toISOString() ?? null,
    },
    idempotencyKey: input.idempotencyKey,
  });
  await notifyAdmins(
    tx,
    report.orderId,
    'Customer decided on unavailable stock',
    `${order.orderNumber}: ${input.decision.toLowerCase()}`,
    `stock-decision:${report.id}:${input.actor.id}`,
  );
  await notifyCustomer(
    tx,
    report.orderId,
    order.customerId,
    order.customerEmail,
    'Your order decision was recorded',
    `Your decision for order ${order.orderNumber} was recorded.`,
    `stock-decision-customer:${report.id}`,
  );
  return { report: updated, replayed: false };
}

export async function markSuborderReady(
  tx: Tx,
  input: { suborderId: string; actor: Actor; note?: string | null; idempotencyKey?: string | null },
) {
  const suborder = await tx.suborder.findUnique({
    where: { id: input.suborderId },
    include: { order: { select: { confirmationStatus: true } } },
  });
  if (!suborder) fail(404, 'NOT_FOUND', 'Suborder not found.');
  if (suborder.order.confirmationStatus !== 'CONFIRMED') {
    fail(409, 'ORDER_NOT_CONFIRMED', 'The customer must be confirmed before handover preparation.');
  }
  const updated = await transitionSuborder(tx, {
    suborderId: suborder.id,
    target: VendorFulfillmentStatus.READY_FOR_DISPATCH,
    actor: input.actor,
    reason: 'Vendor marked items ready for JTBazar collection',
    note: input.note,
    idempotencyKey: input.idempotencyKey,
    // The guard authorizes the *target* of the transition. Source status is
    // validated separately by SUBORDER_TRANSITIONS, so only the legitimate
    // vendor handover target belongs here.
    allowedVendorTargets: [VendorFulfillmentStatus.READY_FOR_DISPATCH],
  });
  await tx.vendorPickup.upsert({
    where: { orderId_sellerId: { orderId: suborder.orderId, sellerId: suborder.sellerId ?? '' } },
    create: {
      orderId: suborder.orderId,
      suborderId: suborder.id,
      sellerId: suborder.sellerId ?? '',
      status: VendorPickupStatus.READY_FOR_PICKUP,
      readyAt: new Date(),
      vendorNote: input.note ?? null,
    },
    update: {
      suborderId: suborder.id,
      status: VendorPickupStatus.READY_FOR_PICKUP,
      readyAt: new Date(),
      vendorNote: input.note ?? null,
    },
  });
  await recordEvent(tx, {
    orderId: suborder.orderId,
    suborderId: suborder.id,
    actor: input.actor,
    action: OrderEventAction.VENDOR_HANDOVER,
    previousStatus: suborder.fulfillmentStatus,
    newStatus: VendorFulfillmentStatus.READY_FOR_DISPATCH,
    reason: input.note ?? 'Ready for collection',
    idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}:handover` : undefined,
  });
  await notifyAdmins(
    tx,
    suborder.orderId,
    'Vendor handover ready',
    `Suborder ${suborder.suborderNumber} is ready for collection.`,
    `handover:${suborder.id}`,
  );
  return updated;
}

export async function markPickupCollected(
  tx: Tx,
  input: { pickupId: string; actor: Actor; note?: string | null; idempotencyKey?: string | null },
) {
  const pickup = await tx.vendorPickup.findUnique({ where: { id: input.pickupId } });
  if (!pickup) fail(404, 'NOT_FOUND', 'Pickup not found.');
  if (pickup.status === VendorPickupStatus.PICKED_UP) {
    return { pickup, replayed: true };
  }
  if (pickup.status !== VendorPickupStatus.READY_FOR_PICKUP) {
    fail(409, 'INVALID_STATUS', 'Only a vendor-ready pickup can be recorded as collected.');
  }
  const updated = await tx.vendorPickup.update({
    where: { id: pickup.id },
    data: { status: VendorPickupStatus.PICKED_UP, pickedUpAt: new Date(), vendorNote: input.note ?? pickup.vendorNote },
  });
  if (pickup.suborderId) {
    await transitionSuborder(tx, {
      suborderId: pickup.suborderId,
      target: VendorFulfillmentStatus.SHIPPED,
      actor: input.actor,
      reason: 'JTBazar recorded physical vendor collection',
      idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}:suborder` : undefined,
    });
  }
  await recordEvent(tx, {
    orderId: pickup.orderId,
    suborderId: pickup.suborderId,
    actor: input.actor,
    action: OrderEventAction.VENDOR_HANDOVER,
    previousStatus: VendorPickupStatus.READY_FOR_PICKUP,
    newStatus: VendorPickupStatus.PICKED_UP,
    reason: input.note ?? 'Recorded physical collection',
    idempotencyKey: input.idempotencyKey,
  });
  return { pickup: updated, replayed: false };
}

export async function consolidateOrder(
  tx: Tx,
  input: { orderId: string; actor: Actor; note?: string | null; idempotencyKey?: string | null },
) {
  if (input.idempotencyKey) {
    const existing = await tx.orderEvent.findUnique({
      where: { idempotencyKey: eventKey(input.orderId, input.idempotencyKey) },
    });
    if (existing) return { replayed: true };
  }
  const [order, batch, pickups] = await Promise.all([
    tx.order.findUnique({ where: { id: input.orderId } }),
    tx.deliveryBatchOrder.findFirst({ where: { orderId: input.orderId }, orderBy: { createdAt: 'desc' } }),
    tx.vendorPickup.findMany({ where: { orderId: input.orderId } }),
  ]);
  if (!order) fail(404, 'NOT_FOUND', 'Order not found.');
  if (!ORDER_TRANSITIONS[order.orderStatus].includes(OrderStatus.READY_FOR_DISPATCH)) {
    fail(409, 'INVALID_TRANSITION', `${order.orderStatus} cannot move to READY_FOR_DISPATCH.`, {
      current_status: order.orderStatus.toLowerCase(),
    });
  }
  if (!batch) fail(409, 'DELIVERY_BATCH_REQUIRED', 'Create a delivery batch before recording hub consolidation.');
  const uncollected = pickups.filter((pickup) => pickup.status !== VendorPickupStatus.PICKED_UP);
  if (uncollected.length) {
    fail(409, 'HANDOVER_INCOMPLETE', 'Every vendor parcel must be physically collected before consolidation.', {
      pending_pickups: uncollected.map((pickup) => pickup.id),
    });
  }
  const now = new Date();
  await tx.deliveryBatch.update({
    where: { id: batch.batchId },
    data: { consolidatedAt: now, consolidatedById: input.actor.id, consolidationNote: input.note ?? null },
  });
  await tx.vendorPickup.updateMany({
    where: { orderId: input.orderId },
    data: { consolidatedAt: now, consolidatedById: input.actor.id, consolidationNote: input.note ?? null },
  });
  await tx.order.update({ where: { id: input.orderId }, data: { orderStatus: OrderStatus.READY_FOR_DISPATCH } });
  await recordEvent(tx, {
    orderId: input.orderId,
    actor: input.actor,
    action: OrderEventAction.CONSOLIDATION,
    previousStatus: order.orderStatus,
    newStatus: OrderStatus.READY_FOR_DISPATCH,
    reason: input.note ?? 'Physical parcels consolidated at collection hub',
    metadata: { batch_id: batch.batchId, pickup_ids: pickups.map((pickup) => pickup.id) },
    idempotencyKey: input.idempotencyKey,
  });
  return { replayed: false, batchId: batch.batchId };
}

export type DriverMilestone = 'picked_up' | 'out_for_delivery' | 'delivered' | 'failed' | 'refused';

async function transitionSubordersTo(
  tx: Tx,
  orderId: string,
  target: VendorFulfillmentStatus,
  actor: Actor,
  reason: string,
  idempotencyKey?: string | null,
) {
  const suborders = await tx.suborder.findMany({
    where: { orderId },
    select: { id: true, fulfillmentStatus: true },
  });
  for (const suborder of suborders) {
    if (suborder.fulfillmentStatus === target) continue;
    if (suborder.fulfillmentStatus === VendorFulfillmentStatus.CANCELLED) continue;
    if (!SUBORDER_TRANSITIONS[suborder.fulfillmentStatus].includes(target)) {
      fail(409, 'INVALID_TRANSITION', `Suborder ${suborder.fulfillmentStatus} cannot move to ${target}.`, {
        suborder_id: suborder.id,
        current_status: suborder.fulfillmentStatus.toLowerCase(),
        allowed: SUBORDER_TRANSITIONS[suborder.fulfillmentStatus].map((status) => status.toLowerCase()),
      });
    }
    await transitionSuborder(tx, {
      suborderId: suborder.id,
      target,
      actor,
      reason,
      idempotencyKey: idempotencyKey ? `${idempotencyKey}:${suborder.id}` : undefined,
    });
  }
  return suborders.length;
}

export async function driverMilestone(
  tx: Tx,
  input: {
    orderId: string;
    driverId: string;
    milestone: DriverMilestone;
    reason?: string | null;
    failureReason?: DriverFailureReason | null;
    proofPath?: string | null;
    idempotencyKey?: string | null;
  },
) {
  await tx.$queryRaw`SELECT \`id\` FROM \`DriverAssignment\` WHERE \`orderId\` = ${input.orderId} FOR UPDATE`;
  if (input.idempotencyKey) {
    const existing = await tx.orderEvent.findUnique({
      where: { idempotencyKey: eventKey(input.orderId, input.idempotencyKey) },
    });
    if (existing) {
      const assignment = await tx.driverAssignment.findUniqueOrThrow({ where: { orderId: input.orderId } });
      return { replayed: true, order: await tx.order.findUniqueOrThrow({ where: { id: input.orderId } }), assignment };
    }
  }
  const assignment = await tx.driverAssignment.findUnique({ where: { orderId: input.orderId } });
  if (!assignment || assignment.driverUserId !== input.driverId) {
    fail(404, 'NOT_FOUND', 'No delivery assignment is owned by this driver for that order.');
  }
  const driverApplication = await tx.driverApplication.findUnique({
    where: { userId: input.driverId },
    select: { status: true },
  });
  if (!driverApplication || driverApplication.status !== 'APPROVED') {
    fail(403, 'DRIVER_NOT_APPROVED', 'An approved driver is required.');
  }
  const order = await tx.order.findUnique({ where: { id: input.orderId } });
  if (!order) fail(404, 'NOT_FOUND', 'Order not found.');
  if (order.orderStatus === OrderStatus.CANCELLED || order.orderStatus === OrderStatus.RETURNED) {
    fail(409, 'INVALID_STATUS', 'This order is no longer in customer delivery.');
  }
  if (input.milestone === 'out_for_delivery' && order.orderStatus === OrderStatus.OUT_FOR_DELIVERY) {
    fail(409, 'INVALID_STATUS', 'This delivery is already out for delivery.');
  }
  if (input.milestone === 'delivered' && order.orderStatus !== OrderStatus.OUT_FOR_DELIVERY) {
    fail(409, 'INVALID_STATUS', 'The order must be out for delivery before it can be marked delivered.');
  }

  const actor: Actor = { id: input.driverId, role: 'DRIVER' };
  const reason = input.reason?.trim() || `Driver recorded ${input.milestone.replace(/_/g, ' ')}`;
  let target: VendorFulfillmentStatus;
  let parentTarget: OrderStatus;
  let assignmentStatus: DriverAssignmentStatus;
  let eventType: DriverEventType | null = null;

  if (input.milestone === 'picked_up') {
    if (assignment.status !== DriverAssignmentStatus.ASSIGNED) {
      fail(409, 'INVALID_STATUS', 'This delivery has already been picked up or closed.');
    }
    target = VendorFulfillmentStatus.SHIPPED;
    parentTarget = OrderStatus.SHIPPED;
    assignmentStatus = DriverAssignmentStatus.PICKED_UP;
    eventType = DriverEventType.PICKED_UP;
  } else if (input.milestone === 'out_for_delivery') {
    if (assignment.status !== DriverAssignmentStatus.PICKED_UP) {
      fail(409, 'INVALID_STATUS', 'The assigned driver must pick up the parcel first.');
    }
    target = VendorFulfillmentStatus.OUT_FOR_DELIVERY;
    parentTarget = OrderStatus.OUT_FOR_DELIVERY;
    assignmentStatus = DriverAssignmentStatus.PICKED_UP;
    eventType = DriverEventType.OUT_FOR_DELIVERY;
  } else if (input.milestone === 'delivered') {
    if (assignment.status !== DriverAssignmentStatus.PICKED_UP) {
      fail(409, 'INVALID_STATUS', 'Only a picked-up delivery can be marked delivered.');
    }
    target = VendorFulfillmentStatus.DELIVERED;
    parentTarget = OrderStatus.DELIVERED;
    assignmentStatus = DriverAssignmentStatus.DELIVERED;
    eventType = DriverEventType.DELIVERED;
  } else {
    if (!input.failureReason) {
      fail(400, 'VALIDATION_ERROR', 'A failure reason is required.');
    }
    if (input.reason && input.reason.trim().length < 3) {
      fail(400, 'VALIDATION_ERROR', 'A delivery exception note must be at least 3 characters.');
    }
    const openStatuses: DriverAssignmentStatus[] = [DriverAssignmentStatus.ASSIGNED, DriverAssignmentStatus.PICKED_UP];
    if (!openStatuses.includes(assignment.status)) {
      fail(409, 'INVALID_STATUS', 'This delivery is already closed.');
    }
    const refused = input.milestone === 'refused' || input.failureReason === DriverFailureReason.CUSTOMER_REFUSED;
    target = refused ? VendorFulfillmentStatus.RETURNED : VendorFulfillmentStatus.FAILED;
    parentTarget = refused ? OrderStatus.RETURNED : OrderStatus.FAILED;
    assignmentStatus = refused ? DriverAssignmentStatus.CANCELLED : DriverAssignmentStatus.FAILED;
    eventType = DriverEventType.FAILED;
  }

  const suborderCount = await tx.suborder.count({ where: { orderId: input.orderId } });
  if (suborderCount) {
    await transitionSubordersTo(tx, input.orderId, target, actor, reason, input.idempotencyKey);
  } else {
    await transitionOrder(tx, {
      orderId: input.orderId,
      target: parentTarget,
      actor,
      reason,
      idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}:parent` : undefined,
    });
  }
  await deriveParentStatus(tx, input.orderId, actor, 'Derived after driver delivery milestone', input.idempotencyKey);

  const now = new Date();
  const updatedAssignment = await tx.driverAssignment.update({
    where: { id: assignment.id },
    data: {
      status: assignmentStatus,
      ...(input.milestone === 'picked_up' ? { pickedUpAt: now } : {}),
      ...(input.milestone === 'delivered' ? { deliveredAt: now } : {}),
      ...(input.milestone === 'delivered' && input.proofPath ? { deliveryProofPath: input.proofPath.slice(0, 512) } : {}),
      ...(eventType === DriverEventType.FAILED
        ? { failedReason: input.failureReason, failedNote: reason.slice(0, 1000) }
        : {}),
    },
  });
  if (eventType) {
    await tx.driverEvent.create({
      data: {
        assignmentId: assignment.id,
        orderId: input.orderId,
        driverUserId: input.driverId,
        eventType,
        details: {
          reason,
          ...(input.failureReason ? { failure_reason: input.failureReason } : {}),
          ...(input.proofPath ? { proof_path: input.proofPath } : {}),
        } as Prisma.InputJsonValue,
      },
    });
  }
  await recordEvent(tx, {
    orderId: input.orderId,
    actor,
    action: OrderEventAction.STATUS_TRANSITION,
    previousStatus: order.orderStatus,
    newStatus: parentTarget,
    reason,
    metadata: {
      scope: 'driver_delivery',
      milestone: input.milestone,
      assignment_status: assignmentStatus.toLowerCase(),
    },
    idempotencyKey: input.idempotencyKey,
  });
  await notifyAdmins(
    tx,
    input.orderId,
    'Driver delivery milestone recorded',
    `${order.orderNumber}: ${input.milestone.replace(/_/g, ' ')}`,
    `driver-milestone:${input.orderId}:${input.milestone}`,
  );
  if (input.milestone === 'delivered' || input.milestone === 'refused') {
    await notifyCustomer(
      tx,
      input.orderId,
      order.customerId,
      order.customerEmail,
      input.milestone === 'delivered' ? 'Your order was delivered' : 'Your delivery could not be completed',
      `${order.orderNumber}: ${input.milestone.replace(/_/g, ' ')}`,
      `driver-milestone-customer:${input.orderId}:${input.milestone}`,
    );
  }
  return {
    replayed: false,
    order: await tx.order.findUniqueOrThrow({ where: { id: input.orderId } }),
    assignment: updatedAssignment,
  };
}

export async function collectCod(
  tx: Tx,
  input: { orderId: string; actor: Actor; amount: number; idempotencyKey?: string | null },
) {
  await tx.$queryRaw`SELECT \`id\` FROM \`Order\` WHERE \`id\` = ${input.orderId} FOR UPDATE`;
  if (input.idempotencyKey) {
    const existing = await tx.orderEvent.findUnique({
      where: { idempotencyKey: eventKey(input.orderId, input.idempotencyKey) },
    });
    if (existing) return { replayed: true, payment: null };
  }
  const order = await tx.order.findUnique({ where: { id: input.orderId } });
  if (!order) fail(404, 'NOT_FOUND', 'Order not found.');
  const collectable: OrderStatus[] = [
    OrderStatus.PENDING,
    OrderStatus.PENDING_CONFIRMATION,
    OrderStatus.CONFIRMED,
    OrderStatus.PROCESSING,
    OrderStatus.READY_FOR_DISPATCH,
    OrderStatus.SHIPPED,
    OrderStatus.OUT_FOR_DELIVERY,
    OrderStatus.PARTIALLY_DELIVERED,
    OrderStatus.DELIVERED,
  ];
  if (!collectable.includes(order.orderStatus)) {
    fail(409, 'COD_NOT_COLLECTABLE', 'COD cannot be collected for a cancelled, failed or returned order.', {
      current_status: order.orderStatus.toLowerCase(),
    });
  }
  const amount = money(input.amount);
  if (amount.lessThanOrEqualTo(0)) fail(400, 'VALIDATION_ERROR', 'Collected amount must be positive.');
  const payment = await tx.paymentTransaction.findFirst({
    where: { orderId: order.id, provider: 'COD' },
    orderBy: { createdAt: 'asc' },
  });
  if (!payment) fail(409, 'COD_PAYMENT_MISSING', 'No COD record exists for this order.');
  const paymentMetadata = payment.safeMetadata;
  const expectedCodAmount = paymentMetadata
    && typeof paymentMetadata === 'object'
    && !Array.isArray(paymentMetadata)
    ? paymentMetadata.expected_cod_amount
    : undefined;
  const expected = money(expectedCodAmount ?? order.total);
  const already = money(payment.status === PaymentStatus.PENDING ? 0 : payment.amount);
  if (already.plus(amount).greaterThan(expected)) {
    fail(409, 'COD_OVERCOLLECTION', 'Collected COD cannot exceed the adjusted expected amount.', {
      expected: apiMoney(expected),
      already_collected: apiMoney(already),
      requested: apiMoney(amount),
    });
  }
  const collected = money(already.plus(amount));
  const status = collected.greaterThanOrEqualTo(expected) ? PaymentStatus.PAID : PaymentStatus.PARTIALLY_PAID;
  const updated = await tx.paymentTransaction.update({
    where: { id: payment.id },
    data: {
      amount: apiMoney(collected),
      status,
      safeMetadata: {
        expected_cod_amount: apiMoney(expected),
        collected_amount: apiMoney(collected),
        collected_by: input.actor.id,
        previous_status: payment.status,
        previous_amount: apiMoney(payment.amount),
      } as Prisma.InputJsonValue,
    },
  });
  // Driver cash reconciliation remains a distinct physical handover action.
  // Recording admin COD collection must not fabricate driver receipt fields.
  await tx.order.update({ where: { id: order.id }, data: { paymentStatus: status } });
  await recordEvent(tx, {
    orderId: order.id,
    actor: input.actor,
    action: OrderEventAction.COD_COLLECTION,
    previousStatus: payment.status,
    newStatus: status,
    reason: 'COD collected during authorized delivery workflow',
    metadata: { expected: apiMoney(expected), collected: apiMoney(collected), payment_id: payment.id },
    idempotencyKey: input.idempotencyKey,
  });
  return { replayed: false, payment: updated };
}

export async function closeStockReport(
  tx: Tx,
  input: { reportId: string; actor: Actor; reason: string; idempotencyKey?: string | null },
) {
  const report = await tx.stockUnavailableReport.findUnique({ where: { id: input.reportId } });
  if (!report) fail(404, 'NOT_FOUND', 'Out-of-stock report not found.');
  if (report.status === StockReportStatus.COMPLETED || report.status === StockReportStatus.CANCELLED) {
    return { report, replayed: true };
  }
  if (!input.reason || input.reason.trim().length < 3) {
    fail(400, 'VALIDATION_ERROR', 'A closing reason is required.');
  }
  const updated = await tx.stockUnavailableReport.update({
    where: { id: report.id },
    data: {
      status: StockReportStatus.COMPLETED,
      decisionNote: input.reason.slice(0, 1000),
      decidedAt: new Date(),
    },
  });
  await recordEvent(tx, {
    orderId: report.orderId,
    suborderId: report.suborderId,
    orderItemId: report.orderItemId,
    actor: input.actor,
    action: OrderEventAction.STOCK_REPORT,
    previousStatus: report.status,
    newStatus: updated.status,
    reason: input.reason,
    metadata: { admin_closed: true, customer_decision: report.customerDecision },
    idempotencyKey: input.idempotencyKey,
  });
  return { report: updated, replayed: false };
}

/** Food-specific capabilities are derived from existing product metadata. */
export function isFoodSuborder(items: Array<{ foodUnitPrice?: unknown; isDailyItem?: boolean; isFoodCategory?: boolean }>): boolean {
  return items.some((item) =>
    item.isFoodCategory === true ||
    item.isDailyItem === true ||
    (item.foodUnitPrice !== null && item.foodUnitPrice !== undefined),
  );
}
