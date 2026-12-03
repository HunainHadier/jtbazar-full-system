import {
  API_ORIGIN,
  apiDelete,
  apiGet,
  apiPatch,
  apiPost,
  type ApiRequestError,
} from './apiClient'
import { getAdminSession } from './authService'
import { subscribeRealtimeConnection } from './realtime'
import type { AuthSession, AuthUser } from './authSession'

type AnyRow = Record<string, any>
type Filter = { op: string; key: string; value: any }

const TABLE_PATHS: Record<string, string> = {
  categories: '/admin/categories',
  homepage_heroes: '/admin/heroes',
  heroes: '/admin/heroes',
  promotions: '/admin/promotions',
  product_campaigns: '/admin/campaigns',
  product_videos: '/admin/product-videos',
  products: '/admin/products',
  seller_profiles: '/admin/sellers',
  sellers: '/admin/sellers',
  orders: '/admin/orders',
  manual_orders: '/admin/manual-orders',
  vendor_order_pickups: '/admin/vendor-pickups',
  product_inventory: '/admin/inventory',
  inventory: '/admin/inventory',
  customers: '/admin/customers',
  profiles: '/account/profile',
  notifications: '/admin/notifications',
  marketplace_cases: '/admin/cases',
  cases: '/admin/cases',
  support_tickets: '/admin/support/tickets',
  customer_support_tickets: '/admin/support/tickets',
  support_ticket_messages: '/admin/support/tickets',
  customer_support_messages: '/admin/support/tickets',
  admin_refund_records: '/admin/refunds',
  refunds: '/admin/refunds',
  vendor_settlement_batches: '/admin/settlements/batches',
  vendor_settlement_items: '/admin/settlements/items',
  settlement_batches: '/admin/settlements/batches',
  settlement_items: '/admin/settlements/items',
  admin_audit_logs: '/admin/audit-log',
  audit_logs: '/admin/audit-log',
  store_settings: '/admin/store-settings',
  driver_applications: '/admin/drivers/applications',
  driver_assignments: '/admin/drivers/assignments',
  customer_driver_access: '/admin/drivers/customers',
  delivery_batches: '/admin/orders',
  delivery_batch_orders: '/admin/orders',
  product_deletion_requests: '/admin/product-deletion-requests',
}

function toSnake(value: string): string {
  return value.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
}

function normalize(value: any): any {
  if (Array.isArray(value)) return value.map(normalize)
  if (value && typeof value === 'object' && !(value instanceof Blob) && !(value instanceof File)) {
    const output: AnyRow = {}
    for (const [key, item] of Object.entries(value)) output[toSnake(key)] = normalize(item)
    return output
  }
  return value
}

function queryString(params: Record<string, unknown>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    search.set(key, String(value))
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}

function asArray(value: unknown): AnyRow[] {
  if (Array.isArray(value)) return value.map((row) => normalize(row) as AnyRow)
  if (value && typeof value === 'object') return [normalize(value) as AnyRow]
  return []
}

function firstFilter(filters: Filter[], op: string, key: string): Filter | undefined {
  return filters.find((filter) => filter.op === op && filter.key === key)
}

function filterValue(filters: Filter[], key: string): any {
  return firstFilter(filters, 'eq', key)?.value ?? firstFilter(filters, 'in', key)?.value?.[0]
}

function matchesFilters(row: AnyRow, filters: Filter[]): boolean {
  for (const filter of filters) {
    const actual = row[filter.key]
    switch (filter.op) {
      case 'eq':
        if (String(actual ?? '') !== String(filter.value ?? '')) return false
        break
      case 'in': {
        const allowed = Array.isArray(filter.value) ? filter.value.map(String) : []
        if (!allowed.includes(String(actual ?? ''))) return false
        break
      }
      case 'is':
        if (filter.value === null ? actual !== null && actual !== undefined : actual === null || actual === undefined) return false
        break
      case 'not-is':
        if (filter.value === null && (actual === null || actual === undefined)) return false
        break
      case 'ilike': {
        const needle = String(filter.value ?? '').replace(/^%/, '').replace(/%$/, '').toLowerCase()
        if (!String(actual ?? '').toLowerCase().includes(needle)) return false
        break
      }
      case 'gte':
        if (String(actual ?? '') < String(filter.value ?? '')) return false
        break
      case 'lt':
        if (String(actual ?? '') >= String(filter.value ?? '')) return false
        break
      case 'or': {
        const clauses = String(filter.value ?? '').split(',').map((part) => part.trim()).filter(Boolean)
        if (!clauses.length) break
        const ok = clauses.some((clause) => {
          const match = /^([a-zA-Z0-9_.]+)\.ilike\.\%?(.*?)\%?$/.exec(clause)
          if (!match) return false
          const field = match[1].split('.').pop() ?? ''
          return String(row[field] ?? '').toLowerCase().includes(match[2].toLowerCase())
        })
        if (!ok) return false
        break
      }
      default:
        break
    }
  }
  return true
}

function applySort(rows: AnyRow[], orders: Array<{ column: string; ascending: boolean }>): AnyRow[] {
  if (!orders.length) return rows
  return [...rows].sort((a, b) => {
    for (const order of orders) {
      const left = a[order.column]
      const right = b[order.column]
      const comparison = String(left ?? '').localeCompare(String(right ?? ''))
      if (comparison !== 0) return order.ascending ? comparison : -comparison
    }
    return 0
  })
}

async function fetchPaged(path: string, params: Record<string, unknown> = {}, maxRows = 5000): Promise<{ items: AnyRow[]; count: number }> {
  const pageSize = 100
  const items: AnyRow[] = []
  let count = 0
  for (let page = 0; page * pageSize < maxRows; page += 1) {
    const payload = await apiGet<AnyRow>(`${path}${queryString({ ...params, page, page_size: pageSize })}`)
    const rows = asArray(payload?.items)
    count = Number(payload?.count ?? rows.length)
    items.push(...rows)
    if (rows.length < pageSize || items.length >= count || items.length >= maxRows) break
  }
  return { items: items.slice(0, maxRows), count }
}

function mapUser(row: AnyRow): AnyRow {
  const user = row.user ?? {}
  return {
    ...row,
    full_name: row.full_name ?? row.fullName ?? user.full_name ?? user.fullName ?? null,
    email: row.email ?? user.email ?? null,
    phone: row.phone ?? user.phone ?? null,
    user_id: row.user_id ?? row.userId ?? row.id ?? null,
    driver_enabled: row.customerDriverAccess?.enabled ?? row.enabled ?? row.driver_enabled ?? false,
    application_status: row.driverApplication?.status ?? row.application_status ?? null,
    company_name: row.company_name ?? null,
  }
}

function mapSeller(row: AnyRow): AnyRow {
  const user = row.user ?? {}
  return {
    ...row,
    contact_email: row.contact_email ?? user.email ?? null,
    owner_full_name: row.owner_full_name ?? user.full_name ?? null,
    phone: row.phone ?? user.phone ?? null,
    commission_enabled: row.commission_enabled ?? true,
  }
}

function mapInventory(row: AnyRow): AnyRow {
  const product = row.product ?? row.products ?? {}
  const variant = row.variant ?? row.product_variants ?? {}
  const variantName = variant.option_label
    ? `${variant.option_label}: ${variant.option_value ?? ''}`
    : null
  return {
    ...row,
    product_name: row.product_name ?? product.name ?? 'Unknown product',
    variant_name: row.variant_name ?? variantName,
  }
}

function mapProductImage(row: AnyRow): AnyRow {
  return {
    ...row,
    image_url: row.image_url ?? row.url ?? null,
    storage_path: row.storage_path ?? row.storage_key ?? null,
    alt_text: row.alt_text ?? row.altText ?? '',
    is_primary: row.is_primary ?? false,
    sort_order: row.sort_order ?? 0,
  }
}

function mapDriverAssignment(row: AnyRow): AnyRow {
  const driver = row.driver ?? {}
  const order = row.order ?? {}
  return {
    ...row,
    assignment_id: row.assignment_id ?? row.id,
    order_id: row.order_id ?? order.id ?? null,
    order_number: row.order_number ?? order.order_number ?? null,
    driver_user_id: row.driver_user_id ?? null,
    driver_name: row.driver_name ?? driver.full_name ?? null,
    driver_phone: row.driver_phone ?? driver.phone ?? null,
    delivery_batch_number: row.delivery_batch_number ?? null,
    assignment_status: row.assignment_status ?? row.status ?? 'assigned',
  }
}

function mapDriverCash(row: AnyRow): AnyRow {
  const base = mapDriverAssignment(row)
  return {
    ...base,
    payment_method: row.payment_method ?? 'cod',
    order_total: row.order_total ?? row.total ?? row.order?.total ?? 0,
    collected_amount: row.collected_amount ?? row.cod_collected_amount ?? null,
    reconciled_amount: row.reconciled_amount ?? row.cash_reconciled_amount ?? null,
    reconciled_at: row.reconciled_at ?? row.cash_reconciled_at ?? null,
    reconciliation_note: row.reconciliation_note ?? row.cash_reconciliation_note ?? null,
    delivered_at: row.delivered_at ?? null,
  }
}

