import {
  DailyStatus,
  ModerationStatus,
  PublicationStatus,
  StockVerificationStatus,
} from '@prisma/client';
import { createHash } from 'node:crypto';
import { prisma } from '../../config/database';
import { ApiError } from '../../middleware/errorHandler';
import { availableQuantity } from '../inventory/inventory.service';
import { foodScheduleAllowsOrdering } from './foodSchedule';

export interface CartLineInput {
  productId: string;
  variantId?: string | null;
  quantity: number;
  foodConfiguration?: { selections: Array<{ group_id: string; option_ids: string[] }>; special_instructions?: string };
}

export interface CartLineView {
  productId: string;
  variantId: string | null;
  quantity: number;
  productName: string;
  slug: string;
  sellerId: string | null;
  sellerName: string | null;
  imageUrl: string | null;
  sku: string | null;
  variantLabel: { label: string; value: string } | null;
  unitPrice: number;
  lineTotal: number;
  maxQuantity: number;
  availabilityStatus: 'available' | 'out-of-stock' | 'unavailable';
  foodConfiguration: { selections: Array<{ group_id: string; option_ids: string[] }>; special_instructions?: string };
}

export interface WishlistLineView {
  productId: string;
  variantId: string | null;
  productName: string;
  slug: string;
  sellerId: string | null;
  sellerName: string | null;
  imageUrl: string | null;
  sku: string | null;
  unitPrice: number;
  isPublished: boolean;
  availabilityStatus: 'available' | 'out-of-stock' | 'unavailable';
}

type Availability = {
  status: 'available' | 'out-of-stock' | 'unavailable';
  maxQuantity: number;
};

type ProductRow = {
  id: string;
  name: string;
  slug: string;
  sku: string | null;
  sellerId: string | null;
  seller: { id: string; shopName: string } | null;
  price: unknown;
  discountPercent: unknown;
  foodSellingUnit: string | null;
  foodUnitPrice: unknown;
  foodQuantityIncrement: number | null;
  foodMetadata: unknown;
  publicationStatus: PublicationStatus;
  moderationStatus: ModerationStatus;
  vendorHidden: boolean;
  trackInventory: boolean;
  stockVerificationStatus: StockVerificationStatus;
  isDailyItem: boolean;
  dailyStatus: DailyStatus;
  dailyAvailableQuantity: number;
  media: Array<{ url: string }>;
  variants: Array<{ id: string; sku: string | null }>;
};

type VariantRow = {
  id: string;
  productId: string;
  optionLabel: string;
  optionValue: string;
  sku: string | null;
  priceOverride: unknown;
  isActive: boolean;
};

type CatalogContext = {
  products: ProductRow[];
  variants: VariantRow[];
  inventories: Array<{ productId: string; variantId: string | null; quantity: number }>;
};

function money(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : 0;
}

