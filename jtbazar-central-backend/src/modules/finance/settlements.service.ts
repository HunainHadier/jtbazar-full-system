import {
  AuditAction,
  DeliveryStatus,
  NotificationAudience,
  PaymentStatus,
  Prisma,
  SellerStatus,
  SettlementMethod,
} from '@prisma/client';
import { ApiError } from '../../middleware/errorHandler';
import { apiMoney, decimal, money, sumMoney, type Money } from '../checkout/money';
import { activeRefundTotal, fingerprint as calculateFingerprint, isUniqueViolation, lockRows } from './refunds.service';
import { enqueueRealtimeEvent } from '../realtime/events';

/**
 * Vendor settlement calculations. All money is derived from order-time
 * snapshots and recorded refunds inside a database transaction; client-supplied
 * totals are never accepted.
 *
 * Commission rule inherited from checkout: the vendor base price is the
 * payable gross and commissionPercentSnapshot / commissionAmountSnapshot is a
 * deduction from that gross. Refunds reduce the payable amount in the same
 * proportion as the refunded share of the customer's line total, so a full
 * refund removes the full payable amount and a partial refund only adjusts the
 * affected item.
 */

type FinanceClient = any;

export type ItemAmounts = {
  gross: Money;
  commission: Money;
  refundAdjustment: Money;
  payout: Money;
  payableQuantity: number;
};

export function fingerprint(value: unknown): string {
  return calculateFingerprint(value);
}

function zero(): Money {
  return new Prisma.Decimal(0);
}

function clampPayout(value: Money): Money {
  return value.isNegative() ? zero() : money(value);
}

export function itemAmounts(item: {
  quantity: number;
  cancelledQuantity?: number | null;
  lineTotal: unknown;
  grossLineTotal?: unknown;
  vendorBasePriceSnapshot?: unknown;
  commissionPercentSnapshot?: unknown;
  commissionAmountSnapshot?: unknown;
}, refunds: readonly { amount: unknown; status: string }[]): ItemAmounts {
  const quantity = Math.max(0, Number(item.quantity) || 0);
  const payableQuantity = Math.min(quantity, Math.max(0, quantity - Number(item.cancelledQuantity ?? 0)));
  if (!payableQuantity) return { gross: zero(), commission: zero(), refundAdjustment: zero(), payout: zero(), payableQuantity: 0 };

  const unitBase = money(item.vendorBasePriceSnapshot ?? item.grossLineTotal ?? item.lineTotal);
  const gross = money(unitBase.mul(payableQuantity));
  if (item.commissionAmountSnapshot == null && item.commissionPercentSnapshot == null) {
    throw new ApiError(
      409,
      'COMMISSION_SNAPSHOT_MISSING',
      'A vendor order item is missing commission snapshots and cannot be settled until reconciled.',
    );
  }
  const rate = decimal(item.commissionPercentSnapshot ?? 0);
  const ratio = new Prisma.Decimal(payableQuantity).div(quantity);
  const commission = item.commissionAmountSnapshot != null
    ? money(decimal(item.commissionAmountSnapshot).mul(ratio))
    : money(gross.mul(rate).div(100));
  const beforeRefund = clampPayout(gross.minus(commission));
  const customerLineTotal = money(item.lineTotal);
  const refunded = activeRefundTotal(refunds);
  let refundAdjustment = zero();
  if (customerLineTotal.greaterThan(0) && refunded.greaterThan(0)) {
    const share = refunded.div(customerLineTotal);
    const cappedShare = share.greaterThan(1) ? new Prisma.Decimal(1) : share;
    refundAdjustment = money(beforeRefund.mul(cappedShare));
  }
  return {
    gross,
    commission: commission.isNegative() ? zero() : commission,
    refundAdjustment,
    payout: clampPayout(beforeRefund.minus(refundAdjustment)),
    payableQuantity,
  };
}

