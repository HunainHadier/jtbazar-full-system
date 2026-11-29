import { getAdminClient } from '../../lib/adminClient'
import { apiDelete, apiPatch, apiPost } from '../../lib/apiClient'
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
export type AdminStoreSettings = Database['public']['Tables']['store_settings']['Row']
export type AdminFoodDeliverySettings = { hub_lat: number | null; hub_lng: number | null; radius_km: number; updated_at: string }
export type AdminCommissionSettings = { default_percent: number; category_rates: Record<string, number>; updated_at: string | null }
export type AdminNotification = Database['public']['Tables']['notifications']['Row']
export type AdminSupportTicket = Database['public']['Tables']['support_tickets']['Row']
export type AdminSupportInboxTicket = { id: string; ticket_kind: 'seller' | 'customer'; requester_name: string; requester_email: string; subject: string; message: string; status: 'open' | 'in_progress' | 'resolved'; admin_response: string | null; created_at: string; updated_at: string }
export type AdminSupportChatMessage = { id: string; ticket_id: string; sender_id: string; sender_role: 'seller' | 'customer' | 'admin'; message: string; created_at: string }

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

function getProductImageBucket(storagePath: string, productId: string): 'product-images' | 'product-drafts' {
  // Vendor uploads may use either <user-id>/<product-id>/<file> (legacy)
  // or <product-id>/<user-id>/<file> (current vendor flow). Admin drafts
  // use <product-id>/<file>. Detect both vendor layouts before assuming draft.
  const segments = storagePath.split('/').filter(Boolean)
  return (segments[0] === productId && segments.length >= 3)
    || segments[1] === productId
    ? 'product-images'
    : 'product-drafts'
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
  const client = getAdminClient()
  const [{ data, error }, countResult] = await Promise.all([
    client.rpc('admin_list_products_page', { p_search: search.trim(), p_seller_id: sellerId, p_moderation_status: moderationStatus, p_page: page, p_page_size: pageSize, p_platform_only: platformOnly, p_category_id: categoryId }),
    client.rpc('admin_count_products_page', { p_search: search.trim(), p_seller_id: sellerId, p_moderation_status: moderationStatus, p_platform_only: platformOnly, p_category_id: categoryId }),
  ])
  assertError(error); assertError(countResult.error)
  const rows = (data ?? []) as Database['public']['Tables']['products']['Row'][]
  if (rows.length === 0) return { items: [], count: Number(countResult.data ?? 0) }

  const productIds = rows.map((row) => row.id)
  const categoryIds = [...new Set(rows.map((row) => row.category_id).filter((id): id is string => Boolean(id)))]
  const sellerIds = [...new Set(rows.map((row) => row.seller_id).filter((id): id is string => Boolean(id)))]
  const [categoriesResult, inventoryResult, imagesResult, sellersResult] = await Promise.all([
    categoryIds.length ? client.from('categories').select('id, name').in('id', categoryIds) : Promise.resolve({ data: [], error: null }),
    client.from('product_inventory').select('product_id, quantity').in('product_id', productIds).limit(1000),
    client.from('product_images').select('product_id, image_url, storage_path, is_primary, sort_order').in('product_id', productIds).order('sort_order').limit(1000),
    sellerIds.length ? client.from('seller_profiles').select('id, shop_name').in('id', sellerIds) : Promise.resolve({ data: [], error: null }),
  ])
  assertError(categoriesResult.error); assertError(inventoryResult.error); assertError(imagesResult.error); assertError(sellersResult.error)

  const categoryNames = new Map((categoriesResult.data ?? []).map((category) => [category.id, category.name]))
  const sellerNames = new Map((sellersResult.data ?? []).map((seller) => [seller.id, seller.shop_name]))
  const inventoryTotals = new Map<string, number>()
  for (const row of inventoryResult.data ?? []) inventoryTotals.set(row.product_id, (inventoryTotals.get(row.product_id) ?? 0) + (row.quantity ?? 0))
  const imagesByProduct = new Map<string, { image_url: string | null; storage_path: string | null; is_primary: boolean | null }[]>()
  for (const image of imagesResult.data ?? []) {
    const list = imagesByProduct.get(image.product_id) ?? []
    list.push(image)
    imagesByProduct.set(image.product_id, list)
  }
  const items = await Promise.all(rows.map(async (row) => {
    const images = imagesByProduct.get(row.id) ?? []
    const primary = images.find((image) => image.is_primary) ?? images[0]
    let imageUrl = primary?.image_url ?? null
    if (!imageUrl && primary?.storage_path) {
      const bucket = getProductImageBucket(primary.storage_path, row.id)
      if (bucket === 'product-images') imageUrl = client.storage.from(bucket).getPublicUrl(primary.storage_path).data.publicUrl
      else {
        const signed = await client.storage.from(bucket).createSignedUrl(primary.storage_path, 600)
        imageUrl = signed.data?.signedUrl ?? null
      }
    }
    return { ...row, category: row.category_id ? { name: categoryNames.get(row.category_id) ?? 'Unassigned' } : null, inventory: inventoryTotals.get(row.id) ?? 0, image_url: imageUrl, seller_name: row.seller_id ? sellerNames.get(row.seller_id) ?? null : null }
  }))
  return { items, count: Number(countResult.data ?? 0) }
}

