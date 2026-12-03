import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Bell, MessageSquare, AlertCircle, ArrowRight, CheckCircle2, ClipboardList, FileUp, Heart, Home, MapPin, Navigation, Package, Pencil, Plus, RefreshCw, ShieldCheck, Store, Trash2, UserRound, X, XCircle } from 'lucide-react'
import { EmptyState, ErrorState, LoadingState } from '../components/common/States'
import { UserAvatar } from '../components/common/UserAvatar'
import { ReviewComposer } from '../components/reviews/ReviewComposer'
import { useAuth } from '../contexts/AuthContext'
import { useCatalog } from '../contexts/CatalogContext'
import { useI18n } from '../i18n/LocaleContext'
import { useToast } from '../contexts/ToastContext'
import { usePageMeta } from '../hooks/usePageMeta'
import { createAddress, deleteAddress, listMyAddresses, setDefaultAddress, updateAddress, type AddressInput, type SavedAddress } from '../services/account/addressService'
import { hasRememberedAccountSuspension } from '../services/auth/accountAccessNotice'
import { cancelCustomerOrderItems, createMarketplaceCase, createOrderCancellationRequest, decidePlatformTakeover, generateCustomerDeliveryOtp, getOrderManagementDetail, getReplacementQuote, listMyCases, listMyDeliveryOtpEligibleOrderIds, listMyOrders, listOrderItemsForOrderIds, submitStockReportDecision, uploadComplaintEvidence } from '../services/orders/orderService'
import type { MarketplaceCaseRecord, OrderItemRecord, OrderManagementDetail, OrderManagementItem, OrderRecord, OrderTimelineEvent, PlatformTakeoverRecord, ReplacementQuote, StockReportDecision, StockReportRecord } from '../types/order'
import { formatPKR } from '../utils/money'
import { isValidPakistaniMobile } from '../utils/contactValidation'
import { CustomerProfilePanel } from '../components/account/CustomerProfilePanel'
import { enableWebPush } from '../services/notifications/webPush'
import { CustomerSupportCenter } from '../components/account/CustomerSupportCenter'
import { ShopLocationPicker } from '../components/shops/ShopLocationPicker'
import { reverseGeocodeCoordinates } from '../services/account/reverseGeocodeService'

type Tab = 'profile' | 'orders' | 'addresses' | 'cases' | 'support'

const emptyAddress: AddressInput = {
  recipient_name: '',
  phone: '',
  address_line_1: '',
  address_line_2: null,
  city: '',
  province: null,
  postal_code: null,
  delivery_instructions: null,
  is_default: false,
}

function addressSummary(value: unknown): string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return ''
  const address = value as Record<string, unknown>
  return [address.address_line_1, address.address_line_2, address.area, address.city, address.province, address.postal_code, address.country].filter((part) => typeof part === 'string' && part.trim()).join(', ')
}

function formatDeliveryDate(value: string): string {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })
}

function formatDeliveryTime(value: string): string {
  const [hourText, minuteText] = value.slice(0, 5).split(':')
  const hour = Number(hourText)
  return `${hour % 12 || 12}:${minuteText} ${hour >= 12 ? 'PM' : 'AM'}`
}

function statusClass(status: string): string {
  return `order-status order-status--${status.replace(/_/g, '-')}`
}

function OrderProductImage({ src, alt }: { src: string | null; alt: string }) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) return <div className="order-line-list__image order-line-list__image--empty"><Package size={20} aria-hidden="true" /></div>
  return <img className="order-line-list__image" src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} />
}

function localIdempotencyKey(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function itemRemainingQuantity(item: OrderItemRecord): number {
  const managed = item as OrderManagementItem
  return typeof managed.remaining_quantity === 'number' ? managed.remaining_quantity : item.quantity
}

function orderItemQuantityLabel(item: OrderItemRecord): string {
  const snapshot = item.product_snapshot
  if (snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot) && typeof snapshot.display_quantity === 'string') return snapshot.display_quantity
  return String(item.quantity)
}

function orderItemPreparationLabel(item: OrderItemRecord): string {
  const snapshot = item.product_snapshot
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return ''
  const data = snapshot as Record<string, unknown>
  const keys = ['preparation_time', 'preparation_time_minutes', 'prep_time', 'prep_time_minutes', 'estimated_preparation_time', 'estimated_prep_time', 'cooking_time', 'cooking_time_minutes']
  const value = keys.map((key) => data[key]).find((entry) => entry !== null && entry !== undefined && entry !== '')
  if (typeof value === 'number' && Number.isFinite(value)) return value + ' min'
  return typeof value === 'string' ? value : ''
}

function orderItemVariantLabel(item: OrderItemRecord): string {
  const value = item.variant_snapshot
  if (!value || typeof value !== 'object' || Array.isArray(value)) return typeof value === 'string' ? value : ''
  return Object.entries(value as Record<string, unknown>).map(([key, entry]) => entry == null || entry === '' ? '' : key.replace(/_/g, ' ') + ': ' + String(entry)).filter(Boolean).join(' · ')
}

type StockDecisionDraft = {
  reportId: string
  decision: StockReportDecision
  note: string
  restockEta: string
  quote: ReplacementQuote | null
  acceptingPrice: boolean
  loadingQuote: boolean
  idempotencyKey: string
}

function canDirectlyCancelOrder(order: OrderRecord): boolean {
  return order.order_status === 'pending' || order.order_status === 'pending_confirmation'
}

function canRequestOrderCancellation(order: OrderRecord): boolean {
  return !['cancelled', 'delivered', 'returned', 'failed'].includes(order.order_status)
}

function pendingStockReports(detail: OrderManagementDetail | undefined): StockReportRecord[] {
  if (!detail) return []
  return detail.stock_reports.filter((report) => {
    if (report.customer_decision) return false
    const status = (report.status ?? '').toLowerCase()
    return !['resolved', 'completed', 'closed', 'cancelled', 'declined', 'rejected'].includes(status)
  })
}

function pendingTakeovers(detail: OrderManagementDetail | undefined): PlatformTakeoverRecord[] {
  if (!detail) return []
  return (detail.platform_takeovers ?? []).filter((takeover) => {
    if (!takeover.customer_approval_required) return false
    return ['pending_approval', 'pending'].includes((takeover.status ?? '').toLowerCase())
  })
}

function timelineEventText(event: OrderTimelineEvent): string {
  const text = event.title ?? event.label ?? event.description ?? event.note ?? event.reason ?? ''
  return text || (event.action ?? event.status ?? event.event_type ?? event.type ?? 'Update').replace(/_/g, ' ')
}

function formatCaseVariant(value: unknown): string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return typeof value === 'string' ? value : ''
  return Object.entries(value as Record<string, unknown>).map(([key, entry]) => {
    if (entry === null || entry === undefined || entry === '') return ''
    if (typeof entry === 'object') return Object.entries(entry as Record<string, unknown>).map(([nestedKey, nestedValue]) => nestedValue == null ? '' : nestedKey + ': ' + String(nestedValue)).filter(Boolean).join(', ')
    return key.replace(/_/g, ' ') + ': ' + String(entry)
  }).filter(Boolean).join(' · ')
}