export async function vendorBalances(client: FinanceClient): Promise<any[]> {
  const sellers = await client.sellerProfile.findMany({
    where: { status: SellerStatus.APPROVED },
    select: { id: true, shopName: true },
  });
  const items = await client.orderItem.findMany({
    where: {
      sellerId: { in: sellers.map((seller: any) => seller.id) },
      deliveryStatus: DeliveryStatus.DELIVERED,
      order: { paymentStatus: PaymentStatus.PAID },
    },
    select: {
      sellerId: true,
      quantity: true,
      cancelledQuantity: true,
      lineTotal: true,
      grossLineTotal: true,
      vendorBasePriceSnapshot: true,
      commissionPercentSnapshot: true,
      commissionAmountSnapshot: true,
      refunds: { select: { amount: true, status: true } },
      settlements: { select: { payoutAmount: true } },
    },
  });

  const totals = new Map<string, {
    gross: Money;
    commission: Money;
    refundAdjustment: Money;
    payout: Money;
    settled: Money;
    outstanding: Money;
    eligibleItems: number;
  }>();
  const empty = () => ({
    gross: zero(), commission: zero(), refundAdjustment: zero(), payout: zero(),
    settled: zero(), outstanding: zero(), eligibleItems: 0,
  });
  for (const item of items) {
    if (!item.sellerId) continue; // PLATFORM-owned items are never vendor payable.
    const amounts = itemAmounts(item, item.refunds ?? []);
    const entry = totals.get(item.sellerId) ?? empty();
    const settled = sumMoney((item.settlements ?? []).map((row: any) => money(row.payoutAmount)));
    const outstanding = clampPayout(amounts.payout.minus(settled));
    entry.gross = entry.gross.plus(amounts.gross);
    entry.commission = entry.commission.plus(amounts.commission);
    entry.refundAdjustment = entry.refundAdjustment.plus(amounts.refundAdjustment);
    entry.payout = entry.payout.plus(amounts.payout);
    entry.settled = entry.settled.plus(settled);
    entry.outstanding = entry.outstanding.plus(outstanding);
    if (outstanding.greaterThan(0)) entry.eligibleItems += 1;
    totals.set(item.sellerId, entry);
  }

  return sellers.map((seller: any) => {
    const entry = totals.get(seller.id) ?? empty();
    return {
      seller_id: seller.id,
      shop_name: seller.shopName,
      eligible_items: entry.eligibleItems,
      gross_sales: apiMoney(entry.gross),
      commission_amount: apiMoney(entry.commission),
      refund_adjustment: apiMoney(entry.refundAdjustment),
      eligible_amount: apiMoney(entry.outstanding),
      net_payable: apiMoney(entry.outstanding),
      paid_amount: apiMoney(entry.settled),
      previously_settled: apiMoney(entry.settled),
    };
  });
}

