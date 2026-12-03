import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { Router, type Request } from 'express';
import {
  AuditAction,
  CampaignStatus,
  CaseStatus,
  ConfirmationStatus,
  DeliveryBatchStatus,
  DeliveryStatus,
  DriverApplicationStatus,
  DriverAssignmentStatus,
  DriverEventType,
  FulfillmentAcceptanceStatus,
  HeroStatus,
  InventoryMovementType,
  ManualConsentStatus,
  ManualOrderChannel,
  ManualOrderDraftStatus,
  ModerationStatus,
  NotificationAudience,
  NotificationKind,
  OrderEventAction,
  OrderSource,
  OrderStatus,
  OutboxChannel,
  PaymentMethod,
  PaymentStatus,
  PlatformTakeoverStatus,
  PromotionPosition,
  PromotionStatus,
  PublicationStatus,
  RefundMethod,
  RefundStatus,
  ReviewStatus,
  SellerStatus,
  SenderRole,
  SettlementMethod,
  SupportTicketStatus,
  TargetPlatform,
  VendorBannerRequestStatus,
  VendorFulfillmentStatus,
  VendorPickupStatus,
  Prisma,
} from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { hashOtp, numericCode } from '../modules/auth/crypto';
import { apiMoney } from '../modules/checkout/money';
import { logEvent } from '../modules/logging';
import {
  activeRefundTotal,
  createCaseRefund,
  fingerprint as refundFingerprint,
  listRefundEligibleItems,
  refundMethod,
  refundStatus,
  refundableBalance,
  setRefundMethod,
  updateRefundStatus,
} from '../modules/finance/refunds.service';
import {
  createVendorSettlement,
  financialHistory,
  fingerprint as settlementFingerprint,
  refundDetail,
  settlementCandidates,
  settlementDetail,
  vendorBalances,
} from '../modules/finance/settlements.service';
import {
  convertManualDraft,
  createManualOrder,
  manualFingerprint,
  quoteManualOrder,
  reserveManualStock,
  saveManualDraft,
  updateManualOrder,
  type ManualOrderInput,
} from '../modules/manualOrders/manualOrders.service';
import {
  applyCancellation,
  closeStockReport,
  collectCod,
  consolidateOrder,
  createPlatformTakeover,
  getReplacementQuote,
  markPickupCollected,
  recordCustomerConfirmation,
  recordEvent,
  recordFulfillmentAcceptance,
  reportOutOfStock,
  reviewCancellationRequest,
  transitionOrder,
  transitionSuborder,
  type Actor,
} from '../modules/orderManagement/orderManagement.service';
import { enqueueStorageCleanup, processCleanupJobs, productMediaBucket } from '../modules/storage/cleanup';
import { assertNotProtected } from '../config/protectedIds';
import { availableQuantity, setPhysicalStock } from '../modules/inventory/inventory.service';
import { requireAdmin } from '../middleware/admin';
import { ApiError } from '../middleware/errorHandler';
import { validate } from '../middleware/validate';
import { saveBase64Upload, removeUpload, uploadSignature } from '../modules/storage/localStorage';
import { asyncHandler } from '../utils/asyncHandler';
import { codeFromName, slugify, variantCode, withUniqueSuffix } from '../utils/slug';

const router = Router();
router.use(requireAdmin);

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const MODEL_NAMES = new Set([
  'user', 'sellerProfile', 'product', 'productMedia', 'productVariant', 'inventory',
  'inventoryMovement', 'category', 'homepageHero', 'promotion', 'productCampaign',
  'productCampaignItem', 'review', 'productDeletionRequest', 'order', 'orderItem',
  'paymentTransaction', 'adminOrderNote', 'orderCancellationRequest', 'orderEvent', 'stockUnavailableReport', 'platformTakeover', 'vendorPickup',
  'deliveryBatch', 'deliveryBatchOrder', 'driverApplication', 'driverAssignment',
  'driverEvent', 'customerDriverAccess', 'deliveryOtpSecret', 'case', 'refundRecord',
  'settlementBatch', 'settlementItem', 'supportTicket', 'supportMessage', 'notification',
  'pushToken', 'notificationOutbox', 'auditLog', 'storageObject', 'appSetting',
]);

function model(name: string): any {
  if (!MODEL_NAMES.has(name)) throw new ApiError(400, 'INVALID_RESOURCE', 'The resource is not supported.');
  return (prisma as any)[name];
}

function actor(req: Express.Request): string {
  return req.auth!.userId;
}

function adminActor(req: Express.Request): Actor {
  return { id: req.auth!.userId, role: 'ADMIN' };
}

function requestKey(req: Request): string | undefined {
  const fromBody = body(req)?.idempotency_key;
  if (typeof fromBody === 'string' && fromBody.trim().length >= 8) return fromBody.trim().slice(0, 120);
  const fromHeader = req.header('idempotency-key');
  return fromHeader && fromHeader.trim().length >= 8 ? fromHeader.trim().slice(0, 120) : undefined;
}

function body(req: Express.Request): any {
  return (req.parsed as { body: unknown } | undefined)?.body ?? (req as any).body;
}

function query(req: Express.Request): Record<string, any> {
  return (req.parsed as { query: Record<string, any> } | undefined)?.query ?? (req as any).query ?? {};
}

function params(req: Express.Request): Record<string, any> {
  return (req.parsed as { params: Record<string, any> } | undefined)?.params ?? (req as any).params ?? {};
}

function num(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function upper(value: unknown): string | undefined {
  return typeof value === 'string' ? value.toUpperCase() : undefined;
}

function lower(value: unknown): string | null {
  return typeof value === 'string' ? value.toLowerCase() : null;
}

function jsonValue(value: unknown): Prisma.InputJsonValue {
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as Prisma.InputJsonValue;
    } catch {
      // Plain strings are valid JSON values too. Keep text settings and labels
      // as strings instead of rejecting them as malformed serialized JSON.
      return value;
    }
  }
  return (value ?? {}) as Prisma.InputJsonValue;
}

function snake(key: string): string {
  return key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
}

function decimalNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function isDecimal(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  return (value as any).constructor?.name === 'Decimal'
    || (typeof (value as any).toFixed === 'function' && typeof (value as any).toNumber === 'function');
}

function serialize(value: unknown): any {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'bigint') return Number(value);
  if (isDecimal(value)) return Number(value.toString());
  if (Array.isArray(value)) return value.map(serialize);
  if (typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      output[snake(key)] = serialize(item);
    }
    return output;
  }
  return value;
}

async function uniqueProductSlug(desired: string, ignoreId?: string): Promise<string> {
  const base = slugify(desired, 'product').slice(0, 240);
  let candidate = base;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const existing = await prisma.product.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!existing || existing.id === ignoreId) return candidate;
    candidate = withUniqueSuffix(base, 240);
  }
  return withUniqueSuffix(base, 240, 10);
}

async function uniqueCategorySlug(desired: string, ignoreId?: string): Promise<string> {
  const base = slugify(desired, 'category').slice(0, 160);
  let candidate = base;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const existing = await prisma.category.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!existing || existing.id === ignoreId) return candidate;
    candidate = withUniqueSuffix(base, 160);
  }
  return withUniqueSuffix(base, 160, 10);
}

function generatedSku(name: unknown): string | undefined {
  return codeFromName(name) || undefined;
}

function paging(q: Record<string, any>, defaultSize = 20) {
  const page = Math.max(0, Math.trunc(num(q.page, 0)));
  const pageSize = Math.min(100, Math.max(1, Math.trunc(num(q.page_size, defaultSize))));
  return { page, pageSize, skip: page * pageSize, take: pageSize };
}

function contains(value: unknown): Prisma.StringFilter | undefined {
  return typeof value === 'string' && value.trim() ? { contains: value.trim() } : undefined;
}

async function audit(actorId: string, action: AuditAction, entity: string, entityId: string, details: Prisma.InputJsonObject = {}) {
  await prisma.auditLog.create({ data: { actorId, action, entity, entityId, details } });
  logEvent({
    eventType: `admin.${entity.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase()}.${String(action).toLowerCase()}`,
    category: 'audit',
    severity: 'info',
    actorId,
    actorType: 'admin',
    entityType: entity,
    entityId,
    action: String(action).toLowerCase(),
    status: 'success',
    metadata: details as Record<string, unknown>,
  });
}

async function assertAssignableDriver(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  await tx.$queryRaw`SELECT \`id\` FROM \`DriverApplication\` WHERE \`userId\` = ${userId} FOR UPDATE`;
  const application = await tx.driverApplication.findUnique({
    where: { userId },
    select: {
      status: true,
      isAvailable: true,
      user: {
        select: {
          status: true,
          roles: { where: { role: 'DRIVER' }, select: { role: true } },
        },
      },
    },
  });
  if (
    !application ||
    application.status !== DriverApplicationStatus.APPROVED ||
    !application.isAvailable ||
    application.user.status !== 'ACTIVE' ||
    application.user.roles.length === 0
  ) {
    throw new ApiError(403, 'DRIVER_NOT_APPROVED', 'An active, approved Driver account is required.');
  }
}

async function lockEligibleDeliveryOrder(tx: Prisma.TransactionClient, orderId: string): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ orderStatus: OrderStatus }>>`
    SELECT \`orderStatus\` FROM \`Order\` WHERE \`id\` = ${orderId} FOR UPDATE
  `;
  if (!rows.length) throw new ApiError(404, 'NOT_FOUND', 'Order not found.');
  if (new Set<OrderStatus>([OrderStatus.CANCELLED, OrderStatus.FAILED, OrderStatus.RETURNED, OrderStatus.DELIVERED]).has(rows[0].orderStatus)) {
    throw new ApiError(409, 'INVALID_ORDER_STATUS', 'Cancelled or completed orders cannot be assigned for delivery.');
  }
}

async function paged(name: string, args: Record<string, any>, q: Record<string, any>, defaultSize = 20) {
  const { page, pageSize, skip, take } = paging(q, defaultSize);
  const where = args.where ?? {};
  const [rows, count] = await Promise.all([
    model(name).findMany({ ...args, skip, take }),
    model(name).count({ where }),
  ]);
  return { page, page_size: pageSize, count, items: serialize(rows) };
}

function idParam(req: Express.Request, key = 'id'): string {
  const value = String(params(req)[key] ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(value)) throw new ApiError(400, 'VALIDATION_ERROR', 'The resource ID is not valid.');
  return value;
}

function requiredText(value: unknown, field: string, max = 1000): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new ApiError(400, 'VALIDATION_ERROR', `${field} is required.`);
  }
  return value.trim().slice(0, max);
}

function optionalText(value: unknown, max = 1000): string | null {
  if (value === null || value === undefined || value === '') return null;
  return String(value).slice(0, max);
}

function signedUrl(bucket: string, key: string, issuer = 'jtbazar-file'): string {
  const token = jwt.sign({ bucket, path: key }, env.JWT_ACCESS_SECRET, { expiresIn: '10m', issuer });
  return `/files/signed?bucket=${encodeURIComponent(bucket)}&path=${encodeURIComponent(key)}&token=${encodeURIComponent(token)}`;
}

function privatePath(bucket: string, key: string): string {
  if (!/^[0-9a-f-]{36}\/[^/]+$/i.test(key)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'The file path is not valid.');
  }
  return `${bucket}/${key}`;
}

const genericListSchema = z.object({
  query: z.object({
    search: z.string().optional(),
    status: z.string().optional(),
    page: z.coerce.number().int().min(0).optional(),
    page_size: z.coerce.number().int().min(1).max(100).optional(),
  }).passthrough(),
}).passthrough();

// ---------------------------------------------------------------------------
// Dashboard / finance / reports
// ---------------------------------------------------------------------------

function getRevenuePeriod(q: Record<string, any>) {
  const period = String(q.period ?? 'mtd').toLowerCase();
  const now = new Date();
  let from: Date;
  let periodLabel: string;

  switch (period) {
    case 'mtd':
      from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      periodLabel = 'mtd';
      break;
    case 'last_30_days':
      from = new Date(Date.now() - 30 * 86400000);
      periodLabel = 'last 30 days';
      break;
    case 'ytd':
      from = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
      periodLabel = 'ytd';
      break;
    case 'custom':
      const days = Math.min(365, Math.max(1, Math.trunc(num(q.days, 30))));
      from = new Date(Date.now() - days * 86400000);
      periodLabel = `${days} days`;
      break;
    default:
      from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      periodLabel = 'mtd';
  }

  return { from, periodLabel };
}

router.get(
  '/overview',
  asyncHandler(async (req, res) => {
    const q = query(req);
    const now = new Date();
    const { from, periodLabel } = getRevenuePeriod(q);
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const [orders, products, customers, vendors, pendingVendors, pendingProducts, openCases, openTickets, lowStock, monthOrders, refunds, settlements, activeCategories, publishedProducts, pendingOrders, openOrders, paidDeliveredOrders] = await Promise.all([
      prisma.order.count(),
      prisma.product.count(),
      prisma.user.count({ where: { roles: { some: { role: 'CUSTOMER' } } } }),
      prisma.sellerProfile.count({ where: { status: SellerStatus.APPROVED } }),
      prisma.sellerProfile.count({ where: { status: SellerStatus.PENDING } }),
      prisma.product.count({ where: { moderationStatus: ModerationStatus.PENDING_REVIEW } }),
      prisma.case.count({ where: { status: { in: [CaseStatus.OPEN, CaseStatus.SELLER_RESPONDED, CaseStatus.UNDER_REVIEW] } } }),
      prisma.supportTicket.count({ where: { status: { in: [SupportTicketStatus.OPEN, SupportTicketStatus.IN_PROGRESS] } } }),
      prisma.inventory.count({ where: { OR: [{ quantity: { lte: 5 } }] } }),
      prisma.order.findMany({ where: { createdAt: { gte: from } }, select: { total: true, subtotal: true, deliveryFee: true, discountAmount: true, orderStatus: true } }),
      prisma.refundRecord.findMany({ where: { status: RefundStatus.PENDING }, select: { amount: true } }),
      prisma.settlementItem.findMany({ select: { payoutAmount: true, commissionAmount: true } }),
      prisma.category.count({ where: { isActive: true } }),
      prisma.product.count({ where: { publicationStatus: PublicationStatus.PUBLISHED, moderationStatus: ModerationStatus.APPROVED, vendorHidden: false } }),
      prisma.order.count({ where: { orderStatus: { in: [OrderStatus.PENDING, OrderStatus.PENDING_CONFIRMATION] } } }),
      prisma.order.count({ where: { orderStatus: { notIn: [OrderStatus.DELIVERED, OrderStatus.FAILED, OrderStatus.RETURNED, OrderStatus.CANCELLED, OrderStatus.PARTIALLY_CANCELLED] } } }),
      prisma.order.findMany({ where: { orderStatus: OrderStatus.DELIVERED, paymentStatus: PaymentStatus.PAID, paymentMethod: { in: [PaymentMethod.BANK_TRANSFER, PaymentMethod.CARD] } }, select: { total: true } }),
    ]);
    const revenue = monthOrders.filter((order) => order.orderStatus !== OrderStatus.CANCELLED)
      .reduce((sum, order) => sum + num(order.total), 0);
    res.json({
      total_orders: orders,
      total_products: products,
      published_products: publishedProducts,
      active_categories: activeCategories,
      pending_orders: pendingOrders,
      open_orders: openOrders,
      paid_delivered_value: paidDeliveredOrders.reduce((sum, row) => sum + num(row.total), 0),
      total_customers: customers,
      total_vendors: vendors,
      pending_vendor_approvals: pendingVendors,
      pending_vendor_products: pendingProducts,
      open_cases: openCases,
      open_tickets: openTickets,
      low_stock_items: lowStock,
      revenue_period: periodLabel,
      revenue,
      pending_refunds: refunds.reduce((sum, row) => sum + num(row.amount), 0),
      vendor_payable: settlements.reduce((sum, row) => sum + num(row.payoutAmount), 0),
      commission_earned: settlements.reduce((sum, row) => sum + num(row.commissionAmount), 0),
    });
  }),
);

router.get(
  '/finance-summary',
  asyncHandler(async (req, res) => {
    const q = query(req);
    const days = Math.min(365, Math.max(1, Math.trunc(num(q.days, 30))));
    const from = new Date(Date.now() - days * 86400000);
    const orders = await prisma.order.findMany({
      where: { createdAt: { gte: from } },
      select: { total: true, orderStatus: true, paymentStatus: true, createdAt: true },
    });
    const collected = orders.filter((order) => order.paymentStatus === PaymentStatus.PAID)
      .reduce((sum, order) => sum + num(order.total), 0);
    res.json({
      days,
      collected_sales: collected,
      gross_sales: orders.reduce((sum, order) => sum + num(order.total), 0),
      cancelled_orders: orders.filter((order) => order.orderStatus === OrderStatus.CANCELLED).length,
      paid_orders: orders.filter((order) => order.paymentStatus === PaymentStatus.PAID).length,
      generated_at: new Date().toISOString(),
    });
  }),
);

router.get(
  '/reports/export',
  validate(genericListSchema),
  asyncHandler(async (req, res) => {
    const q = query(req);
    const allowed = new Set(['orders', 'products', 'customers', 'seller_profiles', 'inventory', 'refund_records', 'settlement_batches', 'settlement_items', 'audit_logs']);
    const entity = String(q.entity ?? 'orders');
    if (!allowed.has(entity)) throw new ApiError(400, 'VALIDATION_ERROR', 'The report entity is not supported.');
    const map: Record<string, string> = {
      orders: 'order', products: 'product', customers: 'user', seller_profiles: 'sellerProfile',
      inventory: 'inventory', refund_records: 'refundRecord', settlement_batches: 'settlementBatch',
      settlement_items: 'settlementItem', audit_logs: 'auditLog',
    };
    const result = await paged(map[entity], { orderBy: { createdAt: 'desc' } }, q, 1000);
    res.json({ ...result, truncated: result.page_size * (result.page + 1) >= 50000 });
  }),
);

// ---------------------------------------------------------------------------
// Products, categories, variants, images, inventory
// ---------------------------------------------------------------------------

const productInputSchema = z.object({
  body: z.object({
    id: z.string().uuid().optional(),
    name: z.string().min(1).max(240),
    slug: z.string().max(240).optional(),
    sku: z.string().max(120).nullable().optional(),
    category_id: z.string().uuid().nullable().optional(),
    seller_id: z.string().uuid().nullable().optional(),
    price: z.coerce.number().positive().max(1_000_000),
    vendor_base_price: z.coerce.number().min(0).optional(),
    commission_percent: z.coerce.number().min(0).max(100).optional(),
    currency: z.string().max(3).optional(),
    short_description: z.string().max(500).optional(),
    description: z.string().nullable().optional(),
    specifications: z.unknown().optional(),
    dimensions: z.unknown().optional(),
    food_metadata: z.unknown().optional(),
    publication_status: z.enum(['draft', 'published', 'archived']).optional(),
    moderation_status: z.enum(['pending_review', 'approved', 'rejected', 'hidden', 'archived']).optional(),
    is_featured: z.boolean().optional(),
    track_inventory: z.boolean().optional(),
    discount_percent: z.coerce.number().min(0).max(100).optional(),
    supplier_cost: z.coerce.number().min(0).nullable().optional(),
    fulfillment_expense: z.coerce.number().min(0).optional(),
    minimum_profit: z.coerce.number().optional(),
    is_daily_item: z.boolean().optional(),
    daily_available_quantity: z.coerce.number().int().min(0).optional(),
    daily_status: z.enum(['available', 'not_today', 'coming_soon']).optional(),
    food_selling_unit: z.string().max(20).nullable().optional(),
    food_unit_price: z.coerce.number().min(0).nullable().optional(),
    food_quantity_increment: z.coerce.number().int().nullable().optional(),
    food_minimum_quantity: z.coerce.number().int().nullable().optional(),
    food_product_type: z.string().max(80).nullable().optional(),
    daily_minimum_quantity: z.coerce.number().int().optional(),
    daily_available_on: z.string().nullable().optional(),
    weight_grams: z.coerce.number().int().nullable().optional(),
    vendor_hidden: z.boolean().optional(),
    stock_verification_status: z.enum(['unverified', 'verified', 'stale', 'paused']).optional(),
    seo_title: z.string().max(200).nullable().optional(),
    seo_description: z.string().max(500).nullable().optional(),
  }).passthrough(),
}).passthrough();

const productPatchSchema = z.object({
  body: productInputSchema.shape.body.partial().passthrough(),
}).passthrough();

function productData(b: any): Record<string, any> {
  const data: Record<string, any> = {};
  const textFields: Record<string, string> = {
    name: 'name', slug: 'slug', sku: 'sku', short_description: 'shortDescription',
    description: 'description', currency: 'currency', food_selling_unit: 'foodSellingUnit',
    food_product_type: 'foodProductType', seo_title: 'seoTitle', seo_description: 'seoDescription',
  };
  for (const [key, target] of Object.entries(textFields)) {
    if (b[key] !== undefined) data[target] = b[key] === '' ? null : b[key];
  }
  for (const key of ['category_id', 'seller_id']) {
    if (b[key] !== undefined) data[key === 'category_id' ? 'categoryId' : 'sellerId'] = b[key] || null;
  }
  const numberFields: Record<string, string> = {
    price: 'price', vendor_base_price: 'vendorBasePrice', commission_percent: 'commissionPercent',
    discount_percent: 'discountPercent', supplier_cost: 'supplierCost',
    fulfillment_expense: 'fulfillmentExpense', minimum_profit: 'minimumProfit',
    daily_available_quantity: 'dailyAvailableQuantity', daily_minimum_quantity: 'dailyMinimumQuantity',
    food_unit_price: 'foodUnitPrice', food_quantity_increment: 'foodQuantityIncrement',
    food_minimum_quantity: 'foodMinimumQuantity', weight_grams: 'weightGrams',
  };
  for (const [key, target] of Object.entries(numberFields)) {
    if (b[key] !== undefined) data[target] = b[key];
  }
  if (data.vendorBasePrice === undefined && data.price !== undefined) data.vendorBasePrice = data.price;
  const enumFields: Record<string, [string, string]> = {
    publication_status: ['publicationStatus', 'PublicationStatus'],
    moderation_status: ['moderationStatus', 'ModerationStatus'],
    daily_status: ['dailyStatus', 'DailyStatus'],
    stock_verification_status: ['stockVerificationStatus', 'StockVerificationStatus'],
  };
  for (const [key, [target]] of Object.entries(enumFields)) {
    if (b[key] !== undefined) data[target] = upper(b[key]);
  }
  if (b.daily_available_on !== undefined) {
    data.dailyAvailableOn = b.daily_available_on ? new Date(b.daily_available_on) : null;
  }
  const boolFields: Record<string, string> = {
    is_featured: 'isFeatured', track_inventory: 'trackInventory', is_daily_item: 'isDailyItem',
    vendor_hidden: 'vendorHidden',
  };
  for (const [key, target] of Object.entries(boolFields)) {
    if (b[key] !== undefined) data[target] = b[key] === true;
  }
  for (const key of ['specifications', 'dimensions', 'food_metadata']) {
    if (b[key] !== undefined) {
      data[key === 'food_metadata' ? 'foodMetadata' : key] = jsonValue(b[key]);
    }
  }
  return data;
}

