import {
  acceptAdminSuborderRest,
  cancelAdminOrderItemRest,
  closeAdminStockReportRest,
  collectAdminCodRest,
  consolidateAdminOrderRest,
  createAdminPlatformTakeoverRest,
  declineAdminSuborderRest,
  getAdminClient,
  getAdminOrderManagementRest,
  getAdminTakeoverQuoteRest,
  listAdminStockReportsRest,
  recordAdminCustomerConfirmationRest,
  reviewAdminCancellationRequestRest,
  setAdminOrderItemStockRest,
  transitionAdminOrderRest,
  transitionAdminSuborderRest,
  type CancellationReviewInput,
  type ConsolidateOrderInput,
  type CodCollectionInput,
  type CustomerConfirmationInput,
  type OrderItemCancelInput,
  type OrderItemStockInput,
  type OrderManagementInput,
  type PlatformTakeoverInput,
  type PlatformTakeoverQuoteInput,
  type SuborderAcceptanceInput,
  type SuborderManagementInput,
} from '../../lib/adminClient'
import { API_ORIGIN, ApiRequestError, apiDelete, apiGet, apiPatch, apiPost } from '../../lib/apiClient'
import { compressImageForUpload } from '../../utils/compressImage'
import { isMissingRpcError, reconciledRpcsEnabled } from '../../utils/reconciledRpcs'
import type { Database, Json } from '../../types/database'

export type AdminSummary = Database['public']['Functions']['admin_dashboard_summary']['Returns'][number]
export type AdminProduct = Database['public']['Tables']['products']['Row'] & { category: { name: string } | null; inventory: number; image_url: string | null; seller_name: string | null }
export type AdminCategory = Database['public']['Tables']['categories']['Row']
export type AdminOrder = Database['public']['Tables']['orders']['Row']
export type AdminOrderVendor = { id: string; shop_name: string }
export type AdminOrderItem = Database['public']['Tables']['order_items']['Row']
export type AdminInventory = Database['public']['Tables']['product_inventory']['Row'] & { product_name: string; variant_name: string | null }
export type AdminCustomer = Database['public']['Functions']['admin_customer_summary']['Returns'][number]
export type AdminAccountSuspension = Database['public']['Functions']['admin_account_suspensions']['Returns'][number]
export type AdminVariant = Database['public']['Tables']['product_variants']['Row']
export type AdminSeller = Database['public']['Tables']['seller_profiles']['Row'] & { commission_enabled: boolean }
export type AdminProductDeletionRequest = { id: string; product_id: string; product_name: string; product_image_url: string | null; seller_id: string; shop_name: string; reason: string; status: 'pending' | 'approved' | 'rejected'; admin_note: string | null; created_at: string }
export type AdminCase = Database['public']['Tables']['marketplace_cases']['Row']
export type AdminCaseDetail = AdminCase & {
  order: Pick<Database['public']['Tables']['orders']['Row'], 'id' | 'order_number' | 'customer_name' | 'customer_phone' | 'customer_email' | 'shipping_address_snapshot' | 'total' | 'order_status' | 'created_at'> | null
  order_item: Pick<Database['public']['Tables']['order_items']['Row'], 'id' | 'product_id' | 'product_name_snapshot' | 'sku_snapshot' | 'variant_snapshot' | 'quantity' | 'unit_price' | 'line_total' | 'seller_name_snapshot'> | null
  product_image_url: string | null
  evidence_url: string | null
}
export type AdminStoreSettings = Database['public']['Tables']['store_settings']['Row'] & { marketplace_hours?: Record<string, { enabled: boolean; open: string; close: string; close_day_offset: number }> }
export type AdminFoodDeliverySettings = { hub_lat: number | null; hub_lng: number | null; radius_km: number; updated_at: string }
export type AdminCommissionSettings = { default_percent: number; category_rates: Record<string, number>; updated_at: string | null }
export type AdminNotification = Database['public']['Tables']['notifications']['Row']
export type AdminSupportTicket = Database['public']['Tables']['support_tickets']['Row']
export type AdminSupportInboxTicket = { id: string; ticket_kind: 'seller' | 'customer'; requester_name: string; requester_email: string; subject: string; message: string; status: 'open' | 'in_progress' | 'resolved'; admin_response: string | null; created_at: string; updated_at: string }
export type AdminSupportChatMessage = { id: string; ticket_id: string; sender_id: string; sender_role: 'seller' | 'customer' | 'admin'; message: string; created_at: string }

export type AdminOrderManagementRow = Record<string, any>
export type AdminOrderSuborder = AdminOrderManagementRow & {
  id: string
  suborder_number?: string | null
  seller_id?: string | null
  shop_name?: string | null
  fulfillment_status?: string | null
  items?: AdminOrderManagementRow[]
}
export type AdminOrderEvent = AdminOrderManagementRow & {
  id: string
  action?: string | null
  actor?: string | null
  actor_role?: string | null
  previous_status?: string | null
  new_status?: string | null
  reason?: string | null
  created_at?: string | null
}
export type AdminOrderCancellationRequest = AdminOrderManagementRow & {
  id: string
  status?: string | null
  reason?: string | null
  quantity?: number | null
  order_item_id?: string | null
  suborder_id?: string | null
  created_at?: string | null
}
export type AdminOrderStockReport = AdminOrderManagementRow & {
  id: string
  status?: string | null
  reason?: string | null
  quantity?: number | null
  seller_id?: string | null
  order_item_id?: string | null
  created_at?: string | null
}
export type AdminOrderManagement = AdminOrderManagementRow & {
  id: string
  order_number: string
  order_status: string
  payment_status: string
  suborders: AdminOrderSuborder[]
  items: AdminOrderManagementRow[]
  events: AdminOrderEvent[]
  timeline?: AdminOrderEvent[]
  cancellation_requests: AdminOrderCancellationRequest[]
  stock_reports: AdminOrderStockReport[]
  customer_confirmation?: AdminOrderManagementRow | null
  platform_takeovers: AdminOrderManagementRow[]
  notes: AdminOrderManagementRow[]
  pickups: AdminOrderManagementRow[]
  payments: AdminOrderManagementRow[]
  batches: AdminOrderManagementRow[]
}

export const ORDER_TRANSITION_TARGETS: Record<string, string[]> = {
  pending: ['pending_confirmation', 'confirmed', 'cancelled'],
  pending_confirmation: ['confirmed', 'cancelled', 'partially_cancelled'],
  confirmed: ['processing', 'cancelled', 'partially_cancelled'],
  processing: ['ready_for_dispatch', 'cancelled', 'partially_cancelled', 'failed'],
  ready_for_dispatch: ['shipped', 'out_for_delivery', 'cancelled', 'failed'],
  shipped: ['out_for_delivery', 'delivered', 'failed', 'returned'],
  out_for_delivery: ['delivered', 'failed', 'returned'],
  partially_delivered: ['delivered', 'failed', 'returned'],
  delivered: ['returned'],
  failed: ['returned'],
  returned: [],
  cancelled: [],
  partially_cancelled: ['confirmed', 'processing', 'ready_for_dispatch', 'shipped', 'out_for_delivery', 'cancelled', 'delivered', 'returned', 'failed'],
}

export const SUBORDER_TRANSITION_TARGETS: Record<string, string[]> = {
  pending: ['accepted', 'processing', 'cancelled'],
  accepted: ['processing', 'cancelled'],
  processing: ['ready_for_dispatch', 'cancelled', 'failed'],
  ready_for_dispatch: ['shipped', 'out_for_delivery', 'cancelled', 'failed'],
  shipped: ['out_for_delivery', 'delivered', 'failed', 'returned'],
  out_for_delivery: ['delivered', 'failed', 'returned'],
  delivered: ['returned'],
  failed: ['returned'],
  returned: [],
  cancelled: [],
  partially_cancelled: ['cancelled', 'delivered', 'failed', 'returned'],
}

export function normalizeOrderStatus(value: unknown): string {
  return String(value ?? '').trim().toLowerCase()
}

export function createAdminIdempotencyKey(prefix: string): string {
  const random = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  return `${prefix}-${random}`.slice(0, 120)
}

export function allowedOrderTransitions(status: unknown): string[] {
  return ORDER_TRANSITION_TARGETS[normalizeOrderStatus(status)] ?? []
}

export function allowedSuborderTransitions(status: unknown): string[] {
  return SUBORDER_TRANSITION_TARGETS[normalizeOrderStatus(status)] ?? []
}

const WORKFLOW_STATUS_GROUPS: Record<string, string[]> = {
  all: [],
  pending: ['pending', 'pending_confirmation'],
  waiting_vendor: ['confirmed', 'partially_delivered', 'ready_for_dispatch'],
  ready_for_delivery: ['confirmed', 'processing', 'ready_for_dispatch'],
  pending_confirmation: ['pending_confirmation'],
  ready_for_dispatch: ['ready_for_dispatch'],
  shipped: ['shipped', 'out_for_delivery'],
  out_for_delivery: ['out_for_delivery'],
  partially_delivered: ['partially_delivered', 'partially_cancelled'],
  failed: ['failed'],
  returned: ['returned'],
}

export function workflowOrderStatuses(status: string): string[] {
  return WORKFLOW_STATUS_GROUPS[status] ?? [status]
}

export interface AdminHero {
  id: string
  title: string
  subtitle: string | null
  cta_text: string | null
  cta_destination: string | null
  image_url: string
  mobile_image_url: string | null
  image_alt_text: string | null
  status: 'draft' | 'published' | 'archived'
  display_order: number
  start_date: string | null
  end_date: string | null
  created_at: string
  updated_at: string
}

export interface AdminCustomerReview {
  review_type: 'product' | 'seller'
  review_id: string
  target_name: string
  buyer_name: string
  rating: number
  title: string | null
  comment: string | null
  status: 'pending' | 'approved' | 'rejected'
  order_number: string
  created_at: string
}

export interface AdminPromotion {
  id: string
  title: string
  description: string | null
  banner_image_url: string | null
  mobile_banner_image_url?: string | null
  banner_image_urls: string[]
  cta_text: string | null
  cta_destination: string | null
  is_platform_wide: boolean
  seller_id: string | null
  status: 'draft' | 'pending_review' | 'approved' | 'rejected' | 'hidden' | 'archived'
  rejection_reason: string | null
  display_position: string
  priority: number
  coupon_code: string | null
  discount_percent: number | null
  target_platform: 'website' | 'android' | 'both'
  campaign_type: 'banner' | 'popup'
  show_on_launch: boolean
  starts_at: string | null
  ends_at: string | null
  linked_campaign_id?: string | null
  created_at: string
  updated_at: string
  vendor_shop_name?: string | null
  vendor_owner_name?: string | null
  vendor_email?: string | null
  vendor_phone?: string | null
}

function assertError(error: { message: string } | null) {
  if (error) throw new Error(error.message)
}

async function fileToBase64(file: File | Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  for (let index = 0; index < bytes.length; index += 8192) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 8192))
  }
  return btoa(binary)
}

type ApiPaged<T> = { page: number; page_size: number; count: number; items: T[] }
type CentralRow = Record<string, any>

function adminQuery(params: Record<string, string | number | boolean | null | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    search.set(key, String(value))
  }
  const encoded = search.toString()
  return encoded ? `?${encoded}` : ''
}

async function listAllAdminPages<T>(path: string, params: Record<string, string | number | boolean | null | undefined> = {}): Promise<T[]> {
  const items: T[] = []
  const pageSize = 100
  for (let page = 0; page < 1000; page += 1) {
    const result = await apiGet<ApiPaged<T>>(`${path}${adminQuery({ ...params, page, page_size: pageSize })}`)
    items.push(...(result.items ?? []))
    if (items.length >= result.count || (result.items ?? []).length < pageSize) break
  }
  return items
}

