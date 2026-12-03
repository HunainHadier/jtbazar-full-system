import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Store, MapPin, CheckCircle2, ShieldAlert, PackageSearch, ArrowRight } from 'lucide-react'
import { ReviewComposer } from '../components/reviews/ReviewComposer'
import { useCatalog } from '../contexts/CatalogContext'
import { useInfiniteProducts } from '../hooks/useInfiniteProducts'
import { usePageMeta } from '../hooks/usePageMeta'
import { useI18n } from '../i18n/LocaleContext'
import { LoadingState, ErrorState } from '../components/common/States'
import { ProductGrid } from '../components/products/ProductGrid'
import { apiGet } from '../lib/apiClient'
import { fetchShopPromotions, type PromotionItem } from '../services/marketplace/promotionsService'

const SHOP_PROMOTION_POSITIONS = ['shop_top', 'shop_before_products', 'shop_after_products'] as const
type ShopPromotionPosition = (typeof SHOP_PROMOTION_POSITIONS)[number]

function normalizedShopPromotionPosition(value: string | null | undefined): ShopPromotionPosition | null {
  const raw = String(value ?? '').trim().toLowerCase()
  if (raw === 'shop_banner' || raw === 'shop banner') return 'shop_top'
  return SHOP_PROMOTION_POSITIONS.find((position) => position === raw) ?? null
}

type ShopPromotion = PromotionItem

