import {
  CampaignStatus,
  DailyStatus,
  HeroStatus,
  ModerationStatus,
  PromotionPosition,
  PromotionStatus,
  PublicationStatus,
  SellerStatus,
  StockVerificationStatus,
  TargetPlatform,
} from '@prisma/client';
import { prisma } from '../../config/database';
import { ApiError } from '../../middleware/errorHandler';
import { availableQuantity } from '../inventory/inventory.service';
import { foodScheduleAllowsOrdering } from './foodSchedule';

type JsonRecord = Record<string, unknown>;

function num(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function jsonRecords(value: unknown): JsonRecord[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (entry): entry is JsonRecord => entry !== null && typeof entry === 'object' && !Array.isArray(entry),
  );
}

function parseJson(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

function isoDate(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

export interface CategoryDto {
  id: string;
  parentId: string | null;
  slug: string;
  name: string;
  description: string;
  image?: string;
  eyebrow?: string;
  isActive: boolean;
  isComingSoon: boolean;
  isFoodCategory: boolean;
  sortOrder: number;
  seoTitle: string | null;
  seoDescription: string | null;
}

export interface PublicShopDto {
  id: string;
  shopName: string;
  slug: string;
  description: string;
  createdAt: string;
  productCount: number;
  shopImageUrl: string | null;
  shopLocationLabel: string | null;
  latitude: number | null;
  longitude: number | null;
  coverImageUrl: string | null;
  cuisineTypes: string[];
}

export interface ProductDto {
  id: string;
  slug: string;
  name: string;
  shortDescription: string;
  description: string;
  price: number;
  originalPrice?: number;
  discountPercent?: number;
  foodSellingUnit?: string | null;
  foodUnitPrice?: number | null;
  originalFoodUnitPrice?: number | null;
  foodQuantityIncrement?: number | null;
  foodMinimumQuantity?: number | null;
  foodProductType?: string | null;
  ingredients?: string[];
  foodMetadata?: Record<string, unknown>;
  isDailyItem?: boolean;
  dailyStatus?: string;
  dailyAvailableOn?: string | null;
  dailyAvailableQuantity?: number;
  currency: string;
  categoryId: string;
  images: string[];
  specifications: Array<{ label: string; value: string }>;
  variants: Array<{
    id: string;
    label: string;
    value: string;
    price?: number;
    originalPrice?: number;
    sku?: string;
    imageUrl?: string;
    availabilityStatus?: 'available' | 'out-of-stock' | 'unknown';
    stockQuantity?: number | null;
  }>;
  isPublished: boolean;
  availabilityStatus: 'available' | 'out-of-stock' | 'unavailable' | 'unknown';
  isFeatured?: boolean;
  trackInventory?: boolean;
  stockQuantity?: number | null;
  sellerId?: string | null;
  sellerName?: string;
  sellerSlug?: string;
  createdAt?: string;
  seoTitle?: string | null;
  seoDescription?: string | null;
}

export interface ProductPageDto {
  products: ProductDto[];
  count: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

function mapCategory(row: {
  id: string;
  parentId: string | null;
  slug: string;
  name: string;
  description: string | null;
  eyebrow: string | null;
  imageUrl: string | null;
  isActive: boolean;
  isComingSoon: boolean;
  isFoodCategory: boolean;
  sortOrder: number;
  seoTitle: string | null;
  seoDescription: string | null;
}): CategoryDto {
  return {
    id: row.id,
    parentId: row.parentId,
    slug: row.slug,
    name: row.name,
    description: row.description ?? '',
    eyebrow: row.eyebrow ?? undefined,
    image: row.imageUrl ?? undefined,
    isActive: row.isActive,
    isComingSoon: row.isComingSoon,
    isFoodCategory: row.isFoodCategory,
    sortOrder: row.sortOrder,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
  };
}

function mapShop(row: {
  id: string;
  shopName: string;
  slug: string;
  description: string;
  createdAt: Date;
  shopImageUrl: string | null;
  shopLocationLabel: string | null;
  shopLat: unknown;
  shopLng: unknown;
  foodProfile: unknown;
  _count?: { products: number };
}): PublicShopDto {
  return {
    id: row.id,
    shopName: row.shopName,
    slug: row.slug,
    description: row.description,
    createdAt: row.createdAt.toISOString(),
    productCount: row._count?.products ?? 0,
    shopImageUrl: row.shopImageUrl,
    shopLocationLabel: row.shopLocationLabel,
    latitude: row.shopLat === null ? null : num(row.shopLat),
    longitude: row.shopLng === null ? null : num(row.shopLng),
    coverImageUrl: row.foodProfile && typeof row.foodProfile === 'object' && !Array.isArray(row.foodProfile) && typeof (row.foodProfile as Record<string, unknown>).cover_image_url === 'string' ? String((row.foodProfile as Record<string, unknown>).cover_image_url) : null,
    cuisineTypes: row.foodProfile && typeof row.foodProfile === 'object' && !Array.isArray(row.foodProfile) && Array.isArray((row.foodProfile as Record<string, unknown>).cuisine_types) ? ((row.foodProfile as Record<string, unknown>).cuisine_types as unknown[]).filter((value): value is string => typeof value === 'string') : [],
  };
}

const publicProductWhere = {
  publicationStatus: PublicationStatus.PUBLISHED,
  moderationStatus: ModerationStatus.APPROVED,
  vendorHidden: false,
};

export async function listPublicMetadata(): Promise<{ categories: CategoryDto[]; shops: PublicShopDto[] }> {
  const [categories, shops] = await Promise.all([
    prisma.category.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
    prisma.sellerProfile.findMany({
      where: { status: SellerStatus.APPROVED },
      include: { _count: { select: { products: true } } },
      orderBy: { shopName: 'asc' },
    }),
  ]);
  return {
    categories: categories.map(mapCategory),
    shops: shops.map(mapShop),
  };
}

export interface ProductPageOptions {
  page?: number;
  pageSize?: number;
  categoryId?: string | null;
  categoryIds?: string[];
  sellerId?: string | null;
  search?: string;
  maxPrice?: number;
  sort?: 'featured' | 'newest' | 'price-low' | 'price-high';
}

async function mapProducts(rows: Array<{
  id: string;
  categoryId: string | null;
  sellerId: string | null;
  name: string;
  slug: string;
  shortDescription: string;
  description: string | null;
  price: unknown;
  discountPercent: unknown;
  foodSellingUnit: string | null;
  foodUnitPrice: unknown;
  foodQuantityIncrement: number | null;
  foodMinimumQuantity: number | null;
  foodProductType: string | null;
  foodMetadata: unknown;
  isDailyItem: boolean;
  dailyStatus: DailyStatus;
  dailyAvailableOn: Date | null;
  dailyAvailableQuantity: number;
  currency: string;
  specifications: unknown;
  publicationStatus: PublicationStatus;
  stockVerificationStatus: StockVerificationStatus;
  isFeatured: boolean;
  trackInventory: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
  createdAt: Date;
}>): Promise<ProductDto[]> {
  if (!rows.length) return [];
  const ids = rows.map((row) => row.id);
  const sellerIds = [...new Set(rows.map((row) => row.sellerId).filter((id): id is string => Boolean(id)))];

  const [media, variants, inventories, shops] = await Promise.all([
    prisma.productMedia.findMany({
      where: { productId: { in: ids }, kind: 'IMAGE' },
      orderBy: [{ sortOrder: 'asc' }],
    }),
    prisma.productVariant.findMany({
      where: { productId: { in: ids }, isActive: true },
      orderBy: [{ sortOrder: 'asc' }],
    }),
    prisma.inventory.findMany({ where: { productId: { in: ids } } }),
    sellerIds.length
      ? prisma.sellerProfile.findMany({
          where: { id: { in: sellerIds } },
          select: { id: true, shopName: true, slug: true, status: true },
        })
      : Promise.resolve([]),
  ]);

  const imagesByProduct = new Map<string, string[]>();
  for (const item of media) {
    const list = imagesByProduct.get(item.productId) ?? [];
    if (!placeholderUrl(item.url)) list.push(item.url);
    imagesByProduct.set(item.productId, list);
  }
  const variantsByProduct = new Map<string, typeof variants>();
  for (const item of variants) {
    variantsByProduct.set(item.productId, [...(variantsByProduct.get(item.productId) ?? []), item]);
  }
  const inventoryKey = (productId: string, variantId: string | null) => `${productId}|${variantId ?? ''}`;
  const inventoryByKey = new Map(
    inventories.map((item) => [inventoryKey(item.productId, item.variantId), availableQuantity(item)] as const),
  );
  const shopsById = new Map(shops.map((shop) => [shop.id, shop]));

  return rows.map((row) => {
    const discountPercent = num(row.discountPercent);
    const originalPrice = num(row.price);
    const originalFoodUnitPrice = row.foodUnitPrice === null ? null : num(row.foodUnitPrice);
    const metadata = parseJson(row.foodMetadata);
    const foodMetadata = metadata && typeof metadata === 'object' && !Array.isArray(metadata)
      ? metadata as Record<string, unknown>
      : {};
    const dailyUnavailable =
      (row.isDailyItem && (row.dailyStatus !== DailyStatus.AVAILABLE || row.dailyAvailableQuantity <= 0)) ||
      foodScheduleAllowsOrdering(foodMetadata) === false;
    const paused = row.stockVerificationStatus === StockVerificationStatus.PAUSED;
    const specificationRows = jsonRecords(parseJson(row.specifications));
    const ingredients = Array.isArray(foodMetadata.ingredients)
      ? foodMetadata.ingredients.filter((item): item is string => typeof item === 'string')
      : [];
    const specifications = specificationRows.flatMap((entry) => {
      const label = typeof entry.label === 'string' ? entry.label : entry.name;
      if (typeof label !== 'string' || typeof entry.value !== 'string') return [];
      return [{ label, value: entry.value }];
    });

    const mappedVariants = (variantsByProduct.get(row.id) ?? []).map((variant) => {
      const quantity = inventoryByKey.get(inventoryKey(row.id, variant.id));
      const available =
        !paused &&
        !dailyUnavailable &&
        (!row.trackInventory || quantity === undefined || quantity > 0);
      const originalVariantPrice = variant.priceOverride === null ? null : num(variant.priceOverride);
      return {
        id: variant.id,
        label: variant.optionLabel,
        value: variant.optionValue,
        ...(originalVariantPrice === null
          ? {}
          : {
              price: Number((originalVariantPrice * (1 - discountPercent / 100)).toFixed(2)),
              originalPrice: originalVariantPrice,
            }),
        ...(variant.sku ? { sku: variant.sku } : {}),
        ...(variant.imageUrl ? { imageUrl: variant.imageUrl } : {}),
        availabilityStatus: available ? ('available' as const) : ('out-of-stock' as const),
        stockQuantity: quantity ?? null,
      };
    });

    const productQuantity = inventoryByKey.get(inventoryKey(row.id, null));
    let status: ProductDto['availabilityStatus'];
    if (paused) status = 'unavailable';
    else if (dailyUnavailable) status = 'out-of-stock';
    else if (mappedVariants.length) {
      status = mappedVariants.some((variant) => variant.availabilityStatus === 'available')
        ? 'available'
        : 'out-of-stock';
    } else if (row.trackInventory && productQuantity !== undefined && productQuantity <= 0) {
      status = 'out-of-stock';
    } else {
      status = 'available';
    }

    const shop = row.sellerId ? shopsById.get(row.sellerId) : undefined;
    const pricedVariants = mappedVariants.filter((variant) => Number.isFinite(variant.price) && Number(variant.price) > 0);
    const variantMinimumPrice = pricedVariants.length
      ? Math.min(...pricedVariants.map((variant) => Number(variant.price)))
      : null;
    const originalVariantPrices = pricedVariants.map((variant) => Number(variant.originalPrice ?? variant.price));
    const variantMinimumOriginalPrice = originalVariantPrices.length ? Math.min(...originalVariantPrices) : null;

    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      shortDescription: row.shortDescription,
      description: row.description ?? '',
      price: variantMinimumPrice ?? (mappedVariants.length ? 0 : Number((originalPrice * (1 - discountPercent / 100)).toFixed(2))),
      originalPrice: variantMinimumOriginalPrice ?? (mappedVariants.length ? 0 : originalPrice),
      discountPercent,
      foodSellingUnit: row.foodSellingUnit,
      foodUnitPrice:
        originalFoodUnitPrice === null
          ? null
          : Number((originalFoodUnitPrice * (1 - discountPercent / 100)).toFixed(2)),
      originalFoodUnitPrice,
      foodQuantityIncrement: row.foodQuantityIncrement,
      foodMinimumQuantity: row.foodMinimumQuantity,
      foodProductType: row.foodProductType,
      ingredients,
      foodMetadata,
      isDailyItem: row.isDailyItem,
      dailyStatus: row.dailyStatus.toLowerCase(),
      dailyAvailableOn: isoDate(row.dailyAvailableOn),
      dailyAvailableQuantity: row.dailyAvailableQuantity,
      currency: row.currency,
      categoryId: row.categoryId ?? '',
      images: imagesByProduct.get(row.id) ?? [],
      specifications,
      variants: mappedVariants,
      isPublished: row.publicationStatus === PublicationStatus.PUBLISHED,
      availabilityStatus: status,
      isFeatured: row.isFeatured,
      trackInventory: row.trackInventory,
      stockQuantity: mappedVariants.length ? undefined : (productQuantity ?? null),
      sellerId: row.sellerId,
      sellerName: shop?.shopName,
      sellerSlug: shop?.slug,
      createdAt: row.createdAt.toISOString(),
      seoTitle: row.seoTitle,
      seoDescription: row.seoDescription,
    };
  });
}

function placeholderUrl(url: string): boolean {
  return /(?:placehold\.co|placehold\.it|via\.placeholder\.com)/i.test(url);
}

export async function listPublicProducts(options: ProductPageOptions = {}): Promise<ProductPageDto> {
  const pageSize = Math.min(24, Math.max(1, Math.floor(options.pageSize ?? 12)));
  const page = Math.max(0, Math.floor(options.page ?? 0));
  const term = options.search?.trim().replace(/[,%]/g, ' ').slice(0, 80);

  const where: Record<string, unknown> = { ...publicProductWhere };
  if (options.categoryIds?.length) where.categoryId = { in: options.categoryIds };
  else if (options.categoryId) where.categoryId = options.categoryId;
  if (options.sellerId) where.sellerId = options.sellerId;
  if (term) {
    where.OR = [
      { name: { contains: term } },
      { shortDescription: { contains: term } },
      { category: { name: { contains: term } } },
      { seller: { shopName: { contains: term } } },
      { seller: { shopLocationLabel: { contains: term } } },
    ];
  }
  if (Number.isFinite(options.maxPrice) && Number(options.maxPrice) > 0) {
    where.AND = [
      {
        OR: [
          { AND: [{ price: { lte: options.maxPrice } }, { foodUnitPrice: null }] },
          { foodUnitPrice: { lte: options.maxPrice } },
        ],
      },
    ];
  }

  const orderBy =
    options.sort === 'price-low'
      ? { price: 'asc' as const }
      : options.sort === 'price-high'
        ? { price: 'desc' as const }
        : options.sort === 'featured'
          ? [{ isFeatured: 'desc' as const }, { createdAt: 'desc' as const }]
          : { createdAt: 'desc' as const };

  const [rows, count] = await Promise.all([
    prisma.product.findMany({
      where,
      orderBy,
      skip: page * pageSize,
      take: pageSize,
    }),
    prisma.product.count({ where }),
  ]);

  const products = await mapProducts(rows);
  return {
    products,
    count,
    page,
    pageSize,
    hasMore: page * pageSize + products.length < count,
  };
}

export async function listPublicProductsByIds(idsInput: string[]): Promise<ProductDto[]> {
  const ids = [...new Set(idsInput.filter(Boolean))].slice(0, 60);
  if (!ids.length) return [];
  const rows = await prisma.product.findMany({
    where: { ...publicProductWhere, id: { in: ids } },
  });
  const products = await mapProducts(rows);
  const byId = new Map(products.map((product) => [product.id, product]));
  return ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
}

export async function getPublicProductBySlug(slug: string): Promise<ProductDto | null> {
  const normalized = slug.trim().slice(0, 180);
  if (!normalized) return null;
  const row = await prisma.product.findFirst({
    where: { ...publicProductWhere, slug: normalized },
  });
  if (!row) return null;
  const [product] = await mapProducts([row]);
  return product ?? null;
}

export async function listPublicShops(): Promise<PublicShopDto[]> {
  const shops = await prisma.sellerProfile.findMany({
    where: { status: SellerStatus.APPROVED },
    include: { _count: { select: { products: true } } },
    orderBy: { shopName: 'asc' },
  });
  return shops.map(mapShop);
}

export async function listActiveHeroes() {
  const now = new Date();
  const rows = await prisma.homepageHero.findMany({
    where: {
      status: HeroStatus.PUBLISHED,
      OR: [{ startDate: null }, { startDate: { lte: now } }],
      AND: [{ OR: [{ endDate: null }, { endDate: { gte: now } }] }],
    },
    orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }],
  });
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    subtitle: row.subtitle,
    ctaText: row.ctaText,
    ctaDestination: row.ctaDestination,
    imageUrl: row.imageUrl,
    mobileImageUrl: row.mobileImageUrl,
    imageAltText: row.imageAltText,
    status: row.status.toLowerCase(),
    displayOrder: row.displayOrder,
    startDate: isoDate(row.startDate),
    endDate: isoDate(row.endDate),
  }));
}