function lowerEnum(value: unknown): unknown {
  return typeof value === 'string' ? value.toLowerCase() : value
}

function absoluteMediaUrl(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null
  const text = String(value)
  return text.startsWith('/') ? `${API_ORIGIN}${text}` : text
}

function normalizeProduct<T extends CentralRow>(row: T): T {
  return {
    ...row,
    publication_status: lowerEnum(row.publication_status),
    moderation_status: lowerEnum(row.moderation_status),
    daily_status: lowerEnum(row.daily_status),
    stock_verification_status: lowerEnum(row.stock_verification_status),
  } as T
}

function mapProductMedia(row: CentralRow, productId: string): CentralRow {
  const imageUrl = absoluteMediaUrl(row.url ?? row.image_url)
  return {
    ...row,
    product_id: row.product_id ?? productId,
    image_url: imageUrl,
    storage_path: row.storage_key ?? row.storage_path ?? null,
    display_url: imageUrl,
  }
}

function mapAdminProduct(row: CentralRow): AdminProduct {
  const images = Array.isArray(row.media) ? row.media : []
  const primary = images.find((image: CentralRow) => image.is_primary) ?? images[0]
  const inventories = Array.isArray(row.inventories) ? row.inventories : []
  return normalizeProduct({
    ...row,
    category: row.category ? { name: row.category.name } : null,
    seller_name: row.seller?.shop_name ?? null,
    inventory: inventories.reduce((sum: number, item: CentralRow) => sum + Number(item.quantity ?? 0), 0),
    image_url: absoluteMediaUrl(primary?.url ?? primary?.image_url),
  }) as unknown as AdminProduct
}

async function getCentralProduct(productId: string): Promise<CentralRow | null> {
  try {
    return normalizeProduct(await apiGet<CentralRow>(`/admin/products/${productId}`))
  } catch (cause) {
    if (cause instanceof ApiRequestError && cause.status === 404) return null
    throw cause
  }
}

async function getCentralProductImages(productId: string): Promise<CentralRow[]> {
  const product = await getCentralProduct(productId)
  if (!product) throw new Error('Product not found. Refresh the list and try again.')
  const media = Array.isArray(product.media) ? product.media : []
  return media.filter((row: CentralRow) => String(row.kind ?? 'IMAGE').toUpperCase() === 'IMAGE').map((row: CentralRow) => mapProductMedia(row, productId))
}

export async function getAdminSummary() {
  const { data, error } = await getAdminClient().rpc('admin_dashboard_summary')
  assertError(error)
  return data?.[0] ?? null
}

export async function listAdminProducts(search = ''): Promise<AdminProduct[]> {
  // admin_list_products has a hard 200-row limit. Walk the paged RPC instead so
  // screens that need the full catalog never silently drop products.
  const pageSize = 50
  const hardCap = 10000
  const all: AdminProduct[] = []
  for (let page = 0; page * pageSize < hardCap; page += 1) {
    const { items, count } = await listAdminProductsPage(search, page, pageSize)
    all.push(...items)
    if (items.length < pageSize || all.length >= count) break
  }
  return all
}

export type AdminVendorDirectoryRow = {
  seller_id: string
  shop_name: string
  contact_email: string | null
  phone: string | null
  seller_status: string
  vendor_locked: boolean
  total_products: number
  pending_products: number
  approved_products: number
  rejected_products: number
}

export async function listAdminVendorDirectoryPage(search = '', page = 0, pageSize = 12): Promise<{ items: AdminVendorDirectoryRow[]; count: number }> {
  const client = getAdminClient()
  const [{ data, error }, countResult] = await Promise.all([
    client.rpc('admin_list_vendor_directory_page', { p_search: search.trim(), p_page: page, p_page_size: pageSize }),
    client.rpc('admin_count_vendor_directory', { p_search: search.trim() }),
  ])
  assertError(error); assertError(countResult.error)
  return { items: (data ?? []) as AdminVendorDirectoryRow[], count: Number(countResult.data ?? 0) }
}

export async function listAdminProductsPage(search = '', page = 0, pageSize = 12, sellerId: string | null = null, moderationStatus: string | null = null, platformOnly = false, categoryId: string | null = null): Promise<{ items: AdminProduct[]; count: number }> {
  const result = await apiGet<ApiPaged<CentralRow>>(`/admin/products${adminQuery({
    search: search.trim(), seller_id: sellerId, moderation_status: moderationStatus,
    platform_only: platformOnly, category_id: categoryId, page, page_size: pageSize,
  })}`)
  return {
    items: (result.items ?? []).map(mapAdminProduct),
    count: Number(result.count ?? 0),
  }
}

export async function listAdminCategories(): Promise<AdminCategory[]> {
  return (await listAllAdminPages<CentralRow>('/admin/categories')) as AdminCategory[]
}

export async function saveCategory(input: Database['public']['Tables']['categories']['Insert'], id?: string) {
  return id
    ? await apiPatch<CentralRow>(`/admin/categories/${id}`, input)
    : await apiPost<CentralRow>('/admin/categories', input)
}

export async function saveProduct(input: Database['public']['Tables']['products']['Insert'], id?: string) {
  const saved = id
    ? await apiPatch<CentralRow>(`/admin/products/${id}`, input)
    : await apiPost<CentralRow>('/admin/products', input)
  const product = normalizeProduct(saved)
  if (!product?.id) throw new Error('Product changes could not be verified after saving.')
  return { id: String(product.id), publication_status: lowerEnum(product.publication_status) as Database['public']['Tables']['products']['Row']['publication_status'] }
}

export async function getAdminProductEditor(id: string) {
  const product = await getCentralProduct(id)
  if (!product) return null
  const variants = (Array.isArray(product.variants) ? product.variants : [])
    .map((row: CentralRow) => ({ ...row, image_url: absoluteMediaUrl(row.image_url) }))
  const media = Array.isArray(product.media) ? product.media : []
  const images = media
    .filter((row: CentralRow) => String(row.kind ?? 'IMAGE').toUpperCase() === 'IMAGE')
    .map((row: CentralRow) => mapProductMedia(row, id))
  return {
    product,
    variants: variants as AdminVariant[],
    images,
    inventory: Array.isArray(product.inventories) ? product.inventories : [],
    seller: product.seller ?? null,
    category: product.category ?? null,
  }
}

function normalizeVariant(row: CentralRow): CentralRow {
  return { ...row, image_url: absoluteMediaUrl(row.image_url) }
}

export async function saveProductVariant(
  input: Database['public']['Tables']['product_variants']['Insert'],
  id?: string,
  expectedUpdatedAt?: string | null,
) {
  const productId = String(input.product_id ?? '')
  if (!productId) throw new Error('A product is required before saving a variant.')
  const payload = { ...input, product_id: productId }
  const variantId = typeof id === 'string' && id && !id.startsWith('new-') ? id : null
  const saved = variantId
    ? await apiPatch<CentralRow>(`/admin/products/variants/${variantId}`, {
        ...payload,
        expected_updated_at: expectedUpdatedAt ?? null,
      })
    : await apiPost<CentralRow>(`/admin/products/${productId}/variants`, payload)
  if (!saved?.id) throw new Error(`Variant ${input.option_label}: ${input.option_value} could not be verified after saving.`)
  return normalizeVariant(saved)
}

export async function deleteProductVariant(id: string, productId: string, expectedUpdatedAt?: string | null) {
  await apiPatch(`/admin/products/variants/${id}/deactivate`, {
    product_id: productId,
    expected_updated_at: expectedUpdatedAt ?? null,
  })
}

export async function updateProductsHotDeal(productIds: string[], discountPercent: number) {
  const ids = Array.from(new Set(productIds)).filter(Boolean)
  if (ids.length === 0) throw new Error('Select at least one product.')
  if (!Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 90) throw new Error('Hot deal discount must be between 0 and 90%.')
  const result = await apiPatch<{ updated?: number }>('/admin/products/hot-deal', {
    product_ids: ids,
    discount_percent: discountPercent,
  })
  if (!result?.updated) throw new Error('No eligible products were updated. Refresh the list before retrying.')
  const verified = await Promise.all(ids.map(async (productId) => {
    const product = await getCentralProduct(productId)
    return product && Number(product.discount_percent) === discountPercent ? productId : null
  }))
  if (verified.filter(Boolean).length !== ids.length) throw new Error('The deal update could not be verified for every selected product. Refresh the list before retrying.')
}


export async function setAdminProductFeatured(productId: string, featured: boolean): Promise<void> {
  await apiPatch(`/admin/products/${productId}`, { is_featured: featured })
  const product = await getCentralProduct(productId)
  if (!product || Boolean(product.is_featured) !== featured) throw new Error('Featured status could not be verified. Refresh and check the product.')
}

export async function updateProductStatus(id: string, publication_status: Database['public']['Tables']['products']['Row']['publication_status']) {
  // Central media records are already public; publishing only changes the
  // product's publication state.
  await apiPatch(`/admin/products/${id}/status`, { publication_status })
}

export async function moderateProduct(id: string, status: Database['public']['Tables']['products']['Row']['moderation_status'], reason?: string) {
  await apiPatch(`/admin/products/${id}/moderation`, { moderation_status: status, reason: reason ?? null })
}

export async function listAdminProductDeletionRequests(): Promise<AdminProductDeletionRequest[]> {
  const rows = await listAllAdminPages<CentralRow>('/admin/product-deletion-requests')
  return rows.map((row) => ({
    id: String(row.id),
    product_id: String(row.product_id),
    product_name: String(row.product?.name ?? 'Unknown product'),
    product_image_url: absoluteMediaUrl(row.product?.media?.[0]?.url),
    seller_id: String(row.seller_id),
    shop_name: String(row.seller?.shop_name ?? 'Unknown seller'),
    reason: String(row.reason ?? ''),
    status: String(row.status ?? 'pending').toLowerCase() as AdminProductDeletionRequest['status'],
    admin_note: row.admin_note ?? null,
    created_at: String(row.created_at ?? ''),
  }))
}

export async function deleteAdminProductPermanently(productId: string): Promise<void> {
  await apiDelete(`/admin/products/${productId}`)
}

export async function deleteAdminProductDeletionRequest(requestId: string): Promise<void> {
  await apiDelete(`/admin/product-deletion-requests/${requestId}`)
}

export async function reviewAdminProductDeletion(requestId: string, approve: boolean, note?: string): Promise<void> {
  if (!approve && (note ?? '').trim().length < 3) throw new Error('A reason is required when declining a deletion request.')
  await apiPatch(`/admin/product-deletion-requests/${requestId}/review`, {
    approve, note: note?.trim() || null,
  })
}

export type AdminProductCampaign = {
  id: string
  name: string
  campaign_type: 'flash_sale' | 'bogo' | 'bundle' | 'seasonal' | 'custom'
  status: 'draft' | 'active' | 'paused' | 'archived'
  display_title: string
  description: string | null
  discount_percent: number
  buy_quantity: number
  get_quantity: number
  bundle_price: number | null
  starts_at: string | null
  ends_at: string | null
  product_campaign_items: { product_id: string }[]
}

function mapCampaign(row: CentralRow): AdminProductCampaign {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    campaign_type: lowerEnum(row.campaign_type) as AdminProductCampaign['campaign_type'],
    status: lowerEnum(row.status) as AdminProductCampaign['status'],
    display_title: String(row.display_title ?? ''),
    description: row.description ?? null,
    discount_percent: Number(row.discount_percent ?? 0),
    buy_quantity: Number(row.buy_quantity ?? 1),
    get_quantity: Number(row.get_quantity ?? 1),
    bundle_price: row.bundle_price == null ? null : Number(row.bundle_price),
    starts_at: row.starts_at ?? null,
    ends_at: row.ends_at ?? null,
    product_campaign_items: (Array.isArray(row.items) ? row.items : Array.isArray(row.product_campaign_items) ? row.product_campaign_items : [])
      .map((item: CentralRow) => ({ product_id: String(item.product_id ?? '') }))
      .filter((item: { product_id: string }) => Boolean(item.product_id)),
  }
}