export function AccountPage() {
  const { t } = useI18n()
  const { configured, loading, user, session, isAdmin, emailConfirmed, error: authError, avatarUrl, displayName } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [emailVerified, setEmailVerified] = useState(false)
  const [verificationCheckDone, setVerificationCheckDone] = useState(false)
  const { push } = useToast()
  const { refresh: refreshCatalog } = useCatalog()
  const [tab, setTab] = useState<Tab>('orders')
  const [pushBusy, setPushBusy] = useState(false)
  const [knownSuspendedAccount] = useState(hasRememberedAccountSuspension)

  const [orders, setOrders] = useState<OrderRecord[]>([])
  const [orderHistoryFilter, setOrderHistoryFilter] = useState<'recent' | 'pending' | 'delivered'>('recent')
  const [itemsByOrder, setItemsByOrder] = useState<Record<string, OrderItemRecord[]>>({})
  const [expandedOrder, setExpandedOrder] = useState<string | null>(null)
  const [ordersLoading, setOrdersLoading] = useState(true)
  const [ordersError, setOrdersError] = useState<string | null>(null)
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null)
  const [deliveryOtps, setDeliveryOtps] = useState<Record<string, boolean>>({})
  const [deliveryOtpErrors, setDeliveryOtpErrors] = useState<Record<string, string>>({})
  const [deliveryOtpLoadingOrder, setDeliveryOtpLoadingOrder] = useState<string | null>(null)
  const [deliveryOtpEligibleOrderIds, setDeliveryOtpEligibleOrderIds] = useState<Set<string>>(new Set())
  const [deliveryOtpAvailabilityError, setDeliveryOtpAvailabilityError] = useState(false)

  const [managementByOrder, setManagementByOrder] = useState<Record<string, OrderManagementDetail>>({})
  const [managementLoading, setManagementLoading] = useState<Record<string, boolean>>({})
  const [managementErrors, setManagementErrors] = useState<Record<string, string>>({})
  const managementRequested = useRef<Set<string>>(new Set())
  const [cancelTarget, setCancelTarget] = useState<OrderRecord | null>(null)
  const [cancelReason, setCancelReason] = useState('')
  const [cancelScope, setCancelScope] = useState<'all' | 'item'>('all')
  const [cancelItemId, setCancelItemId] = useState('')
  const [cancelQuantity, setCancelQuantity] = useState(1)
  const [cancelIdempotencyKey, setCancelIdempotencyKey] = useState('')
  const [stockDecisionDraft, setStockDecisionDraft] = useState<StockDecisionDraft | null>(null)
  const [submittingDecisionReportId, setSubmittingDecisionReportId] = useState<string | null>(null)
  const [takeoverDecisionDraft, setTakeoverDecisionDraft] = useState<{ takeoverId: string; decision: 'approve' | 'decline'; note: string; idempotencyKey: string } | null>(null)
  const [submittingTakeoverId, setSubmittingTakeoverId] = useState<string | null>(null)

  const [addresses, setAddresses] = useState<SavedAddress[]>([])
  const [addressesLoading, setAddressesLoading] = useState(true)
  const [addressesError, setAddressesError] = useState<string | null>(null)
  const [addressForm, setAddressForm] = useState<AddressInput | null>(null)
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null)
  const [savingAddress, setSavingAddress] = useState(false)
  const [addressLocationLoading, setAddressLocationLoading] = useState(false)
  const [addressLocationError, setAddressLocationError] = useState<string | null>(null)
  const addressGeocodeTimer = useRef<ReturnType<typeof window.setTimeout> | null>(null)
  useEffect(() => () => { if (addressGeocodeTimer.current) window.clearTimeout(addressGeocodeTimer.current) }, [])

  const [cases, setCases] = useState<MarketplaceCaseRecord[]>([])
  const [casesLoading, setCasesLoading] = useState(true)
  const [casesError, setCasesError] = useState<string | null>(null)
  const [caseTarget, setCaseTarget] = useState<{ order: OrderRecord; item: OrderItemRecord | null } | null>(null)
  const [caseType, setCaseType] = useState<'return' | 'refund' | 'complaint'>('complaint')
  const [caseReason, setCaseReason] = useState('')
  const [caseEvidence, setCaseEvidence] = useState<File | null>(null)
  const [caseItemId, setCaseItemId] = useState('')
  const [submittingCase, setSubmittingCase] = useState(false)
  const submittingCaseRef = useRef(false)

  usePageMeta(t('Your account'), t('Manage your orders, delivery addresses, returns and complaints.'))

  async function loadOrders() {
    setOrdersLoading(true)
    setOrdersError(null)
    try {
      const rows = await listMyOrders()
      setOrders(rows)
      setDeliveryOtpEligibleOrderIds(new Set())
      setDeliveryOtpAvailabilityError(false)
      const [itemGroups, otpEligibleOrderIds] = await Promise.all([
        listOrderItemsForOrderIds(rows.map((order) => order.id)),
        listMyDeliveryOtpEligibleOrderIds(rows.map((order) => order.id)).catch(() => {
          setDeliveryOtpAvailabilityError(true)
          return []
        }),
      ])
      setItemsByOrder(itemGroups)
      setDeliveryOtpEligibleOrderIds(new Set(otpEligibleOrderIds))
    } catch (cause) {
      setOrdersError(cause instanceof Error ? cause.message : 'Orders could not be loaded.')
    } finally {
      setOrdersLoading(false)
    }
  }

  async function refreshManagementDetail(orderId: string): Promise<OrderManagementDetail | null> {
    try {
      const detail = await getOrderManagementDetail(orderId)
      setManagementByOrder((current) => ({ ...current, [orderId]: detail }))
      setManagementErrors((current) => ({ ...current, [orderId]: '' }))
      setOrders((current) => current.map((row) => row.id === orderId ? { ...row, order_status: detail.order.order_status } : row))
      return detail
    } catch (cause) {
      setManagementErrors((current) => ({ ...current, [orderId]: cause instanceof Error ? cause.message : 'Order details could not be loaded.' }))
      return null
    }
  }

  async function loadManagementDetail(orderId: string) {
    if (!orderId || managementRequested.current.has(orderId)) return
    managementRequested.current.add(orderId)
    setManagementLoading((current) => ({ ...current, [orderId]: true }))
    setManagementErrors((current) => ({ ...current, [orderId]: '' }))
    await refreshManagementDetail(orderId)
    setManagementLoading((current) => ({ ...current, [orderId]: false }))
  }

  function openCancelDialog(order: OrderRecord) {
    const detail = managementByOrder[order.id]
    const firstItem = detail?.items.find((item) => item.can_cancel && item.remaining_quantity > 0) ?? itemsByOrder[order.id]?.find((item) => item.vendor_fulfillment_status !== 'cancelled') ?? null
    setCancelTarget(order)
    setCancelReason('')
    setCancelScope('all')
    setCancelItemId(firstItem?.id ?? '')
    setCancelQuantity(1)
    setCancelIdempotencyKey(localIdempotencyKey())
    setStockDecisionDraft(null)
  }

  async function submitCancellation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const target = cancelTarget
    if (!target || cancellingOrderId) return
    const direct = canDirectlyCancelOrder(target)
    const reason = cancelReason.trim()
    if (!direct && reason.length < 3) {
      push(t('Enter a reason of at least 3 characters.'), 'error')
      return
    }
    const detail = managementByOrder[target.id]
    const selectedItem = detail?.items.find((item) => item.id === cancelItemId) ?? itemsByOrder[target.id]?.find((item) => item.id === cancelItemId)
    if (cancelScope === 'item' && !selectedItem) {
      push(t('Select the product from this order.'), 'error')
      return
    }
    const maxQuantity = detail?.items.find((item) => item.id === cancelItemId)?.remaining_quantity ?? selectedItem?.quantity ?? 1
    if (cancelScope === 'item' && (!Number.isInteger(cancelQuantity) || cancelQuantity < 1 || cancelQuantity > maxQuantity)) {
      push(t('Enter a quantity between 1 and the remaining quantity.'), 'error')
      return
    }
    setCancellingOrderId(target.id)
    try {
      const items = cancelScope === 'item' ? [{ order_item_id: cancelItemId, quantity: cancelQuantity }] : undefined
      if (direct) {
        const result = await cancelCustomerOrderItems(target.id, {
          ...(reason ? { reason } : {}),
          ...(items ? { items } : {}),
          idempotency_key: cancelIdempotencyKey || localIdempotencyKey(),
        })
        push(t(result.replayed ? 'This cancellation was already submitted.' : items ? 'Item cancellation submitted. Available stock has been restored.' : 'Order cancelled. Available stock has been restored.'), 'success')
      } else {
        const result = await createOrderCancellationRequest(target.id, {
          reason,
          ...(items ? { items } : {}),
          idempotency_key: cancelIdempotencyKey || localIdempotencyKey(),
        })
        push(t(result.replayed ? 'Your cancellation request was already submitted.' : 'Your cancellation request has been sent.'), 'success')
      }
      setCancelTarget(null)
      refreshCatalog()
      await Promise.all([loadOrders(), refreshManagementDetail(target.id)])
    } catch (cause) {
      push(cause instanceof Error ? cause.message : t(direct ? 'This order could not be cancelled.' : 'Your cancellation request could not be submitted.'), 'error')
    } finally {
      setCancellingOrderId(null)
    }
  }

  async function chooseStockDecision(report: StockReportRecord, decision: StockReportDecision) {
    if (submittingDecisionReportId) return
    if (decision !== 'replace') {
      setStockDecisionDraft({ reportId: report.id, decision, note: '', restockEta: '', quote: null, acceptingPrice: false, loadingQuote: false, idempotencyKey: localIdempotencyKey() })
      return
    }
    const detail = Object.values(managementByOrder).find((entry) => entry.stock_reports.some((entryReport) => entryReport.id === report.id))
    const item = detail?.items.find((entry) => entry.id === report.order_item_id)
    const productId = report.replacement_product_id ?? item?.product_id
    const variantId = report.replacement_variant_id ?? item?.variant_id ?? null
    if (!productId) {
      push(t('The replacement product is not available for this report.'), 'error')
      return
    }
    setStockDecisionDraft({ reportId: report.id, decision, note: '', restockEta: '', quote: null, acceptingPrice: false, loadingQuote: true, idempotencyKey: localIdempotencyKey() })
    try {
      const quote = await getReplacementQuote(report.id, productId, variantId)
      setStockDecisionDraft((current) => current && current.reportId === report.id ? { ...current, quote, loadingQuote: false } : null)
    } catch (cause) {
      setStockDecisionDraft(null)
      push(cause instanceof Error ? cause.message : t('The replacement price could not be loaded.'), 'error')
    }
  }

  async function submitStockDecision() {
    const draft = stockDecisionDraft
    if (!draft || submittingDecisionReportId) return
    const detail = expandedOrder ? managementByOrder[expandedOrder] : undefined
    const report = detail?.stock_reports.find((entry) => entry.id === draft.reportId)
    if (!report) {
      push(t('Select a stock report from an expanded order.'), 'error')
      return
    }
    if (draft.decision === 'wait' && !draft.restockEta.trim()) {
      push(t('Enter the expected restock date.'), 'error')
      return
    }
    if (draft.decision === 'replace' && (!draft.quote || !draft.acceptingPrice)) {
      push(t('Review the quoted replacement price and confirm it.'), 'error')
      return
    }
    setSubmittingDecisionReportId(report.id)
    try {
      const result = await submitStockReportDecision(report.id, {
        decision: draft.decision,
        ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
        ...(draft.decision === 'wait' ? { restock_eta: draft.restockEta.trim() } : {}),
        ...(draft.decision === 'replace' && draft.quote ? {
          replacement_product_id: draft.quote.product_id,
          ...(draft.quote.variant_id ? { replacement_variant_id: draft.quote.variant_id } : {}),
          quantity: report.replacement_quantity ?? report.quantity,
          approved_unit_price: draft.quote.unit_price,
          accept_price_change: draft.acceptingPrice,
        } : {}),
        idempotency_key: draft.idempotencyKey,
      })
      push(t(result.replayed ? 'Your decision was already recorded.' : 'Your stock decision has been submitted.'), 'success')
      setStockDecisionDraft(null)
      refreshCatalog()
      await Promise.all([loadOrders(), expandedOrder ? refreshManagementDetail(expandedOrder) : Promise.resolve(null)])
    } catch (cause) {
      push(cause instanceof Error ? cause.message : t('Your stock decision could not be submitted.'), 'error')
    } finally {
      setSubmittingDecisionReportId(null)
    }
  }

  async function submitTakeoverDecision() {
    const draft = takeoverDecisionDraft
    if (!draft || submittingTakeoverId) return
    setSubmittingTakeoverId(draft.takeoverId)
    try {
      const result = await decidePlatformTakeover(draft.takeoverId, {
        decision: draft.decision,
        ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
        idempotency_key: draft.idempotencyKey,
      })
      push(t(result.replayed ? 'Your takeover decision was already recorded.' : draft.decision === 'approve' ? 'You approved the disclosed replacement and price.' : 'You declined the proposed replacement.'), 'success')
      setTakeoverDecisionDraft(null)
      refreshCatalog()
      await Promise.all([loadOrders(), expandedOrder ? refreshManagementDetail(expandedOrder) : Promise.resolve(null)])
    } catch (cause) {
      push(cause instanceof Error ? cause.message : t('Your takeover decision could not be submitted.'), 'error')
    } finally { setSubmittingTakeoverId(null) }
  }

  async function generateOrderDeliveryOtp(order: OrderRecord) {
    setDeliveryOtpLoadingOrder(order.id)
    setDeliveryOtpErrors((current) => ({ ...current, [order.id]: '' }))
    try {
      await generateCustomerDeliveryOtp(order.id)
      setDeliveryOtps((current) => ({ ...current, [order.id]: true }))
    } catch (cause) {
      setDeliveryOtpErrors((current) => ({ ...current, [order.id]: cause instanceof Error ? cause.message : 'The delivery code is available after the driver picks up your parcel.' }))
    } finally { setDeliveryOtpLoadingOrder(null) }
  }

  async function loadAddresses() {
    setAddressesLoading(true)
    setAddressesError(null)
    try { setAddresses(await listMyAddresses()) }
    catch (cause) { setAddressesError(cause instanceof Error ? cause.message : 'Addresses could not be loaded.') }
    finally { setAddressesLoading(false) }
  }

  async function loadCases() {
    setCasesLoading(true)
    setCasesError(null)
    try { setCases(await listMyCases()) }
    catch (cause) { setCasesError(cause instanceof Error ? cause.message : 'Returns and complaints could not be loaded.') }
    finally { setCasesLoading(false) }
  }

  useEffect(() => {
    if (!user) {
      setEmailVerified(false)
      setVerificationCheckDone(false)
      setOrdersLoading(false); setAddressesLoading(false); setCasesLoading(false)
      return
    }
    if (loading) return
    if (!emailConfirmed) {
      navigate('/verify-email', { replace: true })
      return
    }
    setEmailVerified(true)
    setVerificationCheckDone(true)
  }, [user?.id, loading, emailConfirmed, navigate])

  useEffect(() => {
    if (!user || !emailVerified) { setOrdersLoading(false); setAddressesLoading(false); setCasesLoading(false); return }
    void loadOrders()
    void loadAddresses()
    void loadCases()
  }, [user?.id, emailVerified])

  useEffect(() => {
    if (!user) return
    let timer: number | null = null
    const onRealtime = (event: Event) => {
      const detail = (event as CustomEvent<{ name?: string }>).detail
      if (!detail?.name?.startsWith('order.') && detail?.name !== 'order.refund.updated') return
      if (timer !== null) window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        void loadOrders()
        void loadCases()
        if (expandedOrder) void loadManagementDetail(expandedOrder)
      }, 150)
    }
    window.addEventListener('jtbazar-realtime', onRealtime)
    return () => {
      window.removeEventListener('jtbazar-realtime', onRealtime)
      if (timer !== null) window.clearTimeout(timer)
    }
  }, [user?.id, expandedOrder, emailVerified])

  useEffect(() => {
    if (!user || !emailVerified || !expandedOrder) return
    void loadManagementDetail(expandedOrder)
  }, [expandedOrder, user?.id, emailVerified])

  useEffect(() => {
    const requestedOrderId = searchParams.get('order_id') ?? searchParams.get('order')
    if (!requestedOrderId) return
    setTab('orders')
    setExpandedOrder(requestedOrderId)
  }, [searchParams])

  useEffect(() => {
    if (!cancelTarget) return
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape' && !cancellingOrderId) setCancelTarget(null) }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [cancelTarget, cancellingOrderId])

  const orderNumbers = useMemo(() => new Map(orders.map((order) => [order.id, order.order_number])), [orders])

  const visibleOrders = useMemo(() => {
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000
    return orders.filter((order) => {
      if (orderHistoryFilter === 'delivered') return order.order_status === 'delivered'
      if (orderHistoryFilter === 'pending') return order.order_status !== 'delivered'
      return order.order_status !== 'delivered' || (order.order_status === 'delivered' && new Date(order.updated_at).getTime() >= sevenDaysAgo)
    })
  }, [orders, orderHistoryFilter])

  if (loading || (user && !verificationCheckDone)) return <section className="account-page"><div className="account-page__inner"><span className="auth-eyebrow">{t('Account security')}</span><h1>{t('Verifying account access')}</h1><p role="status">{t('Checking your verified email and secure session…')}</p></div></section>

  if (!configured || !user) {
    return <section className="account-page"><div className="account-page__inner"><div className="account-page__icon" aria-hidden="true"><UserRound size={28} /></div><span className="auth-eyebrow">{t('Account')}</span><h1>{t(knownSuspendedAccount ? 'Account suspended' : configured ? 'Sign in to view your account' : 'Account access is not configured')}</h1><p className={knownSuspendedAccount ? 'account-page__note' : undefined} role={knownSuspendedAccount ? 'alert' : undefined}>{t(knownSuspendedAccount ? 'This account was suspended by marketplace administration. Sign-in is disabled. Contact support if you believe this is a mistake.' : configured ? 'You are not currently signed in.' : 'Account access is currently unavailable.')}</p>{authError && !knownSuspendedAccount && <p className="account-page__note" role="alert">{t(authError)}</p>}<div className="account-page__actions"><Link className="account-page__primary" to="/login">{t('Sign in')}<ArrowRight size={16} aria-hidden="true" /></Link>{knownSuspendedAccount ? <Link className="account-page__secondary" to="/contact">{t('Contact marketplace support')}</Link> : <Link className="account-page__secondary" to="/register">{t('Create account')}</Link>}</div></div></section>
  }

  function setAddressField(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
    const { name, value, type } = event.target
    const nextValue = type === 'checkbox' ? (event.target as HTMLInputElement).checked : value
    const changesAddressText = name === 'address_line_1' || name === 'address_line_2' || name === 'city' || name === 'province' || name === 'postal_code'
    setAddressForm((current) => current ? {
      ...current,
      [name]: nextValue,
      ...(changesAddressText ? { latitude: null, longitude: null, location_label: null } : {}),
    } : current)
    if (changesAddressText) setAddressLocationError(null)
  }

  function startNewAddress() {
    setAddressForm({ ...emptyAddress, is_default: addresses.length === 0 })
    setEditingAddressId(null)
  }

  function startEditAddress(address: SavedAddress) {
    setEditingAddressId(address.id)
    setAddressForm({
      recipient_name: address.recipient_name,
      phone: address.phone,
      address_line_1: address.address_line_1,
      address_line_2: address.address_line_2,
      city: address.city,
      province: address.province,
      postal_code: address.postal_code,
      delivery_instructions: address.delivery_instructions,
      is_default: address.is_default,
      latitude: address.latitude,
      longitude: address.longitude,
      location_label: address.location_label,
    })
  }

  function setAddressPin(latitude: number, longitude: number) {
    const lat = Number(latitude.toFixed(7))
    const lng = Number(longitude.toFixed(7))
    setAddressForm((current) => current ? { ...current, latitude: lat, longitude: lng } : current)
    setAddressLocationLoading(true)
    setAddressLocationError(null)
    if (addressGeocodeTimer.current) window.clearTimeout(addressGeocodeTimer.current)
    addressGeocodeTimer.current = window.setTimeout(() => {
      void reverseGeocodeCoordinates(lat, lng).then((resolved) => {
        if (!resolved) { setAddressLocationError(t('Map pin saved. Please check or complete the street address manually.')); return }
        setAddressForm((current) => current ? { ...current, address_line_1: resolved.street || current.address_line_1, address_line_2: resolved.area || current.address_line_2, city: resolved.city || current.city, province: resolved.province || current.province, postal_code: resolved.postalCode || current.postal_code, location_label: current.location_label || 'Current location' } : current)
      }).catch(() => setAddressLocationError(t('Map pin saved, but the address lookup failed. Please check the address manually.'))).finally(() => {
        setAddressLocationLoading(false)
        addressGeocodeTimer.current = null
      })
    }, 650)
  }

  async function captureAddressLocation() {
    if (!addressForm) return
    if (!navigator.geolocation) { setAddressLocationError(t('Location is not available in this browser.')); return }
    setAddressLocationLoading(true)
    setAddressLocationError(null)
    navigator.geolocation.getCurrentPosition(async (position) => {
      const latitude = Number(position.coords.latitude.toFixed(7))
      const longitude = Number(position.coords.longitude.toFixed(7))
      setAddressPin(latitude, longitude)
    }, (failure) => {
      setAddressLocationLoading(false)
      setAddressLocationError(failure.code === failure.PERMISSION_DENIED ? t('Location permission is blocked. Allow it in browser settings and retry.') : t('Could not get your current location. Please retry or enter the address manually.'))
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 })
  }

  async function saveAddress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!addressForm) return
    if (!addressForm.recipient_name.trim() || !addressForm.phone.trim() || !addressForm.address_line_1.trim() || !addressForm.city.trim()) {
      push(t('Recipient, phone, street address and city are required.'), 'error')
      return
    }
    if (!isValidPakistaniMobile(addressForm.phone)) { push(t('Enter exactly 03001234567 or +923001234567.'), 'error'); return }
    setSavingAddress(true)
    try {
      if (editingAddressId) await updateAddress(editingAddressId, addressForm)
      else await createAddress(addressForm)
      push(t(editingAddressId ? 'Address updated.' : 'Address saved.'), 'success')
      setAddressForm(null)
      setEditingAddressId(null)
      await loadAddresses()
    } catch (cause) {
      push(cause instanceof Error ? cause.message : t('The address could not be saved.'), 'error')
    } finally {
      setSavingAddress(false)
    }
  }

  async function removeAddress(id: string) {
    try {
      await deleteAddress(id)
      if (editingAddressId === id) { setAddressForm(null); setEditingAddressId(null) }
      await loadAddresses()
      push(t('Address removed.'), 'success')
    } catch (cause) {
      push(cause instanceof Error ? cause.message : t('The address could not be removed.'), 'error')
    }
  }

  async function makeDefault(id: string) {
    try {
      await setDefaultAddress(id)
      await loadAddresses()
      push(t('Default address updated.'), 'success')
    } catch (cause) {
      push(cause instanceof Error ? cause.message : t('The default address could not be updated.'), 'error')
    }
  }

  async function turnOnNotifications() {
    if (!session?.access_token) return
    setPushBusy(true)
    try {
      await enableWebPush(session.access_token)
      push(t('Notifications enabled on this browser.'), 'success')
    } catch (cause) {
      push(cause instanceof Error ? cause.message : t('Could not enable notifications.'), 'error')
    } finally { setPushBusy(false) }
  }


  function openCase(order: OrderRecord, item: OrderItemRecord | null) {
    setCaseTarget({ order, item })
    setCaseType('complaint')
    setCaseReason('')
    setCaseEvidence(null)
    setCaseItemId(item?.id ?? itemsByOrder[order.id]?.[0]?.id ?? '')
    setTab('cases')
  }

  async function submitCase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submittingCaseRef.current || !caseTarget) return
    const selectedItem = (itemsByOrder[caseTarget.order.id] ?? []).find((item) => item.id === caseItemId)
    if (!selectedItem) { push(t('Select the product from this order.'), 'error'); return }
    if (caseReason.trim().length < 3 || caseReason.trim().length > 2000) { push(t('Enter a reason between 3 and 2,000 characters.'), 'error'); return }
    if (caseType !== 'refund' && !caseEvidence) { push(t('A product evidence image is required.'), 'error'); return }
    if (caseEvidence && !['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(caseEvidence.type)) { push(t('Choose a JPG, PNG, WebP or AVIF image.'), 'error'); return }
    submittingCaseRef.current = true
    setSubmittingCase(true)
    try {
      const evidencePath = caseEvidence ? await uploadComplaintEvidence(caseTarget.order.id, caseEvidence) : null
      await createMarketplaceCase({
        orderId: caseTarget.order.id,
        orderItemId: selectedItem.id,
        sellerId: selectedItem.seller_id,
        caseType,
        reason: caseReason,
        evidencePath,
      })
      push(t('Your case has been submitted.'), 'success')
      setCaseTarget(null)
      setCaseReason('')
      setCaseEvidence(null)
      setCaseItemId('')
      await loadCases()
    } catch (cause) {
      push(cause instanceof Error ? cause.message : t('The case could not be submitted.'), 'error')
    } finally {
      submittingCaseRef.current = false
      setSubmittingCase(false)
    }
  }

  const cancelDialogItems = cancelTarget
    ? (managementByOrder[cancelTarget.id]?.items.filter((item) => item.can_cancel && item.remaining_quantity > 0) ?? itemsByOrder[cancelTarget.id] ?? [])
    : []
  const selectedCancelItem = cancelDialogItems.find((item) => item.id === cancelItemId)
  const maxCancelQuantity = selectedCancelItem ? itemRemainingQuantity(selectedCancelItem) : 1

  return <div className="page-shell account-dashboard">
    <header className="account-dashboard__header">
      <div className="account-dashboard__identity">
        <div className="account-dashboard__avatar">{avatarUrl ? <UserAvatar avatarUrl={avatarUrl} name={displayName} size={30} /> : <UserRound size={26} />}</div>
        <div>
          <span className="eyebrow">{t('Your account')}</span>
          <h1>{displayName || t('My account')}</h1>
          <p>{user.email}{isAdmin ? <span className="account-dashboard__admin"><ShieldCheck size={14} /> {t('Administrator')}</span> : null}</p>
        </div>
      </div>
      <div className="account-dashboard__quick-links">
        <Link to="/wishlist"><Heart size={15} /> {t('Wishlist')}</Link>
        <Link to="/vendor"><Store size={15} /> {t('Seller area')}</Link>
        <button type="button" onClick={() => void turnOnNotifications()} disabled={pushBusy}><Bell size={15} /> {t(pushBusy ? 'Working…' : 'Enable notifications')}</button>
        <Link to="/logout">{t('Sign out')}</Link>
      </div>
    </header>

    <nav className="account-tabs" aria-label={t('Account sections')}>
      <button type="button" className={tab === 'profile' ? 'is-active' : ''} onClick={() => setTab('profile')}><UserRound size={16} /> {t('Profile')}</button>
      <button type="button" className={tab === 'orders' ? 'is-active' : ''} onClick={() => setTab('orders')}><Package size={16} /> {t('Orders')}{visibleOrders.length > 0 ? ` · ${visibleOrders.length}` : ''}</button>
      <button type="button" className={tab === 'addresses' ? 'is-active' : ''} onClick={() => setTab('addresses')}><Home size={16} /> {t('Addresses')}</button>
      <button type="button" className={tab === 'cases' ? 'is-active' : ''} onClick={() => setTab('cases')}><ClipboardList size={16} /> {t('Returns & complaints')}{cases.length > 0 ? ` · ${cases.length}` : ''}</button>
      <button type="button" className={tab === 'support' ? 'is-active' : ''} onClick={() => setTab('support')}><MessageSquare size={16} /> {t('Support')}</button>
    </nav>

    {tab === 'profile' && <CustomerProfilePanel />}
    {tab === 'support' && <CustomerSupportCenter />}

    {tab === 'orders' && <section className="account-panel" aria-labelledby="account-orders-title">
      <div className="account-panel__heading"><div><h2 id="account-orders-title">{t('Order history')}</h2><p>{t('Track delivery and open a return or complaint from an order.')}</p></div><button type="button" className="button button--outline" onClick={() => void loadOrders()} disabled={ordersLoading}><RefreshCw size={15} className={ordersLoading ? 'spin' : ''} /> {t('Refresh')}</button></div>
      {ordersLoading && <LoadingState label={t('Loading your orders…')} centered={false} />}
      {ordersError && <><ErrorState message={ordersError} /><button type="button" className="button button--outline" onClick={() => void loadOrders()}>{t('Try again')}</button></>}
      {deliveryOtpAvailabilityError && <p role="alert" className="form-error">{t('Pickup status could not be checked. Refresh your orders after the driver picks up your parcel.')}</p>}
      {!ordersLoading && !ordersError && orders.length === 0 && <EmptyState title={t('No orders yet')} description={t('Your placed orders will appear here with their delivery and case status.')} actionLabel={t('Browse the catalog')} actionHref="/shop" />}
      {!ordersLoading && !ordersError && orders.length > 0 && <><div className="order-history-filter"><label htmlFor="order-history-status">{t('Filter orders')}</label><select id="order-history-status" value={orderHistoryFilter} onChange={(event) => setOrderHistoryFilter(event.target.value as 'recent' | 'pending' | 'delivered')}><option value="recent">{t('Recent orders')}</option><option value="pending">{t('Pending')} ({orders.filter((order) => order.order_status !== 'delivered').length})</option><option value="delivered">{t('Delivered')} ({orders.filter((order) => order.order_status === 'delivered').length})</option></select><span>{visibleOrders.length} {t('orders')}</span></div>{visibleOrders.length > 0 ? <div className="order-list">
        {visibleOrders.map((order, orderIndex) => {
          const items = itemsByOrder[order.id] ?? []
          const detail = managementByOrder[order.id]
          const managedItems = new Map((detail?.items ?? []).map((entry) => [entry.id, entry]))
          const pendingReports = pendingStockReports(detail)
          const pendingTakeoverRows = pendingTakeovers(detail)
          const activeItems = items.filter((item) => item.vendor_fulfillment_status !== 'cancelled' && item.delivery_status !== 'cancelled')
          const deliveredCount = activeItems.filter((item) => item.delivery_status === 'delivered' || order.order_status === 'delivered').length
          const open = expandedOrder === order.id
          const directCancel = canDirectlyCancelOrder(order)
          const canCancel = directCancel && (detail
            ? detail.items.some((item) => item.can_cancel && item.remaining_quantity > 0)
            : order.payment_method === 'cod' && order.payment_status === 'pending' && items.length > 0 && items.every((item) => ['pending', 'accepted'].includes(item.vendor_fulfillment_status)))
          const canRequestCancellation = !directCancel && canRequestOrderCancellation(order)
          return <article className={`order-card${open ? ' is-open' : ''}`} key={order.id}>
            <button type="button" className="order-card__summary" onClick={() => setExpandedOrder(open ? null : order.id)} aria-expanded={open}>
              <div><small className="order-card__serial">#{orderIndex + 1}</small><strong>{order.order_number}</strong><span>{new Date(order.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span></div>
              <div><span className={statusClass(order.order_status)}>{t(order.order_status === 'partially_delivered' ? 'Partially delivered' : order.order_status.replace(/_/g, ' '))}</span><span className={statusClass(order.payment_status)}>{order.payment_method === 'cod' ? t('Cash on delivery') : t(order.payment_method)}</span></div>
              <div className="order-card__total"><strong>{formatPKR(Number(order.total))}</strong><span>{items.length} {items.length === 1 ? t('item') : t('items')} · {deliveredCount} {t('of')} {activeItems.length} {t('items delivered')}</span></div>
            </button>
            {open && <div className="order-card__detail">
              {managementLoading[order.id] && <LoadingState label={t('Loading order details…')} centered={false} />}
              {managementErrors[order.id] && <p role="alert" className="form-error">{managementErrors[order.id]} <button type="button" className="text-button" onClick={() => { managementRequested.current.delete(order.id); void loadManagementDetail(order.id) }}>{t('Try again')}</button></p>}
              {detail && <section className="order-card__delivery-eta" aria-label={t('Confirmation and fulfilment')}>
                <span className="eyebrow">{t('Confirmation and fulfilment')}</span>
                <p>{t('Your confirmation')}: <span className={statusClass((detail.customer_confirmation?.status ?? 'pending').replace(/_/g, '-'))}>{t((detail.customer_confirmation?.status ?? 'pending').replace(/_/g, ' '))}</span>{detail.customer_confirmation?.note ? ` — ${detail.customer_confirmation.note}` : ''}</p>
                {(detail.suborders ?? []).map((suborder) => {
                  const acceptance = (suborder.acceptance_status ?? 'pending').toLowerCase()
                  const owner = suborder.owner_key === 'PLATFORM' ? t('JTBazar platform') : suborder.seller_name_snapshot ?? t('Vendor')
                  return <p key={suborder.id ?? suborder.suborder_number}>
                    <strong>{owner}</strong> · {suborder.suborder_number}: <span className={statusClass(acceptance)}>{t(acceptance.replace(/_/g, ' '))}</span>
                    {acceptance === 'declined' && suborder.decline_reason ? ` — ${suborder.decline_reason}` : ''}
                    {acceptance === 'accepted' && suborder.accepted_at ? ` · ${new Date(suborder.accepted_at).toLocaleString()}` : ''}
                  </p>
                })}
              </section>}
              <ul className="order-line-list">
                {items.map((item) => {
                  const prepTime = orderItemPreparationLabel(item)
                  const variant = orderItemVariantLabel(item)
                  const managedItem = managedItems.get(item.id)
                  return <li className="order-line-list__item" key={item.id} style={item.vendor_fulfillment_status === 'cancelled' ? { opacity: 0.55, textDecoration: 'line-through' } : undefined}>
                    <div className="order-line-list__product">
                      <div className="order-line-list__product-main">
                        <OrderProductImage src={item.product_image_url} alt={item.product_name_snapshot} />
                        <div className="order-line-list__product-info">
                          <strong>{item.product_name_snapshot}</strong>
                          {variant && <span>{variant}</span>}
                          <span>{t('Qty')} {orderItemQuantityLabel(item)} · {formatPKR(Number(item.unit_price))} {t('each')}</span>
                          {managedItem && <span>{t('Remaining')}: {managedItem.remaining_quantity}{managedItem.cancelled_quantity > 0 ? ` · ${t('Cancelled')}: ${managedItem.cancelled_quantity}` : ''}</span>}
                          {item.seller_name_snapshot && <span>{t('Sold by')} {item.seller_name_snapshot}</span>}
                          {prepTime && <span className="order-line-list__prep">{t('Preparation time')}: {prepTime}</span>}
                          <span className={statusClass(item.vendor_fulfillment_status === 'cancelled' ? 'cancelled' : item.delivery_status === 'delivered' || order.order_status === 'delivered' ? 'delivered' : item.delivery_status === 'ready' || item.vendor_fulfillment_status === 'ready' || item.vendor_fulfillment_status === 'ready_for_pickup' || item.vendor_fulfillment_status === 'picked_up' ? 'ready' : 'pending')}>{t(item.vendor_fulfillment_status === 'cancelled' ? 'Cancelled' : item.delivery_status === 'delivered' || order.order_status === 'delivered' ? 'Delivered' : ['ready','ready_for_pickup','picked_up','shipped'].includes(item.delivery_status ?? '') || ['ready','ready_for_pickup','picked_up','shipped'].includes(item.vendor_fulfillment_status) ? 'Ready' : 'Pending')}</span>
                        </div>
                      </div>
                    </div>
                    <div className="order-line-list__actions"><strong>{formatPKR(Number(item.line_total))}</strong><button type="button" className="text-button" onClick={() => openCase(order, item)}>{t('Open a case')}</button></div>
                  </li>
                })}
              </ul>
              {detail && detail.cancellation_requests.length > 0 && <section className="order-card__delivery-eta" aria-label={t('Cancellation requests')}>
                <span className="eyebrow">{t('Cancellation requests')}</span>
                {detail.cancellation_requests.map((request) => <p key={request.id}>
                  <span className={statusClass(request.status)}>{t(request.status.replace(/_/g, ' '))}</span> <span>{request.reason}</span>
                  {request.decision_note && <span> — {request.decision_note}</span>}
                  <small>{new Date(request.created_at).toLocaleString()}</small>
                </p>)}
              </section>}
              {detail && pendingReports.length > 0 && <section className="order-card__delivery-eta" aria-label={t('Stock decisions needed')}>
                <span className="eyebrow">{t('Stock decisions needed')}</span>
                {pendingReports.map((report) => {
                  const reportItem = managedItems.get(report.order_item_id)
                  const draft = stockDecisionDraft?.reportId === report.id ? stockDecisionDraft : null
                  const busy = submittingDecisionReportId === report.id
                  return <div key={report.id}>
                    <p><strong>{reportItem?.product_name_snapshot ?? t('An item in this order')}</strong> · {t('Qty')} {report.quantity} · {report.reason}</p>
                    <div className="order-card__actions">
                      <button type="button" className="text-button" disabled={busy} onClick={() => void chooseStockDecision(report, 'remove')}>{t('Remove item')}</button>
                      <button type="button" className="text-button" disabled={busy} onClick={() => void chooseStockDecision(report, 'replace')}>{t('Replace item')}</button>
                      <button type="button" className="text-button" disabled={busy} onClick={() => void chooseStockDecision(report, 'wait')}>{t('Wait for restock')}</button>
                      <button type="button" className="text-button text-button--danger" disabled={busy} onClick={() => void chooseStockDecision(report, 'cancel_all')}>{t('Cancel whole order')}</button>
                    </div>
                    {draft && <div className="form-grid">
                      <div className="form-field form-field--wide"><label htmlFor={`stock-note-${report.id}`}>{t('Note')}</label><textarea id={`stock-note-${report.id}`} rows={2} maxLength={2000} value={draft.note} onChange={(event) => setStockDecisionDraft((current) => current && current.reportId === report.id ? { ...current, note: event.target.value } : current)} disabled={busy} /></div>
                      {draft.decision === 'wait' && <div className="form-field form-field--wide"><label htmlFor={`stock-eta-${report.id}`}>{t('Expected restock date')} <span>*</span></label><input id={`stock-eta-${report.id}`} type="date" value={draft.restockEta} onChange={(event) => setStockDecisionDraft((current) => current && current.reportId === report.id ? { ...current, restockEta: event.target.value } : current)} required disabled={busy} /></div>}
                      {draft.decision === 'replace' && <div className="form-field form-field--wide">
                        {draft.loadingQuote && <p>{t('Loading the server price…')}</p>}
                        {!draft.loadingQuote && draft.quote && <>
                          <p>{t('Quoted price')}: <strong>{formatPKR(Number(draft.quote.unit_price))} {draft.quote.currency}</strong>{draft.quote.sku ? ` · SKU: ${draft.quote.sku}` : ''}</p>
                          <label className="checkout-save-address"><input type="checkbox" checked={draft.acceptingPrice} onChange={(event) => setStockDecisionDraft((current) => current && current.reportId === report.id ? { ...current, acceptingPrice: event.target.checked } : current)} disabled={busy} /> {t('I accept this quoted price')}</label>
                        </>}
                        {!draft.loadingQuote && !draft.quote && <p className="form-error">{t('The replacement price could not be loaded.')}</p>}
                      </div>}
                      <div className="order-card__actions"><button type="button" className="button button--dark" disabled={busy || draft.loadingQuote || (draft.decision === 'replace' && !draft.quote)} onClick={() => void submitStockDecision()}>{busy ? t('Submitting…') : t('Submit decision')}</button><button type="button" className="text-button" disabled={busy} onClick={() => setStockDecisionDraft(null)}>{t('Cancel')}</button></div>
                    </div>}
                  </div>
                })}
              </section>}
              {detail && pendingTakeoverRows.length > 0 && <section className="order-card__delivery-eta" aria-label={t('Platform change approvals')}>
                <span className="eyebrow">{t('Platform change approvals')}</span>
                {pendingTakeoverRows.map((takeover) => {
                  const item = managedItems.get(takeover.order_item_id)
                  const draft = takeoverDecisionDraft?.takeoverId === takeover.id ? takeoverDecisionDraft : null
                  const busy = submittingTakeoverId === takeover.id
                  return <div key={takeover.id}>
                    <p><strong>{item?.product_name_snapshot ?? t('An item in this order')}</strong> · {t('Qty')} {takeover.quantity} · {t('Current price')} {formatPKR(Number(takeover.original_unit_price))} → {t('Proposed price')} <strong>{formatPKR(Number(takeover.approved_unit_price))}</strong></p>
                    <p>{t('Reason')}: {takeover.reason}</p>
                    <p>{t('Confirmed source')}: {takeover.source_reference}{takeover.source_product_id ? ` · ${takeover.source_product_id}` : ''}</p>
                    <p>{t('Sourcing cost')}: {formatPKR(Number(takeover.sourcing_cost))} · {t('Margin')}: {formatPKR(Number(takeover.margin))}</p>
                    {(takeover.specification_changed || takeover.price_changed) && <p className="form-help">{t('The product, specification or payable price changes. Nothing is charged until you approve.')}</p>}
                    <div className="order-card__actions">
                      <button type="button" className="text-button" disabled={busy} onClick={() => setTakeoverDecisionDraft({ takeoverId: takeover.id, decision: 'approve', note: '', idempotencyKey: localIdempotencyKey() })}>{t('Approve disclosed change')}</button>
                      <button type="button" className="text-button text-button--danger" disabled={busy} onClick={() => setTakeoverDecisionDraft({ takeoverId: takeover.id, decision: 'decline', note: '', idempotencyKey: localIdempotencyKey() })}>{t('Decline change')}</button>
                    </div>
                    {draft && <div className="form-grid">
                      <div className="form-field form-field--wide"><label htmlFor={`takeover-note-${takeover.id}`}>{t('Note')}</label><textarea id={`takeover-note-${takeover.id}`} rows={2} maxLength={1000} value={draft.note} onChange={(event) => setTakeoverDecisionDraft((current) => current && current.takeoverId === takeover.id ? { ...current, note: event.target.value } : current)} disabled={busy} /></div>
                      <div className="order-card__actions"><button type="button" className="button button--dark" disabled={busy} onClick={() => void submitTakeoverDecision()}>{busy ? t('Submitting…') : t(draft.decision === 'approve' ? 'Approve change' : 'Decline change')}</button><button type="button" className="text-button" disabled={busy} onClick={() => setTakeoverDecisionDraft(null)}>{t('Cancel')}</button></div>
                    </div>}
                  </div>
                })}
              </section>}
              {detail && (detail.platform_takeovers ?? []).some((takeover) => !pendingTakeoverRows.some((pending) => pending.id === takeover.id)) && <section className="order-card__delivery-eta" aria-label={t('Platform takeover history')}>
                <span className="eyebrow">{t('Platform takeover history')}</span>
                {(detail.platform_takeovers ?? []).filter((takeover) => !pendingTakeoverRows.some((pending) => pending.id === takeover.id)).map((takeover) => {
                  const item = managedItems.get(takeover.order_item_id)
                  return <p key={takeover.id}>
                    <span className={statusClass(takeover.status.replace(/_/g, '-'))}>{t(takeover.status.replace(/_/g, ' '))}</span> · {item?.product_name_snapshot ?? takeover.order_item_id} · {formatPKR(Number(takeover.approved_unit_price))}
                    {takeover.customer_decision_note ? ` — ${takeover.customer_decision_note}` : ''}
                  </p>
                })}
              </section>}
              {detail && detail.timeline.length > 0 && <section className="order-card__delivery-eta" aria-label={t('Order timeline')}>
                <span className="eyebrow">{t('Order timeline')}</span>
                {detail.timeline.slice(-6).map((event, index) => <p key={event.id ?? `${event.created_at}-${index}`}>
                  <small>{new Date(event.created_at).toLocaleString()}</small> · <span className={statusClass((event.action ?? event.status ?? 'pending').replace(/_/g, '-'))}>{t((event.action ?? event.status ?? event.event_type ?? event.type ?? 'update').replace(/_/g, ' '))}</span> · <span>{timelineEventText(event)}</span>
                  {event.note && <span> — {event.note}</span>}
                </p>)}
              </section>}
              <div className="order-card__meta">
                {order.expected_delivery_date && order.delivery_timing_confirmed_at && <div className="order-card__delivery-eta"><span className="eyebrow">{t('Confirmed delivery schedule')}</span><p><strong>{formatDeliveryDate(order.expected_delivery_date)}</strong></p>{order.delivery_window_start && order.delivery_window_end && <p>{formatDeliveryTime(order.delivery_window_start)} – {formatDeliveryTime(order.delivery_window_end)}</p>}{order.delivery_note && <p>{order.delivery_note}</p>}<small>{t('This is the delivery time confirmed by JTBazar.')}</small></div>}
                <div className="order-card__delivery"><span className="eyebrow"><MapPin size={13} /> {t('Delivery address')}</span><p><strong>{order.customer_name}</strong> · {order.customer_phone}</p><p>{addressSummary(order.shipping_address_snapshot) || t('Address on file')}</p>{order.delivery_location_name && <p className="order-card__location-name"><MapPin size={13} /> {order.delivery_location_name}</p>}{typeof (order.shipping_address_snapshot as Record<string, unknown> | null)?.delivery_instructions === 'string' && <p><strong>{t('Delivery instructions')}:</strong> {(order.shipping_address_snapshot as Record<string, string>).delivery_instructions}</p>}</div>
                <div><span className="eyebrow">{t('Payment')}</span><p>{t('Item subtotal')}: {formatPKR(Number(order.subtotal))}</p><p>{t('Delivery fee')}: {formatPKR(Number(order.delivery_fee))}</p><p><strong>{t('Total')}: {formatPKR(Number(order.total))}</strong></p></div>
              </div>
              {deliveryOtpEligibleOrderIds.has(order.id) && order.order_status !== 'delivered' && order.order_status !== 'cancelled' && <section className="order-card__delivery-eta" aria-label={t('Secure delivery code')}>
                <span className="eyebrow">{t('Secure delivery OTP')}</span>
                <p>{t('After the driver picks up your parcel, send a one-time code to your registered email. Share the code with the driver only when the parcel is at your door.')}</p>
                {deliveryOtps[order.id] && <p role="status" className="form-success">A new delivery code has been sent to your registered email address. Check your inbox and spam folder.</p>}
                {deliveryOtpErrors[order.id] && <p role="alert" className="form-error">{deliveryOtpErrors[order.id]}</p>}
                <button type="button" className="button button--outline" onClick={() => void generateOrderDeliveryOtp(order)} disabled={deliveryOtpLoadingOrder === order.id}>
                  {deliveryOtpLoadingOrder === order.id ? t('Sending…') : deliveryOtps[order.id] ? t('Send a new code') : t('Email delivery code')}
                </button>
              </section>}
              <div className="order-card__actions"><Link to={`/order-confirmation/${order.order_number}`} className="text-button">{t('View confirmation')}</Link><button type="button" className="text-button" onClick={() => openCase(order, null)}>{t('Report an order issue')}</button>{canCancel && <button type="button" className="text-button text-button--danger" onClick={() => openCancelDialog(order)}><XCircle size={14} /> {t('Cancel order')}</button>}{canRequestCancellation && <button type="button" className="text-button text-button--danger" onClick={() => openCancelDialog(order)}><XCircle size={14} /> {t('Request cancellation')}</button>}</div>
              {order.order_status === 'delivered' && <div className="order-card__review-actions" aria-label={t('Write a review')}>
                {items.filter((item, index, all) => item.product_id && all.findIndex((candidate) => candidate.product_id === item.product_id) === index).map((item) => <ReviewComposer key={item.product_id} kind="product" targetId={item.product_id!} compact />)}
                {[...new Set(items.map((item) => item.seller_id).filter((sellerId): sellerId is string => Boolean(sellerId)))].map((sellerId) => <ReviewComposer key={`seller-${sellerId}`} kind="seller" targetId={sellerId} compact />)}
              </div>}
            </div>}
          </article>
        })}
      </div> : <EmptyState title={t('No orders for this date')} description={t('Choose another date to view your previous orders.')} />}</>}
    </section>}

    {tab === 'addresses' && <section className="account-panel" aria-labelledby="account-addresses-title">
      <div className="account-panel__heading"><div><h2 id="account-addresses-title">{t('Delivery addresses')}</h2><p>{t('Save addresses to speed up checkout.')}</p></div>{!addressForm && <button type="button" className="button button--dark" onClick={startNewAddress}><Plus size={15} /> {t('Add address')}</button>}</div>
      {addressesLoading && <LoadingState label={t('Loading addresses…')} centered={false} />}
      {addressesError && <><ErrorState message={addressesError} /><button type="button" className="button button--outline" onClick={() => void loadAddresses()}>{t('Try again')}</button></>}
      {!addressesLoading && !addressesError && addresses.length === 0 && !addressForm && <EmptyState title={t('No saved addresses')} description={t('Add an address here or save one during checkout.')} actionLabel={t('Add address')} onAction={startNewAddress} />}
      {!addressesLoading && addresses.length > 0 && <div className="address-grid">
        {addresses.map((address) => <article className="address-card" key={address.id}>
          <div className="address-card__head"><strong>{address.recipient_name}</strong>{address.is_default && <span className="address-card__default"><CheckCircle2 size={13} /> {t('Default')}</span>}</div>
          <p>{address.address_line_1}{address.address_line_2 ? `, ${address.address_line_2}` : ''}</p>
          <p>{address.city}{address.province ? `, ${address.province}` : ''}{address.postal_code ? ` ${address.postal_code}` : ''}</p>
          <p>{address.phone}</p>
          {address.latitude != null && address.longitude != null && <p><a href={`https://www.openstreetmap.org/?mlat=${address.latitude}&mlon=${address.longitude}#map=17/${address.latitude}/${address.longitude}`} target="_blank" rel="noreferrer">{t('View saved map location')}</a></p>}
          {address.delivery_instructions && <p className="address-card__note">{address.delivery_instructions}</p>}
          <div className="address-card__actions">
            <button type="button" className="text-button" onClick={() => startEditAddress(address)}><Pencil size={14} /> {t('Edit')}</button>
            {!address.is_default && <button type="button" className="text-button" onClick={() => void makeDefault(address.id)}><CheckCircle2 size={14} /> {t('Make default')}</button>}
            <button type="button" className="text-button text-button--danger" onClick={() => void removeAddress(address.id)}><Trash2 size={14} /> {t('Remove')}</button>
          </div>
        </article>)}
      </div>}
      {addressForm && <form className="address-form shine-surface" onSubmit={saveAddress}>
        <div className="account-panel__heading"><h2>{t(editingAddressId ? 'Edit address' : 'New address')}</h2><button type="button" className="icon-button" aria-label={t('Close address form')} onClick={() => { setAddressForm(null); setEditingAddressId(null) }}><X size={17} /></button></div>
        <div className="form-grid">
          <div className="form-field form-field--wide"><button type="button" className="button button--outline" onClick={() => void captureAddressLocation()} disabled={addressLocationLoading}><Navigation size={15} className={addressLocationLoading ? 'spin' : ''} /> {t(addressLocationLoading ? 'Getting current location…' : 'Use my current location')}</button>{addressLocationError && <p className="field-error" role="alert">{addressLocationError}</p>}{addressForm.latitude != null && addressForm.longitude != null && <p className="form-help">{t('Map pin saved')}: {addressForm.latitude.toFixed(6)}, {addressForm.longitude.toFixed(6)}</p>}
            {addressForm.latitude != null && addressForm.longitude != null && <ShopLocationPicker point={{ latitude: addressForm.latitude, longitude: addressForm.longitude }} onChange={(point) => setAddressPin(point.latitude, point.longitude)} />}</div>
          <div className="form-field"><label htmlFor="address-recipient">{t('Recipient name')} <span>*</span></label><input id="address-recipient" name="recipient_name" value={addressForm.recipient_name} onChange={setAddressField} autoComplete="name" required /></div>
          <div className="form-field"><label htmlFor="address-phone">{t('Phone')} <span>*</span></label><input id="address-phone" name="phone" type="tel" value={addressForm.phone} onChange={setAddressField} autoComplete="tel" maxLength={13} pattern="(03[0-9]{9}|\+923[0-9]{9})" placeholder="03001234567 or +923001234567" required /></div>
          <div className="form-field form-field--wide"><label htmlFor="address-location-label">{t('Location label')}</label><input id="address-location-label" name="location_label" value={addressForm.location_label ?? ''} onChange={setAddressField} placeholder={t('Home, Office…')} /></div>
          <div className="form-field form-field--wide"><label htmlFor="address-line1">{t('Street address')} <span>*</span></label><input id="address-line1" name="address_line_1" value={addressForm.address_line_1} onChange={setAddressField} autoComplete="address-line1" required /></div>
          <div className="form-field form-field--wide"><label htmlFor="address-line2">{t('Apartment, area or landmark')}</label><input id="address-line2" name="address_line_2" value={addressForm.address_line_2 ?? ''} onChange={setAddressField} autoComplete="address-line2" /></div>
          <div className="form-field"><label htmlFor="address-city">{t('City')} <span>*</span></label><input id="address-city" name="city" value={addressForm.city} onChange={setAddressField} autoComplete="address-level2" required /></div>
          <div className="form-field"><label htmlFor="address-province">{t('Province')}</label><input id="address-province" name="province" value={addressForm.province ?? ''} onChange={setAddressField} autoComplete="address-level1" /></div>
          <div className="form-field"><label htmlFor="address-postal">{t('Postal code')}</label><input id="address-postal" name="postal_code" value={addressForm.postal_code ?? ''} onChange={setAddressField} autoComplete="postal-code" /></div>
          <div className="form-field form-field--wide"><label htmlFor="address-instructions">{t('Delivery instructions')}</label><textarea id="address-instructions" name="delivery_instructions" rows={2} value={addressForm.delivery_instructions ?? ''} onChange={setAddressField} /></div>
        </div>
        <label className="checkout-save-address"><input type="checkbox" name="is_default" checked={addressForm.is_default} onChange={setAddressField} /> {t('Use as my default address')}</label>
        <div className="address-form__actions"><button type="submit" className="button button--dark" disabled={savingAddress}>{savingAddress ? t('Saving…') : t('Save address')}</button><button type="button" className="button button--outline" onClick={() => { setAddressForm(null); setEditingAddressId(null) }}>{t('Cancel')}</button></div>
      </form>}
    </section>}

    {tab === 'cases' && <section className="account-panel" aria-labelledby="account-cases-title">
      <div className="account-panel__heading"><div><h2 id="account-cases-title">{t('Returns & complaints')}</h2><p>{t('Open a case from an order item and follow the seller response.')}</p></div><button type="button" className="button button--outline" onClick={() => void loadCases()} disabled={casesLoading}><RefreshCw size={15} className={casesLoading ? 'spin' : ''} /> {t('Refresh')}</button></div>
      {caseTarget && <form className="case-form shine-surface" onSubmit={submitCase}>
        <div className="account-panel__heading"><div><h3>{t('New case for')} {caseTarget.order.order_number}</h3><p>{(itemsByOrder[caseTarget.order.id] ?? []).find((row) => row.id === caseItemId)?.product_name_snapshot ?? t('Select a product from this order')}</p></div><button type="button" className="icon-button" aria-label={t('Close case form')} onClick={() => setCaseTarget(null)}><X size={17} /></button></div>
        <div className="form-grid">
          <div className="form-field form-field--wide"><label htmlFor="case-product">{t('Product involved')} <span>*</span></label><select id="case-product" value={caseItemId} onChange={(event) => setCaseItemId(event.target.value)} required><option value="">{t('Select a product from this order')}</option>{(itemsByOrder[caseTarget.order.id] ?? []).map((orderItem) => <option key={orderItem.id} value={orderItem.id}>{orderItem.product_name_snapshot} · {t('Qty')} {orderItemQuantityLabel(orderItem)}</option>)}</select></div>
          <div className="form-field"><label htmlFor="case-type">{t('Case type')}</label><select id="case-type" value={caseType} onChange={(event) => setCaseType(event.target.value as typeof caseType)}><option value="complaint">{t('Complaint')}</option><option value="return">{t('Return')}</option><option value="refund">{t('Refund')}</option></select></div>
          <div className="form-field form-field--wide"><label htmlFor="case-reason">{t('What happened?')} <span>*</span></label><textarea id="case-reason" rows={4} maxLength={2000} value={caseReason} onChange={(event) => setCaseReason(event.target.value)} placeholder={t('Describe the issue and what would resolve it.')} required /></div>
          <div className="form-field form-field--wide"><label htmlFor="case-evidence">{caseType === 'return' ? t('Product image') : t('Evidence image')} {caseType !== 'refund' && <span>*</span>}</label><input id="case-evidence" type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => setCaseEvidence(event.target.files?.[0] ?? null)} required={caseType !== 'refund'} /><p className="form-help"><FileUp size={13} /> {caseType === 'refund' ? t('Optional JPG, PNG, WebP or AVIF image, up to 10 MB.') : t('Required JPG, PNG, WebP or AVIF image, up to 10 MB.')}</p>{caseEvidence && <p className="form-help">{caseEvidence.name}</p>}</div>
        </div>
        <div className="address-form__actions"><button type="submit" className="button button--dark" disabled={submittingCase}>{submittingCase ? t('Submitting…') : t('Submit case')}</button><button type="button" className="button button--outline" onClick={() => setCaseTarget(null)}>{t('Cancel')}</button></div>
      </form>}
      {casesLoading && <LoadingState label={t('Loading your cases…')} centered={false} />}
      {casesError && <><ErrorState message={casesError} /><button type="button" className="button button--outline" onClick={() => void loadCases()}>{t('Try again')}</button></>}
      {!casesLoading && !casesError && cases.length === 0 && <EmptyState title={t('No returns or complaints')} description={t('Open a case from a delivered or shipped order item if something is wrong.')} actionLabel={t('View your orders')} onAction={() => setTab('orders')} />}
      {!casesLoading && !casesError && cases.length > 0 && <div className="case-list">
        {cases.map((item) => <article className="case-card" key={item.id}>
          <div className="case-card__head"><div><strong>{t(item.case_type)}</strong><span>{item.order_number || orderNumbers.get(item.order_id) || item.order_id}</span></div><span className={statusClass(item.status)}>{t(item.status)}</span></div>
          {item.product_name && <div className="case-card__product">{item.product_image_url && <img src={item.product_image_url} alt={item.product_name} />}<div><strong>{item.product_name}</strong>{item.product_sku && <span>SKU: {item.product_sku}</span>}{item.product_quantity !== null && item.product_quantity !== undefined && <span>{t('Qty')} {item.product_quantity}</span>}{item.product_variant && <span>{formatCaseVariant(item.product_variant)}</span>}</div></div>}
          <p>{item.reason}</p>
          {item.seller_response && <div className="case-card__response"><span className="eyebrow">{t('Seller response')}</span><p>{item.seller_response}</p></div>}
          {item.admin_decision && <div className="case-card__response"><span className="eyebrow">{t('Marketplace decision')}</span><p>{item.admin_decision}</p></div>}
          {item.evidence_url && <a className="case-card__evidence" href={item.evidence_url} target="_blank" rel="noreferrer"><img src={item.evidence_url} alt={t('Submitted case evidence')} /><span><FileUp size={14} /> {t('View evidence image')}</span></a>}
          <div className="case-card__footer"><span>{new Date(item.created_at).toLocaleString()}</span></div>
        </article>)}
      </div>}
      {!caseTarget && orders.length > 0 && <p className="account-panel__hint"><AlertCircle size={14} /> {t('To open a new case, expand an order in the Orders tab and choose an item.')}</p>}
    </section>}

    {cancelTarget && <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !cancellingOrderId) setCancelTarget(null) }}>
      <section className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="cancel-order-dialog-title">
        <header className="review-dialog__header">
          <div><span className="eyebrow">{t(cancelTarget.order_number)}</span><h3 id="cancel-order-dialog-title">{t(canDirectlyCancelOrder(cancelTarget) ? 'Cancel this order' : 'Request a cancellation')}</h3></div>
          <button type="button" className="review-dialog__close" aria-label={t('Close cancellation form')} onClick={() => setCancelTarget(null)} disabled={Boolean(cancellingOrderId)}><X size={20} /></button>
        </header>
        <form className="review-dialog__form" onSubmit={submitCancellation}>
          <p className="form-help">{t(canDirectlyCancelOrder(cancelTarget) ? 'You can cancel the whole order or one item before fulfilment starts.' : 'After confirmation, send a reasoned request for marketplace review.')}</p>
          <div className="form-field form-field--wide"><label htmlFor="cancel-scope">{t('What should be cancelled?')}</label><select id="cancel-scope" value={cancelScope} onChange={(event) => setCancelScope(event.target.value as 'all' | 'item')}><option value="all">{t('Whole order')}</option><option value="item" disabled={cancelDialogItems.length === 0}>{t('One item')}</option></select></div>
          {cancelScope === 'item' && <>
            <div className="form-field form-field--wide"><label htmlFor="cancel-item">{t('Product')} <span>*</span></label><select id="cancel-item" value={cancelItemId} onChange={(event) => setCancelItemId(event.target.value)} required><option value="">{t('Select a product')}</option>{cancelDialogItems.map((item) => <option key={item.id} value={item.id}>{item.product_name_snapshot} · {t('Remaining')} {itemRemainingQuantity(item)}</option>)}</select></div>
            <div className="form-field form-field--wide"><label htmlFor="cancel-quantity">{t('Quantity')} <span>*</span></label><input id="cancel-quantity" type="number" min={1} max={maxCancelQuantity} value={cancelQuantity} onChange={(event) => setCancelQuantity(Number(event.target.value))} required /></div>
          </>}
          <div className="form-field form-field--wide"><label htmlFor="cancel-reason">{t('Reason')} {!canDirectlyCancelOrder(cancelTarget) && <span>*</span>}</label><textarea id="cancel-reason" rows={3} maxLength={2000} value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} required={!canDirectlyCancelOrder(cancelTarget)} placeholder={t('Tell us why you need to cancel.')} /></div>
          <div className="dialog-actions"><button type="submit" className="button button--dark" disabled={Boolean(cancellingOrderId)}>{t(cancellingOrderId ? 'Submitting…' : canDirectlyCancelOrder(cancelTarget) ? 'Confirm cancellation' : 'Send cancellation request')}</button><button type="button" className="button button--outline" onClick={() => setCancelTarget(null)} disabled={Boolean(cancellingOrderId)}>{t('Keep order')}</button></div>
        </form>
      </section>
    </div>}
  </div>
}
