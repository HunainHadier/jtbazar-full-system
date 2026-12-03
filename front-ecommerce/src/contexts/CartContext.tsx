import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAuth } from './AuthContext'
import { useCatalog } from './CatalogContext'
import { apiGet, apiPost } from '../lib/apiClient'
import type { CartLine } from '../types/cart'
import type { Product } from '../types/product'
import { getCartLineMaxQuantity } from '../utils/cart'
import { toUserErrorMessage } from '../utils/errorMessage'

export type CartAddResult = { ok: true } | { ok: false; message: string }

interface CartContextValue {
  lines: CartLine[]
  itemCount: number
  message: string
  loading: boolean
  add: (product: Product, quantity: number, variantId?: string, variantLabel?: string, foodConfiguration?: CartLine['foodConfiguration']) => Promise<CartAddResult>
  setQuantity: (productId: string, variantId: string | undefined, quantity: number) => Promise<void>
  remove: (productId: string, variantId?: string) => Promise<void>
  clear: () => Promise<boolean>
}

const CART_STORAGE_KEY = 'jtbazar-guest-cart-v2'
const CART_MAX_LINES = 50
function readGuestCart(): CartLine[] { try { const parsed: unknown = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) || '[]'); return Array.isArray(parsed) ? parsed.filter((item): item is CartLine => Boolean(item) && typeof item.productId === 'string' && Number.isFinite(item.quantity)).map((item) => ({ ...item, quantity: Math.max(1, Math.min(99, Math.floor(item.quantity))) })) : [] } catch { return [] } }
const CartContext = createContext<CartContextValue | null>(null)

type StoredCartLine = { productId: string; variantId: string | null; quantity: number; variantLabel?: string; foodConfiguration?: CartLine['foodConfiguration'] }
type ServerCartLine = {
  productId: string
  variantId: string | null
  quantity: number
  variantLabel?: { label: string; value: string } | null
  foodConfiguration?: CartLine['foodConfiguration']
}

async function fetchCartLines(): Promise<StoredCartLine[]> {
  const response = await apiGet<{ items: ServerCartLine[] }>('/customer/cart')
  return response.items.map((item) => ({
    productId: item.productId,
    variantId: item.variantId ?? null,
    quantity: item.quantity,
    ...(item.variantLabel ? { variantLabel: item.variantLabel.value } : {}),
    ...(item.foodConfiguration ? { foodConfiguration: item.foodConfiguration } : {}),
  }))
}