export function normalizeFoodConfiguration(raw: unknown, metadataRaw: unknown) {
  const empty = { selections: [] as Array<{ group_id: string; option_ids: string[] }>, special_instructions: '' };
  const cfg = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const metadata = metadataRaw && typeof metadataRaw === 'object' && !Array.isArray(metadataRaw) ? metadataRaw as Record<string, unknown> : {};
  const groups = Array.isArray(metadata.customization_groups) ? metadata.customization_groups : [];
  const input = Array.isArray(cfg.selections) ? cfg.selections : [];
  const selections: Array<{ group_id: string; option_ids: string[] }> = [];
  const seenGroups = new Set<string>();
  let extra = 0;
  for (const entry of input) {
    if (!entry || typeof entry !== 'object') throw new ApiError(400, 'INVALID_FOOD_OPTIONS', 'A food option selection is invalid.');
    const selection = entry as Record<string, unknown>;
    const groupId = String(selection.group_id ?? '');
    if (seenGroups.has(groupId)) throw new ApiError(400, 'INVALID_FOOD_OPTIONS', 'Each food option group can only be selected once.');
    seenGroups.add(groupId);
    const group = groups.find((row: any) => row && row.id === groupId && row.enabled !== false) as any;
    if (!group) throw new ApiError(400, 'INVALID_FOOD_OPTIONS', 'A selected food option is no longer available.');
    const ids = Array.isArray(selection.option_ids) ? [...new Set(selection.option_ids.map(String))] : [];
    const options = Array.isArray(group.options) ? group.options : [];
    const chosen = ids.map(id => options.find((option: any) => option && option.id === id && option.enabled !== false));
    const min = Math.max(0, Number(group.min_selections ?? (group.required ? 1 : 0)) || 0);
    const max = Math.max(1, Number(group.max_selections ?? 1) || 1);
    if (chosen.some(option => !option) || ids.length < min || ids.length > max || (group.selection_type !== 'multiple' && ids.length > 1)) {
      throw new ApiError(400, 'INVALID_FOOD_OPTIONS', `Choose valid options for ${String(group.name ?? 'this group')}.`);
    }
    for (const option of chosen as any[]) extra += Math.max(0, money(option.price));
    if (ids.length) selections.push({ group_id: groupId, option_ids: ids });
  }
  for (const group of groups as any[]) {
    if (!group || group.enabled === false) continue;
    const selected = selections.find(row => row.group_id === group.id);
    if ((group.required || Number(group.min_selections ?? 0) > 0) && !selected) throw new ApiError(400, 'FOOD_OPTIONS_REQUIRED', `Choose an option for ${String(group.name ?? 'this item')}.`);
  }
  const instructions = typeof cfg.special_instructions === 'string' ? cfg.special_instructions.trim().slice(0, 500) : '';
  return { configuration: { selections, ...(instructions ? { special_instructions: instructions } : {}) }, extra };
}

function variantKey(variantId?: string | null): string {
  return variantId ?? '';
}

function inventoryKey(productId: string, variantId?: string | null): string {
  return `${productId}|${variantKey(variantId)}`;
}

function isPublic(product: ProductRow): boolean {
  return (
    product.publicationStatus === PublicationStatus.PUBLISHED &&
    product.moderationStatus === ModerationStatus.APPROVED &&
    !product.vendorHidden
  );
}

function dailyUnavailable(product: ProductRow): boolean {
  return (
    (product.isDailyItem && (product.dailyStatus !== DailyStatus.AVAILABLE || product.dailyAvailableQuantity <= 0)) ||
    foodScheduleAllowsOrdering(product.foodMetadata) === false
  );
}

function rawStock(
  product: ProductRow,
  variantId: string | null,
  inventories: Map<string, number>,
): number {
  if (!product.trackInventory) return 99;
  return inventories.get(inventoryKey(product.id, variantId)) ?? 0;
}

function stockFor(
  product: ProductRow,
  variantId: string | null,
  inventories: Map<string, number>,
): number {
  const stock = rawStock(product, variantId, inventories);
  return Math.max(0, Math.min(99, Math.floor(product.isDailyItem ? Math.min(product.dailyAvailableQuantity, stock) : stock)));
}

function availabilityFor(
  product: ProductRow,
  variantId: string | null,
  activeVariantIds: Map<string, Set<string>>,
  inventories: Map<string, number>,
): Availability {
  if (!isPublic(product) || product.stockVerificationStatus === StockVerificationStatus.PAUSED) {
    return { status: 'unavailable', maxQuantity: 0 };
  }
  if (dailyUnavailable(product)) {
    return { status: 'out-of-stock', maxQuantity: 0 };
  }

  const variants = activeVariantIds.get(product.id);
  if (!variantId && variants?.size) {
    const best = Math.max(0, ...[...variants].map((id) => stockFor(product, id, inventories)));
    return { status: best > 0 ? 'available' : 'out-of-stock', maxQuantity: best };
  }

  const maxQuantity = stockFor(product, variantId, inventories);
  return { status: maxQuantity > 0 ? 'available' : 'out-of-stock', maxQuantity };
}