export async function listAdminProductCampaigns(): Promise<AdminProductCampaign[]> {
  return (await listAllAdminPages<CentralRow>('/admin/campaigns')).map(mapCampaign)
}

export async function saveAdminProductCampaign(input: Record<string, unknown>, id?: string): Promise<AdminProductCampaign> {
  const saved = id
    ? await apiPatch<CentralRow>(`/admin/campaigns/${id}`, input)
    : await apiPost<CentralRow>('/admin/campaigns', input)
  return mapCampaign(saved)
}

export async function updateAdminProductCampaignStatus(id: string, status: AdminProductCampaign['status']): Promise<void> {
  await apiPatch(`/admin/campaigns/${id}/status`, { status })
}

export async function deleteAdminProductCampaign(id: string): Promise<void> {
  await apiDelete(`/admin/campaigns/${id}`)
}

async function uploadCentralProductImage(productId: string, file: File, isPrimary: boolean) {
  const optimizedFile = await compressImageForUpload(file)
  const mimeType = optimizedFile.type || file.type
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(mimeType)) throw new Error('Choose a JPG, PNG, WebP or AVIF product image.')
  if (optimizedFile.size > 5 * 1024 * 1024) throw new Error('Product images must be 5 MB or smaller.')
  return apiPost(`/admin/products/${productId}/images`, {
    product_id: productId,
    file_name: `${crypto.randomUUID()}-${optimizedFile.name.replace(/[^a-zA-Z0-9._-]/g, '-')}`.slice(0, 180),
    mime_type: mimeType,
    base64: await fileToBase64(optimizedFile),
    alt_text: file.name.slice(0, 300),
    is_primary: isPrimary,
  })
}

export async function uploadProductImage(productId: string, file: File, draft = true, previousDraft = draft) {
  void draft
  void previousDraft
  const images = await getCentralProductImages(productId)
  const previousPrimary = images.find((image) => image.is_primary)
  await uploadCentralProductImage(productId, file, true)
  if (previousPrimary) await apiDelete(`/admin/products/images/${previousPrimary.id}`)
}

export async function deleteAdminProductImage(imageId: string, productId: string) {
  const images = await getCentralProductImages(productId)
  const image = images.find((row) => row.id === imageId)
  if (!image) throw new Error('This product image no longer exists. Refresh and try again.')

  await apiDelete(`/admin/products/images/${imageId}`)

  const remaining = images.filter((row) => row.id !== imageId)
  if (remaining.length && !remaining.some((row) => row.is_primary)) {
    await apiPatch('/admin/products/images/sort', {
      product_id: productId,
      ids: remaining.slice(0, 20).map((row) => row.id),
    })
  }
}

export async function uploadAdditionalProductImage(productId: string, file: File, draft = true) {
  void draft
  if (file.size > 10 * 1024 * 1024) throw new Error('Product images must be 10 MB or smaller.')
  const images = await getCentralProductImages(productId)
  await uploadCentralProductImage(productId, file, images.length === 0)
}

/** The shell only needs a recent preview; the badge shows 25+ when this fills. */
export async function listAdminNotifications(): Promise<AdminNotification[]> {
  const client = getAdminClient()
  const user = (await client.auth.getUser()).data.user
  if (!user) return []
  const { data, error } = await client.from('notifications').select('id, user_id, kind, title, body, related_order_id, read_at, created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(25)
  assertError(error)
  return (data ?? []) as AdminNotification[]
}

export async function countAdminUnreadNotifications(fallbackCount: number): Promise<number> {
  if (!reconciledRpcsEnabled()) return fallbackCount
  const { data, error } = await (getAdminClient() as any).rpc('admin_unread_notification_count')
  if (error) {
    if (isMissingRpcError(error)) return fallbackCount
    throw error
  }
  const count = Number(data ?? fallbackCount)
  return Number.isFinite(count) && count >= 0 ? count : fallbackCount
}

export async function markAdminNotificationRead(id: string) {
  const client = getAdminClient()
  const user = (await client.auth.getUser()).data.user
  if (!user) throw new Error('Sign in is required to update notifications.')
  const { error } = await client.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id).eq('user_id', user.id)
  assertError(error)
}

export async function markAllAdminNotificationsRead() {
  const client = getAdminClient()
  const user = (await client.auth.getUser()).data.user
  if (!user) throw new Error('Sign in is required to update notifications.')
  const { error } = await client.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', user.id).is('read_at', null)
  assertError(error)
}

export async function listAdminOrderVendors(): Promise<AdminOrderVendor[]> {
  const { data, error } = await getAdminClient().from('seller_profiles').select('id, shop_name').order('shop_name').limit(1000)
  assertError(error)
  return (data ?? []) as AdminOrderVendor[]
}

export async function listAdminOrders(search = '', status = 'all', page = 0, pageSize = 25, sort = 'created_at.desc', vendorId = 'all'): Promise<{ items: (AdminOrder & { vendor_names: string[]; has_food_items: boolean })[]; count: number }> {
  const [column, direction] = sort.split('.')
  const allowedSorts = new Set(['created_at', 'updated_at', 'total', 'order_number', 'order_status'])
  const sortColumn = allowedSorts.has(column) ? column : 'created_at'
  const ascending = direction === 'asc'
  const from = Math.max(0, page) * Math.max(1, pageSize)
  const client = getAdminClient()
  let vendorOrderIds: string[] | null = null
  if (status === 'waiting_vendor') {
    // This is an item-level marketplace filter, not the generic "confirmed"
    // order status. Platform/JTBazar stock has seller_id = NULL and must never
    // appear in the vendor-waiting queue.
    let waitingItemsQuery = client.from('order_items')
      .select('order_id')
      .not('seller_id', 'is', null)
      .in('vendor_fulfillment_status', ['pending', 'accepted', 'processing'])
      .in('delivery_status', ['pending', 'ready'])
    if (vendorId !== 'all') waitingItemsQuery = waitingItemsQuery.eq('seller_id', vendorId)
    const { data: matchingItems, error: itemError } = await waitingItemsQuery.limit(10000)
    assertError(itemError)
    vendorOrderIds = [...new Set((matchingItems ?? []).map((item) => item.order_id).filter((id): id is string => Boolean(id)))]
    if (vendorOrderIds.length === 0) return { items: [], count: 0 }
  } else if (vendorId !== 'all') {
    const { data: matchingItems, error: itemError } = await client.from('order_items').select('order_id').eq('seller_id', vendorId).limit(10000)
    assertError(itemError)
    vendorOrderIds = [...new Set((matchingItems ?? []).map((item) => item.order_id).filter((id): id is string => Boolean(id)))]
    if (vendorOrderIds.length === 0) return { items: [], count: 0 }
  }
  let query = client.from('orders').select('id, order_number, customer_id, customer_name, customer_phone, customer_email, shipping_address_snapshot, customer_note, currency, subtotal, delivery_fee, discount_amount, total, order_status, payment_method, payment_status, delivery_lat, delivery_lng, delivery_location_name, delivery_location_captured_at, created_at, updated_at', { count: 'exact' }).order(sortColumn, { ascending }).range(from, from + Math.max(1, pageSize) - 1)
  if (vendorOrderIds) query = query.in('id', vendorOrderIds)
  const term = search.trim().replace(/[%,()]/g, ' ')
  if (term) query = query.or(`order_number.ilike.%${term}%,customer_name.ilike.%${term}%,customer_phone.ilike.%${term}%`)
  const orderStatuses = workflowOrderStatuses(status)
  if (orderStatuses.length > 1) query = query.in('order_status', orderStatuses)
  else if (orderStatuses.length === 1) query = query.eq('order_status', orderStatuses[0] as Database['public']['Tables']['orders']['Row']['order_status'])
  const { data, error, count } = await query
  assertError(error)
  const rows = (data ?? []) as AdminOrder[]
  const orderIds = rows.map((row) => row.id)
  const { data: orderItems, error: orderItemsError } = orderIds.length ? await client.from('order_items').select('order_id, seller_id, product_id').in('order_id', orderIds).limit(10000) : { data: [], error: null }
  assertError(orderItemsError)
  const sellerIds: string[] = [...new Set<string>((orderItems ?? []).map((item: any) => item.seller_id as string | null).filter((id: string | null): id is string => Boolean(id)))]
  const { data: sellers, error: sellersError } = sellerIds.length ? await client.from('seller_profiles').select('id, shop_name').in('id', sellerIds).limit(1000) : { data: [], error: null }
  assertError(sellersError)
  const productIds: string[] = [...new Set<string>((orderItems ?? []).map((item: any) => item.product_id as string | null).filter((id: string | null): id is string => Boolean(id)))]
  const { data: orderProducts, error: orderProductsError } = productIds.length ? await (client as any).from('products').select('id, category_id, food_product_type').in('id', productIds) : { data: [], error: null }
  assertError(orderProductsError)
  const categoryIds: string[] = [...new Set<string>((orderProducts ?? []).map((product: any) => product.category_id as string | null).filter((id: string | null): id is string => Boolean(id)))]
  const { data: orderCategories, error: orderCategoriesError } = categoryIds.length ? await (client as any).from('categories').select('id, name').in('id', categoryIds as string[]) : { data: [], error: null }
  assertError(orderCategoriesError)
  const categoryNames = new Map<string, string>((orderCategories ?? []).map((category: { id: string; name: string }) => [String(category.id), String(category.name)]))
  const foodProductIds = new Set((orderProducts ?? []).filter((product: any) =>
    /food|grocery/i.test(categoryNames.get(String(product.category_id ?? '')) ?? '') || Boolean(product.food_product_type)
  ).map((product: any) => String(product.id)))
  const foodOrders = new Set((orderItems ?? []).filter((item) => item.product_id && foodProductIds.has(item.product_id)).map((item) => item.order_id))
  const sellerNames = new Map((sellers ?? []).map((seller) => [seller.id, seller.shop_name]))
  const namesByOrder = new Map<string, Set<string>>()
  for (const item of orderItems ?? []) { if (!item.seller_id) continue; const name = sellerNames.get(item.seller_id); if (!name) continue; const names = namesByOrder.get(item.order_id) ?? new Set<string>(); names.add(name); namesByOrder.set(item.order_id, names) }
  return { items: rows.map((row) => ({ ...row, vendor_names: [...(namesByOrder.get(row.id) ?? [])], has_food_items: foodOrders.has(row.id) })), count: count ?? 0 }
}

export async function countAdminOrdersByWorkflow(status: string, vendorId = 'all'): Promise<number> {
  const client = getAdminClient()
  let orderIds: string[] | null = null
  if (status === 'waiting_vendor' || vendorId !== 'all') {
    let itemQuery = client.from('order_items').select('order_id').limit(10000)
    if (status === 'waiting_vendor') {
      itemQuery = itemQuery.not('seller_id', 'is', null)
        .in('vendor_fulfillment_status', ['pending', 'accepted', 'processing'])
        .in('delivery_status', ['pending', 'ready'])
    }
    if (vendorId !== 'all') itemQuery = itemQuery.eq('seller_id', vendorId)
    const { data, error } = await itemQuery
    assertError(error)
    orderIds = [...new Set((data ?? []).map((item) => item.order_id).filter((id): id is string => Boolean(id)))]
    if (orderIds.length === 0) return 0
  }

  let query = client.from('orders').select('id', { count: 'exact', head: true })
  if (orderIds) query = query.in('id', orderIds)
  const orderStatuses = workflowOrderStatuses(status)
  if (orderStatuses.length > 1) query = query.in('order_status', orderStatuses)
  else if (orderStatuses.length === 1) query = query.eq('order_status', orderStatuses[0] as Database['public']['Tables']['orders']['Row']['order_status'])
  const { count, error } = await query
  assertError(error)
  return count ?? 0
}

