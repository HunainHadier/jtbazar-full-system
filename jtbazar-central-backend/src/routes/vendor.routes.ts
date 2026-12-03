import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { Router, type Request } from 'express';
import {
  AuditAction,
  BannerCampaignType,
  CaseStatus,
  DailyStatus,
  FulfillmentAcceptanceStatus,
  InventoryMovementType,
  MfaFactorType,
  ModerationStatus,
  NotificationAudience,
  NotificationKind,
  Role,
  OutboxChannel,
  PromotionPosition,
  PromotionStatus,
  PublicationStatus,
  SenderRole,
  SellerStatus,
  SupportTicketKind,
  SupportTicketStatus,
  TargetPlatform,
  UserStatus,
  VendorFulfillmentStatus,
  VendorPickupStatus,
  Prisma,
} from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { requireAuth } from '../middleware/auth';
import { requireVendor } from '../middleware/vendor';
import { ApiError } from '../middleware/errorHandler';
import { validate } from '../middleware/validate';
import { currentUser } from '../modules/auth/service';
import { logEvent } from '../modules/logging';
import {
  isFoodSuborder,
  markSuborderReady,
  recordFulfillmentAcceptance,
  reportOutOfStock,
  transitionSuborder,
  type Actor,
} from '../modules/orderManagement/orderManagement.service';
import { saveBase64Upload, removeUpload, readUpload, uploadSignature } from '../modules/storage/localStorage';
import { availableQuantity, setPhysicalStock } from '../modules/inventory/inventory.service';
import { asyncHandler } from '../utils/asyncHandler';
import { codeFromName, slugify, variantCode, withUniqueSuffix } from '../utils/slug';

const router = Router();
router.use(requireAuth);

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function decimal(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function asArray(value: Prisma.JsonValue | null): unknown[] {
  return Array.isArray(value) ? value : [];
}

function lower(value: unknown): string | null {
  return typeof value === 'string' ? value.toLowerCase() : null;
}

function ownershipOr404(condition: boolean, message = 'Record not found or you do not have permission to access it.'): void {
  if (!condition) throw new ApiError(404, 'NOT_FOUND', message);
}

function vendorActor(req: Request): Actor {
  return { id: req.auth!.userId, role: 'VENDOR' };
}

function requestKey(req: Request): string | undefined {
  const fromBody = (req.body as { idempotency_key?: unknown } | undefined)?.idempotency_key;
  if (typeof fromBody === 'string' && fromBody.trim().length >= 8) return fromBody.trim().slice(0, 120);
  const fromHeader = req.header('idempotency-key');
  return fromHeader && fromHeader.trim().length >= 8 ? fromHeader.trim().slice(0, 120) : undefined;
}

function foodFlags(items: Array<Record<string, any>>) {
  return items.map((item) => ({
    foodUnitPrice: item.product?.foodUnitPrice ?? null,
    isDailyItem: item.product?.isDailyItem === true,
    isFoodCategory: item.product?.category?.isFoodCategory === true,
  }));
}

async function uniqueVendorProductSlug(desired: string, ignoreId?: string): Promise<string> {
  const base = slugify(desired, 'product').slice(0, 240);
  let candidate = base;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const existing = await prisma.product.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!existing || existing.id === ignoreId) return candidate;
    candidate = withUniqueSuffix(base, 240);
  }
  return withUniqueSuffix(base, 240, 10);
}

async function vendorProfile(userId: string) {
  const profile = await prisma.sellerProfile.findUnique({ where: { userId } });
  if (!profile || profile.status !== SellerStatus.APPROVED || profile.vendorLocked) {
    throw new ApiError(403, 'SELLER_NOT_APPROVED', 'An approved JTBazar seller profile is required.');
  }
  return profile;
}

async function audit(actorId: string, action: AuditAction, entity: string, entityId: string, details: Prisma.InputJsonObject = {}) {
  await prisma.auditLog.create({ data: { actorId, action, entity, entityId, details } });
  logEvent({
    eventType: `vendor.${entity.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase()}.${String(action).toLowerCase()}`,
    category: 'audit',
    severity: 'info',
    actorId,
    actorType: 'vendor',
    entityType: entity,
    entityId,
    action: String(action).toLowerCase(),
    status: 'success',
    metadata: details as Record<string, unknown>,
  });
}

async function commissionRate(categoryId: string | null): Promise<number> {
  const keys = ['store.commission_percent', ...(categoryId ? [`store.category_commission.${categoryId}`] : [])];
  const rows = await prisma.appSetting.findMany({
    where: { key: { in: keys } },
    select: { key: true, value: true },
  });
  const values = new Map(rows.map((row) => [row.key, Number(row.value)]));
  const rate = (categoryId ? values.get(`store.category_commission.${categoryId}`) : undefined)
    ?? values.get('store.commission_percent')
    ?? 0;
  return Number.isFinite(rate) && rate >= 0 && rate <= 100 ? rate : 0;
}

function mapSeller(row: Record<string, any>) {
  return {
    id: row.id,
    user_id: row.userId,
    shop_name: row.shopName,
    slug: row.slug,
    description: row.description,
    contact_email: row.contactEmail,
    phone: row.phone,
    status: lower(row.status),
    rejection_reason: row.rejectionReason,
    document_path: row.documentPath,
    shop_image_url: row.shopImageUrl,
    shop_lat: decimal(row.shopLat),
    shop_lng: decimal(row.shopLng),
    shop_location_label: row.shopLocationLabel,
    show_shop_on_map: row.showShopOnMap,
    minimum_order_value: decimal(row.minimumOrderValue),
    shop_is_open: row.shopIsOpen,
    preparation_minutes: row.preparationMinutes,
    current_address: row.currentAddress,
    complete_address: row.completeAddress,
    vendor_locked: row.vendorLocked,
    vendor_lock_reason: row.vendorLockReason,
    vendor_type: row.vendorType,
    owner_full_name: row.ownerFullName,
    cnic_number: row.cnicNumber,
    cnic_front_path: row.cnicFrontPath,
    cnic_back_path: row.cnicBackPath,
    shop_location_text: row.shopLocationText,
    shop_hours: row.shopHours,
    food_profile: row.foodProfile ?? {},
    business_type: row.businessType,
    commission_enabled: row.commissionEnabled,
    created_at: iso(row.createdAt),
    updated_at: iso(row.updatedAt),
  };
}

function mapProduct(row: Record<string, any>) {
  const rate = Number(row.commissionPercent ?? 0);
  const multiplier = 1 + rate / 100;
  const base = decimal(row.vendorBasePrice ?? row.price) ?? 0;
  return {
    id: row.id,
    category_id: row.categoryId,
    seller_id: row.sellerId,
    name: row.name,
    slug: row.slug,
    sku: row.sku,
    short_description: row.shortDescription,
    description: row.description,
    price: base,
    vendor_base_price: base,
    customer_price: decimal(row.price) ?? base,
    commission_percent: rate,
    commission_amount: decimal(row.commissionAmount) ?? 0,
    supplier_cost: decimal(row.supplierCost),
    fulfillment_expense: decimal(row.fulfillmentExpense) ?? 0,
    minimum_profit: decimal(row.minimumProfit) ?? 0,
    track_inventory: row.trackInventory,
    discount_percent: decimal(row.discountPercent) ?? 0,
    weight_grams: row.weightGrams,
    specifications: row.specifications,
    dimensions: row.dimensions,
    seo_title: row.seoTitle,
    seo_description: row.seoDescription,
    publication_status: lower(row.publicationStatus),
    moderation_status: lower(row.moderationStatus),
    moderation_reason: row.moderationReason,
    vendor_hidden: row.vendorHidden,
    stock_verification_status: lower(row.stockVerificationStatus),
    food_unit_price: row.foodUnitPrice == null ? null : Number((Number(row.foodUnitPrice) / multiplier).toFixed(2)),
    food_selling_unit: row.foodSellingUnit,
    food_quantity_increment: row.foodQuantityIncrement,
    food_minimum_quantity: row.foodMinimumQuantity,
    food_product_type: row.foodProductType,
    food_metadata: row.foodMetadata ?? {},
    is_daily_item: row.isDailyItem,
    daily_status: lower(row.dailyStatus),
    daily_available_quantity: row.dailyAvailableQuantity,
    daily_minimum_quantity: row.dailyMinimumQuantity,
    created_at: iso(row.createdAt),
    updated_at: iso(row.updatedAt),
  };
}

function mapPromotion(row: Record<string, any>) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    banner_image_url: row.bannerImageUrl,
    banner_image_urls: asArray(row.bannerImages),
    cta_text: row.ctaText,
    cta_destination: row.ctaDestination,
    is_platform_wide: row.isPlatformWide,
    seller_id: row.sellerId,
    status: lower(row.status),
    rejection_reason: row.rejectionReason,
    display_position: lower(row.displayPosition),
    priority: row.priority,
    coupon_code: row.couponCode,
    discount_percent: decimal(row.discountPercent),
    max_uses: row.maxUses,
    per_customer_limit: row.perCustomerLimit,
    start_date: iso(row.startDate),
    end_date: iso(row.endDate),
    starts_at: iso(row.startsAt),
    ends_at: iso(row.endsAt),
    target_platform: lower(row.targetPlatform),
    campaign_type: lower(row.campaignType),
    show_on_launch: row.showOnLaunch,
    created_at: iso(row.createdAt),
    updated_at: iso(row.updatedAt),
  };
}

const positionMap: Record<string, PromotionPosition> = {
  shop_top: PromotionPosition.SHOP_TOP,
  shop_before_products: PromotionPosition.SHOP_BEFORE_PRODUCTS,
  shop_after_products: PromotionPosition.SHOP_AFTER_PRODUCTS,
};

const imageMime = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
const uuidPathPattern = /^[0-9a-f-]{36}\/[A-Za-z0-9._-]+$/i;

function assertOwnedPath(userId: string, key: string): void {
  if (!uuidPathPattern.test(key) || !key.startsWith(`${userId}/`)) {
    throw new ApiError(403, 'FORBIDDEN', 'You can only access your own files.');
  }
}

function storageKeyValue(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const marker = '/files/shop-images/';
  const index = url.indexOf(marker);
  if (index < 0) return null;
  const value = url.slice(index + marker.length).split('?')[0];
  return uuidPathPattern.test(value) ? value : null;
}

// ---------------------------------------------------------------------------
// Session, status and overview
// ---------------------------------------------------------------------------

router.get('/me', asyncHandler(async (req, res) => {
  const user = await currentUser(req.auth!.userId);
  const seller = await prisma.sellerProfile.findUnique({ where: { userId: req.auth!.userId } });
  const suspensionReason = user.status === UserStatus.ACTIVE
    ? null
    : (await prisma.user.findUnique({ where: { id: user.id }, select: { suspensionReason: true } }))?.suspensionReason
      ?? 'Your JTBazar account is suspended.';
  res.json({
    user,
    seller: seller ? mapSeller(seller as unknown as Record<string, any>) : null,
    suspension_reason: suspensionReason,
    suspension_unverified: false,
    seller_status: lower(seller?.status),
    vendor_locked: seller?.vendorLocked ?? false,
  });
}));

router.get('/overview', requireVendor, asyncHandler(async (req, res) => {
  const sellerId = req.vendor!.id;
  const [products, lowStock, openOrders, openCases, latest] = await Promise.all([
    prisma.product.count({ where: { sellerId } }),
    prisma.inventory.count({ where: { product: { sellerId }, quantity: { lte: 5 } } }),
    prisma.orderItem.count({
      where: { sellerId, order: { orderStatus: { in: ['PENDING', 'CONFIRMED', 'PROCESSING'] } } },
    }),
    prisma.case.count({ where: { sellerId, status: { in: [CaseStatus.OPEN, CaseStatus.SELLER_RESPONDED, CaseStatus.UNDER_REVIEW] } } }),
    prisma.product.findMany({
      where: { sellerId },
      orderBy: { createdAt: 'desc' },
      take: 5,
    }),
  ]);
  res.json({
    summary: {
      total_products: products,
      live_products: products,
      pending_products: await prisma.product.count({ where: { sellerId, moderationStatus: ModerationStatus.PENDING_REVIEW } }),
      low_stock: lowStock,
      open_orders: openOrders,
      open_cases: openCases,
    },
    latest_products: latest.map((row) => mapProduct(row as unknown as Record<string, any>)),
  });
}));

// ---------------------------------------------------------------------------
// Products, categories, commission
// ---------------------------------------------------------------------------

router.get('/categories', requireVendor, asyncHandler(async (req, res) => {
  const seller = await prisma.sellerProfile.findUnique({ where: { userId: req.auth!.userId }, select: { businessType: true } });
  const foodBusiness = ['restaurant', 'grocery_store', 'bakery', 'cafe'].includes(String(seller?.businessType ?? ''));
  const rows = await prisma.category.findMany({
    where: {
      isActive: true,
      OR: foodBusiness
        ? [{ businessScope: 'FOOD' }, { businessScope: 'BOTH' }, { businessScope: 'ECOMMERCE', isFoodCategory: true }]
        : [{ businessScope: 'ECOMMERCE' }, { businessScope: 'BOTH' }],
    },
    orderBy: { name: 'asc' },
    take: 500,
    include: { parent: { select: { id: true, name: true } } },
  });
  res.json({
    categories: rows.map((row) => ({
      id: row.id,
      name: row.name,
      parent_id: row.parentId,
      parent_name: row.parent?.name ?? null,
      is_food_category: row.isFoodCategory,
      business_scope: row.businessScope,
    })),
  });
}));

const commissionSchema = z.object({ query: z.object({ category_id: z.string().max(36).optional() }) });
router.get('/commission-preview', requireVendor, validate(commissionSchema), asyncHandler(async (req, res) => {
  const { category_id } = (req.parsed as z.infer<typeof commissionSchema>).query;
  if (category_id) {
    const category = await prisma.category.findUnique({ where: { id: category_id }, select: { id: true } });
    if (!category) throw new ApiError(404, 'NOT_FOUND', 'Category not found.');
  }
  res.json({ rate: await commissionRate(category_id ?? null) });
}));

router.get('/products', requireVendor, asyncHandler(async (req, res) => {
  const rows = await prisma.product.findMany({
    where: { sellerId: req.vendor!.id },
    orderBy: { createdAt: 'desc' },
    take: 500,
  });
  res.json({ products: rows.map((row) => mapProduct(row as unknown as Record<string, any>)) });
}));

