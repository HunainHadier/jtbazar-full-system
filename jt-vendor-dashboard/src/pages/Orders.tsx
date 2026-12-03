import { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Clock3, LoaderCircle, MapPin, Package, Printer, RefreshCw, Search, ShoppingBag, Truck } from 'lucide-react'
import { Badge, Button, Card, Modal, PageHeader } from '../components/ui'
import { useVendorAuth } from '../context/VendorAuthContext'
import {
  acceptVendorSuborder,
  createIdempotencyKey,
  declineVendorSuborder,
  getVendorSuborder,
  listVendorOrders,
  listVendorSuborders,
  markOrderReady,
  markVendorSuborderReady,
  reportVendorSuborderStock,
  startVendorSuborderProcessing,
  VENDOR_ORDERS_PAGE_SIZE,
  VENDOR_SUBORDERS_PAGE_SIZE,
  type VendorOrderItem,
  type VendorSuborder,
  type VendorSuborderDetailResponse,
  type VendorSuborderItem,
  type VendorSuborderWorkflow,
} from '../services/marketplaceApi'
import { useApp } from '../store'
import { formatPKR } from '../utils'

type OrderGroup = {
  orderId: string
  orderNumber: string
  createdAt: string
  status: string
  confirmationStatus: string | null
  pickupStatus: string | null
  items: VendorOrderItem[]
  total: number
}

const STATUS_OPTIONS = [
  { value: 'all', label: 'All orders' },
  { value: 'pending', label: 'Pending' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'not_delivered', label: 'Not delivered' },
] as const

function groupOrders(rows: VendorOrderItem[]): OrderGroup[] {
  const groups = new Map<string, OrderGroup>()
  for (const row of rows) {
    const orderId = String(row.order_id ?? '')
    if (!orderId) continue
    const existing = groups.get(orderId)
    if (existing) {
      existing.items.push(row)
      existing.total += Number(row.line_total ?? 0)
      continue
    }
    groups.set(orderId, {
      orderId,
      orderNumber: String(row.order_number ?? orderId.slice(0, 8)),
      createdAt: String(row.order_created_at ?? row.created_at ?? ''),
      status: String(row.vendor_fulfillment_status ?? 'unknown').replaceAll('_', ' '),
      confirmationStatus: row.order_confirmation_status == null ? null : String(row.order_confirmation_status),
      pickupStatus: row.pickup_status == null ? null : String(row.pickup_status),
      items: [row],
      total: Number(row.line_total ?? 0),
    })
  }
  return [...groups.values()]
}

function sharedOrUnavailable(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : ''
  return text || 'Not shared in the vendor order view'
}

function formatDate(value: string | null | undefined) {
  if (!value) return 'Not available'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Not available' : date.toLocaleString()
}

function statusTone(status: string): 'forest' | 'amber' | 'danger' | 'neutral' {
  if (status === 'delivered' || status === 'collected by jtbazar') return 'forest'
  if (status === 'cancelled') return 'danger'
  if (status === 'pending' || status === 'awaiting vendor') return 'amber'
  return 'neutral'
}

function pickupNote(order: OrderGroup): string {
  if (order.status === 'cancelled') return 'Cancelled by admin'
  switch (order.pickupStatus) {
    case 'ready_for_pickup': return 'Ready for pickup · JTBazar collection pending'
    case 'picked_up': return 'Collected by JTBazar · Awaiting JTBazar dispatch'
    case 'cancelled': return 'Pickup cancelled'
    default: return 'Awaiting JTBazar collection'
  }
}

