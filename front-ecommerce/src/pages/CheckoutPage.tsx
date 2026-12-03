import { ArrowLeft, ArrowRight, AlertCircle, CheckCircle2, MapPin, Navigation, ShieldCheck } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { EmptyState, ErrorState, LoadingState } from '../components/common/States'
import { CartItem } from '../components/cart/CartItem'
import { useCart } from '../contexts/CartContext'
import { useCatalog } from '../contexts/CatalogContext'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { usePageMeta } from '../hooks/usePageMeta'
import { useStoreSettings } from '../hooks/useStoreSettings'
import { useI18n } from '../i18n/LocaleContext'
import { createAddress, listMyAddresses, updateAddress, type SavedAddress } from '../services/account/addressService'
import { placeOrder } from '../services/orders/orderService'
import type { CheckoutFormValues } from '../types/order'
import { formatPKR } from '../utils/money'
import { getCartLineUnitPrice, isCartLineAvailable } from '../utils/cart'
import type { CartLine } from '../types/cart'
import { isValidEmail, isValidPakistaniMobile, normalizePakistaniMobile } from '../utils/contactValidation'
import { toUserErrorMessage } from '../utils/errorMessage'
import { geocodePostalAddress, reverseGeocodeCoordinates } from '../services/account/reverseGeocodeService'
import { CheckoutLocationMap } from '../components/checkout/CheckoutLocationMap'
import { apiGet, ApiRequestError } from '../lib/apiClient'

interface LocationCoordinates {
  lat: number
  lng: number
  name: string
  capturedAt: string | null
}

type DeliveryQuote = {
  distance_km: number | null
  delivery_fee: number
  pricing_mode: string
  token?: string
  quote_id?: string
  issued_at?: string
  expires_at?: string
  valid_for_seconds?: number
}

const DEFAULT_MAP_CENTER = { lat: 24.8607, lng: 67.0011 }
const PAKISTAN_BOUNDS = { minLat: 23.5, maxLat: 37.5, minLng: 60.5, maxLng: 77.5 }
const MAX_LOCATION_ACCURACY_METERS = 500

function isPakistanCoordinate(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng)
    && lat >= PAKISTAN_BOUNDS.minLat && lat <= PAKISTAN_BOUNDS.maxLat
    && lng >= PAKISTAN_BOUNDS.minLng && lng <= PAKISTAN_BOUNDS.maxLng
}

function quoteExpired(quote: DeliveryQuote | null): boolean {
  if (!quote?.expires_at) return false
  const expiresAt = Date.parse(quote.expires_at)
  return Number.isFinite(expiresAt) && expiresAt <= Date.now()
}

function hasDeliveryFeeQuote(quote: DeliveryQuote | null): boolean {
  return Boolean(
    quote
    && typeof quote === 'object'
    && Number.isFinite(Number(quote.delivery_fee))
    && !quoteExpired(quote),
  )
}

function hasUsableDeliveryQuote(quote: DeliveryQuote | null): boolean {
  return Boolean(
    quote
    && quote.pricing_mode === 'distance'
    && typeof quote.distance_km === 'number'
    && Number.isFinite(quote.distance_km)
    && Number.isFinite(Number(quote.delivery_fee))
    && typeof quote.token === 'string'
    && quote.token.length > 0
    && !quoteExpired(quote),
  )
}

const CHECKOUT_IDEMPOTENCY_STORAGE_KEY = 'jtbazar-checkout-idempotency'

const checkoutErrorMessages: Record<string, string> = {
  COD_DISABLED: 'Cash on delivery is currently unavailable.',
  IDEMPOTENCY_KEY_REUSE: 'This checkout was already submitted with different details. Refresh and review your cart.',
  PRICE_CHANGED: 'Prices or quantities changed while you were checking out. Review your cart and try again.',
  INSUFFICIENT_STOCK: 'Stock changed while you were checking out. Review your cart and try again.',
  ADDRESS_NOT_OWNED: 'The selected address is no longer available. Choose another address.',
  PRODUCT_UNAVAILABLE: 'One or more products are no longer available. Review your cart and try again.',
  DELIVERY_QUOTE_REQUIRED: 'Refresh your delivery location to confirm the delivery charge.',
  DELIVERY_QUOTE_EXPIRED: 'Your delivery quote expired. Confirm your location again.',
  DELIVERY_QUOTE_INVALID: 'The delivery quote could not be verified. Confirm your location again.',
  DELIVERY_CONFIG_CHANGED: 'Delivery charges changed. Confirm your location to review the new fee.',
  DELIVERY_UNAVAILABLE: 'Delivery is not available for this location. Move the pin or enter another address.',
  COUPON_INVALID: 'This coupon code is invalid or is not available.',
  COUPON_EXPIRED: 'This coupon has expired.',
  COUPON_NOT_APPLICABLE: 'This coupon does not apply to the items in your cart.',
  COUPON_LIMIT_REACHED: 'This coupon has reached its usage limit.',
  COUPON_CUSTOMER_LIMIT_REACHED: 'You have already used this coupon the allowed number of times.',
}

function newCheckoutKey() {
  try { return crypto.randomUUID() } catch { return `${Date.now()}-${Math.random().toString(36).slice(2)}-checkout` }
}