router.get('/products/csv-export', requireVendor, asyncHandler(async (req, res) => {
  const where = { sellerId: req.vendor!.id };
  const count = await prisma.product.count({ where });
  const exportLimit = 10_000;
  if (count > exportLimit) throw new ApiError(413, 'EXPORT_LIMIT_EXCEEDED', `This export contains ${count} products; the safe export limit is ${exportLimit}. Apply filters or export in smaller groups.`);
  const rows: any[] = [];
  for (let skip = 0; skip < count; skip += 500) {
    rows.push(...await prisma.product.findMany({ where, orderBy: { id: 'asc' }, skip, take: 500,
      include: {
        category: { select: { name: true, isFoodCategory: true } },
        inventories: { select: { quantity: true, reservedQuantity: true, lowStockThreshold: true } },
        variants: { where: { isActive: true }, orderBy: { sortOrder: 'asc' }, include: { inventories: { select: { quantity: true, reservedQuantity: true } } } },
      } }));
  }
  res.json({ products: rows.map(p => ({ name: p.name, sku: p.sku, category: p.category?.name ?? '', category_id: p.categoryId, is_food_category: p.category?.isFoodCategory ?? false, moderation_status: String(p.moderationStatus).toLowerCase(), vendor_hidden: p.vendorHidden, description: p.description ?? '',
    short_description: p.shortDescription, price: Number(p.vendorBasePrice), weight_grams: p.weightGrams,
    stock_quantity: p.inventories.reduce((sum: number, inventory: { quantity: number; reservedQuantity?: number }) => sum + availableQuantity(inventory), 0),
    low_stock_threshold: p.inventories.reduce((threshold: number | null, inventory: { lowStockThreshold: number | null }) => inventory.lowStockThreshold == null ? threshold : threshold == null ? inventory.lowStockThreshold : Math.min(threshold, inventory.lowStockThreshold), null),
    food_metadata: p.category?.isFoodCategory ? p.foodMetadata : {},
    variants: p.category?.isFoodCategory ? p.variants.map((variant: any) => ({
      option_label: variant.optionLabel, option_value: variant.optionValue, sku: variant.sku,
      price_override: Number((Number(variant.priceOverride) / (1 + Number(p.commissionPercent) / 100)).toFixed(2)),
      quantity: variant.inventories.reduce((sum: number, inventory: { quantity: number; reservedQuantity?: number }) => sum + availableQuantity(inventory), 0),
      attributes: variant.attributes, image_url: variant.imageUrl,
    })) : [] })) });
}));

// CSV import accepts only the editable vendor product fields; identity, moderation,
// publication, inventory and ownership are always derived or handled by workflows.
type FoodCsvVariant = {
  option_label: string;
  option_value: string;
  sku?: string | null;
  price_override: number;
  quantity?: number;
  attributes?: Record<string, unknown>;
  image_url?: string | null;
};

async function importFoodCsvVariants(
  tx: Prisma.TransactionClient,
  productId: string,
  productSku: string,
  rows: FoodCsvVariant[],
  commissionRatePercent: number,
  actorId: string,
): Promise<void> {
  const multiplier = 1 + commissionRatePercent / 100;
  for (const [index, input] of rows.entries()) {
    const existing = await tx.productVariant.findFirst({
      where: { productId, optionLabel: input.option_label, optionValue: input.option_value },
      select: { id: true, sku: true },
    });
    const sku = input.sku?.trim() || existing?.sku || variantCode(productSku, input.option_label, input.option_value);
    await assertVendorVariantSkuAvailable(tx, sku, productId, existing?.id);
    const data = {
      optionLabel: input.option_label,
      optionValue: input.option_value,
      sku,
      priceOverride: Number((input.price_override * multiplier).toFixed(2)),
      attributes: (input.attributes ?? {}) as Prisma.InputJsonValue,
      imageUrl: input.image_url?.trim() || null,
      sortOrder: index,
      isActive: true,
    };
    const variant = existing
      ? await tx.productVariant.update({ where: { id: existing.id }, data })
      : await tx.productVariant.create({ data: { productId, ...data } });
    if (input.quantity !== undefined) {
      await writeVendorVariantStock(tx, productId, variant.id, input.quantity, actorId);
    }
  }
}

const csvImportSchema = z.object({ body: z.object({ rows: z.array(z.object({
  row: z.number().int().positive(), name: z.string().trim().min(2).max(240), sku: z.string().trim().min(1).max(120),
  category: z.string().trim().max(240).nullable().optional(), description: z.string().trim().max(20000).optional(),
  price: z.number().positive().max(1_000_000), short_description: z.string().trim().max(500).optional(),
  weight_grams: z.number().int().min(0).max(100_000).nullable().optional(), stock_quantity: z.number().int().min(0).max(1_000_000).optional(),
  food_metadata_json: z.string().max(100_000).optional(), variants_json: z.string().max(100_000).optional(),
  provided_fields: z.array(z.enum(['category','description','short_description','weight_grams','stock_quantity','food_metadata_json','variants_json'])).max(7),
}).strict()).min(1).max(100) }).strict() });

router.post('/products/csv-import', requireVendor, validate(csvImportSchema), asyncHandler(async (req, res) => {
  const { rows } = (req.parsed as z.infer<typeof csvImportSchema>).body;
  if (Buffer.byteLength(JSON.stringify(rows), 'utf8') > 2 * 1024 * 1024) throw new ApiError(413, 'IMPORT_TOO_LARGE', 'CSV import payload must not exceed 2 MB.');
  const seller = await vendorProfile(req.auth!.userId);
  const categories = await prisma.category.findMany({ select: { id: true, name: true, isFoodCategory: true, businessScope: true } });
  const results: Array<{ row: number; ok: boolean; action?: string; message?: string }> = [];
  const skuRows = new Map<string, number[]>();
  for (const input of rows) {
    const key = input.sku.toLowerCase();
    skuRows.set(key, [...(skuRows.get(key) ?? []), input.row]);
  }
  const duplicateRows = new Set<number>();
  for (const duplicate of skuRows.values()) if (duplicate.length > 1) {
    for (const row of duplicate) { duplicateRows.add(row); results.push({ row, ok: false, message: `Duplicate SKU in uploaded file (rows ${duplicate.join(', ')}).` }); }
  }
  for (const input of rows) {
    if (duplicateRows.has(input.row)) continue;
    try {
      const foodMetadataInput = input.provided_fields.includes('food_metadata_json') ? JSON.parse(input.food_metadata_json ?? '{}') as Record<string, unknown> : undefined;
      const variantsInput = input.provided_fields.includes('variants_json')
        ? z.array(z.object({ option_label: z.string().trim().min(1).max(80), option_value: z.string().trim().min(1).max(120), sku: z.string().trim().max(120).nullable().optional(), price_override: z.number().positive().max(1_000_000), quantity: z.number().int().min(0).max(1_000_000).optional(), attributes: z.record(z.string(), z.unknown()).default({}), image_url: z.string().max(512).nullable().optional() })).max(100).parse(JSON.parse(input.variants_json ?? '[]'))
        : undefined;
      const result = await prisma.$transaction(async tx => {
        // Serialize CSV SKU resolution per seller, so concurrent retries re-read
        // the row created by the preceding transaction instead of duplicating it.
        await tx.sellerProfile.findUnique({ where: { id: seller.id }, select: { id: true } });
        const existing = await tx.product.findFirst({ where: { sellerId: seller.id, sku: input.sku }, select: { id: true, categoryId: true, name: true, sku: true, vendorBasePrice: true, description: true, shortDescription: true, weightGrams: true, inventories: { select: { quantity: true, reservedQuantity: true } } } });
        const other = await tx.product.findFirst({ where: { sku: input.sku, ...(existing ? { id: { not: existing.id } } : {}) }, select: { sellerId: true } });
        if (other) throw new Error(other.sellerId === seller.id ? 'SKU is already used by another product in your catalog.' : 'SKU belongs to another vendor.');
        const categoryInput = input.provided_fields.includes('category') ? input.category : undefined;
        const category = categoryInput ? categories.find(c => c.id.toLowerCase() === categoryInput.toLowerCase() || c.name.toLowerCase() === categoryInput.toLowerCase()) : null;
        if (categoryInput && !category) throw new Error('Category was not found.');
        const categoryId = categoryInput === undefined ? existing?.categoryId ?? null : category?.id ?? null;
        await assertVendorProductCategory(seller.id, categoryId);
        const isFoodCategory = category?.businessScope === 'FOOD' || category?.businessScope === 'BOTH' || (category?.businessScope === 'ECOMMERCE' && category.isFoodCategory);
        if ((foodMetadataInput !== undefined || variantsInput !== undefined) && !isFoodCategory) throw new Error('Food metadata and portions can only be imported into a food category.');
        if (input.provided_fields.includes('stock_quantity')) {
          const currentStock = existing?.inventories.reduce((sum, inventory) => sum + availableQuantity(inventory), 0) ?? 0;
          if (input.stock_quantity !== currentStock) throw new Error('Stock is read-only in CSV. Adjust inventory in the vendor inventory workflow.');
        }
        const rate = await commissionRate(categoryId);
        const commission = Number((input.price * rate / 100).toFixed(2));
        const editableData = { categoryId, name: input.name, sku: input.sku, vendorBasePrice: input.price,
          price: Number((input.price + commission).toFixed(2)), commissionPercent: rate, commissionAmount: commission,
          ...(input.provided_fields.includes('description') ? { description: input.description } : {}),
          ...(input.provided_fields.includes('short_description') ? { shortDescription: input.short_description } : {}),
          ...(input.provided_fields.includes('weight_grams') ? { weightGrams: input.weight_grams } : {}),
          ...(foodMetadataInput !== undefined ? { foodMetadata: foodMetadataInput as Prisma.InputJsonValue } : {}) };
        if (existing) {
          const moderationSensitiveChange = existing.categoryId !== categoryId || existing.name !== editableData.name || Number(existing.vendorBasePrice) !== editableData.vendorBasePrice
            || (input.provided_fields.includes('description') && existing.description !== editableData.description)
            || (input.provided_fields.includes('short_description') && existing.shortDescription !== editableData.shortDescription)
            || (input.provided_fields.includes('weight_grams') && existing.weightGrams !== editableData.weightGrams)
            || foodMetadataInput !== undefined || variantsInput !== undefined;
          await tx.product.update({ where: { id: existing.id }, data: {
            ...editableData,
            ...(moderationSensitiveChange ? { moderationStatus: ModerationStatus.PENDING_REVIEW, moderationReason: null } : {}),
          } });
          if (variantsInput) await importFoodCsvVariants(tx, existing.id, input.sku, variantsInput, rate, req.auth!.userId);
          await tx.auditLog.create({ data: { actorId: req.auth!.userId, action: AuditAction.UPDATE, entity: 'Product', entityId: existing.id, details: { source: 'vendor_csv' } } });
          return 'updated';
        }
        const body = { category_id: categoryId, name: input.name, slug: withUniqueSuffix(slugify(input.name, 'product'), 240, 8),
          sku: input.sku, short_description: input.short_description ?? '', description: input.description ?? '', price: input.price,
          supplier_cost: null, fulfillment_expense: 0, minimum_profit: 0, discount_percent: 0, weight_grams: input.weight_grams ?? null,
          specifications: [], dimensions: {}, seo_title: null, seo_description: null, track_inventory: true, initial_stock: 0 };
        const created = await tx.product.create({ data: { sellerId: seller.id, ...(await productData(body)), ...(foodMetadataInput !== undefined ? { foodMetadata: foodMetadataInput as Prisma.InputJsonValue } : {}), moderationStatus: seller.allowPublishingWithoutReview ? ModerationStatus.APPROVED : ModerationStatus.PENDING_REVIEW } });
        await tx.inventory.create({ data: { productId: created.id, quantity: 0 } });
        if (variantsInput) await importFoodCsvVariants(tx, created.id, input.sku, variantsInput, rate, req.auth!.userId);
        await tx.auditLog.create({ data: { actorId: req.auth!.userId, action: AuditAction.INSERT, entity: 'Product', entityId: created.id, details: { source: 'vendor_csv' } } });
        return 'created';
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      results.push({ row: input.row, ok: true, action: result });
    } catch (error) { results.push({ row: input.row, ok: false, message: error instanceof Error ? error.message : 'Import failed.' }); }
  }
  res.json({ results: results.sort((a, b) => a.row - b.row) });
}));

const productSchema = z.object({
  body: z.object({
    category_id: z.string().max(36).nullable(),
    name: z.string().trim().min(2).max(240),
    slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Enter a valid URL slug.').optional(),
    sku: z.string().trim().max(120).nullable().optional(),
    short_description: z.string().trim().max(500).default(''),
    description: z.string().trim().max(20000).default(''),
    price: z.number().positive().max(1_000_000),
    supplier_cost: z.number().min(0).max(1_000_000).nullable(),
    fulfillment_expense: z.number().min(0).max(1_000_000).default(0),
    minimum_profit: z.number().min(0).max(1_000_000).default(0),
    discount_percent: z.number().min(0).max(100).default(0),
    weight_grams: z.number().int().min(0).max(100_000).nullable(),
    specifications: z.array(z.unknown()).default([]),
    dimensions: z.record(z.string(), z.unknown()).default({}),
    seo_title: z.string().trim().max(200).nullable(),
    seo_description: z.string().trim().max(500).nullable(),
    track_inventory: z.boolean().default(true),
    initial_stock: z.number().int().min(0).max(1_000_000).default(0),
  }),
});

async function productData(body: z.infer<typeof productSchema>['body']) {
  const rate = await commissionRate(body.category_id);
  const base = body.price;
  const commission = Number((base * rate / 100).toFixed(2));
  return {
    categoryId: body.category_id,
    name: body.name,
    slug: body.slug ?? '',
    sku: body.sku?.trim() || codeFromName(body.name) || null,
    shortDescription: body.short_description,
    description: body.description,
    vendorBasePrice: base,
    price: Number((base + commission).toFixed(2)),
    commissionPercent: rate,
    commissionAmount: commission,
    supplierCost: body.supplier_cost,
    fulfillmentExpense: body.fulfillment_expense,
    minimumProfit: body.minimum_profit,
    trackInventory: body.track_inventory,
    discountPercent: body.discount_percent,
    weightGrams: body.weight_grams,
    specifications: body.specifications as Prisma.InputJsonValue,
    dimensions: body.dimensions as Prisma.InputJsonValue,
    seoTitle: body.seo_title,
    seoDescription: body.seo_description,
  };
}

async function assertVendorProductCategory(sellerId: string, categoryId: string | null): Promise<void> {
  const [seller, category] = await Promise.all([
    prisma.sellerProfile.findUnique({ where: { id: sellerId }, select: { businessType: true } }),
    categoryId ? prisma.category.findUnique({ where: { id: categoryId }, select: { isFoodCategory: true, businessScope: true } }) : Promise.resolve(null),
  ]);
  if (categoryId && !category) throw new ApiError(404, 'NOT_FOUND', 'Category not found.');
  const foodBusiness = ['restaurant', 'grocery_store', 'bakery', 'cafe'].includes(String(seller?.businessType ?? ''));
  const categoryFood = category?.businessScope === 'FOOD' || category?.businessScope === 'BOTH' || (category?.businessScope === 'ECOMMERCE' && category?.isFoodCategory);
  const categoryEcommerce = category?.businessScope === 'ECOMMERCE' || category?.businessScope === 'BOTH';
  if (foodBusiness && !categoryFood) {
    throw new ApiError(400, 'FOOD_CATEGORY_REQUIRED', 'Food businesses can only list products in a food category.');
  }
  if (!foodBusiness && !categoryEcommerce) {
    throw new ApiError(400, 'ECOMMERCE_CATEGORY_REQUIRED', 'E-commerce businesses cannot list food-category products.');
  }
}

router.post('/products', requireVendor, validate(productSchema), asyncHandler(async (req, res) => {
  const body = { ...(req.parsed as z.infer<typeof productSchema>).body };
  const seller = await vendorProfile(req.auth!.userId);
  await assertVendorProductCategory(seller.id, body.category_id);
  body.slug = await uniqueVendorProductSlug(body.slug || body.name);

  const row = await prisma.$transaction(async (tx) => {
    const created = await tx.product.create({
      data: {
        sellerId: seller.id,
        ...(await productData(body)),
        moderationStatus: seller.allowPublishingWithoutReview ? ModerationStatus.APPROVED : ModerationStatus.PENDING_REVIEW,
      },
    });
    if (body.track_inventory) {
      await tx.inventory.create({ data: { productId: created.id, quantity: body.initial_stock } });
    }
    await tx.auditLog.create({
      data: { actorId: req.auth!.userId, action: AuditAction.INSERT, entity: 'Product', entityId: created.id, details: { source: 'vendor' } },
    });
    return created;
  });
  res.status(201).json({ product: mapProduct(row as unknown as Record<string, any>) });
}));

router.patch('/products/:id', requireVendor, validate(productSchema), asyncHandler(async (req, res) => {
  const body = { ...(req.parsed as z.infer<typeof productSchema>).body };
  await assertVendorProductCategory(req.vendor!.id, body.category_id);
  const existing = await prisma.product.findFirst({
    where: { id: req.params.id, sellerId: req.vendor!.id },
    select: { id: true, slug: true },
  });
  ownershipOr404(Boolean(existing));
  body.slug = await uniqueVendorProductSlug(body.slug || existing!.slug, existing!.id);
  const row = await prisma.product.update({
    where: { id: existing!.id },
    data: {
      ...(await productData(body)),
      moderationStatus: ModerationStatus.PENDING_REVIEW,
      moderationReason: null,
    },
  });
  await audit(req.auth!.userId, AuditAction.UPDATE, 'Product', row.id, { source: 'vendor' });
  res.json({ product: mapProduct(row as unknown as Record<string, any>) });
}));

router.post('/products/:id/visibility', requireVendor, asyncHandler(async (req, res) => {
  const hidden = req.body?.hidden === true;
  const existing = await prisma.product.findFirst({ where: { id: req.params.id, sellerId: req.vendor!.id }, select: { id: true } });
  ownershipOr404(Boolean(existing));
  const row = await prisma.product.update({
    where: { id: existing!.id },
    data: { vendorHidden: hidden, vendorHiddenAt: hidden ? new Date() : null },
  });
  await audit(req.auth!.userId, AuditAction.UPDATE, 'Product', row.id, { vendor_hidden: hidden });
  res.json({ product: mapProduct(row as unknown as Record<string, any>) });
}));

const dailyAvailabilitySchema = z.object({
  body: z.object({
    is_daily_item: z.boolean(),
    available_quantity: z.number().int().min(0).max(1_000_000),
    minimum_quantity: z.number().int().min(1).max(1_000_000).default(1),
    minimum_order_value: z.number().min(0).max(1_000_000).nullable().optional(),
  }),
});

router.patch('/products/:id/daily-availability', requireVendor, validate(dailyAvailabilitySchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof dailyAvailabilitySchema>).body;
  const existing = await prisma.product.findFirst({
    where: { id: req.params.id, sellerId: req.vendor!.id },
    select: { id: true, categoryId: true, foodMetadata: true },
  });
  ownershipOr404(Boolean(existing));
  const category = existing!.categoryId
    ? await prisma.category.findUnique({ where: { id: existing!.categoryId }, select: { isFoodCategory: true } })
    : null;
  if (!category?.isFoodCategory) throw new ApiError(400, 'FOOD_CATEGORY_REQUIRED', 'Daily availability can only be managed for a food-category product.');
  const rate = await commissionRate(null);
  const row = await prisma.product.update({
    where: { id: existing!.id },
    data: {
      isDailyItem: body.is_daily_item,
      dailyAvailableQuantity: body.available_quantity,
      dailyMinimumQuantity: body.minimum_quantity,
      foodMetadata: {
        ...(existing!.foodMetadata && typeof existing!.foodMetadata === 'object' && !Array.isArray(existing!.foodMetadata) ? existing!.foodMetadata as Record<string, unknown> : {}),
        minimumOrderValue: body.minimum_order_value ?? null,
      } as Prisma.InputJsonValue,
      commissionPercent: rate,
    },
  });
  await audit(req.auth!.userId, AuditAction.UPDATE, 'Product', row.id, { daily_availability: true });
  res.json({ product: mapProduct(row as unknown as Record<string, any>) });
}));

