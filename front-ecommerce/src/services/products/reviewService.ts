import { apiGet, apiPost } from '../../lib/apiClient'

export interface ProductReview {
  id: string
  product_id: string
  order_id: string
  buyer_id: string
  buyer_name?: string | null
  rating: number
  title: string | null
  comment: string | null
  created_at: string
}

export interface SellerReview {
  id: string
  seller_id: string
  order_id: string
  buyer_id: string
  buyer_name?: string | null
  rating: number
  comment: string | null
  created_at: string
}

interface BackendReview {
  id: string
  product_id: string | null
  seller_id: string | null
  order_id: string
  buyer_id: string
  buyer_name?: string | null
  rating: number
  title: string | null
  comment: string | null
  created_at: string
}

export async function submitProductReview(input: {
  productId: string
  orderId: string
  rating: number
  title?: string
  comment?: string
}): Promise<ProductReview> {
  const response = await apiPost<{ review: BackendReview }>('/orders/reviews', {
    product_id: input.productId,
    order_id: input.orderId,
    rating: input.rating,
    title: input.title?.trim() || null,
    comment: input.comment?.trim() || null,
  })
  return response.review as ProductReview
}

export async function submitSellerReview(input: {
  sellerId: string
  orderId: string
  rating: number
  comment?: string
}): Promise<SellerReview> {
  const response = await apiPost<{ review: BackendReview }>('/orders/reviews', {
    seller_id: input.sellerId,
    order_id: input.orderId,
    rating: input.rating,
    comment: input.comment?.trim() || null,
  })
  return response.review as SellerReview
}

export async function getProductReviews(productId: string): Promise<ProductReview[]> {
  const query = new URLSearchParams({ target: 'product', targetId: productId })
  const response = await apiGet<{ reviews: BackendReview[] }>(`/reviews?${query.toString()}`).catch(() => ({ reviews: [] }))
  return response.reviews.filter((review) => review.product_id) as ProductReview[]
}

export async function getSellerReviews(sellerId: string): Promise<SellerReview[]> {
  const query = new URLSearchParams({ target: 'seller', targetId: sellerId })
  const response = await apiGet<{ reviews: BackendReview[] }>(`/reviews?${query.toString()}`).catch(() => ({ reviews: [] }))
  return response.reviews.filter((review) => review.seller_id) as SellerReview[]
}

/** Returns a delivered order ID only when the signed-in customer bought the product or from the seller. */
export async function getReviewableOrderId(_userId: string, productId?: string, sellerId?: string): Promise<string | null> {
  const query = new URLSearchParams()
  if (productId) query.set('productId', productId)
  if (sellerId) query.set('sellerId', sellerId)
  const response = await apiGet<{ orderId: string | null }>(`/orders/reviews/reviewable?${query.toString()}`).catch(() => ({ orderId: null }))
  return response.orderId
}