function checkoutKeySignature(input: {
  userId: string
  customerName: string
  customerPhone: string
  customerEmail: string | null
  addressId?: string
  shippingAddress: Record<string, unknown>
  items: Array<{ product_id: string; variant_id: string | null; quantity: number; food_configuration?: CartLine['foodConfiguration'] }>
  customerNote: string | null
  deliveryLat: number | null
  deliveryLng: number | null
  deliveryLocationName: string | null
  deliveryLocationCapturedAt: string | null
  couponCode: string | null
}) {
  return JSON.stringify(input)
}

// Keep a key across retries of the same checkout payload. A changed payload
// produces a different signature and therefore a different key, so a stale
// retry can never overwrite a newer order for this customer.
function checkoutIdempotencyKey(userId: string, signature: string, fallback: string): string {
  try {
    const raw = window.localStorage.getItem(CHECKOUT_IDEMPOTENCY_STORAGE_KEY)
    if (raw) {
      const stored = JSON.parse(raw) as { userId?: unknown; signature?: unknown; key?: unknown }
      if (stored.userId === userId && stored.signature === signature && typeof stored.key === 'string' && stored.key) {
        return stored.key
      }
    }
    const key = newCheckoutKey()
    window.localStorage.setItem(CHECKOUT_IDEMPOTENCY_STORAGE_KEY, JSON.stringify({ userId, signature, key }))
    return key
  } catch {
    return fallback
  }
}

function clearCheckoutIdempotencyKey() {
  try { window.localStorage.removeItem(CHECKOUT_IDEMPOTENCY_STORAGE_KEY) } catch { /* storage is optional */ }
}

function savedCoordinates(address: SavedAddress): LocationCoordinates | null {
  if (address.latitude == null || address.longitude == null) return null
  const lat = Number(address.latitude)
  const lng = Number(address.longitude)
  if (!isPakistanCoordinate(lat, lng)) return null
  return { lat, lng, name: address.location_label || 'Saved location', capturedAt: null }
}

const MAX_ORDER_LINES = 50

const emptyForm: CheckoutFormValues = {
  fullName: '',
  phone: '',
  email: '',
  city: '',
  area: '',
  address: '',
  instructions: '',
}

