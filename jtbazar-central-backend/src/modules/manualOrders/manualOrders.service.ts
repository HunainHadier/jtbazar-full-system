import { createHash, randomUUID } from 'node:crypto';
import {
  ConfirmationStatus,
  ManualConsentStatus,
  ManualOrderChannel,
  ManualOrderDraftStatus,
  NotificationAudience,
  NotificationKind,
  OrderEventAction,
  OrderSource,
  OrderStatus,
  OutboxChannel,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  Role,
  VendorFulfillmentStatus,
  FulfillmentAcceptanceStatus,
} from '@prisma/client';
import { ApiError } from '../../middleware/errorHandler';
import { planSuborders, priceLines, reserveStock, type CheckoutExpectedLine, type PricedLine } from '../checkout/checkout.service';
import { resolveDeliveryPricing } from '../checkout/deliveryQuote';
import { apiMoney, money, sumMoney } from '../checkout/money';
import { notifyAdmins, recordEvent, type Actor } from '../orderManagement/orderManagement.service';

type Tx = Prisma.TransactionClient;

export interface ManualOrderLineInput {
  product_id: string;
  variant_id?: string | null;
  quantity: number;
}

export interface ManualOrderInput {
  draft_id?: string | null;
  channel: ManualOrderChannel;
  channel_note?: string | null;
  customer_id?: string | null;
  customer_name: string;
  customer_phone: string;
  customer_email?: string | null;
  shipping_address: Prisma.InputJsonValue;
  customer_note?: string | null;
  items: ManualOrderLineInput[];
  expected_lines?: CheckoutExpectedLine[] | null;
  delivery_lat?: number | null;
  delivery_lng?: number | null;
  delivery_location_name?: string | null;
  phone_verified?: boolean;
  phone_verification_evidence?: string | null;
  consent_status?: ManualConsentStatus;
  consent_evidence?: string | null;
  payment_method?: PaymentMethod;
  paid_amount?: number | null;
  external_reference?: string | null;
  idempotency_key: string;
  actor: Actor;
}

export interface ManualQuote {
  breakdown: Record<string, unknown>;
  item_subtotal: number;
  discount_amount: number;
  delivery_fee: number;
  total: number;
  lines: PricedLine[];
  planned: ReturnType<typeof planSuborders>;
}

function normalizePhone(phone: string): string {
  const trimmed = phone.trim();
  return trimmed.startsWith('+') ? trimmed : `+92${trimmed.slice(1)}`;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value as Record<string, unknown>)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export function manualFingerprint(input: ManualOrderInput): string {
  return createHash('sha256').update(stableJson({
    channel: input.channel,
    channel_note: input.channel_note ?? null,
    customer_name: input.customer_name.trim(),
    customer_phone: normalizePhone(input.customer_phone),
    customer_email: input.customer_email?.trim().toLowerCase() ?? null,
    shipping_address: input.shipping_address,
    customer_note: input.customer_note ?? null,
    items: input.items.map((item) => ({
      product_id: item.product_id,
      variant_id: item.variant_id ?? null,
      quantity: item.quantity,
      unit_price: input.expected_lines?.find((line) =>
        line.product_id === item.product_id && (line.variant_id ?? null) === (item.variant_id ?? null))?.unit_price ?? null,
    })),
    delivery_lat: input.delivery_lat ?? null,
    delivery_lng: input.delivery_lng ?? null,
    payment_method: input.payment_method ?? PaymentMethod.UNCONFIRMED,
    paid_amount: input.paid_amount ?? 0,
    phone_verified: input.phone_verified ?? false,
    consent_status: input.consent_status ?? ManualConsentStatus.RECORDED,
    consent_evidence: input.consent_evidence ?? null,
  })).digest('hex');
}

export function newManualOrderNumber(now = new Date()): string {
  return `JT-${now.toISOString().slice(0, 10).replaceAll('-', '')}-${createHash('sha256')
    .update(`manual:${now.getTime()}-${Math.random()}`)
    .digest('hex')
    .slice(0, 8)
    .toUpperCase()}`;
}