async function replaceCartLines(items: StoredCartLine[]): Promise<void> {
  await apiPost('/customer/cart', {
    items: items.map((item) => ({
      productId: item.productId,
      variantId: item.variantId ?? null,
      quantity: item.quantity,
      foodConfiguration: item.foodConfiguration ?? { selections: [] },
    })),
  })
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth()
  const { findProductById, ensureProductsByIds, status: catalogStatus } = useCatalog()
  const [lines, setLines] = useState<CartLine[]>(readGuestCart)
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const guestLinesRef = useRef<CartLine[]>(readGuestCart())
  const previousUserIdRef = useRef<string | null>(null)
  const skipGuestPersistRef = useRef(false)
  const syncedUserIdRef = useRef<string | null>(null)
  const linesRef = useRef(lines)
  useEffect(() => { linesRef.current = lines }, [lines])

  useEffect(() => {
    if (catalogStatus !== 'ready') return
    const ids = linesRef.current.map((line) => line.productId)
    if (ids.length) void ensureProductsByIds(ids).catch(() => setMessage('Some cart items could not be refreshed. Please try again.'))
  }, [catalogStatus, ensureProductsByIds])

  const loadCart = useCallback(async (_userId: string) => {
    const rows = await fetchCartLines()
    return rows.map((row) => ({
      productId: row.productId,
      quantity: row.quantity,
      ...(row.variantId ? { variantId: row.variantId, ...(row.variantLabel ? { variantLabel: row.variantLabel } : {}) } : {}),
      ...(row.foodConfiguration ? { foodConfiguration: row.foodConfiguration } : {}),
    }))
  }, [])

  useEffect(() => {
    let active = true
    if (authLoading) return () => { active = false }
    if (!user) {
      if (previousUserIdRef.current) {
        skipGuestPersistRef.current = true
        const guest = readGuestCart()
        setLines(guest)
        guestLinesRef.current = guest
      }
      previousUserIdRef.current = null
      syncedUserIdRef.current = null
      setLoading(false)
      return () => { active = false }
    }

    if (catalogStatus !== 'ready') { setLoading(catalogStatus === 'loading'); if (catalogStatus === 'error') setMessage('Stock could not be checked. Refresh the catalog before using your cart.'); return () => { active = false } }
    if (syncedUserIdRef.current === user.id) { setLoading(false); return () => { active = false } }
    syncedUserIdRef.current = user.id
    previousUserIdRef.current = user.id
    setLoading(true)
    void (async () => {
      try {
        const guestLines = guestLinesRef.current.length ? guestLinesRef.current : readGuestCart()
        const existingRows = await fetchCartLines()
        const hydrated = await ensureProductsByIds([...existingRows.map((row) => row.productId), ...guestLines.map((line) => line.productId)])
        const hydratedById = new Map(hydrated.map((product) => [product.id, product]))
        const merged = new Map<string, StoredCartLine>()
        for (const row of existingRows) {
          const product = hydratedById.get(row.productId)
          const rowLine = { productId: row.productId, variantId: row.variantId ?? undefined, quantity: row.quantity }
          const max = product ? getCartLineMaxQuantity(product, rowLine) : row.quantity
          if (product && max < 1) continue
          merged.set(row.productId + ':' + (row.variantId ?? ''), {
            productId: row.productId,
            variantId: row.variantId,
            quantity: Math.max(1, Math.min(max || row.quantity, row.quantity)),
            ...(row.foodConfiguration ? { foodConfiguration: row.foodConfiguration } : {}),
          })
        }
        for (const line of guestLines) {
          const product = hydratedById.get(line.productId)
          if (!product || (line.variantId && !product.variants.some((variant) => variant.id === line.variantId)) || (product.variants.length > 0 && !line.variantId)) continue
          const max = getCartLineMaxQuantity(product, line)
          if (max < 1) continue
          const key = line.productId + ':' + (line.variantId ?? '')
          const current = merged.get(key)
          merged.set(key, {
            productId: line.productId,
            variantId: line.variantId ?? null,
            quantity: Math.min(max, (current?.quantity ?? 0) + line.quantity),
            ...(line.foodConfiguration ? { foodConfiguration: line.foodConfiguration } : {}),
          })
        }
        await replaceCartLines([...merged.values()])
        const guestLabels = new Map(guestLines.filter((line) => line.variantId && line.variantLabel).map((line) => [line.productId + ':' + line.variantId, line.variantLabel as string]))
        const saved: CartLine[] = [...merged.values()].map((row) => ({
          productId: row.productId,
          quantity: row.quantity,
          ...(row.variantId ? { variantId: row.variantId, ...(guestLabels.has(row.productId + ':' + row.variantId) ? { variantLabel: guestLabels.get(row.productId + ':' + row.variantId) } : {}) } : {}),
          ...(row.foodConfiguration ? { foodConfiguration: row.foodConfiguration } : {}),
        }))
        if (!active) return
        setLines(saved)
        guestLinesRef.current = []
        try { localStorage.removeItem(CART_STORAGE_KEY) } catch { /* ignore */ }
        setMessage('')
      } catch (cause) {
        if (!active) return
        setMessage(cause instanceof Error ? cause.message : 'Your saved cart could not be loaded.')
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => { active = false }
  }, [user?.id, authLoading, catalogStatus, loadCart, ensureProductsByIds])

  useEffect(() => { if (!user && !authLoading) { if (skipGuestPersistRef.current) { skipGuestPersistRef.current = false; return } guestLinesRef.current = lines; try { localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(lines)) } catch { /* guest storage is optional */ } } }, [lines, user, authLoading])

  const add = useCallback<CartContextValue['add']>(async (product, requested, variantId, variantLabel, foodConfiguration) => {
    if (authLoading) {
      const message = 'Please wait while your account is checked.'
      setMessage(message)
      return { ok: false, message }
    }
    let currentProduct = findProductById(product.id)
    if (!currentProduct) {
      try {
        const [refreshedProduct] = await ensureProductsByIds([product.id])
        currentProduct = refreshedProduct
      } catch (cause) {
        const message = toUserErrorMessage(cause, 'Product availability could not be checked. Refresh and try again.')
        setMessage(message)
        return { ok: false, message }
      }
    }
    const selectedVariant = currentProduct?.variants.find((variant) => variant.id === variantId)
    const availability = selectedVariant?.availabilityStatus ?? currentProduct?.availabilityStatus
    if (!currentProduct || !currentProduct.isPublished || (variantId && !selectedVariant) || availability === 'unavailable' || availability === 'out-of-stock') {
      const message = `${product.name} is not currently available to add.`
      setMessage(message)
      return { ok: false, message }
    }
    if (currentProduct.variants.length > 0 && (!variantId || !selectedVariant)) {
      const message = `Choose an option for ${product.name} before adding it.`
      setMessage(message)
      return { ok: false, message }
    }
    if (currentProduct.variants.length > 0 && (!Number.isFinite(selectedVariant?.price) || Number(selectedVariant?.price) <= 0)) {
      const message = `The selected option for ${product.name} does not have a valid price.`
      setMessage(message)
      return { ok: false, message }
    }
    const stockLine: CartLine = { productId: product.id, quantity: 1, ...(variantId ? { variantId } : {}), ...(variantLabel ? { variantLabel } : {}) }
    const maxStock = getCartLineMaxQuantity(currentProduct, stockLine)
    if (maxStock < 1) { const message = 'This option is out of stock.'; setMessage(message); return { ok: false, message } }
    const quantity = Math.max(1, Math.min(maxStock, Math.floor(requested) || 1))
    const newLine: CartLine = { productId: product.id, quantity, ...(variantId ? { variantId } : {}), ...(variantLabel ? { variantLabel } : {}), ...(foodConfiguration ? { foodConfiguration } : {}) }

    if (!user) {
      const current = guestLinesRef.current
      const existing = current.find((line) => line.productId === product.id && line.variantId === variantId)
      if (existing) {
        if (foodConfiguration) {
          const next = current.map((line) => line === existing ? { ...line, foodConfiguration } : line)
          guestLinesRef.current = next
          setLines(next)
          setMessage(`${product.name} choices updated in your temporary cart.`)
          return { ok: true }
        }
        setMessage('This item is already in your cart. Manage its quantity on the Cart page.')
        return { ok: true }
      }
      if (current.length >= CART_MAX_LINES) {
        const message = `Your cart can contain at most ${CART_MAX_LINES} items.`
        setMessage(message)
        return { ok: false, message }
      }
      const next = [...current, newLine]
      guestLinesRef.current = next
      setLines(next)
      setMessage('Guest cart saved in this browser. It will merge into your account when you sign in.')
      return { ok: true }
    }

    try {
      const existing = await fetchCartLines()
      const key = product.id + ':' + (variantId ?? '')
      const currentLines = new Map(existing.map((line) => [line.productId + ':' + (line.variantId ?? ''), line]))
      const previous = currentLines.get(key)
      if (!previous && currentLines.size >= CART_MAX_LINES) {
        const message = `Your cart can contain at most ${CART_MAX_LINES} items.`
        setMessage(message)
        return { ok: false, message }
      }
      const savedQuantity = Math.min(maxStock, foodConfiguration && previous ? previous.quantity : (previous?.quantity ?? 0) + quantity)
      currentLines.set(key, {
        productId: product.id,
        variantId: variantId ?? null,
        quantity: savedQuantity,
        ...(previous?.variantLabel ? { variantLabel: previous.variantLabel } : {}),
        ...(foodConfiguration ? { foodConfiguration } : {}),
      })
      await replaceCartLines([...currentLines.values()])
      setLines((current) => {
        const existingIndex = current.findIndex((line) => line.productId === product.id && line.variantId === variantId)
        const savedLine: CartLine = { ...newLine, quantity: savedQuantity }
        if (existingIndex < 0) return [...current, savedLine]
        return current.map((line, index) => index === existingIndex ? savedLine : line)
      })
      setMessage(`${product.name} added to your saved cart. Manage its quantity on the Cart page.`)
      return { ok: true }
    } catch (cause) {
      const message = toUserErrorMessage(cause, 'The item could not be saved to your account cart. Please try again.')
      setMessage(message)
      return { ok: false, message }
    }
  }, [authLoading, findProductById, ensureProductsByIds, user])

  const setQuantity = useCallback<CartContextValue['setQuantity']>(async (productId, variantId, quantity) => {
    if (quantity <= 0) {
      if (!user) {
        const next = guestLinesRef.current.filter((line) => !(line.productId === productId && line.variantId === variantId))
        guestLinesRef.current = next
        setLines(next)
        return
      }
      const remaining = (await fetchCartLines()).filter((line) => !(line.productId === productId && line.variantId === (variantId ?? null)))
      await replaceCartLines(remaining)
      setLines(await loadCart(user.id))
      return
    }
    const product = findProductById(productId)
    const maxStock = getCartLineMaxQuantity(product, { productId, variantId, quantity })
    if (maxStock < 1) { setMessage('This option is out of stock.'); return }
    const safeQuantity = Math.max(1, Math.min(maxStock, 99, Math.floor(quantity)))
    if (safeQuantity < quantity) setMessage('Quantity adjusted to the available stock: ' + maxStock + '.')
    else setMessage('')
    if (!user) {
      const next = guestLinesRef.current.map((line) => line.productId === productId && line.variantId === variantId ? { ...line, quantity: safeQuantity } : line)
      guestLinesRef.current = next
      setLines(next)
      return
    }
    try {
      const lines = await fetchCartLines()
      const target = lines.find((line) => line.productId === productId && line.variantId === (variantId ?? null))
      if (target) target.quantity = safeQuantity
      await replaceCartLines(lines)
      setLines(await loadCart(user.id))
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : 'The cart could not be updated.') }
  }, [user, loadCart, findProductById])

  const remove = useCallback<CartContextValue['remove']>(async (productId, variantId) => {
    if (!user) {
      const next = guestLinesRef.current.filter((line) => !(line.productId === productId && line.variantId === variantId))
      guestLinesRef.current = next
      setLines(next)
      setMessage('Item removed from your temporary cart.')
      return
    }
    try {
      const remaining = (await fetchCartLines()).filter((line) => !(line.productId === productId && line.variantId === (variantId ?? null)))
      await replaceCartLines(remaining)
      setLines(await loadCart(user.id))
      setMessage('Item removed from your cart.')
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'The item could not be removed.')
    }
  }, [user, loadCart])

  const clear = useCallback<CartContextValue['clear']>(async () => {
    if (!user) {
      guestLinesRef.current = []
      setLines([])
      setMessage('Your temporary cart is clear.')
      return true
    }
    try {
      await replaceCartLines([])
      setLines([])
      setMessage('Your saved cart is clear.')
      return true
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'The cart could not be cleared.')
      return false
    }
  }, [user])

  const value = useMemo(() => ({
    lines,
    itemCount: lines.reduce((sum, line) => sum + line.quantity, 0),
    message,
    loading,
    add,
    setQuantity,
    remove,
    clear,
  }), [lines, message, loading, add, setQuantity, remove, clear])

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext)
  if (!context) throw new Error('useCart must be used inside CartProvider')
  return context
}