export async function getAdminOrderDetail(id: string) {
  const client = getAdminClient()
  const [order, items, notes, history] = await Promise.all([
    client.from('orders').select('id, order_number, customer_id, customer_name, customer_phone, customer_email, shipping_address_snapshot, customer_note, currency, subtotal, delivery_fee, discount_amount, total, order_status, payment_method, payment_status, delivery_lat, delivery_lng, delivery_location_name, delivery_location_captured_at, expected_delivery_date, delivery_window_start, delivery_window_end, delivery_note, delivery_timing_confirmed_at, delivery_timing_confirmed_by, created_at, updated_at').eq('id', id).single(),
    client.from('order_items').select('id, order_id, product_id, variant_id, seller_id, seller_name_snapshot, product_name_snapshot, sku_snapshot, variant_snapshot, product_snapshot, quantity, unit_price, line_total, vendor_fulfillment_status, delivery_status, stock_unavailable_at, stock_arranged_deadline_at, stock_unavailable_note, tracking_number, tracking_url, vendor_note, vendor_updated_at, created_at').eq('order_id', id).order('created_at').limit(100),
    client.from('admin_order_notes').select('id, order_id, created_by, note, created_at').eq('order_id', id).order('created_at', { ascending: false }).limit(100),
    client.from('admin_audit_logs').select('id, action, entity, entity_id, details, created_at').eq('entity', 'orders').eq('entity_id', id).order('created_at', { ascending: false }).limit(100),
  ])
  assertError(order.error); assertError(items.error)
  // Platform-only orders do not need vendor-pickup table access. Avoid letting
  // vendor MFA/RLS restrictions block the admin's core order and driver workflow.
  const sellerIds = [...new Set((items.data ?? []).map((item: any) => item.seller_id).filter((value): value is string => Boolean(value)))]
  const pickups = sellerIds.length
    ? await (client as any).from('vendor_order_pickups').select('order_id, seller_id, status').eq('order_id', id)
    : { data: [], error: null }
  const pickupStatusBySeller = new Map(((pickups.data ?? []) as { seller_id: string; status: string }[]).map((pickup) => [pickup.seller_id, pickup.status]))
  const productIds = [...new Set((items.data ?? []).map((item) => item.product_id).filter((value): value is string => Boolean(value)))]
  const productRows = productIds.length ? await (client as any).from('products').select('id, food_product_type, categories(name)').in('id', productIds) : { data: [], error: null }
  assertError(productRows.error)
  const productMap = new Map<string, any>((productRows.data ?? []).map((product: any) => [String(product.id), product]))
  const enrichedItems = (items.data ?? []).map((item) => {
    const product = item.product_id ? productMap.get(String(item.product_id)) : undefined
    const category = Array.isArray(product?.categories) ? product.categories[0] : product?.categories
    return { ...item, food_product_type: product?.food_product_type ?? null, product_category_name: category?.name ?? null, vendor_pickup_status: item.seller_id ? pickupStatusBySeller.get(item.seller_id) ?? null : null }
  })
  const warnings = [notes.error && `Admin notes unavailable: ${notes.error.message}`, history.error && `Status history unavailable: ${history.error.message}`, pickups.error && `Vendor pickup information unavailable: ${pickups.error.message}`].filter((message): message is string => Boolean(message))
  return { order: order.data as AdminOrder, items: enrichedItems, notes: notes.data ?? [], history: history.data ?? [], warnings }
}

export async function getAdminOrderManagement(orderId: string): Promise<AdminOrderManagement> {
  return (await getAdminOrderManagementRest(orderId)) as unknown as AdminOrderManagement
}

export async function transitionAdminOrder(orderId: string, input: OrderManagementInput): Promise<AdminOrderManagementRow> {
  if (input.reason.trim().length < 3) throw new Error('A reason of at least 3 characters is required.')
  return transitionAdminOrderRest(orderId, { ...input, target: input.target.trim().toLowerCase(), reason: input.reason.trim() })
}

export async function transitionAdminSuborder(suborderId: string, input: SuborderManagementInput): Promise<AdminOrderManagementRow> {
  if (input.reason.trim().length < 3) throw new Error('A reason of at least 3 characters is required.')
  return transitionAdminSuborderRest(suborderId, { ...input, target: input.target.trim().toLowerCase(), reason: input.reason.trim() })
}

export async function reviewAdminCancellationRequest(requestId: string, input: CancellationReviewInput): Promise<AdminOrderManagementRow> {
  if (input.reason.trim().length < 3) throw new Error('A reason of at least 3 characters is required.')
  return reviewAdminCancellationRequestRest(requestId, { ...input, reason: input.reason.trim() })
}

export async function listAdminStockReports(params: Record<string, string | number | boolean | null | undefined> = {}): Promise<{ items: AdminOrderStockReport[]; count: number }> {
  const result = await listAdminStockReportsRest(params)
  return { items: result.items as unknown as AdminOrderStockReport[], count: result.count }
}

export async function closeAdminStockReport(reportId: string, input: { reason: string; idempotencyKey?: string | null }): Promise<AdminOrderManagementRow> {
  if (input.reason.trim().length < 3) throw new Error('A reason of at least 3 characters is required.')
  return closeAdminStockReportRest(reportId, { ...input, reason: input.reason.trim() })
}

export async function setAdminOrderItemStock(itemId: string, input: OrderItemStockInput): Promise<AdminOrderManagementRow> {
  return setAdminOrderItemStockRest(itemId, input)
}

export async function cancelAdminOrderItem(itemId: string, input: OrderItemCancelInput): Promise<AdminOrderManagementRow> {
  if (input.reason.trim().length < 3) throw new Error('A cancellation reason of at least 3 characters is required.')
  return cancelAdminOrderItemRest(itemId, { ...input, reason: input.reason.trim() })
}

export async function consolidateAdminOrder(orderId: string, input: ConsolidateOrderInput = {}): Promise<AdminOrderManagementRow> {
  return consolidateAdminOrderRest(orderId, input)
}

export async function collectAdminCod(orderId: string, input: CodCollectionInput): Promise<AdminOrderManagementRow> {
  if (!input.amounts.length) throw new Error('Enter a collected amount for at least one product.')
  if (input.amounts.some((item) => !Number.isFinite(item.amount) || item.amount < 0)) throw new Error('Enter a valid collected amount for every product.')
  return collectAdminCodRest(orderId, input)
}

export async function recordAdminCustomerConfirmation(orderId: string, input: CustomerConfirmationInput): Promise<AdminOrderManagementRow> {
  return recordAdminCustomerConfirmationRest(orderId, input)
}

export async function acceptAdminPlatformSuborder(suborderId: string, input: SuborderAcceptanceInput = {}): Promise<AdminOrderManagementRow> {
  if (!suborderId) throw new Error('Select a fulfilment group before accepting it.')
  return acceptAdminSuborderRest(suborderId, input)
}

export async function declineAdminPlatformSuborder(suborderId: string, input: SuborderAcceptanceInput = {}): Promise<AdminOrderManagementRow> {
  if (!suborderId) throw new Error('Select a fulfilment group before declining it.')
  if (!input.reason?.trim()) throw new Error('Enter a decline reason.')
  return declineAdminSuborderRest(suborderId, { ...input, reason: input.reason.trim() })
}

export async function getAdminTakeoverQuote(orderId: string, input: PlatformTakeoverQuoteInput): Promise<AdminOrderManagementRow> {
  if (!input.productId) throw new Error('Enter the source product before quoting a price.')
  return getAdminTakeoverQuoteRest(orderId, input)
}

export async function createAdminPlatformTakeover(orderId: string, input: PlatformTakeoverInput): Promise<AdminOrderManagementRow> {
  if (!input.orderItemId) throw new Error('Select the item to take over.')
  if (!Number.isInteger(input.quantity) || input.quantity < 1) throw new Error('Enter a whole takeover quantity of at least 1.')
  if (input.reason.trim().length < 3) throw new Error('Enter a takeover reason of at least 3 characters.')
  if (input.sourceReference.trim().length < 3) throw new Error('Enter the confirmed source reference.')
  if (!input.sourceProductId) throw new Error('Enter the source product id.')
  if (!Number.isFinite(input.sourcingCost) || input.sourcingCost < 0) throw new Error('Enter a valid sourcing cost.')
  if (!Number.isFinite(input.sellingPrice) || input.sellingPrice < 0) throw new Error('Enter a valid selling price.')
  return createAdminPlatformTakeoverRest(orderId, { ...input, reason: input.reason.trim(), sourceReference: input.sourceReference.trim() })
}

export async function markAdminOrderItemStockUnavailable(itemId: string, reason: string, idempotencyKey?: string | null) {
  if (reason.trim().length < 3) throw new Error('Enter a stock reason of at least 3 characters.')
  return setAdminOrderItemStock(itemId, { unavailable: true, note: reason.trim(), arrangeDays: 7, idempotencyKey })
}

export async function clearAdminOrderItemStockUnavailable(itemId: string, reason: string, idempotencyKey?: string | null) {
  if (reason.trim().length < 3) throw new Error('Enter a stock reason of at least 3 characters.')
  return setAdminOrderItemStock(itemId, { unavailable: false, note: reason.trim(), idempotencyKey })
}

export type AdminDeliveryTiming = { expected_delivery_date: string; delivery_window_start?: string | null; delivery_window_end?: string | null; delivery_note?: string | null }

export async function updateOrder(id: string, order_status: Database['public']['Tables']['orders']['Row']['order_status'], deliveryTiming?: AdminDeliveryTiming, paymentStatus?: 'paid' | 'pending', idempotencyKey?: string | null) {
  const client = getAdminClient()
  if (order_status === 'delivered') {
    // Delivery completion and payment are exclusively owned by the delivery and
    // COD workflows. Never claim a payment locally from a status-only update.
    if (paymentStatus) throw new Error('Payment status is updated only by COD collection or cash reconciliation.')
  } else if (order_status === 'confirmed') {
    if (!deliveryTiming?.expected_delivery_date) throw new Error('Delivery date is required before confirming an order.')
    const { error: timingError } = await client.from('orders').update({
      expected_delivery_date: deliveryTiming.expected_delivery_date,
      delivery_window_start: deliveryTiming.delivery_window_start ?? '09:00',
      delivery_window_end: deliveryTiming.delivery_window_end ?? '21:00',
      delivery_note: deliveryTiming.delivery_note?.trim() || null,
      delivery_timing_confirmed_at: new Date().toISOString(),
    }).eq('id', id)
    assertError(timingError)
    const { error } = await (client as any).rpc('admin_confirm_customer_order', {
      p_order_id: id,
      p_decision: 'confirmed',
      p_note: 'Confirmed after marketplace phone verification.',
      p_idempotency_key: idempotencyKey ?? createAdminIdempotencyKey('order-confirm'),
    })
    assertError(error)
  } else {
    throw new Error('Order status is controlled by the database fulfilment workflow. Use the relevant delivery or cancellation action.')
  }

  if (['confirmed', 'delivered'].includes(order_status)) {
    const { data, error: emailError } = await client.functions.invoke('commerce-email', {
      body: { event: 'order_status', order_id: id, status: order_status },
    })
    if (emailError) { console.error('Order status email invocation failed:', emailError.message); return false }
    if (!data?.sent) { console.warn('Order status email was not sent:', data); return false }
  }
  return true
}