async function resolveCustomer(client: Tx, input: ManualOrderInput, createIfMissing = false) {
  const phone = normalizePhone(input.customer_phone);
  const email = input.customer_email?.trim().toLowerCase() ?? null;
  if (input.customer_id) {
    const user = await client.user.findUnique({
      where: { id: input.customer_id },
      select: { id: true, phone: true },
    });
    if (!user) throw new ApiError(404, 'CUSTOMER_NOT_FOUND', 'The selected customer no longer exists.');
    if (user.phone && user.phone !== phone) {
      throw new ApiError(409, 'PHONE_MISMATCH', 'The selected customer phone does not match the verified phone.');
    }
    return user.id;
  }

  if (email) {
    const byEmail = await client.user.findUnique({ where: { email }, select: { id: true, phone: true } });
    if (byEmail) {
      if (byEmail.phone && byEmail.phone !== phone) {
        throw new ApiError(409, 'AMBIGUOUS_CUSTOMER', 'The email belongs to an account with a different phone.', {
          customer_id: byEmail.id,
        });
      }
      return byEmail.id;
    }
  }

  const byPhone = await client.user.findMany({ where: { phone }, select: { id: true }, take: 5 });
  if (byPhone.length > 1) {
    throw new ApiError(409, 'AMBIGUOUS_CUSTOMER', 'More than one account uses this phone. Select a customer explicitly.', {
      customer_ids: byPhone.map((row) => row.id),
    });
  }
  if (byPhone.length === 1) return byPhone[0]!.id;
  if (!email) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'An email is required for a new customer so order history can be linked.');
  }
  if (!createIfMissing) return null;
  const user = await client.user.create({ data: {
    email,
    fullName: input.customer_name.trim(),
    phone,
  }, select: { id: true } });
  await client.userRole.create({ data: { userId: user.id, role: Role.CUSTOMER, assignedById: input.actor.id } });
  return user.id;
}

export async function quoteManualOrder(client: Tx, input: ManualOrderInput): Promise<ManualQuote> {
  const orderNumber = `MANUAL-QUOTE-${input.actor.id.slice(0, 8)}`;
  const suborderNumbers = new Map<string, string>();
  const products = await client.product.findMany({
    where: { id: { in: input.items.map((item) => item.product_id) } },
    select: { id: true, sellerId: true },
  });
  const sellerIdByProduct = new Map(products.map((row) => [row.id, row.sellerId]));
  [...new Set(input.items.map((item) => sellerIdByProduct.get(item.product_id) ?? 'PLATFORM'))]
    .forEach((owner, index) => suborderNumbers.set(owner, `${orderNumber}-S${index + 1}`));

  const pricing = await resolveDeliveryPricing(client, input.delivery_lat ?? null, input.delivery_lng ?? null);
  const fee = pricing.freeDelivery ? new Prisma.Decimal(0) : pricing.fee;
  // Manual orders remain pending until acceptance; quote current catalogue pricing
  // without reserving or blocking stock. Reservation revalidates stock later.
  const lines = await priceLines(client, input.actor.id, input.items, input.expected_lines ?? undefined, suborderNumbers, { validateStock: false });
  const itemSubtotal = sumMoney(lines.map((line) => line.grossLineTotal));
  const discount = sumMoney(lines.map((line) => line.discount));
  const total = money(itemSubtotal.minus(discount).plus(fee));
  const planned = planSuborders(lines, fee);
  planned.forEach((group) => {
    suborderNumbers.set(group.ownerKey, group.suborderNumber || suborderNumbers.get(group.ownerKey) || '');
  });
  lines.forEach((line) => {
    line.suborderNumber = suborderNumbers.get(line.sellerId ?? 'PLATFORM') ?? '';
  });

  const breakdown = {
    item_subtotal: apiMoney(itemSubtotal),
    discount_amount: apiMoney(discount),
    delivery_fee: apiMoney(fee),
    total: apiMoney(total),
    currency: 'PKR',
    delivery: {
      distance_km: pricing.distanceKm?.toNumber() ?? null,
      delivery_fee: apiMoney(fee),
      pricing_mode: pricing.pricingMode,
      currency: 'PKR',
    },
    lines: lines.map((line) => ({
      product_id: line.productId,
      variant_id: line.variantId,
      seller_id: line.sellerId,
      suborder_number: line.suborderNumber,
      quantity: line.quantity,
      unit_price: apiMoney(line.unitPrice),
      gross_line_total: apiMoney(line.grossLineTotal),
      discount: apiMoney(line.discount),
      line_total: apiMoney(line.lineTotal),
    })),
    suborders: planned.map((group) => ({
      suborder_number: group.suborderNumber,
      seller_id: group.sellerId,
      item_subtotal: apiMoney(group.itemSubtotal),
      discount_amount: apiMoney(group.discount),
      delivery_fee_allocated: apiMoney(group.deliveryFeeAllocated),
      cod_expected_amount: apiMoney(group.total),
      total: apiMoney(group.total),
      item_count: group.lines.reduce((sum, line) => sum + line.quantity, 0),
    })),
  };
  return {
    breakdown,
    item_subtotal: apiMoney(itemSubtotal),
    discount_amount: apiMoney(discount),
    delivery_fee: apiMoney(fee),
    total: apiMoney(total),
    lines,
    planned,
  };
}