export async function listActivePromotions(
  position?: string,
  options: { sellerId?: string; platformWide?: boolean } = {},
) {
  const now = new Date();
  const positions = position ? ([position] as PromotionPosition[]) : undefined;
  const rows = await prisma.promotion.findMany({
    where: {
      status: PromotionStatus.APPROVED,
      ...(positions ? { displayPosition: { in: positions } } : {}),
      ...(options.sellerId ? { sellerId: options.sellerId } : {}),
      ...(options.platformWide === true ? { isPlatformWide: true } : {}),
      ...(options.platformWide === false ? { isPlatformWide: false } : {}),
      OR: [
        { targetPlatform: TargetPlatform.WEBSITE },
        { targetPlatform: TargetPlatform.BOTH },
      ],
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
        { OR: [
          { linkedCampaignId: null },
          { linkedCampaign: { status: CampaignStatus.ACTIVE, OR: [{ startsAt: null }, { startsAt: { lte: now } }], AND: [{ OR: [{ endsAt: null }, { endsAt: { gte: now } }] }] } },
        ] },
      ],
    },
    orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
  });
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    bannerImageUrl: row.bannerImageUrl,
    mobileBannerImageUrl: row.mobileBannerImageUrl,
    bannerImageUrls: (Array.isArray(parseJson(row.bannerImages)) ? parseJson(row.bannerImages) as unknown[] : []).map((entry) =>
      typeof entry === 'string' ? entry : entry && typeof entry === 'object' && 'url' in entry ? (entry as { url?: unknown }).url : null,
    ).filter((url): url is string => typeof url === 'string'),
    ctaText: row.ctaText,
    ctaDestination: row.ctaDestination,
    isPlatformWide: row.isPlatformWide,
    sellerId: row.sellerId,
    couponCode: row.couponCode,
    status: row.status.toLowerCase(),
    displayPosition: row.displayPosition?.toLowerCase() ?? null,
    priority: row.priority,
    discountPercent: row.discountPercent === null ? null : num(row.discountPercent),
    showOnLaunch: row.showOnLaunch,
    startsAt: isoDate(row.startsAt),
    endsAt: isoDate(row.endsAt),
    linkedCampaignId: row.linkedCampaignId,
    campaignType: row.campaignType.toLowerCase(),
    targetPlatform: row.targetPlatform.toLowerCase(),
  }));
}