export async function rejectAdminOrder(id: string, idempotencyKey?: string | null) {
  const client = getAdminClient()
  const { error } = await (client as any).rpc('admin_confirm_customer_order', {
    p_order_id: id,
    p_decision: 'not_reachable',
    p_note: 'Order rejected after customer confirmation attempt.',
    p_idempotency_key: idempotencyKey ?? createAdminIdempotencyKey('order-reject'),
  })
  assertError(error)
  const { data, error: emailError } = await client.functions.invoke('commerce-email', {
    body: { event: 'order_status', order_id: id, status: 'rejected' },
  })
  if (emailError) console.error('Order rejection email invocation failed:', emailError.message)
  else if (!data?.sent) console.warn('Order rejection email was not sent:', data)
}

export async function listAdminVendorPickups(orderId?: string) {
  const { data, error } = await (getAdminClient() as any).rpc('admin_list_vendor_pickups', {
    p_order_id: orderId ?? null,
  })
  assertError(error)
  return data ?? []
}

export async function markAdminVendorPickedUp(pickupId: string, idempotencyKey?: string | null) {
  const { data, error } = await (getAdminClient() as any).rpc('admin_mark_vendor_picked_up', {
    p_pickup_id: pickupId,
    p_idempotency_key: idempotencyKey ?? createAdminIdempotencyKey('vendor-pickup'),
  })
  assertError(error)
  if (!data) throw new Error('Vendor pickup could not be marked collected.')
  return data
}

export async function addOrderNote(order_id: string, note: string) {
  const { error } = await getAdminClient().from('admin_order_notes').insert({ order_id, note, created_by: (await getAdminClient().auth.getUser()).data.user?.id ?? '' })
  assertError(error)
}

function mapAdminInventory(row: CentralRow): AdminInventory {
  const product = row.product ?? {}
  const variant = row.variant ?? {}
  const variantName = variant.option_label ? `${variant.option_label}: ${variant.option_value ?? ''}` : null
  return { ...row, product_name: product.name ?? 'Unknown product', variant_name: variantName } as unknown as AdminInventory
}

export async function listAdminInventory(): Promise<AdminInventory[]> {
  const result = await apiGet<ApiPaged<CentralRow>>(`/admin/inventory${adminQuery({ page: 0, page_size: 100 })}`)
  return (result.items ?? []).map(mapAdminInventory)
}

export async function adjustInventory(id: string, quantity: number, note: string) {
  if (!Number.isInteger(quantity) || quantity < 0) throw new Error('Quantity must be a whole number of zero or more.')
  await apiPost('/admin/inventory/adjust', { inventory_id: id, quantity, note })
}

export async function adjustInventoryBatch(changes: Array<{ inventoryId: string; quantity: number }>, note: string) {
  if (!changes.length || changes.length > 100) throw new Error('Select between 1 and 100 stock records.')
  if (note.trim().length < 2 || note.trim().length > 500) throw new Error('Enter an adjustment reason between 2 and 500 characters.')
  if (changes.some((change) => !change.inventoryId || !Number.isInteger(change.quantity) || change.quantity < 0)) {
    throw new Error('Every stock record needs a valid quantity of zero or more.')
  }
  if (new Set(changes.map((change) => change.inventoryId)).size !== changes.length) {
    throw new Error('Duplicate stock records are not allowed in one adjustment.')
  }

  const result = await apiPost<{ updated?: number }>('/admin/inventory/bulk', {
    adjustments: changes.map((change) => ({ inventory_id: change.inventoryId, quantity: change.quantity, note: note.trim() })),
  })
  if (Number(result?.updated ?? 0) !== changes.length) throw new Error('The stock adjustment was not fully confirmed. Refresh inventory before retrying.')
}


export async function saveAdminProductInventory(productId: string, variantId: string | null, quantity: number, note = 'Product editor stock update') {
  if (!Number.isInteger(quantity) || quantity < 0) throw new Error('Stock must be a whole number of zero or more.')
  await apiPatch(`/admin/products/${productId}/track-inventory`, { track_inventory: true })
  const product = await getCentralProduct(productId)
  if (!product) throw new Error('Product not found. Refresh the list and try again.')
  const reason = note.trim() || 'Admin stock update'
  const inventories = Array.isArray(product.inventories) ? product.inventories : []
  const existing = inventories.find((row: CentralRow) => (row.variant_id ?? null) === (variantId ?? null))
  if (existing?.id) {
    await apiPost('/admin/inventory/adjust', { inventory_id: existing.id, quantity, note: reason })
    return
  }
  await apiPost(`/admin/products/${productId}/inventory`, { product_id: productId, variant_id: variantId, quantity, note: reason })
}

export async function listAdminCustomers(): Promise<AdminCustomer[]> {
  const { data, error } = await getAdminClient().rpc('admin_customer_summary')
  assertError(error)
  return (data ?? []) as AdminCustomer[]
}

export async function listAdminPushRecipients(): Promise<AdminCustomer[]> {
  const { data, error } = await getAdminClient().rpc('admin_push_customer_summary')
  assertError(error)
  return (data ?? []) as AdminCustomer[]
}

export async function listAdminAccountSuspensions(): Promise<AdminAccountSuspension[]> {
  const { data, error } = await getAdminClient().rpc('admin_account_suspensions')
  assertError(error)
  return data ?? []
}

export async function setAdminAccountSuspension(userId: string, action: 'suspend' | 'restore', reason?: string) {
  const { data, error } = await getAdminClient().functions.invoke('admin-account-suspension', { body: { user_id: userId, action, reason } })
  if (error) {
    const message = typeof data === 'object' && data && 'error' in data ? String(data.error) : error.message
    throw new Error(message || 'Account status could not be changed.')
  }
  return data as { ok: boolean; user_id: string; suspended: boolean; email_sent?: boolean }
}

function mapAdminStoreSettings(rows: Array<{ key: string; value: unknown; updated_at?: string }>): AdminStoreSettings {
  const values = Object.fromEntries(rows.map((row) => [row.key, row.value]))
  const optionalSetting = (key: string) => typeof values[key] === 'string' && String(values[key]).trim() ? String(values[key]).trim() : null
  const updatedAt = rows.map((row) => row.updated_at).filter((value): value is string => Boolean(value)).sort().at(-1) ?? new Date(0).toISOString()
  return {
    id: 'default', store_name: String(values['store.name'] ?? 'JTBazar'),
    support_email: optionalSetting('store.support_email'),
    support_phone: optionalSetting('store.support_phone'),
    support_whatsapp: optionalSetting('store.support_whatsapp'),
    delivery_fee: Number(values['store.delivery_fee'] ?? 0), free_delivery_enabled: values['store.free_delivery_enabled'] === true,
    additional_delivery_fee: Number(values['store.additional_delivery_fee'] ?? 0), cod_enabled: values['store.cod_enabled'] !== false,
    return_window_days: Number(values['store.return_window_days'] ?? 7),
    marketplace_hours: values['store.marketplace_hours'] as AdminStoreSettings['marketplace_hours'], updated_at: updatedAt,
  }
}

export async function getAdminStoreSettings(): Promise<AdminStoreSettings> {
  const rows = await apiGet<Array<{ key: string; value: unknown; updated_at?: string }>>('/admin/store-settings')
  return mapAdminStoreSettings(rows)
}

export async function updateAdminStoreSettings(input: {
  store_name: string; support_email: string | null; support_phone: string | null; support_whatsapp: string | null;
  delivery_fee: number; free_delivery_enabled: boolean; additional_delivery_fee: number; cod_enabled: boolean; return_window_days: number;
  marketplace_hours?: Record<string, { enabled: boolean; open: string; close: string; close_day_offset: number }>
}): Promise<AdminStoreSettings> {
  const values: Record<string, unknown> = {
    'store.name': input.store_name, 'store.support_email': input.support_email ?? '', 'store.support_phone': input.support_phone ?? '',
    'store.support_whatsapp': input.support_whatsapp ?? '', 'store.delivery_fee': input.delivery_fee,
    'store.free_delivery_enabled': input.free_delivery_enabled, 'store.additional_delivery_fee': input.additional_delivery_fee,
    'store.cod_enabled': input.cod_enabled, 'store.return_window_days': input.return_window_days,
    ...(input.marketplace_hours ? { 'store.marketplace_hours': input.marketplace_hours } : {}),
  }
  const rows = await apiPatch<Array<{ key: string; value: unknown; updated_at?: string }>>('/admin/store-settings', { values })
  return mapAdminStoreSettings(rows)
}

export type AdminDeliveryPricingSettings = { origin_lat: number | null; origin_lng: number | null; origin_address: string | null; slabs: Array<{ max_km: number; fee: number }>; updated_at: string }

export async function getAdminDeliveryPricingSettings(): Promise<AdminDeliveryPricingSettings> {
  const { data, error } = await (getAdminClient() as any).rpc('admin_get_delivery_pricing_settings')
  assertError(error)
  return data as unknown as AdminDeliveryPricingSettings
}

export async function updateAdminDeliveryPricingSettings(input: { origin_lat: number | null; origin_lng: number | null; origin_address: string | null; slabs: Array<{ max_km: number; fee: number }> }): Promise<AdminDeliveryPricingSettings> {
  const { data, error } = await (getAdminClient() as any).rpc('admin_update_delivery_pricing_settings', { p_origin_lat: input.origin_lat, p_origin_lng: input.origin_lng, p_origin_address: input.origin_address, p_slabs: input.slabs })
  assertError(error)
  return data as unknown as AdminDeliveryPricingSettings
}

export async function getAdminCommissionSettings(): Promise<AdminCommissionSettings> {
  const { data, error } = await (getAdminClient() as any).rpc('admin_get_commission_settings')
  assertError(error)
  return data as AdminCommissionSettings
}

export async function updateAdminCommissionSettings(input: { default_percent: number; category_rates: Record<string, number | null> }): Promise<AdminCommissionSettings> {
  // This RPC replaces the whole category_rates object. Merge with the saved
  // rates so editing one category does not erase the others; an explicit null
  // clears one override and returns that category to the default rate.
  const current = await getAdminCommissionSettings()
  const categoryRates: Record<string, number> = { ...current.category_rates }
  for (const [categoryId, rate] of Object.entries(input.category_rates)) {
    if (rate === null) delete categoryRates[categoryId]
    else categoryRates[categoryId] = rate
  }
  const { data, error } = await (getAdminClient() as any).rpc('admin_update_commission_settings', {
    p_default_percent: input.default_percent,
    p_category_rates: categoryRates,
  })
  assertError(error)
  return data as AdminCommissionSettings
}

export type AdminDeliveryCandidate = {
  id: string
  order_number: string
  customer_name: string
  customer_phone: string
  subtotal: number
  delivery_fee: number
  total: number
  order_status: Database['public']['Tables']['orders']['Row']['order_status']
  created_at: string
  expected_delivery_date: string | null
}

export async function findCustomerDeliveryOrders(orderId: string): Promise<AdminDeliveryCandidate[]> {
  const { data, error } = await (getAdminClient() as any).rpc('admin_find_customer_delivery_orders', { p_order_id: orderId })
  assertError(error)
  return (data ?? []) as AdminDeliveryCandidate[]
}