export async function settlementCandidates(client: FinanceClient, input: {
  sellerId?: string;
  search?: string;
  page: number;
  pageSize: number;
}): Promise<{ page: number; page_size: number; count: number; items: any[] }> {
  const where: Prisma.OrderItemWhereInput = {
    ...(input.sellerId ? { sellerId: input.sellerId } : { sellerId: { not: null } }),
    deliveryStatus: DeliveryStatus.DELIVERED,
    order: { paymentStatus: PaymentStatus.PAID },
    settlements: { none: {} },
    ...(input.search ? { productNameSnapshot: { contains: input.search } } : {}),
  };
  const rows = await client.orderItem.findMany({
    where,
    include: {
      order: { select: { orderNumber: true, createdAt: true, deliveredAt: true } },
      seller: { select: { shopName: true } },
      refunds: { select: { amount: true, status: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
  const items = rows.map((item: any) => {
    const amounts = itemAmounts(item, item.refunds ?? []);
    return {
      order_item_id: item.id,
      order_id: item.orderId,
      suborder_id: item.suborderId,
      order_number: item.order?.orderNumber ?? item.orderId,
      product_name: item.productNameSnapshot,
      seller_id: item.sellerId,
      seller_name: item.seller?.shopName ?? null,
      quantity: amounts.payableQuantity,
      gross_amount: apiMoney(amounts.gross),
      commission_amount: apiMoney(amounts.commission),
      refund_adjustment: apiMoney(amounts.refundAdjustment),
      net_payable: apiMoney(amounts.payout),
      payout_amount: apiMoney(amounts.payout),
      delivered_at: item.order?.deliveredAt?.toISOString?.() ?? null,
    };
  }).filter((item: any) => item.payout_amount > 0);
  const start = input.page * input.pageSize;
  return { page: input.page, page_size: input.pageSize, count: items.length, items: items.slice(start, start + input.pageSize) };
}

export async function createVendorSettlement(client: FinanceClient, input: {
  sellerId: string;
  itemIds: string[];
  method: SettlementMethod;
  reference: string | null;
  note: string;
  actorId: string;
  idempotencyKey: string;
  idempotencyFingerprint: string;
}): Promise<{ batch: any; replayed: boolean }> {
  const existing = await client.settlementBatch.findFirst({ where: { idempotencyKey: input.idempotencyKey } });
  if (existing) {
    if (existing.idempotencyFingerprint && existing.idempotencyFingerprint !== input.idempotencyFingerprint) {
      throw new ApiError(409, 'IDEMPOTENCY_FINGERPRINT_MISMATCH', 'This idempotency key was already used for different settlement details.', {
        settlement_id: existing.id,
      });
    }
    return { batch: existing, replayed: true };
  }
  if (new Set(input.itemIds).size !== input.itemIds.length) {
    throw new ApiError(400, 'INVALID_ITEMS', 'An order item can only be settled once.');
  }

  const seller = await client.sellerProfile.findUnique({ where: { id: input.sellerId }, select: { id: true, status: true } });
  if (!seller || seller.status !== SellerStatus.APPROVED) {
    throw new ApiError(400, 'INVALID_SELLER', 'Settlements can only be recorded for an approved vendor.');
  }
  await lockRows(client, 'SellerProfile', [input.sellerId]);
  await lockRows(client, 'OrderItem', input.itemIds);

  const items = await client.orderItem.findMany({
    where: {
      id: { in: input.itemIds },
      sellerId: input.sellerId,
      deliveryStatus: DeliveryStatus.DELIVERED,
      order: { paymentStatus: PaymentStatus.PAID },
      settlements: { none: {} },
    },
    include: { refunds: { select: { amount: true, status: true } } },
  });
  if (items.length !== input.itemIds.length) {
    throw new ApiError(400, 'INVALID_ITEMS', 'Every settlement item must be an unpaid, paid and delivered item owned by this vendor.');
  }

  const amounts = items.map((item: any) => ({ item, amounts: itemAmounts(item, item.refunds ?? []) }));
  const unpaid = amounts.find((row: { amounts: ItemAmounts }) => !row.amounts.payout.greaterThan(0));
  if (unpaid) {
    throw new ApiError(400, 'NO_PAYABLE_AMOUNT', 'One of the selected items has no remaining vendor payable amount after refunds.');
  }
  const payoutTotal = money(sumMoney(amounts.map((row: { amounts: ItemAmounts }) => row.amounts.payout)));

  try {
    const batch = await client.settlementBatch.create({ data: {
      sellerId: input.sellerId,
      amount: payoutTotal,
      method: input.method,
      reference: input.reference,
      adminNote: input.note,
      status: 'PAID',
      createdById: input.actorId,
      idempotencyKey: input.idempotencyKey,
      idempotencyFingerprint: input.idempotencyFingerprint,
      paidAt: new Date(),
    } });
    await client.settlementItem.createMany({ data: amounts.map(({ item, amounts: value }: { item: any; amounts: ItemAmounts }) => ({
      batchId: batch.id,
      sellerId: input.sellerId,
      orderItemId: item.id,
      orderId: item.orderId,
      productNameSnapshot: item.productNameSnapshot,
      quantity: value.payableQuantity,
      grossAmount: value.gross,
      commissionAmount: value.commission,
      payoutAmount: value.payout,
    })) });
    await client.auditLog.create({ data: {
      actorId: input.actorId,
      action: AuditAction.SETTLEMENT,
      entity: 'SettlementBatch',
      entityId: batch.id,
      details: {
        event: 'created',
        seller_id: input.sellerId,
        amount: apiMoney(payoutTotal),
        gross_eligible_amount: apiMoney(sumMoney(amounts.map((row: { amounts: ItemAmounts }) => row.amounts.gross))),
        commission_amount: apiMoney(sumMoney(amounts.map((row: { amounts: ItemAmounts }) => row.amounts.commission))),
        refund_adjustment: apiMoney(sumMoney(amounts.map((row: { amounts: ItemAmounts }) => row.amounts.refundAdjustment))),
        item_count: items.length,
        method: input.method.toLowerCase(),
        reference: input.reference,
        recorded_manually: true,
      },
    } });
    await enqueueRealtimeEvent(client, {
      name: 'admin.settlement.updated',
      dedupeKey: `realtime:admin.settlement:${batch.id}:created`,
      audience: NotificationAudience.ADMIN,
      sellerId: input.sellerId,
      payload: { settlement_id: batch.id, seller_id: input.sellerId, amount: apiMoney(payoutTotal), status: 'paid', recorded_manually: true },
    });
    return { batch, replayed: false };
  } catch (error) {
    if (isUniqueViolation(error)) {
      const replay = await client.settlementBatch.findFirst({ where: { idempotencyKey: input.idempotencyKey } });
      if (replay) {
        if (replay.idempotencyFingerprint && replay.idempotencyFingerprint !== input.idempotencyFingerprint) {
          throw new ApiError(409, 'IDEMPOTENCY_FINGERPRINT_MISMATCH', 'This idempotency key was already used for different settlement details.');
        }
        return { batch: replay, replayed: true };
      }
      throw new ApiError(409, 'DUPLICATE_SETTLEMENT', 'One of the selected order items was settled by another request.');
    }
    throw error;
  }
}

export async function settlementDetail(client: FinanceClient, id: string): Promise<any> {
  const batch = await client.settlementBatch.findUnique({
    where: { id },
    include: {
      seller: { select: { shopName: true } },
      createdBy: { select: { fullName: true, email: true } },
      items: { include: { order: { select: { orderNumber: true } } } },
    },
  });
  if (!batch) throw new ApiError(404, 'NOT_FOUND', 'Settlement not found.');
  return batch;
}

export async function financialHistory(client: FinanceClient, entity: string, entityId: string): Promise<any[]> {
  return client.auditLog.findMany({
    where: { entity, entityId },
    include: { actor: { select: { fullName: true, email: true } } },
    orderBy: { createdAt: 'asc' },
  });
}

export async function refundDetail(client: FinanceClient, id: string): Promise<any> {
  const refund = await client.refundRecord.findUnique({
    where: { id },
    include: {
      case: { select: { id: true, caseKind: true, status: true, reason: true } },
      order: { select: { id: true, orderNumber: true, customerName: true, customerPhone: true, paymentStatus: true } },
      orderItem: { select: { id: true, productNameSnapshot: true, quantity: true, lineTotal: true, deliveryStatus: true, suborderId: true } },
      buyer: { select: { fullName: true, email: true, phone: true } },
      createdBy: { select: { fullName: true, email: true } },
      completedBy: { select: { fullName: true, email: true } },
    },
  });
  if (!refund) throw new ApiError(404, 'NOT_FOUND', 'Refund record not found.');
  return refund;
}