export function CheckoutPage() {
  const { t } = useI18n()
  usePageMeta(t('Checkout'), t('Confirm your delivery details and place a cash-on-delivery order securely.'))
  const { lines, remove, clear } = useCart()
  const { findProductById, status, error, refresh } = useCatalog()
  const { user, profile, displayName } = useAuth()
  const { push } = useToast()
  const settings = useStoreSettings()
  const navigate = useNavigate()

  const [form, setForm] = useState<CheckoutFormValues>(emptyForm)
  const [addresses, setAddresses] = useState<SavedAddress[]>([])
  const [addressesLoading, setAddressesLoading] = useState(false)
  const [addressesError, setAddressesError] = useState<string | null>(null)
  const [selectedAddressId, setSelectedAddressId] = useState('')
  const [saveAddress, setSaveAddress] = useState(false)
  const [coords, setCoords] = useState<LocationCoordinates | null>(null)
  const [locationLabel, setLocationLabel] = useState('Home')
  const [geoLoading, setGeoLoading] = useState(false)
  const [addressLookupLoading, setAddressLookupLoading] = useState(false)
  const [geoError, setGeoError] = useState<string | null>(null)
  const [locationServiceOff, setLocationServiceOff] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [deliveryQuote, setDeliveryQuote] = useState<DeliveryQuote | null>(null)
  const [deliveryQuoteLoading, setDeliveryQuoteLoading] = useState(false)
  const [quoteVersion, setQuoteVersion] = useState(0)
  const [couponCode, setCouponCode] = useState('')
  const selectedSavedAddress = addresses.find((address) => address.id === selectedAddressId) ?? null
  const fallbackIdempotencyKey = useRef(newCheckoutKey())
  const submittingRef = useRef(false)
  const formEditedRef = useRef(false)
  const locationRequestRef = useRef(0)
  // Tracks text this page filled from the map so an improved lookup can update
  // it without overwriting anything the customer typed themselves.
  const autoAddressRef = useRef('')

  function captureLocation(showSuccess = false) {
    const requestId = ++locationRequestRef.current
    if (!navigator.geolocation) {
      setGeoError(t('Location is not available in this browser. You can enter the address manually, or enable location access for distance-based charges.'))
      return
    }
    setGeoLoading(true)
    setGeoError(null)
    setLocationServiceOff(false)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (requestId !== locationRequestRef.current) return
        const latitude = Number(position.coords.latitude.toFixed(7))
        const longitude = Number(position.coords.longitude.toFixed(7))
        const accuracy = Number(position.coords.accuracy)

        if (!isPakistanCoordinate(latitude, longitude)) {
          setGeoLoading(false)
          setCoords(null)
          setDeliveryQuote(null)
          localStorage.removeItem('jtbazar-delivery-location')
          setGeoError(t('The detected location is outside Pakistan or invalid. Turn on GPS, allow location access, and try again.'))
          return
        }
        if (Number.isFinite(accuracy) && accuracy > MAX_LOCATION_ACCURACY_METERS) {
          setGeoLoading(false)
          setCoords(null)
          setDeliveryQuote(null)
          localStorage.removeItem('jtbazar-delivery-location')
          setGeoError(t('The detected location is not accurate enough. Move near a window, turn on high-accuracy location, and try again.'))
          return
        }

        const captured: LocationCoordinates = {
          lat: latitude,
          lng: longitude,
          name: `${form.city || 'Delivery'}, Pakistan`,
          capturedAt: new Date().toISOString(),
        }
        if (showSuccess) formEditedRef.current = true
        setLocationServiceOff(false)
        setCoords(captured)
        localStorage.setItem('jtbazar-delivery-location', JSON.stringify({ lat: latitude, lng: longitude, capturedAt: captured.capturedAt }))
        window.dispatchEvent(new Event('jtbazar-location-updated'))
        void reverseGeocodeCoordinates(latitude, longitude).then((address) => {
          if (requestId !== locationRequestRef.current) return
          if (!address) {
            setGeoError(t('GPS pin confirmed, but no street address was found. Enter or correct the address manually.'))
            if (showSuccess) push(t('Delivery location pin confirmed.'), 'success')
            return
          }
          setCoords((current) => current && current.lat === latitude && current.lng === longitude
            ? { ...current, name: address.displayName || captured.name }
            : current)
          // Fill a real street from the map. Replace only empty text, text this
          // page previously auto-filled, or a value that is just the locality.
          // Customer-typed street/house details are never overwritten.
          const currentAddress = form.address.trim()
          const replaceable = !currentAddress
            || currentAddress === autoAddressRef.current
            || currentAddress === address.area
            || currentAddress === address.city
          const nextStreet = address.hasStreet && address.street
            ? address.street
            : currentAddress ? '' : address.street || address.displayName
          if (nextStreet && replaceable) autoAddressRef.current = nextStreet
          setForm((current) => ({
            ...current,
            city: current.city.trim() ? current.city : address.city || current.city,
            area: current.area.trim() ? current.area : address.area || current.area,
            address: nextStreet && replaceable ? nextStreet : current.address,
          }))
          setGeoError(null)
          if (showSuccess) push(t('Delivery location and address found.'), 'success')
        }).catch(() => {
          if (requestId !== locationRequestRef.current) return
          setGeoError(t('GPS pin confirmed, but the street address could not be resolved. Enter the address manually.'))
          if (showSuccess) push(t('Delivery location pin confirmed.'), 'success')
        }).finally(() => setGeoLoading(false))
      },
      (failure) => {
        if (requestId !== locationRequestRef.current) return
        setGeoLoading(false)
        // The Geolocation API does not reliably distinguish OS Location-off,
        // browser permission denial, and GPS timeout across devices.
        // Always show the enable-location help after a failed location request.
        setLocationServiceOff(true)
        setGeoError(failure.code === failure.PERMISSION_DENIED
          ? t('Location access was denied. Turn on Location in your device settings and allow jt-bazar.com to use Location in your browser site settings. Then retry below.')
          : failure.code === failure.POSITION_UNAVAILABLE
            ? t('Your device location or GPS is unavailable. Turn on Location services in your device settings, check browser site permission, then retry below.')
            : t('Your location could not be detected in time. Check that Location is ON in your device settings and that this site is allowed to use it in your browser, then retry below.'))
      },
      { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 },
    )
  }

  useEffect(() => {
    if (!user) return
    setForm((current) => ({
      ...current,
      fullName: current.fullName || displayName || '',
      email: current.email || user.email || '',
      phone: current.phone || profile?.phone || '',
    }))
  }, [user, displayName, profile?.phone])

  useEffect(() => {
    let active = true
    if (!user) { setAddresses([]); setSelectedAddressId(''); setAddressesError(null); return }
    setAddressesLoading(true)
    setAddressesError(null)
    void listMyAddresses().then((rows) => {
      if (!active) return
      setAddresses(rows)
      setSelectedAddressId((current) => current && rows.some((row) => row.id === current) ? current : '')
      const preferred = rows.find((row) => row.is_default) ?? rows[0]
      if (preferred) {
        if (!formEditedRef.current) {
          setSelectedAddressId(preferred.id)
          setForm((current) => ({
            ...current,
            fullName: preferred.recipient_name || current.fullName,
            phone: preferred.phone || current.phone,
            city: preferred.city || current.city,
            area: preferred.address_line_2 || '',
            address: preferred.address_line_1 || '',
            instructions: preferred.delivery_instructions || '',
          }))
          locationRequestRef.current += 1
          setGeoLoading(false)
          const savedPin = savedCoordinates(preferred)
          setCoords(savedPin)
          if (preferred.latitude != null && preferred.longitude != null && !savedPin) {
            setGeoError(t('The saved delivery pin is not valid. Confirm your location again.'))
          }
          setLocationLabel(preferred.location_label || 'Home')
        }
      }
    }).catch(() => {
      if (!active) return
      setAddresses([])
      setSelectedAddressId('')
      setAddressesError(t('Saved addresses could not be loaded. You can retry or enter the delivery address manually.'))
    }).finally(() => { if (active) setAddressesLoading(false) })
    return () => { active = false }
  }, [user?.id])

  function reloadAddresses() {
    if (!user) return
    setAddressesLoading(true)
    setAddressesError(null)
    void listMyAddresses().then((rows) => {
      setAddresses(rows)
      setSelectedAddressId((current) => current && rows.some((row) => row.id === current) ? current : '')
    }).catch(() => setAddressesError(t('Saved addresses could not be loaded. You can retry or enter the delivery address manually.')))
      .finally(() => setAddressesLoading(false))
  }

  useEffect(() => {
    let active = true
    if (!coords) { setDeliveryQuote(null); setDeliveryQuoteLoading(false); return }
    setDeliveryQuoteLoading(true)
    const query = new URLSearchParams({ lat: String(coords.lat), lng: String(coords.lng) })
    void apiGet<DeliveryQuote>(`/orders/delivery-quote?${query.toString()}`)
      .then((quote) => {
        if (!active) return
        const usable = quote
          && typeof quote === 'object'
          && Number.isFinite(Number(quote.delivery_fee))
          && typeof quote.token === 'string'
          && quote.token.length > 0
        setDeliveryQuote(usable ? quote : null)
        if (usable) setGeoError(null)
      })
      .catch((cause) => {
        if (!active) return
        setDeliveryQuote(null)
        if (cause instanceof ApiRequestError && cause.code === 'DELIVERY_UNAVAILABLE') {
          setGeoError(t(checkoutErrorMessages.DELIVERY_UNAVAILABLE))
        }
      })
      .finally(() => { if (active) setDeliveryQuoteLoading(false) })
    return () => { active = false }
  }, [coords?.lat, coords?.lng, quoteVersion])

  const subtotal = lines.reduce((sum, line) => sum + getCartLineUnitPrice(findProductById(line.productId), line) * line.quantity, 0)
  const locationReady = Boolean(coords && isPakistanCoordinate(coords.lat, coords.lng))
  const feeReady = locationReady && hasDeliveryFeeQuote(deliveryQuote)
  const quoteReady = locationReady && hasUsableDeliveryQuote(deliveryQuote)
  const deliveryFee = settings.freeDeliveryEnabled ? 0 : feeReady && deliveryQuote ? Number(deliveryQuote.delivery_fee) : null
  const total = subtotal + (deliveryFee ?? 0)
  const linesAvailable = lines.length > 0 && lines.every((line) => isCartLineAvailable(findProductById(line.productId), line))
  const tooManyLines = lines.length > MAX_ORDER_LINES
  const addressReady = Boolean(locationReady || (form.city.trim() && form.address.trim().length >= 3 && form.address.trim().toLowerCase() !== form.city.trim().toLowerCase()))

  if (status === 'loading' && lines.length > 0) return <div className="page-shell"><LoadingState label={t('Preparing checkout…')} /></div>
  if (status === 'error' && lines.length > 0) return <div className="page-shell"><ErrorState message={error || t('The catalog could not be loaded.')} /><button type="button" className="button button--outline" onClick={refresh}>{t('Try again')}</button><Link className="back-link" to="/cart">{t('Return to cart')}</Link></div>
  if (lines.length === 0) return <div className="page-shell"><EmptyState title={t('Your cart is empty')} description={t('Add items to your cart before checking out.')} actionLabel={t('Browse the catalog')} actionHref="/shop" /></div>

  if (!user) {
    return <div className="page-shell checkout-page">
      <Link to="/cart" className="back-link"><ArrowLeft size={15} /> {t('Back to cart')}</Link>
      <div className="page-heading"><span className="eyebrow">{t('Checkout')}</span><h1>{t('Sign in to')} <em>{t('place your order.')}</em></h1><p>{t('Orders are linked to a verified account so you can track delivery, open returns and receive updates. Your cart has been kept on this device.')}</p></div>
      <div className="checkout-signin-panel shine-surface">
        <ShieldCheck size={26} aria-hidden="true" />
        <h2>{t('Secure account checkout')}</h2>
        <p>{t('Sign in or create an account, then return here to confirm your delivery details.')}</p>
        <div className="checkout-signin-actions">
          <Link className="button button--dark" to={`/login?redirect=${encodeURIComponent('/checkout')}`}>{t('Sign in')} <ArrowRight size={16} /></Link>
          <Link className="button button--outline" to={`/register?redirect=${encodeURIComponent('/checkout')}`}>{t('Create an account')}</Link>
        </div>
      </div>
    </div>
  }

  function setField(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) {
    const { name, value } = event.target
    formEditedRef.current = true
    setSelectedAddressId('')
    if (name === 'city' || name === 'area' || name === 'address') {
      // Manual address entry is allowed on its own. Clearing the old pin keeps
      // the quote honest: distance charges are hidden until a pin matches.
      if (name === 'address') autoAddressRef.current = ''
      locationRequestRef.current += 1
      setGeoLoading(false)
      setCoords(null)
      setDeliveryQuote(null)
      setLocationServiceOff(false)
      setGeoError('')
    }
    setForm((current) => ({ ...current, [name]: value }))
  }

  function applyAddress(id: string) {
    locationRequestRef.current += 1
    autoAddressRef.current = ''
    setGeoLoading(false)
    const saved = addresses.find((address) => address.id === id)
    setSelectedAddressId(saved ? id : '')
    if (!saved) return
    setForm((current) => ({
      ...current,
      fullName: saved.recipient_name,
      phone: saved.phone,
      city: saved.city,
      area: saved.address_line_2 ?? '',
      address: saved.address_line_1,
      instructions: saved.delivery_instructions ?? '',
    }))
    setLocationLabel(saved.location_label || 'Home')
    const savedPin = savedCoordinates(saved)
    setCoords(savedPin)
    setDeliveryQuote(null)
    if (savedPin) {
      localStorage.setItem('jtbazar-delivery-location', JSON.stringify({ lat: savedPin.lat, lng: savedPin.lng, capturedAt: null }))
      window.dispatchEvent(new Event('jtbazar-location-updated'))
      setGeoError(null)
    } else {
      // A saved address without a valid pin is still usable; the delivery
      // charge will be confirmed when the order is placed.
      localStorage.removeItem('jtbazar-delivery-location')
      setGeoError('')
    }
  }

  async function findAddressOnMap(showValidationError = true) {
    const street = form.address.trim()
    if (!form.city.trim() || street.length < 3 || street.toLowerCase() === form.city.trim().toLowerCase()) {
      if (showValidationError) setGeoError(t('Enter a street name and city before finding the address on the map. A house number is optional.'))
      return
    }
    const requestId = ++locationRequestRef.current
    setAddressLookupLoading(true)
    setGeoError(null)
    try {
      const city = /\bkarachi\s+division\b/i.test(form.city.trim()) ? 'Karachi' : form.city.trim()
      // Area may contain the complete address too; de-duplicate components before lookup.
      const queryParts = [street, form.area.trim(), city, 'Pakistan'].filter(Boolean)
      const uniqueParts = queryParts.filter((part, index) => queryParts.findIndex((candidate) => candidate.trim().toLowerCase() === part.trim().toLowerCase()) === index)
      const query = uniqueParts.join(', ')
      const found = await geocodePostalAddress(query)
      if (requestId !== locationRequestRef.current) return
      if (!found || !isPakistanCoordinate(found.latitude, found.longitude)) {
        setCoords(null)
        setDeliveryQuote(null)
        localStorage.removeItem('jtbazar-delivery-location')
        setGeoError(t('We could not confidently find this street. Check the spelling, add the area, or use your current location. A house number is optional.'))
        return
      }
      const selected: LocationCoordinates = { lat: Number(found.latitude.toFixed(7)), lng: Number(found.longitude.toFixed(7)), name: query, capturedAt: null }
      setCoords(selected)
      setDeliveryQuote(null)
      setLocationServiceOff(false)
      localStorage.setItem('jtbazar-delivery-location', JSON.stringify({ lat: selected.lat, lng: selected.lng, capturedAt: null }))
      window.dispatchEvent(new Event('jtbazar-location-updated'))
      setGeoError(null)
      push(t('Address found. Check the map pin and correct the address if needed.'), 'success')
    } catch {
      if (requestId === locationRequestRef.current) setGeoError(t('Address lookup is temporarily unavailable. You can retry or use your current location.'))
    } finally {
      if (requestId === locationRequestRef.current) setAddressLookupLoading(false)
    }
  }

  function resolvedLocation(): LocationCoordinates | null {
    return coords
  }

  async function handleMapPinChange(point: { lat: number; lng: number }) {
    if (!isPakistanCoordinate(point.lat, point.lng)) { setGeoError(t('Please select a delivery location inside Pakistan.')); return }
    const requestId = ++locationRequestRef.current
    const selected: LocationCoordinates = { lat: Number(point.lat.toFixed(7)), lng: Number(point.lng.toFixed(7)), name: 'Customer adjusted delivery pin', capturedAt: new Date().toISOString() }
    setCoords(selected)
    setDeliveryQuote(null)
    setGeoError(null)
    localStorage.setItem('jtbazar-delivery-location', JSON.stringify({ lat: selected.lat, lng: selected.lng, capturedAt: selected.capturedAt }))
    window.dispatchEvent(new Event('jtbazar-location-updated'))
    setAddressLookupLoading(true)
    try {
      const address = await reverseGeocodeCoordinates(selected.lat, selected.lng)
      if (requestId !== locationRequestRef.current) return
      if (!address) { setGeoError(t('Pin updated. Please check the map location and enter the street name manually if needed.')); return }
      setCoords((current) => current && current.lat === selected.lat && current.lng === selected.lng ? { ...current, name: address.displayName || selected.name } : current)
      const currentAddress = form.address.trim()
      const wasAutoFilled = Boolean(currentAddress && currentAddress === autoAddressRef.current)
      const hasRealStreet = Boolean(address.hasStreet && address.street.trim())
      const nextStreet = hasRealStreet ? address.street.trim() : ''
      if (nextStreet) autoAddressRef.current = nextStreet
      else if (wasAutoFilled) autoAddressRef.current = ''
      setForm((current) => ({ ...current, city: address.city || current.city, area: address.area || current.area, address: hasRealStreet ? nextStreet : wasAutoFilled ? '' : current.address }))
      setGeoError(hasRealStreet ? null : t('Pin updated. Please verify the location and enter the street name manually if it is missing.'))
    } catch {
      if (requestId === locationRequestRef.current) setGeoError(t('Pin updated, but the street lookup failed. Please verify the location and enter the street name manually if needed.'))
    } finally {
      if (requestId === locationRequestRef.current) setAddressLookupLoading(false)
    }
  }
  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting || submittingRef.current) return
    if (!linesAvailable) { push(t('Remove unavailable items before placing your order.'), 'error'); return }
    if (tooManyLines) { push(t('Your cart has more than 50 product lines. Remove some items before placing your order.'), 'error'); return }
    if (!form.fullName.trim() || !form.phone.trim() || !form.city.trim() || !addressReady) {
      push(t('Please complete the recipient, phone, city and street address, or confirm your delivery pin.'), 'error')
      return
    }
    if (!isValidPakistaniMobile(form.phone)) { push(t('Enter exactly 03001234567 or +923001234567.'), 'error'); return }
    if (form.email.trim() && !isValidEmail(form.email.trim())) { push(t('Enter a valid email address.'), 'error'); return }
    if (!settings.codEnabled) { push(t('Cash on delivery is currently unavailable.'), 'error'); return }
    // A complete manual address is enough to order. The pin is optional and is
    // used only for distance-based delivery charges; it never blocks checkout.
    const location = resolvedLocation()
    const userId = user?.id
    if (!userId) { push(t('Sign in to place your order.'), 'error'); return }
    submittingRef.current = true
    setSubmitting(true)
    try {
      const customerName = form.fullName.trim()
      const customerPhone = normalizePakistaniMobile(form.phone)
      const customerEmail = form.email.trim() || null
      const customerNote = form.instructions.trim() || null
      const shippingAddress = {
        recipient_name: customerName,
        phone: customerPhone,
        address_line_1: form.address.trim() || (location ? location.name || 'GPS delivery location confirmed' : ''),
        address_line_2: form.area.trim() || null,
        city: form.city.trim(),
        province: selectedSavedAddress?.province ?? null,
        postal_code: selectedSavedAddress?.postal_code ?? null,
        delivery_instructions: customerNote,
        latitude: location?.lat ?? null,
        longitude: location?.lng ?? null,
      }
      const items = lines.map((line) => ({
        product_id: line.productId,
        variant_id: line.variantId ?? null,
        quantity: line.quantity,
        ...(line.foodConfiguration ? { food_configuration: line.foodConfiguration } : {}),
      }))
      const expectedLines = lines.map((line) => ({
        product_id: line.productId,
        variant_id: line.variantId ?? null,
        quantity: line.quantity,
        unit_price: getCartLineUnitPrice(findProductById(line.productId), line),
        ...(line.foodConfiguration ? { food_configuration: line.foodConfiguration } : {}),
      }))
      const deliveryLat = location?.lat ?? null
      const deliveryLng = location?.lng ?? null
      const deliveryLocationName = location?.name ?? null
      const deliveryLocationCapturedAt = location?.capturedAt ?? null
      const signature = checkoutKeySignature({
        userId,
        customerName,
        customerPhone,
        customerEmail,
        addressId: selectedSavedAddress?.id,
        shippingAddress,
        items,
        customerNote,
        deliveryLat,
        deliveryLng,
        deliveryLocationName,
        deliveryLocationCapturedAt,
        couponCode: couponCode.trim() || null,
      })
      const idempotencyKey = checkoutIdempotencyKey(userId, signature, fallbackIdempotencyKey.current)

      const placed = await placeOrder({
        customerName,
        customerPhone,
        customerEmail,
        shippingAddress,
        addressId: selectedSavedAddress?.id,
        items,
        expectedLines,
        idempotencyKey,
        customerNote,
        deliveryLat,
        deliveryLng,
        deliveryLocationName,
        deliveryLocationCapturedAt,
        deliveryQuoteToken: deliveryQuote?.token ?? null,
        couponCode: couponCode.trim() || null,
      })

      if (saveAddress) {
        try {
          const addressInput = {
            recipient_name: form.fullName.trim(),
            phone: form.phone.trim(),
            address_line_1: form.address.trim(),
            address_line_2: form.area.trim() || null,
            city: form.city.trim(),
            province: selectedSavedAddress?.province ?? null,
            postal_code: selectedSavedAddress?.postal_code ?? null,
            delivery_instructions: form.instructions.trim() || null,
            location_label: locationLabel.trim() || 'Home',
            latitude: location?.lat ?? null,
            longitude: location?.lng ?? null,
            is_default: selectedSavedAddress?.is_default ?? addresses.length === 0,
          }
          if (selectedSavedAddress) await updateAddress(selectedSavedAddress.id, addressInput)
          else await createAddress(addressInput)
        } catch {
          push(t('The order was placed, but the address could not be saved.'), 'error')
        }
      }

      const cartCleared = await clear()
      if (cartCleared) clearCheckoutIdempotencyKey()
      else push(t('The order was placed, but your cart could not be cleared. Review it before checking out again.'), 'error')
      refresh()
      const serverTotal = placed.breakdown?.total ?? placed.total
      push(`${t('Order')} ${placed.orderNumber} ${t('placed successfully.')} ${t('Total')} ${formatPKR(serverTotal)}`, 'success')
      navigate(`/order-confirmation/${encodeURIComponent(placed.orderNumber)}`, { replace: true })
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : ''
      const code = cause instanceof ApiRequestError ? cause.code : ''
      const codeMessage = checkoutErrorMessages[code]
      const quoteCodes = new Set([
        'DELIVERY_QUOTE_REQUIRED',
        'DELIVERY_QUOTE_EXPIRED',
        'DELIVERY_QUOTE_INVALID',
        'DELIVERY_CONFIG_CHANGED',
        'DELIVERY_UNAVAILABLE',
      ])
      if (quoteCodes.has(code)) {
        setDeliveryQuote(null)
        setQuoteVersion((current) => current + 1)
        push(t(codeMessage ?? 'Confirm your delivery location and try again.'), 'error')
      } else if (code === 'PRICE_CHANGED' || code === 'INSUFFICIENT_STOCK' || /stock|availability/i.test(message)) {
        refresh()
        push(t(codeMessage ?? 'Stock changed while you were checking out. Review your cart and try again.'), 'error')
      } else if (codeMessage) {
        push(t(codeMessage), 'error')
      } else {
        push(t(toUserErrorMessage(cause, 'The order could not be placed. Please try again.')), 'error')
      }
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  return <div className="page-shell checkout-page">
    <Link to="/cart" className="back-link"><ArrowLeft size={15} /> {t('Back to cart')}</Link>
    <div className="checkout-heading"><span className="eyebrow">{t('Checkout')}</span><h1>{t('Delivery details')}</h1></div>

    <div className="checkout-layout">
      <form className="checkout-form" onSubmit={submitOrder} noValidate>
        {addressesError && <p className="field-error" role="alert"><AlertCircle size={15} /> {addressesError} <button type="button" className="text-button" onClick={reloadAddresses} disabled={addressesLoading}>{t(addressesLoading ? 'Loading…' : 'Retry')}</button></p>}
        {user && addressesLoading && addresses.length === 0 && <p className="form-help" role="status">{t('Loading saved addresses…')}</p>}
        {addresses.length > 0 && <div className="checkout-saved-address form-field">
          <label htmlFor="saved-address">{t('Use a saved address')}</label>
          <select id="saved-address" value={selectedAddressId} onChange={(event) => applyAddress(event.target.value)}>
            <option value="">{t('Choose saved address')}</option>
            {addresses.map((address) => <option key={address.id} value={address.id}>{address.location_label || address.recipient_name} · {[address.address_line_1, address.address_line_2, address.city].filter(Boolean).join(', ')}{address.is_default ? ` · ${t('Default')}` : ''}</option>)}
          </select>
        </div>}

        <section className="form-section">
          <h2>{t('Contact details')}</h2>
          <div className="form-grid">
            <div className="form-field"><label htmlFor="fullName">{t('Full name')} <span>*</span></label><input id="fullName" name="fullName" value={form.fullName} onChange={setField} autoComplete="name" required /></div>
            <div className="form-field"><label htmlFor="phone">{t('Mobile number')} <span>*</span></label><input id="phone" name="phone" type="tel" placeholder="03001234567 or +923001234567" maxLength={13} pattern="(03[0-9]{9}|\+923[0-9]{9})" value={form.phone} onChange={setField} autoComplete="tel" required /></div>
            <div className="form-field"><label htmlFor="email">{t('Email address')}</label><input id="email" name="email" type="email" value={form.email} onChange={setField} autoComplete="email" /></div>
          </div>
        </section>

        <section className="form-section">
          <h2>{t('Delivery address')}</h2>
          <div className="form-grid">
            <div className="form-field"><label htmlFor="city">{t('City')} <span>*</span></label><input id="city" name="city" value={form.city} onChange={setField} autoComplete="address-level2" required /></div>
            <div className="form-field"><label htmlFor="area">{t('Area / locality')}</label><input id="area" name="area" placeholder="e.g. Gulberg III" value={form.area} onChange={setField} autoComplete="address-level3" /></div>
            <div className="form-field form-field--wide"><label htmlFor="address">{t('Full street address')} <span>{locationReady ? t('optional') : '*'}</span></label><textarea id="address" name="address" rows={3} minLength={locationReady ? undefined : 3} placeholder={t('Street name, block, area or nearby landmark…')} value={form.address} onChange={setField} onBlur={() => void findAddressOnMap(false)} autoComplete="street-address" required={!locationReady} />
              <small>{t('Enter the street or road name. A house or flat number is not required. You can also confirm the GPS pin below.')}</small>
              <button type="button" className="button button--outline" style={{marginTop:8}} onClick={() => void findAddressOnMap()} disabled={addressLookupLoading || geoLoading}>{t(addressLookupLoading ? 'Finding address…' : 'Find this address on map')} <MapPin size={15} /></button></div>
            <div className="form-field form-field--wide"><label htmlFor="instructions">{t('Delivery instructions')} <span>{t('optional')}</span></label><textarea id="instructions" name="instructions" rows={2} placeholder={t('Gate code, landmark, calling preferences…')} value={form.instructions} onChange={setField} /></div>
          </div>

          <div className="location-pin-box shine-surface">
            <div className="location-pin-header">
              <div><h3><MapPin size={18} /> {t('Delivery location')} <span>{t('Optional — helps estimate delivery fee')}</span></h3></div>
              <button type="button" className="button button--outline" onClick={() => { formEditedRef.current = true; captureLocation(true) }} disabled={geoLoading}><Navigation size={16} className={geoLoading ? 'spin' : ''} />{t(geoLoading ? 'Finding location…' : coords ? 'Update my location' : 'Use my current location')}</button>
            </div>
            <div className="form-field" style={{marginTop:12}}><label htmlFor="location-label">{t('Save location as')}</label><input id="location-label" value={locationLabel} onChange={(event) => setLocationLabel(event.target.value)} maxLength={60} placeholder={t('Home, Office…')} /></div>
            {geoError && <p className={coords ? 'location-pin-note' : 'field-error'}><AlertCircle size={15} /> {geoError}</p>}
            {locationServiceOff && !coords && <div role="alert" className="location-service-warning" style={{marginTop:12,padding:16,border:'1px solid #f0c36d',borderRadius:12,background:'#fff8e8',color:'#713f12'}}>
              <div style={{display:'flex',alignItems:'center',gap:8,fontWeight:700,marginBottom:6}}><AlertCircle size={18} /> {t('Turn on your device location')}</div>
              <p style={{margin:'0 0 10px',fontSize:13,lineHeight:1.6}}>{t('Your device or browser could not access GPS. Turn on Location services in your phone or computer settings, make sure this browser is allowed to use location, then come back and retry.')}</p>
              <button type="button" className="button button--outline" onClick={() => captureLocation(true)} disabled={geoLoading}><Navigation size={15} /> {t(geoLoading ? 'Checking location…' : 'I turned it on — Retry')}</button>
            </div>}
            {coords
              ? <div className="coords-confirmed-badge"><CheckCircle2 size={18} /><div><strong>{t('Delivery pin confirmed')}</strong><span>{t('Coordinates saved securely for delivery')}</span><button type="button" className="text-button" onClick={() => { setCoords(null); setDeliveryQuote(null); localStorage.removeItem('jtbazar-delivery-location') }}>{t('Change pin')}</button></div></div>
              : !geoError ? <p className="location-pin-note">{t(geoLoading ? 'Finding your location…' : 'Tap Use my current location. Your browser will ask for location permission if it has not been granted yet. If device Location is switched off, turn it on in system settings and retry.')}</p> : null}
            <CheckoutLocationMap
              position={coords ? { lat: coords.lat, lng: coords.lng } : DEFAULT_MAP_CENTER}
              onPositionChange={handleMapPinChange}
              showWarning={Boolean(coords)}
            />
          </div>
        </section>

        <label className="checkout-save-address"><input type="checkbox" checked={saveAddress} onChange={(event) => setSaveAddress(event.target.checked)} /> {t('Save this delivery location to my account')}</label>

        {!settings.codEnabled && <p className="field-error"><AlertCircle size={15} /> {t('Cash on delivery is currently unavailable. Please contact support before ordering.')}</p>}
        {tooManyLines && <p className="field-error" role="alert"><AlertCircle size={15} /> {t('Your cart has more than 50 product lines. Remove some items before placing your order.')}</p>}

        <div className="form-field">
          <label htmlFor="coupon-code">{t('Coupon code')}</label>
          <input id="coupon-code" value={couponCode} onChange={(event) => setCouponCode(event.target.value.toUpperCase())} maxLength={80} placeholder="JTB..." />
        </div>

        <button className="button button--dark button--full checkout-submit" type="submit" disabled={submitting || !linesAvailable || !settings.codEnabled || tooManyLines}>
          {t(submitting ? 'Placing order…' : 'Place order · Cash on delivery')} <ArrowRight size={16} />
        </button>
      </form>

      <aside className="checkout-sidebar">
        <div className="checkout-order-card">
          <h2>{t('Your order')}</h2>
          <div className="checkout-mini-items">{lines.map((line) => <CartItem key={`${line.productId}-${line.variantId ?? 'default'}`} line={line} compact onRemove={() => remove(line.productId, line.variantId)} />)}</div>
          <div className="order-summary">
            <div className="order-summary__row"><span>{t('Item subtotal')}</span><strong>{formatPKR(subtotal)}</strong></div>
            <div className="order-summary__row">
              <span>{t('Delivery fee')}{quoteReady && deliveryQuote?.distance_km != null ? ` (${Number(deliveryQuote.distance_km).toFixed(1)} km)` : ''}</span>
              <strong>
                {!locationReady
                  ? addressReady
                    ? settings.freeDeliveryEnabled ? t('Free') : t('Confirmed on order')
                    : t('Confirm location')
                  : deliveryQuoteLoading
                    ? t('Calculating…')
                    : settings.freeDeliveryEnabled
                      ? t('Free')
                      : feeReady
                        ? formatPKR(deliveryFee ?? 0)
                        : t('Confirmed on order')}
              </strong>
            </div>
            {!locationReady && !addressReady && <p style={{margin:'4px 0 8px',fontSize:12,color:'#64748b'}}>{t('Confirm your delivery pin to see the distance-based delivery charge.')}</p>}
            {quoteReady && <p style={{margin:'4px 0 8px',fontSize:12,color:'#64748b'}}>{t('Estimated distance-based delivery charge. Final fee is verified when your order is placed.')}</p>}
            {(!locationReady && addressReady) || (locationReady && !feeReady && !deliveryQuoteLoading) ? <p style={{margin:'4px 0 8px',fontSize:12,color:'#64748b'}}>{t('Delivery charge is confirmed when your order is placed.')}</p> : null}
            <div className="order-summary__total"><span>{t('Total')}</span><strong>{formatPKR(total)}</strong></div>
            <p style={{margin:"10px 0 0",fontSize:12,lineHeight:1.5,color:"#64748b"}}>{t("Eligible Flash Sale, BOGO and Bundle savings are verified securely when you place your order. Only the single best offer per product is applied; discounts are never stacked. Your final payable amount is confirmed after campaign savings.")}</p>
          </div>
        </div>
      </aside>
    </div>
  </div>
}
