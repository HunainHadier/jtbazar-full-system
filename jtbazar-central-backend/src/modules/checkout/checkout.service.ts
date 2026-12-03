import { createHash, randomUUID } from 'node:crypto';
import {
  CampaignStatus,
  DailyStatus,
  InventoryMovementType,
  NotificationAudience,
  NotificationKind,
  OrderSource,
  OrderStatus,
  OutboxChannel,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  PromotionStatus,
  PublicationStatus,
  SellerStatus,
  StockVerificationStatus,
  TargetPlatform,
  VendorFulfillmentStatus,
} from '@prisma/client';
import { ApiError } from '../../middleware/errorHandler';
import { resolveDeliveryPricing, verifyDeliveryQuote } from './deliveryQuote';
import { enqueueRealtimeEvent } from '../realtime/events';
import { apiMoney, decimal, money, percent, sumMoney, type Money } from './money';
import { availableQuantity, reserveInventory } from '../inventory/inventory.service';
import { normalizeFoodConfiguration } from '../customer/customerLists.service';
import { foodScheduleAllowsOrdering } from '../customer/foodSchedule';

type CheckoutClient = Prisma.TransactionClient;

export interface CheckoutItemInput {
  product_id: string;
  variant_id?: string | null;
  quantity: number;
  food_configuration?: { selections: Array<{ group_id: string; option_ids: string[] }>; special_instructions?: string };
}

export interface CheckoutExpectedLine extends CheckoutItemInput {
  unit_price?: number | null;
}

export interface CheckoutShippingAddress {
  recipient_name?: string;
  phone?: string;
  address_line_1?: string;
  address_line_2?: string | null;
  city?: string;
  province?: string | null;
  postal_code?: string | null;
  delivery_instructions?: string | null;
  location_label?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export interface CheckoutBody {
  customer_name: string;
  customer_phone: string;
  customer_email?: string | null;
  shipping_address: CheckoutShippingAddress;
  address_id?: string;
  items: CheckoutItemInput[];
  expected_lines?: CheckoutExpectedLine[];
  idempotency_key: string;
  delivery_quote_token?: string;
  customer_note?: string | null;
  delivery_lat?: number | null;
  delivery_lng?: number | null;
  delivery_location_name?: string | null;
  delivery_location_captured_at?: string | null;
  coupon_code?: string | null;
  platform?: 'website';
}

export interface PricedLine {
  productId: string;
  variantId: string | null;
  sellerId: string | null;
  sellerName: string | null;
  name: string;
  sku: string | null;
  variantLabel: Record<string, unknown>;
  productSnapshot: Record<string, unknown>;
  quantity: number;
  unitPrice: Money;
  lineTotal: Money;
  grossLineTotal: Money;
  vendorBaseUnitPrice: Money;
  discount: Money;
  commissionPercent: Money;
  commissionAmount: Money;
  suborderNumber: string;
}

interface DeliveryBreakdown {
  distance_km: number | null;
  delivery_fee: number;
  pricing_mode: 'standard' | 'distance';
  currency: 'PKR';
}

export interface PlannedSuborder {
  ownerKey: string;
  ownerType: 'PLATFORM' | 'SELLER';
  sellerId: string | null;
  sellerNameSnapshot: string | null;
  suborderNumber: string;
  lines: PricedLine[];
  itemSubtotal: Money;
  discount: Money;
  deliveryFeeAllocated: Money;
  total: Money;
}

export interface CheckoutResult {
  orderId: string;
  orderNumber: string;
  subtotal: number;
  discountAmount: number;
  deliveryFee: number;
  total: number;
  isNewOrder: boolean;
  breakdown: {
    item_subtotal: number;
    discount_amount: number;
    delivery_fee: number;
    total: number;
    currency: 'PKR';
    delivery: DeliveryBreakdown;
    lines: Array<{
      product_id: string;
      variant_id: string | null;
      seller_id: string | null;
      suborder_number: string;
      quantity: number;
      unit_price: number;
      gross_line_total: number;
      discount: number;
      line_total: number;
    }>;
    suborders: Array<{
      suborder_number: string;
      seller_id: string | null;
      item_subtotal: number;
      discount_amount: number;
      delivery_fee_allocated: number;
      cod_expected_amount: number;
      total: number;
      item_count: number;
    }>;
  };
}

const REPLAY_ERROR = new ApiError(
  409,
  'IDEMPOTENCY_KEY_REUSE',
  'This checkout key was already used for a different request. Review your cart and try again.',
);

function num(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .sort()
        .map((key) => [key, canonicalize((value as Record<string, unknown>)[key])]),
    );
  }
  return value;
}

export function checkoutFingerprint(userId: string, body: CheckoutBody): string {
  // The quote token is a short-lived proof of a server-issued delivery price,
  // not a business payload. Excluding it lets a customer refresh an expired
  // quote and retry the same logical checkout with the same idempotency key.
  const payload = { ...body } as Record<string, unknown>;
  delete payload.delivery_quote_token;
  return createHash('sha256')
    .update(JSON.stringify(canonicalize({ user_id: userId, request: payload })))
    .digest('hex');
}