export async function listAdminCategories(): Promise<AdminCategory[]> {
  const { data, error } = await getAdminClient().from('categories').select('id, parent_id, name, slug, description, eyebrow, image_url, is_active, is_coming_soon, is_food_category, sort_order, seo_title, seo_description, created_at, updated_at').order('sort_order').order('name').limit(200)
  assertError(error)
  return (data ?? []) as AdminCategory[]
}

export async function saveCategory(input: Database['public']['Tables']['categories']['Insert'], id?: string) {
  const client = getAdminClient()
  const result = id ? await client.from('categories').update(input).eq('id', id).select().single() : await client.from('categories').insert(input).select().single()
  assertError(result.error)
  return result.data
}

export async function saveProduct(input: Database['public']['Tables']['products']['Insert'], id?: string) {
  const client = getAdminClient()
  // The shared project deliberately removes table-level SELECT from products.
  // Do not ask PostgREST to return the mutated row; that requires SELECT grants
  // for the representation and fails even when the admin UPDATE/INSERT is valid.
  const productId = id ?? crypto.randomUUID()
  const result = id
    ? await client.from('products').update(input).eq('id', id)
    : await client.from('products').insert({ ...input, id: productId })
  assertError(result.error)
  // Verify the exact record instead of searching the capped admin_list_products
  // RPC; a slug collision or a full 200-row page must never hide the result.
  const savedProducts = await client.rpc('admin_get_product_by_id', { p_product_id: productId })
  assertError(savedProducts.error)
  const saved = (savedProducts.data ?? []).find((row) => row.id === productId)
  if (!saved) throw new Error('Product changes could not be verified after saving.')
  return { id: saved.id, publication_status: saved.publication_status }
}

export async function getAdminProductEditor(id: string) {
  const client = getAdminClient()
  const [products, variants, images, inventory] = await Promise.all([
    client.rpc('admin_get_product_by_id', { p_product_id: id }),
    client.from('product_variants').select('id, product_id, option_label, option_value, sku, price_override, attributes, image_url, is_active, sort_order, created_at, updated_at').eq('product_id', id).order('sort_order').limit(100),
    client.from('product_images').select('id, product_id, image_url, storage_path, alt_text, sort_order, is_primary, created_at').eq('product_id', id).order('sort_order').limit(100),
    client.from('product_inventory').select('id, variant_id, quantity, low_stock_threshold, updated_at').eq('product_id', id).limit(200),
  ])
  assertError(products.error); assertError(variants.error); assertError(images.error); assertError(inventory.error)
  const productRow = (products.data ?? []).find((row) => row.id === id)
  if (!productRow) return null
  const [seller, category] = await Promise.all([
    productRow.seller_id ? client.from('seller_profiles').select('id, shop_name, slug, status, user_id').eq('id', productRow.seller_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    productRow.category_id ? client.from('categories').select('id, name, slug').eq('id', productRow.category_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ])
  assertError(seller.error); assertError(category.error)
  const mappedImages = await Promise.all((images.data ?? []).map(async (image) => {
    if (image.image_url) return { ...image, display_url: image.image_url }
    if (!image.storage_path) return { ...image, display_url: null }
    const bucket = getProductImageBucket(image.storage_path, id)
    if (bucket === 'product-images') return { ...image, display_url: client.storage.from(bucket).getPublicUrl(image.storage_path).data.publicUrl }
    const signed = await client.storage.from(bucket).createSignedUrl(image.storage_path, 600)
    return { ...image, display_url: signed.data?.signedUrl ?? null }
  }))
  return { product: productRow, variants: (variants.data ?? []) as AdminVariant[], images: mappedImages, inventory: inventory.data ?? [], seller: seller.data, category: category.data }
}

export async function saveProductVariant(input: Database['public']['Tables']['product_variants']['Insert'], id?: string) {
  const client = getAdminClient()
  const result = id ? await client.from('product_variants').update(input).eq('id', id).select().single() : await client.from('product_variants').insert(input).select().single()
  assertError(result.error)
  return result.data
}

export async function deleteProductVariant(id: string) {
  const { error } = await getAdminClient().from('product_variants').delete().eq('id', id)
  assertError(error)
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
    const { data, error: verifyError } = await getAdminClient().rpc('admin_get_product_by_id', { p_product_id: productId })
    assertError(verifyError)
    return (data ?? []).some((row) => row.id === productId && Number(row.discount_percent) === discountPercent) ? productId : null
  }))
  if (verified.filter(Boolean).length !== ids.length) throw new Error('The deal update could not be verified for every selected product. Refresh the list before retrying.')
}