const foodTimeSlotSchema = z.object({
  start: z.string().regex(/^(?:[01]\\d|2[0-3]):[0-5]\\d$/),
  end: z.string().regex(/^(?:[01]\\d|2[0-3]):[0-5]\\d$/),
}).refine(slot => slot.start < slot.end, { message: 'Food schedule slot end must be later than its start.' });

const foodAvailabilityScheduleSchema = z.object({
  timezone: z.string().trim().min(1).max(64).default('Asia/Karachi'),
  weekly: z.record(z.string(), z.array(foodTimeSlotSchema).max(12)).default({}),
  date_overrides: z.array(z.object({
    date: z.string().regex(/^\\d{4}-\\d{2}-\\d{2}$/),
    status: z.enum(['available', 'unavailable']),
    slots: z.array(foodTimeSlotSchema).max(12).default([]),
  })).max(366).default([]),
}).optional();

const foodDetailsSchema = z.object({
  body: z.object({
    selling_unit: z.string().trim().min(1).max(20),
    unit_price: z.number().min(0).max(1_000_000),
    quantity_increment: z.number().int().min(1).max(1_000_000),
    minimum_quantity: z.number().int().min(1).max(1_000_000),
    is_daily_item: z.boolean(),
    daily_status: z.enum(['available', 'not_today', 'coming_soon']),
    daily_available_quantity: z.number().int().min(0).max(1_000_000),
    food_product_type: z.string().trim().max(80).nullable().optional(),
    ingredients: z.array(z.string().trim().min(1).max(160)).max(100).default([]),
    allergens: z.array(z.string().trim().min(1).max(80)).max(40).default([]),
    dietary_labels: z.array(z.string().trim().min(1).max(80)).max(40).default([]),
    vegetarian_status: z.enum(['unknown', 'vegetarian', 'non_vegetarian', 'vegan']).default('unknown'),
    spice_level: z.string().trim().max(40).nullable().optional(),
    preparation_minutes: z.number().int().min(0).max(1440).nullable().optional(),
    customization_groups: z.array(z.object({
      id: z.string().trim().min(1).max(80), name: z.string().trim().min(1).max(100), required: z.boolean().default(false),
      min_selections: z.number().int().min(0).max(20).default(0), max_selections: z.number().int().min(1).max(20).default(1),
      selection_type: z.enum(['single', 'multiple']).default('single'), enabled: z.boolean().default(true),
      options: z.array(z.object({ id: z.string().trim().min(1).max(80), name: z.string().trim().min(1).max(100), price: z.number().min(0).max(1_000_000).default(0), enabled: z.boolean().default(true) })).max(50),
    })).max(30).default([]),
    availability_schedule: foodAvailabilityScheduleSchema,
  }),
});

router.patch('/products/:id/food-details', requireVendor, validate(foodDetailsSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof foodDetailsSchema>).body;
  const existing = await prisma.product.findFirst({
    where: { id: req.params.id, sellerId: req.vendor!.id },
    select: { id: true, categoryId: true, foodMetadata: true },
  });
  ownershipOr404(Boolean(existing));
  const category = existing!.categoryId
    ? await prisma.category.findUnique({ where: { id: existing!.categoryId }, select: { isFoodCategory: true, businessScope: true } })
    : null;
  const foodCategoryAllowed = category?.businessScope === 'FOOD' || category?.businessScope === 'BOTH' ||
    (category?.businessScope === 'ECOMMERCE' && category.isFoodCategory);
  if (!foodCategoryAllowed) throw new ApiError(400, 'FOOD_CATEGORY_REQUIRED', 'Food details can only be managed for a food-category product.');
  const rate = await commissionRate(existing!.categoryId);
  const multiplier = 1 + rate / 100;
  const statuses: Record<string, DailyStatus> = {
    available: DailyStatus.AVAILABLE,
    not_today: DailyStatus.NOT_TODAY,
    coming_soon: DailyStatus.COMING_SOON,
  };
  const row = await prisma.product.update({
    where: { id: existing!.id },
    data: {
      foodSellingUnit: body.selling_unit,
      foodUnitPrice: Number((body.unit_price * multiplier).toFixed(2)),
      foodQuantityIncrement: body.quantity_increment,
      foodMinimumQuantity: body.minimum_quantity,
      isDailyItem: body.is_daily_item,
      dailyStatus: statuses[body.daily_status],
      dailyAvailableQuantity: body.daily_available_quantity,
      foodProductType: body.food_product_type ?? null,
      foodMetadata: {
        ...(existing!.foodMetadata && typeof existing!.foodMetadata === 'object' && !Array.isArray(existing!.foodMetadata) ? existing!.foodMetadata as Record<string, unknown> : {}),
        ingredients: body.ingredients,
        allergens: body.allergens,
        dietary_labels: body.dietary_labels,
        vegetarian_status: body.vegetarian_status,
        spice_level: body.spice_level ?? null,
        preparation_minutes: body.preparation_minutes ?? null,
        customization_groups: body.customization_groups,
        ...(body.availability_schedule ? { availability_schedule: body.availability_schedule } : {}),
      } as Prisma.InputJsonValue,
    },
  });
  await audit(req.auth!.userId, AuditAction.UPDATE, 'Product', row.id, { food_details: true });
  res.json({ product: mapProduct(row as unknown as Record<string, any>) });
}));

router.post('/products/:id/finalize', requireVendor, asyncHandler(async (req, res) => {
  const seller = await vendorProfile(req.auth!.userId);
  const existing = await prisma.product.findFirst({
    where: { id: req.params.id, sellerId: seller.id },
    select: { id: true, name: true, moderationStatus: true },
  });
  ownershipOr404(Boolean(existing));
  const nextModerationStatus = seller.allowPublishingWithoutReview
    ? ModerationStatus.APPROVED
    : ModerationStatus.PENDING_REVIEW;
  const row = await prisma.product.update({
    where: { id: existing!.id },
    data: {
      publicationStatus: PublicationStatus.PUBLISHED,
      moderationStatus: nextModerationStatus,
    },
  });
  if (nextModerationStatus === ModerationStatus.PENDING_REVIEW) {
    const linkUrl = `/products/${existing!.id}`;
    const pendingNotice = await prisma.notification.findFirst({
      where: {
        audience: NotificationAudience.ADMIN,
        title: 'Vendor product submitted for review',
        linkUrl,
        readAt: null,
      },
      select: { id: true },
    });
    if (!pendingNotice) {
      const admins = await prisma.user.findMany({
        where: { status: UserStatus.ACTIVE, roles: { some: { role: Role.ADMIN } } },
        select: { id: true },
      });
      if (admins.length) {
        await prisma.notification.createMany({
          data: admins.map((admin) => ({
            userId: admin.id,
            kind: NotificationKind.SYSTEM,
            audience: NotificationAudience.ADMIN,
            title: 'Vendor product submitted for review',
            body: `${existing!.name} has been submitted by a vendor and is waiting for approval.`,
            linkUrl,
          })),
        });
      }
    }
  }
  res.json({ product: mapProduct(row as unknown as Record<string, any>) });
}));

router.post('/products/:id/deletion-request', requireVendor, asyncHandler(async (req, res) => {
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  if (reason.length < 3) throw new ApiError(400, 'VALIDATION_ERROR', 'Please provide a reason for the deletion request.');
  const existing = await prisma.product.findFirst({ where: { id: req.params.id, sellerId: req.vendor!.id }, select: { id: true } });
  ownershipOr404(Boolean(existing));
  const row = await prisma.productDeletionRequest.create({
    data: { productId: existing!.id, sellerId: req.vendor!.id, requestedById: req.auth!.userId, reason },
  });
  await audit(req.auth!.userId, AuditAction.INSERT, 'ProductDeletionRequest', row.id, { product_id: existing!.id });
  res.status(201).json({ request: { product_id: row.productId, status: row.status.toLowerCase() } });
}));