function assertReplayFingerprint(stored: string | null, current: string) {
  if (stored && stored !== current) {
    throw new ApiError(409, 'IDEMPOTENCY_FINGERPRINT_MISMATCH', 'The idempotency key was used for different manual order details.', {
      expected_fingerprint: stored,
    });
  }
}

export async function saveManualDraft(client: Tx, input: ManualOrderInput) {
  const fingerprint = manualFingerprint(input);
  const quote = await quoteManualOrder(client, input);
  const data = {
    status: ManualOrderDraftStatus.DRAFT,
    channel: input.channel,
    channelNote: input.channel_note ?? null,
    customerId: await resolveCustomer(client, input),
    customerName: input.customer_name.trim(),
    customerPhone: normalizePhone(input.customer_phone),
    customerEmail: input.customer_email?.trim().toLowerCase() ?? null,
    shippingAddress: input.shipping_address,
    customerNote: input.customer_note ?? null,
    items: input.items as unknown as Prisma.InputJsonValue,
    pricingBreakdown: quote.breakdown as Prisma.InputJsonValue,
    deliveryLat: input.delivery_lat ?? null,
    deliveryLng: input.delivery_lng ?? null,
    deliveryLocationName: input.delivery_location_name ?? null,
    consentEvidence: input.consent_evidence ?? null,
    phoneVerificationEvidence: input.phone_verification_evidence ?? null,
    fingerprint,
  };

  if (input.draft_id) {
    const existing = await client.manualOrderDraft.findUnique({ where: { id: input.draft_id } });
    if (!existing || existing.idempotencyKey !== input.idempotency_key) {
      throw new ApiError(404, 'NOT_FOUND', 'Manual order draft not found.');
    }
    if (existing.status !== ManualOrderDraftStatus.DRAFT) {
      throw new ApiError(409, 'DRAFT_ALREADY_FINALIZED', 'This draft has already been converted or discarded.');
    }
    assertReplayFingerprint(existing.fingerprint, fingerprint);
    return client.manualOrderDraft.update({ where: { id: existing.id }, data });
  }

  const existing = await client.manualOrderDraft.findUnique({ where: { idempotencyKey: input.idempotency_key } });
  if (existing) {
    assertReplayFingerprint(existing.fingerprint, fingerprint);
    return existing;
  }
  return client.manualOrderDraft.create({
    data: { ...data, idempotencyKey: input.idempotency_key, createdById: input.actor.id },
  });
}