function parseJson(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

function foodConfigurationKey(value: CheckoutItemInput['food_configuration']): string {
  const selections = (value?.selections ?? []).map((row) => ({ group_id: row.group_id, option_ids: [...row.option_ids].sort() })).sort((a, b) => a.group_id.localeCompare(b.group_id));
  return JSON.stringify({ selections, special_instructions: value?.special_instructions?.trim() ?? '' });
}

function sellerOpenAt(shopIsOpen: boolean, hoursRaw: unknown, at: Date): boolean {
  if (!shopIsOpen) return false;
  const hours = hoursRaw && typeof hoursRaw === 'object' && !Array.isArray(hoursRaw) ? hoursRaw as Record<string, unknown> : {};
  const days = Object.keys(hours);
  if (!days.length) return true; // Preserve legacy shops that have no configured schedule.
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Karachi', weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  const dayNames = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
  const todayIndex = dayNames.indexOf(String(values.weekday).toLowerCase());
  const minuteNow = Number(values.hour) * 60 + Number(values.minute);
  const range = (dayIndex: number) => {
    const entry = hours[dayNames[(dayIndex + 7) % 7]];
    if (!entry || typeof entry !== 'object') return null;
    const row = entry as Record<string, unknown>;
    if (row.enabled === false || typeof row.open !== 'string' || typeof row.close !== 'string') return null;
    const parse = (time: string) => { const match = /^(\d{2}):(\d{2})$/.exec(time); return match ? Number(match[1]) * 60 + Number(match[2]) : NaN; };
    const open = parse(row.open), close = parse(row.close);
    return Number.isFinite(open) && Number.isFinite(close) && open !== close ? { open, close } : null;
  };
  const today = range(todayIndex);
  if (today && (today.open < today.close ? minuteNow >= today.open && minuteNow < today.close : minuteNow >= today.open)) return true;
  const previous = range(todayIndex - 1);
  return Boolean(previous && previous.open > previous.close && minuteNow < previous.close);
}

export function isIdempotencyUniqueError(error: unknown): boolean {
  return Boolean(
    error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002' &&
      JSON.stringify(error.meta ?? '').includes('idempotencyKey'),
  );
}

export function assertReplayFingerprint(order: {
  idempotencyFingerprint: string | null;
}, fingerprint: string): void {
  if (!order.idempotencyFingerprint || order.idempotencyFingerprint !== fingerprint) {
    throw REPLAY_ERROR;
  }
}

export function replayResponse(order: {
  id: string;
  orderNumber: string;
  subtotal: unknown;
  discountAmount: unknown;
  deliveryFee: unknown;
  total: unknown;
  pricingBreakdown: unknown;
  idempotencyResponse: unknown;
}): CheckoutResult {
  const stored = parseJson(order.idempotencyResponse);
  if (stored && typeof stored === 'object') {
    return { ...(stored as CheckoutResult), isNewOrder: false };
  }
  const storedBreakdown = parseJson(order.pricingBreakdown);
  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    subtotal: apiMoney(order.subtotal),
    discountAmount: apiMoney(order.discountAmount),
    deliveryFee: apiMoney(order.deliveryFee),
    total: apiMoney(order.total),
    isNewOrder: false,
    breakdown: (storedBreakdown as CheckoutResult['breakdown']) ?? {
      item_subtotal: apiMoney(order.subtotal),
      discount_amount: apiMoney(order.discountAmount),
      delivery_fee: apiMoney(order.deliveryFee),
      total: apiMoney(order.total),
      currency: 'PKR',
      delivery: {
        distance_km: null,
        delivery_fee: apiMoney(order.deliveryFee),
        pricing_mode: 'standard',
        currency: 'PKR',
      },
      lines: [],
      suborders: [],
    },
  };
}

async function shippingSnapshot(
  client: CheckoutClient,
  userId: string,
  body: CheckoutBody,
): Promise<Record<string, unknown>> {
  if (!body.address_id) {
    return { ...body.shipping_address } as Record<string, unknown>;
  }
  const address = await client.address.findFirst({
    where: { id: body.address_id, userId },
    select: {
      recipientName: true,
      phone: true,
      line1: true,
      line2: true,
      city: true,
      province: true,
      postalCode: true,
      deliveryInstructions: true,
      locationLabel: true,
      latitude: true,
      longitude: true,
    },
  });
  if (!address) {
    throw new ApiError(400, 'ADDRESS_NOT_OWNED', 'The selected address is not available.');
  }
  return {
    recipient_name: address.recipientName,
    phone: address.phone,
    address_line_1: address.line1,
    address_line_2: address.line2,
    city: address.city,
    province: address.province,
    postal_code: address.postalCode,
    delivery_instructions: address.deliveryInstructions,
    location_label: address.locationLabel,
    latitude: address.latitude === null ? null : num(address.latitude),
    longitude: address.longitude === null ? null : num(address.longitude),
  };
}