router.get('/deletion-requests', requireVendor, asyncHandler(async (req, res) => {
  const rows = await prisma.productDeletionRequest.findMany({
    where: { sellerId: req.vendor!.id },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
  res.json({ requests: rows.map((row) => ({ product_id: row.productId, status: row.status.toLowerCase() })) });
}));

// Variants -----------------------------------------------------------------

router.get('/products/:id/variants', requireVendor, asyncHandler(async (req, res) => {
  const product = await prisma.product.findFirst({
    where: { id: req.params.id, sellerId: req.vendor!.id },
    select: { id: true, commissionPercent: true },
  });
  ownershipOr404(Boolean(product));
  const [variants, inventory] = await Promise.all([
    prisma.productVariant.findMany({ where: { productId: product!.id, isActive: true }, orderBy: { sortOrder: 'asc' }, take: 100 }),
    prisma.inventory.findMany({ where: { productId: product!.id, variantId: { not: null } }, take: 1000 }),
  ]);
  const stock = new Map(inventory.map((row) => [row.variantId, availableQuantity(row)]));
  const multiplier = 1 + Number(product!.commissionPercent) / 100;
  res.json({
    variants: variants.map((row) => ({
      id: row.id,
      option_label: row.optionLabel,
      option_value: row.optionValue,
      sku: row.sku,
      price_override: row.priceOverride == null ? null : Number((Number(row.priceOverride) / multiplier).toFixed(2)),
      attributes: row.attributes,
      image_url: row.imageUrl,
      quantity: stock.get(row.id) ?? 0,
      updated_at: row.updatedAt.toISOString(),
    })),
  });
}));

const vendorVariantWriteSchema = z.object({
  body: z.object({
    option_label: z.string().trim().min(1).max(80),
    option_value: z.string().trim().min(1).max(120),
    sku: z.string().trim().max(120).nullable().optional(),
    price_override: z.number().positive().max(1_000_000),
    attributes: z.record(z.string(), z.unknown()).default({}),
    image_url: z.string().max(512).nullable().optional(),
    quantity: z.number().int().min(0).max(1_000_000),
    expected_updated_at: z.string().nullable().optional(),
  }),
});

function vendorExpectedDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = new Date(String(value));
  if (Number.isNaN(parsed.getTime())) throw new ApiError(400, 'VALIDATION_ERROR', 'The variant version is not valid.');
  return parsed;
}

async function assertVendorVariantSkuAvailable(
  tx: Prisma.TransactionClient,
  sku: string | null | undefined,
  productId: string,
  excludeVariantId?: string,
): Promise<void> {
  if (!sku) return;
  const conflict = await tx.productVariant.findFirst({
    where: {
      sku,
      productId,
      ...(excludeVariantId ? { id: { not: excludeVariantId } } : {}),
    },
    select: { id: true },
  });
  if (conflict) throw new ApiError(409, 'SKU_IN_USE', 'A variant with this SKU already exists.');
}

async function writeVendorVariantStock(
  tx: Prisma.TransactionClient,
  productId: string,
  variantId: string,
  quantity: number,
  actorId: string,
): Promise<void> {
  const existing = await tx.inventory.findFirst({
    where: { productId, variantId },
    select: { id: true, quantity: true, reservedQuantity: true },
  });
  const updated = await setPhysicalStock(tx, { productId, variantId, quantity });
  if (existing && existing.quantity === updated.quantity) return;
  await tx.inventoryMovement.create({
    data: {
      productId,
      variantId,
      quantityDelta: updated.quantity - (existing?.quantity ?? 0),
      movementType: InventoryMovementType.ADJUSTMENT,
      note: 'Vendor variant stock save',
      actorId,
    },
  });
}

async function vendorOwnedProduct(productId: string, vendorId: string) {
  const product = await prisma.product.findFirst({
    where: { id: productId, sellerId: vendorId },
    select: { id: true, commissionPercent: true, name: true, sku: true },
  });
  ownershipOr404(Boolean(product));
  return product!;
}

router.post('/products/:id/variants', requireVendor, validate(vendorVariantWriteSchema), asyncHandler(async (req, res) => {
  const product = await vendorOwnedProduct(req.params.id, req.vendor!.id);
  const b = (req.parsed as z.infer<typeof vendorVariantWriteSchema>).body;
  const multiplier = 1 + Number(product.commissionPercent) / 100;
  const sku = b.sku?.trim() || variantCode(product.sku || codeFromName(product.name), b.option_label, b.option_value);
  const saved = await prisma.$transaction(async (tx) => {
    await assertVendorVariantSkuAvailable(tx, sku, product.id);
    const sortOrder = await tx.productVariant.count({ where: { productId: product.id } });
    const row = await tx.productVariant.create({
      data: {
        productId: product.id,
        optionLabel: b.option_label,
        optionValue: b.option_value,
        sku,
        priceOverride: Number((b.price_override * multiplier).toFixed(2)),
        attributes: b.attributes as Prisma.InputJsonValue,
        imageUrl: b.image_url?.trim() || null,
        sortOrder,
        isActive: true,
      },
    });
    await writeVendorVariantStock(tx, product.id, row.id, b.quantity, req.auth!.userId);
    await tx.auditLog.create({
      data: { actorId: req.auth!.userId, action: AuditAction.INSERT, entity: 'ProductVariant', entityId: row.id, details: { product_id: product.id } },
    });
    return row;
  });
  res.status(201).json({ id: saved.id, updated_at: saved.updatedAt.toISOString() });
}));

const vendorVariantUpdateSchema = vendorVariantWriteSchema.extend({
  body: vendorVariantWriteSchema.shape.body.extend({ product_id: z.string().uuid() }),
});

router.patch('/products/variants/:id', requireVendor, validate(vendorVariantUpdateSchema), asyncHandler(async (req, res) => {
  const b = (req.parsed as z.infer<typeof vendorVariantUpdateSchema>).body;
  const product = await vendorOwnedProduct(b.product_id, req.vendor!.id);
  const existing = await prisma.productVariant.findFirst({
    where: { id: req.params.id, productId: product.id, isActive: true },
    select: { id: true },
  });
  ownershipOr404(Boolean(existing));
  const expected = vendorExpectedDate(b.expected_updated_at);
  const multiplier = 1 + Number(product.commissionPercent) / 100;
  const sku = b.sku?.trim() || variantCode(product.sku || codeFromName(product.name), b.option_label, b.option_value);
  const saved = await prisma.$transaction(async (tx) => {
    await assertVendorVariantSkuAvailable(tx, sku, product.id, req.params.id);
    const result = await tx.productVariant.updateMany({
      where: {
        id: req.params.id,
        productId: product.id,
        isActive: true,
        ...(expected ? { updatedAt: expected } : {}),
      },
      data: {
        optionLabel: b.option_label,
        optionValue: b.option_value,
        sku,
        priceOverride: Number((b.price_override * multiplier).toFixed(2)),
        attributes: b.attributes as Prisma.InputJsonValue,
        imageUrl: b.image_url?.trim() || null,
      },
    });
    if (!result.count) {
      const current = await tx.productVariant.findFirst({ where: { id: req.params.id }, select: { productId: true, updatedAt: true, isActive: true } });
      if (!current || current.productId !== product.id || !current.isActive) {
        throw new ApiError(404, 'NOT_FOUND', 'Variant not found for this product.');
      }
      throw new ApiError(409, 'CONFLICT', 'This variant changed while you were editing it. Refresh and try again.');
    }
    await writeVendorVariantStock(tx, product.id, req.params.id, b.quantity, req.auth!.userId);
    await tx.auditLog.create({ data: { actorId: req.auth!.userId, action: AuditAction.UPDATE, entity: 'ProductVariant', entityId: req.params.id } });
    const row = await tx.productVariant.findUnique({ where: { id: req.params.id }, select: { updatedAt: true } });
    return row;
  });
  res.json({ id: req.params.id, updated_at: saved?.updatedAt.toISOString() ?? null });
}));

router.patch('/products/variants/:id/deactivate', requireVendor, validate(z.object({ body: z.object({
  product_id: z.string().uuid(),
  expected_updated_at: z.string().nullable().optional(),
}) })), asyncHandler(async (req, res) => {
  const b = (req.parsed as { body: { product_id: string; expected_updated_at?: string | null } }).body;
  const product = await vendorOwnedProduct(b.product_id, req.vendor!.id);
  const existing = await prisma.productVariant.findFirst({
    where: { id: req.params.id, productId: product.id, isActive: true },
    select: { id: true },
  });
  ownershipOr404(Boolean(existing));
  const expected = vendorExpectedDate(b.expected_updated_at);
  await prisma.$transaction(async (tx) => {
    const result = await tx.productVariant.updateMany({
      where: {
        id: req.params.id,
        productId: product.id,
        isActive: true,
        ...(expected ? { updatedAt: expected } : {}),
      },
      data: { isActive: false },
    });
    if (!result.count) {
      const current = await tx.productVariant.findFirst({ where: { id: req.params.id }, select: { productId: true, updatedAt: true, isActive: true } });
      if (!current || current.productId !== product.id || !current.isActive) {
        throw new ApiError(404, 'NOT_FOUND', 'Variant not found for this product.');
      }
      throw new ApiError(409, 'CONFLICT', 'This variant changed while you were editing it. Refresh and try again.');
    }
    await tx.auditLog.create({ data: { actorId: req.auth!.userId, action: AuditAction.UPDATE, entity: 'ProductVariant', entityId: req.params.id, details: { is_active: false } } });
  });
  res.status(204).send();
}));

// Product media ------------------------------------------------------------

const imageUploadSchema = z.object({
  body: z.object({
    file_name: z.string().trim().min(1).max(200),
    mime_type: z.string().min(1).max(80),
    base64: z.string().min(1),
    alt_text: z.string().trim().max(200).default(''),
  }),
});

function mapImage(row: Record<string, any>) {
  return {
    id: row.id,
    product_id: row.productId,
    image_url: row.url,
    storage_path: row.storageKey,
    alt_text: row.altText,
    sort_order: row.sortOrder,
    is_primary: row.isPrimary,
    url: row.url,
  };
}

router.get('/products/:id/images', requireVendor, asyncHandler(async (req, res) => {
  const product = await prisma.product.findFirst({ where: { id: req.params.id, sellerId: req.vendor!.id }, select: { id: true } });
  ownershipOr404(Boolean(product));
  const rows = await prisma.productMedia.findMany({ where: { productId: product!.id }, orderBy: { sortOrder: 'asc' }, take: 100 });
  res.json({ images: rows.map((row) => mapImage(row as unknown as Record<string, any>)) });
}));

router.post('/products/:id/images', requireVendor, validate(imageUploadSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof imageUploadSchema>).body;
  const product = await prisma.product.findFirst({ where: { id: req.params.id, sellerId: req.vendor!.id }, select: { id: true } });
  ownershipOr404(Boolean(product));
  if (!imageMime.includes(body.mime_type)) throw new ApiError(400, 'INVALID_FILE_TYPE', 'Choose a JPG, PNG, WebP or AVIF product image.');
  const existing = await prisma.productMedia.count({ where: { productId: product!.id } });
  if (existing >= 8) throw new ApiError(400, 'IMAGE_LIMIT', 'A product can have up to 8 images.');
  const safeName = body.file_name.replace(/[^A-Za-z0-9._-]/g, '-');
  const key = `${req.auth!.userId}/${randomUUID()}-${safeName}`;
  const uploaded = await saveBase64Upload('product-images', key, body.base64, body.mime_type, 10 * 1024 * 1024);
  const row = await prisma.productMedia.create({
    data: {
      productId: product!.id,
      kind: 'IMAGE',
      url: uploaded.url,
      storageKey: key,
      altText: body.alt_text,
      sortOrder: existing,
      isPrimary: existing === 0,
    },
  });
  await prisma.storageObject.create({
    data: {
      bucket: 'product-images',
      storageKey: key,
      publicUrl: uploaded.url,
      ownerUserId: req.auth!.userId,
      ownerType: 'PRODUCT',
      checksum: uploadSignature(body.base64),
      mimeType: body.mime_type,
      sizeBytes: BigInt(Buffer.from(body.base64, 'base64').length),
    },
  });
  res.status(201).json({ image: mapImage(row as unknown as Record<string, any>) });
}));

router.delete('/images/:id', requireVendor, asyncHandler(async (req, res) => {
  const row = await prisma.productMedia.findFirst({
    where: { id: req.params.id, product: { sellerId: req.vendor!.id } },
    select: { id: true, storageKey: true, productId: true, isPrimary: true },
  });
  ownershipOr404(Boolean(row));
  await removeUpload('product-images', row!.storageKey);
  await prisma.storageObject.updateMany({ where: { storageKey: row!.storageKey }, data: { status: 'DELETED' } });
  await prisma.productMedia.delete({ where: { id: row!.id } });
  if (row!.isPrimary) {
    const next = await prisma.productMedia.findFirst({ where: { productId: row!.productId }, orderBy: { sortOrder: 'asc' }, select: { id: true } });
    if (next) await prisma.productMedia.update({ where: { id: next.id }, data: { isPrimary: true } });
  }
  res.json({ deleted: true });
}));

const sortImagesSchema = z.object({ body: z.object({ ids: z.array(z.string().max(36)).max(8) }) });
router.patch('/images/sort', requireVendor, validate(sortImagesSchema), asyncHandler(async (req, res) => {
  const { ids } = (req.parsed as z.infer<typeof sortImagesSchema>).body;
  const rows = await prisma.productMedia.findMany({
    where: { id: { in: ids }, product: { sellerId: req.vendor!.id } },
    select: { id: true },
  });
  ownershipOr404(rows.length === ids.length);
  await prisma.$transaction(ids.map((id, index) => prisma.productMedia.update({
    where: { id },
    data: { sortOrder: index, isPrimary: index === 0 },
  })));
  res.json({ updated: ids.length });
}));

// ---------------------------------------------------------------------------
// Inventory
// ---------------------------------------------------------------------------

const inventoryQuery = z.object({
  query: z.object({
    limit: z.coerce.number().int().min(1).max(1000).default(1000),
    offset: z.coerce.number().int().min(0).default(0),
  }),
});

router.get('/inventory', requireVendor, validate(inventoryQuery), asyncHandler(async (req, res) => {
  const { limit, offset } = (req.parsed as z.infer<typeof inventoryQuery>).query;
  const rows = await prisma.inventory.findMany({
    where: { product: { sellerId: req.vendor!.id } },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    skip: offset,
    take: limit,
    select: {
      id: true,
      productId: true,
      variantId: true,
      quantity: true,
      reservedQuantity: true,
      lowStockThreshold: true,
      updatedAt: true,
      product: { select: { name: true } },
      variant: { select: { optionLabel: true, optionValue: true } },
    },
  });
  res.json({
    inventory: rows.map((row) => ({
      id: row.id,
      product_id: row.productId,
      variant_id: row.variantId,
      quantity: availableQuantity(row),
      on_hand_quantity: row.quantity,
      reserved_quantity: row.reservedQuantity,
      low_stock_threshold: row.lowStockThreshold,
      updated_at: row.updatedAt.toISOString(),
      product_name: row.product.name,
      variant_name: row.variant ? `${row.variant.optionLabel}: ${row.variant.optionValue}` : null,
    })),
  });
}));

