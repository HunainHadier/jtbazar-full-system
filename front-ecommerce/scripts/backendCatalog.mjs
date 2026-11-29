const PAGE_SIZE = 24
const MAX_PRODUCTS = 50000

export function backendApiBase() {
  const configured = process.env.VITE_API_BASE_URL?.trim()
  return configured ? configured.replace(/\/$/, '') : null
}

async function fetchJson(base, path) {
  const response = await fetch(`${base}${path}`, {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`Backend request failed for ${path}: ${response.status}`)
  return response.json()
}

export function isIndexableProduct(product) {
  return Boolean(
    product?.slug &&
    !['kinza-test-27deb9', 'testinf-prodict'].includes(product.slug) &&
    Boolean(String(product.shortDescription ?? '').trim() || String(product.description ?? '').trim()),
  )
}

/** Reads the same public DTOs as the storefront; no privileged API keys are used. */
export async function loadBackendCatalog() {
  const base = backendApiBase()
  if (!base) {
    return { configured: false, products: [], categories: [], shops: [], warnings: ['VITE_API_BASE_URL is not set.'] }
  }

  const warnings = []
  const [metadataResult, firstPageResult] = await Promise.allSettled([
    fetchJson(base, '/catalog/metadata'),
    fetchJson(base, `/catalog/products?page=0&pageSize=${PAGE_SIZE}`),
  ])

  const metadata = metadataResult.status === 'fulfilled' ? metadataResult.value : { categories: [], shops: [] }
  if (metadataResult.status === 'rejected') warnings.push('Metadata could not be fetched from the backend.')
  const products = []
  if (firstPageResult.status === 'fulfilled') {
    products.push(...(Array.isArray(firstPageResult.value.products) ? firstPageResult.value.products : []))
  } else {
    warnings.push('Products could not be fetched from the backend.')
  }

  let page = 1
  while (
    firstPageResult.status === 'fulfilled' &&
    firstPageResult.value.hasMore === true &&
    products.length < MAX_PRODUCTS
  ) {
    const result = await fetchJson(base, `/catalog/products?page=${page}&pageSize=${PAGE_SIZE}`).catch(() => null)
    if (!result || !Array.isArray(result.products)) {
      warnings.push(`Product page ${page + 1} could not be fetched.`)
      break
    }
    products.push(...result.products)
    if (result.hasMore !== true) break
    page += 1
  }

  return {
    configured: true,
    products: products.filter(isIndexableProduct),
    categories: Array.isArray(metadata.categories) ? metadata.categories : [],
    shops: Array.isArray(metadata.shops) ? metadata.shops : [],
    warnings,
  }
}