router.get(
  '/products/hot-deal-options',
  validate(genericListSchema),
  asyncHandler(async (req, res) => {
    const q = query(req);
    const search = contains(q.search);
    res.json(await paged('product', {
      where: {
        ...(search ? { OR: [{ name: search }, { slug: search }, { sku: search }] } : {}),
        sellerId: null,
        publicationStatus: { not: PublicationStatus.ARCHIVED },
      },
      include: { category: { select: { name: true } }, inventories: true, media: { where: { kind: 'IMAGE' }, take: 1 } },
      orderBy: { createdAt: 'desc' },
    }, q));
  }),
);

router.patch(
  '/products/hot-deal',
  validate(z.object({ body: z.object({ product_ids: z.array(z.string().uuid()).min(1), discount_percent: z.coerce.number().min(0).max(100) }) }).passthrough()),
  asyncHandler(async (req, res) => {
    const b = body(req);
    const result = await prisma.product.updateMany({
      where: { id: { in: b.product_ids }, sellerId: null },
      data: { discountPercent: b.discount_percent },
    });
    await audit(actor(req), AuditAction.UPDATE, 'Product', 'bulk', { count: result.count, discount_percent: b.discount_percent });
    res.json({ updated: result.count });
  }),
);

router.get(
  '/products',
  validate(genericListSchema),
  asyncHandler(async (req, res) => {
    const q = query(req);
    const search = contains(q.search);
    const where: Record<string, any> = {
      ...(search ? { OR: [{ name: search }, { slug: search }, { sku: search }] } : {}),
      ...(q.seller_id ? { sellerId: q.seller_id } : q.platform_only === 'true' || q.platform_only === true ? { sellerId: null } : q.platform_only === 'false' || q.platform_only === false ? { sellerId: { not: null } } : {}),
      ...(q.category_id ? { categoryId: q.category_id } : {}),
      ...(q.moderation_status ? { moderationStatus: upper(q.moderation_status) } : {}),
      ...(q.publication_status ? { publicationStatus: upper(q.publication_status) } : {}),
    };
    res.json(await paged('product', {
      where,
      include: {
        category: { select: { name: true } },
        seller: { select: { shopName: true } },
        inventories: { select: { quantity: true } },
        media: { where: { kind: 'IMAGE' }, orderBy: { sortOrder: 'asc' }, take: 1 },
      },
      orderBy: { createdAt: 'desc' },
    }, q));
  }),
);

router.get(
  '/products/:id',
  asyncHandler(async (req, res) => {
    const product = await prisma.product.findUnique({
      where: { id: idParam(req) },
      include: {
        category: true, seller: true, variants: { orderBy: { sortOrder: 'asc' } },
        media: { orderBy: { sortOrder: 'asc' } }, inventories: true,
      },
    });
    if (!product) throw new ApiError(404, 'NOT_FOUND', 'Product not found.');
    res.json(serialize(product));
  }),
);

router.post(
  '/products',
  validate(productInputSchema),
  asyncHandler(async (req, res) => {
    const b = { ...body(req) };
    b.slug = await uniqueProductSlug(String(b.slug ?? '').trim() || String(b.name));
    if (!String(b.sku ?? '').trim()) b.sku = generatedSku(b.name) ?? null;
    const product = await prisma.$transaction(async (tx) => {
      const created = await tx.product.create({ data: productData(b) as Prisma.ProductCreateInput });
      await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.INSERT, entity: 'Product', entityId: created.id, details: { name: created.name } } });
      return created;
    });
    res.status(201).json(serialize(product));
  }),
);

router.patch(
  '/products/:id',
  validate(productPatchSchema),
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const existing = await prisma.product.findUnique({ where: { id }, select: { id: true, sellerId: true } });
    if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Product not found.');
    const b = { ...body(req) };
    const submittedSellerId = b?.seller_id;
    if (submittedSellerId !== undefined && submittedSellerId !== existing.sellerId) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Product seller ownership cannot be changed here.');
    }
    if (b.slug !== undefined) b.slug = await uniqueProductSlug(String(b.slug).trim() || String(b.name ?? ''), id);
    if (b.sku !== undefined && !String(b.sku ?? '').trim() && b.name) b.sku = generatedSku(b.name) ?? null;
    const product = await prisma.$transaction(async (tx) => {
      const updated = await tx.product.update({ where: { id }, data: productData(b) as Prisma.ProductUpdateInput });
      await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'Product', entityId: id, details: { name: updated.name } } });
      return updated;
    });
    res.json(serialize(product));
  }),
);

router.patch(
  '/products/:id/status',
  validate(z.object({ body: z.object({ publication_status: z.enum(['draft', 'published', 'archived']) }) }).passthrough()),
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const status = upper(body(req).publication_status) as PublicationStatus;
    const product = await prisma.$transaction(async (tx) => {
      const updated = await tx.product.update({ where: { id }, data: { publicationStatus: status } });
      await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'Product', entityId: id, details: { publication_status: lower(status) } } });
      return updated;
    });
    res.json(serialize(product));
  }),
);

router.patch(
  '/products/:id/moderation',
  validate(z.object({ body: z.object({
    moderation_status: z.enum(['pending_review', 'approved', 'rejected', 'hidden', 'archived']),
    reason: z.string().max(1000).optional(),
    publish_on_unhide: z.boolean().optional(),
  }) }).passthrough()),
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const b = body(req);
    const status = upper(b.moderation_status) as ModerationStatus;
    const product = await prisma.$transaction(async (tx) => {
      const updated = await tx.product.update({
        where: { id },
        data: {
          moderationStatus: status,
          moderationReason: optionalText(b.reason, 1000),
          moderatedById: actor(req),
          moderatedAt: new Date(),
          ...(status === ModerationStatus.APPROVED && b.publish_on_unhide === true
            ? { publicationStatus: PublicationStatus.PUBLISHED } : {}),
        },
      });
      await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'ProductModeration', entityId: id, details: { status: lower(status), reason: optionalText(b.reason, 1000) } } });
      return updated;
    });
    res.json(serialize(product));
  }),
);

function expectedUpdateDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) throw new ApiError(400, 'VALIDATION_ERROR', 'The variant version is not valid.');
  return date;
}

const adminVariantWriteSchema = z.object({
  body: z.object({
    product_id: z.string().uuid().optional(),
    expected_updated_at: z.string().nullable().optional(),
    option_label: z.string().min(1).max(80),
    option_value: z.string().min(1).max(120),
    sku: z.string().max(120).nullable().optional(),
    price_override: z.coerce.number().positive().max(1_000_000),
    attributes: z.record(z.string(), z.unknown()).optional(),
    image_url: z.string().max(512).nullable().optional(),
    is_active: z.boolean().optional(),
    sort_order: z.coerce.number().int().optional(),
  }).passthrough(),
}).passthrough();

function adminVariantData(item: Record<string, any>) {
  return {
    optionLabel: requiredText(item.option_label, 'option_label', 80),
    optionValue: requiredText(item.option_value, 'option_value', 120),
    sku: optionalText(item.sku, 120),
    priceOverride: num(item.price_override, 0),
    attributes: jsonValue(item.attributes ?? {}),
    isActive: item.is_active ?? true,
    sortOrder: num(item.sort_order, 0),
    imageUrl: optionalText(item.image_url, 512),
  };
}

async function enqueueProductMediaCleanup(
  tx: Prisma.TransactionClient,
  productId: string,
  ownerUserId: string,
): Promise<number> {
  const media = await tx.productMedia.findMany({
    where: { productId },
    select: { storageKey: true, url: true, kind: true },
  });
  const files = media
    .filter((row) => Boolean(row.storageKey))
    .map((row) => ({
      bucket: productMediaBucket(row.kind),
      storageKey: row.storageKey,
      publicUrl: row.url,
      ownerUserId,
    }));
  await enqueueStorageCleanup(tx, files);
  return files.length;
}

async function runCleanupAfterCommit(): Promise<void> {
  await processCleanupJobs().catch((error) => {
    console.error('[storage-cleanup] post-commit batch failed', error instanceof Error ? error.message : error);
  });
}

router.delete(
  '/products/:id',
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    let cleanupCount = 0;
    await prisma.$transaction(async (tx) => {
      cleanupCount = await enqueueProductMediaCleanup(tx, id, actor(req));
      await tx.productDeletionRequest.updateMany({
        where: { productId: id, status: 'PENDING' },
        data: { status: 'APPROVED', reviewedById: actor(req), reviewedAt: new Date() },
      });
      await tx.product.delete({ where: { id } });
      await tx.auditLog.create({
        data: {
          actorId: actor(req),
          action: AuditAction.DELETE,
          entity: 'Product',
          entityId: id,
          details: { cleanup_files: cleanupCount },
        },
      });
    });
    if (cleanupCount) await runCleanupAfterCommit();
    res.status(204).send();
  }),
);

router.post(
  '/products/:id/variants',
  validate(adminVariantWriteSchema),
  asyncHandler(async (req, res) => {
    const productId = idParam(req);
    const b = body(req);
    const product = await prisma.product.findUnique({ where: { id: productId }, select: { id: true, name: true, sku: true } });
    if (!product) throw new ApiError(404, 'NOT_FOUND', 'Product not found.');
    const variantData = adminVariantData(b);
    if (!variantData.sku) variantData.sku = variantCode(product.sku || codeFromName(product.name), variantData.optionLabel, variantData.optionValue);
    const saved = await prisma.$transaction(async (tx) => {
      const row = await tx.productVariant.create({ data: { productId, ...variantData } });
      await tx.auditLog.create({
        data: { actorId: actor(req), action: AuditAction.INSERT, entity: 'ProductVariant', entityId: row.id, details: { product_id: productId } },
      });
      return row;
    });
    res.status(201).json(serialize(saved));
  }),
);

router.patch(
  '/products/variants/:id',
  validate(adminVariantWriteSchema),
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const b = body(req);
    const productId = String(b.product_id ?? '');
    if (!productId) throw new ApiError(400, 'VALIDATION_ERROR', 'product_id is required.');
    const [existing, product] = await Promise.all([
      prisma.productVariant.findFirst({ where: { id, productId }, select: { id: true } }),
      prisma.product.findUnique({ where: { id: productId }, select: { name: true, sku: true } }),
    ]);
    if (!existing || !product) throw new ApiError(404, 'NOT_FOUND', 'Variant not found for this product.');
    const expected = expectedUpdateDate(b.expected_updated_at);
    const variantData = adminVariantData(b);
    if (!variantData.sku) variantData.sku = variantCode(product.sku || codeFromName(product.name), variantData.optionLabel, variantData.optionValue);
    const saved = await prisma.$transaction(async (tx) => {
      const result = await tx.productVariant.updateMany({
        where: { id, productId, ...(expected ? { updatedAt: expected } : {}) },
        data: variantData,
      });
      if (!result.count) {
        const current = await tx.productVariant.findFirst({ where: { id }, select: { productId: true, updatedAt: true } });
        if (!current || current.productId !== productId) throw new ApiError(404, 'NOT_FOUND', 'Variant not found for this product.');
        throw new ApiError(409, 'CONFLICT', 'This variant changed while you were editing it. Refresh and try again.');
      }
      const row = await tx.productVariant.findUnique({ where: { id } });
      await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'ProductVariant', entityId: id } });
      return row;
    });
    res.json(serialize(saved));
  }),
);

router.patch(
  '/products/variants/:id/deactivate',
  validate(z.object({ body: z.object({
    product_id: z.string().uuid(),
    expected_updated_at: z.string().nullable().optional(),
  }).passthrough() }).passthrough()),
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const b = body(req);
    const productId = String(b.product_id);
    const existing = await prisma.productVariant.findFirst({ where: { id, productId }, select: { id: true } });
    if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Variant not found for this product.');
    const expected = expectedUpdateDate(b.expected_updated_at);
    await prisma.$transaction(async (tx) => {
      const result = await tx.productVariant.updateMany({
        where: { id, productId, ...(expected ? { updatedAt: expected } : {}) },
        data: { isActive: false },
      });
      if (!result.count) {
        const current = await tx.productVariant.findFirst({ where: { id }, select: { productId: true, updatedAt: true } });
        if (!current || current.productId !== productId) throw new ApiError(404, 'NOT_FOUND', 'Variant not found for this product.');
        throw new ApiError(409, 'CONFLICT', 'This variant changed while you were editing it. Refresh and try again.');
      }
      await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'ProductVariant', entityId: id, details: { is_active: false } } });
    });
    res.status(204).send();
  }),
);

const imageUploadSchema = z.object({
  body: z.object({
    product_id: z.string().uuid(),
    file_name: z.string().min(1).max(180),
    mime_type: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
    base64: z.string().min(1),
    alt_text: z.string().max(300).optional(),
    is_primary: z.boolean().optional(),
  }).passthrough(),
}).passthrough();