const stockSchema = z.object({
  body: z.object({
    product_id: z.string().max(36),
    variant_id: z.string().max(36).nullable().optional(),
    quantity: z.number().int().min(0).max(1_000_000),
    note: z.string().trim().max(1000).default(''),
  }),
});

async function setStock(
  userId: string,
  sellerId: string,
  body: z.infer<typeof stockSchema>['body'],
  tx: Prisma.TransactionClient = prisma,
): Promise<void> {
  const product = await tx.product.findFirst({ where: { id: body.product_id, sellerId }, select: { id: true } });
  ownershipOr404(Boolean(product));
  const variantId = body.variant_id ?? null;
  if (variantId) {
    const variant = await tx.productVariant.findFirst({ where: { id: variantId, productId: product!.id }, select: { id: true } });
    ownershipOr404(Boolean(variant));
  }
  const existing = await tx.inventory.findFirst({
    where: { productId: product!.id, variantId },
    select: { id: true, quantity: true, reservedQuantity: true },
  });
  const updated = await setPhysicalStock(tx, { productId: product!.id, variantId, quantity: body.quantity });
  if (!existing || existing.quantity !== updated.quantity) {
    await tx.inventoryMovement.create({
      data: {
        productId: product!.id,
        variantId,
        quantityDelta: updated.quantity - (existing?.quantity ?? 0),
        movementType: InventoryMovementType.ADJUSTMENT,
        note: body.note || 'Vendor stock update',
        actorId: userId,
      },
    });
  }
}

router.post('/inventory/set', requireVendor, validate(stockSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof stockSchema>).body;
  await prisma.$transaction((tx) => setStock(req.auth!.userId, req.vendor!.id, body, tx));
  res.json({ updated: true });
}));

const bulkStockSchema = z.object({
  body: z.object({
    product_id: z.string().max(36),
    changes: z.array(z.object({
      variant_id: z.string().max(36).nullable(),
      quantity: z.number().int().min(0).max(1_000_000),
    })).min(1).max(100),
    note: z.string().trim().min(2).max(1000),
  }),
});

router.post('/inventory/bulk', requireVendor, validate(bulkStockSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof bulkStockSchema>).body;
  await prisma.$transaction(async (tx) => {
    for (const change of body.changes) {
      await setStock(req.auth!.userId, req.vendor!.id, { product_id: body.product_id, variant_id: change.variant_id, quantity: change.quantity, note: body.note }, tx);
    }
    await tx.auditLog.create({
      data: {
        actorId: req.auth!.userId,
        action: AuditAction.UPDATE,
        entity: 'Inventory',
        entityId: body.product_id,
        details: { count: body.changes.length, note: body.note },
      },
    });
  });
  res.json({ updated: body.changes.length });
}));

const adjustSchema = z.object({
  body: z.object({
    inventory_id: z.string().max(36),
    quantity: z.number().int().min(0).max(1_000_000),
    note: z.string().trim().max(1000).default(''),
  }),
});

router.post('/inventory/adjust', requireVendor, validate(adjustSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof adjustSchema>).body;
  const row = await prisma.inventory.findFirst({
    where: { id: body.inventory_id, product: { sellerId: req.vendor!.id } },
    select: { productId: true, variantId: true, quantity: true, reservedQuantity: true },
  });
  ownershipOr404(Boolean(row));
  await prisma.$transaction(async (tx) => {
    const updated = await setPhysicalStock(tx, { productId: row!.productId, variantId: row!.variantId, quantity: body.quantity });
    await tx.inventoryMovement.create({
      data: {
        productId: row!.productId,
        variantId: row!.variantId,
        quantityDelta: updated.quantity - row!.quantity,
        movementType: InventoryMovementType.ADJUSTMENT,
        note: body.note || 'Vendor inventory adjustment',
        actorId: req.auth!.userId,
      },
    });
  });
  res.json({ updated: true });
}));

