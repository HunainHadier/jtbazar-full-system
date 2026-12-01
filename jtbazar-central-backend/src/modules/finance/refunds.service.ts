import { createHash } from 'node:crypto';
import {
  AuditAction,
  CaseStatus,
  DeliveryStatus,
  NotificationAudience,
  PaymentStatus,
  Prisma,
  RefundMethod,
  RefundStatus,
} from '@prisma/client';
import { ApiError } from '../../middleware/errorHandler';
import { apiMoney, decimal, money, sumMoney, type Money } from '../checkout/money';
import { enqueueRealtimeEvent } from '../realtime/events';

/**
 * Refund business rules shared by the admin API and finance reporting.
 *
 * Money stays in Prisma.Decimal until the API boundary. A refund is always a
 * recorded/manual refund: this module never claims that a bank, wallet or card
 * provider was contacted. Pending and completed records reserve the customer's
 * refundable balance; failed/cancelled records do not.
 */

type FinanceClient = any;

export const ACTIVE_REFUND_STATUSES: RefundStatus[] = [RefundStatus.PENDING, RefundStatus.COMPLETED];

type RefundLike = { amount: unknown; status: string };

export function fingerprint(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value ?? null)).digest('hex');
}

export function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === 'P2002';
}

export function activeRefundTotal(refunds: readonly RefundLike[]): Money {
  return sumMoney(refunds
    .filter((refund) => ACTIVE_REFUND_STATUSES.includes(refund.status as RefundStatus))
    .map((refund) => money(refund.amount)));
}

export function refundableBalance(customerLineTotal: unknown, refunds: readonly RefundLike[]): Money {
  const paid = money(customerLineTotal);
  const balance = money(paid.minus(activeRefundTotal(refunds)));
  return balance.isNegative() ? new Prisma.Decimal(0) : balance;
}

/** Serialize conflicting financial writes on the same row in MySQL. */
export async function lockRows(client: FinanceClient, table: 'Case' | 'OrderItem' | 'SellerProfile' | 'Order', ids: string[]): Promise<void> {
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length || typeof client.$queryRaw !== 'function') return;
  await client.$queryRaw(Prisma.sql`SELECT id FROM ${Prisma.raw(table)} WHERE id IN (${Prisma.join(unique)}) FOR UPDATE`);
}

function assertSameFingerprint(existing: { id?: string; idempotencyFingerprint?: string | null }, expected: string): void {
  if (existing.idempotencyFingerprint && existing.idempotencyFingerprint !== expected) {
    throw new ApiError(409, 'IDEMPOTENCY_FINGERPRINT_MISMATCH', 'This idempotency key was already used for different refund details.', {
      refund_id: existing.id,
    });
  }
}