/** Legacy order-item view, kept as a compatibility path while suborders become the default. */
function LegacyOrdersPage() {
  const { user } = useVendorAuth()
  const [orders, setOrders] = useState<VendorOrderItem[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [status, setStatus] = useState<string>('all')
  const [page, setPage] = useState(0)
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null)
  const [details, setDetails] = useState<OrderGroup | null>(null)

  const load = useCallback(async (quiet = false) => {
    if (!user) { setOrders([]); setLoading(false); return }
    if (quiet) setRefreshing(true)
    else setLoading(true)
    setError('')
    try {
      const rows = await listVendorOrders({ page, pageSize: VENDOR_ORDERS_PAGE_SIZE, search: debouncedSearch, status })
      setOrders(rows)
    } catch (cause) {
      setOrders([])
      setError(cause instanceof Error ? cause.message : 'Live orders could not be loaded.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [user?.id, page, debouncedSearch, status])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim())
      setPage(0)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [search])


  const groups = useMemo(() => groupOrders(orders), [orders])

  const canMarkReady = (order: OrderGroup) => {
    if (order.confirmationStatus !== 'confirmed' || order.pickupStatus !== 'awaiting_vendor') return false
    const activeItems = order.items.filter(item => String(item.vendor_fulfillment_status ?? '') !== 'cancelled')
    if (!activeItems.length) return false
    return activeItems.every(item => ['pending', 'accepted', 'processing'].includes(String(item.vendor_fulfillment_status ?? 'pending')))
  }

  const totalOrders = Number(orders[0]?.total_orders ?? groups.length)
  const pageCount = Math.max(1, Math.ceil(totalOrders / VENDOR_ORDERS_PAGE_SIZE))
  const currentPage = Math.min(page, pageCount - 1)

  const resetPage = () => setPage(0)

  const markReady = async (order: OrderGroup) => {
    if (!order.orderId) return
    setBusyOrderId(order.orderId)
    setError('')
    try {
      await markOrderReady(order.orderId)
      await load(true)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Order could not be marked ready for pickup.')
    } finally {
      setBusyOrderId(null)
    }
  }

  const pickupCount = groups.filter(order => order.pickupStatus === 'awaiting_vendor' && canMarkReady(order)).length
  const readyCount = groups.filter(order => order.pickupStatus === 'ready_for_pickup').length

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow={<><ShoppingBag size={12} /> Marketplace orders</>}
        title="Orders from your customers."
        description="Compatibility view backed by the existing vendor order-items API. Use the Suborders view for the current fulfilment lifecycle."
        actions={<Button variant="secondary" onClick={() => void load(true)} disabled={loading || refreshing}>
          {refreshing ? <LoaderCircle size={14} className="animate-spin" /> : <RefreshCw size={14} />} Refresh
        </Button>}
      />
      {error ? <Card className="border border-red-200 bg-red-50 p-4"><p className="text-xs font-semibold text-red-800">Orders could not be loaded</p><p className="mt-1 text-xs text-red-700">{error}</p><Button size="sm" variant="secondary" className="mt-3" onClick={() => void load()}>Try again</Button></Card> : null}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="p-4"><p className="font-display text-2xl font-semibold text-forest tabular">{loading ? '—' : totalOrders}</p><p className="mt-1 text-[9px] font-semibold uppercase tracking-wider text-muted">Orders in view</p></Card>
        <Card className="p-4"><p className="font-display text-2xl font-semibold text-amber-700 tabular">{loading ? '—' : pickupCount}</p><p className="mt-1 text-[9px] font-semibold uppercase tracking-wider text-muted">Waiting for dispatch</p></Card>
        <Card className="p-4"><p className="font-display text-2xl font-semibold text-sage-700 tabular">{loading ? '—' : readyCount}</p><p className="mt-1 text-[9px] font-semibold uppercase tracking-wider text-muted">Ready for pickup</p></Card>
      </div>
      <Card className="p-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-[9px] font-semibold uppercase tracking-wider text-muted">Search</span>
            <span className="relative block">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#9AA093]" />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Order number or product…" className="h-9 w-full rounded-lg border border-line bg-white pl-9 pr-3 text-[11px] outline-none focus:border-sage-600" />
            </span>
          </label>
          <label className="sm:w-48">
            <span className="mb-1 block text-[9px] font-semibold uppercase tracking-wider text-muted">Delivery status</span>
            <select value={status} onChange={e => { setStatus(e.target.value); resetPage() }} className="h-9 w-full rounded-lg border border-line bg-white px-3 text-[11px] font-semibold text-[#62695F]" aria-label="Filter orders by delivery status">
              {STATUS_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
        </div>
      </Card>
      <Card className="overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-12 text-xs text-muted"><LoaderCircle size={16} className="animate-spin" />Loading live orders…</div>
        ) : groups.length ? (
          <div className="divide-y divide-line">
            {groups.map(order => (
              <article key={order.orderId} className="p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="grid h-9 w-9 flex-none place-items-center rounded-lg bg-cream-100 text-sage-700"><Package size={15} /></span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs font-semibold text-ink">{order.orderNumber}</p>
                        <Badge tone={statusTone(order.status)}>{order.status}</Badge>
                      </div>
                      <p className="mt-1.5 text-[11px] font-medium leading-relaxed text-ink">{order.items[0]?.product_name_snapshot ?? 'Order items'}{order.items.length > 1 ? ` +${order.items.length - 1} more item(s)` : ''}</p>
                      <p className="mt-1 text-[9px] text-muted">Qty {order.items.reduce((sum, item) => sum + Number(item.quantity ?? 0), 0)} · {order.items.length} item line(s)</p>
                      <p className="mt-1 flex items-center gap-1 text-[9px] text-muted"><Clock3 size={10} />{formatDate(order.createdAt)}</p>
                      <p className="mt-1 flex items-center gap-1 text-[9px] font-semibold text-sage-700"><Truck size={10} />{pickupNote(order)}</p>
                    </div>
                  </div>
                  <div className="flex min-w-0 flex-col gap-2 sm:items-end">
                    <p className="text-sm font-semibold text-forest">{formatPKR(order.total)}</p>
                    <p className="flex items-center gap-1 text-[9px] text-muted"><MapPin size={10} />{sharedOrUnavailable(order.items[0]?.delivery_location_name)}</p>
                    <div className="flex flex-wrap gap-2 sm:justify-end">
                      <Button size="sm" variant="secondary" onClick={() => setDetails(order)}>View Details</Button>
                      {canMarkReady(order) ? (
                        <Button size="sm" variant="primary" disabled={busyOrderId === order.orderId} onClick={() => void markReady(order)}>
                          {busyOrderId === order.orderId ? <LoaderCircle size={12} className="animate-spin" /> : <CheckCircle2 size={12} />} Legacy ready
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="p-10 text-center">
            <ShoppingBag size={24} className="mx-auto text-muted" />
            <p className="mt-2 text-xs font-semibold text-ink">{orders.length || search !== '' || status !== 'all' ? 'No orders match these filters' : 'No orders found'}</p>
            <p className="mt-1 text-[9px] text-muted">Only live seller orders are shown. Adjust the search or status filter to see more.</p>
          </div>
        )}
      </Card>
      {!loading && totalOrders > 0 ? (
        <Card className="flex flex-wrap items-center justify-between gap-3 p-3">
          <p className="text-[10px] text-muted">{totalOrders} order(s) found · Page {currentPage + 1} of {pageCount}</p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] text-muted">{VENDOR_ORDERS_PAGE_SIZE} orders per page</span>
            <Button size="sm" variant="secondary" disabled={currentPage <= 0} onClick={() => setPage(current => Math.max(0, current - 1))}>Previous</Button>
            <Button size="sm" variant="secondary" disabled={currentPage >= pageCount - 1} onClick={() => setPage(current => Math.min(pageCount - 1, current + 1))}>Next</Button>
          </div>
        </Card>
      ) : null}
      <p className="text-[9px] leading-relaxed text-muted">Showing live orders from the existing vendor order API. “Ready for pickup” uses the existing vendor_mark_order_ready workflow; JTBazar collection and customer confirmation are read from the existing pickup-status API.</p>

      <Modal
        open={Boolean(details)}
        onClose={() => setDetails(null)}
        title="Order details"
        description={details ? `${details.orderNumber} · ${formatDate(details.createdAt)}` : undefined}
        size="lg"
        footer={<>
          <Button variant="secondary" onClick={() => window.print()}><Printer size={14} /> Print product slip</Button>
          <Button variant="primary" onClick={() => setDetails(null)}>Close</Button>
        </>}
      >
        {details ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-line bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2"><Badge tone={statusTone(details.status)}>{details.status}</Badge><Badge tone="neutral">{pickupNote(details)}</Badge></div>
                <p className="text-sm font-semibold text-forest">{formatPKR(details.total)}</p>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[10px] text-muted">
                <span>Order ID: <strong className="font-mono text-ink">{details.orderId}</strong></span>
                <span>Placed: <strong className="text-ink">{formatDate(details.createdAt)}</strong></span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-[10px] font-semibold text-ink">
                <span className="flex items-center gap-1"><Truck size={12} className="text-sage-700" />Pickup: {details.pickupStatus ? details.pickupStatus.replaceAll('_', ' ') : 'not available'}</span>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl bg-cream-50 p-3"><p className="text-[8px] font-semibold uppercase tracking-wider text-muted">Customer</p><p className="mt-1 text-[10px] text-ink">{sharedOrUnavailable(details.items[0]?.customer_name)}</p><p className="mt-0.5 text-[9px] text-muted">Phone: {sharedOrUnavailable(details.items[0]?.customer_phone)}</p></div>
              <div className="rounded-xl bg-cream-50 p-3"><p className="text-[8px] font-semibold uppercase tracking-wider text-muted">Delivery area</p><p className="mt-1 text-[10px] text-ink">{sharedOrUnavailable(details.items[0]?.delivery_location_name)}</p></div>
            </div>
            <div className="print-slip">
              <h3 className="text-[10px] font-semibold uppercase tracking-wider text-forest">Products in this order</h3>
              <div className="mt-2 divide-y divide-line rounded-xl border border-line">
                {details.items.map((item, index) => {
                  const variant = item.variant_snapshot
                  const variantLabel = typeof variant === 'string' ? variant : variant && typeof variant === 'object' ? Object.values(variant).filter(Boolean).join(' / ') : ''
                  const foodConfig = item.product_snapshot && typeof item.product_snapshot === 'object' ? (item.product_snapshot as Record<string, any>).food_configuration : null
                  const foodChoices = foodConfig && Array.isArray(foodConfig.selections) ? foodConfig.selections.flatMap((group: any) => Array.isArray(group.options) ? group.options.map((option: any) => String(option.name ?? '')).filter(Boolean) : []) : []
                  return (
                    <div key={String(item.id ?? index)} className="flex flex-wrap items-start justify-between gap-3 p-3">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-ink">{String(item.product_name_snapshot ?? 'Product')}</p>
                        <p className="mt-0.5 text-[9px] text-muted">SKU: {String(item.sku_snapshot ?? '—')}{variantLabel ? ` · ${variantLabel}` : ''}</p>
                        <p className="mt-0.5 text-[9px] text-muted">Quantity: {Number(item.quantity ?? 0)} × {formatPKR(Number(item.unit_price ?? 0))}</p>
                        {foodChoices.length>0&&<p className="mt-1 text-[9px] text-muted">Food choices: {foodChoices.join(', ')}</p>}
                        {foodConfig?.special_instructions&&<p className="mt-1 text-[9px] text-muted">Preparation instructions: {String(foodConfig.special_instructions)}</p>}
                      </div>
                      <p className="text-[11px] font-semibold text-forest">{formatPKR(Number(item.line_total ?? 0))}</p>
                    </div>
                  )
                })}
              </div>
              <div className="mt-2 flex justify-between border-t border-line pt-2 text-[11px] font-semibold"><span>Your items total</span><span className="text-forest">{formatPKR(details.total)}</span></div>
            </div>
            <p className="rounded-lg bg-[#FBFAF5] p-3 text-[9px] leading-relaxed text-muted">Customer contact, payment and full delivery address are not shared with vendor accounts. Order dates, items, quantities and prices come from live records you are authorized to see.</p>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Suborder-centric order management                                    */
/* ------------------------------------------------------------------ */

const SUBORDER_STATUS_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'processing', label: 'Processing' },
  { value: 'ready_for_dispatch', label: 'Ready for dispatch' },
  { value: 'cancelled', label: 'Cancelled' },
] as const

const WORKFLOW_OPTIONS: Array<{ value: VendorSuborderWorkflow | 'all'; label: string }> = [
  { value: 'all', label: 'All workflows' },
  { value: 'food', label: 'Food' },
  { value: 'commerce', label: 'Commerce' },
]

type SuborderAction = 'accept' | 'decline' | 'processing' | 'ready'
type StockReportTarget = { suborder: VendorSuborder; item: VendorSuborderItem }
type SuborderGroup = {
  orderId: string
  orderNumber: string
  createdAt: string | null
  suborders: VendorSuborder[]
}

function readable(value: string | null | undefined): string {
  return value ? value.replaceAll('_', ' ') : 'Not available'
}

function suborderStatusTone(status: string): 'forest' | 'amber' | 'danger' | 'neutral' | 'sage' {
  const value = status.toLowerCase()
  if (value === 'ready_for_dispatch' || value === 'shipped' || value === 'delivered') return 'forest'
  if (value === 'processing') return 'sage'
  if (value === 'pending' || value === 'accepted') return 'amber'
  if (value === 'cancelled' || value === 'failed' || value === 'returned') return 'danger'
  return 'neutral'
}

function availableSuborderActions(suborder: VendorSuborder): SuborderAction[] {
  const status = String(suborder.fulfillment_status ?? 'pending').toLowerCase()
  const acceptance = String(suborder.acceptance_status ?? 'pending').toLowerCase()
  const hasRemaining = suborder.items.some(item => Number(item.remaining_quantity ?? 0) > 0)
  if (!hasRemaining) return []

  if (acceptance === 'pending') return ['accept', 'decline']
  if (acceptance !== 'accepted') return []
  const actions: SuborderAction[] = []
  if (['pending', 'accepted'].includes(status)) actions.push('processing')
  // The backend still enforces the customer-confirmation gate for handover.
  if (['pending', 'accepted', 'processing'].includes(status)) actions.push('ready')
  return actions
}

function canReportStock(suborder: VendorSuborder, item: VendorSuborderItem): boolean {
  const status = String(suborder.fulfillment_status ?? 'pending').toLowerCase()
  return ['pending', 'accepted', 'processing'].includes(status)
    && Number(item.remaining_quantity ?? 0) > 0
    && !item.stock_unavailable_at
}

function groupSuborders(rows: VendorSuborder[]): SuborderGroup[] {
  const groups = new Map<string, SuborderGroup>()
  for (const suborder of rows) {
    const orderId = String(suborder.order?.id ?? 'unknown')
    const existing = groups.get(orderId)
    if (existing) {
      existing.suborders.push(suborder)
      continue
    }
    groups.set(orderId, {
      orderId,
      orderNumber: readable(suborder.order?.order_number),
      createdAt: suborder.order?.created_at ?? null,
      suborders: [suborder],
    })
  }
  return [...groups.values()]
}

function SuborderOrdersView() {
  const { user, seller } = useVendorAuth()
  const foodBusiness = ['restaurant', 'grocery_store', 'bakery', 'cafe'].includes(String(seller?.business_type ?? '').toLowerCase())
  const { pushToast } = useApp()
  const [suborders, setSuborders] = useState<VendorSuborder[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [status, setStatus] = useState<string>('all')
  const [workflow, setWorkflow] = useState<VendorSuborderWorkflow | 'all'>(foodBusiness ? 'food' : 'all')
  const [page, setPage] = useState(0)
  const [busySuborderId, setBusySuborderId] = useState<string | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [detail, setDetail] = useState<VendorSuborderDetailResponse | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [stockTarget, setStockTarget] = useState<StockReportTarget | null>(null)
  const [stockQuantity, setStockQuantity] = useState('')
  const [stockReason, setStockReason] = useState('')
  const [stockKey, setStockKey] = useState('')
  const [declineTarget, setDeclineTarget] = useState<VendorSuborder | null>(null)
  const [declineReason, setDeclineReason] = useState('')
  const [declineKey, setDeclineKey] = useState('')

  const load = useCallback(async (quiet = false) => {
    if (!user) {
      setSuborders([])
      setTotal(0)
      setLoading(false)
      return
    }
    if (quiet) setRefreshing(true)
    else setLoading(true)
    setError('')
    try {
      const response = await listVendorSuborders({
        page,
        pageSize: VENDOR_SUBORDERS_PAGE_SIZE,
        search: debouncedSearch,
        status,
        workflow,
      })
      setSuborders(response.suborders ?? [])
      setTotal(Number(response.total ?? response.suborders?.length ?? 0))
    } catch (cause) {
      setSuborders([])
      setTotal(0)
      setError(cause instanceof Error ? cause.message : 'Live suborders could not be loaded.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [user?.id, page, debouncedSearch, status, workflow])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim())
      setPage(0)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (!user) return
    let timer: number | null = null
    const onRealtime = (event: Event) => {
      const detail = (event as CustomEvent<{ name?: string }>).detail
      if (!detail?.name?.startsWith('vendor.order.') && !detail?.name?.startsWith('vendor.refund.')) return
      if (timer !== null) window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        void load(true)
        if (detailId) void getVendorSuborder(detailId).then(setDetail).catch(() => undefined)
      }, 150)
    }
    window.addEventListener('jtbazar-vendor-realtime', onRealtime)
    return () => {
      window.removeEventListener('jtbazar-vendor-realtime', onRealtime)
      if (timer !== null) window.clearTimeout(timer)
    }
  }, [user?.id, load, detailId])

  const openDetails = (suborderId: string) => {
    setDetailId(suborderId)
    setDetail(null)
    setDetailError('')
    setDetailLoading(true)
    void getVendorSuborder(suborderId)
      .then(setDetail)
      .catch((cause: unknown) => {
        setDetailError(cause instanceof Error ? cause.message : 'Suborder details could not be loaded.')
      })
      .finally(() => setDetailLoading(false))
  }

  const runAction = async (suborder: VendorSuborder, action: SuborderAction) => {
    if (action === 'decline') {
      setDeclineTarget(suborder)
      setDeclineReason('')
      setDeclineKey(createIdempotencyKey())
      setError('')
      return
    }
    setBusySuborderId(suborder.id)
    setError('')
    try {
      const idempotencyKey = createIdempotencyKey()
      if (action === 'accept') await acceptVendorSuborder(suborder.id, { idempotencyKey })
      else if (action === 'processing') await startVendorSuborderProcessing(suborder.id, { idempotencyKey })
      else await markVendorSuborderReady(suborder.id, { idempotencyKey })
      pushToast('Suborder updated', `${suborder.suborder_number} is now ${action === 'ready' ? 'ready for dispatch' : action}.`, 'success')
      await load(true)
      if (detailId === suborder.id) openDetails(suborder.id)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'The suborder action could not be completed.'
      setError(message)
      pushToast('Action failed', message, 'error')
    } finally {
      setBusySuborderId(null)
    }
  }

  const openStockReport = (target: StockReportTarget) => {
    setStockTarget(target)
    setStockQuantity(String(Math.min(99, Math.max(1, Number(target.item.remaining_quantity ?? 0)))))
    setStockReason('')
    setStockKey(createIdempotencyKey())
    setError('')
  }

  const submitStockReport = async () => {
    if (!stockTarget) return
    const quantity = Number(stockQuantity)
    const maxQuantity = Math.min(99, Number(stockTarget.item.remaining_quantity ?? 0))
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > maxQuantity) {
      setError(`Enter a whole number between 1 and ${maxQuantity} for this item.`)
      return
    }
    if (stockReason.trim().length < 3) {
      setError('Add a reason of at least 3 characters before reporting unavailable stock.')
      return
    }
    setBusySuborderId(stockTarget.suborder.id)
    setError('')
    try {
      const result = await reportVendorSuborderStock(stockTarget.suborder.id, {
        orderItemId: stockTarget.item.id,
        quantity,
        reason: stockReason,
        idempotencyKey: stockKey,
      })
      pushToast(
        result.replayed ? 'Report already recorded' : 'Out-of-stock reported',
        `${stockTarget.item.product_name_snapshot} was sent for customer decision.`,
        result.replayed ? 'info' : 'success',
      )
      setStockTarget(null)
      await load(true)
      if (detailId === stockTarget.suborder.id) openDetails(stockTarget.suborder.id)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'The out-of-stock report could not be sent.'
      setError(message)
      pushToast('Report failed', message, 'error')
    } finally {
      setBusySuborderId(null)
    }
  }

  const submitDecline = async () => {
    if (!declineTarget) return
    if (declineReason.trim().length < 3) {
      setError('Add a reason of at least 3 characters before declining this suborder.')
      return
    }
    setBusySuborderId(declineTarget.id)
    setError('')
    try {
      await declineVendorSuborder(declineTarget.id, { reason: declineReason, idempotencyKey: declineKey })
      pushToast('Decline recorded', `${declineTarget.suborder_number} was sent to JTBazar for review. The order remains pending.`, 'success')
      setDeclineTarget(null)
      await load(true)
      if (detailId === declineTarget.id) openDetails(declineTarget.id)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'The decline could not be recorded.'
      setError(message)
      pushToast('Decline failed', message, 'error')
    } finally {
      setBusySuborderId(null)
    }
  }

  const groups = useMemo(() => groupSuborders(suborders), [suborders])
  const pageCount = Math.max(1, Math.ceil(total / VENDOR_SUBORDERS_PAGE_SIZE))
  const currentPage = Math.min(page, pageCount - 1)
  const waitingCount = suborders.filter(suborder => availableSuborderActions(suborder).length > 0).length
  const readyCount = suborders.filter(suborder => String(suborder.fulfillment_status ?? '').toLowerCase() === 'ready_for_dispatch').length

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow={<><ShoppingBag size={12} /> Marketplace orders</>}
        title="Orders from your customers."
        description={foodBusiness ? 'Food orders show your own food-category suborders. Accept or decline each order, start preparation, and mark it ready for JTBazar collection.' : 'Suborders show only records your seller account is authorized to access. Accept or decline orders, process them, then hand them to JTBazar for collection and delivery.'}
        actions={<Button variant="secondary" onClick={() => void load(true)} disabled={loading || refreshing}>
          {refreshing ? <LoaderCircle size={14} className="animate-spin" /> : <RefreshCw size={14} />} Refresh
        </Button>}
      />
      {error ? <Card className="border border-red-200 bg-red-50 p-4"><p className="text-xs font-semibold text-red-800">Suborders could not be updated</p><p className="mt-1 text-xs text-red-700">{error}</p><Button size="sm" variant="secondary" className="mt-3" onClick={() => void load(true)}>Try again</Button></Card> : null}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="p-4"><p className="font-display text-2xl font-semibold text-forest tabular">{loading ? '—' : total}</p><p className="mt-1 text-[9px] font-semibold uppercase tracking-wider text-muted">Suborders in view</p></Card>
        <Card className="p-4"><p className="font-display text-2xl font-semibold text-amber-700 tabular">{loading ? '—' : waitingCount}</p><p className="mt-1 text-[9px] font-semibold uppercase tracking-wider text-muted">Needing your action</p></Card>
        <Card className="p-4"><p className="font-display text-2xl font-semibold text-sage-700 tabular">{loading ? '—' : readyCount}</p><p className="mt-1 text-[9px] font-semibold uppercase tracking-wider text-muted">Ready for dispatch</p></Card>
      </div>
      <Card className="p-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-[9px] font-semibold uppercase tracking-wider text-muted">Search</span>
            <span className="relative block">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#9AA093]" />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Suborder or order number, product…" className="h-9 w-full rounded-lg border border-line bg-white pl-9 pr-3 text-[11px] outline-none focus:border-sage-600" />
            </span>
          </label>
          <label className="sm:w-48">
            <span className="mb-1 block text-[9px] font-semibold uppercase tracking-wider text-muted">Fulfilment status</span>
            <select value={status} onChange={e => { setStatus(e.target.value); setPage(0) }} className="h-9 w-full rounded-lg border border-line bg-white px-3 text-[11px] font-semibold text-[#62695F]" aria-label="Filter suborders by fulfilment status">
              {SUBORDER_STATUS_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
          {!foodBusiness ? <label className="sm:w-44">
            <span className="mb-1 block text-[9px] font-semibold uppercase tracking-wider text-muted">Workflow</span>
            <select value={workflow} onChange={e => { setWorkflow(e.target.value as VendorSuborderWorkflow | 'all'); setPage(0) }} className="h-9 w-full rounded-lg border border-line bg-white px-3 text-[11px] font-semibold text-[#62695F]" aria-label="Filter suborders by workflow">
              {WORKFLOW_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label> : null}
        </div>
      </Card>
      <Card className="overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-12 text-xs text-muted"><LoaderCircle size={16} className="animate-spin" />Loading live suborders…</div>
        ) : groups.length ? (
          <div className="divide-y divide-line">
            {groups.map(group => (
              <div key={group.orderId} className="bg-[#FCFBF7] p-3">
                <p className="mb-2 text-[9px] font-semibold uppercase tracking-wider text-muted">Order {group.orderNumber} · {formatDate(group.createdAt)}</p>
                <div className="space-y-2">
                  {group.suborders.map(suborder => {
                    const actions = availableSuborderActions(suborder)
                    const remaining = suborder.items.reduce((sum, item) => sum + Number(item.remaining_quantity ?? 0), 0)
                    const cancelled = suborder.items.reduce((sum, item) => sum + Number(item.cancelled_quantity ?? 0), 0)
                    const firstItem = suborder.items[0]
                    const summaries = suborder.items.map(item => String(item.product_name_snapshot ?? 'Product'))
                    const busy = busySuborderId === suborder.id
                    return (
                      <article key={suborder.id} className="rounded-xl border border-line bg-white p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="flex min-w-0 items-start gap-3">
                            <span className="grid h-9 w-9 flex-none place-items-center rounded-lg bg-cream-100 text-sage-700"><Package size={15} /></span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-xs font-semibold text-ink">{suborder.suborder_number || suborder.id.slice(0, 8)}</p>
                                <Badge tone={suborder.workflow === 'food' ? 'sage' : 'outline'}>{suborder.workflow === 'food' ? 'Food' : 'Commerce'}</Badge>
                                <Badge tone={suborderStatusTone(suborder.fulfillment_status)}>{readable(suborder.fulfillment_status)}</Badge>
                                <Badge tone={String(suborder.acceptance_status ?? 'pending').toLowerCase() === 'declined' ? 'danger' : 'amber'}>Acceptance: {readable(suborder.acceptance_status)}</Badge>
                              </div>
                              <p className="mt-1.5 text-[11px] font-medium leading-relaxed text-ink">{summaries[0] ?? 'Suborder items'}{summaries.length > 1 ? ` +${summaries.length - 1} more item(s)` : ''}</p>
                              <p className="mt-1 text-[9px] text-muted">Qty {remaining} remaining · {cancelled} cancelled · {suborder.item_count ?? suborder.items.length} line(s)</p>
                              <p className="mt-1 flex items-center gap-1 text-[9px] text-muted"><Clock3 size={10} />{formatDate(suborder.order?.created_at)}</p>
                              {suborder.decline_reason ? <p className="mt-1 text-[9px] font-semibold text-clay-700">Decline reason: {suborder.decline_reason}</p> : null}
                              {suborder.acceptance_note ? <p className="mt-1 text-[9px] text-muted">Acceptance note: {suborder.acceptance_note}</p> : null}
                            </div>
                          </div>
                          <div className="flex min-w-0 flex-col gap-2 sm:items-end">
                            <p className="text-sm font-semibold text-forest">{formatPKR(Number(suborder.total ?? 0))}</p>
                            <p className="text-[9px] text-muted">SKU: {firstItem ? String(firstItem.sku_snapshot ?? '—') : '—'}</p>
                            <div className="flex flex-wrap gap-2 sm:justify-end">
                              <Button size="sm" variant="secondary" onClick={() => openDetails(suborder.id)}>View Details</Button>
                              {actions.includes('accept') ? (
                                <Button size="sm" variant="primary" disabled={busy} onClick={() => void runAction(suborder, 'accept')}>Accept</Button>
                              ) : null}
                              {actions.includes('decline') ? (
                                <Button size="sm" variant="outline" disabled={busy} onClick={() => void runAction(suborder, 'decline')}>Decline</Button>
                              ) : null}
                              {actions.includes('processing') ? (
                                <Button size="sm" variant="primary" disabled={busy} onClick={() => void runAction(suborder, 'processing')}>{suborder.workflow === 'food' ? 'Start preparation' : 'Start processing'}</Button>
                              ) : null}
                              {actions.includes('ready') ? (
                                <Button size="sm" variant="primary" disabled={busy} onClick={() => void runAction(suborder, 'ready')}>
                                  {busy ? <LoaderCircle size={12} className="animate-spin" /> : <CheckCircle2 size={12} />} {suborder.workflow === 'food' ? 'Ready for pickup' : 'Ready for dispatch'}
                                </Button>
                              ) : null}
                            </div>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                          {suborder.items.map(item => (
                            <div key={item.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-cream-50 px-2.5 py-1.5">
                              <span className="text-[9px] font-semibold text-ink">{String(item.product_name_snapshot ?? 'Product')}</span>
                              <span className="text-[9px] text-muted">{Number(item.remaining_quantity ?? 0)} remaining / {Number(item.cancelled_quantity ?? 0)} cancelled</span>
                              {canReportStock(suborder, item) ? (
                                <Button size="sm" variant="outline" disabled={busy} onClick={() => openStockReport({ suborder, item })}>Report out of stock</Button>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      </article>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-10 text-center">
            <ShoppingBag size={24} className="mx-auto text-muted" />
            <p className="mt-2 text-xs font-semibold text-ink">{suborders.length || search !== '' || status !== 'all' || workflow !== 'all' ? 'No suborders match these filters' : 'No suborders found'}</p>
            <p className="mt-1 text-[9px] text-muted">Only live seller suborders are shown. Adjust the search or filters to see more.</p>
          </div>
        )}
      </Card>
      {!loading && total > 0 ? (
        <Card className="flex flex-wrap items-center justify-between gap-3 p-3">
          <p className="text-[10px] text-muted">{total} suborder(s) found · Page {currentPage + 1} of {pageCount}</p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] text-muted">{VENDOR_SUBORDERS_PAGE_SIZE} suborders per page</span>
            <Button size="sm" variant="secondary" disabled={currentPage <= 0} onClick={() => setPage(current => Math.max(0, current - 1))}>Previous</Button>
            <Button size="sm" variant="secondary" disabled={currentPage >= pageCount - 1} onClick={() => setPage(current => Math.min(pageCount - 1, current + 1))}>Next</Button>
          </div>
        </Card>
      ) : null}
      <p className="text-[9px] leading-relaxed text-muted">Food and commerce suborders use the same guarded vendor fulfilment steps. JTBazar handles collection, courier assignment and delivery; vendor accounts cannot manage those steps.</p>

      <Modal
        open={Boolean(detailId)}
        onClose={() => setDetailId(null)}
        title="Suborder details"
        description={detail ? `${detail.suborder.suborder_number} · Order ${readable(detail.suborder.order?.order_number)} · ${formatDate(detail.suborder.order?.created_at)}` : undefined}
        size="lg"
        footer={<>
          <Button variant="secondary" onClick={() => window.print()}><Printer size={14} /> Print product slip</Button>
          <Button variant="primary" onClick={() => setDetailId(null)}>Close</Button>
        </>}
      >
        {detailLoading ? (
          <div className="flex items-center justify-center gap-2 p-8 text-xs text-muted"><LoaderCircle size={15} className="animate-spin" />Loading suborder details…</div>
        ) : detailError ? (
          <Card className="border border-red-200 bg-red-50 p-4"><p className="text-xs text-red-700">{detailError}</p><Button size="sm" variant="secondary" className="mt-3" onClick={() => detailId && openDetails(detailId)}>Try again</Button></Card>
        ) : detail ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-line bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={detail.suborder.workflow === 'food' ? 'sage' : 'outline'}>{detail.suborder.workflow === 'food' ? 'Food' : 'Commerce'}</Badge>
                  <Badge tone={suborderStatusTone(detail.suborder.fulfillment_status)}>{readable(detail.suborder.fulfillment_status)}</Badge>
                </div>
                <p className="text-sm font-semibold text-forest">{formatPKR(Number(detail.suborder.total ?? 0))}</p>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[10px] text-muted">
                <span>Suborder ID: <strong className="font-mono text-ink">{detail.suborder.id}</strong></span>
                <span>Placed: <strong className="text-ink">{formatDate(detail.suborder.order?.created_at)}</strong></span>
              </div>
            </div>
            <div className="print-slip">
              <h3 className="text-[10px] font-semibold uppercase tracking-wider text-forest">Products in this suborder</h3>
              <div className="mt-2 divide-y divide-line rounded-xl border border-line">
                {detail.suborder.items.map(item => (
                  <div key={item.id} className="flex flex-wrap items-start justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-ink">{String(item.product_name_snapshot ?? 'Product')}</p>
                      <p className="mt-0.5 text-[9px] text-muted">SKU: {String(item.sku_snapshot ?? '—')}</p>
                      <p className="mt-0.5 text-[9px] text-muted">Quantity: {Number(item.remaining_quantity ?? 0)} remaining of {Number(item.quantity ?? 0)} · {Number(item.cancelled_quantity ?? 0)} cancelled</p>
                      {item.stock_unavailable_note ? <p className="mt-1 text-[9px] text-clay-700">Stock note: {item.stock_unavailable_note}</p> : null}
                    </div>
                    <p className="text-[11px] font-semibold text-forest">{formatPKR(Number(item.line_total ?? 0))}</p>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex justify-between border-t border-line pt-2 text-[11px] font-semibold"><span>Your items total</span><span className="text-forest">{formatPKR(Number(detail.suborder.total ?? 0))}</span></div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl bg-cream-50 p-3">
                <p className="text-[8px] font-semibold uppercase tracking-wider text-muted">Status timeline</p>
                <div className="mt-2 space-y-1.5">
                  {detail.timeline.length ? detail.timeline.slice().reverse().map(entry => (
                    <div key={entry.id} className="rounded-lg border border-line bg-white p-2.5">
                      <p className="text-[10px] font-semibold text-ink">{readable(entry.action)}</p>
                      <p className="mt-0.5 text-[9px] text-muted">{readable(entry.previous_status)} → {readable(entry.new_status)} · {formatDate(entry.created_at)}</p>
                      {entry.reason ? <p className="mt-1 text-[9px] text-muted">{entry.reason}</p> : null}
                    </div>
                  )) : <p className="text-[9px] text-muted">No status events yet.</p>}
                </div>
              </div>
              <div className="rounded-xl bg-cream-50 p-3">
                <p className="text-[8px] font-semibold uppercase tracking-wider text-muted">Out-of-stock reports</p>
                <div className="mt-2 space-y-1.5">
                  {detail.stock_reports.length ? detail.stock_reports.map(report => (
                    <div key={report.id} className="rounded-lg border border-line bg-white p-2.5">
                      <p className="text-[10px] font-semibold text-ink">{Number(report.quantity)} item(s) · {readable(report.status)}</p>
                      <p className="mt-0.5 text-[9px] text-muted">{report.reason}</p>
                      {report.customer_decision ? <p className="mt-1 text-[9px] text-muted">Customer decision: {readable(report.customer_decision)}</p> : null}
                    </div>
                  )) : <p className="text-[9px] text-muted">No stock reports for this suborder.</p>}
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(stockTarget)}
        onClose={() => setStockTarget(null)}
        title="Report unavailable stock"
        description={stockTarget ? `${stockTarget.suborder.suborder_number} · ${stockTarget.item.product_name_snapshot}` : undefined}
        size="sm"
        footer={<>
          <Button variant="secondary" onClick={() => setStockTarget(null)}>Cancel</Button>
          <Button variant="primary" disabled={!stockTarget || busySuborderId === stockTarget.suborder.id} onClick={() => void submitStockReport()}>
            {stockTarget && busySuborderId === stockTarget.suborder.id ? <LoaderCircle size={12} className="animate-spin" /> : null} Send report
          </Button>
        </>}
      >
        {stockTarget ? (
          <div className="space-y-3">
            <div className="rounded-xl bg-cream-50 p-3">
              <p className="text-[10px] font-semibold text-ink">{String(stockTarget.item.product_name_snapshot ?? 'Product')}</p>
              <p className="mt-1 text-[9px] text-muted">{Number(stockTarget.item.remaining_quantity ?? 0)} remaining of {Number(stockTarget.item.quantity ?? 0)} ordered</p>
            </div>
            <label className="grid gap-1.5">
              <span className="text-[11px] font-semibold text-[#5D655B]">Quantity unavailable</span>
              <input type="number" min={1} max={Math.min(99, Number(stockTarget.item.remaining_quantity ?? 0))} value={stockQuantity} onChange={e => setStockQuantity(e.target.value)} className="h-9 w-full rounded-lg border border-line bg-white px-3 text-[11px] outline-none focus:border-sage-600" />
            </label>
            <label className="grid gap-1.5">
              <span className="text-[11px] font-semibold text-[#5D655B]">Reason (required)</span>
              <textarea rows={3} value={stockReason} onChange={e => setStockReason(e.target.value)} placeholder="Explain what is unavailable so JTBazar can ask the customer how to proceed…" className="w-full rounded-lg border border-line bg-white px-3 py-2 text-[11px] outline-none focus:border-sage-600" />
              <span className="text-[10px] leading-relaxed text-muted">Minimum 3 characters. The customer decides whether to wait, replace or cancel; no vendor payment action is involved.</span>
            </label>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(declineTarget)}
        onClose={() => setDeclineTarget(null)}
        title="Decline this suborder"
        description={declineTarget ? `${declineTarget.suborder_number} · only this fulfilment group is affected` : undefined}
        size="sm"
        footer={<>
          <Button variant="secondary" onClick={() => setDeclineTarget(null)}>Cancel</Button>
          <Button variant="primary" disabled={!declineTarget || declineReason.trim().length < 3 || busySuborderId === declineTarget.id} onClick={() => void submitDecline()}>
            {busySuborderId === declineTarget?.id ? <LoaderCircle size={12} className="animate-spin" /> : null} Send decline
          </Button>
        </>}
      >
        {declineTarget ? (
          <label className="grid gap-1.5">
            <span className="text-[11px] font-semibold text-[#5D655B]">Reason (required)</span>
            <textarea rows={3} value={declineReason} onChange={e => setDeclineReason(e.target.value)} placeholder="Explain why you cannot fulfil this suborder…" className="w-full rounded-lg border border-line bg-white px-3 py-2 text-[11px] outline-none focus:border-sage-600" />
            <span className="text-[10px] leading-relaxed text-muted">JTBazar is notified for review. The order stays pending; no customer payment or other vendor is affected.</span>
          </label>
        ) : null}
      </Modal>
    </div>
  )
}

export function OrdersPage() {
  const [view, setView] = useState<'suborders' | 'legacy'>('suborders')
  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-2 p-2">
        <Button size="sm" variant={view === 'suborders' ? 'primary' : 'secondary'} onClick={() => setView('suborders')}>Suborders</Button>
        <Button size="sm" variant={view === 'legacy' ? 'primary' : 'secondary'} onClick={() => setView('legacy')}>Legacy order items</Button>
        <Badge tone="neutral" className="ml-auto">Vendor-authorized records only</Badge>
      </Card>
      {view === 'suborders' ? <SuborderOrdersView /> : <LegacyOrdersPage />}
    </div>
  )
}