export function PublicShopPage() {
  const { t } = useI18n()
  const { slug = '' } = useParams()
  const { status, error, findShopBySlug, categories } = useCatalog()
  const [selectedCategoryId, setSelectedCategoryId] = useState('')
  const [descriptionExpanded, setDescriptionExpanded] = useState(false)
  const [shopCategoryIds, setShopCategoryIds] = useState<string[]>([])
  const [shopPromotions, setShopPromotions] = useState<ShopPromotion[]>([])
  const shop = findShopBySlug(slug)
  const shopCatalog = useInfiniteProducts({ sellerId: shop?.id, categoryId: selectedCategoryId || undefined, enabled: Boolean(shop?.id), pageSize: 12, sort: 'newest' })

  useEffect(() => {
    if (!shop?.id) { setShopCategoryIds([]); return }
    let active = true
    setSelectedCategoryId('')
    void apiGet<{ categoryIds: string[] }>(`/catalog/shops/${encodeURIComponent(shop.id)}/categories`, { auth: false })
      .then((response) => {
        if (active) setShopCategoryIds([...new Set(response.categoryIds.filter(Boolean))])
      })
      .catch(() => { if (active) setShopCategoryIds([]) })
    return () => { active = false }
  }, [shop?.id])


  useEffect(() => {
    if (!shop?.id) { setShopPromotions([]); return }
    let active = true
    void fetchShopPromotions(shop.id)
      .then((items) => {
        if (!active) return
        const now = Date.now()
        setShopPromotions(items.filter((item) => {
          const start = item.starts_at
          const end = item.ends_at
          return (!start || new Date(start).getTime() <= now) && (!end || new Date(end).getTime() >= now)
        }))
      })
      .catch(() => { if (active) setShopPromotions([]) })
    return () => { active = false }
  }, [shop?.id])

  const renderShopPromotions = (position: 'shop_top' | 'shop_before_products' | 'shop_after_products') => {
    const items = shopPromotions.filter((promotion) => normalizedShopPromotionPosition(promotion.display_position) === position)
    if (!items.length) return null
    return (
      <section className="shop-promotion-list home-promotion-placement" aria-label={t('Shop promotions')}>
        {items.filter((promotion) => Boolean(promotion.banner_image_url || promotion.banner_image_urls?.length)).map((promotion) => {
          const destination = promotion.cta_destination?.startsWith('/') || promotion.cta_destination?.startsWith('https://')
            ? promotion.cta_destination
            : '/shop'
          const imageUrls = [...new Set([...(promotion.banner_image_urls ?? []), promotion.banner_image_url].filter((url): url is string => Boolean(url)))].slice(0, 2)
          const bannerContent = (
            <>
              <span className="home-admin-banner__slides" aria-live="off">
                {imageUrls.map((url, index) => <img key={url} className={`home-admin-banner__image ${imageUrls.length > 1 ? 'home-admin-banner__image--sliding' : ''}`} style={imageUrls.length > 1 ? { animationDelay: index === 1 ? '-4s' : '0s' } : undefined} src={url} alt={promotion.title} loading="lazy" />)}
              </span>
              {promotion.cta_text && <span className="home-admin-banner__cta">{promotion.cta_text}<ArrowRight size={16} aria-hidden="true" /></span>}
              {imageUrls.length > 1 && <span className="home-admin-banner__dots" aria-hidden="true"><i /><i /></span>}
            </>
          )
          return destination.startsWith('https://')
            ? <a key={promotion.id} className="home-admin-banner" href={destination} target="_blank" rel="noreferrer" aria-label={promotion.cta_text || promotion.title}>{bannerContent}</a>
            : <Link key={promotion.id} className="home-admin-banner" to={destination} aria-label={promotion.cta_text || promotion.title}>{bannerContent}</Link>
        })}
        <style>{`
          .public-shop-page .home-promotion-placement { box-sizing: border-box; width: min(1280px, calc(100% - 48px)); display: grid; gap: 12px; margin: 18px auto; padding: 0; }
          .public-shop-page .home-admin-banner { position: relative; display: block; width: 100%; overflow: hidden; border-radius: 15px; background: #edf2f7; box-shadow: 0 7px 22px rgba(11,27,58,.09); line-height: 0; text-decoration: none; }
          .public-shop-page .home-admin-banner__slides { position: relative; display: block; width: 100%; height: auto; min-height: 0; max-height: none; aspect-ratio: auto; overflow: hidden; }\n          .public-shop-page .home-admin-banner__image { display: block; width: 100%; height: auto; min-height: 0; max-height: none; aspect-ratio: auto; object-fit: unset; object-position: center; }\n          .public-shop-page .home-admin-banner__image--sliding { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; object-fit: cover; animation: shop-banner-crossfade 8s ease-in-out infinite; }\n          .public-shop-page .home-admin-banner__image--sliding:first-child { position: relative; inset: auto; height: auto; object-fit: unset; }\n          .public-shop-page .home-admin-banner__dots { position: absolute; left: 50%; bottom: 14px; display: flex; gap: 6px; transform: translateX(-50%); }\n          .public-shop-page .home-admin-banner__dots i { width: 7px; height: 7px; border-radius: 50%; background: rgba(255,255,255,.65); box-shadow: 0 1px 4px rgba(0,0,0,.25); }\n          .public-shop-page .home-admin-banner__dots i:first-child { animation: shop-banner-dot-one 8s infinite; }\n          .public-shop-page .home-admin-banner__dots i:last-child { animation: shop-banner-dot-two 8s infinite; }
          .public-shop-page .home-admin-banner__cta { position: absolute; right: 16px; bottom: 14px; display: inline-flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 999px; color: #fff; background: #f97316; font-size: 13px; font-weight: 750; line-height: 1.2; box-shadow: 0 4px 14px rgba(0,0,0,.16); }
          @keyframes shop-banner-crossfade { 0%, 45% { opacity: 1; } 50%, 95% { opacity: 0; } 100% { opacity: 1; } }\n          @keyframes shop-banner-dot-one { 0%, 45% { opacity: 1; } 50%, 95% { opacity: .4; } }\n          @keyframes shop-banner-dot-two { 0%, 45% { opacity: .4; } 50%, 95% { opacity: 1; } }
          @media (max-width: 700px) { .public-shop-page .home-promotion-placement { width: calc(100% - 28px); margin: 12px auto; gap: 8px; } .public-shop-page .home-admin-banner { border-radius: 10px; } .public-shop-page .home-admin-banner__dots { bottom: 8px; } .public-shop-page .home-admin-banner__cta { right: 10px; bottom: 9px; padding: 7px 11px; font-size: 11px; } }
        `}</style>
      </section>
    )
  }

  const shopCategories = categories.filter((category) => category.isActive !== false && shopCategoryIds.includes(category.id))
  const shopProducts = shopCatalog.products

  usePageMeta(shop ? shop.shopName : t('Vendor Shop'), shop ? `Shop ${shop.shopName} on JTBazar.` : t('Vendor shop details.'), { noIndex: status === 'ready' && (!shop || shop.productCount === 0) })

  if (status === 'loading' || (Boolean(shop) && shopCatalog.loading)) return <div className="page-shell"><LoadingState label={t('Loading shop profile…')} /></div>
  if (status === 'error') return <div className="page-shell"><ErrorState message={error || t('The shop directory could not be loaded.')} /><Link to="/shop" className="back-link">{t('Return to Marketplace')}</Link></div>
  if (status === 'unconfigured') return <div className="page-shell"><ErrorState message={t('The shop directory is temporarily unavailable.')} /></div>

  if (!shop) {
    return (
      <div className="page-shell">
        <div className="empty-state">
          <ShieldAlert size={32} />
          <h2>{t('Shop Unavailable')}</h2>
          <p>{t('This seller shop is either currently under review, suspended, or does not exist.')}</p>
          <Link to="/shop" className="button button--dark">{t('Return to Marketplace')}</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="page-shell public-shop-page">
      <nav className="shop-breadcrumb" aria-label={t('Breadcrumb')}><Link to="/shop">{t('Marketplace')}</Link><span aria-hidden="true">/</span><span>{shop.shopName}</span></nav>
      <header className="shop-header-card shine-surface">
        {shop.coverImageUrl && <img src={shop.coverImageUrl} alt={`${shop.shopName} cover`} className="mb-4 h-36 w-full rounded-xl object-cover sm:h-52" loading="lazy" />}
        <div className="shop-header-main">
          <span className="shop-avatar">{shop.shopImageUrl ? <img src={shop.shopImageUrl} alt={`${shop.shopName} shop`} /> : <Store size={32} />}</span>
          <div className="shop-header-copy">
            <span className="shop-kicker">{t('Independent seller')}</span>
            <div className="shop-title-row">
              <h1>{shop.shopName}</h1>
              <span className="vendor-status__badge vendor-status__badge--approved"><CheckCircle2 size={14} /> {t('Verified Seller')}</span>
            </div>
            <div className={`shop-description-wrap${descriptionExpanded ? ' is-expanded' : ''}`}>
              <p className="shop-description">{shop.description || t('This seller has not added a shop description yet.')}</p>
              {(shop.description?.length ?? 0) > 240 && <button type="button" className="shop-description-toggle" onClick={() => setDescriptionExpanded((value) => !value)} aria-expanded={descriptionExpanded}>{t(descriptionExpanded ? 'View less' : 'View more')}</button>}
            </div>
            {shop.cuisineTypes?.length ? <p className="mt-2 text-sm text-muted">{t('Cuisine')}: {shop.cuisineTypes.map(t).join(', ')}</p> : null}
          </div>
        </div>
        <div className="shop-header-footer">
          <div className="shop-meta"><span><MapPin size={15} /> {t('Verified vendor on JTBazar')}</span></div>
          <div className="shop-product-count"><PackageSearch size={17} /><strong>{shopCatalog.count}</strong><span>{t('published products')}</span></div>
        </div>
      </header>

      {renderShopPromotions('shop_top')}

      <ReviewComposer kind="seller" targetId={shop.id} />

      {renderShopPromotions('shop_before_products')}

      <section className="shop-products-section">
        <style>{`
          .shop-description-wrap .shop-description { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; overflow: hidden; }
          .shop-description-wrap.is-expanded .shop-description { display: block; overflow: visible; }
          .shop-description-toggle { margin-top: 6px; padding: 0; border: 0; color: #d97706; background: transparent; font: inherit; font-size: .88rem; font-weight: 700; cursor: pointer; }
        `}</style>
        <div className="page-heading">
          <h2>{t('Shop Products')} ({shopCatalog.count})</h2>
        </div>
        <div className="shop-category-filters" role="group" aria-label={t('Filter shop products by category')}>
          <button type="button" className={`button ${selectedCategoryId ? 'button--outline' : 'button--dark'}`} aria-pressed={!selectedCategoryId} onClick={() => setSelectedCategoryId('')}>{t('All Products')}</button>
          {shopCategories.map((category) => <button type="button" key={category.id} className={`button ${selectedCategoryId === category.id ? 'button--dark' : 'button--outline'}`} aria-pressed={selectedCategoryId === category.id} onClick={() => setSelectedCategoryId(category.id)}>{category.name}</button>)}
        </div>
        {shopCatalog.error && <ErrorState message={shopCatalog.error} />}
        {shopProducts.length === 0
          ? <div className="empty-state"><p>{t(selectedCategoryId ? 'No published products are available in this category.' : 'No published products are currently available from this vendor.')}</p></div>
          : <ProductGrid products={shopProducts} />}
        {shopCatalog.hasMore && <div className="pagination-actions"><button type="button" className="button button--outline" onClick={() => void shopCatalog.loadMore()} disabled={shopCatalog.loadingMore}>{t(shopCatalog.loadingMore ? 'Loading…' : 'Load more products')}</button></div>}
      </section>

      {renderShopPromotions('shop_after_products')}
    </div>
  )
}