router.get('/inventory/movements', requireVendor, asyncHandler(async (req, res) => {
  const rows = await prisma.inventoryMovement.findMany({
    where: { product: { sellerId: req.vendor!.id } },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  res.json({
    movements: rows.map((row) => ({
      id: row.id,
      product_id: row.productId,
      variant_id: row.variantId,
      quantity_delta: row.quantityDelta,
      movement_type: lower(row.movementType),
      note: row.note,
      created_at: row.createdAt.toISOString(),
    })),
  });
}));

// ---------------------------------------------------------------------------
// Orders, pickup and cases
// ---------------------------------------------------------------------------

const orderQuery = z.object({
  query: z.object({
    page: z.coerce.number().int().min(0).default(0),
    page_size: z.coerce.number().int().min(1).max(12).default(12),
    search: z.string().trim().max(120).default(''),
    status: z.string().trim().max(40).default('all'),
  }),
});

function mapOrderItem(row: Record<string, any>, pickupStatus: string | null) {
  return {
    id: row.id,
    order_id: row.orderId,
    order_number: row.orderNumber,
    order_created_at: iso(row.orderCreatedAt),
    created_at: iso(row.createdAt),
    product_name_snapshot: row.productNameSnapshot,
    sku_snapshot: row.skuSnapshot,
    variant_snapshot: row.variantSnapshot,
    quantity: row.quantity,
    unit_price: decimal(row.unitPrice),
    line_total: decimal(row.lineTotal),
    vendor_fulfillment_status: lower(row.vendorFulfillmentStatus),
    order_status: lower(row.orderStatus),
    order_confirmation_status: lower(row.orderConfirmationStatus),
    delivery_status: lower(row.deliveryStatus),
    pickup_status: pickupStatus,
    // Customer contact, payment and delivery-address fields are intentionally absent.
  };
}

router.get('/orders', requireVendor, validate(orderQuery), asyncHandler(async (req, res) => {
  const { page, page_size, search, status } = (req.parsed as z.infer<typeof orderQuery>).query;
  const where: Prisma.OrderItemWhereInput = { sellerId: req.vendor!.id };
  const orderFilter: Prisma.OrderWhereInput = {};
  if (search) orderFilter.orderNumber = { contains: search };
  if (status === 'delivered') orderFilter.orderStatus = 'DELIVERED';
  if (status === 'not_delivered') orderFilter.orderStatus = { not: 'DELIVERED' };
  if (search) {
    where.OR = [
      { order: orderFilter },
      { productNameSnapshot: { contains: search } },
      { skuSnapshot: { contains: search } },
    ];
  } else if (Object.keys(orderFilter).length) {
    where.order = orderFilter;
  }
  if (status === 'pending') {
    where.vendorFulfillmentStatus = { in: [VendorFulfillmentStatus.PENDING, VendorFulfillmentStatus.ACCEPTED] };
  }
  // Paginate by distinct order so a single order with several vendor items is
  // never split across pages. total_orders therefore counts orders, not lines.
  const [orderGroups, totalOrderGroups] = await Promise.all([
    prisma.orderItem.groupBy({
      by: ['orderId'],
      where,
      _max: { createdAt: true },
      orderBy: { _max: { createdAt: 'desc' } },
      skip: page * page_size,
      take: page_size,
    }),
    prisma.orderItem.groupBy({
      by: ['orderId'],
      where,
      _count: { _all: true },
    }),
  ]);
  const orderIds = orderGroups.map((group) => group.orderId);
  const totalOrders = totalOrderGroups.length;
  const rows = orderIds.length
    ? await prisma.orderItem.findMany({
      where: { ...where, orderId: { in: orderIds } },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        orderId: true,
        quantity: true,
        unitPrice: true,
        lineTotal: true,
        productNameSnapshot: true,
        skuSnapshot: true,
        variantSnapshot: true,
        vendorFulfillmentStatus: true,
        deliveryStatus: true,
        createdAt: true,
        order: {
          select: {
            orderNumber: true,
            createdAt: true,
            orderStatus: true,
            confirmationStatus: true,
          },
        },
      },
    })
    : [];
  const pickups = orderIds.length
    ? await prisma.vendorPickup.findMany({
      where: { sellerId: req.vendor!.id, orderId: { in: orderIds } },
      select: { orderId: true, status: true },
    })
    : [];
  const pickupMap = new Map(pickups.map((row) => [row.orderId, lower(row.status)]));
  res.json({
    items: rows.map((row) => ({
      ...mapOrderItem({
        id: row.id,
        orderId: row.orderId,
        orderNumber: row.order.orderNumber,
        orderCreatedAt: row.order.createdAt,
        createdAt: row.createdAt,
        productNameSnapshot: row.productNameSnapshot,
        skuSnapshot: row.skuSnapshot,
        variantSnapshot: row.variantSnapshot,
        quantity: row.quantity,
        unitPrice: row.unitPrice,
        lineTotal: row.lineTotal,
        vendorFulfillmentStatus: row.vendorFulfillmentStatus,
        orderStatus: row.order.orderStatus,
        orderConfirmationStatus: row.order.confirmationStatus,
        deliveryStatus: row.deliveryStatus,
        // A confirmed order with no pickup record is still awaiting vendor dispatch.
      }, pickupMap.get(row.orderId) ?? 'awaiting_vendor'),
      total_orders: totalOrders,
    })),
  });
}));

const pickupStatusSchema = z.object({ query: z.object({ order_ids: z.string().max(2000).default('') }) });
router.get('/orders/pickup-statuses', requireVendor, validate(pickupStatusSchema), asyncHandler(async (req, res) => {
  const { order_ids } = (req.parsed as z.infer<typeof pickupStatusSchema>).query;
  const ids = order_ids.split(',').map((value) => value.trim()).filter(Boolean).slice(0, 100);
  if (!ids.length) { res.json({ statuses: [] }); return; }
  const rows = await prisma.vendorPickup.findMany({
    where: { sellerId: req.vendor!.id, orderId: { in: ids } },
    select: { orderId: true, status: true },
  });
  res.json({ statuses: rows.map((row) => ({ order_id: row.orderId, status: lower(row.status) })) });
}));

function mapVendorItem(row: Record<string, any>) {
  const remaining = Math.max(0, row.quantity - row.cancelledQuantity);
  return {
    id: row.id,
    suborder_id: row.suborderId,
    product_id: row.productId,
    product_name_snapshot: row.productNameSnapshot,
    sku_snapshot: row.skuSnapshot,
    quantity: row.quantity,
    remaining_quantity: remaining,
    cancelled_quantity: row.cancelledQuantity,
    unit_price: decimal(row.unitPrice),
    gross_line_total: decimal(row.grossLineTotal ?? row.lineTotal),
    discount_amount: decimal(row.discountAmount),
    line_total: decimal(row.lineTotal),
    vendor_fulfillment_status: lower(row.vendorFulfillmentStatus),
    delivery_status: lower(row.deliveryStatus),
    pickup_status: row.pickups?.[0] ? lower(row.pickups[0].status) : null,
    stock_unavailable_at: iso(row.stockUnavailableAt),
    stock_arranged_deadline_at: iso(row.stockArrangedDeadlineAt),
    stock_unavailable_note: row.stockUnavailableNote,
    vendor_note: row.vendorNote,
    workflow: isFoodSuborder(foodFlags([row])) ? 'food' : 'commerce',
  };
}

function mapVendorSuborder(row: Record<string, any>) {
  const items = row.items ?? [];
  return {
    id: row.id,
    suborder_number: row.suborderNumber,
    owner_type: row.ownerType,
    owner_key: row.ownerKey,
    seller_name_snapshot: row.sellerNameSnapshot,
    fulfillment_status: lower(row.fulfillmentStatus),
    acceptance_status: lower(row.acceptanceStatus),
    accepted_at: iso(row.acceptedAt ?? null),
    acceptance_note: row.acceptanceNote ?? null,
    decline_reason: row.declineReason ?? null,
    workflow: isFoodSuborder(foodFlags(items)) ? 'food' : 'commerce',
    item_subtotal: decimal(row.itemSubtotal),
    discount_amount: decimal(row.discountAmount),
    delivery_fee_allocated: decimal(row.deliveryFeeAllocated),
    cod_expected_amount: decimal(row.codExpectedAmount),
    total: decimal(row.total),
    item_count: row.itemCount,
    pickup_status: row.pickups?.[0] ? lower(row.pickups[0].status) : null,
    order: {
      id: row.orderId,
      order_number: row.order?.orderNumber ?? null,
      created_at: iso(row.order?.createdAt ?? null),
    },
    items: items.map(mapVendorItem),
  };
}

const suborderQuery = z.object({
  query: z.object({
    page: z.coerce.number().int().min(0).default(0),
    page_size: z.coerce.number().int().min(1).max(50).default(20),
    search: z.string().trim().max(120).default(''),
    status: z.string().trim().max(40).default('all'),
    workflow: z.enum(['all', 'food', 'commerce']).default('all'),
  }),
});

router.get('/suborders', requireVendor, validate(suborderQuery), asyncHandler(async (req, res) => {
  const q = (req.parsed as z.infer<typeof suborderQuery>).query;
  const where: Prisma.SuborderWhereInput = { sellerId: req.vendor!.id };
  if (q.search) {
    where.OR = [
      { suborderNumber: { contains: q.search } },
      { sellerNameSnapshot: { contains: q.search } },
      { order: { orderNumber: { contains: q.search } } },
    ];
  }
  if (q.status !== 'all') {
    const status = q.status.toUpperCase();
    if (!Object.values(VendorFulfillmentStatus).includes(status as VendorFulfillmentStatus)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Unknown fulfilment status.');
    }
    where.fulfillmentStatus = status as VendorFulfillmentStatus;
  }
  const foodFilter: Prisma.SuborderWhereInput = {
    items: {
      some: {
        product: {
          OR: [
            { isDailyItem: true },
            { foodUnitPrice: { not: null } },
            { category: { isFoodCategory: true } },
          ],
        },
      },
    },
  };
  if (q.workflow === 'food') Object.assign(where, foodFilter);
  if (q.workflow === 'commerce') where.NOT = foodFilter;
  const include = {
    order: { select: { orderNumber: true, orderStatus: true, confirmationStatus: true, createdAt: true } },
    items: {
      include: {
        product: { select: { isDailyItem: true, foodUnitPrice: true, category: { select: { isFoodCategory: true } } } },
      },
      orderBy: { createdAt: 'asc' as const },
    },
    pickups: { where: { sellerId: req.vendor!.id }, select: { status: true }, take: 1 },
  };
  const [rows, total] = await Promise.all([
    prisma.suborder.findMany({ where, include, orderBy: { createdAt: 'desc' }, skip: q.page * q.page_size, take: q.page_size }),
    prisma.suborder.count({ where }),
  ]);
  res.json({ suborders: rows.map(mapVendorSuborder), total, page: q.page, page_size: q.page_size });
}));

const settlementQuery = z.object({ query: z.object({
  page: z.coerce.number().int().min(0).default(0),
  page_size: z.coerce.number().int().min(1).max(50).default(20),
}).passthrough() }).passthrough();

router.get('/settlements', requireVendor, validate(settlementQuery), asyncHandler(async (req, res) => {
  const q = (req.parsed as z.infer<typeof settlementQuery>).query;
  const sellerId = req.vendor!.id;
  const where = { sellerId };
  const [batches, count, paid] = await Promise.all([
    prisma.settlementBatch.findMany({
      where,
      include: { items: { include: { order: { select: { orderNumber: true } } } } },
      orderBy: { paidAt: 'desc' },
      skip: q.page * q.page_size,
      take: q.page_size,
    }),
    prisma.settlementBatch.count({ where }),
    prisma.settlementBatch.aggregate({ where: { sellerId, status: 'PAID' }, _sum: { amount: true } }),
  ]);
  res.json({ batches: batches.map((batch) => ({
    id: batch.id,
    seller_id: batch.sellerId,
    amount: decimal(batch.amount) ?? 0,
    method: lower(batch.method),
    reference: batch.reference,
    admin_note: batch.adminNote,
    status: lower(batch.status),
    paid_at: iso(batch.paidAt),
    created_at: iso(batch.createdAt),
    items: batch.items.map((item) => ({
      id: item.id,
      order_id: item.orderId,
      order_number: item.order.orderNumber,
      product_name_snapshot: item.productNameSnapshot,
      quantity: item.quantity,
      gross_amount: decimal(item.grossAmount) ?? 0,
      commission_amount: decimal(item.commissionAmount) ?? 0,
      payout_amount: decimal(item.payoutAmount) ?? 0,
    })),
  })), count, page: q.page, page_size: q.page_size, paid_total: decimal(paid._sum.amount) ?? 0 });
}));

async function ownedVendorSuborder(req: Request) {
  const suborder = await prisma.suborder.findFirst({ where: { id: req.params.id, sellerId: req.vendor!.id } });
  ownershipOr404(Boolean(suborder));
  return suborder!;
}

router.get('/suborders/:id', requireVendor, asyncHandler(async (req, res) => {
  const owned = await ownedVendorSuborder(req);
  const suborder = await prisma.suborder.findUnique({
    where: { id: owned.id },
    include: {
      order: { select: { orderNumber: true, orderStatus: true, confirmationStatus: true, createdAt: true } },
      items: {
        include: {
          product: { select: { isDailyItem: true, foodUnitPrice: true, category: { select: { isFoodCategory: true } } } },
        },
        orderBy: { createdAt: 'asc' },
      },
      pickups: { where: { sellerId: req.vendor!.id }, orderBy: { updatedAt: 'desc' } },
      events: { orderBy: { createdAt: 'asc' }, take: 100 },
      stockReports: { orderBy: { createdAt: 'desc' }, take: 50 },
    },
  });
  res.json({
    suborder: mapVendorSuborder(suborder!),
    timeline: suborder!.events.map((event) => ({
      id: event.id,
      action: lower(event.action),
      actor_role: lower(event.actorRole),
      previous_status: event.previousStatus,
      new_status: event.newStatus,
      reason: event.reason,
      created_at: event.createdAt.toISOString(),
    })),
    stock_reports: suborder!.stockReports.map((report) => ({
      id: report.id,
      order_item_id: report.orderItemId,
      quantity: report.quantity,
      reason: report.reason,
      status: lower(report.status),
      customer_decision: lower(report.customerDecision),
      decision_note: report.decisionNote,
      decided_at: iso(report.decidedAt),
    })),
  });
}));

const suborderNoteSchema = z.object({
  body: z.object({
    note: z.string().trim().max(1000).optional(),
    idempotency_key: z.string().trim().min(8).max(120).optional(),
  }).passthrough(),
});

const suborderTransitionSchema = z.object({
  body: z.object({
    target: z.enum(['accepted', 'processing', 'ready_for_dispatch']),
    note: z.string().trim().max(1000).optional(),
    idempotency_key: z.string().trim().min(8).max(120).optional(),
  }).passthrough(),
});

const VENDOR_TARGETS: Record<string, VendorFulfillmentStatus> = {
  accepted: VendorFulfillmentStatus.ACCEPTED,
  processing: VendorFulfillmentStatus.PROCESSING,
  ready_for_dispatch: VendorFulfillmentStatus.READY_FOR_DISPATCH,
};

async function transitionVendorSuborder(req: Request, target: VendorFulfillmentStatus, note?: string | null) {
  const owned = await ownedVendorSuborder(req);
  const updated = await prisma.$transaction((tx) => transitionSuborder(tx, {
    suborderId: owned.id,
    target,
    actor: vendorActor(req),
    reason: `Vendor moved Suborder ${owned.suborderNumber} to ${target.toLowerCase()}`,
    note: note ?? null,
    idempotencyKey: requestKey(req),
  }));
  return updated;
}

async function acceptVendorSuborder(req: Request, note?: string | null) {
  const owned = await ownedVendorSuborder(req);
  const result = await prisma.$transaction((tx) => recordFulfillmentAcceptance(tx, {
    suborderId: owned.id,
    outcome: FulfillmentAcceptanceStatus.ACCEPTED,
    actor: vendorActor(req),
    reason: note ?? 'Vendor accepted fulfilment responsibility',
    idempotencyKey: requestKey(req),
  }));
  return result.suborder;
}

router.post('/suborders/:id/transition', requireVendor, validate(suborderTransitionSchema), asyncHandler(async (req, res) => {
  const b = (req.parsed as z.infer<typeof suborderTransitionSchema>).body;
  const updated = b.target === 'accepted'
    ? await acceptVendorSuborder(req, b.note ?? null)
    : await transitionVendorSuborder(req, VENDOR_TARGETS[b.target]!, b.note ?? null);
  res.json({
    suborder_id: updated.id,
    status: lower(updated.fulfillmentStatus),
    order_status: null,
  });
}));

router.post('/suborders/:id/accept', requireVendor, validate(suborderNoteSchema), asyncHandler(async (req, res) => {
  const b = (req.parsed as z.infer<typeof suborderNoteSchema>).body;
  const updated = await acceptVendorSuborder(req, b.note ?? null);
  res.json({ suborder_id: updated.id, status: lower(updated.fulfillmentStatus) });
}));

const suborderDeclineSchema = z.object({
  body: z.object({
    reason: z.string().trim().min(3).max(1000),
    idempotency_key: z.string().trim().min(8).max(120).optional(),
  }).passthrough(),
});

router.post('/suborders/:id/decline', requireVendor, validate(suborderDeclineSchema), asyncHandler(async (req, res) => {
  const b = (req.parsed as z.infer<typeof suborderDeclineSchema>).body;
  const owned = await ownedVendorSuborder(req);
  const result = await prisma.$transaction((tx) => recordFulfillmentAcceptance(tx, {
    suborderId: owned.id,
    outcome: FulfillmentAcceptanceStatus.DECLINED,
    actor: vendorActor(req),
    reason: b.reason,
    idempotencyKey: requestKey(req),
  }));
  res.json({ replayed: result.replayed, suborder_id: result.suborder.id, status: lower(result.suborder.fulfillmentStatus) });
}));

router.post('/suborders/:id/processing', requireVendor, validate(suborderNoteSchema), asyncHandler(async (req, res) => {
  const b = (req.parsed as z.infer<typeof suborderNoteSchema>).body;
  const updated = await transitionVendorSuborder(req, VendorFulfillmentStatus.PROCESSING, b.note ?? null);
  res.json({ suborder_id: updated.id, status: lower(updated.fulfillmentStatus) });
}));

router.post('/suborders/:id/ready', requireVendor, validate(suborderNoteSchema), asyncHandler(async (req, res) => {
  const b = (req.parsed as z.infer<typeof suborderNoteSchema>).body;
  const owned = await ownedVendorSuborder(req);
  const updated = await prisma.$transaction((tx) => markSuborderReady(tx, {
    suborderId: owned.id,
    actor: vendorActor(req),
    note: b.note ?? null,
    idempotencyKey: requestKey(req),
  }));
  await audit(req.auth!.userId, AuditAction.UPDATE, 'VendorPickup', owned.id, { action: 'suborder_ready' });
  res.json({ suborder_id: updated.id, status: lower(updated.fulfillmentStatus), pickup_status: 'ready_for_pickup' });
}));

const stockReportSchema = z.object({
  body: z.object({
    order_item_id: z.string().uuid(),
    quantity: z.number().int().min(1).max(99).optional(),
    reason: z.string().trim().min(3).max(500),
    idempotency_key: z.string().trim().min(8).max(120).optional(),
  }).passthrough(),
});

router.post('/suborders/:id/stock-report', requireVendor, validate(stockReportSchema), asyncHandler(async (req, res) => {
  const b = (req.parsed as z.infer<typeof stockReportSchema>).body;
  const owned = await ownedVendorSuborder(req);
  const item = await prisma.orderItem.findFirst({
    where: { id: b.order_item_id, suborderId: owned.id, sellerId: req.vendor!.id },
    select: { quantity: true, cancelledQuantity: true },
  });
  ownershipOr404(Boolean(item));
  const quantity = b.quantity ?? Math.max(0, item!.quantity - item!.cancelledQuantity);
  const result = await prisma.$transaction((tx) => reportOutOfStock(tx, {
    suborderId: owned.id,
    orderItemId: b.order_item_id,
    sellerId: req.vendor!.id,
    actor: vendorActor(req),
    quantity,
    reason: b.reason,
    idempotencyKey: requestKey(req),
  }));
  res.status(result.replayed ? 200 : 201).json({
    replayed: result.replayed,
    report: {
      id: result.report.id,
      status: lower(result.report.status),
      quantity: result.report.quantity,
      reason: result.report.reason,
    },
  });
}));

// Backward-compatible order-level route. It now delegates to the guarded
// Suborder handover service instead of mutating item/pickup rows directly.
router.post('/orders/:id/ready', requireVendor, asyncHandler(async (req, res) => {
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 1000) : null;
  const items = await prisma.orderItem.findMany({
    where: { orderId: req.params.id, sellerId: req.vendor!.id },
    select: {
      id: true,
      suborderId: true,
      vendorFulfillmentStatus: true,
      order: { select: { confirmationStatus: true, orderStatus: true } },
    },
  });
  ownershipOr404(Boolean(items.length));
  if (items[0]!.order.confirmationStatus !== 'CONFIRMED') {
    throw new ApiError(400, 'ORDER_NOT_CONFIRMED', 'Vendor product must be collected by JTBazar before it can be scheduled for customer delivery.');
  }
  const active = items.filter((item) => item.vendorFulfillmentStatus !== VendorFulfillmentStatus.CANCELLED);
  if (!active.length) {
    throw new ApiError(400, 'INVALID_STATUS', 'This order item is cancelled.');
  }
  const suborderIds = [...new Set(active.map((item) => item.suborderId).filter((id): id is string => Boolean(id)))];
  if (!suborderIds.length) {
    throw new ApiError(400, 'INVALID_STATUS', 'This order has no vendor Suborder to hand over.');
  }
  const updated = await prisma.$transaction(async (tx) => {
    const rows = [];
    for (const suborderId of suborderIds) {
      rows.push(await markSuborderReady(tx, {
        suborderId,
        actor: vendorActor(req),
        note,
        idempotencyKey: requestKey(req) ? `${requestKey(req)}:${suborderId}` : undefined,
      }));
    }
    return rows;
  });
  await audit(req.auth!.userId, AuditAction.UPDATE, 'VendorPickup', req.params.id, { suborder_ids: suborderIds });
  res.json({
    pickup_status: 'ready_for_pickup',
    suborders: updated.map((row) => ({ id: row.id, status: lower(row.fulfillmentStatus) })),
  });
}));