export async function createCaseRefund(client: FinanceClient, input: {
  caseId: string;
  amount: unknown;
  method: RefundMethod;
  reference: string | null;
  note: string;
  actorId: string;
  idempotencyKey: string;
  idempotencyFingerprint: string;
}): Promise<{ refund: any; replayed: boolean }> {
  const existing = await client.refundRecord.findFirst({ where: { idempotencyKey: input.idempotencyKey } });
  if (existing) {
    assertSameFingerprint(existing, input.idempotencyFingerprint);
    return { refund: existing, replayed: true };
  }

  // Lock the case and the item before reading the refundable balance so two
  // concurrent admins cannot each spend the same refundable amount.
  const locked = await client.case.findUnique({
    where: { id: input.caseId },
    select: { orderItemId: true },
  });
  await lockRows(client, 'Case', [input.caseId]);
  if (locked?.orderItemId) await lockRows(client, 'OrderItem', [locked.orderItemId]);

  const recordCase = await client.case.findUnique({
    where: { id: input.caseId },
    include: {
      order: { select: { id: true, paymentStatus: true, orderStatus: true } },
      orderItem: { select: { id: true, orderId: true, sellerId: true, lineTotal: true, deliveryStatus: true, quantity: true, cancelledQuantity: true } },
      buyer: { select: { id: true } },
      refunds: { select: { id: true, amount: true, status: true } },
    },
  });
  if (!recordCase) throw new ApiError(404, 'NOT_FOUND', 'Case not found.');
  if (![CaseStatus.APPROVED, CaseStatus.RESOLVED].includes(recordCase.status)) {
    throw new ApiError(400, 'INVALID_CASE', 'Only an approved or resolved case can be refunded.');
  }
  const item = recordCase.orderItem;
  if (!item) throw new ApiError(400, 'INVALID_CASE', 'This case does not reference an order item.');
  if (item.orderId !== recordCase.orderId || !recordCase.order) {
    throw new ApiError(400, 'INVALID_CASE', 'The case item does not belong to the case order.');
  }
  if (item.deliveryStatus !== DeliveryStatus.DELIVERED) {
    throw new ApiError(400, 'INVALID_CASE', 'Only a delivered order item can be refunded.');
  }
  if (recordCase.order.paymentStatus !== PaymentStatus.PAID) {
    throw new ApiError(400, 'INVALID_PAYMENT_STATE', 'Only an order with a confirmed paid payment status can be refunded.');
  }
  if (recordCase.sellerId && item.sellerId && recordCase.sellerId !== item.sellerId) {
    throw new ApiError(400, 'INVALID_CASE', 'The case vendor does not own the order item.');
  }

  const amount = money(input.amount);
  const balance = refundableBalance(item.lineTotal, recordCase.refunds);
  if (amount.lessThanOrEqualTo(0)) throw new ApiError(400, 'VALIDATION_ERROR', 'The refund amount must be greater than zero.');
  if (amount.greaterThan(balance)) {
    throw new ApiError(400, 'REFUND_EXCEEDS_ELIGIBLE_AMOUNT', 'The refund amount exceeds the remaining eligible item value.', {
      eligible_amount: apiMoney(balance),
      requested_amount: apiMoney(amount),
    });
  }
  // The legacy refund adapter also enforced an order-level cap. Validate it
  // here so line-level refunds cannot collectively exceed the paid order value.
  const orderItems = await client.orderItem.findMany({
    where: { orderId: recordCase.orderId },
    select: { id: true, lineTotal: true, refunds: { select: { amount: true, status: true } } },
  });
  if (orderItems.length) {
    const orderBalance = sumMoney(orderItems.map((row: any) => refundableBalance(row.lineTotal, row.refunds ?? [])));
    if (amount.greaterThan(orderBalance)) {
      throw new ApiError(400, 'REFUND_EXCEEDS_ELIGIBLE_AMOUNT', 'The refund amount exceeds the remaining eligible order value.', {
        eligible_amount: apiMoney(orderBalance),
        requested_amount: apiMoney(amount),
      });
    }
  }

  try {
    const refund = await client.refundRecord.create({ data: {
      caseId: input.caseId,
      orderId: recordCase.orderId,
      orderItemId: item.id,
      buyerId: recordCase.buyer.id,
      amount,
      method: input.method,
      status: RefundStatus.PENDING,
      reference: input.reference,
      adminNote: input.note,
      createdById: input.actorId,
      idempotencyKey: input.idempotencyKey,
      idempotencyFingerprint: input.idempotencyFingerprint,
    } });
    await client.auditLog.create({ data: {
      actorId: input.actorId,
      action: AuditAction.REFUND,
      entity: 'RefundRecord',
      entityId: refund.id,
      details: {
        event: 'created',
        amount: apiMoney(amount),
        case_id: input.caseId,
        order_id: recordCase.orderId,
        order_item_id: item.id,
        case_item_line_total: apiMoney(item.lineTotal),
        remaining_eligible_amount: apiMoney(money(balance.minus(amount))),
        method: input.method.toLowerCase(),
      },
    } });
    await enqueueRealtimeEvent(client, {
      name: 'order.refund.updated',
      dedupeKey: `realtime:refund:${refund.id}:created`,
      audience: NotificationAudience.CUSTOMER,
      userId: recordCase.buyer.id,
      orderId: recordCase.orderId,
      payload: { refund_id: refund.id, order_id: recordCase.orderId, status: 'pending', amount: apiMoney(amount) },
    });
    await enqueueRealtimeEvent(client, {
      name: 'admin.refund.updated',
      dedupeKey: `realtime:admin.refund:${refund.id}:created`,
      audience: NotificationAudience.ADMIN,
      orderId: recordCase.orderId,
      payload: { refund_id: refund.id, order_id: recordCase.orderId, status: 'pending', amount: apiMoney(amount) },
    });
    return { refund, replayed: false };
  } catch (error) {
    if (isUniqueViolation(error)) {
      const replay = await client.refundRecord.findFirst({ where: { idempotencyKey: input.idempotencyKey } });
      if (replay) {
        assertSameFingerprint(replay, input.idempotencyFingerprint);
        return { refund: replay, replayed: true };
      }
    }
    throw error;
  }
}