export async function setAdminProductFeatured(productId: string, featured: boolean): Promise<void> {
  const { error } = await getAdminClient().from('products').update({ is_featured: featured }).eq('id', productId)
  assertError(error)
  const { data, error: verifyError } = await getAdminClient().rpc('admin_get_product_by_id', { p_product_id: productId })
  assertError(verifyError)
  const row = (data ?? []).find((item) => item.id === productId)
  if (!row || Boolean(row.is_featured) !== featured) throw new Error('Featured status could not be verified. Refresh and check the product.')
}

export async function updateProductStatus(id: string, publication_status: Database['public']['Tables']['products']['Row']['publication_status']) {
  // Central media records are already public; publishing only changes the
  // product's publication state.
  await apiPatch(`/admin/products/${id}/status`, { publication_status })
}

export async function moderateProduct(id: string, status: Database['public']['Tables']['products']['Row']['moderation_status'], reason?: string) {
  const { error } = await getAdminClient().rpc('admin_moderate_product', { p_product_id: id, p_status: status, p_reason: reason ?? null })
  assertError(error)
}

export async function listAdminProductDeletionRequests(): Promise<AdminProductDeletionRequest[]> {
  const { data, error } = await getAdminClient().rpc('admin_list_product_deletion_requests')
  assertError(error)
  return data ?? []
}

export async function deleteAdminProductPermanently(productId: string): Promise<void> {
  // Database DELETE cascades through product_images, variants and videos.
  // Storage cleanup triggers enqueue every linked object; the scheduled worker
  // removes the files with retries so DB deletion never leaves orphaned media.
  const { error } = await getAdminClient().rpc('admin_delete_product', { p_product_id: productId })
  assertError(error)
}

export async function deleteAdminProductDeletionRequest(requestId: string): Promise<void> {
  const { error } = await (getAdminClient() as any).from('product_deletion_requests').delete().eq('id', requestId)
  assertError(error)
}

export async function reviewAdminProductDeletion(requestId: string, approve: boolean, note?: string): Promise<void> {
  if (!approve && (note ?? '').trim().length < 3) throw new Error('A reason is required when declining a deletion request.')
  const { error } = await getAdminClient().rpc('admin_review_product_deletion', {
    p_request_id: requestId, p_approve: approve, p_admin_note: note?.trim() || null,
  })
  assertError(error)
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
  const client = getAdminClient()
  const { data: currentImages, error: currentImagesError } = await client.from('product_images')
    .select('id, is_primary')
    .eq('product_id', productId)
    .order('sort_order', { ascending: true })
    .limit(100)
  assertError(currentImagesError)
  const previousPrimary = currentImages?.find((image) => image.is_primary)
  await uploadCentralProductImage(productId, file, true)
  if (previousPrimary) await apiDelete(`/admin/products/images/${previousPrimary.id}`)
}

export async function deleteAdminProductImage(imageId: string, productId: string) {
  const client = getAdminClient()
  const { data: image, error: readError } = await client
    .from('product_images')
    .select('id, product_id, is_primary')
    .eq('id', imageId)
    .eq('product_id', productId)
    .maybeSingle()
  assertError(readError)
  if (!image) throw new Error('This product image no longer exists. Refresh and try again.')

  await apiDelete(`/admin/products/images/${imageId}`)

  const { data: remaining, error: remainingError } = await client
    .from('product_images')
    .select('id, is_primary')
    .eq('product_id', productId)
    .order('sort_order', { ascending: true })
    .limit(20)
  assertError(remainingError)
  if (remaining?.length && !remaining.some((row) => row.is_primary)) {
    await apiPatch('/admin/products/images/sort', { ids: remaining.map((row) => row.id) })
  }
}