router.get('/cases', requireVendor, asyncHandler(async (req, res) => {
  const rows = await prisma.case.findMany({
    where: { sellerId: req.vendor!.id },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  res.json({
    cases: rows.map((row) => {
      let evidencePath: string | null = null;
      for (const entry of asArray(row.evidence)) {
        if (typeof entry === 'string' && entry) { evidencePath = entry; break; }
        if (entry && typeof entry === 'object' && 'path' in entry && typeof (entry as { path?: unknown }).path === 'string') {
          evidencePath = (entry as { path: string }).path;
          break;
        }
      }
      return {
        id: row.id,
        order_id: row.orderId,
        order_item_id: row.orderItemId,
        buyer_id: row.buyerId,
        seller_id: row.sellerId,
        case_type: lower(row.caseKind),
        status: lower(row.status),
        reason: row.reason,
        evidence_path: evidencePath,
        evidence: row.evidence,
        seller_response: row.sellerResponse,
        admin_decision: row.adminDecision,
        decided_by: row.decidedById,
        decided_at: iso(row.decidedAt),
        created_at: row.createdAt.toISOString(),
        updated_at: row.updatedAt.toISOString(),
      };
    }),
  });
}));

router.post('/cases/:id/reply', requireVendor, asyncHandler(async (req, res) => {
  const response = typeof req.body?.seller_response === 'string' ? req.body.seller_response.trim() : '';
  if (response.length < 3) throw new ApiError(400, 'VALIDATION_ERROR', 'Add a short response before sending.');
  const row = await prisma.case.findFirst({ where: { id: req.params.id, sellerId: req.vendor!.id }, select: { id: true, status: true } });
  ownershipOr404(Boolean(row));
  if (![CaseStatus.OPEN, CaseStatus.SELLER_RESPONDED].some((status) => status === row!.status)) {
    throw new ApiError(400, 'INVALID_STATUS', 'This case can no longer be answered.');
  }
  const updated = await prisma.case.update({
    where: { id: row!.id },
    data: { sellerResponse: response.slice(0, 2000), status: CaseStatus.SELLER_RESPONDED },
  });
  await audit(req.auth!.userId, AuditAction.UPDATE, 'Case', updated.id, { action: 'seller_reply' });
  res.json({ case: { id: updated.id, status: lower(updated.status), seller_response: updated.sellerResponse } });
}));

router.get('/case-evidence-url', requireVendor, asyncHandler(async (req, res) => {
  const path = typeof req.query.path === 'string' ? req.query.path : '';
  if (!path || !uuidPathPattern.test(path)) throw new ApiError(400, 'VALIDATION_ERROR', 'A valid evidence path is required.');
  const cases = await prisma.case.findMany({
    where: { sellerId: req.vendor!.id },
    select: { id: true, buyerId: true, evidence: true },
    take: 100,
  });
  const matched = cases.find((row) => {
    if (!path.startsWith(`${row.buyerId}/`)) return false;
    return asArray(row.evidence).some((entry) =>
      entry === path
      || (entry && typeof entry === 'object' && Object.values(entry as Record<string, unknown>).includes(path)),
    );
  });
  if (!matched) throw new ApiError(403, 'FORBIDDEN', 'You can only access evidence attached to your own cases.');
  const token = jwt.sign({ bucket: 'complaint-evidence', path }, env.JWT_ACCESS_SECRET, {
    expiresIn: '10m',
    issuer: 'jtbazar-file',
  });
  await audit(req.auth!.userId, AuditAction.VIEW_VENDOR_DOCUMENT, 'Case', matched.id, { evidence: true });
  res.json({ url: `/files/signed?bucket=complaint-evidence&path=${encodeURIComponent(path)}&token=${encodeURIComponent(token)}` });
}));

// ---------------------------------------------------------------------------
// Promotions and reviews
// ---------------------------------------------------------------------------

router.get('/promotions', requireVendor, asyncHandler(async (req, res) => {
  const rows = await prisma.promotion.findMany({
    where: { sellerId: req.vendor!.id, isPlatformWide: false },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  res.json({ promotions: rows.map((row) => mapPromotion(row as unknown as Record<string, any>)) });
}));

const promotionSchema = z.object({
  body: z.object({
    title: z.string().trim().min(3).max(240),
    description: z.string().trim().max(5000).default(''),
    coupon_code: z.string().trim().max(80).default(''),
    discount_percent: z.number().min(0).max(100).nullable(),
    max_uses: z.number().int().min(1).max(1000000).nullable().optional(),
    per_customer_limit: z.number().int().min(1).max(100000).nullable().optional(),
    start_date: z.string().max(40).nullable(),
    end_date: z.string().max(40).nullable(),
    banner_image_url: z.string().max(512).nullable(),
    banner_image_urls: z.array(z.string().max(512)).max(2).default([]),
    cta_text: z.string().trim().max(120).default(''),
    cta_destination: z.string().trim().max(512).default(''),
    display_position: z.enum(['shop_top', 'shop_before_products', 'shop_after_products']),
  }),
});

function promotionData(body: z.infer<typeof promotionSchema>['body']) {
  if (body.start_date && body.end_date && Date.parse(body.end_date) <= Date.parse(body.start_date)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'The promotion end date must be after the start date.');
  }
  const images = body.banner_image_urls.length ? body.banner_image_urls : (body.banner_image_url ? [body.banner_image_url] : []);
  return {
    title: body.title,
    description: body.description || null,
    bannerImageUrl: body.banner_image_url,
    bannerImages: images.slice(0, 2) as Prisma.InputJsonValue,
    ctaText: body.cta_text || null,
    ctaDestination: body.cta_destination || null,
    couponCode: body.coupon_code || null,
    discountPercent: body.discount_percent,
    startDate: body.start_date ? new Date(body.start_date) : null,
    endDate: body.end_date ? new Date(body.end_date) : null,
    startsAt: body.start_date ? new Date(body.start_date) : null,
    endsAt: body.end_date ? new Date(body.end_date) : null,
    isPlatformWide: false,
    status: PromotionStatus.PENDING_REVIEW,
    displayPosition: positionMap[body.display_position],
    targetPlatform: TargetPlatform.WEBSITE,
    campaignType: BannerCampaignType.BANNER,
    showOnLaunch: false,
  };
}

router.post('/promotions', requireVendor, validate(promotionSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof promotionSchema>).body;
  const row = await prisma.promotion.create({
    data: { sellerId: req.vendor!.id, ...promotionData(body) },
  });
  await audit(req.auth!.userId, AuditAction.INSERT, 'Promotion', row.id, { status: 'pending_review' });
  res.status(201).json({ promotion: mapPromotion(row as unknown as Record<string, any>) });
}));

router.patch('/promotions/:id', requireVendor, validate(promotionSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof promotionSchema>).body;
  const existing = await prisma.promotion.findFirst({
    where: { id: req.params.id, sellerId: req.vendor!.id, isPlatformWide: false },
    select: { id: true },
  });
  ownershipOr404(Boolean(existing));
  const row = await prisma.promotion.update({
    where: { id: existing!.id },
    data: promotionData(body),
  });
  await audit(req.auth!.userId, AuditAction.UPDATE, 'Promotion', row.id, { status: 'pending_review' });
  res.json({ promotion: mapPromotion(row as unknown as Record<string, any>) });
}));

router.delete('/promotions/:id', requireVendor, asyncHandler(async (req, res) => {
  const row = await prisma.promotion.findFirst({
    where: { id: req.params.id, sellerId: req.vendor!.id, isPlatformWide: false },
    select: { id: true, bannerImageUrl: true, bannerImages: true },
  });
  ownershipOr404(Boolean(row));
  const paths = [
    storageKeyValue(row!.bannerImageUrl),
    ...asArray(row!.bannerImages).map(storageKeyValue),
  ].filter((value): value is string => Boolean(value));
  await prisma.promotion.delete({ where: { id: row!.id } });
  for (const key of [...new Set(paths)]) {
    await removeUpload('shop-images', key);
    await prisma.storageObject.updateMany({ where: { storageKey: key }, data: { status: 'DELETED' } });
  }
  await audit(req.auth!.userId, AuditAction.DELETE, 'Promotion', row!.id, { images_removed: paths.length });
  res.json({ deleted: true });
}));

const bannerRequestSchema = z.object({ body: z.object({
  title: z.string().trim().min(3).max(240),
  description: z.string().trim().min(1).max(5000),
  desktop_image_url: z.string().regex(/^\/files\/shop-images\/[A-Za-z0-9._/-]+$/).max(512),
  mobile_image_url: z.string().regex(/^\/files\/shop-images\/[A-Za-z0-9._/-]+$/).max(512).nullable().optional(),
  cta_text: z.string().trim().min(1).max(120),
  cta_destination: z.string().regex(/^\/(?!\/)[A-Za-z0-9/_?=&%.-]*$/).max(512),
  placement: z.enum(['hero_banner', 'top_promo']),
  starts_at: z.string().datetime(),
  ends_at: z.string().datetime(),
  campaign_id: z.string().uuid().nullable().optional(),
  product_ids: z.array(z.string().uuid()).max(100).default([]),
  vendor_notes: z.string().max(2000).optional(),
  status: z.enum(['draft', 'submitted']).optional(),
}) });

function bannerRequestPayload(body: z.infer<typeof bannerRequestSchema>['body']) {
  const startsAt = new Date(body.starts_at);
  const endsAt = new Date(body.ends_at);
  if (endsAt <= startsAt) throw new ApiError(400, 'VALIDATION_ERROR', 'End date must be after start date.');
  return {
    title: body.title, description: body.description,
    desktopImageUrl: body.desktop_image_url, mobileImageUrl: body.mobile_image_url ?? null,
    ctaText: body.cta_text, ctaDestination: body.cta_destination,
    placement: body.placement === 'top_promo' ? PromotionPosition.TOP_PROMO : PromotionPosition.HERO_BANNER,
    startsAt, endsAt, campaignId: body.campaign_id ?? null,
    productIds: body.product_ids as Prisma.InputJsonValue, vendorNotes: body.vendor_notes || null,
  };
}

async function assertOwnedBannerAsset(url: string | null | undefined, userId: string) {
  if (!url) return;
  const storageKey = url.replace('/files/shop-images/', '');
  const asset = await prisma.storageObject.findFirst({ where: { bucket: 'shop-images', storageKey, ownerUserId: userId, status: 'ACTIVE' }, select: { id: true, mimeType: true } });
  if (!asset) throw new ApiError(400, 'VALIDATION_ERROR', 'Banner artwork must be uploaded to your own JTBazar shop image storage.');
  const file = await readUpload('shop-images', storageKey);
  const bytes = file.buffer;
  const mimeType = asset.mimeType;
  const validImage = mimeType === 'image/jpeg'
    ? bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    : mimeType === 'image/png'
      ? bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      : mimeType === 'image/webp'
        ? bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
        : mimeType === 'image/avif'
          ? bytes.length >= 12 && bytes.toString('ascii', 4, 8) === 'ftyp' && /^(avif|avis)$/.test(bytes.toString('ascii', 8, 12))
          : false;
  if (!validImage) throw new ApiError(400, 'INVALID_FILE_TYPE', 'Banner image bytes do not match a supported image format.');
}

function mapBannerRequest(row: Record<string, any>) {
  return {
    id: row.id, title: row.title, description: row.description,
    desktop_image_url: row.desktopImageUrl, mobile_image_url: row.mobileImageUrl,
    cta_text: row.ctaText, cta_destination: row.ctaDestination,
    placement: lower(row.placement), starts_at: iso(row.startsAt), ends_at: iso(row.endsAt),
    campaign_id: row.campaignId, product_ids: asArray(row.productIds), vendor_notes: row.vendorNotes,
    status: lower(row.status), admin_feedback: row.adminFeedback,
    reviewed_at: iso(row.reviewedAt), created_at: iso(row.createdAt),
    resulting_promotion: row.resultingPromotion ? mapPromotion(row.resultingPromotion) : null,
    history: (row.events ?? []).map((event: Record<string, any>) => ({
      action: event.action, from_status: lower(event.fromStatus), to_status: lower(event.toStatus),
      reason: event.reason, actor_role: lower(event.actorRole), created_at: iso(event.createdAt),
    })),
  };
}

router.get('/banner-requests', requireVendor, asyncHandler(async (req, res) => {
  const rows = await prisma.vendorBannerRequest.findMany({
    where: { sellerId: req.vendor!.id }, orderBy: { createdAt: 'desc' },
    include: { events: { orderBy: { createdAt: 'asc' } }, resultingPromotion: true }, take: 100,
  });
  res.json({ requests: rows.map((row) => mapBannerRequest(row as unknown as Record<string, any>)) });
}));

router.post('/banner-requests', requireVendor, validate(bannerRequestSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof bannerRequestSchema>).body;
  const data = bannerRequestPayload(body);
  await assertOwnedBannerAsset(data.desktopImageUrl, req.auth!.userId);
  await assertOwnedBannerAsset(data.mobileImageUrl, req.auth!.userId);
  if (data.campaignId) {
    const campaign = await prisma.productCampaign.findUnique({ where: { id: data.campaignId }, include: { items: { select: { productId: true, product: { select: { sellerId: true } } } } } });
    if (!campaign || !campaign.items.length || campaign.items.some((item) => item.product.sellerId !== req.vendor!.id)
      || body.product_ids.some((productId) => !campaign.items.some((item) => item.productId === productId))) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'The linked campaign must only target your products.');
    }
  }
  if (body.product_ids.length) {
    const count = await prisma.product.count({ where: { id: { in: body.product_ids }, sellerId: req.vendor!.id, publicationStatus: PublicationStatus.PUBLISHED } });
    if (count !== new Set(body.product_ids).size) throw new ApiError(400, 'VALIDATION_ERROR', 'Select only your published products.');
  }
  const row = await prisma.$transaction(async (tx) => {
    const created = await tx.vendorBannerRequest.create({ data: {
      ...data, sellerId: req.vendor!.id, createdById: req.auth!.userId, status: body.status === 'draft' ? 'DRAFT' : 'SUBMITTED',
    }, include: { events: true } });
    await tx.vendorBannerRequestEvent.create({ data: { requestId: created.id, actorId: req.auth!.userId, actorRole: 'VENDOR', action: body.status === 'draft' ? 'DRAFT_SAVED' : 'SUBMITTED', toStatus: body.status === 'draft' ? 'DRAFT' : 'SUBMITTED', snapshot: data as unknown as Prisma.InputJsonObject } });
    await tx.auditLog.create({ data: { actorId: req.auth!.userId, action: AuditAction.INSERT, entity: 'VendorBannerRequest', entityId: created.id } });
    return created;
  });
  res.status(201).json({ request: mapBannerRequest(row as unknown as Record<string, any>) });
}));

router.patch('/banner-requests/:id', requireVendor, validate(bannerRequestSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof bannerRequestSchema>).body;
  const id = req.params.id;
  const existing = await prisma.vendorBannerRequest.findFirst({ where: { id, sellerId: req.vendor!.id } });
  ownershipOr404(Boolean(existing));
  if (!['DRAFT', 'REJECTED', 'CHANGES_REQUESTED'].includes(existing!.status)) throw new ApiError(409, 'INVALID_STATE', 'Only draft or returned requests can be revised.');
  const data = bannerRequestPayload(body);
  await assertOwnedBannerAsset(data.desktopImageUrl, req.auth!.userId);
  await assertOwnedBannerAsset(data.mobileImageUrl, req.auth!.userId);
  if (data.campaignId) {
    const campaign = await prisma.productCampaign.findUnique({ where: { id: data.campaignId }, include: { items: { select: { productId: true, product: { select: { sellerId: true } } } } } });
    if (!campaign || !campaign.items.length || campaign.items.some((item) => item.product.sellerId !== req.vendor!.id)
      || body.product_ids.some((productId) => !campaign.items.some((item) => item.productId === productId))) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'The linked campaign must only target your products.');
    }
  }
  if (body.product_ids.length) {
    const count = await prisma.product.count({ where: { id: { in: body.product_ids }, sellerId: req.vendor!.id, publicationStatus: PublicationStatus.PUBLISHED } });
    if (count !== new Set(body.product_ids).size) throw new ApiError(400, 'VALIDATION_ERROR', 'Select only your published products.');
  }
  const row = await prisma.$transaction(async (tx) => {
    const updated = await tx.vendorBannerRequest.update({ where: { id }, data: { ...data, status: 'SUBMITTED', adminFeedback: null, reviewedAt: null, reviewedById: null }, include: { events: true } });
    await tx.vendorBannerRequestEvent.create({ data: { requestId: id, actorId: req.auth!.userId, actorRole: 'VENDOR', action: 'RESUBMITTED', fromStatus: existing!.status, toStatus: 'SUBMITTED', snapshot: data as unknown as Prisma.InputJsonObject } });
    return updated;
  });
  res.json({ request: mapBannerRequest(row as unknown as Record<string, any>) });
}));