export async function updateRefundStatus(client: FinanceClient, input: {
  refundId: string;
  status: RefundStatus;
  reference?: string | null;
  note?: string | null;
  actorId: string;
}): Promise<any> {
  const existing = await client.refundRecord.findUnique({ where: { id: input.refundId } });
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Refund record not found.');
  if (existing.status !== RefundStatus.PENDING) {
    throw new ApiError(409, 'REFUND_ALREADY_RESOLVED', 'Only a pending refund record can be updated.');
  }
  const completed = input.status === RefundStatus.COMPLETED;
  let orderPaymentStatus: string | null = null;
  if (completed && existing.orderId) {
    // A full refund changes the order's payment status. The central schema has
    // no PARTIALLY_REFUNDED state, so partial refunds remain visible only in the
    // refund ledger and in the recalculated vendor payable balance.
    await lockRows(client, 'Order', [existing.orderId]);
    const order = await client.order.findUnique({
      where: { id: existing.orderId },
      select: { total: true, paymentStatus: true, items: { select: { id: true, lineTotal: true, refunds: { select: { amount: true, status: true } } } } },
    });
    if (order) {
      const allItemsFullyRefunded = Array.isArray(order.items) && order.items.length > 0 && order.items.every((item: any) => {
        const refunded = sumMoney((item.refunds ?? [])
          .filter((refund: any) => String(refund.status) === RefundStatus.COMPLETED && refund.id !== existing.id)
          .map((refund: any) => money(refund.amount)));
        const completingAmount = money(existing.orderItemId === item.id ? existing.amount : 0);
        return refunded.plus(completingAmount).greaterThanOrEqualTo(money(item.lineTotal));
      });
      if (allItemsFullyRefunded) {
        await client.order.update({
          where: { id: existing.orderId },
          data: { paymentStatus: PaymentStatus.REFUNDED },
        });
        orderPaymentStatus = PaymentStatus.REFUNDED.toLowerCase();
      }
    }
  }
  const refund = await client.refundRecord.update({ where: { id: input.refundId }, data: {
    status: input.status,
    ...(input.reference !== undefined ? { reference: input.reference } : {}),
    ...(input.note !== undefined && input.note !== null ? { adminNote: input.note } : {}),
    completedById: completed ? input.actorId : null,
    completedAt: completed ? new Date() : null,
  } });
  await client.auditLog.create({ data: {
    actorId: input.actorId,
    action: AuditAction.REFUND,
    entity: 'RefundStatus',
    entityId: input.refundId,
    details: {
      event: 'status_changed',
      from: existing.status.toLowerCase(),
      to: input.status.toLowerCase(),
      amount: apiMoney(existing.amount),
      reference: input.reference ?? existing.reference ?? null,
      note: input.note ?? null,
      order_payment_status: orderPaymentStatus,
      recorded_manually: true,
    },
  } });
  await enqueueRealtimeEvent(client, {
    name: 'order.refund.updated',
    dedupeKey: `realtime:refund:${refund.id}:status:${input.status}`,
    audience: NotificationAudience.CUSTOMER,
    userId: existing.buyerId,
    orderId: existing.orderId,
    payload: { refund_id: refund.id, order_id: existing.orderId, status: input.status.toLowerCase(), recorded_manually: true },
  });
  await enqueueRealtimeEvent(client, {
    name: 'admin.refund.updated',
    dedupeKey: `realtime:admin.refund:${refund.id}:status:${input.status}`,
    audience: NotificationAudience.ADMIN,
    orderId: existing.orderId,
    payload: { refund_id: refund.id, order_id: existing.orderId, status: input.status.toLowerCase(), recorded_manually: true },
  });
  return refund;
}