export async function confirmOrdersWithDeliveryBatch(input: {
  order_ids: string[]
  email_order_ids?: string[]
  ready_item_ids: string[]
  expected_delivery_date: string | null
  delivery_window_start: string | null
  delivery_window_end: string | null
  delivery_note?: string | null
  delivery_fee_override?: number | null
  fee_adjustment_reason?: string | null
  idempotencyKey?: string | null
}): Promise<{ batchId: string; emailSent: boolean }> {
  const client = getAdminClient()
  const { data, error } = await (client as any).rpc('admin_confirm_orders_with_delivery_batch', {
    p_idempotency_key: input.idempotencyKey ?? createAdminIdempotencyKey('order-confirm-batch'),
    p_order_ids: input.order_ids,
    p_ready_item_ids: input.ready_item_ids,
    p_expected_delivery_date: input.expected_delivery_date,
    p_delivery_window_start: input.delivery_window_start,
    p_delivery_window_end: input.delivery_window_end,
    p_delivery_note: input.delivery_note ?? null,
    p_delivery_fee_override: input.delivery_fee_override ?? null,
    p_fee_adjustment_reason: input.fee_adjustment_reason ?? null,
  })
  assertError(error)
  const emailResults = await Promise.all((input.email_order_ids ?? input.order_ids).map((order_id) => client.functions.invoke('commerce-email', {
    body: { event: 'order_status', order_id, status: 'confirmed' },
  })))
  const emailSent = emailResults.every((result) => !result.error && result.data?.sent)
  return { batchId: String(data), emailSent }
}

export async function createFollowupDeliveryBatch(input: {
  order_id: string
  item_ids: string[]
  expected_delivery_date: string | null
  delivery_window_start: string | null
  delivery_window_end: string | null
  delivery_note?: string | null
}): Promise<string> {
  const { data, error } = await (getAdminClient() as any).rpc('admin_create_followup_delivery_batch', {
    p_order_id: input.order_id,
    p_item_ids: input.item_ids,
    p_expected_delivery_date: input.expected_delivery_date,
    p_delivery_window_start: input.delivery_window_start,
    p_delivery_window_end: input.delivery_window_end,
    p_delivery_note: input.delivery_note ?? null,
  })
  assertError(error)
  return String(data)
}

export async function listOrderDeliveryBatches(orderId: string) {
  const { data, error } = await (getAdminClient() as any)
    .from('delivery_batch_orders')
    .select('batch_id, fee_allocated, delivery_batches(id, batch_number, status, delivery_fee, expected_delivery_date, delivery_window_start, delivery_window_end, delivery_note, delivery_batch_items(order_item_id))')
    .eq('order_id', orderId)
    .order('created_at', { ascending: true })
  assertError(error)
  return (data ?? []).map((row: any) => ({
    batch_id: row.batch_id,
    fee_allocated: Number(row.fee_allocated ?? 0),
    ...(Array.isArray(row.delivery_batches) ? row.delivery_batches[0] : row.delivery_batches),
  }))
}

export async function getAdminFoodDeliverySettings(): Promise<AdminFoodDeliverySettings> {
  const { data, error } = await getAdminClient().rpc('admin_get_jtbazar_food_delivery_settings')
  assertError(error)
  return data as unknown as AdminFoodDeliverySettings
}

export async function updateAdminFoodDeliverySettings(input: { hub_lat: number | null; hub_lng: number | null; radius_km: number }): Promise<AdminFoodDeliverySettings> {
  const { data, error } = await getAdminClient().rpc('admin_update_jtbazar_food_delivery_settings', {
    p_hub_lat: input.hub_lat,
    p_hub_lng: input.hub_lng,
    p_radius_km: input.radius_km,
  })
  assertError(error)
  return data as unknown as AdminFoodDeliverySettings
}

export async function listAuditLogs() {
  const { data, error } = await getAdminClient().from('admin_audit_logs').select('id, actor_id, action, entity, entity_id, details, created_at').order('created_at', { ascending: false }).limit(100)
  assertError(error)
  return data ?? []
}

export function asJsonObject(value: Json): Record<string, Json | undefined> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, Json | undefined> : {}
}

export async function listSellerApplications(status = 'all'): Promise<AdminSeller[]> {
  let query = getAdminClient().from('seller_profiles').select('*').order('created_at', { ascending: false }).limit(200)
  if (status !== 'all') query = query.eq('status', status as Database['public']['Tables']['seller_profiles']['Row']['status'])
  const { data, error } = await query
  assertError(error)
  return (data ?? []) as AdminSeller[]
}

export async function getVendorDocumentSignedUrl(
  sellerProfileId: string,
  documentType: 'cnic_front' | 'cnic_back' | 'business_document',
): Promise<string | null> {
  const query = new URLSearchParams({ document_type: documentType })
  const response = await apiGet<{ url: string }>(`/admin/sellers/${encodeURIComponent(sellerProfileId)}/document-url?${query.toString()}`)
  if (!response.url) return null
  return response.url.startsWith('/') ? API_ORIGIN + response.url : response.url
}

export async function reviewSellerApplication(id: string, status: Database['public']['Tables']['seller_profiles']['Row']['status'], reason?: string) {
  const response = await apiPatch<{ seller: AdminSeller; email_delivery: 'queued' | 'not_queued' }>(`/admin/sellers/${encodeURIComponent(id)}/review`, { status, reason })
  return { result: response.seller, email_queued: response.email_delivery === 'queued' }
}

export async function listMarketplaceCases(status = 'all'): Promise<AdminCaseDetail[]> {
  const client = getAdminClient()
  let query = client.from('marketplace_cases').select('*').order('created_at', { ascending: false }).limit(200)
  if (status !== 'all') query = query.eq('status', status as Database['public']['Tables']['marketplace_cases']['Row']['status'])
  const { data, error } = await query
  assertError(error)
  const cases = (data ?? []) as AdminCase[]
  if (!cases.length) return []
  const orderIds = [...new Set(cases.map((item) => item.order_id))]
  const itemIds = [...new Set(cases.map((item) => item.order_item_id).filter((id): id is string => Boolean(id)))]
  const [ordersResult, itemsResult] = await Promise.all([
    client.from('orders').select('id, order_number, customer_name, customer_phone, customer_email, shipping_address_snapshot, total, order_status, created_at').in('id', orderIds),
    itemIds.length ? client.from('order_items').select('id, product_id, product_name_snapshot, sku_snapshot, variant_snapshot, quantity, unit_price, line_total, seller_name_snapshot').in('id', itemIds) : Promise.resolve({ data: [], error: null }),
  ])
  assertError(ordersResult.error); assertError(itemsResult.error)
  const orders = new Map((ordersResult.data ?? []).map((row) => [row.id, row]))
  const orderItems = new Map((itemsResult.data ?? []).map((row) => [row.id, row]))
  const productIds = [...new Set((itemsResult.data ?? []).map((row) => row.product_id).filter((id): id is string => Boolean(id)))]
  const imagesResult = productIds.length ? await client.from('product_images').select('product_id, image_url, storage_path, is_primary, sort_order').in('product_id', productIds).order('sort_order') : { data: [], error: null }
  assertError(imagesResult.error)
  const imageByProduct = new Map<string, string>()
  for (const image of imagesResult.data ?? []) {
    if (imageByProduct.has(image.product_id)) continue
    const url = image.image_url || (image.storage_path ? client.storage.from('product-images').getPublicUrl(image.storage_path).data.publicUrl : '')
    if (url) imageByProduct.set(image.product_id, url)
  }
  return Promise.all(cases.map(async (item) => {
    const orderItem = item.order_item_id ? orderItems.get(item.order_item_id) : undefined
    const signed = item.evidence_path ? await client.storage.from('complaint-evidence').createSignedUrl(item.evidence_path, 600) : null
    return {
      ...item,
      order: orders.get(item.order_id) ?? null,
      order_item: orderItem ?? null,
      product_image_url: orderItem?.product_id ? imageByProduct.get(orderItem.product_id) ?? null : null,
      evidence_url: signed?.data?.signedUrl ?? null,
    }
  }))
}

export async function decideMarketplaceCase(id: string, status: Database['public']['Tables']['marketplace_cases']['Row']['status'], decision: string) {
  const { error } = await getAdminClient().rpc('admin_decide_marketplace_case', { p_case_id: id, p_status: status, p_decision: decision })
  assertError(error)
}

export async function listAdminSupportTickets(): Promise<AdminSupportInboxTicket[]> {
  const client = getAdminClient()
  const [sellerResult, customerResult] = await Promise.all([
    client.from('support_tickets').select('id,created_by,subject,message,status,admin_response,created_at,updated_at').order('updated_at', { ascending: false }).limit(50),
    client.from('customer_support_tickets').select('id,requester_name,requester_email,subject,message,status,admin_response,created_at,updated_at').order('updated_at', { ascending: false }).limit(50),
  ])
  assertError(sellerResult.error); assertError(customerResult.error)
  const sellerUserIds = [...new Set((sellerResult.data ?? []).map((ticket) => ticket.created_by).filter(Boolean))]
  const profilesResult = sellerUserIds.length
    ? await client.from('seller_profiles').select('user_id,shop_name,contact_email').in('user_id', sellerUserIds)
    : { data: [], error: null }
  assertError(profilesResult.error)
  const profilesByUser = new Map((profilesResult.data ?? []).map((profile) => [profile.user_id, profile]))
  const sellerTickets = (sellerResult.data ?? []).map((ticket) => {
    const profile = profilesByUser.get(ticket.created_by)
    return { ...ticket, ticket_kind: 'seller' as const, requester_name: profile?.shop_name ?? 'Seller', requester_email: profile?.contact_email ?? '' }
  })
  return [...sellerTickets, ...(customerResult.data ?? []).map((ticket) => ({ ...ticket, ticket_kind: 'customer' as const }))].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 100)
}

export async function listAdminSellerSupportMessages(ticketId: string): Promise<AdminSupportChatMessage[]> {
  const { data, error } = await getAdminClient().from('support_ticket_messages')
    .select('*').eq('ticket_id', ticketId).order('created_at', { ascending: true }).limit(500)
  assertError(error)
  return data ?? []
}

export async function sendAdminSellerSupportMessage(ticketId: string, message: string): Promise<AdminSupportChatMessage> {
  const client = getAdminClient()
  const { data: { user }, error: authError } = await client.auth.getUser()
  if (authError || !user) throw new Error('Admin sign-in is required to reply.')
  const { data, error } = await client.from('support_ticket_messages')
    .insert({ ticket_id: ticketId, sender_id: user.id, sender_role: 'admin', message: message.trim() })
    .select('*').single()
  assertError(error)
  if (!data) throw new Error('Support reply could not be confirmed.')
  return data
}

export async function listAdminCustomerSupportMessages(ticketId: string): Promise<AdminSupportChatMessage[]> {
  const { data, error } = await (getAdminClient() as any).from('customer_support_messages').select('*').eq('ticket_id', ticketId).order('created_at', { ascending: true }).limit(500)
  assertError(error)
  return (data ?? []) as AdminSupportChatMessage[]
}

export async function sendAdminCustomerSupportMessage(ticketId: string, message: string): Promise<AdminSupportChatMessage> {
  const client = getAdminClient()
  const { data: { user }, error: authError } = await client.auth.getUser()
  if (authError || !user) throw new Error('Admin sign-in is required to reply.')
  const { data, error } = await (client as any).from('customer_support_messages').insert({ ticket_id: ticketId, sender_id: user.id, sender_role: 'admin', message: message.trim() }).select('*').single()
  assertError(error)
  if (!data) throw new Error('Support reply could not be confirmed.')
  return data as AdminSupportChatMessage
}

export async function setAdminSupportTicketStatus(item: AdminSupportInboxTicket, status: AdminSupportInboxTicket['status']): Promise<void> {
  const table = item.ticket_kind === 'seller' ? 'support_tickets' : 'customer_support_tickets'
  const { error } = await getAdminClient().from(table).update({ status, updated_at: new Date().toISOString() }).eq('id', item.id)
  assertError(error)
}

export async function updateAdminSupportTicket(item: AdminSupportInboxTicket, status: AdminSupportInboxTicket['status'], admin_response: string): Promise<boolean> {
  const client = getAdminClient()
  const table = item.ticket_kind === 'seller' ? 'support_tickets' : 'customer_support_tickets'
  const { error } = await client.from(table).update({ status, admin_response: admin_response.trim() || null, updated_at: new Date().toISOString() }).eq('id', item.id)
  assertError(error)
  const { data, error: emailError } = await client.functions.invoke('support-email', { body: { ticket_id: item.id, ticket_kind: item.ticket_kind, event: 'admin_reply' } })
  return !emailError && (data as { sent?: boolean } | null)?.sent === true
}