router.post(
  '/products/:id/images',
  validate(imageUploadSchema),
  asyncHandler(async (req, res) => {
    const productId = idParam(req);
    const b = body(req);
    if (b.product_id !== productId) throw new ApiError(400, 'VALIDATION_ERROR', 'Product ID mismatch.');
    const key = `${randomUUID()}/${b.file_name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const uploaded = await saveBase64Upload('product-images', key, b.base64, b.mime_type, 5 * 1024 * 1024);
    const media = await prisma.$transaction(async (tx) => {
      if (b.is_primary === true) await tx.productMedia.updateMany({ where: { productId }, data: { isPrimary: false } });
      const row = await tx.productMedia.create({
        data: {
          productId, kind: 'IMAGE', url: uploaded.url, storageKey: uploaded.url.replace('/files/product-images/', ''),
          altText: b.alt_text ?? '', isPrimary: b.is_primary === true,
          sortOrder: (await tx.productMedia.count({ where: { productId } })) + 1,
        },
      });
      await tx.storageObject.create({ data: { bucket: 'product-images', storageKey: uploaded.key, publicUrl: uploaded.url, ownerUserId: actor(req), checksum: uploadSignature(b.base64), mimeType: b.mime_type, sizeBytes: BigInt(Buffer.from(b.base64, 'base64').length) } });
      await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.INSERT, entity: 'ProductMedia', entityId: row.id, details: { product_id: productId } } });
      return row;
    });
    res.status(201).json(serialize(media));
  }),
);

router.delete(
  '/products/images/:id',
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const media = await prisma.productMedia.findUnique({ where: { id } });
    if (!media) throw new ApiError(404, 'NOT_FOUND', 'Image not found.');
    await prisma.$transaction(async (tx) => {
      await tx.productMedia.delete({ where: { id } });
      await enqueueStorageCleanup(tx, [{
        bucket: productMediaBucket(media.kind),
        storageKey: media.storageKey,
        publicUrl: media.url,
        ownerUserId: actor(req),
      }]);
      await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.DELETE, entity: 'ProductMedia', entityId: id } });
    });
    await runCleanupAfterCommit();
    res.status(204).send();
  }),
);

router.patch(
  '/products/images/sort',
  validate(z.object({ body: z.object({
    product_id: z.string().uuid(), ids: z.array(z.string().uuid()).min(1).max(20),
  }) }).passthrough()),
  asyncHandler(async (req, res) => {
    const ids = body(req).ids as string[];
    const productId = String(body(req).product_id);
    const rows = await prisma.productMedia.findMany({ where: { id: { in: ids } }, select: { id: true, productId: true } });
    if (rows.length !== ids.length || rows.some((row) => row.productId !== productId)) {
      throw new ApiError(404, 'NOT_FOUND', 'One or more images could not be found for this product.');
    }
    await prisma.$transaction([
      ...ids.map((id, index) => prisma.productMedia.update({
        where: { id },
        data: { sortOrder: index, isPrimary: index === 0 },
      })),
      prisma.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'ProductMedia', entityId: 'sort', details: { count: ids.length } } }),
    ]);
    res.json({ updated: ids.length });
  }),
);

router.post(
  '/products/:id/inventory',
  validate(z.object({ body: z.object({
    product_id: z.string().uuid().optional(), variant_id: z.string().uuid().nullable().optional(),
    quantity: z.coerce.number().int().min(0), note: z.string().max(1000).optional(),
  }).passthrough() }).passthrough()),
  asyncHandler(async (req, res) => {
    const productId = idParam(req);
    const b = body(req);
    if (b.product_id && b.product_id !== productId) throw new ApiError(400, 'VALIDATION_ERROR', 'Product ID mismatch.');
    const result = await prisma.$transaction(async (tx) => {
      const current = await tx.inventory.findFirst({ where: { productId, variantId: b.variant_id ?? null } });
      const inventory = await setPhysicalStock(tx, { productId, variantId: b.variant_id ?? null, quantity: b.quantity });
      await tx.inventoryMovement.create({
        data: { productId, variantId: b.variant_id ?? null, quantityDelta: inventory.quantity - (current?.quantity ?? 0), movementType: InventoryMovementType.ADJUSTMENT, referenceId: inventory.id, note: b.note ?? 'Admin stock update', actorId: actor(req) },
      });
      await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'Inventory', entityId: inventory.id, details: { quantity: b.quantity } } });
      return inventory;
    });
    res.json(serialize(result));
  }),
);

router.patch(
  '/products/:id/track-inventory',
  validate(z.object({ body: z.object({ track_inventory: z.boolean() }) }).passthrough()),
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const product = await prisma.$transaction(async (tx) => {
      const updated = await tx.product.update({ where: { id }, data: { trackInventory: body(req).track_inventory } });
      await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'Product', entityId: id, details: { track_inventory: body(req).track_inventory } } });
      return updated;
    });
    res.json(serialize(product));
  }),
);

router.get(
  '/product-deletion-requests',
  validate(genericListSchema),
  asyncHandler(async (req, res) => {
    res.json(await paged('productDeletionRequest', {
      include: { product: { select: { name: true, media: { where: { isPrimary: true }, take: 1 } } }, seller: { select: { shopName: true } } },
      orderBy: { createdAt: 'desc' },
    }, query(req)));
  }),
);

router.patch(
  '/product-deletion-requests/:id/review',
  validate(z.object({ body: z.object({ approve: z.boolean(), note: z.string().max(1000).optional() }) }).passthrough()),
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const b = body(req);
    const request = await prisma.productDeletionRequest.findUnique({ where: { id } });
    if (!request) throw new ApiError(404, 'NOT_FOUND', 'Deletion request not found.');
    let cleanupCount = 0;
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.productDeletionRequest.update({
        where: { id },
        data: { status: b.approve ? 'APPROVED' : 'REJECTED', adminNote: optionalText(b.note, 1000), reviewedById: actor(req), reviewedAt: new Date() },
      });
      if (b.approve === true && request.productId) {
        cleanupCount = await enqueueProductMediaCleanup(tx, request.productId, actor(req));
        await tx.product.delete({ where: { id: request.productId } }).catch(() => undefined);
      }
      await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'ProductDeletionRequest', entityId: id, details: { approve: b.approve, cleanup_files: cleanupCount } } });
      return row;
    });
    if (cleanupCount) await runCleanupAfterCommit();
    res.json(serialize(updated));
  }),
);

router.delete(
  '/product-deletion-requests/:id',
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const request = await prisma.productDeletionRequest.findUnique({ where: { id }, select: { id: true } });
    if (!request) throw new ApiError(404, 'NOT_FOUND', 'Deletion request not found.');
    await prisma.$transaction(async (tx) => {
      await tx.productDeletionRequest.delete({ where: { id } });
      await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.DELETE, entity: 'ProductDeletionRequest', entityId: id } });
    });
    res.status(204).send();
  }),
);

router.get(
  '/categories',
  validate(genericListSchema),
  asyncHandler(async (req, res) => {
    const q = query(req);
    const search = contains(q.search);
    res.json(await paged('category', {
      where: search ? { OR: [{ name: search }, { slug: search }] } : {},
      include: { parent: { select: { name: true } }, _count: { select: { children: true, products: true } } },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    }, q));
  }),
);

router.post(
  '/categories',
  validate(z.object({ body: z.object({
    name: z.string().min(1).max(160), slug: z.string().max(160).optional(),
    parent_id: z.string().uuid().nullable().optional(), description: z.string().nullable().optional(),
    eyebrow: z.string().nullable().optional(), image_url: z.string().nullable().optional(),
    is_active: z.boolean().optional(), sort_order: z.coerce.number().int().optional(),
    seo_title: z.string().nullable().optional(), seo_description: z.string().nullable().optional(),
    is_coming_soon: z.boolean().optional(), is_food_category: z.boolean().optional(),
    business_scope: z.enum(['FOOD', 'ECOMMERCE', 'BOTH']).optional(),
  }) }).passthrough()),
  asyncHandler(async (req, res) => {
    const b = body(req);
    if (b.parent_id && b.parent_id === b.id) throw new ApiError(400, 'VALIDATION_ERROR', 'A category cannot be its own parent.');
    const slug = await uniqueCategorySlug(String(b.slug ?? '').trim() || String(b.name));
    const category = await prisma.$transaction(async (tx) => {
      const row = await tx.category.create({ data: {
        name: b.name, slug, parentId: b.parent_id ?? null, description: b.description ?? null,
        eyebrow: b.eyebrow ?? null, imageUrl: b.image_url ?? null, isActive: b.is_active ?? false,
        sortOrder: num(b.sort_order, 0), seoTitle: b.seo_title ?? null, seoDescription: b.seo_description ?? null,
        isComingSoon: b.is_coming_soon ?? false, isFoodCategory: b.business_scope ? b.business_scope !== 'ECOMMERCE' : b.is_food_category ?? false,
        businessScope: b.business_scope ?? (b.is_food_category ? 'FOOD' : 'ECOMMERCE'),
      } });
      await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.INSERT, entity: 'Category', entityId: row.id, details: { name: row.name } } });
      return row;
    });
    res.status(201).json(serialize(category));
  }),
);

router.patch(
  '/categories/:id',
  validate(z.object({ body: z.object({
    name: z.string().min(1).max(160).optional(), slug: z.string().max(160).optional(),
    parent_id: z.string().uuid().nullable().optional(), description: z.string().nullable().optional(),
    eyebrow: z.string().nullable().optional(), image_url: z.string().nullable().optional(),
    is_active: z.boolean().optional(), sort_order: z.coerce.number().int().optional(),
    seo_title: z.string().nullable().optional(), seo_description: z.string().nullable().optional(),
    is_coming_soon: z.boolean().optional(), is_food_category: z.boolean().optional(),
    business_scope: z.enum(['FOOD', 'ECOMMERCE', 'BOTH']).optional(),
  }).passthrough() }).passthrough()),
  asyncHandler(async (req, res) => {
    const id = idParam(req);
    const b = body(req);
    if (b.parent_id === id) throw new ApiError(400, 'VALIDATION_ERROR', 'A category cannot be its own parent.');
    const slug = b.slug !== undefined ? await uniqueCategorySlug(String(b.slug).trim() || String(b.name ?? ''), id) : undefined;
    const category = await prisma.$transaction(async (tx) => {
      const row = await tx.category.update({ where: { id }, data: {
        ...(b.name !== undefined ? { name: b.name } : {}), ...(slug !== undefined ? { slug } : {}),
        ...(b.parent_id !== undefined ? { parentId: b.parent_id } : {}),
        ...(b.description !== undefined ? { description: b.description } : {}),
        ...(b.eyebrow !== undefined ? { eyebrow: b.eyebrow } : {}),
        ...(b.image_url !== undefined ? { imageUrl: b.image_url } : {}),
        ...(b.is_active !== undefined ? { isActive: b.is_active } : {}),
        ...(b.sort_order !== undefined ? { sortOrder: b.sort_order } : {}),
        ...(b.seo_title !== undefined ? { seoTitle: b.seo_title } : {}),
        ...(b.seo_description !== undefined ? { seoDescription: b.seo_description } : {}),
        ...(b.is_coming_soon !== undefined ? { isComingSoon: b.is_coming_soon } : {}),
        ...(b.is_food_category !== undefined ? { isFoodCategory: b.is_food_category } : {}),
        ...(b.business_scope !== undefined ? { businessScope: b.business_scope, isFoodCategory: b.business_scope !== 'ECOMMERCE' } : {}),
      } });
      await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'Category', entityId: id } });
      return row;
    });
    res.json(serialize(category));
  }),
);

// ---------------------------------------------------------------------------
// Heroes, promotions, campaigns, videos, reviews
// ---------------------------------------------------------------------------

const heroSchema = z.object({ body: z.object({
  title: z.string().min(1).max(240), subtitle: z.string().max(500).nullable().optional(),
  cta_text: z.string().max(120).nullable().optional(), cta_destination: z.string().max(512).nullable().optional(),
  image_url: z.string().min(1).max(512), mobile_image_url: z.string().max(512).nullable().optional(),
  image_alt_text: z.string().max(300).nullable().optional(),
  status: z.enum(['draft', 'published', 'archived']).optional(),
  display_order: z.coerce.number().int().optional(),
  start_date: z.string().nullable().optional(), end_date: z.string().nullable().optional(),
}).passthrough() }).passthrough();

function heroData(b: any) {
  assertSafeMarketingDestination(b.cta_destination);
  return {
    title: b.title, subtitle: b.subtitle ?? null, ctaText: b.cta_text ?? null,
    ctaDestination: b.cta_destination ?? null, imageUrl: b.image_url,
    mobileImageUrl: b.mobile_image_url ?? null, imageAltText: b.image_alt_text ?? null,
    ...(b.status ? { status: upper(b.status) as HeroStatus } : {}),
    ...(b.display_order !== undefined ? { displayOrder: b.display_order } : {}),
    ...(b.start_date !== undefined ? { startDate: b.start_date ? new Date(b.start_date) : null } : {}),
    ...(b.end_date !== undefined ? { endDate: b.end_date ? new Date(b.end_date) : null } : {}),
  };
}

router.get('/heroes', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  const search = contains(q.search);
  res.json(await paged('homepageHero', {
    where: search ? { OR: [{ title: search }, { subtitle: search }] } : {},
    orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }],
  }, q));
}));

router.post('/heroes', validate(heroSchema), asyncHandler(async (req, res) => {
  const hero = await prisma.$transaction(async (tx) => {
    const row = await tx.homepageHero.create({ data: { ...heroData(body(req)), createdById: actor(req) } as Prisma.HomepageHeroCreateInput });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.INSERT, entity: 'HomepageHero', entityId: row.id } });
    return row;
  });
  res.status(201).json(serialize(hero));
}));

router.patch('/heroes/:id', validate(heroSchema), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const hero = await prisma.$transaction(async (tx) => {
    const row = await tx.homepageHero.update({ where: { id }, data: heroData(body(req)) as Prisma.HomepageHeroUpdateInput });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'HomepageHero', entityId: id } });
    return row;
  });
  res.json(serialize(hero));
}));

router.delete('/heroes/:id', asyncHandler(async (req, res) => {
  const id = idParam(req);
  await prisma.$transaction(async (tx) => {
    await tx.homepageHero.delete({ where: { id } });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.DELETE, entity: 'HomepageHero', entityId: id } });
  });
  res.status(204).send();
}));

const promotionSchema = z.object({ body: z.object({
  title: z.string().min(1).max(240), description: z.string().nullable().optional(),
  banner_image_url: z.string().max(512).nullable().optional(), banner_images: z.unknown().optional(),
  cta_text: z.string().max(120).nullable().optional(), cta_destination: z.string().max(512).nullable().optional(),
  is_platform_wide: z.boolean().optional(), seller_id: z.string().uuid().nullable().optional(),
  status: z.enum(['draft', 'pending_review', 'approved', 'rejected', 'hidden', 'archived']).optional(),
  display_position: z.enum(['hero_banner', 'top_promo', 'category_feature', 'product_strip', 'offer_section', 'seller_banner', 'shop_top', 'shop_before_products', 'shop_after_products', 'app_download_banner']).nullable().optional(),
  priority: z.coerce.number().int().optional(), coupon_code: z.string().max(80).nullable().optional(),
  discount_percent: z.coerce.number().min(0).max(100).nullable().optional(),
  max_uses: z.coerce.number().int().min(1).max(1000000).nullable().optional(),
  per_customer_limit: z.coerce.number().int().min(1).max(100000).nullable().optional(),
  start_date: z.string().nullable().optional(), end_date: z.string().nullable().optional(),
  starts_at: z.string().nullable().optional(), ends_at: z.string().nullable().optional(),
  linked_campaign_id: z.string().uuid().nullable().optional(),
  target_platform: z.enum(['website', 'android', 'both']).optional(),
  campaign_type: z.enum(['banner', 'popup']).optional(), show_on_launch: z.boolean().optional(),
}).passthrough() }).passthrough();

function promotionData(b: any) {
  assertSafeMarketingDestination(b.cta_destination);
  const data: Record<string, any> = {
    title: b.title, description: b.description ?? null,
    bannerImageUrl: b.banner_image_url ?? null,
    ...(b.banner_images !== undefined ? { bannerImages: jsonValue(b.banner_images) } : {}),
    ctaText: b.cta_text ?? null, ctaDestination: b.cta_destination ?? null,
    isPlatformWide: b.is_platform_wide ?? true, sellerId: b.seller_id ?? null,
    ...(b.status ? { status: upper(b.status) as PromotionStatus } : {}),
    ...(b.display_position !== undefined ? { displayPosition: b.display_position ? upper(b.display_position) : null } : {}),
    ...(b.priority !== undefined ? { priority: b.priority } : {}),
    couponCode: b.coupon_code ?? null, discountPercent: b.discount_percent ?? null,
    ...(b.max_uses !== undefined ? { maxUses: b.max_uses } : {}),
    ...(b.per_customer_limit !== undefined ? { perCustomerLimit: b.per_customer_limit } : {}),
    ...(b.start_date !== undefined || b.starts_at !== undefined ? { startDate: (b.starts_at ?? b.start_date) ? new Date(b.starts_at ?? b.start_date) : null } : {}),
    ...(b.end_date !== undefined || b.ends_at !== undefined ? { endDate: (b.ends_at ?? b.end_date) ? new Date(b.ends_at ?? b.end_date) : null } : {}),
    ...(b.start_date !== undefined || b.starts_at !== undefined ? { startsAt: (b.starts_at ?? b.start_date) ? new Date(b.starts_at ?? b.start_date) : null } : {}),
    ...(b.end_date !== undefined || b.ends_at !== undefined ? { endsAt: (b.ends_at ?? b.end_date) ? new Date(b.ends_at ?? b.end_date) : null } : {}),
    ...(b.linked_campaign_id !== undefined ? { linkedCampaignId: b.linked_campaign_id } : {}),
    ...(b.target_platform ? { targetPlatform: upper(b.target_platform) as TargetPlatform } : {}),
    ...(b.campaign_type ? { campaignType: upper(b.campaign_type) } : {}),
    ...(b.show_on_launch !== undefined ? { showOnLaunch: b.show_on_launch } : {}),
  };
  const start = data.startDate instanceof Date ? data.startDate.getTime() : null;
  const end = data.endDate instanceof Date ? data.endDate.getTime() : null;
  if (start !== null && end !== null && end <= start) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'The promotion end date must be after its start date.');
  }
  return data;
}

async function validatePromotionCampaignLink(campaignId: string | null | undefined, startsAt: Date | null | undefined, endsAt: Date | null | undefined) {
  if (!campaignId) return;
  const campaign = await prisma.productCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign) throw new ApiError(400, 'VALIDATION_ERROR', 'The linked campaign does not exist.');
  if ((campaign.startsAt && startsAt && startsAt < campaign.startsAt) || (campaign.endsAt && endsAt && endsAt > campaign.endsAt)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'The banner schedule must fit within the linked campaign schedule.');
  }
}

function assertSafeMarketingDestination(destination: unknown) {
  if (destination == null || destination === '') return;
  if (typeof destination !== 'string' || destination.startsWith('//') || (!destination.startsWith('/') && !/^https:\/\//i.test(destination))) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Use an internal path or secure HTTPS destination for marketing CTAs.');
  }
}

router.get('/promotions', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  const search = contains(q.search);
  res.json(await paged('promotion', {
    where: {
      ...(search ? { OR: [{ title: search }, { couponCode: search }] } : {}),
      ...(q.tab === 'vendor' ? { sellerId: { not: null } } : {}),
      ...(q.tab === 'platform' ? { sellerId: null } : {}),
    },
    include: { seller: { select: { shopName: true, ownerFullName: true, contactEmail: true, phone: true } } },
    orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
  }, q));
}));

router.post('/promotions', validate(promotionSchema), asyncHandler(async (req, res) => {
  const input = body(req);
  const candidate = promotionData(input);
  await validatePromotionCampaignLink(candidate.linkedCampaignId, candidate.startsAt, candidate.endsAt);
  const promotion = await prisma.$transaction(async (tx) => {
    const row = await tx.promotion.create({ data: candidate as Prisma.PromotionCreateInput });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.INSERT, entity: 'Promotion', entityId: row.id } });
    return row;
  });
  res.status(201).json(serialize(promotion));
}));

router.patch('/promotions/:id', validate(promotionSchema), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const existing = await prisma.promotion.findUnique({ where: { id }, select: { sellerId: true } });
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Promotion not found.');
  const data = promotionData(body(req));
  await validatePromotionCampaignLink(data.linkedCampaignId, data.startsAt, data.endsAt);
  if (existing.sellerId) {
    delete data.isPlatformWide;
    delete data.sellerId;
    delete data.campaignType;
    delete data.targetPlatform;
    delete data.showOnLaunch;
    delete data.status;
    delete data.displayPosition;
  }
  const promotion = await prisma.$transaction(async (tx) => {
    const row = await tx.promotion.update({ where: { id }, data: data as Prisma.PromotionUpdateInput });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'Promotion', entityId: id } });
    return row;
  });
  res.json(serialize(promotion));
}));

router.post('/promotions/:id/review', validate(z.object({ body: z.object({
  status: z.enum(['approved', 'rejected']), rejection_reason: z.string().max(1000).optional(),
}) }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const b = body(req);
  const promotion = await prisma.$transaction(async (tx) => {
    const row = await tx.promotion.update({
      where: { id },
      data: {
        status: upper(b.status) as PromotionStatus,
        rejectionReason: b.status === 'rejected' ? requiredText(b.rejection_reason, 'rejection_reason', 1000) : null,
        reviewedById: actor(req), reviewedAt: new Date(),
      },
    });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'PromotionReview', entityId: id, details: { status: b.status } } });
    return row;
  });
  res.json(serialize(promotion));
}));

router.get('/vendor-banner-requests', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  const rows = await prisma.vendorBannerRequest.findMany({
    where: { ...(q.status ? { status: upper(q.status) as any } : {}) },
    include: { seller: { select: { id: true, shopName: true, vendorType: true } }, events: { orderBy: { createdAt: 'asc' } }, resultingPromotion: true },
    orderBy: { createdAt: 'desc' }, take: Math.min(q.limit ?? 100, 200),
  });
  res.json({ requests: rows.map((row) => ({
    id: row.id, title: row.title, description: row.description,
    desktop_image_url: row.desktopImageUrl, mobile_image_url: row.mobileImageUrl,
    cta_text: row.ctaText, cta_destination: row.ctaDestination, placement: lower(row.placement),
    starts_at: row.startsAt.toISOString(), ends_at: row.endsAt.toISOString(), campaign_id: row.campaignId,
    product_ids: row.productIds, vendor_notes: row.vendorNotes, status: lower(row.status),
    admin_feedback: row.adminFeedback, reviewed_at: row.reviewedAt?.toISOString() ?? null,
    created_at: row.createdAt.toISOString(), seller: row.seller,
    history: row.events.map((e) => ({ action: e.action, from_status: e.fromStatus?.toLowerCase() ?? null, to_status: e.toStatus?.toLowerCase() ?? null, reason: e.reason, actor_role: e.actorRole.toLowerCase(), created_at: e.createdAt.toISOString() })),
    resulting_promotion: row.resultingPromotion ? serialize(row.resultingPromotion) : null,
  })) });
}));

router.get('/marketing/overview', asyncHandler(async (_req, res) => {
  const now = new Date();
  const activeWindow = { OR: [{ startsAt: null }, { startsAt: { lte: now } }], AND: [{ OR: [{ endsAt: null }, { endsAt: { gte: now } }] }] };
  const activeHeroWindow = { OR: [{ startDate: null }, { startDate: { lte: now } }], AND: [{ OR: [{ endDate: null }, { endDate: { gte: now } }] }] };
  const publicBannerWindow = {
    OR: [{ startsAt: null }, { startsAt: { lte: now } }],
    AND: [
      { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
      { OR: [
        { linkedCampaignId: null },
        { linkedCampaign: { status: CampaignStatus.ACTIVE, ...activeWindow } },
      ] },
    ],
  };
  const [activeCampaigns, scheduledCampaigns, expiredCampaigns, draftCampaigns, activeHeroes, scheduledHeroes, publishedBanners, scheduledBanners, pendingRequests, returnedRequests] = await Promise.all([
    prisma.productCampaign.count({ where: { status: CampaignStatus.ACTIVE, ...activeWindow } }),
    prisma.productCampaign.count({ where: { status: CampaignStatus.ACTIVE, startsAt: { gt: now }, OR: [{ endsAt: null }, { endsAt: { gte: now } }] } }),
    prisma.productCampaign.count({ where: { status: { in: [CampaignStatus.ACTIVE, CampaignStatus.PAUSED] }, endsAt: { lt: now } } }),
    prisma.productCampaign.count({ where: { status: CampaignStatus.DRAFT } }),
    prisma.homepageHero.count({ where: { status: HeroStatus.PUBLISHED, ...activeHeroWindow } }),
    prisma.homepageHero.count({ where: { status: HeroStatus.PUBLISHED, startDate: { gt: now } } }),
    prisma.promotion.count({ where: { status: PromotionStatus.APPROVED, ...publicBannerWindow } }),
    prisma.promotion.count({ where: { status: PromotionStatus.APPROVED, startsAt: { gt: now }, OR: [{ endsAt: null }, { endsAt: { gte: now } }], AND: [{ OR: [
      { linkedCampaignId: null },
      { linkedCampaign: { status: CampaignStatus.ACTIVE, ...activeWindow } },
    ] }] } }),
    prisma.vendorBannerRequest.count({ where: { status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } } }),
    prisma.vendorBannerRequest.count({ where: { status: { in: ['REJECTED', 'CHANGES_REQUESTED'] } } }),
  ]);
  res.json({ active_campaigns: activeCampaigns, scheduled_campaigns: scheduledCampaigns, expired_campaigns: expiredCampaigns,
    draft_campaigns: draftCampaigns, active_heroes: activeHeroes, scheduled_heroes: scheduledHeroes,
    published_banners: publishedBanners, scheduled_banners: scheduledBanners,
    pending_vendor_requests: pendingRequests, returned_vendor_requests: returnedRequests, generated_at: now.toISOString() });
}));

router.post('/vendor-banner-requests/:id/review', validate(z.object({ body: z.object({
  status: z.enum(['under_review', 'approved', 'rejected', 'changes_requested']),
  placement: z.enum(['top_promo', 'hero_banner', 'category_feature', 'product_strip', 'offer_section', 'seller_banner']).optional(),
  reason: z.string().trim().max(2000).optional(),
}) }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const b = body(req);
  const nextStatus = upper(b.status) as VendorBannerRequestStatus;
  const current = await prisma.vendorBannerRequest.findUnique({ where: { id }, include: { seller: true } });
  if (!current) throw new ApiError(404, 'NOT_FOUND', 'Vendor banner request not found.');
  if (['APPROVED', 'ARCHIVED'].includes(current.status)) throw new ApiError(409, 'INVALID_STATE', 'This request has already been completed.');
  const reason = b.reason?.trim() || null;
  const selectedPlacement = b.placement ? upper(b.placement) as PromotionPosition : current.placement;
  if (b.status === 'approved' && !b.placement) throw new ApiError(400, 'VALIDATION_ERROR', 'Choose a homepage placement before approving this banner.');
  if (['rejected', 'changes_requested'].includes(b.status) && !reason) throw new ApiError(400, 'VALIDATION_ERROR', 'A reason is required.');
  if (b.status === 'approved' && (!current.desktopImageUrl.startsWith('/files/shop-images/') || !current.ctaDestination.startsWith('/') || current.ctaDestination.startsWith('//') || current.endsAt <= current.startsAt)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Request artwork, destination, or schedule is invalid.');
  }
  if (b.status === 'approved' && current.campaignId) {
    const campaign = await prisma.productCampaign.findUnique({ where: { id: current.campaignId } });
    if (!campaign || campaign.status !== CampaignStatus.ACTIVE
      || (campaign.startsAt && current.startsAt < campaign.startsAt)
      || (campaign.endsAt && current.endsAt > campaign.endsAt)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'The linked campaign must be active and cover the entire banner schedule.');
    }
  }
  const row = await prisma.$transaction(async (tx) => {
    const claimed = await tx.vendorBannerRequest.updateMany({ where: { id, status: current.status }, data: {
      status: nextStatus, adminFeedback: reason, reviewedById: actor(req), reviewedAt: new Date(),
      ...(b.status === 'approved' ? { placement: selectedPlacement } : {}),
    } });
    if (claimed.count !== 1) throw new ApiError(409, 'INVALID_STATE', 'This request was updated by another reviewer. Refresh and try again.');
    if (b.status === 'approved') {
      const promotion = await tx.promotion.create({ data: {
        title: current.title, description: current.description,
        bannerImageUrl: current.desktopImageUrl,
        mobileBannerImageUrl: current.mobileImageUrl,
        bannerImages: [current.desktopImageUrl],
        ctaText: current.ctaText, ctaDestination: current.ctaDestination,
        isPlatformWide: false, sellerId: current.sellerId, status: PromotionStatus.APPROVED,
        displayPosition: selectedPlacement, priority: 0, startDate: current.startsAt, endDate: current.endsAt,
        startsAt: current.startsAt, endsAt: current.endsAt, linkedCampaignId: current.campaignId,
        targetPlatform: TargetPlatform.WEBSITE,
      } });
      await tx.vendorBannerRequest.update({ where: { id }, data: { resultingPromotionId: promotion.id } });
    }
    await tx.vendorBannerRequestEvent.create({ data: {
      requestId: id, actorId: actor(req), actorRole: 'ADMIN', action: nextStatus,
      fromStatus: current.status, toStatus: nextStatus, reason,
    } });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'VendorBannerRequest', entityId: id, details: { status: b.status, reason } } });
    return tx.vendorBannerRequest.findUnique({ where: { id }, include: { resultingPromotion: true } });
  });
  res.json({ request: serialize(row) });
}));

router.patch('/vendor-banner-requests/:id/manage', validate(z.object({ body: z.object({
  status: z.enum(['approved', 'hidden']),
  placement: z.enum(['top_promo', 'hero_banner', 'category_feature', 'product_strip', 'offer_section', 'seller_banner']),
  starts_at: z.string().datetime(),
  ends_at: z.string().datetime(),
}) }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const b = body(req);
  const startsAt = new Date(b.starts_at);
  const endsAt = new Date(b.ends_at);
  if (endsAt <= startsAt) throw new ApiError(400, 'VALIDATION_ERROR', 'End date must be after start date.');
  const current = await prisma.vendorBannerRequest.findUnique({ where: { id }, include: { resultingPromotion: true } });
  if (!current || current.status !== 'APPROVED' || !current.resultingPromotion) throw new ApiError(409, 'INVALID_STATE', 'Only an approved banner with a published promotion can be managed.');
  if (current.campaignId) {
    const campaign = await prisma.productCampaign.findUnique({ where: { id: current.campaignId } });
    if (!campaign || campaign.status !== CampaignStatus.ACTIVE
      || (campaign.startsAt && startsAt < campaign.startsAt)
      || (campaign.endsAt && endsAt > campaign.endsAt)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'The linked campaign must be active and cover the entire banner schedule.');
    }
  }
  const placement = upper(b.placement) as PromotionPosition;
  const promotionStatus = b.status === 'hidden' ? PromotionStatus.HIDDEN : PromotionStatus.APPROVED;
  await prisma.$transaction(async (tx) => {
    await tx.vendorBannerRequest.update({ where: { id }, data: { placement, startsAt, endsAt } });
    await tx.promotion.update({ where: { id: current.resultingPromotionId! }, data: {
      status: promotionStatus, displayPosition: placement, startsAt, endsAt, startDate: startsAt, endDate: endsAt,
    } });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'VendorBannerManagement', entityId: id, details: { status: b.status, placement: b.placement, starts_at: b.starts_at, ends_at: b.ends_at } } });
  });
  res.json({ updated: true });
}));

router.delete('/promotions/:id', asyncHandler(async (req, res) => {
  const id = idParam(req);
  await prisma.$transaction(async (tx) => {
    await tx.promotion.delete({ where: { id } });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.DELETE, entity: 'Promotion', entityId: id } });
  });
  res.status(204).send();
}));

const videoSchema = z.object({ body: z.object({
  product_id: z.string().uuid(), file_name: z.string().min(1).max(180),
  mime_type: z.enum(['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v']),
  base64: z.string().min(1), caption: z.string().max(300).optional(),
  duration_seconds: z.coerce.number().int().min(0).optional(),
}).passthrough() }).passthrough();

router.get('/product-videos', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  const search = contains(q.search);
  res.json(await paged('productMedia', {
    where: { kind: 'VIDEO', ...(search ? { product: { name: search } } : {}) },
    include: { product: { select: { name: true } } },
    orderBy: { createdAt: 'desc' },
  }, q));
}));

router.post('/product-videos', validate(videoSchema), asyncHandler(async (req, res) => {
  const b = body(req);
  const key = `${randomUUID()}/${b.file_name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const uploaded = await saveBase64Upload('product-videos', key, b.base64, b.mime_type, 50 * 1024 * 1024, [b.mime_type]);
  const media = await prisma.$transaction(async (tx) => {
    const row = await tx.productMedia.create({ data: {
      productId: b.product_id, kind: 'VIDEO', url: uploaded.url,
      storageKey: uploaded.url.replace('/files/product-videos/', ''),
      altText: b.caption ?? '', durationSeconds: b.duration_seconds ?? null,
      fileSizeBytes: BigInt(Buffer.from(b.base64, 'base64').length), mimeType: b.mime_type,
    } });
    await tx.storageObject.create({ data: { bucket: 'product-videos', storageKey: uploaded.key, publicUrl: uploaded.url, ownerUserId: actor(req), checksum: uploadSignature(b.base64), mimeType: b.mime_type, sizeBytes: BigInt(Buffer.from(b.base64, 'base64').length) } });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.INSERT, entity: 'ProductVideo', entityId: row.id, details: { product_id: b.product_id } } });
    return row;
  });
  res.status(201).json(serialize(media));
}));

