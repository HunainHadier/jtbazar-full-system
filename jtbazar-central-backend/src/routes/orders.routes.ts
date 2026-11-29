import { randomUUID } from 'node:crypto';
import {
  CampaignStatus,
  DeliveryStatus,
  DriverAssignmentStatus,
  InventoryMovementType,
  NotificationAudience,
  NotificationKind,
  OrderSource,
  OrderStatus,
  OutboxChannel,
  PaymentMethod,
  PaymentStatus,
  PublicationStatus,
  ReviewStatus,
  ReviewTarget,
  CaseKind,
  CaseStatus,
  ModerationStatus,
} from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/database';
import { requireAuth } from '../middleware/auth';
import { ApiError } from '../middleware/errorHandler';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();
router.use(requireAuth);

function money(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : 0;
}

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

const addressSchema = z.object({
  recipient_name: z.string().max(150).optional(),
  phone: z.string().max(32).optional(),
  address_line_1: z.string().max(240).optional(),
  address_line_2: z.string().max(240).nullable().optional(),
  city: z.string().max(120).optional(),
  province: z.string().max(120).nullable().optional(),
  postal_code: z.string().max(32).nullable().optional(),
  delivery_instructions: z.string().max(500).nullable().optional(),
  location_label: z.string().max(60).nullable().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
});

const placeOrderSchema = z.object({
  body: z.object({
    customer_name: z.string().trim().min(1).max(150),
    customer_phone: z.string().trim().regex(/^(?:03\d{9}|\+923\d{9})$/, 'Enter exactly 03001234567 or +923001234567.'),
    customer_email: z.email().nullable().optional(),
    shipping_address: addressSchema,
    items: z.array(z.object({
      product_id: z.string().uuid(),
      variant_id: z.string().uuid().nullable().optional(),
      quantity: z.number().int().min(1).max(99),
    })).min(1).max(50),
    idempotency_key: z.string().trim().min(8).max(120),
    customer_note: z.string().trim().max(1000).nullable().optional(),
    delivery_lat: z.number().min(-90).max(90).nullable().optional(),
    delivery_lng: z.number().min(-180).max(180).nullable().optional(),
    delivery_location_name: z.string().trim().max(300).nullable().optional(),
    delivery_location_captured_at: z.string().max(40).nullable().optional(),
    // Legacy clients may echo the platform. Only website checkout is served by
    // this endpoint; other values are rejected with the original guard string.
    platform: z.enum(['website'], {
      error: 'This checkout endpoint is reserved for the website.',
    }).optional(),
  }),
});