function mapReview(row: AnyRow): AnyRow {
  const product = row.product ?? {}
  const seller = row.seller ?? {}
  const buyer = row.buyer ?? {}
  return {
    review_type: row.review_type ?? (row.product_id ? 'product' : 'seller'),
    review_id: row.review_id ?? row.id,
    target_name: row.target_name ?? product.name ?? seller.shop_name ?? '',
    buyer_name: row.buyer_name ?? buyer.full_name ?? buyer.email ?? '',
    rating: Number(row.rating ?? 0),
    title: row.title ?? null,
    comment: row.comment ?? null,
    status: String(row.status ?? 'pending').toLowerCase(),
    order_number: row.order_number ?? '',
    created_at: row.created_at ?? null,
  }
}

function mapProductDeletionRequest(row: AnyRow): AnyRow {
  const product = row.product ?? {}
  return {
    ...row,
    product_name: row.product_name ?? product.name ?? '',
    seller_id: row.seller_id ?? null,
    shop_name: row.shop_name ?? row.seller?.shop_name ?? null,
    product_image_url: row.product_image_url ?? product.media?.[0]?.url ?? null,
    status: String(row.status ?? 'pending').toLowerCase(),
    admin_note: row.admin_note ?? null,
  }
}

function mapCase(row: AnyRow): AnyRow {
  return {
    ...row,
    status: String(row.status ?? 'open').toLowerCase(),
    evidence_path: row.evidence_path ?? null,
  }
}

function mapNotification(row: AnyRow): AnyRow {
  return {
    ...row,
    user_id: row.user_id ?? null,
    kind: row.kind ?? 'store',
    title: row.title ?? '',
    body: row.body ?? '',
    related_order_id: row.related_order_id ?? null,
    read_at: row.read_at ?? null,
    created_at: row.created_at ?? null,
  }
}

function mapTicket(row: AnyRow, kind: 'seller' | 'customer'): AnyRow {
  return {
    ...row,
    ticket_kind: row.ticket_kind ?? kind,
    requester_name: row.requester_name ?? (kind === 'seller' ? row.shop_name ?? 'Seller' : row.full_name ?? 'Customer'),
    requester_email: row.requester_email ?? row.email ?? row.contact_email ?? '',
  }
}

async function mapRowsForTable(table: string, rows: AnyRow[]): Promise<AnyRow[]> {
  switch (table) {
    case 'seller_profiles':
    case 'sellers':
      return rows.map(mapSeller)
    case 'product_inventory':
    case 'inventory':
      return rows.map(mapInventory)
    case 'product_images':
      return rows.map(mapProductImage)
    case 'product_deletion_requests':
      return rows.map(mapProductDeletionRequest)
    case 'marketplace_cases':
    case 'cases':
      return rows.map(mapCase)
    case 'product_campaigns':
      return rows.map((row) => ({ ...row, product_campaign_items: row.items ?? row.product_campaign_items ?? [] }))
    case 'notifications':
      return rows.map(mapNotification)
    case 'customer_driver_access':
      return rows.map(mapUser)
    case 'support_tickets':
      return rows.map((row) => mapTicket(row, 'seller'))
    case 'customer_support_tickets':
      return rows.map((row) => mapTicket(row, 'customer'))
    case 'reviews':
      return rows.map(mapReview)
    default:
      return rows
  }
}

/** The central API stores settings as key/value JSON rows; the admin UI needs one flat record. */
function storeSettingsFromRows(rawRows: unknown[]): AnyRow {
  const values = new Map<string, unknown>()
  let updatedAt: string | null = null
  for (const raw of rawRows) {
    const row = normalize(raw) as AnyRow
    const key = String(row.key ?? '').trim()
    if (key) values.set(key, row.value)
    const rowUpdated = row.updated_at ?? row.updatedAt
    if (typeof rowUpdated === 'string' && (!updatedAt || rowUpdated > updatedAt)) updatedAt = rowUpdated
  }
  const text = (key: string, fallback: string) => {
    const value = values.get(key)
    return typeof value === 'string' ? value : fallback
  }
  const bool = (key: string, fallback: boolean) => {
    const value = values.get(key)
    return typeof value === 'boolean' ? value : fallback
  }
  const number = (key: string, fallback: number) => {
    const parsed = Number(values.get(key))
    return Number.isFinite(parsed) ? parsed : fallback
  }
  const marketplaceHours = values.get('store.marketplace_hours')
  return {
    id: 'default',
    store_name: text('store.name', 'JTBazar'),
    support_email: text('store.support_email', '') || null,
    support_phone: text('store.support_phone', '') || null,
    support_whatsapp: text('store.support_whatsapp', '') || null,
    delivery_fee: number('store.delivery_fee', 250),
    free_delivery_enabled: bool('store.free_delivery_enabled', false),
    additional_delivery_fee: number('store.additional_delivery_fee', 0),
    cod_enabled: bool('store.cod_enabled', true),
    return_window_days: number('store.return_window_days', 7),
    marketplace_hours: marketplaceHours && typeof marketplaceHours === 'object' ? marketplaceHours : null,
    updated_at: updatedAt ?? new Date().toISOString(),
  }
}

const STORE_SETTING_KEYS: Record<string, string> = {
  store_name: 'store.name',
  announcement: 'store.announcement',
  support_email: 'store.support_email',
  support_phone: 'store.support_phone',
  support_whatsapp: 'store.support_whatsapp',
  currency: 'store.currency',
  delivery_fee: 'store.delivery_fee',
  free_delivery_enabled: 'store.free_delivery_enabled',
  additional_delivery_fee: 'store.additional_delivery_fee',
  delivery_pricing: 'store.delivery_pricing',
  marketplace_hours: 'store.marketplace_hours',
  cod_enabled: 'store.cod_enabled',
  return_window_days: 'store.return_window_days',
  commission_percent: 'store.commission_percent',
  food_area: 'store.food_area',
  food_delivery_fee: 'store.food_delivery_fee',
}

/** Convert the flat record used by the admin UI back into AppSetting key/value pairs. */
function storeSettingValues(input: AnyRow | undefined): Record<string, unknown> {
  const source = input ?? {}
  const values: Record<string, unknown> = {}
  for (const [field, key] of Object.entries(STORE_SETTING_KEYS)) {
    if (Object.prototype.hasOwnProperty.call(source, field)) values[key] = source[field]
  }
  // Accept already-mapped keys (store.*) as well so both shapes work.
  for (const [key, value] of Object.entries(source)) {
    if (key.startsWith('store.')) values[key] = value
  }
  return values
}

async function fetchTableRows(table: string, params: Record<string, unknown> = {}): Promise<{ items: AnyRow[]; count: number }> {
  if (table === 'product_images') {
    const { items: products } = await fetchPaged('/admin/products', { ...params, page_size: 100 }, 5000)
    const images = products.flatMap((product) =>
      asArray(product.media).map((image: AnyRow, index: number) => ({
        ...mapProductImage(image),
        product_id: image.product_id ?? product.id,
        id: image.id ?? `${product.id}:${index}`,
      })),
    )
    return { items: images, count: images.length }
  }

  if (table === 'product_variants') {
    const productId = String(params.product_id ?? '')
    if (!productId) return { items: [], count: 0 }
    const product = await apiGet<AnyRow>(`/admin/products/${productId}`)
    const variants = asArray(product.variants).map((row) => normalize(row) as AnyRow)
    return { items: variants, count: variants.length }
  }

  if (table === 'store_settings') {
    return { items: [storeSettingsFromRows(asArray(await apiGet('/admin/store-settings')))], count: 1 }
  }

  if (table === 'profiles') {
    const response = await apiGet<{ user: AnyRow }>('/auth/me')
    const profile = {
      id: response.user.id,
      full_name: response.user.fullName ?? response.user.full_name ?? null,
      phone: response.user.phone ?? null,
      avatar_url: response.user.avatarUrl ?? response.user.avatar_url ?? null,
      created_at: response.user.createdAt ?? response.user.created_at ?? null,
      updated_at: null,
    }
    return { items: [profile], count: 1 }
  }

  const path = TABLE_PATHS[table]
  if (!path) throw new Error(`The ${table} view is not available through the central API.`)
  const result = await fetchPaged(path, params)
  return { ...result, items: await mapRowsForTable(table, result.items) }
}

function bodyValue(body: any): AnyRow {
  return normalize(body ?? {}) as AnyRow
}

