import { apiGet, apiPost } from '../../lib/apiClient'
import { requireUserId } from '../../lib/authSession'
import { publicFileUrl, uploadImage } from '../../lib/upload'
import { isValidPakistaniMobile, normalizePakistaniMobile } from '../../utils/contactValidation'
import type {
  MarketplaceCaseRecord,
  OrderItemRecord,
  OrderRecord,
  PlaceOrderInput,
  PlacedOrder,
} from '../../types/order'

export async function placeOrder(input: PlaceOrderInput): Promise<PlacedOrder> {
  if (!isValidPakistaniMobile(input.customerPhone)) throw new Error('Enter exactly 03001234567 or +923001234567.')
  const response = await apiPost<{
    orderId: string
    orderNumber: string
    subtotal: number
    deliveryFee: number
    total: number
    isNewOrder: boolean
  }>('/orders', {
    customer_name: input.customerName,
    customer_phone: normalizePakistaniMobile(input.customerPhone),
    customer_email: input.customerEmail,
    shipping_address: input.shippingAddress as object,
    items: input.items.map((item) => ({
      product_id: item.product_id,
      variant_id: item.variant_id ?? null,
      quantity: item.quantity,
    })),
    idempotency_key: input.idempotencyKey,
    customer_note: input.customerNote,
    delivery_lat: input.deliveryLat,
    delivery_lng: input.deliveryLng,
    delivery_location_name: input.deliveryLocationName,
    delivery_location_captured_at: input.deliveryLocationCapturedAt,
  })
  return {
    orderId: response.orderId,
    orderNumber: response.orderNumber,
    subtotal: Number(response.subtotal),
    deliveryFee: Number(response.deliveryFee),
    total: Number(response.total),
    isNewOrder: response.isNewOrder,
  }
}

export async function listMyOrders(): Promise<OrderRecord[]> {
  const response = await apiGet<{ orders: OrderRecord[] }>('/orders')
  return response.orders
}

export async function listMyDeliveryOtpEligibleOrderIds(orderIds: string[]): Promise<string[]> {
  if (!orderIds.length) return []
  const response = await apiPost<{ orderIds: string[] }>('/orders/delivery-otp-eligible', { orderIds })
  return [...new Set(response.orderIds.filter(Boolean))]
}

export async function cancelCustomerOrder(orderId: string): Promise<void> {
  await apiPost(`/orders/${encodeURIComponent(orderId)}/cancel`)
}

export async function getMyOrderByNumber(orderNumber: string): Promise<OrderRecord | null> {
  const response = await apiGet<{ order: OrderRecord | null }>(`/orders/by-number/${encodeURIComponent(orderNumber)}`)
  return response.order
}

export async function listOrderItems(orderId: string): Promise<OrderItemRecord[]> {
  const response = await apiGet<{ items: OrderItemRecord[] }>(`/orders/${encodeURIComponent(orderId)}/items`)
  return response.items
}

// Order history needs items for up to 100 orders: the backend resolves all
// product images server-side in the same request.
export async function listOrderItemsForOrderIds(orderIds: string[]): Promise<Record<string, OrderItemRecord[]>> {
  const uniqueIds = [...new Set(orderIds.filter(Boolean))]
  if (!uniqueIds.length) return {}
  const response = await apiGet<{ items: Record<string, OrderItemRecord[]> }>(
    `/orders/items?${new URLSearchParams({ orderIds: uniqueIds.join(',') }).toString()}`,
  )
  return response.items
}

export async function listMyCases(): Promise<MarketplaceCaseRecord[]> {
  const response = await apiGet<{ cases: MarketplaceCaseRecord[] }>('/orders/cases/mine')
  return response.cases.map((item) => ({
    ...item,
    evidence_url: item.evidence_path ? publicFileUrl(item.evidence_url ?? null) : null,
  }))
}

export async function uploadComplaintEvidence(orderId: string, file: File): Promise<string> {
  const userId = requireUserId()
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type)) {
    throw new Error('Choose a JPG, PNG, WebP or AVIF image.')
  }
  if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
    throw new Error('Evidence images must be between 1 byte and 10 MB.')
  }
  const extByType: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/avif': 'avif',
  }
  const path = `${userId}/${orderId}-${crypto.randomUUID()}.${extByType[file.type]}`
  await uploadImage({ bucket: 'complaint-evidence', key: path, file })
  return path
}

export async function createMarketplaceCase(input: {
  orderId: string
  orderItemId: string
  sellerId: string | null
  caseType: MarketplaceCaseRecord['case_type']
  reason: string
  evidencePath: string | null
}): Promise<MarketplaceCaseRecord> {
  if (!input.orderId || !input.orderItemId) {
    throw new Error('Select the exact product from your order before submitting a case.')
  }
  if (input.reason.trim().length < 3 || input.reason.trim().length > 2000) {
    throw new Error('Enter a reason between 3 and 2,000 characters.')
  }
  if (input.caseType !== 'refund' && !input.evidencePath) {
    throw new Error('A product evidence image is required for returns and complaints.')
  }
  const response = await apiPost<{ case: MarketplaceCaseRecord }>('/orders/cases', {
    order_id: input.orderId,
    order_item_id: input.orderItemId,
    seller_id: input.sellerId,
    case_type: input.caseType,
    reason: input.reason.trim(),
    evidence_path: input.evidencePath,
  })
  return response.case
}

export async function getEvidenceSignedUrl(path: string): Promise<string | null> {
  try {
    const query = new URLSearchParams({ path })
    const response = await apiGet<{ url: string }>(`/customer/evidence-url?${query.toString()}`)
    return publicFileUrl(response.url)
  } catch {
    return null
  }
}

export async function generateCustomerDeliveryOtp(orderId: string): Promise<void> {
  if (!orderId) throw new Error('Select a valid order before requesting the delivery code.')
  const response = await apiPost<{ accepted: boolean }>(`/orders/${encodeURIComponent(orderId)}/delivery-otp/request`)
  if (!response.accepted) throw new Error('The delivery code email could not be sent. Please try again.')
}