router.delete('/product-videos/:id', asyncHandler(async (req, res) => {
  const id = idParam(req);
  const media = await prisma.productMedia.findUnique({ where: { id } });
  if (!media || media.kind !== 'VIDEO') throw new ApiError(404, 'NOT_FOUND', 'Video not found.');
  await prisma.$transaction(async (tx) => {
    await tx.productMedia.delete({ where: { id } });
    await enqueueStorageCleanup(tx, [{
      bucket: 'product-videos',
      storageKey: media.storageKey,
      publicUrl: media.url,
      ownerUserId: actor(req),
    }]);
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.DELETE, entity: 'ProductVideo', entityId: id } });
  });
  await runCleanupAfterCommit();
  res.status(204).send();
}));

const campaignSchema = z.object({ body: z.object({
  name: z.string().min(1).max(120), campaign_type: z.enum(['flash_sale', 'seasonal', 'custom', 'bogo', 'bundle']),
  status: z.enum(['draft', 'active', 'paused', 'archived']).optional(),
  display_title: z.string().min(1).max(120), description: z.string().nullable().optional(),
  discount_percent: z.coerce.number().min(0).max(100).optional(),
  buy_quantity: z.coerce.number().int().min(1).optional(), get_quantity: z.coerce.number().int().min(1).optional(),
  bundle_price: z.coerce.number().min(0).nullable().optional(),
  starts_at: z.string().nullable().optional(), ends_at: z.string().nullable().optional(),
  product_ids: z.array(z.string().uuid()).optional(),
}).passthrough() }).passthrough();

function campaignData(b: any) {
  return {
    name: b.name, campaignType: upper(b.campaign_type),
    ...(b.status ? { status: upper(b.status) as CampaignStatus } : {}),
    displayTitle: b.display_title, description: b.description ?? null,
    discountPercent: num(b.discount_percent, 0), buyQuantity: num(b.buy_quantity, 1),
    getQuantity: num(b.get_quantity, 1), bundlePrice: b.bundle_price ?? null,
    ...(b.starts_at !== undefined ? { startsAt: b.starts_at ? new Date(b.starts_at) : null } : {}),
    ...(b.ends_at !== undefined ? { endsAt: b.ends_at ? new Date(b.ends_at) : null } : {}),
  };
}

router.get('/campaigns', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  const search = contains(q.search);
  res.json(await paged('productCampaign', {
    where: search ? { OR: [{ name: search }, { displayTitle: search }] } : {},
    include: { items: { select: { productId: true } } },
    orderBy: { createdAt: 'desc' },
  }, q));
}));

router.post('/campaigns', validate(campaignSchema), asyncHandler(async (req, res) => {
  const b = body(req);
  const campaign = await prisma.$transaction(async (tx) => {
    const row = await tx.productCampaign.create({ data: { ...campaignData(b), createdById: actor(req), status: CampaignStatus.ACTIVE } as Prisma.ProductCampaignCreateInput });
    if (b.product_ids?.length) {
      await tx.productCampaignItem.createMany({ data: b.product_ids.map((productId: string) => ({ campaignId: row.id, productId })) });
    }
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.INSERT, entity: 'ProductCampaign', entityId: row.id } });
    return tx.productCampaign.findUnique({ where: { id: row.id }, include: { items: { select: { productId: true } } } });
  });
  res.status(201).json(serialize(campaign));
}));

router.patch('/campaigns/:id', validate(campaignSchema), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const b = body(req);
  const campaign = await prisma.$transaction(async (tx) => {
    const row = await tx.productCampaign.update({ where: { id }, data: campaignData(b) as Prisma.ProductCampaignUpdateInput });
    if (Array.isArray(b.product_ids)) {
      await tx.productCampaignItem.deleteMany({ where: { campaignId: id } });
      if (b.product_ids.length) await tx.productCampaignItem.createMany({ data: b.product_ids.map((productId: string) => ({ campaignId: id, productId })) });
    }
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'ProductCampaign', entityId: id } });
    return tx.productCampaign.findUnique({ where: { id }, include: { items: { select: { productId: true } } } });
  });
  res.json(serialize(campaign));
}));

router.patch('/campaigns/:id/status', validate(z.object({ body: z.object({ status: z.enum(['draft', 'active', 'paused', 'archived']) }) }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const status = upper(body(req).status) as CampaignStatus;
  const campaign = await prisma.$transaction(async (tx) => {
    const row = await tx.productCampaign.update({ where: { id }, data: { status } });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'ProductCampaign', entityId: id, details: { status: lower(status) } } });
    return row;
  });
  res.json(serialize(campaign));
}));

router.delete('/campaigns/:id', asyncHandler(async (req, res) => {
  const id = idParam(req);
  await prisma.$transaction(async (tx) => {
    await tx.productCampaign.delete({ where: { id } });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.DELETE, entity: 'ProductCampaign', entityId: id } });
  });
  res.status(204).send();
}));

router.get('/reviews', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  res.json(await paged('review', {
    where: {
      ...(q.target ? { targetType: upper(q.target) } : {}),
      ...(q.target_id ? { OR: [{ productId: q.target_id }, { sellerId: q.target_id }] } : {}),
      ...(q.status ? { status: upper(q.status) } : {}),
    },
    include: { product: { select: { name: true } }, seller: { select: { shopName: true } }, buyer: { select: { fullName: true, email: true } } },
    orderBy: { createdAt: 'desc' },
  }, q));
}));

router.patch('/reviews/:id/status', validate(z.object({ body: z.object({ status: z.enum(['approved', 'rejected', 'pending']) }) }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const status = upper(body(req).status) as ReviewStatus;
  const review = await prisma.$transaction(async (tx) => {
    const row = await tx.review.update({ where: { id }, data: { status } });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'Review', entityId: id, details: { status: lower(status) } } });
    return row;
  });
  res.json(serialize(review));
}));

// ---------------------------------------------------------------------------
// Sellers and vendor pickups
// ---------------------------------------------------------------------------

router.get('/sellers', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  const search = contains(q.search);
  const businessTypes = ['individual_seller', 'retail_store', 'restaurant', 'grocery_store', 'bakery', 'cafe'];
  const businessType = String(q.business_type ?? 'all');
  if (businessType !== 'all' && !businessTypes.includes(businessType)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Select a supported vendor business type.');
  }
  res.json(await paged('sellerProfile', {
    where: {
      ...(search ? { OR: [{ shopName: search }, { slug: search }] } : {}),
      ...(q.status && q.status !== 'all' ? { status: upper(q.status) } : {}),
      ...(businessType !== 'all' ? { businessType } : {}),
    },
    include: { user: { select: { email: true, fullName: true, phone: true, status: true } } },
    orderBy: { createdAt: 'desc' },
  }, q));
}));

router.get('/sellers/:id', asyncHandler(async (req, res) => {
  const seller = await prisma.sellerProfile.findUnique({
    where: { id: idParam(req) },
    include: { user: { select: { email: true, fullName: true, phone: true, status: true } } },
  });
  if (!seller) throw new ApiError(404, 'NOT_FOUND', 'Seller not found.');
  res.json(serialize(seller));
}));

router.patch('/sellers/:id/review', validate(z.object({ body: z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'suspended']), reason: z.string().max(1000).optional(),
}) }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const b = body(req);
  const seller = await prisma.sellerProfile.findUnique({ where: { id }, select: { userId: true, status: true, reviewedAt: true, user: { select: { email: true, fullName: true } } } });
  if (!seller) throw new ApiError(404, 'NOT_FOUND', 'Seller not found.');
  const status = upper(b.status) as SellerStatus;
  if (status === SellerStatus.SUSPENDED) assertNotProtected(seller.userId);
  const outcome = await prisma.$transaction(async (tx) => {
    const current = await tx.sellerProfile.findUnique({ where: { id }, select: { status: true, reviewedAt: true } });
    if (!current) throw new ApiError(404, 'NOT_FOUND', 'Seller not found.');
    const row = await tx.sellerProfile.update({
      where: { id },
      data: { status, rejectionReason: status === SellerStatus.REJECTED || status === SellerStatus.SUSPENDED ? requiredText(b.reason, 'reason', 1000) : null, reviewedById: actor(req), reviewedAt: new Date() },
    });
    if (status === SellerStatus.SUSPENDED) {
      await tx.user.update({ where: { id: seller.userId }, data: { status: 'SUSPENDED', suspensionReason: optionalText(b.reason, 1000), suspendedById: actor(req), suspendedAt: new Date() } });
      await tx.refreshToken.updateMany({ where: { userId: seller.userId, revokedAt: null }, data: { revokedAt: new Date() } });
    } else if (status === SellerStatus.APPROVED) {
      await tx.user.update({ where: { id: seller.userId }, data: { status: 'ACTIVE', suspensionReason: null, suspendedById: null, suspendedAt: null } }).catch(() => undefined);
    }
    const emailTransition = current.status !== status && (status === SellerStatus.APPROVED || status === SellerStatus.REJECTED);
    if (emailTransition && seller.user.email) {
      const event = status === SellerStatus.APPROVED ? 'seller_approved' : 'seller_rejected';
      await tx.notificationOutbox.create({ data: {
        channel: OutboxChannel.EMAIL,
        dedupeKey: `seller-review:${id}:${status}:${current.reviewedAt?.getTime() ?? 'initial'}`,
        recipientUserId: seller.userId,
        recipientEmail: seller.user.email,
        subject: status === SellerStatus.APPROVED ? 'Your JTBazar seller application was approved' : 'Your JTBazar seller application needs an update',
        payload: { event, name: seller.user.fullName ?? 'Seller', message: status === SellerStatus.APPROVED ? 'Your seller application has been approved. You can now access your vendor dashboard.' : `Your seller application was not approved. Reason: ${requiredText(b.reason, 'reason', 1000)}` },
      } });
    }
    await tx.auditLog.create({ data: { actorId: actor(req), action: status === SellerStatus.SUSPENDED ? AuditAction.SUSPEND : AuditAction.UPDATE, entity: 'SellerProfile', entityId: id, details: { status: lower(status) } } });
    return { row, emailQueued: emailTransition && Boolean(seller.user.email) };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  res.json({ seller: serialize(outcome.row), email_delivery: outcome.emailQueued ? 'queued' : 'not_queued' });
}));

router.patch('/sellers/:id/lock', validate(z.object({ body: z.object({ locked: z.boolean(), reason: z.string().max(1000).optional() }) }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const b = body(req);
  const seller = await prisma.$transaction(async (tx) => {
    const row = await tx.sellerProfile.update({ where: { id }, data: {
      vendorLocked: b.locked, vendorLockReason: b.locked ? optionalText(b.reason, 1000) : null,
      vendorLockedAt: b.locked ? new Date() : null, vendorLockedById: b.locked ? actor(req) : null,
    } });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'SellerLock', entityId: id, details: { locked: b.locked } } });
    return row;
  });
  res.json(serialize(seller));
}));

router.patch('/sellers/:id/commission', validate(z.object({ body: z.object({ enabled: z.boolean() }) }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const enabled = body(req).enabled === true;
  const result = await prisma.$transaction(async (tx) => {
    const seller = await tx.sellerProfile.update({ where: { id }, data: { commissionEnabled: enabled } });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'SellerCommission', entityId: id, details: { enabled } } });
    return seller;
  });
  res.json(serialize(result));
}));

router.patch('/sellers/:id/publishing', validate(z.object({ body: z.object({ enabled: z.boolean() }) }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const enabled = body(req).enabled === true;
  const seller = await prisma.$transaction(async (tx) => {
    const row = await tx.sellerProfile.update({ where: { id }, data: { allowPublishingWithoutReview: enabled } });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'SellerPublishing', entityId: id, details: { enabled } } });
    return row;
  });
  res.json(serialize(seller));
}));

router.get('/sellers/:id/document-url', asyncHandler(async (req, res) => {
  const id = idParam(req);
  const documentType = String(query(req).document_type ?? 'business_document');
  const documentColumns: Record<string, 'documentPath' | 'cnicFrontPath' | 'cnicBackPath'> = {
    business_document: 'documentPath', cnic_front: 'cnicFrontPath', cnic_back: 'cnicBackPath',
  };
  const column = documentColumns[documentType];
  if (!column) throw new ApiError(400, 'VALIDATION_ERROR', 'document_type must be business_document, cnic_front, or cnic_back.');
  const seller = await prisma.sellerProfile.findUnique({ where: { id } });
  if (!seller) throw new ApiError(404, 'NOT_FOUND', 'Seller not found.');
  const key = seller[column];
  if (!key) throw new ApiError(404, 'NOT_FOUND', 'Document not found.');
  await audit(actor(req), AuditAction.VIEW_VENDOR_DOCUMENT, 'SellerProfile', id, { document_type: documentType });
  res.json({ url: signedUrl('vendor-documents', String(key).replace(/^vendor-documents\//, '')) });
}));

router.get('/vendor-pickups', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  res.json(await paged('vendorPickup', {
    where: q.status && q.status !== 'all' ? { status: upper(q.status) as VendorPickupStatus } : {},
    include: {
      seller: { select: { shopName: true } },
      order: { select: { orderNumber: true, customerName: true, customerPhone: true, shippingAddress: true, createdAt: true } },
    },
    orderBy: { updatedAt: 'desc' },
  }, q));
}));

router.post('/vendor-pickups/:id/collected', asyncHandler(async (req, res) => {
  const id = idParam(req);
  const result = await prisma.$transaction(async (tx) => {
    const collected = await markPickupCollected(tx, {
      pickupId: id,
      actor: adminActor(req),
      note: typeof body(req)?.note === 'string' ? body(req).note.slice(0, 1000) : null,
      idempotencyKey: requestKey(req),
    });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'VendorPickup', entityId: id, details: { status: 'picked_up' } } });
    return collected;
  });
  res.json({ ...serialize(result.pickup), replayed: result.replayed });
}));

// ---------------------------------------------------------------------------
// Orders, delivery batches, drivers and manual orders
// ---------------------------------------------------------------------------

/**
 * Each dashboard workflow segment is a single Prisma predicate. The same
 * helper scopes both the summary counts and the order list, so a card and the
 * list it links to can never disagree about what belongs to a segment.
 */
function orderWorkflowWhere(workflow?: string | null): Record<string, any> {
  const key = String(workflow ?? '').toLowerCase();
  switch (key) {
    case 'pending':
    case 'pending_review':
      return { orderStatus: { in: [OrderStatus.PENDING, OrderStatus.PENDING_CONFIRMATION] } };
    case 'awaiting_vendor_acceptance':
      return {
        orderStatus: { notIn: [OrderStatus.CANCELLED, OrderStatus.RETURNED, OrderStatus.FAILED] },
        suborders: { some: { ownerType: 'VENDOR', acceptanceStatus: FulfillmentAcceptanceStatus.PENDING } },
      };
    case 'vendor_accepted':
      return {
        suborders: {
          some: {
            ownerType: 'VENDOR',
            acceptanceStatus: FulfillmentAcceptanceStatus.ACCEPTED,
            fulfillmentStatus: VendorFulfillmentStatus.ACCEPTED,
          },
        },
      };
    case 'rejected':
      return { suborders: { some: { acceptanceStatus: FulfillmentAcceptanceStatus.DECLINED } } };
    case 'processing':
      return {
        OR: [
          { orderStatus: OrderStatus.PROCESSING },
          { suborders: { some: { fulfillmentStatus: VendorFulfillmentStatus.PROCESSING } } },
        ],
      };
    case 'ready_for_pickup':
      return { suborders: { some: { fulfillmentStatus: VendorFulfillmentStatus.READY_FOR_DISPATCH } } };
    case 'pickup_delivery_assignment':
      return {
        orderStatus: { in: [OrderStatus.CONFIRMED, OrderStatus.PROCESSING, OrderStatus.READY_FOR_DISPATCH] },
        assignments: { none: { status: { not: DriverAssignmentStatus.CANCELLED } } },
      };
    case 'picked_up':
      return { orderStatus: OrderStatus.SHIPPED };
    case 'out_for_delivery':
      return { orderStatus: OrderStatus.OUT_FOR_DELIVERY };
    case 'delivered':
      return { orderStatus: OrderStatus.DELIVERED };
    case 'cancelled':
      return { orderStatus: { in: [OrderStatus.CANCELLED, OrderStatus.PARTIALLY_CANCELLED] } };
    case 'refunds_returns':
      return { OR: [{ orderStatus: OrderStatus.RETURNED }, { refunds: { some: {} } }] };
    case 'cod_reconciliation':
      return {
        paymentMethod: { in: [PaymentMethod.COD, PaymentMethod.CASH] },
        paymentStatus: { in: [PaymentStatus.PENDING, PaymentStatus.UNPAID, PaymentStatus.PARTIALLY_PAID] },
      };
    case 'waiting_vendor':
      return { items: { some: { sellerId: { not: null }, vendorFulfillmentStatus: VendorFulfillmentStatus.PENDING } } };
    case 'ready_for_delivery':
      return { items: { some: { deliveryStatus: DeliveryStatus.READY } } };
    case 'shipped':
      return {
        orderStatus: {
          in: [OrderStatus.SHIPPED, OrderStatus.READY_FOR_DISPATCH, OrderStatus.OUT_FOR_DELIVERY],
        },
      };
    case 'partially_delivered':
      return { orderStatus: OrderStatus.PARTIALLY_DELIVERED };
    default:
      return {};
  }
}

function orderWhere(q: Record<string, any>): Record<string, any> {
  const search = contains(q.search);
  const and: Record<string, any>[] = [];
  if (search) and.push({ OR: [{ orderNumber: search }, { customerName: search }, { customerPhone: search }] });
  if (q.status && q.status !== 'all') and.push({ orderStatus: upper(q.status) as OrderStatus });
  if (q.vendor_id && q.vendor_id !== 'all') and.push({ items: { some: { sellerId: q.vendor_id } } });
  const workflow = orderWorkflowWhere(q.workflow);
  if (Object.keys(workflow).length) and.push(workflow);
  return and.length ? { AND: and } : {};
}

const ORDER_WORKFLOW_KEYS = [
  'pending',
  'pending_review',
  'awaiting_vendor_acceptance',
  'vendor_accepted',
  'rejected',
  'processing',
  'ready_for_pickup',
  'pickup_delivery_assignment',
  'picked_up',
  'out_for_delivery',
  'delivered',
  'cancelled',
  'refunds_returns',
  'cod_reconciliation',
  'waiting_vendor',
  'ready_for_delivery',
  'shipped',
  'partially_delivered',
] as const;

router.get('/orders/workflow-counts', asyncHandler(async (req, res) => {
  const q = query(req);
  // Counts describe every segment at once, so a previously selected workflow
  // must never narrow them (that would make the cards show zero elsewhere).
  const countQuery = { ...q };
  delete countQuery.workflow;
  const where = orderWhere(countQuery);
  const counts = await Promise.all(
    ORDER_WORKFLOW_KEYS.map((key) => prisma.order.count({ where: { AND: [where, orderWorkflowWhere(key)] } })),
  );
  const result: Record<string, number> = { all: await prisma.order.count({ where }) };
  ORDER_WORKFLOW_KEYS.forEach((key, index) => {
    result[key] = counts[index] ?? 0;
  });
  res.json(result);
}));

router.get('/orders/vendors', asyncHandler(async (_req, res) => {
  const rows = await prisma.sellerProfile.findMany({
    where: { status: SellerStatus.APPROVED }, select: { id: true, shopName: true }, orderBy: { shopName: 'asc' },
  });
  res.json(serialize(rows));
}));

router.get('/orders/pickups/overdue', asyncHandler(async (_req, res) => {
  const rows = await prisma.vendorPickup.findMany({
    where: { status: { in: [VendorPickupStatus.AWAITING_VENDOR, VendorPickupStatus.READY_FOR_PICKUP] }, updatedAt: { lt: new Date(Date.now() - 7 * 86400000) } },
    include: { seller: { select: { shopName: true } }, order: { select: { orderNumber: true, customerName: true } } },
    orderBy: { updatedAt: 'asc' },
  });
  res.json(serialize(rows));
}));

router.get('/orders/drivers', asyncHandler(async (_req, res) => {
  const rows = await prisma.driverApplication.findMany({
    where: {
      status: DriverApplicationStatus.APPROVED,
      isAvailable: true,
      user: { status: 'ACTIVE', roles: { some: { role: 'DRIVER' } } },
    },
    include: { user: { select: { fullName: true, phone: true } } },
    orderBy: { createdAt: 'desc' },
  });
  res.json(serialize(rows));
}));

router.get('/orders/drivers/cash', asyncHandler(async (_req, res) => {
  const rows = await prisma.driverAssignment.findMany({
    where: { codCollectedAmount: { not: null } },
    include: { driver: { select: { fullName: true, phone: true } }, order: { select: { orderNumber: true, total: true } } },
    orderBy: { assignedAt: 'desc' },
  });
  res.json(serialize(rows));
}));

router.get('/orders/:id/batches', asyncHandler(async (req, res) => {
  const rows = await prisma.deliveryBatch.findMany({
    where: { orders: { some: { orderId: idParam(req) } } },
    include: { orders: true, assignments: { include: { driver: { select: { fullName: true, phone: true } } } } },
    orderBy: { createdAt: 'desc' },
  });
  res.json(serialize(rows));
}));

router.post('/orders/batches/find-customers', validate(z.object({ body: z.object({
  order_id: z.string().uuid(), customer_phone: z.string().max(32).optional(),
}) }).passthrough()), asyncHandler(async (req, res) => {
  const b = body(req);
  const order = await prisma.order.findUnique({ where: { id: b.order_id }, select: { customerId: true, customerPhone: true } });
  if (!order) throw new ApiError(404, 'NOT_FOUND', 'Order not found.');
  const phone = b.customer_phone ?? order.customerPhone;
  const rows = await prisma.order.findMany({
    where: { OR: [{ customerId: order.customerId }, { customerPhone: phone }], orderStatus: { in: [OrderStatus.CONFIRMED, OrderStatus.PROCESSING] } },
    select: { id: true, orderNumber: true, customerName: true, total: true, createdAt: true },
    take: 100,
  });
  res.json(serialize(rows));
}));