export type OrderManagementInput = { target: string; reason: string; idempotencyKey?: string | null }
export type SuborderManagementInput = OrderManagementInput & { note?: string | null }
export type CancellationReviewInput = { approve: boolean; reason: string; idempotencyKey?: string | null }
export type OrderItemStockInput = {
  unavailable: boolean
  note?: string | null
  quantity?: number | null
  arrangeDays?: number | null
  idempotencyKey?: string | null
}
export type OrderItemCancelInput = { reason: string; quantity?: number | null; idempotencyKey?: string | null }
export type ConsolidateOrderInput = { note?: string | null; idempotencyKey?: string | null }
export type CodCollectionInput = { amounts: Array<{ id: string; amount: number }>; idempotencyKey?: string | null }
export type CustomerConfirmationInput = {
  outcome: 'confirmed' | 'declined' | 'not_reachable'
  reason?: string | null
  deliveryDate?: string | null
  windowStart?: string | null
  windowEnd?: string | null
  idempotencyKey?: string | null
}
export type SuborderAcceptanceInput = { reason?: string | null; idempotencyKey?: string | null }
export type PlatformTakeoverQuoteInput = { productId: string; variantId?: string | null }
export type PlatformTakeoverInput = {
  orderItemId: string
  quantity: number
  reason: string
  sourceReference: string
  sourceProductId: string
  sourceVariantId?: string | null
  sourcingCost: number
  sellingPrice: number
  idempotencyKey?: string | null
}

export async function getAdminOrderManagementRest(orderId: string): Promise<Record<string, any>> {
  return normalize(await apiGet<AnyRow>(`/admin/orders/${orderId}/management`)) as Record<string, any>
}

export async function listManualOrderCustomers(search: string): Promise<AnyRow[]> {
  const payload = await apiGet<AnyRow>(`/admin/customers${queryString({ search, page: 0, page_size: 50 })}`)
  return asArray(payload?.items)
}

export async function getManualOrderProduct(productId: string): Promise<AnyRow> {
  return normalize(await apiGet<AnyRow>(`/admin/products/${productId}`)) as AnyRow
}

export async function listManualOrders(search: string, page: number, pageSize: number): Promise<{ items: AnyRow[]; count: number }> {
  const payload = await apiGet<AnyRow>(`/admin/manual-orders${queryString({ search, page, page_size: pageSize })}`)
  return { items: asArray(payload?.items), count: Number(payload?.count ?? 0) }
}

export async function getManualOrderRest(id: string): Promise<AnyRow> {
  return normalize(await apiGet<AnyRow>(`/admin/manual-orders/${id}`)) as AnyRow
}

export async function listManualOrderDraftsRest(): Promise<AnyRow[]> {
  const payload = await apiGet<AnyRow>(`/admin/manual-orders/drafts${queryString({ page: 0, page_size: 50 })}`)
  return asArray(payload?.items)
}

export async function convertManualOrderDraftRest(id: string, body: AnyRow): Promise<AnyRow> {
  return normalize(await apiPost(`/admin/manual-orders/drafts/${id}/convert`, body)) as AnyRow
}

export async function reserveManualOrderRest(id: string): Promise<AnyRow> {
  return normalize(await apiPost(`/admin/manual-orders/${id}/reserve`)) as AnyRow
}

export async function discardManualOrderDraftRest(id: string): Promise<AnyRow> {
  return normalize(await apiPost(`/admin/manual-orders/drafts/${id}/discard`)) as AnyRow
}

export async function quoteManualOrderRest(body: AnyRow): Promise<AnyRow> {
  return normalize(await apiPost('/admin/manual-orders/quote', body)) as AnyRow
}

export async function saveManualOrderRest(body: AnyRow, draft = false): Promise<AnyRow> {
  return normalize(await apiPost(draft ? '/admin/manual-orders/drafts' : '/admin/manual-orders', body)) as AnyRow
}

export async function updateManualOrderDraftRest(id: string, body: AnyRow): Promise<AnyRow> {
  return normalize(await apiPatch(`/admin/manual-orders/drafts/${id}`, body)) as AnyRow
}

export async function transitionAdminOrderRest(orderId: string, input: OrderManagementInput): Promise<Record<string, any>> {
  return normalize(await apiPost(`/admin/orders/${orderId}/transition`, {
    target: input.target,
    reason: input.reason,
    idempotency_key: input.idempotencyKey ?? undefined,
  })) as Record<string, any>
}

export async function transitionAdminSuborderRest(suborderId: string, input: SuborderManagementInput): Promise<Record<string, any>> {
  return normalize(await apiPost(`/admin/orders/suborders/${suborderId}/transition`, {
    target: input.target,
    reason: input.reason,
    note: input.note ?? undefined,
    idempotency_key: input.idempotencyKey ?? undefined,
  })) as Record<string, any>
}

export async function reviewAdminCancellationRequestRest(requestId: string, input: CancellationReviewInput): Promise<Record<string, any>> {
  return normalize(await apiPost(`/admin/orders/cancellation-requests/${requestId}/review`, {
    approve: input.approve,
    reason: input.reason,
    idempotency_key: input.idempotencyKey ?? undefined,
  })) as Record<string, any>
}

export async function listAdminStockReportsRest(params: Record<string, unknown> = {}): Promise<{ items: AnyRow[]; count: number }> {
  const result = await apiGet<AnyRow>(`/admin/orders/stock-reports${queryString(params)}`)
  const items = asArray(result?.items)
  return { items, count: Number(result?.count ?? items.length) }
}

export async function closeAdminStockReportRest(reportId: string, input: { reason: string; idempotencyKey?: string | null }): Promise<Record<string, any>> {
  return normalize(await apiPost(`/admin/orders/stock-reports/${reportId}/close`, {
    reason: input.reason,
    idempotency_key: input.idempotencyKey ?? undefined,
  })) as Record<string, any>
}

export async function setAdminOrderItemStockRest(itemId: string, input: OrderItemStockInput): Promise<Record<string, any>> {
  return normalize(await apiPatch(`/admin/orders/items/${itemId}/stock`, {
    unavailable: input.unavailable,
    note: input.note ?? undefined,
    quantity: input.quantity ?? undefined,
    arrange_days: input.arrangeDays ?? undefined,
    idempotency_key: input.idempotencyKey ?? undefined,
  })) as Record<string, any>
}

export async function cancelAdminOrderItemRest(itemId: string, input: OrderItemCancelInput): Promise<Record<string, any>> {
  return normalize(await apiPost(`/admin/orders/items/${itemId}/cancel`, {
    reason: input.reason,
    quantity: input.quantity ?? undefined,
    idempotency_key: input.idempotencyKey ?? undefined,
  })) as Record<string, any>
}

export async function consolidateAdminOrderRest(orderId: string, input: ConsolidateOrderInput): Promise<Record<string, any>> {
  return normalize(await apiPost(`/admin/orders/${orderId}/consolidate`, {
    note: input.note ?? undefined,
    idempotency_key: input.idempotencyKey ?? undefined,
  })) as Record<string, any>
}

export async function collectAdminCodRest(orderId: string, input: CodCollectionInput): Promise<Record<string, any>> {
  return normalize(await apiPost(`/admin/orders/${orderId}/cod-collection`, {
    amounts: input.amounts,
    idempotency_key: input.idempotencyKey ?? undefined,
  })) as Record<string, any>
}

export async function confirmAdminCustomerOrderRest(orderId: string, input: { note?: string | null; deliveryDate?: string | null; windowStart?: string | null; windowEnd?: string | null; idempotencyKey?: string | null }): Promise<Record<string, any>> {
  return normalize(await apiPost(`/admin/orders/${orderId}/confirm`, {
    delivery_date: input.deliveryDate ?? undefined,
    window_start: input.windowStart ?? undefined,
    window_end: input.windowEnd ?? undefined,
    note: input.note ?? undefined,
    idempotency_key: input.idempotencyKey ?? undefined,
  })) as Record<string, any>
}

export async function rejectAdminCustomerOrderRest(orderId: string, input: { reason: string; idempotencyKey?: string | null }): Promise<Record<string, any>> {
  return normalize(await apiPost(`/admin/orders/${orderId}/reject`, {
    reason: input.reason,
    idempotency_key: input.idempotencyKey ?? undefined,
  })) as Record<string, any>
}

export async function recordAdminCustomerConfirmationRest(orderId: string, input: CustomerConfirmationInput): Promise<Record<string, any>> {
  return normalize(await apiPost(`/admin/orders/${orderId}/customer-confirmation`, {
    outcome: input.outcome,
    reason: input.reason ?? undefined,
    delivery_date: input.deliveryDate ?? undefined,
    window_start: input.windowStart ?? undefined,
    window_end: input.windowEnd ?? undefined,
    idempotency_key: input.idempotencyKey ?? undefined,
  })) as Record<string, any>
}

export async function acceptAdminSuborderRest(suborderId: string, input: SuborderAcceptanceInput): Promise<Record<string, any>> {
  return normalize(await apiPost(`/admin/orders/suborders/${suborderId}/accept`, {
    reason: input.reason ?? undefined,
    idempotency_key: input.idempotencyKey ?? undefined,
  })) as Record<string, any>
}

export async function declineAdminSuborderRest(suborderId: string, input: SuborderAcceptanceInput): Promise<Record<string, any>> {
  return normalize(await apiPost(`/admin/orders/suborders/${suborderId}/decline`, {
    reason: input.reason ?? undefined,
    idempotency_key: input.idempotencyKey ?? undefined,
  })) as Record<string, any>
}

