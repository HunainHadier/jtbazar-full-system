import { apiDelete, apiGet, apiPatch, apiPost, apiPut, ApiRequestError } from '../lib/apiClient'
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

export async function markOrderReady(orderId: string, note?: string) {
  const response = await apiPost<{ pickup_status: string }>(`/vendor/orders/${encodeURIComponent(orderId)}/ready`, {
    note: note?.trim() || null,
  })
  if (!response.pickup_status) throw new Error('Order could not be marked ready for pickup.')
  return response.pickup_status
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

export async function saveVendorProductVariants(productId: string, variants: VendorVariantInput[]) {
  if (variants.length > 100) throw new Error('A product can have no more than 100 variants.')
  const seen = new Set<string>()
  for (const variant of variants) {
    const label = variant.option_label.trim()
    const value = variant.option_value.trim()
    const key = `${label.toLocaleLowerCase()}::${value.toLocaleLowerCase()}`
    if (!label || !value) throw new Error('Every variant needs an option name and value.')
    if (seen.has(key)) throw new Error('Duplicate variant option and value. Please make each variant unique.')
    seen.add(key)
    if (!Number.isInteger(variant.quantity) || variant.quantity < 0) throw new Error('Variant stock must be a whole number of zero or more.')
    if (variant.price_override !== null && (!Number.isFinite(variant.price_override) || variant.price_override < 0)) throw new Error('Enter a valid variant price.')
  }
  await apiPut(`/vendor/products/${encodeURIComponent(productId)}/variants`, {
    variants: variants.map((variant) => ({
      id: variant.id && !variant.id.startsWith('new-') ? variant.id : null,
      option_label: variant.option_label.trim(),
      option_value: variant.option_value.trim(),
      sku: variant.sku?.trim() || null,
      price_override: variant.price_override,
      attributes: variant.attributes ?? {},
      image_url: variant.image_url ?? null,
      quantity: variant.quantity,
    })),
  })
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

export async function listVendorCategories(): Promise<Array<{ id: string; name: string; parent_id: string | null; is_food_category: boolean }>> {
  const response = await apiGet<{ categories: Array<{ id: string; name: string; parent_id: string | null; is_food_category: boolean }> }>('/vendor/categories')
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
    url: image.url || publicFileUrl(image.storage_path) || '',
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

export async function setVendorFoodProductDetails(input: { productId: string; sellingUnit: string; unitPrice: number; quantityIncrement: number; minimumQuantity: number; isDailyItem: boolean; dailyStatus: 'available' | 'not_today' | 'coming_soon'; dailyAvailableQuantity: number }) {
  await apiPatch(`/vendor/products/${encodeURIComponent(input.productId)}/food-details`, {
    selling_unit: input.sellingUnit,
    unit_price: input.unitPrice,
    quantity_increment: input.quantityIncrement,
    minimum_quantity: input.minimumQuantity,
    is_daily_item: input.isDailyItem,
    daily_status: input.dailyStatus,
    daily_available_quantity: input.dailyAvailableQuantity,
  })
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
  shop_image_url?: string | null;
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