async function assertCodEnabled(client: CheckoutClient): Promise<void> {
  const setting = await client.appSetting.findUnique({ where: { key: 'store.cod_enabled' } });
  if (setting?.value === false) {
    throw new ApiError(409, 'COD_DISABLED', 'Cash on delivery is currently unavailable.');
  }
}

export async function priceLines(
  client: CheckoutClient,
  userId: string,
  items: CheckoutItemInput[],
  expectedLines: CheckoutExpectedLine[] | undefined,
  suborderNumbers: Map<string, string>,
  options: { validateStock?: boolean; couponPercent?: Prisma.Decimal; couponSellerId?: string | null; couponPlatformWide?: boolean } = {},
): Promise<PricedLine[]> {
  const productIds = [...new Set(items.map((item) => item.product_id))];
  const variantIds = [...new Set(items.map((item) => item.variant_id).filter((id): id is string => Boolean(id)))];
  const now = new Date();
  const today = new Date(now.toISOString().slice(0, 10));

  const [products, variants, inventories, campaigns, ownSeller, commissionSettings] = await Promise.all([
    client.product.findMany({
      where: { id: { in: productIds } },
      include: { seller: { select: { id: true, status: true, commissionEnabled: true, vendorLocked: true, shopIsOpen: true, shopHours: true, shopName: true, minimumOrderValue: true, businessType: true } }, media: { where: { isPrimary: true }, take: 1, select: { url: true } } },
    }),
    client.productVariant.findMany({ where: { productId: { in: productIds }, isActive: true } }),
    client.inventory.findMany({
      where: {
        OR: [
          { productId: { in: productIds }, variantId: null },
          { productId: { in: productIds }, variantId: { in: variantIds } },
        ],
      },
    }),
    client.productCampaign.findMany({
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
    client.sellerProfile.findUnique({ where: { userId }, select: { id: true } }),
    client.appSetting.findMany({
      where: {
        OR: [
          { key: 'store.commission_percent' },
          { key: { startsWith: 'store.category_commission.' } },
        ],
      },
      select: { key: true, value: true },
    }),
  ]);

  const productById = new Map(products.map((row) => [row.id, row]));
  const variantById = new Map(variants.map((row) => [row.id, row]));
  const inventoryByKey = new Map(inventories.map((row) => [`${row.productId}|${row.variantId ?? ''}`, availableQuantity(row)]));
  const demandByKey = new Map<string, number>();
  for (const item of items) {
    const key = `${item.product_id}|${item.variant_id ?? ''}`;
    demandByKey.set(key, (demandByKey.get(key) ?? 0) + item.quantity);
  }
  const expectedByKey = new Map((expectedLines ?? []).map((line) => [`${line.product_id}|${line.variant_id ?? ''}|${foodConfigurationKey(line.food_configuration)}`, line]));
  const commissionRates = new Map<string, unknown>();
  for (const { key, value } of commissionSettings) commissionRates.set(key, value);
  const globalCommission = commissionRates.get('store.commission_percent') ?? 10;
  const changes: Array<Record<string, unknown>> = [];
  const sellerAmounts = new Map<string, { amount: Money; minimum: Money; foodBusiness: boolean }>();

  const priced: PricedLine[] = [];
  for (const item of items) {
    const product = productById.get(item.product_id);
    if (!product) {
      throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'One or more products are no longer available.', {
        product_id: item.product_id,
        reason: 'missing',
      });
    }
    if (
      product.publicationStatus !== PublicationStatus.PUBLISHED ||
      product.moderationStatus !== 'APPROVED' ||
      product.vendorHidden ||
      product.stockVerificationStatus === StockVerificationStatus.PAUSED
    ) {
      throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'One or more products are no longer available.', {
        product_id: product.id,
        reason: 'unavailable',
      });
    }
    if (product.seller) {
      if (
        product.seller.status !== SellerStatus.APPROVED ||
        product.seller.vendorLocked ||
        !sellerOpenAt(product.seller.shopIsOpen, product.seller.shopHours, now)
      ) {
        throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'A vendor is currently unavailable.', {
          product_id: product.id,
          seller_id: product.seller.id,
          reason: 'vendor_unavailable',
        });
      }
    }
    if (ownSeller && product.sellerId === ownSeller.id) {
      throw new ApiError(400, 'OWN_PRODUCT', 'You cannot purchase your own product.', {
        product_id: product.id,
      });
    }

    const variant = item.variant_id ? variantById.get(item.variant_id) : null;
    if (item.variant_id && (!variant || variant.productId !== product.id || !variant.isActive)) {
      throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'A selected product option is no longer available.', {
        product_id: product.id,
        variant_id: item.variant_id,
        reason: 'invalid_variant',
      });
    }
    if (!item.variant_id && variants.some((row) => row.productId === product.id && row.isActive)) {
      throw new ApiError(400, 'VARIANT_REQUIRED', 'Choose a priced product option before placing the order.', {
        product_id: product.id,
        reason: 'variant_required',
      });
    }
    if (variant && (variant.priceOverride === null || !Number.isFinite(num(variant.priceOverride)) || num(variant.priceOverride) <= 0)) {
      throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'The selected product option does not have a valid price.', {
        product_id: product.id,
        variant_id: variant.id,
        reason: 'variant_price_missing',
      });
    }

    const dailyUnavailable = (product.isDailyItem && (
      product.dailyStatus !== DailyStatus.AVAILABLE ||
      product.dailyAvailableQuantity <= 0 ||
      (product.dailyAvailableOn !== null && product.dailyAvailableOn.getTime() !== today.getTime()) ||
      num(product.dailyAvailableQuantity) <= 0
    )) || foodScheduleAllowsOrdering(product.foodMetadata) === false;
    const stockKey = `${product.id}|${item.variant_id ?? ''}`;
    const available = inventoryByKey.get(stockKey);
    const demand = demandByKey.get(stockKey) ?? item.quantity;
    if (options.validateStock !== false && (dailyUnavailable || (product.trackInventory && (available === undefined || available < demand)))) {
      throw new ApiError(409, 'INSUFFICIENT_STOCK', 'Stock changed while you were checking out. Review your cart and try again.', {
        product_id: product.id,
        variant_id: item.variant_id ?? null,
        requested: demand,
        available: dailyUnavailable ? 0 : available ?? 0,
      });
    }
    if (product.isDailyItem && item.quantity < product.dailyMinimumQuantity) {
      throw new ApiError(400, 'INVALID_QUANTITY', 'This daily item has a minimum order quantity.', {
        product_id: product.id,
        minimum: product.dailyMinimumQuantity,
      });
    }
    if (product.foodQuantityIncrement && item.quantity % product.foodQuantityIncrement !== 0) {
      throw new ApiError(400, 'INVALID_QUANTITY', 'This food item must be ordered in its configured quantity increments.', {
        product_id: product.id,
        increment: product.foodQuantityIncrement,
      });
    }
    if (product.foodMinimumQuantity && item.quantity < product.foodMinimumQuantity) {
      throw new ApiError(400, 'INVALID_QUANTITY', 'This food item has a minimum order quantity.', {
        product_id: product.id,
        minimum: product.foodMinimumQuantity,
      });
    }

    const foodUnitPrice = product.foodUnitPrice === null ? null : money(product.foodUnitPrice);
    const baseUnit = variant
      ? money(variant.priceOverride!)
      : product.foodSellingUnit && foodUnitPrice !== null && product.foodQuantityIncrement
        ? money(foodUnitPrice.mul(product.foodQuantityIncrement))
        : money(product.price);
    if (!baseUnit.greaterThan(0)) {
      throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'The product does not have a valid price.', {
        product_id: product.id,
        reason: 'invalid_product_price',
      });
    }
    const foodConfig = normalizeFoodConfiguration(item.food_configuration, product.foodMetadata);
    const extraUnit = money(foodConfig.extra);
    const grossLineTotal = baseUnit.add(extraUnit).mul(item.quantity);
    const productDiscount = percent(product.discountPercent);
    const discountedLine = (rate: Money) => money(
      baseUnit.mul(new Prisma.Decimal(1).minus(rate.div(100))).mul(item.quantity),
    );
    let bestBaseLineTotal = discountedLine(productDiscount);

    for (const campaign of campaigns) {
      if (!campaign.items.some((entry) => entry.productId === product.id)) continue;
      let candidate = bestBaseLineTotal;
      const campaignDiscount = percent(campaign.discountPercent);
      if (campaign.campaignType === 'FLASH_SALE' || campaign.campaignType === 'SEASONAL' || campaign.campaignType === 'CUSTOM') {
        candidate = discountedLine(campaignDiscount);
      } else if (campaign.campaignType === 'BOGO' && campaign.buyQuantity > 0 && campaign.getQuantity > 0) {
        const group = campaign.buyQuantity + campaign.getQuantity;
        const free = Math.floor(item.quantity / group) * campaign.getQuantity;
        candidate = money(baseUnit.mul(item.quantity - free));
      } else if (campaign.campaignType === 'BUNDLE' && campaign.bundlePrice !== null && campaign.buyQuantity > 0) {
        const sets = Math.floor(item.quantity / campaign.buyQuantity);
        const remainder = item.quantity - sets * campaign.buyQuantity;
        candidate = money(decimal(campaign.bundlePrice).mul(sets).plus(baseUnit.mul(remainder)));
      }
      if (candidate.lessThan(bestBaseLineTotal)) bestBaseLineTotal = candidate;
    }

    if (options.couponPercent && (options.couponPlatformWide || (options.couponSellerId != null && product.sellerId === options.couponSellerId))) {
      const couponDiscount = percent(options.couponPercent);
      const couponCandidate = discountedLine(couponDiscount);
      if (couponCandidate.lessThan(bestBaseLineTotal)) bestBaseLineTotal = couponCandidate;
    }

    const bestLineTotal = money(bestBaseLineTotal.add(extraUnit.mul(item.quantity)));
    if (product.sellerId && product.seller) {
      const prior = sellerAmounts.get(product.sellerId) ?? { amount: new Prisma.Decimal(0), minimum: money(product.seller.minimumOrderValue), foodBusiness: ['restaurant', 'grocery_store', 'bakery', 'cafe'].includes(product.seller.businessType) };
      prior.amount = money(prior.amount.add(bestLineTotal));
      sellerAmounts.set(product.sellerId, prior);
    }
    const unitPrice = money(bestLineTotal.div(item.quantity));
    const ownerKey = product.sellerId ?? 'PLATFORM';
    const categoryCommission = product.categoryId
      ? commissionRates.get(`store.category_commission.${product.categoryId}`)
      : undefined;
    const commissionPercent = product.sellerId === null || product.seller?.commissionEnabled !== true
      ? new Prisma.Decimal(0)
      : percent(categoryCommission ?? globalCommission);
    // Preserve the vendor base price as the agreed line price and snapshot
    // commission as a deduction from that payable gross.
    const vendorBaseUnitPrice = product.sellerId
      ? money(baseUnit)
      : new Prisma.Decimal(0);
    const commissionAmount = product.sellerId
      ? money(grossLineTotal.mul(commissionPercent.div(100)))
      : new Prisma.Decimal(0);
    const expected = expectedByKey.get(`${stockKey}|${foodConfigurationKey(item.food_configuration)}`);
    const expectedUnitPrice = expected?.unit_price == null ? null : money(expected.unit_price);
    // A lower server price benefits the customer; only a higher payable price
    // or a changed quantity requires explicit review.
    const priceIncreased = expectedUnitPrice !== null && expectedUnitPrice.lessThan(unitPrice);
    if (expected && (expected.quantity !== item.quantity || priceIncreased)) {
      changes.push({
        product_id: product.id,
        variant_id: item.variant_id ?? null,
        reason: expected.quantity !== item.quantity ? 'quantity_changed' : 'price_changed',
        expected_quantity: expected.quantity,
        current_quantity: item.quantity,
        expected_unit_price: expected.unit_price ?? null,
        current_unit_price: apiMoney(unitPrice),
      });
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
        price: apiMoney(baseUnit),
        discountPercent: apiMoney(productDiscount),
        sellerName: product.seller?.shopName ?? null,
        imageUrl: product.media?.[0]?.url ?? null,
        food_configuration: {
          selections: foodConfig.configuration.selections.map((selection) => {
            const metadata = product.foodMetadata && typeof product.foodMetadata === 'object' && !Array.isArray(product.foodMetadata) ? product.foodMetadata as Record<string, any> : {};
            const groups = Array.isArray(metadata.customization_groups) ? metadata.customization_groups : [];
            const group = groups.find((row: any) => row?.id === selection.group_id);
            return { group_id: selection.group_id, group_name: group?.name ?? '', options: selection.option_ids.map((id) => { const option = Array.isArray(group?.options) ? group.options.find((row: any) => row?.id === id) : null; return { option_id: id, name: option?.name ?? '', price: num(option?.price) }; }) };
          }),
          special_instructions: foodConfig.configuration.special_instructions ?? '',
          additional_unit_price: apiMoney(extraUnit),
        },
      },
      quantity: item.quantity,
      unitPrice,
      lineTotal: bestLineTotal,
      grossLineTotal,
      vendorBaseUnitPrice,
      discount: money(grossLineTotal.minus(bestLineTotal)),
      commissionPercent,
      commissionAmount,
      suborderNumber: suborderNumbers.get(ownerKey) ?? '',
    });
  }

  for (const [sellerId, amount] of sellerAmounts) {
    if (amount.foodBusiness && amount.minimum.greaterThan(0) && amount.amount.lessThan(amount.minimum)) {
      throw new ApiError(400, 'MINIMUM_FOOD_ORDER', 'A food shop minimum order amount has not been met.', { seller_id: sellerId, minimum_order_value: apiMoney(amount.minimum), current_amount: apiMoney(amount.amount) });
    }
  }

  if (changes.length) {
    throw new ApiError(409, 'PRICE_CHANGED', 'Prices or quantities changed while you were checking out. Review your cart and try again.', {
      changes,
    });
  }
  return priced;
}