export async function getAdminTakeoverQuoteRest(orderId: string, input: PlatformTakeoverQuoteInput): Promise<Record<string, any>> {
  const query = new URLSearchParams({ product_id: input.productId })
  if (input.variantId) query.set('variant_id', input.variantId)
  return normalize(await apiGet<AnyRow>(`/admin/orders/${orderId}/takeover-quote?${query.toString()}`)) as Record<string, any>
}

export async function createAdminPlatformTakeoverRest(orderId: string, input: PlatformTakeoverInput): Promise<Record<string, any>> {
  return normalize(await apiPost(`/admin/orders/${orderId}/takeover`, {
    order_item_id: input.orderItemId,
    quantity: input.quantity,
    reason: input.reason,
    source_reference: input.sourceReference,
    source_product_id: input.sourceProductId,
    ...(input.sourceVariantId ? { source_variant_id: input.sourceVariantId } : {}),
    sourcing_cost: input.sourcingCost,
    selling_price: input.sellingPrice,
    idempotency_key: input.idempotencyKey ?? undefined,
  })) as Record<string, any>
}

async function writeRow(table: string, method: 'insert' | 'update' | 'delete' | 'upsert', body: AnyRow, filters: Filter[]): Promise<AnyRow[]> {
  const id = filterValue(filters, 'id')
  const productId = filterValue(filters, 'product_id')
  const orderId = filterValue(filters, 'order_id')
  const ticketId = filterValue(filters, 'ticket_id')

  if (table === 'products') {
    if (method === 'delete') {
      await apiDelete(`/admin/products/${id}`)
      return []
    }
    if (id) return asArray(await apiPatch(`/admin/products/${id}`, body))
    const created = await apiPost('/admin/products', body)
    return asArray(created)
  }

  if (table === 'categories') {
    if (method === 'delete') throw new Error('Categories cannot be deleted from the admin dashboard.')
    if (id) return asArray(await apiPatch(`/admin/categories/${id}`, body))
    return asArray(await apiPost('/admin/categories', body))
  }

  if (table === 'homepage_heroes' || table === 'heroes') {
    if (method === 'delete') {
      await apiDelete(`/admin/heroes/${id}`)
      return []
    }
    if (id) return asArray(await apiPatch(`/admin/heroes/${id}`, body))
    return asArray(await apiPost('/admin/heroes', body))
  }

  if (table === 'promotions') {
    if (method === 'delete') {
      await apiDelete(`/admin/promotions/${id}`)
      return []
    }
    if (id) return asArray(await apiPatch(`/admin/promotions/${id}`, body))
    return asArray(await apiPost('/admin/promotions', body))
  }

  if (table === 'product_campaigns' || table === 'product_campaign_items') {
    const campaignId = id ?? filterValue(filters, 'campaign_id')
    if (table === 'product_campaign_items') return []
    if (method === 'delete') {
      if (campaignId) await apiDelete(`/admin/campaigns/${campaignId}`)
      return []
    }
    if (body.status && Object.keys(body).length <= 2) {
      return asArray(await apiPatch(`/admin/campaigns/${campaignId}/status`, { status: body.status }))
    }
    const payload = {
      ...body,
      product_ids: Array.isArray(body.product_ids) ? body.product_ids : [],
    }
    if (campaignId) return asArray(await apiPatch(`/admin/campaigns/${campaignId}`, payload))
    return asArray(await apiPost('/admin/campaigns', payload))
  }

  if (table === 'product_videos') {
    if (method === 'delete') {
      await apiDelete(`/admin/product-videos/${id}`)
      return []
    }
    return asArray(await apiPost('/admin/product-videos', body))
  }

  if (table === 'product_variants') {
    if (!productId) throw new Error('A product is required to save variants.')
    const expectedUpdatedAt = body.expected_updated_at ?? body.updated_at ?? null
    const payload = { ...body, product_id: productId, expected_updated_at: expectedUpdatedAt }
    if (method === 'delete') {
      await apiPatch(`/admin/products/variants/${id}/deactivate`, { product_id: productId, expected_updated_at: expectedUpdatedAt })
      return []
    }
    if (id) return asArray(await apiPatch(`/admin/products/variants/${id}`, payload))
    return asArray(await apiPost(`/admin/products/${productId}/variants`, payload))
  }

  if (table === 'product_inventory' || table === 'inventory') {
    const targetProductId = productId ?? body.product_id
    if (!targetProductId) throw new Error('A product is required to save stock.')
    const result = await apiPost(`/admin/products/${targetProductId}/inventory`, {
      ...body,
      product_id: targetProductId,
      quantity: Number(body.quantity ?? 0),
    })
    return asArray(result)
  }

  if (table === 'order_items') {
    if (!orderId) throw new Error('An order is required to update an item.')
    const amounts = Array.isArray(body) ? body : [{ id, amount: Number(body.collected_amount ?? 0) }]
    return asArray(await apiPost(`/admin/orders/${orderId}/cod-collection`, { amounts }))
  }

  if (table === 'admin_order_notes') {
    const targetOrderId = orderId ?? body.order_id
    if (!targetOrderId) throw new Error('An order is required to add a note.')
    return asArray(await apiPost(`/admin/orders/${targetOrderId}/notes`, { note: body.note }))
  }

  if (table === 'notifications') {
    if (method === 'update') {
      if (id) return asArray(await apiPatch(`/admin/notifications/${id}/read`, {}))
      await apiPost('/admin/notifications/read-all', {})
      return []
    }
    return asArray(await apiPost('/admin/notifications', body))
  }

  if (table === 'support_tickets' || table === 'customer_support_tickets') {
    if (method === 'update') {
      const response = await apiPatch(`/admin/support/tickets/${id}`, body)
      return asArray(response)
    }
    return asArray(await apiPost('/admin/support/tickets', body))
  }

  if (table === 'support_ticket_messages' || table === 'customer_support_messages') {
    if (!ticketId) throw new Error('A ticket is required to save a message.')
    return asArray(await apiPost(`/admin/support/tickets/${ticketId}/messages`, { message: body.message }))
  }

  if (table === 'manual_orders') {
    if (method === 'delete') {
      await apiDelete(`/admin/manual-orders/${id}`)
      return []
    }
    if (id) return asArray(await apiPatch(`/admin/manual-orders/${id}`, body))
    return asArray(await apiPost('/admin/manual-orders', body))
  }

  if (table === 'orders') {
    if (body.payment_status) {
      const amounts = await fetchTableRows('order_items', { order_id: id })
      if (amounts.items.length) {
        await apiPost(`/admin/orders/${id}/cod-collection`, {
          amounts: amounts.items.map((item) => ({ id: item.id, amount: Number(item.collected_amount ?? item.line_total ?? 0) })),
        })
      }
    }
    if (body.expected_delivery_date) {
      await apiPost(`/admin/orders/${id}/confirm`, {
        delivery_date: body.expected_delivery_date,
        window_start: body.delivery_window_start ?? null,
        window_end: body.delivery_window_end ?? null,
        note: body.delivery_note ?? null,
      })
    }
    return asArray(await apiGet(`/admin/orders/${id}`))
  }

  if (table === 'store_settings') {
    const values = storeSettingValues(body)
    return normalize(await apiPatch('/admin/store-settings', { values })) as AnyRow[]
  }

  if (table === 'seller_profiles' || table === 'sellers') {
    if (method === 'update') return asArray(await apiPatch(`/admin/sellers/${id}`, body))
  }

  if (table === 'marketplace_cases' || table === 'cases') {
    if (method === 'update') return asArray(await apiPatch(`/admin/cases/${id}/decision`, body))
  }

  if (table === 'product_deletion_requests' && method === 'delete') return []

  if (table === 'admin_audit_logs' || table === 'audit_logs') return []

  throw new Error(`The ${table} write is not available through the central API.`)
}

export interface QueryError {
  message: string
  code?: string
}

export interface ListQueryResult<T> {
  data: T[] | null
  error: QueryError | null
  count: number | null
}

export interface SingleQueryResult<T> {
  data: T | null
  error: QueryError | null
  count: number | null
}

class AdminQueryBuilder<T extends AnyRow = AnyRow> implements PromiseLike<ListQueryResult<T>> {
  private table: string
  private method: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select'
  private body: any = undefined
  private filters: Filter[] = []
  private orders: Array<{ column: string; ascending: boolean }> = []
  private rangeValue: { from: number; to: number } | null = null
  private limitValue: number | null = null
  private countMode: boolean = false
  private headValue: boolean = false

  constructor(table: string) {
    this.table = table
  }

  select(fields = '*', options?: { count?: string; head?: boolean }) {
    this.method = 'select'
    void fields
    if (options?.count) this.countMode = true
    if (options?.head) this.headValue = true
    return this
  }

  insert(body: any) {
    this.method = 'insert'
    this.body = body
    return this
  }

  update(body: any) {
    this.method = 'update'
    this.body = body
    return this
  }

  upsert(body: any, _options?: AnyRow) {
    this.method = 'upsert'
    this.body = body
    return this
  }

  delete() {
    this.method = 'delete'
    return this
  }

  eq(key: string, value: any) {
    this.filters.push({ op: 'eq', key, value })
    return this
  }