function asNumber(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const radians = (value: number) => (value * Math.PI) / 180;
  const dLat = radians(lat2 - lat1);
  const dLng = radians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

interface DeliveryQuote {
  distance_km: number | null;
  delivery_fee: number;
  pricing_mode: 'standard' | 'distance';
  currency: 'PKR';
}

async function isFreeDeliveryEnabled(): Promise<boolean> {
  const setting = await prisma.appSetting.findUnique({ where: { key: 'store.free_delivery_enabled' } });
  return setting?.value === true;
}

/**
 * Equivalent of the legacy get_delivery_fee_quote RPC. Distance slabs are kept
 * in AppSetting instead of a duplicate delivery_pricing_settings table.
 */
async function deliveryQuote(lat: number | null, lng: number | null): Promise<DeliveryQuote> {
  let standardFee = 250;
  const [feeSetting, pricing] = await Promise.all([
    prisma.appSetting.findUnique({ where: { key: 'store.delivery_fee' } }),
    prisma.appSetting.findUnique({ where: { key: 'store.delivery_pricing' } }),
  ]);
  standardFee = money(asNumber(feeSetting?.value) ?? 250);

  const pricingValue = pricing?.value;
  if (
    lat !== null &&
    lng !== null &&
    pricingValue &&
    typeof pricingValue === 'object' &&
    !Array.isArray(pricingValue)
  ) {
    const record = pricingValue as Record<string, unknown>;
    const originLat = asNumber(record.origin_lat ?? record.originLat);
    const originLng = asNumber(record.origin_lng ?? record.originLng);
    const slabs = Array.isArray(record.slabs) ? record.slabs : [];
    if (
      originLat !== null &&
      originLng !== null &&
      originLat >= -90 && originLat <= 90 &&
      originLng >= -180 && originLng <= 180 &&
      slabs.length > 0
    ) {
      const km = haversineKm(originLat, originLng, lat, lng);
      const parsedSlabs = slabs
        .map((slab) => {
          if (!slab || typeof slab !== 'object') return null;
          const entry = slab as Record<string, unknown>;
          const maxKm = asNumber(entry.max_km ?? entry.maxKm);
          const fee = asNumber(entry.fee);
          return maxKm !== null && fee !== null ? { maxKm, fee } : null;
        })
        .filter((slab): slab is { maxKm: number; fee: number } => slab !== null)
        .sort((a, b) => a.maxKm - b.maxKm);
      if (parsedSlabs.length > 0) {
        const matched = parsedSlabs.find((slab) => km <= slab.maxKm) ?? parsedSlabs[parsedSlabs.length - 1];
        return {
          distance_km: money(km),
          delivery_fee: money(matched.fee),
          pricing_mode: 'distance',
          currency: 'PKR',
        };
      }
    }
  }

  return { distance_km: null, delivery_fee: standardFee, pricing_mode: 'standard', currency: 'PKR' };
}

router.get('/delivery-quote', asyncHandler(async (req, res) => {
  const lat = req.query.lat === undefined ? null : Number(req.query.lat);
  const lng = req.query.lng === undefined ? null : Number(req.query.lng);
  if ((lat !== null && !Number.isFinite(lat)) || (lng !== null && !Number.isFinite(lng))) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Delivery coordinates are not valid.');
  }
  res.json(await deliveryQuote(lat, lng));
}));

interface PricedLine {
  productId: string;
  variantId: string | null;
  sellerId: string | null;
  sellerName: string | null;
  name: string;
  sku: string | null;
  variantLabel: unknown;
  productSnapshot: unknown;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

async function priceLines(userId: string, items: Array<{ product_id: string; variant_id?: string | null; quantity: number }>): Promise<PricedLine[]> {
  const productIds = [...new Set(items.map((item) => item.product_id))];
  const variantIds = [...new Set(items.map((item) => item.variant_id).filter((id): id is string => Boolean(id)))];
  const now = new Date();

  const [products, variants, inventories, campaigns] = await Promise.all([
    prisma.product.findMany({
      where: { id: { in: productIds } },
      include: { seller: { select: { id: true, shopName: true } } },
    }),
    variantIds.length
      ? prisma.productVariant.findMany({ where: { id: { in: variantIds } } })
      : Promise.resolve([]),
    prisma.inventory.findMany({
      where: {
        OR: [
          { productId: { in: productIds }, variantId: null },
          { productId: { in: productIds }, variantId: { in: variantIds } },
        ],
      },
    }),
    prisma.productCampaign.findMany({
      where: {
        status: CampaignStatus.ACTIVE,
        items: { some: { productId: { in: productIds } } },
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
        ],
      },
      include: { items: true },
    }),
  ]);

  const productById = new Map(products.map((row) => [row.id, row]));
  const variantById = new Map(variants.map((row) => [row.id, row]));
  const inventoryByKey = new Map(inventories.map((row) => [`${row.productId}|${row.variantId ?? ''}`, row.quantity]));