export async function setRefundMethod(client: FinanceClient, input: {
  refundId: string;
  method: RefundMethod;
  reference: string | null;
  actorId: string;
}): Promise<any> {
  const existing = await client.refundRecord.findUnique({ where: { id: input.refundId } });
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Refund record not found.');
  if (existing.status !== RefundStatus.PENDING) {
    throw new ApiError(409, 'REFUND_ALREADY_RESOLVED', 'Only a pending refund record can be edited.');
  }
  const refund = await client.refundRecord.update({ where: { id: input.refundId }, data: {
    method: input.method,
    reference: input.reference,
  } });
  await client.auditLog.create({ data: {
    actorId: input.actorId,
    action: AuditAction.REFUND,
    entity: 'RefundMethod',
    entityId: input.refundId,
    details: { event: 'method_changed', from: existing.method.toLowerCase(), to: input.method.toLowerCase(), reference: input.reference },
  } });
  return refund;
}

/** Refund-eligible delivered items with their authoritative remaining balance. */
export async function listRefundEligibleItems(client: FinanceClient, input: {
  search?: string;
  status?: string;
  page: number;
  pageSize: number;
}): Promise<{ page: number; page_size: number; count: number; items: any[] }> {
  const where: Prisma.OrderItemWhereInput = {
    deliveryStatus: DeliveryStatus.DELIVERED,
    order: { paymentStatus: PaymentStatus.PAID },
    ...(input.search ? { OR: [
      { productNameSnapshot: { contains: input.search } },
      { order: { orderNumber: { contains: input.search } } },
    ] } : {}),
  };
  const rows = await client.orderItem.findMany({
    where,
    include: {
      order: { select: { orderNumber: true, customerName: true, customerPhone: true, paymentStatus: true } },
      suborder: { select: { id: true, suborderNumber: true, ownerType: true } },
      seller: { select: { shopName: true } },
      cases: {
        where: input.status && input.status !== 'all' ? { status: input.status as CaseStatus } : { status: { in: [CaseStatus.APPROVED, CaseStatus.RESOLVED] } },
        select: { id: true, status: true, caseKind: true, reason: true, decidedAt: true },
        orderBy: { createdAt: 'desc' },
      },
      refunds: { select: { id: true, amount: true, status: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
  const items = rows.map((item: any) => {
    const balance = refundableBalance(item.lineTotal, item.refunds ?? []);
    return {
      order_item_id: item.id,
      order_id: item.orderId,
      suborder_id: item.suborderId,
      suborder_number: item.suborder?.suborderNumber ?? null,
      owner_type: item.suborder?.ownerType ?? null,
      order_number: item.order?.orderNumber ?? item.orderId,
      customer_name: item.order?.customerName ?? null,
      customer_phone: item.order?.customerPhone ?? null,
      product_name: item.productNameSnapshot,
      seller_id: item.sellerId,
      seller_name: item.seller?.shopName ?? null,
      quantity: item.quantity,
      cancelled_quantity: item.cancelledQuantity,
      customer_line_total: apiMoney(item.lineTotal),
      recorded_refund_amount: apiMoney(activeRefundTotal(item.refunds ?? [])),
      refundable_amount: apiMoney(balance),
      cases: (item.cases ?? []).map((recordCase: any) => ({ ...recordCase, status: String(recordCase.status).toLowerCase() })),
    };
  }).filter((item: any) => item.refundable_amount > 0);
  const start = input.page * input.pageSize;
  return { page: input.page, page_size: input.pageSize, count: items.length, items: items.slice(start, start + input.pageSize) };
}

export function refundStatus(refund: { status: string }): string {
  return String(refund.status).toLowerCase();
}

export function refundMethod(refund: { method: string }): string {
  return String(refund.method).toLowerCase();
}

export { decimal, money, apiMoney };