async function createBatch(input: any, actorId: string) {
  const orderIds: string[] = input.order_ids ?? [];
  if (!orderIds.length) throw new ApiError(400, 'VALIDATION_ERROR', 'At least one order is required.');
  const itemIds: string[] = input.item_ids ?? [];
  const orders = await prisma.order.findMany({ where: { id: { in: orderIds } }, select: { id: true, customerId: true, customerPhone: true, total: true } });
  if (orders.length !== orderIds.length) throw new ApiError(404, 'NOT_FOUND', 'An order was not found.');
  if (new Set(orders.map((order) => order.customerId ?? order.customerPhone)).size > 1) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'One delivery batch must belong to one customer.');
  }
  return prisma.$transaction(async (tx) => {
    const batch = await tx.deliveryBatch.create({ data: {
      batchNumber: `JTB-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 6).toUpperCase()}`,
      customerId: orders[0].customerId, customerPhone: orders[0].customerPhone,
      deliveryFee: num(input.delivery_fee, 0), feeAdjustmentReason: optionalText(input.fee_reason, 1000),
      expectedDeliveryDate: input.delivery_date ? new Date(input.delivery_date) : null,
      deliveryWindowStart: optionalText(input.window_start, 8), deliveryWindowEnd: optionalText(input.window_end, 8),
      deliveryNote: optionalText(input.note, 1000), createdById: actorId,
    } });
    await tx.deliveryBatchOrder.createMany({ data: orders.map((order) => ({ batchId: batch.id, orderId: order.id, feeAllocated: num(input.delivery_fee, 0) / orders.length })) });
    if (itemIds.length) await tx.orderItem.updateMany({ where: { id: { in: itemIds }, orderId: { in: orderIds } }, data: { deliveryBatchId: batch.id, deliveryStatus: DeliveryStatus.READY } });
    await tx.auditLog.create({ data: { actorId, action: AuditAction.INSERT, entity: 'DeliveryBatch', entityId: batch.id, details: { order_ids: orderIds } } });
    return batch;
  });
}

const batchSchema = z.object({ body: z.object({
  order_ids: z.array(z.string().uuid()).min(1), item_ids: z.array(z.string().uuid()).optional(),
  delivery_fee: z.coerce.number().min(0).optional(), fee_reason: z.string().max(1000).optional(),
  delivery_date: z.string().optional(), window_start: z.string().nullable().optional(),
  window_end: z.string().nullable().optional(), note: z.string().max(1000).optional(),
}).passthrough() }).passthrough();

router.post('/orders/batches/followup', validate(batchSchema), asyncHandler(async (req, res) => {
  res.status(201).json(serialize(await createBatch(body(req), actor(req))));
}));

router.post('/orders/batches/combined', validate(batchSchema), asyncHandler(async (req, res) => {
  res.status(201).json(serialize(await createBatch(body(req), actor(req))));
}));

router.post('/orders/batches/:id/assign-driver', validate(z.object({ body: z.object({ driver_user_id: z.string().uuid() }) }).passthrough()), asyncHandler(async (req, res) => {
  const batchId = idParam(req);
  const batch = await prisma.deliveryBatch.findUnique({
    where: { id: batchId },
    include: { orders: { select: { orderId: true, order: { select: { orderStatus: true } } } } },
  });
  if (!batch) throw new ApiError(404, 'NOT_FOUND', 'Delivery batch not found.');
  const assignments = await prisma.$transaction(async (tx) => {
    const lockedBatch = await tx.$queryRaw<Array<{ status: DeliveryBatchStatus }>>`
      SELECT \`status\` FROM \`DeliveryBatch\` WHERE \`id\` = ${batchId} FOR UPDATE
    `;
    if (!lockedBatch.length) throw new ApiError(404, 'NOT_FOUND', 'Delivery batch not found.');
    if (lockedBatch[0].status === DeliveryBatchStatus.CANCELLED || lockedBatch[0].status === DeliveryBatchStatus.DELIVERED) {
      throw new ApiError(409, 'INVALID_BATCH_STATUS', 'A cancelled or completed batch cannot be assigned.');
    }
    await assertAssignableDriver(tx, body(req).driver_user_id);
    const rows: any[] = [];
    for (const order of batch.orders) {
      await lockEligibleDeliveryOrder(tx, order.orderId);
      const existing = await tx.driverAssignment.findUnique({ where: { orderId: order.orderId } });
      if (existing && existing.status !== DriverAssignmentStatus.ASSIGNED) {
        throw new ApiError(409, 'INVALID_ASSIGNMENT_STATUS', 'A delivery cannot be reassigned after pickup or closure.');
      }
      const row = existing
        ? await tx.driverAssignment.update({
          where: { id: existing.id },
          data: { driverUserId: body(req).driver_user_id, assignedById: actor(req), deliveryBatchId: batchId },
        })
        : await tx.driverAssignment.create({
          data: { orderId: order.orderId, driverUserId: body(req).driver_user_id, assignedById: actor(req), deliveryBatchId: batchId },
        });
      rows.push(row);
      if (!existing || existing.driverUserId !== body(req).driver_user_id || existing.deliveryBatchId !== batchId) {
        await tx.driverEvent.create({
          data: {
            assignmentId: row.id,
            orderId: order.orderId,
            driverUserId: body(req).driver_user_id,
            eventType: existing ? DriverEventType.REASSIGNED : DriverEventType.ASSIGNED,
            details: { batch_id: batchId },
          },
        });
      }
    }
    await tx.deliveryBatch.update({ where: { id: batchId }, data: { status: DeliveryBatchStatus.IN_TRANSIT } });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'DriverAssignment', entityId: batchId, details: { count: rows.length } } });
    return rows;
  });
  res.json(serialize(assignments));
}));

router.post('/orders/items/:id/cancel', validate(z.object({ body: z.object({
  reason: z.string().trim().min(3).max(500),
  quantity: z.number().int().min(1).max(99).optional(),
  idempotency_key: z.string().trim().min(8).max(120).optional(),
}) }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const b = body(req);
  const item = await prisma.orderItem.findUnique({ where: { id }, select: { orderId: true } });
  if (!item) throw new ApiError(404, 'NOT_FOUND', 'Order item not found.');
  const result = await prisma.$transaction((tx) => applyCancellation(tx, {
    orderId: item.orderId,
    actor: adminActor(req),
    reason: b.reason,
    lines: [{ order_item_id: id, quantity: b.quantity }],
    idempotencyKey: requestKey(req),
    mode: 'admin_approved',
  }));
  await audit(actor(req), AuditAction.UPDATE, 'OrderItem', id, { reason: b.reason, quantity: b.quantity ?? null });
  res.json({
    replayed: result.replayed,
    cancellation_request: serialize(result.cancellationRequest),
    parent_status: lower(result.parentStatus),
    cancelled_lines: result.cancelledLines,
    totals: serialize(result.totals),
  });
}));

router.patch('/orders/items/:id/stock', validate(z.object({ body: z.object({
  unavailable: z.boolean(),
  note: z.string().trim().max(1000).optional(),
  quantity: z.number().int().min(1).max(99).optional(),
  arrange_days: z.coerce.number().int().min(0).max(90).optional(),
  idempotency_key: z.string().trim().min(8).max(120).optional(),
}) }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const b = body(req);
  const item = await prisma.orderItem.findUnique({
    where: { id },
    select: { orderId: true, suborderId: true, sellerId: true, quantity: true, cancelledQuantity: true },
  });
  if (!item) throw new ApiError(404, 'NOT_FOUND', 'Order item not found.');
  if (b.unavailable) {
    if (!item.suborderId || !item.sellerId) {
      throw new ApiError(409, 'STOCK_REPORT_REQUIRES_VENDOR_SUBORDER', 'Only a vendor Suborder item can be reported out of stock.');
    }
    const quantity = b.quantity ?? Math.max(0, item.quantity - item.cancelledQuantity);
    const result = await prisma.$transaction(async (tx) => {
      const reportResult = await reportOutOfStock(tx, {
        suborderId: item.suborderId!,
        orderItemId: id,
        sellerId: item.sellerId!,
        actor: adminActor(req),
        quantity,
        reason: b.note || 'Admin marked stock unavailable after confirmation',
        idempotencyKey: requestKey(req),
      });
      const row = await tx.orderItem.update({
        where: { id },
        data: { stockArrangedDeadlineAt: b.arrange_days ? new Date(Date.now() + b.arrange_days * 86400000) : null },
      });
      await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'OrderItemStock', entityId: id, details: { unavailable: true, quantity } } });
      return { ...reportResult, item: row };
    });
    res.json({
      replayed: result.replayed,
      report: serialize(result.report),
      item: serialize(result.item),
    });
    return;
  }
  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.orderItem.update({
      where: { id },
      data: { stockUnavailableAt: null, stockUnavailableNote: null, stockArrangedDeadlineAt: null },
    });
    await recordEvent(tx, {
      orderId: item.orderId,
      orderItemId: id,
      actor: adminActor(req),
      action: OrderEventAction.STOCK_REPORT,
      previousStatus: 'UNAVAILABLE',
      newStatus: 'AVAILABLE',
      reason: b.note ?? 'Admin cleared stock hold',
      idempotencyKey: requestKey(req),
    });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'OrderItemStock', entityId: id, details: { unavailable: false } } });
    return row;
  });
  res.json(serialize(updated));
}));

router.get('/orders/stock-reports', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  const where = q.status && q.status !== 'all' ? { status: upper(q.status) as any } : {};
  res.json(await paged('stockUnavailableReport', {
    where,
    include: {
      order: { select: { orderNumber: true, customerName: true } },
      suborder: { select: { suborderNumber: true } },
      orderItem: { select: { productNameSnapshot: true, quantity: true, cancelledQuantity: true } },
      seller: { select: { shopName: true } },
    },
    orderBy: { createdAt: 'desc' },
  }, q));
}));

router.post('/orders/stock-reports/:id/close', validate(z.object({ body: z.object({
  reason: z.string().trim().min(3).max(1000),
  idempotency_key: z.string().trim().min(8).max(120).optional(),
}) }).passthrough()), asyncHandler(async (req, res) => {
  const result = await prisma.$transaction((tx) => closeStockReport(tx, {
    reportId: idParam(req),
    actor: adminActor(req),
    reason: body(req).reason,
    idempotencyKey: requestKey(req),
  }));
  res.json({ replayed: result.replayed, report: serialize(result.report) });
}));

router.get('/orders', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  const sort = String(q.sort ?? 'created_at.desc');
  const [field, direction] = sort.split('.');
  const orderField: Record<string, string> = { created_at: 'createdAt', total: 'total', order_status: 'orderStatus' };
  res.json(await paged('order', {
    where: orderWhere(q),
    include: { items: { include: { seller: { select: { shopName: true } } } } },
    orderBy: { [orderField[field] ?? 'createdAt']: direction === 'asc' ? 'asc' : 'desc' },
  }, q, 25));
}));

router.get('/orders/:id', asyncHandler(async (req, res) => {
  const order = await prisma.order.findUnique({
    where: { id: idParam(req) },
    include: {
      items: { include: { seller: { select: { shopName: true } }, product: { select: { id: true, name: true } }, suborder: { select: { id: true, suborderNumber: true, fulfillmentStatus: true } } } },
      suborders: { orderBy: { createdAt: 'asc' } },
      notes: { orderBy: { createdAt: 'desc' } },
      events: { orderBy: { createdAt: 'asc' }, take: 500 },
      cancellationRequests: { orderBy: { createdAt: 'desc' } },
      stockReports: { orderBy: { createdAt: 'desc' } },
      pickups: true,
      payments: true,
      batches: { include: { batch: { include: { assignments: true } } } },
    },
  });
  if (!order) throw new ApiError(404, 'NOT_FOUND', 'Order not found.');
  res.json(serialize(order));
}));

const ORDER_TARGETS: Record<string, OrderStatus> = Object.fromEntries(
  Object.values(OrderStatus).map((status) => [status.toLowerCase(), status]),
);
const SUBORDER_TARGETS: Record<string, VendorFulfillmentStatus> = Object.fromEntries(
  Object.values(VendorFulfillmentStatus).map((status) => [status.toLowerCase(), status]),
);

router.get('/orders/:id/management', asyncHandler(async (req, res) => {
  const order = await prisma.order.findUnique({
    where: { id: idParam(req) },
    include: {
      suborders: { include: { items: true }, orderBy: { createdAt: 'asc' } },
      items: { include: { suborder: true, seller: { select: { shopName: true } }, product: { select: { id: true, name: true, media: { where: { isPrimary: true }, take: 1, select: { url: true, altText: true } } } } }, orderBy: { createdAt: 'asc' } },
      events: { orderBy: { createdAt: 'asc' }, take: 500 },
      cancellationRequests: { orderBy: { createdAt: 'desc' } },
      stockReports: { orderBy: { createdAt: 'desc' } },
      platformTakeovers: { orderBy: { createdAt: 'desc' } },
      notes: { orderBy: { createdAt: 'desc' } },
      pickups: { orderBy: { updatedAt: 'desc' } },
      payments: { orderBy: { createdAt: 'asc' } },
      batches: { include: { batch: { include: { assignments: true } } } },
    },
  });
  if (!order) throw new ApiError(404, 'NOT_FOUND', 'Order not found.');
  const payload = serialize(order);
  res.json({
    ...payload,
    timeline: payload.events ?? [],
    cancellation_requests: payload.cancellation_requests ?? [],
    stock_reports: payload.stock_reports ?? [],
    platform_takeovers: payload.platform_takeovers ?? [],
    customer_confirmation: {
      status: lower(order.confirmationStatus),
      confirmed_at: order.confirmedAt ? new Date(order.confirmedAt).toISOString() : null,
      confirmed_by_id: order.confirmedById,
      note: order.confirmationNote,
    },
  });
}));

router.post('/orders/:id/transition', validate(z.object({ body: z.object({
  target: z.string().trim().min(3).max(40),
  reason: z.string().trim().min(3).max(1000),
  idempotency_key: z.string().trim().min(8).max(120).optional(),
}) }).passthrough()), asyncHandler(async (req, res) => {
  const target = ORDER_TARGETS[lower(body(req).target) ?? ''];
  if (!target) throw new ApiError(400, 'VALIDATION_ERROR', 'Unknown order status.');
  const updated = await prisma.$transaction((tx) => transitionOrder(tx, {
    orderId: idParam(req),
    target,
    actor: adminActor(req),
    reason: body(req).reason,
    idempotencyKey: requestKey(req),
  }));
  await audit(actor(req), AuditAction.UPDATE, 'Order', updated.id, { target: target.toLowerCase(), reason: body(req).reason });
  res.json(serialize(updated));
}));

router.post('/orders/suborders/:id/transition', validate(z.object({ body: z.object({
  target: z.string().trim().min(3).max(40),
  reason: z.string().trim().min(3).max(1000),
  note: z.string().trim().max(1000).optional(),
  idempotency_key: z.string().trim().min(8).max(120).optional(),
}) }).passthrough()), asyncHandler(async (req, res) => {
  const target = SUBORDER_TARGETS[lower(body(req).target) ?? ''];
  if (!target) throw new ApiError(400, 'VALIDATION_ERROR', 'Unknown Suborder status.');
  const updated = await prisma.$transaction((tx) => transitionSuborder(tx, {
    suborderId: idParam(req),
    target,
    actor: adminActor(req),
    reason: body(req).reason,
    note: body(req).note ?? null,
    idempotencyKey: requestKey(req),
  }));
  await audit(actor(req), AuditAction.UPDATE, 'Suborder', updated.id, { target: target.toLowerCase() });
  res.json(serialize(updated));
}));

router.post('/orders/cancellation-requests/:id/review', validate(z.object({ body: z.object({
  approve: z.boolean(),
  reason: z.string().trim().min(3).max(1000),
  idempotency_key: z.string().trim().min(8).max(120).optional(),
}) }).passthrough()), asyncHandler(async (req, res) => {
  const result = await prisma.$transaction((tx) => reviewCancellationRequest(tx, {
    requestId: idParam(req),
    actor: adminActor(req),
    approve: body(req).approve,
    reason: body(req).reason,
    idempotencyKey: requestKey(req),
  }));
  res.json({ replayed: result.replayed, request: serialize(result.request) });
}));

const CUSTOMER_CONFIRMATION_OUTCOMES: Record<string, ConfirmationStatus> = {
  confirmed: ConfirmationStatus.CONFIRMED,
  declined: ConfirmationStatus.DECLINED,
  not_reachable: ConfirmationStatus.NOT_REACHABLE,
};

const customerConfirmationSchema = z.object({
  body: z.object({
    outcome: z.enum(['confirmed', 'declined', 'not_reachable']),
    reason: z.string().trim().max(1000).optional(),
    delivery_date: z.string().optional(),
    window_start: z.string().nullable().optional(),
    window_end: z.string().nullable().optional(),
    idempotency_key: z.string().trim().min(8).max(120).optional(),
  }).passthrough(),
});

router.post('/orders/:id/customer-confirmation', validate(customerConfirmationSchema), asyncHandler(async (req, res) => {
  const b = (req.parsed as z.infer<typeof customerConfirmationSchema>).body;
  const result = await prisma.$transaction((tx) => recordCustomerConfirmation(tx, {
    orderId: idParam(req),
    outcome: CUSTOMER_CONFIRMATION_OUTCOMES[b.outcome]!,
    actor: adminActor(req),
    reason: b.reason ?? null,
    deliveryDate: b.delivery_date ?? null,
    windowStart: b.window_start ?? null,
    windowEnd: b.window_end ?? null,
    idempotencyKey: requestKey(req),
  }));
  await audit(actor(req), AuditAction.UPDATE, 'Order', result.order.id, {
    customer_confirmation: b.outcome,
  });
  res.json({
    replayed: result.replayed,
    order: { ...serialize(result.order), confirmation_status: lower(result.order.confirmationStatus) },
  });
}));

router.post('/orders/:id/confirm', validate(z.object({ body: z.object({
  delivery_date: z.string().optional(), window_start: z.string().nullable().optional(),
  window_end: z.string().nullable().optional(), note: z.string().max(1000).optional(),
  idempotency_key: z.string().trim().min(8).max(120).optional(),
}) }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const b = body(req);
  const result = await prisma.$transaction((tx) => recordCustomerConfirmation(tx, {
    orderId: id,
    outcome: ConfirmationStatus.CONFIRMED,
    actor: adminActor(req),
    reason: b.note ?? null,
    deliveryDate: b.delivery_date ?? null,
    windowStart: b.window_start ?? null,
    windowEnd: b.window_end ?? null,
    idempotencyKey: requestKey(req),
  }));
  await audit(actor(req), AuditAction.UPDATE, 'Order', id, { status: 'customer_confirmed' });
  res.json({ ...serialize(result.order), confirmation_status: lower(result.order.confirmationStatus) });
}));

router.post('/orders/:id/reject', validate(z.object({ body: z.object({
  reason: z.string().trim().min(3).max(1000),
  idempotency_key: z.string().trim().min(8).max(120).optional(),
}) }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const result = await prisma.$transaction((tx) => recordCustomerConfirmation(tx, {
    orderId: id,
    outcome: ConfirmationStatus.DECLINED,
    actor: adminActor(req),
    reason: body(req).reason,
    idempotencyKey: requestKey(req),
  }));
  await audit(actor(req), AuditAction.UPDATE, 'Order', id, { status: 'customer_declined' });
  res.json({
    replayed: result.replayed,
    order: { ...serialize(result.order), confirmation_status: lower(result.order.confirmationStatus) },
    totals: null,
  });
}));

const suborderAcceptanceSchema = z.object({
  body: z.object({
    reason: z.string().trim().max(1000).optional(),
    note: z.string().trim().max(1000).optional(),
    idempotency_key: z.string().trim().min(8).max(120).optional(),
  }).passthrough(),
});

router.post('/orders/suborders/:id/accept', validate(suborderAcceptanceSchema), asyncHandler(async (req, res) => {
  const b = (req.parsed as z.infer<typeof suborderAcceptanceSchema>).body;
  const result = await prisma.$transaction((tx) => recordFulfillmentAcceptance(tx, {
    suborderId: idParam(req),
    outcome: FulfillmentAcceptanceStatus.ACCEPTED,
    actor: adminActor(req),
    reason: b.reason ?? b.note ?? 'Admin accepted PLATFORM fulfilment responsibility',
    idempotencyKey: requestKey(req),
  }));
  await audit(actor(req), AuditAction.UPDATE, 'Suborder', result.suborder.id, { platform_acceptance: 'accepted' });
  res.json({ replayed: result.replayed, suborder_id: result.suborder.id, status: lower(result.suborder.fulfillmentStatus) });
}));

router.post('/orders/suborders/:id/decline', validate(suborderAcceptanceSchema), asyncHandler(async (req, res) => {
  const b = (req.parsed as z.infer<typeof suborderAcceptanceSchema>).body;
  const result = await prisma.$transaction((tx) => recordFulfillmentAcceptance(tx, {
    suborderId: idParam(req),
    outcome: FulfillmentAcceptanceStatus.DECLINED,
    actor: adminActor(req),
    reason: b.reason ?? b.note ?? null,
    idempotencyKey: requestKey(req),
  }));
  await audit(actor(req), AuditAction.UPDATE, 'Suborder', result.suborder.id, { platform_acceptance: 'declined' });
  res.json({ replayed: result.replayed, suborder_id: result.suborder.id, status: lower(result.suborder.fulfillmentStatus) });
}));

const takeoverQuoteSchema = z.object({
  query: z.object({
    product_id: z.string().uuid(),
    variant_id: z.string().uuid().optional(),
  }),
});

router.get('/orders/:id/takeover-quote', validate(takeoverQuoteSchema), asyncHandler(async (req, res) => {
  const { product_id, variant_id } = (req.parsed as z.infer<typeof takeoverQuoteSchema>).query;
  const order = await prisma.order.findUnique({ where: { id: idParam(req) }, select: { id: true } });
  if (!order) throw new ApiError(404, 'NOT_FOUND', 'Order not found.');
  const quote = await prisma.$transaction((tx) => getReplacementQuote(tx, {
    productId: product_id,
    variantId: variant_id ?? null,
  }));
  res.json(quote);
}));

router.post('/orders/:id/takeover', validate(z.object({ body: z.object({
  order_item_id: z.string().uuid(),
  quantity: z.number().int().min(1).max(99),
  reason: z.string().trim().min(3).max(1000),
  source_reference: z.string().trim().min(3).max(1000),
  source_product_id: z.string().uuid(),
  source_variant_id: z.string().uuid().optional(),
  sourcing_cost: z.number().min(0),
  selling_price: z.number().min(0),
  idempotency_key: z.string().trim().min(8).max(120).optional(),
}) }).passthrough()), asyncHandler(async (req, res) => {
  const b = body(req);
  const result = await prisma.$transaction((tx) => createPlatformTakeover(tx, {
    orderId: idParam(req),
    orderItemId: b.order_item_id,
    quantity: b.quantity,
    reason: b.reason,
    sourceReference: b.source_reference,
    sourceProductId: b.source_product_id,
    sourceVariantId: b.source_variant_id ?? null,
    sourcingCost: b.sourcing_cost,
    sellingPrice: b.selling_price,
    actor: adminActor(req),
    idempotencyKey: requestKey(req),
  }));
  await audit(actor(req), AuditAction.UPDATE, 'OrderItem', b.order_item_id, {
    platform_takeover: result.takeover.status.toLowerCase(),
  });
  const takeover = result.takeover;
  res.json({
    replayed: result.replayed,
    takeover: {
      ...serialize(takeover),
      status: lower(takeover.status),
      sourcing_cost: Number(takeover.sourcingCost.toString()),
      original_unit_price: Number(takeover.originalUnitPrice.toString()),
      approved_unit_price: Number(takeover.approvedUnitPrice.toString()),
      margin: Number(takeover.margin.toString()),
    },
  });
}));

