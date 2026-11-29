import {
  ModerationStatus,
  PublicationStatus,
  StockVerificationStatus,
} from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/database';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import {
  getPublicProductBySlug,
  getStoreSettings,
  listActiveCampaigns,
  listActiveHeroes,
  listActivePromotions,
  listPublicMetadata,
  listPublicProducts,
  listPublicProductsByIds,
  listPublicShops,
  subscribeNewsletter,
} from '../modules/customer/catalog.service';

const router = Router();

const productPageQuery = z.object({
  query: z.object({
    page: z.coerce.number().int().min(0).max(10000).optional(),
    pageSize: z.coerce.number().int().min(1).max(24).optional(),
    categoryId: z.string().uuid().optional(),
    categoryIds: z.union([z.string(), z.array(z.string())]).optional(),
    sellerId: z.string().uuid().optional(),
    search: z.string().max(80).optional(),
    maxPrice: z.coerce.number().min(0).optional(),
    sort: z.enum(['featured', 'newest', 'price-low', 'price-high']).optional(),
  }),
});

const idsQuery = z.object({
  query: z.object({ ids: z.string().max(2000) }),
});

const promotionQuery = z.object({
  query: z.object({
    position: z.string().max(60).optional(),
    sellerId: z.string().uuid().optional(),
    platformWide: z.enum(['true', 'false']).optional(),
  }),
});

const newsletterSchema = z.object({
  body: z.object({
    email: z.email(),
    source: z.string().max(80).optional(),
  }),
});

router.get(
  '/metadata',
  asyncHandler(async (_req, res) => {
    res.json(await listPublicMetadata());
  }),
);

router.get(
  '/products',
  validate(productPageQuery),
  asyncHandler(async (req, res) => {
    const query = (req.parsed as z.infer<typeof productPageQuery>).query;
    const rawCategoryIds = query.categoryIds;
    const categoryIds = Array.isArray(rawCategoryIds)
      ? rawCategoryIds
      : rawCategoryIds
        ? rawCategoryIds.split(',').filter(Boolean)
        : undefined;
    res.json(
      await listPublicProducts({
        page: query.page,
        pageSize: query.pageSize,
        categoryId: query.categoryId,
        categoryIds,
        sellerId: query.sellerId,
        search: query.search,
        maxPrice: query.maxPrice,
        sort: query.sort,
      }),
    );
  }),
);

router.get(
  '/products/by-ids',
  validate(idsQuery),
  asyncHandler(async (req, res) => {
    const { ids } = (req.parsed as z.infer<typeof idsQuery>).query;
    res.json({ products: await listPublicProductsByIds(ids.split(',').filter(Boolean)) });
  }),
);

router.get(
  '/products/slug/:slug',
  asyncHandler(async (req, res) => {
    const product = await getPublicProductBySlug(req.params.slug);
    if (!product) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Product not found.' } });
      return;
    }
    res.json({ product });
  }),
);

router.get(
  '/shops',
  asyncHandler(async (_req, res) => {
    res.json({ shops: await listPublicShops() });
  }),
);

const sellerCategoriesParams = z.object({
  params: z.object({ sellerId: z.string().uuid() }),
});

router.get(
  '/shops/:sellerId/categories',
  validate(sellerCategoriesParams),
  asyncHandler(async (req, res) => {
    const { sellerId } = (req.parsed as z.infer<typeof sellerCategoriesParams>).params;
    const rows = await prisma.product.findMany({
      where: {
        sellerId,
        publicationStatus: PublicationStatus.PUBLISHED,
        moderationStatus: ModerationStatus.APPROVED,
        vendorHidden: false,
        stockVerificationStatus: { not: StockVerificationStatus.PAUSED },
        categoryId: { not: null },
      },
      select: { categoryId: true },
      distinct: ['categoryId'],
    });
    res.json({ categoryIds: rows.map((row) => row.categoryId).filter((id): id is string => Boolean(id)) });
  }),
);

router.get(
  '/heroes',
  asyncHandler(async (_req, res) => {
    res.json({ heroes: await listActiveHeroes() });
  }),
);

router.get(
  '/promotions',
  validate(promotionQuery),
  asyncHandler(async (req, res) => {
    const { position, sellerId, platformWide } = (req.parsed as z.infer<typeof promotionQuery>).query;
    res.json({
      promotions: await listActivePromotions(position, {
        sellerId,
        platformWide: platformWide === undefined ? undefined : platformWide === 'true',
      }),
    });
  }),
);

router.get(
  '/campaigns',
  asyncHandler(async (_req, res) => {
    res.json({ campaigns: await listActiveCampaigns() });
  }),
);

router.get(
  '/store-settings',
  asyncHandler(async (_req, res) => {
    res.json({ settings: await getStoreSettings() });
  }),
);

router.post(
  '/newsletter',
  validate(newsletterSchema),
  asyncHandler(async (req, res) => {
    const body = (req.parsed as z.infer<typeof newsletterSchema>).body;
    res.json(await subscribeNewsletter(body.email, body.source));
  }),
);

export default router;
