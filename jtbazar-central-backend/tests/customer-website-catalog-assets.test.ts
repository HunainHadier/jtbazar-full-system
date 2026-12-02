import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));

vi.mock('@customer-api-client', () => ({
  API_BASE_URL: 'http://localhost:4000/api/v1',
  apiGet,
}));

import { loadPublicCatalogMetadata, loadPublicProductsPage } from '@customer-catalog-service';

describe('Customer Website catalog image URLs', () => {
  beforeEach(() => vi.clearAllMocks());

  it('resolves relative product, variant, category, and shop images against the backend file origin', async () => {
    apiGet.mockResolvedValueOnce({
      products: [{ id: 'p1', images: ['/files/product-images/p1.webp'], variants: [{ id: 'v1', imageUrl: '/files/product-images/v1.webp' }] }],
      count: 1, page: 0, pageSize: 12, hasMore: false,
    });
    apiGet.mockResolvedValueOnce({
      categories: [{ id: 'c1', image: '/files/public-media/c1.webp' }],
      shops: [{ id: 's1', shopImageUrl: '/files/shop-images/s1.webp' }],
    });

    const products = await loadPublicProductsPage({ search: 'bag' });
    const metadata = await loadPublicCatalogMetadata();

    expect(products.products[0].images).toEqual(['http://localhost:4000/files/product-images/p1.webp']);
    expect(products.products[0].variants[0].imageUrl).toBe('http://localhost:4000/files/product-images/v1.webp');
    expect(metadata.categories[0].image).toBe('http://localhost:4000/files/public-media/c1.webp');
    expect(metadata.shops[0].shopImageUrl).toBe('http://localhost:4000/files/shop-images/s1.webp');
    expect(apiGet).toHaveBeenNthCalledWith(1, expect.stringContaining('search=bag'), { auth: false });
  });
});
