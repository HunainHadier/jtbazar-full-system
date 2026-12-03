import { apiDelete, apiGet, apiPatch, apiPost, ApiRequestError } from '../lib/apiClient'
import { applyVendorSession, completeGoogleCallback, startVendorGoogleRedirect, type GoogleBridgeResult } from '../lib/authService'
import { getSession } from '../lib/authSession'
import { fileToBase64, getVendorSignedFileUrl, publicFileUrl, removeVendorFile, uploadVendorFile } from '../lib/upload'

export type SellerProfile = Record<string, any>
export type VendorProduct = Record<string, any>
export type VendorInventory = Record<string, any>
export type VendorOrderItem = Record<string, any>
export type VendorCase = Record<string, any>

// The vendor order endpoint caps pages at 12 so pagination never skips order lines.
export const VENDOR_ORDERS_PAGE_SIZE = 12

type ApiErrorShape = { message: string; code?: string; status?: number }

function toApiError(cause: unknown): ApiErrorShape {
  if (cause instanceof ApiRequestError) return { message: cause.message, code: cause.code, status: cause.status }
  if (cause instanceof Error) return { message: cause.message }
  return { message: 'The request could not be completed. Please try again.' }
}

function errorMessage(cause: unknown, fallback: string): string {
  return cause instanceof Error ? cause.message : fallback
}

function currentUserId(): string {
  const id = getSession()?.user.id
  if (!id) throw new Error('Sign in before continuing.')
  return id
}

function safeName(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, '-')
}

async function compressVendorImage(file: File): Promise<File> {
  if (typeof createImageBitmap !== 'function') return file
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) { bitmap.close(); return file }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', 0.84))
    if (!blob || blob.size >= file.size) return file
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.webp', { type: 'image/webp', lastModified: Date.now() })
  } catch { return file }
}

export async function verifyVendorPassword(email: string, password: string): Promise<{ error: ApiErrorShape | null }> {
  try {
    await apiPost('/auth/password/verify', { email: email.trim().toLowerCase(), password }, { auth: false })
    return { error: null }
  } catch (cause) {
    return { error: toApiError(cause) }
  }
}

export async function sendVendorLoginOtp(email: string): Promise<{ error: ApiErrorShape | null }> {
  try {
    await apiPost('/auth/otp/send', { email: email.trim().toLowerCase(), purpose: 'login' }, { auth: false })
    return { error: null }
  } catch (cause) {
    return { error: toApiError(cause) }
  }
}

export async function verifyVendorLoginOtp(email: string, token: string): Promise<{ error: ApiErrorShape | null }> {
  try {
    const session = await apiPost<{
      accessToken: string
      refreshToken: string
      expiresInSeconds: number
      refreshExpiresInSeconds: number
      aal: 'aal1' | 'aal2'
      mfaVerified: boolean
    }>('/auth/otp/verify-email', {
      email: email.trim().toLowerCase(),
      token,
      purpose: 'login',
    }, { auth: false })
    await applyVendorSession(session)
    return { error: null }
  } catch (cause) {
    return { error: toApiError(cause) }
  }
}

export async function startVendorGoogleSignIn(email?: string): Promise<void> {
  const normalizedEmail = email?.trim().toLowerCase() ?? ''
  const expectedEmailKey = 'jtbazar_vendor_google_expected_email'

  if (normalizedEmail) {
    const { method } = await apiPost<{ method: 'none' | 'password' | 'google' | 'mixed' }>(
      '/auth/auth-method',
      { email: normalizedEmail },
      { auth: false },
    )
    if (method === 'none') {
      throw new Error('No JTBazar account uses this email. Create an account on the JTBazar website first.')
    }
    // Existing password accounts are linked by the backend after the verified
    // Google email matches; they are not blocked here.
    try { window.sessionStorage.setItem(expectedEmailKey, normalizedEmail) }
    catch { throw new Error('Secure Google sign-in requires browser session storage. Enable it and try again.') }
  } else {
    try { window.sessionStorage.removeItem(expectedEmailKey) }
    catch { /* Storage may be disabled; the provider flow still works. */ }
  }

  try {
    startVendorGoogleRedirect('/auth/callback')
  } catch (cause) {
    window.sessionStorage.removeItem(expectedEmailKey)
    throw cause
  }
}

export async function completeVendorGoogleSignIn(expectedEmail: string): Promise<GoogleBridgeResult> {
  const result = await completeGoogleCallback()
  const actualEmail = result.session.user.email.trim().toLowerCase()
  if (!actualEmail) {
    throw new Error('The Google sign-in response did not include a verified email. Please try again.')
  }
  if (expectedEmail && actualEmail !== expectedEmail.trim().toLowerCase()) {
    throw new Error('The Google account selected does not match the existing JTBazar email. Please try again.')
  }
  // A verified Google email may link to an existing password account; the
  // backend owns role/status checks and never raises assurance from Google.
  return result
}

export type VendorSuspensionStatus = {
  reason: string | null
  statusUnverified: boolean
}

export async function getVendorAccountSuspensionReason(): Promise<VendorSuspensionStatus> {
  try {
    const me = await apiGet<{ suspension_reason: string | null; suspension_unverified: boolean }>('/vendor/me')
    return {
      reason: me.suspension_reason,
      statusUnverified: me.suspension_unverified === true,
    }
  } catch {
    return { reason: null, statusUnverified: true }
  }
}