async function createOrderFromInput(client: Tx, input: ManualOrderInput, key: string, fingerprintValue: string) {
  const replay = await client.order.findUnique({ where: { manualIdempotencyKey: key } });
  if (replay) {
    assertReplayFingerprint(replay.manualRequestFingerprint, fingerprintValue);
    return { order: replay, replayed: true };
  }

  const quote = await quoteManualOrder(client, input);
  const customerId = await resolveCustomer(client, input, true);
  const consentStatus = input.consent_status ?? ManualConsentStatus.RECORDED;
  if (!input.phone_verified || !(input.phone_verification_evidence?.trim() ?? '')) {
    throw new ApiError(400, 'PHONE_VERIFICATION_REQUIRED', 'Record verified phone evidence before creating a manual order.');
  }
  if (consentStatus !== ManualConsentStatus.RECORDED || !(input.consent_evidence?.trim() ?? '')) {
    throw new ApiError(400, 'CONSENT_REQUIRED', 'Record customer consent evidence before creating a manual order.');
  }

  const paymentMethod = input.payment_method ?? PaymentMethod.UNCONFIRMED;
  const paid = money(input.paid_amount ?? 0);
  if (paid.isNegative() || paid.greaterThan(quote.total)) {
    throw new ApiError(400, 'INVALID_PAID_AMOUNT', 'Paid amount cannot be negative or greater than the order total.', {
      total: quote.total,
    });
  }
  const paymentStatus = paid.isZero()
    ? paymentMethod === PaymentMethod.UNCONFIRMED ? PaymentStatus.PENDING : PaymentStatus.UNPAID
    : paid.lessThan(quote.total) ? PaymentStatus.PARTIALLY_PAID : PaymentStatus.PAID;

  const orderNumber = newManualOrderNumber();
  const orderId = randomUUID();
  const created = await client.order.create({
    data: {
      id: orderId,
      source: OrderSource.MANUAL,
      manualChannel: input.channel,
      manualChannelNote: input.channel_note ?? null,
      createdById: input.actor.id,
      manualIdempotencyKey: key,
      manualRequestFingerprint: fingerprintValue,
      customerPhoneVerified: true,
      phoneVerificationEvidence: input.phone_verification_evidence!.slice(0, 1000),
      phoneVerifiedAt: new Date(),
      phoneVerifiedById: input.actor.id,
      consentStatus,
      consentEvidence: input.consent_evidence!.slice(0, 1000),
      consentRecordedAt: new Date(),
      consentRecordedById: input.actor.id,
      manualStockRequired: true,
      manualStockReserved: false,
      orderNumber,
      platform: 'manual',
      customerId,
      customerName: input.customer_name.trim(),
      customerPhone: normalizePhone(input.customer_phone),
      customerEmail: input.customer_email?.trim().toLowerCase() ?? null,
      shippingAddress: input.shipping_address,
      customerNote: input.customer_note ?? null,
      subtotal: quote.item_subtotal,
      deliveryFee: quote.delivery_fee,
      discountAmount: quote.discount_amount,
      total: quote.total,
      orderStatus: OrderStatus.PENDING_CONFIRMATION,
      paymentMethod,
      paymentStatus,
      deliveryLat: input.delivery_lat ?? null,
      deliveryLng: input.delivery_lng ?? null,
      deliveryLocationName: input.delivery_location_name ?? null,
      pricingBreakdown: quote.breakdown as Prisma.InputJsonValue,
    } as Prisma.OrderUncheckedCreateInput,
  });

  const suborderIds = new Map<string, string>();
  for (const [index, group] of quote.planned.entries()) {
    group.suborderNumber = `${orderNumber}-S${index + 1}`;
    const suborder = await client.suborder.create({
      data: {
        orderId,
        suborderNumber: group.suborderNumber,
        ownerType: group.ownerType,
        ownerKey: group.ownerKey,
        sellerId: group.sellerId,
        sellerNameSnapshot: group.sellerNameSnapshot,
        itemSubtotal: apiMoney(group.itemSubtotal),
        discountAmount: apiMoney(group.discount),
        deliveryFeeAllocated: apiMoney(group.deliveryFeeAllocated),
        codExpectedAmount: apiMoney(group.total),
        total: apiMoney(group.total),
        itemCount: group.lines.reduce((sum, line) => sum + line.quantity, 0),
        fulfillmentStatus: VendorFulfillmentStatus.PENDING,
        acceptanceStatus: FulfillmentAcceptanceStatus.PENDING,
      },
    });
    suborderIds.set(group.ownerKey, suborder.id);
  }

  for (const line of quote.lines) {
    line.suborderNumber = `${orderNumber}-S${quote.planned.findIndex((group) => group.ownerKey === (line.sellerId ?? 'PLATFORM')) + 1}`;
    await client.orderItem.create({
      data: {
        orderId,
        suborderId: suborderIds.get(line.sellerId ?? 'PLATFORM') ?? null,
        productId: line.productId,
        variantId: line.variantId,
        sellerId: line.sellerId,
        productNameSnapshot: line.name.slice(0, 240),
        skuSnapshot: line.sku?.slice(0, 120) ?? null,
        variantSnapshot: line.variantLabel as Prisma.InputJsonValue,
        productSnapshot: line.productSnapshot as Prisma.InputJsonValue,
        quantity: line.quantity,
        unitPrice: apiMoney(line.unitPrice),
        grossLineTotal: apiMoney(line.grossLineTotal),
        discountAmount: apiMoney(line.discount),
        lineTotal: apiMoney(line.lineTotal),
        vendorBasePriceSnapshot: line.sellerId ? apiMoney(line.vendorBaseUnitPrice) : null,
        commissionPercentSnapshot: line.sellerId ? apiMoney(line.commissionPercent) : null,
        commissionAmountSnapshot: line.sellerId ? apiMoney(line.commissionAmount) : null,
      },
    });
  }

  if (paymentMethod === PaymentMethod.COD && paid.lessThan(quote.total)) {
    const expectedCodAmount = apiMoney(money(quote.total).minus(paid));
    await client.paymentTransaction.create({
      data: {
        orderId,
        provider: 'COD',
        amount: expectedCodAmount,
        status: PaymentStatus.PENDING,
        safeMetadata: { platform: 'manual', expected_cod_amount: expectedCodAmount },
      },
    });
  }

  if (!paid.isZero()) {
    await client.paymentTransaction.create({
      data: {
        orderId,
        provider: 'MANUAL_ADMIN',
        amount: paid.toNumber(),
        status: paymentStatus,
        safeMetadata: { reference: input.external_reference ?? null, channel: input.channel.toLowerCase() },
      },
    });
  }

  await recordEvent(client, {
    orderId,
    actor: input.actor,
    action: OrderEventAction.MANUAL_ORDER_CREATED,
    newStatus: OrderStatus.PENDING_CONFIRMATION,
    reason: `Manual order created from ${input.channel.toLowerCase()}`,
    metadata: {
      channel: input.channel.toLowerCase(),
      created_by: input.actor.id,
      total: quote.total,
      customer_id: customerId,
    },
    idempotencyKey: `manual-create:${key}`,
  });
  await notifyAdmins(
    client,
    orderId,
    'Manual order awaiting acceptance',
    `${orderNumber} was created from ${input.channel.toLowerCase()} and awaits customer and fulfilment acceptance.`,
    `manual-order-created:${orderId}`,
    '/admin/manual-orders',
  );
  if (customerId) {
    await client.notification.create({
      data: {
        userId: customerId,
        kind: NotificationKind.ORDER,
        title: 'Order created',
        body: `Order ${orderNumber} has been created and is awaiting confirmation.`,
        relatedOrderId: orderId,
        audience: NotificationAudience.CUSTOMER,
        linkUrl: `/orders/${orderNumber}`,
      },
    });
  }
  if (input.customer_email) {
    await client.notificationOutbox.upsert({
      where: { dedupeKey: `manual-order-created:${orderId}` },
      create: {
        channel: OutboxChannel.EMAIL,
        dedupeKey: `manual-order-created:${orderId}`,
        recipientUserId: customerId,
        recipientEmail: input.customer_email.trim().toLowerCase(),
        subject: `Order ${orderNumber} created`,
        payload: { event: 'manual_order_created', order_id: orderId, order_number: orderNumber },
      },
      update: {},
    });
  }
  return { order: created, replayed: false };
}