  in(key: string, values: any[]) {
    this.filters.push({ op: 'in', key, value: values })
    return this
  }

  is(key: string, value: any) {
    this.filters.push({ op: 'is', key, value })
    return this
  }

  not(key: string, op: string, value: any) {
    this.filters.push({ op: `not-${op}`, key, value })
    return this
  }

  or(expression: string) {
    this.filters.push({ op: 'or', key: '', value: expression })
    return this
  }

  ilike(key: string, value: string) {
    this.filters.push({ op: 'ilike', key, value })
    return this
  }

  gte(key: string, value: any) {
    this.filters.push({ op: 'gte', key, value })
    return this
  }

  lt(key: string, value: any) {
    this.filters.push({ op: 'lt', key, value })
    return this
  }

  order(column: string, options?: { ascending?: boolean }) {
    this.orders.push({ column, ascending: options?.ascending !== false })
    return this
  }

  range(from: number, to: number) {
    this.rangeValue = { from, to }
    return this
  }

  limit(value: number) {
    this.limitValue = value
    return this
  }

  single(): Promise<SingleQueryResult<T>> {
    return this.execute().then((result) => ({
      data: (result.data as unknown as T[] | null)?.[0] ?? null,
      error: result.error,
      count: result.count,
    }))
  }

  maybeSingle(): Promise<SingleQueryResult<T>> {
    return this.execute().then((result) => ({
      data: (result.data as unknown as T[] | null)?.[0] ?? null,
      error: result.error,
      count: result.count,
    }))
  }

  then<TResult1 = ListQueryResult<T>, TResult2 = never>(
    onfulfilled?: ((value: ListQueryResult<T>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected)
  }

  async execute(): Promise<ListQueryResult<T>> {
    try {
      if (this.method !== 'select') {
        const rows = await writeRow(this.table, this.method, bodyValue(this.body), this.filters)
        return { data: rows as T[], error: null, count: rows.length }
      }

      let rows: AnyRow[] = []
      let count = 0

      if (this.table === 'product_images') {
        const productId = filterValue(this.filters, 'product_id')
        const result = productId
          ? await (async () => {
              const product = await apiGet<AnyRow>(`/admin/products/${productId}`)
              const images = asArray(product.media).map((row) => ({ ...mapProductImage(normalize(row) as AnyRow), product_id: productId }))
              return { items: images, count: images.length }
            })()
          : await fetchTableRows('product_images')
        rows = result.items
        count = result.count
      } else if (this.table === 'product_variants') {
        const result = await fetchTableRows('product_variants', { product_id: filterValue(this.filters, 'product_id') })
        rows = result.items
        count = result.count
      } else if (this.table === 'order_items') {
        const orderIds = firstFilter(this.filters, 'in', 'order_id')?.value
        const ids = Array.isArray(orderIds)
          ? orderIds.map(String)
          : [filterValue(this.filters, 'order_id')].filter(Boolean).map(String)
        if (!ids.length) throw new Error('An order is required to list order items.')
        const orders = await Promise.all(ids.map((id) => apiGet<AnyRow>(`/admin/orders/${id}`)))
        rows = orders.flatMap((order) => asArray(order.items).map((row) => normalize(row) as AnyRow))
        count = rows.length
      } else if (this.table === 'admin_order_notes') {
        const orderId = filterValue(this.filters, 'order_id')
        if (!orderId) throw new Error('An order is required to list notes.')
        const order = await apiGet<AnyRow>(`/admin/orders/${orderId}`)
        rows = asArray(order.notes).map((row) => normalize(row) as AnyRow)
        count = rows.length
      } else if (this.table === 'delivery_batch_orders') {
        const orderId = filterValue(this.filters, 'order_id')
        if (!orderId) throw new Error('An order is required to list delivery batches.')
        const batches = asArray(await apiGet(`/admin/orders/${orderId}/batches`))
        rows = batches.flatMap((batch) =>
          asArray(batch.orders).map((link) => ({
            batch_id: link.batch_id ?? batch.id,
            fee_allocated: link.fee_allocated ?? 0,
            delivery_batches: batch,
          })),
        )
        count = rows.length
      } else if (this.table === 'manual_order_items') {
        const orderId = filterValue(this.filters, 'manual_order_id')
        if (!orderId) throw new Error('A manual order is required to list items.')
        const result = await apiGet<AnyRow>(`/admin/manual-orders/${orderId}/fulfillment`)
        rows = asArray(result.order?.items).map((row) => normalize(row) as AnyRow)
        count = rows.length
      } else {
        const params: Record<string, unknown> = {}
        const searchFilter = this.filters.find((filter) => filter.op === 'or')
        if (searchFilter) {
          const match = /\.ilike\.\%(.*?)\%/.exec(String(searchFilter.value))
          if (match) params.search = match[1]
        }
        const status = firstFilter(this.filters, 'eq', 'status')?.value
        if (status && status !== 'all') params.status = status
        const result = await fetchTableRows(this.table, params)
        rows = result.items
        count = result.count
      }

      rows = rows.filter((row) => matchesFilters(row, this.filters))
      rows = applySort(rows, this.orders)
      if (this.rangeValue) rows = rows.slice(this.rangeValue.from, this.rangeValue.to + 1)
      if (this.limitValue !== null) rows = rows.slice(0, this.limitValue)

      if (this.headValue) return { data: null, error: null, count: this.filters.length ? rows.length : count }

      return { data: rows as T[], error: null, count: this.countMode ? (this.filters.length ? rows.length : count) : null }
    } catch (cause) {
      const error = cause as Partial<ApiRequestError> & { message?: string }
      return { data: null, error: { message: error.message ?? 'The request could not be completed.', code: error.code }, count: null }
    }
  }
}

export interface AdminClient {
  auth: {
    getUser(): Promise<{ data: { user: AuthUser | null }; error: QueryError | null }>
    getSession(): Promise<{ data: { session: AuthSession | null }; error: QueryError | null }>
    signOut(): Promise<{ error: QueryError | null }>
    onAuthStateChange(): { data: { subscription: { unsubscribe: () => void } } }
  }
  rpc<T = any[]>(name: string, args?: AnyRow): Promise<{ data: T; error: QueryError | null }>
  from<T extends AnyRow = any>(table: string): AdminQueryBuilder<T>
  functions: { invoke: typeof invokeFunction }
  storage: { from: typeof storageBucket }
  channel: typeof compatChannel
  removeChannel(_channel?: unknown): Promise<void>
}

type CompatRealtimeHandler = { table: string; event: string; callback: (payload: AnyRow) => void }
const eventTables: Record<string, string[]> = {
  'admin.order.created': ['orders', 'order_items', 'delivery_batches', 'delivery_batch_orders', 'delivery_batch_items'],
  'admin.order.updated': ['orders', 'order_items', 'delivery_batches', 'delivery_batch_orders', 'delivery_batch_items', 'driver_assignments', 'driver_assignment_history', 'driver_delivery_events'],
  'admin.order.status.changed': ['orders', 'order_items'],
  'admin.vendor.order.updated': ['vendor_order_pickups', 'orders', 'order_items'],
  'admin.refund.updated': ['notifications'], 'admin.settlement.updated': ['notifications'], 'admin.operational.alert': ['notifications'],
}
function compatChannel(_topic?: string, _options?: AnyRow) {
  const handlers: CompatRealtimeHandler[] = []
  let subscribed = false
  let statusCallback: ((status: string) => void) | undefined
  let unsubscribeConnection: () => void = () => {}
  const onEvent = (event: Event) => {
    const detail = (event as CustomEvent<{ name?: string; payload?: unknown }>).detail
    if (!detail?.name) return
    for (const handler of handlers) {
      if ((eventTables[detail.name] ?? []).includes(handler.table) && (handler.event === '*' || handler.event === 'INSERT' || handler.event === 'UPDATE')) {
        handler.callback({ eventType: detail.name.endsWith('.created') ? 'INSERT' : 'UPDATE', new: detail.payload, old: null, table: handler.table })
      }
    }
  }
  const channel = {
    on(type: string, filter: AnyRow, handler: (payload: AnyRow) => void) {
      if (type === 'postgres_changes' && typeof filter?.table === 'string' && typeof handler === 'function') {
        handlers.push({ table: filter.table, event: String(filter.event ?? '*').toUpperCase(), callback: handler })
      }
      return channel
    },
    subscribe(callback?: (status: string) => void) {
      if (subscribed) return channel
      subscribed = true; statusCallback = callback
      window.addEventListener('jtbazar-admin-realtime', onEvent)
      unsubscribeConnection = subscribeRealtimeConnection(connected => statusCallback?.(connected ? 'SUBSCRIBED' : 'CHANNEL_ERROR'))
      return channel
    },
    unsubscribe() {
      if (!subscribed) return channel
      subscribed = false
      window.removeEventListener('jtbazar-admin-realtime', onEvent)
      unsubscribeConnection()
      return channel
    },
  }
  return channel
}

function storageBucket(bucket: string) {
  return {
    getPublicUrl(path: string) {
      const clean = String(path ?? '').replace(/^\/+/, '')
      return { data: { publicUrl: `${API_ORIGIN}/files/${bucket}/${clean}` } }
    },
    async createSignedUrl(path: string, _expiresIn: number) {
      const clean = String(path ?? '').replace(/^\/+/, '')
      try {
        if (/^https?:\/\//i.test(clean)) return { data: { signedUrl: clean }, error: null }
        const response = await apiGet<{ url: string }>(`/admin/file-url${queryString({ bucket, path: clean })}`)
        const url = response.url.startsWith('/') ? `${API_ORIGIN}${response.url}` : response.url
        return { data: { signedUrl: url }, error: null }
      } catch (cause) {
        return { data: null, error: { message: (cause as Error).message } }
      }
    },
    async download(path: string) {
      const signed = await this.createSignedUrl(path, 300)
      if (signed.error || !signed.data?.signedUrl) return { data: null, error: signed.error }
      try {
        const response = await fetch(signed.data.signedUrl, { credentials: 'include' })
        if (!response.ok) throw new Error('The file could not be downloaded.')
        return { data: await response.blob(), error: null }
      } catch (cause) {
        return { data: null, error: { message: (cause as Error).message } }
      }
    },
    async upload(path: string, file: File | Blob, _options?: AnyRow) {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer())
        let binary = ''
        for (let index = 0; index < bytes.length; index += 8192) {
          binary += String.fromCharCode(...bytes.subarray(index, index + 8192))
        }
        const base64 = btoa(binary)
        const result = await apiPost<AnyRow>('/admin/uploads', {
          bucket,
          file_name: String(path).split('/').pop() ?? 'file',
          mime_type: file.type || 'application/octet-stream',
          base64,
          owner_type: 'admin',
        })
        return { data: { path: result.key, publicUrl: result.url, fullPath: result.key }, error: null }
      } catch (cause) {
        return { data: null, error: { message: (cause as Error).message } }
      }
    },
    async remove(paths: string[]) {
      try {
        for (const path of paths) {
          await apiDelete('/admin/uploads', { bucket, storage_key: String(path).replace(new RegExp(`^${bucket}/`), '') })
        }
        return { data: [], error: null }
      } catch (cause) {
        return { data: null, error: { message: (cause as Error).message } }
      }
    },
  }
}

