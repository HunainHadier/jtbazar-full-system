import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/database', () => ({
  checkDatabase: vi.fn(),
  disconnectDatabase: vi.fn(),
  prisma: { product: { findMany: vi.fn() } },
}));

vi.mock('../src/modules/customer/catalog.service', () => ({
  getPublicProductBySlug: vi.fn(),
  getStoreSettings: vi.fn(),
  listActiveCampaigns: vi.fn(),
  listActiveHeroes: vi.fn(),
  listActivePromotions: vi.fn(),
  listPublicMetadata: vi.fn(),
  listPublicProducts: vi.fn(),
  listPublicProductsByIds: vi.fn(),
  listPublicShops: vi.fn(),
  subscribeNewsletter: vi.fn(),
}));

import { prisma } from '../src/config/database';
import * as catalogService from '../src/modules/customer/catalog.service';
import { createApp } from '../src/app';

const catalog = catalogService as unknown as Record<string, ReturnType<typeof vi.fn>>;
const db = prisma as unknown as { product: { findMany: ReturnType<typeof vi.fn> } };
const app = createApp();
const sellerId = '22222222-2222-4222-8222-222222222222';
const categoryId = '33333333-3333-4333-8333-333333333333';

beforeEach(() => {
  vi.clearAllMocks();
  catalog.listPublicMetadata.mockResolvedValue({ categories: [{ slug: 'home' }], shops: [{ slug: 'paperloom' }] });
  catalog.listPublicProducts.mockResolvedValue({ products: [], count: 0, page: 0, pageSize: 12, hasMore: false });
  catalog.listPublicProductsByIds.mockResolvedValue([]);
  catalog.getPublicProductBySlug.mockResolvedValue(null);
  catalog.listPublicShops.mockResolvedValue([]);
  catalog.listActiveHeroes.mockResolvedValue([]);
  catalog.listActivePromotions.mockResolvedValue([]);
  catalog.listActiveCampaigns.mockResolvedValue([]);
  catalog.getStoreSettings.mockResolvedValue({ storeName: 'JTBazar' });
  catalog.subscribeNewsletter.mockResolvedValue({ accepted: true });
  db.product.findMany.mockResolvedValue([{ categoryId }]);
});

describe('Catalog API contracts', () => {
  it('serves public metadata without authentication', async () => {
    const response = await request(app).get('/api/v1/catalog/metadata');
    expect(response.status).toBe(200);
    expect(response.body.categories[0].slug).toBe('home');
  });

  it('validates and forwards bounded product filters', async () => {
    const response = await request(app).get(
      `/api/v1/catalog/products?page=1&pageSize=13&categoryId=${categoryId}&sort=newest`,
    );
    expect(response.status).toBe(200);
    expect(catalog.listPublicProducts).toHaveBeenCalledWith(expect.objectContaining({
      page: 1,
      pageSize: 13,
      categoryId,
      sort: 'newest',
    }));

    const invalid = await request(app).get('/api/v1/catalog/products?pageSize=99');
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('resolves explicit IDs and rejects malformed slug lookups safely', async () => {
    const byIds = await request(app).get('/api/v1/catalog/products/by-ids?ids=one,two');
    expect(byIds.status).toBe(200);
    expect(catalog.listPublicProductsByIds).toHaveBeenCalledWith(['one', 'two']);

    const missing = await request(app).get('/api/v1/catalog/products/slug/does-not-exist');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
  });

  it('restricts shop categories to published, approved, non-paused products', async () => {
    const response = await request(app).get(`/api/v1/catalog/shops/${sellerId}/categories`);
    expect(response.status).toBe(200);
    expect(response.body.categoryIds).toEqual([categoryId]);
    expect(db.product.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        sellerId,
        publicationStatus: 'PUBLISHED',
        moderationStatus: 'APPROVED',
        vendorHidden: false,
      }),
    }));

    const invalid = await request(app).get('/api/v1/catalog/shops/not-a-uuid/categories');
    expect(invalid.status).toBe(400);
  });

  it('validates newsletter subscriptions', async () => {
    const invalid = await request(app).post('/api/v1/catalog/newsletter').send({ email: 'not-an-email' });
    expect(invalid.status).toBe(400);

    const accepted = await request(app).post('/api/v1/catalog/newsletter').send({
      email: 'buyer@example.com',
      source: 'footer',
    });
    expect(accepted.status).toBe(200);
    expect(catalog.subscribeNewsletter).toHaveBeenCalledWith('buyer@example.com', 'footer');
  });
});