export type VendorNotification = {
  id: string
  kind: string | null
  title: string | null
  body: string | null
  created_at: string | null
  read_at: string | null
  link_url: string | null
}

export type VendorPromotion = Record<string, any>

export async function listVendorNotifications(_userId?: string): Promise<VendorNotification[]> {
  const response = await apiGet<{ notifications: VendorNotification[] }>('/customer/notifications?audience=vendor')
  return response.notifications.map((row) => ({
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    created_at: row.created_at,
    read_at: row.read_at,
    link_url: row.link_url ?? null,
  }))
}

export async function markVendorNotificationsRead(_userId?: string): Promise<void> {
  await apiPost('/customer/notifications/read-all?audience=vendor')
}

export async function listVendorPromotions(_sellerId?: string): Promise<VendorPromotion[]> {
  const response = await apiGet<{ promotions: VendorPromotion[] }>('/vendor/promotions')
  return response.promotions
}

export type VendorBannerRequest = Record<string, any>
export async function listVendorBannerRequests(): Promise<VendorBannerRequest[]> {
  const response = await apiGet<{ requests: VendorBannerRequest[] }>('/vendor/banner-requests')
  return response.requests
}
export async function createVendorBannerRequest(input: Record<string, unknown>): Promise<void> {
  await apiPost('/vendor/banner-requests', input)
}
export async function reviseVendorBannerRequest(id: string, input: Record<string, unknown>): Promise<void> {
  await apiPatch(`/vendor/banner-requests/${encodeURIComponent(id)}`, input)
}

export async function uploadVendorPromotionImage(file: File): Promise<{ path: string; url: string }> {
  if (file.size > 5 * 1024 * 1024) throw new Error('Promotion banners must be 5 MB or smaller.')
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type)) {
    throw new Error('Choose a JPG, PNG, WebP or AVIF banner image.')
  }
  const path = `${currentUserId()}/${crypto.randomUUID()}-${safeName(file.name)}`
  const uploaded = await uploadVendorFile({ bucket: 'shop-images', key: path, file })
  return { path: uploaded.path, url: publicFileUrl(uploaded.url) ?? uploaded.url }
}

export async function removeVendorPromotionImage(path: string): Promise<void> {
  if (!path) return
  await removeVendorFile('shop-images', path)
}

function vendorPromotionImagePath(publicUrl: string | null): string | null {
  if (!publicUrl) return null
  const marker = '/files/shop-images/'
  const index = publicUrl.indexOf(marker)
  if (index < 0) return null
  const rawPath = publicUrl.slice(index + marker.length).split('?')[0]
  try { return decodeURIComponent(rawPath) } catch { return rawPath }
}

export async function permanentlyDeleteVendorPromotion(input: {
  promotionId: string
  sellerId: string
}): Promise<boolean> {
  if (!input.promotionId || !input.sellerId) throw new Error('Promotion ownership could not be verified.')
  const existing = (await listVendorPromotions()).find(promotion => String(promotion.id) === input.promotionId)
  if (!existing) throw new Error('Promotion not found or you do not have permission to delete it.')
  await apiDelete(`/vendor/promotions/${encodeURIComponent(input.promotionId)}`)
  const imagePaths = [...new Set([
    existing.banner_image_url,
    ...(Array.isArray(existing.banner_image_urls) ? existing.banner_image_urls : []),
  ].map((url: string | null) => vendorPromotionImagePath(url)).filter((path): path is string => Boolean(path)))]
  for (const path of imagePaths) {
    try { await removeVendorFile('shop-images', path) } catch { /* Promotion deletion remains successful. */ }
  }
  return true
}

function promotionPayload(input: {
  title: string
  description: string
  couponCode: string
  discountPercent: number | null
  startDate: string | null
  endDate: string | null
  bannerImageUrl: string | null
  bannerImageUrls?: string[]
  ctaText?: string
  ctaDestination?: string
  displayPosition: 'shop_top' | 'shop_before_products' | 'shop_after_products'
}) {
  if (input.title.trim().length < 3) throw new Error('Enter a promotion title of at least 3 characters.')
  if (input.discountPercent != null && (!Number.isFinite(input.discountPercent) || input.discountPercent < 0 || input.discountPercent > 100)) {
    throw new Error('Discount must be between 0 and 100 percent.')
  }
  if (input.startDate && input.endDate && Date.parse(input.endDate) <= Date.parse(input.startDate)) {
    throw new Error('The promotion end date must be after the start date.')
  }
  return {
    title: input.title.trim(),
    description: input.description.trim(),
    coupon_code: input.couponCode.trim(),
    discount_percent: input.discountPercent,
    start_date: input.startDate,
    end_date: input.endDate,
    banner_image_url: input.bannerImageUrl,
    banner_image_urls: (input.bannerImageUrls ?? (input.bannerImageUrl ? [input.bannerImageUrl] : [])).slice(0, 2),
    cta_text: input.ctaText?.trim() ?? '',
    cta_destination: input.ctaDestination?.trim() ?? '',
    display_position: input.displayPosition,
  }
}