router.get('/reviews', requireVendor, asyncHandler(async (req, res) => {
  const sellerId = req.vendor!.id;
  const [products, reviews] = await Promise.all([
    prisma.product.findMany({ where: { sellerId }, orderBy: { createdAt: 'desc' }, take: 500 }),
    prisma.review.findMany({
      where: {
        status: 'APPROVED',
        OR: [{ sellerId }, { product: { sellerId } }],
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: {
        id: true,
        targetType: true,
        productId: true,
        product: { select: { name: true } },
        rating: true,
        title: true,
        comment: true,
        createdAt: true,
      },
    }),
  ]);
  const names = new Map(products.map((row) => [row.id, row.name]));
  res.json({
    products: products.map((row) => mapProduct(row as unknown as Record<string, any>)),
    reviews: reviews.map((row) => ({
      id: row.id,
      source: row.targetType === 'SELLER' ? 'shop' : 'product',
      targetId: row.targetType === 'SELLER' ? sellerId : row.productId,
      targetName: row.targetType === 'SELLER' ? 'Your shop' : (row.product?.name ?? names.get(row.productId ?? '') ?? 'Your product'),
      rating: row.rating,
      title: row.title,
      comment: row.comment,
      createdAt: row.createdAt.toISOString(),
    })),
  });
}));

// ---------------------------------------------------------------------------
// Support (seller kind)
// ---------------------------------------------------------------------------

function mapTicket(row: Record<string, any>) {
  return {
    id: row.id,
    user_id: row.requesterId,
    created_by: row.requesterId,
    seller_id: row.sellerId,
    requester_name: row.requesterName,
    requester_email: row.requesterEmail,
    subject: row.subject,
    message: row.message,
    status: lower(row.status),
    admin_response: row.adminResponse,
    ticket_kind: lower(row.kind),
    created_at: iso(row.createdAt),
    updated_at: iso(row.updatedAt),
  };
}

router.get('/support/tickets', requireVendor, asyncHandler(async (req, res) => {
  const rows = await prisma.supportTicket.findMany({
    where: { kind: SupportTicketKind.SELLER, sellerId: req.vendor!.id },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  res.json({ tickets: rows.map((row) => mapTicket(row as unknown as Record<string, any>)) });
}));

const ticketSchema = z.object({
  body: z.object({
    subject: z.string().trim().min(3).max(180),
    message: z.string().trim().min(3).max(4000),
  }),
});

router.post('/support/tickets', requireVendor, validate(ticketSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof ticketSchema>).body;
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: req.auth!.userId },
    select: { email: true, fullName: true },
  });
  const row = await prisma.$transaction(async (tx) => {
    const created = await tx.supportTicket.create({
      data: {
        kind: SupportTicketKind.SELLER,
        requesterId: req.auth!.userId,
        sellerId: req.vendor!.id,
        requesterName: user.fullName ?? 'Vendor',
        requesterEmail: user.email,
        subject: body.subject,
        message: body.message,
      },
    });
    await tx.notificationOutbox.create({
      data: {
        channel: OutboxChannel.EMAIL,
        dedupeKey: `support-ticket:${created.id}:created`,
        recipientUserId: req.auth!.userId,
        recipientEmail: user.email,
        subject: `Vendor support request received: ${created.subject}`,
        payload: { event: 'support_ticket_created', ticket_id: created.id, ticket_kind: 'seller', ticket_subject: created.subject },
      },
    });
    return created;
  });
  res.status(201).json({ ticket: mapTicket(row as unknown as Record<string, any>), id: row.id });
}));

router.get('/support/tickets/:id/messages', requireVendor, asyncHandler(async (req, res) => {
  const ticket = await prisma.supportTicket.findFirst({
    where: { id: req.params.id, kind: SupportTicketKind.SELLER, sellerId: req.vendor!.id },
    select: { id: true },
  });
  ownershipOr404(Boolean(ticket));
  const rows = await prisma.supportMessage.findMany({
    where: { ticketId: ticket!.id },
    orderBy: { createdAt: 'asc' },
    take: 500,
  });
  res.json({
    messages: rows.map((row) => ({
      id: row.id,
      ticket_id: row.ticketId,
      sender_id: row.senderId,
      sender_role: lower(row.senderRole),
      message: row.message,
      created_at: row.createdAt.toISOString(),
    })),
  });
}));

const supportMessageSchema = z.object({ body: z.object({ message: z.string().trim().min(1).max(4000) }) });
router.post('/support/tickets/:id/messages', requireVendor, validate(supportMessageSchema), asyncHandler(async (req, res) => {
  const ticket = await prisma.supportTicket.findFirst({
    where: { id: req.params.id, kind: SupportTicketKind.SELLER, sellerId: req.vendor!.id },
    select: { id: true, status: true },
  });
  ownershipOr404(Boolean(ticket));
  if (ticket!.status === SupportTicketStatus.RESOLVED) {
    throw new ApiError(400, 'TICKET_CLOSED', 'This support ticket is closed.');
  }
  const body = (req.parsed as z.infer<typeof supportMessageSchema>).body;
  const row = await prisma.$transaction(async (tx) => {
    const created = await tx.supportMessage.create({
      data: { ticketId: ticket!.id, senderId: req.auth!.userId, senderRole: SenderRole.VENDOR, message: body.message },
    });
    await tx.supportTicket.update({ where: { id: ticket!.id }, data: { status: SupportTicketStatus.IN_PROGRESS, updatedAt: new Date() } });
    return created;
  });
  res.status(201).json({
    message: {
      id: row.id,
      ticket_id: row.ticketId,
      sender_id: row.senderId,
      sender_role: lower(row.senderRole),
      message: row.message,
      created_at: row.createdAt.toISOString(),
    },
  });
}));

// ---------------------------------------------------------------------------
// Shop settings, uploads and signed URLs
// ---------------------------------------------------------------------------

const shopSchema = z.object({
  body: z.object({
    shop_name: z.string().trim().min(2).max(160),
    slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
    description: z.string().trim().max(2000).default(''),
    phone: z.string().trim().regex(/^(?:03\d{9}|\+923\d{9})$/, 'Enter exactly 03001234567 or +923001234567.'),
    current_address: z.string().trim().max(2000).default(''),
    complete_address: z.string().trim().max(2000).default(''),
    shop_lat: z.number().min(-90).max(90).nullable().optional(),
    shop_lng: z.number().min(-180).max(180).nullable().optional(),
    shop_location_label: z.string().trim().max(160).default(''),
    show_shop_on_map: z.boolean().optional(),
    shop_is_open: z.boolean().optional(),
    shop_hours: z.record(z.string(), z.object({ enabled: z.boolean(), open: z.string().regex(/^\d{2}:\d{2}$/), close: z.string().regex(/^\d{2}:\d{2}$/) })).optional(),
    preparation_minutes: z.number().int().min(1).max(1440).optional(),
    minimum_order_value: z.number().min(0).max(1_000_000).optional(),
    shop_image_url: z.string().max(512).nullable().optional(),
    document_path: z.string().max(512).nullable().optional(),
    cnic_front_path: z.string().max(512).nullable().optional(),
    cnic_back_path: z.string().max(512).nullable().optional(),
    food_profile: z.object({ cuisine_types: z.array(z.string().trim().min(1).max(80)).max(30).optional(), cover_image_url: z.string().max(512).nullable().optional() }).optional(),
  }),
});

router.patch('/shop', requireVendor, validate(shopSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof shopSchema>).body;
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, select: { email: true } });
  const existing = await prisma.sellerProfile.findFirst({ where: { id: req.vendor!.id, userId: req.auth!.userId }, select: { id: true, slug: true, businessType: true, foodProfile: true } });
  ownershipOr404(Boolean(existing));
  if (body.slug && body.slug !== existing!.slug) {
    const duplicate = await prisma.sellerProfile.findUnique({ where: { slug: body.slug }, select: { id: true } });
    if (duplicate) throw new ApiError(409, 'SLUG_IN_USE', 'A shop with this URL slug already exists.');
  }
  const row = await prisma.sellerProfile.update({
    where: { id: existing!.id },
    data: {
      shopName: body.shop_name,
      ...(body.slug !== undefined ? { slug: body.slug } : {}),
      description: body.description,
      contactEmail: user.email,
      phone: body.phone,
      currentAddress: body.current_address,
      completeAddress: body.complete_address,
      ...(body.shop_lat !== undefined ? { shopLat: body.shop_lat } : {}),
      ...(body.shop_lng !== undefined ? { shopLng: body.shop_lng } : {}),
      shopLocationLabel: body.shop_location_label,
      ...(body.show_shop_on_map !== undefined ? { showShopOnMap: body.show_shop_on_map } : {}),
      ...(body.shop_is_open !== undefined ? { shopIsOpen: body.shop_is_open } : {}),
      ...(body.shop_hours !== undefined ? { shopHours: body.shop_hours as Prisma.InputJsonValue } : {}),
      ...(body.preparation_minutes !== undefined ? { preparationMinutes: body.preparation_minutes } : {}),
      ...(body.minimum_order_value !== undefined ? { minimumOrderValue: body.minimum_order_value } : {}),
      ...(body.shop_image_url !== undefined ? { shopImageUrl: body.shop_image_url } : {}),
      ...(body.food_profile !== undefined ? { foodProfile: { ...(existing!.foodProfile && typeof existing!.foodProfile === 'object' && !Array.isArray(existing!.foodProfile) ? existing!.foodProfile as Record<string, unknown> : {}), ...body.food_profile } as Prisma.InputJsonValue } : {}),
      ...(body.document_path !== undefined ? { documentPath: body.document_path } : {}),
      ...(body.cnic_front_path !== undefined ? { cnicFrontPath: body.cnic_front_path } : {}),
      ...(body.cnic_back_path !== undefined ? { cnicBackPath: body.cnic_back_path } : {}),
    },
  });
  await audit(req.auth!.userId, AuditAction.UPDATE, 'SellerProfile', row.id, { source: 'vendor_settings' });
  res.json({ profile: mapSeller(row as unknown as Record<string, any>) });
}));

const uploadSchema = z.object({
  body: z.object({
    bucket: z.enum(['shop-images', 'product-images', 'vendor-documents', 'complaint-evidence']),
    key: z.string().min(1).max(300),
    mime_type: z.string().min(1).max(80),
    base64: z.string().min(1),
  }),
});

router.post('/uploads', requireVendor, validate(uploadSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof uploadSchema>).body;
  assertOwnedPath(req.auth!.userId, body.key);
  const documents = body.bucket === 'vendor-documents';
  if (documents) {
    if (body.mime_type !== 'application/pdf' && !body.key.toLowerCase().endsWith('.pdf')) {
      throw new ApiError(400, 'INVALID_FILE_TYPE', 'Upload a PDF document.');
    }
  } else if (!imageMime.includes(body.mime_type)) {
    throw new ApiError(400, 'INVALID_FILE_TYPE', 'Choose a JPG, PNG, WebP or AVIF image.');
  }
  const uploaded = await saveBase64Upload(
    body.bucket,
    body.key,
    body.base64,
    body.mime_type,
    10 * 1024 * 1024,
    documents ? ['application/pdf'] : [],
  );
  await prisma.storageObject.upsert({
    where: { storageKey: body.key },
    create: {
      bucket: body.bucket,
      storageKey: body.key,
      publicUrl: uploaded.url,
      ownerUserId: req.auth!.userId,
      ownerType: 'VENDOR',
      checksum: uploadSignature(body.base64),
      mimeType: body.mime_type,
      sizeBytes: BigInt(Buffer.from(body.base64, 'base64').length),
      status: 'ACTIVE',
    },
    update: {
      publicUrl: uploaded.url,
      mimeType: body.mime_type,
      sizeBytes: BigInt(Buffer.from(body.base64, 'base64').length),
      status: 'ACTIVE',
    },
  });
  res.status(201).json({ url: uploaded.url, path: uploaded.key, bucket: uploaded.bucket });
}));

router.delete('/uploads', requireVendor, asyncHandler(async (req, res) => {
  const bucket = typeof req.query.bucket === 'string' ? req.query.bucket : '';
  const key = typeof req.query.key === 'string' ? req.query.key : '';
  assertOwnedPath(req.auth!.userId, key);
  uploadSchema.shape.body.shape.bucket.parse(bucket);
  await removeUpload(bucket, key);
  await prisma.storageObject.updateMany({ where: { storageKey: key, ownerUserId: req.auth!.userId }, data: { status: 'DELETED' } });
  res.json({ deleted: true });
}));

const signedUrlSchema = z.object({
  query: z.object({
    bucket: z.enum(['shop-images', 'product-images', 'vendor-documents', 'complaint-evidence']),
    path: z.string().min(1).max(300),
  }),
});

router.get('/file-url', requireVendor, validate(signedUrlSchema), asyncHandler(async (req, res) => {
  const { bucket, path } = (req.parsed as z.infer<typeof signedUrlSchema>).query;
  assertOwnedPath(req.auth!.userId, path);
  if (bucket === 'vendor-documents') {
    await audit(req.auth!.userId, AuditAction.VIEW_VENDOR_DOCUMENT, 'SellerProfile', req.vendor!.id, { bucket, path });
  }
  const token = jwt.sign({ bucket, path }, env.JWT_ACCESS_SECRET, { expiresIn: '10m', issuer: 'jtbazar-file' });
  res.json({ url: `/files/signed?bucket=${encodeURIComponent(bucket)}&path=${encodeURIComponent(path)}&token=${encodeURIComponent(token)}` });
}));

export default router;
