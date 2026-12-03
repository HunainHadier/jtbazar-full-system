import { API_BASE_URL, apiGet } from '../../lib/apiClient'

const apiOrigin = API_BASE_URL.replace(/\/api\/v1$/, '')
function mediaUrl(value: string | null): string | null {
  return value?.startsWith('/files/') ? `${apiOrigin}${value}` : value
}

export interface HomepageHeroItem {
  id: string
  title: string
  subtitle: string | null
  cta_text: string | null
  cta_destination: string | null
  image_url: string
  mobile_image_url: string | null
  image_alt_text: string | null
  display_order: number
}

export interface PromotionItem {
  id: string
  title: string
  description: string | null
  banner_image_url: string | null
  mobile_banner_image_url: string | null
  banner_image_urls: string[]
  cta_text: string | null
  cta_destination: string | null
  display_position: string | null
  priority: number
  coupon_code: string | null
  discount_percent: number | null
  target_platform: 'website' | 'android' | 'both'
  campaign_type: 'banner' | 'popup'
  show_on_launch: boolean
  starts_at: string | null
  ends_at: string | null
}

interface HeroApiRow {
  id: string
  title: string
  subtitle: string | null
  ctaText: string | null
  ctaDestination: string | null
  imageUrl: string
  mobileImageUrl: string | null
  imageAltText: string | null
  displayOrder: number
}

interface PromotionApiRow {
  id: string
  isPlatformWide: boolean
  couponCode: string | null
  title: string
  description: string | null
  bannerImageUrl: string | null
  mobileBannerImageUrl: string | null
  bannerImageUrls: string[]
  ctaText: string | null
  ctaDestination: string | null
  displayPosition: string | null
  priority: number
  discountPercent: number | null
  showOnLaunch: boolean
  startsAt: string | null
  endsAt: string | null
  campaignType: string
  targetPlatform: string
}

export async function fetchActiveHomepageHeroes(): Promise<HomepageHeroItem[]> {
  const response = await apiGet<{ heroes: HeroApiRow[] }>('/catalog/heroes', { auth: false })
  return response.heroes.map((hero) => ({
    id: hero.id,
    title: hero.title,
    subtitle: hero.subtitle,
    cta_text: hero.ctaText,
    cta_destination: hero.ctaDestination,
    image_url: mediaUrl(hero.imageUrl) ?? hero.imageUrl,
    mobile_image_url: mediaUrl(hero.mobileImageUrl),
    image_alt_text: hero.imageAltText,
    display_order: hero.displayOrder,
  }))
}

const promotionCache = new Map<string, { expiresAt: number; items: PromotionItem[] }>()
const promotionRequests = new Map<string, Promise<PromotionItem[]>>()

export async function fetchActivePromotions(position?: string): Promise<PromotionItem[]> {
  const key = position ?? '*'
  const cached = promotionCache.get(key)
  if (cached && cached.expiresAt > Date.now()) return cached.items
  const pending = promotionRequests.get(key)
  if (pending) return pending
  const request = (async () => {
    const params = new URLSearchParams({ platformWide: 'true' })
    if (position) params.set('position', position)
    const query = `?${params.toString()}`
    const response = await apiGet<{ promotions: PromotionApiRow[] }>(`/catalog/promotions${query}`, { auth: false })
    return response.promotions.map((promotion) => ({
      id: promotion.id,
      title: promotion.title,
      description: promotion.description,
      banner_image_url: mediaUrl(promotion.bannerImageUrl),
      mobile_banner_image_url: mediaUrl(promotion.mobileBannerImageUrl),
      banner_image_urls: promotion.bannerImageUrls.map((url) => mediaUrl(url) ?? url),
      cta_text: promotion.ctaText,
      cta_destination: promotion.ctaDestination,
      display_position: promotion.displayPosition,
      priority: promotion.priority,
      coupon_code: promotion.couponCode,
      discount_percent: promotion.discountPercent,
      target_platform: promotion.targetPlatform as PromotionItem['target_platform'],
      campaign_type: promotion.campaignType as PromotionItem['campaign_type'],
      show_on_launch: promotion.showOnLaunch,
      starts_at: promotion.startsAt,
      ends_at: promotion.endsAt,
    }))
  })()
  promotionRequests.set(key, request)
  try {
    const items = await request
    promotionCache.set(key, { items, expiresAt: Date.now() + 15000 })
    return items
  } finally { promotionRequests.delete(key) }
}

export async function fetchShopPromotions(sellerId: string): Promise<PromotionItem[]> {
  const params = new URLSearchParams({ sellerId, platformWide: 'false' })
  const response = await apiGet<{ promotions: PromotionApiRow[] }>(`/catalog/promotions?${params.toString()}`, { auth: false })
  const shopPositions = ['shop_top', 'shop_before_products', 'shop_after_products']
  const normalize = (position: string | null) => {
    const raw = String(position ?? '').trim().toLowerCase()
    if (raw === 'shop_banner' || raw === 'shop banner') return 'shop_top'
    return shopPositions.includes(raw) ? raw : null
  }
  return response.promotions
    .filter((promotion) => promotion.campaignType === 'banner' && normalize(promotion.displayPosition))
    .map((promotion) => ({
      id: promotion.id,
      title: promotion.title,
      description: promotion.description,
      banner_image_url: mediaUrl(promotion.bannerImageUrl),
      mobile_banner_image_url: mediaUrl(promotion.mobileBannerImageUrl),
      banner_image_urls: promotion.bannerImageUrls.map((url) => mediaUrl(url) ?? url),
      cta_text: promotion.ctaText,
      cta_destination: promotion.ctaDestination,
      display_position: normalize(promotion.displayPosition),
      priority: promotion.priority,
      coupon_code: promotion.couponCode,
      discount_percent: promotion.discountPercent,
      target_platform: promotion.targetPlatform as PromotionItem['target_platform'],
      campaign_type: promotion.campaignType as PromotionItem['campaign_type'],
      show_on_launch: promotion.showOnLaunch,
      starts_at: promotion.startsAt,
      ends_at: promotion.endsAt,
    }))
}