export async function listAdminHeroes(): Promise<AdminHero[]> {
  const { data, error } = await getAdminClient().from('homepage_heroes').select('*').order('created_at', { ascending: false }).limit(100)
  assertError(error)
  return (data ?? []) as AdminHero[]
}

export async function saveAdminHero(input: Database['public']['Tables']['homepage_heroes']['Insert'], id?: string) {
  const client = getAdminClient()
  const result = id
    ? await client.from('homepage_heroes').update(input).eq('id', id).select().single()
    : await client.from('homepage_heroes').insert(input).select().single()
  assertError(result.error)
  return result.data
}

export async function deleteAdminHero(id: string) {
  const { error } = await getAdminClient().from('homepage_heroes').delete().eq('id', id)
  assertError(error)
}

export async function listAdminPromotions(): Promise<AdminPromotion[]> {
  const { data, error } = await getAdminClient().from('promotions').select('*').order('created_at', { ascending: false }).limit(100)
  assertError(error)
  return (data ?? []) as AdminPromotion[]
}

export async function saveAdminPromotion(input: Database['public']['Tables']['promotions']['Insert'] & { linked_campaign_id?: string | null }, id?: string) {
  const client = getAdminClient()
  const result = id
    ? await client.from('promotions').update(input).eq('id', id).select().single()
    : await client.from('promotions').insert(input).select().single()
  assertError(result.error)
  return result.data
}

/**
 * Review a promotion without touching its placement or targeting fields.
 * Approval/rejection is a metadata-only action: display_position, campaign_type,
 * target_platform, is_platform_wide, seller_id and vendor placement fields must
 * stay exactly as the vendor submitted them.
 */
export async function reviewAdminPromotion(id: string, status: 'approved' | 'rejected', rejectionReason = '') {
  const client = getAdminClient()
  const { data: authData, error: authError } = await client.auth.getUser()
  if (authError) throw new Error(authError.message)
  const adminId = authData.user?.id
  if (!adminId) throw new Error('Administrator sign-in is required to review a campaign.')

  const patch = {
    status,
    reviewed_by: adminId,
    reviewed_at: new Date().toISOString(),
    rejection_reason: status === 'rejected' ? rejectionReason.trim() || null : null,
  }
  const result = await (client as any).from('promotions').update(patch).eq('id', id).select('*').single()
  assertError(result.error)
  return result.data as AdminPromotion
}

export async function deleteAdminPromotion(id: string) {
  const { error } = await getAdminClient().from('promotions').delete().eq('id', id)
  assertError(error)
}

export async function uploadPublicMedia(file: File, folder = "categories"): Promise<string> {
  if (file.size > 8 * 1024 * 1024) throw new Error("Images must be 8 MB or smaller.")
  if (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(file.type)) throw new Error("Choose a JPG, PNG, WebP or AVIF image.")
  const optimizedFile = await compressImageForUpload(file, { maxDimension: 1920, quality: 0.84 })
  const ext = (optimizedFile.name.split(".").pop() || "webp").toLowerCase().replace(/[^a-z0-9]/g, "")
  const uploaded = await apiPost<{ url: string }>('/admin/uploads', {
    bucket: 'product-images',
    file_name: `${folder}/${crypto.randomUUID()}.${ext}`,
    mime_type: optimizedFile.type,
    base64: await fileToBase64(optimizedFile),
    owner_type: 'admin',
  })
  return uploaded.url.startsWith('/') ? `${API_ORIGIN}${uploaded.url}` : uploaded.url
}


export async function listAdminCustomerReviews(): Promise<AdminCustomerReview[]> {
  const { data, error } = await (getAdminClient() as any).rpc('admin_list_customer_reviews')
  assertError(error)
  return (data ?? []) as AdminCustomerReview[]
}

export async function setAdminCustomerReviewStatus(reviewType: 'product' | 'seller', reviewId: string, status: 'approved' | 'rejected' | 'pending'): Promise<void> {
  const { error } = await (getAdminClient() as any).rpc('admin_set_customer_review_status', { p_review_type: reviewType, p_review_id: reviewId, p_status: status })
  assertError(error)
}

export async function setAdminVendorLock(id: string, locked: boolean, reason?: string) {
  return apiPatch<AdminSeller>(`/admin/sellers/${encodeURIComponent(id)}/lock`, { locked, reason })
}

export async function setAdminVendorCommissionEnabled(id: string, enabled: boolean): Promise<{ seller_id: string; commission_enabled: boolean; products_updated: number; changed: boolean }> {
  const { data, error } = await (getAdminClient() as any).rpc('admin_set_vendor_commission', { p_seller_id: id, p_enabled: enabled })
  assertError(error)
  if (!data) throw new Error('Vendor commission setting could not be updated.')
  return data as { seller_id: string; commission_enabled: boolean; products_updated: number; changed: boolean }
}

export async function setAdminVendorProductPublishingPermission(id: string, enabled: boolean): Promise<AdminSeller> {
  const { data, error } = await getAdminClient().rpc<AdminSeller>('admin_set_vendor_product_publishing_permission', { p_seller_id: id, p_enabled: enabled })
  assertError(error)
  if (!data) throw new Error('Vendor publishing permission could not be updated.')
  return data
}


export async function saveDeliveryCollection(orderId: string, amounts: { id: string; amount: number }[], idempotencyKey?: string | null) {
  // The central API updates the existing pending COD payment; never insert a
  // separate payment or claim a local mutation was persisted.
  return collectAdminCod(orderId, {
    amounts,
    idempotencyKey: idempotencyKey ?? createAdminIdempotencyKey('cod-collection'),
  })
}


export async function sendAdminPushTest(userId: string): Promise<{ queued: number }> {
  return apiPost('/admin/push/test', { recipient_user_ids: [userId], title: 'JTBazar test notification', body: 'This is a test notification from JTBazar.' })
}

export async function sendAdminManualNotification(userId: string, title: string, body: string): Promise<void> {
  const cleanTitle = title.trim()
  const cleanBody = body.trim()
  if (!userId) throw new Error('Choose a customer first.')
  if (!cleanTitle || cleanTitle.length > 120) throw new Error('Title is required and must be 120 characters or fewer.')
  if (!cleanBody || cleanBody.length > 500) throw new Error('Message is required and must be 500 characters or fewer.')
  await apiPost('/admin/notifications', { recipient_user_ids: [userId], kind: 'store', title: cleanTitle, body: cleanBody })
}

export async function sendAdminProductBroadcast(
  userIds: string[],
  title: string,
  body: string,
  productId: string,
): Promise<number> {
  const recipients = [...new Set(userIds.filter(Boolean))]
  const cleanTitle = title.trim()
  const cleanBody = body.trim()
  if (!recipients.length) throw new Error('Select at least one customer.')
  if (recipients.length > 5000) throw new Error('Send to no more than 5,000 customers at a time.')
  if (!cleanTitle || cleanTitle.length > 120) throw new Error('Title is required and must be 120 characters or fewer.')
  if (!cleanBody || cleanBody.length > 500) throw new Error('Message is required and must be 500 characters or fewer.')
  if (!productId) throw new Error('Choose a product first.')
  let created = 0
  for (let index = 0; index < recipients.length; index += 500) {
    const result = await apiPost<{ created: number }>('/admin/notifications/broadcast', {
      recipient_user_ids: recipients.slice(index, index + 500), product_id: productId, title: cleanTitle, body: cleanBody,
    })
    created += Number(result.created ?? 0)
  }
  return created
}


export type AdminProductVideo = {
  id: string
  product_id: string
  video_url: string
  storage_path: string
  duration_seconds: number
  file_size_bytes: number
  mime_type: string
  is_active: boolean
  created_at: string
  product_name?: string
}

export async function listAdminProductVideos(page = 0, pageSize = 12): Promise<{ items: AdminProductVideo[]; count: number }> {
  const result = await apiGet<ApiPaged<CentralRow>>(`/admin/product-videos${adminQuery({ page: Math.max(0, page), page_size: pageSize })}`)
  return {
    items: (result.items ?? []).map((row) => ({
      id: String(row.id),
      product_id: String(row.product_id),
      video_url: absoluteMediaUrl(row.url ?? row.video_url) ?? '',
      storage_path: row.storage_key ?? row.storage_path ?? '',
      duration_seconds: Number(row.duration_seconds ?? 0),
      file_size_bytes: Number(row.file_size_bytes ?? 0),
      mime_type: String(row.mime_type ?? ''),
      is_active: row.is_active ?? true,
      created_at: String(row.created_at ?? ''),
      product_name: row.product?.name ?? 'Product unavailable',
    })),
    count: Number(result.count ?? 0),
  }
}

export async function uploadAdminProductVideo(file: File, productId: string, durationSeconds: number): Promise<void> {
  if (!['video/mp4', 'video/webm', 'video/quicktime'].includes(file.type)) throw new Error('Choose an MP4, WebM or MOV video.')
  if (file.size > 20 * 1024 * 1024) throw new Error('Product videos must be 20 MB or smaller.')
  if (!Number.isInteger(durationSeconds) || durationSeconds < 10 || durationSeconds > 60) throw new Error('Video duration must be between 10 and 60 seconds.')
  await apiPost('/admin/product-videos', {
    product_id: productId,
    file_name: `${crypto.randomUUID()}-${file.name}`.slice(0, 180),
    mime_type: file.type,
    base64: await fileToBase64(file),
    duration_seconds: durationSeconds,
  })
}

export async function deleteAdminProductVideo(video: AdminProductVideo): Promise<void> {
  await apiDelete(`/admin/product-videos/${video.id}`)
}



export type AdminPageResult<T> = { items: T[]; count: number }
const ADMIN_PAGE_SIZE = 12

export async function listAdminCategoriesPage(search = '', page = 0, pageSize = ADMIN_PAGE_SIZE): Promise<AdminPageResult<AdminCategory>> {
  const result = await apiGet<ApiPaged<CentralRow>>(`/admin/categories${adminQuery({ search: search.trim(), page, page_size: pageSize })}`)
  return { items: (result.items ?? []) as AdminCategory[], count: Number(result.count ?? 0) }
}

export async function listAdminInventoryPage(search = '', page = 0, pageSize = ADMIN_PAGE_SIZE): Promise<AdminPageResult<AdminInventory>> {
  const result = await apiGet<ApiPaged<CentralRow>>(`/admin/inventory${adminQuery({ search: search.trim(), page, page_size: pageSize })}`)
  return {
    items: (result.items ?? []).map(mapAdminInventory),
    count: Number(result.count ?? 0),
  }
}

export async function listSellerApplicationsPage(status = 'all', search = '', page = 0, pageSize = ADMIN_PAGE_SIZE, businessType = 'all'): Promise<AdminPageResult<AdminSeller>> {
  const result = await apiGet<ApiPaged<CentralRow>>(`/admin/sellers${adminQuery({
    status: status === 'all' ? null : status,
    search: search.trim() || null,
    business_type: businessType === 'all' ? null : businessType,
    page,
    page_size: pageSize,
  })}`)
  return {
    items: (result.items ?? []).map((row) => ({
      ...row,
      contact_email: row.contact_email ?? row.user?.email ?? null,
      phone: row.phone ?? row.user?.phone ?? null,
      owner_full_name: row.owner_full_name ?? row.user?.full_name ?? null,
      commission_enabled: row.commission_enabled !== false,
    })) as AdminSeller[],
    count: Number(result.count ?? 0),
  }
}

