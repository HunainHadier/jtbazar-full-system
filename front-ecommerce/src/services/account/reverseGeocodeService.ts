export interface ResolvedPostalAddress {
  displayName: string
  street: string
  area: string
  city: string
  province: string
  postalCode: string
  /** True only when a real road/street was returned, not a locality guess. */
  hasStreet: boolean
}

export interface ResolvedCoordinates {
  latitude: number
  longitude: number
}

type ReverseGeocodeResponse = {
  display_name?: string
  name?: string
  address?: Record<string, string | undefined>
}

type ForwardGeocodeResponse = Array<{
  lat?: string
  lon?: string
}>

const DEFAULT_REVERSE_ENDPOINT = 'https://nominatim.openstreetmap.org/reverse'
const DEFAULT_SEARCH_ENDPOINT = 'https://nominatim.openstreetmap.org/search'
const lookupCache = new Map<string, Promise<ResolvedPostalAddress | null>>()
const searchCache = new Map<string, Promise<ResolvedCoordinates | null>>()
let nextRequestAt = 0

export function reverseGeocodeCoordinates(latitude: number, longitude: number): Promise<ResolvedPostalAddress | null> {
  const endpoint = import.meta.env.VITE_GEOCODER_REVERSE_ENDPOINT?.trim() || DEFAULT_REVERSE_ENDPOINT
  const cacheKey = `${endpoint}:${latitude.toFixed(5)}:${longitude.toFixed(5)}`
  const cached = lookupCache.get(cacheKey)
  if (cached) return cached

  const request = resolveAddress(endpoint, latitude, longitude)
  lookupCache.set(cacheKey, request)
  void request.catch(() => lookupCache.delete(cacheKey))
  return request
}

/**
 * Resolve a free-form shop/pickup address to coordinates for the existing
 * seller verification map fields. The simplified application form does not ask
 * the seller for a map pin, so this runs automatically on submit.
 */
export function geocodePostalAddress(query: string): Promise<ResolvedCoordinates | null> {
  const normalizedQuery = query.trim().replace(/\s+/g, ' ')
  if (normalizedQuery.length < 5) return Promise.resolve(null)
  const endpoint = import.meta.env.VITE_GEOCODER_SEARCH_ENDPOINT?.trim() || DEFAULT_SEARCH_ENDPOINT
  const cacheKey = `${endpoint}:${normalizedQuery.toLowerCase()}`
  const cached = searchCache.get(cacheKey)
  if (cached) return cached

  const request = searchAddress(endpoint, normalizedQuery)
  searchCache.set(cacheKey, request)
  void request.catch(() => searchCache.delete(cacheKey))
  return request
}

async function waitForGeocoderSlot() {
  const now = Date.now()
  const delay = Math.max(0, nextRequestAt - now)
  nextRequestAt = Math.max(now, nextRequestAt) + 1100
  if (delay) await new Promise((resolve) => window.setTimeout(resolve, delay))
}

function geocoderHeaders(): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json', 'Accept-Language': 'en' }
  const apiKey = import.meta.env.VITE_GEOCODER_API_KEY?.trim()
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`
  return headers
}

async function resolveAddress(endpoint: string, latitude: number, longitude: number): Promise<ResolvedPostalAddress | null> {
  await waitForGeocoderSlot()

  const url = new URL(endpoint)
  url.searchParams.set('lat', String(latitude))
  url.searchParams.set('lon', String(longitude))
  url.searchParams.set('format', 'jsonv2')
  url.searchParams.set('addressdetails', '1')
  // Street-level detail. Without this Nominatim often returns only the locality.
  url.searchParams.set('zoom', '18')

  const response = await fetch(url, { headers: geocoderHeaders(), referrerPolicy: 'strict-origin-when-cross-origin', signal: AbortSignal.timeout(8000) })
  if (!response.ok) throw new Error('Address lookup is temporarily unavailable.')
  const result = await response.json() as ReverseGeocodeResponse
  const address = result.address ?? {}
  const area = address.neighbourhood || address.suburb || address.city_district || address.quarter || address.hamlet || address.block || address.sector || ''
  const city = address.city || address.town || address.village || address.municipality || address.county || address.state_district || ''
  const road = address.road || address.pedestrian || address.residential || address.service || address.footway || address.path || ''
  const houseNumber = address.house_number || ''
  const building = address.house_name || address.building || ''
  const roadStreet = [houseNumber, road].filter(Boolean).join(' ')
  const hasStreet = Boolean(road)
  const namedStreet = roadStreet || (building && building !== area && building !== city ? building : '')
  const street = namedStreet
    || (result.name && result.name !== area && result.name !== city ? result.name : '')
    || (!hasStreet ? result.display_name?.split(',').slice(0, 2).join(',').trim() || '' : '')
  if (!street && !area && !city && !result.display_name) return null
  return {
    displayName: result.display_name || [street, area, city].filter(Boolean).join(', '),
    street,
    area,
    city,
    province: address.state || address.region || '',
    postalCode: address.postcode || '',
    hasStreet,
  }
}

async function searchAddress(endpoint: string, query: string): Promise<ResolvedCoordinates | null> {
  await waitForGeocoderSlot()

  const url = new URL(endpoint)
  url.searchParams.set('q', query)
  url.searchParams.set('format', 'jsonv2')
  url.searchParams.set('limit', '1')
  url.searchParams.set('countrycodes', 'pk')

  const response = await fetch(url, { headers: geocoderHeaders(), referrerPolicy: 'strict-origin-when-cross-origin', signal: AbortSignal.timeout(8000) })
  if (!response.ok) throw new Error('Address lookup is temporarily unavailable.')
  const results = await response.json() as ForwardGeocodeResponse
  const first = Array.isArray(results) ? results[0] : undefined
  const latitude = Number(first?.lat)
  const longitude = Number(first?.lon)
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null
  return { latitude, longitude }
}