export async function createManualOrder(client: Tx, input: ManualOrderInput) {
  const fingerprintValue = manualFingerprint(input);
  if (input.draft_id) {
    return convertManualDraft(client, input.draft_id, input, fingerprintValue);
  }
  return createOrderFromInput(client, input, input.idempotency_key, fingerprintValue);
}

export async function convertManualDraft(
  client: Tx,
  draftId: string,
  input: ManualOrderInput,
  fingerprintValue = manualFingerprint(input),
) {
  const draft = await client.manualOrderDraft.findUnique({ where: { id: draftId } });
  if (!draft) throw new ApiError(404, 'NOT_FOUND', 'Manual order draft not found.');
  if (draft.status === ManualOrderDraftStatus.CONVERTED && draft.convertedOrderId) {
    const converted = await client.order.findUnique({ where: { id: draft.convertedOrderId } });
    if (converted) return { order: converted, replayed: true };
  }
  if (draft.status !== ManualOrderDraftStatus.DRAFT) {
    throw new ApiError(409, 'DRAFT_ALREADY_FINALIZED', 'This draft has already been converted or discarded.');
  }
  if (draft.customerId) {
    if (input.customer_id && input.customer_id !== draft.customerId) {
      throw new ApiError(409, 'DRAFT_CUSTOMER_MISMATCH', 'Select the customer linked to this draft or create a new draft.');
    }
    input.customer_id = draft.customerId;
  }
  assertReplayFingerprint(draft.fingerprint, fingerprintValue);
  const result = await createOrderFromInput(client, input, draft.idempotencyKey, draft.fingerprint);
  await client.manualOrderDraft.update({
    where: { id: draft.id },
    data: {
      status: ManualOrderDraftStatus.CONVERTED,
      convertedOrderId: result.order.id,
      convertedAt: new Date(),
    },
  });
  await recordEvent(client, {
    orderId: result.order.id,
    actor: input.actor,
    action: OrderEventAction.MANUAL_DRAFT_CONVERTED,
    reason: 'Manual order draft converted into an order',
    metadata: { draft_id: draft.id },
    idempotencyKey: `manual-draft:${draft.id}`,
  });
  return result;
}