  const priced: PricedLine[] = [];
  for (const item of items) {
    const product = productById.get(item.product_id);
    if (!product) throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'One or more products are no longer available.');
    if (
      product.publicationStatus !== PublicationStatus.PUBLISHED ||
      product.moderationStatus !== ModerationStatus.APPROVED ||
      product.vendorHidden
    ) {
      throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'One or more products are no longer available.');
    }
    const ownSeller = await prisma.sellerProfile.findUnique({ where: { userId }, select: { id: true } });
    if (ownSeller && product.sellerId === ownSeller.id) {
      throw new ApiError(400, 'OWN_PRODUCT', 'You cannot purchase your own product.');
    }

    const variant = item.variant_id ? variantById.get(item.variant_id) : null;
    if (item.variant_id && (!variant || variant.productId !== product.id || !variant.isActive)) {
      throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'A selected product option is no longer available.');
    }

    const stockKey = `${product.id}|${item.variant_id ?? ''}`;
    const stock = inventoryByKey.get(stockKey);
    const dailyAvailable = product.isDailyItem ? Math.min(product.dailyAvailableQuantity, stock ?? 0) : stock;
    if (product.trackInventory && (dailyAvailable === undefined || dailyAvailable < item.quantity)) {
      throw new ApiError(409, 'INSUFFICIENT_STOCK', 'Stock changed while you were checking out. Review your cart and try again.');
    }
    if (product.isDailyItem && product.dailyStatus !== 'AVAILABLE') {
      throw new ApiError(409, 'INSUFFICIENT_STOCK', 'Stock changed while you were checking out. Review your cart and try again.');
    }

    const baseUnit = money(variant?.priceOverride ?? product.price);
    const productDiscount = money(product.discountPercent);
    let bestLineTotal = money(baseUnit * (1 - productDiscount / 100) * item.quantity);

    for (const campaign of campaigns) {
      if (!campaign.items.some((entry) => entry.productId === product.id)) continue;
      let candidate = bestLineTotal;
      if (campaign.campaignType === 'FLASH_SALE' || campaign.campaignType === 'SEASONAL' || campaign.campaignType === 'CUSTOM') {
        candidate = money(baseUnit * (1 - money(campaign.discountPercent) / 100) * item.quantity);
      } else if (campaign.campaignType === 'BOGO') {
        const group = Math.max(1, campaign.buyQuantity + campaign.getQuantity);
        const free = Math.floor(item.quantity / group) * campaign.getQuantity;
        candidate = money((item.quantity - free) * baseUnit);
      } else if (campaign.campaignType === 'BUNDLE' && campaign.bundlePrice !== null) {
        const sets = Math.floor(item.quantity / Math.max(1, campaign.buyQuantity));
        const remainder = item.quantity - sets * campaign.buyQuantity;
        candidate = money(sets * money(campaign.bundlePrice) + remainder * baseUnit);
      }
      bestLineTotal = Math.min(bestLineTotal, candidate);
    }

    priced.push({
      productId: product.id,
      variantId: item.variant_id ?? null,
      sellerId: product.sellerId,
      sellerName: product.seller?.shopName ?? null,
      name: product.name,
      sku: variant?.sku ?? product.sku,
      variantLabel: variant ? { label: variant.optionLabel, value: variant.optionValue } : {},
      productSnapshot: {
        slug: product.slug,
        shortDescription: product.shortDescription,
        price: baseUnit,
        discountPercent: productDiscount,
      },
      quantity: item.quantity,
      unitPrice: money(bestLineTotal / item.quantity),
      lineTotal: bestLineTotal,
    });
  }
  return priced;
}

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
    subtotal: money(row.subtotal),
    delivery_fee: money(row.deliveryFee),
    discount_amount: money(row.discountAmount),
    total: money(row.total),
    order_status: row.orderStatus.toLowerCase(),
    payment_method: row.paymentMethod.toLowerCase(),
    payment_status: row.paymentStatus.toLowerCase(),
    delivery_lat: row.deliveryLat === null ? null : money(row.deliveryLat),
    delivery_lng: row.deliveryLng === null ? null : money(row.deliveryLng),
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
  vendorFulfillmentStatus: string;
  deliveryStatus: string;
}, imageUrl: string | null) {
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
    unit_price: money(row.unitPrice),
    line_total: money(row.lineTotal),
    vendor_fulfillment_status: row.vendorFulfillmentStatus.toLowerCase(),
    delivery_status: row.deliveryStatus.toLowerCase(),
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

router.post('/', validate(placeOrderSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof placeOrderSchema>).body;
  const userId = req.auth!.userId;
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
  const normalizedPhone = body.customer_phone.startsWith('+') ? body.customer_phone : `+92${body.customer_phone.slice(1)}`;

  const existing = await prisma.order.findFirst({
    where: { customerId: userId, idempotencyKey: body.idempotency_key },
  });
  if (existing) {
    res.json({
      orderId: existing.id,
      orderNumber: existing.orderNumber,
      subtotal: money(existing.subtotal),
      deliveryFee: money(existing.deliveryFee),
      total: money(existing.total),
      isNewOrder: false,
    });
    return;
  }

  const lines = await priceLines(userId, body.items);
  const subtotal = money(lines.reduce((sum, line) => sum + line.lineTotal, 0));
  const quote = await deliveryQuote(body.delivery_lat ?? null, body.delivery_lng ?? null);
  const fee = (await isFreeDeliveryEnabled()) ? 0 : quote.delivery_fee;
  const total = money(subtotal + fee);
  const orderNumber = `JT-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${randomUUID().slice(0, 8).toUpperCase()}`;

  const order = await prisma.$transaction(async (tx) => {
    const created = await tx.order.create({
      data: {
        source: OrderSource.WEBSITE,
        orderNumber,
        platform: 'website',
        customerId: userId,
        customerName: body.customer_name,
        customerPhone: normalizedPhone,
        customerEmail: body.customer_email ?? user.email,
        shippingAddress: body.shipping_address as object,
        customerNote: body.customer_note ?? null,
        subtotal,
        deliveryFee: fee,
        discountAmount: 0,
        total,
        orderStatus: OrderStatus.PENDING,
        paymentMethod: PaymentMethod.COD,
        paymentStatus: PaymentStatus.PENDING,
        deliveryLat: body.delivery_lat ?? null,
        deliveryLng: body.delivery_lng ?? null,
        deliveryLocationName: body.delivery_location_name ?? null,
        deliveryLocationCapturedAt: body.delivery_location_captured_at ? new Date(body.delivery_location_captured_at) : null,
        idempotencyKey: body.idempotency_key,
      },
    });

    for (const line of lines) {
      await tx.orderItem.create({
        data: {
          orderId: created.id,
          productId: line.productId,
          variantId: line.variantId,
          sellerId: line.sellerId,
          productNameSnapshot: line.name.slice(0, 240),
          skuSnapshot: line.sku?.slice(0, 120) ?? null,
          variantSnapshot: line.variantLabel as object,
          productSnapshot: line.productSnapshot as object,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          lineTotal: line.lineTotal,
        },
      });
      const product = await tx.product.findUniqueOrThrow({ where: { id: line.productId }, select: { trackInventory: true } });
      if (product.trackInventory) {
        await tx.inventory.updateMany({
          where: { productId: line.productId, variantId: line.variantId },
          data: { quantity: { decrement: line.quantity } },
        });
        await tx.inventoryMovement.create({
          data: {
            productId: line.productId,
            variantId: line.variantId,
            quantityDelta: -line.quantity,
            movementType: InventoryMovementType.SALE,
            referenceId: created.id,
            note: `Website order ${created.orderNumber}`,
            actorId: userId,
          },
        });
      }
    }

    await tx.paymentTransaction.create({
      data: {
        orderId: created.id,
        provider: 'COD',
        amount: total,
        status: PaymentStatus.PENDING,
        safeMetadata: { platform: 'website' },
      },
    });
    await tx.notification.create({
      data: {
        userId,
        kind: NotificationKind.ORDER,
        title: 'Order placed',
        body: `Order ${created.orderNumber} has been placed.`,
        relatedOrderId: created.id,
        audience: NotificationAudience.CUSTOMER,
        linkUrl: `/order-confirmation/${created.orderNumber}`,
      },
    });
    await tx.notificationOutbox.create({
      data: {
        channel: OutboxChannel.EMAIL,
        dedupeKey: `order-placed:${created.id}`,
        recipientUserId: userId,
        recipientEmail: body.customer_email ?? user.email,
        subject: `Order ${created.orderNumber} placed`,
        payload: {
          event: 'order_placed',
          order_id: created.id,
          order_number: created.orderNumber,
          total: created.total,
          item_count: lines.length,
          platform: 'website',
        },
      },
    });
    return created;
  });

  res.status(201).json({
    orderId: order.id,
    orderNumber: order.orderNumber,
    subtotal: money(order.subtotal),
    deliveryFee: money(order.deliveryFee),
    total: money(order.total),
    isNewOrder: true,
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
  const items = await prisma.orderItem.findMany({ where: { orderId: row.id }, orderBy: { createdAt: 'asc' } });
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
  const rows = await prisma.orderItem.findMany({ where: { orderId: order.id }, orderBy: { createdAt: 'asc' } });
  const images = await itemImageUrls(rows.map((item) => item.productId).filter((id): id is string => Boolean(id)));
  res.json({ items: rows.map((row) => mapOrderItem(row, row.productId ? images.get(row.productId) ?? null : null)) });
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

router.post('/:id/cancel', asyncHandler(async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, select: { email: true } });
  const order = await prisma.order.findFirst({
    where: { id: req.params.id, ...(await orderWhere(req.auth!.userId, user.email)) },
    include: { assignments: { select: { status: true } } },
  });
  if (!order) throw new ApiError(404, 'NOT_FOUND', 'Order not found.');
  const cancellable: OrderStatus[] = [OrderStatus.PENDING, OrderStatus.CONFIRMED];
  if (!cancellable.includes(order.orderStatus)) {
    throw new ApiError(400, 'ORDER_NOT_CANCELLABLE', 'This order can no longer be cancelled.');
  }
  if (order.assignments.some((assignment) => assignment.status === DriverAssignmentStatus.PICKED_UP)) {
    throw new ApiError(400, 'ORDER_NOT_CANCELLABLE', 'This order is already out for delivery.');
  }
  await prisma.$transaction([
    prisma.order.update({ where: { id: order.id }, data: { orderStatus: OrderStatus.CANCELLED } }),
    prisma.orderCancellationRequest.create({
      data: {
        orderId: order.id,
        requestedBy: req.auth!.userId,
        requesterRole: 'CUSTOMER',
        requestType: 'CANCEL_ORDER',
        reason: 'Cancelled by customer',
      },
    }),
  ]);
  res.json({ cancelled: true });
}));

router.post('/:id/delivery-otp/request', asyncHandler(async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, select: { email: true } });
  const order = await prisma.order.findFirst({
    where: { id: req.params.id, ...(await orderWhere(req.auth!.userId, user.email)) },
    include: { assignments: { select: { status: true } } },
  });
  if (!order) throw new ApiError(404, 'NOT_FOUND', 'Order not found.');
  const pickedUp = order.assignments.some((assignment) => assignment.status === DriverAssignmentStatus.PICKED_UP);
  if (!pickedUp) {
    throw new ApiError(
      400,
      'DELIVERY_OTP_UNAVAILABLE',
      'There is no active picked-up delivery for this order. OTP becomes available after the assigned driver picks up the parcel.',
    );
  }
  await prisma.notificationOutbox.create({
    data: {
      channel: OutboxChannel.EMAIL,
      dedupeKey: `delivery-otp-request:${order.id}:${Date.now()}`,
      recipientUserId: req.auth!.userId,
      recipientEmail: user.email,
      subject: `Delivery verification for order ${order.orderNumber}`,
      payload: { event: 'delivery_otp', order_id: order.id, order_number: order.orderNumber, platform: 'website' },
    },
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
    product_unit_price: item ? money(item.unitPrice) : null,
    product_line_total: item ? money(item.lineTotal) : null,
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