async function findInventoryByAdjustmentId(inventoryId: string): Promise<AnyRow | null> {
  const result = await fetchPaged('/admin/inventory', {}, 5000)
  return result.items.find((row) => String(row.id) === String(inventoryId)) ?? null
}

async function findAssignment(assignmentId: string): Promise<AnyRow | null> {
  const result = await fetchPaged('/admin/drivers/assignments', {}, 5000)
  return result.items.find((row) => String(row.id) === String(assignmentId)) ?? null
}

async function callRpc(name: string, args: AnyRow = {}): Promise<any> {
  const p = (key: string) => args[`p_${key}`]

  switch (name) {
    case 'admin_dashboard_summary':
      return [await apiGet('/admin/overview')]

    case 'admin_list_products_page': {
      const params = {
        search: String(p('search') ?? '').trim() || undefined,
        seller_id: p('seller_id') ?? undefined,
        category_id: p('category_id') ?? undefined,
        moderation_status: p('moderation_status') ?? undefined,
        platform_only: p('platform_only') === true ? 'true' : undefined,
      }
      const page = Number(p('page') ?? 0)
      const pageSize = Math.min(100, Number(p('page_size') ?? 12))
      const result = await fetchPaged('/admin/products', params, Math.max(pageSize * (page + 1), 100))
      return result.items.slice(page * pageSize, (page + 1) * pageSize).map((row) => normalize(row))
    }

    case 'admin_count_products_page': {
      const params = {
        search: String(p('search') ?? '').trim() || undefined,
        seller_id: p('seller_id') ?? undefined,
        category_id: p('category_id') ?? undefined,
        moderation_status: p('moderation_status') ?? undefined,
        platform_only: p('platform_only') === true ? 'true' : undefined,
        page_size: 1,
      }
      const result = await apiGet<AnyRow>(`/admin/products${queryString(params)}`)
      return Number(result.count ?? 0)
    }

    case 'admin_get_product_by_id':
      return [normalize(await apiGet(`/admin/products/${p('product_id')}`))]

    case 'admin_list_vendor_directory_page': {
      const result = await fetchPaged('/admin/sellers', { search: p('search') || undefined }, 5000)
      const rows = result.items.map((row) => ({
        seller_id: row.id,
        shop_name: row.shop_name,
        contact_email: row.user?.email ?? row.contact_email ?? null,
        phone: row.phone ?? row.user?.phone ?? null,
        seller_status: String(row.status ?? '').toLowerCase(),
        vendor_locked: Boolean(row.vendor_locked ?? row.locked),
        total_products: Number(row.total_products ?? 0),
        pending_products: Number(row.pending_products ?? 0),
        approved_products: Number(row.approved_products ?? 0),
        rejected_products: Number(row.rejected_products ?? 0),
      }))
      const page = Number(p('page') ?? 0)
      const pageSize = Math.min(100, Number(p('page_size') ?? 12))
      return rows.slice(page * pageSize, (page + 1) * pageSize)
    }

    case 'admin_count_vendor_directory': {
      const result = await apiGet<AnyRow>(`/admin/sellers${queryString({ search: p('search') || undefined, page_size: 1 })}`)
      return Number(result.count ?? 0)
    }

    case 'admin_customer_summary':
    case 'admin_push_customer_summary':
      return (await fetchPaged('/admin/customers', {}, 5000)).items.map((row) => normalize(row))

    case 'admin_account_suspensions':
      return (await fetchPaged('/admin/account-suspensions', {}, 5000)).items.map((row) => normalize(row))

    case 'admin_list_product_deletion_requests':
      return (await fetchPaged('/admin/product-deletion-requests', {}, 5000)).items.map(mapProductDeletionRequest)

    case 'admin_moderate_product': {
      const result = await apiPatch(`/admin/products/${p('product_id')}/moderation`, {
        moderation_status: p('status'),
        reason: p('reason') ?? null,
      })
      return [normalize(result)]
    }

    case 'admin_delete_product':
      await apiDelete(`/admin/products/${p('product_id')}`)
      return [{}]

    case 'admin_review_product_deletion': {
      const result = await apiPatch(`/admin/product-deletion-requests/${p('request_id')}/review`, {
        approve: p('approve') === true,
        note: p('admin_note') ?? null,
      })
      return [normalize(result)]
    }

    case 'admin_confirm_customer_order': {
      const decision = String(p('decision') ?? 'confirmed')
      if (decision === 'confirmed' || decision === 'confirm') {
        return [await confirmAdminCustomerOrderRest(String(p('order_id')), {
          note: p('note') ?? null,
          deliveryDate: p('delivery_date') ?? null,
          windowStart: p('window_start') ?? null,
          windowEnd: p('window_end') ?? null,
          idempotencyKey: p('idempotency_key') ?? null,
        })]
      }
      return [await rejectAdminCustomerOrderRest(String(p('order_id')), {
        reason: String(p('note') || 'Order rejected.'),
        idempotencyKey: p('idempotency_key') ?? null,
      })]
    }

    case 'admin_list_vendor_pickups': {
      const result = await fetchPaged('/admin/vendor-pickups', {}, 5000)
      const orderId = p('order_id')
      return result.items.filter((row) => !orderId || String(row.order_id) === String(orderId)).map((row) => normalize(row))
    }

    case 'admin_list_overdue_vendor_pickups':
      return asArray(await apiGet('/admin/orders/pickups/overdue'))

    case 'admin_mark_vendor_picked_up':
      return [normalize(await apiPost(`/admin/vendor-pickups/${p('pickup_id')}/collected`, {
        idempotency_key: p('idempotency_key') ?? undefined,
        note: p('note') ?? undefined,
      }))]

    case 'admin_adjust_inventory': {
      const row = await findInventoryByAdjustmentId(String(p('inventory_id')))
      if (!row) throw new Error('Stock record could not be found.')
      return [normalize(await apiPost('/admin/inventory/adjust', {
        product_id: row.product_id,
        variant_id: row.variant_id ?? null,
        quantity: Number(p('new_quantity') ?? 0),
        note: p('note') ?? null,
      }))]
    }

    case 'admin_adjust_inventory_batch': {
      const changes = Array.isArray(p('changes')) ? p('changes') : []
      const adjustments: AnyRow[] = []
      for (const change of changes) {
        const row = await findInventoryByAdjustmentId(String(change.inventory_id ?? ''))
        if (!row) throw new Error('A stock record could not be found.')
        adjustments.push({
          product_id: row.product_id,
          variant_id: row.variant_id ?? null,
          quantity: Number(change.quantity ?? 0),
          note: String(p('note') ?? ''),
        })
      }
      await apiPost('/admin/inventory/bulk', { adjustments })
      return [{ affected_count: adjustments.length }]
    }

    case 'admin_create_inventory_with_note':
      return [normalize(await apiPost('/admin/inventory/adjust', {
        product_id: p('product_id'),
        variant_id: p('variant_id') ?? null,
        quantity: Number(p('quantity') ?? 0),
        note: p('note') ?? null,
      }))]

    case 'admin_get_commission_settings': {
      const payload = await apiGet<AnyRow>('/admin/store-settings/commission')
      const overrides = asArray(payload.overrides)
      const categoryRates: Record<string, number> = {}
      for (const row of overrides) {
        const key = String(row.key ?? '').split('.').pop() ?? ''
        if (key) categoryRates[key] = Number(row.value ?? 0)
      }
      return {
        default_percent: Number(payload.default_percent ?? 0),
        category_rates: categoryRates,
        updated_at: payload.updated_at ?? null,
      }
    }

    case 'admin_update_commission_settings': {
      const rates = (p('category_rates') ?? {}) as Record<string, number>
      const result = await apiPatch('/admin/store-settings/commission', { default_percent: Number(p('default_percent') ?? 0) })
      for (const [categoryId, percent] of Object.entries(rates)) {
        await apiPatch('/admin/store-settings/commission', { category_id: categoryId, percent })
      }
      return normalize(result)
    }

    case 'admin_get_delivery_pricing_settings': {
      const payload = await apiGet<AnyRow>('/admin/store-settings/delivery')
      return {
        origin_lat: payload.store_delivery_origin_lat ?? null,
        origin_lng: payload.store_delivery_origin_lng ?? null,
        origin_address: payload.store_delivery_origin_address ?? null,
        slabs: asArray(payload.store_delivery_slabs).map((row) => normalize(row)),
        updated_at: payload.updated_at ?? null,
      }
    }

    case 'admin_update_delivery_pricing_settings':
      return normalize(await apiPatch('/admin/store-settings/delivery', {
        store_delivery_origin_lat: p('origin_lat') ?? null,
        store_delivery_origin_lng: p('origin_lng') ?? null,
        store_delivery_origin_address: p('origin_address') ?? null,
        store_delivery_slabs: p('slabs') ?? [],
      }))

    case 'admin_get_jtbazar_food_delivery_settings': {
      const payload = await apiGet<AnyRow>('/admin/store-settings/food-area')
      return {
        hub_lat: payload.store_food_hub_lat ?? null,
        hub_lng: payload.store_food_hub_lng ?? null,
        radius_km: Number(payload.store_food_radius_km ?? 0),
        updated_at: payload.updated_at ?? null,
      }
    }

    case 'admin_update_jtbazar_food_delivery_settings':
      return normalize(await apiPatch('/admin/store-settings/food-area', {
        store_food_hub_lat: p('hub_lat') ?? null,
        store_food_hub_lng: p('hub_lng') ?? null,
        store_food_radius_km: Number(p('radius_km') ?? 0),
      }))

    case 'admin_find_customer_delivery_orders':
      return asArray(await apiPost('/admin/orders/batches/find-customers', { order_id: p('order_id') }))

    case 'admin_confirm_orders_with_delivery_batch': {
      const orderIds = Array.isArray(p('order_ids')) ? p('order_ids') : []
      const batchKey = p('idempotency_key') ? String(p('idempotency_key')) : null
      for (const orderId of orderIds) {
        await confirmAdminCustomerOrderRest(String(orderId), {
          deliveryDate: p('expected_delivery_date') ?? null,
          windowStart: p('delivery_window_start') ?? null,
          windowEnd: p('delivery_window_end') ?? null,
          note: p('delivery_note') ?? null,
          idempotencyKey: batchKey ? `${batchKey}:${orderId}` : null,
        })
      }
      const batch = await apiPost<AnyRow>('/admin/orders/batches/combined', {
        order_ids: orderIds,
        item_ids: Array.isArray(p('ready_item_ids')) ? p('ready_item_ids') : [],
        delivery_fee: Number(p('delivery_fee_override') ?? 0),
        fee_reason: p('fee_adjustment_reason') ?? null,
        delivery_date: p('expected_delivery_date') ?? undefined,
        window_start: p('delivery_window_start') ?? null,
        window_end: p('delivery_window_end') ?? null,
        note: p('delivery_note') ?? null,
      })
      return batch.id
    }

    case 'admin_create_followup_delivery_batch': {
      const batch = await apiPost<AnyRow>('/admin/orders/batches/followup', {
        order_ids: [p('order_id')],
        item_ids: Array.isArray(p('item_ids')) ? p('item_ids') : [],
        delivery_date: p('expected_delivery_date') ?? undefined,
        window_start: p('delivery_window_start') ?? null,
        window_end: p('delivery_window_end') ?? null,
        note: p('delivery_note') ?? null,
      })
      return batch.id
    }

    case 'admin_assign_driver_to_delivery_batch':
      return asArray(await apiPost(`/admin/orders/batches/${p('batch_id')}/assign-driver`, { driver_user_id: p('driver_user_id') })).length

    case 'admin_cancel_order_item':
      return [await cancelAdminOrderItemRest(String(p('item_id')), {
        reason: String(p('reason') ?? ''),
        quantity: p('quantity') ?? null,
        idempotencyKey: p('idempotency_key') ?? null,
      })]

    case 'admin_mark_order_item_stock_unavailable':
      return [await setAdminOrderItemStockRest(String(p('item_id')), {
        unavailable: true,
        note: p('note') ?? null,
        quantity: p('quantity') ?? null,
        arrangeDays: p('arrange_days') ?? 7,
        idempotencyKey: p('idempotency_key') ?? null,
      })]

    case 'admin_clear_order_item_stock_unavailable':
      return [await setAdminOrderItemStockRest(String(p('item_id')), {
        unavailable: false,
        note: p('note') ?? null,
        idempotencyKey: p('idempotency_key') ?? null,
      })]

    case 'admin_update_store_settings': {
      const values = storeSettingValues(p('settings') as AnyRow)
      const rows = await apiPatch('/admin/store-settings', { values })
      return storeSettingsFromRows(Array.isArray(rows) ? rows : [])
    }

    case 'admin_list_customer_reviews':
      return (await fetchPaged('/admin/reviews', {}, 5000)).items.map(mapReview)

    case 'admin_set_customer_review_status':
      return [normalize(await apiPatch(`/admin/reviews/${p('review_id')}/status`, { status: p('status') }))]

    case 'admin_set_vendor_lock':
      return normalize(await apiPatch(`/admin/sellers/${p('seller_id')}/lock`, {
        locked: p('locked') === true,
        reason: p('reason') ?? null,
      }))

    case 'admin_set_vendor_commission': {
      const result = await apiPatch(`/admin/sellers/${p('seller_id')}/commission`, { enabled: p('enabled') === true })
      return {
        seller_id: p('seller_id'),
        commission_enabled: p('enabled') === true,
        products_updated: Number((result as AnyRow)?.products_updated ?? 0),
        changed: true,
      }
    }

    case 'admin_set_vendor_product_publishing_permission':
      return normalize(await apiPatch(`/admin/sellers/${p('seller_id')}/publishing`, { enabled: p('enabled') === true }))

    case 'admin_review_seller':
      return [normalize(await apiPatch(`/admin/sellers/${p('seller_id')}/review`, {
        status: p('status'),
        reason: p('reason') ?? null,
      }))]

    case 'admin_decide_marketplace_case':
      return [normalize(await apiPatch(`/admin/cases/${p('case_id')}/decision`, {
        decision: p('status'),
        admin_decision: p('decision'),
      }))]

    case 'admin_list_vendor_settlement_balances':
      return asArray(await apiGet('/admin/settlements/balances'))

    case 'admin_list_vendor_settlement_candidates': {
      const result = await fetchPaged('/admin/settlements/candidates', { seller_id: p('seller_id') }, 5000)
      return result.items.map((row, index) => ({ ...row, total_count: index === 0 ? result.count : 0 }))
    }

    case 'admin_unread_notification_count': {
      const result = await fetchPaged('/admin/notifications', {}, 5000)
      return result.items.filter((row) => !row.read_at).length
    }

    case 'admin_record_case_refund':
      return String((await apiPost<AnyRow>('/admin/refunds', {
        case_id: p('case_id'),
        amount: Number(p('amount') ?? 0),
        method: String(p('method') ?? 'other').toLowerCase(),
        reference: p('reference') ?? null,
        note: String(p('admin_note') ?? '').trim(),
        idempotency_key: p('idempotency_key') ?? `case-refund-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      })).id ?? '')

    case 'admin_update_refund_status':
      return normalize(await apiPatch(`/admin/refunds/${p('refund_id')}/status`, {
        status: p('status'),
        reference: p('reference') ?? null,
        note: p('admin_note') ?? null,
      }))

    case 'admin_set_refund_method':
      return normalize(await apiPatch(`/admin/refunds/${p('refund_id')}/method`, {
        method: String(p('method') ?? 'other').toLowerCase(),
        reference: p('reference') ?? null,
      }))

    case 'admin_create_vendor_settlement':
      return String((await apiPost<AnyRow>('/admin/settlements', {
        seller_id: p('seller_id'),
        item_ids: Array.isArray(p('order_item_ids')) ? p('order_item_ids') : [],
        method: String(p('method') ?? 'other').toLowerCase(),
        reference: p('reference') ?? null,
        admin_note: String(p('admin_note') ?? '').trim(),
        idempotency_key: p('idempotency_key') ?? `vendor-settlement-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      })).id ?? '')

    case 'admin_list_driver_customers':
      return (await fetchPaged('/admin/drivers/customers', {}, 5000)).items.map(mapUser)

    case 'admin_list_driver_applications':
      return (await fetchPaged('/admin/drivers/applications', {}, 5000)).items.map((row) => normalize(row))

    case 'admin_list_driver_assignments_v2':
    case 'admin_list_order_driver_assignments_v2':
    case 'admin_list_all_manual_order_driver_assignments': {
      const orderIds = Array.isArray(p('order_ids')) ? p('order_ids').map(String) : []
      const result = await fetchPaged('/admin/drivers/assignments', {}, 5000)
      return result.items
        .filter((row) => !orderIds.length || orderIds.includes(String(row.order_id)))
        .map(mapDriverAssignment)
    }

    case 'admin_list_driver_cash_reconciliation':
    case 'admin_list_manual_order_driver_cash_reconciliation':
      return (await fetchPaged('/admin/drivers/cash', {}, 5000)).items.map(mapDriverCash)

    case 'admin_set_customer_driver_access':
      return [normalize(await apiPatch(`/admin/drivers/customers/${p('user_id')}/access`, { enabled: p('enabled') === true }))]

    case 'admin_review_driver_application':
      return [normalize(await apiPatch(`/admin/drivers/applications/${p('application_id')}/review`, {
        status: p('decision'),
        note: p('admin_note') ?? null,
      }))]

    case 'admin_update_driver_company_name': {
      const applications = (await fetchPaged('/admin/drivers/applications', {}, 5000)).items
      const application = applications.find((row) => String(row.user_id) === String(p('user_id')))
      if (!application) throw new Error('Driver application could not be found.')
      return [normalize(await apiPatch(`/admin/drivers/applications/${application.id}/company`, {
        company_name: p('company_name') ?? null,
      }))]
    }

    case 'admin_reconcile_driver_cash':
    case 'admin_reconcile_manual_order_driver_cash':
      return [normalize(await apiPost('/admin/drivers/cash/reconcile', {
        assignment_id: p('assignment_id'),
        amount: Number(p('amount') ?? 0),
        note: p('note') ?? null,
      }))]

    case 'admin_get_driver_delivery_proof_path':
    case 'admin_get_manual_order_delivery_proof_path': {
      const assignment = await findAssignment(String(p('assignment_id')))
      if (!assignment?.driver_user_id) return null
      const response = await apiGet<{ url: string }>(`/admin/drivers/${assignment.driver_user_id}/proof-url${queryString({ assignment_id: p('assignment_id') })}`)
      return response.url
    }

    case 'admin_list_manual_order_drivers': {
      const rows = asArray(await apiGet('/admin/manual-orders/drivers'))
      return rows.map((row) => {
        const user = row.user ?? {}
        return {
          driver_user_id: row.user_id ?? row.driver_user_id ?? user.id,
          driver_name: row.full_name ?? user.full_name ?? 'Driver',
          driver_phone: row.phone ?? user.phone ?? '',
          company_name: row.company_name ?? null,
          vehicle_type: row.vehicle_type ?? null,
        }
      })
    }

    case 'admin_list_manual_order_driver_assignments_v2': {
      const result = await fetchPaged('/admin/drivers/assignments', {}, 5000)
      return result.items
        .filter((row) => !p('order_id') || String(row.order_id) === String(p('order_id')))
        .map((row) => normalize(row))
    }

    case 'admin_get_manual_order_delivery_otp': {
      const assignment = await findAssignment(String(p('assignment_id')))
      if (!assignment?.order_id) return null
      const response = await apiGet<AnyRow>(`/admin/manual-orders/${assignment.order_id}/otp`)
      return response.otp ?? response.code ?? (response.status === 'available' ? 'available' : null)
    }

    case 'admin_generate_manual_order_delivery_otp': {
      const assignment = await findAssignment(String(p('assignment_id')))
      if (!assignment?.order_id) throw new Error('Assignment could not be found.')
      const response = await apiPost<AnyRow>(`/admin/manual-orders/${assignment.order_id}/otp/generate`)
      return response.otp ?? response.code ?? null
    }

    case 'admin_update_manual_order_item_fulfillment': {
      const action = String(p('action') ?? '')
      const centralAction = action === 'vendor_approved' ? 'approve'
        : action === 'vendor_rejected' ? 'reject'
          : action === 'mark_ready' ? 'ready'
            : action
      return [normalize(await apiPatch(`/admin/manual-orders/items/${p('item_id')}/fulfillment`, {
        action: centralAction,
        note: p('note') ?? null,
      }))]
    }

    case 'admin_assign_driver_to_manual_order':
      return [normalize(await apiPost(`/admin/manual-orders/${p('manual_order_id')}/assign-driver`, {
        driver_user_id: p('driver_user_id'),
        item_ids: Array.isArray(p('item_ids')) ? p('item_ids') : [],
      }))]

    case 'admin_save_manual_order':
      if (p('order_id')) return [normalize(await apiPatch(`/admin/manual-orders/${p('order_id')}`, args))]
      return [normalize(await apiPost('/admin/manual-orders', args))]

    case 'admin_delete_manual_order':
      await apiDelete(`/admin/manual-orders/${p('order_id')}`)
      return [{}]

    case 'admin_list_approved_drivers': {
      const rows = asArray(await apiGet('/admin/manual-orders/drivers'))
      return rows.map((row) => ({
        ...row,
        user_id: row.user_id ?? row.driver_user_id ?? row.user?.id ?? null,
        full_name: row.full_name ?? row.user?.full_name ?? 'Driver',
        phone: row.phone ?? row.user?.phone ?? '',
        enabled: row.enabled ?? true,
      }))
    }

    case 'admin_create_combined_driver_batch': {
      const orderIds = Array.isArray(p('order_ids')) ? p('order_ids') : []
      const batch = await apiPost<AnyRow>('/admin/orders/batches/combined', { order_ids: orderIds })
      return batch.id
    }

    case 'current_user_is_admin': {
      const response = await apiGet<{ isAdmin: boolean }>('/account/admin-status')
      return response.isAdmin === true
    }

    default:
      throw new Error(`The ${name} operation is not available through the central API.`)
  }
}