export async function updateManualOrder(client: Tx, orderId: string, input: ManualOrderInput) {
  const fingerprintValue = manualFingerprint(input);
  const existing = await client.order.findUnique({
    where: { id: orderId },
    include: { suborders: { select: { acceptanceStatus: true } }, payments: { select: { id: true } } },
  });
  if (!existing || existing.source !== OrderSource.MANUAL) {
    throw new ApiError(404, 'NOT_FOUND', 'Manual order not found.');
  }
  if (existing.manualIdempotencyKey && existing.manualIdempotencyKey !== input.idempotency_key) {
    throw new ApiError(409, 'IDEMPOTENCY_KEY_MISMATCH', 'Use the same idempotency key that created this manual order.');
  }
  assertReplayFingerprint(existing.manualRequestFingerprint, fingerprintValue);
  if (existing.confirmationStatus !== ConfirmationStatus.PENDING || existing.manualStockReserved) {
    throw new ApiError(409, 'ORDER_ALREADY_CONFIRMED', 'Confirmed manual orders cannot be edited.');
  }
  if (existing.suborders.some((row) => row.acceptanceStatus !== FulfillmentAcceptanceStatus.PENDING)) {
    throw new ApiError(409, 'ACCEPTANCE_ALREADY_RECORDED', 'A fulfilment owner has already responded to this order.');
  }
  const quote = await quoteManualOrder(client, input);
  const paid = money(input.paid_amount ?? 0);
  if (paid.isNegative() || paid.greaterThan(quote.total)) {
    throw new ApiError(400, 'INVALID_PAID_AMOUNT', 'Paid amount cannot be negative or greater than the order total.', {
      total: quote.total,
    });
  }
  const updated = await client.order.update({
    where: { id: orderId },
    data: {
      manualChannel: input.channel,
      manualChannelNote: input.channel_note ?? null,
      customerName: input.customer_name.trim(),
      customerPhone: normalizePhone(input.customer_phone),
      customerEmail: input.customer_email?.trim().toLowerCase() ?? null,
      shippingAddress: input.shipping_address,
      customerNote: input.customer_note ?? null,
      subtotal: quote.item_subtotal,
      deliveryFee: quote.delivery_fee,
      discountAmount: quote.discount_amount,
      total: quote.total,
      paymentMethod: input.payment_method ?? PaymentMethod.UNCONFIRMED,
      paymentStatus: paid.isZero()
        ? PaymentStatus.UNPAID
        : paid.lessThan(quote.total) ? PaymentStatus.PARTIALLY_PAID : PaymentStatus.PAID,
      manualRequestFingerprint: fingerprintValue,
      pricingBreakdown: quote.breakdown as Prisma.InputJsonValue,
    },
  });
  await recordEvent(client, {
    orderId,
    actor: input.actor,
    action: OrderEventAction.INTERNAL_NOTE,
    reason: 'Manual order corrected before acceptance',
    metadata: { total: quote.total, channel: input.channel.toLowerCase() },
    idempotencyKey: `manual-update:${input.idempotency_key}`,
  });
  return { order: updated, replayed: false };
}