export async function createVendorPromotion(input: {
  sellerId: string
  title: string
  description: string
  couponCode: string
  discountPercent: number | null
  startDate: string | null
  endDate: string | null
  bannerImageUrl: string | null
  bannerImageUrls?: string[]
  ctaText?: string
  ctaDestination?: string
  displayPosition: 'shop_top' | 'shop_before_products' | 'shop_after_products'
}): Promise<void> {
  if (!input.sellerId) throw new Error('An approved seller profile is required before creating a promotion.')
  await apiPost('/vendor/promotions', promotionPayload(input))
}

export async function updateVendorPromotion(input: {
  promotionId: string
  sellerId: string
  title: string
  description: string
  couponCode: string
  discountPercent: number | null
  startDate: string | null
  endDate: string | null
  bannerImageUrl: string | null
  bannerImageUrls?: string[]
  ctaText?: string
  ctaDestination?: string
  displayPosition: 'shop_top' | 'shop_before_products' | 'shop_after_products'
}): Promise<void> {
  if (!input.promotionId || !input.sellerId) throw new Error('Promotion ownership could not be verified.')
  await apiPatch(`/vendor/promotions/${encodeURIComponent(input.promotionId)}`, promotionPayload(input))
}

export async function listVendorProducts(): Promise<VendorProduct[]> {
  const response = await apiGet<{ products: VendorProduct[] }>('/vendor/products')
  return response.products.map((product) => ({
    ...product,
    price: Number(product.vendor_base_price ?? product.price),
    food_unit_price: product.food_unit_price == null ? null : Number(product.food_unit_price),
  }))
}

export type VendorCsvRow = { row: number; name: string; sku: string; category?: string; description?: string; short_description?: string; price: number; weight_grams?: number; stock_quantity?: number; food_metadata_json?: string; variants_json?: string; provided_fields: Array<'category'|'description'|'short_description'|'weight_grams'|'stock_quantity'|'food_metadata_json'|'variants_json'> }
export async function importVendorProductsCsv(rows: VendorCsvRow[]): Promise<Array<{ row: number; ok: boolean; action?: string; message?: string }>> {
  const response = await apiPost<{ results: Array<{ row: number; ok: boolean; action?: string; message?: string }> }>('/vendor/products/csv-import', { rows })
  return response.results
}
export async function exportVendorProductsCsv(): Promise<Array<Record<string, unknown>>> {
  const response = await apiGet<{ products: Array<Record<string, unknown>> }>('/vendor/products/csv-export')
  return response.products
}

export type VendorReview = {
  id: string
  source: 'shop' | 'product'
  targetId: string
  targetName: string
  rating: number
  title: string | null
  comment: string | null
  createdAt: string | null
}

export async function listVendorReviews(_sellerId?: string): Promise<{ products: VendorProduct[]; reviews: VendorReview[] }> {
  const response = await apiGet<{ products: VendorProduct[]; reviews: VendorReview[] }>('/vendor/reviews')
  return { products: response.products, reviews: response.reviews }
}

export async function listVendorInventory(): Promise<VendorInventory[]> {
  const response = await apiGet<{ inventory: VendorInventory[] }>('/vendor/inventory?limit=1000')
  return response.inventory
}

export async function listVendorOrders(options: { page?: number; pageSize?: number; search?: string; status?: string } = {}): Promise<VendorOrderItem[]> {
  const pageSize = Math.max(1, Math.min(VENDOR_ORDERS_PAGE_SIZE, options.pageSize ?? VENDOR_ORDERS_PAGE_SIZE))
  const page = Math.max(0, options.page ?? 0)
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
    search: options.search?.trim() ?? '',
    status: options.status && options.status !== 'all' ? options.status : 'all',
  })
  const response = await apiGet<{ items: VendorOrderItem[] }>(`/vendor/orders?${params.toString()}`)
  return response.items
}

export type VendorSettlementItem = {
  id: string
  order_number: string | null
  product_name_snapshot: string
  quantity: number
  gross_amount: number
  commission_amount: number
  payout_amount: number
}

export type VendorSettlementBatch = {
  id: string
  amount: number
  currency: string
  method: string
  reference: string | null
  admin_note: string
  status: string
  paid_at: string
  items: VendorSettlementItem[]
}

export async function listVendorSettlements(page = 0, pageSize = 20): Promise<{ batches: VendorSettlementBatch[]; count: number; paid_total: number }> {
  const safePage = Math.max(0, Math.floor(page))
  const safePageSize = Math.max(1, Math.min(50, Math.floor(pageSize)))
  const response = await apiGet<{ batches: VendorSettlementBatch[]; count: number; paid_total: number }>(`/vendor/settlements?page=${safePage}&page_size=${safePageSize}`)
  return { ...response, batches: response.batches ?? [], count: Number(response.count ?? 0), paid_total: Number(response.paid_total ?? 0) }
}

export async function listVendorCases(): Promise<VendorCase[]> {
  const response = await apiGet<{ cases: VendorCase[] }>('/vendor/cases')
  return response.cases
}

export async function setProductVisibility(productId: string, hidden: boolean) {
  const response = await apiPost<{ product: VendorProduct }>(`/vendor/products/${encodeURIComponent(productId)}/visibility`, { hidden })
  return response.product
}

export async function setProductStock(productId: string, quantity: number, note: string, variantId: string | null = null) {
  if (!Number.isInteger(quantity) || quantity < 0) throw new Error('Stock must be a whole number of zero or more.')
  await apiPost('/vendor/inventory/set', {
    product_id: productId,
    variant_id: variantId,
    quantity,
    note: note.trim(),
  })
}