function unitPriceFor(product: ProductRow, variant: VariantRow | undefined): number {
  const discountPercent = money(product.discountPercent);
  let baseUnit =
    variant?.priceOverride !== null && variant?.priceOverride !== undefined
      ? money(variant.priceOverride)
      : money(product.price);

  if (
    variant?.priceOverride === null &&
    product.foodSellingUnit &&
    product.foodUnitPrice !== null &&
    product.foodUnitPrice !== undefined
  ) {
    const divisor = product.foodSellingUnit === 'kg' || product.foodSellingUnit === 'l' ? 1000 : 1;
    baseUnit = money((money(product.foodUnitPrice) * (product.foodQuantityIncrement ?? 1)) / divisor);
  }

  return money(baseUnit * (1 - discountPercent / 100));
}

async function loadCatalogContext(productIds: string[], variantIds: string[]): Promise<CatalogContext> {
  const [products, variants, inventories] = await Promise.all([
    prisma.product.findMany({
      where: { id: { in: productIds } },
      select: {
        id: true,
        name: true,
        slug: true,
        sku: true,
        sellerId: true,
        seller: { select: { id: true, shopName: true } },
        price: true,
        discountPercent: true,
        foodSellingUnit: true,
        foodUnitPrice: true,
        foodQuantityIncrement: true,
        foodMetadata: true,
        publicationStatus: true,
        moderationStatus: true,
        vendorHidden: true,
        trackInventory: true,
        stockVerificationStatus: true,
        isDailyItem: true,
        dailyStatus: true,
        dailyAvailableQuantity: true,
        media: {
          where: { kind: 'IMAGE' },
          orderBy: [{ sortOrder: 'asc' }],
          take: 1,
          select: { url: true },
        },
        variants: {
          where: { isActive: true },
          select: { id: true, sku: true },
        },
      },
    }),
    variantIds.length
      ? prisma.productVariant.findMany({
          where: { id: { in: variantIds } },
          select: {
            id: true,
            productId: true,
            optionLabel: true,
            optionValue: true,
            sku: true,
            priceOverride: true,
            isActive: true,
          },
        })
      : Promise.resolve([] as VariantRow[]),
    productIds.length
      ? prisma.inventory.findMany({
          where: {
            OR: [
              { productId: { in: productIds }, variantId: null },
              { productId: { in: productIds }, variantId: { in: variantIds } },
            ],
          },
          select: { productId: true, variantId: true, quantity: true },
        })
      : Promise.resolve([] as CatalogContext['inventories']),
  ]);

  return {
    products: products as ProductRow[],
    variants: variants as VariantRow[],
    inventories: inventories as CatalogContext['inventories'],
  };
}

function indexes(context: CatalogContext) {
  const products = new Map(context.products.map((row) => [row.id, row]));
  const variants = new Map(context.variants.map((row) => [row.id, row]));
  const inventories = new Map(
    context.inventories.map((row) => [inventoryKey(row.productId, row.variantId), availableQuantity(row)]),
  );
  const activeVariantIds = new Map<string, Set<string>>();
  for (const product of context.products) {
    activeVariantIds.set(product.id, new Set(product.variants.map((variant) => variant.id)));
  }
  return { products, variants, inventories, activeVariantIds };
}

function translateWriteError(error: unknown): never {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? (error as { code?: unknown }).code
      : null;
  if (code === 'P2003') {
    throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'One or more products are no longer available.');
  }
  if (code === 'P2002') {
    throw new ApiError(409, 'DUPLICATE_VALUE', 'This item is already saved.');
  }
  throw error;
}