export async function listAdminHeroesPage(search = '', page = 0, pageSize = ADMIN_PAGE_SIZE): Promise<AdminPageResult<AdminHero>> {
  let query = getAdminClient().from('homepage_heroes').select('*', { count: 'exact' }).order('created_at', { ascending: false }).range(page * pageSize, page * pageSize + pageSize - 1)
  if (search.trim()) query = query.or(`title.ilike.%${search.trim()}%,subtitle.ilike.%${search.trim()}%`)
  const { data, error, count } = await query
  assertError(error)
  return { items: (data ?? []) as AdminHero[], count: count ?? 0 }
}

export async function listAdminPromotionsPage(search = '', page = 0, pageSize = ADMIN_PAGE_SIZE, vendorOnly = false): Promise<AdminPageResult<AdminPromotion>> {
  const client = getAdminClient() as any
  let query = client.from('promotions').select('*', { count: 'exact' })
    .eq('is_platform_wide', !vendorOnly)
    .order('created_at', { ascending: false })
    .range(page * pageSize, page * pageSize + pageSize - 1)
  if (search.trim()) query = query.or(`title.ilike.%${search.trim()}%,coupon_code.ilike.%${search.trim()}%`)
  const { data, error, count } = await query
  assertError(error)
  const rows = (data ?? []) as AdminPromotion[]
  if (!vendorOnly || rows.length === 0) return { items: rows, count: count ?? 0 }
  const sellerIds = [...new Set(rows.map((row) => row.seller_id).filter(Boolean))] as string[]
  const { data: sellers, error: sellerError } = sellerIds.length
    ? await client.from('seller_profiles').select('id,shop_name,owner_full_name,contact_email,phone').in('id', sellerIds)
    : { data: [], error: null }
  assertError(sellerError)
  const sellerMap = new Map((sellers ?? []).map((seller: any) => [seller.id, seller]))
  return {
    items: rows.map((row) => {
      const seller = sellerMap.get(row.seller_id ?? '') as any
      return {
        ...row,
        vendor_shop_name: seller?.shop_name ?? 'Vendor shop unavailable',
        vendor_owner_name: seller?.owner_full_name ?? null,
        vendor_email: seller?.contact_email ?? null,
        vendor_phone: seller?.phone ?? null,
      }
    }),
    count: count ?? 0,
  }
}

export type AdminAuditFilters = { search?: string; actorId?: string; action?: string; entity?: string; dateFrom?: string; dateTo?: string }
export async function listAdminAuditLogsPage(filters: AdminAuditFilters = {}, page = 0, pageSize = ADMIN_PAGE_SIZE) {
  let query = (getAdminClient() as any).from('admin_audit_logs').select('id, actor_id, action, entity, entity_id, details, created_at', { count: 'exact' }).order('created_at', { ascending: false }).range(page * pageSize, page * pageSize + pageSize - 1)
  const search = filters.search?.trim()
  if (search) query = query.or(`action.ilike.%${search}%,entity.ilike.%${search}%,entity_id.ilike.%${search}%`)
  if (filters.actorId?.trim()) { if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(filters.actorId.trim())) throw new Error('Actor ID must be a valid user UUID.'); query = query.eq('actor_id', filters.actorId.trim()) }
  if (filters.action?.trim()) query = query.eq('action', filters.action.trim())
  if (filters.entity?.trim()) query = query.eq('entity', filters.entity.trim())
  if (filters.dateFrom) query = query.gte('created_at', new Date(filters.dateFrom + 'T00:00:00').toISOString())
  if (filters.dateTo) query = query.lt('created_at', new Date(new Date(filters.dateTo + 'T00:00:00').getTime() + 86400000).toISOString())
  const { data, error, count } = await query
  assertError(error)
  return { items: data ?? [], count: count ?? 0 }
}

export type AdminRefundCase = { id: string; case_kind: string; status: string; reason: string | null }
export type AdminRefundRecord = {
  id: string
  case_id: string | null
  order_id: string
  order_item_id: string | null
  buyer_id: string | null
  amount: number
  method: string
  status: string
  reference: string | null
  admin_note: string | null
  created_at: string
  updated_at?: string
  completed_at?: string | null
  case?: AdminRefundCase | null
  order?: { id: string; order_number: string; customer_name: string; customer_phone: string; payment_status: string } | null
  order_item?: { id: string; product_name_snapshot: string; quantity: number; line_total: number; suborder_id: string | null } | null
  buyer?: { id: string; full_name: string; email: string | null; phone: string | null } | null
  created_by?: { full_name: string; email: string } | null
}
export type AdminRefundEligibleItem = {
  order_item_id: string
  order_id: string
  suborder_id: string | null
  suborder_number: string | null
  owner_type: string | null
  order_number: string
  customer_name: string | null
  customer_phone: string | null
  product_name: string
  seller_id: string | null
  seller_name: string | null
  quantity: number
  cancelled_quantity: number
  customer_line_total: number
  recorded_refund_amount: number
  refundable_amount: number
  cases: AdminRefundCase[]
}
export type AdminFinanceAuditEvent = {
  id: string
  action: string
  entity: string
  entity_id: string
  details: Record<string, unknown>
  created_at: string
  actor?: { full_name: string; email: string } | null
}
export type AdminSettlementBalance = {
  seller_id: string
  shop_name: string
  eligible_items: number
  gross_sales: number
  commission_amount: number
  refund_adjustment: number
  eligible_amount: number
  net_payable: number
  paid_amount: number
  previously_settled: number
}
export type AdminSettlementCandidate = {
  order_item_id: string
  order_id: string
  suborder_id: string | null
  order_number: string
  product_name: string
  seller_id: string | null
  seller_name: string | null
  quantity: number
  gross_amount: number
  commission_amount: number
  refund_adjustment: number
  net_payable: number
  payout_amount: number
  delivered_at: string | null
  total_count?: number
}

export async function listAdminRefundRecordsPage(status = 'all', page = 0, pageSize = ADMIN_PAGE_SIZE, search = '') {
  const response = await apiGet<ApiPaged<AdminRefundRecord>>(`/admin/refunds${adminQuery({ status, page, page_size: pageSize, search })}`)
  return { items: response.items, count: response.count }
}

export async function listAdminRefundEligibleItemsPage(status = 'approved', search = '', page = 0, pageSize = ADMIN_PAGE_SIZE) {
  const response = await apiGet<ApiPaged<AdminRefundEligibleItem>>(`/admin/refunds/eligible-items${adminQuery({ status, search, page, page_size: pageSize })}`)
  return { items: response.items, count: response.count }
}

export async function getAdminRefundDetail(id: string): Promise<AdminRefundRecord> {
  return apiGet<AdminRefundRecord>(`/admin/refunds/${encodeURIComponent(id)}`)
}

export async function getAdminRefundHistory(id: string): Promise<AdminFinanceAuditEvent[]> {
  return apiGet<AdminFinanceAuditEvent[]>(`/admin/refunds/${encodeURIComponent(id)}/history`)
}

export async function listAdminVendorSettlementBalances(): Promise<AdminSettlementBalance[]> {
  return apiGet<AdminSettlementBalance[]>('/admin/settlements/balances')
}

export async function listAdminVendorSettlementCandidates(sellerId: string, page = 0, pageSize = ADMIN_PAGE_SIZE) {
  const response = await apiGet<ApiPaged<AdminSettlementCandidate>>(`/admin/settlements/candidates${adminQuery({ seller_id: sellerId, page, page_size: pageSize })}`)
  return { items: response.items, count: response.count }
}

export async function recordAdminCaseRefund(input: { caseId: string; amount: number; method: string; note: string; reference?: string; idempotencyKey?: string }) {
  const result = await apiPost<AdminRefundRecord>('/admin/refunds', {
    case_id: input.caseId,
    amount: input.amount,
    method: input.method,
    reference: input.reference?.trim() || null,
    note: input.note,
    idempotency_key: input.idempotencyKey ?? createAdminIdempotencyKey('case-refund'),
  })
  return result.id
}

export async function updateAdminRefundStatus(input: { refundId: string; status: 'completed' | 'failed' | 'cancelled'; reference?: string; note?: string }) {
  return apiPatch<AdminRefundRecord>(`/admin/refunds/${encodeURIComponent(input.refundId)}/status`, {
    status: input.status,
    reference: input.reference?.trim() || null,
    note: input.note?.trim() || null,
  })
}

export async function setAdminRefundMethod(input: { refundId: string; method: string; reference?: string }) {
  return apiPatch<AdminRefundRecord>(`/admin/refunds/${encodeURIComponent(input.refundId)}/method`, {
    method: input.method,
    reference: input.reference?.trim() || null,
  })
}

export async function createAdminVendorSettlement(input: { sellerId: string; orderItemIds: string[]; method: string; note: string; reference?: string; idempotencyKey?: string }) {
  const result = await apiPost<CentralRow>('/admin/settlements', {
    seller_id: input.sellerId,
    item_ids: input.orderItemIds,
    method: input.method,
    admin_note: input.note,
    reference: input.reference?.trim() || null,
    idempotency_key: input.idempotencyKey ?? createAdminIdempotencyKey('vendor-settlement'),
  })
  return String(result.id)
}

export type AdminSettlementBatch = {
  id: string
  seller_id: string
  shop_name: string
  amount: number
  method: string
  reference: string | null
  admin_note: string | null
  status: string
  paid_at: string
  created_at?: string
  created_by?: { full_name: string; email: string } | null
  items?: AdminSettlementLedgerItem[]
}
export async function listAdminVendorSettlementBatchesPage(page = 0, pageSize = 12) {
  const response = await apiGet<ApiPaged<CentralRow>>(`/admin/settlements/batches${adminQuery({ page, page_size: pageSize })}`)
  return {
    items: response.items.map((row) => ({ ...row, shop_name: row.seller?.shop_name ?? 'Vendor' })) as AdminSettlementBatch[],
    count: response.count,
  }
}

export async function getAdminSettlementDetail(id: string): Promise<AdminSettlementBatch> {
  return apiGet<AdminSettlementBatch>(`/admin/settlements/batches/${encodeURIComponent(id)}`)
}

export async function getAdminSettlementHistory(id: string): Promise<AdminFinanceAuditEvent[]> {
  return apiGet<AdminFinanceAuditEvent[]>(`/admin/settlements/batches/${encodeURIComponent(id)}/history`)
}

export type AdminSettlementLedgerItem = {
  id: string
  batch_id: string
  seller_id: string
  shop_name: string
  order_id: string
  order_number: string
  product_name_snapshot: string
  quantity: number
  gross_amount: number
  commission_amount: number
  refund_adjustment?: number
  payout_amount: number
  created_at: string
}
export async function listAdminVendorSettlementItemsPage(page = 0, pageSize = 12) {
  const response = await apiGet<ApiPaged<CentralRow>>(`/admin/settlements/items${adminQuery({ page, page_size: pageSize })}`)
  return { items: response.items.map((row) => ({ ...row, order_number: row.order?.order_number ?? row.order_id, shop_name: row.seller?.shop_name ?? 'Vendor' })) as AdminSettlementLedgerItem[], count: response.count }
}

export type AdminVendorBannerRequest = Record<string, any>
export async function getAdminMarketingOverview(): Promise<Record<string, number | string>> {
  return apiGet('/admin/marketing/overview')
}
export async function listAdminVendorBannerRequests(status?: string): Promise<AdminVendorBannerRequest[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : ''
  const response = await apiGet<{ requests: AdminVendorBannerRequest[] }>(`/admin/vendor-banner-requests${query}`)
  return response.requests
}
export async function reviewAdminVendorBannerRequest(id: string, status: 'under_review' | 'approved' | 'rejected' | 'changes_requested', reason?: string) {
  return apiPost(`/admin/vendor-banner-requests/${encodeURIComponent(id)}/review`, { status, reason })
}