export function planSuborders(lines: PricedLine[], fee: Money): PlannedSuborder[] {
  const groups = new Map<string, PlannedSuborder>();
  for (const line of lines) {
    const ownerKey = line.sellerId ?? 'PLATFORM';
    let group = groups.get(ownerKey);
    if (!group) {
      group = {
        ownerKey,
        ownerType: line.sellerId ? 'SELLER' : 'PLATFORM',
        sellerId: line.sellerId,
        sellerNameSnapshot: line.sellerName,
        suborderNumber: '',
        lines: [],
        itemSubtotal: new Prisma.Decimal(0),
        discount: new Prisma.Decimal(0),
        deliveryFeeAllocated: new Prisma.Decimal(0),
        total: new Prisma.Decimal(0),
      };
      groups.set(ownerKey, group);
    }
    group.lines.push(line);
    group.itemSubtotal = group.itemSubtotal.plus(line.grossLineTotal);
    group.discount = group.discount.plus(line.discount);
  }
  const planned = [...groups.values()];
  planned.forEach((group, index) => {
    // One combined customer delivery fee. Allocate it once for reporting only.
    group.deliveryFeeAllocated = index === 0 ? fee : new Prisma.Decimal(0);
    group.total = money(group.itemSubtotal.minus(group.discount).plus(group.deliveryFeeAllocated));
  });
  return planned;
}