router.post('/orders/:id/consolidate', validate(z.object({ body: z.object({
  note: z.string().trim().max(1000).optional(),
  idempotency_key: z.string().trim().min(8).max(120).optional(),
}) }).passthrough()), asyncHandler(async (req, res) => {
  const result = await prisma.$transaction((tx) => consolidateOrder(tx, {
    orderId: idParam(req),
    actor: adminActor(req),
    note: body(req).note ?? null,
    idempotencyKey: requestKey(req),
  }));
  await audit(actor(req), AuditAction.UPDATE, 'Order', idParam(req), { action: 'consolidated', batch_id: result.batchId ?? null });
  res.json({ replayed: result.replayed, batch_id: result.batchId ?? null, order_status: 'ready_for_dispatch' });
}));

router.post('/orders/:id/cod-collection', validate(z.object({ body: z.object({
  amounts: z.array(z.object({ id: z.string().uuid(), amount: z.coerce.number().min(0) })).min(1),
  idempotency_key: z.string().trim().min(8).max(120).optional(),
}) }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const b = body(req);
  const ids = b.amounts.map((item: any) => item.id);
  const items = await prisma.orderItem.findMany({ where: { id: { in: ids }, orderId: id }, select: { id: true } });
  if (items.length !== ids.length) throw new ApiError(404, 'NOT_FOUND', 'An order item was not found.');
  const amount = b.amounts.reduce((sum: number, item: any) => sum + num(item.amount), 0);
  const result = await prisma.$transaction(async (tx) => {
    const collected = await collectCod(tx, {
      orderId: id,
      actor: adminActor(req),
      amount,
      idempotencyKey: requestKey(req),
    });
    if (!collected.replayed) {
      for (const item of b.amounts) {
        await tx.orderItem.update({
          where: { id: item.id },
          data: { collectedAmount: item.amount, collectedAt: new Date() },
        });
      }
    }
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'OrderCollection', entityId: id, details: { count: ids.length, amount } } });
    return collected;
  });
  const order = await prisma.order.findUnique({ where: { id }, select: { paymentStatus: true } });
  res.json({
    replayed: result.replayed,
    payment: serialize(result.payment),
    order_payment_status: lower(order?.paymentStatus),
  });
}));

router.post('/orders/:id/notes', validate(z.object({ body: z.object({ note: z.string().min(1).max(4000) }) }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const note = await prisma.$transaction(async (tx) => {
    const row = await tx.adminOrderNote.create({ data: { orderId: id, createdBy: actor(req), note: body(req).note } });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.INSERT, entity: 'AdminOrderNote', entityId: id } });
    return row;
  });
  res.status(201).json(serialize(note));
}));

// Manual orders are stored as Order(source=MANUAL); no duplicate table is used.
router.get('/manual-orders', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  const where = { ...orderWhere(q), source: OrderSource.MANUAL };
  res.json(await paged('order', {
    where,
    include: { items: true, payments: true, createdBy: { select: { id: true, fullName: true, email: true } } },
    orderBy: { createdAt: 'desc' },
  }, q));
}));

router.get('/manual-orders/drivers', asyncHandler(async (_req, res) => {
  const rows = await prisma.driverApplication.findMany({
    where: {
      status: DriverApplicationStatus.APPROVED,
      isAvailable: true,
      user: { status: 'ACTIVE', roles: { some: { role: 'DRIVER' } } },
    },
    include: { user: { select: { fullName: true, phone: true } } },
  });
  res.json(serialize(rows));
}));

router.get('/manual-orders/:id/fulfillment', asyncHandler(async (req, res) => {
  const id = idParam(req);
  const order = await prisma.order.findFirst({ where: { id, source: OrderSource.MANUAL }, include: { items: true, pickups: true } });
  if (!order) throw new ApiError(404, 'NOT_FOUND', 'Manual order not found.');
  const assignment = await prisma.driverAssignment.findUnique({ where: { orderId: id }, include: { driver: { select: { fullName: true, phone: true } }, otp: true } });
  res.json(serialize({ order, assignment }));
}));

router.get('/manual-orders/:id/proof-url', asyncHandler(async (req, res) => {
  const assignment = await prisma.driverAssignment.findUnique({ where: { orderId: idParam(req) }, select: { deliveryProofPath: true } });
  if (!assignment?.deliveryProofPath) throw new ApiError(404, 'NOT_FOUND', 'Delivery proof not found.');
  const key = assignment.deliveryProofPath.replace(/^delivery-proofs\//, '');
  await audit(actor(req), AuditAction.VIEW_VENDOR_DOCUMENT, 'DeliveryProof', idParam(req));
  res.json({ url: signedUrl('delivery-proofs', key) });
}));

router.post('/manual-orders/:id/otp/generate', asyncHandler(async (req, res) => {
  const id = idParam(req);
  const assignment = await prisma.driverAssignment.findUnique({ where: { orderId: id } });
  if (!assignment || assignment.status !== DriverAssignmentStatus.PICKED_UP) {
    throw new ApiError(400, 'INVALID_STATUS', 'There is no active picked-up delivery for this order. OTP becomes available after the assigned driver picks up the parcel.');
  }
  const code = numericCode(6);
  await prisma.deliveryOtpSecret.upsert({
    where: { assignmentId: assignment.id },
    create: { assignmentId: assignment.id, orderId: id, otpHash: hashOtp('delivery', code), expiresAt: new Date(Date.now() + 30 * 60000) },
    update: { otpHash: hashOtp('delivery', code), expiresAt: new Date(Date.now() + 30 * 60000), attempts: 0, verifiedAt: null },
  });
  await audit(actor(req), AuditAction.UPDATE, 'DeliveryOtp', id);
  // Shown once to the acting admin; only a hash is persisted.
  res.json({ generated: true, code });
}));

router.post('/orders/:id/otp/generate', asyncHandler(async (req, res) => {
  const id = idParam(req);
  const assignment = await prisma.driverAssignment.findUnique({ where: { orderId: id } });
  if (!assignment || assignment.status !== DriverAssignmentStatus.PICKED_UP) {
    throw new ApiError(400, 'INVALID_STATUS', 'A delivery OTP can only be generated for an active picked-up assignment.');
  }
  const code = numericCode(6);
  const expiresAt = new Date(Date.now() + 30 * 60_000);
  await prisma.deliveryOtpSecret.upsert({
    where: { assignmentId: assignment.id },
    create: { assignmentId: assignment.id, orderId: id, otpHash: hashOtp('delivery', code), expiresAt },
    update: { otpHash: hashOtp('delivery', code), expiresAt, attempts: 0, verifiedAt: null },
  });
  await audit(actor(req), AuditAction.UPDATE, 'DeliveryOtp', id);
  res.json({ generated: true, code, expires_at: expiresAt.toISOString() });
}));

router.get('/orders/:id/otp', asyncHandler(async (req, res) => {
  const assignment = await prisma.driverAssignment.findUnique({
    where: { orderId: idParam(req) },
    include: { otp: { select: { expiresAt: true, verifiedAt: true, attempts: true } } },
  });
  if (!assignment?.otp || assignment.status !== DriverAssignmentStatus.PICKED_UP) {
    throw new ApiError(404, 'NOT_FOUND', 'No active delivery OTP was found.');
  }
  await audit(actor(req), AuditAction.VIEW_VENDOR_DOCUMENT, 'DeliveryOtp', assignment.orderId);
  res.json({
    status: assignment.otp.verifiedAt ? 'verified' : assignment.otp.expiresAt <= new Date() ? 'expired' : 'available',
    expires_at: assignment.otp.expiresAt.toISOString(),
    attempts: assignment.otp.attempts,
  });
}));

router.get('/manual-orders/:id/otp', asyncHandler(async (req, res) => {
  const assignment = await prisma.driverAssignment.findUnique({ where: { orderId: idParam(req) }, include: { otp: true } });
  if (!assignment?.otp || assignment.status !== DriverAssignmentStatus.PICKED_UP) {
    throw new ApiError(400, 'INVALID_STATUS', 'There is no active picked-up delivery for this order. OTP becomes available after the assigned driver picks up the parcel.');
  }
  await audit(actor(req), AuditAction.VIEW_VENDOR_DOCUMENT, 'DeliveryOtp', idParam(req));
  res.json({ status: 'available', expires_at: assignment.otp.expiresAt.toISOString() });
}));

router.post('/manual-orders/:id/assign-driver', validate(z.object({ body: z.object({
  driver_user_id: z.string().uuid(), item_ids: z.array(z.string().uuid()).optional(),
}) }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const order = await prisma.order.findFirst({ where: { id, source: OrderSource.MANUAL }, select: { id: true } });
  if (!order) throw new ApiError(404, 'NOT_FOUND', 'Manual order not found.');
  const assignment = await prisma.$transaction(async (tx) => {
    await assertAssignableDriver(tx, body(req).driver_user_id);
    await lockEligibleDeliveryOrder(tx, id);
    const existing = await tx.driverAssignment.findUnique({ where: { orderId: id } });
    if (existing && existing.status !== DriverAssignmentStatus.ASSIGNED) {
      throw new ApiError(409, 'INVALID_ASSIGNMENT_STATUS', 'A delivery cannot be reassigned after pickup or closure.');
    }
    const row = existing
      ? await tx.driverAssignment.update({
        where: { id: existing.id },
        data: { driverUserId: body(req).driver_user_id, assignedById: actor(req) },
      })
      : await tx.driverAssignment.create({
        data: { orderId: id, driverUserId: body(req).driver_user_id, assignedById: actor(req) },
      });
    if (!existing || existing.driverUserId !== body(req).driver_user_id) {
      await tx.driverEvent.create({
        data: {
          assignmentId: row.id,
          orderId: id,
          driverUserId: body(req).driver_user_id,
          eventType: existing ? DriverEventType.REASSIGNED : DriverEventType.ASSIGNED,
        },
      });
    }
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'ManualOrderDriver', entityId: id } });
    return row;
  });
  res.json(serialize(assignment));
}));

router.patch('/manual-orders/items/:id/fulfillment', validate(z.object({ body: z.object({
  action: z.enum(['approve', 'reject', 'collected', 'ready', 'unpicked']), note: z.string().max(1000).optional(),
}) }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const b = body(req);
  const statusMap: Record<string, VendorFulfillmentStatus> = {
    approve: VendorFulfillmentStatus.ACCEPTED, reject: VendorFulfillmentStatus.CANCELLED,
    collected: VendorFulfillmentStatus.DELIVERED, ready: VendorFulfillmentStatus.SHIPPED,
    unpicked: VendorFulfillmentStatus.PROCESSING,
  };
  const item = await prisma.$transaction(async (tx) => {
    const existing = await tx.orderItem.findUnique({ where: { id }, select: { orderId: true, vendorFulfillmentStatus: true } });
    if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Order item not found.');
    const row = await tx.orderItem.update({ where: { id }, data: {
      vendorFulfillmentStatus: statusMap[b.action], vendorNote: optionalText(b.note, 1000), vendorUpdatedAt: new Date(),
      ...(b.action === 'ready' ? { deliveryStatus: DeliveryStatus.READY } : {}),
    } });
    await recordEvent(tx, {
      orderId: existing.orderId,
      orderItemId: id,
      actor: adminActor(req),
      action: OrderEventAction.STATUS_TRANSITION,
      previousStatus: lower(existing.vendorFulfillmentStatus),
      newStatus: lower(statusMap[b.action]),
      reason: b.note ?? `Manual order item ${b.action}`,
      metadata: { manual_fulfillment: true },
    });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'ManualOrderFulfillment', entityId: id, details: { action: b.action } } });
    return row;
  });
  res.json(serialize(item));
}));

const manualAddressSchema = z.object({
  recipient_name: z.string().trim().min(1).max(150),
  phone: z.string().trim().min(1).max(32).optional(),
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

const manualLineSchema = z.object({
  product_id: z.string().uuid(),
  variant_id: z.string().uuid().nullable().optional(),
  quantity: z.number().int().min(1).max(99),
});

const manualOrderSchema = z.object({ body: z.object({
  idempotency_key: z.string().trim().min(8).max(120),
  draft_id: z.string().uuid().nullable().optional(),
  customer_id: z.string().uuid().nullable().optional(),
  channel: z.string().trim().min(2).max(30),
  channel_note: z.string().trim().max(200).nullable().optional(),
  customer_name: z.string().trim().min(1).max(150),
  customer_phone: z.string().trim().regex(/^(?:03\d{9}|\+923\d{9})$/, 'Enter exactly 03001234567 or +923001234567.'),
  customer_email: z.email().nullable().optional(),
  shipping_address: manualAddressSchema,
  customer_note: z.string().trim().max(1000).nullable().optional(),
  items: z.array(manualLineSchema).min(1).max(50),
  expected_lines: z.array(manualLineSchema.extend({
    unit_price: z.number().min(0).nullable().optional(),
  })).max(50).nullable().optional(),
  delivery_lat: z.number().min(-90).max(90).nullable().optional(),
  delivery_lng: z.number().min(-180).max(180).nullable().optional(),
  delivery_location_name: z.string().trim().max(300).nullable().optional(),
  phone_verified: z.boolean().optional().default(false),
  phone_verification_evidence: z.string().trim().max(1000).nullable().optional(),
  consent_status: z.enum(['pending', 'recorded', 'declined', 'not_reachable']).optional().default('recorded'),
  consent_evidence: z.string().trim().max(1000).nullable().optional(),
  payment_method: z.enum(['unconfirmed', 'cod', 'bank_transfer', 'card', 'cash', 'other']).optional().default('cod'),
  paid_amount: z.number().min(0).nullable().optional(),
  external_reference: z.string().trim().max(200).nullable().optional(),
}).passthrough() }).passthrough();

function manualChannel(value: unknown): ManualOrderChannel {
  const normalized = String(value ?? '').trim().toLowerCase().replaceAll('-', '_');
  if (['whatsapp', 'wa'].includes(normalized)) return ManualOrderChannel.WHATSAPP;
  if (['phone', 'phone_call', 'call'].includes(normalized)) return ManualOrderChannel.PHONE_CALL;
  if (normalized === 'facebook') return ManualOrderChannel.FACEBOOK;
  if (normalized === 'instagram') return ManualOrderChannel.INSTAGRAM;
  if (['direct', 'direct_customer', 'walk_in', 'walkin'].includes(normalized)) return ManualOrderChannel.DIRECT_CUSTOMER;
  if (normalized === 'other') return ManualOrderChannel.OTHER;
  throw new ApiError(400, 'VALIDATION_ERROR', 'Unknown manual order source channel.');
}

function manualConsent(value: unknown): ManualConsentStatus {
  const map: Record<string, ManualConsentStatus> = {
    pending: ManualConsentStatus.PENDING,
    recorded: ManualConsentStatus.RECORDED,
    declined: ManualConsentStatus.DECLINED,
    not_reachable: ManualConsentStatus.NOT_REACHABLE,
  };
  return map[String(value ?? 'recorded').toLowerCase()] ?? ManualConsentStatus.PENDING;
}

function manualInput(req: Request, defaults: Partial<ManualOrderInput> = {}): ManualOrderInput {
  const b = body(req);
  return {
    draft_id: b.draft_id ?? defaults.draft_id ?? null,
    channel: manualChannel(b.channel),
    channel_note: optionalText(b.channel_note, 200),
    customer_id: b.customer_id ?? null,
    customer_name: b.customer_name,
    customer_phone: b.customer_phone,
    customer_email: b.customer_email ?? null,
    shipping_address: jsonValue(b.shipping_address ?? {}),
    customer_note: optionalText(b.customer_note, 1000),
    items: b.items,
    expected_lines: b.expected_lines ?? null,
    delivery_lat: b.delivery_lat ?? null,
    delivery_lng: b.delivery_lng ?? null,
    delivery_location_name: optionalText(b.delivery_location_name, 300),
    phone_verified: b.phone_verified === true,
    phone_verification_evidence: optionalText(b.phone_verification_evidence, 1000),
    consent_status: manualConsent(b.consent_status),
    consent_evidence: optionalText(b.consent_evidence, 1000),
    payment_method: upper(b.payment_method) as PaymentMethod ?? PaymentMethod.UNCONFIRMED,
    paid_amount: b.paid_amount ?? 0,
    external_reference: optionalText(b.external_reference, 200),
    idempotency_key: requestKey(req)!,
    actor: adminActor(req),
  };
}

router.post('/manual-orders/quote', validate(manualOrderSchema), asyncHandler(async (req, res) => {
  const quote = await prisma.$transaction((tx) => quoteManualOrder(tx, manualInput(req)));
  res.json(serialize({
    ...quote,
    lines: quote.lines.map((line) => ({
      product_id: line.productId,
      variant_id: line.variantId,
      seller_id: line.sellerId,
      quantity: line.quantity,
      unit_price: apiMoney(line.unitPrice),
      line_total: apiMoney(line.lineTotal),
    })),
  }));
}));

router.post('/manual-orders/drafts', validate(manualOrderSchema), asyncHandler(async (req, res) => {
  const input = manualInput(req);
  let draft;
  try {
    draft = await prisma.$transaction((tx) => saveManualDraft(tx, input));
  } catch (error) {
    if ((error as { code?: string })?.code !== 'P2002') throw error;
    const replay = await prisma.manualOrderDraft.findUnique({ where: { idempotencyKey: input.idempotency_key } });
    if (!replay) throw error;
    if (replay.fingerprint !== manualFingerprint(input)) {
      throw new ApiError(409, 'IDEMPOTENCY_FINGERPRINT_MISMATCH', 'The draft key was used for different manual order details.');
    }
    draft = replay;
  }
  await audit(actor(req), AuditAction.INSERT, 'ManualOrderDraft', draft.id);
  res.status(201).json(serialize(draft));
}));

router.patch('/manual-orders/drafts/:id', validate(manualOrderSchema), asyncHandler(async (req, res) => {
  const draft = await prisma.$transaction((tx) =>
    saveManualDraft(tx, manualInput(req, { draft_id: idParam(req) })));
  await audit(actor(req), AuditAction.UPDATE, 'ManualOrderDraft', draft.id);
  res.json(serialize(draft));
}));

router.get('/manual-orders/drafts', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  res.json(await paged('manualOrderDraft', {
    where: { status: ManualOrderDraftStatus.DRAFT },
    orderBy: { updatedAt: 'desc' },
  }, q));
}));

router.get('/manual-orders/drafts/:id', asyncHandler(async (req, res) => {
  const draft = await prisma.manualOrderDraft.findUnique({ where: { id: idParam(req) } });
  if (!draft) throw new ApiError(404, 'NOT_FOUND', 'Manual order draft not found.');
  res.json(serialize(draft));
}));

router.post('/manual-orders/drafts/:id/discard', asyncHandler(async (req, res) => {
  const draft = await prisma.manualOrderDraft.findUnique({ where: { id: idParam(req) } });
  if (!draft || draft.status !== ManualOrderDraftStatus.DRAFT) {
    throw new ApiError(404, 'NOT_FOUND', 'Manual order draft not found.');
  }
  const updated = await prisma.manualOrderDraft.update({
    where: { id: draft.id },
    data: { status: ManualOrderDraftStatus.DISCARDED },
  });
  await audit(actor(req), AuditAction.DELETE, 'ManualOrderDraft', draft.id);
  res.json(serialize(updated));
}));

router.post('/manual-orders/drafts/:id/convert', validate(manualOrderSchema), asyncHandler(async (req, res) => {
  const result = await prisma.$transaction((tx) =>
    convertManualDraft(tx, idParam(req), manualInput(req, { draft_id: idParam(req) })));
  await audit(actor(req), AuditAction.INSERT, 'ManualOrder', result.order.id, { from_draft: idParam(req) });
  res.status(201).json(serialize(result));
}));

router.post('/manual-orders', validate(manualOrderSchema), asyncHandler(async (req, res) => {
  const input = manualInput(req);
  let result;
  try {
    result = await prisma.$transaction((tx) => createManualOrder(tx, input));
  } catch (error) {
    if ((error as { code?: string })?.code !== 'P2002') throw error;
    const replay = await prisma.order.findUnique({ where: { manualIdempotencyKey: input.idempotency_key } });
    if (!replay) throw error;
    if (replay.manualRequestFingerprint !== manualFingerprint(input)) {
      throw new ApiError(409, 'IDEMPOTENCY_FINGERPRINT_MISMATCH', 'The idempotency key was used for different manual order details.');
    }
    result = { order: replay, replayed: true };
  }
  await audit(actor(req), AuditAction.INSERT, 'ManualOrder', result.order.id, {
    channel: result.order.manualChannel?.toLowerCase() ?? null,
    replayed: result.replayed,
  });
  res.status(result.replayed ? 200 : 201).json(serialize(result));
}));

router.patch('/manual-orders/:id', validate(manualOrderSchema), asyncHandler(async (req, res) => {
  const result = await prisma.$transaction((tx) => updateManualOrder(tx, idParam(req), manualInput(req)));
  await audit(actor(req), AuditAction.UPDATE, 'ManualOrder', result.order.id);
  res.json(serialize(result));
}));

router.post('/manual-orders/:id/reserve', asyncHandler(async (req, res) => {
  const result = await prisma.$transaction((tx) => reserveManualStock(tx, idParam(req), adminActor(req)));
  await audit(actor(req), AuditAction.UPDATE, 'ManualOrderStock', idParam(req));
  res.json(serialize(result));
}));

router.delete('/manual-orders/:id', asyncHandler(async (req, res) => {
  const id = idParam(req);
  await prisma.$transaction(async (tx) => {
    const existing = await tx.order.findFirst({
      where: { id, source: OrderSource.MANUAL },
      include: { suborders: { select: { acceptanceStatus: true } }, payments: { select: { id: true } } },
    });
    if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Manual order not found.');
    if (existing.confirmationStatus !== ConfirmationStatus.PENDING || existing.manualStockReserved
      || existing.suborders.some((row) => row.acceptanceStatus !== FulfillmentAcceptanceStatus.PENDING)) {
      throw new ApiError(409, 'ORDER_CANNOT_BE_DELETED', 'Only unconfirmed manual orders with no acceptance or reservation can be deleted.');
    }
    await tx.order.delete({ where: { id } });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.DELETE, entity: 'ManualOrder', entityId: id } });
  });
  res.status(204).send();
}));

router.get('/manual-orders/:id', asyncHandler(async (req, res) => {
  const order = await prisma.order.findFirst({
    where: { id: idParam(req), source: OrderSource.MANUAL },
    include: {
      items: true,
      suborders: { include: { items: true }, orderBy: { createdAt: 'asc' } },
      payments: true,
      events: { orderBy: { createdAt: 'asc' }, take: 500 },
      createdBy: { select: { id: true, fullName: true, email: true } },
    },
  });
  if (!order) throw new ApiError(404, 'NOT_FOUND', 'Manual order not found.');
  res.json(serialize(order));
}));