export async function setProductStockBulk(
  productId: string,
  changes: Array<{ variant_id: string | null; quantity: number }>,
  note: string,
): Promise<void> {
  if (!productId || !changes.length || changes.length > 100) throw new Error('Select between 1 and 100 stock records.')
  if (changes.some(change => !Number.isInteger(change.quantity) || change.quantity < 0)) {
    throw new Error('Stock quantities must be whole numbers of zero or more.')
  }
  if (note.trim().length < 2) throw new Error('Add a reason for this stock adjustment.')
  await apiPost('/vendor/inventory/bulk', {
    product_id: productId,
    changes: changes.map(change => ({ variant_id: change.variant_id, quantity: change.quantity })),
    note: note.trim(),
  })
}

/**
 * Compatibility path only. The backend delegates this legacy order-level route
 * to the guarded Suborder handover service; new callers should use
 * markVendorSuborderReady instead.
 */
export async function markOrderReady(orderId: string, note?: string) {
  const response = await apiPost<{ pickup_status: string }>(`/vendor/orders/${encodeURIComponent(orderId)}/ready`, {
    note: note?.trim() || null,
  })
  if (!response.pickup_status) throw new Error('Order could not be marked ready for pickup.')
  return response.pickup_status
}

/* ------------------------------------------------------------------ */
/* Suborder order management                                           */
/* ------------------------------------------------------------------ */

// The vendor Suborder endpoint caps pages at 50; keep a familiar page size.
export const VENDOR_SUBORDERS_PAGE_SIZE = 20

export type VendorSuborderWorkflow = 'food' | 'commerce'
export type VendorSuborderTransitionTarget = 'accepted' | 'processing' | 'ready_for_dispatch'

export type VendorSuborderItem = {
  id: string
  suborder_id: string
  product_id: string
  product_name_snapshot: string
  sku_snapshot: string | null
  quantity: number
  remaining_quantity: number
  cancelled_quantity: number
  unit_price: number
  gross_line_total: number
  discount_amount: number
  line_total: number
  vendor_fulfillment_status: string
  delivery_status: string | null
  pickup_status: string | null
  stock_unavailable_at: string | null
  stock_arranged_deadline_at: string | null
  stock_unavailable_note: string | null
  vendor_note: string | null
  workflow: VendorSuborderWorkflow
}

export type VendorSuborder = {
  id: string
  suborder_number: string
  owner_type: string
  owner_key: string
  seller_name_snapshot: string
  fulfillment_status: string
  acceptance_status: string
  accepted_at: string | null
  acceptance_note: string | null
  decline_reason: string | null
  workflow: VendorSuborderWorkflow
  item_subtotal: number
  discount_amount: number
  delivery_fee_allocated: number
  cod_expected_amount: number
  total: number
  item_count: number
  pickup_status: string | null
  order: {
    id: string
    order_number: string | null
    created_at: string | null
  }
  items: VendorSuborderItem[]
}

export type VendorSuborderListResponse = {
  suborders: VendorSuborder[]
  total: number
  page: number
  page_size: number
}

export type VendorSuborderTimelineEntry = {
  id: string
  action: string
  actor_role: string | null
  previous_status: string | null
  new_status: string | null
  reason: string | null
  created_at: string
}

export type VendorSuborderStockReport = {
  id: string
  order_item_id: string
  quantity: number
  reason: string
  status: string
  customer_decision: string | null
  decision_note: string | null
  decided_at: string | null
}

export type VendorSuborderDetailResponse = {
  suborder: VendorSuborder
  timeline: VendorSuborderTimelineEntry[]
  stock_reports: VendorSuborderStockReport[]
}

export type VendorSuborderActionResponse = {
  suborder_id: string
  status: string
  acceptance_status?: string | null
  decline_reason?: string | null
  pickup_status?: string | null
}