async function invokeFunction(name: string, args: AnyRow = {}): Promise<{ data: any; error: { message: string } | null }> {
  try {
    const body = args.body ?? {}
    switch (name) {
      case 'admin-account-suspension': {
        const suspended = String(body.action ?? '') === 'suspend'
        const result = await apiPatch(`/admin/customers/${body.user_id}/suspension`, { suspended, reason: body.reason ?? null })
        return { data: { ok: true, user_id: body.user_id, suspended, email_sent: false, result }, error: null }
      }
      case 'vendor-document-access': {
        const response = await apiGet<{ url: string }>(`/admin/sellers/${body.seller_profile_id}/document-url${queryString({ document_type: body.document_type })}`)
        return { data: { signed_url: response.url }, error: null }
      }
      case 'firebase-push-notifications': {
        const result = await apiPost<AnyRow>('/admin/push/test', { user_id: body.user_id })
        return { data: { success: true, sent: Number(result.sent ?? 0), failed: Number(result.failed ?? 0), message: result.message }, error: null }
      }
      case 'commerce-email':
      case 'support-email':
        return { data: { sent: false }, error: null }
      default:
        throw new Error(`The ${name} service is not available through the central API.`)
    }
  } catch (cause) {
    return { data: null, error: { message: (cause as Error).message } }
  }
}

