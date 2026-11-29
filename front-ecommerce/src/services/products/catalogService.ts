import { apiGet } from '../../lib/apiClient'
import type { Category } from '../../types/category'
import type { Product } from '../../types/product'
import type { PublicShop } from '../../types/shop'

export async function loadPublicCatalogMetadata(): Promise<{ categories: Category[]; shops: PublicShop[] }> {
  return apiGet<{ categories: Category[]; shops: PublicShop[] }>('/catalog/metadata', { auth: false })
}

export const catalogService = {
  loadMetadata: loadPublicCatalogMetadata,
}

export type PublicProductPageOptions = {
  page?: number
  pageSize?: number
  categoryId?: string | null
  categoryIds?: string[]
  sellerId?: string | null
  search?: string
  maxPrice?: number
  sort?: 'featured' | 'newest' | 'price-low' | 'price-high'
}

export type PublicProductPage = {
  products: Product[]
  count: number
  page: number
  pageSize: number
  hasMore: boolean
}

const publicPageCache = new Map<string, { expiresAt: number; value: PublicProductPage }>()
const publicPageInflight = new Map<string, Promise<PublicProductPage>>()

/** Short-lived request deduplication prevents duplicate page fetches during rapid navigation/remounts. */
export function loadCachedPublicProductsPage(options: PublicProductPageOptions = {}): Promise<PublicProductPage> {
  const key = JSON.stringify({
    page: options.page ?? 0, pageSize: options.pageSize ?? 12,
    categoryId: options.categoryId ?? null, categoryIds: [...(options.categoryIds ?? [])].sort(), sellerId: options.sellerId ?? null,
    search: options.search?.trim() ?? '', maxPrice: options.maxPrice ?? null,
    sort: options.sort ?? 'newest',
  })
  const cached = publicPageCache.get(key)
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.value)
  const pending = publicPageInflight.get(key)
  if (pending) return pending
  const request = loadPublicProductsPage(options).then((value) => {
    publicPageCache.set(key, { value, expiresAt: Date.now() + 15000 })
    if (publicPageCache.size > 80) {
      const oldest = publicPageCache.keys().next().value
      if (oldest) publicPageCache.delete(oldest)
    }
    return value
  }).finally(() => publicPageInflight.delete(key))
  publicPageInflight.set(key, request)
  return request
}

/** Fetch one bounded page of published products from the central backend. */
export async function loadPublicProductsPage(options: PublicProductPageOptions = {}): Promise<PublicProductPage> {
  const params = new URLSearchParams()
  params.set('page', String(Math.max(0, Math.floor(options.page ?? 0))))
  params.set('pageSize', String(Math.min(24, Math.max(1, Math.floor(options.pageSize ?? 12)))))
  if (options.categoryIds?.length) params.set('categoryIds', options.categoryIds.join(','))
  else if (options.categoryId) params.set('categoryId', options.categoryId)
  if (options.sellerId) params.set('sellerId', options.sellerId)
  if (options.search?.trim()) params.set('search', options.search.trim().slice(0, 80))
  if (Number.isFinite(options.maxPrice) && Number(options.maxPrice) > 0) params.set('maxPrice', String(options.maxPrice))
  if (options.sort) params.set('sort', options.sort)
  return apiGet<PublicProductPage>(`/catalog/products?${params.toString()}`, { auth: false })
}

/** Resolve one public product by its stable URL slug. */
export async function loadPublicProductBySlug(slug: string): Promise<Product | null> {
  const normalized = slug.trim().slice(0, 180)
  if (!normalized) return null
  try {
    const response = await apiGet<{ product: Product }>(`/catalog/products/slug/${encodeURIComponent(normalized)}`, { auth: false })
    return response.product
  } catch {
    return null
  }
}

/** Fetch explicitly selected public campaign products. */
export async function loadPublicProductsByIds(productIds: string[]): Promise<Product[]> {
  const ids = [...new Set(productIds.filter(Boolean))].slice(0, 60)
  if (!ids.length) return []
  const response = await apiGet<{ products: Product[] }>(`/catalog/products/by-ids?ids=${ids.map(encodeURIComponent).join(',')}`, { auth: false })
  return response.products
}
