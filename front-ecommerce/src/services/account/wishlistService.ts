import { apiDelete, apiGet, apiPost } from '../../lib/apiClient'

export interface WishlistEntry {
  productId: string
  variantId?: string
}

export async function listMyWishlistItems(): Promise<WishlistEntry[]> {
  const response = await apiGet<{ items: Array<{ productId: string; variantId: string | null }> }>('/customer/wishlist')
  return response.items.map((row) => ({
    productId: row.productId,
    ...(row.variantId ? { variantId: row.variantId } : {}),
  }))
}

export async function addWishlistProduct(productId: string, variantId?: string): Promise<void> {
  await apiPost('/customer/wishlist', { productId, variantId: variantId ?? null })
}

export async function removeWishlistProduct(productId: string, variantId?: string): Promise<void> {
  await apiDelete('/customer/wishlist', { body: { productId, variantId: variantId ?? null } })
}
