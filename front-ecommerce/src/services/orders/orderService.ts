import { apiGet, apiPost } from '../../lib/apiClient'
import { requireUserId } from '../../lib/authSession'
import { publicFileUrl, uploadImage } from '../../lib/upload'
import { isValidPakistaniMobile, normalizePakistaniMobile } from '../../utils/contactValidation'
import type {
  CancelOrderInput,
  CancelOrderResponse,
  CancellationRequestInput,
  CancellationRequestResponse,
  CheckoutBreakdown,
  MarketplaceCaseRecord,
  OrderItemRecord,
  OrderManagementDetail,
  OrderRecord,
  PlaceOrderInput,
  PlacedOrder,
  PlatformTakeoverDecisionInput,
  PlatformTakeoverDecisionResponse,
  ReplacementQuote,
  StockReportDecisionInput,
  StockReportDecisionResponse,
} from '../../types/order'

export async function placeOrder(input: PlaceOrderInput): Promise<PlacedOrder> {
  if (!isValidPakistaniMobile(input.customerPhone)) throw new Error('Enter exactly 03001234567 or +923001234567.')
  const response = await apiPost<{
    orderId: string
    orderNumber: string
    subtotal: number
    discountAmount: number
    deliveryFee: number
    total: number
    isNewOrder: boolean
    breakdown?: CheckoutBreakdown
  }>('/orders', {
    customer_name: input.customerName,
    customer_phone: normalizePakistaniMobile(input.customerPhone),
    customer_email: input.customerEmail,
    shipping_address: input.shippingAddress as object,
    ...(input.addressId ? { address_id: input.addressId } : {}),
    items: input.items.map((item) => ({
      product_id: item.product_id,
      variant_id: item.variant_id ?? null,
      quantity: item.quantity,
      ...(item.food_configuration ? { food_configuration: item.food_configuration } : {}),
    })),
    ...(input.expectedLines?.length
      ? {
          expected_lines: input.expectedLines.map((line) => ({
            product_id: line.product_id,
            variant_id: line.variant_id ?? null,
            quantity: line.quantity,
            ...(line.food_configuration ? { food_configuration: line.food_configuration } : {}),
            ...(line.unit_price != null ? { unit_price: line.unit_price } : {}),
          })),
        }
      : {}),
    idempotency_key: input.idempotencyKey,
    customer_note: input.customerNote,
    delivery_lat: input.deliveryLat,
    delivery_lng: input.deliveryLng,
    delivery_location_name: input.deliveryLocationName,
    delivery_location_captured_at: input.deliveryLocationCapturedAt,
    ...(input.deliveryQuoteToken ? { delivery_quote_token: input.deliveryQuoteToken } : {}),
    ...(input.couponCode ? { coupon_code: input.couponCode } : {}),
  })
  return {
    orderId: response.orderId,
    orderNumber: response.orderNumber,
    subtotal: Number(response.subtotal),
    discountAmount: Number(response.discountAmount ?? 0),
    deliveryFee: Number(response.deliveryFee),
    total: Number(response.total),
    isNewOrder: response.isNewOrder,
    breakdown: response.breakdown,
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
  return response.items.map((item) => ({
    ...item,
    product_image_url: publicFileUrl(item.product_image_url),
  }))
}

// Order history needs items for up to 100 orders: the backend resolves all
// product images server-side in the same request.
export async function listOrderItemsForOrderIds(orderIds: string[]): Promise<Record<string, OrderItemRecord[]>> {
  const uniqueIds = [...new Set(orderIds.filter(Boolean))]
  if (!uniqueIds.length) return {}
  const response = await apiGet<{ items: Record<string, OrderItemRecord[]> }>(
    `/orders/items?${new URLSearchParams({ orderIds: uniqueIds.join(',') }).toString()}`,
  )
  return Object.fromEntries(Object.entries(response.items).map(([orderId, items]) => [
    orderId,
    items.map((item) => ({
      ...item,
      product_image_url: publicFileUrl(item.product_image_url),
    })),
  ]))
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

function idempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export async function getOrderManagementDetail(orderId: string): Promise<OrderManagementDetail> {
  if (!orderId) throw new Error('Select a valid order before loading its details.')
  return apiGet<OrderManagementDetail>(`/orders/${encodeURIComponent(orderId)}/management`)
}

export async function cancelCustomerOrderItems(orderId: string, input: CancelOrderInput = {}): Promise<CancelOrderResponse> {
  if (!orderId) throw new Error('Select a valid order before cancelling.')
  return apiPost<CancelOrderResponse>(`/orders/${encodeURIComponent(orderId)}/cancel`, {
    ...(input.reason?.trim() ? { reason: input.reason.trim() } : {}),
    ...(input.items?.length ? { items: input.items } : {}),
    idempotency_key: input.idempotency_key ?? idempotencyKey(),
  })
}

export async function createOrderCancellationRequest(orderId: string, input: CancellationRequestInput): Promise<CancellationRequestResponse> {
  if (!orderId) throw new Error('Select a valid order before requesting a cancellation.')
  const reason = input.reason.trim()
  if (reason.length < 3) throw new Error('Enter a reason of at least 3 characters.')
  return apiPost<CancellationRequestResponse>(`/orders/${encodeURIComponent(orderId)}/cancellation-requests`, {
    reason,
    ...(input.items?.length ? { items: input.items.slice(0, 1) } : {}),
    idempotency_key: input.idempotency_key ?? idempotencyKey(),
  })
}

export async function getReplacementQuote(reportId: string, productId: string, variantId: string | null): Promise<ReplacementQuote> {
  if (!reportId || !productId) throw new Error('Choose a replacement product before requesting a price.')
  const query = new URLSearchParams({ product_id: productId, variant_id: variantId ?? '' })
  return apiGet<ReplacementQuote>(`/orders/stock-reports/${encodeURIComponent(reportId)}/replacement-quote?${query.toString()}`)
}

export async function submitStockReportDecision(reportId: string, input: StockReportDecisionInput): Promise<StockReportDecisionResponse> {
  if (!reportId) throw new Error('Select a valid stock report before responding.')
  return apiPost<StockReportDecisionResponse>(`/orders/stock-reports/${encodeURIComponent(reportId)}/decision`, {
    ...input,
    idempotency_key: input.idempotency_key ?? idempotencyKey(),
  })
}

export async function decidePlatformTakeover(takeoverId: string, input: PlatformTakeoverDecisionInput): Promise<PlatformTakeoverDecisionResponse> {
  if (!takeoverId) throw new Error('Select a valid platform takeover before responding.')
  return apiPost<PlatformTakeoverDecisionResponse>(`/orders/takeovers/${encodeURIComponent(takeoverId)}/decision`, {
    decision: input.decision,
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    idempotency_key: input.idempotency_key ?? idempotencyKey(),
  })
}