// ---------------------------------------------------------------------------
// Inventory
// ---------------------------------------------------------------------------

async function adjustInventory(
  tx: any,
  input: { product_id?: string; inventory_id?: string; variant_id?: string | null; quantity: number; note?: string | null; actorId: string },
) {
  let productId = input.product_id;
  let variantId = input.variant_id ?? null;
  let current = null as any;
  if (input.inventory_id) {
    current = await tx.inventory.findUnique({ where: { id: input.inventory_id } });
    if (!current) throw new ApiError(404, 'NOT_FOUND', 'Inventory record not found.');
    productId = current.productId;
    variantId = current.variantId;
  } else if (productId) {
    current = await tx.inventory.findFirst({ where: { productId, variantId } });
  }
  if (!productId) throw new ApiError(400, 'VALIDATION_ERROR', 'A product or inventory record is required.');
  const inventory = await setPhysicalStock(tx, { productId, variantId, quantity: input.quantity });
  await tx.inventoryMovement.create({
    data: {
      productId,
      variantId,
      quantityDelta: inventory.quantity - (current?.quantity ?? 0),
      movementType: InventoryMovementType.ADJUSTMENT,
      referenceId: inventory.id,
      note: input.note ?? 'Admin stock adjustment',
      actorId: input.actorId,
    },
  });
  return inventory;
}

router.get('/inventory', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  const search = contains(q.search);
  res.json(await paged('inventory', {
    where: search ? { product: { name: search } } : {},
    include: {
      product: { select: { name: true, sku: true, trackInventory: true } },
      variant: { select: { optionLabel: true, optionValue: true, sku: true } },
    },
    orderBy: { updatedAt: 'desc' },
  }, q));
}));

router.post('/inventory/adjust', validate(z.object({ body: z.object({
  product_id: z.string().uuid().optional(), inventory_id: z.string().uuid().optional(),
  variant_id: z.string().uuid().nullable().optional(),
  quantity: z.coerce.number().int().min(0), note: z.string().max(1000).optional(),
}).passthrough() }).passthrough()), asyncHandler(async (req, res) => {
  const b = body(req);
  const inventory = await prisma.$transaction(async (tx) => {
    const row = await adjustInventory(tx, { ...b, actorId: actor(req) });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'Inventory', entityId: row.id, details: { quantity: b.quantity } } });
    return row;
  });
  res.json(serialize(inventory));
}));

router.post('/inventory/bulk', validate(z.object({ body: z.object({
  adjustments: z.array(z.object({
    product_id: z.string().uuid().optional(), inventory_id: z.string().uuid().optional(),
    variant_id: z.string().uuid().nullable().optional(),
    quantity: z.coerce.number().int().min(0), note: z.string().max(1000).optional(),
  })).min(1).max(200),
}).passthrough() }).passthrough()), asyncHandler(async (req, res) => {
  const rows = await prisma.$transaction(async (tx) => {
    const saved: any[] = [];
    for (const item of body(req).adjustments) saved.push(await adjustInventory(tx, { ...item, actorId: actor(req) }));
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'Inventory', entityId: 'bulk', details: { count: saved.length } } });
    return saved;
  });
  res.json({ updated: rows.length, items: serialize(rows) });
}));

// ---------------------------------------------------------------------------
// Drivers and customers

router.get('/drivers', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  const search = contains(q.search);
  const availability = String(q.status ?? '').toLowerCase();
  res.json(await paged('driverApplication', {
    where: {
      status: DriverApplicationStatus.APPROVED,
      user: { status: 'ACTIVE', roles: { some: { role: 'DRIVER' } } },
      ...(search ? { OR: [{ fullName: search }, { phone: search }, { companyName: search }] } : {}),
      ...(availability === 'available' ? { isAvailable: true } : availability === 'unavailable' ? { isAvailable: false } : {}),
    },
    include: { user: { select: { id: true, email: true, fullName: true, phone: true, status: true } } },
    orderBy: [{ isAvailable: 'desc' }, { lastLocationAt: 'desc' }, { updatedAt: 'desc' }],
  }, q));
}));

router.patch('/drivers/:id/availability', validate(z.object({
  body: z.object({ available: z.boolean(), note: z.string().max(500).optional() }).passthrough(),
}).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const b = body(req);
  const row = await prisma.$transaction(async (tx) => {
    const current = await tx.driverApplication.findFirst({
      where: {
        id,
        status: DriverApplicationStatus.APPROVED,
        user: { status: 'ACTIVE', roles: { some: { role: 'DRIVER' } } },
      },
      select: { id: true, isAvailable: true, fullName: true },
    });
    if (!current) throw new ApiError(404, 'APPROVED_DRIVER_NOT_FOUND', 'An active approved driver was not found.');
    const updated = await tx.driverApplication.update({
      where: { id },
      data: { isAvailable: b.available },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor(req),
        action: AuditAction.UPDATE,
        entity: 'DriverAvailability',
        entityId: id,
        details: { available: b.available, driver_name: current.fullName, note: optionalText(b.note, 500) },
      },
    });
    return updated;
  });
  res.json(serialize(row));
}));

// ---------------------------------------------------------------------------

router.get('/drivers/customers', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  const search = contains(q.search);
  res.json(await paged('user', {
    where: {
      roles: { some: { role: 'CUSTOMER' } },
      ...(search ? { OR: [{ fullName: search }, { phone: search }, { email: search }] } : {}),
    },
    include: {
      customerDriverAccess: { select: { enabled: true } },
      driverApplication: { select: { status: true } },
    },
    orderBy: { createdAt: 'desc' },
  }, q));
}));

router.patch('/drivers/customers/:id/access', validate(z.object({ body: z.object({ enabled: z.boolean() }) }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const row = await prisma.$transaction(async (tx) => {
    const customer = await tx.user.findFirst({
      where: { id, roles: { some: { role: 'CUSTOMER' } } },
      select: { id: true },
    });
    if (!customer) throw new ApiError(404, 'CUSTOMER_NOT_FOUND', 'Customer account not found.');
    const access = await tx.customerDriverAccess.upsert({
      where: { userId: id },
      create: { userId: id, enabled: body(req).enabled, enabledById: actor(req), enabledAt: new Date() },
      update: { enabled: body(req).enabled, enabledById: actor(req), enabledAt: new Date() },
    });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'CustomerDriverAccess', entityId: id, details: { enabled: body(req).enabled } } });
    return access;
  });
  res.json(serialize(row));
}));

router.get('/drivers/applications', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  const search = contains(q.search);
  res.json(await paged('driverApplication', {
    where: {
      ...(search ? { OR: [{ fullName: search }, { phone: search }] } : {}),
      ...(q.status && q.status !== 'all' ? { status: upper(q.status) as DriverApplicationStatus } : {}),
    },
    include: { user: { select: { email: true, status: true } } },
    orderBy: { createdAt: 'desc' },
  }, q));
}));

router.patch('/drivers/applications/:id/review', validate(z.object({ body: z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'suspended']), note: z.string().max(1000).optional(),
}).passthrough() }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const b = body(req);
  const status = upper(b.status) as DriverApplicationStatus;
  const application = await prisma.$transaction(async (tx) => {
    const current = await tx.driverApplication.findUnique({
      where: { id },
      include: { user: { select: { status: true } } },
    });
    if (!current) throw new ApiError(404, 'NOT_FOUND', 'Driver application not found.');
    if (status === DriverApplicationStatus.APPROVED && current.user.status !== 'ACTIVE') {
      throw new ApiError(409, 'ACCOUNT_NOT_ACTIVE', 'A suspended or deleted customer account cannot be approved as a Driver.');
    }
    const row = await tx.driverApplication.update({
      where: { id },
      data: { status, adminNote: optionalText(b.note, 1000), reviewedById: actor(req), reviewedAt: new Date(), ...(status === DriverApplicationStatus.APPROVED ? {} : { isAvailable: false }) },
    });
    const driverRole = await tx.userRole.findUnique({
      where: { userId_role: { userId: row.userId, role: 'DRIVER' } },
      select: { userId: true },
    });
    let roleChanged = false;
    if (status === DriverApplicationStatus.APPROVED) {
      if (!driverRole) {
        await tx.userRole.create({ data: { userId: row.userId, role: 'DRIVER', assignedById: actor(req) } });
        roleChanged = true;
      }
    } else if (driverRole) {
      await tx.userRole.delete({ where: { userId_role: { userId: row.userId, role: 'DRIVER' } } });
      roleChanged = true;
    }
    if (roleChanged || current.status !== status) {
      await tx.refreshToken.updateMany({
        where: { userId: row.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    await tx.auditLog.create({ data: { actorId: actor(req), action: status === DriverApplicationStatus.SUSPENDED ? AuditAction.SUSPEND : AuditAction.UPDATE, entity: 'DriverApplication', entityId: id, details: { status: lower(status) } } });
    return row;
  });
  res.json(serialize(application));
}));

router.patch('/drivers/applications/:id/company', validate(z.object({ body: z.object({ company_name: z.string().max(150) }) }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const row = await prisma.$transaction(async (tx) => {
    const application = await tx.driverApplication.update({ where: { id }, data: { companyName: body(req).company_name } });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'DriverApplication', entityId: id, details: { company_name: body(req).company_name } } });
    return application;
  });
  res.json(serialize(row));
}));

router.get('/drivers/assignments', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  const search = contains(q.search);
  res.json(await paged('driverAssignment', {
    where: {
      ...(search ? { driver: { OR: [{ fullName: search }, { phone: search }] } } : {}),
      ...(q.status && q.status !== 'all' ? { status: upper(q.status) as DriverAssignmentStatus } : {}),
    },
    include: { driver: { select: { fullName: true, phone: true } }, order: { select: { orderNumber: true, customerName: true, total: true } } },
    orderBy: { assignedAt: 'desc' },
  }, q));
}));

router.get('/drivers/cash', asyncHandler(async (_req, res) => {
  const rows = await prisma.driverAssignment.findMany({
    where: { codCollectedAmount: { not: null } },
    include: { driver: { select: { fullName: true, phone: true } }, order: { select: { orderNumber: true, total: true } } },
    orderBy: { assignedAt: 'desc' },
  });
  res.json(serialize(rows));
}));

router.post('/drivers/cash/reconcile', validate(z.object({ body: z.object({
  assignment_id: z.string().uuid(), amount: z.coerce.number().min(0), note: z.string().max(1000).optional(),
}).passthrough() }).passthrough()), asyncHandler(async (req, res) => {
  const b = body(req);
  const result = await prisma.$transaction(async (tx) => {
    // Serialise financial posting for this assignment. The lock is held for the
    // whole transaction so concurrent retries cannot post twice.
    await tx.$queryRaw`SELECT \`id\` FROM \`DriverAssignment\` WHERE \`id\` = ${b.assignment_id} FOR UPDATE`;
    const current = await tx.driverAssignment.findUnique({ where: { id: b.assignment_id } });
    if (!current) throw new ApiError(404, 'NOT_FOUND', 'Driver assignment not found.');
    if (current.codCollectedAmount === null) {
      throw new ApiError(409, 'COD_NOT_COLLECTED', 'Driver-reported COD must exist before reconciliation.');
    }
    const collectedAmount = Number(current.codCollectedAmount);
    const amount = Math.round(Number(b.amount) * 100) / 100;
    if (amount > collectedAmount) {
      throw new ApiError(
        400,
        'RECONCILIATION_ABOVE_COLLECTED',
        'Reconciled cash cannot exceed the amount the driver reported as collected.',
        { collected_amount: collectedAmount },
      );
    }
    const note = optionalText(b.note, 1000);
    if (amount !== collectedAmount && !note) {
      throw new ApiError(400, 'RECONCILIATION_NOTE_REQUIRED', 'A reconciliation note is required when the received amount differs from the driver-reported amount.');
    }
    // A completed reconciliation is an immutable financial record. An exact
    // retry returns the original result; any differing retry is rejected.
    if (current.cashReconciledAt) {
      if (Number(current.cashReconciledAmount) === amount && (current.cashReconciliationNote ?? null) === note) {
        return { assignment: current, replayed: true };
      }
      throw new ApiError(
        409,
        'ALREADY_RECONCILED',
        'This assignment has already been reconciled with different financial details.',
        { reconciled_amount: decimalNumber(current.cashReconciledAmount) },
      );
    }
    const assignment = await tx.driverAssignment.update({ where: { id: b.assignment_id }, data: {
      cashReconciledAmount: amount, cashReconciledAt: new Date(), cashReconciledById: actor(req), cashReconciliationNote: note,
    } });
    const eventDetails = {
      amount,
      collected_amount: collectedAmount,
      note,
      reconciled_by: actor(req),
    };
    await tx.driverEvent.create({ data: {
      assignmentId: assignment.id,
      orderId: assignment.orderId,
      driverUserId: assignment.driverUserId,
      eventType: DriverEventType.CASH_RECONCILED,
      details: eventDetails,
    } });
    await tx.auditLog.create({ data: {
      actorId: actor(req),
      action: AuditAction.UPDATE,
      entity: 'DriverCash',
      entityId: assignment.id,
      details: { ...eventDetails, order_id: assignment.orderId, driver_user_id: assignment.driverUserId },
    } });
    return { assignment, replayed: false };
  });
  res.json({ ...serialize(result.assignment), replayed: result.replayed });
}));

router.get('/drivers/:id/document-url', asyncHandler(async (req, res) => {
  const id = idParam(req);
  const column = String(query(req).column ?? 'cnic_front_path');
  const allowed: Record<string, string> = {
    cnic_front_path: 'cnicFrontPath', cnic_back_path: 'cnicBackPath', vehicle_plate_image_path: 'vehiclePlateImagePath',
  };
  if (!allowed[column]) throw new ApiError(400, 'VALIDATION_ERROR', 'The driver document is not supported.');
  const application = await prisma.driverApplication.findUnique({ where: { id } });
  if (!application) throw new ApiError(404, 'NOT_FOUND', 'Driver application not found.');
  const key = (application as any)[allowed[column]];
  if (!key) throw new ApiError(404, 'NOT_FOUND', 'Document not found.');
  await audit(actor(req), AuditAction.VIEW_VENDOR_DOCUMENT, 'DriverDocument', id, { column });
  res.json({ url: signedUrl('driver-documents', String(key).replace(/^driver-documents\//, '')) });
}));

router.get('/drivers/:id/proof-url', asyncHandler(async (req, res) => {
  const driverUserId = idParam(req);
  const assignmentId = String(query(req).assignment_id ?? '');
  const assignment = await prisma.driverAssignment.findFirst({
    where: { id: assignmentId, driverUserId },
    select: { deliveryProofPath: true },
  });
  if (!assignment?.deliveryProofPath) throw new ApiError(404, 'NOT_FOUND', 'Delivery proof not found.');
  await audit(actor(req), AuditAction.VIEW_VENDOR_DOCUMENT, 'DeliveryProof', assignmentId);
  res.json({ url: signedUrl('delivery-proofs', assignment.deliveryProofPath.replace(/^delivery-proofs\//, '')) });
}));

router.get('/customers', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  const search = contains(q.search);
  const result = await paged('user', {
    where: {
      roles: { some: { role: 'CUSTOMER' as any } },
      ...(search ? { OR: [{ fullName: search }, { email: search }, { phone: search }] } : {}),
      ...(q.status && q.status !== 'all' ? { status: upper(q.status) as any } : {}),
    },
    select: {
      id: true, fullName: true, email: true, phone: true, avatarUrl: true, status: true,
      suspensionReason: true, suspendedAt: true, suspendedById: true, createdAt: true, updatedAt: true,
      ordersCustomer: { select: { total: true, orderStatus: true } },
    },
    orderBy: { createdAt: 'desc' },
  }, q);
  const items = (result.items as Array<Record<string, any>>).map((customer) => {
    const orders = Array.isArray(customer.orders_customer) ? customer.orders_customer : [];
    const completedValue = orders
      .filter((order) => order.order_status !== OrderStatus.CANCELLED && order.order_status !== OrderStatus.FAILED)
      .reduce((sum, order) => sum + num(order.total), 0);
    const profile = { ...customer };
    delete profile.orders_customer;
    return { ...profile, order_count: orders.length, lifetime_value: completedValue };
  });
  res.json({ ...result, items });
}));

router.get('/customers/:id', asyncHandler(async (req, res) => {
  const customer = await prisma.user.findUnique({
    where: { id: idParam(req) },
    select: {
      id: true, fullName: true, email: true, phone: true, avatarUrl: true, status: true,
      suspensionReason: true, suspendedAt: true, createdAt: true,
      addresses: true,
      ordersCustomer: { select: { id: true, orderNumber: true, total: true, orderStatus: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 50 },
    },
  });
  if (!customer) throw new ApiError(404, 'NOT_FOUND', 'Customer not found.');
  res.json(serialize(customer));
}));

router.patch('/customers/:id/suspension', validate(z.object({ body: z.object({
  suspended: z.boolean(), reason: z.string().max(1000).optional(),
}).passthrough() }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const b = body(req);
  if (b.suspended) assertNotProtected(id);
  const customer = await prisma.$transaction(async (tx) => {
    const row = await tx.user.update({ where: { id }, data: {
      status: b.suspended ? 'SUSPENDED' : 'ACTIVE',
      suspensionReason: b.suspended ? requiredText(b.reason, 'reason', 1000) : null,
      suspendedAt: b.suspended ? new Date() : null,
      suspendedById: b.suspended ? actor(req) : null,
    } });
    if (b.suspended) {
      await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    await tx.auditLog.create({ data: { actorId: actor(req), action: b.suspended ? AuditAction.SUSPEND : AuditAction.RESTORE, entity: 'User', entityId: id, details: { suspended: b.suspended } } });
    return row;
  });
  res.json(serialize(customer));
}));

router.get('/account-suspensions', validate(genericListSchema), asyncHandler(async (req, res) => {
  res.json(await paged('auditLog', {
    where: { action: { in: [AuditAction.SUSPEND, AuditAction.RESTORE] } },
    include: { actor: { select: { email: true, fullName: true } } },
    orderBy: { createdAt: 'desc' },
  }, query(req)));
}));

// ---------------------------------------------------------------------------
// Notifications, support and cases
// ---------------------------------------------------------------------------

async function enqueueOutbox(tx: any, input: { channel: OutboxChannel; recipientUserId?: string | null; recipientEmail?: string | null; subject?: string | null; payload: Prisma.InputJsonObject }) {
  await tx.notificationOutbox.create({
    data: {
      channel: input.channel,
      dedupeKey: `admin:${input.channel.toLowerCase()}:${randomUUID()}`,
      recipientUserId: input.recipientUserId ?? null,
      recipientEmail: input.recipientEmail ?? null,
      subject: input.subject ?? null,
      payload: input.payload,
    },
  });
}

router.get('/notifications', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  res.json(await paged('notification', {
    where: { userId: actor(req), audience: NotificationAudience.ADMIN },
    orderBy: { createdAt: 'desc' },
  }, q));
}));

router.get('/notifications/unread-count', asyncHandler(async (req, res) => {
  const count = await prisma.notification.count({
    where: { userId: actor(req), audience: NotificationAudience.ADMIN, readAt: null },
  });
  res.json({ count });
}));

router.patch('/notifications/:id/read', asyncHandler(async (req, res) => {
  const row = await prisma.notification.updateMany({
    where: { id: idParam(req), userId: actor(req) },
    data: { readAt: new Date() },
  });
  if (!row.count) throw new ApiError(404, 'NOT_FOUND', 'Notification not found.');
  res.json({ read: true });
}));

router.post('/notifications/read-all', asyncHandler(async (req, res) => {
  const row = await prisma.notification.updateMany({
    where: { userId: actor(req), audience: NotificationAudience.ADMIN, readAt: null },
    data: { readAt: new Date() },
  });
  res.json({ updated: row.count });
}));

router.get('/push/recipients', asyncHandler(async (_req, res) => {
  const [customers, products] = await Promise.all([
    prisma.user.findMany({
      where: { roles: { some: { role: 'CUSTOMER' as any } }, status: 'ACTIVE' },
      select: { id: true, fullName: true, email: true },
      orderBy: { fullName: 'asc' },
      take: 1000,
    }),
    prisma.product.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 1000 }),
  ]);
  res.json(serialize({ customers, products }));
}));

router.post('/push/test', validate(z.object({ body: z.object({
  recipient_user_ids: z.array(z.string().uuid()).max(500).optional(),
  title: z.string().min(1).max(180), body: z.string().min(1).max(2000),
}).passthrough() }).passthrough()), asyncHandler(async (req, res) => {
  const b = body(req);
  const tokens = await prisma.pushToken.findMany({
    where: { userId: { in: b.recipient_user_ids?.length ? b.recipient_user_ids : [actor(req)] } },
    select: { userId: true, token: true, platform: true },
    take: 500,
  });
  await prisma.auditLog.create({ data: { actorId: actor(req), action: AuditAction.INSERT, entity: 'PushTest', entityId: 'bulk', details: { recipients: tokens.length, delivery: 'unavailable' } } });
  throw new ApiError(503, 'PUSH_DELIVERY_UNAVAILABLE', tokens.length
    ? 'Push tokens are registered, but no central push provider is configured. No delivery was queued.'
    : 'No registered push token was found for the selected account.');
}));

router.post('/notifications', validate(z.object({ body: z.object({
  recipient_user_ids: z.array(z.string().uuid()).min(1).max(500),
  title: z.string().min(1).max(180), body: z.string().min(1).max(2000),
  kind: z.enum(['store', 'account', 'order', 'system']).optional(),
}).passthrough() }).passthrough()), asyncHandler(async (req, res) => {
  const b = body(req);
  const recipients = await prisma.user.findMany({
    where: { id: { in: b.recipient_user_ids } }, select: { id: true, email: true },
  });
  await prisma.$transaction(async (tx) => {
    await tx.notification.createMany({ data: recipients.map((row) => ({
      userId: row.id, title: b.title, body: b.body,
      kind: (b.kind ? upper(b.kind) : NotificationKind.SYSTEM) as NotificationKind,
      audience: NotificationAudience.CUSTOMER,
    })) });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.INSERT, entity: 'Notification', entityId: 'bulk', details: { recipients: recipients.length } } });
  });
  res.json({ created: recipients.length });
}));

router.post('/notifications/broadcast', validate(z.object({ body: z.object({
  product_id: z.string().uuid().optional(),
  recipient_user_ids: z.array(z.string().uuid()).min(1).max(500),
  title: z.string().min(1).max(180), body: z.string().min(1).max(2000),
}).passthrough() }).passthrough()), asyncHandler(async (req, res) => {
  const b = body(req);
  let productSlug: string | null = null;
  if (b.product_id) {
    const product = await prisma.product.findUnique({ where: { id: b.product_id }, select: { id: true, slug: true } });
    if (!product) throw new ApiError(404, 'NOT_FOUND', 'Product not found.');
    productSlug = typeof product.slug === 'string' && product.slug.trim() ? product.slug.trim() : null;
  }
  const recipients = await prisma.user.findMany({ where: { id: { in: b.recipient_user_ids } }, select: { id: true } });
  await prisma.$transaction(async (tx) => {
    await tx.notification.createMany({ data: recipients.map((row) => ({
      userId: row.id, title: b.title, body: b.body, kind: NotificationKind.STORE,
      audience: NotificationAudience.CUSTOMER, linkUrl: productSlug ? `/products/${encodeURIComponent(productSlug)}` : null,
    })) });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.INSERT, entity: 'NotificationBroadcast', entityId: b.product_id ?? 'all', details: { recipients: recipients.length } } });
  });
  res.json({ created: recipients.length });
}));