export type StockDemand = { productId: string; variantId: string | null; quantity: number };

/** Existing transaction-safe stock reservation reused by checkout and manual orders. */
export async function reserveStock(
  client: CheckoutClient,
  demands: StockDemand[],
  orderId: string,
  note: string,
  actorId: string | null,
): Promise<void> {
  const grouped = new Map<string, StockDemand>();
  for (const demand of demands) {
    const key = `${demand.productId}|${demand.variantId ?? ''}`;
    const current = grouped.get(key) ?? { ...demand, quantity: 0 };
    current.quantity += demand.quantity;
    grouped.set(key, current);
  }
  for (const demand of grouped.values()) {
    const product = await client.product.findUnique({
      where: { id: demand.productId },
      select: { trackInventory: true },
    });
    if (!product?.trackInventory) continue;
    const reserved = await reserveInventory(client, demand);
    if (!reserved) {
      throw new ApiError(409, 'INSUFFICIENT_STOCK', 'Stock changed while reserving this order. Review availability and try again.', {
        product_id: demand.productId,
        variant_id: demand.variantId,
        requested: demand.quantity,
      });
    }
    await client.inventoryMovement.create({
      data: {
        productId: demand.productId,
        variantId: demand.variantId,
        quantityDelta: -demand.quantity,
        movementType: InventoryMovementType.SALE,
        referenceId: orderId,
        note: note.slice(0, 300),
        actorId,
      },
    });
  }
}