export type VendorSuborderStockReportResponse = {
  replayed: boolean
  report: {
    id: string
    status: string
    quantity: number
    reason: string
  }
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `vendor-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function suborderActionPayload(input: { note?: string; idempotencyKey?: string }) {
  const payload: { note?: string; idempotency_key: string } = {
    idempotency_key: input.idempotencyKey || createIdempotencyKey(),
  }
  const note = input.note?.trim()
  if (note) payload.note = note.slice(0, 1000)
  return payload
}

/** Ownership of each Suborder is verified by the backend on every call. */
export async function listVendorSuborders(options: {
  page?: number
  pageSize?: number
  search?: string
  status?: string
  workflow?: VendorSuborderWorkflow | 'all'
} = {}): Promise<VendorSuborderListResponse> {
  const pageSize = Math.max(1, Math.min(50, options.pageSize ?? VENDOR_SUBORDERS_PAGE_SIZE))
  const page = Math.max(0, Math.floor(options.page ?? 0))
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
    search: options.search?.trim() ?? '',
    status: options.status && options.status !== 'all' ? options.status : 'all',
    workflow: options.workflow ?? 'all',
  })
  return apiGet<VendorSuborderListResponse>(`/vendor/suborders?${params.toString()}`)
}

export async function getVendorSuborder(suborderId: string): Promise<VendorSuborderDetailResponse> {
  if (!suborderId) throw new Error('Suborder could not be identified.')
  return apiGet<VendorSuborderDetailResponse>(`/vendor/suborders/${encodeURIComponent(suborderId)}`)
}

export async function transitionVendorSuborder(
  suborderId: string,
  input: { target: VendorSuborderTransitionTarget; note?: string; idempotencyKey?: string },
): Promise<VendorSuborderActionResponse> {
  if (!suborderId) throw new Error('Suborder could not be identified.')
  return apiPost<VendorSuborderActionResponse>(
    `/vendor/suborders/${encodeURIComponent(suborderId)}/transition`,
    { ...suborderActionPayload(input), target: input.target, allowedVendorTargets: [input.target] },
  )
}

export async function acceptVendorSuborder(
  suborderId: string,
  input: { note?: string; idempotencyKey?: string } = {},
): Promise<VendorSuborderActionResponse> {
  if (!suborderId) throw new Error('Suborder could not be identified.')
  return apiPost<VendorSuborderActionResponse>(
    `/vendor/suborders/${encodeURIComponent(suborderId)}/accept`,
    suborderActionPayload(input),
  )
}

export async function declineVendorSuborder(
  suborderId: string,
  input: { reason: string; idempotencyKey?: string },
): Promise<VendorSuborderActionResponse> {
  if (!suborderId) throw new Error('Suborder could not be identified.')
  const reason = input.reason.trim()
  if (reason.length < 3) throw new Error('Add a decline reason of at least 3 characters.')
  return apiPost<VendorSuborderActionResponse>(
    `/vendor/suborders/${encodeURIComponent(suborderId)}/decline`,
    { reason: reason.slice(0, 1000), idempotency_key: input.idempotencyKey || createIdempotencyKey() },
  )
}

export async function startVendorSuborderProcessing(
  suborderId: string,
  input: { note?: string; idempotencyKey?: string } = {},
): Promise<VendorSuborderActionResponse> {
  if (!suborderId) throw new Error('Suborder could not be identified.')
  return apiPost<VendorSuborderActionResponse>(
    `/vendor/suborders/${encodeURIComponent(suborderId)}/processing`,
    suborderActionPayload(input),
  )
}

/** Preferred handover path; the backend also creates the vendor pickup record. */
export async function markVendorSuborderReady(
  suborderId: string,
  input: { note?: string; idempotencyKey?: string } = {},
): Promise<VendorSuborderActionResponse> {
  if (!suborderId) throw new Error('Suborder could not be identified.')
  return apiPost<VendorSuborderActionResponse>(
    `/vendor/suborders/${encodeURIComponent(suborderId)}/ready`,
    suborderActionPayload(input),
  )
}

export async function reportVendorSuborderStock(
  suborderId: string,
  input: { orderItemId: string; quantity?: number; reason: string; idempotencyKey?: string },
): Promise<VendorSuborderStockReportResponse> {
  if (!suborderId || !input.orderItemId) throw new Error('Select an item before reporting unavailable stock.')
  const reason = input.reason.trim()
  if (reason.length < 3) throw new Error('Add a reason of at least 3 characters before reporting unavailable stock.')
  const payload: { order_item_id: string; quantity?: number; reason: string; idempotency_key: string } = {
    order_item_id: input.orderItemId,
    reason: reason.slice(0, 500),
    idempotency_key: input.idempotencyKey || createIdempotencyKey(),
  }
  if (input.quantity != null) {
    if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 99) {
      throw new Error('Quantity must be a whole number between 1 and 99.')
    }
    payload.quantity = input.quantity
  }
  return apiPost<VendorSuborderStockReportResponse>(
    `/vendor/suborders/${encodeURIComponent(suborderId)}/stock-report`,
    payload,
  )
}

export async function markVendorNotificationRead(notificationId: string): Promise<void> {
  if (!notificationId) return
  await apiPost(`/customer/notifications/${encodeURIComponent(notificationId)}/read`)
}

export async function replyToCase(id: string, sellerResponse: string) {
  if (sellerResponse.trim().length < 3) throw new Error('Add a short response before sending.')
  await apiPost(`/vendor/cases/${encodeURIComponent(id)}/reply`, { seller_response: sellerResponse.trim() })
}

export async function getVendorCommissionPreview(categoryId: string | null) {
  const query = categoryId ? `?category_id=${encodeURIComponent(categoryId)}` : ''
  const { rate } = await apiGet<{ rate: number }>(`/vendor/commission-preview${query}`)
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) throw new Error('The commission rate could not be verified.')
  return rate
}

export async function createVendorProduct(input: {
  category_id: string | null
  name: string
  slug: string
  sku: string | null
  short_description: string
  description: string
  price: number
  supplier_cost: number | null
  fulfillment_expense: number
  minimum_profit: number
  track_inventory: boolean
  discount_percent: number
  weight_grams: number | null
  specifications: unknown
  dimensions: unknown
  seo_title: string | null
  seo_description: string | null
  initial_stock: number
}) {
  const response = await apiPost<{ product: VendorProduct }>('/vendor/products', input)
  if (!response.product?.id) throw new Error('The product was not created.')
  return String(response.product.id)
}

export interface VendorVariantInput {
  id?: string | null
  updated_at?: string | null
  option_label: string
  option_value: string
  sku?: string | null
  price_override: number | null
  attributes?: Record<string, unknown>
  image_url?: string | null
  quantity: number
}

export async function listVendorProductVariants(productId: string): Promise<VendorVariantInput[]> {
  const response = await apiGet<{ variants: VendorVariantInput[] }>(
    `/vendor/products/${encodeURIComponent(productId)}/variants`,
  )
  return response.variants.map((variant) => ({
    ...variant,
    attributes: (variant.attributes ?? {}) as Record<string, unknown>,
    image_url: variant.image_url ? publicFileUrl(variant.image_url) ?? variant.image_url : null,
  }))
}

function validateVariantInput(variant: VendorVariantInput) {
  const label = variant.option_label.trim()
  const value = variant.option_value.trim()
  if (!label || !value) throw new Error('Every variant needs an option name and value.')
  if (!Number.isInteger(variant.quantity) || variant.quantity < 0) throw new Error('Variant stock must be a whole number of zero or more.')
  if (variant.price_override === null || !Number.isFinite(variant.price_override) || variant.price_override <= 0) throw new Error('Enter a variant price greater than zero.')
  return {
    option_label: label,
    option_value: value,
    sku: variant.sku?.trim() || null,
    price_override: variant.price_override,
    attributes: variant.attributes ?? {},
    image_url: variant.image_url ?? null,
    quantity: variant.quantity,
  }
}

type SavedVariant = { id: string; updated_at: string | null }

async function createVendorVariant(productId: string, variant: VendorVariantInput): Promise<SavedVariant> {
  return apiPost<SavedVariant>(
    `/vendor/products/${encodeURIComponent(productId)}/variants`,
    validateVariantInput(variant),
  )
}

async function updateVendorVariant(productId: string, variant: VendorVariantInput): Promise<SavedVariant> {
  return apiPatch<SavedVariant>(
    `/vendor/products/variants/${encodeURIComponent(String(variant.id))}`,
    { ...validateVariantInput(variant), product_id: productId, expected_updated_at: variant.updated_at ?? null },
  )
}

export async function deactivateVendorVariant(productId: string, variantId: string, updatedAt?: string | null) {
  await apiPatch(`/vendor/products/variants/${encodeURIComponent(variantId)}/deactivate`, {
    product_id: productId,
    expected_updated_at: updatedAt ?? null,
  })
}

/** Saves only the variants the vendor actually edited; omitted variants are untouched. */
export async function saveVendorProductVariants(
  productId: string,
  variants: VendorVariantInput[],
  removedVariants: VendorVariantInput[] = [],
): Promise<VendorVariantInput[]> {
  if (variants.length > 100) throw new Error('A product can have no more than 100 variants.')
  const seen = new Set<string>()
  for (const variant of variants) {
    const key = `${variant.option_label.trim().toLocaleLowerCase()}::${variant.option_value.trim().toLocaleLowerCase()}`
    if (seen.has(key)) throw new Error('Duplicate variant option and value. Please make each variant unique.')
    seen.add(key)
    validateVariantInput(variant)
  }
  const saved: VendorVariantInput[] = []
  for (const variant of variants) {
    const isExisting = Boolean(variant.id && !variant.id.startsWith('new-'))
    const result = isExisting
      ? await updateVendorVariant(productId, variant)
      : await createVendorVariant(productId, variant)
    saved.push({ ...variant, id: result.id, updated_at: result.updated_at })
  }
  for (const variant of removedVariants) {
    if (!variant.id || variant.id.startsWith('new-')) continue
    await deactivateVendorVariant(productId, variant.id, variant.updated_at)
  }
  return saved
}

export async function updateVendorProduct(productId: string, input: {
  category_id: string | null; name: string; slug: string; sku: string | null;
  short_description: string; description: string; price: number;
  supplier_cost: number | null; fulfillment_expense: number; minimum_profit: number;
  discount_percent: number; weight_grams: number | null; specifications: unknown;
  dimensions: unknown; seo_title: string | null; seo_description: string | null;
  track_inventory: boolean;
}) {
  const response = await apiPatch<{ product: VendorProduct }>(`/vendor/products/${encodeURIComponent(productId)}`, input)
  if (!response.product) throw new Error('The product was not updated.')
  return response.product
}

export async function listVendorCategories(): Promise<Array<{ id: string; name: string; parent_id: string | null; parent_name: string | null; is_food_category: boolean; business_scope: 'FOOD' | 'ECOMMERCE' | 'BOTH' }>> {
  const response = await apiGet<{ categories: Array<{ id: string; name: string; parent_id: string | null; parent_name: string | null; is_food_category: boolean; business_scope: 'FOOD' | 'ECOMMERCE' | 'BOTH' }> }>('/vendor/categories')
  return response.categories
}

export async function uploadVendorProductImage(productId: string, file: File, altText: string) {
  if (file.size > 10 * 1024 * 1024) throw new Error('Product images must be 10 MB or smaller.')
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type)) throw new Error('Choose a JPG, PNG, WebP or AVIF product image.')
  const optimizedFile = await compressVendorImage(file)
  await apiPost(`/vendor/products/${encodeURIComponent(productId)}/images`, {
    file_name: optimizedFile.name,
    mime_type: optimizedFile.type,
    base64: await fileToBase64(optimizedFile),
    alt_text: altText.slice(0, 200),
  })
}

export async function getVendorCaseEvidenceUrl(path: string) {
  if (!path) return null
  try {
    const params = new URLSearchParams({ path })
    const { url } = await apiGet<{ url: string }>(`/vendor/case-evidence-url?${params.toString()}`)
    return publicFileUrl(url)
  } catch {
    return null
  }
}

export async function listVendorInventoryMovements() {
  const response = await apiGet<{ movements: Array<Record<string, any>> }>('/vendor/inventory/movements')
  return response.movements
}

export async function listVendorProductPrimaryImages(productIds: string[]): Promise<Record<string, string>> {
  if (!productIds.length) return {}
  const entries = await Promise.all(productIds.slice(0, 500).map(async (productId) => {
    const response = await apiGet<{ images: Array<{ url: string }> }>(
      `/vendor/products/${encodeURIComponent(productId)}/images`,
    )
    return [productId, response.images[0]?.url ? publicFileUrl(response.images[0].url) ?? response.images[0].url : ''] as const
  }))
  return Object.fromEntries(entries.filter(([, url]) => Boolean(url)))
}

export async function listVendorProductImages(productId: string) {
  const response = await apiGet<{ images: Array<Record<string, any>> }>(
    `/vendor/products/${encodeURIComponent(productId)}/images`,
  )
  return response.images.map((image) => ({
    ...image,
    url: publicFileUrl(image.url || image.storage_path) || '',
  })).filter((image) => image.url)
}

export async function uploadVendorVariantImage(productId: string, file: File) {
  if (file.size > 10 * 1024 * 1024) throw new Error('Variant images must be 10 MB or smaller.')
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type)) throw new Error('Choose a JPG, PNG, WebP or AVIF variant image.')
  const optimizedFile = await compressVendorImage(file)
  const path = `${currentUserId()}/${productId}-${crypto.randomUUID()}-${safeName(optimizedFile.name)}`
  const uploaded = await uploadVendorFile({ bucket: 'product-images', key: path, file: optimizedFile })
  return publicFileUrl(uploaded.url) ?? uploaded.url
}

export async function requestVendorProductDeletion(productId: string, reason: string) {
  if (reason.trim().length < 3) throw new Error('Please provide a reason for the deletion request.')
  await apiPost(`/vendor/products/${encodeURIComponent(productId)}/deletion-request`, { reason: reason.trim() })
}

export async function listVendorProductDeletionRequests(): Promise<Array<{ product_id: string; status: string }>> {
  const response = await apiGet<{ requests: Array<{ product_id: string; status: string }> }>('/vendor/deletion-requests')
  return response.requests
}

export async function adjustVendorInventory(inventoryId: string, quantity: number, note: string) {
  if (!Number.isInteger(quantity) || quantity < 0) throw new Error('Stock must be a whole number of zero or more.')
  await apiPost('/vendor/inventory/adjust', {
    inventory_id: inventoryId,
    quantity,
    note: note.trim(),
  })
}

export async function setVendorDailyAvailability(input: { productId: string; isDailyItem: boolean; availableQuantity: number; minimumQuantity?: number; minimumOrderValue?: number | null }) {
  if (!Number.isInteger(input.availableQuantity) || input.availableQuantity < 0) throw new Error('Daily availability must be a whole number of zero or more.')
  const response = await apiPatch<{ product: VendorProduct }>(
    `/vendor/products/${encodeURIComponent(input.productId)}/daily-availability`,
    {
      is_daily_item: input.isDailyItem,
      available_quantity: input.availableQuantity,
      minimum_quantity: input.minimumQuantity ?? 1,
      minimum_order_value: input.minimumOrderValue ?? null,
    },
  )
  return response.product
}

export async function setVendorFoodProductDetails(input: { productId: string; sellingUnit: string; unitPrice: number; quantityIncrement: number; minimumQuantity: number; isDailyItem: boolean; dailyStatus: 'available' | 'not_today' | 'coming_soon'; dailyAvailableQuantity: number; foodProductType?: string | null; ingredients?: string[]; allergens?: string[]; dietaryLabels?: string[]; vegetarianStatus?: 'unknown' | 'vegetarian' | 'non_vegetarian' | 'vegan'; spiceLevel?: string | null; preparationMinutes?: number | null; customizationGroups?: unknown[]; availabilitySchedule?: { timezone: string; weekly: Record<string, Array<{ start: string; end: string }>>; date_overrides: Array<{ date: string; status: 'available' | 'unavailable'; slots: Array<{ start: string; end: string }> }> } }) {
  const response = await apiPatch<{ product: VendorProduct }>(`/vendor/products/${encodeURIComponent(input.productId)}/food-details`, {
    selling_unit: input.sellingUnit,
    unit_price: input.unitPrice,
    quantity_increment: input.quantityIncrement,
    minimum_quantity: input.minimumQuantity,
    is_daily_item: input.isDailyItem,
    daily_status: input.dailyStatus,
    daily_available_quantity: input.dailyAvailableQuantity,
    food_product_type: input.foodProductType ?? null,
    ingredients: input.ingredients ?? [],
    allergens: input.allergens ?? [],
    dietary_labels: input.dietaryLabels ?? [],
    vegetarian_status: input.vegetarianStatus ?? 'unknown',
    spice_level: input.spiceLevel ?? null,
    preparation_minutes: input.preparationMinutes ?? null,
    customization_groups: input.customizationGroups ?? [],
    availability_schedule: input.availabilitySchedule,
  })
  if (!response.product) throw new Error('Food product details were not saved.')
  return response.product
}

export async function finalizeVendorProductSubmission(productId: string) {
  const response = await apiPost<{ product: VendorProduct }>(
    `/vendor/products/${encodeURIComponent(productId)}/finalize`,
  )
  if (!response.product) throw new Error('The product submission could not be finalized.')
  return response.product
}

export async function listVendorSupportTickets() {
  const response = await apiGet<{ tickets: Array<Record<string, any>> }>('/vendor/support/tickets')
  return response.tickets
}

export async function listVendorSupportMessages(ticketId: string) {
  const response = await apiGet<{ messages: Array<Record<string, any>> }>(
    `/vendor/support/tickets/${encodeURIComponent(ticketId)}/messages`,
  )
  return response.messages.map((message) => ({
    ...message,
    sender_role: message.sender_role === 'vendor' ? 'seller' : message.sender_role,
  }))
}

export async function createVendorSupportTicket(_sellerId: string, subject: string, message: string) {
  const response = await apiPost<{ id: string }>('/vendor/support/tickets', {
    subject: subject.trim(),
    message: message.trim(),
  })
  if (!response.id) throw new Error('Support ticket could not be confirmed.')
  return response.id
}

export async function sendVendorSupportMessage(ticketId: string, message: string) {
  const response = await apiPost<{ message: Record<string, any> }>(
    `/vendor/support/tickets/${encodeURIComponent(ticketId)}/messages`,
    { message: message.trim() },
  )
  if (!response.message) throw new Error('Your message could not be confirmed.')
  return {
    ...response.message,
    sender_role: response.message.sender_role === 'vendor' ? 'seller' : response.message.sender_role,
  }
}

export async function getVendorDocumentSignedUrls(profile: SellerProfile) {
  const entries = await Promise.all([
    ['cnicFront', profile.cnic_front_path],
    ['cnicBack', profile.cnic_back_path],
    ['verification', profile.document_path],
  ].map(async ([key, path]) => {
    if (!path || typeof path !== 'string') return [key, null] as const
    const url = await getVendorSignedFileUrl('vendor-documents', path)
    return [key, url] as const
  }))
  return Object.fromEntries(entries) as { cnicFront: string | null; cnicBack: string | null; verification: string | null }
}

export async function uploadVendorShopImage(file: File) {
  if (file.size > 5 * 1024 * 1024) throw new Error('Shop images must be 5 MB or smaller.')
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type)) throw new Error('Choose a JPG, PNG, WebP or AVIF shop image.')
  const path = `${currentUserId()}/${crypto.randomUUID()}-${safeName(file.name)}`
  const uploaded = await uploadVendorFile({ bucket: 'shop-images', key: path, file })
  return { path: uploaded.path, url: publicFileUrl(uploaded.url) ?? uploaded.url }
}

export async function uploadVendorDocument(file: File) {
  if (file.size > 10 * 1024 * 1024) throw new Error('Business information PDFs must be 10 MB or smaller.')
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) throw new Error('Upload a PDF document.')
  const path = `${currentUserId()}/${Date.now()}-${crypto.randomUUID()}.pdf`
  const uploaded = await uploadVendorFile({ bucket: 'vendor-documents', key: path, file })
  return uploaded.path
}

export async function removeVendorDocument(path: string) {
  if (!path) return
  await removeVendorFile('vendor-documents', path)
}

export async function uploadVendorCnicImage(file: File, side: 'cnic-front' | 'cnic-back') {
  if (file.size > 10 * 1024 * 1024) throw new Error('CNIC images must be 10 MB or smaller.')
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('CNIC images must be JPG, PNG or WebP.')
  const ext = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1]
  const path = `${currentUserId()}/${side}-${Date.now()}-${crypto.randomUUID()}.${ext}`
  const uploaded = await uploadVendorFile({ bucket: 'vendor-documents', key: path, file })
  return uploaded.path
}

export async function updateVendorShopProfile(input: {
  shop_name: string; slug?: string; description: string; phone: string;
  current_address: string; complete_address: string; shop_lat?: number | null;
  shop_lng?: number | null; shop_location_label?: string; show_shop_on_map?: boolean;
  preparation_minutes?: number;
  minimum_order_value?: number;
  shop_is_open?: boolean;
  shop_hours?: Record<string, { enabled: boolean; open: string; close: string }>;
  shop_image_url?: string | null;
  food_profile?: { cuisine_types?: string[]; cover_image_url?: string | null };
  document_path?: string | null; cnic_front_path?: string | null; cnic_back_path?: string | null;
}) {
  if (!getSession()?.user.email_confirmed_at) {
    throw new Error('Verify your JTBazar account email before updating seller details.')
  }
  const response = await apiPatch<{ profile: SellerProfile }>('/vendor/shop', input)
  return response.profile
}

export async function removeVendorShopImage(path: string) {
  if (!path) return
  await removeVendorFile('shop-images', path)
}

export async function getVendorDashboardData() {
  const [products, inventory, orders, cases] = await Promise.all([
    listVendorProducts(),
    listVendorInventory(),
    listVendorOrders({ pageSize: VENDOR_ORDERS_PAGE_SIZE }),
    listVendorCases(),
  ])
  return { products, inventory, orders, cases }
}

export { errorMessage }
