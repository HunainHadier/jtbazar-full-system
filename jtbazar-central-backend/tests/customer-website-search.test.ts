import { beforeEach, describe, expect, it, vi } from 'vitest';

const { productFindMany, productCount } = vi.hoisted(() => ({
  productFindMany: vi.fn(),
  productCount: vi.fn(),
}));

vi.mock('../src/config/database', () => ({
  prisma: {
    product: { findMany: productFindMany, count: productCount },
    productMedia: { findMany: vi.fn().mockResolvedValue([]) },
    productVariant: { findMany: vi.fn().mockResolvedValue([]) },
    inventory: { findMany: vi.fn().mockResolvedValue([]) },
    sellerProfile: { findMany: vi.fn().mockResolvedValue([]) },
  },
}));

import { listPublicProducts } from '../src/modules/customer/catalog.service';

describe('Customer Website product search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    productFindMany.mockResolvedValue([]);
    productCount.mockResolvedValue(0);
  });

  it('matches product, category, shop name, and shop location from the submitted search', async () => {
    await listPublicProducts({ search: 'Karachi electronics' });

    expect(productFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        OR: expect.arrayContaining([
          { name: { contains: 'Karachi electronics' } },
          { shortDescription: { contains: 'Karachi electronics' } },
          { category: { name: { contains: 'Karachi electronics' } } },
          { seller: { shopName: { contains: 'Karachi electronics' } } },
          { seller: { shopLocationLabel: { contains: 'Karachi electronics' } } },
        ]),
      }),
    }));
  });
});
