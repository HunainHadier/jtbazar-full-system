import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { Archive, ArrowLeft, BarChart3, Bell, Boxes, Check, CheckCheck, ChevronLeft, ChevronRight, CircleAlert, ClipboardList, Edit2, Film, FolderTree, Eye, EyeOff, Image as ImageIcon, Info, LayoutDashboard, LoaderCircle, LogOut, MapPin, Menu, MoreHorizontal, PanelLeftClose, PanelLeftOpen, MessageSquare, Package, PackageCheck, Plus, Printer, RefreshCw, Search, Send, Settings, ShieldAlert, Star, Store, Tag, Trash2, Truck, Users, Volume2, VolumeX, Wallet, X, Megaphone } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { adjustInventory, adjustInventoryBatch, decideMarketplaceCase, deleteAdminHero, deleteAdminPromotion, deleteProductVariant, getAdminCustomerDetail, getAdminOrderDetail, getAdminProductEditor, getAdminStoreSettings, getAdminFoodDeliverySettings, getAdminCommissionSettings, getAdminSummary, getVendorDocumentSignedUrl, listAdminCategories, listAdminAuditLogsPage, listAdminPromotionsPage, listAdminHeroesPage, listSellerApplicationsPage, listAdminCategoriesPage, listAdminCustomers, listAdminInventory, listAdminNotifications, listAdminOrders, listAdminOrderVendors, listAdminVendorPickups, markAdminVendorPickedUp, listAdminProducts, listAdminProductsPage, listAdminVendorDirectoryPage, listAdminCustomerReviews, setAdminCustomerReviewStatus, listAdminSupportTickets, listAdminSellerSupportMessages, sendAdminSellerSupportMessage, listAdminCustomerSupportMessages, sendAdminCustomerSupportMessage, listMarketplaceCases, listAdminRefundRecordsPage, listAdminRefundEligibleItemsPage, getAdminRefundDetail, getAdminRefundHistory, listAdminVendorSettlementBalances, listAdminVendorSettlementCandidates, listAdminVendorSettlementBatchesPage, listAdminVendorSettlementItemsPage, getAdminSettlementDetail, getAdminSettlementHistory, recordAdminCaseRefund, updateAdminRefundStatus, createAdminVendorSettlement, countAdminUnreadNotifications, markAdminNotificationRead, markAllAdminNotificationsRead, sendAdminPushTest, sendAdminManualNotification, sendAdminProductBroadcast, listAdminPushRecipients, moderateProduct, deleteAdminProductImage, deleteAdminProductPermanently, deleteAdminProductDeletionRequest, listAdminProductDeletionRequests, reviewAdminProductDeletion, reviewSellerApplication, setAdminVendorLock, setAdminVendorCommissionEnabled, setAdminVendorProductPublishingPermission, setAdminSupportTicketStatus, saveAdminHero, saveAdminPromotion, reviewAdminPromotion, saveCategory, saveProduct, saveProductVariant, saveAdminProductInventory, setAdminAccountSuspension, updateAdminStoreSettings, updateAdminFoodDeliverySettings, updateAdminCommissionSettings, getAdminDeliveryPricingSettings, updateAdminDeliveryPricingSettings, updateAdminSupportTicket, saveDeliveryCollection, addOrderNote, rejectAdminOrder, findCustomerDeliveryOrders, confirmOrdersWithDeliveryBatch, createFollowupDeliveryBatch, listOrderDeliveryBatches, setAdminRefundMethod, updateProductStatus, updateProductsHotDeal, setAdminProductFeatured, uploadAdditionalProductImage, uploadPublicMedia, isCentralMediaUrl, type AdminCaseDetail, type AdminCategory, type AdminCustomerReview, type AdminAccountSuspension, type AdminCustomer, type AdminHero, type AdminInventory, type AdminNotification, type AdminOrder, type AdminOrderVendor, type AdminProduct, type AdminProductDeletionRequest, type AdminPromotion, type AdminSeller, type AdminStoreSettings, type AdminFoodDeliverySettings, type AdminCommissionSettings, type AdminDeliveryPricingSettings, type AdminSummary, type AdminSupportInboxTicket, type AdminSupportChatMessage, type AdminVariant, type AdminRefundRecord, type AdminRefundEligibleItem, type AdminFinanceAuditEvent, type AdminSettlementBalance, type AdminSettlementCandidate, type AdminSettlementBatch, type AdminSettlementLedgerItem } from '../services/admin/adminService'
import type { Database } from '../types/database'
import { countAdminOrdersByWorkflow, getAdminMarketingOverview, listAdminVendorBannerRequests, reviewAdminVendorBannerRequest, type AdminVendorBannerRequest } from '../services/admin/adminService'
import { acceptAdminPlatformSuborder, allowedOrderTransitions, allowedSuborderTransitions, cancelAdminOrderItem, clearAdminOrderItemStockUnavailable, closeAdminStockReport, consolidateAdminOrder, createAdminIdempotencyKey, createAdminPlatformTakeover, declineAdminPlatformSuborder, getAdminOrderManagement, getAdminTakeoverQuote, markAdminOrderItemStockUnavailable, normalizeOrderStatus, recordAdminCustomerConfirmation, reviewAdminCancellationRequest, transitionAdminOrder, transitionAdminSuborder, type AdminOrderManagement } from '../services/admin/adminService'
import { deleteAdminProductCampaign, listAdminProductCampaigns, saveAdminProductCampaign, updateAdminProductCampaignStatus, type AdminProductCampaign } from '../services/admin/adminService'
import { getAdminClient } from '../lib/adminClient'
import { API_BASE_URL } from '../lib/apiClient'
import { reconciledRpcsEnabled } from '../utils/reconciledRpcs'
import { isValidEmail, isValidPakistaniMobile, normalizePakistaniMobile } from '../utils/contactValidation'
import { DriverManagement } from './DriverManagement'
import { ManualOrderCreate } from '../components/manual-orders/ManualOrderCreate'
import { ProductVideos } from './ProductVideos'
import '../admin.css'

const nav = [
  { section: 'Workspace', to: '/admin', label: 'Overview', icon: LayoutDashboard },
  { section: 'Catalogue', to: '/admin/products', label: 'Products', icon: Package },
  { section: 'Catalogue', to: '/admin/categories', label: 'Categories', icon: FolderTree },
  { section: 'Catalogue', to: '/admin/marketing', label: 'Promotions & Marketing', icon: Megaphone },
  { section: 'Catalogue', to: '/admin/product-videos', label: 'Product Videos', icon: Film },
  { section: 'Catalogue', to: '/admin/reviews', label: 'Customer reviews', icon: Star },
  { section: 'Marketplace', to: '/admin/vendor-products', label: 'Vendor Products', icon: Store },
  { section: 'Marketplace', to: '/admin/sellers', label: 'Sellers', icon: Store },
  { section: 'Marketplace', to: '/admin/vendor-pickups', label: 'Vendor Pickups', icon: PackageCheck },
  { section: 'Orders & finance', to: '/admin/orders', label: 'Orders', icon: ClipboardList },
  { section: 'Orders & finance', to: '/admin/manual-orders', label: 'Manual Orders', icon: Plus },
  { section: 'Orders & finance', to: '/admin/finance', label: 'Refunds & Settlements', icon: Wallet },
  { section: 'Orders & finance', to: '/admin/inventory', label: 'Inventory', icon: Boxes },
  { section: 'People & delivery', to: '/admin/drivers', label: 'Drivers', icon: Truck },
  { section: 'People & delivery', to: '/admin/customers', label: 'Customers', icon: Users },
  { section: 'Support & activity', to: '/admin/cases', label: 'Cases', icon: MessageSquare },
  { section: 'Support & activity', to: '/admin/tickets', label: 'Support tickets', icon: MessageSquare },
  { section: 'Support & activity', to: '/admin/push-notifications', label: 'Push Notifications', icon: Bell },
  { section: 'System', to: '/admin/settings', label: 'Store settings', icon: Settings },
  { section: 'System', to: '/admin/audit', label: 'Audit log', icon: ShieldAlert },
]
function isPriorityAdminNotification(item: AdminNotification): boolean {
  const section = notificationSectionPath(item)
  return section === '/admin/vendor-products'
    || section === '/admin/vendor-pickups'
    || section === '/admin/orders'
    || section === '/admin/sellers'
    || section === '/admin/drivers'
}

function notificationSectionPath(item: AdminNotification): string | null {
  const title = `${item.title} ${item.body}`.toLowerCase()
  if (title.includes('ready for pickup') || title.includes('vendor pickup')) return '/admin/vendor-pickups'
  if (item.kind === 'order' || title.includes('order')) return '/admin/orders'

  // Seller applications are routed to the vendor marketplace section.
  // Check this before the broad product/vendor matching below.
  if (/\b(seller|vendor)\b.*\b(application|applicant)\b/.test(title) || title.includes('application review')) return '/admin/sellers'

  if (/\b(vendor|seller|shop)\b/.test(title) && /\b(promotion|campaign|banner|ad)\b/.test(title)) return '/admin/promotions'

  // Route vendor-submitted product approval alerts to the dedicated queue.
  // Older alerts may say "product submitted/pending approval" without
  // explicitly including the word vendor.
  const vendorProductReview = /\b(vendor|seller|shop)\b/.test(title)
    || (/\b(product|listing)\b/.test(title)
      && /\b(pending|approval|approve|review|submitted|submission|moderation)\b/.test(title)
      && !/\b(platform|admin catalogue|admin catalog)\b/.test(title))
  if (title.includes('vendor product') || title.includes('vendor listing') || vendorProductReview) return '/admin/vendor-products'

  if (title.includes('product') || title.includes('listing')) return '/admin/products'
  if (title.includes('seller') || title.includes('vendor') || title.includes('shop')) return '/admin/sellers'
  if (title.includes('case') || title.includes('complaint') || title.includes('return') || title.includes('refund')) return '/admin/cases'
  if (title.includes('review') || title.includes('rating')) return '/admin/reviews'
  if (title.includes('ticket') || title.includes('support')) return '/admin/tickets'
  if (title.includes('driver') || title.includes('rider') || title.includes('delivery partner')) return '/admin/drivers'
  if (title.includes('customer')) return '/admin/customers'
  return null
}

function Loading() { return <div className="admin-state"><RefreshCw className="spin" size={20} /><span>Loading live store data…</span></div> }
function ErrorState({ message, retry }: { message: string; retry: () => void }) { return <div className="admin-state admin-state--error"><CircleAlert size={20} /><span>{message}</span><button className="admin-button admin-button--outline" onClick={retry}>Try again</button></div> }
function Empty({ title, detail, action }: { title: string; detail: string; action?: ReactNode }) { return <div className="admin-empty"><Tag size={24} /><strong>{title}</strong><p>{detail}</p>{action}</div> }
function Metric({ label, value, note }: { label: string; value: string | number; note?: string }) { return <div className="admin-metric"><span>{label}</span><strong>{value}</strong>{note && <small>{note}</small>}</div> }
function formatMoney(value: number | string) { return `PKR ${Number(value || 0).toLocaleString('en-PK', { maximumFractionDigits: 0 })}` }
function toLocalDateTimeInput(value: string | null | undefined): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

function formatDate(value: string) { return new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(new Date(value)) }
function statusClass(value: string) { return `admin-status admin-status--${String(value ?? '').toLowerCase().replace(/_/g, '-')}` }
/** Coordinates can arrive as numbers, numeric strings or serialized decimals; never render "[object Object]". */
function formatCoordinate(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : null
  if (typeof value === 'string') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? String(parsed) : (value.includes('[object Object]') ? null : value.trim() || null)
  }
  if (typeof value === 'object') {
    const text = (value as { toString?: () => string }).toString?.()
    if (typeof text === 'string' && text && !text.includes('[object')) return text
  }
  return null
}
function cleanLocationLabel(value: unknown): string | null {
  const words = String(value ?? '').trim().replace(/\s+/g, ' ').split(' ').filter(Boolean)
  if (!words.length) return null
  if (words.length % 2 === 0) {
    const half = words.length / 2
    if (words.slice(0, half).join(' ').toLowerCase() === words.slice(half).join(' ').toLowerCase()) return words.slice(0, half).join(' ')
  }
  return words.join(' ')
}
function coordinatePair(lat: unknown, lng: unknown): string | null {
  const latitude = formatCoordinate(lat)
  const longitude = formatCoordinate(lng)
  return latitude && longitude ? `${latitude}, ${longitude}` : null
}

/** Fetch every matching row in pages, instead of silently cutting the report at a fixed limit. */
async function fetchAllReportRows(build: (from: number, to: number) => any, pageSize = 1000, hardCap = 50000): Promise<{ rows: any[]; truncated: boolean }> {
  const rows: any[] = []
  for (let from = 0; from < hardCap; from += pageSize) {
    const to = Math.min(from + pageSize, hardCap) - 1
    const { data, error } = await build(from, to)
    if (error) throw new Error(error.message)
    const batch = (data ?? []) as any[]
    rows.push(...batch)
    if (batch.length < pageSize) return { rows, truncated: false }
  }
  return { rows, truncated: true }
}

/** Human-readable status text. Raw database values are never shown to operators. */
function statusLabel(value: string | null | undefined): string {
  const key = String(value ?? '').toLowerCase()
  const labels: Record<string, string> = {
    awaiting_vendor: 'Waiting for vendor', ready_for_pickup: 'Ready for pickup', picked_up: 'Picked up',
    collected: 'Collected', awaiting_driver: 'Awaiting driver', cash_pending: 'Cash pending',
    reconciled: 'Reconciled', low_stock: 'Low stock',
    not_ready: 'Not collected', not_required: 'Not required', in_transit: 'In transit',
    pending_confirmation: 'Pending confirmation', ready_for_dispatch: 'Ready for dispatch',
    out_for_delivery: 'Out for delivery', partially_cancelled: 'Partially cancelled',
    admin: 'Admin', vendor: 'Vendor', customer: 'Customer', driver: 'Driver', system: 'System',
    partially_delivered: 'Partially delivered', partially_refunded: 'Partially refunded',
    seller_responded: 'Seller responded', under_review: 'Under review', pending_review: 'Pending review',
    view_vendor_document: 'Viewed vendor document', individual_seller: 'Individual seller',
    retail_store: 'Retail store', grocery_store: 'Grocery store', fast_food: 'Fast food', homemade_food: 'Homemade food',
  }
  return labels[key] ?? key.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

const PLACEMENT_LABELS: Record<string, string> = {
  hero_banner: 'Homepage hero banner',
  shop_top: 'Vendor shop — top',
  shop_before_products: 'Vendor shop — before products',
  shop_after_products: 'Vendor shop — after products',
  shop_banner: 'Vendor shop banner (legacy — shown at top)',
  seller_banner: 'Become a seller banner',
  top_promo: 'Top promo bar',
  category_feature: 'Category feature',
  before_popular_products: 'Above popular products',
  product_strip: 'Product strip',
  after_new_arrivals: 'Below new arrivals',
  offer_section: 'Offer section',
  app_download_banner: 'App download banner',
}
function placementLabel(value: string | null | undefined): string {
  return PLACEMENT_LABELS[String(value ?? '')] ?? statusLabel(value)
}

function mergeRowsById<T extends { id: string }>(current: T[], incoming: T[]): T[] {
  const previous = new Map(current.map((row) => [row.id, row]))
  return incoming.map((next) => { const old = previous.get(next.id); return old && JSON.stringify(old) === JSON.stringify(next) ? old : old ? { ...old, ...next } : next })
}

function useAutoRefresh(refresh: (quiet?: boolean) => void, intervalMs = 20000) {
  const refreshRef = useRef(refresh)
  refreshRef.current = refresh
  useEffect(() => {
    let lastRun = 0
    const run = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastRun < 1500) return
      lastRun = Date.now()
      refreshRef.current(true)
    }
    const timer = window.setInterval(run, intervalMs)
    window.addEventListener('focus', run)
    document.addEventListener('visibilitychange', run)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', run)
      document.removeEventListener('visibilitychange', run)
    }
  }, [intervalMs])
}

function Guard({ children }: { children: ReactNode }) {
  const { loading, user, isAdmin, configured, error, passwordVerified, emailOtpVerified, aal2, isAdminFullySignedIn } = useAuth()
  const navigate = useNavigate()
  useEffect(() => {
    if (loading || error || !user || !isAdmin) return
    if (!passwordVerified) navigate('/login', { replace: true })
    else if (!emailOtpVerified) navigate('/admin-email-otp', { replace: true, state: { email: user.email ?? '' } })
    else if (!aal2) navigate('/admin-mfa', { replace: true })
  }, [loading, error, user?.id, user?.email, isAdmin, passwordVerified, emailOtpVerified, aal2, navigate])
  if (loading) return <div className="admin-screen"><Loading /></div>
  if (!configured || !user) return <div className="admin-screen admin-screen--center"><ShieldAlert size={34} /><h1>Administrator sign-in required</h1><p>Sign in with an authorized JTBazar administrator account to continue.</p><Link className="admin-button" to="/login">Go to sign in</Link></div>
  if (error || !isAdmin) return <div className="admin-screen admin-screen--center"><ShieldAlert size={34} /><h1>Access denied</h1><p>{error ?? 'This account does not have the administrator role.'}</p><div className="admin-screen-actions"><button className="admin-button admin-button--outline" onClick={async () => { await getAdminClient().auth.signOut(); navigate('/login', { replace: true }) }}>← Back to sign in</button><Link className="admin-button" to="/">Return to storefront</Link></div></div>
  if (!isAdminFullySignedIn) return <div className="admin-screen"><Loading /></div>
  return <>{children}</>
}

export function AdminPage() {
  const location = useLocation()
  const path = location.pathname
  return <Guard><AdminShell><AdminContent path={path} /><AdminModuleHelp path={path} /></AdminShell></Guard>
}

function AdminShell({ children }: { children: ReactNode }) {
  const { displayName, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [notifications, setNotifications] = useState<AdminNotification[]>([])
  const [notificationError, setNotificationError] = useState<string | null>(null)
  const [soundEnabled, setSoundEnabled] = useState(() => { try { return window.localStorage.getItem('jtbazar-admin-notification-sound') !== 'off' } catch { return true } })
  const notificationAudioRef = useRef<HTMLAudioElement | null>(null)
  const notificationAudioUnlockedRef = useRef(false)
  const notificationLoadTimerRef = useRef<number | null>(null)
  useEffect(() => {
    const audio = new Audio('/notification-doorbell.mp3')
    audio.preload = 'auto'
    notificationAudioRef.current = audio
    const unlockAudio = () => {
      if (notificationAudioUnlockedRef.current) return
      audio.muted = true
      void audio.play().then(() => {
        audio.pause()
        audio.currentTime = 0
        audio.muted = false
        notificationAudioUnlockedRef.current = true
        window.removeEventListener('pointerdown', unlockAudio)
        window.removeEventListener('keydown', unlockAudio)
      }).catch(() => { audio.muted = false })
    }
    window.addEventListener('pointerdown', unlockAudio)
    window.addEventListener('keydown', unlockAudio)
    return () => {
      window.removeEventListener('pointerdown', unlockAudio)
      window.removeEventListener('keydown', unlockAudio)
      audio.pause()
      notificationAudioRef.current = null
    }
  }, [])
  const notificationsInitializedRef = useRef(false)
  const knownNotificationIdsRef = useRef<Set<string>>(new Set())
  const navigate = useNavigate()
  // The Orders page owns the overdue-pickup poll and its realtime refresh.
  // The shell only shows notification unreads to avoid duplicate 60s polling.
  const [exactUnreadCount, setExactUnreadCount] = useState<number | null>(null)
  const listUnreadCount = notifications.filter((item) => !item.read_at).length
  const unreadCount = exactUnreadCount ?? listUnreadCount
  function applyLocalRead(ids: string[]) {
    const now = new Date().toISOString()
    const changed = new Set(ids)
    if (changed.size === 0) return
    setNotifications((current) => current.map((item) => changed.has(item.id) ? { ...item, read_at: now } : item))
    setExactUnreadCount((current) => current === null ? null : Math.max(0, current - changed.size))
  }
  async function markNotificationsRead(pending: AdminNotification[]) {
    if (pending.length === 0) return
    try {
      await Promise.all(pending.map((item) => markAdminNotificationRead(item.id)))
      applyLocalRead(pending.map((item) => item.id))
    } catch (cause) {
      setNotificationError(cause instanceof Error ? cause.message : 'Notifications could not be marked as seen.')
    }
  }
  async function markSectionRead(path: string) {
    await markNotificationsRead(notifications.filter((item) => !item.read_at && notificationSectionPath(item) === path))
  }
  async function markNavigationSectionRead(section: string) {
    const paths = new Set(nav.filter((entry) => entry.section === section).map((entry) => entry.to))
    await markNotificationsRead(notifications.filter((item) => !item.read_at && paths.has(notificationSectionPath(item) ?? '')))
  }
  function playAdminNotificationSound() {
    if (!soundEnabled) return
    const audio = notificationAudioRef.current
    if (!audio || !notificationAudioUnlockedRef.current) return
    audio.currentTime = 0
    void audio.play().catch(() => { /* Browser audio permissions may require a user interaction first. */ })
  }
  function toggleNotificationSound() {
    const next = !soundEnabled
    setSoundEnabled(next)
    try { window.localStorage.setItem('jtbazar-admin-notification-sound', next ? 'on' : 'off') } catch {}
  }
  const loadNotifications = () => { void listAdminNotifications().then(async (items) => {
    const incomingIds = new Set(items.map((item) => item.id))
    if (notificationsInitializedRef.current) {
      const newUnreadOrders = items.filter((item) => !knownNotificationIdsRef.current.has(item.id) && !item.read_at && isPriorityAdminNotification(item))
      if (newUnreadOrders.length > 0) {
        playAdminNotificationSound()
        if (document.visibilityState === 'hidden' && 'Notification' in window && Notification.permission === 'granted') {
          const latest = newUnreadOrders[0]
          try {
            new Notification(latest.title || 'New JTBazar order', {
              body: latest.body || 'A new order needs your attention.',
              icon: '/jtbazar-logo.webp',
              tag: latest.id,
            })
          } catch { /* Browser desktop notifications may be unavailable. */ }
        }
      }
    } else {
      notificationsInitializedRef.current = true
    }
    knownNotificationIdsRef.current = incomingIds
    setNotifications(items)
    setNotificationError(null)
    try {
      setExactUnreadCount(await countAdminUnreadNotifications(items.filter((item) => !item.read_at).length))
    } catch {
      setExactUnreadCount(null)
    }
  }).catch((cause: unknown) => setNotificationError(cause instanceof Error ? cause.message : 'Notifications could not be loaded.')) }
  const scheduleNotificationLoad = () => {
    if (notificationLoadTimerRef.current != null) window.clearTimeout(notificationLoadTimerRef.current)
    notificationLoadTimerRef.current = window.setTimeout(() => {
      notificationLoadTimerRef.current = null
      loadNotifications()
    }, 350)
  }
  useEffect(() => {
    loadNotifications()
    const onRealtime = (event: Event) => {
      const name = (event as CustomEvent<{ name?: string }>).detail?.name
      if (name === 'admin.order.created' || name?.startsWith('admin.notification.')) scheduleNotificationLoad()
    }
    const run = () => { if (document.visibilityState === 'visible') scheduleNotificationLoad() }
    window.addEventListener('jtbazar-admin-realtime', onRealtime)
    window.addEventListener('focus', run)
    document.addEventListener('visibilitychange', run)
    return () => {
      if (notificationLoadTimerRef.current != null) window.clearTimeout(notificationLoadTimerRef.current)
      window.removeEventListener('jtbazar-admin-realtime', onRealtime)
      window.removeEventListener('focus', run)
      document.removeEventListener('visibilitychange', run)
    }
  }, [])
  async function logout() { await signOut(); navigate('/login') }
  async function openNotification(item: AdminNotification) {
    const path = notificationSectionPath(item)
    if (path) await markSectionRead(path)
    else if (!item.read_at) {
      try {
        await markAdminNotificationRead(item.id)
        applyLocalRead([item.id])
      } catch (cause) {
        setNotificationError(cause instanceof Error ? cause.message : 'Notification could not be marked read.')
      }
    }
    setNotificationsOpen(false)
    navigate(path ?? '/admin')
  }
  async function markAllRead() {
    try {
      await markAllAdminNotificationsRead()
      const now = new Date().toISOString()
      setNotifications((current) => current.map((item) => ({ ...item, read_at: item.read_at ?? now })))
      setExactUnreadCount(0)
    }
    catch (cause) { setNotificationError(cause instanceof Error ? cause.message : 'Notifications could not be updated.') }
  }
  const activeNav = nav.find((item) => location.pathname === item.to)
    ?? nav.filter((item) => item.to !== '/admin' && location.pathname.startsWith(item.to + '/')).sort((left, right) => right.to.length - left.to.length)[0]
  const pageTitle = location.pathname.startsWith('/admin/manual-orders/') ? 'Manual order detail'
    : location.pathname.startsWith('/admin/orders/') ? 'Order detail'
    : activeNav?.label ?? 'Admin studio'
  const pageSection = activeNav?.section ?? 'Operations'
  const accountInitial = (displayName ?? 'A').slice(0, 1).toUpperCase()
  return <div className={`admin-app${collapsed ? ' admin-app--collapsed' : ''}`}>
    <a className="admin-skip-link" href="#admin-main">Skip to admin content</a>
    <aside className={`admin-sidebar ${open ? 'is-open' : ''}`} aria-label="Admin sidebar">
      <div className="admin-brand"><img className="admin-brand-logo" src="/jtbazar-logo.webp" alt="JTBazar" /><span>JTBazar<small>Marketplace operations</small></span><button type="button" className="admin-sidebar-toggle admin-sidebar-toggle--brand" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => setCollapsed((value) => !value)}>{collapsed ? <PanelLeftOpen size={18}/> : <PanelLeftClose size={18}/>}</button></div>
      <div className="admin-sidebar-context"><span>Admin workspace</span><strong>Operations console</strong></div>
      <nav className="admin-nav" aria-label="Admin navigation">{nav.map(({ section, to, label, icon: Icon }, index) => {
        const badgeCount = notifications.filter((item) => !item.read_at && notificationSectionPath(item) === to).length
        const sectionCount = notifications.filter((item) => !item.read_at && nav.some((entry) => entry.section === section && notificationSectionPath(item) === entry.to)).length
        const showSection = index === 0 || nav[index - 1].section !== section
        return <Fragment key={to}>
          {showSection && <div className="admin-nav-section admin-nav-section-label">{section}{sectionCount > 0 && <b className="admin-nav-section-badge" aria-label={sectionCount + " pending items"}>{sectionCount > 99 ? '99+' : sectionCount}</b>}</div>}
          <NavLink to={to} end={to === '/admin'} onClick={() => { setOpen(false); void markNavigationSectionRead(section) }} title={collapsed ? `${section} — ${label}` : `${section} — ${label}`} aria-current={location.pathname === to ? 'page' : undefined}><Icon size={17} /><span>{label}</span>{badgeCount > 0 && <b className="admin-nav-badge" aria-label={badgeCount + " new items"}>{badgeCount > 99 ? "99+" : badgeCount}</b>}</NavLink>
        </Fragment>
      })}</nav>
      <div className="admin-sidebar-footer">
        <div className="admin-sidebar-user"><span className="admin-avatar">{accountInitial}</span><div><strong>{displayName ?? 'Administrator'}</strong><small>Administrator</small></div></div>
        <Link to="/"><ArrowLeft size={15} /> View storefront</Link>
        <button onClick={() => void logout()}><LogOut size={15} /> Sign out</button>
      </div>
    </aside>
    {open && <button className="admin-overlay" aria-label="Close navigation" onClick={() => setOpen(false)} />}
    <main className="admin-main" id="admin-main"><header className="admin-topbar"><button className="admin-menu" aria-label="Open navigation" onClick={() => setOpen(true)}><Menu size={20} /></button><div className="admin-topbar-title"><div className="admin-breadcrumb"><span>JTBazar admin</span><ChevronRight size={12} /><span>{pageSection}</span></div><h1>{pageTitle}</h1></div><div className="admin-topbar-actions"><button type="button" className="admin-notification-button" aria-label={soundEnabled ? "Mute notification sound" : "Enable notification sound"} title={soundEnabled ? "Mute notification sound" : "Enable notification sound"} aria-pressed={soundEnabled} onClick={toggleNotificationSound}>{soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}</button><div className="admin-notification-wrap"><button type="button" className="admin-notification-button" aria-label={`Notifications${unreadCount ? `, ${unreadCount >= 25 ? '25 or more' : unreadCount} unread` : ''}`} aria-expanded={notificationsOpen} onClick={() => { setNotificationsOpen((value) => !value); if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission(); loadNotifications() }}><Bell size={19} />{unreadCount > 0 && <span className="admin-notification-count">{unreadCount >= 25 ? '25+' : unreadCount > 9 ? '9+' : unreadCount}</span>}</button>{notificationsOpen && <div className="admin-notification-popover" role="dialog" aria-label="Admin notifications"><div className="admin-notification-heading"><strong>Notifications</strong><button type="button" onClick={() => void markAllRead()} disabled={!unreadCount}><CheckCheck size={14} /> Mark all read</button></div>{notificationError && <p className="admin-notification-error">{notificationError}</p>}{notifications.length === 0 ? <p className="admin-notification-empty">No activity notifications yet.</p> : notifications.map((item) => <button type="button" key={item.id} className={`admin-notification-item${item.read_at ? '' : ' is-unread'}`} onClick={() => void openNotification(item)}><span><strong>{item.title}</strong><small>{item.body}</small><small>{formatDate(item.created_at)}</small></span>{!item.read_at && <i aria-label="Unread" />}</button>)}</div>}</div><div className="admin-user"><span className="admin-user-name">{displayName ?? 'Administrator'}</span><span className="admin-avatar">{accountInitial}</span></div></div></header>{children}</main>
  </div>
}

function AdminContent({ path }: { path: string }) {
  if (path === '/admin/finance') return <Finance />
  if (path === '/admin') return <Overview />
  if (path === '/admin/marketing') return <MarketingManager />
  if (path === '/admin/heroes') return <Heroes />
  if (path === '/admin/promotions') return <Promotions />
  if (path === '/admin/products') return <Products />
  if (path === '/admin/product-videos') return <ProductVideos />
  if (path === '/admin/vendor-products') return <VendorProducts />
  if (/^\/admin\/vendor-products\/[^/]+$/.test(path)) return <VendorProducts sellerId={path.split('/').pop()!} />
  if (path === '/admin/hot-deals') return <HotDeals />
  if (path === '/admin/categories') return <Categories />
  if (path === '/admin/orders') return <Orders />
  if (path === '/admin/vendor-pickups') return <VendorPickupQueue />
  if (path === '/admin/reviews') return <CustomerReviews />
  if (path === '/admin/manual-orders') return <ManualOrderCreate />
  if (/^\/admin\/manual-orders\/[^/]+$/.test(path)) return <OrderDetailPage orderId={path.split('/').pop()!} />
  if (/^\/admin\/orders\/[^/]+$/.test(path)) return <OrderDetailPage orderId={path.split('/').pop()!} />
  if (path === '/admin/inventory') return <Inventory />
  if (path === '/admin/sellers') return <Sellers />
  if (path === '/admin/drivers') return <DriverManagement />
  if (path === '/admin/push-notifications') return <PushNotifications />
  if (path === '/admin/cases') return <Cases />
  if (path === '/admin/tickets') return <SupportTickets />
  if (path === '/admin/customers') return <Customers />
  if (path === '/admin/settings') return <StoreSettings />
  if (path === '/admin/audit') return <Audit />
  return <AdminNotFound path={path} />
}

function AdminNotFound({ path }: { path: string }) {
  return <section className="admin-content"><div className="admin-empty"><ShieldAlert size={28} /><strong>Page not found</strong><p>There is no admin page at <code>{path}</code>. Use the sidebar to choose a section, or return to the overview.</p><Link className="admin-button" to="/admin">Go to overview</Link></div></section>
}

function Overview() {
  const [summary, setSummary] = useState<AdminSummary | null>(null)
  const [orders, setOrders] = useState<AdminOrder[]>([])
  const [reportMode, setReportMode] = useState<'monthly' | 'yearly'>('monthly')
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7))
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [finance, setFinance] = useState<{ total: number; collected: number; outstanding: number; orderCount: number; cancelled: number; truncated: boolean; rows: { date: string; number: string; customer: string; source: string; status: string; paymentStatus: string; total: number; paid: number; outstanding: number }[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reportLoading, setReportLoading] = useState(false)
  const loadRequestRef = useRef(0)
  const load = () => {
    const requestId = ++loadRequestRef.current
    setError(null)
    void Promise.all([getAdminSummary(), listAdminOrders('', 'all', 0, 6)])
      .then(([nextSummary, nextOrders]) => {
        if (requestId !== loadRequestRef.current) return
        setSummary(nextSummary)
        setOrders(nextOrders.items)
      })
      .catch((cause: unknown) => {
        if (requestId === loadRequestRef.current) setError(cause instanceof Error ? cause.message : 'The overview could not be loaded.')
      })
  }
  const loadRef = useRef(load)
  loadRef.current = load
  useEffect(load, [])
  useAutoRefresh(load)
  useEffect(() => {
    let active = true
    let refreshTimer: number | null = null
    const scheduleRefresh = () => {
      if (!active) return
      if (refreshTimer !== null) window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null
        loadRef.current()
      }, 250)
    }
    const channel = getAdminClient().channel('admin-overview-order-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'order_items' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'delivery_batches' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'driver_assignments' }, scheduleRefresh)
      .subscribe()
    return () => {
      active = false
      if (refreshTimer !== null) window.clearTimeout(refreshTimer)
      void getAdminClient().removeChannel(channel)
    }
  }, [])
  useEffect(() => {
    let cancelled = false
    async function loadFinance() {
      setReportLoading(true)
      setError(null)
      try {
        const client = getAdminClient()
        const fromDate = reportMode === 'monthly' ? new Date(`${month}-01T00:00:00`) : new Date(Number(year), 0, 1)
        const toDate = reportMode === 'monthly' ? new Date(fromDate.getFullYear(), fromDate.getMonth() + 1, 1) : new Date(Number(year) + 1, 0, 1)
        if (!Number.isFinite(fromDate.getTime()) || !Number.isFinite(toDate.getTime()) || fromDate.getFullYear() < 2000 || fromDate.getFullYear() > 2100) throw new Error('Choose a valid report period.')
        const from = fromDate.toISOString()
        const to = toDate.toISOString()
        const [regularResult, manualResult] = await Promise.all([
          fetchAllReportRows((pageFrom, pageTo) => client.from('orders').select('order_number, customer_name, total, order_status, payment_status, created_at').gte('created_at', from).lt('created_at', to).order('created_at', { ascending: true }).range(pageFrom, pageTo)),
          fetchAllReportRows((pageFrom, pageTo) => client.from('manual_orders').select('manual_order_number, customer_name, total, paid_amount, order_status, payment_status, created_at').gte('created_at', from).lt('created_at', to).order('created_at', { ascending: true }).range(pageFrom, pageTo)),
        ])
        const regularRows = regularResult.rows.map((row) => {
          const total = Number(row.total ?? 0)
          const cancelledOrder = row.order_status === 'cancelled'
          const paid = row.payment_status === 'paid' && !cancelledOrder ? total : 0
          return { date: row.created_at, number: row.order_number, customer: row.customer_name, source: 'Online', status: row.order_status, paymentStatus: row.payment_status, total: cancelledOrder ? 0 : total, paid, outstanding: cancelledOrder ? 0 : Math.max(0, total - paid), cancelled: cancelledOrder }
        })
        const manualOrderRows = manualResult.rows as unknown as { manual_order_number: string; customer_name: string; total: number | string | null; paid_amount: number | string | null; order_status: string; payment_status: string; created_at: string }[]
        const manualRows = manualOrderRows.map((row) => {
          const total = Number(row.total ?? 0)
          const cancelledOrder = row.order_status === 'cancelled'
          const paid = cancelledOrder ? 0 : Math.min(total, Math.max(0, Number(row.paid_amount ?? 0)))
          return { date: row.created_at, number: row.manual_order_number, customer: row.customer_name, source: 'Manual', status: row.order_status, paymentStatus: row.payment_status, total: cancelledOrder ? 0 : total, paid, outstanding: cancelledOrder ? 0 : Math.max(0, total - paid), cancelled: cancelledOrder }
        })
        const rows = [...regularRows, ...manualRows].sort((a, b) => a.date.localeCompare(b.date))
        if (!cancelled) setFinance({
          total: rows.reduce((sum, row) => sum + row.total, 0),
          collected: rows.reduce((sum, row) => sum + row.paid, 0),
          outstanding: rows.reduce((sum, row) => sum + row.outstanding, 0),
          orderCount: rows.filter((row) => !row.cancelled).length,
          cancelled: rows.filter((row) => row.cancelled).length,
          truncated: regularResult.truncated || manualResult.truncated,
          rows: rows.map(({ cancelled: _cancelled, ...row }) => row),
        })
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Financial report could not be loaded.')
      } finally {
        if (!cancelled) setReportLoading(false)
      }
    }
    void loadFinance()
    return () => { cancelled = true }
  }, [reportMode, month, year])

  function downloadReport() {
    if (!finance) return
    const headers = ['Date', 'Order Number', 'Customer', 'Source', 'Order Status', 'Payment Status', 'Order Total (PKR)', 'Paid (PKR)', 'Outstanding (PKR)']
    const csv = [headers, ...finance.rows.map((row) => [new Date(row.date).toLocaleDateString('en-CA'), row.number, row.customer, row.source, row.status, row.paymentStatus, row.total, row.paid, row.outstanding])]
      .map((line) => line.map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8;' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `jtbazar-financial-report-${reportMode === 'monthly' ? month : year}.csv`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  if (error && !summary) return <ErrorState message={error} retry={load} />
  if (!summary) return <Loading />
  return <section className="admin-content">
    <div className="admin-page-heading"><div><p className="admin-kicker">Dashboard</p><h2>Store overview &amp; finances</h2><p className="admin-copy">Real figures from online and manually recorded orders, with pending actions called out first.</p></div><button className="admin-button admin-button--outline" onClick={() => load()}><RefreshCw size={15} /> Refresh</button></div>
    <div className="admin-metrics"><Metric label="All products" value={summary.total_products} note={`${summary.published_products} published`} /><Metric label="Active categories" value={summary.active_categories} /><Metric label="Pending orders" value={summary.pending_orders} note={`${summary.open_orders} open orders`} /><Metric label="Paid revenue" value={formatMoney(summary.paid_delivered_value)} note="Delivered and paid online orders" /></div>
    <div className="admin-panel admin-finance-panel">
      <div className="admin-panel-heading"><div><p className="admin-kicker">Money & reporting</p><h3>Financial report</h3><p className="admin-copy">Includes online checkout orders and Manual Orders. Cancelled orders are excluded from totals.</p></div><BarChart3 size={22} /></div>
      <div className="admin-toolbar admin-finance-toolbar">
        <div className="admin-segmented"><button type="button" className={reportMode === 'monthly' ? 'is-active' : ''} onClick={() => setReportMode('monthly')}>Monthly</button><button type="button" className={reportMode === 'yearly' ? 'is-active' : ''} onClick={() => setReportMode('yearly')}>Yearly</button></div>
        {reportMode === 'monthly' ? <label className="admin-report-field">Select month<input type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></label> : <label className="admin-report-field">Select year<input type="number" min="2000" max="2100" value={year} onChange={(event) => setYear(event.target.value)} /></label>}
        <button className="admin-button" onClick={downloadReport} disabled={!finance || reportLoading}><Archive size={15} /> Export CSV</button>
      </div>
      {error && <div className="admin-state admin-state--error"><CircleAlert size={18} />{error}</div>}
      {reportLoading && <div className="admin-state"><RefreshCw className="spin" size={18} /> Calculating report…</div>}
      {finance?.truncated && <div className="admin-state admin-state--error" role="alert"><CircleAlert size={18} /> Report reached the 50,000-row safety limit. Totals and this CSV exclude older orders — narrow the date range for an exact report.</div>}
      {finance && !reportLoading && <><div className="admin-metrics admin-finance-metrics"><Metric label="Order value" value={formatMoney(finance.total)} note="Non-cancelled orders" /><Metric label="Money collected" value={formatMoney(finance.collected)} note="Paid amount received" /><Metric label="Outstanding balance" value={formatMoney(finance.outstanding)} note="Still to collect" /><Metric label="Orders counted" value={finance.orderCount} note={`${finance.cancelled} cancelled excluded`} /></div>
        <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Date</th><th>Order</th><th>Customer</th><th>Source</th><th>Status</th><th>Payment</th><th>Order total</th><th>Paid</th><th>Due</th></tr></thead><tbody>{finance.rows.length === 0 ? <tr><td colSpan={9}>No orders were found for this period.</td></tr> : finance.rows.map((row) => <tr key={row.source + row.number}><td>{formatDate(row.date)}</td><td><strong>{row.number}</strong></td><td>{row.customer}</td><td>{statusLabel(row.source)}</td><td><em className={statusClass(row.status)}>{statusLabel(row.status)}</em></td><td><em className={statusClass(row.paymentStatus)}>{statusLabel(row.paymentStatus)}</em></td><td>{formatMoney(row.total)}</td><td>{formatMoney(row.paid)}</td><td>{formatMoney(row.outstanding)}</td></tr>)}</tbody></table></div>
      </>}
    </div>
    <div className="admin-overview-activity-wrap"><div className="admin-panel"><div className="admin-panel-heading"><div><p className="admin-kicker">Latest activity</p><h3>Recent online orders</h3></div><Link to="/admin/orders">View all <ChevronRight size={14} /></Link></div>{orders.length === 0 ? <Empty title="No orders yet" detail="Real orders will appear here once buyers complete checkout." /> : <div className="admin-list">{orders.map((order) => <Link className="admin-list-row" to={`/admin/orders/${order.id}`} key={order.id}><span><strong>{order.order_number}</strong><small>{order.customer_name} · {formatDate(order.created_at)}</small></span><span><b>{formatMoney(order.total)}</b><em className={statusClass(order.order_status)}>{statusLabel(order.order_status)}</em></span></Link>)}</div>}</div></div>
  </section>
}


type RowAction = {
  label: string
  onClick: () => void
  icon?: ReactNode
  danger?: boolean
  disabled?: boolean
}

function RowActionMenu({ label, actions }: { label: string; actions: RowAction[] }) {
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<{ top: number; right: number } | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const place = () => {
      const anchor = triggerRef.current?.getBoundingClientRect()
      const panel = panelRef.current?.getBoundingClientRect()
      if (!anchor || !panel) return
      const top = anchor.bottom + panel.height + 10 <= window.innerHeight
        ? anchor.bottom + 6
        : Math.max(10, anchor.top - panel.height - 6)
      setPosition({ top, right: Math.max(10, window.innerWidth - anchor.right) })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    const outside = (event: PointerEvent) => {
      const target = event.target as Node
      if (!triggerRef.current?.contains(target) && !panelRef.current?.contains(target)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  const run = (action: RowAction) => { setOpen(false); action.onClick() }
  const menu = open && typeof document !== 'undefined' ? createPortal(
    <div ref={panelRef} className="admin-action-menu__panel admin-action-menu__portal" role="menu"
      style={{ position: 'fixed', top: position?.top ?? 10, right: position?.right ?? 10, zIndex: 10000, visibility: position ? 'visible' : 'hidden' }}>
      {actions.map((action) => <button key={action.label} type="button" role="menuitem"
        className={action.danger ? 'is-danger' : undefined} disabled={action.disabled}
        onClick={() => run(action)}>{action.icon}{action.label}</button>)}
    </div>, document.body
  ) : null

  return <>
    <button ref={triggerRef} type="button" className="admin-product-menu-trigger" aria-label={label}
      aria-haspopup="menu" aria-expanded={open} onClick={() => { setPosition(null); setOpen(value => !value) }}>
      <MoreHorizontal size={19}/>
    </button>
    {menu}
  </>
}

type ProductActionMenuProps = {
  item: AdminProduct
  onDetails: () => void
  onEdit: () => void
  onModerate: (next: AdminProduct['moderation_status']) => void
  onPublication: () => void
  onArchive: () => void
  onDelete: () => void
}

function ProductActionMenu({ item, onDetails, onEdit, onModerate, onPublication, onArchive, onDelete }: ProductActionMenuProps) {
  const actions: RowAction[] = [
    { label: 'View product details', icon: <Info size={14}/>, onClick: onDetails },
    { label: 'Edit product', icon: <Edit2 size={14}/>, onClick: onEdit },
  ]
  if (item.moderation_status === 'pending_review') {
    actions.push({ label: 'Approve', icon: <Check size={14}/>, onClick: () => onModerate('approved') })
    actions.push({ label: 'Reject', icon: <X size={14}/>, onClick: () => onModerate('rejected'), danger: true })
  }
  if (item.moderation_status === 'approved') actions.push({ label: 'Hide', icon: <EyeOff size={14}/>, onClick: () => onModerate('hidden') })
  if (item.moderation_status === 'hidden') actions.push({ label: 'Unhide', icon: <Eye size={14}/>, onClick: () => onModerate('approved') })
  if (item.publication_status !== 'archived') actions.push({
    label: item.publication_status === 'published' ? 'Unpublish' : 'Publish',
    icon: item.publication_status === 'published' ? <EyeOff size={14}/> : <Eye size={14}/>,
    onClick: onPublication,
  })
  actions.push({ label: 'Archive', icon: <Archive size={14}/>, onClick: onArchive })
  actions.push({ label: 'Delete permanently', icon: <Trash2 size={14}/>, onClick: onDelete, danger: true })
  return <RowActionMenu label={`More actions for ${item.name}`} actions={actions} />
}

function Products() {
  const { push } = useToast()
  const [helpOpen, setHelpOpen] = useState(false)
  const [items, setItems] = useState<AdminProduct[]>([]); const [search, setSearch] = useState(''); const [categoryId, setCategoryId] = useState(''); const [categories, setCategories] = useState<AdminCategory[]>([]); const [page, setPage] = useState(0); const [count, setCount] = useState(0); const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null); const [editing, setEditing] = useState<AdminProduct | null | undefined>(undefined); const [detailsId, setDetailsId] = useState<string | null>(null); const [moderationTarget, setModerationTarget] = useState<{ item: AdminProduct; next: AdminProduct['moderation_status'] } | null>(null); const [moderationSaving, setModerationSaving] = useState(false); const [publishOnUnhide, setPublishOnUnhide] = useState(false); const [publicationTarget, setPublicationTarget] = useState<{ item: AdminProduct; next: 'published' | 'draft' } | null>(null); const [archiveTarget, setArchiveTarget] = useState<AdminProduct | null>(null); const [deleteTarget, setDeleteTarget] = useState<AdminProduct | null>(null); const [actionSaving, setActionSaving] = useState(false); const [moderationReason, setModerationReason] = useState('')
  const load = (quiet = false) => { if (!quiet) setLoading(true); setError(null); void listAdminProductsPage(search, page, 12, null, null, true, categoryId || null).then((result) => { setItems(result.items); setCount(result.count) }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Products could not be loaded.')).finally(() => { if (!quiet) setLoading(false) }) }
  useEffect(() => { void listAdminCategories().then(setCategories).catch(() => setCategories([])) }, [])
  useEffect(load, [search, categoryId, page])
  useAutoRefresh(load)
  function requestPublication(item: AdminProduct) { setPublicationTarget({ item, next: item.publication_status === 'published' ? 'draft' : 'published' }) }
  async function confirmPublication() { if (!publicationTarget) return; setActionSaving(true); try { await updateProductStatus(publicationTarget.item.id, publicationTarget.next); push(publicationTarget.next === 'published' ? 'Product published to the storefront.' : 'Product moved to draft and removed from the storefront.'); setPublicationTarget(null); setItems((current) => current.map((row) => row.id === publicationTarget.item.id ? { ...row, publication_status: publicationTarget.next } : row)) } catch (cause) { push(cause instanceof Error ? cause.message : 'Publication update failed.', 'error') } finally { setActionSaving(false) } }
  async function confirmArchive() { if (!archiveTarget) return; setActionSaving(true); try { await updateProductStatus(archiveTarget.id, 'archived'); push('Product archived.'); setArchiveTarget(null); setItems((current) => current.filter((row) => row.id !== archiveTarget.id)) } catch (cause) { push(cause instanceof Error ? cause.message : 'Product update failed.', 'error') } finally { setActionSaving(false) } }
  async function moderate(item: AdminProduct, next: AdminProduct['moderation_status']) { setModerationTarget({ item, next }); setPublishOnUnhide(false); setModerationReason('') }
  async function confirmModeration() { if (!moderationTarget) return; setModerationSaving(true); try { await moderateProduct(moderationTarget.item.id, moderationTarget.next, moderationTarget.next === 'rejected' ? moderationReason.trim() : undefined); if (moderationTarget.next === 'approved' && moderationTarget.item.moderation_status === 'hidden' && publishOnUnhide && moderationTarget.item.publication_status !== 'published') { try { await updateProductStatus(moderationTarget.item.id, 'published') } catch (cause) { setModerationTarget(null); push(cause instanceof Error ? `Product unhidden, but storefront publication failed: ${cause.message}` : 'Product unhidden, but storefront publication failed.', 'error'); load(); return } } push(moderationTarget.next === 'hidden' ? 'Product hidden from customers. Its publication status is preserved.' : moderationTarget.next === 'approved' ? (moderationTarget.item.moderation_status === 'pending_review' ? 'Product approved and published to the storefront.' : publishOnUnhide ? 'Product unhidden and published to the storefront.' : moderationTarget.item.publication_status === 'published' ? 'Product unhidden and restored to the storefront.' : 'Product unhidden; its draft publication setting is preserved.') : `Product marked ${moderationTarget.next}.`, 'success'); setItems((current) => current.map((row) => row.id === moderationTarget.item.id ? { ...row, moderation_status: moderationTarget.next, publication_status: moderationTarget.next === 'approved' && publishOnUnhide ? 'published' : row.publication_status } : row)); setModerationTarget(null) } catch (cause) { push(cause instanceof Error ? cause.message : 'Moderation update failed.', 'error') } finally { setModerationSaving(false) } }
  return <section className="admin-content"><div className="admin-page-heading"><div><p className="admin-kicker">Product catalogue &amp; merchandising</p><h2>Products</h2><p className="admin-copy">Manage platform products, images, variants, moderation and storefront publication.</p></div><div className="admin-heading-actions"><button type="button" className="admin-button admin-button--outline admin-help-trigger" onClick={() => setHelpOpen(true)} aria-label="Product module guide" title="Product module guide"><Info size={16}/> Madad</button><button className="admin-button" onClick={() => setEditing(null)}><Plus size={16} /> New product</button></div></div><div className="admin-toolbar"><label className="admin-search"><Search size={16} /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(0) }} placeholder="Search name, SKU or slug" /></label><label className="admin-filter-select"><FolderTree size={16}/><select aria-label="Filter products by category" value={categoryId} onChange={(event) => { setCategoryId(event.target.value); setPage(0) }}><option value="">All categories</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.parent?.name ? `${category.parent.name} / ` : ''}{category.name} ? {categoryScope(category)}</option>)}</select></label><button className="admin-button admin-button--outline" onClick={() => load()}><RefreshCw size={15} /> Refresh</button></div>{editing !== undefined && <ProductEditor key={editing?.id ?? 'new-product'} product={editing ?? undefined} onSaved={() => { setEditing(undefined); load(true) }} onCancel={() => setEditing(undefined)} />}{error ? <ErrorState message={error} retry={load} /> : loading ? <Loading /> : items.length === 0 ? <Empty title="No platform products found" detail="Create a product when your catalog is ready. The storefront will remain empty until products are published." action={<button className="admin-button" onClick={() => setEditing(null)}><Plus size={15} /> Create product</button>} /> : <div className="admin-table-wrap admin-products-table-wrap"><table className="admin-table admin-products-table"><thead><tr><th scope="col">#</th><th>Product</th><th>Vendor</th><th>Category</th><th>Price</th><th>Stock</th><th>Storefront publication</th><th>Moderation visibility</th><th>Actions</th></tr></thead><tbody>{items.map((item, index) => <tr key={item.id}><td data-label="#"><span className="admin-product-serial">{page * 12 + index + 1}</span></td><td data-label="Product"><div className="admin-product-cell">{item.image_url ? <img src={item.image_url} alt="" /> : <span className="admin-thumb"><Package size={15} /></span>}<span><strong>{item.name}</strong><small>{item.sku ?? 'No SKU'} · {item.slug}</small></span></div></td><td data-label="Vendor">{item.seller_name ?? 'Platform / no vendor'}</td><td data-label="Category">{item.category?.name ?? 'Unassigned'}</td><td data-label="Price">{item.discount_percent > 0 ? <><strong>{formatMoney(item.price * (1 - item.discount_percent / 100))}</strong><small><s>{formatMoney(item.price)}</s> · {item.discount_percent}% off</small></> : formatMoney(item.price)}</td><td data-label="Stock">{item.track_inventory ? item.inventory : 'Not tracked'}</td><td data-label="Storefront publication"><em className={statusClass(item.publication_status)}>{statusLabel(item.publication_status)}</em></td><td data-label="Moderation visibility"><em className={statusClass(item.moderation_status)}>{item.moderation_status}</em></td><td data-label="Actions"><div className="admin-product-actions"><ProductActionMenu item={item}
              onDetails={() => setDetailsId(item.id)}
              onEdit={() => setEditing(item)}
              onModerate={(next) => void moderate(item, next)}
              onPublication={() => requestPublication(item)}
              onArchive={() => setArchiveTarget(item)}
              onDelete={() => setDeleteTarget(item)}
            /></div></td></tr>)}</tbody></table></div>}{!error && !loading && <ApiPagination page={page} pageSize={12} count={count} onPageChange={setPage} loading={loading} />}{detailsId && <AdminProductDetails id={detailsId} onClose={() => setDetailsId(null)} onEdit={(id) => { const product = items.find((item) => item.id === id); setDetailsId(null); if (product) setEditing(product) }} />}{moderationTarget && <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !moderationSaving) setModerationTarget(null) }}><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="product-moderation-title"><div className="admin-panel-heading"><div><p className="admin-kicker">Product moderation</p><h3 id="product-moderation-title">{moderationTarget.next === 'hidden' ? 'Hide this product?' : moderationTarget.next === 'rejected' ? 'Reject this product?' : moderationTarget.item.moderation_status === 'pending_review' ? 'Approve this product?' : 'Unhide this product?'}</h3></div><button type="button" className="admin-icon-button" aria-label="Close confirmation" disabled={moderationSaving} onClick={() => setModerationTarget(null)}><X size={18} /></button></div><p className="admin-copy">{moderationTarget.next === 'hidden' ? `“${moderationTarget.item.name}” will be hidden from customers. Its storefront publication setting will remain unchanged.` : moderationTarget.next === 'rejected' ? `“${moderationTarget.item.name}” will be rejected. Give the vendor clear correction notes.` : moderationTarget.item.moderation_status === 'pending_review' ? `“${moderationTarget.item.name}” will be approved and published to the storefront.` : `“${moderationTarget.item.name}” will be restored to approved moderation status.`}</p>{moderationTarget.next === 'rejected' && <label className="admin-form-span"><span>Rejection reason / required corrections *</span><textarea rows={4} value={moderationReason} onChange={(event) => setModerationReason(event.target.value)} minLength={3} required placeholder="Explain what the vendor must correct before resubmitting." /></label>}{moderationTarget.next === 'approved' && moderationTarget.item.moderation_status === 'hidden' && moderationTarget.item.publication_status !== 'published' && <label className="admin-check admin-unhide-publish-choice"><input type="checkbox" checked={publishOnUnhide} onChange={(event) => setPublishOnUnhide(event.target.checked)}/> Also publish this product to the storefront after unhiding</label>}<div className="admin-form-actions"><button type="button" className="admin-button admin-button--outline" disabled={moderationSaving} onClick={() => setModerationTarget(null)}>Cancel</button><button type="button" className="admin-button" disabled={moderationSaving || (moderationTarget.next === 'rejected' && moderationReason.trim().length < 3)} onClick={() => void confirmModeration()}>{moderationSaving ? 'Please wait…' : moderationTarget.next === 'hidden' ? 'Confirm hide' : moderationTarget.next === 'rejected' ? 'Confirm rejection' : moderationTarget.item.moderation_status === 'pending_review' ? 'Approve & publish' : 'Confirm unhide'}</button></div></section></div>}
    {publicationTarget && <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !actionSaving) setPublicationTarget(null) }}><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="product-publication-title"><div className="admin-panel-heading"><div><p className="admin-kicker">Storefront publication</p><h3 id="product-publication-title">{publicationTarget.next === 'published' ? 'Publish product?' : 'Move product to draft?'}</h3></div><button type="button" className="admin-icon-button" aria-label="Close publication confirmation" disabled={actionSaving} onClick={() => setPublicationTarget(null)}><X size={18}/></button></div><p className="admin-copy">“{publicationTarget.item.name}” will {publicationTarget.next === 'published' ? 'become visible on the storefront, provided its moderation status is approved.' : 'be removed from the storefront. This does not change moderation status.'}</p><div className="admin-form-actions"><button type="button" className="admin-button admin-button--outline" disabled={actionSaving} onClick={() => setPublicationTarget(null)}>Cancel</button><button type="button" className="admin-button" disabled={actionSaving} onClick={() => void confirmPublication()}>{actionSaving ? 'Please wait…' : publicationTarget.next === 'published' ? 'Confirm publish' : 'Confirm draft'}</button></div></section></div>}
    {archiveTarget && <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !actionSaving) setArchiveTarget(null) }}><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="product-archive-title"><div className="admin-panel-heading"><div><p className="admin-kicker">Catalog archive</p><h3 id="product-archive-title">Archive product?</h3></div><button type="button" className="admin-icon-button" aria-label="Close archive confirmation" disabled={actionSaving} onClick={() => setArchiveTarget(null)}><X size={18}/></button></div><p className="admin-copy">“{archiveTarget.name}” will be archived and removed from the storefront.</p><div className="admin-form-actions"><button type="button" className="admin-button admin-button--outline" disabled={actionSaving} onClick={() => setArchiveTarget(null)}>Cancel</button><button type="button" className="admin-button admin-button--danger" disabled={actionSaving} onClick={() => void confirmArchive()}>{actionSaving ? 'Please wait…' : 'Confirm archive'}</button></div></section></div>}
  {deleteTarget && <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !actionSaving) setDeleteTarget(null) }}><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="product-delete-title"><div className="admin-panel-heading"><div><p className="admin-kicker">Permanent deletion</p><h3 id="product-delete-title">Delete product permanently?</h3></div><button type="button" className="admin-icon-button" onClick={() => setDeleteTarget(null)} disabled={actionSaving}><X size={18}/></button></div><p className="admin-copy">This permanently removes “{deleteTarget.name}”, its images, variants and inventory. Existing order snapshots are retained.</p><div className="admin-form-actions"><button type="button" className="admin-button admin-button--outline" onClick={() => setDeleteTarget(null)} disabled={actionSaving}>Cancel</button><button type="button" className="admin-button admin-button--danger" disabled={actionSaving} onClick={async()=>{setActionSaving(true);try{await deleteAdminProductPermanently(deleteTarget.id);push('Product permanently deleted.','success');setDeleteTarget(null);load()}catch(cause){push(cause instanceof Error?cause.message:'Product could not be deleted.','error')}finally{setActionSaving(false)}}}>{actionSaving?'Deleting…':'Delete permanently'}</button></div></section></div>}
  {helpOpen && <div className="admin-modal-backdrop admin-help-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setHelpOpen(false) }}><section className="admin-modal admin-help-modal" role="dialog" aria-modal="true" aria-labelledby="product-help-title"><div className="admin-panel-heading"><div><p className="admin-kicker">Roman Urdu guide</p><h3 id="product-help-title">Products module kaise use karein?</h3></div><button type="button" className="admin-icon-button" aria-label="Guide band karein" onClick={() => setHelpOpen(false)}><X size={18}/></button></div><div className="admin-help-content"><p>Yahan JTBazar ke platform aur vendors ke products manage hote hain. Har change save karne se pehle product ki details aur status check karein.</p><h4>1. Naya product add karna</h4><ol><li><b>New product</b> par click karein.</li><li>Product ka naam, description, category, price, SKU aur slug bharain.</li><li>Product ki clear images upload karein. Agar variants hain to unki options, price aur stock bhi set karein.</li><li>Inventory track karni ho to stock quantity aur tracking option sahi set karein.</li><li>Save karein. Product tab tak storefront par nazar nahi aayega jab tak publication aur moderation status usay allow na karein.</li></ol><h4>2. Product dhoondhna</h4><p>Search box mein product name, SKU ya slug likhein. Category dropdown se kisi khaas category ke products filter karein. Neeche pagination se aglay ya pichlay 12 records dekhein.</p><h4>3. Product details aur edit</h4><p>Actions menu se <b>Details</b> par product ki mukammal maloomat dekhein. <b>Edit</b> se details, images, price, variants ya stock settings update karein. Save ke baad list refresh karke changes verify karein.</p><h4>4. Approval aur moderation</h4><ul><li><b>Approve:</b> review ke baad product ko approve karein.</li><li><b>Reject:</b> wajah aur vendor ko durust karne wali baat saaf likhein.</li><li><b>Hide / Unhide:</b> product ko customers se aarzi tor par chhupayein ya dobara dikhayein.</li></ul><h4>5. Storefront par dikhana</h4><p>Publication status <b>Published</b> hone par product storefront par aa sakta hai, lekin moderation approved hona bhi zaroori hai. Draft karne se product storefront se hat jata hai; moderation status alag rehta hai.</p><h4>6. Archive aur permanent delete</h4><p><b>Archive</b> product ko active storefront se hata kar archive karta hai. <b>Delete permanently</b> product, images, variants aur inventory ko hamesha ke liye remove karta hai. Is action se pehle product aur order history ko achhi tarah check karein.</p><h4>7. Stock aur common checks</h4><ul><li>Stock change karne se pehle physical / available quantity confirm karein.</li><li>Price, discount aur variant price dobara check karein.</li><li>Out-of-stock product ko available show na hone dein.</li><li>Reject karte waqt vague note na dein; exact correction likhein.</li><li>Product save/publish karne ke baad storefront par verify karein.</li></ul><p className="admin-help-note"><b>Yaad rahe:</b> Is guide ko follow karne se product khud-ba-khud publish nahi hota. Save, approval aur publication ke alag steps ho sakte hain.</p></div><div className="admin-form-actions"><button type="button" className="admin-button" onClick={() => setHelpOpen(false)}>Samajh gaya</button></div></section></div>}
  </section>
}


function VendorProducts({ sellerId }: { sellerId?: string }) {
  return sellerId ? <VendorProductsForSeller sellerId={sellerId} /> : <VendorProductsOverview />
}

function VendorProductsOverview() {
  const { push } = useToast()
  const [vendors, setVendors] = useState<import('../services/admin/adminService').AdminVendorDirectoryRow[]>([])
  const [sellerId, setSellerId] = useState('')
  const [items, setItems] = useState<AdminProduct[]>([])
  const [search, setSearch] = useState('')
  const [tab, setTab] = useState<'pending_review' | 'approved' | 'rejected' | 'deletion_requests'>('pending_review')
  const [page, setPage] = useState(0)
  const [count, setCount] = useState(0)
  const [pendingCount, setPendingCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [actionSaving, setActionSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [rejectTarget, setRejectTarget] = useState<AdminProduct | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [detailsId, setDetailsId] = useState<string | null>(null)
  const [editing, setEditing] = useState<AdminProduct | null | undefined>(undefined)
  const [deletionRequests, setDeletionRequests] = useState<AdminProductDeletionRequest[]>([])
  const [deletionReviewTarget, setDeletionReviewTarget] = useState<AdminProductDeletionRequest | null>(null)
  const [deletionReviewNote, setDeletionReviewNote] = useState('')

  useEffect(() => {
    void listAdminVendorDirectoryPage('', 0, 200).then((result) => setVendors(result.items)).catch(() => setVendors([]))
  }, [])
  const load = (quiet = false) => {
    if (!quiet) setLoading(true)
    setError(null)
    void Promise.all([
      listAdminProductDeletionRequests(),
      tab === 'deletion_requests' ? Promise.resolve({ items: [] as AdminProduct[], count: 0 }) : listAdminProductsPage(search, page, 12, sellerId || null, tab, false),
      tab === 'pending_review' || tab === 'deletion_requests' ? Promise.resolve(null) : listAdminProductsPage('', 0, 1, null, 'pending_review', false)
    ]).then(([requests, result, pending]) => {
      setDeletionRequests((current) => JSON.stringify(current) === JSON.stringify(requests) ? current : requests)
      setItems(result.items); setCount(result.count)
      if (pending) setPendingCount(pending.count)
      else if (tab === 'pending_review') setPendingCount(result.count)
    }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Vendor products could not be loaded.'))
      .finally(() => { if (!quiet) setLoading(false) })
  }
  useEffect(load, [search, page, tab, sellerId])
  useAutoRefresh(load)
  async function approve(item: AdminProduct) {
    setSaving(true)
    try { await moderateProduct(item.id, 'approved'); push('Vendor product approved.', 'success'); load(true) }
    catch (cause) { push(cause instanceof Error ? cause.message : 'Product could not be approved.', 'error') }
    finally { setSaving(false) }
  }
  async function reject() {
    if (!rejectTarget || rejectReason.trim().length < 3) return
    setSaving(true)
    try { await moderateProduct(rejectTarget.id, 'rejected', rejectReason.trim()); push('Vendor product rejected.', 'success'); setRejectTarget(null); setRejectReason(''); load(true) }
    catch (cause) { push(cause instanceof Error ? cause.message : 'Product could not be rejected.', 'error') }
    finally { setSaving(false) }
  }
  return <section className="admin-content">

    {deletionReviewTarget && <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event)=>{if(event.target===event.currentTarget&&!actionSaving)setDeletionReviewTarget(null)}}><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="vendor-delete-review-title"><div className="admin-panel-heading"><div><p className="admin-kicker">Vendor deletion request</p><h3 id="vendor-delete-review-title">{deletionReviewTarget.product_name}</h3></div><button className="admin-icon-button" onClick={()=>setDeletionReviewTarget(null)} disabled={actionSaving}><X size={18}/></button></div><p className="admin-copy">{deletionReviewTarget.shop_name}: {deletionReviewTarget.reason}</p><label className="admin-form-span"><span>Admin note {deletionReviewNote.length<3?'(required when declining)':''}</span><textarea rows={3} value={deletionReviewNote} onChange={(event)=>setDeletionReviewNote(event.target.value)} placeholder="Optional approval note, or required reason for declining."/></label><div className="admin-form-actions"><button className="admin-button admin-button--outline" onClick={()=>setDeletionReviewTarget(null)} disabled={actionSaving}>Cancel</button><button className="admin-button admin-button--outline" disabled={actionSaving||deletionReviewNote.trim().length<3} onClick={async()=>{setActionSaving(true);try{await reviewAdminProductDeletion(deletionReviewTarget.id,false,deletionReviewNote);push('Deletion request declined.','success');setDeletionReviewTarget(null);load()}catch(cause){push(cause instanceof Error?cause.message:'Request could not be declined.','error')}finally{setActionSaving(false)}}}>Decline</button><button className="admin-button admin-button--danger" disabled={actionSaving} onClick={async()=>{setActionSaving(true);try{await reviewAdminProductDeletion(deletionReviewTarget.id,true,deletionReviewNote);push('Product deletion approved and completed.','success');setDeletionReviewTarget(null);load()}catch(cause){push(cause instanceof Error?cause.message:'Product deletion failed.','error')}finally{setActionSaving(false)}}}>{actionSaving?'Processing…':'Approve deletion'}</button></div></section></div>}


    <div className="admin-page-heading"><div><p className="admin-kicker">Product catalogue &amp; merchandising</p><h2>Vendor Products</h2><p className="admin-copy">Review vendor product approval requests separately from platform products.</p></div><button className="admin-button admin-button--outline" onClick={() => load()}><RefreshCw size={15}/> Refresh</button></div>
    <div className="admin-panel">
      <div className="admin-toolbar admin-finance-toolbar">
        <div className="admin-segmented" role="tablist" aria-label="Vendor product status">
          {(['pending_review','approved','rejected','deletion_requests'] as const).map((key) => <button key={key} type="button" className={tab === key ? 'is-active' : ''} onClick={() => { setTab(key); setPage(0) }}>{key === 'pending_review' ? 'Pending Products' : key === 'approved' ? 'Approved Products' : key === 'rejected' ? 'Rejected Products' : 'Deletion Requests'}{key === 'pending_review' && pendingCount > 0 ? ` (${pendingCount})` : ''}{key === 'deletion_requests' && deletionRequests.filter((request) => request.status === 'pending').length > 0 ? ` (${deletionRequests.filter((request) => request.status === 'pending').length})` : ''}</button>)}
        </div>
        <select aria-label="Filter by vendor" value={sellerId} onChange={(event) => { setSellerId(event.target.value); setPage(0) }}><option value="">All vendors</option>{vendors.map((vendor) => <option key={vendor.seller_id} value={vendor.seller_id}>{vendor.shop_name}</option>)}</select>
        <label className="admin-search"><Search size={16}/><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(0) }} placeholder="Search product name, SKU or slug"/></label>
      </div>
      {editing !== undefined && <ProductEditor key={editing?.id ?? 'vendor-product-edit'} product={editing ?? undefined} onSaved={() => { setEditing(undefined); load(true) }} onCancel={() => setEditing(undefined)}/>}
      {error ? <ErrorState message={error} retry={load}/> : loading ? <Loading/> : tab === 'deletion_requests' ? (deletionRequests.length === 0 ? <Empty title="No vendor deletion requests" detail="Vendor deletion requests and their review history will appear here."/> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Product</th><th>Vendor</th><th>Reason</th><th>Status</th><th>Requested</th><th>Action</th></tr></thead><tbody>{deletionRequests.map((request) => <tr key={request.id}><td><strong>{request.product_name}</strong></td><td>{request.shop_name}</td><td>{request.reason}</td><td><em className={statusClass(request.status)}>{statusLabel(request.status)}</em>{request.admin_note && <small>{request.admin_note}</small>}</td><td>{formatDate(request.created_at)}</td><td><RowActionMenu label={`More actions for ${request.product_name}`} actions={[
                  ...(request.status === 'pending' ? [{ label: 'Review request', icon: <Eye size={14}/>, onClick: () => { setDeletionReviewTarget(request); setDeletionReviewNote('') } }] : []),
                  { label: 'Permanently delete request', icon: <Trash2 size={14}/>, danger: true, disabled: actionSaving, onClick: () => void (async () => { if (!window.confirm(`Permanently delete this deletion-request record for “${request.product_name}”? This removes only the request from this history list. It does not delete a product that is still active.`)) return; setActionSaving(true); try { await deleteAdminProductDeletionRequest(request.id); push('Deletion request permanently removed.','success'); load(true) } catch (cause) { push(cause instanceof Error ? cause.message : 'Deletion request could not be removed.','error') } finally { setActionSaving(false) } })() },
                ]} /></td></tr>)}</tbody></table></div>) : items.length === 0 ? <Empty title={tab === 'pending_review' ? 'No pending products' : tab === 'approved' ? 'No approved products' : 'No rejected products'} detail="There are no vendor products matching this status and filter."/> :
        <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>#</th><th>Product</th><th>Vendor</th><th>Category</th><th>Price</th><th>Stock</th><th>Publication</th><th>Action</th></tr></thead><tbody>{items.map((item, index) => <tr key={item.id}>
          <td>{page * 12 + index + 1}</td><td><div className="admin-product-cell">{item.image_url ? <img src={item.image_url} alt=""/> : <span className="admin-thumb"><Package size={15}/></span>}<span><strong>{item.name}</strong><small>{item.sku ?? 'No product code'} · {item.slug}</small></span></div></td>
          <td>{item.seller_name ?? 'Vendor'}</td><td>{item.category?.name ?? 'Unassigned'}</td><td>{formatMoney(item.price)}</td><td>{item.track_inventory ? item.inventory : 'Not tracked'}</td><td><em className={statusClass(item.publication_status)}>{statusLabel(item.publication_status)}</em></td>
          <td><RowActionMenu label={`More actions for ${item.name ?? 'product'}`} actions={[
            { label: 'View details', icon: <Eye size={14}/>, onClick: () => setDetailsId(item.id) },
            { label: 'Edit product', icon: <Edit2 size={14}/>, onClick: () => setEditing(item) },
            ...(tab === 'pending_review' ? [
              { label: 'Approve', icon: <Check size={14}/>, disabled: saving, onClick: () => void approve(item) },
              { label: 'Reject', icon: <X size={14}/>, danger: true, disabled: saving, onClick: () => { setRejectTarget(item); setRejectReason('') } },
            ] : []),
          ]} /></td>
        </tr>)}</tbody></table></div>}
      {!error && !loading && <ApiPagination page={page} pageSize={12} count={count} onPageChange={setPage} loading={loading}/>}
    </div>
    {detailsId && <AdminProductDetails id={detailsId} onClose={() => setDetailsId(null)} onEdit={(id) => { const item = items.find((row) => row.id === id); setDetailsId(null); if (item) setEditing(item) }}/>}
    {rejectTarget && <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setRejectTarget(null) }}><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="vendor-product-reject-title"><div className="admin-panel-heading"><div><p className="admin-kicker">Vendor product review</p><h3 id="vendor-product-reject-title">Reject {rejectTarget.name}?</h3></div><button type="button" className="admin-icon-button" disabled={saving} onClick={() => setRejectTarget(null)}><X size={18}/></button></div><label className="admin-form-span"><span>Reason / corrections required *</span><textarea rows={4} value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} placeholder="Tell the vendor what needs to be corrected."/></label><div className="admin-form-actions"><button className="admin-button admin-button--outline" disabled={saving} onClick={() => setRejectTarget(null)}>Cancel</button><button className="admin-button" disabled={saving || rejectReason.trim().length < 3} onClick={() => void reject()}>{saving ? 'Please wait…' : 'Confirm rejection'}</button></div></section></div>}
  </section>
}

function VendorProductsForSeller({ sellerId }: { sellerId: string }) {
  const navigate = useNavigate()
  const { push } = useToast()
  const [items, setItems] = useState<AdminProduct[]>([])
  const [search, setSearch] = useState('')
  const [statusTab, setStatusTab] = useState<'pending_review' | 'approved' | 'rejected'>('pending_review')
  const [page, setPage] = useState(0)
  const [count, setCount] = useState(0)
  const [vendorName, setVendorName] = useState('Vendor products')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<AdminProduct | null | undefined>(undefined)
  const [detailsId, setDetailsId] = useState<string | null>(null)
  const [rejectTarget, setRejectTarget] = useState<AdminProduct | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [saving, setSaving] = useState(false)
  const load = (quiet = false) => {
    if (!quiet) setLoading(true)
    setError(null)
    void listAdminProductsPage(search, page, 12, sellerId, statusTab).then((result) => {
      setItems(result.items); setCount(result.count)
      if (result.items[0]?.seller_name) setVendorName(result.items[0].seller_name)
    }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Vendor products could not be loaded.'))
      .finally(() => { if (!quiet) setLoading(false) })
  }
  useEffect(load, [search, page, statusTab, sellerId])
  useAutoRefresh(load)
  async function approve(item: AdminProduct) {
    setSaving(true)
    try { await moderateProduct(item.id, 'approved'); push('Vendor product approved.', 'success'); load(true) }
    catch (cause) { push(cause instanceof Error ? cause.message : 'Product could not be approved.', 'error') }
    finally { setSaving(false) }
  }
  async function reject() {
    if (!rejectTarget || rejectReason.trim().length < 3) return
    setSaving(true)
    try { await moderateProduct(rejectTarget.id, 'rejected', rejectReason.trim()); push('Vendor product rejected and reason saved.', 'success'); setRejectTarget(null); setRejectReason(''); load(true) }
    catch (cause) { push(cause instanceof Error ? cause.message : 'Product could not be rejected.', 'error') }
    finally { setSaving(false) }
  }
  return <section className="admin-content">
    <div className="admin-page-heading"><div><p className="admin-kicker">Product catalogue &amp; merchandising</p><h2>{vendorName}</h2><p className="admin-copy">Review this vendor’s products by moderation status.</p></div><button className="admin-button admin-button--outline" onClick={() => navigate('/admin/vendor-products')}><ArrowLeft size={15}/> All vendors</button></div>
    <div className="admin-panel">
      <div className="admin-toolbar admin-finance-toolbar"><div className="admin-segmented" role="tablist" aria-label="Vendor product status">
        {(['pending_review','approved','rejected'] as const).map((key) => <button key={key} type="button" className={statusTab === key ? 'is-active' : ''} onClick={() => { setStatusTab(key); setPage(0) }}>{key === 'pending_review' ? 'Pending Products' : key === 'approved' ? 'Approved Products' : 'Rejected Products'}</button>)}
      </div><label className="admin-search"><Search size={16}/><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(0) }} placeholder="Search product name, SKU or slug"/></label></div>
      {editing !== undefined && <ProductEditor key={editing?.id ?? 'vendor-product-edit'} product={editing ?? undefined} onSaved={() => { setEditing(undefined); load(true) }} onCancel={() => setEditing(undefined)}/>}
      {error ? <ErrorState message={error} retry={load}/> : loading ? <Loading/> : items.length === 0 ? <Empty title={statusTab === 'pending_review' ? 'No pending products' : statusTab === 'approved' ? 'No approved products' : 'No rejected products'} detail="There are no products for this vendor in this status."/> :
        <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Publication</th><th>Action</th></tr></thead><tbody>{items.map((item) => <tr key={item.id}>
          <td><div className="admin-product-cell">{item.image_url ? <img src={item.image_url} alt=""/> : <span className="admin-thumb"><Package size={15}/></span>}<span><strong>{item.name}</strong><small>{item.sku ?? 'No product code'} · {item.slug}</small></span></div></td>
          <td>{item.category?.name ?? 'Unassigned'}</td><td>{formatMoney(item.price)}</td><td>{item.track_inventory ? item.inventory : 'Not tracked'}</td><td><em className={statusClass(item.publication_status)}>{statusLabel(item.publication_status)}</em></td>
          <td><RowActionMenu label={`More actions for ${item.name ?? 'product'}`} actions={[
            { label: 'View details', icon: <Eye size={14}/>, onClick: () => setDetailsId(item.id) },
            { label: 'Edit product', icon: <Edit2 size={14}/>, onClick: () => setEditing(item) },
            ...(statusTab === 'pending_review' ? [
              { label: 'Approve', icon: <Check size={14}/>, disabled: saving, onClick: () => void approve(item) },
              { label: 'Reject', icon: <X size={14}/>, danger: true, disabled: saving, onClick: () => { setRejectTarget(item); setRejectReason('') } },
            ] : []),
          ]} /></td>
        </tr>)}</tbody></table></div>}
      {!error && !loading && <ApiPagination page={page} pageSize={12} count={count} onPageChange={setPage} loading={loading}/>}
    </div>
    {detailsId && <AdminProductDetails id={detailsId} onClose={() => setDetailsId(null)} onEdit={(id) => { const product = items.find((item) => item.id === id); setDetailsId(null); if (product) setEditing(product) }}/>}
    {rejectTarget && <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setRejectTarget(null) }}><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="vendor-product-reject-title"><div className="admin-panel-heading"><div><p className="admin-kicker">Vendor product review</p><h3 id="vendor-product-reject-title">Reject {rejectTarget.name}?</h3></div><button type="button" className="admin-icon-button" disabled={saving} onClick={() => setRejectTarget(null)}><X size={18}/></button></div><label className="admin-form-span"><span>Reason / corrections required *</span><textarea rows={4} value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} placeholder="Tell the vendor what needs to be corrected."/></label><div className="admin-form-actions"><button className="admin-button admin-button--outline" disabled={saving} onClick={() => setRejectTarget(null)}>Cancel</button><button className="admin-button" disabled={saving || rejectReason.trim().length < 3} onClick={() => void reject()}>{saving ? 'Please wait…' : 'Confirm rejection'}</button></div></section></div>}
  </section>
}

function AdminProductDetails({ id, onClose, onEdit }: { id: string; onClose: () => void; onEdit: (id: string) => void }) {
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof getAdminProductEditor>> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => { let active = true; setLoading(true); setError(null); void getAdminProductEditor(id).then((result) => { if (active) setDetail(result) }).catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Product details could not be loaded.') }).finally(() => { if (active) setLoading(false) }); return () => { active = false } }, [id, attempt])
  const product = detail?.product
  return <div className="admin-drawer-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><aside className="admin-drawer" role="dialog" aria-modal="true" aria-labelledby="admin-product-title"><div className="admin-panel-heading"><div><p className="admin-kicker">Catalog record</p><h3 id="admin-product-title">{product?.name ?? 'Product details'}</h3></div><button className="admin-icon-button" aria-label="Close product details" onClick={onClose}><X size={18} /></button></div>{loading ? <Loading /> : error ? <div className="admin-state admin-state--error" role="alert"><CircleAlert size={18} />{error}<button className="admin-button admin-button--outline" onClick={() => setAttempt((value) => value + 1)}>Retry</button></div> : !detail ? <Empty title="Product not found" detail="This product may have been removed or is no longer available to this admin account." /> : <><div className="admin-detail-gallery">{detail.images.filter((image) => image.display_url).map((image) => <img key={image.id} src={image.display_url ?? ''} alt={image.alt_text || product?.name || 'Product image'} />)}{detail.images.every((image) => !image.display_url) && <span className="admin-thumb"><Package size={24} /></span>}</div><div className="admin-drawer-section"><h4>Product information</h4><strong>{product?.name}</strong><span>{product?.description || product?.short_description || 'No description provided.'}</span><span>SKU: {product?.sku || '—'} · Slug: {product?.slug}</span><span>Category: {detail.category?.name || 'Unassigned'}</span><span>Price: {formatMoney(product?.price ?? 0)} {product?.currency}</span>{(product?.discount_percent ?? 0) > 0 && <span>Discount: {product?.discount_percent}% · Sale price {formatMoney((product?.price ?? 0) * (1 - (product?.discount_percent ?? 0) / 100))}</span>}<span>Stock: {product?.track_inventory ? detail.inventory.reduce((sum, row) => sum + Number(row.quantity), 0) : 'Inventory not tracked'}</span></div><div className="admin-drawer-section"><h4>Publication and moderation</h4><span>Publication: {product?.publication_status}</span><span>Moderation: {product?.moderation_status}</span><span>Stock verification: {product?.stock_verification_status}</span>{product?.moderation_reason && <span>Moderation reason: {product.moderation_reason}</span>}</div><div className="admin-drawer-section"><h4>Seller</h4>{detail.seller ? <><strong>{detail.seller.shop_name} · {detail.seller.status}</strong><a href={`/shops/${detail.seller.slug}`} target="_blank" rel="noreferrer">Open public shop</a></> : <span>No seller associated.</span>}</div><div className="admin-drawer-section"><h4>Food & groceries</h4>{product?.food_selling_unit ? <><span>Selling unit: {product.food_selling_unit}</span><span>Unit price: {formatMoney(product.food_unit_price ?? product.price)} / {product.food_selling_unit}</span><span>Customer quantity step: {product.food_quantity_increment ?? '—'}</span><span>Minimum purchase steps: {product.food_minimum_quantity ?? '—'}</span><span>Daily dish: {product.is_daily_item ? 'Yes' : 'No'}</span><span>Daily availability: {product.daily_status === 'available' ? 'Available today' : product.daily_status === 'coming_soon' ? 'Coming soon' : 'Not for today'}</span><span>Today’s available quantity: {product.daily_available_quantity ?? 0}</span></> : <span>Not a food product.</span>}</div><div className="admin-drawer-section"><h4>Admin financial information</h4><span>Supplier cost: {product?.supplier_cost == null ? '—' : formatMoney(product.supplier_cost)}</span><span>Fulfilment expense: {formatMoney(product?.fulfillment_expense ?? 0)}</span><span>Minimum profit: {formatMoney(product?.minimum_profit ?? 0)}</span></div><div className="admin-drawer-section"><h4>Variants and stock</h4>{detail.variants.length ? detail.variants.map((variant) => { const stock = detail.inventory.find((row) => row.variant_id === variant.id); return <div className="admin-list-row" key={variant.id}><span><strong>{variant.option_label}: {variant.option_value}</strong><small>{variant.sku || 'No SKU'} · {variant.is_active ? 'Active' : 'Inactive'}</small></span><span>{variant.price_override == null ? 'Base price' : formatMoney(variant.price_override)} · Stock {stock?.quantity ?? '—'}</span></div> }) : <span>No variants.</span>}</div><div className="admin-drawer-section"><span>Created: {formatDate(product?.created_at ?? '')}</span><span>Updated: {formatDate(product?.updated_at ?? '')}</span><button className="admin-button" onClick={() => onEdit(id)}><Edit2 size={15} /> Edit product</button></div></>}</aside></div>
}

function productSlugFromName(value: string) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

function productCodeFromName(value: string) {
  const slug = productSlugFromName(value)
  return slug ? `JTB-${slug.toUpperCase()}` : ''
}

function ProductEditor({ product, onSaved, onCancel }: { product?: AdminProduct; onSaved: () => void; onCancel: () => void }) {
  const { push } = useToast(); const formRef = useRef<HTMLFormElement>(null); const draftIdRef = useRef<string | null>(null); if (!draftIdRef.current) draftIdRef.current = product?.id ?? `new-${crypto.randomUUID()}`; const draftKey = `jtbazar:product-editor-draft:${draftIdRef.current}`; const [draftReady, setDraftReady] = useState(false); const [draftRestored, setDraftRestored] = useState(false); const [categories, setCategories] = useState<AdminCategory[]>([]); const [selectedCategoryId, setSelectedCategoryId] = useState(product?.category_id ?? ''); const [foodSellingUnit, setFoodSellingUnit] = useState(product?.food_selling_unit ?? 'kg'); const [foodQuantityIncrement, setFoodQuantityIncrement] = useState(String(product?.food_quantity_increment ?? 250)); const [foodMinimumQuantity, setFoodMinimumQuantity] = useState(String(product?.food_minimum_quantity ?? 1)); const [productPrice, setProductPrice] = useState(String(product?.food_unit_price ?? product?.price ?? '')); const [discountValue, setDiscountValue] = useState(String(product?.discount_percent ?? 0)); const [supplierCostValue, setSupplierCostValue] = useState(String(product?.supplier_cost ?? '')); const [fulfillmentValue, setFulfillmentValue] = useState(String(product?.fulfillment_expense ?? 0)); const [minimumProfitValue, setMinimumProfitValue] = useState(String(product?.minimum_profit ?? 0)); const [foodDailyItem, setFoodDailyItem] = useState(product?.is_daily_item ?? false); const [foodDailyStatus, setFoodDailyStatus] = useState(product?.daily_status ?? 'not_today'); const [foodDailyQuantity, setFoodDailyQuantity] = useState(String(product?.daily_available_quantity ?? 0)); const [detail, setDetail] = useState<Awaited<ReturnType<typeof getAdminProductEditor>> | null>(null); const [detailError, setDetailError] = useState<string | null>(null); const [saving, setSaving] = useState(false); const [images, setImages] = useState<File[]>([]); const [variantRows, setVariantRows] = useState<AdminVariant[]>([]); const [variantImageFiles, setVariantImageFiles] = useState<Record<string, File>>({}); const [variantImagePreviews, setVariantImagePreviews] = useState<Record<string, string>>({}); const [stockQuantity, setStockQuantity] = useState('0'); const [variantStock, setVariantStock] = useState<Record<string, string>>({}); const [variantDeleteTarget, setVariantDeleteTarget] = useState<AdminVariant | null>(null); const [variantDeleteSaving, setVariantDeleteSaving] = useState(false); const [removingImageId, setRemovingImageId] = useState<string | null>(null); const [slugValue, setSlugValue] = useState(product?.slug ?? ''); const [skuValue, setSkuValue] = useState(product?.sku ?? ''); const [slugManuallyEdited, setSlugManuallyEdited] = useState(Boolean(product?.slug)); const [skuManuallyEdited, setSkuManuallyEdited] = useState(Boolean(product?.sku))
  useEffect(() => { if (product && !detail) return; try { const raw = window.localStorage.getItem(draftKey); if (raw) { setDraftRestored(true); const draft = JSON.parse(raw) as { fields?: Record<string, string | boolean>; variants?: AdminVariant[]; variantStock?: Record<string, string>; stockQuantity?: string; foodDailyItem?: boolean; foodDailyStatus?: string; foodDailyQuantity?: string; foodSellingUnit?: string; foodQuantityIncrement?: string; foodMinimumQuantity?: string }; const form = formRef.current; if (form && draft.fields) { for (const [name, value] of Object.entries(draft.fields)) { const field = form.elements.namedItem(name); if (field instanceof HTMLInputElement && field.type === 'checkbox') field.checked = Boolean(value); else if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement) field.value = String(value ?? '') } } const fields = draft.fields ?? {}; if (typeof fields.price === 'string') setProductPrice(fields.price); if (typeof fields.discount_percent === 'string') setDiscountValue(fields.discount_percent); if (typeof fields.supplier_cost === 'string') setSupplierCostValue(fields.supplier_cost); if (typeof fields.fulfillment_expense === 'string') setFulfillmentValue(fields.fulfillment_expense); if (typeof fields.minimum_profit === 'string') setMinimumProfitValue(fields.minimum_profit); if (typeof fields.category_id === 'string') setSelectedCategoryId(fields.category_id); if (typeof fields.slug === 'string') { setSlugValue(fields.slug); setSlugManuallyEdited(true) } if (typeof fields.sku === 'string') { setSkuValue(fields.sku); setSkuManuallyEdited(true) } if (typeof draft.stockQuantity === 'string') setStockQuantity(draft.stockQuantity); if (!detail && draft.variants) setVariantRows(draft.variants); if (!detail && draft.variantStock) setVariantStock(draft.variantStock); if (draft.foodSellingUnit) setFoodSellingUnit(draft.foodSellingUnit); if (draft.foodQuantityIncrement) setFoodQuantityIncrement(draft.foodQuantityIncrement); if (draft.foodMinimumQuantity) setFoodMinimumQuantity(draft.foodMinimumQuantity); if (typeof draft.foodDailyItem === 'boolean') setFoodDailyItem(draft.foodDailyItem); if (draft.foodDailyStatus) setFoodDailyStatus(draft.foodDailyStatus as typeof foodDailyStatus); if (draft.foodDailyQuantity) setFoodDailyQuantity(draft.foodDailyQuantity) } } catch { /* Ignore an unreadable local draft; never block product entry. */ } setDraftReady(true) }, [draftKey, product, detail]);
  useEffect(() => { const previews = Object.fromEntries(Object.entries(variantImageFiles).map(([id, file]) => [id, URL.createObjectURL(file)])); setVariantImagePreviews(previews); return () => Object.values(previews).forEach((url) => URL.revokeObjectURL(url)) }, [variantImageFiles]);
  useEffect(() => { void listAdminCategories().then(setCategories).catch(() => undefined); if (product) void getAdminProductEditor(product.id).then((next) => { if (!next) throw new Error('Product not found.'); setDetail(next); setSelectedCategoryId(next.product.category_id ?? ''); setFoodSellingUnit(next.product.food_selling_unit ?? 'kg'); setFoodQuantityIncrement(String(next.product.food_quantity_increment ?? 250)); setFoodMinimumQuantity(String(next.product.food_minimum_quantity ?? 1)); setProductPrice(String(next.product.food_unit_price ?? next.product.price)); setFoodDailyItem(next.product.is_daily_item ?? false); setFoodDailyStatus(next.product.daily_status ?? 'not_today'); setFoodDailyQuantity(String(next.product.daily_available_quantity ?? 0)); setVariantRows(next.variants); setStockQuantity(next.product.track_inventory ? String(next.inventory.find((row) => !row.variant_id)?.quantity ?? 0) : ''); setVariantStock(Object.fromEntries(next.variants.map((row) => [row.id, String(next.inventory.find((entry) => entry.variant_id === row.id)?.quantity ?? 0)]))) }).catch((cause: unknown) => setDetailError(cause instanceof Error ? cause.message : 'Product details could not be loaded.')) }, [product, push])
  function discardDraftAndCancel() { try { window.localStorage.removeItem(draftKey) } catch { /* storage is optional */ } onCancel() }
  function saveLocalDraft() { if (!draftReady || !formRef.current) return; const fields: Record<string, string | boolean> = {}; for (const element of Array.from(formRef.current.elements)) { if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) || !element.name || element.type === 'file') continue; fields[element.name] = element instanceof HTMLInputElement && element.type === 'checkbox' ? element.checked : element.value } try { window.localStorage.setItem(draftKey, JSON.stringify({ fields, variants: variantRows, variantStock, stockQuantity, foodDailyItem, foodDailyStatus, foodDailyQuantity, foodSellingUnit, foodQuantityIncrement, foodMinimumQuantity, savedAt: new Date().toISOString() })) } catch { /* Storage may be unavailable or full; continue editing normally. */ } }
  if (product && !detail) return <div className="admin-panel">{detailError ? <div className="admin-state admin-state--error" role="alert">{detailError}</div> : <Loading />}</div>
  const current = detail?.product ?? product
  const selectedCategory = categories.find((category) => category.id === selectedCategoryId)
  const isFoodCategory = (() => { let currentCategory = selectedCategory; while (currentCategory) { if (currentCategory.is_food_category) return true; currentCategory = currentCategory.parent_id ? categories.find((category) => category.id === currentCategory?.parent_id) : undefined } return Boolean(current?.food_selling_unit || current?.is_daily_item) })(); const isOptionalFoodStock = ['fast-food', 'homemade-food'].includes(selectedCategory?.slug ?? '')
  const variantPrices = variantRows.map((row) => Number(row.price_override)).filter((value) => Number.isFinite(value) && value > 0)
  const enteredBasePrice = variantRows.length ? (variantPrices.length === variantRows.length ? Math.min(...variantPrices) : Number.NaN) : Number(productPrice)
  const liveBasePrice = (() => { const entered = enteredBasePrice; if (!Number.isFinite(entered)) return 0; const foodUnit = isFoodCategory || Boolean(current?.food_selling_unit) ? foodSellingUnit : null; const divisor = foodUnit === 'kg' || foodUnit === 'l' ? 1000 : 1; return foodUnit ? entered * Number(foodQuantityIncrement || 0) / divisor : entered })(); const liveDiscount = Math.min(100, Math.max(0, Number(discountValue) || 0)); const liveCustomerPrice = liveBasePrice * (1 - liveDiscount / 100); const liveCost = (Number(supplierCostValue) || 0) + (Number(fulfillmentValue) || 0); const liveProfit = liveCustomerPrice - liveCost; const liveMargin = liveCustomerPrice > 0 ? liveProfit / liveCustomerPrice * 100 : 0;
  const foodUnitOptions = [{ value: 'kg', label: 'Kilogram (kg)' }, { value: 'g', label: 'Gram (g)' }, { value: 'l', label: 'Litre (L)' }, { value: 'ml', label: 'Millilitre (ml)' }, { value: 'piece', label: 'Piece' }, { value: 'dozen', label: 'Dozen' }, { value: 'pack', label: 'Pack' }]
  async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const currentImageCount = detail?.images.filter((image) => Boolean(image.display_url)).length ?? 0; if (currentImageCount + images.length < 1) { push('Upload at least one product image before saving.', 'error'); return } const data = new FormData(event.currentTarget); const name = String(data.get('name') ?? '').trim(); const slug = String(data.get('slug') ?? '').trim(); const enteredPrice = variantRows.length ? enteredBasePrice : Number(data.get('price')); const foodUnit = isFoodCategory || Boolean(current?.food_selling_unit) ? foodSellingUnit : null; const foodIncrement = Number(foodQuantityIncrement); const foodMinimum = Number(foodMinimumQuantity); const foodDivisor = foodUnit === 'kg' || foodUnit === 'l' ? 1000 : 1; const price = foodUnit ? Number((enteredPrice * foodIncrement / foodDivisor).toFixed(2)) : enteredPrice; const discountPercent = Number(data.get('discount_percent') ?? 0); const supplierCost = data.get('supplier_cost') === '' ? null : Number(data.get('supplier_cost')); const fulfillmentExpense = Number(data.get('fulfillment_expense') ?? 0); const minimumProfit = Number(data.get('minimum_profit') ?? 0); const desiredPublicationStatus = String(data.get('publication_status') ?? 'draft') as Database['public']['Tables']['products']['Row']['publication_status']; const savePublicationStatus = desiredPublicationStatus === 'published' && (!current || current.publication_status !== 'published') ? 'draft' : desiredPublicationStatus; if (!name || !slug || !Number.isFinite(enteredPrice) || enteredPrice <= 0 || variantRows.some((row) => !Number.isFinite(Number(row.price_override)) || Number(row.price_override) <= 0) || !Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100 || (supplierCost !== null && (!Number.isFinite(supplierCost) || supplierCost < 0)) || !Number.isFinite(fulfillmentExpense) || fulfillmentExpense < 0 || !Number.isFinite(minimumProfit) || minimumProfit < 0 || enteredPrice < (supplierCost ?? 0) + fulfillmentExpense + minimumProfit || (isFoodCategory && (!Number.isInteger(foodIncrement) || foodIncrement < 1 || !Number.isInteger(foodMinimum) || foodMinimum < 1))) { push('Enter a valid name, slug, price, and a discount between 0 and 100%.', 'error'); return } const trackInventory = isOptionalFoodStock ? (stockQuantity.trim() !== '' || (variantRows.length > 0 && variantRows.some((row) => (variantStock[row.id] ?? '').trim() !== ''))) : data.get('track_inventory') === 'on'; const stockValues = variantRows.length ? variantRows.map((row) => Number(variantStock[row.id] ?? '0')) : [Number(stockQuantity)]; if (trackInventory && stockValues.some((value) => !Number.isInteger(value) || value < 0)) { push('Every product and variant stock value must be a whole number of zero or more.', 'error'); return } let specifications: unknown = []; let dimensions: unknown = {}; try { specifications = JSON.parse(String(data.get('specifications') || '[]')); dimensions = JSON.parse(String(data.get('dimensions') || '{}')) } catch { push('Specifications and dimensions must be valid JSON.', 'error'); return } if (!Array.isArray(specifications)) { push('Specifications must be a JSON array, for example: [{"name":"Brand","value":"Example"}]. Use [] if there are no specifications.', 'error'); return } setSaving(true); try { const saved = await saveProduct({ name, slug, price, discount_percent: discountPercent, food_unit_price: foodUnit ? enteredPrice : null, food_selling_unit: foodUnit, food_quantity_increment: foodUnit ? foodIncrement : null, food_minimum_quantity: foodUnit ? foodMinimum : null, is_daily_item: Boolean(foodUnit && foodDailyItem), daily_available_quantity: foodUnit && foodDailyItem && foodDailyStatus === 'available' ? Number(foodDailyQuantity || 0) : 0, daily_minimum_quantity: foodUnit && foodDailyItem ? foodMinimum : 1, daily_status: foodUnit && foodDailyItem ? foodDailyStatus : 'available', currency: 'PKR', vendor_base_price: price, supplier_cost: supplierCost, fulfillment_expense: fulfillmentExpense, minimum_profit: minimumProfit, short_description: String(data.get('short_description') ?? ''), description: String(data.get('description') ?? ''), publication_status: savePublicationStatus, is_featured: data.get('is_featured') === 'on', track_inventory: trackInventory, category_id: String(data.get('category_id') || '') || null, specifications: specifications as Database['public']['Tables']['products']['Insert']['specifications'], dimensions: dimensions as Database['public']['Tables']['products']['Insert']['dimensions'], sku: String(data.get('sku') ?? '') || null, weight_grams: data.get('weight_grams') ? Number(data.get('weight_grams')) : null, seo_title: String(data.get('seo_title') ?? '') || null, seo_description: String(data.get('seo_description') ?? '') || null }, current?.id); if (!saved) throw new Error('The product was not returned after saving.'); for (const image of images) await uploadAdditionalProductImage(saved.id, image, saved.publication_status !== 'published'); for (const row of variantRows) { const uploadedVariantImage = variantImageFiles[row.id] ? await uploadPublicMedia(variantImageFiles[row.id], `variant-images/${saved.id}`) : null; const savedVariant = await saveProductVariant({ product_id: saved.id, option_label: row.option_label, option_value: row.option_value, sku: row.sku, price_override: row.price_override, attributes: row.attributes, image_url: uploadedVariantImage ?? row.image_url ?? null, is_active: row.is_active, sort_order: row.sort_order }, row.id.startsWith('new-') ? undefined : row.id, row.updated_at); if (!savedVariant) throw new Error(`Variant ${row.option_label}: ${row.option_value} could not be saved.`); if (data.get('track_inventory') === 'on') await saveAdminProductInventory(saved.id, savedVariant.id, Number(variantStock[row.id] ?? '0')) } const isDailyDish = Boolean(foodUnit && foodDailyItem); if (variantRows.length === 0 && (data.get('track_inventory') === 'on' || isDailyDish)) await saveAdminProductInventory(saved.id, null, isDailyDish ? (foodDailyStatus === 'available' ? Number(foodDailyQuantity || 0) : 0) : Number(stockQuantity)); if (desiredPublicationStatus === 'published' && saved.publication_status !== 'published') await updateProductStatus(saved.id, 'published'); window.localStorage.removeItem(draftKey); push(current ? 'Product changes saved.' : 'Draft product created.'); onSaved() } catch (cause) { push(cause instanceof Error ? cause.message : 'Product could not be saved.', 'error') } finally { setSaving(false) } }
  async function removeCurrentImage(image: NonNullable<typeof detail>['images'][number]) {
    if (!current?.id || removingImageId) return
    if (!window.confirm('Remove this image from the product? This cannot be undone.')) return
    setRemovingImageId(image.id)
    try {
      await deleteAdminProductImage(image.id, current.id)
      setDetail((previous) => previous ? { ...previous, images: previous.images.filter((item) => item.id !== image.id) } : previous)
      push('Product image removed.', 'success')
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Product image could not be removed.', 'error')
    } finally {
      setRemovingImageId(null)
    }
  }
  function addVariant() { const id = `new-${crypto.randomUUID()}`; setVariantStock((stock) => ({ ...stock, [id]: '0' })); setVariantRows((rows) => [...rows, { id, product_id: current?.id ?? '', option_label: 'Option', option_value: '', sku: null, price_override: null, attributes: {}, image_url: null, is_active: true, sort_order: rows.length, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }]) }
  function updateVariant(id: string, patch: Partial<AdminVariant>) { setVariantRows((rows) => rows.map((row) => row.id === id ? { ...row, ...patch } : row)) }
  async function removeVariant(row: AdminVariant) { if (row.id.startsWith('new-')) { setVariantRows((rows) => rows.filter((item) => item.id !== row.id)); return } setVariantDeleteTarget(row) }
  return <><form ref={formRef} className="admin-form admin-panel" onInput={saveLocalDraft} onChange={saveLocalDraft} onSubmit={(event) => void submit(event)}><div className="admin-panel-heading"><div><p className="admin-kicker">{current ? 'Edit catalog record' : 'Create safely'}</p><h3>{current ? current.name : 'New product draft'}</h3></div><button type="button" className="admin-icon-button" onClick={discardDraftAndCancel} title="Close and discard unsaved changes"><X size={18} /></button></div>{draftRestored && <div className="admin-state admin-state--notice" role="status"><Info size={16} /> Unsaved changes from your last visit were restored. They are only stored in this browser; saving publishes them, closing discards them.</div>}<div className="admin-form-grid"><label>Product name<input name="name" defaultValue={current?.name ?? ''} required onChange={(event) => { const nextName = event.target.value; if (!slugManuallyEdited) setSlugValue(productSlugFromName(nextName)); if (!skuManuallyEdited) setSkuValue(productCodeFromName(nextName)) }} /></label><label>Product URL<input name="slug" value={slugValue} onChange={(event) => { setSlugManuallyEdited(true); setSlugValue(productSlugFromName(event.target.value)) }} placeholder="product-name" required /><small>Created automatically from the product name. You can edit it if needed.</small></label>{variantRows.length === 0 ? <label>{isFoodCategory ? `Base price per ${foodSellingUnit} (PKR)` : 'Base price (PKR)'}<input name="price" type="number" min="0.01" step="0.01" value={productPrice} onChange={(event) => setProductPrice(event.target.value)} required /></label> : <div><small>Variant price range</small><strong>{variantPrices.length === variantRows.length ? (Math.min(...variantPrices) === Math.max(...variantPrices) ? formatMoney(Math.min(...variantPrices)) : `${formatMoney(Math.min(...variantPrices))} – ${formatMoney(Math.max(...variantPrices))}`) : 'Enter a price for every variant'}</strong></div>}<label>Discount (%)<input name="discount_percent" type="number" min="0" max="100" step="0.01" value={discountValue} onChange={(event) => setDiscountValue(event.target.value)} /><small>Enter 0 for no discount, or 1–100.</small></label><label>Product code<input name="sku" value={skuValue} onChange={(event) => { setSkuManuallyEdited(true); setSkuValue(event.target.value) }} placeholder="JTB-PRODUCT-NAME" /><small>JTBazar creates this code automatically. You do not need to enter one yourself.</small></label><label>Category<select name="category_id" value={selectedCategoryId} onChange={(event) => { const nextId = event.target.value; let nextCategory = categories.find((category) => category.id === nextId); let nextIsFood = false; while (nextCategory) { if (nextCategory.is_food_category) { nextIsFood = true; break } nextCategory = nextCategory.parent_id ? categories.find((category) => category.id === nextCategory?.parent_id) : undefined } setSelectedCategoryId(nextId); const nextSlug = categories.find((category) => category.id === nextId)?.slug; if (['fast-food', 'homemade-food'].includes(nextSlug ?? '')) setStockQuantity(''); else if (['fast-food', 'homemade-food'].includes(selectedCategory?.slug ?? '') && !current?.track_inventory) setStockQuantity('0'); if (!nextIsFood && current?.food_selling_unit) setProductPrice(String(current.price)); else if (nextIsFood && current?.food_unit_price != null) setProductPrice(String(current.food_unit_price)) }}><option value="">Unassigned</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.parent?.name ? `${category.parent.name} / ` : ''}{category.name} ? {categoryScope(category)}{category.is_food_category ? ' · Food' : ''}</option>)}</select></label>{isFoodCategory && <section className="admin-form-span admin-panel"><div className="admin-panel-heading"><div><p className="admin-kicker">Food & groceries</p><h4>Food selling unit</h4></div></div><label>Selling unit<select value={foodSellingUnit} onChange={(event) => { const next = event.target.value; setFoodSellingUnit(next); setFoodQuantityIncrement(next === 'kg' || next === 'l' ? '250' : next === 'g' || next === 'ml' ? '100' : '1') }}>{foodUnitOptions.map((unit) => <option key={unit.value} value={unit.value}>{unit.label}</option>)}</select></label><label>Customer quantity step<input type="number" min="1" step="1" value={foodQuantityIncrement} onChange={(event) => setFoodQuantityIncrement(event.target.value)} /><small>For kg/litre the step is grams/ml; for dozen, piece and pack it is units.</small></label><label>Minimum purchase steps<input type="number" min="1" step="1" value={foodMinimumQuantity} onChange={(event) => setFoodMinimumQuantity(event.target.value)} /></label><label className="admin-check"><input name="is_daily_item" type="checkbox" checked={foodDailyItem} onChange={(event) => setFoodDailyItem(event.target.checked)} /> Manage as a daily dish / daily food item</label>{(foodDailyItem || isFoodCategory) && <><label>Daily availability status<select name="daily_status" value={foodDailyStatus} onChange={(event) => setFoodDailyStatus(event.target.value as typeof foodDailyStatus)}><option value="available">Available today</option><option value="not_today">Not for today</option><option value="coming_soon">Coming soon</option></select></label><label>Today’s available quantity<input name="daily_available_quantity" type="number" min="0" step="1" value={foodDailyQuantity} onChange={(event) => setFoodDailyQuantity(event.target.value)} /></label></>}</section>}<label>Publication<select name="publication_status" defaultValue={current?.publication_status ?? 'draft'}><option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option></select></label><label className="admin-form-span"><span>Short description</span><input name="short_description" defaultValue={current?.short_description ?? ''} /></label><label className="admin-form-span"><span>Description</span><textarea name="description" rows={5} defaultValue={current?.description ?? ''} /></label><label>Weight (grams)<input name="weight_grams" type="number" min="0" defaultValue={current?.weight_grams ?? ''} /></label><label>Supplier cost (private)<input name="supplier_cost" type="number" min="0" step="0.01" value={supplierCostValue} onChange={(event) => setSupplierCostValue(event.target.value)} /></label><label>Fulfilment expense<input name="fulfillment_expense" type="number" min="0" step="0.01" value={fulfillmentValue} onChange={(event) => setFulfillmentValue(event.target.value)} /></label><label>Minimum profit<input name="minimum_profit" type="number" min="0" step="0.01" value={minimumProfitValue} onChange={(event) => setMinimumProfitValue(event.target.value)} /></label><label className="admin-form-span"><span>Specifications JSON (must be an array)</span><textarea name="specifications" rows={3} defaultValue={JSON.stringify(current?.specifications ?? [], null, 2)} /></label><label className="admin-form-span"><span>Dimensions JSON</span><textarea name="dimensions" rows={3} defaultValue={JSON.stringify(current?.dimensions ?? {}, null, 2)} /></label><label>SEO title<input name="seo_title" defaultValue={current?.seo_title ?? ''} /></label><label>SEO description<input name="seo_description" defaultValue={current?.seo_description ?? ''} /></label>{detail?.images.length ? <div className="admin-form-span"><span>Current images</span><div className="admin-product-image-previews">{detail.images.map((image) => image.display_url ? <div className="admin-product-image-preview" key={image.id}><img src={image.display_url} alt={image.alt_text || current?.name || 'Product image'} /><button type="button" className="admin-icon-button admin-product-image-remove" aria-label="Remove product image" title="Remove image" disabled={removingImageId !== null} onClick={() => void removeCurrentImage(image)}><X size={14} /></button>{image.is_primary && <small>Primary</small>}</div> : null)}</div></div> : null}<label className="admin-form-span"><span>Product images * (up to 8 total; JPG, PNG, WebP or AVIF, max 10 MB each)</span><input type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => { const selected = Array.from(event.target.files ?? []); const existingCount = detail?.images.length ?? 0; const remaining = Math.max(0, 8 - existingCount - images.length); const valid = selected.filter((file) => file.size <= 10 * 1024 * 1024 && ['image/jpeg','image/png','image/webp','image/avif'].includes(file.type)); if (valid.length !== selected.length) push('Only JPG, PNG, WebP or AVIF images up to 10 MB each are allowed.', 'error'); if (selected.length > remaining) push('You can add up to 8 product images in total.', 'error'); setImages((current) => [...current, ...valid.slice(0, remaining)]); event.target.value = '' }} />{images.length > 0 && <div className="admin-product-image-previews">{images.map((file, index) => <div key={`${file.name}-${index}`}><span>{file.name}</span><button type="button" className="admin-icon-button" aria-label={`Remove ${file.name}`} onClick={() => setImages((current) => current.filter((_, fileIndex) => fileIndex !== index))}><X size={14} /></button></div>)}</div>}{images.length > 0 && <small>{images.length} new image{images.length === 1 ? '' : 's'} selected.</small>}<small>Required: keep or upload at least one product image before saving.</small></label><label className="admin-check"><input name="is_featured" type="checkbox" defaultChecked={current?.is_featured ?? false} /> Featured</label>{!isOptionalFoodStock && <label className="admin-check"><input name="track_inventory" type="checkbox" defaultChecked={current?.track_inventory ?? true} /> Track inventory <small>When enabled, stock is checked at checkout.</small></label>}{variantRows.length === 0 && <label>{isOptionalFoodStock ? 'Available stock (optional)' : 'Available stock'}<input name="initial_stock" type="number" min="0" step="1" value={stockQuantity} onChange={(event) => setStockQuantity(event.target.value)} placeholder={isOptionalFoodStock ? 'Leave blank to keep In Stock without quantity' : '0'} /><small>{isOptionalFoodStock ? 'Blank = always shown In Stock; enter a quantity only when you want the customer to see stock count and checkout stock limits.' : 'Base product quantity.'}</small></label>}</div><div className="admin-variants"><div className="admin-panel-heading"><div><p className="admin-kicker">Optional product choices</p><h4>Variants</h4></div><button type="button" className="admin-small-button" onClick={addVariant}><Plus size={13} /> Add variant</button></div>{variantRows.length === 0 ? <p className="admin-copy">No variants configured. Leave this empty for a single-SKU product.</p> : variantRows.map((row) => <div className="admin-variant-row" key={row.id}>
<label>Option label<input aria-label="Option label" value={row.option_label} onChange={(event) => updateVariant(row.id, { option_label: event.target.value })} placeholder="Size" /></label>
<label>Option value<input aria-label="Option value" value={row.option_value} onChange={(event) => updateVariant(row.id, { option_value: event.target.value })} placeholder="Large" /></label>
<label>Variant SKU<input aria-label="Variant SKU" value={row.sku ?? ''} onChange={(event) => updateVariant(row.id, { sku: event.target.value || null })} placeholder="SKU" /></label>
<label>Variant price (PKR) *<input aria-label="Variant price override" type="number" min="0.01" step="0.01" value={row.price_override ?? ''} onChange={(event) => updateVariant(row.id, { price_override: event.target.value ? Number(event.target.value) : null })} required placeholder="Price" /></label>
<label>Stock<input aria-label={`Stock for ${row.option_label} ${row.option_value}`} type="number" min="0" step="1" value={variantStock[row.id] ?? '0'} onChange={(event) => setVariantStock((stock) => ({ ...stock, [row.id]: event.target.value }))} placeholder="0" /></label>
<label className="admin-variant-image-field"><span>Variant image</span>{(variantImagePreviews[row.id] || row.image_url) && <img src={variantImagePreviews[row.id] || row.image_url || ''} alt={`${row.option_value} variant`} width="72" height="72" style={{ objectFit: 'cover', borderRadius: 6 }} />}<input aria-label={`Image for ${row.option_label} ${row.option_value}`} type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => { const file = event.target.files?.[0]; if (file && file.size <= 8 * 1024 * 1024) setVariantImageFiles((files) => ({ ...files, [row.id]: file })); else if (file) push('Variant images must be 8 MB or smaller.', 'error'); event.target.value = '' }} />{variantImageFiles[row.id] && <small>{variantImageFiles[row.id].name}</small>}</label>
{row.image_url && <button type="button" className="admin-icon-button" aria-label="Remove variant image" onClick={() => updateVariant(row.id, { image_url: null })}><X size={13}/></button>}
<button type="button" className="admin-icon-button" aria-label={`Remove ${row.option_label} ${row.option_value} variant`} onClick={() => void removeVariant(row)}><X size={15} /></button>
</div>)}</div><section className="admin-panel admin-form-span" style={{ marginTop: 16, padding: 16 }}><div className="admin-panel-heading"><div><p className="admin-kicker">Live pricing</p><h4>Real-time profit calculation</h4></div><span className="admin-status">Updates automatically</span></div><div className="admin-form-grid"><div><small>Base selling price</small><strong>{formatMoney(liveBasePrice)}</strong></div><div><small>Customer price after discount</small><strong>{formatMoney(liveCustomerPrice)}</strong></div><div><small>Total supplier + fulfilment cost</small><strong>{formatMoney(liveCost)}</strong></div><div><small>Estimated profit after discount</small><strong style={{ color: liveProfit >= Number(minimumProfitValue || 0) ? 'var(--admin-success, #16834a)' : 'var(--admin-danger, #c43d3d)' }}>{formatMoney(liveProfit)}</strong></div><div><small>Profit margin</small><strong>{liveMargin.toFixed(1)}%</strong></div><div><small>Minimum profit target</small><strong>{formatMoney(Number(minimumProfitValue) || 0)}</strong></div></div>{liveProfit < Number(minimumProfitValue || 0) && <p className="admin-copy" style={{ color: 'var(--admin-danger, #c43d3d)' }}>Warning: estimated profit is below your minimum profit target.</p>}</section><div className="admin-form-actions"><button type="button" className="admin-button admin-button--outline" onClick={() => { if (window.confirm('Discard this product form and its locally saved draft?')) { window.localStorage.removeItem(draftKey); onCancel() } }}>Cancel</button><button className="admin-button" disabled={saving}>{saving ? 'Saving…' : current ? 'Save product' : 'Create draft'}</button></div></form>
  {variantDeleteTarget && <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event)=>{if(event.target===event.currentTarget&&!variantDeleteSaving)setVariantDeleteTarget(null)}}><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="variant-delete-title"><div className="admin-panel-heading"><div><p className="admin-kicker">Product option</p><h3 id="variant-delete-title">Deactivate this variant?</h3></div><button type="button" className="admin-icon-button" onClick={()=>setVariantDeleteTarget(null)} disabled={variantDeleteSaving}><X size={18}/></button></div><p className="admin-copy">{variantDeleteTarget.option_label}: {variantDeleteTarget.option_value} will be hidden from customers; inventory history is preserved.</p><div className="admin-form-actions"><button type="button" className="admin-button admin-button--outline" onClick={()=>setVariantDeleteTarget(null)} disabled={variantDeleteSaving}>Cancel</button><button type="button" className="admin-button admin-button--danger" disabled={variantDeleteSaving} onClick={async()=>{setVariantDeleteSaving(true);try{await deleteProductVariant(variantDeleteTarget.id, variantDeleteTarget.product_id, variantDeleteTarget.updated_at);setVariantRows((rows)=>rows.filter((item)=>item.id!==variantDeleteTarget.id));setVariantDeleteTarget(null);push('Variant deactivated.','success')}catch(cause){push(cause instanceof Error?cause.message:'Variant could not be deleted.','error')}finally{setVariantDeleteSaving(false)}}}>{variantDeleteSaving?'Deactivating…':'Deactivate variant'}</button></div></section></div>}</>
}

type ProductCampaignAdminRow = AdminProductCampaign

function Card({ children, className = '', role }: { children: ReactNode; className?: string; role?: 'alert' | 'status' }) {
  return <div className={"marketing-card " + className} role={role}>{children}</div>
}
function Button({ children, onClick, disabled, variant = 'secondary', size }: { children: ReactNode; onClick?: () => void; disabled?: boolean; variant?: 'primary' | 'secondary' | 'danger'; size?: 'sm' }) {
  return <button type="button" onClick={onClick} disabled={disabled} className={"marketing-button " + (variant === "primary" ? "marketing-button--primary" : variant === "danger" ? "marketing-button--danger" : "marketing-button--secondary") + (size === "sm" ? " marketing-button--small" : "")}>{children}</button>
}

function MarketingManager() {
  const [tab, setTab] = useState<'overview' | 'heroes' | 'campaigns' | 'banners' | 'schedule'>('overview')
  const tabs = [
    ['overview', 'Overview'], ['heroes', 'Heroes'], ['campaigns', 'Campaigns'], ['banners', 'Banners & Ads'], ['schedule', 'Schedule'],
  ] as const
  return <section className="marketing-page">
    <header className="marketing-page__hero">
      <div><span className="marketing-page__eyebrow"><Megaphone size={14} /> MARKETPLACE GROWTH</span><h1>Promotions &amp; Marketing</h1><p>Plan campaigns, manage storefront placements, and review vendor promotion requests.</p></div>
      <div className="marketing-page__hero-note"><strong>Live marketplace data</strong><span>Changes here affect storefront content and schedules.</span></div>
    </header>
    <nav className="marketing-page__tabs" role="tablist" aria-label="Marketing sections">{tabs.map(([key, label]) => <button type="button" role="tab" aria-selected={tab === key} key={key} onClick={() => setTab(key)}>{label}</button>)}</nav>
    <div className="marketing-page__content">
      {tab === 'overview' ? <MarketingOverview onOpen={setTab} /> : null}
      {tab === 'heroes' ? <Heroes /> : null}
      {tab === 'campaigns' ? <HotDeals /> : null}
      {tab === 'banners' ? <><Promotions /><VendorBannerRequests /></> : null}
      {tab === 'schedule' ? <MarketingSchedule onOpen={setTab} /> : null}
    </div>
  </section>
}
function MarketingOverview({ onOpen }: { onOpen: (tab: 'overview' | 'heroes' | 'campaigns' | 'banners' | 'schedule') => void }) {
  const [stats, setStats] = useState<Array<{ label: string; value: number }>>([])
  const [error, setError] = useState('')
  useEffect(() => { void getAdminMarketingOverview().then((summary) => setStats([
    { label: 'Active campaigns', value: Number(summary.active_campaigns) }, { label: 'Scheduled campaigns', value: Number(summary.scheduled_campaigns) },
    { label: 'Expired campaigns', value: Number(summary.expired_campaigns) }, { label: 'Draft campaigns', value: Number(summary.draft_campaigns) },
    { label: 'Active homepage heroes', value: Number(summary.active_heroes) }, { label: 'Scheduled heroes', value: Number(summary.scheduled_heroes) },
    { label: 'Published banners', value: Number(summary.published_banners) }, { label: 'Scheduled banners', value: Number(summary.scheduled_banners) },
    { label: 'Pending vendor requests', value: Number(summary.pending_vendor_requests) }, { label: 'Returned requests', value: Number(summary.returned_vendor_requests) },
  ])).catch((cause) => setError(cause instanceof Error ? cause.message : 'Live marketing summary could not be loaded.')) }, [])
return <div className="marketing-stack">
    {error ? <Card className="marketing-card--error" role="alert">{error}</Card> : null}
    <div className="marketing-stat-grid">
      {stats.map((item) => <Card key={item.label} className="marketing-stat-card"><p className="marketing-stat-label">{item.label}</p><p className="marketing-stat-value">{item.value}</p></Card>)}
    </div>
    <div className="marketing-shortcuts">
      {tabsMarketingLinks.map((item) => <Button key={item.key} variant="secondary" onClick={() => onOpen(item.key)}>{item.label}</Button>)}
    </div>
    <Card className="marketing-note">No impression, click or conversion metrics are shown because this installation does not currently collect those events.</Card>
  </div>
}

const tabsMarketingLinks = [{ key: 'heroes' as const, label: 'Manage heroes' }, { key: 'campaigns' as const, label: 'Manage campaigns' }, { key: 'banners' as const, label: 'Manage banners & vendor requests' }, { key: 'schedule' as const, label: 'View schedule' }]

function MarketingSchedule({ onOpen }: { onOpen: (tab: 'overview' | 'heroes' | 'campaigns' | 'banners' | 'schedule') => void }) {
  const [rows, setRows] = useState<Array<{ type: string; title: string; status: string; starts: string; ends: string }>>([])
  const [error, setError] = useState('')
  const [filterType, setFilterType] = useState('all')
  const [filterStatus, setFilterStatus] = useState('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  useEffect(() => { void Promise.all([listAdminProductCampaigns(), listAdminHeroesPage('', 0, 100), listAdminPromotionsPage('', 0, 100)]).then(([campaigns, heroes, promotions]) => {
    const scheduled = [
      ...campaigns.map((x: any) => ({ type: 'Campaign', title: x.display_title ?? x.name, status: x.status, starts: x.starts_at ?? '', ends: x.ends_at ?? '' })),
      ...heroes.items.map((x: any) => ({ type: 'Hero', title: x.title, status: x.status, starts: x.start_date ?? '', ends: x.end_date ?? '' })),
      ...promotions.items.map((x: any) => ({ type: 'Banner', title: x.title, status: x.status, starts: x.starts_at ?? x.start_date ?? '', ends: x.ends_at ?? x.end_date ?? '' })),
    ].filter((x) => x.starts || x.ends).sort((a, b) => (a.starts || a.ends).localeCompare(b.starts || b.ends))
    setRows(scheduled)
  }).catch((cause) => setError(cause instanceof Error ? cause.message : 'Schedule could not be loaded.')) }, [])
  const filtered = rows.filter((row) => {
    const dateValue = row.starts || row.ends
    const time = dateValue ? new Date(dateValue).getTime() : 0
    return (filterType === 'all' || row.type.toLowerCase() === filterType)
      && (filterStatus === 'all' || row.status === filterStatus)
      && (!dateFrom || time >= new Date(`${dateFrom}T00:00:00`).getTime())
      && (!dateTo || time <= new Date(`${dateTo}T23:59:59`).getTime())
  })
return <Card className="marketing-schedule-card">
    {error ? <p className="marketing-error" role="alert">{error}</p> : <>
      <div className="marketing-filter-grid">
        <label className="marketing-field">Type<select className="marketing-control" value={filterType} onChange={(event) => setFilterType(event.target.value)}><option value="all">All types</option><option value="hero">Heroes</option><option value="banner">Banners</option><option value="campaign">Campaigns</option></select></label>
        <label className="marketing-field">Status<select className="marketing-control" value={filterStatus} onChange={(event) => setFilterStatus(event.target.value)}><option value="all">All statuses</option>{[...new Set(rows.map((row) => row.status))].map((status) => <option key={status} value={status}>{status}</option>)}</select></label>
        <label className="marketing-field">From<input className="marketing-control" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></label>
        <label className="marketing-field">To<input className="marketing-control" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} /></label>
      </div>
      <div className="marketing-table-wrap"><table className="marketing-table"><thead><tr><th>Type</th><th>Name</th><th>Status</th><th>Starts</th><th>Ends</th><th>Manage</th></tr></thead>
        <tbody>{filtered.map((row, i) => <tr key={row.type + "-" + i}><td>{row.type}</td><td className="marketing-table__name">{row.title}</td><td><span className="marketing-status">{row.status}</span></td><td>{row.starts ? new Date(row.starts).toLocaleString() : "\u2014"}</td><td>{row.ends ? new Date(row.ends).toLocaleString() : "\u2014"}</td><td><button type="button" className="marketing-link" onClick={() => onOpen(row.type === "Hero" ? "heroes" : row.type === "Campaign" ? "campaigns" : "banners")}>Open manager</button></td></tr>)}
          {!filtered.length ? <tr><td colSpan={6} className="marketing-table__empty">No marketing content matches these filters.</td></tr> : null}</tbody>
      </table></div>
    </>}
  </Card>
}

function VendorBannerRequests() {
  const [rows, setRows] = useState<AdminVendorBannerRequest[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const load = async () => { try { setRows(await listAdminVendorBannerRequests()); setError('') } catch (cause) { setError(cause instanceof Error ? cause.message : 'Vendor requests could not be loaded.') } }
  useEffect(() => { void load() }, [])
  const decide = async (row: AdminVendorBannerRequest, status: 'under_review' | 'approved' | 'rejected' | 'changes_requested') => {
    const reason = ['rejected', 'changes_requested'].includes(status) ? window.prompt(status === 'rejected' ? 'Reason for rejection (required)' : 'Changes requested (required)') : undefined
    if (['rejected', 'changes_requested'].includes(status) && !reason?.trim()) return
    setBusy(row.id); try { await reviewAdminVendorBannerRequest(row.id, status, reason ?? undefined); await load() } catch (cause) { setError(cause instanceof Error ? cause.message : 'Request review failed.') } finally { setBusy(null) }
  }
  const backendOrigin = API_BASE_URL.replace(/\/api\/v1$/, '')
  const imageUrl = (value: string) => value.startsWith('/files/') ? `${backendOrigin}${value}` : value
return <section className="marketing-stack">
    <header className="marketing-section-heading"><div><h2>Vendor homepage banner requests</h2><p>Review submissions and schedule approved banners.</p></div></header>
    {error ? <Card className="marketing-card--error" role="alert">{error}</Card> : null}
    {rows.map((row) => <Card key={row.id} className="marketing-request-card">
      {row.desktop_image_url ? <img src={imageUrl(row.desktop_image_url)} alt="Vendor proposed banner" className="marketing-request-image" /> : <div className="marketing-request-image marketing-request-image--empty">No banner preview</div>}
      <div className="marketing-request-body">
        <div className="marketing-request-heading"><div><h3>{row.title} <span>&middot; {row.seller?.shopName ?? "Vendor"}</span></h3><p>{row.status} &middot; {row.placement} &middot; {new Date(row.starts_at).toLocaleString()} &ndash; {new Date(row.ends_at).toLocaleString()}</p></div><span className="marketing-request-cta">{row.cta_text} &rarr; {row.cta_destination}</span></div>
        <p className="marketing-request-description">{row.description}</p>
        {row.admin_feedback ? <p className="marketing-request-feedback">Feedback: {row.admin_feedback}</p> : null}
        <div className="marketing-request-actions">
          {row.status === "submitted" ? <Button size="sm" variant="secondary" disabled={busy === row.id} onClick={() => void decide(row, "under_review")}>Start review</Button> : null}
          {["submitted", "under_review"].includes(row.status) ? <><Button size="sm" variant="primary" disabled={busy === row.id} onClick={() => void decide(row, "approved")}>Approve &amp; schedule</Button><Button size="sm" variant="secondary" disabled={busy === row.id} onClick={() => void decide(row, "changes_requested")}>Request changes</Button><Button size="sm" variant="danger" disabled={busy === row.id} onClick={() => void decide(row, "rejected")}>Reject</Button></> : null}
        </div>
        <details className="marketing-request-history"><summary>Submission history</summary><ul>{(row.history ?? []).map((event: any, i: number) => <li key={i}>{event.action} &middot; {event.created_at} {event.reason ? "\u00b7 " + event.reason : ""}</li>)}</ul></details>
      </div>
    </Card>)}
    {!rows.length && !error ? <Card className="marketing-empty">No vendor homepage banner requests.</Card> : null}
  </section>
}

function HotDeals() {
  const { push } = useToast()
  const [items, setItems] = useState<AdminProduct[]>([])
  const [search, setSearch] = useState('')
  const [view, setView] = useState<'all' | 'deals'>('all')
  const [selected, setSelected] = useState<string[]>([])
  const [discount, setDiscount] = useState('20')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [campaigns, setCampaigns] = useState<ProductCampaignAdminRow[]>([])
  const [campaignType, setCampaignType] = useState<ProductCampaignAdminRow['campaign_type']>('flash_sale')
  const [campaignName, setCampaignName] = useState('')
  const [campaignTitle, setCampaignTitle] = useState('')
  const [campaignDescription, setCampaignDescription] = useState('')
  const [campaignDiscount, setCampaignDiscount] = useState('20')
  const [buyQuantity, setBuyQuantity] = useState('1')
  const [getQuantity, setGetQuantity] = useState('1')
  const [bundlePrice, setBundlePrice] = useState('')
  const [startsAt, setStartsAt] = useState('')
  const [endsAt, setEndsAt] = useState('')
  const [campaignProductIds, setCampaignProductIds] = useState<string[]>([])
  const [campaignSaving, setCampaignSaving] = useState(false)
  const [editingCampaignId, setEditingCampaignId] = useState<string | null>(null)
  const [campaignFormOpen, setCampaignFormOpen] = useState(false)

  const load = (quiet = false) => {
    if (!quiet) setLoading(true)
    setError(null)
    void Promise.all([
      listAdminProducts(search),
      listAdminProductCampaigns(),
    ]).then(([rows, campaignRows]) => {
      setItems(rows)
      setCampaigns(campaignRows)
      setSelected((current) => current.filter((id) => rows.some((row) => row.id === id)))
    }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Campaign data could not be loaded.'))
      .finally(() => { if (!quiet) setLoading(false) })
  }
  useEffect(() => { load() }, [search])
  useAutoRefresh(load)

  const eligible = items.filter((item) => item.publication_status === 'published' && item.moderation_status === 'approved' && (!item.track_inventory || item.inventory > 0) && Number(item.discount_percent) === 0)
  const removableDeals = items.filter((item) => Number(item.discount_percent) > 0)
  const visible = view === 'deals' ? items.filter((item) => Number(item.discount_percent) > 0) : items.filter((item) => Number(item.discount_percent) === 0)
  const visibleEligible = view === 'deals' ? visible.filter((item) => removableDeals.some((row) => row.id === item.id)) : visible.filter((item) => eligible.some((row) => row.id === item.id))
  const activeCount = items.filter((item) => item.discount_percent > 0).length
  const selectedEligible = selected.filter((id) => (view === 'deals' ? removableDeals : eligible).some((item) => item.id === id))
  const campaignEligible = items.filter((item) => (item.publication_status === 'published' && item.moderation_status === 'approved' && (!item.track_inventory || item.inventory > 0) && Number(item.discount_percent) === 0) || (editingCampaignId != null && (campaigns.find((row) => row.id === editingCampaignId)?.product_campaign_items ?? []).some((link) => link.product_id === item.id)))
  function toggle(id: string) { setSelected((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]) }
  function toggleCampaignProduct(id: string) { setCampaignProductIds((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]) }
  function toggleAll() {
    const ids = visibleEligible.map((item) => item.id)
    setSelected((current) => ids.every((id) => current.includes(id)) ? current.filter((id) => !ids.includes(id)) : Array.from(new Set([...current, ...ids])))
  }
  async function applyDeal(value: number) {
    if (view === 'deals' && value > 0) { push('Remove existing deals here, or switch to Available products to create a new deal.', 'error'); return }
    if (!selectedEligible.length) { push('Select at least one eligible product first.', 'error'); return }
    setSaving(true)
    try {
      await updateProductsHotDeal(selectedEligible, value)
      setItems((current) => current.map((item) => selectedEligible.includes(item.id) ? { ...item, discount_percent: value } : item))
      setSelected([])
      push(value === 0 ? 'Hot deal discounts removed from selected products.' : `Hot deal of ${value}% applied to ${selectedEligible.length} products.`, 'success')
    } catch (cause) { push(cause instanceof Error ? cause.message : 'Hot deal could not be saved.', 'error'); load(true) }
    finally { setSaving(false) }
  }
  async function createCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!campaignName.trim() || !campaignTitle.trim()) { push('Enter a campaign name and storefront title.', 'error'); return }
    if (!campaignProductIds.length) { push('Select at least one eligible product.', 'error'); return }
    const existingCampaignProductIds = editingCampaignId ? campaigns.find((row) => row.id === editingCampaignId)?.product_campaign_items?.map((row) => row.product_id) ?? [] : []
    if (campaignProductIds.some((id) => !campaignEligible.some((item) => item.id === id) && !existingCampaignProductIds.includes(id))) { push('Select published, approved, in-stock products without another active discount.', 'error'); return }
    if (campaignType === 'bundle' && campaignProductIds.length < 2) { push('A bundle must include at least two different products.', 'error'); return }
    if (['flash_sale','seasonal','custom'].includes(campaignType) && (Number(campaignDiscount) < 1 || Number(campaignDiscount) > 90)) { push('Campaign discount must be between 1% and 90%.', 'error'); return }
    if (campaignType === 'bogo' && (!Number.isInteger(Number(buyQuantity)) || !Number.isInteger(Number(getQuantity)) || Number(buyQuantity) < 1 || Number(buyQuantity) > 99 || Number(getQuantity) < 1 || Number(getQuantity) > 99)) { push('BOGO quantities must be between 1 and 99.', 'error'); return }
    if (campaignType === 'bundle') {
      const baseTotal = campaignProductIds.reduce((sum, id) => sum + Number(campaignEligible.find((item) => item.id === id)?.price ?? 0), 0)
      if (!Number.isFinite(Number(bundlePrice)) || Number(bundlePrice) <= 0 || Number(bundlePrice) >= baseTotal) { push('Bundle price must be positive and lower than the selected products total.', 'error'); return }
    }
    if (startsAt && endsAt && new Date(endsAt).getTime() <= new Date(startsAt).getTime()) { push('Campaign end must be after its start.', 'error'); return }
    setCampaignSaving(true)
    try {
      const payload = {
        name: campaignName.trim(),
        campaign_type: campaignType,
        display_title: campaignTitle.trim(),
        description: campaignDescription.trim() || null,
        discount_percent: ['flash_sale','seasonal','custom'].includes(campaignType) ? Number(campaignDiscount) : 0,
        buy_quantity: campaignType === 'bogo' ? Number(buyQuantity) : 1,
        get_quantity: campaignType === 'bogo' ? Number(getQuantity) : 1,
        bundle_price: campaignType === 'bundle' ? Number(bundlePrice) : null,
        starts_at: startsAt ? new Date(startsAt).toISOString() : null,
        ends_at: endsAt ? new Date(endsAt).toISOString() : null,
        product_ids: campaignProductIds,
      }
      await saveAdminProductCampaign(payload, editingCampaignId ?? undefined)
      setCampaignName(''); setCampaignTitle(''); setCampaignDescription(''); setCampaignDiscount('20')
      setBuyQuantity('1'); setGetQuantity('1'); setBundlePrice(''); setStartsAt(''); setEndsAt(''); setCampaignProductIds([]); setEditingCampaignId(null)
      setCampaignFormOpen(false)
      push(editingCampaignId ? 'Campaign updated successfully.' : 'Campaign created. It will appear on the website during its scheduled active window.', 'success')
      load(true)
    } catch (cause) { push(cause instanceof Error ? cause.message : 'Campaign could not be created.', 'error') }
    finally { setCampaignSaving(false) }
  }
  async function updateCampaignStatus(id: string, status: ProductCampaignAdminRow['status']) {
    try {
      await updateAdminProductCampaignStatus(id, status)
      setCampaigns((rows) => rows.map((row) => row.id === id ? { ...row, status } : row))
      push(`Campaign ${status}.`, 'success')
    } catch (cause) { push(cause instanceof Error ? cause.message : 'Campaign status could not be updated.', 'error') }
  }
  async function deleteCampaign(id: string) {
    if (!window.confirm('Delete this campaign and its product links?')) return
    try {
      await deleteAdminProductCampaign(id)
      setCampaigns((rows) => rows.filter((row) => row.id !== id))
      push('Campaign deleted.', 'success')
    } catch (cause) { push(cause instanceof Error ? cause.message : 'Campaign could not be deleted.', 'error') }
  }

  return <section className="admin-content">
    <div className="admin-page-heading"><div><p className="admin-kicker">Product catalogue &amp; merchandising</p><h2>Campaign Manager</h2><p className="admin-copy">Create Hot Deals, Flash Sales, BOGO, Bundle and seasonal campaigns. Every product receives only its single best offer at checkout.</p></div><div className="admin-action-row"><button type="button" className="admin-button admin-button--outline" onClick={() => load()}><RefreshCw size={15}/> Refresh</button><button type="button" className="admin-button" onClick={() => { setEditingCampaignId(null); setCampaignFormOpen(true) }}><Plus size={15}/> Create Campaign</button></div></div>
    <div className="admin-metrics"><Metric label="Products in catalog" value={items.length}/><Metric label="Active product discounts" value={activeCount}/><Metric label="Campaigns" value={campaigns.length}/><Metric label="Eligible products" value={campaignEligible.length}/></div>

    {campaignFormOpen && <section className="admin-panel">
      <div className="admin-panel-heading"><div><p className="admin-kicker">{editingCampaignId ? 'Edit campaign' : 'Create campaign'}</p><h3>{editingCampaignId ? 'Update website campaign' : 'New website campaign'}</h3><p className="admin-copy">Create one campaign for multiple products, or edit an existing campaign and change its products, offer and schedule.</p></div><button type="button" className="admin-button admin-button--outline" onClick={() => { setEditingCampaignId(null); setCampaignProductIds([]); setCampaignName(''); setCampaignTitle(''); setCampaignDescription(''); setCampaignDiscount('20'); setStartsAt(''); setEndsAt(''); setCampaignType('flash_sale'); setCampaignFormOpen(false) }}>Cancel</button></div>
      <form onSubmit={createCampaign} className="admin-form admin-form-grid">
        <label className="admin-field"><span>Campaign type</span><select value={campaignType} onChange={(event) => setCampaignType(event.target.value as ProductCampaignAdminRow['campaign_type'])}><option value="flash_sale">Flash Sale</option><option value="bogo">Buy One Get One (BOGO)</option><option value="bundle">Bundle Deal</option><option value="seasonal">Seasonal (Eid / Ramadan / 11.11)</option><option value="custom">Custom campaign</option></select></label>
        <label className="admin-field"><span>Internal campaign name</span><input value={campaignName} onChange={(event) => setCampaignName(event.target.value)} placeholder="e.g. 11.11 Kitchen Sale" maxLength={120} required/></label>
        <label className="admin-field"><span>Website section title</span><input value={campaignTitle} onChange={(event) => setCampaignTitle(event.target.value)} placeholder="e.g. 11.11 Mega Deals" maxLength={120} required/></label>
        <label className="admin-field"><span>Short description</span><input value={campaignDescription} onChange={(event) => setCampaignDescription(event.target.value)} placeholder="Limited-time offers on selected products" maxLength={300}/></label>
        {['flash_sale','seasonal','custom'].includes(campaignType) && <label className="admin-field"><span>Discount percentage</span><input type="number" min="1" max="90" value={campaignDiscount} onChange={(event) => setCampaignDiscount(event.target.value)} required/></label>}
        {campaignType === 'bogo' && <><label className="admin-field"><span>Buy quantity</span><input type="number" min="1" max="99" value={buyQuantity} onChange={(event) => setBuyQuantity(event.target.value)}/></label><label className="admin-field"><span>Free quantity</span><input type="number" min="1" max="99" value={getQuantity} onChange={(event) => setGetQuantity(event.target.value)}/></label></>}
        {campaignType === 'bundle' && <label className="admin-field"><span>Bundle price (PKR, for one of each selected product)</span><input type="number" min="1" step="0.01" value={bundlePrice} onChange={(event) => setBundlePrice(event.target.value)} required/></label>}
        <label className="admin-field"><span>Starts at (optional)</span><input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)}/></label>
        <label className="admin-field"><span>Ends at (optional)</span><input type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)}/></label>
        <div className="admin-field admin-field--wide"><span>Select products ({campaignProductIds.length} selected)</span><div className="admin-toolbar"><span className="admin-copy">Only published, approved, in-stock products with no existing discount are available.</span><button type="button" className="admin-button admin-button--outline" onClick={() => setCampaignProductIds(campaignProductIds.length === campaignEligible.length ? [] : campaignEligible.map((item) => item.id))}>Select all eligible</button></div><div className="admin-campaign-product-picker">{campaignEligible.map((item) => <label key={item.id} className="admin-campaign-product-option"><input type="checkbox" checked={campaignProductIds.includes(item.id)} onChange={() => toggleCampaignProduct(item.id)}/><span>{item.name}<small>{formatMoney(item.price)} · {item.sku ?? 'No SKU'}</small></span></label>)}{campaignEligible.length === 0 && <p className="admin-copy">No eligible products found. Remove an existing discount or publish an approved in-stock product first.</p>}</div></div>
        <div className="admin-form-actions admin-field--wide"><button type="submit" className="admin-button" disabled={campaignSaving || !campaignProductIds.length}>{campaignSaving ? 'Saving campaign…' : editingCampaignId ? 'Save campaign changes' : 'Create campaign'}</button></div>
      </form>
    </section>}

    <section className="admin-panel">
      <div className="admin-panel-heading"><div><p className="admin-kicker">Campaign library</p><h3>Existing campaigns</h3><p className="admin-copy">Pause, resume or archive a campaign. Only active campaigns inside their date window appear on the website and apply at checkout.</p></div></div>
      {campaigns.length === 0 ? <Empty title="No product campaigns yet" detail="Create your first Flash Sale, BOGO, Bundle or seasonal campaign above."/> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Campaign</th><th>Offer</th><th>Products</th><th>Schedule</th><th>Status</th><th>Actions</th></tr></thead><tbody>{campaigns.map((campaign) => <tr key={campaign.id}><td><strong>{campaign.display_title}</strong><small>{campaign.name}</small></td><td>{campaign.campaign_type === 'bogo' ? `Buy ${campaign.buy_quantity} Get ${campaign.get_quantity}` : campaign.campaign_type === 'bundle' ? `Bundle ${formatMoney(Number(campaign.bundle_price || 0))}` : `${Number(campaign.discount_percent)}% off`}<small>{campaign.campaign_type.replace('_',' ')}</small></td><td>{campaign.product_campaign_items?.length ?? 0} products</td><td><small>{campaign.starts_at ? new Date(campaign.starts_at).toLocaleString() : 'Starts immediately'}</small><small>{campaign.ends_at ? new Date(campaign.ends_at).toLocaleString() : 'No end date'}</small></td><td><em className={statusClass(campaign.status)}>{statusLabel(campaign.status)}</em></td><td><RowActionMenu label={`More actions for ${campaign.display_title}`} actions={[
                  { label: 'Edit campaign', icon: <Edit2 size={14}/>, onClick: () => { setEditingCampaignId(campaign.id); setCampaignFormOpen(true); setCampaignName(campaign.name); setCampaignTitle(campaign.display_title); setCampaignDescription(campaign.description ?? ''); setCampaignType(campaign.campaign_type); setCampaignDiscount(String(campaign.discount_percent || 20)); setBuyQuantity(String(campaign.buy_quantity || 1)); setGetQuantity(String(campaign.get_quantity || 1)); setBundlePrice(campaign.bundle_price == null ? '' : String(campaign.bundle_price)); setStartsAt(campaign.starts_at ? new Date(campaign.starts_at).toISOString().slice(0,16) : ''); setEndsAt(campaign.ends_at ? new Date(campaign.ends_at).toISOString().slice(0,16) : ''); setCampaignProductIds(campaign.product_campaign_items?.map((row) => row.product_id) ?? []); window.scrollTo({top:0,behavior:'smooth'}) } },
                  campaign.status === 'active'
                    ? { label: 'Pause campaign', icon: <EyeOff size={14}/>, onClick: () => void updateCampaignStatus(campaign.id, 'paused') }
                    : { label: 'Activate campaign', icon: <Eye size={14}/>, onClick: () => void updateCampaignStatus(campaign.id, 'active') },
                  { label: 'Archive campaign', icon: <Archive size={14}/>, onClick: () => void updateCampaignStatus(campaign.id, 'archived') },
                  { label: 'Delete campaign', icon: <Trash2 size={14}/>, danger: true, onClick: () => void deleteCampaign(campaign.id) },
                ]} /></td></tr>)}</tbody></table></div>}
    </section>

    <section className="admin-panel">
      <div className="admin-panel-heading"><div><p className="admin-kicker">Product discounts</p><h3>{view === 'deals' ? 'Review or remove existing deals' : 'Manage existing Hot Deals and Featured Products'}</h3><p className="admin-copy">Products with an existing percentage discount are kept out of the available-products list. Set 0% to remove a selected deal.</p></div></div>
      <div className="admin-toolbar"><label className="admin-search"><Search size={16}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search product name or SKU"/></label><div className="admin-action-row"><select aria-label="Discount percentage" value={discount} onChange={(event) => setDiscount(event.target.value)}><option value="10">10% off</option><option value="15">15% off</option><option value="20">20% off</option><option value="25">25% off</option><option value="30">30% off</option><option value="35">35% off</option><option value="40">40% off</option><option value="50">50% off</option><option value="60">60% off</option><option value="70">70% off</option><option value="75">75% off</option><option value="80">80% off</option><option value="90">90% off</option></select></div><button type="button" className="admin-button" disabled={saving || !selectedEligible.length || view === 'deals'} onClick={() => void applyDeal(Number(discount))}>{saving ? 'Applying…' : `Apply ${discount}% Hot Deal`}</button><button type="button" className="admin-button admin-button--outline" disabled={saving || !selectedEligible.length} onClick={() => void applyDeal(0)}>Remove deal</button></div>
      <div className="admin-toolbar"><div className="admin-action-row"><button type="button" className={view === 'all' ? 'admin-button' : 'admin-button admin-button--outline'} onClick={() => { setView('all'); setSelected([]) }}>Available products ({eligible.length})</button><button type="button" className={view === 'deals' ? 'admin-button' : 'admin-button admin-button--outline'} onClick={() => { setView('deals'); setSelected([]) }}>Active deals ({activeCount})</button></div><span className="admin-copy">Use Active deals to review/remove existing discounts. Featured marking is independent.</span></div>
      {error ? <ErrorState message={error} retry={() => load()}/> : loading ? <Loading/> : visible.length === 0 ? <Empty title="No products found" detail="Try another product search."/> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th><input type="checkbox" aria-label="Select all eligible products" checked={visibleEligible.length > 0 && visibleEligible.every((item) => selected.includes(item.id))} onChange={toggleAll}/></th><th>Product</th><th>Current price</th><th>Current deal</th><th>Stock</th><th>Eligibility / Featured</th></tr></thead><tbody>{visible.map((item) => { const canSelect = (view === 'deals' ? removableDeals : eligible).some((row) => row.id === item.id); const sale = item.price * (1 - item.discount_percent / 100); return <tr key={item.id}><td><input type="checkbox" aria-label={`Select ${item.name}`} checked={selected.includes(item.id)} disabled={!canSelect || saving} onChange={() => toggle(item.id)}/></td><td><div className="admin-product-cell">{item.image_url ? <img src={item.image_url} alt=""/> : <span className="admin-thumb"><Package size={15}/></span>}<span><strong>{item.name}</strong><small>{item.sku ?? 'No SKU'} · {item.category?.name ?? 'Unassigned'}</small></span></div></td><td>{item.discount_percent > 0 ? <><strong>{formatMoney(sale)}</strong><small><s>{formatMoney(item.price)}</s></small></> : formatMoney(item.price)}</td><td>{item.discount_percent > 0 ? <em className={statusClass('approved')}>{item.discount_percent}% OFF</em> : <span className="admin-copy">No deal</span>}</td><td>{item.track_inventory ? item.inventory : 'Not tracked'}</td><td><div className="admin-action-row">{canSelect ? <em className={statusClass('approved')}>{view === 'deals' ? 'Active deal' : 'Eligible'}</em> : <em className={statusClass('pending')}>{item.publication_status !== 'published' ? 'Not published' : item.moderation_status !== 'approved' ? 'Not approved' : item.track_inventory && item.inventory <= 0 ? 'Out of stock' : item.discount_percent > 0 ? 'Already discounted' : 'Not eligible'}</em>}<button type="button" className="admin-button admin-button--outline" disabled={saving} onClick={async()=>{try{await setAdminProductFeatured(item.id,!item.is_featured);setItems((rows)=>rows.map((row)=>row.id===item.id?{...row,is_featured:!row.is_featured}:row));push(item.is_featured?'Removed from Featured Products.':'Added to Featured Products.','success')}catch(cause){push(cause instanceof Error?cause.message:'Featured status could not be updated.','error')}}}>{item.is_featured?'★ Featured':'☆ Mark featured'}</button></div></td></tr> })}</tbody></table></div>}
    </section>
  </section>
}

function categoryScope(category: AdminCategory | null | undefined): 'FOOD' | 'ECOMMERCE' | 'BOTH' {
  if (category?.business_scope === 'FOOD' || category?.business_scope === 'ECOMMERCE' || category?.business_scope === 'BOTH') return category.business_scope
  return category?.is_food_category ? 'FOOD' : 'ECOMMERCE'
}

function Categories() {
  const { push } = useToast()
  const [helpOpen, setHelpOpen] = useState(false)
  const [items, setItems] = useState<AdminCategory[]>([])
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(12)
  const [total, setTotal] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<AdminCategory | null>(null)
  const [businessScope, setBusinessScope] = useState<'FOOD' | 'ECOMMERCE' | 'BOTH'>('ECOMMERCE')
  const [showForm, setShowForm] = useState(false)
  const [image, setImage] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [parentOptions, setParentOptions] = useState<AdminCategory[]>([])
  const load = (quiet = false) => { if (!quiet) setLoading(true); setError(null); void listAdminCategoriesPage(search, page, pageSize).then((result) => { setItems(result.items); setTotal(result.count) }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Categories could not be loaded.')).finally(() => { if (!quiet) setLoading(false) }) }
  useEffect(() => { void listAdminCategories().then(setParentOptions).catch(() => setParentOptions([])) }, [])
  useEffect(load, [search, page, pageSize])
  useAutoRefresh(load)
  useEffect(() => { if (!image) { setImagePreview(null); return } const url = URL.createObjectURL(image); setImagePreview(url); return () => URL.revokeObjectURL(url) }, [image])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setSaving(true)
    try {
      const imageUrl = image ? await uploadPublicMedia(image, 'categories') : editing?.image_url ?? null
      const savedCategory = await saveCategory({ name: String(data.get('name') ?? '').trim(), slug: String(data.get('slug') ?? '').trim(), description: String(data.get('description') ?? ''), is_active: data.get('is_active') === 'on', is_coming_soon: data.get('is_coming_soon') === 'on', is_food_category: businessScope !== 'ECOMMERCE', business_scope: businessScope, sort_order: Number(data.get('sort_order') ?? 0), parent_id: String(data.get('parent_id') ?? '').trim() || null, eyebrow: editing?.eyebrow ?? null, image_url: imageUrl, seo_title: editing?.seo_title ?? null, seo_description: editing?.seo_description ?? null }, editing?.id)
      if (!savedCategory) throw new Error('The category could not be verified after saving.')
      push(editing ? 'Category updated.' : 'Category created.')
      load()
      setShowForm(false); setEditing(null); setImage(null)
    } catch (cause) { push(cause instanceof Error ? cause.message : 'Category could not be saved.', 'error') }
    finally { setSaving(false) }
  }
  function startEdit(item: AdminCategory) { setEditing(item); setBusinessScope(categoryScope(item)); setImage(null); setShowForm(true) }
  return <section className="admin-content">
    <div className="admin-page-heading"><div><p className="admin-kicker">Product catalogue &amp; merchandising</p><h2>Categories</h2><p className="admin-copy">Organize product groups and parent-child hierarchy for the storefront.</p></div><div className="admin-heading-actions"><button type="button" className="admin-button admin-button--outline admin-help-trigger" onClick={() => setHelpOpen(true)} aria-label="Categories module guide" title="Categories module guide"><Info size={16}/> Madad</button><button className="admin-button" onClick={() => { setEditing(null); setBusinessScope('ECOMMERCE'); setImage(null); setShowForm(true) }}><Plus size={16} /> New category</button></div></div>
    {showForm && <form key={editing?.id ?? 'new-category'} className="admin-form admin-panel" onSubmit={(event) => void submit(event)}><div className="admin-form-grid">
      <label>Name<input name="name" required defaultValue={editing?.name ?? ''} onChange={(event) => { const slugField = event.currentTarget.form?.elements.namedItem('slug'); if (slugField instanceof HTMLInputElement && slugField.dataset.manual !== 'true') slugField.value = productSlugFromName(event.target.value) }} /></label><label>Slug<input name="slug" defaultValue={editing?.slug ?? ''} onChange={(event) => { event.currentTarget.dataset.manual = 'true'; event.currentTarget.value = productSlugFromName(event.target.value) }} /><small>Created automatically from the category name. You can edit it if needed.</small></label><label>Parent category<select name="parent_id" defaultValue={editing?.parent_id ?? ''} onChange={(event) => { const parent = parentOptions.find((category) => category.id === event.target.value); if (parent) setBusinessScope(categoryScope(parent)) }}><option value="">No parent — top-level category</option>{parentOptions.filter((category) => category.id !== editing?.id).map((category) => <option key={category.id} value={category.id}>{category.parent?.name ? `${category.parent.name} / ` : ''}{category.name} · {categoryScope(category)}</option>)}</select><small>A child category starts with its parent’s Food/E-commerce scope; you can override it below.</small></label><label>Sort order<input name="sort_order" type="number" min="0" defaultValue={editing?.sort_order ?? 0} /></label><label className="admin-check"><input name="is_active" type="checkbox" defaultChecked={editing?.is_active ?? false} /> Active / visible on storefront</label><label className="admin-check"><input name="is_coming_soon" type="checkbox" defaultChecked={editing?.is_coming_soon ?? false} /> Coming soon (category is visible but disabled)</label><label>Business scope<select name="business_scope" value={businessScope} onChange={(event) => setBusinessScope(event.target.value as 'FOOD' | 'ECOMMERCE' | 'BOTH')}><option value="FOOD">Food vendors</option><option value="ECOMMERCE">E-commerce vendors</option><option value="BOTH">Both business types</option></select></label><label className="admin-form-span"><span>Description</span><textarea name="description" rows={3} defaultValue={editing?.description ?? ''} /></label>
      <label className="admin-form-span"><span>Category image (JPG, PNG, WebP or AVIF; max 8 MB)</span><input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => { const file = event.target.files?.[0] ?? null; if (file && (file.size > 8 * 1024 * 1024 || !['image/jpeg','image/png','image/webp','image/avif'].includes(file.type))) { push('Choose a JPG, PNG, WebP or AVIF image up to 8 MB.', 'error'); event.target.value = ''; setImage(null); return } setImage(file) }} /></label>
      {(imagePreview || editing?.image_url) && <img src={imagePreview ?? editing?.image_url ?? ''} alt="Category image preview" style={{ maxWidth: 220, maxHeight: 140, objectFit: 'cover', borderRadius: 8 }} />}
    </div><div className="admin-form-actions"><button type="button" className="admin-button admin-button--outline" onClick={() => { setShowForm(false); setEditing(null); setImage(null) }}>Cancel</button><button className="admin-button" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save category' : 'Create category'}</button></div></form>}
    {error ? <ErrorState message={error} retry={load} /> : loading ? <Loading /> : items.length === 0 ? <Empty title="No categories yet" detail="Create your first live category, then assign products to it." /> : <div className="admin-table-wrap"><div className="admin-table-tools"><div className="admin-table-tools__main"><label className="admin-search admin-table-tools__search"><Search size={16}/><input aria-label="Search categories" value={search} onChange={(event) => { setSearch(event.target.value); setPage(0) }} placeholder="Search categories by name or slug"/></label></div></div><table className="admin-table"><thead><tr><th>Category</th><th>Parent</th><th>Business scope</th><th>Slug</th><th>Visibility</th><th>Availability</th><th>Order</th><th>Updated</th><th>Actions</th></tr></thead><tbody>{items.map((item) => <tr key={item.id}><td><strong>{item.name}</strong><small>{item.description || 'No description'}</small></td><td>{item.parent?.name ?? 'Top level'}</td><td>{categoryScope(item)}</td><td>{item.slug}</td><td><em className={statusClass(item.is_active ? 'active' : 'hidden')}>{item.is_active ? 'active' : 'inactive / hidden'}</em></td><td><em className={statusClass(item.is_coming_soon ? 'pending' : 'published')}>{item.is_coming_soon ? 'Coming soon' : 'Available'}</em></td><td>{item.sort_order}</td><td>{formatDate(item.updated_at)}</td><td><RowActionMenu label={`More actions for ${item.name}`} actions={[{ label: 'Edit category', icon: <Edit2 size={14}/>, onClick: () => startEdit(item) }]} /></td></tr>)}</tbody></table><Pagination page={page} pageSize={pageSize} total={total} onPage={setPage} onPageSize={(size) => { setPageSize(size); setPage(0) }}/></div>}
    {helpOpen && <div className="admin-modal-backdrop admin-help-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setHelpOpen(false) }}><section className="admin-modal admin-help-modal" role="dialog" aria-modal="true" aria-labelledby="categories-help-title"><div className="admin-panel-heading"><div><p className="admin-kicker">Roman Urdu guide</p><h3 id="categories-help-title">Categories Module — Istemaal ka tareeqa</h3></div><button type="button" className="admin-icon-button" aria-label="Madad band karein" onClick={() => setHelpOpen(false)}><X size={18}/></button></div><div className="admin-help-content"><p><strong>Categories</strong> website ke products ko groups mein organize karti hain. Yahan ki tabdeeli storefront par category listing ko affect kar sakti hai.</p><h4>1. Nayi category banana</h4><ol><li><strong>New category</strong> par click karein.</li><li><strong>Name</strong> mein category ka naam likhein, jaise Electronics ya Food.</li><li><strong>Slug</strong> URL-friendly naam hota hai; spaces ki jagah hyphen rakhein, jaise home-appliances.</li><li><strong>Description</strong> mein category ka chhota sa ta'aruf likh sakte hain.</li><li><strong>Category image</strong> optional hai. JPG, PNG, WebP ya AVIF image 8 MB tak upload karein.</li><li><strong>Sort order</strong> display order control karta hai. Chhota number pehle dikhaya jata hai.</li><li>Details check karke <strong>Create category</strong> dabayein.</li></ol><h4>2. Active / visible ka matlab</h4><p><strong>Active</strong> on ho to category storefront par visible reh sakti hai. Off karne se category inactive/hidden ho jati hai. Products ko delete nahi kiya jata.</p><h4>3. Coming soon</h4><p><strong>Coming soon</strong> on karne se category nazar aa sakti hai lekin customer ke liye abhi available nahi hoti. Jab category launch karni ho to is option ko off karein.</p><h4>4. Food Category</h4><p><strong>Food Category</strong> sirf food wali category ke liye on karein. Is se food products ke units aur daily dishes se mutaliq food features enable hote hain. Ghair-food categories par isay on na karein.</p><h4>5. Search, pages aur editing</h4><ul><li>Search box mein category ka naam ya slug likh kar record dhoondein.</li><li>Page controls se aglay/pichlay records dekhein; list page-wise load hoti hai.</li><li>Kisi category ki details badalne ke liye usi row ka <strong>Edit</strong> button dabayein.</li><li>Edit ke baad <strong>Save category</strong> dabayein. Image replace na karni ho to nayi file select karne ki zaroorat nahi.</li></ul><div className="admin-help-note"><strong>Ahm ehtiyaat:</strong> Category ka naam, slug, Active, Coming soon aur Food Category settings save karne se pehle dobara check karein. Ghalat Food Category setting food-specific product options ko affect kar sakti hai. Agar category storefront par nazar na aaye to pehle Active aur Coming soon status check karein.</div></div><div className="admin-form-actions"><button type="button" className="admin-button" onClick={() => setHelpOpen(false)}>Samajh gaya</button></div></section></div>}
  </section>
}

function CustomerReviews() {
  const { push } = useToast()
  const [items, setItems] = useState<AdminCustomerReview[]>([])
  const [filter, setFilter] = useState<'all' | 'product' | 'seller'>('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const load = (quiet = false) => {
    if (!quiet) setLoading(true)
    setError(null)
    void listAdminCustomerReviews()
      .then((next) => setItems((current) => {
        const previous = new Map(current.map((row) => [row.review_id, row]))
        return next.map((row) => { const old = previous.get(row.review_id); return old && JSON.stringify(old) === JSON.stringify(row) ? old : row })
      }))
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Customer reviews could not be loaded.'))
      .finally(() => { if (!quiet) setLoading(false) })
  }
  useEffect(() => { load() }, [])
  useAutoRefresh(load)
  async function setStatus(item: AdminCustomerReview, status: 'approved' | 'rejected') {
    if (busyId) return
    setBusyId(item.review_id)
    const previous = item.status
    setItems((current) => current.map((row) => row.review_id === item.review_id ? { ...row, status } : row))
    try {
      await setAdminCustomerReviewStatus(item.review_type, item.review_id, status)
      push(status === 'approved' ? 'Review is visible to customers.' : 'Review hidden from customers.', 'success')
    } catch (cause) {
      setItems((current) => current.map((row) => row.review_id === item.review_id ? { ...row, status: previous } : row))
      push(cause instanceof Error ? cause.message : 'Review status could not be updated.', 'error')
    } finally { setBusyId(null) }
  }
  const visible = filter === 'all' ? items : items.filter((item) => item.review_type === filter)
  return <section className="admin-content">
    <div className="admin-page-heading"><div><p className="admin-kicker">Product catalogue &amp; merchandising</p><h2>Customer reviews</h2><p className="admin-copy">Review products and shops, then control whether each review is visible on the storefront.</p></div><button className="admin-button admin-button--outline" onClick={() => load()}><RefreshCw size={15}/> Refresh</button></div>
    <div className="admin-toolbar"><select aria-label="Filter review type" value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)}><option value="all">All reviews</option><option value="product">Product reviews</option><option value="seller">Shop reviews</option></select><span className="admin-table-count">{visible.length} reviews</span></div>
    {error ? <ErrorState message={error} retry={load}/> : loading ? <Loading/> : visible.length === 0 ? <Empty title="No customer reviews yet" detail="Reviews submitted for products and shops will appear here."/> :
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Type / target</th><th>Customer</th><th>Rating</th><th>Review</th><th>Order</th><th>Status</th><th>Actions</th></tr></thead><tbody>
        {visible.map((item) => <tr key={item.review_id}><td><strong>{item.review_type === 'product' ? 'Product' : 'Shop'}</strong><small>{item.target_name}</small></td><td>{item.buyer_name}<small>{formatDate(item.created_at)}</small></td><td><strong>{'★'.repeat(item.rating)}{'☆'.repeat(5-item.rating)}</strong><small>{item.rating}/5</small></td><td>{item.title && <strong>{item.title}</strong>}<small>{item.comment || 'No written comment'}</small></td><td>{item.order_number}</td><td><em className={statusClass(item.status)}>{statusLabel(item.status)}</em></td><td><RowActionMenu label={`More actions for ${item.target_name || 'review'}`} actions={item.status === 'approved'
          ? [{ label: busyId === item.review_id ? 'Hiding…' : 'Hide review', icon: <EyeOff size={14}/>, disabled: busyId === item.review_id, onClick: () => void setStatus(item, 'rejected'), danger: true }]
          : [{ label: busyId === item.review_id ? 'Unhiding…' : 'Unhide review', icon: <Eye size={14}/>, disabled: busyId === item.review_id, onClick: () => void setStatus(item, 'approved') }]} /></td></tr>)}
      </tbody></table></div>}
  </section>
}
function ApiPagination({ page, pageSize, count, onPageChange, loading }: { page: number; pageSize: number; count: number; onPageChange: (page: number) => void; loading: boolean }) {
  const pages = Math.max(1, Math.ceil(count / pageSize))
  const start = count ? page * pageSize + 1 : 0
  const end = Math.min(count, (page + 1) * pageSize)
  return <div className="admin-table-tools__footer"><span className="admin-table-count">{count ? `Showing ${start}–${end} of ${count}` : 'No records'}</span><div className="admin-table-tools__pagination"><span>Page {page + 1} of {pages}</span><button type="button" className="admin-icon-button" aria-label="Previous page" disabled={loading || page === 0} onClick={() => onPageChange(Math.max(0, page - 1))}><ChevronLeft size={15}/></button><button type="button" className="admin-icon-button" aria-label="Next page" disabled={loading || page + 1 >= pages} onClick={() => onPageChange(Math.min(pages - 1, page + 1))}><ChevronRight size={15}/></button></div></div>
}

function TableTools() {
  const [term, setTerm] = useState('')
  const [sortIndex, setSortIndex] = useState('')
  const [descending, setDescending] = useState(true)
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(12)
  const host = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(false)
  useEffect(() => { setMounted(true) }, [])
  useEffect(() => {
    const table = host.current?.parentElement?.querySelector<HTMLTableElement>('table.admin-table')
    const body = table?.tBodies[0]
    if (!body) return
    const applyRows = () => {
    const allRows = Array.from(body.rows)
    let rows = allRows.filter((row) => row.innerText.toLowerCase().includes(term.trim().toLowerCase()))
    if (sortIndex !== '') {
      const index = Number(sortIndex)
      rows = [...rows].sort((a, b) => {
        const left = a.cells[index]?.innerText.trim() ?? ''
        const right = b.cells[index]?.innerText.trim() ?? ''
        const leftNum = Number(left.replace(/[^0-9.-]/g, ''))
        const rightNum = Number(right.replace(/[^0-9.-]/g, ''))
        const result = Number.isFinite(leftNum) && Number.isFinite(rightNum) && left && right ? leftNum - rightNum : left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' })
        return descending ? -result : result
      })
    }
    const start = page * pageSize
    const visible = new Set(rows.slice(start, start + pageSize))
    allRows.forEach((row) => { row.style.display = visible.has(row) ? '' : 'none' })
    }
    applyRows()
    const observer = new MutationObserver(applyRows)
    observer.observe(body, { childList: true })
    return () => observer.disconnect()
  }, [term, sortIndex, descending, page, pageSize])
  const table = host.current?.parentElement?.querySelector<HTMLTableElement>('table.admin-table')
  const headings = table?.tHead?.rows[0] ? Array.from(table.tHead.rows[0].cells).map((cell, index) => ({ label: cell.innerText.trim(), index })).filter(({ label }) => label && !['actions', 'next action'].includes(label.toLowerCase())) : []
  const rowCount = table?.tBodies[0]?.rows.length ?? 0
  const filteredCount = table?.tBodies[0] ? Array.from(table.tBodies[0].rows).filter((row) => row.innerText.toLowerCase().includes(term.trim().toLowerCase())).length : rowCount
  const pages = Math.max(1, Math.ceil(filteredCount / pageSize))
  return <div ref={host} className="admin-table-tools">
    <div className="admin-table-tools__main">
      <label className="admin-search admin-table-tools__search"><Search size={16} /><input aria-label="Filter table rows" value={term} onChange={(event) => { setTerm(event.target.value); setPage(0) }} placeholder="Search records in this table" /></label>
      <div className="admin-table-tools__options">
        <label className="admin-table-sort"><span>Sort by</span><select aria-label="Sort table" value={sortIndex} onChange={(event) => { setSortIndex(event.target.value); setPage(0) }}><option value="">Default order</option>{mounted && headings.map(({ label, index }) => <option key={index} value={index}>{label}</option>)}</select></label>
        <label className="admin-table-sort"><span>Direction</span><select aria-label="Sort direction" value={descending ? 'desc' : 'asc'} onChange={(event) => setDescending(event.target.value === 'desc')}><option value="desc">Newest / Z–A</option><option value="asc">Oldest / A–Z</option></select></label>
        <label className="admin-table-sort"><span>Rows</span><select aria-label="Rows per page" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(0) }}><option value={10}>10 rows</option><option value={12}>12 rows</option></select></label>
      </div>
    </div>
    <div className="admin-table-tools__footer"><span className="admin-table-count">{filteredCount ? `Showing ${page * pageSize + 1}–${Math.min(filteredCount, (page + 1) * pageSize)} of ${filteredCount}` : 'No matching records'}</span><div className="admin-table-tools__pagination"><span>Page {page + 1} of {pages}</span><button type="button" className="admin-icon-button" aria-label="Previous table page" disabled={page === 0} onClick={() => setPage((value) => Math.max(0, value - 1))}><ChevronLeft size={15} /></button><button type="button" className="admin-icon-button" aria-label="Next table page" disabled={page + 1 >= pages} onClick={() => setPage((value) => Math.min(pages - 1, value + 1))}><ChevronRight size={15} /></button></div></div>
  </div>
}

function Pagination({ page, pageSize, total, onPage, onPageSize }: { page: number; pageSize: number; total: number; onPage: (page: number) => void; onPageSize: (size: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  return <div className="admin-pagination"><span>{total ? `${page * pageSize + 1}–${Math.min(total, (page + 1) * pageSize)} of ${total}` : '0 results'}</span><label>Rows <select value={pageSize} onChange={(event) => onPageSize(Number(event.target.value))}><option value={10}>10</option><option value={12}>12</option></select></label><button className="admin-icon-button" aria-label="Previous page" disabled={page === 0} onClick={() => onPage(page - 1)}><ChevronLeft size={15} /></button><span>Page {page + 1} / {pages}</span><button className="admin-icon-button" aria-label="Next page" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)}><ChevronRight size={15} /></button></div>
}

type LifecycleDialog = {
  kind: 'transition_order' | 'transition_suborder' | 'customer_confirmation' | 'platform_acceptance' | 'platform_decline' | 'takeover' | 'review' | 'close_stock' | 'consolidate' | 'stock_unavailable' | 'stock_available'
  label: string
  targets?: string[]
  suborderId?: string
  requestId?: string
  reportId?: string
  itemId?: string
  approve?: boolean
}

function OrderLifecyclePanel({ orderId, management, pickups, batches, onChanged }: {
  orderId: string
  management: AdminOrderManagement | null
  pickups: any[]
  batches: any[]
  onChanged: () => void
}) {
  const { push } = useToast()
  const [dialog, setDialog] = useState<LifecycleDialog | null>(null)
  const [reason, setReason] = useState('')
  const [target, setTarget] = useState('')
  const [idempotencyKey, setIdempotencyKey] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmationOutcome, setConfirmationOutcome] = useState<'confirmed' | 'declined' | 'not_reachable'>('confirmed')
  const [takeoverItemId, setTakeoverItemId] = useState('')
  const [takeoverQuantity, setTakeoverQuantity] = useState('1')
  const [sourceProductId, setSourceProductId] = useState('')
  const [sourceVariantId, setSourceVariantId] = useState('')
  const [sourceReference, setSourceReference] = useState('')
  const [sourcingCost, setSourcingCost] = useState('')
  const [sellingPrice, setSellingPrice] = useState('')
  const [takeoverQuote, setTakeoverQuote] = useState<any>(null)
  const [quoteBusy, setQuoteBusy] = useState(false)

  function openDialog(next: LifecycleDialog) {
    if (next.kind === 'transition_order' || next.kind === 'transition_suborder') {
      if (!next.targets?.length) { push('This status has no further transitions.', 'error'); return }
    }
    setDialog(next)
    setReason('')
    setTarget(next.targets?.[0] ?? '')
    setIdempotencyKey(createAdminIdempotencyKey(next.kind))
    setConfirmationOutcome('confirmed')
    setTakeoverItemId(next.itemId ?? '')
    setTakeoverQuantity('1')
    setSourceProductId('')
    setSourceVariantId('')
    setSourceReference('')
    setSourcingCost('')
    setSellingPrice('')
    setTakeoverQuote(null)
    setQuoteBusy(false)
    setError(null)
  }

  async function loadTakeoverQuote() {
    if (!sourceProductId.trim() || quoteBusy) return
    setQuoteBusy(true)
    setError(null)
    try {
      const quote = await getAdminTakeoverQuote(orderId, {
        productId: sourceProductId.trim(),
        variantId: sourceVariantId.trim() || undefined,
      })
      setTakeoverQuote(quote)
      if (!sellingPrice.trim()) setSellingPrice(String(quote.unit_price ?? ''))
    } catch (cause) {
      setTakeoverQuote(null)
      setError(cause instanceof Error ? cause.message : 'The takeover price could not be quoted.')
    } finally { setQuoteBusy(false) }
  }

  async function submitDialog() {
    if (!dialog || busy) return
    const cleanReason = reason.trim()
    if (cleanReason.length < 3) { setError('Enter a reason of at least 3 characters.'); return }
    if ((dialog.kind === 'transition_order' || dialog.kind === 'transition_suborder') && !target) { setError('Choose a target status.'); return }
    const quantity = Number(takeoverQuantity)
    if (dialog.kind === 'takeover') {
      if (!takeoverItemId) { setError('Select the item to take over.'); return }
      if (!Number.isInteger(quantity) || quantity < 1) { setError('Enter a whole takeover quantity of at least 1.'); return }
      if (!sourceProductId.trim()) { setError('Enter the source product id.'); return }
      if (sourceReference.trim().length < 3) { setError('Enter the confirmed source reference.'); return }
      if (!sourcingCost.trim() || !Number.isFinite(Number(sourcingCost)) || Number(sourcingCost) < 0) { setError('Enter a valid sourcing cost.'); return }
      if (!sellingPrice.trim() || !Number.isFinite(Number(sellingPrice)) || Number(sellingPrice) < 0) { setError('Enter a valid selling price.'); return }
    }
    setBusy(dialog.kind)
    setError(null)
    try {
      if (dialog.kind === 'transition_order') await transitionAdminOrder(orderId, { target, reason: cleanReason, idempotencyKey })
      else if (dialog.kind === 'transition_suborder' && dialog.suborderId) await transitionAdminSuborder(dialog.suborderId, { target, reason: cleanReason, idempotencyKey })
      else if (dialog.kind === 'customer_confirmation') await recordAdminCustomerConfirmation(orderId, { outcome: confirmationOutcome, reason: cleanReason, idempotencyKey })
      else if (dialog.kind === 'platform_acceptance' && dialog.suborderId) await acceptAdminPlatformSuborder(dialog.suborderId, { reason: cleanReason, idempotencyKey })
      else if (dialog.kind === 'platform_decline' && dialog.suborderId) await declineAdminPlatformSuborder(dialog.suborderId, { reason: cleanReason, idempotencyKey })
      else if (dialog.kind === 'takeover') await createAdminPlatformTakeover(orderId, {
        orderItemId: takeoverItemId,
        quantity,
        reason: cleanReason,
        sourceReference: sourceReference.trim(),
        sourceProductId: sourceProductId.trim(),
        sourceVariantId: sourceVariantId.trim() || undefined,
        sourcingCost: Number(sourcingCost),
        sellingPrice: Number(sellingPrice),
        idempotencyKey,
      })
      else if (dialog.kind === 'review' && dialog.requestId) await reviewAdminCancellationRequest(dialog.requestId, { approve: dialog.approve === true, reason: cleanReason, idempotencyKey })
      else if (dialog.kind === 'close_stock' && dialog.reportId) await closeAdminStockReport(dialog.reportId, { reason: cleanReason, idempotencyKey })
      else if (dialog.kind === 'consolidate') await consolidateAdminOrder(orderId, { note: cleanReason, idempotencyKey })
      else if (dialog.kind === 'stock_unavailable' && dialog.itemId) await markAdminOrderItemStockUnavailable(dialog.itemId, cleanReason, idempotencyKey)
      else if (dialog.kind === 'stock_available' && dialog.itemId) await clearAdminOrderItemStockUnavailable(dialog.itemId, cleanReason, idempotencyKey)
      else throw new Error('This action is incomplete. Reopen the order and try again.')
      push('Saved. The order event timeline has been refreshed.', 'success')
      setDialog(null)
      onChanged()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The lifecycle action could not be saved.')
    } finally { setBusy(null) }
  }

  if (!management) return <div className="orders-workspace-section"><strong>Order lifecycle management</strong><p className="admin-copy">Lifecycle detail is not available for this order yet. Refresh the order workspace to load suborders, events and requests.</p></div>

  const orderStatus = normalizeOrderStatus(management.order_status)
  const orderTargets = allowedOrderTransitions(orderStatus)
  const suborders = Array.isArray(management.suborders) ? management.suborders : []
  const items = Array.isArray(management.items) ? management.items : []
  const events = Array.isArray(management.timeline) && management.timeline.length ? management.timeline : (Array.isArray(management.events) ? management.events : [])
  const requests = Array.isArray(management.cancellation_requests) ? management.cancellation_requests : []
  const reports = Array.isArray(management.stock_reports) ? management.stock_reports : []
  const payments = Array.isArray(management.payments) ? management.payments : []
  const confirmation = management.customer_confirmation ?? {}
  const takeovers = Array.isArray(management.platform_takeovers) ? management.platform_takeovers : []
  const takeableItems = items.filter((item: any) => Number(item.remaining_quantity ?? item.quantity ?? 0) > 0)
  const pickupRows = pickups.length ? pickups : (Array.isArray(management.pickups) ? management.pickups : [])
  const batchRows = batches.length ? batches : (Array.isArray(management.batches) ? management.batches : [])
  const allPickupsCollected = pickupRows.every((row: any) => ['picked_up', 'collected'].includes(normalizeOrderStatus(row.pickup_status ?? row.status)))
  const canConsolidate = orderTargets.includes('ready_for_dispatch') && batchRows.length > 0 && allPickupsCollected
  const isPendingRequest = (value: unknown) => ['pending', 'open', 'submitted', 'awaiting_review'].includes(normalizeOrderStatus(value))
  const isOpenReport = (value: unknown) => !['closed', 'resolved', 'completed', 'cancelled'].includes(normalizeOrderStatus(value))
  const isReadyPickup = (value: unknown) => normalizeOrderStatus(value) === 'ready_for_pickup'

  return <>
    <div className="orders-workspace-section">
      <strong>Order lifecycle management</strong>
      <p className="orders-workspace-note">Status changes, reviews and stock reports are recorded in the immutable event timeline below. Reasons are mandatory and every save sends an idempotency key.</p>
      <div className="orders-workspace-toolbar">
        <em className={statusClass(orderStatus)}>{statusLabel(orderStatus)}</em>
        <span className="admin-copy">Customer: <em className={statusClass(normalizeOrderStatus(confirmation.status ?? 'pending'))}>{statusLabel(normalizeOrderStatus(confirmation.status ?? 'pending'))}</em></span>
        <button type="button" className="admin-button admin-button--outline" disabled={Boolean(busy)} onClick={() => openDialog({ kind: 'customer_confirmation', label: `Record customer decision for ${management.order_number}` })}>Record customer decision</button>
        <button type="button" className="admin-button admin-button--outline" disabled={!orderTargets.length || Boolean(busy)} onClick={() => openDialog({ kind: 'transition_order', label: `Change status for ${management.order_number}`, targets: orderTargets })}>Change order status</button>
        <button type="button" className="admin-button admin-button--outline" disabled={!canConsolidate || Boolean(busy)} onClick={() => openDialog({ kind: 'consolidate', label: `Consolidate parcels for ${management.order_number}` })}>{busy === 'consolidate' ? 'Consolidating…' : 'Consolidate after pickup'}</button>
      </div>
      {confirmation.note && <small className="admin-copy">Customer confirmation note: {String(confirmation.note)}</small>}
      {!orderTargets.length && <small className="admin-copy">This order is in a terminal status; no further transitions are allowed.</small>}
      {!canConsolidate && <small className="admin-copy">Consolidation requires a delivery batch, an eligible order status and every vendor pickup collected.</small>}

      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Suborder</th><th>Fulfilment owner</th><th>Acceptance</th><th>Status</th><th>Items</th><th>Action</th></tr></thead><tbody>
        {suborders.length === 0 ? <tr><td colSpan={6}>No suborders recorded for this order.</td></tr> : suborders.map((suborder) => {
          const status = normalizeOrderStatus(suborder.fulfillment_status ?? suborder.status)
          const acceptance = normalizeOrderStatus(suborder.acceptance_status ?? 'pending')
          const targets = allowedSuborderTransitions(status)
          const isPlatform = normalizeOrderStatus(suborder.owner_key ?? suborder.owner_type ?? '') === 'platform'
          const canPlatformDecide = isPlatform && acceptance === 'pending' && !['cancelled', 'delivered', 'returned', 'failed'].includes(status)
          const reviewItem = items.find((item: any) => String(item.suborder_id ?? '') === String(suborder.id) && Number(item.remaining_quantity ?? item.quantity ?? 0) > 0)
          return <tr key={suborder.id}>
            <td><strong>{suborder.suborder_number ?? suborder.id}</strong></td>
            <td>{isPlatform ? 'Platform' : suborder.shop_name ?? suborder.seller_name_snapshot ?? suborder.seller_id ?? 'Vendor'}</td>
            <td><em className={statusClass(acceptance)}>{statusLabel(acceptance)}</em>{suborder.decline_reason ? <><br/><small className="admin-copy">{String(suborder.decline_reason)}</small></> : null}{suborder.accepted_at ? <><br/><small className="admin-copy">{formatDate(String(suborder.accepted_at))}</small></> : null}</td>
            <td><em className={statusClass(status)}>{statusLabel(status)}</em></td>
            <td>{(Array.isArray(suborder.items) ? suborder.items : []).length}</td>
            <td><div className="admin-action-row">
              {canPlatformDecide ? <>
                <button type="button" className="admin-small-button" disabled={Boolean(busy)} onClick={() => openDialog({ kind: 'platform_acceptance', label: `Accept platform fulfilment for ${suborder.suborder_number ?? suborder.id}`, suborderId: suborder.id })}>Accept</button>
                <button type="button" className="admin-small-button admin-small-button--danger" disabled={Boolean(busy)} onClick={() => openDialog({ kind: 'platform_decline', label: `Decline platform fulfilment for ${suborder.suborder_number ?? suborder.id}`, suborderId: suborder.id })}>Decline</button>
              </> : null}
              {acceptance === 'declined' && reviewItem ? <button type="button" className="admin-small-button" disabled={Boolean(busy)} onClick={() => openDialog({ kind: 'takeover', label: `Review unavailable fulfilment and take over one item`, suborderId: suborder.id, itemId: reviewItem.id })}>Review &amp; take over item</button> : null}
              <button type="button" className="admin-small-button" disabled={!targets.length || Boolean(busy)} onClick={() => openDialog({ kind: 'transition_suborder', label: `Change suborder ${suborder.suborder_number ?? suborder.id}`, suborderId: suborder.id, targets })}>Change status</button>
            </div></td>
          </tr>
        })}
      </tbody></table></div>
      {takeableItems.length > 0 && <div className="orders-workspace-toolbar"><small className="admin-copy">Item-level platform takeover records reason, source, cost, margin and customer approval when price or specification changes.</small><button type="button" className="admin-small-button" disabled={Boolean(busy)} onClick={() => openDialog({ kind: 'takeover', label: `Take over an item from ${management.order_number}`, itemId: takeableItems[0]?.id })}>Take over item</button></div>}
    </div>

    <div className="orders-workspace-section">
      <strong>Platform takeover history</strong>
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Item</th><th>Status</th><th>Reason</th><th>Source</th><th>Price</th><th>Approval</th></tr></thead><tbody>
        {takeovers.length === 0 ? <tr><td colSpan={6}>No platform takeovers recorded for this order.</td></tr> : takeovers.map((takeover: any) => {
          const item = items.find((row: any) => String(row.id) === String(takeover.order_item_id))
          const status = normalizeOrderStatus(takeover.status)
          return <tr key={takeover.id ?? takeover.order_item_id}>
            <td>{item?.product_name_snapshot ?? takeover.order_item_id ?? '—'}</td>
            <td><em className={statusClass(status)}>{statusLabel(status)}</em></td>
            <td>{takeover.reason ?? '—'}</td>
            <td>{takeover.source_reference ?? '—'}{takeover.source_product_id ? <><br/><small className="admin-copy">{String(takeover.source_product_id)}</small></> : null}</td>
            <td>{takeover.original_unit_price != null ? String(takeover.original_unit_price) : '—'} → {takeover.approved_unit_price != null ? String(takeover.approved_unit_price) : '—'}{takeover.margin != null ? ` · margin ${String(takeover.margin)}` : ''}</td>
            <td>{takeover.customer_approval_required ? <><em className={statusClass(normalizeOrderStatus(takeover.status))}>{statusLabel(status)}</em>{takeover.customer_decision_note ? <><br/><small className="admin-copy">{String(takeover.customer_decision_note)}</small></> : null}</> : 'Not required'}</td>
          </tr>
        })}
      </tbody></table></div>
    </div>

    <div className="orders-workspace-section">
      <strong>Event timeline</strong>
      <p className="orders-workspace-note">Read-only audit history. Previous and new values, actor, role, reason and timestamp are shown exactly as recorded.</p>
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Time</th><th>Actor</th><th>Role</th><th>Action</th><th>Previous</th><th>New</th><th>Reason</th></tr></thead><tbody>
        {events.length === 0 ? <tr><td colSpan={7}>No lifecycle events recorded yet.</td></tr> : events.map((event: any) => {
          const previous = normalizeOrderStatus(event.previous_status)
          const next = normalizeOrderStatus(event.new_status)
          return <tr key={event.id}>
            <td>{event.created_at ? formatDate(String(event.created_at)) : '—'}</td>
            <td>{event.actor_name ?? event.actor ?? event.actor_id ?? 'System'}</td>
            <td>{statusLabel(event.actor_role ?? event.role)}</td>
            <td>{statusLabel(event.action)}</td>
            <td><em className={statusClass(previous)}>{statusLabel(previous)}</em></td>
            <td><em className={statusClass(next)}>{statusLabel(next)}</em></td>
            <td>{event.reason || '—'}</td>
          </tr>
        })}
      </tbody></table></div>
    </div>

    <div className="orders-workspace-section">
      <strong>Cancellation requests</strong>
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Request</th><th>Item</th><th>Quantity</th><th>Reason</th><th>Status</th><th>Review</th></tr></thead><tbody>
        {requests.length === 0 ? <tr><td colSpan={6}>No cancellation requests.</td></tr> : requests.map((request) => {
          const status = normalizeOrderStatus(request.status)
          const item = items.find((row: any) => String(row.id) === String(request.order_item_id))
          return <tr key={request.id}>
            <td>{request.created_at ? formatDate(String(request.created_at)) : '—'}</td>
            <td>{item?.product_name_snapshot ?? request.product_name_snapshot ?? request.order_item_id ?? '—'}</td>
            <td>{request.quantity ?? '—'}</td>
            <td>{request.reason || '—'}</td>
            <td><em className={statusClass(status)}>{statusLabel(status)}</em></td>
            <td>{isPendingRequest(status) ? <div className="admin-action-row"><button type="button" className="admin-small-button" disabled={Boolean(busy)} onClick={() => openDialog({ kind: 'review', label: `Approve cancellation request ${request.id}`, requestId: request.id, approve: true })}>Approve</button><button type="button" className="admin-small-button admin-small-button--danger" disabled={Boolean(busy)} onClick={() => openDialog({ kind: 'review', label: `Reject cancellation request ${request.id}`, requestId: request.id, approve: false })}>Reject</button></div> : '—'}</td>
          </tr>
        })}
      </tbody></table></div>
    </div>

    <div className="orders-workspace-section">
      <strong>Stock unavailability reports</strong>
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Report</th><th>Product</th><th>Quantity</th><th>Reason</th><th>Status</th><th>Action</th></tr></thead><tbody>
        {reports.length === 0 ? <tr><td colSpan={6}>No stock unavailability reports.</td></tr> : reports.map((report) => {
          const status = normalizeOrderStatus(report.status)
          const item = items.find((row: any) => String(row.id) === String(report.order_item_id))
          return <tr key={report.id}>
            <td>{report.created_at ? formatDate(String(report.created_at)) : '—'}</td>
            <td>{item?.product_name_snapshot ?? report.product_name_snapshot ?? report.order_item_id ?? '—'}</td>
            <td>{report.quantity ?? '—'}</td>
            <td>{report.reason || '—'}</td>
            <td><em className={statusClass(status)}>{statusLabel(status)}</em></td>
            <td>{isOpenReport(status) ? <button type="button" className="admin-small-button" disabled={Boolean(busy)} onClick={() => openDialog({ kind: 'close_stock', label: `Close stock report ${report.id}`, reportId: report.id })}>Close with reason</button> : '—'}</td>
          </tr>
        })}
      </tbody></table></div>
      {items.filter((item: any) => item.seller_id && item.suborder_id).length > 0 && <div className="orders-workspace-toolbar"><small className="admin-copy">Report stock issues against a vendor product; clearing the hold requires a reason too.</small>{items.filter((item: any) => item.seller_id && item.suborder_id).map((item: any) => <div key={item.id} className="admin-action-row"><strong>{item.product_name_snapshot ?? 'Product'}</strong>{item.stock_unavailable_at ? <button type="button" className="admin-small-button" disabled={Boolean(busy)} onClick={() => openDialog({ kind: 'stock_available', label: `Clear stock hold for ${item.product_name_snapshot ?? 'product'}`, itemId: item.id })}>Mark stock arranged</button> : <button type="button" className="admin-small-button" disabled={Boolean(busy)} onClick={() => openDialog({ kind: 'stock_unavailable', label: `Report stock unavailable for ${item.product_name_snapshot ?? 'product'}`, itemId: item.id })}>Report out of stock</button>}</div>)}</div>}
    </div>

    <div className="orders-workspace-section">
      <strong>Vendor pickups &amp; payments</strong>
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Pickup / payment</th><th>Reference</th><th>Status</th><th>Action</th></tr></thead><tbody>
        {pickupRows.length === 0 && payments.length === 0 ? <tr><td colSpan={4}>No vendor pickups or payments recorded.</td></tr> : <>
          {pickupRows.map((pickup: any, index: number) => {
            const status = normalizeOrderStatus(pickup.pickup_status ?? pickup.status)
            return <tr key={pickup.id ?? `pickup-${index}`}><td>Vendor pickup</td><td>{pickup.shop_name ?? pickup.seller_id ?? pickup.id ?? '—'}</td><td><em className={statusClass(status)}>{statusLabel(status)}</em></td><td>{isReadyPickup(status) ? <button type="button" className="admin-small-button" disabled={Boolean(busy)} onClick={() => void (async () => {
              setBusy('pickup-' + pickup.id)
              try { await markAdminVendorPickedUp(String(pickup.id), createAdminIdempotencyKey('vendor-pickup')); push('Vendor pickup marked collected.', 'success'); onChanged() }
              catch (cause) { push(cause instanceof Error ? cause.message : 'Vendor pickup could not be collected.', 'error') }
              finally { setBusy(null) }
            })()}>Confirm collected</button> : '—'}</td></tr>
          })}
          {payments.map((payment: any, index: number) => <tr key={payment.id ?? `payment-${index}`}><td>Payment</td><td>{payment.provider ?? payment.method ?? payment.id ?? '—'}</td><td><em className={statusClass(normalizeOrderStatus(payment.status))}>{statusLabel(payment.status)}</em></td><td><small className="admin-copy">Existing record only</small></td></tr>)}
        </>}
      </tbody></table></div>
      {normalizeOrderStatus(management.payment_method) === 'cod' && normalizeOrderStatus(management.payment_status) !== 'paid' && <small className="admin-copy">COD collection updates the existing pending payment from the Orders workspace; no new payment record is created.</small>}
    </div>

    {dialog && <div className="admin-modal-backdrop food-timing-backdrop" role="presentation"><section className="admin-modal food-timing-modal" role="dialog" aria-modal="true" aria-labelledby="lifecycle-dialog-title"><div className="food-timing-top"><div className="food-timing-icon"><ClipboardList size={22}/></div><button type="button" className="admin-icon-button" aria-label="Close lifecycle dialog" disabled={Boolean(busy)} onClick={() => setDialog(null)}><X size={18}/></button></div><p className="admin-kicker">ORDER LIFECYCLE</p><h3 id="lifecycle-dialog-title">{dialog.label}</h3>
      {(dialog.kind === 'transition_order' || dialog.kind === 'transition_suborder') && <label className="food-timing-field"><span>Target status <strong>*</strong></span><select value={target} onChange={(event) => setTarget(event.target.value)}>{(dialog.targets ?? []).map((option) => <option key={option} value={option}>{statusLabel(option)}</option>)}</select></label>}
      {dialog.kind === 'customer_confirmation' && <label className="food-timing-field"><span>Customer outcome <strong>*</strong></span><select value={confirmationOutcome} onChange={(event) => setConfirmationOutcome(event.target.value as typeof confirmationOutcome)}><option value="confirmed">Confirmed</option><option value="declined">Declined</option><option value="not_reachable">Not reachable</option></select></label>}
      {(dialog.kind === 'platform_acceptance' || dialog.kind === 'platform_decline') && <p className="admin-copy">This decision applies only to this PLATFORM fulfilment group. The customer confirmation and other Suborders remain independent.</p>}
      {dialog.kind === 'takeover' && <>
        <label className="food-timing-field"><span>Item to take over <strong>*</strong></span><select value={takeoverItemId} onChange={(event) => setTakeoverItemId(event.target.value)}><option value="">Select an item</option>{takeableItems.map((item: any) => <option key={item.id} value={item.id}>{item.product_name_snapshot ?? 'Product'} · {Number(item.remaining_quantity ?? item.quantity ?? 0)} remaining</option>)}</select></label>
        <label className="food-timing-field"><span>Quantity <strong>*</strong></span><input type="number" min={1} max={99} value={takeoverQuantity} onChange={(event) => setTakeoverQuantity(event.target.value)} /></label>
        <label className="food-timing-field"><span>Source reference <strong>*</strong></span><input value={sourceReference} onChange={(event) => setSourceReference(event.target.value)} placeholder="Supplier invoice, warehouse bin or confirmed source" /></label>
        <label className="food-timing-field"><span>Source product id <strong>*</strong></span><input value={sourceProductId} onChange={(event) => { setSourceProductId(event.target.value); setTakeoverQuote(null) }} placeholder="UUID of the confirmed source product" /></label>
        <label className="food-timing-field"><span>Source variant id</span><input value={sourceVariantId} onChange={(event) => { setSourceVariantId(event.target.value); setTakeoverQuote(null) }} placeholder="Optional variant UUID" /></label>
        <button type="button" className="admin-small-button" disabled={!sourceProductId.trim() || quoteBusy} onClick={() => void loadTakeoverQuote()}>{quoteBusy ? 'Quoting…' : 'Load quoted price'}</button>
        {takeoverQuote && <p className="admin-copy">{String(takeoverQuote.product_name ?? 'Source')} · {String(takeoverQuote.sku ?? '')} · quoted {String(takeoverQuote.unit_price ?? '')} {String(takeoverQuote.currency ?? '')}</p>}
        <label className="food-timing-field"><span>Sourcing cost <strong>*</strong></span><input type="number" min={0} step="0.01" value={sourcingCost} onChange={(event) => setSourcingCost(event.target.value)} /></label>
        <label className="food-timing-field"><span>Selling price <strong>*</strong></span><input type="number" min={0} step="0.01" value={sellingPrice} onChange={(event) => setSellingPrice(event.target.value)} /></label>
      </>}
      <label className="food-timing-field"><span>{dialog.kind === 'consolidate' ? 'Consolidation note' : dialog.kind === 'customer_confirmation' ? 'Note' : 'Reason'} <strong>*</strong></span><textarea rows={4} minLength={3} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Record why this change is being made" /></label>
      {error && <p role="alert" className="admin-copy">{error}</p>}
      <div className="food-timing-actions"><button type="button" className="admin-button admin-button--outline" disabled={Boolean(busy)} onClick={() => setDialog(null)}>Cancel</button><button type="button" className="admin-button food-timing-submit" disabled={Boolean(busy) || reason.trim().length < 3 || (dialog.kind === 'takeover' && (!takeoverItemId || !sourceProductId.trim() || !sourceReference.trim() || !sourcingCost.trim() || !sellingPrice.trim()))} onClick={() => void submitDialog()}>{busy ? 'Saving…' : 'Save change'}</button></div>
    </section></div>}
  </>
}

function Orders() {
  const { push } = useToast(); const navigate = useNavigate(); const [items, setItems] = useState<(AdminOrder & { vendor_names: string[]; has_food_items: boolean })[]>([]); const [confirmationTarget, setConfirmationTarget] = useState<(AdminOrder & { vendor_names: string[]; has_food_items: boolean }) | null>(null); const [deliveryDate, setDeliveryDate] = useState(new Date().toLocaleDateString('en-CA')); const [deliveryStart, setDeliveryStart] = useState(''); const [deliveryEnd, setDeliveryEnd] = useState(''); const [deliveryNote, setDeliveryNote] = useState(''); const [confirmationDetails, setConfirmationDetails] = useState<Awaited<ReturnType<typeof getAdminOrderDetail>>[]>([]); const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]); const [readyItemIds, setReadyItemIds] = useState<string[]>([]); const [defaultDeliveryFee, setDefaultDeliveryFee] = useState(0); const [existingDeliveryBatchOrderIds, setExistingDeliveryBatchOrderIds] = useState<string[]>([]); const [deliveryFeeOverride, setDeliveryFeeOverride] = useState(''); const [feeAdjustmentReason, setFeeAdjustmentReason] = useState(''); const [confirmationLoading, setConfirmationLoading] = useState(false); const [search, setSearch] = useState(''); const [status, setStatus] = useState('all'); const [vendorId, setVendorId] = useState('all'); const [vendors, setVendors] = useState<AdminOrderVendor[]>([]); const [sort, setSort] = useState('created_at.desc'); const [page, setPage] = useState(0); const [pageSize, setPageSize] = useState(12); const [total, setTotal] = useState(0); const [error, setError] = useState<string | null>(null); const [loading, setLoading] = useState(true); const [updatingIds, setUpdatingIds] = useState<string[]>([]); const [deliveryCollectionTarget, setDeliveryCollectionTarget] = useState<(AdminOrder & { vendor_names: string[]; has_food_items: boolean }) | null>(null); const [deliveryCollectionItems, setDeliveryCollectionItems] = useState<{ id: string; name: string; quantity: number; amount: string }[]>([]); const [deliveryCollectionUnpaid, setDeliveryCollectionUnpaid] = useState(false); const [deliveryCollectionReason, setDeliveryCollectionReason] = useState('')
  const [driverAssignments, setDriverAssignments] = useState<Record<string, { driver_name: string; driver_phone: string; assignment_status: string; delivery_batch_number: string | null; products: { name: string; quantity: number }[] }[]>>({})
  const [driverAssignmentError, setDriverAssignmentError] = useState<string | null>(null)
  const [driverCashByOrder, setDriverCashByOrder] = useState<Record<string, any>>({})
  const [driverCashLoaded, setDriverCashLoaded] = useState(false)
  const [orderHasReadyBatch, setOrderHasReadyBatch] = useState<Record<string, boolean>>({})
  const [workflowCounts, setWorkflowCounts] = useState<Record<string, number | null>>({ all: null, pending: null, pending_confirmation: null, waiting_vendor: null, ready_for_dispatch: null, ready_for_delivery: null, shipped: null, out_for_delivery: null, partially_delivered: null })
  const [workflowCountsLoading, setWorkflowCountsLoading] = useState(true)
  const [workflowCountRevision, setWorkflowCountRevision] = useState(0)
  const [expandedFulfilmentOrderId, setExpandedFulfilmentOrderId] = useState<string | null>(null)
  const [orderPickupRows, setOrderPickupRows] = useState<Record<string, any[]>>({})
  const [orderPickupErrors, setOrderPickupErrors] = useState<Record<string, string>>({})
  const [fulfilmentLoading, setFulfilmentLoading] = useState<Record<string, boolean>>({})
  const [approvedOrderDrivers, setApprovedOrderDrivers] = useState<any[]>([])
  const [orderDriverChoice, setOrderDriverChoice] = useState<Record<string, string>>({})
  const [fulfilmentBusy, setFulfilmentBusy] = useState<string | null>(null)
  const [combinedCandidates, setCombinedCandidates] = useState<Record<string, any[]>>({})
  const [combinedSelections, setCombinedSelections] = useState<Record<string, string[]>>({})
  const [combinedBatches, setCombinedBatches] = useState<Record<string, string>>({})
  const [orderDetailRows, setOrderDetailRows] = useState<Record<string, any[]>>({})
  const [followupItemSelections, setFollowupItemSelections] = useState<Record<string, string[]>>({})
  const [followupDeliveryDates, setFollowupDeliveryDates] = useState<Record<string, string>>({})
  const [followupDeliveryStarts, setFollowupDeliveryStarts] = useState<Record<string, string>>({})
  const [followupDeliveryEnds, setFollowupDeliveryEnds] = useState<Record<string, string>>({})
  const [cancelItemTarget, setCancelItemTarget] = useState<{ orderId: string; item: any } | null>(null)
  const [cancelItemReason, setCancelItemReason] = useState('')
  const [cancelItemBusy, setCancelItemBusy] = useState(false)
  const [cancelItemResult, setCancelItemResult] = useState<any>(null)
  const [overdueVendorRows, setOverdueVendorRows] = useState<any[]>([])
  const [overdueVendorError, setOverdueVendorError] = useState<string | null>(null)
  const [waitedOverdueRows, setWaitedOverdueRows] = useState<string[]>([])
  const [orderManagementRows, setOrderManagementRows] = useState<Record<string, AdminOrderManagement | null>>({})
  const loadRequestRef = useRef(0)
  const load = (quiet = false) => {
    const requestId = ++loadRequestRef.current
    if (!quiet) setLoading(true)
    setDriverCashLoaded(false)
    setDriverCashByOrder({})
    setError(null)
    void (async () => {
      const result = await listAdminOrders(search, status, page, pageSize, sort, vendorId)
      if (requestId !== loadRequestRef.current) return
      setItems(result.items)
      setTotal(result.count)
      const orderIds = result.items.map((order) => order.id)
      if (!orderIds.length) {
        setDriverAssignments({})
        setDriverCashByOrder({})
        setDriverCashLoaded(true)
        setDriverAssignmentError(null)
        return
      }
      try {
        const client = getAdminClient() as any
        const [assignmentResult, productResult] = await Promise.all([
          client.rpc('admin_list_order_driver_assignments_v2', { p_order_ids: orderIds }),
          client.from('order_items').select('order_id, product_name_snapshot, quantity').in('order_id', orderIds).limit(10000)
        ])
        if (requestId !== loadRequestRef.current) return
        if (assignmentResult.error) throw new Error(assignmentResult.error.message)
        if (productResult.error) throw new Error(productResult.error.message)
        const productsByOrder = new Map<string, { name: string; quantity: number }[]>()
        for (const item of productResult.data ?? []) {
          const rows = productsByOrder.get(item.order_id) ?? []
          rows.push({ name: item.product_name_snapshot || 'Product', quantity: Number(item.quantity) || 0 })
          productsByOrder.set(item.order_id, rows)
        }
        const nextAssignments: Record<string, { driver_name: string; driver_phone: string; assignment_status: string; delivery_batch_number: string | null; products: { name: string; quantity: number }[] }[]> = {}
        for (const assignment of assignmentResult.data ?? []) {
          if (assignment.assignment_status === 'cancelled') continue
          const rows = nextAssignments[assignment.order_id] ?? []
          rows.push({
            driver_name: assignment.driver_name || 'Driver',
            driver_phone: assignment.driver_phone || '',
            assignment_status: assignment.assignment_status,
            delivery_batch_number: assignment.delivery_batch_number ?? null,
            products: productsByOrder.get(assignment.order_id) ?? []
          })
          nextAssignments[assignment.order_id] = rows
        }
        setDriverAssignments(nextAssignments)
        // Driver COD is recorded on the delivery assignment. Keep it separate
        // from admin reconciliation so the Orders page never asks to record it twice.
        const cashResult = await client.rpc('admin_list_driver_cash_reconciliation')
        if (requestId !== loadRequestRef.current) return
        setDriverCashLoaded(!cashResult.error)
        if (!cashResult.error) {
          const cashByOrder: Record<string, any[]> = {}
          for (const row of cashResult.data ?? []) cashByOrder[row.order_id] = [...(cashByOrder[row.order_id] ?? []), row]
          setDriverCashByOrder(cashByOrder)
        }
        setDriverAssignmentError(null)
      } catch (cause) {
        if (requestId !== loadRequestRef.current) return
        setDriverAssignments({})
        setDriverCashByOrder({})
        setDriverCashLoaded(false)
        setDriverAssignmentError(cause instanceof Error ? cause.message : 'Rider assignments could not be loaded.')
      }
    })().catch((cause: unknown) => {
      if (requestId === loadRequestRef.current) setError(cause instanceof Error ? cause.message : 'Orders could not be loaded.')
    }).finally(() => {
      if (requestId === loadRequestRef.current) setLoading(false)
    })
  }
  const refreshOrders = (quiet = false) => { load(quiet); setWorkflowCountRevision((revision) => revision + 1) }
  const refreshOrdersRef = useRef(refreshOrders)
  refreshOrdersRef.current = refreshOrders
  useEffect(load, [search, status, vendorId, sort, page, pageSize]); useAutoRefresh(load)
  useEffect(() => {
    let current = true
    setWorkflowCountsLoading(true)
    const stages = ['all', 'pending', 'pending_confirmation', 'waiting_vendor', 'ready_for_dispatch', 'ready_for_delivery', 'shipped', 'out_for_delivery', 'partially_delivered']
    void Promise.all(stages.map(async (stage) => [stage, await countAdminOrdersByWorkflow(stage, vendorId)] as const))
      .then((entries) => { if (current) { setWorkflowCounts(Object.fromEntries(entries)); setWorkflowCountsLoading(false) } })
      .catch(() => { if (current) { setWorkflowCounts({}); setWorkflowCountsLoading(false) } })
    return () => { current = false }
  }, [vendorId, workflowCountRevision])
  useEffect(() => { void listAdminOrderVendors().then(setVendors).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Vendors could not be loaded.')) }, [])
  async function loadOverdueVendors() {
    try { const { data, error } = await (getAdminClient() as any).rpc('admin_list_overdue_vendor_pickups'); if (error) throw new Error(error.message); setOverdueVendorRows(data ?? []); setOverdueVendorError(null) }
    catch (cause) { setOverdueVendorError(cause instanceof Error ? cause.message : 'Late vendor pickups could not be loaded.') }
  }
  useEffect(() => { void loadOverdueVendors(); const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void loadOverdueVendors() }, 60000); return () => window.clearInterval(timer) }, [])
  const loadOverdueVendorsRef = useRef(loadOverdueVendors)
  loadOverdueVendorsRef.current = loadOverdueVendors
  useEffect(() => {
    let active = true
    let refreshTimer: number | null = null
    const scheduleRefresh = () => {
      if (!active) return
      if (refreshTimer !== null) window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null
        refreshOrdersRef.current(true)
        void loadOverdueVendorsRef.current()
      }, 250)
    }
    const channel = getAdminClient().channel('admin-order-delivery-center-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'order_items' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vendor_order_pickups' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'delivery_batches' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'delivery_batch_orders' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'delivery_batch_items' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'driver_assignments' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'driver_assignment_history' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'driver_delivery_events' }, scheduleRefresh)
      .subscribe()
    return () => {
      active = false
      if (refreshTimer !== null) window.clearTimeout(refreshTimer)
      void getAdminClient().removeChannel(channel)
    }
  }, [])
  useEffect(() => {
    let active = true
    let socketRefreshTimer: number | null = null
    const onRealtime = (event: Event) => {
      if (!active) return
      const detail = (event as CustomEvent<{ name?: string }>).detail
      if (!detail?.name) return
      if (![
        'admin.order.created',
        'admin.order.updated',
        'admin.order.status.changed',
        'admin.vendor.order.updated',
      ].includes(detail.name)) return
      if (socketRefreshTimer !== null) window.clearTimeout(socketRefreshTimer)
      socketRefreshTimer = window.setTimeout(() => {
        refreshOrdersRef.current(true)
        void loadOverdueVendorsRef.current()
      }, 150)
    }
    window.addEventListener('jtbazar-admin-realtime', onRealtime)
    return () => {
      active = false
      if (socketRefreshTimer !== null) window.clearTimeout(socketRefreshTimer)
      window.removeEventListener('jtbazar-admin-realtime', onRealtime)
    }
  }, [])
  async function openCancelItem(orderId: string, item: any) { setCancelItemTarget({ orderId, item }); setCancelItemReason(''); setCancelItemResult(null) }
  async function confirmCancelItem() {
    if (!cancelItemTarget || cancelItemBusy) return
    const reason = cancelItemReason.trim()
    if (reason.length < 3) { push('Customer ke liye cancellation ki wajah kam az kam 3 characters honi chahiye.', 'error'); return }
    setCancelItemBusy(true)
    try {
      const result = await cancelAdminOrderItem(cancelItemTarget.item.id, {
        reason,
        idempotencyKey: createAdminIdempotencyKey('item-cancel'),
      })
      setCancelItemResult(result ?? {})
      const detail = await getAdminOrderDetail(cancelItemTarget.orderId)
      setOrderDetailRows(current => ({ ...current, [cancelItemTarget.orderId]: detail.items }))
      refreshOrders(true)
      push('Product cancelled. Order total has been refreshed.', 'success')
    } catch (cause) { push(cause instanceof Error ? cause.message : 'Product could not be cancelled.', 'error') }
    finally { setCancelItemBusy(false) }
  }
  async function openOrderConfirmation(order: AdminOrder & { vendor_names: string[]; has_food_items: boolean }) {
    setConfirmationTarget(order)
    setConfirmationLoading(true)
    setConfirmationDetails([])
    setExistingDeliveryBatchOrderIds([])
    setSelectedOrderIds([order.id])
    setReadyItemIds([])
    setDeliveryNote('')
    setFeeAdjustmentReason('')
    setDeliveryFeeOverride('')
    const date = new Date()
    if (!order.has_food_items) date.setDate(date.getDate() + 7)
    setDeliveryDate(date.toLocaleDateString('en-CA'))
    setDeliveryStart('09:00')
    setDeliveryEnd('21:00')
    try {
      const [related, settings] = await Promise.all([findCustomerDeliveryOrders(order.id), getAdminStoreSettings()])
      setDefaultDeliveryFee(settings.free_delivery_enabled ? 0 : Number(settings.delivery_fee))
      const rows = [order, ...related]
      const [details, batchRows] = await Promise.all([Promise.all(rows.map((row) => getAdminOrderDetail(row.id))), Promise.all(related.map((row) => listOrderDeliveryBatches(row.id)))])
      setExistingDeliveryBatchOrderIds(related.filter((_, index) => batchRows[index].some((batch: any) => batch.status === 'scheduled')).map((row) => row.id))
      const automaticallyReadyIds = details.flatMap((detail) => detail.items
        .filter((item: any) => item.delivery_status === 'pending'
          && item.vendor_fulfillment_status !== 'cancelled'
          && (item.seller_id == null || (item.vendor_fulfillment_status === 'ready' && item.vendor_pickup_status === 'picked_up')))
        .map((item: any) => item.id))
      setReadyItemIds(automaticallyReadyIds)
      setConfirmationDetails(details)
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Customer orders could not be loaded for delivery confirmation.', 'error')
      setConfirmationTarget(null)
    } finally { setConfirmationLoading(false) }
  }
  async function confirmSelectedOrders() {
    if (!confirmationTarget || confirmationLoading) return
    if (!selectedOrderIds.includes(confirmationTarget.id)) { push('The order being confirmed must remain selected.', 'error'); return }
    const selectedDetails = confirmationDetails.filter((detail) => selectedOrderIds.includes(detail.order.id))
    const selectedHasFoodItems = selectedDetails.some((detail) => detail.items.some((item: any) => (item.vendor_fulfillment_status as string) !== 'cancelled' && (/food|grocery/i.test(item.product_category_name ?? '') || Boolean(item.food_product_type))))
    if (selectedHasFoodItems && (!deliveryDate || !deliveryStart || !deliveryEnd || deliveryEnd <= deliveryStart)) { push('Food orders require a valid delivery date and time window.', 'error'); return }
    const selectedItems = selectedDetails.flatMap((detail) => detail.items.map((item) => item.id))
    if (readyItemIds.some((id) => !selectedItems.includes(id))) { push('Ready products must belong to the selected orders.', 'error'); return }
    if (selectedDetails.some((detail) => detail.items.some((item: any) => (item.vendor_fulfillment_status as string) !== 'cancelled' && readyItemIds.includes(item.id) && item.seller_id && item.vendor_pickup_status !== 'picked_up'))) { push('A vendor product can only be scheduled after JTBazar confirms collection from the vendor.', 'error'); return }
    const override = deliveryFeeOverride.trim() === '' ? null : Number(deliveryFeeOverride)
    if (override !== null && (!Number.isFinite(override) || override < 0)) { push('Enter a valid delivery fee of zero or more.', 'error'); return }
    if (override !== null && override !== defaultDeliveryFee && !feeAdjustmentReason.trim()) { push('Add a reason when changing or waiving the standard delivery fee.', 'error'); return }
    setConfirmationLoading(true)
    setUpdatingIds((current) => [...new Set([...current, ...selectedOrderIds])])
    try {
      const result = await confirmOrdersWithDeliveryBatch({
        order_ids: [confirmationTarget.id, ...selectedOrderIds.filter((id) => id !== confirmationTarget.id)],
        email_order_ids: confirmationDetails.filter((detail) => selectedOrderIds.includes(detail.order.id) && detail.order.order_status === 'pending').map((detail) => detail.order.id),
        ready_item_ids: readyItemIds,
        expected_delivery_date: selectedHasFoodItems ? deliveryDate : null,
        delivery_window_start: selectedHasFoodItems ? deliveryStart : null,
        delivery_window_end: selectedHasFoodItems ? deliveryEnd : null,
        delivery_note: deliveryNote,
        delivery_fee_override: override,
        fee_adjustment_reason: feeAdjustmentReason.trim() || null,
        idempotencyKey: createAdminIdempotencyKey('order-confirm-batch'),
      })
      setItems((current) => current.map((row) => selectedOrderIds.includes(row.id) && row.order_status === 'pending' ? { ...row, order_status: 'confirmed' } : row))
      setConfirmationTarget(null)
      setConfirmationDetails([])
      push(result.emailSent ? `Delivery batch ${result.batchId.slice(0, 8)} created. Selected orders remain separate; customer emails sent.` : `Delivery batch ${result.batchId.slice(0, 8)} created. Some customer emails could not be sent.`, result.emailSent ? 'success' : 'error')
      refreshOrders(true)
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Orders could not be confirmed into a delivery batch.', 'error')
    } finally {
      setConfirmationLoading(false)
      setUpdatingIds((current) => current.filter((id) => !selectedOrderIds.includes(id)))
    }
  }
  function toggleConfirmationOrder(orderId: string, checked: boolean) {
    setSelectedOrderIds((current) => checked ? [...new Set([...current, orderId])] : current.filter((id) => id !== orderId && id !== confirmationTarget?.id))
    if (checked && existingDeliveryBatchOrderIds.includes(orderId)) setDeliveryFeeOverride('')
    if (!checked) {
      const detail = confirmationDetails.find((row) => row.order.id === orderId)
      const ids = new Set(detail?.items.filter((item: any) => (item.vendor_fulfillment_status as string) !== 'cancelled').map((item) => item.id) ?? [])
      setReadyItemIds((current) => current.filter((id) => !ids.has(id)))
    }
  }
  function toggleReadyItem(itemId: string, checked: boolean) {
    setReadyItemIds((current) => checked ? [...new Set([...current, itemId])] : current.filter((id) => id !== itemId))
  }
  async function openDeliveryCollection(order: AdminOrder & { vendor_names: string[]; has_food_items: boolean }) {
    try {
      const detail = await getAdminOrderDetail(order.id)
      const activeItems = detail.items.filter((item: any) => (item.vendor_fulfillment_status as string) !== 'cancelled' && item.delivery_status !== 'cancelled')
      setDeliveryCollectionItems(activeItems.map((item: any) => ({ id: item.id, name: item.product_name_snapshot, quantity: Number(item.quantity), amount: String(Number(item.line_total ?? Number(item.unit_price) * Number(item.quantity))) })))
      setDeliveryCollectionUnpaid(false)
      setDeliveryCollectionReason('')
      setDeliveryCollectionTarget(order)
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Order items could not be loaded for COD collection.', 'error')
    }
  }
  async function confirmDeliveryCollection() {
    if (!deliveryCollectionTarget || updatingIds.includes(deliveryCollectionTarget.id)) return
    const amounts = deliveryCollectionItems.map((item) => ({ id: item.id, amount: Number(item.amount) }))
    if (amounts.some((item) => !Number.isFinite(item.amount) || item.amount < 0)) { push('Enter a valid amount for every product.', 'error'); return }
    const order = deliveryCollectionTarget
    const collected = amounts.reduce((sum, item) => sum + item.amount, 0)
    const orderTotal = Number(order.total)
    const isPartialCollection = collected < orderTotal - 0.01
    if (collected > orderTotal + 0.01) { push(`Collected amount cannot exceed order total PKR ${orderTotal.toLocaleString('en-PK')}.`, 'error'); return }
    if (isPartialCollection && !deliveryCollectionUnpaid) { push('Tick “Allow unpaid balance” to deliver this order with an outstanding amount.', 'error'); return }
    if (isPartialCollection && !deliveryCollectionReason.trim()) { push('A reason is required when the collected amount is less than the order total.', 'error'); return }
    setUpdatingIds((current) => [...current, order.id])
    let noteSaved = true
    try {
      const result = await saveDeliveryCollection(order.id, amounts, createAdminIdempotencyKey('cod-collection'))
      const persistedStatus = normalizeOrderStatus(result?.order_payment_status)
      // Reflect only the status returned by the central COD endpoint; never infer
      // or fabricate a payment locally.
      if (persistedStatus) setItems((current: (AdminOrder & { vendor_names: string[]; has_food_items: boolean })[]) => current.map((row) => row.id === order.id ? { ...row, payment_status: persistedStatus as AdminOrder['payment_status'] } : row))
      if (isPartialCollection) {
        try {
          await addOrderNote(order.id, `Partial cash collection: PKR ${collected.toLocaleString('en-PK')} received out of PKR ${orderTotal.toLocaleString('en-PK')}. Outstanding: PKR ${(orderTotal - collected).toLocaleString('en-PK')}. Reason: ${deliveryCollectionReason.trim()}`)
        } catch { noteSaved = false }
      }
      setDeliveryCollectionTarget(null)
      const replayNote = result?.replayed ? ' This was already recorded; no duplicate payment was created.' : ''
      const statusNote = persistedStatus ? ` Payment status: ${statusLabel(persistedStatus)}.` : ''
      const noteWarning = noteSaved ? '' : ' The partial-collection note could not be saved; refresh and add it manually.'
      push(`COD collection saved.${statusNote}${replayNote}${noteWarning} Delivery and customer notification are handled by the delivery workflow.`, noteSaved ? 'success' : 'error')
    } catch (cause) { push(cause instanceof Error ? cause.message : 'Delivery collection could not be saved.', 'error') }
    finally { setUpdatingIds((current) => current.filter((id) => id !== order.id)) }
  }
  async function confirmDriverCashReceived(order: AdminOrder & { vendor_names: string[]; has_food_items: boolean }, cash: any) {
    if (!cash?.assignment_id || cash.collected_amount == null || cash.reconciled_at || updatingIds.includes(order.id)) return
    const collectedAmount = Number(cash.collected_amount)
    if (!Number.isFinite(collectedAmount) || collectedAmount < 0) { push('Driver recorded an invalid cash amount. Refresh and verify it first.', 'error'); return }
    const orderTotal = Number(order.total)
    if (!window.confirm(`Confirm that you have physically received PKR ${collectedAmount.toLocaleString('en-PK')} from ${cash.driver_name || 'the driver'} for order ${order.order_number}? The cash record will be reconciled. Payment becomes Paid only when the reconciled amount equals the full order total of PKR ${orderTotal.toLocaleString('en-PK')}.`)) return
    setUpdatingIds((current) => [...current, order.id])
    try {
      const { error } = await (getAdminClient() as any).rpc('admin_reconcile_driver_cash', {
        p_assignment_id: cash.assignment_id,
        p_amount: collectedAmount,
        p_note: 'Admin physically received COD cash from driver.',
      })
      if (error) throw new Error(error.message)
      await addOrderNote(order.id, `Admin confirmed physical receipt of PKR ${collectedAmount.toLocaleString('en-PK')} COD cash from ${cash.driver_name || 'driver'}.`)
      push(collectedAmount >= orderTotal - 0.01
        ? 'Cash receipt confirmed. Payment status updated to Paid.'
        : `Cash receipt of PKR ${collectedAmount.toLocaleString('en-PK')} confirmed. Remaining balance stays unpaid.`, 'success')
      refreshOrders(true)
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Cash receipt could not be confirmed.', 'error')
    } finally {
      setUpdatingIds((current) => current.filter((id) => id !== order.id))
    }
  }
  async function rejectPendingOrder(order: AdminOrder & { vendor_names: string[]; has_food_items: boolean }) {
    if (order.order_status !== 'pending' || updatingIds.includes(order.id)) return
    if (!window.confirm(`Reject order ${order.order_number}? The customer will receive an email update.`)) return
    setUpdatingIds((current) => [...current, order.id])
    const previousStatus = order.order_status
    setItems((current) => status === 'pending' ? current.filter((item) => item.id !== order.id) : current.map((item) => item.id === order.id ? { ...item, order_status: 'cancelled' } : item))
    if (status === 'pending') setTotal((current) => Math.max(0, current - 1))
    try {
      await rejectAdminOrder(order.id, createAdminIdempotencyKey('order-reject'))
      push('Order rejected. Customer email notification requested.', 'success')
    } catch (cause) {
      setItems((current) => mergeRowsById(current, [{ ...order, order_status: previousStatus }]))
      if (status === 'pending') setTotal((current) => current + 1)
      push(cause instanceof Error ? cause.message : 'Order could not be rejected.', 'error')
    } finally {
      setUpdatingIds((current) => current.filter((id) => id !== order.id))
    }
  }
  async function resolveOverdueOrderId(row: any): Promise<string> { if (row.order_id || row.id) return String(row.order_id ?? row.id); const { data, error } = await (getAdminClient() as any).from('orders').select('id').eq('order_number', row.order_number).maybeSingle(); if (error) throw new Error(error.message); if (!data?.id) throw new Error('Order could not be found for this overdue pickup.'); return String(data.id) }
  async function sendOverdueReadyItems(row: any) { try { const orderId = await resolveOverdueOrderId(row); navigate('/admin/orders/' + orderId) } catch (cause) { push(cause instanceof Error ? cause.message : 'Could not open the follow-up delivery flow.', 'error') } }
  async function loadOrderFulfilment(orderId: string, quiet = false) {
    setFulfilmentLoading(current => ({ ...current, [orderId]: true }))
    setOrderPickupErrors(current => { const next = { ...current }; delete next[orderId]; return next })
    try {
      const [detail, driversResult, deliveryBatches, cashResult, management] = await Promise.all([
        getAdminOrderDetail(orderId),
        (getAdminClient() as any).rpc('admin_list_approved_drivers'),
        listOrderDeliveryBatches(orderId),
        (getAdminClient() as any).rpc('admin_list_driver_cash_reconciliation'),
        getAdminOrderManagement(orderId).catch(() => null),
      ])
      if (driversResult.error) throw new Error('Approved drivers could not be loaded: ' + driversResult.error.message)
      // Refresh driver COD at the moment the order workspace opens so cash
      // recorded in the rider app is visible here without relying on stale page state.
      if (cashResult.error) {
        setDriverCashLoaded(false)
      } else {
        const cashByOrder: Record<string, any[]> = {}
        for (const row of cashResult.data ?? []) cashByOrder[row.order_id] = [...(cashByOrder[row.order_id] ?? []), row]
        setDriverCashByOrder(current => ({ ...current, [orderId]: cashByOrder[orderId] ?? [] }))
        setDriverCashLoaded(true)
      }
      setOrderManagementRows(current => ({ ...current, [orderId]: management }))
      setOrderDetailRows(current => ({ ...current, [orderId]: detail.items }))
      const remainingItemIds = new Set(detail.items.filter((item: any) => !['delivered', 'cancelled'].includes(String(item.delivery_status ?? '').toLowerCase()) && item.vendor_fulfillment_status !== 'cancelled').map((item: any) => String(item.id)))
      setOrderHasReadyBatch(current => ({ ...current, [orderId]: remainingItemIds.size > 0 && deliveryBatches.some((batch: any) => batch.status === 'scheduled' && (batch.delivery_batch_items ?? []).some((batchItem: any) => remainingItemIds.has(String(batchItem.order_item_id)))) }))
      setApprovedOrderDrivers(driversResult.data ?? [])
      const hasVendorItems = detail.items.some((item: any) => Boolean(item.seller_id) && item.vendor_fulfillment_status !== 'cancelled')
      if (hasVendorItems) {
        try {
          const pickups = await listAdminVendorPickups(orderId)
          setOrderPickupRows(current => ({ ...current, [orderId]: pickups }))
          setOrderPickupErrors(current => { const next = { ...current }; delete next[orderId]; return next })
        } catch (cause) {
          setOrderPickupRows(current => ({ ...current, [orderId]: [] }))
          setOrderPickupErrors(current => ({ ...current, [orderId]: cause instanceof Error ? cause.message : 'Vendor pickup information could not be loaded.' }))
        }
      } else {
        setOrderPickupRows(current => ({ ...current, [orderId]: [] }))
        setOrderPickupErrors(current => { const next = { ...current }; delete next[orderId]; return next })
      }
      if (!combinedCandidates[orderId]) {
        try {
          const candidates = await findCustomerDeliveryOrders(orderId)
          setCombinedCandidates(current => ({ ...current, [orderId]: candidates.filter((candidate: any) => ['confirmed', 'partially_delivered'].includes(candidate.order_status) && candidate.id !== orderId) }))
          setCombinedSelections(current => ({ ...current, [orderId]: [orderId] }))
        } catch (cause) {
          if (!quiet) push(cause instanceof Error ? 'Other customer orders could not be loaded: ' + cause.message : 'Other customer orders could not be loaded.', 'error')
          setCombinedCandidates(current => ({ ...current, [orderId]: [] }))
        }
      }
    } catch (cause) {
      if (!quiet) push(cause instanceof Error ? cause.message : 'Order fulfilment could not be loaded.', 'error')
    } finally {
      setFulfilmentLoading(current => ({ ...current, [orderId]: false }))
    }
  }
  async function toggleOrderFulfilment(orderId: string) {
    if (expandedFulfilmentOrderId === orderId) { setExpandedFulfilmentOrderId(null); return }
    setExpandedFulfilmentOrderId(orderId)
    await loadOrderFulfilment(orderId)
  }
  async function collectOrderVendorPickup(orderId: string, pickupId: string) {
    setFulfilmentBusy(pickupId)
    let collectionSaved = false
    try {
      await markAdminVendorPickedUp(pickupId, createAdminIdempotencyKey('vendor-pickup'))
      collectionSaved = true
      const selectedPickup = (orderPickupRows[orderId] ?? []).find((pickup: any) => pickup.pickup_id === pickupId)
      const pickedSellerId = selectedPickup?.seller_id ? String(selectedPickup.seller_id) : null
      setOrderPickupRows(current => ({ ...current, [orderId]: (current[orderId] ?? []).map((pickup: any) => pickup.pickup_id === pickupId ? { ...pickup, pickup_status: 'picked_up' } : pickup) }))
      if (pickedSellerId) setOrderDetailRows(current => ({ ...current, [orderId]: (current[orderId] ?? []).map((item: any) => String(item.seller_id ?? '') === pickedSellerId ? { ...item, vendor_pickup_status: 'picked_up' } : item) }))
      const [pickups, detail] = await Promise.all([listAdminVendorPickups(orderId), getAdminOrderDetail(orderId)])
      setOrderPickupRows(current => ({ ...current, [orderId]: pickups }))
      const pickedSellerIds = new Set((pickups as any[]).filter((pickup: any) => pickup.pickup_status === 'picked_up').map((pickup: any) => String(pickup.seller_id)))
      setOrderDetailRows(current => ({ ...current, [orderId]: detail.items.map((item: any) => item.seller_id && pickedSellerIds.has(String(item.seller_id)) ? { ...item, vendor_pickup_status: 'picked_up' } : item) }))
      push('Vendor parcel collection confirmed. You can now continue delivery planning.', 'success')
      refreshOrders(true)
    } catch (cause) {
      push(collectionSaved ? 'Vendor pickup was saved, but order details could not refresh. Use Refresh or reopen this workspace.' : cause instanceof Error ? cause.message : 'Vendor pickup could not be confirmed.', 'error')
      if (collectionSaved) refreshOrders(true)
    } finally { setFulfilmentBusy(null) }
  }
  async function assignOrderDriver(orderId: string) {
    const driverId = orderDriverChoice[orderId]
    if (!driverId) return
    setFulfilmentBusy(orderId)
    try {
      const batches = await listOrderDeliveryBatches(orderId)
      const detail = await getAdminOrderDetail(orderId)
      const remainingItemIds = new Set(detail.items.filter((item: any) => !['delivered', 'cancelled'].includes(String(item.delivery_status ?? '').toLowerCase()) && item.vendor_fulfillment_status !== 'cancelled').map((item: any) => String(item.id)))
      if (remainingItemIds.size === 0) throw new Error('Is order ke tamam products delivered ya cancelled hain. Dobara rider assign nahi ho sakta.')
      const readyBatch = batches.find((batch: any) => batch.status === 'scheduled' && (batch.delivery_batch_items ?? []).some((batchItem: any) => remainingItemIds.has(String(batchItem.order_item_id))))
      if (!readyBatch) throw new Error('Is order ka koi undelivered ready delivery batch nahi mila. Pehle remaining ready products ko batch mein add karein.')
      const { error: rpcError } = await (getAdminClient() as any).rpc('admin_assign_driver_to_delivery_batch', { p_batch_id: readyBatch.batch_id, p_driver_user_id: driverId })
      if (rpcError) throw new Error(rpcError.message)
      push('Driver assigned to the ready delivery batch.', 'success')
      setOrderDriverChoice(current => ({ ...current, [orderId]: '' }))
      refreshOrders(true)
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Driver could not be assigned to this ready batch.', 'error')
    } finally { setFulfilmentBusy(null) }
  }
  async function updateOrderItemStockHold(orderId: string, item: any, unavailable: boolean) {
    const reason = window.prompt(
      unavailable
        ? `Why is ${item.product_name_snapshot} unavailable? This reason is recorded in the order timeline.`
        : `Why is ${item.product_name_snapshot} available again? This reason is recorded in the order timeline.`,
      unavailable ? 'Out of stock after order confirmation. Arrange within 7 days.' : 'Stock arranged and ready for delivery.'
    )?.trim()
    if (!reason || reason.length < 3) { push('Enter a stock reason of at least 3 characters.', 'error'); return }
    setFulfilmentBusy('stock-' + item.id)
    try {
      const idempotencyKey = createAdminIdempotencyKey(unavailable ? 'stock-unavailable' : 'stock-available')
      if (unavailable) await markAdminOrderItemStockUnavailable(item.id, reason, idempotencyKey)
      else await clearAdminOrderItemStockUnavailable(item.id, reason, idempotencyKey)
      await loadOrderFulfilment(orderId, true)
      push(unavailable ? 'Stock hold set. Admin can arrange this product for 7 days.' : 'Stock hold cleared. Product can be scheduled when ready.', 'success')
      refreshOrders(true)
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Stock availability could not be updated.', 'error')
    } finally { setFulfilmentBusy(null) }
  }
  async function scheduleReadyOrderItems(order: AdminOrder & { vendor_names: string[]; has_food_items: boolean }) {
    const selectedIds = followupItemSelections[order.id] ?? []
    const rows = orderDetailRows[order.id] ?? []
    if (!selectedIds.length) { push('Select at least one ready product first.', 'error'); return }
    const selected = rows.filter((item: any) => selectedIds.includes(item.id))
    if (selected.length !== selectedIds.length) { push('Refresh this order and select the products again.', 'error'); return }
    if (selected.some((item: any) => item.stock_unavailable_at)) { push('Stock-hold products cannot enter a delivery batch until the hold is cleared.', 'error'); return }
    if (selected.some((item: any) => item.seller_id && item.vendor_pickup_status !== 'picked_up')) {
      push('Vendor products can only be scheduled after JTBazar confirms collection.', 'error'); return
    }
    const containsFood = selected.some((item: any) => /food|grocery/i.test(item.product_category_name ?? '') || Boolean(item.food_product_type))
    const deliveryDate = followupDeliveryDates[order.id] ?? ''
    const deliveryStart = followupDeliveryStarts[order.id] ?? ''
    const deliveryEnd = followupDeliveryEnds[order.id] ?? ''
    if (containsFood && (!deliveryDate || !deliveryStart || !deliveryEnd || deliveryEnd <= deliveryStart)) {
      push('Food products ke liye valid delivery date aur time window select karein.', 'error'); return
    }
    setFulfilmentBusy('schedule-' + order.id)
    try {
      const batchId = await createFollowupDeliveryBatch({
        order_id: order.id,
        item_ids: selectedIds,
        expected_delivery_date: containsFood ? deliveryDate : null,
        delivery_window_start: containsFood ? deliveryStart : null,
        delivery_window_end: containsFood ? deliveryEnd : null,
        delivery_note: null
      })
      setFollowupItemSelections(current => ({ ...current, [order.id]: [] }))
      const detail = await getAdminOrderDetail(order.id)
      setOrderDetailRows(current => ({ ...current, [order.id]: detail.items }))
      setOrderHasReadyBatch(current => ({ ...current, [order.id]: true }))
      push('Ready products added to delivery batch ' + batchId.slice(0, 8) + '.', 'success')
      refreshOrders(true)
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Ready products could not be added to a delivery batch.', 'error')
    } finally { setFulfilmentBusy(null) }
  }
  function toggleCombinedOrder(orderId: string, candidateId: string, checked: boolean) {
    setCombinedSelections(current => {
      const selected = current[orderId] ?? [orderId]
      return { ...current, [orderId]: checked ? [...new Set([...selected, candidateId])] : selected.filter(id => id !== candidateId) }
    })
  }
  async function createCombinedDelivery(orderId: string) {
    const selected = combinedSelections[orderId] ?? [orderId]
    if (selected.length < 2) { push('Ek rider delivery ke liye kam az kam 2 confirmed orders select karein.', 'error'); return }
    setFulfilmentBusy('combine-' + orderId)
    try {
      const { data, error: rpcError } = await (getAdminClient() as any).rpc('admin_create_combined_driver_batch', { p_order_ids: selected })
      if (rpcError) throw new Error(rpcError.message)
      const batchId = String(data)
      setCombinedBatches(current => ({ ...current, [orderId]: batchId }))
      setOrderHasReadyBatch(current => ({ ...current, [orderId]: true }))
      push('Combined delivery batch ban gaya. Ab isi panel se ek rider assign karein.', 'success')
      refreshOrders(true)
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Orders combine nahi ho sakay. Same customer, same address aur tamam pickups collected hona zaroori hai.', 'error')
    } finally { setFulfilmentBusy(null) }
  }
  async function assignCombinedDelivery(orderId: string) {
    const batchId = combinedBatches[orderId]
    const driverId = orderDriverChoice[orderId]
    if (!batchId || !driverId) return
    setFulfilmentBusy('batch-' + orderId)
    try {
      const { data, error: rpcError } = await (getAdminClient() as any).rpc('admin_assign_driver_to_delivery_batch', { p_batch_id: batchId, p_driver_user_id: driverId })
      if (rpcError) throw new Error(rpcError.message)
      push(`Combined delivery assigned to one rider. ${Number(data) || 0} order(s) included.`, 'success')
      setCombinedBatches(current => { const next = { ...current }; delete next[orderId]; return next })
      setOrderDriverChoice(current => ({ ...current, [orderId]: '' }))
      refreshOrders(true)
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Combined delivery rider assign nahi ho saka. Batch bana hua hai; dobara assign try karein.', 'error')
    } finally { setFulfilmentBusy(null) }
  }
  const deliveryCollectionTotal = deliveryCollectionItems.reduce((sum,item)=>sum+(Number(item.amount)||0),0)
  const deliveryCollectionPartial = !!deliveryCollectionTarget && deliveryCollectionTotal < Number(deliveryCollectionTarget.total) - 0.01
  const orderWorkflowTabs = [
    { value: 'all', label: 'All orders', detail: 'Complete queue' },
    { value: 'pending', label: 'Pending', detail: 'Needs confirmation' },
    { value: 'pending_confirmation', label: 'Pending confirmation', detail: 'Awaiting admin confirmation' },
    { value: 'waiting_vendor', label: 'Vendor pickup', detail: 'Vendor prep & collection' },
    { value: 'ready_for_dispatch', label: 'Ready for dispatch', detail: 'Collected and consolidated' },
    { value: 'ready_for_delivery', label: 'Batch & assign', detail: 'Confirmed / scheduled batch' },
    { value: 'shipped', label: 'In delivery', detail: 'Assigned / on route' },
    { value: 'out_for_delivery', label: 'Out for delivery', detail: 'With rider' },
    { value: 'partially_delivered', label: 'Partial / follow-up', detail: 'Remaining items' },
  ] as const
  return <section className="admin-content orders-page">
    <div className="admin-page-heading orders-heading"><div><p className="admin-kicker">Orders &amp; fulfilment</p><h2>Orders</h2><p className="admin-copy">Move each order through vendor collection, combined delivery, rider assignment and cash collection in order.</p></div></div>
    <ol className="orders-process-guide" aria-label="Order handling sequence">
      <li><span>01</span><div><strong>Vendor pickup</strong><small>Collect vendor parcels first</small></div></li>
      <li><span>02</span><div><strong>Combine orders</strong><small>Join ready items into one batch</small></div></li>
      <li><span>03</span><div><strong>Assign rider</strong><small>Only after a ready batch exists</small></div></li>
      <li><span>04</span><div><strong>Cash collection</strong><small>Reconcile COD after delivery</small></div></li>
    </ol>
    <div className="admin-panel" style={{ marginBottom: 14, borderColor: '#ef4444' }}><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}><strong>Late vendors <span className="admin-nav-badge" style={{ background: '#dc2626', color: '#fff' }}>{overdueVendorRows.length}</span></strong><button type="button" className="admin-button admin-button--outline" onClick={() => void loadOverdueVendors()}>Refresh</button></div>{overdueVendorError && <p role="alert" className="admin-copy">{overdueVendorError}</p>}{overdueVendorRows.length === 0 ? <p className="admin-copy">No overdue vendor pickups.</p> : overdueVendorRows.filter((row: any, index: number) => !waitedOverdueRows.includes(String(row.pickup_id ?? row.order_id ?? `${row.order_number ?? ''}-${row.shop_name ?? ''}-${index}`))).map((row: any, index: number) => <div key={row.pickup_id ?? row.order_id ?? index} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, padding: '10px 0', borderTop: '1px solid var(--admin-border, #e5e7eb)' }}><div><strong>{row.order_number} · {row.shop_name}</strong><small style={{ display: 'block' }}>{row.item_count} item(s) · {row.minutes_overdue} minutes overdue · {row.shop_phone || 'No phone'}</small>{row.shop_phone && <small><a href={'tel:' + row.shop_phone}>Call vendor</a> · <a href={'https://wa.me/' + String(row.shop_phone).replace(/\\D/g, '')} target="_blank" rel="noreferrer">WhatsApp</a></small>}</div><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}><button type="button" className="admin-button admin-button--outline" onClick={() => setWaitedOverdueRows(current => [...new Set([...current, String(row.pickup_id ?? row.order_id ?? `${row.order_number ?? ''}-${row.shop_name ?? ''}-${index}`)])])}>Wait</button><button type="button" className="admin-button admin-button--outline" onClick={() => void sendOverdueReadyItems(row)}>Send ready items now</button><button type="button" className="admin-small-button admin-small-button--danger" onClick={() => { void resolveOverdueOrderId(row).then(orderId => getAdminOrderDetail(orderId).then(detail => { setOrderDetailRows(current => ({ ...current, [orderId]: detail.items })); const vendorItems = detail.items.filter((entry: any) => entry.vendor_fulfillment_status !== 'cancelled' && entry.delivery_status !== 'delivered' && String(entry.seller_name_snapshot ?? '').trim().toLowerCase() === String(row.shop_name ?? '').trim().toLowerCase()); const item = vendorItems.length === 1 ? vendorItems[0] : null; if (item) void openCancelItem(orderId, item); else { setExpandedFulfilmentOrderId(orderId); push('This vendor pickup has multiple or unmatched products. Choose the exact product in the expanded order below.', 'error') } })).catch(cause => push(cause.message, 'error')) }}>Cancel item</button></div></div>)}</div>
    <div className="orders-workflow-panel">
      <div className="orders-workflow-heading">
        <div><p className="admin-kicker">ORDER WORKFLOW</p><p className="admin-copy">Vendor collection, delivery batches and driver assignment are managed from each order workspace below.</p></div>
      </div>
      <div className="orders-workflow-tabs" role="tablist" aria-label="Order workflow stages">
        {orderWorkflowTabs.map((tab) => {
          const active = status === tab.value
          const count = workflowCounts[tab.value]
          return <button key={tab.value} type="button" role="tab" aria-selected={active} aria-controls="orders-results" className={`orders-workflow-tab${active ? ' is-active' : ''}`} onClick={() => { setStatus(tab.value); setPage(0) }}>
            <span className="orders-workflow-tab__label">{tab.label}</span>
            <span className="orders-workflow-tab__count">{count ?? (workflowCountsLoading ? '…' : '—')}</span>
            <small>{tab.detail}</small>
          </button>
        })}
      </div>
    </div>
    <div className="admin-panel orders-filters" style={{ marginBottom: 16 }}>
      <div className="admin-toolbar" style={{ marginBottom: 0 }}>
        <label className="admin-search" style={{ flex: '1 1 280px' }}><Search size={16} /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(0) }} placeholder="Search order number, customer or phone" /></label>
        
        <button className="admin-button admin-button--outline" onClick={() => refreshOrders()}><RefreshCw size={15} /> Refresh</button>
        <button type="button" className="admin-button admin-button--outline" disabled={!search.trim() && status === 'all' && vendorId === 'all' && sort === 'created_at.desc' && page === 0 && pageSize === 12} onClick={() => { setSearch(''); setStatus('all'); setVendorId('all'); setSort('created_at.desc'); setPage(0); setPageSize(12) }}>Clear filters</button>
      </div>
      <div className="orders-filter-controls" style={{ marginTop: 12 }}>
          <select aria-label="Filter orders by status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(0) }}><option value="all">All order statuses</option><option value="pending">Pending</option><option value="pending_confirmation">Pending confirmation</option><option value="confirmed">Confirmed</option><option value="processing">Processing</option><option value="ready_for_dispatch">Ready for dispatch</option><option value="ready_for_delivery">Batch & assign (workflow)</option><option value="waiting_vendor">Waiting vendor (workflow)</option><option value="shipped">Shipped</option><option value="out_for_delivery">Out for delivery</option><option value="partially_delivered">Partially delivered</option><option value="delivered">Delivered</option><option value="failed">Failed</option><option value="returned">Returned</option><option value="cancelled">Cancelled</option><option value="partially_cancelled">Partially cancelled</option></select>
          <select aria-label="Filter orders by vendor" value={vendorId} onChange={(event) => { setVendorId(event.target.value); setPage(0) }}><option value="all">All vendors / platform</option>{vendors.map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.shop_name}</option>)}</select>
          <select aria-label="Sort orders" value={sort} onChange={(event) => { setSort(event.target.value); setPage(0) }}><option value="created_at.desc">Newest first</option><option value="created_at.asc">Oldest first</option><option value="total.desc">Highest total</option><option value="total.asc">Lowest total</option></select>
        </div>
    </div>
    {error ? <ErrorState message={error} retry={load} /> : loading ? <Loading /> : items.length === 0 ? <Empty title="No matching orders" detail="Try clearing the search or choosing a different status." /> : <>
      {driverAssignmentError && <p className="admin-copy">Rider details unavailable: {driverAssignmentError}</p>}
      <div id="orders-results" className="admin-table-wrap orders-table-wrap" style={{ overflowX: 'auto' }}>
        <table className="admin-table orders-table" style={{ minWidth: 1120 }}>
          <thead><tr><th>#</th><th>Order / Date</th><th>Customer</th><th>Vendor</th><th>Rider</th><th>Total</th><th>Payment</th><th>Order status</th><th>Actions</th></tr></thead>
          <tbody>
            {items.map((order, index) => {
              const assignment = driverAssignments[order.id]
              const remainingDeliveryItems = (orderDetailRows[order.id] ?? []).filter((item: any) => !['delivered', 'cancelled'].includes(String(item.delivery_status ?? '').toLowerCase()) && item.vendor_fulfillment_status !== 'cancelled')
              const hasRemainingDeliveryItems = remainingDeliveryItems.length > 0
              return <Fragment key={order.id}><tr>
                <td>{page * pageSize + index + 1}</td>
                <td><Link className="admin-link-button" to={`/admin/orders/${order.id}`}><strong>{order.order_number}</strong></Link><small style={{ display: 'block', whiteSpace: 'nowrap' }}>{formatDate(order.created_at)}</small></td>
                <td><strong>{order.customer_name}</strong><small style={{ display: 'block', whiteSpace: 'nowrap' }}>{order.customer_phone}</small></td>
                <td style={{ minWidth: 140, maxWidth: 220, whiteSpace: 'normal' }}>{order.vendor_names.length ? order.vendor_names.join(', ') : 'Platform / no vendor'}</td>
                <td style={{ minWidth: 150 }}>{assignment?.length ? assignment.map((row, rowIndex) => <div key={row.delivery_batch_number || rowIndex} style={{ paddingBottom: rowIndex < assignment.length - 1 ? 6 : 0, marginBottom: rowIndex < assignment.length - 1 ? 6 : 0, borderBottom: rowIndex < assignment.length - 1 ? '1px solid var(--adm-border)' : 'none' }}><strong>{row.driver_name}</strong>{row.driver_phone && <small style={{ display: 'block' }}>{row.driver_phone}</small>}<small style={{ display: 'block' }}>{statusLabel(row.assignment_status)}</small>{row.delivery_batch_number && <small style={{ display: 'block' }}>{row.delivery_batch_number}</small>}</div>) : 'Not assigned'}</td>
                <td style={{ whiteSpace: 'nowrap' }}><strong>{formatMoney(order.total)}</strong></td>
                <td><em className={statusClass(order.payment_status)}>{statusLabel(order.payment_status)}</em></td>
                <td><em className={statusClass(order.order_status)}>{statusLabel(order.order_status)}</em>{updatingIds.includes(order.id) && <small style={{ display: 'block' }}>Saving…</small>}</td>
                <td><div className="orders-row-actions">
                  <RowActionMenu label={`More actions for ${order.order_number}`} actions={[
                    { label: expandedFulfilmentOrderId === order.id ? 'Close workspace' : 'Manage order flow', icon: <ClipboardList size={14}/>, onClick: () => void toggleOrderFulfilment(order.id) },
                    { label: 'View order details', icon: <Eye size={14}/>, onClick: () => navigate(`/admin/orders/${order.id}`) },
                    ...(order.order_status === 'pending' ? [
                      { label: 'Confirm & plan delivery', icon: <Check size={14}/>, disabled: updatingIds.includes(order.id), onClick: () => void openOrderConfirmation(order) },
                      { label: 'Reject order', icon: <X size={14}/>, danger: true, disabled: updatingIds.includes(order.id), onClick: () => void rejectPendingOrder(order) },
                    ] : []),
                    ...(order.order_status === 'delivered' && order.payment_method === 'cod' && order.payment_status !== 'paid' && driverCashLoaded && !(driverCashByOrder[order.id] ?? []).some((cash: any) => cash.collected_amount != null) ? [
                      { label: 'Record COD collection', icon: <Wallet size={14}/>, disabled: updatingIds.includes(order.id), onClick: () => void openDeliveryCollection(order) },
                    ] : []),
                  ]} />
                  {order.order_status === 'delivered' && order.payment_method === 'cod' && order.payment_status !== 'paid' && !driverCashLoaded && <small className="admin-copy">Driver cash status unavailable — refresh before recording.</small>}
                  {order.order_status === 'delivered' && order.payment_method === 'cod' && (driverCashByOrder[order.id] ?? []).some((cash: any) => cash.collected_amount != null) && <small className="admin-copy">Driver recorded: {formatMoney((driverCashByOrder[order.id] ?? []).reduce((sum: number, cash: any) => sum + Number(cash.collected_amount ?? 0), 0))}</small>}
                </div></td>
              </tr>
              {expandedFulfilmentOrderId === order.id && typeof document !== 'undefined' && createPortal(
                <div className="admin-modal-backdrop orders-workspace-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setExpandedFulfilmentOrderId(null) }}>
                  <section className="admin-modal orders-workspace-modal" role="dialog" aria-modal="true" aria-label={`Order workspace for ${order.order_number}`}>
                    <div className="orders-fulfilment-panel">
                  <div className="orders-workspace-head">
                    <div><p className="admin-kicker">Order workspace</p><h4>{order.order_number} · fulfilment controls</h4></div>
                    <button type="button" className="admin-icon-button" aria-label={`Close workspace for ${order.order_number}`} title="Close workspace" onClick={() => setExpandedFulfilmentOrderId(null)}><X size={17}/></button>
                  </div>
                  <ol className="orders-stage-list" aria-label={`Fulfilment stages for ${order.order_number}`}>
                    <li><span>01</span><strong>Vendor pickup</strong><small>{['pending'].includes(order.order_status) ? 'Confirm the order first' : (orderPickupRows[order.id] ?? []).some((pickup: any) => pickup.pickup_status === 'ready_for_pickup') ? 'Vendor parcels need collection' : (orderPickupRows[order.id] ?? []).some((pickup: any) => pickup.pickup_status === 'picked_up') ? 'Collected' : 'No vendor pickup required'}</small></li>
                    <li><span>02</span><strong>Combine orders</strong><small>{orderHasReadyBatch[order.id] ? 'Ready batch available' : 'Add ready products to a batch first'}</small></li>
                    <li><span>03</span><strong>Assign rider</strong><small>{(driverAssignments[order.id] ?? []).length ? `${driverAssignments[order.id].length} rider assignment(s)` : 'Disabled until a ready batch exists'}</small></li>
                    <li><span>04</span><strong>Cash collection</strong><small>{order.payment_status === 'paid' ? 'Payment complete' : order.order_status !== 'delivered' ? 'Available after delivery' : 'Confirm receipt from the driver'}</small></li>
                  </ol>
                  <OrderLifecyclePanel orderId={order.id} management={orderManagementRows[order.id] ?? null} pickups={orderPickupRows[order.id] ?? []} batches={[]} onChanged={() => { void loadOrderFulfilment(order.id, true); refreshOrders(true) }} />
                  <div className="orders-workspace-section">
                    <strong>Cash collection · admin only</strong>
                    {(driverAssignments[order.id] ?? []).length ? (driverAssignments[order.id] ?? []).map((row, rowIndex) => <div key={row.delivery_batch_number || rowIndex} className="orders-workspace-row">
                      <div className="orders-workspace-title"><strong>{row.driver_name}</strong><small>{row.driver_phone || 'Phone unavailable'} · {statusLabel(row.assignment_status)}{row.delivery_batch_number ? ' · ' + row.delivery_batch_number : ''}</small></div>
                      <div className="orders-workspace-actions admin-copy">{(driverCashByOrder[order.id] ?? []).length ? (driverCashByOrder[order.id] ?? []).map((cash: any) => <div key={cash.assignment_id} className="orders-workspace-cash"><small>{cash.driver_name}: {cash.collected_amount == null ? 'Cash not recorded' : 'Driver cash ' + formatMoney(cash.collected_amount)} · {cash.reconciled_at ? 'Cash received & reconciled ' + formatMoney(cash.reconciled_amount ?? 0) : 'Awaiting your cash receipt confirmation'}</small>{cash.collected_amount != null && !cash.reconciled_at && <button type="button" className="admin-small-button" disabled={updatingIds.includes(order.id)} onClick={() => void confirmDriverCashReceived(order, cash)}>{updatingIds.includes(order.id) ? 'Saving…' : 'Confirm cash received'}</button>}</div>) : <span>Cash not recorded yet</span>}</div>
                    </div>) : <p className="orders-workspace-note">No driver assigned to this order yet.</p>}
                  </div>
                  <div className="orders-workspace-section"><strong>Order items &amp; status</strong>{(orderDetailRows[order.id] ?? []).map((item: any) => <div key={item.id} className="orders-workspace-row"><div className="orders-workspace-title"><strong>{item.product_name_snapshot}</strong><small className="orders-workspace-badges">{item.seller_id ? <><em className={statusClass(item.vendor_fulfillment_status || 'pending')}>Vendor: {statusLabel(item.vendor_fulfillment_status || 'pending')}</em><em className={statusClass(item.vendor_pickup_status || 'awaiting-vendor')}>Pickup: {statusLabel(item.vendor_pickup_status || 'awaiting_vendor')}</em></> : <em className={statusClass('platform-stock')}>JTBazar stock</em>}<em className={statusClass(item.delivery_status || 'pending')}>Delivery: {statusLabel(item.delivery_status || 'pending')}</em></small>{order.order_status !== 'delivered' && item.delivery_status === 'ready' && item.vendor_fulfillment_status !== 'cancelled' && !item.stock_unavailable_at && (!item.seller_id || item.vendor_pickup_status === 'picked_up') && <label className="admin-check orders-workspace-inline"><input type="checkbox" checked={(followupItemSelections[order.id] ?? []).includes(item.id)} onChange={event => setFollowupItemSelections(current => ({ ...current, [order.id]: event.target.checked ? [...new Set([...(current[order.id] ?? []), item.id])] : (current[order.id] ?? []).filter(id => id !== item.id) }))}/><span>Add to delivery batch</span></label>}{item.stock_unavailable_at && <small className="orders-workspace-alert">Out of stock · Arrange by {item.stock_arranged_deadline_at ? new Date(item.stock_arranged_deadline_at).toLocaleString() : 'deadline unavailable'}</small>}</div><div className="orders-workspace-actions">{item.delivery_status !== 'delivered' && item.delivery_status !== 'cancelled' && item.vendor_fulfillment_status !== 'cancelled' && (!item.stock_unavailable_at ? <button type="button" className="admin-small-button" disabled={fulfilmentBusy === 'stock-' + item.id} onClick={() => void updateOrderItemStockHold(order.id, item, true)}>{fulfilmentBusy === 'stock-' + item.id ? 'Saving…' : 'Mark out of stock'}</button> : <button type="button" className="admin-small-button" disabled={fulfilmentBusy === 'stock-' + item.id} onClick={() => void updateOrderItemStockHold(order.id, item, false)}>Mark stock arranged</button>)}<button type="button" className="admin-small-button admin-small-button--danger" disabled={!item.stock_arranged_deadline_at || Date.parse(item.stock_arranged_deadline_at) > Date.now() || item.delivery_status === 'delivered' || item.delivery_status === 'cancelled' || item.vendor_fulfillment_status === 'cancelled'} onClick={() => void openCancelItem(order.id, item)}>Cancel after 7 days</button></div></div>)}</div>
                  {['confirmed','partially_delivered'].includes(order.order_status) && (orderDetailRows[order.id] ?? []).some((item: any) => (followupItemSelections[order.id] ?? []).includes(item.id) && (/food|grocery/i.test(item.product_category_name ?? '') || Boolean(item.food_product_type))) && <div className="food-timing-fields"><label className="food-timing-field food-timing-field--date"><span>Food delivery date</span><input type="date" min={new Date().toLocaleDateString('en-CA')} value={followupDeliveryDates[order.id] ?? ''} onChange={event => setFollowupDeliveryDates(current => ({ ...current, [order.id]: event.target.value }))}/></label><div className="food-timing-field"><span>Delivery window</span><div className="food-timing-time-range"><label><small>From</small><input type="time" value={followupDeliveryStarts[order.id] ?? ''} onChange={event => setFollowupDeliveryStarts(current => ({ ...current, [order.id]: event.target.value }))}/></label><span className="food-timing-to">to</span><label><small>Until</small><input type="time" min={followupDeliveryStarts[order.id] ?? ''} value={followupDeliveryEnds[order.id] ?? ''} onChange={event => setFollowupDeliveryEnds(current => ({ ...current, [order.id]: event.target.value }))}/></label></div></div></div>}
                  {['confirmed','partially_delivered'].includes(order.order_status) && (followupItemSelections[order.id] ?? []).length > 0 && <div className="orders-workspace-toolbar"><button type="button" className="admin-button admin-button--outline" disabled={fulfilmentBusy === 'schedule-' + order.id} onClick={() => void scheduleReadyOrderItems(order)}>{fulfilmentBusy === 'schedule-' + order.id ? 'Adding…' : 'Add selected products to delivery batch'}</button><small className="admin-copy">Only products already marked Ready can be added. Stock-hold items are excluded.</small></div>}
                   {fulfilmentLoading[order.id] && <p className="admin-copy" role="status">Loading order items and approved riders…</p>}
                   {orderPickupErrors[order.id] && <p className="admin-copy" role="alert">Vendor pickup details could not be loaded: {orderPickupErrors[order.id]}. Verify your session and reopen this workspace. Driver and platform-product details remain available.</p>}
                  {(orderDetailRows[order.id] ?? []).some((item: any) => Boolean(item.seller_id) && item.vendor_fulfillment_status !== 'cancelled') && <div className="orders-workspace-section"><strong>Stage 01 · Vendor pickup (vendor → JTBazar)</strong><p className="orders-workspace-note">Confirm collection only after the vendor marks the parcel ready. This is separate from customer delivery pickup.</p>
                    {(orderPickupRows[order.id] ?? []).length === 0 ? <p className="admin-copy">This order has no vendor pickup. Platform product readiness is checked when you assign a rider.</p> : (orderPickupRows[order.id] ?? []).map((pickup: any) => <div key={pickup.pickup_id} className="orders-workspace-row">
                      <div className="orders-workspace-title"><strong>{pickup.shop_name || 'Vendor'}</strong><small>{(pickup.items ?? []).map((item: any) => `${item.product_name} × ${item.quantity}`).join(', ')}</small></div>
                      <div className="orders-workspace-actions"><em className={statusClass(pickup.pickup_status)}>{statusLabel(pickup.pickup_status || 'awaiting_vendor')}</em>{pickup.pickup_status === 'ready_for_pickup' && <button type="button" className="admin-button admin-button--outline" disabled={fulfilmentBusy === pickup.pickup_id} onClick={() => void collectOrderVendorPickup(order.id, pickup.pickup_id)}>{fulfilmentBusy === pickup.pickup_id ? 'Saving…' : 'Confirm collected'}</button>}{pickup.pickup_status === 'awaiting_vendor' && <small className="admin-copy">The vendor has not marked this parcel ready yet.</small>}{pickup.pickup_status === 'picked_up' && <small className="admin-copy">Collected by JTBazar.</small>}</div>
                    </div>)}
                  </div>}
                  {hasRemainingDeliveryItems && <div className="orders-workspace-section">
                    <strong>Stage 02 · Combine orders</strong>
                    <p className="orders-workspace-note">Select only this customer’s confirmed orders. The database checks the address, vendor collection and product readiness. One batch gets one rider.</p>
                    {!['confirmed', 'partially_delivered'].includes(order.order_status) ? <small className="admin-copy">Confirm the order before combining deliveries.</small> : <>
                      {(combinedCandidates[order.id] ?? []).length === 0 ? <small className="admin-copy">This customer has no other confirmed orders.</small> : (combinedCandidates[order.id] ?? []).map((candidate: any) => <label key={candidate.id} className="admin-check orders-workspace-option">
                        <input type="checkbox" checked={(combinedSelections[order.id] ?? [order.id]).includes(candidate.id)} onChange={event => toggleCombinedOrder(order.id, candidate.id, event.target.checked)} disabled={Boolean(combinedBatches[order.id])}/>
                        <span><strong>{candidate.order_number}</strong> · {formatMoney(candidate.total)}<small>{statusLabel(candidate.order_status)} · {formatDate(candidate.created_at)}</small></span>
                      </label>)}
                      <div className="orders-workspace-toolbar">
                        {!combinedBatches[order.id] ? <button type="button" className="admin-button admin-button--outline" disabled={fulfilmentBusy === 'combine-' + order.id || (combinedSelections[order.id] ?? [order.id]).length < 2} onClick={() => void createCombinedDelivery(order.id)}>{fulfilmentBusy === 'combine-' + order.id ? 'Combining…' : 'Create one combined delivery'}</button> : <><strong className="admin-copy">Batch ready · {combinedBatches[order.id].slice(0, 8)}</strong><button type="button" className="admin-button" disabled={fulfilmentBusy === 'batch-' + order.id || !orderDriverChoice[order.id]} onClick={() => void assignCombinedDelivery(order.id)}>{fulfilmentBusy === 'batch-' + order.id ? 'Assigning…' : 'Assign one rider to all orders'}</button></>}
                      </div>
                    </>}
                  </div>}
                  {hasRemainingDeliveryItems && <div className="orders-workspace-section">
                    <strong>Stage 03 · Assign rider to ready batch</strong><p className="orders-workspace-note">A rider can only be assigned to a batch that already contains ready products.</p>
                    <div className="orders-workspace-toolbar">
                      <select aria-label={`Select rider for ${order.order_number}`} value={orderDriverChoice[order.id] ?? ''} onChange={event => setOrderDriverChoice(current => ({ ...current, [order.id]: event.target.value }))} className="orders-workspace-select"><option value="">Select approved rider</option>{approvedOrderDrivers.map((driver: any) => <option key={driver.user_id} value={driver.user_id}>{driver.full_name} · {driver.phone}</option>)}</select>
                      <button type="button" className="admin-button" disabled={fulfilmentLoading[order.id] || fulfilmentBusy === order.id || !orderDriverChoice[order.id] || !orderHasReadyBatch[order.id] || !['confirmed', 'partially_delivered', 'processing'].includes(order.order_status)} onClick={() => void assignOrderDriver(order.id)}><Truck size={15}/> {fulfilmentBusy === order.id ? 'Assigning…' : 'Assign to ready batch'}</button>
                    </div>
                    {!fulfilmentLoading[order.id] && approvedOrderDrivers.length === 0 && <small className="admin-copy" role="status">No approved, enabled rider is available. Approve one on the Drivers page first.</small>}{!orderHasReadyBatch[order.id] && <small className="admin-copy">Disabled until ready products are in a delivery batch.</small>}{!['confirmed', 'partially_delivered', 'processing'].includes(order.order_status) && <small className="admin-copy">Disabled until the order is confirmed and a batch exists.</small>}
                  </div>}
                    {!hasRemainingDeliveryItems && !fulfilmentLoading[order.id] && <p className="admin-copy" role="status">All products on this order are delivered or cancelled. Rider assignment is complete; no further action is needed.</p>}
                    </div>
                  </section>
                </div>,
                document.body
              )}
              </Fragment>
            })}
          </tbody>
        </table>
      </div>
      <Pagination page={page} pageSize={pageSize} total={total} onPage={setPage} onPageSize={(size) => { setPage(0); setPageSize(size) }} />
    </>}
    {cancelItemTarget && <div className="admin-modal-backdrop food-timing-backdrop" role="presentation"><section className="admin-modal food-timing-modal" role="dialog" aria-modal="true" aria-labelledby="cancel-item-title"><div className="food-timing-top"><div className="food-timing-icon"><X size={22}/></div><button type="button" className="admin-icon-button" onClick={() => { setCancelItemTarget(null); setCancelItemResult(null) }} aria-label="Close cancellation dialog"><X size={18}/></button></div><p className="admin-kicker">ITEM CANCELLATION</p><h3 id="cancel-item-title">Cancel {cancelItemTarget.item.product_name_snapshot} after the 7-day stock period?</h3><label className="food-timing-field"><span>Reason shown to the customer <strong>*</strong></span><textarea rows={4} minLength={3} value={cancelItemReason} onChange={event => setCancelItemReason(event.target.value)} placeholder="This item could not be arranged within the 7-day stock availability period." /></label>{cancelItemResult && <div className="food-timing-hint">{cancelItemResult.replayed && <p>This cancellation was already applied; no duplicate change was created.</p>}<strong>Updated order total: {formatMoney(cancelItemResult.totals?.total ?? 0)}</strong><small style={{ display: 'block' }}>Parent status: {statusLabel(cancelItemResult.parent_status)}</small><small style={{ display: 'block' }}>Cancelled lines: {(Array.isArray(cancelItemResult.cancelled_lines) ? cancelItemResult.cancelled_lines : []).length || '—'}</small>{cancelItemResult.cancellation_request && <small style={{ display: 'block' }}>Cancellation request: {statusLabel(cancelItemResult.cancellation_request.status)} · {cancelItemResult.cancellation_request.reason || 'No reason recorded'}</small>}<small style={{ display: 'block' }}>No refund or payment record is created here. Handle the money return in Refunds &amp; Settlements after the physical return is processed.</small></div>}<div className="food-timing-actions"><button type="button" className="admin-button admin-button--outline" onClick={() => setCancelItemTarget(null)}>Close</button><button type="button" className="admin-button food-timing-submit" disabled={cancelItemBusy || cancelItemReason.trim().length < 3} onClick={() => void confirmCancelItem()}>{cancelItemBusy ? 'Cancelling…' : 'Confirm item cancellation'}</button></div></section></div>}{deliveryCollectionTarget && <div className="admin-modal-backdrop food-timing-backdrop" role="presentation"><section className="admin-modal food-timing-modal" role="dialog" aria-modal="true" aria-labelledby="delivery-collection-title"><div className="food-timing-top"><div className="food-timing-icon"><Package size={23}/></div><button type="button" className="admin-icon-button" aria-label="Close delivery collection" onClick={() => setDeliveryCollectionTarget(null)}><X size={18}/></button></div><p className="admin-kicker">CASH COLLECTION · DELIVERY CHECK</p><h3 id="delivery-collection-title">Confirm amount received</h3><p className="food-timing-description">Enter the actual cash received from customer for each product in order <strong>{deliveryCollectionTarget.order_number}</strong>. Order will be marked delivered only when the total matches.</p><div className="food-timing-fields">{deliveryCollectionItems.map((item,index)=><label className="food-timing-field" key={item.id}><span>{item.name} · Qty {item.quantity}</span><input type="number" min="0" step="0.01" value={item.amount} onChange={(event) => setDeliveryCollectionItems((rows) => rows.map((row,i) => i === index ? { ...row, amount: event.target.value } : row))} /></label>)}<div className="food-timing-hint"><span>Order total: PKR {Number(deliveryCollectionTarget.total).toLocaleString('en-PK')} · Entered: PKR {deliveryCollectionTotal.toLocaleString('en-PK')} · Remaining: PKR {Math.max(0, Number(deliveryCollectionTarget.total)-deliveryCollectionTotal).toLocaleString('en-PK')}</span></div><label className="food-timing-unpaid-option"><input type="checkbox" checked={deliveryCollectionUnpaid} onChange={(event) => setDeliveryCollectionUnpaid(event.target.checked)} /><span><strong>Allow unpaid balance</strong><small>Order can be delivered while some cash remains outstanding.</small></span></label>{deliveryCollectionPartial && <label className="food-timing-field"><span>Reason for partial / unpaid collection <strong>*</strong></span><textarea required rows={3} value={deliveryCollectionReason} onChange={(event) => setDeliveryCollectionReason(event.target.value)} placeholder="Explain why the full order amount was not collected" /></label>}</div><div className="food-timing-actions"><button type="button" className="admin-button admin-button--outline" onClick={() => setDeliveryCollectionTarget(null)}>Cancel</button><button type="button" className="admin-button food-timing-submit" disabled={updatingIds.includes(deliveryCollectionTarget.id) || deliveryCollectionItems.some((item) => item.amount.trim() === '') || deliveryCollectionTotal > Number(deliveryCollectionTarget.total) + 0.01 || (deliveryCollectionPartial && (!deliveryCollectionUnpaid || !deliveryCollectionReason.trim()))} onClick={() => void confirmDeliveryCollection()}>{updatingIds.includes(deliveryCollectionTarget.id) ? 'Saving…' : 'Save COD collection'}</button></div></section></div>}{confirmationTarget && <div className="admin-modal-backdrop food-timing-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !confirmationLoading) setConfirmationTarget(null) }}><section className="admin-modal food-timing-modal" role="dialog" aria-modal="true" aria-labelledby="delivery-confirm-title"><div className="food-timing-top"><div className="food-timing-icon"><Package size={23}/></div><button type="button" className="admin-icon-button" aria-label="Close delivery confirmation" disabled={confirmationLoading} onClick={() => setConfirmationTarget(null)}><X size={18}/></button></div><p className="admin-kicker">ORDER CONFIRMATION · DELIVERY PLAN</p><h3 id="delivery-confirm-title">Confirm and plan delivery</h3><p className="food-timing-description">Order <strong>{confirmationTarget.order_number}</strong>. Select any other orders belonging to this customer that you want to send in the same delivery. Orders will keep their own order numbers and accounts.</p>
      {confirmationLoading && <Loading/>}
      {!confirmationLoading && <><div className="admin-panel" style={{ marginBottom: 14 }}><strong>Other active orders from this customer</strong>{confirmationDetails.filter((detail) => detail.order.id !== confirmationTarget.id).length === 0 ? <p className="admin-copy">No other eligible orders were found.</p> : confirmationDetails.filter((detail) => detail.order.id !== confirmationTarget.id).map((detail) => <label key={detail.order.id} className="admin-check" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0' }}><input type="checkbox" checked={selectedOrderIds.includes(detail.order.id)} onChange={(event) => toggleConfirmationOrder(detail.order.id,event.target.checked)}/><span><strong>{detail.order.order_number}</strong> · {formatMoney(detail.order.total)}<small>{statusLabel(detail.order.order_status)} · {formatDate(detail.order.created_at)}</small></span></label>)}</div>
      <div className="admin-panel" style={{ marginBottom: 14 }}><strong>Products ready for the first delivery</strong><p className="admin-copy">JTBazar-stock products are selected automatically. Vendor products are selected only after the vendor marks them Ready and JTBazar confirms collection. Unticked products stay pending for a later free delivery.</p>{confirmationDetails.filter((detail) => selectedOrderIds.includes(detail.order.id)).flatMap((detail) => detail.items.filter((item: any) => (item.vendor_fulfillment_status as string) !== 'cancelled').map((item) => ({ ...item, orderNumber: detail.order.order_number }))).map((item) => <label key={item.id} className="admin-check" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0' }}><input type="checkbox" checked={readyItemIds.includes(item.id)} disabled={(item.vendor_fulfillment_status as string) === 'cancelled' || (item.delivery_status as string) === 'cancelled' || item.delivery_status !== 'pending' || (!!item.seller_id && item.vendor_pickup_status !== 'picked_up')} onChange={(event) => toggleReadyItem(item.id,event.target.checked)}/><span>{item.product_name_snapshot}<small>{item.orderNumber} · Qty {item.quantity} · {formatMoney(item.line_total)} · {item.seller_id ? (item.vendor_pickup_status === 'picked_up' ? 'Vendor collected by JTBazar' : item.vendor_pickup_status === 'ready_for_pickup' ? 'Vendor ready — waiting for JTBazar collection' : 'Waiting for vendor') : 'JTBazar stock'} · {statusLabel(item.delivery_status)}</small></span></label>)}</div>
      {confirmationDetails.filter((detail) => selectedOrderIds.includes(detail.order.id)).some((detail) => detail.items.some((item: any) => (item.vendor_fulfillment_status as string) !== 'cancelled' && (/food|grocery/i.test(item.product_category_name ?? '') || Boolean(item.food_product_type)))) && (<div className="food-timing-fields"><label className="food-timing-field food-timing-field--date"><span>Delivery date</span><input type="date" required min={new Date().toLocaleDateString('en-CA')} value={deliveryDate} onChange={(event) => setDeliveryDate(event.target.value)}/></label><div className="food-timing-field"><span>Delivery window</span><div className="food-timing-time-range"><label><small>From</small><input aria-label="Delivery time from" type="time" required value={deliveryStart} onChange={(event) => setDeliveryStart(event.target.value)}/></label><span className="food-timing-to">to</span><label><small>Until</small><input aria-label="Delivery time until" type="time" required min={deliveryStart || undefined} value={deliveryEnd} onChange={(event) => setDeliveryEnd(event.target.value)}/></label></div></div></div>)}<label className="food-timing-field food-timing-field--note"><span>Delivery note <em>Optional</em></span><input value={deliveryNote} onChange={(event) => setDeliveryNote(event.target.value)} placeholder="Optional customer delivery note"/></label>
      <label className="food-timing-field"><span>Delivery fee (PKR) · Standard {formatMoney(defaultDeliveryFee)}</span><input type="number" min="0" step="0.01" disabled={selectedOrderIds.some((id) => existingDeliveryBatchOrderIds.includes(id))} value={deliveryFeeOverride} onChange={(event) => setDeliveryFeeOverride(event.target.value)} placeholder={String(defaultDeliveryFee)}/><small>{selectedOrderIds.some((id) => existingDeliveryBatchOrderIds.includes(id)) ? 'An active delivery batch already has its delivery fee. Newly linked orders will not add a second fee.' : 'Leave blank to use the configured standard fee. Enter 0 to waive it.'}</small></label><label className="food-timing-field food-timing-field--note"><span>Fee adjustment reason</span><input value={feeAdjustmentReason} onChange={(event) => setFeeAdjustmentReason(event.target.value)} placeholder="Required only when changing the standard fee"/></label>
      <div className="food-timing-hint"><span className="food-timing-hint__dot"/><span>Only one delivery fee is charged for this delivery batch. Orders remain separate and retain their own accounting records.</span></div></>}
      <div className="food-timing-actions"><button type="button" className="admin-button admin-button--outline" disabled={confirmationLoading} onClick={() => setConfirmationTarget(null)}>Cancel</button><button type="button" className="admin-button food-timing-submit" disabled={confirmationLoading || (confirmationDetails.filter((detail) => selectedOrderIds.includes(detail.order.id)).some((detail) => detail.items.some((item: any) => /food|grocery/i.test(item.product_category_name ?? '') || Boolean(item.food_product_type))) && (!deliveryDate || !deliveryStart || !deliveryEnd || deliveryEnd <= deliveryStart))} onClick={() => void confirmSelectedOrders()}>{confirmationLoading ? 'Saving…' : `Confirm ${selectedOrderIds.length} order(s) & create delivery`}</button></div></section></div>}</section>
}


function VendorPickupQueue() {
  const [rows, setRows] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [view, setView] = useState<'ready' | 'waiting' | 'collected' | 'all'>('ready')
  const { push } = useToast()
  async function load(quiet = false) {
    if (!quiet) setLoading(true)
    setError(null)
    try { setRows(await listAdminVendorPickups()) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Pickup queue could not be loaded.') }
    finally { if (!quiet) setLoading(false) }
  }
  useEffect(() => {
    void load()
    const client = getAdminClient()
    const channel = client.channel('admin-vendor-pickup-queue')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vendor_order_pickups' }, () => { void load(true) })
      .subscribe()
    const refreshId = window.setInterval(() => { if (document.visibilityState === 'visible') void load(true) }, 20000)
    return () => { window.clearInterval(refreshId); void client.removeChannel(channel) }
  }, [])
  async function markCollected(row: any) {
    const itemSummary = (Array.isArray(row.items) ? row.items : []).map((item: any) => `${item.product_name || 'Product'} × ${item.quantity}`).join(', ') || 'items not available'
    if (!window.confirm(`Confirm JTBazar collected order ${row.order_number || ''} from ${row.shop_name || 'this vendor'}?\n\nItems: ${itemSummary}\n\nThis is vendor pickup collection only. It does not mark the customer delivery as complete.`)) return
    setBusy(row.pickup_id)
    try { await markAdminVendorPickedUp(row.pickup_id, createAdminIdempotencyKey('vendor-pickup')); push('Vendor pickup marked collected. Delivery readiness is now available.', 'success'); await load(true) }
    catch (cause) { push(cause instanceof Error ? cause.message : 'Pickup could not be updated.', 'error') }
    finally { setBusy(null) }
  }
  const readyRows = rows.filter((row) => row.pickup_status === 'ready_for_pickup')
  const collectedRows = rows.filter((row) => row.pickup_status === 'picked_up')
  const waitingRows = rows.filter((row) => !['ready_for_pickup', 'picked_up'].includes(row.pickup_status))
  const visibleRows = view === 'ready' ? readyRows : view === 'waiting' ? waitingRows : view === 'collected' ? collectedRows : rows
  const tabs = [
    { id: 'ready' as const, label: 'Ready for pickup', count: readyRows.length },
    { id: 'waiting' as const, label: 'Waiting for vendor', count: waitingRows.length },
    { id: 'collected' as const, label: 'Collected', count: collectedRows.length },
    { id: 'all' as const, label: 'All', count: rows.length },
  ]
  return <section className="admin-content">
    <div className="admin-page-heading"><div><p className="admin-kicker">Orders &amp; fulfilment</p><h2>Vendor Pickups</h2><p className="admin-copy">Vendor-to-JTBazar hand-off queue. Review each order, vendor, admin-only customer details and items, then confirm collection once.</p></div><button className="admin-button admin-button--outline" onClick={() => void load()} disabled={loading}><RefreshCw size={15} /> Refresh</button></div>
    {error && <ErrorState message={error} retry={() => void load()} />}
    {!error && <div className="admin-panel" style={{ marginBottom: 16 }}>
      <div className="admin-segmented" role="tablist" aria-label="Pickup status">
        {tabs.map((tab) => <button key={tab.id} type="button" role="tab" aria-selected={view === tab.id} className={view === tab.id ? 'is-active' : ''} onClick={() => setView(tab.id)}>{tab.label} <strong style={{ marginLeft: 4 }}>{tab.count}</strong></button>)}
      </div>
    </div>}
    {loading ? <Loading /> : !error && visibleRows.length === 0 ? <div className="admin-panel" style={{ textAlign: 'center', padding: 28 }}>
      <Package size={28} />
      <h3 style={{ margin: '10px 0 4px' }}>{view === 'ready' ? 'No pickups need your action' : view === 'waiting' ? 'No vendors are currently preparing pickups' : view === 'collected' ? 'No pickups collected yet' : 'No vendor pickup records yet'}</h3>
      <p className="admin-copy" style={{ margin: 0 }}>{view === 'ready' ? 'As soon as a vendor marks an order “Ready for Pickup”, it will appear in this list.' : view === 'waiting' ? 'Vendor pickup records that are not ready yet will appear here.' : 'Choose another tab to see a different pickup status.'}</p>
    </div> : !error && <div style={{ display: 'grid', gap: 12 }}>
      {visibleRows.map((row) => <article key={row.pickup_id} className="admin-panel admin-pickup-card">
        <div className="admin-panel-heading">
          <div><p className="admin-kicker">Vendor pickup record</p><h3>{row.order_number || 'Order'}</h3><p className="admin-copy">Order status: {statusLabel(row.order_status)}</p></div>
          <em className={statusClass(row.pickup_status)}>{statusLabel(row.pickup_status === 'picked_up' ? 'collected' : row.pickup_status || 'awaiting_vendor')}</em>
        </div>
        <div className="admin-pickup-grid">
          <section><h4>01 · Vendor</h4><strong>{row.shop_name || 'Vendor shop'}</strong><small>Vendor-issued pickup record</small></section>
          <section><h4>02 · Customer (admin only)</h4><strong>{row.customer_name || 'Customer details unavailable'}</strong><small>{row.customer_phone || 'No phone provided'}</small></section>
          <section><h4>03 · Delivery address (admin only)</h4><span>{typeof row.shipping_address === 'object' && row.shipping_address ? Object.values(row.shipping_address).filter(Boolean).join(', ') : row.shipping_address || 'Address not available'}</span>{row.delivery_lat != null && row.delivery_lng != null && <a href={`https://www.google.com/maps?q=${row.delivery_lat},${row.delivery_lng}`} target="_blank" rel="noreferrer">Open map location</a>}</section>
          <section><h4>04 · Pickup timeline</h4><small>Ready: {row.ready_at ? formatDate(row.ready_at) : 'Not yet ready'}</small><small>Collected: {row.picked_up_at ? formatDate(row.picked_up_at) : 'Not collected'}</small></section>
        </div>
        <section className="admin-pickup-items"><h4>05 · Items and quantities</h4>{(Array.isArray(row.items) ? row.items : []).map((item: any, index: number) => <div key={index} className="admin-pickup-item"><span><strong>{item.product_name || 'Product'}</strong><small>{item.sku || 'No SKU'}{item.variant ? ` · ${formatVariantSnapshot(item.variant)}` : ''}</small></span><strong>Qty {item.quantity}</strong></div>)}{Number(row.item_count ?? 0) > 0 && <small className="admin-copy">Database count: {row.item_count} item(s)</small>}</section>
        <div className="admin-pickup-action">
          {row.pickup_status === 'ready_for_pickup' ? <>
            <p className="admin-copy">Confirming collection marks only this vendor hand-off. It does not complete the customer delivery.</p>
            <button type="button" className="admin-button" disabled={busy === row.pickup_id} onClick={() => void markCollected(row)}>{busy === row.pickup_id ? 'Saving…' : 'Confirm vendor pickup collected'}</button>
          </> : row.pickup_status === 'picked_up' ? <p className="admin-copy" role="status">Vendor hand-off complete. No further pickup action is allowed.</p> : <p className="admin-copy" role="status">Waiting for the vendor to mark this pickup ready. No collection action is available yet.</p>}
        </div>
      </article>)}
    </div>}
    <p className="admin-copy" style={{ marginTop: 14 }}>Customer name, phone and address are admin-only. Vendor pickup slips show product details only.</p>
  </section>
}

function formatVariantSnapshot(snapshot: unknown): string {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return ''
  const data = snapshot as Record<string, unknown>
  const parts: string[] = []
  const label = typeof data.label === 'string' ? data.label.trim() : ''
  const value = data.value
  if (value !== null && value !== undefined && String(value).trim()) {
    parts.push(label ? `${label}: ${String(value).trim()}` : String(value).trim())
  }
  const attributes = data.attributes
  if (attributes && typeof attributes === 'object' && !Array.isArray(attributes)) {
    for (const [key, raw] of Object.entries(attributes as Record<string, unknown>)) {
      if (raw === null || raw === undefined || typeof raw === 'object' || !String(raw).trim()) continue
      const prettyKey = key.replace(/[_-]+/g, ' ').replace(/\\b\\w/g, (char) => char.toUpperCase())
      const prettyValue = typeof raw === 'string' ? raw.trim().replace(/\\b\\w/g, (char) => char.toUpperCase()) : String(raw)
      parts.push(`${prettyKey}: ${prettyValue}`)
    }
  }
  // Also support older snapshots that contain plain option key/value pairs.
  if (!parts.length) {
    for (const [key, raw] of Object.entries(data)) {
      if (['label', 'value', 'attributes'].includes(key) || raw === null || raw === undefined || typeof raw === 'object' || !String(raw).trim()) continue
      const prettyKey = key.replace(/[_-]+/g, ' ').replace(/\\b\\w/g, (char) => char.toUpperCase())
      parts.push(`${prettyKey}: ${String(raw).trim()}`)
    }
  }
  return parts.join(' · ')
}

function OrderDetailPage({ orderId }: { orderId: string }) {
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null)
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof getAdminOrderDetail>> | null>(null)
  const [management, setManagement] = useState<AdminOrderManagement | null>(null)
  const [deliveries, setDeliveries] = useState<any[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const load = async () => {
    setLoading(true); setError(null)
    try {
      const [nextDetail, nextDeliveries, nextManagement] = await Promise.all([
        getAdminOrderDetail(orderId),
        listOrderDeliveryBatches(orderId),
        getAdminOrderManagement(orderId).catch(() => null),
      ])
      setDetail(nextDetail)
      setDeliveries(nextDeliveries)
      setManagement(nextManagement)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Order details could not be loaded.') }
    finally { setLoading(false) }
  }

  useEffect(() => { void load() }, [orderId])
  useEffect(() => {
    let active = true
    let timer: number | null = null
    const onRealtime = (event: Event) => {
      if (!active) return
      const detail = (event as CustomEvent<{ name?: string; payload?: { order_id?: string } }>).detail
      if (!detail?.name) return
      if (![
        'admin.order.created',
        'admin.order.updated',
        'admin.order.status.changed',
        'admin.vendor.order.updated',
      ].includes(detail.name)) return
      if (detail.payload?.order_id && detail.payload.order_id !== orderId) return
      if (timer !== null) window.clearTimeout(timer)
      timer = window.setTimeout(() => { void load() }, 150)
    }
    window.addEventListener('jtbazar-admin-realtime', onRealtime)
    return () => {
      active = false
      if (timer !== null) window.clearTimeout(timer)
      window.removeEventListener('jtbazar-admin-realtime', onRealtime)
    }
  }, [orderId])
  if (loading) return <div className="admin-content"><Loading /></div>
  if (error || !detail) return <div className="admin-content"><ErrorState message={error ?? 'Order not found.'} retry={load} /></div>
  const { order, items } = detail
  const shipping = order.shipping_address_snapshot && typeof order.shipping_address_snapshot === 'object' && !Array.isArray(order.shipping_address_snapshot) ? order.shipping_address_snapshot as Record<string, unknown> : {}
  const address = ['address_line_1', 'address_line_2', 'area', 'city', 'province', 'postal_code', 'country'].map((key) => shipping[key]).filter((value): value is string => typeof value === 'string' && Boolean(value.trim())).join(', ') || '—'
  type PrintableGroup = { key: string; productName: string; rows: Array<Record<string, any>> }
  const groupedItems: PrintableGroup[] = []
  for (const item of items as Array<Record<string, any>>) {
    const key = String(item.product_id ?? item.product_name_snapshot ?? 'unknown')
    const group = groupedItems.find((entry) => entry.key === key)
    if (group) group.rows.push(item)
    else groupedItems.push({ key, productName: String(item.product_name_snapshot ?? 'Unknown product'), rows: [item] })
  }
  return <section className="admin-content">
    <div className="admin-page-heading no-print"><div><p className="admin-kicker">Orders &amp; fulfilment Â· {String((order as any).source ?? '').toLowerCase() === 'manual' ? 'Manual order detail' : 'Order detail'}</p><h2>{order.order_number}</h2><p className="admin-copy">{String((order as any).source ?? '').toLowerCase() === 'manual' ? `Source: ${statusLabel((order as any).manual_channel ?? 'manual')} · Created by: ${(order as any).created_by?.full_name ?? 'Admin'} · ` : ''}Customer, delivery and fulfilment details for this order.</p></div><div className="admin-action-row"><Link className="admin-button admin-button--outline" to={String((order as any).source ?? '').toLowerCase() === 'manual' ? '/admin/manual-orders' : '/admin/orders'}><ArrowLeft size={15} /> All orders</Link><button className="admin-button" onClick={() => window.print()}><Printer size={15} /> Print order slip</button></div></div>
    <div className="admin-grid-2 no-print"><div className="admin-panel"><div className="admin-panel-heading"><div><p className="admin-kicker">Buyer & delivery</p><h3>{order.customer_name}</h3></div><em className={statusClass(order.order_status)}>{statusLabel(order.order_status)}</em></div><p>{order.customer_email ?? 'No email'} · {order.customer_phone}</p><p className="admin-copy">{address}</p>{order.delivery_location_name && <div className="admin-callout"><MapPin size={15} /> Customer-selected map pin: <strong>{order.delivery_location_name}</strong></div>}{order.delivery_lat !== null && order.delivery_lng !== null && <small className="admin-copy">GPS coordinates: {Number(order.delivery_lat).toFixed(6)}, {Number(order.delivery_lng).toFixed(6)}{order.delivery_location_captured_at ? ` · Captured ${formatDate(order.delivery_location_captured_at)}` : ''}</small>}{order.delivery_lat !== null && order.delivery_lng !== null ? <><a className="admin-button admin-button--outline" href={`https://www.google.com/maps?q=${order.delivery_lat},${order.delivery_lng}`} target="_blank" rel="noreferrer">Open exact delivery pin in Maps</a><iframe title="Customer delivery location map" className="admin-order-location-map" loading="lazy" referrerPolicy="no-referrer-when-downgrade" src={`https://maps.google.com/maps?q=${order.delivery_lat},${order.delivery_lng}&z=15&output=embed`} /></> : address !== '—' ? <><a className="admin-button admin-button--outline" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`} target="_blank" rel="noreferrer">Find delivery address on Maps</a><iframe title="Customer delivery address map" className="admin-order-location-map" loading="lazy" referrerPolicy="no-referrer-when-downgrade" src={`https://maps.google.com/maps?q=${encodeURIComponent(address)}&z=14&output=embed`} /></> : <p className="admin-copy">No saved delivery coordinates or address were captured for this order.</p>}{order.expected_delivery_date && <div className="admin-callout"><span><strong>Expected delivery:</strong> {String(order.expected_delivery_date)}{order.delivery_window_start && order.delivery_window_end ? ` · ${String(order.delivery_window_start).slice(0,5)}–${String(order.delivery_window_end).slice(0,5)}` : ''}{order.delivery_note ? ` · ${order.delivery_note}` : ''}</span></div>}{order.customer_note && <p className="admin-callout">{order.customer_note}</p>}</div><div className="admin-panel"><p className="admin-kicker">Payment & totals</p><h3>{formatMoney(order.total)}</h3><p>{order.payment_method.toUpperCase()} · {order.payment_status}</p><p className="admin-copy">Subtotal {formatMoney(order.subtotal)} · Delivery {formatMoney(order.delivery_fee)} · Discount {formatMoney(order.discount_amount)}</p><small>Placed {formatDate(order.created_at)} · Updated {formatDate(order.updated_at)}</small></div></div>
    <section className="admin-panel no-print" style={{ marginBottom: 22 }}><OrderLifecyclePanel orderId={order.id} management={management} pickups={Array.isArray(management?.pickups) ? management!.pickups : []} batches={Array.isArray(management?.batches) ? management!.batches : deliveries} onChanged={() => { void load() }} /></section>
    <section className="admin-panel no-print" style={{ marginBottom: 22 }}><div className="admin-panel-heading"><div><p className="admin-kicker">Delivery history</p><h3>Delivery batches</h3><p className="admin-copy">Read-only history. All actions remain on the Orders screen.</p></div></div>{deliveries.length === 0 ? <p className="admin-copy">No delivery batches created yet.</p> : deliveries.map((batch: any) => <div key={batch.batch_id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '10px 0', borderTop: '1px solid var(--admin-border, #e5e7eb)' }}><div><strong>{batch.batch_number || batch.batch_id}</strong><small style={{ display: 'block' }}>{(batch.delivery_batch_items ?? []).length} product(s) · Allocated fee {formatMoney(batch.fee_allocated ?? 0)} · Batch fee {formatMoney(batch.delivery_fee ?? 0)}</small>{batch.expected_delivery_date && <small style={{ display: 'block' }}>Expected {String(batch.expected_delivery_date)}{batch.delivery_window_start && batch.delivery_window_end ? ` · ${String(batch.delivery_window_start).slice(0,5)}–${String(batch.delivery_window_end).slice(0,5)}` : ''}</small>}</div><em className={statusClass(batch.status || 'scheduled')}>{statusLabel(batch.status || 'scheduled')}</em></div>)}</section>
    <article className="admin-order-slip">
      <header className="slip-brand"><div className="slip-brand__identity"><img className="slip-logo" src="/jtbazar-logo.webp" alt="JTBazar" /><small>ORDER PACKING SLIP</small></div><div className="slip-brand__order"><small>ORDER NUMBER</small><b>{order.order_number}</b></div></header>
      <div className="slip-columns"><section><h3>Ship to</h3><strong>{order.customer_name}</strong><p>{order.customer_phone}</p><p>{address}</p>{typeof shipping.delivery_instructions === 'string' && shipping.delivery_instructions && <small>Delivery note: {shipping.delivery_instructions}</small>}</section><section><h3>Order info</h3><p><b>Order date</b><span>{formatDate(order.created_at)}</span></p><p><b>Payment</b><span>{order.payment_method.toUpperCase()} · {statusLabel(order.payment_status)}</span></p><p><b>Order status</b><span className="slip-status">{statusLabel(order.order_status)}</span></p></section></div>
      <p className="admin-copy no-print">Product names are clickable. Select a product to view its complete catalogue details, variants and stock.</p><div className="slip-items"><table><thead><tr><th>Item</th><th>SKU</th><th>Qty</th><th>Unit price</th><th>Total</th></tr></thead><tbody>{groupedItems.map((group, groupIndex) => { const quantity = group.rows.reduce((sum, item) => sum + Number(item.quantity), 0); const total = group.rows.reduce((sum, item) => sum + Number(item.line_total), 0); const variants = group.rows.map((item) => ({ item, label: formatVariantSnapshot(item.variant_snapshot) })); const skus = group.rows.map((item) => item.sku_snapshot).filter((sku): sku is string => Boolean(sku)); return <tr key={group.rows[0].id}><td><button type="button" className="admin-product-detail-link" disabled={!group.rows[0].product_id} onClick={() => group.rows[0].product_id && setSelectedProductId(group.rows[0].product_id)}>{groupIndex + 1}. {group.productName}</button>{variants.map(({ item, label }) => label ? <small key={item.id}>{label} · Qty {item.quantity}</small> : group.rows.length > 1 ? <small key={item.id}>Qty {item.quantity}</small> : null)}</td><td>{skus.length ? skus.map((sku, index) => <small key={sku + index}>{sku}</small>) : '—'}</td><td>{quantity}</td><td>{group.rows.length === 1 ? formatMoney(group.rows[0].unit_price) : <small>{group.rows.map((item) => formatMoney(item.unit_price)).join(' / ')}</small>}</td><td>{formatMoney(total)}</td></tr> })}</tbody></table></div>
      <div className="slip-total"><span>Subtotal</span><b>{formatMoney(order.subtotal)}</b><span>Delivery</span><b>{formatMoney(order.delivery_fee)}</b><span>Discount</span><b>− {formatMoney(order.discount_amount)}</b><strong>Grand total</strong><strong>{formatMoney(order.total)}</strong></div>
      <footer><strong>Thank you for shopping with JTBazar.</strong><span>We appreciate your order.</span></footer>
    </article>
    {selectedProductId && <AdminProductDetails id={selectedProductId} onClose={() => setSelectedProductId(null)} onEdit={() => setSelectedProductId(null)} />}
  </section>
}


function Inventory() {
  const { push } = useToast()
  const [items, setItems] = useState<AdminInventory[]>([])
  const [products, setProducts] = useState<AdminProduct[]>([])
  const [variantOptions, setVariantOptions] = useState<AdminVariant[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [editingProductId, setEditingProductId] = useState<string | null>(null)
  const [editQuantities, setEditQuantities] = useState<Record<string, string>>({})
  const [editNote, setEditNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [selectedProductId, setSelectedProductId] = useState('')
  const [selectedVariantId, setSelectedVariantId] = useState('')
  const [newQuantity, setNewQuantity] = useState('0')
  const [newNote, setNewNote] = useState('Initial stock entry')
  const load = (quiet = false) => { if (!quiet) setLoading(true); setError(null); void listAdminInventory().then(setItems).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Inventory could not be loaded.')).finally(() => { if (!quiet) setLoading(false) }) }
  useEffect(load, [])
  useAutoRefresh(load)
  useEffect(() => {
    void listAdminProducts().then(setProducts).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Products could not be loaded for inventory.'))
  }, [])
  useEffect(() => {
    let active = true
    setVariantOptions([])
    setSelectedVariantId('')
    if (selectedProductId) void getAdminProductEditor(selectedProductId).then((detail) => { if (active) setVariantOptions(detail?.variants ?? []) }).catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Product variants could not be loaded.') })
    return () => { active = false }
  }, [selectedProductId])
  const productGroups = Object.values(items.reduce<Record<string, { productId: string; productName: string; rows: AdminInventory[] }>>((groups, item) => { const group = groups[item.product_id] ?? { productId: item.product_id, productName: item.product_name, rows: [] }; group.rows.push(item); groups[item.product_id] = group; return groups }, {}))
  function startAdjust(group: { productId: string; rows: AdminInventory[] }) { setEditingProductId(group.productId); setEditQuantities(Object.fromEntries(group.rows.map((row) => [row.id, String(row.quantity)]))); setEditNote('') }
  async function saveAdjustment(event: FormEvent<HTMLFormElement>, rows: AdminInventory[]) {
    event.preventDefault()
    if (!editNote.trim()) { setError('Add one reason for this stock adjustment.'); return }
    const changes = rows.map((row) => ({ row, value: Number(editQuantities[row.id]) }))
    if (changes.some(({ value }) => !Number.isInteger(value) || value < 0)) { setError('Every variant quantity must be a whole number of zero or more.'); return }
    setSaving(true); setError(null)
    if (reconciledRpcsEnabled()) {
      try {
        await adjustInventoryBatch(changes.map((change) => ({ inventoryId: change.row.id, quantity: change.value })), editNote.trim())
        setEditingProductId(null); setEditNote(''); push(`All ${changes.length} variant stock record(s) updated with the same reason.`); load()
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Inventory update failed. Refresh before retrying.')
        load()
      } finally { setSaving(false) }
      return
    }
    const completed: Array<{ row: AdminInventory; previousQuantity: number }> = []
    try {
      for (const change of changes) {
        await adjustInventory(change.row.id, change.value, editNote.trim())
        completed.push({ row: change.row, previousQuantity: Number(change.row.quantity) })
      }
      setEditingProductId(null); setEditNote(''); push(`All ${changes.length} variant stock record(s) updated with the same reason.`); load()
    } catch (cause) {
      const rollbackNote = 'Rollback after a failed multi-variant stock adjustment'
      const rollbackFailures: string[] = []
      for (const saved of completed.reverse()) {
        try { await adjustInventory(saved.row.id, saved.previousQuantity, rollbackNote) }
        catch { rollbackFailures.push(saved.row.variant_name ?? 'Default product') }
      }
      const original = cause instanceof Error ? cause.message : 'Inventory update failed.'
      setError(rollbackFailures.length === 0
        ? `${original} No partial changes remain; earlier variant updates were rolled back.`
        : `${original} Some earlier variants could not be rolled back automatically: ${rollbackFailures.join(', ')}. Refresh and check those rows before retrying.`)
      load()
    }
    finally { setSaving(false) }
  }
  async function addOrUpdateStock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = Number(newQuantity)
    if (!selectedProductId) { setError('Select a product first.'); return }
    if (variantOptions.length > 0 && !selectedVariantId) { setError('Select the variant whose stock you want to manage.'); return }
    if (!Number.isInteger(value) || value < 0) { setError('Quantity must be a whole number of zero or more.'); return }
    if (!newNote.trim()) { setError('Enter a reason for this stock entry.'); return }
    setSaving(true); setError(null)
    try {
      await saveAdminProductInventory(selectedProductId, variantOptions.length ? selectedVariantId : null, value, newNote.trim())
      const product = products.find((row) => row.id === selectedProductId)
      push(`Stock saved for ${product?.name ?? 'product'}.`)
      setAddOpen(false); setSelectedProductId(''); setSelectedVariantId(''); setNewQuantity('0'); setNewNote('Initial stock entry')
      load()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Stock could not be saved.') }
    finally { setSaving(false) }
  }
  return <section className="admin-content">
    <div className="admin-page-heading"><div><p className="admin-kicker">Orders &amp; fulfilment</p><h2>Inventory</h2><p className="admin-copy">Create stock records or adjust every variant of a product together with one shared reason.</p></div><div className="admin-heading-actions"><button type="button" className="admin-button" onClick={() => setAddOpen((value) => !value)}><Plus size={15}/>{addOpen ? 'Close stock form' : 'Add / update stock'}</button></div></div>
    {addOpen && <form className="admin-panel admin-form admin-inventory-add" onSubmit={(event) => void addOrUpdateStock(event)}>
      <div className="admin-panel-heading"><div><p className="admin-kicker">Inventory entry</p><h3>Add or update product stock</h3><p className="admin-copy">Choose a product and, when it has options, select the exact variant. Saving enables inventory tracking for that product.</p></div></div>
      <div className="admin-form-grid">
        <label className="admin-form-span">Product<select required value={selectedProductId} onChange={(event) => setSelectedProductId(event.target.value)}><option value="">Select product</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select></label>
        {variantOptions.length > 0 && <label className="admin-form-span">Variant<select required value={selectedVariantId} onChange={(event) => setSelectedVariantId(event.target.value)}><option value="">Select variant</option>{variantOptions.map((variant) => <option key={variant.id} value={variant.id}>{variant.option_label}: {variant.option_value}{variant.sku ? ` · ${variant.sku}` : ''}</option>)}</select></label>}
        <label>Available quantity<input type="number" min="0" step="1" required value={newQuantity} onChange={(event) => setNewQuantity(event.target.value)}/></label>
        <label className="admin-form-span">Reason<input required value={newNote} onChange={(event) => setNewNote(event.target.value)} placeholder="e.g. Initial stock / supplier restock"/></label>
      </div>
      <div className="admin-form-actions"><button type="button" className="admin-button admin-button--outline" disabled={saving} onClick={() => setAddOpen(false)}>Cancel</button><button type="submit" className="admin-button" disabled={saving || !selectedProductId}>{saving ? 'Saving…' : 'Save stock'}</button></div>
    </form>}
    <div className="admin-inventory-refresh"><button type="button" className="admin-button admin-button--outline" onClick={() => load()} disabled={loading}><RefreshCw size={15} /> Refresh stock</button></div>
    {error && <ErrorState message={error} retry={load}/>}
    {loading ? <Loading/> : items.length === 0 ? <Empty title="No inventory records" detail="Use Add / update stock to create the first base-product or variant stock record." action={<button type="button" className="admin-button" onClick={() => setAddOpen(true)}><Plus size={15}/> Add inventory</button>}/> :
      <div className="admin-table-wrap"><TableTools/><table className="admin-table"><thead><tr><th>Product</th><th>Variants</th><th>Total quantity</th><th>Updated</th><th>Adjust</th></tr></thead><tbody>{productGroups.map((group) => { const total = group.rows.reduce((sum, row) => sum + Number(row.quantity), 0); const updated = group.rows.reduce((latest, row) => row.updated_at > latest ? row.updated_at : latest, group.rows[0].updated_at); const low = group.rows.some((row) => row.low_stock_threshold !== null && row.quantity <= row.low_stock_threshold); return <tr key={group.productId}><td><strong>{group.productName}</strong></td><td>{group.rows.length === 1 && !group.rows[0].variant_id ? 'Default' : <><strong>{group.rows.length} variants</strong><small>{group.rows.map((row) => row.variant_name ?? 'Default').join(' · ')}</small></>}</td><td><strong className={low ? 'admin-low-stock' : ''}>{total}</strong><small><em className={statusClass(low ? 'low_stock' : 'available')}>{low ? 'Low stock' : 'Available'}</em></small></td><td>{formatDate(updated)}</td><td><RowActionMenu label={`More actions for ${group.productName}`} actions={[{ label: 'Edit stock', icon: <Boxes size={14}/>, onClick: () => startAdjust(group) }]} /></td></tr> })}</tbody></table></div>}
    {editingProductId && (() => { const group = productGroups.find((entry) => entry.productId === editingProductId); if (!group) return null; return <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setEditingProductId(null) }}><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="inventory-edit-title"><div className="admin-panel-heading"><div><p className="admin-kicker">Inventory adjustment</p><h3 id="inventory-edit-title">{group.productName}</h3><p className="admin-copy">Edit every variant quantity together. Each variant remains a separate stock record.</p></div><button type="button" className="admin-icon-button" aria-label="Close inventory editor" disabled={saving} onClick={() => setEditingProductId(null)}><X size={18}/></button></div><form className="admin-form" onSubmit={(event) => void saveAdjustment(event, group.rows)}><div className="admin-form-grid">{group.rows.map((row) => <label key={row.id}>{row.variant_name ?? 'Default product'}<input type="number" min="0" step="1" required value={editQuantities[row.id] ?? '0'} onChange={(event) => setEditQuantities((current) => ({ ...current, [row.id]: event.target.value }))}/><small>Current: {row.quantity} · Threshold: {row.low_stock_threshold ?? 'Not set'}</small></label>)}<label className="admin-form-span">Adjustment reason<input required value={editNote} onChange={(event) => setEditNote(event.target.value)} placeholder="e.g. Stock count / supplier restock"/></label></div><div className="admin-form-actions"><button type="button" className="admin-button admin-button--outline" disabled={saving} onClick={() => setEditingProductId(null)}>Cancel</button><button type="submit" className="admin-button" disabled={saving}>{saving ? 'Saving…' : 'Save all quantities'}</button></div></form></section></div> })()}
  </section>
}
function Sellers() {
  const { push } = useToast()
  const [items, setItems] = useState<AdminSeller[]>([])
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(12)
  const [total, setTotal] = useState(0)
  const [status, setStatus] = useState('all')
  const [businessType, setBusinessType] = useState('all')
  const [error, setError] = useState<string | null>(null)
  const [detailsTarget, setDetailsTarget] = useState<AdminSeller | null>(null)
  const [approveTarget, setApproveTarget] = useState<AdminSeller | null>(null)
  const [detailsTab, setDetailsTab] = useState<'overview' | 'documents' | 'location'>('overview')
  const sellerDetailTabs = [
    { id: 'overview' as const, label: 'Profile & review' },
    { id: 'documents' as const, label: 'Verification documents' },
    { id: 'location' as const, label: 'Address & map' },
  ]
  const [reasonTarget, setReasonTarget] = useState<{ item: AdminSeller; status: 'rejected' | 'suspended' } | null>(null)
  const [reason, setReason] = useState('')
  const [savingReview, setSavingReview] = useState(false)
  const [savingReviewId, setSavingReviewId] = useState<string | null>(null)
  const [savingPermissionId, setSavingPermissionId] = useState<string | null>(null)
  const [savingVendorLockId, setSavingVendorLockId] = useState<string | null>(null)
  const [savingCommissionId, setSavingCommissionId] = useState<string | null>(null)
  const vendorLockInFlightRef = useRef<Set<string>>(new Set())
  const commissionInFlightRef = useRef<Set<string>>(new Set())
  const publishingInFlightRef = useRef<Set<string>>(new Set())
  const load = () => {
    setError(null)
    void listSellerApplicationsPage(status, search, page, pageSize, businessType).then((result) => { setItems(result.items); setTotal(result.count) }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Seller applications could not be loaded.'))
  }
  useEffect(load, [status, search, page, pageSize, businessType])
  useAutoRefresh(load)

  async function review(item: AdminSeller, next: AdminSeller['status'], reviewReason?: string) {
    try {
      setSavingReview(true)
      setSavingReviewId(item.id)
      const result = await reviewSellerApplication(item.id, next, reviewReason) as { email_queued?: boolean }
      const needsEmail = next === 'approved' || next === 'rejected'
      const queued = result.email_queued
      const actionLabel = next === 'approved' ? 'Seller approved' : next === 'rejected' ? 'Seller application rejected' : `Seller ${next}`
      push(needsEmail ? `${actionLabel}${queued ? '; notification email queued for delivery.' : '; no new email was queued.'}` : `${actionLabel}.`, 'success')
      setReasonTarget(null)
      setReason('')
      load()
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Seller review failed.', 'error')
    } finally {
      setSavingReview(false)
      setSavingReviewId((current) => current === item.id ? null : current)
    }
  }

  async function confirmApproval() {
    if (!approveTarget || savingReview) return
    const item = approveTarget
    await review(item, 'approved')
    setApproveTarget(null)
  }

  async function toggleVendorLock(item: AdminSeller) {
    if (vendorLockInFlightRef.current.has(item.id)) return
    vendorLockInFlightRef.current.add(item.id)
    const nextLocked = !item.vendor_locked
    const action = nextLocked ? 'lock' : 'unlock'
    if (!window.confirm(`Are you sure you want to ${action} ${item.shop_name}? ${item.vendor_locked ? 'The seller will be able to edit again.' : 'The seller will not be able to change shop, products or inventory.'}`)) {
      vendorLockInFlightRef.current.delete(item.id)
      return
    }
    setSavingVendorLockId(item.id)
    try {
      const saved = await setAdminVendorLock(item.id, nextLocked)
      const locked = saved?.vendor_locked ?? nextLocked
      setItems((current) => current.map((row) => row.id === item.id ? { ...row, vendor_locked: locked } : row))
      setDetailsTarget((current) => current?.id === item.id ? { ...current, vendor_locked: locked } : current)
      push(locked ? 'Vendor locked. Seller editing and database writes are blocked.' : 'Vendor unlocked. Seller editing is enabled again.', 'success')
      load()
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Vendor lock could not be changed.', 'error')
    } finally {
      vendorLockInFlightRef.current.delete(item.id)
      setSavingVendorLockId((current) => current === item.id ? null : current)
    }
  }

  async function toggleVendorCommission(item: AdminSeller) {
    if (commissionInFlightRef.current.has(item.id)) return
    commissionInFlightRef.current.add(item.id)
    const nextEnabled = item.commission_enabled === false
    const action = nextEnabled ? 'enable' : 'disable'
    if (!window.confirm(nextEnabled
      ? `Enable commission for ${item.shop_name}? The current category/global commission rate will apply to all of this vendor's products and future listings.`
      : `Disable commission for ${item.shop_name}? Commission will be removed from all existing product prices and will remain off for future products. Previously placed orders will keep their saved commission.`)) {
      commissionInFlightRef.current.delete(item.id)
      return
    }
    setSavingCommissionId(item.id)
    try {
      const result = await setAdminVendorCommissionEnabled(item.id, nextEnabled)
      setItems((current) => current.map((row) => row.id === item.id ? { ...row, commission_enabled: nextEnabled } : row))
      setDetailsTarget((current) => current?.id === item.id ? { ...current, commission_enabled: nextEnabled } : current)
      push(nextEnabled
        ? `Commission enabled for ${item.shop_name}. Existing and future products now use the applicable commission rate.`
        : `Commission disabled for ${item.shop_name}. ${result.products_updated} existing products updated; future products will also have 0% commission.`, 'success')
      load()
    } catch (cause) {
      push(cause instanceof Error ? cause.message : `Could not ${action} vendor commission.`, 'error')
    } finally {
      commissionInFlightRef.current.delete(item.id)
      setSavingCommissionId((current) => current === item.id ? null : current)
    }
  }

  async function toggleProductPublishingPermission(item: AdminSeller) {
    if (publishingInFlightRef.current.has(item.id)) return
    if (item.status !== 'approved') {
      push('Only approved vendors can receive trusted publishing permission.', 'error')
      return
    }
    publishingInFlightRef.current.add(item.id)
    const next = !item.allow_product_publishing_without_review
    const action = next ? 'allow products to publish without review' : 'require admin approval for future products and edits'
    if (!window.confirm(`Are you sure you want to ${action} for ${item.shop_name}? Admins can still block products and revoke this permission.`)) {
      publishingInFlightRef.current.delete(item.id)
      return
    }
    try {
      setSavingPermissionId(item.id)
      await setAdminVendorProductPublishingPermission(item.id, next)
      push(next ? 'Trusted publishing enabled. Future product additions and edits can publish immediately.' : 'Trusted publishing revoked. Future product additions and edits require admin review.', 'success')
      load()
      if (detailsTarget?.id === item.id) setDetailsTarget({ ...detailsTarget, allow_product_publishing_without_review: next })
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Vendor publishing permission could not be changed.', 'error')
    } finally {
      publishingInFlightRef.current.delete(item.id)
      setSavingPermissionId((current) => current === item.id ? null : current)
    }
  }

  function openReasonModal(item: AdminSeller, next: 'rejected' | 'suspended') {
    setReasonTarget({ item, status: next })
    setReason(item.rejection_reason ?? '')
  }

  function submitReason(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const clean = reason.trim()
    if (clean.length < 3) {
      push('Enter a review reason of at least 3 characters.', 'error')
      return
    }
    if (clean.length > 1000) {
      push('The review reason must be 1,000 characters or fewer.', 'error')
      return
    }
    if (reasonTarget) void review(reasonTarget.item, reasonTarget.status, clean)
  }

  return <section className="admin-content">
    <div className="admin-page-heading">
      <div><p className="admin-kicker">Vendor marketplace</p><h2>Sellers</h2><p className="admin-copy">Review vendor applications, verification documents and account permissions before approval.</p></div>
      <label className="admin-search"><Search size={16}/><input aria-label="Search sellers" value={search} onChange={(event) => { setSearch(event.target.value); setPage(0) }} placeholder="Search shop, email or phone"/></label><select aria-label="Filter vendors by business type" value={businessType} onChange={(event) => { setBusinessType(event.target.value); setPage(0) }}><option value="all">All business types</option><option value="restaurant">Restaurant / Food</option><option value="bakery">Bakery</option><option value="cafe">Cafe</option><option value="grocery_store">Grocery</option><option value="retail_store">E-commerce / Retail</option><option value="individual_seller">Individual seller</option></select><select value={status} onChange={(event) => { setStatus(event.target.value); setPage(0) }}>
        <option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="suspended">Suspended</option><option value="all">All</option>
      </select>
    </div>
    {error ? <ErrorState message={error} retry={load} /> : items.length === 0 ? <Empty title="No seller applications" detail="Change the filter to Pending to focus on applications awaiting review." /> :
      <div className="admin-table-wrap"><table className="admin-table">
        <thead><tr><th>Shop</th><th>Business type</th><th>Contact</th><th>Status</th><th>Trusted publishing</th><th>Commission</th><th>Submitted</th><th>Actions</th></tr></thead>
        <tbody>{items.map((item) => <Fragment key={item.id}>
          <tr>
            <td className="admin-seller-shop-cell"><strong>{item.shop_name}</strong><small>{item.slug}</small></td>
            <td>{statusLabel(item.business_type ?? 'individual_seller')}</td>
            <td>{item.contact_email ?? '-'}{item.phone && <small>{item.phone}</small>}</td>
            <td><em className={statusClass(item.status)}>{statusLabel(item.status)}</em>{item.vendor_locked && <small className="admin-status admin-status--suspended">Locked</small>}{item.rejection_reason && <small>Review note: {item.rejection_reason}</small>}</td>
            <td>{item.allow_product_publishing_without_review ? <em className="admin-status admin-status--approved">Enabled</em> : <em className="admin-status">Approval required</em>}</td>
            <td><button type="button" className={item.commission_enabled === false ? 'admin-small-button' : 'admin-small-button admin-small-button--danger'} disabled={savingCommissionId === item.id} aria-pressed={item.commission_enabled !== false} aria-label={`Commission ${item.commission_enabled === false ? 'off' : 'on'} for ${item.shop_name}`} title={item.commission_enabled === false ? 'Enable commission for this vendor' : 'Disable commission for this vendor'} onClick={() => void toggleVendorCommission(item)}>{savingCommissionId === item.id ? <><LoaderCircle size={14} className="admin-inline-spinner" /> Saving...</> : item.commission_enabled === false ? 'Commission OFF' : 'Commission ON'}</button></td>
            <td>{formatDate(item.created_at)}</td>
            <td><div className="admin-action-row">
              {(item.status === 'pending' || item.status === 'rejected') && <button type="button" className="admin-button" disabled={savingReviewId === item.id} onClick={() => setApproveTarget(item)}><Check size={14}/> Approve</button>}
              {item.status === 'pending' && <button type="button" className="admin-button admin-button--danger" disabled={savingReviewId === item.id} onClick={() => openReasonModal(item, 'rejected')}><X size={14}/> Reject</button>}
              <RowActionMenu label={`More actions for ${item.shop_name}`} actions={[
              { label: 'View shop details', icon: <Eye size={14}/>, onClick: () => { setDetailsTab('overview'); setDetailsTarget(item) } },
              ...(item.status === 'rejected' ? [{ label: 'Update rejection', icon: <X size={14}/>, danger: true, onClick: () => openReasonModal(item, 'rejected') }] : []),
              ...(item.status === 'approved' ? [{ label: 'Suspend vendor', icon: <ShieldAlert size={14}/>, danger: true, onClick: () => openReasonModal(item, 'suspended') }] : []),
              ...(item.status === 'suspended' ? [{ label: savingReviewId === item.id ? 'Reactivating…' : 'Reactivate vendor', icon: <Check size={14}/>, disabled: savingReviewId === item.id, onClick: () => void review(item, 'approved') }] : []),
              { label: savingVendorLockId === item.id ? 'Updating lock…' : item.vendor_locked ? 'Unlock vendor' : 'Lock vendor', icon: <ShieldAlert size={14}/>, danger: !item.vendor_locked, disabled: savingVendorLockId === item.id, onClick: () => void toggleVendorLock(item) },
              { label: savingPermissionId === item.id ? 'Updating permission…' : item.allow_product_publishing_without_review ? 'Revoke publish permission' : 'Allow direct publishing', icon: item.allow_product_publishing_without_review ? <EyeOff size={14}/> : <Eye size={14}/>, danger: item.allow_product_publishing_without_review, disabled: savingPermissionId === item.id || item.status !== 'approved', onClick: () => void toggleProductPublishingPermission(item) },
            ]} /></div></td>
          </tr>

        </Fragment>)}</tbody>
      </table><Pagination page={page} pageSize={pageSize} total={total} onPage={setPage} onPageSize={(size) => { setPageSize(size); setPage(0) }}/></div>}
    {detailsTarget && <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailsTarget(null) }}>
      <section className="admin-modal admin-seller-details-modal" role="dialog" aria-modal="true" aria-labelledby="seller-details-title">
        <div className="admin-panel-heading"><div><p className="admin-kicker">Seller application details</p><h3 id="seller-details-title">{detailsTarget.shop_name}</h3><p className="admin-copy">{detailsTarget.slug}</p></div><button type="button" className="admin-icon-button" aria-label="Close details" onClick={() => setDetailsTarget(null)}><X size={17} /></button></div>
        <div className="admin-profile-summary">
          <div><p className="admin-kicker">Application profile</p><strong>{detailsTarget.shop_name}</strong><small>{detailsTarget.contact_email || 'No email'} · {detailsTarget.phone || 'No phone'}</small></div>
          <div><em className={statusClass(detailsTarget.status)}>{statusLabel(detailsTarget.status)}</em>{detailsTarget.vendor_locked && <em className={statusClass('suspended')}>Vendor locked</em>}</div>
        </div>
        <div className="admin-detail-tabs" role="tablist" aria-label="Seller application details">{sellerDetailTabs.map((tab) => <button key={tab.id} type="button" role="tab" aria-selected={detailsTab === tab.id} className={detailsTab === tab.id ? 'is-active' : ''} onClick={() => setDetailsTab(tab.id)}>{tab.label}</button>)}</div>
        {detailsTab === 'overview' && <div className="admin-seller-details">
          <section className="admin-seller-details__wide"><h4>Shop description</h4><p>{detailsTarget.description || 'No description provided.'}</p></section>
          <section><h4>Contact information</h4><p><strong>Email:</strong> {detailsTarget.contact_email || 'Not provided'}</p><p><strong>Phone:</strong> {detailsTarget.phone || 'Not provided'}</p></section>
          <section><h4>Identity and business details</h4><p><strong>Business category:</strong> {statusLabel(detailsTarget.business_type ?? 'individual_seller')}</p><p><strong>Legal business structure:</strong> {detailsTarget.vendor_type ? statusLabel(detailsTarget.vendor_type) : 'Not provided'}</p><p><strong>Trusted product publishing:</strong> {detailsTarget.allow_product_publishing_without_review ? 'Enabled' : 'Admin approval required'}</p><p><strong>Vendor commission:</strong> {detailsTarget.commission_enabled === false ? 'OFF — 0% on existing and future products' : 'ON — applicable global/category rate'}</p><p><strong>Owner full legal name:</strong> {detailsTarget.owner_full_name || 'Not provided'}</p><p><strong>CNIC number:</strong> {detailsTarget.cnic_number ? `•••••••••${detailsTarget.cnic_number.slice(-4)}` : 'Not provided'}</p><p><strong>Shop location details:</strong> {detailsTarget.shop_location_text || 'Not provided'}</p></section>
          <section><h4>Application status</h4><p><strong>Status:</strong> <em className={statusClass(detailsTarget.status)}>{statusLabel(detailsTarget.status)}</em></p><p><strong>Submitted:</strong> {formatDate(detailsTarget.created_at)}</p>{detailsTarget.vendor_locked && <p>Vendor account is locked. The seller cannot change shop details, products or inventory.</p>}{detailsTarget.rejection_reason && <p><strong>Review note:</strong> {detailsTarget.rejection_reason}</p>}<button type="button" className={detailsTarget.vendor_locked ? 'admin-small-button' : 'admin-small-button admin-small-button--danger'} disabled={savingVendorLockId === detailsTarget.id} onClick={() => void toggleVendorLock(detailsTarget)}>{savingVendorLockId === detailsTarget.id ? 'Updating lock…' : detailsTarget.vendor_locked ? 'Unlock vendor' : 'Lock vendor'}</button></section>
        </div>}{detailsTab === 'location' && <div className="admin-seller-details">
          <section><h4>Current address</h4><p>{detailsTarget.current_address || 'Not provided'}</p></section>
          <section><h4>Complete address</h4><p>{detailsTarget.complete_address || 'Not provided'}</p></section>
          <section><h4>Shop location</h4><p><strong>Area / map label:</strong> {cleanLocationLabel(detailsTarget.shop_location_label) || 'Not provided'}</p><p><strong>Coordinates:</strong> {coordinatePair(detailsTarget.shop_lat, detailsTarget.shop_lng) ?? 'Not captured'}</p>{coordinatePair(detailsTarget.shop_lat, detailsTarget.shop_lng) && <a href={`https://www.google.com/maps?q=${encodeURIComponent(coordinatePair(detailsTarget.shop_lat, detailsTarget.shop_lng) ?? '')}`} target="_blank" rel="noreferrer">Open shop location in Google Maps</a>}</section>
        </div>}{detailsTab === 'documents' && <div className="admin-seller-details">
          <section><h4>CNIC front image</h4>{detailsTarget.cnic_front_path ? <><p>Private CNIC front image is available.</p><SellerDocumentLink path={detailsTarget.cnic_front_path} sellerProfileId={detailsTarget.id} documentType="cnic_front" label="View CNIC front" /></> : <p>No CNIC front image uploaded.</p>}</section>
          <section><h4>CNIC back image</h4>{detailsTarget.cnic_back_path ? <><p>Private CNIC back image is available.</p><SellerDocumentLink path={detailsTarget.cnic_back_path} sellerProfileId={detailsTarget.id} documentType="cnic_back" label="View CNIC back" /></> : <p>No CNIC back image uploaded.</p>}</section>
          <section><h4>Shop business information PDF</h4>{detailsTarget.document_path ? <><p>Private seller-prepared business profile PDF is available for administrator review.</p><SellerDocumentLink path={detailsTarget.document_path} sellerProfileId={detailsTarget.id} documentType="business_document" label="View business information PDF" /></> : <p>No business information PDF uploaded.</p>}</section>
        </div>}
      </section>
    </div>}
    {reasonTarget && <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !savingReview) { setReasonTarget(null); setReason('') } }}>
      <section className="admin-modal admin-seller-review-modal" role="dialog" aria-modal="true" aria-labelledby="seller-review-title">
        <div className="admin-panel-heading"><div><p className="admin-kicker">Vendor application review</p><h3 id="seller-review-title">{reasonTarget.status === 'rejected' ? 'Reject application' : 'Suspend vendor'}</h3></div><button type="button" className="admin-icon-button" aria-label="Close" disabled={savingReview} onClick={() => { setReasonTarget(null); setReason('') }}><X size={17}/></button></div>
        <p className="admin-copy">{reasonTarget.item.shop_name} · The vendor will see this note and can use it to correct a rejected application.</p>
        <form onSubmit={submitReason}>
          <label htmlFor="seller-review-reason">Reason / correction notes <span>*</span></label>
          <textarea id="seller-review-reason" value={reason} onChange={(event) => setReason(event.target.value)} required minLength={3} maxLength={1000} rows={5} placeholder="Explain what needs to be corrected…" />
          <div className="admin-action-row"><button type="button" className="admin-button admin-button--outline" disabled={savingReview} onClick={() => { setReasonTarget(null); setReason('') }}>Cancel</button><button type="submit" className={reasonTarget.status === 'rejected' ? 'admin-button admin-button--danger' : 'admin-button'} disabled={savingReview || reason.trim().length < 3}>{savingReview ? <><LoaderCircle size={14} className="admin-inline-spinner" /> Processing...</> : reasonTarget.status === 'rejected' ? 'Reject application' : 'Confirm suspension'}</button></div>
        </form>
      </section>
    </div>}
    {approveTarget && <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !savingReview) setApproveTarget(null) }}>
      <section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="seller-approve-title">
        <div className="admin-panel-heading"><div><p className="admin-kicker">Vendor application review</p><h3 id="seller-approve-title">Approve {approveTarget.shop_name}?</h3></div><button type="button" className="admin-icon-button" aria-label="Close approval dialog" disabled={savingReview} onClick={() => setApproveTarget(null)}><X size={17}/></button></div>
        <p className="admin-copy">This will approve the seller application through the Central Backend and enable the vendor account according to the existing approval workflow.</p>
        <div className="admin-action-row"><button type="button" className="admin-button admin-button--outline" disabled={savingReview} onClick={() => setApproveTarget(null)}>Cancel</button><button type="button" className="admin-button" disabled={savingReview} onClick={() => void confirmApproval()}>{savingReview ? 'Approving…' : 'Confirm approval'}</button></div>
      </section>
    </div>}
  </section>
}

function formatCaseVariant(value: unknown): string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return typeof value === 'string' ? value : ''
  return Object.entries(value as Record<string, unknown>).map(([key, entry]) => {
    if (entry === null || entry === undefined || entry === '') return ''
    if (typeof entry === 'object') return Object.entries(entry as Record<string, unknown>).map(([nestedKey, nestedValue]) => nestedValue == null ? '' : nestedKey + ': ' + String(nestedValue)).filter(Boolean).join(', ')
    return key.replace(/_/g, ' ') + ': ' + String(entry)
  }).filter(Boolean).join(' · ')
}

function formatCaseAddress(value: unknown): string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return ''
  const address = value as Record<string, unknown>
  return [address.address_line_1, address.address_line_2, address.area, address.city, address.province, address.postal_code, address.country]
    .filter((part) => typeof part === 'string' && part.trim()).join(', ')
}

function Cases() {
  const { push } = useToast()
  const [items, setItems] = useState<AdminCaseDetail[]>([])
  const [status, setStatus] = useState('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = () => { setError(null); void listMarketplaceCases(status).then((rows) => { setItems(rows); setSelectedId((current) => current && rows.some((row) => row.id === current) ? current : null) }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Marketplace cases could not be loaded.')) }
  useEffect(load, [status])
  useAutoRefresh(load)
  const selected = items.find((item) => item.id === selectedId) ?? null
  async function decide(item: AdminCaseDetail, next: AdminCaseDetail['status']) {
    const decision = window.prompt('Record the administrative decision', item.admin_decision ?? '')
    if (!decision?.trim()) return
    try {
      await decideMarketplaceCase(item.id, next, decision.trim())
      push('Case decision recorded.', 'success')
      load()
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Case decision failed.', 'error')
    }
  }
  return <section className="admin-content">
    <div className="admin-page-heading"><div><p className="admin-kicker">Communication &amp; support</p><h2>Cases</h2><p className="admin-copy">Investigate returns, refunds and complaints with evidence from both customer and seller.</p></div><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">All statuses</option><option value="open">Open</option><option value="seller_responded">Seller responded</option><option value="under_review">Under review</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="resolved">Resolved</option></select></div>
    {error ? <ErrorState message={error} retry={load} /> : items.length === 0 ? <Empty title="No cases" detail="Buyer returns, refund requests and complaints will appear here once submitted." /> : <div className="admin-table-wrap"><TableTools /><table className="admin-table"><thead><tr><th>Type</th><th>Customer reason</th><th>Order / product</th><th>Status</th><th>Opened</th><th>Actions</th></tr></thead><tbody>{items.map((item) => <tr key={item.id}>
      <td><em className={statusClass(item.case_type)}>{statusLabel(item.case_type)}</em></td>
      <td>{item.reason}</td>
      <td><strong>{item.order?.order_number ?? item.order_id}</strong><small>{item.order_item?.product_name_snapshot ?? 'Product unavailable'}</small></td>
      <td><em className={statusClass(item.status)}>{statusLabel(item.status)}</em></td>
      <td>{formatDate(item.created_at)}</td>
      <td><RowActionMenu label={`More actions for ${item.order?.order_number ?? item.order_id}`} actions={[
        { label: selectedId === item.id ? 'Hide details' : 'View details', icon: <Eye size={14}/>, onClick: () => setSelectedId(selectedId === item.id ? null : item.id) },
        ...(!['resolved', 'rejected'].includes(item.status) ? [
          { label: 'Approve case', icon: <Check size={14}/>, onClick: () => void decide(item, 'approved') },
          { label: 'Reject case', icon: <X size={14}/>, danger: true, onClick: () => void decide(item, 'rejected') },
        ] : []),
      ]} />{item.admin_decision && <small>{item.admin_decision}</small>}</td>
    </tr>)}</tbody></table></div>}
    {selected && <article className="admin-case-detail">
      <div className="admin-panel-heading"><div><p className="admin-kicker">Case details</p><h3>{statusLabel(selected.case_type)} · {selected.order?.order_number ?? selected.order_id}</h3></div><button type="button" className="admin-icon-button" onClick={() => setSelectedId(null)}><X size={17} /></button></div>
      <div className="admin-case-detail__grid">
        <section><h4>Customer</h4><strong>{selected.order?.customer_name ?? 'Customer details unavailable'}</strong><p>{selected.order?.customer_phone ?? 'Phone not available'}</p><p>{selected.order?.customer_email ?? 'Email not provided'}</p><p>{formatCaseAddress(selected.order?.shipping_address_snapshot) || 'Delivery address unavailable'}</p></section>
        <section><h4>Order</h4><p><strong>{selected.order?.order_number ?? selected.order_id}</strong></p><p>Status: {selected.order?.order_status ?? 'Unknown'}</p><p>Placed: {selected.order?.created_at ? formatDate(selected.order.created_at) : formatDate(selected.created_at)}</p><p>Order total: {selected.order ? formatMoney(selected.order.total) : 'Unavailable'}</p></section>
        <section className="admin-case-detail__product"><h4>Product involved</h4>{selected.product_image_url && <img src={selected.product_image_url} alt={selected.order_item?.product_name_snapshot ?? 'Product image'} />}<div><strong>{selected.order_item?.product_name_snapshot ?? 'Product details unavailable'}</strong><p>SKU: {selected.order_item?.sku_snapshot ?? '—'}</p><p>Variant: {formatCaseVariant(selected.order_item?.variant_snapshot) || 'Standard item'}</p><p>Quantity: {selected.order_item?.quantity ?? '—'}</p><p>Unit price: {selected.order_item ? formatMoney(selected.order_item.unit_price) : '—'}</p><p>Line total: {selected.order_item ? formatMoney(selected.order_item.line_total) : '—'}</p>{selected.order_item?.seller_name_snapshot && <p>Seller: {selected.order_item.seller_name_snapshot}</p>}</div></section>
        <section className="admin-case-detail__reason"><h4>Customer reason</h4><p>{selected.reason}</p>{selected.seller_response && <><h4>Seller response</h4><p>{selected.seller_response}</p></>}{selected.admin_decision && <><h4>Marketplace decision</h4><p>{selected.admin_decision}</p></>}</section>
        <section className="admin-case-detail__evidence"><h4>Submitted evidence image</h4>{selected.evidence_url ? <a href={selected.evidence_url} target="_blank" rel="noreferrer"><img src={selected.evidence_url} alt="Customer-submitted case evidence" /><span>Open full-size evidence</span></a> : <p>Evidence image is not available. Check the private storage bucket and access policies.</p>}</section>
      </div>
    </article>}
  </section>
}

function SupportTickets() {
  const { push } = useToast()
  const [items, setItems] = useState<AdminSupportInboxTicket[]>([])
  const [selected, setSelected] = useState<AdminSupportInboxTicket | null>(null)
  const [reply, setReply] = useState('')
  const [chatMessages, setChatMessages] = useState<AdminSupportChatMessage[]>([])
  const [chatLoading, setChatLoading] = useState(false)
  const [status, setStatus] = useState<AdminSupportInboxTicket['status']>('open')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const load = () => { setError(null); void listAdminSupportTickets().then(setItems).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Support tickets could not be loaded.')) }
  useEffect(load, [])
  useAutoRefresh(load)

  useEffect(() => {
    if (!selected) { setChatMessages([]); return }
    let active = true
    const refreshMessages = async () => {
      try {
        const rows = selected.ticket_kind === 'seller' ? await listAdminSellerSupportMessages(selected.id) : await listAdminCustomerSupportMessages(selected.id)
        if (active) setChatMessages(rows)
      } catch (cause) {
        if (active) push(cause instanceof Error ? cause.message : 'Chat messages could not be loaded.', 'error')
      } finally { if (active) setChatLoading(false) }
    }
    setChatLoading(true)
    void refreshMessages()
    const timer = window.setInterval(() => { void refreshMessages() }, 10000)
    return () => { active = false; window.clearInterval(timer) }
  }, [selected?.id, selected?.ticket_kind])

  function openChat(item: AdminSupportInboxTicket) {
    setSelected(item)
    setReply('')
    setStatus(item.status)
  }

  async function sendReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected || !reply.trim() || saving) return
    setSaving(true)
    try {
      const message = reply.trim()
      const chatMessage = selected.ticket_kind === 'seller' ? await sendAdminSellerSupportMessage(selected.id, message) : await sendAdminCustomerSupportMessage(selected.id, message)
      setChatMessages((current) => [...current, chatMessage])
      const emailed = await updateAdminSupportTicket(selected, status, message)
      const updated = { ...selected, status, admin_response: message, updated_at: new Date().toISOString() }
      setSelected(updated)
      setItems((current) => current.map((item) => item.id === updated.id && item.ticket_kind === updated.ticket_kind ? updated : item))
      setReply('')
      push(emailed ? 'Reply sent and customer notified.' : 'Reply saved, but the email notification could not be sent.', emailed ? 'success' : 'error')
      void listAdminSupportTickets().then(setItems).catch(() => undefined)
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Reply could not be sent.', 'error')
    } finally {
      setSaving(false)
    }
  }

  async function saveStatus(nextStatus: AdminSupportInboxTicket['status']) {
    if (!selected || saving) return
    setStatus(nextStatus)
    setSaving(true)
    try {
      await setAdminSupportTicketStatus(selected, nextStatus)
      const updated = { ...selected, status: nextStatus, updated_at: new Date().toISOString() }
      setSelected(updated)
      setItems((current) => current.map((item) => item.id === updated.id && item.ticket_kind === updated.ticket_kind ? updated : item))
      push('Ticket status updated.', 'success')
    } catch (cause) {
      setStatus(selected.status)
      push(cause instanceof Error ? cause.message : 'Ticket status could not be updated.', 'error')
    } finally {
      setSaving(false)
    }
  }

  return <section className="admin-content">
    <div className="admin-page-heading">
      <div><p className="admin-kicker">Communication &amp; support</p><h2>Support inbox</h2><p className="admin-copy">Select a ticket from the list to read its thread, update its status and reply from the composer below.</p></div>
      <button className="admin-button admin-button--outline" onClick={() => load()}><RefreshCw size={15} /> Refresh</button>
    </div>
    <div className="admin-support-summary">
      <div><span>Total tickets</span><strong>{items.length}</strong></div>
      <div><span>Open</span><strong>{items.filter((item) => item.status === 'open').length}</strong></div>
      <div><span>In progress</span><strong>{items.filter((item) => item.status === 'in_progress').length}</strong></div>
      <div><span>Resolved</span><strong>{items.filter((item) => item.status === 'resolved').length}</strong></div>
    </div>
    {error ? <ErrorState message={error} retry={load} /> : items.length === 0 ? <Empty title="No support tickets" detail="Customer and seller support requests will appear here." /> : <div className="admin-table-wrap admin-support-table-wrap">
      <TableTools />
      <table className="admin-table admin-support-table">
        <thead><tr><th>Requester</th><th>Ticket</th><th>Latest message</th><th>Status</th><th>Last activity</th><th>Conversation</th></tr></thead>
        <tbody>{items.map((item) => <tr key={`${item.ticket_kind}-${item.id}`} className={selected?.id === item.id && selected?.ticket_kind === item.ticket_kind ? 'is-selected' : undefined}>
          <td><div className="admin-support-requester"><span className="admin-support-avatar">{(item.requester_name || 'U').slice(0, 1).toUpperCase()}</span><span><strong>{item.requester_name}</strong><small>{item.ticket_kind === 'seller' ? 'Seller' : 'Customer'} · {item.requester_email || 'No email'}</small></span></div></td>
          <td><strong>{item.subject}</strong><small>Created {formatDate(item.created_at)}</small></td>
          <td><span className="admin-support-preview">{item.admin_response ? `JTBazar: ${item.admin_response}` : item.message}</span></td>
          <td><em className={statusClass(item.status)}>{statusLabel(item.status)}</em><small className="admin-support-read-state">{item.admin_response ? 'Responded' : 'Needs first reply'}</small></td>
          <td>{formatDate(item.updated_at)}</td>
          <td><RowActionMenu label={`More actions for ${item.subject}`} actions={[{ label: 'Open conversation', icon: <MessageSquare size={14}/>, onClick: () => openChat(item) }]} /></td>
        </tr>)}</tbody>
      </table>
    </div>}
    {selected && <div className="admin-modal-backdrop admin-chat-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setSelected(null) }}>
      <section className="admin-chat-modal" role="dialog" aria-modal="true" aria-labelledby="support-chat-title">
        <header className="admin-chat-header">
          <div className="admin-chat-person"><span className="admin-support-avatar admin-support-avatar--large">{(selected.requester_name || 'U').slice(0, 1).toUpperCase()}</span><div><p className="admin-kicker">{selected.ticket_kind === 'seller' ? 'Seller support' : 'Customer support'}</p><h3 id="support-chat-title">{selected.requester_name}</h3><small>{selected.requester_email}</small></div></div>
          <div className="admin-chat-header-actions"><button type="button" className="admin-button admin-button--outline" disabled={saving} onClick={() => setSelected(null)}>← Back to inbox</button><button type="button" className="admin-icon-button" aria-label="Close support conversation" disabled={saving} onClick={() => setSelected(null)}><X size={18} /></button></div>
        </header>
        <div className="admin-chat-ticket-meta"><div><small>SUBJECT</small><strong>{selected.subject}</strong></div><div><small>CREATED</small><strong>{formatDate(selected.created_at)}</strong></div><label><small>TICKET STATUS</small><select value={status} disabled={saving} onChange={(event) => void saveStatus(event.target.value as AdminSupportInboxTicket['status'])}><option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option></select></label></div>
        <div className="admin-chat-thread">
          <div className="admin-chat-day"><span>Ticket conversation</span></div>
          <article className="admin-chat-message admin-chat-message--customer"><div className="admin-chat-message-label"><strong>{selected.requester_name}</strong><small>{formatDate(selected.created_at)}</small></div><p>{selected.message}</p></article>
          {chatMessages.map((message) => <article className={`admin-chat-message admin-chat-message--${message.sender_role === 'admin' ? 'admin' : 'customer'}`} key={message.id}><div className="admin-chat-message-label"><strong>{message.sender_role === 'admin' ? 'JTBazar Support' : selected.requester_name}</strong><small>{formatDate(message.created_at)}</small></div><p>{message.message}</p></article>)}
          {chatLoading && <div className="admin-chat-empty">Loading conversation…</div>}
          {!chatLoading && chatMessages.length === 0 && selected.admin_response && <article className="admin-chat-message admin-chat-message--admin"><div className="admin-chat-message-label"><strong>JTBazar Support</strong><small>{formatDate(selected.updated_at)}</small></div><p>{selected.admin_response}</p></article>}
          {!chatLoading && chatMessages.length === 0 && !selected.admin_response && <div className="admin-chat-empty"><MessageSquare size={22}/><strong>No replies yet</strong><span>Send the first reply to start the conversation.</span></div>}
        </div>
        <form className="admin-chat-composer" onSubmit={(event) => void sendReply(event)}>
          <label htmlFor="support-chat-reply">Your reply</label>
          <textarea id="support-chat-reply" value={reply} onChange={(event) => setReply(event.target.value)} rows={3} maxLength={4000} placeholder="Write a helpful reply to the customer or seller…" required />
          <div className="admin-chat-composer-footer"><small>{reply.length}/4000 characters · Reply will also be emailed when delivery is available.</small><button className="admin-button" disabled={saving || !reply.trim() || status === 'resolved'}>{saving ? 'Sending…' : <><Send size={15} /> Send reply</>}</button></div>
        </form>
      </section>
    </div>}
  </section>
}

function Customers() {
  const ownerAccountId = '74f4ccd5-04b0-485e-b776-eab4c2ca1371'
  const { push } = useToast()
  const [items, setItems] = useState<AdminCustomer[]>([])
  const [suspensions, setSuspensions] = useState<Map<string, AdminAccountSuspension>>(new Map())
  const [target, setTarget] = useState<AdminCustomer | null>(null)
  const [restoreTarget, setRestoreTarget] = useState<AdminCustomer | null>(null)
  const [profileTarget, setProfileTarget] = useState<AdminCustomer | null>(null)
  const [profileTab, setProfileTab] = useState<'overview' | 'orders' | 'access'>('overview')
  const [profileDetail, setProfileDetail] = useState<Record<string, any> | null>(null)
  const [profileLoading, setProfileLoading] = useState(false)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [profileReload, setProfileReload] = useState(0)
  const customerProfileTabs = [
    { id: 'overview' as const, label: 'Profile' },
    { id: 'orders' as const, label: 'Order record' },
    { id: 'access' as const, label: 'Account access' },
  ]
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [suspensionsAvailable, setSuspensionsAvailable] = useState(true)
  const [suspensionsError, setSuspensionsError] = useState<string | null>(null)
  const load = () => {
    setError(null)
    void listAdminCustomers().then((customers) => {
      setItems(customers)
      setSuspensions(new Map(customers.filter((row) => row.status.toLowerCase() === 'suspended').map((row) => [row.id, {
        user_id: row.id, reason: row.suspension_reason ?? '', suspended_at: row.suspended_at ?? row.updated_at, suspended_by: row.suspended_by_id ?? '',
      }])))
      setSuspensionsAvailable(true)
      setSuspensionsError(null)
    }).catch((cause) => {
      setError(cause instanceof Error ? cause.message : 'Customers could not be loaded.')
    })
  }
  useEffect(load, []); useAutoRefresh(load)
  useEffect(() => {
    if (!profileTarget) { setProfileDetail(null); setProfileError(null); return }
    let active = true
    setProfileLoading(true); setProfileError(null)
    void getAdminCustomerDetail(profileTarget.id)
      .then((detail) => {
        if (!active) return
        if (!detail) { setProfileError('This customer could not be found.'); return }
        setProfileDetail(detail)
      })
      .catch((cause) => { if (active) setProfileError(cause instanceof Error ? cause.message : 'Customer details could not be loaded.') })
      .finally(() => { if (active) setProfileLoading(false) })
    return () => { active = false }
  }, [profileTarget?.id, profileReload])
  async function suspend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!target || reason.trim().length < 5) return
    setSaving(true)
    try { await setAdminAccountSuspension(target.id, 'suspend', reason.trim()); push('Account suspended. Customer and vendor sign-in are blocked.', 'success'); setTarget(null); setReason(''); load() }
    catch (cause) { push(cause instanceof Error ? cause.message : 'Account could not be suspended.', 'error') }
    finally { setSaving(false) }
  }
  async function restore() {
    if (!restoreTarget) return
    setSaving(true)
    try { await setAdminAccountSuspension(restoreTarget.id, 'restore'); push('Account restored.', 'success'); setRestoreTarget(null); load() }
    catch (cause) { push(cause instanceof Error ? cause.message : 'Account could not be restored.', 'error') }
    finally { setSaving(false) }
  }
  return <section className="admin-content"><div className="admin-page-heading"><div><p className="admin-kicker">People &amp; marketplace</p><h2>Customers</h2><p className="admin-copy">Review customer profiles and manage the shared sign-in that controls both customer and vendor access.</p></div><button type="button" className="admin-button admin-button--outline" onClick={load}><RefreshCw size={15} /> Refresh</button></div>{!suspensionsAvailable && <div className="admin-inline-notice" role="status">Account suspension check failed: {suspensionsError ?? 'Unknown account-status error'}. Customer records remain available. Confirm the migration and admin permissions.</div>}{error ? <ErrorState message={error} retry={load} /> : items.length === 0 ? <Empty title="No customer profiles" detail="Customer profiles will appear here after customers register through the storefront." /> : <div className="admin-table-wrap"><TableTools /><table className="admin-table"><thead><tr><th>Customer</th><th>Email</th><th>Phone</th><th>Orders</th><th>Lifetime value</th><th>Joined</th><th>Account access</th><th>Action</th></tr></thead><tbody>{items.map((item) => { const suspension = suspensions.get(item.id); return <tr key={item.id}><td><div className="admin-product-cell"><span className="admin-avatar">{(item.full_name ?? 'C').slice(0, 1).toUpperCase()}</span><span><strong>{item.full_name ?? 'Unnamed customer'}</strong><small>{item.email ?? 'No email on file'}</small></span></div></td><td>{item.email ?? '—'}</td><td>{item.phone ?? '—'}</td><td>{item.order_count}</td><td>{formatMoney(item.lifetime_value)}</td><td>{formatDate(item.created_at)}</td><td>{item.id === ownerAccountId ? <><em className={statusClass('active')}>Active</em><small>Protected JTBazar owner account</small></> : suspension ? <><em className={statusClass('suspended')}>Suspended</em><small title={suspension.reason}>{suspension.reason}</small></> : <em className={statusClass('active')}>Active</em>}</td><td><RowActionMenu label={`More actions for ${item.full_name ?? item.email ?? 'customer'}`} actions={[{ label: 'View customer profile', icon: <Eye size={14}/>, onClick: () => { setProfileTab('overview'); setProfileTarget(item) } }]} /></td></tr> })}</tbody></table></div>}
    {profileTarget && <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setProfileTarget(null) }}>
      <section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="customer-profile-title">
        <div className="admin-panel-heading"><div><p className="admin-kicker">Customer profile</p><h3 id="customer-profile-title">{profileTarget.full_name || 'Unnamed customer'}</h3><p className="admin-copy">Joined {formatDate(profileTarget.created_at)}</p></div><button type="button" className="admin-icon-button" aria-label="Close customer profile" onClick={() => setProfileTarget(null)}><X size={17} /></button></div>
        <div className="admin-profile-summary">
          <div><p className="admin-kicker">Account</p><strong>{profileTarget.full_name || 'Unnamed customer'}</strong><small>{profileTarget.email || 'No email'} · {profileTarget.phone || 'No phone'}</small></div>
          <div><em className={statusClass(profileTarget.id === ownerAccountId ? 'active' : suspensions.has(profileTarget.id) ? 'suspended' : 'active')}>{profileTarget.id === ownerAccountId ? 'Protected owner' : suspensions.has(profileTarget.id) ? 'Suspended' : 'Active'}</em><small>Shared customer/vendor sign-in</small></div>
        </div>
        <div className="admin-detail-tabs" role="tablist" aria-label="Customer profile details">{customerProfileTabs.map((tab) => <button key={tab.id} type="button" role="tab" aria-selected={profileTab === tab.id} className={profileTab === tab.id ? 'is-active' : ''} onClick={() => setProfileTab(tab.id)}>{tab.label}</button>)}</div>
        {profileLoading && <Loading />}
        {profileError && <ErrorState message={profileError} retry={() => setProfileReload((value) => value + 1)} />}
        {profileTab === 'overview' && !profileLoading && !profileError && <div className="admin-detail-panel"><p><strong>Contact details</strong></p><p className="admin-copy">Email: {profileDetail?.email || profileTarget.email || 'Not provided'}</p><p className="admin-copy">Phone: {profileDetail?.phone || profileTarget.phone || 'Not provided'}</p><p className="admin-copy">Account status: {String(profileDetail?.status ?? 'ACTIVE').toLowerCase()}</p><p className="admin-copy">Last profile update: {formatDate(profileDetail?.updated_at ?? profileTarget.updated_at)}</p><p className="admin-copy">Saved addresses: {Array.isArray(profileDetail?.addresses) ? profileDetail.addresses.length : 0}</p></div>}
        {profileTab === 'orders' && !profileLoading && !profileError && <div className="admin-detail-panel"><div className="admin-profile-metrics"><div><span>Orders</span><strong>{profileTarget.order_count ?? profileDetail?.orders_customer?.length ?? 0}</strong></div><div><span>Lifetime value</span><strong>{formatMoney(profileTarget.lifetime_value ?? (profileDetail?.orders_customer ?? []).filter((order: any) => !['CANCELLED', 'FAILED'].includes(order.order_status)).reduce((sum: number, order: any) => sum + Number(order.total ?? 0), 0))}</strong></div></div><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Order</th><th>Date</th><th>Total</th><th>Status</th></tr></thead><tbody>{(profileDetail?.orders_customer ?? []).map((order: any) => <tr key={order.id}><td>{order.order_number}</td><td>{formatDate(order.created_at)}</td><td>{formatMoney(order.total)}</td><td><em className={statusClass(String(order.order_status ?? '').toLowerCase())}>{String(order.order_status ?? '').replace(/_/g, ' ')}</em></td></tr>)}</tbody></table>{!profileDetail?.orders_customer?.length && <Empty title="No orders found" detail="This customer has not placed an order yet." />}</div></div>}
        {profileTab === 'access' && <div className="admin-detail-panel"><p><strong>Account access</strong></p>{profileTarget.id === ownerAccountId ? <p className="admin-copy" role="status">This is the protected JTBazar owner account. Suspension is not available.</p> : suspensions.has(profileTarget.id) ? <><p className="admin-copy">Reason: {suspensions.get(profileTarget.id)?.reason}</p><div className="admin-form-actions"><button type="button" className="admin-button" disabled={!suspensionsAvailable || saving} onClick={() => { setRestoreTarget(profileTarget); setProfileTarget(null) }}>Restore access</button></div></> : <><p className="admin-copy">This account can currently sign in to customer and vendor features.</p><div className="admin-form-actions"><button type="button" className="admin-button admin-button--danger" disabled={!suspensionsAvailable || saving} onClick={() => { setReason(''); setTarget(profileTarget); setProfileTarget(null) }}><ShieldAlert size={15} /> Suspend access</button></div></>}</div>}
      </section>
    </div>}
    {target && <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setTarget(null) }}><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="suspend-title"><div className="admin-panel-heading"><div><p className="admin-kicker">Block account access</p><h3 id="suspend-title">Suspend {target.full_name || target.email || 'this account'}?</h3></div><button type="button" className="admin-icon-button" aria-label="Close suspension dialog" disabled={saving} onClick={() => setTarget(null)}><X size={17} /></button></div><p className="admin-copy">This blocks sign-in for this user, including both customer and vendor features. Record a reason for the admin log and account notice.</p><form onSubmit={(event) => void suspend(event)}><label>Reason<textarea value={reason} onChange={(event) => setReason(event.target.value)} minLength={5} maxLength={1000} rows={4} required placeholder="Explain why access is being suspended…" /></label><div className="admin-form-actions"><button type="button" className="admin-button admin-button--outline" disabled={saving} onClick={() => setTarget(null)}>Cancel</button><button className="admin-button admin-button--danger" disabled={saving || reason.trim().length < 5}>{saving ? 'Suspending…' : 'Confirm suspension'}</button></div></form></section></div>}
    {restoreTarget && <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setRestoreTarget(null) }}><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="restore-title"><div className="admin-panel-heading"><div><p className="admin-kicker">Restore sign-in</p><h3 id="restore-title">Restore {restoreTarget.full_name || restoreTarget.email || 'this account'}?</h3></div><button type="button" className="admin-icon-button" aria-label="Close restore dialog" disabled={saving} onClick={() => setRestoreTarget(null)}><X size={17} /></button></div><p className="admin-copy">This restores access to the shared account and its customer and vendor features.</p><div className="admin-form-actions"><button type="button" className="admin-button admin-button--outline" disabled={saving} onClick={() => setRestoreTarget(null)}>Cancel</button><button type="button" className="admin-button" disabled={saving} onClick={() => void restore()}>{saving ? 'Restoring…' : 'Restore access'}</button></div></section></div>}
  </section>
}

function SellerDocumentLink({ path, sellerProfileId, documentType, label = 'View document' }: {
  path: string | null
  sellerProfileId: string
  documentType: 'cnic_front' | 'cnic_back' | 'business_document'
  label?: string
}) {
  const { push } = useToast()
  const [opening, setOpening] = useState(false)
  async function open() {
    if (!path || opening) return
    const documentTab = window.open('about:blank', '_blank')
    if (!documentTab) { push('Allow pop-ups for this admin site to open private seller documents.', 'error'); return }
    setOpening(true)
    try {
      const url = await getVendorDocumentSignedUrl(sellerProfileId, documentType)
      if (!url) throw new Error('A signed document link could not be created or its access could not be logged.')
      documentTab.opener = null
      documentTab.location.replace(url)
    } catch (cause) {
      documentTab.close()
      push(cause instanceof Error ? cause.message : 'The verification document could not be opened.', 'error')
    } finally { setOpening(false) }
  }
  if (!path) return <small>No verification document uploaded</small>
  return <button type="button" className="admin-small-button" onClick={() => void open()} disabled={opening} aria-busy={opening}>{opening ? <><LoaderCircle size={14} className="admin-inline-spinner" /> Opening...</> : label}</button>
}

type FoodMapPoint = { lat: number; lng: number }

function FoodLocationMap({ initialPoint, onSelect }: { initialPoint: FoodMapPoint | null; onSelect: (point: FoodMapPoint) => void }) {
  const mapElement = useRef<HTMLDivElement>(null)
  const mapRef = useRef<any>(null)
  const markerRef = useRef<any>(null)
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect
  const [mapReady, setMapReady] = useState(false)
  const [locating, setLocating] = useState(false)
  const [mapError, setMapError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const cssId = 'jtbazar-leaflet-css'
    if (!document.getElementById(cssId)) {
      const link = document.createElement('link')
      link.id = cssId
      link.rel = 'stylesheet'
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'
      document.head.appendChild(link)
    }
    const initialize = () => {
      if (cancelled || !mapElement.current || !(window as any).L || mapRef.current) return
      const L = (window as any).L
      const start = initialPoint ? [initialPoint.lat, initialPoint.lng] : [24.8607, 67.0011]
      const map = L.map(mapElement.current, { scrollWheelZoom: true }).setView(start, initialPoint ? 15 : 12)
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>'
      }).addTo(map)
      mapRef.current = map
      const setPoint = (lat: number, lng: number) => {
        if (!markerRef.current) markerRef.current = L.marker([lat, lng], { draggable: true }).addTo(map)
        markerRef.current.setLatLng([lat, lng])
        markerRef.current.off('dragend')
        markerRef.current.on('dragend', (event: any) => {
          const point = event.target.getLatLng()
          onSelectRef.current({ lat: Number(point.lat.toFixed(7)), lng: Number(point.lng.toFixed(7)) })
        })
        onSelectRef.current({ lat: Number(lat.toFixed(7)), lng: Number(lng.toFixed(7)) })
      }
      if (initialPoint) {
        markerRef.current = L.marker(start, { draggable: true }).addTo(map)
        markerRef.current.on('dragend', (event: any) => {
          const point = event.target.getLatLng()
          onSelectRef.current({ lat: Number(point.lat.toFixed(7)), lng: Number(point.lng.toFixed(7)) })
        })
      }
      map.on('click', (event: any) => setPoint(event.latlng.lat, event.latlng.lng))
      setMapReady(true)
      window.setTimeout(() => map.invalidateSize(), 100)
    }
    if ((window as any).L) initialize()
    else {
      let script = document.getElementById('jtbazar-leaflet-js') as HTMLScriptElement | null
      if (!script) {
        script = document.createElement('script')
        script.id = 'jtbazar-leaflet-js'
        script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'
        script.async = true
        document.body.appendChild(script)
      }
      script.addEventListener('load', initialize)
      if ((window as any).L) initialize()
    }
    return () => { cancelled = true; mapRef.current?.remove(); mapRef.current = null }
  }, [])

  useEffect(() => {
    if (!initialPoint || !mapRef.current || !(window as any).L) return
    const L = (window as any).L
    const point = [initialPoint.lat, initialPoint.lng]
    if (!markerRef.current) markerRef.current = L.marker(point, { draggable: true }).addTo(mapRef.current)
    markerRef.current.setLatLng(point)
    markerRef.current.off('dragend')
    markerRef.current.on('dragend', (event: any) => {
      const next = event.target.getLatLng()
      onSelectRef.current({ lat: Number(next.lat.toFixed(7)), lng: Number(next.lng.toFixed(7)) })
    })
    mapRef.current.setView(point, 15)
  }, [initialPoint?.lat, initialPoint?.lng])

  function useCurrentLocation() {
    if (!navigator.geolocation) { setMapError('This browser does not support location access.'); return }
    setLocating(true)
    setMapError(null)
    navigator.geolocation.getCurrentPosition((position) => {
      const point = { lat: Number(position.coords.latitude.toFixed(7)), lng: Number(position.coords.longitude.toFixed(7)) }
      const L = (window as any).L
      if (mapRef.current && L) {
        mapRef.current.setView([point.lat, point.lng], 16)
        if (!markerRef.current) markerRef.current = L.marker([point.lat, point.lng], { draggable: true }).addTo(mapRef.current)
        markerRef.current.setLatLng([point.lat, point.lng])
        markerRef.current.off('dragend')
        markerRef.current.on('dragend', (event: any) => {
          const next = event.target.getLatLng()
          onSelectRef.current({ lat: Number(next.lat.toFixed(7)), lng: Number(next.lng.toFixed(7)) })
        })
      }
      onSelectRef.current(point)
      setLocating(false)
    }, (cause) => {
      setMapError(cause.code === 1 ? 'Location permission denied. Allow location access in your browser, or select the point manually on the map.' : 'Could not detect your location. Select the point manually on the map.')
      setLocating(false)
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 })
  }

  return <div className="admin-food-map-wrap">
    <div className="admin-food-map-toolbar"><span>Click the map or drag the pin to choose your pickup point.</span><button type="button" className="admin-button admin-button--outline" onClick={useCurrentLocation} disabled={locating}>{locating ? 'Detecting location…' : '◎ Use my current location'}</button></div>
    <div ref={mapElement} className="admin-food-location-map" role="application" aria-label="Select JTBazar food delivery operating location" />
    {!mapReady && <small className="admin-copy">Loading interactive map…</small>}
    {mapError && <p className="admin-error" role="alert">{mapError}</p>}
  </div>
}


const MARKETPLACE_HOUR_DAYS = [
  ['monday', 'Monday'], ['tuesday', 'Tuesday'], ['wednesday', 'Wednesday'],
  ['thursday', 'Thursday'], ['friday', 'Friday'], ['saturday', 'Saturday'], ['sunday', 'Sunday'],
] as const
const DEFAULT_MARKETPLACE_HOURS: Record<string, { enabled: boolean; open: string; close: string; close_day_offset: number }> = Object.fromEntries(
  MARKETPLACE_HOUR_DAYS.map(([day]) => [day, { enabled: true, open: '07:00', close: day === 'sunday' ? '03:00' : '00:00', close_day_offset: 1 }]),
)

function StoreSettings() {
  const { push } = useToast()
  const [deliveryPricing, setDeliveryPricing] = useState<AdminDeliveryPricingSettings | null>(null)
  const [deliveryOriginPoint, setDeliveryOriginPoint] = useState<FoodMapPoint | null>(null)
  const [deliveryPricingSaving, setDeliveryPricingSaving] = useState(false)
  const [settings, setSettings] = useState<AdminStoreSettings | null>(null)
  const [foodLocation, setFoodLocation] = useState<AdminFoodDeliverySettings | null>(null)
  const [commissionSettings, setCommissionSettings] = useState<AdminCommissionSettings | null>(null)
  const [commissionCategories, setCommissionCategories] = useState<AdminCategory[]>([])
  const [commissionSaving, setCommissionSaving] = useState(false)
  const [foodLocationSaving, setFoodLocationSaving] = useState(false)
  const [selectedFoodPoint, setSelectedFoodPoint] = useState<FoodMapPoint | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [settingsTab, setSettingsTab] = useState<'general' | 'delivery' | 'commission' | 'food'>('general')
  const settingsTabs = [
    { id: 'general' as const, label: 'Store & hours', detail: 'Contact, fees and opening hours' },
    { id: 'delivery' as const, label: 'Delivery rates', detail: 'KM-wise charges' },
    { id: 'commission' as const, label: 'Commission', detail: 'Default and category rates' },
    { id: 'food' as const, label: 'Food delivery area', detail: 'Operating pin and radius' },
  ]
  const load = () => { setError(null); void getAdminStoreSettings().then(setSettings).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Store settings could not be loaded.')) }
  useEffect(load, [])
  useEffect(() => { void getAdminDeliveryPricingSettings().then((value) => { setDeliveryPricing(value); setDeliveryOriginPoint(value.origin_lat != null && value.origin_lng != null ? { lat: value.origin_lat, lng: value.origin_lng } : null) }).catch((cause) => push(cause instanceof Error ? cause.message : 'Delivery pricing could not be loaded.', 'error')) }, [])
  useEffect(() => {
    void Promise.all([getAdminCommissionSettings(), listAdminCategories()])
      .then(([commission, categories]) => { setCommissionSettings(commission); setCommissionCategories(categories) })
      .catch((cause: unknown) => push(cause instanceof Error ? cause.message : 'Commission settings could not be loaded.', 'error'))
  }, [])
  useEffect(() => {
    void getAdminFoodDeliverySettings()
      .then((settings) => {
        setFoodLocation(settings)
        setSelectedFoodPoint(settings.hub_lat != null && settings.hub_lng != null ? { lat: settings.hub_lat, lng: settings.hub_lng } : null)
      })
      .catch((cause: unknown) => push(cause instanceof Error ? cause.message : 'Food delivery location could not be loaded.', 'error'))
  }, [])
  async function saveFoodLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const radius = Number(data.get('radius_km'))
    const lat = selectedFoodPoint?.lat ?? null
    const lng = selectedFoodPoint?.lng ?? null
    if ((lat === null) !== (lng === null)) { push('Select a location on the map before saving.', 'error'); return }
    if (!Number.isFinite(radius) || radius <= 0 || radius > 50) { push('Delivery radius must be greater than 0 and no more than 50 km.', 'error'); return }
    setFoodLocationSaving(true)
    try {
      const next = await updateAdminFoodDeliverySettings({ hub_lat: lat, hub_lng: lng, radius_km: radius })
      setFoodLocation(next)
      push(lat === null ? 'JTBazar food delivery location cleared. Platform-owned food orders are now paused.' : 'Current operating location saved. JTBazar-owned food delivery radius is active.')
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Food delivery location could not be saved.', 'error')
    } finally { setFoodLocationSaving(false) }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const deliveryFee = Number(data.get('delivery_fee'))
    const returnWindowDays = Number(data.get('return_window_days'))
    const additionalDeliveryFee = Number(data.get('additional_delivery_fee'))
    const freeDeliveryEnabled = data.get('free_delivery_enabled') === 'on'
    if (!Number.isFinite(deliveryFee) || deliveryFee < 0) { push('Delivery fee must be zero or more.', 'error'); return }
    if (!Number.isInteger(returnWindowDays) || returnWindowDays < 0) { push('Return window must be a whole number of days.', 'error'); return }
    if (!Number.isFinite(additionalDeliveryFee) || additionalDeliveryFee < 0) { push('Additional delivery fee must be zero or more.', 'error'); return }
    const supportEmail = String(data.get('support_email') ?? '').trim()
    const supportPhone = String(data.get('support_phone') ?? '').trim()
    const supportWhatsapp = String(data.get('support_whatsapp') ?? '').trim()
    if (supportEmail && !isValidEmail(supportEmail)) { push('Enter a valid support email address.', 'error'); return }
    if (supportPhone && !isValidPakistaniMobile(supportPhone)) { push('Support phone must be 03 followed by 9 digits or +923 followed by 9 digits (e.g. 03001234567, 03700822507, +923001234567 or +923700822507).', 'error'); return }
    if (supportWhatsapp && !isValidPakistaniMobile(supportWhatsapp)) { push('Support WhatsApp must be 03 followed by 9 digits or +923 followed by 9 digits (e.g. 03001234567, 03700822507, +923001234567 or +923700822507).', 'error'); return }
    let marketplaceHours: Record<string, { enabled: boolean; open: string; close: string; close_day_offset: number }>
    try { marketplaceHours = Object.fromEntries(MARKETPLACE_HOUR_DAYS.map(([day]) => {
      const enabled = data.get(`hours_enabled_${day}`) === 'on'
      const open = String(data.get(`hours_open_${day}`) ?? '07:00')
      const close = String(data.get(`hours_close_${day}`) ?? '00:00')
      const close_day_offset = Number(data.get(`hours_offset_${day}`) ?? 1)
      if (enabled && (!/^([01]\d|2[0-3]):[0-5]\d$/.test(open) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(close) || ![0, 1].includes(close_day_offset) || (close_day_offset === 0 && close <= open))) {
        throw new Error(`Check the opening and closing times for ${day}.`)
      }
      return [day, { enabled, open, close, close_day_offset }]
    })) } catch (cause) { push(cause instanceof Error ? cause.message : 'Opening hours are invalid.', 'error'); return }
    setSaving(true)
    try {
      const next = await updateAdminStoreSettings({ store_name: String(data.get('store_name') ?? '').trim(), support_email: supportEmail || null, support_phone: supportPhone ? normalizePakistaniMobile(supportPhone) : null, support_whatsapp: supportWhatsapp ? normalizePakistaniMobile(supportWhatsapp) : null, delivery_fee: deliveryFee, free_delivery_enabled: freeDeliveryEnabled, additional_delivery_fee: additionalDeliveryFee, cod_enabled: data.get('cod_enabled') === 'on', return_window_days: returnWindowDays, marketplace_hours: marketplaceHours })
      setSettings(next); push('Store settings saved. Storefront visitors will see the updated values on their next visit.')
    } catch (cause) { push(cause instanceof Error ? cause.message : 'Store settings could not be saved.', 'error') } finally { setSaving(false) }
  }
  async function saveDeliveryPricing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    let slabs: Array<{ max_km: number; fee: number }>
    try {
      const parsed = JSON.parse(String(data.get('delivery_slabs') ?? '[]'))
      if (!Array.isArray(parsed) || parsed.length < 1 || parsed.some((row) => !Number.isFinite(Number(row.max_km)) || !Number.isFinite(Number(row.fee)))) throw new Error('Enter valid KM and PKR values in the slab list.')
      slabs = parsed.map((row) => ({ max_km: Number(row.max_km), fee: Number(row.fee) }))
    } catch (cause) { push(cause instanceof Error ? cause.message : 'Delivery slabs are invalid.', 'error'); return }
    if (!deliveryOriginPoint) { push('Select your current delivery starting point on the map first.', 'error'); return }
    setDeliveryPricingSaving(true)
    try {
      const saved = await updateAdminDeliveryPricingSettings({ origin_lat: deliveryOriginPoint.lat, origin_lng: deliveryOriginPoint.lng, origin_address: String(data.get('origin_address') ?? '').trim() || null, slabs })
      setDeliveryPricing(saved)
      push('KM-wise delivery rates saved. New orders will use these rates; existing orders remain unchanged.')
    } catch (cause) { push(cause instanceof Error ? cause.message : 'Delivery rates could not be saved.', 'error') }
    finally { setDeliveryPricingSaving(false) }
  }
  async function submitCommission(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const defaultPercent = Number(data.get('default_commission'))
    if (!Number.isFinite(defaultPercent) || defaultPercent < 0 || defaultPercent > 100) { push('Default commission must be between 0 and 100%.', 'error'); return }
    const categoryRates: Record<string, number | null> = {}
    for (const category of commissionCategories) {
      const raw = String(data.get(`commission_${category.id}`) ?? '').trim()
      if (!raw) { categoryRates[category.id] = null; continue }
      const rate = Number(raw)
      if (!Number.isFinite(rate) || rate < 0 || rate > 100) { push(`Commission for ${category.name} must be between 0 and 100%.`, 'error'); return }
      categoryRates[category.id] = rate
    }
    setCommissionSaving(true)
    try {
      const saved = await updateAdminCommissionSettings({ default_percent: defaultPercent, category_rates: categoryRates })
      setCommissionSettings(saved)
      push('Commission settings saved. New and edited vendor listings will use these rates.')
    } catch (cause) { push(cause instanceof Error ? cause.message : 'Commission settings could not be saved.', 'error') }
    finally { setCommissionSaving(false) }
  }
  if (error) return <ErrorState message={error} retry={load} />
  if (!settings) return <Loading />
  return <section className="admin-content"><div className="admin-page-heading"><div><p className="admin-kicker">System</p><h2>Store settings</h2><p className="admin-copy">Manage storefront details, delivery pricing, vendor commission and the food delivery area from one place.</p></div></div>
  <div className="admin-settings-tabs" role="tablist" aria-label="Store settings sections">{settingsTabs.map((tab) => <button key={tab.id} type="button" role="tab" aria-selected={settingsTab === tab.id} className={settingsTab === tab.id ? 'is-active' : ''} onClick={() => setSettingsTab(tab.id)}><strong>{tab.label}</strong><small>{tab.detail}</small></button>)}</div>
  {settingsTab === 'general' && <form key={settings.updated_at} className="admin-form admin-panel" onSubmit={(event) => void submit(event)}><div className="admin-panel-heading"><div><h3>Public store configuration</h3><p className="admin-copy">These values are read by the storefront checkout, footer and help pages. Delivery fee and cash-on-delivery availability are enforced again by the database when an order is placed.</p></div></div><div className="admin-form-grid"><label className="admin-form-span">Store name<input name="store_name" defaultValue={settings.store_name} maxLength={160} required /></label><label>Support email<input name="support_email" type="email" defaultValue={settings.support_email ?? ''} placeholder="support@example.com" /></label><label>Support phone<input name="support_phone" type="tel" maxLength={13} pattern="(03[0-9]{9}|\+923[0-9]{9})" defaultValue={settings.support_phone ?? ''} placeholder="03001234567 or +923001234567" /></label><label>Support WhatsApp<input name="support_whatsapp" defaultValue={settings.support_whatsapp ?? ''} placeholder="+92 300 0000000" /></label><label>Standard delivery fee (PKR)<input name="delivery_fee" type="number" min="0" step="0.01" defaultValue={settings.delivery_fee} required /></label><label>Additional delivery fee (PKR)<input name="additional_delivery_fee" type="number" min="0" step="0.01" defaultValue={settings.additional_delivery_fee} required /><small>Default 0: pending products can be delivered later without charging a second delivery fee.</small></label><label className="admin-check"><input name="free_delivery_enabled" type="checkbox" defaultChecked={settings.free_delivery_enabled} /> Enable free delivery</label><label>Return window (days)<input name="return_window_days" type="number" min="0" step="1" defaultValue={settings.return_window_days} required /></label><label className="admin-check"><input name="cod_enabled" type="checkbox" defaultChecked={settings.cod_enabled} /> Cash on delivery available</label></div><div className="admin-panel-heading"><div><h3>JTBazar Food &amp; Shops opening hours</h3><p className="admin-copy">These hours control the live OPEN NOW / SHOP CLOSED status and countdown shown on the customer homepage. Times use Pakistan Standard Time. Set closing day to “Next day” for overnight schedules.</p></div></div><div className="admin-hours-grid">{MARKETPLACE_HOUR_DAYS.map(([day, label]) => { const saved = ((settings as any).marketplace_hours ?? DEFAULT_MARKETPLACE_HOURS)[day] ?? DEFAULT_MARKETPLACE_HOURS[day]; return <div className="admin-hours-row" key={day}><label className="admin-check"><input name={`hours_enabled_${day}`} type="checkbox" defaultChecked={saved.enabled} /> {label}</label><label>Opens<input name={`hours_open_${day}`} type="time" defaultValue={saved.open} /></label><label>Closes<input name={`hours_close_${day}`} type="time" defaultValue={saved.close} /></label><label>Closing day<select name={`hours_offset_${day}`} defaultValue={String(saved.close_day_offset)}><option value="0">Same day</option><option value="1">Next day</option></select></label></div> })}</div><div className="admin-form-actions"><button className="admin-button" disabled={saving}>{saving ? 'Saving…' : 'Save settings'}</button></div></form>}{settingsTab === 'delivery' && <form key={deliveryPricing?.updated_at ?? "delivery-pricing-loading"} className="admin-form admin-panel" onSubmit={(event) => void saveDeliveryPricing(event)}>
  <div className="admin-panel-heading"><div><h3>Karachi area-wise delivery charges (KM based)</h3><p className="admin-copy">Set your current delivery starting point and editable distance slabs. Distance is calculated in a straight line between map pins (approximate), not live road-routing distance. The final fee is recalculated by the database when a new order is placed; existing orders keep their saved fee.</p></div></div>
  <label>Starting point / area name<input name="origin_address" defaultValue={deliveryPricing?.origin_address ?? ''} placeholder="e.g. Current pickup point, Karachi" /></label>
  <FoodLocationMap initialPoint={deliveryPricing?.origin_lat != null && deliveryPricing?.origin_lng != null ? { lat: deliveryPricing.origin_lat, lng: deliveryPricing.origin_lng } : null} onSelect={setDeliveryOriginPoint} />
  <p className="admin-copy">{deliveryOriginPoint ? 'Selected starting point: ' + deliveryOriginPoint.lat + ', ' + deliveryOriginPoint.lng : 'Choose the current delivery starting point on the map or use current location.'}</p>
  <label>Distance slabs (JSON: maximum KM and fee in PKR)<textarea name="delivery_slabs" rows={7} defaultValue={JSON.stringify(deliveryPricing?.slabs ?? [{max_km:3,fee:100},{max_km:5,fee:130},{max_km:8,fee:170},{max_km:12,fee:220},{max_km:15,fee:270}], null, 2)} spellCheck={false} /></label>
  <p className="admin-copy">Example: max_km 3 = up to 3 KM. Distances above the last slab use the last slab's fee until you add a higher slab. Rates above are editable starting examples, not fixed prices.</p>
  <div className="admin-form-actions"><button className="admin-button" disabled={deliveryPricingSaving || !deliveryOriginPoint}>{deliveryPricingSaving ? 'Saving…' : 'Save KM-wise delivery rates'}</button></div>
</form>}{settingsTab === 'commission' && <form className="admin-form admin-panel" onSubmit={(event) => void submitCommission(event)}><div className="admin-panel-heading"><div><h3>Vendor commission settings</h3><p className="admin-copy">Vendors enter their own base price. JTBazar adds the configured commission once to calculate the customer price. Category rates override the default rate. Existing published listings are not repriced automatically.</p></div></div>{commissionSettings ? <><div className="admin-form-grid"><label>Default commission (%)<input name="default_commission" type="number" min="0" max="100" step="0.01" defaultValue={commissionSettings.default_percent} required /></label></div><div className="admin-hours-grid">{commissionCategories.map((category) => <label key={category.id}>{category.name} (%)<input name={`commission_${category.id}`} type="number" min="0" max="100" step="0.01" placeholder={`Use default (${commissionSettings.default_percent}%)`} defaultValue={commissionSettings.category_rates[category.id] ?? ''} /></label>)}</div><p className="admin-copy">Discounts are applied to the final customer price after commission is added. Commission is not added again at checkout, and category overrides apply to new or edited listings only.</p><div className="admin-form-actions"><button className="admin-button" disabled={commissionSaving}>{commissionSaving ? 'Saving…' : 'Save commission rates'}</button></div></> : <Loading />}</form>}{settingsTab === 'food' && <form key={foodLocation ? `${foodLocation.hub_lat ?? "none"}-${foodLocation.hub_lng ?? "none"}-${foodLocation.radius_km}` : "loading"} className="admin-form admin-panel" onSubmit={(event) => void saveFoodLocation(event)}><div className="admin-panel-heading"><div><h3>JTBazar food delivery operating location</h3><p className="admin-copy">No permanent warehouse is required. Use the map to select your current operating/pickup point whenever it changes. JTBazar-owned Food &amp; Groceries orders are accepted only within this radius. Vendor-owned food orders continue using each vendor shop location.</p></div></div><FoodLocationMap initialPoint={foodLocation?.hub_lat != null && foodLocation.hub_lng != null ? { lat: foodLocation.hub_lat, lng: foodLocation.hub_lng } : null} onSelect={setSelectedFoodPoint} /><div className="admin-form-grid"><label>Delivery radius (km)<input name="radius_km" type="number" min="0.1" max="50" step="0.1" defaultValue={foodLocation?.radius_km ?? 5} required /></label></div><p className="admin-copy">{selectedFoodPoint ? `Selected operating point: ${selectedFoodPoint.lat}, ${selectedFoodPoint.lng}` : foodLocation?.hub_lat != null && foodLocation.hub_lng != null ? `Saved operating point: ${foodLocation.hub_lat}, ${foodLocation.hub_lng}` : 'No current operating location selected. Use “Use my current location” or click the map; JTBazar-owned food orders remain blocked until you save a point.'}</p><div className="admin-form-actions"><button className="admin-button" disabled={foodLocationSaving || !foodLocation || !selectedFoodPoint}>{foodLocationSaving ? 'Saving…' : 'Save food delivery location'}</button></div></form>}</section>
}

function Audit() {
  const [items, setItems] = useState<Array<{ id: string; actor_id: string | null; action: string; entity: string; entity_id: string | null; created_at: string }>>([])
  const [search, setSearch] = useState('')
  const [actorId, setActorId] = useState('')
  const [action, setAction] = useState('')
  const [entity, setEntity] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(12)
  const [total, setTotal] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const load = () => void listAdminAuditLogsPage({ search, actorId, action, entity, dateFrom, dateTo }, page, pageSize)
    .then((result) => { setItems(result.items); setTotal(result.count); setError(null) })
    .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Audit log could not be loaded.'))
  useEffect(load, [search, actorId, action, entity, dateFrom, dateTo, page, pageSize]); useAutoRefresh(load)
  const resetFilters = () => { setSearch(''); setActorId(''); setAction(''); setEntity(''); setDateFrom(''); setDateTo(''); setPage(0) }
  return <section className="admin-content">
    <div className="admin-page-heading"><div><p className="admin-kicker">System</p><h2>Audit log</h2><p className="admin-copy">Search and filter the complete audit history. Filters are applied by the database before pagination.</p></div></div>
    <div className="admin-panel" style={{display:'grid',gap:12,marginBottom:16}}>
      <div className="admin-form-grid">
        <label className="admin-field"><span>Search</span><input value={search} onChange={event=>{setSearch(event.target.value);setPage(0)}} placeholder="Action, entity or record ID"/></label>
        <label className="admin-field"><span>Actor user ID</span><input value={actorId} onChange={event=>{setActorId(event.target.value);setPage(0)}} placeholder="Admin UUID"/></label>
        <label className="admin-field"><span>Action (exact)</span><input value={action} onChange={event=>{setAction(event.target.value);setPage(0)}} placeholder="e.g. update, approve"/></label>
        <label className="admin-field"><span>Entity (exact)</span><input value={entity} onChange={event=>{setEntity(event.target.value);setPage(0)}} placeholder="e.g. orders, products"/></label>
        <label className="admin-field"><span>From date</span><input type="date" value={dateFrom} max={dateTo || undefined} onChange={event=>{setDateFrom(event.target.value);setPage(0)}}/></label>
        <label className="admin-field"><span>To date</span><input type="date" value={dateTo} min={dateFrom || undefined} onChange={event=>{setDateTo(event.target.value);setPage(0)}}/></label>
      </div>
      <div><button type="button" className="admin-button admin-button--outline" onClick={resetFilters}>Clear filters</button></div>
    </div>
    {error ? <ErrorState message={error} retry={load} /> : items.length === 0 ? <Empty title="No audit events" detail="No records match the selected filters." /> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Action</th><th>Entity</th><th>Entity ID</th><th>Actor ID</th><th>When</th></tr></thead><tbody>{items.map((item) => <tr key={item.id}><td><em className={statusClass(item.action.toLowerCase())}>{item.action}</em></td><td>{item.entity}</td><td className="admin-mono">{item.entity_id ?? '—'}</td><td className="admin-mono">{item.actor_id ?? '—'}</td><td>{formatDate(item.created_at)}</td></tr>)}</tbody></table><Pagination page={page} pageSize={pageSize} total={total} onPage={setPage} onPageSize={(size) => { setPageSize(size); setPage(0) }}/></div>}
  </section>
}

function Promotions() {
  const { push } = useToast()
  const [items, setItems] = useState<AdminPromotion[]>([])
  const [activeTab, setActiveTab] = useState<'platform' | 'vendors'>('platform')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(12)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [editingPromo, setEditingPromo] = useState<AdminPromotion | null>(null)
  const [promoImages, setPromoImages] = useState<string[]>([])
  const [marketingCampaigns, setMarketingCampaigns] = useState<AdminProductCampaign[]>([])
  const [uploadingPromoImages, setUploadingPromoImages] = useState(false)
  const [reviewTarget, setReviewTarget] = useState<{ item: AdminPromotion; status: 'approved' | 'rejected' } | null>(null)
  const [reviewReason, setReviewReason] = useState('')
  const [reviewSaving, setReviewSaving] = useState(false)

  const isVendorPromotion = (item: AdminPromotion | null) => Boolean(item?.seller_id) || activeTab === 'vendors'
  const vendorPlacements = ['shop_top', 'shop_before_products', 'shop_after_products']
  const platformPlacements = ['hero_banner', 'seller_banner', 'top_promo', 'category_feature', 'before_popular_products', 'product_strip', 'after_new_arrivals', 'offer_section', 'app_download_banner']
  const legacyVendorPlacement = isVendorPromotion(editingPromo) && editingPromo && !vendorPlacements.includes(editingPromo.display_position)
    ? editingPromo.display_position
    : null
  const placementOptions = isVendorPromotion(editingPromo)
    ? legacyVendorPlacement
      ? [...vendorPlacements, legacyVendorPlacement]
      : vendorPlacements
    : [...new Set([...platformPlacements, ...(editingPromo ? [editingPromo.display_position] : [])])]

  const load = (quiet = false) => {
    if (!quiet) setLoading(true)
    setError(null)
    void listAdminPromotionsPage(search, page, pageSize, activeTab === 'vendors')
      .then((result) => { setItems(result.items); setTotal(result.count) })
      .catch((cause) => setError(cause instanceof Error ? cause.message : 'Promotions could not be loaded.'))
      .finally(() => { if (!quiet) setLoading(false) })
  }

  useEffect(load, [search, page, pageSize, activeTab])
  useEffect(() => { void listAdminProductCampaigns().then(setMarketingCampaigns).catch(() => setMarketingCampaigns([])) }, [])
  useAutoRefresh(load)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const title = String(data.get('title') ?? '').trim()
    if (!title) { push('Give the campaign a title.', 'error'); return }
    const startsAt = String(data.get('starts_at') ?? '').trim()
    const endsAt = String(data.get('ends_at') ?? '').trim()
    const common = {
      title,
      description: String(data.get('description') ?? '').trim() || null,
      banner_image_url: promoImages[0] ?? null,
      banner_image_urls: promoImages,
      cta_text: String(data.get('cta_text') ?? '').trim() || null,
      cta_destination: String(data.get('cta_destination') ?? '').trim() || null,
      starts_at: startsAt ? new Date(startsAt).toISOString() : null,
      ends_at: endsAt ? new Date(endsAt).toISOString() : null,
      priority: Number(data.get('priority') ?? 0),
      coupon_code: String(data.get('coupon_code') ?? '').trim() || null,
      discount_percent: data.get('discount_percent') ? Number(data.get('discount_percent')) : null,
      linked_campaign_id: String(data.get('linked_campaign_id') ?? '') || null,
    }
    try {
      if (isVendorPromotion(editingPromo) && editingPromo) {
        // Vendor submissions keep their original ownership, audience and
        // placement model. Only ordinary details may be edited here; approval
        // and rejection go through reviewAdminPromotion below.
        const nextPlacement = String(data.get('display_position') ?? editingPromo.display_position)
        if (!legacyVendorPlacement && !vendorPlacements.includes(nextPlacement)) {
          throw new Error('Choose one of the three approved vendor shop placements.')
        }
        await saveAdminPromotion({
          ...common,
          seller_id: editingPromo.seller_id,
          ...(!legacyVendorPlacement ? { display_position: nextPlacement } : {}),
          is_platform_wide: false,
          campaign_type: editingPromo.campaign_type,
          target_platform: editingPromo.target_platform,
          show_on_launch: editingPromo.show_on_launch,
          status: editingPromo.status,
          rejection_reason: editingPromo.rejection_reason,
          linked_campaign_id: editingPromo.linked_campaign_id ?? null,
        }, editingPromo.id)
        push(legacyVendorPlacement
          ? `Vendor campaign saved. Legacy placement “${legacyVendorPlacement}” was preserved; no unverified placement change was made.`
          : 'Vendor campaign details saved. Its review status and placement model are unchanged.')
      } else {
        await saveAdminPromotion({
          ...common,
          is_platform_wide: data.get('is_platform_wide') === 'on',
          status: String(data.get('status') ?? 'draft') as AdminPromotion['status'],
          display_position: String(data.get('display_position') ?? 'hero_banner'),
          target_platform: String(data.get('target_platform') ?? 'both') as AdminPromotion['target_platform'],
          campaign_type: String(data.get('campaign_type') ?? 'banner') as AdminPromotion['campaign_type'],
          show_on_launch: data.get('show_on_launch') === 'on',
        }, editingPromo?.id)
        push('Promotion campaign saved.')
      }
      setShowForm(false)
      setEditingPromo(null)
      load()
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Promotion could not be saved.', 'error')
    }
  }

  async function confirmReview() {
    if (!reviewTarget || reviewSaving) return
    if (reviewTarget.status === 'rejected' && reviewReason.trim().length < 3) {
      push('Give a short rejection reason for the vendor.', 'error')
      return
    }
    setReviewSaving(true)
    try {
      await reviewAdminPromotion(reviewTarget.item.id, reviewTarget.status, reviewReason)
      push(reviewTarget.status === 'approved' ? 'Campaign approved. Its submitted placement was preserved.' : 'Campaign rejected. Its submitted placement was preserved.', 'success')
      setReviewTarget(null)
      setReviewReason('')
      load(true)
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Campaign review could not be saved.', 'error')
    } finally {
      setReviewSaving(false)
    }
  }

  async function removePromo(id: string) {
    if (!window.confirm('Delete this promotional campaign?')) return
    try {
      await deleteAdminPromotion(id)
      push('Promotion deleted.')
      load()
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Delete failed.', 'error')
    }
  }

  return (
    <section className="admin-content">
      <div className="admin-page-heading">
        <div>
          <p className="admin-kicker">Product catalogue &amp; merchandising</p>
          <h2>Banners &amp; Ads</h2>
          <p className="admin-copy">Review platform campaigns and vendor-submitted promotions without changing their original placement.</p>
        </div>
        <button
          className="admin-button"
          onClick={() => {
            setEditingPromo(null)
            setPromoImages([])
            setShowForm(true)
          }}
        >
          <Plus size={16} /> New platform campaign
        </button>
      </div>

      <div className="admin-tabs" role="tablist" aria-label="Promotion categories" style={{ display: 'flex', gap: 8, marginBottom: 18, flexWrap: 'wrap' }}>
        <button type="button" role="tab" aria-selected={activeTab === 'platform'} className={activeTab === 'platform' ? 'admin-button' : 'admin-button admin-button--outline'} onClick={() => { setActiveTab('platform'); setPage(0); setSearch('') }}>Platform Promotions</button>
        <button type="button" role="tab" aria-selected={activeTab === 'vendors'} className={activeTab === 'vendors' ? 'admin-button' : 'admin-button admin-button--outline'} onClick={() => { setActiveTab('vendors'); setPage(0); setSearch('') }}>Vendors</button>
      </div>

      {(showForm || editingPromo) && (
        <form className="admin-form admin-panel" onSubmit={(event) => void submit(event)}>
          <div className="admin-panel-heading">
            <h3>{editingPromo ? 'Edit campaign' : 'New platform promotion'}</h3>
            <button
              type="button"
              className="admin-icon-button"
              onClick={() => {
                setShowForm(false)
                setEditingPromo(null)
                setPromoImages([])
              }}
            >
              <X size={18} />
            </button>
          </div>
          <div className="admin-form-grid">
            <label>
              Title <input name="title" defaultValue={editingPromo?.title ?? ''} required />
            </label>
            <label>
              Coupon code <input name="coupon_code" defaultValue={editingPromo?.coupon_code ?? ''} placeholder="e.g. SAVE20" />
            </label>
            <label>
              Discount % <input name="discount_percent" type="number" min="0" max="100" defaultValue={editingPromo?.discount_percent ?? ''} placeholder="20" />
            </label>
            <label>
              Display position
              <select name="display_position" disabled={Boolean(legacyVendorPlacement)} defaultValue={legacyVendorPlacement ?? (editingPromo?.display_position ?? (isVendorPromotion(editingPromo) ? 'shop_top' : 'hero_banner'))}>
                {placementOptions.map((value) => <option key={value} value={value}>{placementLabel(value)}</option>)}
              </select>
              <small>{isVendorPromotion(editingPromo) ? 'Vendor campaigns can only use one of the three approved shop positions.' : 'Choose the single storefront position for this platform campaign.'}</small>
              {legacyVendorPlacement && <p className="admin-callout">Saved placement “{legacyVendorPlacement}” is a legacy value. It is preserved until the original vendor placement is confirmed.</p>}
            </label>
            <label>
              Campaign type
              <select name="campaign_type" defaultValue={editingPromo?.campaign_type ?? 'banner'} disabled={isVendorPromotion(editingPromo)}>
                <option value="banner">Homepage banner</option>
                <option value="popup">Opening popup ad</option>
              </select>
            </label>
            <label>
              Linked campaign (optional)
              <select name="linked_campaign_id" defaultValue={editingPromo?.linked_campaign_id ?? ''} disabled={isVendorPromotion(editingPromo)}>
                <option value="">General announcement banner</option>
                {marketingCampaigns.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.display_title} · {campaign.status}</option>)}
              </select>
              <small>A linked banner is hidden from customers whenever its campaign is paused, outside schedule, or archived.</small>
            </label>
            <label>
              Show on
              <select name="target_platform" defaultValue={editingPromo?.target_platform ?? 'both'} disabled={isVendorPromotion(editingPromo)}>
                <option value="both">Website + Android app</option>
                <option value="website">Website only</option>
                <option value="android">Android app only</option>
              </select>
            </label>
            <label>
              Start date/time <input name="starts_at" type="datetime-local" defaultValue={toLocalDateTimeInput(editingPromo?.starts_at)} />
            </label>
            <label>
              End date/time <input name="ends_at" type="datetime-local" defaultValue={toLocalDateTimeInput(editingPromo?.ends_at)} />
            </label>
            <label className="admin-check">
              <input name="show_on_launch" type="checkbox" defaultChecked={editingPromo?.show_on_launch ?? false} disabled={isVendorPromotion(editingPromo)} /> Show popup on fresh app/website opening
            </label>
            <label>
              Priority <input name="priority" type="number" defaultValue={editingPromo?.priority ?? 0} />
            </label>
            {isVendorPromotion(editingPromo) ? (
              <p className="admin-callout admin-form-span">Vendor review status is changed only with the Approve or Reject action in the list. This form saves details, not review metadata.</p>
            ) : (
              <label>
                Status
                <select name="status" defaultValue={editingPromo?.status ?? 'draft'}>
                  <option value="draft">Draft</option>
                  <option value="pending_review">Pending Review</option>
                  <option value="hidden">Hidden</option>
                  <option value="archived">Archived</option>
                </select>
                <small>Approval and rejection use the review action so reviewer details are recorded correctly.</small>
              </label>
            )}
            <label className="admin-form-span">
              <span>Upload banner images</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                multiple
                disabled={uploadingPromoImages}
                onChange={(event) => {
                  const input = event.currentTarget
                  const files = Array.from(input.files ?? [])
                  if (!files.length) return
                  setUploadingPromoImages(true)
                  void Promise.all(files.map((file) => uploadPublicMedia(file, 'promotions')))
                    .then((urls) => setPromoImages((current) => [...current, ...urls]))
                    .catch((cause) => push(cause instanceof Error ? cause.message : 'Banner images could not be uploaded.', 'error'))
                    .finally(() => {
                      setUploadingPromoImages(false)
                      input.value = ''
                    })
                }}
              />
              <small>Choose one or more JPG, PNG, WebP or AVIF images, up to 8 MB each.</small>
              {uploadingPromoImages && <small>Uploading images…</small>}
              {promoImages.length > 0 && (
                <div className="admin-promotion-image-list">
                  {promoImages.map((url, index) => (
                    <div className="admin-promotion-image" key={`${url}-${index}`}>
                      <img src={url} alt={`Campaign banner ${index + 1}`} />
                      <span>Image {index + 1}</span>
                      <button type="button" className="admin-icon-button" aria-label={`Remove image ${index + 1}`} onClick={() => setPromoImages((current) => current.filter((_, imageIndex) => imageIndex !== index))}><X size={14} /></button>
                    </div>
                  ))}
                </div>
              )}
            </label>
            <label className="admin-form-span">
              <span>CTA text & link</span>
              <input name="cta_text" defaultValue={editingPromo?.cta_text ?? ''} placeholder="CTA Text" />
              <input name="cta_destination" defaultValue={editingPromo?.cta_destination ?? ''} placeholder="CTA Link e.g. /shop" />
            </label>
            <label className="admin-form-span">
              <span>Description</span>
              <textarea name="description" rows={3} defaultValue={editingPromo?.description ?? ''} />
            </label>
            {!isVendorPromotion(editingPromo) && <label className="admin-check">
              <input name="is_platform_wide" type="checkbox" defaultChecked={editingPromo?.is_platform_wide ?? true} /> Platform-wide promotion
            </label>}
          </div>
          <div className="admin-form-actions">
            <button
              type="button"
              className="admin-button admin-button--outline"
              onClick={() => {
                setShowForm(false)
                setEditingPromo(null)
              }}
            >
              Cancel
            </button>
            <button className="admin-button" disabled={uploadingPromoImages}>{uploadingPromoImages ? 'Uploading…' : 'Save campaign'}</button>
          </div>
        </form>
      )}

      {error ? (
        <ErrorState message={error} retry={load} />
      ) : loading ? (
        <Loading />
      ) : items.length === 0 ? (
        <Empty
          title={activeTab === 'vendors' ? 'No vendor promotions found' : 'No platform promotions found'}
          detail={activeTab === 'vendors' ? 'Vendor-submitted promotions will appear here for Admin review.' : 'Create and manage JTBazar platform-wide campaigns here.'}
        />
      ) : (
        <div className="admin-table-wrap"><div className="admin-table-tools"><div className="admin-table-tools__main"><label className="admin-search admin-table-tools__search"><Search size={16}/><input aria-label="Search promotions" value={search} onChange={(event) => { setSearch(event.target.value); setPage(0) }} placeholder={activeTab === 'vendors' ? 'Search vendor promotion title or coupon code' : 'Search title or coupon code'}/></label></div></div>
          <table className="admin-table">
            <thead>
              <tr>
                {activeTab === 'vendors' && <th>Vendor / Shop</th>}
                <th>Title & Details</th>
                <th>Placement</th>
                <th>Discount</th>
                <th>Type</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  {activeTab === 'vendors' && <td>
                    <strong>{item.vendor_shop_name || 'Vendor shop unavailable'}</strong>
                    <small>Owner: {item.vendor_owner_name || 'Not provided'}</small>
                    <small>{item.vendor_email || 'No email'} · {item.vendor_phone || 'No phone'}</small>
                  </td>}
                  <td>
                    <strong>{item.title}</strong>
                    <small>{item.coupon_code ? `Coupon: ${item.coupon_code}` : 'No coupon code'}</small>
                    <small>{item.description || 'No description'}</small>
                    <small>Submitted: {formatDate(item.created_at)}</small>
                  </td>
                  <td><strong>{placementLabel(item.display_position)}</strong><small>{isVendorPromotion(item) ? 'Submitted shop placement' : `Saved value: ${item.display_position}`}</small></td>
                  <td>{item.discount_percent ? `${item.discount_percent}% OFF` : 'Banner'}</td>
                  <td>{activeTab === 'vendors' ? 'Vendor submission' : 'JTBazar platform'}</td>
                  <td>
                    <em className={statusClass(item.status)}>{statusLabel(item.status)}</em>
                  </td>
                  <td>
                    <RowActionMenu label={`More actions for ${item.title}`} actions={[
                      ...(isVendorPromotion(item) && item.status !== 'approved' && item.status !== 'rejected' ? [
                        { label: 'Approve campaign', icon: <Check size={14}/>, onClick: () => { setReviewReason(''); setReviewTarget({ item, status: 'approved' }) } },
                        { label: 'Reject campaign', icon: <X size={14}/>, danger: true, onClick: () => { setReviewReason(''); setReviewTarget({ item, status: 'rejected' }) } },
                      ] : []),
                      { label: isVendorPromotion(item) ? 'Edit vendor campaign details' : 'Edit campaign', icon: <Edit2 size={14}/>, onClick: () => { setPromoImages(item.banner_image_urls?.length ? item.banner_image_urls : item.banner_image_url ? [item.banner_image_url] : []); setEditingPromo(item) } },
                      { label: 'Delete campaign', icon: <Trash2 size={14}/>, danger: true, onClick: () => void removePromo(item.id) },
                    ]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination page={page} pageSize={pageSize} total={total} onPage={setPage} onPageSize={(size) => { setPageSize(size); setPage(0) }}/>
        </div>
      )}
      {reviewTarget && <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !reviewSaving) setReviewTarget(null) }}><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="promotion-review-title">
        <div className="admin-panel-heading"><div><p className="admin-kicker">Vendor campaign review</p><h3 id="promotion-review-title">{reviewTarget.status === 'approved' ? 'Approve this campaign?' : 'Reject this campaign?'}</h3></div><button type="button" className="admin-icon-button" aria-label="Close review dialog" disabled={reviewSaving} onClick={() => setReviewTarget(null)}><X size={18}/></button></div>
        <p className="admin-copy">“{reviewTarget.item.title}” will be marked {statusLabel(reviewTarget.status).toLowerCase()}. Only the status and reviewer metadata change; the submitted placement ({placementLabel(reviewTarget.item.display_position)}), audience and ownership stay exactly as they are.</p>
        {reviewTarget.status === 'rejected' ? <label className="admin-form-span"><span>Reason for vendor *</span><textarea rows={4} value={reviewReason} onChange={(event) => setReviewReason(event.target.value)} placeholder="Tell the vendor what must be corrected." required /></label> : <p className="admin-callout">The vendor’s current shop placement will be preserved automatically.</p>}
        <div className="admin-form-actions"><button type="button" className="admin-button admin-button--outline" disabled={reviewSaving} onClick={() => setReviewTarget(null)}>Cancel</button><button type="button" className={reviewTarget.status === 'rejected' ? 'admin-button admin-button--danger' : 'admin-button'} disabled={reviewSaving || (reviewTarget.status === 'rejected' && reviewReason.trim().length < 3)} onClick={() => void confirmReview()}>{reviewSaving ? 'Saving review…' : reviewTarget.status === 'approved' ? 'Confirm approval' : 'Confirm rejection'}</button></div>
      </section></div>}
    </section>
  )
}

function Heroes() {
  const { push } = useToast()
  const [items, setItems] = useState<AdminHero[]>([])
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(12)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [editingHero, setEditingHero] = useState<AdminHero | null>(null)
  const [heroFile, setHeroFile] = useState<File | null>(null)
  const [heroPreview, setHeroPreview] = useState<string | null>(null)
  const [savingHero, setSavingHero] = useState(false)

  useEffect(() => {
    if (!heroFile) { setHeroPreview(null); return }
    const preview = URL.createObjectURL(heroFile)
    setHeroPreview(preview)
    return () => URL.revokeObjectURL(preview)
  }, [heroFile])

  const load = (quiet = false) => {
    if (!quiet) setLoading(true)
    setError(null)
    void listAdminHeroesPage(search, page, pageSize)
      .then((result) => { setItems(result.items); setTotal(result.count) })
      .catch((cause) => setError(cause instanceof Error ? cause.message : 'Heroes could not be loaded.'))
      .finally(() => { if (!quiet) setLoading(false) })
  }

  useEffect(load, [search, page, pageSize])
  useAutoRefresh(load)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setSavingHero(true)
    try {
      let imageUrl = editingHero?.image_url ?? ""
      if (heroFile) {
        imageUrl = await uploadPublicMedia(heroFile, "heroes")
      } else if (String(data.get("image_url") ?? "").trim()) {
        imageUrl = String(data.get("image_url") ?? "").trim()
      }
      if (!imageUrl) throw new Error('Choose a hero image or enter an image URL.')
      if (!/^https:\/\//i.test(imageUrl) && !isCentralMediaUrl(imageUrl)) throw new Error('Use an HTTPS image URL or upload the image file.')

      const savedHero = await saveAdminHero(
        {
          title: String(data.get("title") ?? "").trim(),
          subtitle: String(data.get("subtitle") ?? "").trim() || null,
          cta_text: String(data.get("cta_text") ?? "").trim() || null,
          cta_destination: String(data.get("cta_destination") ?? "").trim() || null,
          image_url: imageUrl,
          display_order: Number(data.get("display_order") ?? 0),
          status: String(data.get("status") ?? "published") as AdminHero["status"],
        },
        editingHero?.id
      )
      if (!savedHero?.id) throw new Error('The hero was not returned after saving.')
      push(`Hero slide saved as ${String(savedHero.status ?? data.get("status") ?? "draft").toLowerCase()}.`)
      setShowForm(false)
      setEditingHero(null)
      setHeroFile(null)
      load(true)
    } catch (cause) {
      push(cause instanceof Error ? cause.message : "Hero slide could not be saved.", "error")
    } finally {
      setSavingHero(false)
    }
  }

  async function removeHero(id: string) {
    if (!window.confirm('Delete this hero slide?')) return
    try {
      await deleteAdminHero(id)
      push('Hero slide deleted.')
      load()
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Delete failed.', 'error')
    }
  }

  return (
    <section className="admin-content">
      <div className="admin-page-heading">
        <div>
          <p className="admin-kicker">Product catalogue &amp; merchandising</p>
          <h2>Heroes</h2>
          <p className="admin-copy">Manage homepage hero content, images and visibility.</p>
        </div>
        <button
          className="admin-button"
          onClick={() => {
            setEditingHero(null)
            setHeroFile(null)
            setShowForm(true)
          }}
        >
          <Plus size={16} /> New hero slide
        </button>
      </div>

      {(showForm || editingHero) && (
        <form className="admin-form admin-panel" onSubmit={(event) => void submit(event)}>
          <div className="admin-panel-heading">
            <h3>{editingHero ? 'Edit hero slide' : 'New hero slide'}</h3>
            <button
              type="button"
              className="admin-icon-button"
              onClick={() => {
                setShowForm(false)
                setEditingHero(null)
                setHeroFile(null)
              }}
            >
              <X size={18} />
            </button>
          </div>
          <div className="admin-form-grid">
            <label>
              Title <input name="title" defaultValue={editingHero?.title ?? ''} required />
            </label>
            <label>
              Subtitle <input name="subtitle" defaultValue={editingHero?.subtitle ?? ''} />
            </label>
            <label>
              CTA text <input name="cta_text" defaultValue={editingHero?.cta_text ?? ''} placeholder="e.g. Shop Now" />
            </label>
            <label>
              CTA destination <input name="cta_destination" defaultValue={editingHero?.cta_destination ?? ''} placeholder="e.g. /shop" />
            </label>
            <label className="admin-form-span">
              <span>Hero image (JPG, PNG, WebP or AVIF; max 8 MB)</span>
              <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => { const file = event.target.files?.[0] ?? null; if (file && (file.size > 8 * 1024 * 1024 || !['image/jpeg','image/png','image/webp','image/avif'].includes(file.type))) { push('Choose a JPG, PNG, WebP or AVIF image up to 8 MB.', 'error'); event.target.value = ''; setHeroFile(null); return } setHeroFile(file) }} />
              <small>Upload a file or use an existing hosted image URL.</small>
              <input name="image_url" defaultValue={editingHero?.image_url ?? ''} placeholder="https://..." />
              {(heroPreview || editingHero?.image_url) && <img src={heroPreview ?? editingHero?.image_url ?? ''} alt="Hero image preview" style={{ display: 'block', maxWidth: 420, maxHeight: 180, objectFit: 'cover', borderRadius: 8, marginTop: 10 }} />}
            </label>
            <label>
              Display order <input name="display_order" type="number" defaultValue={editingHero?.display_order ?? 0} />
            </label>
            <label>
              Status
              <select name="status" defaultValue={editingHero?.status ?? 'published'}>
                <option value="draft">Draft</option>
                <option value="published">Published</option>
                <option value="archived">Archived</option>
              </select>
            </label>
          </div>
          <div className="admin-form-actions">
            <button
              type="button"
              className="admin-button admin-button--outline"
              onClick={() => {
                setShowForm(false)
                setEditingHero(null)
                setHeroFile(null)
              }}
            >
              Cancel
            </button>
            <button className="admin-button" disabled={savingHero}>{savingHero ? "Saving…" : "Save hero slide"}</button>
          </div>
        </form>
      )}

      {error ? (
        <ErrorState message={error} retry={load} />
      ) : loading ? (
        <Loading />
      ) : items.length === 0 ? (
        <Empty
          title="No homepage heroes configured"
          detail="Create your first hero slide to customize the storefront homepage hero banner dynamically."
        />
      ) : (
        <div className="admin-table-wrap"><div className="admin-table-tools"><div className="admin-table-tools__main"><label className="admin-search admin-table-tools__search"><Search size={16}/><input aria-label="Search heroes" value={search} onChange={(event) => { setSearch(event.target.value); setPage(0) }} placeholder="Search hero title or subtitle"/></label></div></div>
          <table className="admin-table">
            <thead>
              <tr>
                <th>Title</th>
                <th>CTA Link</th>
                <th>Order</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.title}</strong>
                    <small>{item.subtitle || 'No subtitle'}</small>
                  </td>
                  <td>{item.cta_destination || '—'}</td>
                  <td>{item.display_order}</td>
                  <td>
                    <em className={statusClass(item.status)}>{statusLabel(item.status)}</em>
                  </td>
                  <td>
                    <RowActionMenu label={`More actions for ${item.title}`} actions={[
                      { label: 'Edit hero slide', icon: <Edit2 size={14}/>, onClick: () => setEditingHero(item) },
                      { label: 'Delete hero slide', icon: <Trash2 size={14}/>, danger: true, onClick: () => void removeHero(item.id) },
                    ]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination page={page} pageSize={pageSize} total={total} onPage={setPage} onPageSize={(size) => { setPageSize(size); setPage(0) }}/>
        </div>
      )}
    </section>
  )
}


function Finance() {
  const { push } = useToast()
  const [activeTab, setActiveTab] = useState<'eligible' | 'refund' | 'balances' | 'payouts' | 'items' | 'history'>('eligible')
  const [pageSize] = useState(12)

  const [eligibleItems, setEligibleItems] = useState<AdminRefundEligibleItem[]>([])
  const [eligiblePage, setEligiblePage] = useState(0)
  const [eligibleCount, setEligibleCount] = useState(0)
  const [eligibleStatus, setEligibleStatus] = useState('all')
  const [eligibleSearch, setEligibleSearch] = useState('')
  const [selectedEligibleId, setSelectedEligibleId] = useState<string | null>(null)
  const [eligibleLoading, setEligibleLoading] = useState(true)
  const [eligibleError, setEligibleError] = useState<string | null>(null)

  const [balances, setBalances] = useState<AdminSettlementBalance[]>([])
  const [sellerId, setSellerId] = useState('')
  const [candidates, setCandidates] = useState<AdminSettlementCandidate[]>([])
  const [candidatePage, setCandidatePage] = useState(0)
  const [candidateCount, setCandidateCount] = useState(0)
  const [selectedItems, setSelectedItems] = useState<string[]>([])
  const [balancesLoading, setBalancesLoading] = useState(true)
  const [balancesError, setBalancesError] = useState<string | null>(null)
  const [candidatesLoading, setCandidatesLoading] = useState(false)
  const [candidatesError, setCandidatesError] = useState<string | null>(null)

  const [refunds, setRefunds] = useState<AdminRefundRecord[]>([])
  const [refundStatus, setRefundStatus] = useState('all')
  const [refundPage, setRefundPage] = useState(0)
  const [refundCount, setRefundCount] = useState(0)
  const [refundsLoading, setRefundsLoading] = useState(true)
  const [refundsError, setRefundsError] = useState<string | null>(null)
  const [caseId, setCaseId] = useState('')
  const [refundAmount, setRefundAmount] = useState('')
  const [refundMethod, setRefundMethod] = useState('cash')
  const [refundReference, setRefundReference] = useState('')
  const [refundNote, setRefundNote] = useState('')
  const [refundKey, setRefundKey] = useState(() => createAdminIdempotencyKey('case-refund'))
  const [editingRefund, setEditingRefund] = useState<{ id: string; mode: 'method' | 'status'; status?: 'completed' | 'failed' | 'cancelled' } | null>(null)
  const [editMethod, setEditMethod] = useState('cash')
  const [editReference, setEditReference] = useState('')
  const [editNote, setEditNote] = useState('')
  const [selectedRefundId, setSelectedRefundId] = useState<string | null>(null)
  const [refundDetail, setRefundDetail] = useState<AdminRefundRecord | null>(null)
  const [refundHistory, setRefundHistory] = useState<AdminFinanceAuditEvent[]>([])
  const [refundDetailLoading, setRefundDetailLoading] = useState(false)
  const [refundDetailError, setRefundDetailError] = useState<string | null>(null)

  const [payouts, setPayouts] = useState<AdminSettlementBatch[]>([])
  const [payoutPage, setPayoutPage] = useState(0)
  const [payoutCount, setPayoutCount] = useState(0)
  const [payoutsLoading, setPayoutsLoading] = useState(true)
  const [payoutsError, setPayoutsError] = useState<string | null>(null)
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null)
  const [batchDetail, setBatchDetail] = useState<AdminSettlementBatch | null>(null)
  const [batchHistory, setBatchHistory] = useState<AdminFinanceAuditEvent[]>([])
  const [batchDetailLoading, setBatchDetailLoading] = useState(false)
  const [batchDetailError, setBatchDetailError] = useState<string | null>(null)

  const [ledgerItems, setLedgerItems] = useState<AdminSettlementLedgerItem[]>([])
  const [ledgerPage, setLedgerPage] = useState(0)
  const [ledgerCount, setLedgerCount] = useState(0)
  const [ledgerLoading, setLedgerLoading] = useState(true)
  const [ledgerError, setLedgerError] = useState<string | null>(null)

  const [payoutMethod, setPayoutMethod] = useState('bank_transfer')
  const [payoutReference, setPayoutReference] = useState('')
  const [payoutNote, setPayoutNote] = useState('')
  const [payoutKey, setPayoutKey] = useState(() => createAdminIdempotencyKey('vendor-settlement'))
  const [saving, setSaving] = useState(false)
  const selectedItemsKey = selectedItems.join(',')

  const loadEligible = () => {
    setEligibleLoading(true)
    setEligibleError(null)
    void listAdminRefundEligibleItemsPage(eligibleStatus, eligibleSearch, eligiblePage, pageSize)
      .then(result => {
        setEligibleItems(result.items)
        setEligibleCount(result.count)
        setSelectedEligibleId(current => current && result.items.some(row => row.order_item_id === current) ? current : result.items[0]?.order_item_id ?? null)
      })
      .catch(cause => setEligibleError(cause instanceof Error ? cause.message : 'Refund-eligible items could not be loaded.'))
      .finally(() => setEligibleLoading(false))
  }
  const loadBalances = () => {
    setBalancesLoading(true)
    setBalancesError(null)
    void listAdminVendorSettlementBalances()
      .then(rows => { setBalances(rows); setSellerId(current => current && rows.some(row => row.seller_id === current) ? current : rows[0]?.seller_id ?? '') })
      .catch(cause => setBalancesError(cause instanceof Error ? cause.message : 'Vendor balances could not be loaded.'))
      .finally(() => setBalancesLoading(false))
  }
  const loadRefunds = () => {
    setRefundsLoading(true)
    setRefundsError(null)
    void listAdminRefundRecordsPage(refundStatus, refundPage, pageSize)
      .then(result => { setRefunds(result.items); setRefundCount(result.count) })
      .catch(cause => setRefundsError(cause instanceof Error ? cause.message : 'Refund records could not be loaded.'))
      .finally(() => setRefundsLoading(false))
  }
  const loadLedger = () => {
    setLedgerLoading(true)
    setLedgerError(null)
    void listAdminVendorSettlementItemsPage(ledgerPage, pageSize)
      .then(result => { setLedgerItems(result.items); setLedgerCount(result.count) })
      .catch(cause => setLedgerError(cause instanceof Error ? cause.message : 'Settlement ledger could not be loaded.'))
      .finally(() => setLedgerLoading(false))
  }
  const loadPayouts = () => {
    setPayoutsLoading(true)
    setPayoutsError(null)
    void listAdminVendorSettlementBatchesPage(payoutPage, pageSize)
      .then(result => { setPayouts(result.items); setPayoutCount(result.count) })
      .catch(cause => setPayoutsError(cause instanceof Error ? cause.message : 'Vendor payout history could not be loaded.'))
      .finally(() => setPayoutsLoading(false))
  }
  const loadCandidates = () => {
    if (!sellerId) { setCandidates([]); setCandidateCount(0); return }
    setCandidatesLoading(true)
    setCandidatesError(null)
    void listAdminVendorSettlementCandidates(sellerId, candidatePage, pageSize)
      .then(result => { setCandidates(result.items); setCandidateCount(result.count); setSelectedItems([]) })
      .catch(cause => setCandidatesError(cause instanceof Error ? cause.message : 'Payable order items could not be loaded.'))
      .finally(() => setCandidatesLoading(false))
  }

  useEffect(loadEligible, [eligibleStatus, eligibleSearch, eligiblePage])
  useEffect(loadBalances, [])
  useEffect(loadRefunds, [refundStatus, refundPage])
  useEffect(loadPayouts, [payoutPage])
  useEffect(loadLedger, [ledgerPage])
  useEffect(loadCandidates, [sellerId, candidatePage])
  useEffect(() => {
    let timer: number | null = null
    const onRealtime = (event: Event) => {
      const detail = (event as CustomEvent<{ name?: string }>).detail
      if (!detail?.name) return
      if (![
        'admin.order.created',
        'admin.order.updated',
        'admin.order.status.changed',
        'admin.vendor.order.updated',
        'admin.refund.updated',
        'admin.settlement.updated',
      ].includes(detail.name)) return
      const eventName = detail.name
      if (timer !== null) window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (eventName.startsWith('admin.refund')) {
          void loadRefunds()
          void loadEligible()
        }
        if (eventName.startsWith('admin.settlement')) {
          void loadBalances()
          void loadCandidates()
          void loadPayouts()
          void loadLedger()
        }
        if (eventName.startsWith('admin.order') || eventName.startsWith('admin.vendor.order')) {
          void loadEligible()
        }
      }, 150)
    }
    window.addEventListener('jtbazar-admin-realtime', onRealtime)
    return () => {
      window.removeEventListener('jtbazar-admin-realtime', onRealtime)
      if (timer !== null) window.clearTimeout(timer)
    }
  }, [eligibleStatus, eligibleSearch, eligiblePage, refundStatus, refundPage, sellerId, candidatePage, payoutPage, ledgerPage])
  useEffect(() => { setRefundKey(createAdminIdempotencyKey('case-refund')) }, [caseId, refundAmount, refundMethod, refundReference, refundNote])
  useEffect(() => { setPayoutKey(createAdminIdempotencyKey('vendor-settlement')) }, [sellerId, selectedItemsKey, payoutMethod, payoutReference, payoutNote])
  useEffect(() => {
    if (!selectedRefundId) { setRefundDetail(null); setRefundHistory([]); return }
    setRefundDetailLoading(true)
    setRefundDetailError(null)
    void Promise.all([getAdminRefundDetail(selectedRefundId), getAdminRefundHistory(selectedRefundId)])
      .then(([detail, history]) => { setRefundDetail(detail); setRefundHistory(history) })
      .catch(cause => setRefundDetailError(cause instanceof Error ? cause.message : 'Refund details could not be loaded.'))
      .finally(() => setRefundDetailLoading(false))
  }, [selectedRefundId])
  useEffect(() => {
    if (!selectedBatchId) { setBatchDetail(null); setBatchHistory([]); return }
    setBatchDetailLoading(true)
    setBatchDetailError(null)
    void Promise.all([getAdminSettlementDetail(selectedBatchId), getAdminSettlementHistory(selectedBatchId)])
      .then(([detail, history]) => { setBatchDetail(detail); setBatchHistory(history) })
      .catch(cause => setBatchDetailError(cause instanceof Error ? cause.message : 'Settlement details could not be loaded.'))
      .finally(() => setBatchDetailLoading(false))
  }, [selectedBatchId])

  const eligibleCaseOptions = eligibleItems.flatMap(item => item.cases.map(caseRecord => ({ item, caseRecord })))
  const selectedEligible = eligibleItems.find(item => item.order_item_id === selectedEligibleId) ?? null
  const selectedCaseOption = eligibleCaseOptions.find(option => option.caseRecord.id === caseId) ?? null
  const selectedBalance = balances.find(row => row.seller_id === sellerId) ?? null
  const selectedPayoutTotal = candidates
    .filter(row => selectedItems.includes(row.order_item_id))
    .reduce((sum, row) => sum + Number(row.payout_amount || 0), 0)

  function openRefund(item: AdminRefundEligibleItem, nextCaseId?: string) {
    setSelectedEligibleId(item.order_item_id)
    setCaseId(nextCaseId ?? item.cases[0]?.id ?? '')
    setRefundAmount(String(item.refundable_amount))
    setActiveTab('refund')
  }
  function openRefundEdit(row: AdminRefundRecord, mode: 'method' | 'status', status?: 'completed' | 'failed' | 'cancelled') {
    setEditingRefund({ id: row.id, mode, status })
    setEditMethod(row.method)
    setEditReference(row.reference ?? '')
    setEditNote(row.admin_note ?? '')
  }
  async function submitRefund(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const option = eligibleCaseOptions.find(entry => entry.caseRecord.id === caseId)
    const amount = Number(refundAmount)
    if (!option) { push('Choose an eligible marketplace case from the list.', 'error'); return }
    if (!Number.isFinite(amount) || amount <= 0) { push('Enter a refund amount greater than zero.', 'error'); return }
    if (amount > Number(option.item.refundable_amount)) {
      push(`The remaining eligible amount for this item is ${formatMoney(option.item.refundable_amount)}.`, 'error')
      return
    }
    if (refundNote.trim().length < 3) { push('Add an admin note of at least 3 characters.', 'error'); return }
    setSaving(true)
    try {
      await recordAdminCaseRefund({
        caseId: caseId.trim(), amount, method: refundMethod,
        reference: refundReference, note: refundNote.trim(), idempotencyKey: refundKey,
      })
      push('Refund recorded as pending. Mark it completed only after the money has actually been returned.', 'success')
      setCaseId(''); setRefundAmount(''); setRefundReference(''); setRefundNote('')
      setSelectedRefundId(null); setRefundPage(0)
      loadRefunds(); loadEligible()
    } catch (cause) { push(cause instanceof Error ? cause.message : 'Refund could not be recorded.', 'error') }
    finally { setSaving(false) }
  }
  async function payVendor() {
    if (!sellerId || selectedItems.length === 0 || !selectedBalance) return
    if (payoutNote.trim().length < 3) { push('Add an admin note of at least 3 characters.', 'error'); return }
    if (selectedPayoutTotal > Number(selectedBalance.net_payable)) {
      push('The selected payout exceeds the vendor balance calculated by the backend.', 'error')
      return
    }
    setSaving(true)
    try {
      await createAdminVendorSettlement({
        sellerId, orderItemIds: selectedItems, method: payoutMethod,
        reference: payoutReference, note: payoutNote.trim(), idempotencyKey: payoutKey,
      })
      push('Vendor settlement recorded successfully.', 'success')
      setSelectedItems([]); setPayoutReference(''); setPayoutNote(''); setSelectedBatchId(null); setPayoutPage(0)
      loadBalances(); loadCandidates(); loadPayouts(); loadLedger()
    } catch (cause) { push(cause instanceof Error ? cause.message : 'Vendor settlement could not be recorded.', 'error') }
    finally { setSaving(false) }
  }
  async function saveRefundEdit() {
    if (!editingRefund) return
    const reference = editReference.trim() || null
    const note = editNote.trim() || null
    setSaving(true)
    try {
      if (editingRefund.mode === 'method') {
        await setAdminRefundMethod({ refundId: editingRefund.id, method: editMethod, reference: reference ?? undefined })
        push('Refund method saved.', 'success')
      } else if (editingRefund.status) {
        await updateAdminRefundStatus({ refundId: editingRefund.id, status: editingRefund.status, reference: reference ?? undefined, note: note ?? undefined })
        push('Refund status updated.', 'success')
      }
      setEditingRefund(null)
      loadRefunds(); loadEligible()
      if (selectedRefundId === editingRefund.id) setSelectedRefundId(null)
    } catch (cause) { push(cause instanceof Error ? cause.message : 'Refund record could not be updated.', 'error') }
    finally { setSaving(false) }
  }

  const auditTimeline = (events: AdminFinanceAuditEvent[]) => events.length === 0
    ? <Empty title="No audit events" detail="Financial changes are recorded here as they happen." />
    : <ol className="admin-audit-timeline">{events.map(event => <li key={event.id}><strong>{statusLabel(event.action)}</strong><span>{formatDate(event.created_at)}</span><code>{JSON.stringify(event.details)}</code></li>)}</ol>

  return <section className="admin-content admin-finance">
    <div className="admin-page-heading admin-finance-heading"><div><p className="admin-kicker">Orders &amp; fulfilment</p><h2>Refunds &amp; settlements</h2><p className="admin-copy">Record refunds and verified vendor payouts. All balances come from the central backend. No bank or payment-gateway transfer is initiated from this screen.</p></div></div>
    <div className="admin-finance-tabs" role="tablist" aria-label="Finance sections">
      {([
        ['eligible', 'Eligible Items & Cases', 'Inspect refundable orders'],
        ['refund', 'Record Refund', 'Create a customer refund'],
        ['balances', 'Settlement Balances', 'Vendor amounts due'],
        ['payouts', 'Settlement Ledger', 'Recorded vendor payouts'],
        ['items', 'Vendor Item Ledger', 'Settled order items'],
        ['history', 'Refund History', 'Customer refund records'],
      ] as const).map(([key, label, description]) => <button key={key} type="button" role="tab" aria-selected={activeTab === key} className={`admin-finance-tab ${activeTab === key ? 'is-active' : ''}`} onClick={() => setActiveTab(key)}><span>{label}</span><small>{description}</small></button>)}
    </div>

    {activeTab === 'eligible' && (
    <section className="admin-panel admin-finance-panel">
      <div className="admin-panel-heading"><div><p className="admin-kicker">Customer returns</p><h3>Eligible order items and cases</h3><p className="admin-copy">The remaining amount is recalculated by the backend from the delivered item value and all active refund records.</p></div><button type="button" className="admin-button admin-button--outline" onClick={loadEligible}><RefreshCw size={14}/> Refresh</button></div>
      <div className="admin-form-grid">
        <label className="admin-field"><span>Case status</span><select value={eligibleStatus} onChange={e=>{setEligibleStatus(e.target.value);setEligiblePage(0)}}><option value="all">All eligible cases</option><option value="approved">Approved</option><option value="resolved">Resolved</option></select></label>
        <label className="admin-field"><span>Search order or item</span><input value={eligibleSearch} onChange={e=>{setEligibleSearch(e.target.value);setEligiblePage(0)}} placeholder="Order number or product"/></label>
      </div>
      {eligibleLoading ? <Loading/> : eligibleError ? <ErrorState message={eligibleError} retry={loadEligible}/> : eligibleItems.length===0 ? <Empty title="No refundable items" detail="Only delivered items on paid orders with a remaining eligible amount are shown."/> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Case</th><th>Order</th><th>Customer</th><th>Vendor</th><th>Item</th><th>Remaining eligible</th><th>Action</th></tr></thead><tbody>{eligibleItems.map(item=><tr key={item.order_item_id}>
        <td className="admin-mono">{item.cases.length ? item.cases.map(entry=>`${entry.id.slice(0,8)} (${statusLabel(entry.status)})`).join(', ') : '—'}</td>
        <td>{item.order_number}</td>
        <td>{item.customer_name ?? '—'}<small>{item.customer_phone ?? ''}</small></td>
        <td>{item.seller_name ?? 'Platform'}</td>
        <td>{item.product_name}<small>Qty {item.quantity} · line {formatMoney(item.customer_line_total)} · refunded {formatMoney(item.recorded_refund_amount)}</small></td>
        <td><strong>{formatMoney(item.refundable_amount)}</strong></td>
        <td><RowActionMenu label={`Actions for ${item.product_name}`} actions={item.cases.length ? [
          { label: selectedEligibleId===item.order_item_id?'Inspect selected item':'Inspect and refund', icon: <Eye size={14}/>, disabled: selectedEligibleId===item.order_item_id, onClick: () => openRefund(item) },
        ] : [{ label: 'No approved case', icon: <CircleAlert size={14}/>, disabled: true, onClick: () => undefined }]} /></td>
      </tr>)}</tbody></table><Pagination page={eligiblePage} pageSize={pageSize} total={eligibleCount} onPage={setEligiblePage} onPageSize={()=>setEligiblePage(0)}/></div>}
      {selectedEligible && !eligibleLoading && (
        <div className="admin-panel" style={{marginTop:18}}>
          <div className="admin-panel-heading"><div><p className="admin-kicker">Selected item</p><h3>{selectedEligible.product_name}</h3></div><strong>{formatMoney(selectedEligible.refundable_amount)} refundable</strong></div>
          <div className="admin-form-grid">
            <div><small>Order</small><p>{selectedEligible.order_number} ({selectedEligible.suborder_number ?? 'main order'})</p></div>
            <div><small>Customer</small><p>{selectedEligible.customer_name ?? '—'} {selectedEligible.customer_phone ?? ''}</p></div>
            <div><small>Vendor / owner</small><p>{selectedEligible.seller_name ?? 'Platform'} · {statusLabel(selectedEligible.owner_type ?? 'platform')}</p></div>
            <div><small>Item value</small><p>{formatMoney(selectedEligible.customer_line_total)} line · {formatMoney(selectedEligible.recorded_refund_amount)} already refunded</p></div>
          </div>
          {selectedEligible.cases.length > 0 && <ul>{selectedEligible.cases.map(entry => <li key={entry.id}><strong>{statusLabel(entry.case_kind)}</strong> · {statusLabel(entry.status)} · {entry.reason ?? 'No reason recorded'}</li>)}</ul>}
        </div>
      )}
    </section>
    )}

    {activeTab === 'refund' && (
    <section className="admin-panel admin-finance-panel admin-finance-refund">
      <div className="admin-panel-heading admin-finance-refund-heading"><div><p className="admin-kicker">Customer returns</p><h3>Record a case refund</h3><p className="admin-copy">Create an auditable pending record for an approved or resolved case.</p></div></div>
      <div className="admin-finance-refund-layout">
        <aside className="admin-finance-refund-aside">
          <span className="admin-finance-refund-icon"><Wallet size={23} aria-hidden="true"/></span>
          <p className="admin-finance-refund-aside-kicker">Refund record</p>
          <h4>Keep every customer refund traceable.</h4>
          <p>The backend validates the case, delivery and payment state, and caps the amount at the remaining eligible item and order value.</p>
          <ul><li>Only approved or resolved cases</li><li>Partial and full refunds supported</li><li>No payment or bank transfer is initiated here</li></ul>
        </aside>
        <form className="admin-finance-refund-form" onSubmit={submitRefund}>
          <div className="admin-finance-refund-fields">
            <label className="admin-field admin-finance-field--wide"><span>Eligible marketplace case <b>*</b></span><select required value={caseId} onChange={e=>{
              const next = e.target.value
              setCaseId(next)
              const option = eligibleCaseOptions.find(entry => entry.caseRecord.id === next)
              if (option) { setSelectedEligibleId(option.item.order_item_id); setRefundAmount(String(option.item.refundable_amount)) }
            }}><option value="">Choose an eligible case</option>{eligibleCaseOptions.map(({item,caseRecord})=><option key={`${item.order_item_id}-${caseRecord.id}`} value={caseRecord.id}>{caseRecord.id.slice(0,8)} · {item.order_number} · {item.product_name} · {formatMoney(item.refundable_amount)}</option>)}</select></label>
            <label className="admin-field"><span>Refund amount (PKR) <b>*</b></span><input required type="number" min="0.01" step="0.01" value={refundAmount} onChange={e=>setRefundAmount(e.target.value)} placeholder="0.00" inputMode="decimal"/></label>
            <label className="admin-field"><span>Refund method <b>*</b></span><select value={refundMethod} onChange={e=>setRefundMethod(e.target.value)}><option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option><option value="wallet">Wallet</option><option value="card_gateway">Card gateway (manual record)</option><option value="other">Other</option></select></label>
            <label className="admin-field admin-finance-field--wide"><span>Payment reference <small>Optional</small></span><input value={refundReference} onChange={e=>setRefundReference(e.target.value)} placeholder="Receipt or transaction ID (if available)"/></label>
            <label className="admin-field admin-finance-field--wide"><span>Admin note <b>*</b></span><textarea required minLength={3} rows={3} value={refundNote} onChange={e=>setRefundNote(e.target.value)} placeholder="Add the reason and how this refund was handled"/></label>
          </div>
          {selectedCaseOption && <p className="admin-copy">Selected item: {selectedCaseOption.item.product_name} · remaining eligible {formatMoney(selectedCaseOption.item.refundable_amount)} · customer {selectedCaseOption.item.customer_name ?? '—'} · vendor {selectedCaseOption.item.seller_name ?? 'Platform'}</p>}
          <div className="admin-finance-refund-actions"><span>Creates a pending record only.</span><button className="admin-button" disabled={saving||!caseId}><Wallet size={16} aria-hidden="true"/> Create pending refund record</button></div>
        </form>
      </div>
    </section>
    )}

    {activeTab === 'balances' && (
    <section className="admin-panel admin-finance-panel admin-finance-balances" style={{marginBottom:20}}>
      <div className="admin-panel-heading"><div><p className="admin-kicker">Vendor payouts</p><h3>Settlement balances</h3><p className="admin-copy">Gross sales, commission, refund adjustments and prior settlements are calculated by the central backend from order snapshots.</p></div><button type="button" className="admin-button admin-button--outline" onClick={loadBalances}><RefreshCw size={14}/> Refresh</button></div>
      {balancesLoading ? <Loading/> : balancesError ? <ErrorState message={balancesError} retry={loadBalances}/> : balances.length===0 ? <Empty title="No eligible vendor settlements" detail="Delivered, paid vendor order items with saved historical prices will appear here."/> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Vendor</th><th>Payable items</th><th>Gross sales</th><th>Commission</th><th>Refund adjustment</th><th>Previously paid</th><th>Net payable</th><th>Action</th></tr></thead><tbody>{balances.map(row=><tr key={row.seller_id}><td><strong>{row.shop_name}</strong></td><td>{row.eligible_items}</td><td>{formatMoney(row.gross_sales)}</td><td>{formatMoney(row.commission_amount)}</td><td>{formatMoney(row.refund_adjustment)}</td><td>{formatMoney(row.paid_amount)}</td><td><strong>{formatMoney(row.net_payable)}</strong></td><td><RowActionMenu label={`More actions for ${row.shop_name}`} actions={[{ label: sellerId===row.seller_id?'Selected':'View payable items', icon: <Eye size={14}/>, disabled: sellerId===row.seller_id, onClick: () => {setSellerId(row.seller_id);setCandidatePage(0)} }]} /></td></tr>)}</tbody></table></div>}
      {selectedBalance && <div style={{marginTop:18,display:'grid',gap:12}}>
        <div className="admin-panel-heading"><div><h3>Payable items — {selectedBalance.shop_name}</h3><p className="admin-copy">Only delivered, paid vendor items that have not been settled are listed. A fully refunded item has no remaining payable amount and is excluded.</p></div><strong>{formatMoney(selectedBalance.net_payable)} net payable</strong></div>
        {candidatesLoading ? <Loading/> : candidatesError ? <ErrorState message={candidatesError} retry={loadCandidates}/> : candidates.length===0 ? <Empty title="No payable items on this page" detail="This vendor may have no remaining eligible delivered orders."/> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Select</th><th>Order</th><th>Product</th><th>Qty</th><th>Gross</th><th>Commission</th><th>Refund adjustment</th><th>Vendor payout</th></tr></thead><tbody>{candidates.map(row=><tr key={row.order_item_id}><td><input type="checkbox" checked={selectedItems.includes(row.order_item_id)} onChange={e=>setSelectedItems(current=>e.target.checked?[...current,row.order_item_id]:current.filter(id=>id!==row.order_item_id))}/></td><td>{row.order_number}</td><td>{row.product_name}</td><td>{row.quantity}</td><td>{formatMoney(row.gross_amount)}</td><td>{formatMoney(row.commission_amount)}</td><td>{formatMoney(row.refund_adjustment)}</td><td><strong>{formatMoney(row.payout_amount)}</strong></td></tr>)}</tbody></table><Pagination page={candidatePage} pageSize={pageSize} total={candidateCount} onPage={setCandidatePage} onPageSize={()=>setCandidatePage(0)}/></div>}
        <div className="admin-form-grid">
          <label className="admin-field"><span>Payout method *</span><select value={payoutMethod} onChange={e=>setPayoutMethod(e.target.value)}><option value="bank_transfer">Bank transfer</option><option value="cash">Cash</option><option value="wallet">Wallet</option><option value="other">Other</option></select></label>
          <label className="admin-field"><span>Payment reference</span><input value={payoutReference} onChange={e=>setPayoutReference(e.target.value)} placeholder="Bank transaction / receipt ID"/></label>
          <label className="admin-field admin-finance-field--wide"><span>Admin note *</span><input required value={payoutNote} onChange={e=>setPayoutNote(e.target.value)} minLength={3} placeholder="Payout details"/></label>
        </div>
        <button type="button" className="admin-button" disabled={saving||selectedItems.length===0||payoutNote.trim().length<3} onClick={()=>void payVendor()}>Record {formatMoney(selectedPayoutTotal)} payout for {selectedItems.length} items</button>
      </div>}
    </section>
    )}

    {activeTab === 'payouts' && (
    <section className="admin-panel admin-finance-panel admin-finance-ledger" style={{marginBottom:20}}>
      <div className="admin-panel-heading"><div><p className="admin-kicker">Settlement ledger</p><h3>{payoutCount} vendor payouts recorded</h3></div><button type="button" className="admin-button admin-button--outline" onClick={loadPayouts}><RefreshCw size={14}/> Refresh</button></div>
      {payoutsLoading ? <Loading/> : payoutsError ? <ErrorState message={payoutsError} retry={loadPayouts}/> : payouts.length===0 ? <Empty title="No vendor payouts recorded" detail="Every recorded settlement will appear here with its vendor, amount, payment reference and date."/> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Vendor</th><th>Amount</th><th>Method</th><th>Reference</th><th>Status</th><th>Paid at</th><th>Batch ID</th><th>Action</th></tr></thead><tbody>{payouts.map(row=><tr key={row.id}><td><strong>{row.shop_name}</strong></td><td>{formatMoney(row.amount)}</td><td>{statusLabel(row.method)}</td><td>{row.reference??'—'}</td><td><em className={statusClass(row.status)}>{statusLabel(row.status)}</em></td><td>{formatDate(row.paid_at)}</td><td className="admin-mono">{row.id}</td><td><RowActionMenu label={`Settlement details ${row.id}`} actions={[{ label:'View details', icon: <Eye size={14}/>, onClick: ()=>setSelectedBatchId(row.id) }]} /></td></tr>)}</tbody></table><Pagination page={payoutPage} pageSize={pageSize} total={payoutCount} onPage={setPayoutPage} onPageSize={()=>setPayoutPage(0)}/></div>}
      {selectedBatchId && <div className="admin-panel" style={{marginTop:18}}>
        {batchDetailLoading ? <Loading/> : batchDetailError ? <ErrorState message={batchDetailError} retry={()=>setSelectedBatchId(`${selectedBatchId}`)}/> : batchDetail && <>
          <div className="admin-panel-heading"><div><p className="admin-kicker">Settlement detail</p><h3>{batchDetail.shop_name} · {formatMoney(batchDetail.amount)}</h3></div><button type="button" className="admin-button admin-button--outline" onClick={()=>setSelectedBatchId(null)}><X size={14}/> Close</button></div>
          <div className="admin-form-grid"><div><small>Method</small><p>{statusLabel(batchDetail.method)}</p></div><div><small>Reference</small><p>{batchDetail.reference ?? '—'}</p></div><div><small>Paid at</small><p>{formatDate(batchDetail.paid_at)}</p></div><div><small>Recorded by</small><p>{batchDetail.created_by?.full_name ?? '—'}</p></div><div className="admin-finance-field--wide"><small>Admin note</small><p>{batchDetail.admin_note ?? '—'}</p></div></div>
          <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Order</th><th>Product</th><th>Qty</th><th>Gross</th><th>Commission</th><th>Payout</th></tr></thead><tbody>{(batchDetail.items ?? []).map(item=><tr key={item.id}><td>{item.order_number ?? item.order_id}</td><td>{item.product_name_snapshot}</td><td>{item.quantity}</td><td>{formatMoney(item.gross_amount)}</td><td>{formatMoney(item.commission_amount)}</td><td>{formatMoney(item.payout_amount)}</td></tr>)}</tbody></table></div>
          <h4>Audit history</h4>{auditTimeline(batchHistory)}
        </>}
      </div>}
    </section>
    )}

    {activeTab === 'items' && (
    <section className="admin-panel admin-finance-panel admin-finance-items" style={{marginBottom:20}}>
      <div className="admin-panel-heading"><div><p className="admin-kicker">Vendor line-item ledger</p><h3>{ledgerCount} settled order items</h3></div><button type="button" className="admin-button admin-button--outline" onClick={loadLedger}><RefreshCw size={14}/> Refresh</button></div>
      {ledgerLoading ? <Loading/> : ledgerError ? <ErrorState message={ledgerError} retry={loadLedger}/> : ledgerItems.length===0 ? <Empty title="No settled order items" detail="Each order item included in a vendor payout will be recorded here."/> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Vendor</th><th>Order</th><th>Product</th><th>Qty</th><th>Gross</th><th>Commission</th><th>Paid to vendor</th><th>Settlement batch</th></tr></thead><tbody>{ledgerItems.map(row=><tr key={row.id}><td>{row.shop_name}</td><td>{row.order_number}</td><td>{row.product_name_snapshot}</td><td>{row.quantity}</td><td>{formatMoney(row.gross_amount)}</td><td>{formatMoney(row.commission_amount)}</td><td><strong>{formatMoney(row.payout_amount)}</strong></td><td className="admin-mono">{row.batch_id}</td></tr>)}</tbody></table><Pagination page={ledgerPage} pageSize={pageSize} total={ledgerCount} onPage={setLedgerPage} onPageSize={()=>setLedgerPage(0)}/></div>}
    </section>
    )}

    {activeTab === 'history' && (
    <section className="admin-panel admin-finance-panel admin-finance-history">
      <div className="admin-panel-heading"><div><p className="admin-kicker">Refund history</p><h3>{refundCount} recorded refunds</h3></div><div className="admin-finance-history-tools"><select value={refundStatus} onChange={e=>{setRefundStatus(e.target.value);setRefundPage(0)}}><option value="all">All statuses</option><option value="pending">Pending</option><option value="completed">Completed</option><option value="failed">Failed</option><option value="cancelled">Cancelled</option></select><button type="button" className="admin-button admin-button--outline" onClick={loadRefunds}><RefreshCw size={14}/> Refresh</button></div></div>
      {refundsLoading ? <Loading/> : refundsError ? <ErrorState message={refundsError} retry={loadRefunds}/> : refunds.length===0 ? <Empty title="No refund records" detail="Refund records created from eligible marketplace cases will appear here."/> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Source / Case</th><th>Order / Item</th><th>Amount</th><th>Method</th><th>Status</th><th>Reference</th><th>Created</th><th>Actions</th></tr></thead><tbody>{refunds.map(row=><tr key={row.id}><td className="admin-mono">{row.case_id ?? 'Manual record'}</td><td className="admin-mono">{row.order_id}<small>{row.order_item?.product_name_snapshot ?? row.order?.order_number ?? '—'}</small></td><td>{formatMoney(row.amount)}</td><td>{statusLabel(row.method)}</td><td><em className={statusClass(row.status)}>{statusLabel(row.status)}</em></td><td>{row.reference??'—'}</td><td>{formatDate(row.created_at)}</td><td><RowActionMenu label={`More actions for refund ${row.id}`} actions={[
        { label:'View details', icon: <Eye size={14}/>, onClick: ()=>setSelectedRefundId(row.id) },
        ...(row.status==='pending' ? [
          { label:'Edit pending record', icon: <Edit2 size={14}/>, disabled: saving, onClick: ()=>openRefundEdit(row,'method') },
          { label:'Mark refunded', icon: <Check size={14}/>, disabled: saving, onClick: ()=>openRefundEdit(row,'status','completed') },
          { label:'Mark failed', icon: <X size={14}/>, danger: true, disabled: saving, onClick: ()=>openRefundEdit(row,'status','failed') },
          { label:'Cancel record', icon: <X size={14}/>, danger: true, disabled: saving, onClick: ()=>openRefundEdit(row,'status','cancelled') },
        ] : []),
      ]} /></td></tr>)}</tbody></table><Pagination page={refundPage} pageSize={pageSize} total={refundCount} onPage={setRefundPage} onPageSize={()=>setRefundPage(0)}/></div>}
      {editingRefund && <div className="admin-panel" style={{marginTop:18}}>
        <div className="admin-panel-heading"><div><p className="admin-kicker">Pending refund</p><h3>{editingRefund.mode==='method'?'Edit refund method':`Mark refund ${editingRefund.status}`}</h3></div><button type="button" className="admin-button admin-button--outline" onClick={()=>setEditingRefund(null)}><X size={14}/> Cancel</button></div>
        <div className="admin-form-grid">
          {editingRefund.mode==='method' && <label className="admin-field"><span>Method</span><select value={editMethod} onChange={e=>setEditMethod(e.target.value)}><option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option><option value="wallet">Wallet</option><option value="card_gateway">Card gateway (manual record)</option><option value="other">Other</option></select></label>}
          <label className="admin-field"><span>Reference <small>Optional</small></span><input value={editReference} onChange={e=>setEditReference(e.target.value)} placeholder="Receipt or transaction ID"/></label>
          <label className="admin-field admin-finance-field--wide"><span>Admin note <small>Optional</small></span><textarea rows={2} value={editNote} onChange={e=>setEditNote(e.target.value)} placeholder="How was this refund handled?"/></label>
        </div>
        <button type="button" className="admin-button" disabled={saving} onClick={()=>void saveRefundEdit()}>Save refund record</button>
      </div>}
      {selectedRefundId && <div className="admin-panel" style={{marginTop:18}}>
        {refundDetailLoading ? <Loading/> : refundDetailError ? <ErrorState message={refundDetailError} retry={()=>setSelectedRefundId(`${selectedRefundId}`)}/> : refundDetail && <>
          <div className="admin-panel-heading"><div><p className="admin-kicker">Refund detail</p><h3>{formatMoney(refundDetail.amount)} · {statusLabel(refundDetail.status)}</h3></div><button type="button" className="admin-button admin-button--outline" onClick={()=>setSelectedRefundId(null)}><X size={14}/> Close</button></div>
          <div className="admin-form-grid">
            <div><small>Order / item</small><p>{refundDetail.order?.order_number ?? refundDetail.order_id} · {refundDetail.order_item?.product_name_snapshot ?? refundDetail.order_item_id ?? '—'}</p></div>
            <div><small>Customer</small><p>{refundDetail.order?.customer_name ?? refundDetail.buyer?.full_name ?? '—'} {refundDetail.order?.customer_phone ?? refundDetail.buyer?.phone ?? ''}</p></div>
            <div><small>Payment state</small><p>{statusLabel(refundDetail.order?.payment_status ?? 'unknown')}</p></div>
            <div><small>Method / reference</small><p>{statusLabel(refundDetail.method)} · {refundDetail.reference ?? '—'}</p></div>
            <div><small>Recorded by</small><p>{refundDetail.created_by?.full_name ?? '—'}</p></div>
            <div><small>Completed</small><p>{refundDetail.completed_at ? formatDate(refundDetail.completed_at) : '—'}</p></div>
            <div className="admin-finance-field--wide"><small>Admin note</small><p>{refundDetail.admin_note ?? '—'}</p></div>
          </div>
          <h4>Audit history</h4>{auditTimeline(refundHistory)}
        </>}
      </div>}
    </section>
    )}
  </section>
}


function PushNotifications() {
  const { push } = useToast()
  const [customers, setCustomers] = useState<AdminCustomer[]>([])
  const [selectedUser, setSelectedUser] = useState('')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [loadingCustomers, setLoadingCustomers] = useState(true)
  const [testing, setTesting] = useState(false)
  const [sending, setSending] = useState(false)
  const [testResult, setTestResult] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [products, setProducts] = useState<AdminProduct[]>([])
  const [selectedProductId, setSelectedProductId] = useState('')
  const [recipientMode, setRecipientMode] = useState<'all' | 'selected'>('all')
  const [selectedRecipientIds, setSelectedRecipientIds] = useState<string[]>([])
  const [bulkSending, setBulkSending] = useState(false)
  const [productMessage, setProductMessage] = useState('')

  async function loadCustomers() {
    setLoadingCustomers(true); setError(null)
    try { const rows = await listAdminPushRecipients(); setCustomers(rows); if (!selectedUser && rows.length) setSelectedUser(rows[0].id) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Customer list could not be loaded.') }
    finally { setLoadingCustomers(false) }
  }
  async function loadProducts() {
    try {
      const rows = await listAdminProducts()
      setProducts(rows.filter((item) => item.publication_status === 'published' && item.moderation_status === 'approved'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Products could not be loaded.')
    }
  }
  useEffect(() => { void loadCustomers(); void loadProducts() }, [])

  async function sendTest() {
    setTesting(true); setTestResult(null)
    try {
      if (!selectedUser) throw new Error('Choose a customer to test first.')
      const result = await sendAdminPushTest(selectedUser)
      if (result.queued > 0) {
        setTestResult(`Queued for ${result.queued} registered device(s). Delivery is pending the configured push worker.`)
        push('Test notification queued; delivery is not yet confirmed.', 'success')
      } else {
        setTestResult('No registered device found for this customer. Sign in to JTBazar and enable notifications first.')
        push('No registered device found.', 'error')
      }
    } catch (cause) { const message = cause instanceof Error ? cause.message : 'Test push failed.'; setTestResult(message); push(message, 'error') }
    finally { setTesting(false) }
  }
  async function sendManual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedUser) { push('Select a customer first.', 'error'); return }
    if (!window.confirm('Save this notification to the selected customer’s in-app inbox?')) return
    setSending(true)
    try { await sendAdminManualNotification(selectedUser, title, body); push('Notification saved to the customer’s inbox.', 'success'); setTitle(''); setBody('') }
    catch (cause) { push(cause instanceof Error ? cause.message : 'Notification could not be saved.', 'error') }
    finally { setSending(false) }
  }
  async function sendProductBroadcast(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const product = products.find((item) => item.id === selectedProductId)
    if (!product) { push('Choose a published product first.', 'error'); return }
    const recipients = recipientMode === 'all' ? customers.map((item) => item.id) : selectedRecipientIds
    if (!recipients.length) { push('Select at least one customer.', 'error'); return }
    const titleText = product.name.slice(0, 120)
    const messageText = productMessage.trim() || `Discover ${product.name} at JTBazar. Tap to view the product.`
    if (!window.confirm(`Save a notification for "${product.name}" with a product link for ${recipients.length} customer(s)?`)) return
    setBulkSending(true)
    try {
      const queued = await sendAdminProductBroadcast(recipients, titleText, messageText, product.id)
      push(`Product notification saved to ${queued} customer inbox(es).`, 'success')
    } catch (cause) {
      push(cause instanceof Error ? cause.message : 'Product notification could not be saved.', 'error')
    } finally {
      setBulkSending(false)
    }
  }
  const selectedProduct = products.find((item) => item.id === selectedProductId)
  const selectedCustomer = customers.find(customer => customer.id === selectedUser)
  return <section className="admin-content push-center">
    <div className="push-hero">
      <div className="push-hero__icon"><Bell size={24} /></div>
      <div className="push-hero__copy"><span className="push-eyebrow">Communication &amp; support</span><h2>Push Notifications</h2><p>Test real device delivery, or save an in-app update for a JTBazar customer.</p></div>
      <button type="button" className="push-refresh" onClick={() => void loadCustomers()} disabled={loadingCustomers}><RefreshCw size={15} className={loadingCustomers ? 'push-spin' : ''} /> Refresh</button>
    </div>
    <div className="push-stats">
      <div className="push-stat"><span className="push-stat__icon"><Users size={17}/></span><div><small>Customers</small><strong>{loadingCustomers ? '—' : customers.length}</strong></div></div>
      <div className="push-stat"><span className="push-stat__icon push-stat__icon--firebase"><Bell size={17}/></span><div><small>Delivery check</small><strong>Device test</strong><em>Run the test below to confirm reachability</em></div></div>
    </div>
    {error && <ErrorState message={error} retry={() => void loadCustomers()} />}
    <div className="push-layout">
      <div className="push-main">
        <section className="push-card">
          <div className="push-card__heading"><div><span className="push-step">01 · RECIPIENT</span><h3>Choose customer</h3><p>Select who should receive the test or manual notification.</p></div><Users size={20}/></div>
          <label className="push-label">Customer account</label>
          <select className="push-select" value={selectedUser} onChange={event => { setSelectedUser(event.target.value); setTestResult(null) }} disabled={loadingCustomers || !customers.length}>
            <option value="">{loadingCustomers ? 'Loading customers…' : 'Select a customer'}</option>
            {customers.map(customer => <option key={customer.id} value={customer.id}>{customer.full_name || 'Unnamed customer'} · {customer.email || customer.phone || customer.id.slice(0,8)}</option>)}
          </select>
          {selectedCustomer && <div className="push-selected"><span className="push-avatar">{(selectedCustomer.full_name || 'C').trim().charAt(0).toUpperCase()}</span><div><strong>{selectedCustomer.full_name || 'Customer'}</strong><small>{selectedCustomer.email || selectedCustomer.phone || 'Contact unavailable'}</small></div><Check size={17}/></div>}
        </section>
        <section className="push-card push-test-card">
          <div className="push-card__heading"><div><span className="push-step">02 · DELIVERY CHECK</span><h3>Test notification</h3><p>Send a real test push to the selected customer's registered device.</p></div><span className="push-card-symbol"><Bell size={20}/></span></div>
          {testResult && <div className="push-result" role="status"><Info size={16}/>{testResult}</div>}
          <button type="button" className="push-primary" onClick={() => void sendTest()} disabled={testing || !selectedUser}>{testing ? <><RefreshCw size={16} className="push-spin"/> Sending test…</> : <><Send size={16}/> Send test notification</>}</button>
        </section>
      </div>
      <section className="push-card push-compose">
        <div className="push-card__heading"><div><span className="push-step">03 · MANUAL MESSAGE</span><h3>Compose notification</h3><p>Save a clear in-app message for the selected customer. This does not send a device push.</p></div><span className="push-card-symbol"><MessageSquare size={20}/></span></div>
        <form onSubmit={event => void sendManual(event)}>
          <label className="push-label" htmlFor="push-title">Notification title</label>
          <input id="push-title" className="push-input" value={title} onChange={event => setTitle(event.target.value)} maxLength={120} placeholder="e.g. Your order is on its way" required/>
          <div className="push-counter">{title.length}/120</div>
          <label className="push-label" htmlFor="push-body">Message</label>
          <textarea id="push-body" className="push-textarea" value={body} onChange={event => setBody(event.target.value)} rows={5} maxLength={500} placeholder="Write your message here…" required/>
          <div className="push-counter">{body.length}/500</div>
          <div className="push-compose__foot"><small><ShieldAlert size={14}/> Also saved in the customer's notification inbox</small><button className="push-primary" disabled={sending || !selectedUser || !title.trim() || !body.trim()}>{sending ? 'Saving…' : <><Send size={16}/> Save to inbox</>}</button></div>
        </form>
      </section>
      <section className="push-card" style={{gridColumn:'1 / -1'}}>
        <div className="push-card__heading"><div><span className="push-step">04 · PRODUCT BROADCAST</span><h3>Save new product notification</h3><p>Select a published product and save an in-app update with a direct product link for multiple customers.</p></div><span className="push-card-symbol"><Package size={20}/></span></div>
        <form onSubmit={event => void sendProductBroadcast(event)} style={{display:'grid',gap:14}}>
          <label className="push-label" htmlFor="push-product">Published product</label>
          <select id="push-product" className="push-select" value={selectedProductId} onChange={event => setSelectedProductId(event.target.value)} required>
            <option value="">Choose a product…</option>
            {products.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          {selectedProduct && <div className="push-selected" style={{alignItems:'center',gap:14}}>
            {selectedProduct.image_url ? <img src={selectedProduct.image_url} alt={selectedProduct.name} style={{width:76,height:76,objectFit:'cover',borderRadius:10}}/> : <ImageIcon size={28}/>}
            <div><strong>{selectedProduct.name}</strong><small>Image will be attached to supported push notifications.</small><small>https://www.jt-bazar.com/products/{selectedProduct.slug}</small></div>
          </div>}
          <label className="push-label" htmlFor="push-audience">Recipients</label>
          <select id="push-audience" className="push-select" value={recipientMode} onChange={event => setRecipientMode(event.target.value as 'all'|'selected')}>
            <option value="all">All customers ({customers.length})</option>
            <option value="selected">Choose multiple customers</option>
          </select>
          {recipientMode === 'selected' && <div style={{maxHeight:220,overflowY:'auto',border:'1px solid var(--admin-border, #dfe3ea)',borderRadius:10,padding:12,display:'grid',gap:8}}>
            {customers.map(customer => <label key={customer.id} style={{display:'flex',alignItems:'center',gap:9,fontSize:13}}>
              <input type="checkbox" checked={selectedRecipientIds.includes(customer.id)} onChange={event => setSelectedRecipientIds(current => event.target.checked ? [...current,customer.id] : current.filter(id => id !== customer.id))}/>
              <span>{customer.full_name || 'Unnamed customer'} · {customer.email || customer.phone || customer.id.slice(0,8)}</span>
            </label>)}
          </div>}
          <label className="push-label" htmlFor="push-product-message">Message</label>
          <textarea id="push-product-message" className="push-textarea" value={productMessage} onChange={event => setProductMessage(event.target.value)} rows={3} maxLength={500} placeholder="Discover this product at JTBazar…"/>
          <div className="push-counter">{productMessage.length}/500 · Product name is used as the notification title</div>
          <div className="push-compose__foot"><small><ShieldAlert size={14}/> Notifications are also saved in each customer's inbox.</small><button className="push-primary" disabled={bulkSending || !selectedProductId || !customers.length || (recipientMode === 'selected' && !selectedRecipientIds.length)}>{bulkSending ? <><RefreshCw size={16} className="push-spin"/> Saving…</> : <><Send size={16}/> Save to {recipientMode === 'all' ? 'all customer inboxes' : `${selectedRecipientIds.length} selected inboxes`}</>}</button></div>
        </form>
      </section>
    </div>
  </section>
}


const ADMIN_MODULE_GUIDES: Record<string, { title: string; intro: string; sections: Array<[string, string]> }> = {
  '/admin': { title: 'Overview', intro: 'Dashboard par JTBazar ki overall activity aur important alerts ka summary milta hai.', sections: [['Summary cards', 'Orders, products, customers aur sales ke numbers ko selected reporting period ke context mein dekhein.'], ['Recent activity', 'Recent orders aur alerts khol kar pending actions identify karein.'], ['Follow-up', 'Kisi issue ko resolve karne ke liye relevant module par jayein; dashboard totals ko source records se cross-check karein.']] },
  '/admin/categories': { title: 'Categories', intro: 'Yahan storefront ki product categories aur unki hierarchy manage hoti hai.', sections: [['Category banana', 'Clear category name, slug aur parent category select karein. Duplicate ya confusing categories create na karein.'], ['Images aur visibility', 'Category image aur active/visible status check karein. Customer storefront par category display verify karein.'], ['Edit aur delete', 'Delete se pehle linked products aur child categories check karein. Existing catalog links ko break na hone dein.'], ['Save ke baad', 'Website par category navigation aur product filtering verify karein.']] },
  '/admin/heroes': { title: 'Heroes', intro: 'Homepage ke hero sections aur visual campaign content ko yahan manage karein.', sections: [['Hero content', 'Title, subtitle, image aur CTA text/destination ko campaign ke mutabiq enter karein.'], ['Image quality', 'Desktop aur mobile crop/ratio check karein; text image ke important hisson ko cover na kare.'], ['Visibility aur order', 'Active status, display order aur schedule verify karein. Unrelated ya expired hero content publish na karein.'], ['Storefront check', 'Save ke baad homepage par desktop aur mobile dono layouts test karein.']] },
  '/admin/settings': { title: 'Store Settings', intro: 'Store-wide business settings ko yahan carefully manage karein.', sections: [['Current values', 'Kisi setting ko change karne se pehle current value aur uska business impact samjhein.'], ['Delivery aur commission', 'Fees, commission aur food-delivery rules ko test scenarios ke sath verify karein; order totals ko affect karne wali setting bina test na karein.'], ['Save aur audit', 'Changes save karne ke baad related order/checkout flow verify karein aur zaroori record note karein.']] },
  '/admin/audit': { title: 'Audit Log', intro: 'Admin actions aur system changes ka record yahan review karein.', sections: [['Search aur filters', 'Date, action, entity ya actor filters se relevant event dhoondein.'], ['Record details', 'Action, entity ID, actor aur timestamp ko related module ke record se match karein.'], ['Investigation', 'Unexpected change mile to related order/customer/product ko verify karein. Audit log ko evidence ke taur par preserve karein; source record ko yahan se edit nahi kiya jata.']] },
  '/admin/promotions': { title: 'Banners & Ads', intro: 'Yahan website aur app ke banners, promotional posters aur ads manage karein.', sections: [['Naya banner/ad', 'Add banner ya promotion se title, description aur image upload karein. Image clear, relevant aur required dimensions ke mutabiq honi chahiye.'], ['Display position', 'Website position aur app position sahi select karein. Sirf woh placement choose karein jahan banner waqai dikhana hai; homepage ke multiple sections mein duplicate placement se bachein.'], ['Platform aur visibility', 'Website, app ya both target platform select karein. Launch par show karna ho to option check karein aur status/publishing approval verify karein.'], ['Schedule aur priority', 'Start/end date-time aur priority set karein. Expired ya future campaign ko active na rakhein; overlapping banners ki priority check karein.'], ['Save ke baad verification', 'Save karne ke baad website aur app dono par selected positions check karein. Image crop, click destination, CTA aur visibility ko mobile/desktop par verify karein.']] },
  '/admin/product-videos': { title: 'Product Videos', intro: 'Yahan product reels/videos dekhein, naye videos attach karein aur purane videos hata sakte hain.', sections: [['Video review', 'Har video ko play karke product, seller aur content check karein. Ghalat, duplicate ya ghair-mutaliqa video attach na karein.'], ['Product aur seller check', 'Confirm karein ke video sahi product/listing se linked hai aur seller ki details durust hain.'], ['Available actions', 'Is screen par add, list aur delete actions available hain. Separate approve, reject ya hide workflow yahan nahi hai.'], ['Updates', 'Search aur filters se video dhoondein; delete ke baad list dobara check karein.']] },
  '/admin/hot-deals': { title: 'Campaign Manager', intro: 'Is module se flash sale, discounts aur product campaigns manage hoti hain.', sections: [['Campaign banana', 'Campaign type select karein, naam/title aur description likhein. Discount ya Buy X Get Y/bundle ki values sahi set karein.'], ['Products select karna', 'Search se relevant products choose karein. Campaign mein add karne se pehle stock, current price aur margin check karein.'], ['Schedule aur status', 'Start/end date-time aur campaign status set karein. Expired ya future campaign ko active na rakhein.'], ['Save ke baad', 'Storefront par campaign aur product prices verify karein. Discount calculation aur eligible products ko zaroor test karein.']] },
  '/admin/vendor-products': { title: 'Vendor Products', intro: 'Yahan sellers ke submitted products ki moderation queue manage hoti hai.', sections: [['Pending review', 'Pending tab khol kar product title, images, category, price, variants, stock aur seller details check karein.'], ['Approve ya reject', 'Sirf policy aur quality requirements poori hon to approve karein. Reject karte waqt clear reason dein taa-ke vendor correction kar sake.'], ['Approved/rejected listings', 'Tabs se pehle approve ya reject kiye gaye products dekhein. Zaroorat par details khol kar status aur listing dobara review karein.'], ['Deletion requests', 'Vendor ki deletion request ka reason aur product impact check karein. Approval ke baad permanent delete sirf jab waqai zaroori ho.']] },
  '/admin/reviews': { title: 'Customer Reviews', intro: 'Customers ke product aur seller reviews ko yahan moderate karein.', sections: [['Review parhna', 'Rating, review text, product/seller aur context check karein. Sirf negative rating hone ki wajah se review reject na karein.'], ['Filters aur search', 'Product ya seller review filter use karke relevant feedback dhoondein.'], ['Approve/reject', 'Fake, abusive, spam ya policy-violating review ko reject karein; genuine feedback ko approve karein.'], ['Follow-up', 'Repeated complaints ko product, seller ya support case ke sath cross-check karein.']] },
  '/admin/finance': { title: 'Refunds & Settlements', intro: 'Is section mein customer refunds, vendor payouts aur settlement records manage hote hain.', sections: [['Refunds', 'Refund record, order/case, customer aur amount verify karein. Refund status tabhi update karein jab action payment provider ya finance process mein confirm ho.'], ['Vendor settlements', 'Seller balance, eligible orders/items, commission aur deductions check karein.'], ['Payout batch', 'Sahi seller aur payable items select karein; duplicate ya already settled items include na karein.'], ['Ledger aur records', 'Settlement/refund history aur reference details check karein. Har manual adjustment ka reason record karein.']] },
  '/admin/orders': { title: 'Orders', intro: 'Yahan customer orders ka fulfilment, confirmation aur delivery manage hoti hai.', sections: [['Order review', 'Order items, customer/address, payment status, stock aur vendor details check karein.'], ['Confirmation', 'Ready items aur pending items alag verify karein. Delivery date/time sirf food items ke liye set karein jab relevant ho.'], ['Delivery grouping', 'Ek customer ke eligible orders ko group karne se pehle order IDs, items aur delivery fee dobara check karein. Extra delivery charge policy ke mutabiq lagayein.'], ['Status updates', 'Confirm, reject, dispatch ya delivered action se pehle details verify karein. Notes mein important decision ka record rakhein.']] },
  '/admin/manual-orders': { title: 'Manual Orders', intro: 'Customer ki taraf se manually order create ya manage karne ke liye ye section use hota hai.', sections: [['Order create karna', 'Customer select karein aur catalog product ya custom item add karein. Product name, seller, SKU aur quantity sahi hon.'], ['Price aur totals', 'Unit price, quantity, delivery fee aur final total customer se confirm karein. Custom item ko catalog product samajh kar link na karein.'], ['Save aur verification', 'Order save karne ke baad order detail khol kar customer, items, amounts aur status verify karein.'], ['Existing records', 'Search aur pagination se order dhoondein; edit ya status action se pehle order history check karein.']] },
  '/admin/inventory': { title: 'Inventory', intro: 'Yahan products aur variants ka stock level aur stock adjustments manage hote hain.', sections: [['Stock dekhna', 'Product/variant aur available quantity check karein. Low ya zero stock ko foran note karein.'], ['Stock update', 'Sahi product aur variant select karein, quantity adjustment aur reason/note enter karein. Save se pehle quantity dobara check karein.'], ['New stock entry', 'Nayi stock entry ke liye product/variant aur actual received quantity hi enter karein.'], ['History aur consistency', 'Stock update ke baad product detail aur storefront availability verify karein taa-ke out-of-stock item orderable na rahe.']] },
  '/admin/sellers': { title: 'Sellers', intro: 'Seller applications, verification aur seller account status yahan manage hota hai.', sections: [['Application review', 'Business type, legal/owner name, verified email, phone, complete address aur shop location check karein.'], ['Documents', 'CNIC front/back aur business registration document ko private document viewer se verify karein. Documents public na karein.'], ['Approve/reject', 'Verification complete ho to approve karein. Rejection/suspension ke liye clear reason record karein taa-ke seller ko correction ka pata chale.'], ['Seller safety', 'Owner/admin account ko suspend ya delete na karein. Seller ke shop, products aur application status ko alag alag verify karein.']] },
  '/admin/drivers': { title: 'Drivers', intro: 'Delivery drivers ki profiles, availability aur assigned deliveries yahan manage karein.', sections: [['Driver profile', 'Driver ka naam, contact, verification aur active status check karein.'], ['Assignments', 'Order assign karne se pehle confirm karein ke driver khud customer/order owner nahi hai aur assignment operationally sahi hai.'], ['Delivery tracking', 'Assigned, picked-up aur delivered status ko actual handover/proof ke mutabiq update karein.'], ['Issues', 'Failed delivery ya driver dispute ko notes/support case mein record karein; bina verification status close na karein.']] },
  '/admin/customers': { title: 'Customers', intro: 'Customer accounts aur account-safety actions ko yahan manage karein.', sections: [['Customer search', 'Customer ka naam, email ya available details se account dhoondein. Order/support history ko context ke liye check karein.'], ['Account details', 'Profile aur order records dekhte waqt personal information ko sirf zaroorat ke mutabiq access karein.'], ['Suspend/restore', 'Action se pehle identity aur reason verify karein. Owner/admin account ko kabhi suspend ya delete na karein.'], ['Safety', 'Customer ko delete karne ke bajaye approved suspension/restore workflow use karein; database records ko manually remove na karein.']] },
  '/admin/push-notifications': { title: 'Push Notifications', intro: 'Customers ko app push notifications bhejne ke liye ye module use karein.', sections: [['Recipient', 'Test ya live notification se pehle recipient/customer ko verify karein.'], ['Message likhna', 'Title chhota aur clear rakhein. Body mein sahi offer/order information dein; misleading claims na karein.'], ['Test', 'Pehle test notification bhej kar delivery aur formatting check karein.'], ['Send', 'Live send se pehle audience aur message dobara verify karein. Duplicate ya unnecessary notifications se bachein.']] },
  '/admin/cases': { title: 'Cases', intro: 'Returns, complaints aur marketplace disputes ko yahan resolve karein.', sections: [['Case details', 'Customer, order, product, seller, issue type aur uploaded evidence check karein.'], ['Investigation', 'Customer aur seller ki baat/evidence compare karein. Refund ya return window aur policy verify karein.'], ['Decision', 'Decision record karte waqt clear reason likhein. Refund amount aur responsibility confirm kiye baghair financial action na karein.'], ['Close case', 'Status tabhi close karein jab decision aur required follow-up complete ho.']] },
  '/admin/tickets': { title: 'Support Tickets', intro: 'Customer aur seller support conversations ko yahan handle karein.', sections: [['Ticket select', 'Open ticket choose karke sender, issue aur related order/profile context dekhein.'], ['Reply', 'Mukhtasar, respectful aur actionable jawab dein. Password, OTP ya sensitive payment details kabhi na maangein.'], ['Status', 'Open, pending ya resolved status actual progress ke mutabiq set karein.'], ['Follow-up', 'Agar doosri team/action ki zaroorat ho to notes mein next step record karein aur ticket ko waqt se pehle close na karein.']] },
}

function AdminModuleHelp({ path }: { path: string }) {
  const guide = ADMIN_MODULE_GUIDES[path]
  const [open, setOpen] = useState(false)
  useEffect(() => { setOpen(false) }, [path])
  if (!guide) return null
  return createPortal(<>
    <button type="button" className="admin-button admin-button--outline admin-module-help-trigger" onClick={() => setOpen(true)}><Info size={16} /> Madad</button>
    {open && <div className="admin-modal-backdrop admin-help-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false) }}>
      <section className="admin-modal admin-help-modal" role="dialog" aria-modal="true" aria-labelledby="admin-module-help-title">
        <div className="admin-panel-heading"><div><p className="admin-kicker">Roman Urdu guide</p><h3 id="admin-module-help-title">{guide.title} module kaise use karein?</h3></div><button type="button" className="admin-icon-button" aria-label="Guide band karein" onClick={() => setOpen(false)}><X size={18} /></button></div>
        <div className="admin-help-content"><p>{guide.intro}</p>{guide.sections.map(([heading, detail], index) => <section key={heading}><h4>{index + 1}. {heading}</h4><p>{detail}</p></section>)}<div className="admin-help-note">Har important action se pehle record aur amount verify karein. Save karne ke baad live status dobara check karein.</div></div>
        <div className="admin-form-actions"><button type="button" className="admin-button" onClick={() => setOpen(false)}>Samajh gaya</button></div>
      </section>
    </div>}
  </>, document.body)
}
