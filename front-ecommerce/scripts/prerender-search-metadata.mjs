import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import './loadBuildEnv.mjs'
import { loadBackendCatalog } from './backendCatalog.mjs'

const siteUrl = (process.env.VITE_SITE_URL || 'https://www.jt-bazar.com').replace(/\/$/, '')
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
const safeJson = (value) => JSON.stringify(value).replace(/</g, '\\u003c')
const template = await readFile('dist/index.html', 'utf8')

function htmlFor({ title, description, path, image, schema, type = 'website' }) {
  const cleanTitle = String(title ?? '').trim()
  const fullTitle = /\|\s*JTBazar$/i.test(cleanTitle) ? cleanTitle : `${cleanTitle} | JTBazar`
  const rawDescription = String(description ?? '').replace(/\s+/g, ' ').trim()
  const fallbackDescription = `Discover ${cleanTitle.replace(/\s*\|\s*JTBazar$/i, '')} at JTBazar. Explore product details, pricing and availability, and shop online in Pakistan.`
  const candidateDescription = rawDescription.length >= 70 ? rawDescription : fallbackDescription
  const metaDescription = candidateDescription.length > 160 ? `${candidateDescription.slice(0, 157).replace(/\s+\S*$/, '')}...` : candidateDescription
  const canonical = `${siteUrl}${path}`
  const imageUrl = image || `${siteUrl}/jtbazar-social-card.png`
  const meta = (key, value, attribute = 'name') => `<meta ${attribute}="${key}" content="${escapeHtml(value)}" />`
  let html = template
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(fullTitle)}</title>`)
    .replace(/<meta name="description"[^>]*>/i, meta('description', metaDescription))
    .replace(/<meta name="robots"[^>]*>/i, meta('robots', 'index,follow,max-image-preview:large'))
    .replace(/<link rel="canonical"[^>]*>/i, `<link rel="canonical" href="${escapeHtml(canonical)}" />`)
    .replace(/<meta property="og:site_name"[^>]*>/i, meta('og:site_name', 'JTBazar', 'property'))
    .replace(/<meta property="og:url"[^>]*>/i, meta('og:url', canonical, 'property'))
    .replace(/<meta property="og:title"[^>]*>/i, meta('og:title', fullTitle, 'property'))
    .replace(/<meta property="og:description"[^>]*>/i, meta('og:description', metaDescription, 'property'))
    .replace(/<meta property="og:image"[^>]*>/i, meta('og:image', imageUrl, 'property'))
    .replace(/<meta property="og:image:alt"[^>]*>/i, meta('og:image:alt', `${fullTitle} — JTBazar`, 'property'))
    .replace(/<meta property="og:type"[^>]*>/i, meta('og:type', type, 'property'))
    .replace(/<meta name="twitter:title"[^>]*>/i, meta('twitter:title', fullTitle))
    .replace(/<meta name="twitter:description"[^>]*>/i, meta('twitter:description', metaDescription))
    .replace(/<meta name="twitter:image"[^>]*>/i, meta('twitter:image', imageUrl))
  if (schema) html = html.replace('</head>', `<script type="application/ld+json">${safeJson(schema)}</script>\n  </head>`)
  return html
}

const writeRoute = async (path, meta) => {
  const output = join('dist', path.replace(/^\//, ''), 'index.html')
  await mkdir(dirname(output), { recursive: true })
  await writeFile(output, htmlFor({ ...meta, path }))
}

const coreRoutes = [
  { path: '/shop', title: 'Shop Online in Pakistan', description: 'Browse products across JTBazar categories, compare product details and prices, and order online in Pakistan with cash on delivery where available.' },
  { path: '/categories', title: 'Shopping Categories in Pakistan', description: 'Explore JTBazar shopping categories, including home and kitchen, mobile accessories, beauty, grocery and everyday essentials available in Pakistan.' },
  { path: '/about', title: 'About JTBazar', description: 'Learn about JTBazar, an online shopping marketplace in Pakistan helping customers discover everyday products and shop from one convenient destination.' },
  { path: '/budget', title: 'Budget-Friendly Products', description: 'Discover budget-friendly products at JTBazar. Browse useful everyday items and check current prices and availability before ordering online.' },
  { path: '/contact', title: 'Contact JTBazar Customer Support', description: 'Contact JTBazar for help with shopping, orders, delivery, returns or account questions. Find the right support channel for your enquiry.' },
  { path: '/discover', title: 'Discover Products and Shops', description: 'Discover products, collections and shops on JTBazar. Explore new finds and browse marketplace by category and interest.' },
  { path: '/faq', title: 'JTBazar Frequently Asked Questions', description: 'Find answers to common questions about shopping on JTBazar, browsing products and placing orders through the marketplace.' },
  { path: '/privacy', title: 'JTBazar Privacy Policy', description: 'Read the JTBazar privacy policy to understand how account, order and contact information is handled when you use our website.' },
  { path: '/returns', title: 'JTBazar Returns and Refunds', description: 'Review JTBazar return and refund information, including how to raise a request and what to expect after submitting a product concern.' },
  { path: '/sellers', title: 'Explore Shops on JTBazar', description: 'Explore shops and discover products from businesses listed on JTBazar. Browse available stores and their published product collections.' },
  { path: '/shipping', title: 'JTBazar Delivery and Shipping', description: 'Learn about JTBazar delivery coverage, order handling and shipping information for customers shopping online in Pakistan.' },
  { path: '/terms', title: 'JTBazar Terms and Conditions', description: 'Read the terms and conditions for using the JTBazar website, browsing products and placing orders through the marketplace.' },
]

for (const route of coreRoutes) await writeRoute(route.path, route)

const catalog = await loadBackendCatalog()
for (const warning of catalog.warnings) console.warn(warning)
if (!catalog.configured) {
  console.warn('Backend API is not configured; only core route metadata was prerendered.')
}

for (const product of catalog.products) {
  const path = `/products/${product.slug}`
  const name = product.seoTitle || product.name
  const description = product.seoDescription || product.shortDescription || product.description || `Shop ${product.name} online in Pakistan from JTBazar.`
  const images = Array.isArray(product.images) ? product.images.filter(Boolean) : []
  await writeRoute(path, {
    title: name, description, image: images[0], type: 'product',
    schema: {
      '@context': 'https://schema.org', '@type': 'Product', name: product.name,
      description: product.shortDescription || product.description, image: images,
      offers: { '@type': 'Offer', url: `${siteUrl}${path}`, priceCurrency: product.currency || 'PKR', price: Number(product.price), itemCondition: 'https://schema.org/NewCondition' },
    },
  })
}
for (const category of catalog.categories) {
  const path = `/categories/${category.slug}`
  await writeRoute(path, { title: category.seoTitle || category.name, description: category.seoDescription || category.description || `Shop ${category.name} online in Pakistan at JTBazar.` })
}
for (const shop of catalog.shops.filter((entry) => Number(entry.productCount) > 0)) {
  const path = `/shops/${shop.slug}`
  await writeRoute(path, { title: shop.shopName, description: shop.description || `Discover ${shop.shopName} products at JTBazar.`, image: shop.shopImageUrl || undefined })
}
console.log(`Generated SEO metadata pages for ${catalog.products.length} products, ${catalog.categories.length} categories, and ${catalog.shops.filter((entry) => Number(entry.productCount) > 0).length} shops.`)