function mapCartRow(
  row: { productId: string; variantId: string | null; quantity: number; foodConfiguration?: unknown },
  context: CatalogContext,
): CartLineView {
  const { products, variants, inventories, activeVariantIds } = indexes(context);
  const product = products.get(row.productId);
  const variant = row.variantId ? variants.get(row.variantId) : undefined;

  if (!product) {
    return {
      productId: row.productId,
      variantId: row.variantId,
      quantity: row.quantity,
      productName: 'Unavailable product',
      slug: '',
      sellerId: null,
      sellerName: null,
      imageUrl: null,
      sku: null,
      variantLabel: null,
      foodConfiguration: { selections: [] },
      unitPrice: 0,
      lineTotal: 0,
      maxQuantity: 0,
      availabilityStatus: 'unavailable',
    };
  }

  const availability = availabilityFor(product, row.variantId, activeVariantIds, inventories);
  let config: ReturnType<typeof normalizeFoodConfiguration>;
  let configInvalid = false;
  try { config = normalizeFoodConfiguration(row.foodConfiguration, product.foodMetadata) }
  catch { configInvalid = true; config = { configuration: row.foodConfiguration && typeof row.foodConfiguration === 'object' && !Array.isArray(row.foodConfiguration) ? row.foodConfiguration as ReturnType<typeof normalizeFoodConfiguration>['configuration'] : { selections: [] }, extra: 0 } }
  const unitPrice = money(unitPriceFor(product, variant) + config.extra);

  return {
    productId: row.productId,
    variantId: row.variantId,
    quantity: row.quantity,
    foodConfiguration: config.configuration,
    productName: product.name,
    slug: product.slug,
    sellerId: product.sellerId,
    sellerName: product.seller?.shopName ?? null,
    imageUrl: product.media[0]?.url ?? null,
    sku: variant?.sku ?? product.sku,
    variantLabel: variant
      ? { label: variant.optionLabel, value: variant.optionValue }
      : null,
    unitPrice,
    lineTotal: money(unitPrice * row.quantity),
    maxQuantity: availability.maxQuantity,
    availabilityStatus: configInvalid ? 'unavailable' : availability.status,
  };
}

export async function listCustomerCart(userId: string): Promise<{ items: CartLineView[] }> {
  const rows = await prisma.cartItem.findMany({
    where: { userId },
    select: { productId: true, variantId: true, quantity: true, foodConfiguration: true },
    orderBy: [{ createdAt: 'asc' }],
  });
  if (!rows.length) return { items: [] };

  const context = await loadCatalogContext(
    rows.map((row) => row.productId),
    rows.map((row) => row.variantId).filter((id): id is string => Boolean(id)),
  );
  return { items: rows.map((row) => mapCartRow(row, context)) };
}

export async function replaceCustomerCart(
  userId: string,
  input: CartLineInput[],
): Promise<{ items: CartLineView[] }> {
  if (input.length > 50) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'A cart can contain at most 50 items.');
  }

  const productIds = [...new Set(input.map((item) => item.productId))];
  const variantIds = [
    ...new Set(input.map((item) => item.variantId).filter((id): id is string => Boolean(id))),
  ];
  const context = await loadCatalogContext(productIds, variantIds);
  const { products, variants, inventories, activeVariantIds } = indexes(context);
  const merged = new Map<string, CartLineInput>();

  for (const item of input) {
    const product = products.get(item.productId);
    if (!product || !isPublic(product)) {
      throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'One or more products are no longer available.');
    }

    let variant: VariantRow | undefined;
    if (item.variantId) {
      variant = variants.get(item.variantId);
      if (!variant || variant.productId !== product.id || !variant.isActive) {
        throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'A selected product option is no longer available.');
      }
    } else if ((activeVariantIds.get(product.id)?.size ?? 0) > 0) {
      throw new ApiError(400, 'PRODUCT_VARIANT_REQUIRED', 'Choose a product option before adding this item.');
    }

    const availability = availabilityFor(product, item.variantId ?? null, activeVariantIds, inventories);
    if (item.quantity > availability.maxQuantity) {
      throw new ApiError(409, 'INSUFFICIENT_STOCK', 'The requested quantity is not available.');
    }

    const normalized = normalizeFoodConfiguration(item.foodConfiguration, product.foodMetadata);
    const key = `${item.productId}|${variantKey(item.variantId)}|${JSON.stringify(normalized.configuration)}`;
    const current = merged.get(key);
    merged.set(key, {
      productId: item.productId,
      variantId: item.variantId ?? null,
      foodConfiguration: normalized.configuration,
      quantity: Math.min(
        availability.maxQuantity,
        (current?.quantity ?? 0) + item.quantity,
      ),
    });
  }

  const lines = [...merged.values()];
  try {
    await prisma.$transaction(async (tx) => {
      await tx.cartItem.deleteMany({ where: { userId } });
      if (lines.length) {
        await tx.cartItem.createMany({
          data: lines.map((line) => ({
            userId,
            productId: line.productId,
            variantId: line.variantId ?? null,
            variantKey: variantKey(line.variantId),
            foodConfiguration: line.foodConfiguration as any,
            configurationKey: createHash('sha256').update(JSON.stringify(line.foodConfiguration ?? { selections: [] })).digest('hex'),
            quantity: line.quantity,
          })),
        });
      }
    });
  } catch (error) {
    translateWriteError(error);
  }

  return listCustomerCart(userId);
}