router.get('/cases', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  const search = contains(q.search);
  res.json(await paged('case', {
    where: {
      ...(search ? { order: { orderNumber: search } } : {}),
      ...(q.status && q.status !== 'all' ? { status: upper(q.status) as CaseStatus } : {}),
      ...(q.kind && q.kind !== 'all' ? { caseKind: upper(q.kind) as any } : {}),
    },
    include: {
      order: { select: { orderNumber: true, customerName: true } },
      orderItem: { select: { productNameSnapshot: true, deliveryStatus: true } },
      buyer: { select: { fullName: true, email: true } },
      seller: { select: { shopName: true } },
      refunds: true,
    },
    orderBy: { createdAt: 'desc' },
  }, q));
}));

router.patch('/cases/:id/decision', validate(z.object({ body: z.object({
  decision: z.enum(['approved', 'rejected', 'resolved']), admin_decision: z.string().min(3).max(2000),
}).passthrough() }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const b = body(req);
  const existing = await prisma.case.findUnique({
    where: { id },
    include: { orderItem: { select: { id: true, deliveryStatus: true } } },
  });
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Case not found.');
  if (b.decision === 'approved' && ['RETURN', 'REFUND', 'DAMAGED', 'WRONG_ITEM'].includes(existing.caseKind)) {
    const evidence = Array.isArray(existing.evidence) ? existing.evidence : [];
    if (!existing.orderItem || existing.orderItem.deliveryStatus !== DeliveryStatus.DELIVERED || evidence.length === 0) {
      throw new ApiError(400, 'INVALID_CASE', 'Returns must reference a delivered order item and include required evidence.');
    }
  }
  const status = b.decision === 'approved' ? CaseStatus.APPROVED : b.decision === 'resolved' ? CaseStatus.RESOLVED : CaseStatus.REJECTED;
  const row = await prisma.$transaction(async (tx) => {
    const updated = await tx.case.update({ where: { id }, data: {
      status, adminDecision: b.admin_decision, decidedById: actor(req), decidedAt: new Date(),
    } });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'Case', entityId: id, details: { status: lower(status) } } });
    return updated;
  });
  res.json(serialize(row));
}));

router.get('/cases/:id/evidence-url', asyncHandler(async (req, res) => {
  const id = idParam(req);
  const requested = String(query(req).path ?? '');
  const row = await prisma.case.findUnique({ where: { id }, select: { evidence: true } });
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'Case not found.');
  const evidence = Array.isArray(row.evidence) ? row.evidence : [];
  const paths = evidence.map((item) => typeof item === 'string' ? item : String((item as any)?.path ?? ''));
  if (!requested || !paths.some((item) => item === requested || item.replace(/^complaint-evidence\//, '') === requested)) {
    throw new ApiError(404, 'NOT_FOUND', 'Evidence not found.');
  }
  await audit(actor(req), AuditAction.VIEW_VENDOR_DOCUMENT, 'CaseEvidence', id, { path: requested });
  res.json({ url: signedUrl('complaint-evidence', requested.replace(/^complaint-evidence\//, '')) });
}));

router.get('/support/tickets', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  const search = contains(q.search);
  res.json(await paged('supportTicket', {
    where: {
      ...(search ? { OR: [{ subject: search }, { requesterEmail: search }, { requesterName: search }] } : {}),
      ...(q.kind && q.kind !== 'all' ? { kind: upper(q.kind) as any } : {}),
      ...(q.status && q.status !== 'all' ? { status: upper(q.status) as SupportTicketStatus } : {}),
    },
    include: { seller: { select: { shopName: true } }, messages: { orderBy: { createdAt: 'asc' } } },
    orderBy: { updatedAt: 'desc' },
  }, q));
}));

router.get('/support/tickets/:id/messages', asyncHandler(async (req, res) => {
  const rows = await prisma.supportMessage.findMany({
    where: { ticketId: idParam(req) }, include: { sender: { select: { fullName: true, email: true } } }, orderBy: { createdAt: 'asc' },
  });
  res.json(serialize(rows));
}));

router.post('/support/tickets/:id/messages', validate(z.object({ body: z.object({ message: z.string().min(1).max(4000) }) }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const ticket = await prisma.supportTicket.findUnique({ where: { id }, select: { requesterId: true, requesterEmail: true, subject: true } });
  if (!ticket) throw new ApiError(404, 'NOT_FOUND', 'Support ticket not found.');
  const row = await prisma.$transaction(async (tx) => {
    const message = await tx.supportMessage.create({ data: {
      ticketId: id, senderId: actor(req), senderRole: SenderRole.ADMIN, message: body(req).message,
    } });
    await tx.notificationOutbox.create({ data: {
      channel: OutboxChannel.EMAIL,
      dedupeKey: `support-reply:${message.id}`,
      recipientUserId: ticket.requesterId,
      recipientEmail: ticket.requesterEmail,
      subject: `JTBazar support: ${ticket.subject}`,
      payload: { event: 'support_reply', message: body(req).message, ticket_id: id, ticket_subject: ticket.subject },
    } });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.INSERT, entity: 'SupportMessage', entityId: id } });
    return message;
  });
  res.status(201).json(serialize(row));
}));

router.patch('/support/tickets/:id', validate(z.object({ body: z.object({
  subject: z.string().min(1).max(180).optional(), admin_response: z.string().max(4000).optional(),
}).passthrough() }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const b = body(req);
  const row = await prisma.$transaction(async (tx) => {
    const ticket = await tx.supportTicket.update({ where: { id }, data: {
      ...(b.subject ? { subject: b.subject } : {}),
      ...(b.admin_response !== undefined ? { adminResponse: b.admin_response } : {}),
    } });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'SupportTicket', entityId: id } });
    return ticket;
  });
  res.json(serialize(row));
}));

router.patch('/support/tickets/:id/status', validate(z.object({ body: z.object({ status: z.enum(['open', 'in_progress', 'resolved']) }) }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const status = upper(body(req).status) as SupportTicketStatus;
  const row = await prisma.$transaction(async (tx) => {
    const ticket = await tx.supportTicket.update({ where: { id }, data: { status } });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'SupportTicket', entityId: id, details: { status: lower(status) } } });
    return ticket;
  });
  res.json(serialize(row));
}));

// ---------------------------------------------------------------------------
// Finance, settings, files and audit log
// ---------------------------------------------------------------------------

router.get('/refunds', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  const search = contains(q.search);
  const result = await paged('refundRecord', {
    where: {
      ...(q.status && q.status !== 'all' ? { status: upper(q.status) as RefundStatus } : {}),
      ...(q.method && q.method !== 'all' ? { method: upper(q.method) as RefundMethod } : {}),
      ...(q.order_id ? { orderId: q.order_id } : {}),
      ...(q.case_id ? { caseId: q.case_id } : {}),
      ...(q.seller_id ? { orderItem: { sellerId: q.seller_id } } : {}),
      ...(search ? { OR: [{ adminNote: search }, { reference: search }, { order: { orderNumber: search } }] } : {}),
    },
    include: {
      order: { select: { id: true, orderNumber: true, customerName: true, customerPhone: true } },
      case: { select: { id: true, caseKind: true, status: true, reason: true } },
      orderItem: { select: { id: true, productNameSnapshot: true, quantity: true, lineTotal: true, suborderId: true } },
      buyer: { select: { id: true, fullName: true, email: true, phone: true } },
      createdBy: { select: { fullName: true, email: true } },
    },
    orderBy: { createdAt: 'desc' },
  }, q);
  res.json({
    ...result,
    items: result.items.map((item: any) => ({
      ...item,
      status: refundStatus(item),
      method: refundMethod(item),
    })),
  });
}));

router.get('/refunds/eligible-items', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  const { page, pageSize } = paging(q);
  res.json(serialize(await listRefundEligibleItems(prisma, {
    search: q.search ? String(q.search).trim() : undefined,
    status: q.status ? String(q.status) : undefined,
    page,
    pageSize,
  })));
}));

router.get('/refunds/:id', asyncHandler(async (req, res) => {
  const refund = await refundDetail(prisma, idParam(req));
  res.json(serialize({ ...refund, status: refundStatus(refund), method: refundMethod(refund) }));
}));

router.get('/refunds/:id/history', asyncHandler(async (req, res) => {
  const id = idParam(req);
  await refundDetail(prisma, id);
  res.json(serialize(await financialHistory(prisma, 'RefundRecord', id)));
}));

router.post('/refunds', validate(z.object({ body: z.object({
  case_id: z.string().uuid(), amount: z.coerce.number().gt(0), method: z.enum(['cash', 'bank_transfer', 'wallet', 'card_gateway', 'other']),
  reference: z.string().trim().max(200).nullable().optional(), note: z.string().trim().min(3).max(2000),
  idempotency_key: z.string().trim().min(8).max(120).optional(),
}).passthrough() }).passthrough()), asyncHandler(async (req, res) => {
  const b = body(req);
  const key = requestKey(req) ?? `case-refund:${b.case_id}:${b.amount}:${b.method}:${actor(req)}`;
  const financialInput = {
    caseId: b.case_id as string,
    amount: b.amount as number,
    method: upper(b.method) as RefundMethod,
    reference: b.reference ?? null,
    note: b.note as string,
    actorId: actor(req),
    idempotencyKey: key,
    idempotencyFingerprint: refundFingerprint({ ...b, actor_id: actor(req) }),
  };
  const result = await prisma.$transaction((tx) => createCaseRefund(tx, financialInput));
  res.status(result.replayed ? 200 : 201).json(serialize(result.refund));
}));

router.patch('/refunds/:id/status', validate(z.object({ body: z.object({
  status: z.enum(['completed', 'failed', 'cancelled']),
  reference: z.string().trim().max(200).nullable().optional(),
  note: z.string().trim().max(2000).nullable().optional(),
}).passthrough() }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const b = body(req);
  const row = await prisma.$transaction((tx) => updateRefundStatus(tx, {
    refundId: id,
    status: upper(b.status) as RefundStatus,
    reference: b.reference ?? undefined,
    note: b.note ?? undefined,
    actorId: actor(req),
  }));
  res.json(serialize({ ...row, status: refundStatus(row), method: refundMethod(row) }));
}));

router.patch('/refunds/:id/method', validate(z.object({ body: z.object({
  method: z.enum(['cash', 'bank_transfer', 'wallet', 'card_gateway', 'other']),
  reference: z.string().trim().max(200).nullable().optional(),
}).passthrough() }).passthrough()), asyncHandler(async (req, res) => {
  const id = idParam(req);
  const b = body(req);
  const row = await prisma.$transaction((tx) => setRefundMethod(tx, {
    refundId: id,
    method: upper(b.method) as RefundMethod,
    reference: b.reference ?? null,
    actorId: actor(req),
  }));
  res.json(serialize({ ...row, status: refundStatus(row), method: refundMethod(row) }));
}));

router.get('/settlements/balances', asyncHandler(async (_req, res) => {
  res.json(serialize(await vendorBalances(prisma)));
}));

router.get('/settlements/candidates', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  const { page, pageSize } = paging(q);
  res.json(serialize(await settlementCandidates(prisma, {
    sellerId: q.seller_id ? String(q.seller_id) : undefined,
    search: q.search ? String(q.search).trim() : undefined,
    page,
    pageSize,
  })));
}));

router.get('/settlements/batches', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  res.json(await paged('settlementBatch', {
    where: q.seller_id ? { sellerId: q.seller_id } : {},
    include: { seller: { select: { shopName: true } }, items: true },
    orderBy: { createdAt: 'desc' },
  }, q));
}));

router.get('/settlements/batches/:id', asyncHandler(async (req, res) => {
  const batch = await settlementDetail(prisma, idParam(req));
  res.json(serialize(batch));
}));

router.get('/settlements/batches/:id/history', asyncHandler(async (req, res) => {
  const id = idParam(req);
  await settlementDetail(prisma, id);
  res.json(serialize(await financialHistory(prisma, 'SettlementBatch', id)));
}));

router.get('/settlements/items', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  res.json(await paged('settlementItem', {
    where: q.seller_id ? { sellerId: q.seller_id } : {},
    include: { seller: { select: { shopName: true } }, order: { select: { orderNumber: true } } },
    orderBy: { createdAt: 'desc' },
  }, q));
}));

router.post('/settlements', validate(z.object({ body: z.object({
  seller_id: z.string().uuid(), item_ids: z.array(z.string().uuid()).min(1).max(500),
  method: z.enum(['cash', 'bank_transfer', 'wallet', 'other']), reference: z.string().trim().max(200).nullable().optional(),
  admin_note: z.string().trim().min(3).max(2000),
  idempotency_key: z.string().trim().min(8).max(120).optional(),
}).passthrough() }).passthrough()), asyncHandler(async (req, res) => {
  const b = body(req);
  const sortedIds = [...new Set(b.item_ids as string[])].sort();
  const key = requestKey(req) ?? `vendor-settlement:${b.seller_id}:${sortedIds.join(',')}`;
  const result = await prisma.$transaction((tx) => createVendorSettlement(tx, {
    sellerId: b.seller_id,
    itemIds: b.item_ids,
    method: upper(b.method) as SettlementMethod,
    reference: b.reference ?? null,
    note: b.admin_note,
    actorId: actor(req),
    idempotencyKey: key,
    idempotencyFingerprint: settlementFingerprint({ ...b, actor_id: actor(req), item_ids: sortedIds }),
  }));
  res.status(result.replayed ? 200 : 201).json(serialize(result.batch));
}));

const SETTINGS_KEYS = new Set([
  'store.name', 'store.announcement', 'store.support_email', 'store.support_phone', 'store.support_whatsapp',
  'store.currency', 'store.cod_enabled', 'store.return_window_days',
  'store.delivery_fee', 'store.free_delivery_enabled', 'store.additional_delivery_fee', 'store.delivery_pricing',
  'store.marketplace_hours', 'store.commission_percent', 'store.food_area', 'store.food_delivery_fee',
]);

router.get('/store-settings', asyncHandler(async (_req, res) => {
  const rows = await prisma.appSetting.findMany({ where: { key: { in: [...SETTINGS_KEYS] } }, orderBy: { key: 'asc' } });
  res.json(serialize(rows));
}));

router.patch('/store-settings', validate(z.object({ body: z.object({
  values: z.record(z.string(), z.unknown()),
}).passthrough() }).passthrough()), asyncHandler(async (req, res) => {
  const values = body(req).values as Record<string, unknown>;
  for (const key of Object.keys(values)) {
    if (!SETTINGS_KEYS.has(key)) throw new ApiError(400, 'VALIDATION_ERROR', `Setting ${key} is not editable.`);
  }
  await prisma.$transaction(async (tx) => {
    for (const [key, value] of Object.entries(values)) {
      await tx.appSetting.upsert({
        where: { key },
        create: { key, value: jsonValue(value), updatedById: actor(req) },
        update: { value: jsonValue(value), updatedById: actor(req) },
      });
    }
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'AppSetting', entityId: 'bulk', details: { keys: Object.keys(values) } } });
  });
  const rows = await prisma.appSetting.findMany({ where: { key: { in: Object.keys(values) } }, orderBy: { key: 'asc' } });
  res.json(serialize(rows));
}));

router.get('/store-settings/delivery', asyncHandler(async (_req, res) => {
  const rows = await prisma.appSetting.findMany({ where: { key: { startsWith: 'store.delivery' } } });
  res.json(serialize(Object.fromEntries(rows.map((row) => [row.key, row.value]))));
}));

router.patch('/store-settings/delivery', validate(z.object({ body: z.object({
  delivery_fee: z.coerce.number().min(0).optional(),
  free_delivery_enabled: z.boolean().optional(),
  additional_delivery_fee: z.coerce.number().min(0).optional(),
  delivery_pricing: z.unknown().optional(),
}).passthrough() }).passthrough()), asyncHandler(async (req, res) => {
  const b = body(req);
  const values: Record<string, unknown> = {};
  if (b.delivery_fee !== undefined) values['store.delivery_fee'] = b.delivery_fee;
  if (b.free_delivery_enabled !== undefined) values['store.free_delivery_enabled'] = b.free_delivery_enabled;
  if (b.additional_delivery_fee !== undefined) values['store.additional_delivery_fee'] = b.additional_delivery_fee;
  if (b.delivery_pricing !== undefined) values['store.delivery_pricing'] = b.delivery_pricing;
  await prisma.$transaction(async (tx) => {
    for (const [key, value] of Object.entries(values)) {
      await tx.appSetting.upsert({ where: { key }, create: { key, value: jsonValue(value), updatedById: actor(req) }, update: { value: jsonValue(value), updatedById: actor(req) } });
    }
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'DeliverySettings', entityId: 'store', details: { keys: Object.keys(values) } } });
  });
  res.json(serialize(values));
}));

router.get('/store-settings/commission', asyncHandler(async (_req, res) => {
  const [defaultRate, categories] = await Promise.all([
    prisma.appSetting.findUnique({ where: { key: 'store.commission_percent' } }),
    prisma.category.findMany({ select: { id: true, name: true, slug: true } }),
  ]);
  const overrides = await prisma.appSetting.findMany({ where: { key: { startsWith: 'store.category_commission.' } } });
  res.json(serialize({ default_percent: defaultRate?.value ?? 0, categories, overrides }));
}));

router.patch('/store-settings/commission', validate(z.object({ body: z.object({
  default_percent: z.coerce.number().min(0).max(100).optional(),
  category_id: z.string().uuid().optional(), percent: z.coerce.number().min(0).max(100).optional(),
}).passthrough() }).passthrough()), asyncHandler(async (req, res) => {
  const b = body(req);
  const writes: Array<{ key: string; value: number }> = [];
  if (b.default_percent !== undefined) writes.push({ key: 'store.commission_percent', value: b.default_percent });
  if (b.category_id && b.percent !== undefined) writes.push({ key: `store.category_commission.${b.category_id}`, value: b.percent });
  if (!writes.length) throw new ApiError(400, 'VALIDATION_ERROR', 'No commission setting was provided.');
  await prisma.$transaction(async (tx) => {
    for (const item of writes) {
      await tx.appSetting.upsert({ where: { key: item.key }, create: { key: item.key, value: item.value, updatedById: actor(req) }, update: { value: item.value, updatedById: actor(req) } });
    }
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'CommissionSettings', entityId: 'store', details: { keys: writes.map((item) => item.key) } } });
  });
  res.json(serialize(writes));
}));

router.get('/store-settings/food-area', asyncHandler(async (_req, res) => {
  const rows = await prisma.appSetting.findMany({ where: { key: { startsWith: 'store.food_' } } });
  res.json(serialize(Object.fromEntries(rows.map((row) => [row.key, row.value]))));
}));

router.patch('/store-settings/food-area', validate(z.object({ body: z.object({
  food_area: z.unknown().optional(), food_delivery_fee: z.coerce.number().min(0).optional(),
}).passthrough() }).passthrough()), asyncHandler(async (req, res) => {
  const b = body(req);
  const values: Record<string, unknown> = {};
  if (b.food_area !== undefined) values['store.food_area'] = b.food_area;
  if (b.food_delivery_fee !== undefined) values['store.food_delivery_fee'] = b.food_delivery_fee;
  await prisma.$transaction(async (tx) => {
    for (const [key, value] of Object.entries(values)) {
      await tx.appSetting.upsert({ where: { key }, create: { key, value: jsonValue(value), updatedById: actor(req) }, update: { value: jsonValue(value), updatedById: actor(req) } });
    }
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.UPDATE, entity: 'FoodAreaSettings', entityId: 'store', details: { keys: Object.keys(values) } } });
  });
  res.json(serialize(values));
}));

router.get('/audit-log', validate(genericListSchema), asyncHandler(async (req, res) => {
  const q = query(req);
  res.json(await paged('auditLog', {
    where: {
      ...(q.actor_id ? { actorId: q.actor_id } : {}),
      ...(q.action ? { action: upper(q.action) as AuditAction } : {}),
      ...(q.entity ? { entity: contains(q.entity) } : {}),
      ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: new Date(String(q.from)) } : {}), ...(q.to ? { lte: new Date(String(q.to)) } : {}) } } : {}),
    },
    include: { actor: { select: { email: true, fullName: true } } },
    orderBy: { createdAt: 'desc' },
  }, q));
}));

router.post('/uploads', validate(z.object({ body: z.object({
  bucket: z.string().min(1).max(80), file_name: z.string().min(1).max(180),
  mime_type: z.string().min(1).max(80), base64: z.string().min(1), owner_type: z.string().max(60).optional(),
}).passthrough() }).passthrough()), asyncHandler(async (req, res) => {
  const b = body(req);
  const allowedDocuments = new Set(['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']);
  const video = new Set(['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v']);
  const extra = [...allowedDocuments, ...video];
  const key = `${randomUUID()}/${b.file_name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const uploaded = await saveBase64Upload(b.bucket, key, b.base64, b.mime_type, 50 * 1024 * 1024, extra);
  const object = await prisma.$transaction(async (tx) => {
    const row = await tx.storageObject.create({ data: {
      bucket: uploaded.bucket, storageKey: uploaded.key, publicUrl: uploaded.url,
      ownerUserId: actor(req), ownerType: b.owner_type ?? 'admin',
      checksum: uploadSignature(b.base64), mimeType: b.mime_type, sizeBytes: BigInt(Buffer.from(b.base64, 'base64').length),
    } });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.INSERT, entity: 'StorageObject', entityId: row.id, details: { bucket: b.bucket } } });
    return row;
  });
  res.status(201).json({ ...serialize(object), url: uploaded.url, key: uploaded.key });
}));

router.delete('/uploads', validate(z.object({ body: z.object({
  bucket: z.string().min(1).max(80), storage_key: z.string().min(1).max(512),
}).passthrough() }).passthrough()), asyncHandler(async (req, res) => {
  const b = body(req);
  const object = await prisma.storageObject.findUnique({ where: { storageKey: b.storage_key } });
  if (!object || object.bucket !== b.bucket) throw new ApiError(404, 'NOT_FOUND', 'Upload not found.');
  await prisma.$transaction(async (tx) => {
    await tx.storageObject.update({ where: { id: object.id }, data: { status: 'DELETED' } });
    await tx.auditLog.create({ data: { actorId: actor(req), action: AuditAction.DELETE, entity: 'StorageObject', entityId: object.id } });
  });
  await removeUpload(b.bucket, b.storage_key).catch(() => undefined);
  res.status(204).send();
}));

router.get('/file-url', asyncHandler(async (req, res) => {
  const bucket = String(query(req).bucket ?? '');
  const path = String(query(req).path ?? '');
  if (!bucket || !path || !/^[0-9a-f-]{36}\/[^/]+$/i.test(path)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'The file path is not valid.');
  }
  res.json({ url: signedUrl(bucket, path) });
}));

export default router;
