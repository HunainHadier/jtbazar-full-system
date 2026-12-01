import { writeFile } from 'node:fs/promises'
import './loadBuildEnv.mjs'
import { loadBackendCatalog } from './backendCatalog.mjs'

const siteUrl = (process.env.VITE_SITE_URL || 'https://www.jt-bazar.com').replace(/\/$/, '')
const today = new Date().toISOString().slice(0, 10)
const routes = [
  '/', '/shop', '/categories', '/discover', '/budget', '/sellers', '/about', '/contact',
  '/faq', '/shipping', '/returns', '/privacy', '/terms',
]
const entries = new Map(routes.map((route) => [route, today]))

// The checked-in sitemap is always regenerated. Dynamic catalog routes are added
// only when the local backend is configured and answers successfully.
const catalog = await loadBackendCatalog()
for (const warning of catalog.warnings) console.warn(warning)
if (!catalog.configured) {
  console.warn('Backend API is not configured; generating a core-route sitemap without dynamic catalog URLs.')
}

for (const product of catalog.products) {
  if (product.slug) entries.set(`/products/${product.slug}`, String(product.createdAt ?? today).slice(0, 10))
}
for (const category of catalog.categories) {
  if (category.slug) entries.set(`/categories/${category.slug}`, today)
}
for (const shop of catalog.shops) {
  if (shop.slug && Number(shop.productCount) > 0) entries.set(`/shops/${shop.slug}`, String(shop.createdAt ?? today).slice(0, 10))
}

const xml = [...entries].map(([route, lastmod]) => `  <url><loc>${siteUrl}${route.replaceAll('&', '&amp;')}</loc><lastmod>${lastmod}</lastmod></url>`).join('\n')
await writeFile('public/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${xml}\n</urlset>\n`)
console.log(`Generated sitemap with ${entries.size} URLs on ${siteUrl}.`)