export async function deleteCustomerCartItems(
  userId: string,
  items: Array<{ productId: string; variantId?: string | null }>,
): Promise<void> {
  if (!items.length) return;
  await prisma.cartItem.deleteMany({
    where: {
      OR: items.map((item) => ({
        userId,
        productId: item.productId,
        variantKey: variantKey(item.variantId),
      })),
    },
  });
}

function mapWishlistRow(
  row: { productId: string; variantId: string | null },
  context: CatalogContext,
): WishlistLineView {
  const { products, variants, inventories, activeVariantIds } = indexes(context);
  const product = products.get(row.productId);
  const variant = row.variantId ? variants.get(row.variantId) : undefined;

  if (!product) {
    return {
      productId: row.productId,
      variantId: row.variantId,
      productName: 'Unavailable product',
      slug: '',
      sellerId: null,
      sellerName: null,
      imageUrl: null,
      sku: null,
      unitPrice: 0,
      isPublished: false,
      availabilityStatus: 'unavailable',
    };
  }

  const availability = availabilityFor(product, row.variantId, activeVariantIds, inventories);
  return {
    productId: row.productId,
    variantId: row.variantId,
    productName: product.name,
    slug: product.slug,
    sellerId: product.sellerId,
    sellerName: product.seller?.shopName ?? null,
    imageUrl: product.media[0]?.url ?? null,
    sku: variant?.sku ?? product.sku,
    unitPrice: unitPriceFor(product, variant),
    isPublished: isPublic(product),
    availabilityStatus: isPublic(product)
      ? availability.status
      : 'unavailable',
  };
}

export async function listCustomerWishlist(
  userId: string,
): Promise<{ items: WishlistLineView[] }> {
  const rows = await prisma.wishlistItem.findMany({
    where: { userId },
    select: { productId: true, variantId: true },
    orderBy: [{ addedAt: 'desc' }],
  });
  if (!rows.length) return { items: [] };

  const context = await loadCatalogContext(
    rows.map((row) => row.productId),
    rows.map((row) => row.variantId).filter((id): id is string => Boolean(id)),
  );
  return { items: rows.map((row) => mapWishlistRow(row, context)) };
}

async function validateWishlistTarget(
  productId: string,
  variantId: string | null,
): Promise<void> {
  const context = await loadCatalogContext([productId], variantId ? [variantId] : []);
  const { products, variants } = indexes(context);
  const product = products.get(productId);
  if (!product || !isPublic(product)) {
    throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'This product is no longer available to save.');
  }
  if (variantId) {
    const variant = variants.get(variantId);
    if (!variant || variant.productId !== productId || !variant.isActive) {
      throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'This product option is no longer available to save.');
    }
  }
}

export async function addCustomerWishlistItem(
  userId: string,
  productId: string,
  variantId: string | null,
): Promise<{ added: true }> {
  await validateWishlistTarget(productId, variantId);
  try {
    await prisma.wishlistItem.upsert({
      where: {
        userId_productId_variantKey: {
          userId,
          productId,
          variantKey: variantKey(variantId),
        },
      },
      create: {
        userId,
        productId,
        variantId: variantId ?? null,
        variantKey: variantKey(variantId),
      },
      update: {},
    });
  } catch (error) {
    translateWriteError(error);
  }
  return { added: true };
}

export async function removeCustomerWishlistItem(
  userId: string,
  productId: string,
  variantId?: string | null,
): Promise<void> {
  await prisma.wishlistItem.deleteMany({
    where: {
      userId,
      productId,
      ...(variantId === undefined ? {} : { variantKey: variantKey(variantId) }),
    },
  });
}