export async function executeCheckout(
  client: CheckoutClient,
  userId: string,
  body: CheckoutBody,
  fingerprint: string,
  orderNumber: string,
): Promise<CheckoutResult> {
  await assertCodEnabled(client);
  const shippingAddress = await shippingSnapshot(client, userId, body);

  const preliminaryGroups = [...new Set(body.items.map((item) => item.product_id))];
  if (preliminaryGroups.length === 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'At least one item is required.');
  }
  const suborderNumbers = new Map<string, string>();
  const sellerIds = await client.product.findMany({
    where: { id: { in: preliminaryGroups } },
    select: { id: true, sellerId: true },
  });
  const sellerIdByProduct = new Map(sellerIds.map((row) => [row.id, row.sellerId]));
  const owners = [...new Set(body.items.map((item) => sellerIdByProduct.get(item.product_id) ?? 'PLATFORM'))];
  owners.forEach((owner, index) => suborderNumbers.set(owner, `${orderNumber}-S${index + 1}`));

  const pricing = await resolveDeliveryPricing(client, body.delivery_lat ?? null, body.delivery_lng ?? null);
  if (body.delivery_quote_token) {
    verifyDeliveryQuote(body.delivery_quote_token, {
      userId,
      lat: body.delivery_lat ?? null,
      lng: body.delivery_lng ?? null,
      pricing,
    });
  } else if (pricing.pricingMode === 'distance') {
    throw new ApiError(
      409,
      'DELIVERY_QUOTE_REQUIRED',
      'Refresh your delivery location to get a current delivery quote.',
      { requires_requote: true },
    );
  }

  let couponPercent: Prisma.Decimal | undefined;
  let couponSellerId: string | null = null;
  let couponPlatformWide = false;
  let couponPromotionId: string | null = null;
  if (body.coupon_code?.trim()) {
    const code = body.coupon_code.trim().toUpperCase();
    const now = new Date();
    const promotion = await client.promotion.findFirst({
      where: {
        couponCode: code,
        status: PromotionStatus.APPROVED,
        targetPlatform: { in: [TargetPlatform.BOTH, TargetPlatform.WEBSITE] },
        OR: [{ startDate: null }, { startDate: { lte: now } }],
        AND: [{ OR: [{ endDate: null }, { endDate: { gte: now } }] }],
      },
      select: {
        id: true,
        sellerId: true,
        isPlatformWide: true,
        discountPercent: true,
        maxUses: true,
        perCustomerLimit: true,
        startDate: true,
        endDate: true,
      },
    });
    if (!promotion || promotion.discountPercent == null) {
      throw new ApiError(400, 'COUPON_INVALID', 'This coupon code is invalid or is not available.');
    }
    if (promotion.startDate && promotion.startDate > now) {
      throw new ApiError(400, 'COUPON_NOT_STARTED', 'This coupon is not valid yet.');
    }
    if (promotion.endDate && promotion.endDate < now) {
      throw new ApiError(400, 'COUPON_EXPIRED', 'This coupon has expired.');
    }
    const eligibleProductIds = await client.product.findMany({
      where: {
        id: { in: body.items.map((item) => item.product_id) },
        ...(promotion.isPlatformWide ? {} : { sellerId: promotion.sellerId }),
      },
      select: { id: true },
    });
    if (!eligibleProductIds.length) {
      throw new ApiError(400, 'COUPON_NOT_APPLICABLE', 'This coupon does not apply to the items in your cart.');
    }
    if (promotion.maxUses != null) {
      const uses = await client.couponRedemption.count({ where: { promotionId: promotion.id } });
      if (uses >= promotion.maxUses) throw new ApiError(409, 'COUPON_LIMIT_REACHED', 'This coupon has reached its usage limit.');
    }
    if (promotion.perCustomerLimit != null) {
      const uses = await client.couponRedemption.count({ where: { promotionId: promotion.id, userId } });
      if (uses >= promotion.perCustomerLimit) throw new ApiError(409, 'COUPON_CUSTOMER_LIMIT_REACHED', 'You have already used this coupon the allowed number of times.');
    }
    couponPromotionId = promotion.id;
    couponPercent = promotion.discountPercent;
    couponSellerId = promotion.sellerId;
    couponPlatformWide = promotion.isPlatformWide;
  }

  const lines = await priceLines(client, userId, body.items, body.expected_lines, suborderNumbers, {
    couponPercent,
    couponSellerId,
    couponPlatformWide,
  });
  const fee = pricing.freeDelivery ? new Prisma.Decimal(0) : pricing.fee;
  const itemSubtotal = sumMoney(lines.map((line) => line.grossLineTotal));
  const discount = sumMoney(lines.map((line) => line.discount));
  const total = money(itemSubtotal.minus(discount).plus(fee));
  const planned = planSuborders(lines, fee);
  planned.forEach((group) => {
    suborderNumbers.set(group.ownerKey, group.suborderNumber || suborderNumbers.get(group.ownerKey) || '');
  });
  for (const line of lines) {
    line.suborderNumber = suborderNumbers.get(line.sellerId ?? 'PLATFORM') ?? '';
  }

  const breakdown: CheckoutResult['breakdown'] = {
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
      suborder_number: suborderNumbers.get(group.ownerKey) ?? '',
      seller_id: group.sellerId,
      item_subtotal: apiMoney(group.itemSubtotal),
      discount_amount: apiMoney(group.discount),
      delivery_fee_allocated: apiMoney(group.deliveryFeeAllocated),
      cod_expected_amount: apiMoney(group.total),
      total: apiMoney(group.total),
      item_count: group.lines.reduce((sum, line) => sum + line.quantity, 0),
    })),
  };

  const createdOrderId = randomUUID();
  const result: CheckoutResult = {
    orderId: createdOrderId,
    orderNumber,
    subtotal: apiMoney(itemSubtotal),
    discountAmount: apiMoney(discount),
    deliveryFee: apiMoney(fee),
    total: apiMoney(total),
    isNewOrder: true,
    breakdown,
  };

  const user = await client.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
  const normalizedPhone = body.customer_phone.startsWith('+') ? body.customer_phone : `+92${body.customer_phone.slice(1)}`;
  const capturedAt = body.delivery_location_captured_at && !Number.isNaN(Date.parse(body.delivery_location_captured_at))
    ? new Date(body.delivery_location_captured_at)
    : null;

  const created = await client.order.create({
    data: {
      id: createdOrderId,
      source: OrderSource.WEBSITE,
      orderNumber,
      platform: 'website',
      customerId: userId,
      customerName: body.customer_name,
      customerPhone: normalizedPhone,
      customerEmail: body.customer_email ?? user.email,
      shippingAddress: shippingAddress as object,
      customerNote: body.customer_note ?? null,
      subtotal: apiMoney(itemSubtotal),
      deliveryFee: apiMoney(fee),
      discountAmount: apiMoney(discount),
      total: apiMoney(total),
      orderStatus: OrderStatus.PENDING_CONFIRMATION,
      paymentMethod: PaymentMethod.COD,
      paymentStatus: PaymentStatus.PENDING,
      deliveryLat: body.delivery_lat ?? null,
      deliveryLng: body.delivery_lng ?? null,
      deliveryLocationName: body.delivery_location_name ?? null,
      deliveryLocationCapturedAt: capturedAt,
      idempotencyKey: body.idempotency_key,
      idempotencyFingerprint: fingerprint,
      idempotencyResponse: result as object,
      pricingBreakdown: breakdown as object,
    },
  });
  result.orderId = createdOrderId;
  if (couponPromotionId) {
    await client.couponRedemption.create({
      data: {
        promotionId: couponPromotionId,
        userId,
        orderId: createdOrderId,
        discountAmount: apiMoney(discount),
      },
    });
  }

  const suborderIds = new Map<string, string>();
  planned.forEach((group) => {
    group.suborderNumber = suborderNumbers.get(group.ownerKey) ?? `${orderNumber}-S${planned.indexOf(group) + 1}`;
  });
  for (const group of planned) {
    const createdSuborder = await client.suborder.create({
      data: {
        orderId: createdOrderId,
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
      },
    });
    suborderIds.set(group.ownerKey, createdSuborder.id);
  }

  for (const line of lines) {
    await client.orderItem.create({
      data: {
        orderId: createdOrderId,
        suborderId: suborderIds.get(line.sellerId ?? 'PLATFORM') ?? null,
        productId: line.productId,
        variantId: line.variantId,
        sellerId: line.sellerId,
        productNameSnapshot: line.name.slice(0, 240),
        skuSnapshot: line.sku?.slice(0, 120) ?? null,
        variantSnapshot: line.variantLabel as object,
        productSnapshot: line.productSnapshot as object,
        quantity: line.quantity,
        unitPrice: apiMoney(line.unitPrice),
        grossLineTotal: apiMoney(line.grossLineTotal),
        discountAmount: apiMoney(line.discount),
        lineTotal: apiMoney(line.lineTotal),
        vendorBasePriceSnapshot: line.sellerId ? apiMoney(line.vendorBaseUnitPrice) : null,
        commissionPercentSnapshot: apiMoney(line.commissionPercent),
        commissionAmountSnapshot: apiMoney(line.commissionAmount),
      },
    });
  }

  await reserveStock(
    client,
    lines.map((line) => ({ productId: line.productId, variantId: line.variantId, quantity: line.quantity })),
    createdOrderId,
    `Website order ${created.orderNumber}`,
    userId,
  );

  await client.paymentTransaction.create({
    data: {
      orderId: createdOrderId,
      provider: 'COD',
      amount: apiMoney(total),
      status: PaymentStatus.PENDING,
      safeMetadata: { platform: 'website', expected_cod_amount: apiMoney(total) },
    },
  });
  await client.notification.create({
    data: {
      userId,
      kind: NotificationKind.ORDER,
      title: 'Order placed',
      body: `Order ${created.orderNumber} has been placed.`,
      relatedOrderId: createdOrderId,
      audience: NotificationAudience.CUSTOMER,
      linkUrl: `/order-confirmation/${created.orderNumber}`,
    },
  });
  const admins = await client.user.findMany({
    where: { roles: { some: { role: 'ADMIN' } } },
    select: { id: true },
  });
  if (admins.length) {
    await client.notification.createMany({
      data: admins.map(({ id }) => ({
        userId: id,
        kind: NotificationKind.ORDER,
        title: 'New order received',
        body: `Order ${created.orderNumber} is awaiting confirmation.`,
        relatedOrderId: createdOrderId,
        audience: NotificationAudience.ADMIN,
        linkUrl: '/admin/orders',
      })),
    });
  }
  await enqueueRealtimeEvent(client, {
    name: 'order.created',
    dedupeKey: `realtime:order.created:${createdOrderId}`,
    audience: NotificationAudience.CUSTOMER,
    userId,
    orderId: createdOrderId,
    payload: { order_id: createdOrderId, order_number: created.orderNumber, status: 'pending_confirmation' },
  });
  await enqueueRealtimeEvent(client, {
    name: 'admin.order.created',
    dedupeKey: `realtime:admin.order.created:${createdOrderId}`,
    audience: NotificationAudience.ADMIN,
    orderId: createdOrderId,
    payload: { order_id: createdOrderId, order_number: created.orderNumber, status: 'pending_confirmation' },
  });
  await client.notificationOutbox.create({
    data: {
      channel: OutboxChannel.EMAIL,
      dedupeKey: `order-placed:${createdOrderId}`,
      recipientUserId: userId,
      recipientEmail: body.customer_email ?? user.email,
      subject: `Order ${created.orderNumber} placed`,
      payload: {
        event: 'order_placed',
        order_id: createdOrderId,
        order_number: created.orderNumber,
        total: apiMoney(total),
        item_count: lines.reduce((sum, line) => sum + line.quantity, 0),
        platform: 'website',
      },
    },
  });

  return { ...result, orderId: createdOrderId };
}

export function newOrderNumber(now = new Date()): string {
  return `JT-${now.toISOString().slice(0, 10).replaceAll('-', '')}-${createHash('sha256').update(`${now.getTime()}-${Math.random()}`).digest('hex').slice(0, 8).toUpperCase()}`;
}