/** Revalidates live price and stock, then reserves stock only once all acceptances exist. */
export async function reserveManualStock(client: Tx, orderId: string, actor: Actor) {
  const order = await client.order.findUnique({
    where: { id: orderId },
    include: { items: true, suborders: { include: { items: true } } },
  });
  if (!order || order.source !== OrderSource.MANUAL) {
    throw new ApiError(404, 'NOT_FOUND', 'Manual order not found.');
  }
  if (order.manualStockReserved) return { order, replayed: true };
  if (order.confirmationStatus !== ConfirmationStatus.CONFIRMED) {
    throw new ApiError(409, 'CUSTOMER_CONFIRMATION_REQUIRED', 'Customer confirmation is required before stock is reserved.');
  }
  const active = order.suborders.filter((suborder) =>
    suborder.items.some((item) => item.quantity - item.cancelledQuantity > 0)
    && suborder.fulfillmentStatus !== VendorFulfillmentStatus.CANCELLED);
  if (!active.length || active.some((suborder) => suborder.acceptanceStatus !== FulfillmentAcceptanceStatus.ACCEPTED)) {
    throw new ApiError(409, 'FULFILMENT_ACCEPTANCE_REQUIRED', 'All fulfilment owners must accept before stock is reserved.');
  }
  try {
    const suborderNumbers = new Map(active.map((suborder, index) => [suborder.ownerKey, `${order.orderNumber}-S${index + 1}`]));
    const items = order.items
      .filter((item) => item.productId && item.quantity - item.cancelledQuantity > 0)
      .map((item) => ({
        product_id: item.productId!,
        variant_id: item.variantId,
        quantity: item.quantity - item.cancelledQuantity,
      }));
    await priceLines(client, order.customerId ?? actor.id, items, items.map((item) => ({
      ...item,
      unit_price: order.items.find((row) =>
        row.productId === item.product_id && (row.variantId ?? null) === (item.variant_id ?? null))?.unitPrice.toNumber() ?? null,
    })), suborderNumbers);
    await reserveStock(
      client,
      items.map((item) => ({ productId: item.product_id, variantId: item.variant_id ?? null, quantity: item.quantity })),
      order.id,
      `Manual order ${order.orderNumber}`,
      actor.role === 'SYSTEM' ? null : actor.id,
    );
    await client.order.update({ where: { id: order.id }, data: { manualStockReserved: true } });
    await recordEvent(client, {
      orderId: order.id,
      actor,
      action: OrderEventAction.MANUAL_STOCK_RESERVED,
      reason: 'Stock reserved after customer and fulfilment acceptance',
      metadata: { item_count: items.reduce((sum, item) => sum + item.quantity, 0) },
      idempotencyKey: `manual-reserve:${order.id}`,
    });
    return { order: await client.order.findUniqueOrThrow({ where: { id: order.id } }), replayed: false };
  } catch (error) {
    const apiError = error instanceof ApiError ? error : null;
    await recordEvent(client, {
      orderId: order.id,
      actor,
      action: OrderEventAction.MANUAL_STOCK_RESERVATION_FAILED,
      reason: apiError?.message ?? 'Manual stock reservation failed',
      metadata: { code: apiError?.code ?? 'UNKNOWN', details: apiError?.details ?? null },
      idempotencyKey: `manual-reserve-failed:${order.id}`,
    });
    throw error;
  }
}