export async function uploadAdditionalProductImage(productId: string, file: File, draft = true) {
  void draft
  if (file.size > 10 * 1024 * 1024) throw new Error('Product images must be 10 MB or smaller.')
  const client = getAdminClient()
  const { data: images, error: imagesError } = await client.from('product_images').select('id, is_primary').eq('product_id', productId).order('sort_order', { ascending: false }).limit(100)
  assertError(imagesError)
  await uploadCentralProductImage(productId, file, !images?.length)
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
  if (status === 'waiting_vendor') query = query.in('order_status', ['confirmed', 'partially_delivered'])
  else if (status === 'ready_for_delivery') query = query.in('order_status', ['confirmed', 'processing'])
  else if (status !== 'all') query = query.eq('order_status', status as Database['public']['Tables']['orders']['Row']['order_status'])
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
  if (status === 'waiting_vendor') query = query.in('order_status', ['confirmed', 'partially_delivered'])
  else if (status === 'ready_for_delivery') query = query.in('order_status', ['confirmed', 'processing'])
  else if (status !== 'all') query = query.eq('order_status', status as Database['public']['Tables']['orders']['Row']['order_status'])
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

export type AdminDeliveryTiming = { expected_delivery_date: string; delivery_window_start?: string | null; delivery_window_end?: string | null; delivery_note?: string | null }

export async function updateOrder(id: string, order_status: Database['public']['Tables']['orders']['Row']['order_status'], deliveryTiming?: AdminDeliveryTiming, paymentStatus?: 'paid' | 'pending') {
  const client = getAdminClient()
  if (order_status === 'delivered') {
    // Delivery completion is exclusively owned by the delivery-batch/driver workflow.
    // Preserve the existing COD collection behavior by updating payment status only.
    if (paymentStatus) {
      const { error } = await client.from('orders').update({ payment_status: paymentStatus }).eq('id', id)
      assertError(error)
    }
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
      p_order_id: id, p_decision: 'confirmed', p_note: 'Confirmed after marketplace phone verification.',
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

export async function rejectAdminOrder(id: string) {
  const client = getAdminClient()
  const { error } = await (client as any).rpc('admin_confirm_customer_order', {
    p_order_id: id,
    p_decision: 'not_reachable',
    p_note: 'Order rejected after customer confirmation attempt.',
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

export async function markAdminVendorPickedUp(pickupId: string) {
  const { data, error } = await (getAdminClient() as any).rpc('admin_mark_vendor_picked_up', {
    p_pickup_id: pickupId,
  })
  assertError(error)
  if (!data) throw new Error('Vendor pickup could not be marked collected.')
  return data
}

export async function addOrderNote(order_id: string, note: string) {
  const { error } = await getAdminClient().from('admin_order_notes').insert({ order_id, note, created_by: (await getAdminClient().auth.getUser()).data.user?.id ?? '' })
  assertError(error)
}

export async function listAdminInventory(): Promise<AdminInventory[]> {
  const { data, error } = await getAdminClient().from('product_inventory').select('id, product_id, variant_id, quantity, low_stock_threshold, updated_at, products(name), product_variants(option_label, option_value)').order('updated_at', { ascending: false }).limit(100)
  assertError(error)
  return (data ?? []).map((row) => {
    const product = Array.isArray(row.products) ? row.products[0] : row.products
    const variant = Array.isArray(row.product_variants) ? row.product_variants[0] : row.product_variants
    return { ...row, product_name: product?.name ?? 'Unknown product', variant_name: variant ? `${variant.option_label}: ${variant.option_value}` : null } as unknown as AdminInventory
  })
}

export async function adjustInventory(id: string, quantity: number, note: string) {
  if (!Number.isInteger(quantity) || quantity < 0) throw new Error('Quantity must be a whole number of zero or more.')
  const { error } = await getAdminClient().rpc('admin_adjust_inventory', { p_inventory_id: id, p_new_quantity: quantity, p_note: note })
  assertError(error)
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

  const payload = changes.map((change) => ({ inventory_id: change.inventoryId, quantity: change.quantity }))
  const normalizedNote = note.trim()

  // The batch RPC stays dormant until the migration is confirmed and enabled.
  if (!reconciledRpcsEnabled()) {
    for (const change of payload) await adjustInventory(change.inventory_id, change.quantity, normalizedNote)
    return
  }

  const { data, error } = await (getAdminClient() as any).rpc('admin_adjust_inventory_batch', {
    p_changes: payload as unknown as Json,
    p_note: normalizedNote,
  })
  if (error) {
    if (isMissingRpcError(error)) {
      for (const change of payload) await adjustInventory(change.inventory_id, change.quantity, normalizedNote)
      return
    }
    throw error
  }
  const affectedCount = Number(data?.[0]?.affected_count ?? 0)
  if (affectedCount !== payload.length) throw new Error('The stock adjustment was not fully confirmed. Refresh inventory before retrying.')
}


export async function saveAdminProductInventory(productId: string, variantId: string | null, quantity: number, note = 'Product editor stock update') {
  if (!Number.isInteger(quantity) || quantity < 0) throw new Error('Stock must be a whole number of zero or more.')
  const client = getAdminClient()
  const { error: trackingError } = await client.from('products').update({ track_inventory: true }).eq('id', productId)
  assertError(trackingError)
  let query = client.from('product_inventory').select('id').eq('product_id', productId)
  query = variantId ? query.eq('variant_id', variantId) : query.is('variant_id', null)
  const { data: existing, error: lookupError } = await query.maybeSingle()
  assertError(lookupError)
  const reason = note.trim() || 'Admin stock update'
  if (existing?.id) {
    const { error } = await client.rpc('admin_adjust_inventory', { p_inventory_id: existing.id, p_new_quantity: quantity, p_note: reason })
    assertError(error)
    return
  }
  if (reconciledRpcsEnabled()) {
    const { error: createError } = await (client as any).rpc('admin_create_inventory_with_note', {
      p_product_id: productId,
      p_variant_id: variantId,
      p_quantity: quantity,
      p_note: reason,
      p_low_stock_threshold: 5,
    })
    if (!createError) return
    if (!isMissingRpcError(createError)) throw createError
  }

  // Create the record at zero first, then apply the quantity through the RPC.
  // The inventory trigger reads the RPC's reason; a direct insert with the final
  // quantity would silently discard the admin's note.
  const created = await client.from('product_inventory').insert({ product_id: productId, variant_id: variantId, quantity: 0, low_stock_threshold: 5 }).select('id').maybeSingle()
  assertError(created.error)
  if (!created.data?.id) throw new Error('The new stock record could not be confirmed.')
  const { error: adjustError } = await client.rpc('admin_adjust_inventory', { p_inventory_id: created.data.id, p_new_quantity: quantity, p_note: reason })
  if (adjustError) {
    await client.from('product_inventory').delete().eq('id', created.data.id)
    throw new Error(adjustError.message)
  }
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

export async function getAdminStoreSettings(): Promise<AdminStoreSettings> {
  const { data, error } = await (getAdminClient() as any)
    .from('store_settings')
    .select('id, store_name, support_email, support_phone, support_whatsapp, delivery_fee, free_delivery_enabled, additional_delivery_fee, cod_enabled, return_window_days, marketplace_hours, updated_at')
    .eq('id', 'default')
    .single()
  assertError(error)
  return data as AdminStoreSettings
}

export async function updateAdminStoreSettings(input: {
  store_name: string
  support_email: string | null
  support_phone: string | null
  support_whatsapp: string | null
  delivery_fee: number
  free_delivery_enabled: boolean
  additional_delivery_fee: number
  cod_enabled: boolean
  return_window_days: number
  marketplace_hours?: Record<string, { enabled: boolean; open: string; close: string; close_day_offset: number }>
}): Promise<AdminStoreSettings> {
  const { data, error } = await (getAdminClient() as any).rpc('admin_update_store_settings', { p_settings: input })
  assertError(error)
  return data as AdminStoreSettings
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
}): Promise<{ batchId: string; emailSent: boolean }> {
  const client = getAdminClient()
  const { data, error } = await (client as any).rpc('admin_confirm_orders_with_delivery_batch', {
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
  const { data, error } = await getAdminClient().functions.invoke('vendor-document-access', {
    body: { seller_profile_id: sellerProfileId, document_type: documentType },
  })
  if (error || !data?.signed_url) return null
  return data.signed_url as string
}

export async function reviewSellerApplication(id: string, status: Database['public']['Tables']['seller_profiles']['Row']['status'], reason?: string) {
  const { data, error } = await getAdminClient().rpc('admin_review_seller', { p_seller_id: id, p_status: status, p_reason: reason ?? null })
  assertError(error)
  if (status === 'approved' || status === 'rejected') {
    const event = status === 'approved' ? 'seller_approved' : 'seller_rejected'
    const { data: emailData, error: emailError } = await getAdminClient().functions.invoke('commerce-email', {
      body: { event, seller_profile_id: id },
    })
    return {
      result: data,
      email_sent: !emailError && (emailData as { sent?: boolean } | null)?.sent === true,
      email_error: emailError?.message ?? ((emailData as { error?: string } | null)?.error ?? null),
    }
  }
  return { result: data, email_sent: true }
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

export async function saveAdminPromotion(input: Database['public']['Tables']['promotions']['Insert'], id?: string) {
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
  const client = getAdminClient()
  const optimizedFile = await compressImageForUpload(file, { maxDimension: 1920, quality: 0.84 })
  const ext = (optimizedFile.name.split(".").pop() || "webp").toLowerCase().replace(/[^a-z0-9]/g, "")
  const path = `${folder}/${crypto.randomUUID()}.${ext}`
  const upload = await client.storage.from("product-images").upload(path, optimizedFile, { upsert: false, contentType: optimizedFile.type, cacheControl: '31536000' })
  assertError(upload.error)
  const { data } = client.storage.from("product-images").getPublicUrl(path)
  return data.publicUrl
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
  const { data, error } = await getAdminClient().rpc<AdminSeller>('admin_set_vendor_lock', { p_seller_id: id, p_locked: locked, p_reason: reason ?? null })
  assertError(error)
  return data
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


export async function saveDeliveryCollection(orderId: string, amounts: { id: string; amount: number }[]) {
  const client = getAdminClient() as any
  for (const item of amounts) {
    if (!Number.isFinite(item.amount) || item.amount < 0) throw new Error('Enter a valid collected amount for every product.')
    const { error } = await client.from('order_items').update({ collected_amount: item.amount, collected_at: new Date().toISOString() }).eq('id', item.id).eq('order_id', orderId)
    assertError(error)
  }
}


export async function sendAdminPushTest(userId: string): Promise<{ success: boolean; sent: number; failed: number; message?: string }> {
  const { data, error } = await getAdminClient().functions.invoke('firebase-push-notifications', {
    body: { action: 'admin_test', user_id: userId },
  })
  if (error) {
    const detail = typeof data === 'object' && data && 'error' in data ? String(data.error) : error.message
    throw new Error(detail || 'Test push could not be sent.')
  }
  return data as { success: boolean; sent: number; failed: number; message?: string }
}

export async function sendAdminManualNotification(userId: string, title: string, body: string): Promise<void> {
  const cleanTitle = title.trim()
  const cleanBody = body.trim()
  if (!userId) throw new Error('Choose a customer first.')
  if (!cleanTitle || cleanTitle.length > 120) throw new Error('Title is required and must be 120 characters or fewer.')
  if (!cleanBody || cleanBody.length > 500) throw new Error('Message is required and must be 500 characters or fewer.')
  const { error } = await getAdminClient().from('notifications').insert({
    user_id: userId,
    kind: 'store',
    title: cleanTitle,
    body: cleanBody,
  })
  assertError(error)
}

export async function sendAdminProductBroadcast(
  userIds: string[],
  title: string,
  body: string,
  imageUrl: string,
  linkUrl: string,
  productId: string,
): Promise<number> {
  const recipients = [...new Set(userIds.filter(Boolean))]
  const cleanTitle = title.trim()
  const cleanBody = body.trim()
  if (!recipients.length) throw new Error('Select at least one customer.')
  if (recipients.length > 5000) throw new Error('Send to no more than 5,000 customers at a time.')
  if (!cleanTitle || cleanTitle.length > 120) throw new Error('Title is required and must be 120 characters or fewer.')
  if (!cleanBody || cleanBody.length > 500) throw new Error('Message is required and must be 500 characters or fewer.')
  if (!/^https:\/\//i.test(imageUrl)) throw new Error('A public HTTPS product image is required.')
  if (!/^https:\/\//i.test(linkUrl)) throw new Error('A valid HTTPS product link is required.')
  if (!productId) throw new Error('Choose a product first.')

  const client = getAdminClient() as any
  for (let index = 0; index < recipients.length; index += 100) {
    const rows = recipients.slice(index, index + 100).map((user_id) => ({
      user_id,
      kind: 'store',
      title: cleanTitle,
      body: cleanBody,
      image_url: imageUrl,
      link_url: linkUrl,
    }))
    const { error } = await client.from('notifications').insert(rows)
    assertError(error)
  }
  return recipients.length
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
  const client = getAdminClient() as any
  const from = Math.max(0, page) * pageSize
  const { data, error, count } = await client.from('product_videos')
    .select('id,product_id,video_url,storage_path,duration_seconds,file_size_bytes,mime_type,is_active,created_at,products(name)', { count: 'exact' })
    .order('created_at', { ascending: false }).range(from, from + pageSize - 1)
  assertError(error)
  // Reuse the exact count returned with the paged rows instead of issuing a
  // second identical head query on every page load.
  return { items: (data ?? []).map((row: any) => ({ ...row, product_name: row.products?.name ?? 'Product unavailable' })), count: count ?? 0 }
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
  let query = getAdminClient().from('categories').select('id, parent_id, name, slug, description, eyebrow, image_url, is_active, is_coming_soon, is_food_category, sort_order, seo_title, seo_description, created_at, updated_at', { count: 'exact' })
    .order('sort_order').order('name').range(page * pageSize, page * pageSize + pageSize - 1)
  if (search.trim()) query = query.or(`name.ilike.%${search.trim().replace(/[,%()]/g, ' ')}%,slug.ilike.%${search.trim().replace(/[,%()]/g, ' ')}%`)
  const { data, error, count } = await query
  assertError(error)
  return { items: (data ?? []) as AdminCategory[], count: count ?? 0 }
}

export async function listAdminInventoryPage(search = '', page = 0, pageSize = ADMIN_PAGE_SIZE): Promise<AdminPageResult<AdminInventory>> {
  let query = getAdminClient().from('product_inventory')
    .select('id, product_id, variant_id, quantity, low_stock_threshold, updated_at, products!inner(name), product_variants(option_label, option_value)', { count: 'exact' })
    .order('updated_at', { ascending: false }).range(page * pageSize, page * pageSize + pageSize - 1)
  if (search.trim()) query = query.ilike('products.name', `%${search.trim()}%`)
  const { data, error, count } = await query
  assertError(error)
  const items = (data ?? []).map((row: any) => {
    const product = Array.isArray(row.products) ? row.products[0] : row.products
    const variant = Array.isArray(row.product_variants) ? row.product_variants[0] : row.product_variants
    return { ...row, product_name: product?.name ?? 'Unknown product', variant_name: variant ? `${variant.option_label}: ${variant.option_value}` : null } as AdminInventory
  })
  return { items, count: count ?? 0 }
}

export async function listSellerApplicationsPage(status = 'all', search = '', page = 0, pageSize = ADMIN_PAGE_SIZE): Promise<AdminPageResult<AdminSeller>> {
  let query = getAdminClient().from('seller_profiles').select('*', { count: 'exact' }).order('created_at', { ascending: false }).range(page * pageSize, page * pageSize + pageSize - 1)
  if (status !== 'all') query = query.eq('status', status as Database['public']['Tables']['seller_profiles']['Row']['status'])
  if (search.trim()) query = query.or(`shop_name.ilike.%${search.trim()}%,contact_email.ilike.%${search.trim()}%,phone.ilike.%${search.trim()}%`)
  const { data, error, count } = await query
  assertError(error)
  return { items: (data ?? []) as AdminSeller[], count: count ?? 0 }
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

export type AdminRefundRecord = { id: string; case_id: string | null; order_id: string; amount: number; method: string; status: string; reference: string | null; admin_note: string; created_at: string }
export type AdminSettlementBalance = { seller_id: string; shop_name: string; eligible_items: number; eligible_amount: number; paid_amount: number }
export type AdminSettlementCandidate = { order_item_id: string; order_id: string; order_number: string; product_name: string; quantity: number; gross_amount: number; commission_amount: number; payout_amount: number; delivered_at: string | null; total_count: number }

export async function listAdminRefundRecordsPage(status = 'all', page = 0, pageSize = ADMIN_PAGE_SIZE) {
  let query = (getAdminClient() as any).from('admin_refund_records')
    .select('id,case_id,order_id,amount,method,status,reference,admin_note,created_at', { count: 'exact' })
    .order('created_at', { ascending: false }).range(page * pageSize, page * pageSize + pageSize - 1)
  if (status !== 'all') query = query.eq('status', status)
  const { data, error, count } = await query
  assertError(error)
  return { items: (data ?? []) as AdminRefundRecord[], count: count ?? 0 }
}

export async function listAdminVendorSettlementBalances(): Promise<AdminSettlementBalance[]> {
  const { data, error } = await (getAdminClient() as any).rpc('admin_list_vendor_settlement_balances')
  assertError(error)
  return (data ?? []) as AdminSettlementBalance[]
}

export async function listAdminVendorSettlementCandidates(sellerId: string, page = 0, pageSize = ADMIN_PAGE_SIZE) {
  const { data, error } = await (getAdminClient() as any).rpc('admin_list_vendor_settlement_candidates', { p_seller_id: sellerId, p_page: page, p_page_size: pageSize })
  assertError(error)
  const rows = (data ?? []) as AdminSettlementCandidate[]
  return { items: rows, count: Number(rows[0]?.total_count ?? 0) }
}

export async function recordAdminCaseRefund(input: { caseId: string; amount: number; method: string; note: string; reference?: string }) {
  const { data, error } = await (getAdminClient() as any).rpc('admin_record_case_refund', {
    p_case_id: input.caseId, p_amount: input.amount, p_method: input.method, p_admin_note: input.note, p_reference: input.reference ?? null,
  })
  assertError(error)
  return String(data)
}

export async function updateAdminRefundStatus(input: { refundId: string; status: 'completed' | 'failed' | 'cancelled'; reference?: string; note?: string }) {
  const { data, error } = await (getAdminClient() as any).rpc('admin_update_refund_status', {
    p_refund_id: input.refundId, p_status: input.status, p_reference: input.reference ?? null, p_admin_note: input.note ?? null,
  })
  assertError(error)
  return data as AdminRefundRecord
}

export async function setAdminRefundMethod(input: { refundId: string; method: string; reference?: string }) {
  const { data, error } = await (getAdminClient() as any).rpc('admin_set_refund_method', {
    p_refund_id: input.refundId, p_method: input.method, p_reference: input.reference ?? null,
  })
  assertError(error)
  return data as AdminRefundRecord
}

export async function createAdminVendorSettlement(input: { sellerId: string; orderItemIds: string[]; method: string; note: string; reference?: string }) {
  const { data, error } = await (getAdminClient() as any).rpc('admin_create_vendor_settlement', {
    p_seller_id: input.sellerId, p_order_item_ids: input.orderItemIds, p_method: input.method, p_admin_note: input.note, p_reference: input.reference ?? null,
  })
  assertError(error)
  return String(data)
}


export type AdminSettlementBatch = { id: string; seller_id: string; shop_name: string; amount: number; method: string; reference: string | null; admin_note: string; status: string; paid_at: string }
export async function listAdminVendorSettlementBatchesPage(page = 0, pageSize = 12) {
  const client = getAdminClient() as any
  const { data, error, count } = await client.from('vendor_settlement_batches')
    .select('id,seller_id,amount,method,reference,admin_note,status,paid_at', { count: 'exact' })
    .order('paid_at', { ascending: false }).range(page * pageSize, page * pageSize + pageSize - 1)
  assertError(error)
  const rows = data ?? []
  const sellerIds = [...new Set(rows.map((row: any) => row.seller_id))]
  const sellers = sellerIds.length ? await client.from('seller_profiles').select('id,shop_name').in('id', sellerIds) : { data: [], error: null }
  assertError(sellers.error)
  const names = new Map((sellers.data ?? []).map((row: any) => [row.id, row.shop_name]))
  return { items: rows.map((row: any) => ({ ...row, shop_name: names.get(row.seller_id) ?? 'Vendor' })) as AdminSettlementBatch[], count: count ?? 0 }
}


export type AdminSettlementLedgerItem = { id: string; batch_id: string; seller_id: string; shop_name: string; order_id: string; order_number: string; product_name_snapshot: string; quantity: number; gross_amount: number; commission_amount: number; payout_amount: number; created_at: string }
export async function listAdminVendorSettlementItemsPage(page = 0, pageSize = 12) {
  const client = getAdminClient() as any
  const { data, error, count } = await client.from('vendor_settlement_items')
    .select('id,batch_id,seller_id,order_id,product_name_snapshot,quantity,gross_amount,commission_amount,payout_amount,created_at', { count: 'exact' })
    .order('created_at', { ascending: false }).range(page * pageSize, page * pageSize + pageSize - 1)
  assertError(error)
  const rows = data ?? []
  const orderIds = [...new Set(rows.map((row: any) => row.order_id))]
  const sellerIds = [...new Set(rows.map((row: any) => row.seller_id))]
  const [orders, sellers] = await Promise.all([
    orderIds.length ? client.from('orders').select('id,order_number').in('id', orderIds) : { data: [], error: null },
    sellerIds.length ? client.from('seller_profiles').select('id,shop_name').in('id', sellerIds) : { data: [], error: null },
  ])
  assertError(orders.error); assertError(sellers.error)
  const orderNumbers = new Map((orders.data ?? []).map((row: any) => [row.id, row.order_number]))
  const shopNames = new Map((sellers.data ?? []).map((row: any) => [row.id, row.shop_name]))
  return { items: rows.map((row: any) => ({ ...row, order_number: orderNumbers.get(row.order_id) ?? row.order_id, shop_name: shopNames.get(row.seller_id) ?? 'Vendor' })) as AdminSettlementLedgerItem[], count: count ?? 0 }
}