export async function listActiveCampaigns() {
  const now = new Date();
  const rows = await prisma.productCampaign.findMany({
    where: {
      status: CampaignStatus.ACTIVE,
      OR: [{ startsAt: null }, { startsAt: { lte: now } }],
      AND: [{ OR: [{ endsAt: null }, { endsAt: { gte: now } }] }],
    },
    include: { items: { select: { productId: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    campaignType: row.campaignType.toLowerCase(),
    status: row.status.toLowerCase(),
    displayTitle: row.displayTitle,
    description: row.description,
    discountPercent: num(row.discountPercent),
    buyQuantity: row.buyQuantity,
    getQuantity: row.getQuantity,
    bundlePrice: row.bundlePrice === null ? null : num(row.bundlePrice),
    startsAt: isoDate(row.startsAt),
    endsAt: isoDate(row.endsAt),
    productIds: row.items.map((item) => item.productId),
  }));
}

export async function getStoreSettings() {
  const keys = [
    'store.name',
    'store.announcement',
    'store.support_email',
    'store.support_phone',
    'store.support_whatsapp',
    'store.currency',
    'store.delivery_fee',
    'store.free_delivery_enabled',
    'store.additional_delivery_fee',
    'store.cod_enabled',
    'store.return_window_days',
  ];
  const rows = await prisma.appSetting.findMany({ where: { key: { in: keys } } });
  const values = new Map(rows.map((row) => [row.key, row.value]));
  const text = (key: string, fallback: string) => {
    const value = values.get(key);
    return typeof value === 'string' ? value : fallback;
  };
  const bool = (key: string, fallback: boolean) => {
    const value = values.get(key);
    return typeof value === 'boolean' ? value : fallback;
  };
  const number = (key: string, fallback: number) => {
    const value = values.get(key);
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  };

  return {
    storeName: text('store.name', 'JTBazar'),
    announcement: text('store.announcement', ''),
    currency: text('store.currency', 'PKR'),
    supportEmail: text('store.support_email', ''),
    supportPhone: text('store.support_phone', ''),
    supportWhatsapp: text('store.support_whatsapp', ''),
    deliveryFee: number('store.delivery_fee', 250),
    freeDeliveryEnabled: bool('store.free_delivery_enabled', false),
    additionalDeliveryFee: number('store.additional_delivery_fee', 0),
    codEnabled: bool('store.cod_enabled', true),
    returnWindowDays: number('store.return_window_days', 7),
  };
}

export async function subscribeNewsletter(email: string, source = 'storefront') {
  const normalized = email.trim().toLowerCase();
  if (!normalized) throw new ApiError(400, 'VALIDATION_ERROR', 'Email is required.');
  await prisma.newsletterSubscriber.upsert({
    where: { email: normalized },
    create: { email: normalized, source: source.slice(0, 80) },
    update: { unsubscribedAt: null },
  });
  return { subscribed: true };
}