export function getAdminClient(): AdminClient {
  return {
    auth: {
      async getUser() {
        const session = getAdminSession()
        if (!session) return { data: { user: null }, error: { message: 'Sign in is required.' } }
        return { data: { user: session.user }, error: null }
      },
      async getSession() {
        const session = getAdminSession()
        return { data: { session }, error: null }
      },
      async signOut() {
        return { error: null }
      },
      onAuthStateChange() {
        return { data: { subscription: { unsubscribe() {} } } }
      },
    },
    rpc<T = any[]>(name: string, args: AnyRow = {}) {
      return callRpc(name, args)
        .then((data) => ({ data: data as T, error: null }))
        .catch((cause: Error) => ({ data: null as T, error: { message: cause.message } }))
    },
    from<T extends AnyRow = any>(table: string): AdminQueryBuilder<T> {
      return new AdminQueryBuilder<T>(table)
    },
    functions: {
      invoke: invokeFunction,
    },
    storage: {
      from: storageBucket,
    },
    channel: compatChannel,
    removeChannel(_channel?: unknown) {
      if (_channel && typeof (_channel as { unsubscribe?: unknown }).unsubscribe === 'function') (_channel as { unsubscribe: () => unknown }).unsubscribe()
      return Promise.resolve()
    },
  }
}
