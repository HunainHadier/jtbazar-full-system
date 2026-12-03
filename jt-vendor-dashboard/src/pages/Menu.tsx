import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { AlertCircle, Download, Eye, EyeOff, FileUp, ImagePlus, LayoutGrid, List, LoaderCircle, Package, Pencil, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react'
import { Badge, Button, Card, PageHeader, type BadgeTone } from '../components/ui'
import { useVendorAuth } from '../context/VendorAuthContext'
import {
  createVendorProduct, exportVendorProductsCsv, finalizeVendorProductSubmission, getVendorCommissionPreview, importVendorProductsCsv,
  listVendorCategories, listVendorInventory, listVendorProductDeletionRequests, listVendorProductImages, listVendorProductPrimaryImages,
  listVendorProductVariants, listVendorProducts, requestVendorProductDeletion,
  saveVendorProductVariants, setProductVisibility, setVendorFoodProductDetails, updateVendorProduct,
  uploadVendorProductImage, uploadVendorVariantImage,
  type VendorProduct, type VendorVariantInput,
} from '../services/marketplaceApi'
import type { VendorCsvRow } from '../services/marketplaceApi'
import { parseCsv, serializeCsv } from '../utils/csv'
import { cx, formatPKR } from '../utils'

type InventoryRow = { product_id: string; quantity: number; low_stock_threshold?: number | null }
type CategoryRow = { id: string; name: string; parent_id?: string | null; parent_name?: string | null; is_food_category?: boolean; business_scope?: 'FOOD' | 'ECOMMERCE' | 'BOTH' }

function isFoodCategoryRow(category: CategoryRow | undefined): boolean {
  if (!category) return false
  return category.business_scope === 'FOOD' || category.business_scope === 'BOTH' ||
    (category.business_scope === 'ECOMMERCE' && category.is_food_category === true) ||
    (category.business_scope == null && category.is_food_category === true)
}
type ProductImage = { id: string; url: string; alt_text?: string | null; is_primary?: boolean }
type FoodOption = { id: string; name: string; price: number; enabled: boolean }
type FoodCustomizationGroup = { id: string; name: string; required: boolean; min_selections: number; max_selections: number; selection_type: 'single' | 'multiple'; enabled: boolean; options: FoodOption[] }
type FoodTimeSlot = { start: string; end: string }
type FoodDateOverride = { date: string; status: 'available' | 'unavailable'; slots: FoodTimeSlot[] }
const FOOD_WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const
type FoodWeekday = typeof FOOD_WEEKDAYS[number]
type FoodAvailabilitySchedule = { timezone: string; weekly: Record<FoodWeekday, FoodTimeSlot[]>; date_overrides: FoodDateOverride[] }

function savedAvailabilitySchedule(value: unknown): FoodAvailabilitySchedule {
  const source = value && typeof value === 'object' ? value as Record<string, any> : {}
  const weeklySource = source.weekly && typeof source.weekly === 'object' ? source.weekly : {}
  const weekly = Object.fromEntries(FOOD_WEEKDAYS.map(day => [day,
    Array.isArray(weeklySource[day]) ? weeklySource[day].filter((slot: any) => slot && typeof slot.start === 'string' && typeof slot.end === 'string').map((slot: any) => ({ start: slot.start, end: slot.end })) : [],
  ])) as Record<FoodWeekday, FoodTimeSlot[]>
  const date_overrides = Array.isArray(source.date_overrides) ? source.date_overrides.filter((row: any) => row && /^\\d{4}-\\d{2}-\\d{2}$/.test(String(row.date ?? ''))).map((row: any) => ({
    date: String(row.date), status: row.status === 'available' ? 'available' as const : 'unavailable' as const,
    slots: Array.isArray(row.slots) ? row.slots.filter((slot: any) => slot && typeof slot.start === 'string' && typeof slot.end === 'string').map((slot: any) => ({ start: slot.start, end: slot.end })) : [],
  })) : []
  return { timezone: String(source.timezone ?? 'Asia/Karachi'), weekly, date_overrides }
}

function savedFoodGroups(value: unknown): FoodCustomizationGroup[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is Record<string, any> => Boolean(item) && typeof item === 'object').map((item) => ({
    id: String(item.id ?? `food-group-${crypto.randomUUID()}`), name: String(item.name ?? ''), required: item.required === true,
    min_selections: Number(item.min_selections ?? (item.required ? 1 : 0)), max_selections: Number(item.max_selections ?? 1),
    selection_type: item.selection_type === 'multiple' ? 'multiple' : 'single', enabled: item.enabled !== false,
    options: Array.isArray(item.options) ? item.options.filter((option: unknown) => Boolean(option) && typeof option === 'object').map((option: Record<string, any>) => ({ id: String(option.id ?? `food-option-${crypto.randomUUID()}`), name: String(option.name ?? ''), price: Number(option.price ?? 0), enabled: option.enabled !== false })) : [],
  }))
}

function downloadCsv(name: string, rows: unknown[][]) { const blob = new Blob([serializeCsv(rows)], { type: 'text/csv;charset=utf-8' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url) }

function slugify(value: string) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

function codeFromName(value: string) {
  const slug = slugify(value)
  return slug ? `JTB-${slug.toUpperCase()}` : ''
}

function variantCodeFrom(productCode: string, optionLabel: string, optionValue: string) {
  const base = (productCode.trim() || 'JTB').toUpperCase()
  const parts = [optionLabel, optionValue].map(part => slugify(part).toUpperCase()).filter(Boolean)
  return parts.length ? `${base}-${parts.join('-')}` : base
}

function moderationTone(status: unknown): BadgeTone {
  const value = String(status ?? '')
  if (value === 'approved') return 'forest'
  if (value === 'rejected') return 'danger'
  if (value === 'pending_review') return 'amber'
  return 'neutral'
}

function ProductEditor({ product, categories, foodMode, onCancel, onSaved }: {
  product: VendorProduct | null
  categories: CategoryRow[]
  foodMode: boolean
  onCancel: () => void
  onSaved: () => Promise<void>
}) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [name, setName] = useState(String(product?.name ?? ''))
  const [slug, setSlug] = useState(String(product?.slug ?? ''))
  const [sku, setSku] = useState(String(product?.sku ?? ''))
  const [slugManual, setSlugManual] = useState(Boolean(product?.slug))
  const [skuManual, setSkuManual] = useState(Boolean(product?.sku))
  const [categoryId, setCategoryId] = useState(String(product?.category_id ?? ''))
  const [price, setPrice] = useState(String(product?.vendor_base_price ?? product?.price ?? ''))
  const [discount, setDiscount] = useState(String(product?.discount_percent ?? 0))
  const [supplierCost, setSupplierCost] = useState(product?.supplier_cost == null ? '' : String(product.supplier_cost))
  const [fulfilment, setFulfilment] = useState(String(product?.fulfillment_expense ?? 0))
  const [minimumProfit, setMinimumProfit] = useState(String(product?.minimum_profit ?? 0))
  const [weight, setWeight] = useState(product?.weight_grams == null ? '' : String(product.weight_grams))
  const [shortDescription, setShortDescription] = useState(String(product?.short_description ?? ''))
  const [description, setDescription] = useState(String(product?.description ?? ''))
  const [specifications, setSpecifications] = useState(JSON.stringify(product?.specifications ?? [], null, 2))
  const [dimensions, setDimensions] = useState(JSON.stringify(product?.dimensions ?? {}, null, 2))
  const [seoTitle, setSeoTitle] = useState(String(product?.seo_title ?? ''))
  const [seoDescription, setSeoDescription] = useState(String(product?.seo_description ?? ''))
  const [trackInventory, setTrackInventory] = useState(product?.track_inventory !== false)
  const [initialStock, setInitialStock] = useState('0')
  const [foodUnit, setFoodUnit] = useState(String(product?.food_selling_unit ?? 'portion'))
  const [foodUnitPrice, setFoodUnitPrice] = useState(String(product?.food_unit_price ?? product?.vendor_base_price ?? product?.price ?? ''))
  const [foodQuantityIncrement, setFoodQuantityIncrement] = useState(String(product?.food_quantity_increment ?? 1))
  const [foodMinimumQuantity, setFoodMinimumQuantity] = useState(String(product?.food_minimum_quantity ?? product?.daily_minimum_quantity ?? 1))
  const [dailyItem, setDailyItem] = useState(Boolean(product?.is_daily_item))
  const [dailyStatus, setDailyStatus] = useState(String(product?.daily_status ?? 'available'))
  const [dailyQuantity, setDailyQuantity] = useState(String(product?.daily_available_quantity ?? 0))
  const [foodType, setFoodType] = useState(String(product?.food_product_type ?? ''))
  const [ingredients, setIngredients] = useState(Array.isArray(product?.food_metadata?.ingredients) ? product.food_metadata.ingredients.join('\n') : '')
  const [allergens, setAllergens] = useState(Array.isArray(product?.food_metadata?.allergens) ? product.food_metadata.allergens.join('\n') : '')
  const [dietaryLabels, setDietaryLabels] = useState(Array.isArray(product?.food_metadata?.dietary_labels) ? product.food_metadata.dietary_labels.join('\n') : '')
  const [vegetarianStatus, setVegetarianStatus] = useState(String(product?.food_metadata?.vegetarian_status ?? 'unknown'))
  const [spiceLevel, setSpiceLevel] = useState(String(product?.food_metadata?.spice_level ?? ''))
  const [foodPreparationMinutes, setFoodPreparationMinutes] = useState(String(product?.food_metadata?.preparation_minutes ?? ''))
  const [customizationGroups, setCustomizationGroups] = useState<FoodCustomizationGroup[]>(() => savedFoodGroups(product?.food_metadata?.customization_groups))
  const [availabilitySchedule, setAvailabilitySchedule] = useState<FoodAvailabilitySchedule>(() => savedAvailabilitySchedule(product?.food_metadata?.availability_schedule))
  // Food vendors see and save food-specific fields from the start of the form;
  // category validation remains enforced by the category picker and backend.
  const normalizedFoodType = foodType.trim().toLowerCase()
  const isGroceryOrPackagedFood = /grocery|ingredient|produce|fresh|frozen|packaged|retail/.test(normalizedFoodType)
  const isBeverage = /beverage|drink|juice|water|shake/.test(normalizedFoodType)
  const showSpiceLevel = !isGroceryOrPackagedFood && !isBeverage
  const showPreparationTime = !isGroceryOrPackagedFood
  const isFoodCategory = foodMode
  const [commission, setCommission] = useState<number | null>(null)
  const [commissionLoading, setCommissionLoading] = useState(false)
  const [commissionError, setCommissionError] = useState('')
  const [existingImages, setExistingImages] = useState<ProductImage[]>([])
  const [imageFiles, setImageFiles] = useState<File[]>([])
  const [imagePreviews, setImagePreviews] = useState<string[]>([])
  const [createdProductId, setCreatedProductId] = useState<string | null>(null)
  const [completedImageUploads, setCompletedImageUploads] = useState<number[]>([])
  const [variantImageUrls, setVariantImageUrls] = useState<Record<string, string>>({})
  const [variants, setVariants] = useState<VendorVariantInput[]>([])
  const [removedVariants, setRemovedVariants] = useState<VendorVariantInput[]>([])
  const [variantSkuManual, setVariantSkuManual] = useState<Record<string, boolean>>({})
  const [variantFiles, setVariantFiles] = useState<Record<string, File>>({})
  const [variantImagePreviews, setVariantImagePreviews] = useState<Record<string, string>>({})
  const [loadingDetails, setLoadingDetails] = useState(Boolean(product?.id))


  useEffect(() => {
    let active = true
    setCommissionLoading(true)
    setCommissionError('')
    getVendorCommissionPreview(categoryId || null)
      .then(rate => { if (active) setCommission(rate) })
      .catch(cause => { if (active) { setCommission(null); setCommissionError(cause instanceof Error ? cause.message : 'Commission could not be verified.') } })
      .finally(() => { if (active) setCommissionLoading(false) })
    return () => { active = false }
  }, [categoryId])

  useEffect(() => {
    let active = true
    if (!product?.id) { setLoadingDetails(false); return }
    Promise.all([listVendorProductImages(String(product.id)), listVendorProductVariants(String(product.id))])
      .then(([images, savedVariants]) => {
        if (!active) return
        setExistingImages(images as ProductImage[])
        setVariants(savedVariants)
        setRemovedVariants([])
        // Saved SKUs are kept as-is; only new variants auto-generate.
        setVariantSkuManual(Object.fromEntries(savedVariants.map(row => [String(row.id), true])))
      })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : 'Product details could not be loaded.') })
      .finally(() => { if (active) setLoadingDetails(false) })
    return () => { active = false }
  }, [product?.id])

  const variantPrices = variants.map(row => Number(row.price_override)).filter(value => Number.isFinite(value) && value > 0)
  const base = variants.length > 0 ? (variantPrices.length ? Math.min(...variantPrices) : 0) : Math.max(0, Number(price) || 0)
  const rate = commission ?? 0
  const fee = Number((base * rate / 100).toFixed(2))
  const customerPrice = Number((base + fee).toFixed(2))
  const discountRate = Math.min(100, Math.max(0, Number(discount) || 0))
  const discountAmount = Number((customerPrice * discountRate / 100).toFixed(2))
  const supplier = Math.max(0, Number(supplierCost) || 0)
  const fulfilmentCost = Math.max(0, Number(fulfilment) || 0)
  const profit = Number((base - supplier - fulfilmentCost).toFixed(2))
  const imageCount = existingImages.length + imageFiles.length

  function autoFillVariantSkus(rows: VendorVariantInput[], productCode: string) {
    return rows.map(row => variantSkuManual[String(row.id)] ? row : { ...row, sku: variantCodeFrom(productCode, row.option_label, row.option_value) })
  }

  useEffect(() => {
    const urls = imageFiles.map(file => URL.createObjectURL(file))
    setImagePreviews(urls)
    return () => urls.forEach(url => URL.revokeObjectURL(url))
  }, [imageFiles])

  useEffect(() => {
    const previews = Object.fromEntries(Object.entries(variantFiles).map(([id, file]) => [id, URL.createObjectURL(file)]))
    setVariantImagePreviews(previews)
    return () => Object.values(previews).forEach(url => URL.revokeObjectURL(url))
  }, [variantFiles])

  const addImages = (files: FileList | null) => {
    if (!files) return
    const selected = Array.from(files)
    const valid = selected.filter(file => file.size <= 10 * 1024 * 1024 && ['image/jpeg','image/png','image/webp','image/avif'].includes(file.type))
    if (valid.length !== selected.length) setError('Only JPG, PNG, WebP or AVIF images up to 10 MB each are allowed.')
    if (valid.length > 8 - imageCount) setError('You can add a maximum of 8 product images in total.')
    setImageFiles(current => [...current, ...valid.slice(0, Math.max(0, 8 - imageCount))])
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    if (name.trim().length < 2 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || !categoryId) {
      setError('Enter a product name, valid URL slug and category.')
      return
    }
    if (commission === null || commissionError || commissionLoading) {
      setError('The category commission could not be verified. Please wait and try again.')
      return
    }
    if (!Number.isFinite(base) || base <= 0 || !Number.isFinite(Number(fulfilment)) || Number(fulfilment) < 0 ||
      !Number.isFinite(Number(minimumProfit)) || Number(minimumProfit) < 0 ||
      (supplierCost.trim() && (!Number.isFinite(Number(supplierCost)) || Number(supplierCost) < 0)) ||
      !Number.isFinite(Number(discount)) || Number(discount) < 0 || Number(discount) > 100 ||
      (weight && (!Number.isInteger(Number(weight)) || Number(weight) < 0)) ||
      (!product && (!Number.isInteger(Number(initialStock)) || Number(initialStock) < 0))) {
      setError('Please enter valid price, cost, discount, weight and stock values.')
      return
    }
    if (isFoodCategory && (!foodUnit.trim() || (variants.length === 0 && (!Number.isFinite(Number(foodUnitPrice)) || Number(foodUnitPrice) <= 0)) ||
      !Number.isInteger(Number(foodQuantityIncrement)) || Number(foodQuantityIncrement) < 1 ||
      !Number.isInteger(Number(foodMinimumQuantity)) || Number(foodMinimumQuantity) < 1 ||
      !Number.isInteger(Number(dailyQuantity)) || Number(dailyQuantity) < 0 ||
      ingredients.split(/\r?\n/).filter((row: string) => row.trim()).length > 100)) {
      setError('Enter a unit, valid food price and quantity rules. Ingredients can contain up to 100 lines.')
      return
    }
    if (isFoodCategory && (new Set(customizationGroups.map(group=>group.id)).size!==customizationGroups.length || customizationGroups.some(group => !group.name.trim() || group.min_selections < 0 || group.max_selections < 1 || group.min_selections > group.max_selections || (group.required && group.min_selections < 1) || (group.selection_type === 'single' && group.max_selections > 1) || (group.enabled && (group.options.filter(option=>option.enabled).length < group.min_selections || (group.required && group.options.filter(option=>option.enabled).length===0))) || new Set(group.options.map(option=>option.id)).size!==group.options.length || group.options.some(option => !option.name.trim() || !Number.isFinite(option.price) || option.price < 0)))) {
      setError('Check each customization group: names, option prices and selection limits must be valid.')
      return
    }
    if (imageCount < 1) { setError('Upload at least one product image before submitting.'); return }
    const keys = variants.map(row => row.option_label.trim().toLowerCase() + '::' + row.option_value.trim().toLowerCase())
    if (variants.some(row => !row.option_label.trim() || !row.option_value.trim() || !Number.isInteger(row.quantity) || row.quantity < 0 || row.price_override === null || !Number.isFinite(row.price_override) || row.price_override <= 0) || new Set(keys).size !== keys.length) {
      setError('Each variant needs a unique option/value, a price greater than zero and whole-number stock.')
      return
    }
    let specs: unknown, dims: unknown
    try { specs = JSON.parse(specifications || '[]'); dims = JSON.parse(dimensions || '{}') }
    catch { setError('Specifications must be a valid JSON array and dimensions a valid JSON object.'); return }
    if (!Array.isArray(specs) || !dims || typeof dims !== 'object' || Array.isArray(dims)) {
      setError('Specifications must be a JSON array and dimensions must be a JSON object.')
      return
    }
    setSaving(true)
    let activeStep = 'saving product details'
    try {
      const input = {
        category_id: categoryId, name: name.trim(), slug, sku: sku.trim() || null,
        short_description: shortDescription.trim(), description: description.trim(),
        price: base, supplier_cost: supplierCost.trim() ? Number(supplierCost) : null,
        fulfillment_expense: Number(fulfilment), minimum_profit: Number(minimumProfit),
        discount_percent: Number(discount), weight_grams: weight ? Number(weight) : null,
        specifications: specs, dimensions: dims, seo_title: seoTitle.trim() || null,
        seo_description: seoDescription.trim() || null, track_inventory: trackInventory,
      }
      let productId = product?.id ? String(product.id) : createdProductId
      if (productId) {
        await updateVendorProduct(productId, input)
      } else {
        productId = await createVendorProduct({ ...input, track_inventory: trackInventory, initial_stock: Number(initialStock) })
        setCreatedProductId(productId)
      }
      activeStep = 'saving food details'
      if (isFoodCategory) {
        await setVendorFoodProductDetails({
          productId,
          sellingUnit: foodUnit.trim(),
          unitPrice: Number(foodUnitPrice) || (variantPrices.length ? Math.min(...variantPrices) : 0),
          quantityIncrement: Number(foodQuantityIncrement),
          minimumQuantity: Number(foodMinimumQuantity),
          isDailyItem: dailyItem,
          dailyStatus: dailyStatus as 'available' | 'not_today' | 'coming_soon',
          dailyAvailableQuantity: Number(dailyQuantity),
          foodProductType: foodType.trim() || null,
          ingredients: ingredients.split(/\r?\n/).map((row: string) => row.trim()).filter(Boolean),
          allergens: allergens.split(/\r?\n/).map((row: string) => row.trim()).filter(Boolean),
          dietaryLabels: dietaryLabels.split(/\r?\n/).map((row: string) => row.trim()).filter(Boolean),
          vegetarianStatus: vegetarianStatus as 'unknown' | 'vegetarian' | 'non_vegetarian' | 'vegan',
          spiceLevel: spiceLevel.trim() || null,
          preparationMinutes: foodPreparationMinutes.trim() ? Number(foodPreparationMinutes) : null,
          customizationGroups,
          availabilitySchedule,
        })
      }
      activeStep = 'uploading variant images'
      const variantRows = await Promise.all(variants.map(async row => {
        const key = String(row.id ?? `${row.option_label}:${row.option_value}`)
        if (variantImageUrls[key]) return { ...row, image_url: variantImageUrls[key] }
        const file = variantFiles[row.id ?? '']
        if (!file) return row
        const image_url = await uploadVendorVariantImage(productId!, file)
        setVariantImageUrls(current => ({ ...current, [key]: image_url }))
        return { ...row, image_url }
      }))
      activeStep = 'saving variants'
      const savedVariants = await saveVendorProductVariants(productId, variantRows, removedVariants)
      setVariants(savedVariants); setRemovedVariants([])
      activeStep = 'uploading product images'
      for (let index = 0; index < imageFiles.length; index++) {
        if (completedImageUploads.includes(index)) continue
        await uploadVendorProductImage(productId, imageFiles[index], name.trim())
        setCompletedImageUploads(current => current.includes(index) ? current : [...current, index])
      }
      activeStep = 'submitting the listing for review'
      await finalizeVendorProductSubmission(productId)
      await onSaved()
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : 'Unexpected save error.'
      setError(`Could not finish ${activeStep}: ${detail}${createdProductId || product?.id ? ' Earlier steps may already be saved. This editor stays open; retry here to continue without starting a duplicate product.' : ''}`)
    } finally { setSaving(false) }
  }

  return <Card className="p-4 sm:p-5">
    <div className="mb-4 flex items-start justify-between gap-3"><div><p className="text-[9px] font-semibold uppercase tracking-wider text-sage-700">{isFoodCategory ? 'Food menu' : 'Product catalogue'}</p><h2 className="mt-1 font-display text-lg font-semibold text-forest">{product ? 'Edit product' : 'Create product'}</h2><p className="mt-1 text-[10px] text-muted">Listing changes use the vendor-authorized JTBazar marketplace workflows.</p></div><Button variant="secondary" size="sm" onClick={onCancel}><X size={13}/> Close</Button></div>
    {error ? <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-[10px] text-red-800"><AlertCircle size={13} className="mr-1 inline"/>{error}</div> : null}
    {loadingDetails ? <div className="flex items-center gap-2 py-8 text-xs text-muted"><LoaderCircle size={14} className="animate-spin"/> Loading saved images and variants…</div> : <form onSubmit={submit} className="space-y-4">
      <section><h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-forest">Product details</h3><div className="grid gap-3 sm:grid-cols-2">
        <label className="text-[10px] font-semibold text-muted sm:col-span-2">Product name *<input required minLength={2} maxLength={180} value={name} onChange={e=>{const v=e.target.value;setName(v);if(!slugManual)setSlug(slugify(v));if(!skuManual){const nextSku=codeFromName(v);setSku(nextSku);setVariants(rows=>autoFillVariantSkus(rows,nextSku))}}} onBlur={()=>{if(!slugManual&&!slug.trim())setSlug(slugify(name));if(!skuManual&&!sku.trim())setSku(codeFromName(name))}} className="mt-1 h-10 w-full rounded-lg border border-line px-3 text-xs text-ink"/></label>
        <label className="text-[10px] font-semibold text-muted">Product URL slug *<input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={slug} onChange={e=>{setSlugManual(true);setSlug(slugify(e.target.value))}} className="mt-1 h-10 w-full rounded-lg border border-line px-3 text-xs text-ink"/><span className="mt-1 block text-[9px] font-normal text-muted">Auto-created from the product name. Edit if needed.</span></label>
        {!foodMode&&<label className="text-[10px] font-semibold text-muted">SKU / Product code<input value={sku} onChange={e=>{const v=e.target.value;setSkuManual(true);setSku(v);setVariants(rows=>autoFillVariantSkus(rows,v))}} className="mt-1 h-10 w-full rounded-lg border border-line px-3 text-xs text-ink"/><span className="mt-1 block text-[9px] font-normal text-muted">Auto-created from the product name. Edit if needed.</span></label>}
        <label className="text-[10px] font-semibold text-muted sm:col-span-2">Category *<select required value={categoryId} onChange={e=>setCategoryId(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"><option value="">Select category</option>{categories.map(c=><option key={c.id} value={c.id}>{c.parent_name ? `${c.parent_name} / ` : ''}{c.name}{c.is_food_category ? ' · Food' : ''}</option>)}</select></label>
      </div></section>
      {isFoodCategory ? <section className="rounded-xl border border-sage-200 bg-sage-50/50 p-3"><h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-forest">Food menu and daily availability</h3><div className="grid gap-3 sm:grid-cols-2">
        <label className="text-[10px] font-semibold text-muted">Selling unit *<input required maxLength={20} value={foodUnit} onChange={e=>setFoodUnit(e.target.value)} placeholder="portion, piece, kg" className="mt-1 h-9 w-full rounded-lg border border-line px-3 text-xs text-ink"/></label>
        {variants.length === 0 && <label className="text-[10px] font-semibold text-muted">Price per unit (PKR) *<input required type="number" min="0.01" step="0.01" value={foodUnitPrice} onChange={e=>setFoodUnitPrice(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-line px-3 text-xs text-ink"/></label>}
        <label className="text-[10px] font-semibold text-muted">Minimum quantity *<input required type="number" min="1" step="1" value={foodMinimumQuantity} onChange={e=>setFoodMinimumQuantity(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-line px-3 text-xs text-ink"/></label>
        <label className="text-[10px] font-semibold text-muted">Quantity increment *<input required type="number" min="1" step="1" value={foodQuantityIncrement} onChange={e=>setFoodQuantityIncrement(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-line px-3 text-xs text-ink"/></label>
        <label className="text-[10px] font-semibold text-muted">Daily status<select value={dailyStatus} onChange={e=>setDailyStatus(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"><option value="available">Available</option><option value="not_today">Not today</option><option value="coming_soon">Coming soon</option></select></label>
        <label className="text-[10px] font-semibold text-muted">Available quantity today<input required type="number" min="0" step="1" value={dailyQuantity} onChange={e=>setDailyQuantity(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-line px-3 text-xs text-ink"/></label>
        <label className="text-[10px] font-semibold text-muted sm:col-span-2">Food type<input maxLength={80} value={foodType} onChange={e=>setFoodType(e.target.value)} list="jtbazar-food-type-options" placeholder="e.g. prepared meal, bakery, beverage, grocery, packaged food" className="mt-1 h-9 w-full rounded-lg border border-line px-3 text-xs text-ink"/><datalist id="jtbazar-food-type-options"><option value="prepared meal"/><option value="bakery"/><option value="dessert"/><option value="beverage"/><option value="grocery"/><option value="fresh produce"/><option value="frozen food"/><option value="packaged food"/></datalist></label>
        <label className="text-[10px] font-semibold text-muted sm:col-span-2">Ingredients<textarea rows={3} value={ingredients} onChange={e=>setIngredients(e.target.value)} placeholder="One ingredient per line" className="mt-1 w-full rounded-lg border border-line p-3 text-xs text-ink"/></label>
        <label className="text-[10px] font-semibold text-muted sm:col-span-2">Allergens<textarea rows={2} value={allergens} onChange={e=>setAllergens(e.target.value)} placeholder="One vendor-confirmed allergen per line" className="mt-1 w-full rounded-lg border border-line p-3 text-xs text-ink"/></label>
        <label className="text-[10px] font-semibold text-muted">Dietary classification<select value={vegetarianStatus} onChange={e=>setVegetarianStatus(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"><option value="unknown">Not specified</option><option value="vegetarian">Vegetarian</option><option value="non_vegetarian">Non-vegetarian</option><option value="vegan">Vegan</option></select></label>
        {showSpiceLevel ? <label className="text-[10px] font-semibold text-muted">Spice level<input value={spiceLevel} onChange={e=>setSpiceLevel(e.target.value)} maxLength={40} placeholder="Mild, medium or hot" className="mt-1 h-9 w-full rounded-lg border border-line px-3 text-xs text-ink"/></label> : null}
        {showPreparationTime ? <label className="text-[10px] font-semibold text-muted">Item preparation time (minutes)<input type="number" min="0" max="1440" step="1" value={foodPreparationMinutes} onChange={e=>setFoodPreparationMinutes(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-line px-3 text-xs text-ink"/></label> : null}
        <label className="text-[10px] font-semibold text-muted">Dietary labels<textarea rows={2} value={dietaryLabels} onChange={e=>setDietaryLabels(e.target.value)} placeholder="One label per line (e.g. gluten-free)" className="mt-1 w-full rounded-lg border border-line p-3 text-xs text-ink"/></label>
        <div className="sm:col-span-2"><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><div><p className="text-[10px] font-semibold text-muted">Customizations and add-ons</p><p className="mt-1 text-[9px] font-normal text-muted">Create option groups such as size, toppings or extras. Set each extra price and whether customers must choose it.</p></div><button type="button" onClick={()=>setCustomizationGroups(groups=>[...groups,{id:`food-group-${crypto.randomUUID()}`,name:'',required:false,min_selections:0,max_selections:1,selection_type:'single',enabled:true,options:[]}])} className="inline-flex h-8 items-center gap-1 rounded-lg border border-line px-2.5 text-[9px] font-semibold text-forest"><Plus size={12}/> Add group</button></div>
          <div className="space-y-3">{customizationGroups.map((group,groupIndex)=><div key={group.id} className="rounded-xl border border-line bg-white p-3"><div className="grid gap-2 sm:grid-cols-2"><label className="text-[9px] font-semibold text-muted">Group name<input value={group.name} onChange={event=>setCustomizationGroups(groups=>groups.map((item,index)=>index===groupIndex?{...item,name:event.target.value}:item))} placeholder="e.g. Choose your sauce" className="mt-1 h-9 w-full rounded-lg border border-line px-2 text-xs text-ink"/></label><label className="text-[9px] font-semibold text-muted">Selection type<select value={group.selection_type} onChange={event=>setCustomizationGroups(groups=>groups.map((item,index)=>index===groupIndex?{...item,selection_type:event.target.value as 'single'|'multiple',max_selections:event.target.value==='single'?1:Math.max(2,item.max_selections)}:item))} className="mt-1 h-9 w-full rounded-lg border border-line bg-white px-2 text-xs text-ink"><option value="single">Choose one</option><option value="multiple">Choose multiple</option></select></label><label className="flex items-center gap-2 text-[9px] font-semibold text-ink"><input type="checkbox" checked={group.required} onChange={event=>setCustomizationGroups(groups=>groups.map((item,index)=>index===groupIndex?{...item,required:event.target.checked,min_selections:event.target.checked?Math.max(1,item.min_selections):item.min_selections}:item))}/> Customer must make a selection</label>{group.selection_type==='multiple'&&<div className="grid grid-cols-2 gap-2"><label className="text-[9px] font-semibold text-muted">Minimum choices<input type="number" min="0" max="20" value={group.min_selections} onChange={event=>setCustomizationGroups(groups=>groups.map((item,index)=>index===groupIndex?{...item,min_selections:Number(event.target.value)}:item))} className="mt-1 h-9 w-full rounded-lg border border-line px-2 text-xs text-ink"/></label><label className="text-[9px] font-semibold text-muted">Maximum choices<input type="number" min="1" max="20" value={group.max_selections} onChange={event=>setCustomizationGroups(groups=>groups.map((item,index)=>index===groupIndex?{...item,max_selections:Number(event.target.value)}:item))} className="mt-1 h-9 w-full rounded-lg border border-line px-2 text-xs text-ink"/></label></div>}</div>
            <div className="mt-3 space-y-2 border-t border-line pt-3">{group.options.map((option,optionIndex)=><div key={option.id} className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[1fr_150px_auto_auto]"><label className="text-[9px] font-semibold text-muted">Option label<input value={option.name} onChange={event=>setCustomizationGroups(groups=>groups.map((item,index)=>index===groupIndex?{...item,options:item.options.map((entry,entryIndex)=>entryIndex===optionIndex?{...entry,name:event.target.value}:entry)}:item))} placeholder="e.g. Extra cheese" className="mt-1 h-9 w-full rounded-lg border border-line px-2 text-xs text-ink"/></label><label className="text-[9px] font-semibold text-muted">Extra price (PKR)<input type="number" min="0" step="0.01" value={option.price} onChange={event=>setCustomizationGroups(groups=>groups.map((item,index)=>index===groupIndex?{...item,options:item.options.map((entry,entryIndex)=>entryIndex===optionIndex?{...entry,price:Number(event.target.value)}:entry)}:item))} className="mt-1 h-9 w-full rounded-lg border border-line px-2 text-xs text-ink"/></label><label className="flex items-center gap-1.5 pb-2 text-[9px] text-ink"><input type="checkbox" checked={option.enabled} onChange={event=>setCustomizationGroups(groups=>groups.map((item,index)=>index===groupIndex?{...item,options:item.options.map((entry,entryIndex)=>entryIndex===optionIndex?{...entry,enabled:event.target.checked}:entry)}:item))}/> Available</label><button type="button" onClick={()=>setCustomizationGroups(groups=>groups.map((item,index)=>index===groupIndex?{...item,options:item.options.filter((_,entryIndex)=>entryIndex!==optionIndex)}:item))} className="mb-1 rounded p-2 text-red-700" aria-label="Remove option"><X size={13}/></button></div>)}
              <div className="flex flex-wrap gap-2"><button type="button" onClick={()=>setCustomizationGroups(groups=>groups.map((item,index)=>index===groupIndex?{...item,options:[...item.options,{id:`food-option-${crypto.randomUUID()}`,name:'',price:0,enabled:true}]}:item))} className="inline-flex h-8 items-center gap-1 rounded-lg bg-cream-50 px-2.5 text-[9px] font-semibold text-forest"><Plus size={12}/> Add option</button><button type="button" onClick={()=>setCustomizationGroups(groups=>groups.filter((_,index)=>index!==groupIndex))} className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[9px] font-semibold text-red-700"><Trash2 size={12}/> Remove group</button></div>
            </div>
          </div>)}</div>
        </div>
        <label className="flex items-center gap-2 text-[10px] font-semibold text-ink sm:col-span-2"><input type="checkbox" checked={dailyItem} onChange={e=>setDailyItem(e.target.checked)}/> Include this item in today’s menu</label>
        <div className="sm:col-span-2 rounded-xl border border-line bg-white p-3">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h4 className="text-[10px] font-bold text-forest">Weekly item schedule</h4><p className="mt-1 text-[9px] text-muted">Set one or more ordering windows for each day. Leave a day empty to keep it closed.</p></div><span className="text-[9px] text-muted">Timezone: Asia/Karachi</span></div>
          <div className="space-y-2">
            {FOOD_WEEKDAYS.map(day=><div key={day} className="rounded-lg border border-line p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-[10px] capitalize text-ink">{day}</strong><button type="button" onClick={()=>setAvailabilitySchedule(current=>({...current,weekly:{...current.weekly,[day]:[...(current.weekly[day]??[]),{start:'09:00',end:'21:00'}]}}))} className="text-[9px] font-semibold text-sage-700">+ Add time slot</button></div>
              {availabilitySchedule.weekly[day]?.length ? <div className="mt-2 space-y-2">{availabilitySchedule.weekly[day].map((slot,index)=><div key={index} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                <label className="text-[9px] text-muted">From<input type="time" value={slot.start} onChange={event=>setAvailabilitySchedule(current=>({...current,weekly:{...current.weekly,[day]:current.weekly[day].map((item,i)=>i===index?{...item,start:event.target.value}:item)}}))} className="mt-1 h-8 w-full rounded border border-line px-2 text-xs text-ink"/></label>
                <label className="text-[9px] text-muted">Until<input type="time" value={slot.end} onChange={event=>setAvailabilitySchedule(current=>({...current,weekly:{...current.weekly,[day]:current.weekly[day].map((item,i)=>i===index?{...item,end:event.target.value}:item)}}))} className="mt-1 h-8 w-full rounded border border-line px-2 text-xs text-ink"/></label>
                <button type="button" aria-label="Remove time slot" onClick={()=>setAvailabilitySchedule(current=>({...current,weekly:{...current.weekly,[day]:current.weekly[day].filter((_,i)=>i!==index)}}))} className="mb-1 rounded p-2 text-red-700"><X size={13}/></button>
              </div>)}</div> : <p className="mt-1 text-[9px] text-muted">Closed</p>}
            </div>)}
          </div>
        </div>
        <div className="sm:col-span-2 rounded-xl border border-line bg-white p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><div><h4 className="text-[10px] font-bold text-forest">Date-specific availability</h4><p className="mt-1 text-[9px] text-muted">Add holidays, special opening dates or one-off closures.</p></div><button type="button" onClick={()=>setAvailabilitySchedule(current=>({...current,date_overrides:[...current.date_overrides,{date:'',status:'unavailable',slots:[]}]}))} className="text-[9px] font-semibold text-sage-700">+ Add date</button></div>
          {availabilitySchedule.date_overrides.length ? <div className="space-y-2">{availabilitySchedule.date_overrides.map((override,index)=><div key={index} className="grid grid-cols-1 items-end gap-2 rounded-lg border border-line p-2 sm:grid-cols-[1fr_1fr_auto]">
            <label className="text-[9px] text-muted">Date<input type="date" value={override.date} onChange={event=>setAvailabilitySchedule(current=>({...current,date_overrides:current.date_overrides.map((item,i)=>i===index?{...item,date:event.target.value}:item)}))} className="mt-1 h-8 w-full rounded border border-line px-2 text-xs text-ink"/></label>
            <label className="text-[9px] text-muted">Availability<select value={override.status} onChange={event=>setAvailabilitySchedule(current=>({...current,date_overrides:current.date_overrides.map((item,i)=>i===index?{...item,status:event.target.value as 'available'|'unavailable',slots:event.target.value==='available'&&!item.slots.length?[{start:'09:00',end:'21:00'}]:item.slots}:item)}))} className="mt-1 h-8 w-full rounded border border-line bg-white px-2 text-xs text-ink"><option value="unavailable">Closed all day</option><option value="available">Available</option></select></label>
            <button type="button" aria-label="Remove date override" onClick={()=>setAvailabilitySchedule(current=>({...current,date_overrides:current.date_overrides.filter((_,i)=>i!==index)}))} className="mb-1 rounded p-2 text-red-700"><X size={13}/></button>
            {override.status==='available' ? <div className="sm:col-span-3 grid grid-cols-2 gap-2"><label className="text-[9px] text-muted">From<input type="time" value={override.slots[0]?.start??'09:00'} onChange={event=>setAvailabilitySchedule(current=>({...current,date_overrides:current.date_overrides.map((item,i)=>i===index?{...item,slots:[{start:event.target.value,end:item.slots[0]?.end??'21:00'}]}:item)}))} className="mt-1 h-8 w-full rounded border border-line px-2 text-xs text-ink"/></label><label className="text-[9px] text-muted">Until<input type="time" value={override.slots[0]?.end??'21:00'} onChange={event=>setAvailabilitySchedule(current=>({...current,date_overrides:current.date_overrides.map((item,i)=>i===index?{...item,slots:[{start:item.slots[0]?.start??'09:00',end:event.target.value}]}:item)}))} className="mt-1 h-8 w-full rounded border border-line px-2 text-xs text-ink"/></label></div> : null}
          </div>)}</div> : <p className="text-[9px] text-muted">No date overrides added.</p>}
        </div>
      </div><p className="mt-2 text-[9px] text-muted">Customer ordering remains subject to backend category, price, stock and quantity validation.</p></section> : null}
      <section><h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-forest">Pricing and commission</h3><div className="grid gap-3 sm:grid-cols-2">
        {variants.length === 0 ? <label className="text-[10px] font-semibold text-muted">{foodMode?'Base price (PKR) *':'Your base price (PKR) *'}<input required type="number" min="0.01" step="0.01" value={price} onChange={e=>setPrice(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-line px-3 text-xs text-ink"/></label> : <div className="text-[10px] text-muted"><span className="font-semibold">{foodMode?'Portion price range':'Variant price range'}</span><p className="mt-2 font-bold text-ink">{variantPrices.length ? (Math.min(...variantPrices) === Math.max(...variantPrices) ? formatPKR(Math.min(...variantPrices)) : `${formatPKR(Math.min(...variantPrices))} – ${formatPKR(Math.max(...variantPrices))}`) : 'Enter a price for every option'}</p><small>{foodMode?'The lowest portion price is used to calculate the catalog display price.':'The lowest variant price is saved as the catalog price.'}</small></div>}
        <label className="text-[10px] font-semibold text-muted">Discount (%)<input type="number" min="0" max="100" step="0.01" value={discount} onChange={e=>setDiscount(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-line px-3 text-xs text-ink"/></label>
      </div><div className="mt-3 rounded-xl border border-sage-200 bg-sage-50 p-3 text-[10px]"><div className="flex justify-between gap-3"><strong>Price breakdown</strong><span>{commissionLoading?'Loading…':commission===null?'Not verified':commission+'% commission'}</span></div>{commissionError?<p className="mt-2 text-red-700">{commissionError}</p>:<><div className="mt-2 flex justify-between"><span>Your base price</span><strong>{formatPKR(base)}</strong></div><div className="mt-1 flex justify-between"><span>JTBazar commission</span><strong>+ {formatPKR(fee)}</strong></div><div className="mt-1 flex justify-between border-t border-sage-200 pt-2"><span>Customer price before discount</span><strong>{formatPKR(customerPrice)}</strong></div><div className="mt-1 flex justify-between"><span>Discount amount</span><strong>− {formatPKR(discountAmount)}</strong></div><div className="mt-1 flex justify-between border-t border-sage-200 pt-2"><span>Customer price after discount</span><strong>{formatPKR(customerPrice-discountAmount)}</strong></div></>}</div></section>
      {!foodMode&&<section><h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-forest">Private cost and profit</h3><div className="grid gap-3 sm:grid-cols-2">
        <label className="text-[10px] font-semibold text-muted">Supplier cost (private)<input type="number" min="0" step="0.01" value={supplierCost} onChange={e=>setSupplierCost(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-line px-3 text-xs text-ink"/></label>
        <label className="text-[10px] font-semibold text-muted">Fulfilment expense<input type="number" min="0" step="0.01" value={fulfilment} onChange={e=>setFulfilment(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-line px-3 text-xs text-ink"/></label>
        <label className="text-[10px] font-semibold text-muted">Minimum profit target<input type="number" min="0" step="0.01" value={minimumProfit} onChange={e=>setMinimumProfit(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-line px-3 text-xs text-ink"/></label>
        <label className="text-[10px] font-semibold text-muted">Shipping weight (grams)<input type="number" min="0" step="1" value={weight} onChange={e=>setWeight(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-line px-3 text-xs text-ink"/></label>
      </div><div className="mt-3 rounded-xl border border-line bg-cream-50 p-3 text-[10px]"><div className="flex justify-between"><span>Supplier + fulfilment cost</span><strong>{formatPKR(supplier+fulfilmentCost)}</strong></div><div className="mt-1 flex justify-between"><span>Estimated vendor profit before other expenses</span><strong>{formatPKR(profit)}</strong></div><p className="mt-2 text-[9px] text-muted">Profit = your base price − supplier cost − fulfilment expense. Minimum profit is a target, not an automatically guaranteed margin.</p></div></section>}
      {!product ? <section className="rounded-xl border border-line p-3"><h3 className="text-xs font-bold text-forest">Inventory tracking</h3><label className="mt-2 flex items-center gap-2 text-[10px]"><input type="checkbox" checked={trackInventory} onChange={e=>setTrackInventory(e.target.checked)}/> Track inventory for this listing</label><label className="mt-2 block text-[10px] font-semibold text-muted">Initial stock quantity<input type="number" min="0" step="1" value={initialStock} onChange={e=>setInitialStock(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-line px-3 text-xs text-ink"/></label></section> : null}
      <section><div className="mb-2 flex items-center justify-between gap-2"><h3 className="text-xs font-bold uppercase tracking-wider text-forest">{foodMode?'Portions and sizes':'Variants'}</h3><Button size="sm" variant="secondary" onClick={()=>{const id='new-'+crypto.randomUUID();setVariants(rows=>[...rows,{id,option_label:'Size',option_value:'',sku:variantCodeFrom(sku||codeFromName(name),'Size',''),price_override:null,attributes:{},quantity:0}])}}><Plus size={12}/> {foodMode?'Add portion':'Add variant'}</Button></div><p className="mb-3 text-[9px] text-muted">{foodMode?'Add portion sizes such as Small, Medium or Large. Every portion has its own required price and stock.':'Add options such as Size, Color or Material. Each variant requires its own price and stock. The SKU is created automatically from the product code and option.'}</p>{variants.map((row,index)=><div key={row.id??index} className="mb-2 grid grid-cols-1 gap-2 rounded-xl border border-line p-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-[9px] font-semibold text-muted">Option name<input value={row.option_label} onChange={e=>setVariants(rows=>rows.map((v,i)=>{if(i!==index)return v;const next={...v,option_label:e.target.value};return variantSkuManual[String(v.id)]?next:{...next,sku:variantCodeFrom(sku||codeFromName(name),next.option_label,v.option_value)}}))} className="mt-1 h-9 w-full rounded border border-line px-2 text-xs text-ink"/></label>
        <label className="text-[9px] font-semibold text-muted">Option value<input value={row.option_value} onChange={e=>setVariants(rows=>rows.map((v,i)=>{if(i!==index)return v;const next={...v,option_value:e.target.value};return variantSkuManual[String(v.id)]?next:{...next,sku:variantCodeFrom(sku||codeFromName(name),v.option_label,next.option_value)}}))} className="mt-1 h-9 w-full rounded border border-line px-2 text-xs text-ink"/></label>
        {!foodMode&&<label className="text-[9px] font-semibold text-muted">Variant SKU<input value={row.sku??''} onChange={e=>{const id=String(row.id);setVariantSkuManual(current=>({...current,[id]:true}));setVariants(rows=>rows.map((v,i)=>i===index?{...v,sku:e.target.value||null}:v))}} className="mt-1 h-9 w-full rounded border border-line px-2 text-xs text-ink"/></label>}
        <label className="text-[9px] font-semibold text-muted">Variant price (PKR) *<input required type="number" min="0.01" step="0.01" value={row.price_override??''} onChange={e=>setVariants(rows=>rows.map((v,i)=>i===index?{...v,price_override:e.target.value===''?null:Number(e.target.value)}:v))} className="mt-1 h-9 w-full rounded border border-line px-2 text-xs text-ink"/></label>
        <div className="flex items-end gap-2"><label className="flex-1 text-[9px] font-semibold text-muted">Stock<input type="number" min="0" step="1" value={row.quantity} onChange={e=>setVariants(rows=>rows.map((v,i)=>i===index?{...v,quantity:Number(e.target.value)}:v))} className="mt-1 h-9 w-full rounded border border-line px-2 text-xs text-ink"/></label><Button size="sm" variant="ghost" color="danger" onClick={()=>{const removed=variants[index];if(removed?.id&&!removed.id.startsWith('new-'))setRemovedVariants(current=>[...current,removed]);setVariants(rows=>rows.filter((_,i)=>i!==index))}}><X size={13}/></Button></div>
        <div className="min-w-0 text-[9px] font-semibold text-muted sm:col-span-2 lg:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>Variant image</span>
            {row.image_url ? <span className="flex items-center gap-2">
              <a href={row.image_url} target="_blank" rel="noreferrer" className="font-semibold text-sage-700 underline">View saved image</a>
              <button type="button" onClick={()=>setVariants(rows=>rows.map((v,i)=>i===index?{...v,image_url:null}:v))} className="font-semibold text-[#A14B38] underline">Remove</button>
            </span> : null}
          </div>
          {(variantImagePreviews[row.id ?? ''] || row.image_url) ? <a href={variantImagePreviews[row.id ?? ''] || row.image_url || '#'} target="_blank" rel="noreferrer" className="mt-2 block w-fit overflow-hidden rounded-lg border border-line bg-white"><img src={variantImagePreviews[row.id ?? ''] || row.image_url || ''} alt={`${row.option_value} variant`} className="h-20 w-20 object-cover"/></a> : <p className="mt-2 text-[9px] font-normal text-muted">No variant image selected.</p>}
          <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={e=>{const file=e.target.files?.[0];if(file&&file.size<=10*1024*1024)setVariantFiles(current=>({...current,[row.id??'']:file}));else if(file)setError('Variant images must be 10 MB or smaller.');e.target.value=''}} className="mt-1 block w-full text-[9px]"/>
          {variantFiles[row.id??''] ? <p className="mt-0.5 truncate text-[9px] font-normal text-sage-700">New image: {variantFiles[row.id??''].name}</p> : null}
        </div>
      </div>)}</section>
      <section><h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-forest">Product images ({imageCount}/8)</h3><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{existingImages.map(image=><div key={image.id} className="overflow-hidden rounded-lg border border-line"><img src={image.url} alt={image.alt_text??name} className="aspect-square w-full object-cover"/><p className="p-1 text-[8px] text-muted">{image.is_primary?'Primary image':'Saved image'}</p></div>)}{imageFiles.map((file,index)=><div key={file.name+index} className="relative overflow-hidden rounded-lg border border-line"><img src={imagePreviews[index]??''} alt={file.name} className="aspect-square w-full object-cover"/><button type="button" onClick={()=>setImageFiles(rows=>rows.filter((_,i)=>i!==index))} className="absolute right-1 top-1 rounded-full bg-white p-1"><X size={12}/></button></div>)}</div><label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-sage-400 p-3 text-[10px] font-semibold text-sage-700"><ImagePlus size={14}/> Add JPG / PNG / WebP / AVIF images<input type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif" disabled={imageCount>=8} onChange={e=>addImages(e.target.files)} className="hidden"/></label><p className="mt-1 text-[9px] text-muted">At least one image required. Maximum 8 total, 10 MB each. Existing images are retained when you add more.</p></section>
      <section><h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-forest">Description and SEO</h3><div className="grid gap-3"><label className="text-[10px] font-semibold text-muted">Short description<textarea maxLength={300} rows={2} value={shortDescription} onChange={e=>setShortDescription(e.target.value)} className="mt-1 w-full rounded-lg border border-line p-3 text-xs text-ink"/></label><label className="text-[10px] font-semibold text-muted">Full description<textarea rows={4} value={description} onChange={e=>setDescription(e.target.value)} className="mt-1 w-full rounded-lg border border-line p-3 text-xs text-ink"/></label>{!foodMode&&<><label className="text-[10px] font-semibold text-muted">Specifications (JSON array)<textarea rows={3} value={specifications} onChange={e=>setSpecifications(e.target.value)} className="mt-1 w-full rounded-lg border border-line p-3 font-mono text-[10px] text-ink"/></label><label className="text-[10px] font-semibold text-muted">Dimensions (JSON object)<textarea rows={3} value={dimensions} onChange={e=>setDimensions(e.target.value)} className="mt-1 w-full rounded-lg border border-line p-3 font-mono text-[10px] text-ink"/></label></>}<label className="text-[10px] font-semibold text-muted">SEO title<input value={seoTitle} onChange={e=>setSeoTitle(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-line px-3 text-xs text-ink"/></label><label className="text-[10px] font-semibold text-muted">SEO description<textarea rows={2} value={seoDescription} onChange={e=>setSeoDescription(e.target.value)} className="mt-1 w-full rounded-lg border border-line p-3 text-xs text-ink"/></label></div></section>
      <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4"><Button variant="secondary" onClick={onCancel} disabled={saving}>Cancel</Button><button type="submit" disabled={saving||commission===null||commissionLoading||loadingDetails} className="inline-flex h-9 items-center gap-2 rounded-lg bg-forest px-3 text-[10px] font-semibold text-white disabled:opacity-50">{saving?<LoaderCircle size={13} className="animate-spin"/>:<Package size={13}/>} {saving?'Saving…':product?'Save changes':'Submit listing'}</button></div>
    </form>}
  </Card>
}

export function MenuPage({ foodMode = false }: { foodMode?: boolean }) {
  const { user } = useVendorAuth()
  const [products,setProducts]=useState<VendorProduct[]>([])
  const [inventory,setInventory]=useState<InventoryRow[]>([])
  const [categories,setCategories]=useState<CategoryRow[]>([])
  const [images,setImages]=useState<Record<string,string>>({})
  const [deletionRequests,setDeletionRequests]=useState<Array<{product_id:string;status:string}>>([])
  const [loading,setLoading]=useState(true)
  const [refreshing,setRefreshing]=useState(false)
  const [actionId,setActionId]=useState<string|null>(null)
  const [error,setError]=useState('')
  const [search,setSearch]=useState('')
  const [categoryFilter,setCategoryFilter]=useState('all')
  const [moderation,setModeration]=useState('all')
  const [visibility,setVisibility]=useState('all')
  const [stockFilter,setStockFilter]=useState('all')
  const [sort,setSort]=useState('name_asc')
  const [page,setPage]=useState(0)
  const [pageSize,setPageSize]=useState(9)
  const [viewMode,setViewMode]=useState<'list'|'grid'>('list')
  const [editing,setEditing]=useState<VendorProduct|null>(null)
  const [creating,setCreating]=useState(false)
  const [deletionTarget,setDeletionTarget]=useState<VendorProduct|null>(null)
  const [deletionReason,setDeletionReason]=useState('')
  const [deleting,setDeleting]=useState(false)
  const [csvRows,setCsvRows]=useState<VendorCsvRow[]>([])
  const [csvErrors,setCsvErrors]=useState<string[]>([])
  const [csvBusy,setCsvBusy]=useState(false)

  const load=useCallback(async(quiet=false)=>{
    if(!user){setProducts([]);setInventory([]);setCategories([]);setImages({});setLoading(false);return}
    quiet?setRefreshing(true):setLoading(true);setError('')
    try{
      const [p,i,c,d]=await Promise.all([listVendorProducts(),listVendorInventory(),listVendorCategories(),listVendorProductDeletionRequests()])
      const foodProducts = p.filter(row => isFoodCategoryRow(c.find(category => category.id === row.category_id)))
      const visibleProducts = foodMode ? foodProducts : p
      setProducts(visibleProducts);setInventory(i as InventoryRow[]);setCategories(c);setDeletionRequests(d)
      setImages(await listVendorProductPrimaryImages(visibleProducts.map(row=>String(row.id))))
    }catch(cause){setError(cause instanceof Error?cause.message:'Your live product data could not be loaded.')}
    finally{setLoading(false);setRefreshing(false)}
  },[user?.id,foodMode])
  useEffect(()=>{void load()},[load])

  const categoryNames=useMemo(()=>new Map(categories.map(c=>[c.id,c.name])),[categories])
  const stockByProduct=useMemo(()=>{const map=new Map<string,number>();for(const row of inventory)map.set(row.product_id,(map.get(row.product_id)??0)+Number(row.quantity??0));return map},[inventory])
  const deletionByProduct=useMemo(()=>new Map(deletionRequests.map(row=>[row.product_id,row])),[deletionRequests])
  const filtered=useMemo(()=>{
    const q=search.trim().toLowerCase()
    const rows=products.filter(p=>{
      if(q&&![p.name,p.sku,p.slug,categoryNames.get(String(p.category_id??''))].some(v=>String(v??'').toLowerCase().includes(q)))return false
      if(categoryFilter!=='all'&&String(p.category_id)!==categoryFilter)return false
      if(moderation!=='all'&&String(p.moderation_status)!==moderation)return false
      if(visibility==='visible'&&p.vendor_hidden)return false
      if(visibility==='hidden'&&!p.vendor_hidden)return false
      const qty=stockByProduct.get(String(p.id))??0
      if(stockFilter==='in_stock'&&qty<=0)return false
      if(stockFilter==='out_of_stock'&&qty>0)return false
      if(stockFilter==='low_stock'&&(qty<=0||qty>(inventory.find(row=>row.product_id===p.id)?.low_stock_threshold??5)))return false
      return true
    })
    const priceOf=(row:VendorProduct)=>Number(row.vendor_base_price??row.price??0)
    const stockOf=(row:VendorProduct)=>stockByProduct.get(String(row.id))??0
    const sorters:Record<string,(a:VendorProduct,b:VendorProduct)=>number>={
      name_asc:(a,b)=>String(a.name).localeCompare(String(b.name)),
      name_desc:(a,b)=>String(b.name).localeCompare(String(a.name)),
      price_asc:(a,b)=>priceOf(a)-priceOf(b),
      price_desc:(a,b)=>priceOf(b)-priceOf(a),
      newest:(a,b)=>String(b.created_at??'').localeCompare(String(a.created_at??'')),
      stock_asc:(a,b)=>stockOf(a)-stockOf(b),
      stock_desc:(a,b)=>stockOf(b)-stockOf(a),
    }
    const sorter=sorters[sort]??sorters.name_asc
    return [...rows].sort((a,b)=>sorter(a,b)||String(a.name).localeCompare(String(b.name)))
  },[products,search,categoryFilter,moderation,visibility,stockFilter,categoryNames,stockByProduct,inventory,sort])

  const pageCount=Math.max(1,Math.ceil(filtered.length/pageSize))
  const currentPage=Math.min(page,pageCount-1)
  const visibleProducts=useMemo(()=>filtered.slice(currentPage*pageSize,currentPage*pageSize+pageSize),[filtered,currentPage,pageSize])

  const readCsv = async (file?: File) => {
    setCsvErrors([]); setCsvRows([])
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.csv') || file.size > 2 * 1024 * 1024) { setCsvErrors(['Choose a CSV file no larger than 2 MB.']); return }
    try {
      const parsed = parseCsv((await file.text()).replace(/^\uFEFF/, ''))
      if (parsed.length < 2 || parsed.length > 101) throw new Error('CSV must contain headers and 1–100 product rows.')
      const headers = parsed[0].map(x => x.trim().toLowerCase())
      if (new Set(headers).size !== headers.length) throw new Error('CSV contains duplicate column headers.')
      const required = ['name','sku','price']; const missing = required.filter(h => !headers.includes(h)); if (missing.length) throw new Error(`Missing required columns: ${missing.join(', ')}`)
      const badHeaders = headers.filter(h => !['name','sku','category','description','short_description','price','weight_grams','stock_quantity','food_metadata_json','variants_json'].includes(h))
      if (badHeaders.length) throw new Error(`Unsupported columns: ${badHeaders.join(', ')}`)
      const errors: string[] = []; const seen = new Set<string>();
      const rows = parsed.slice(1).map((cells, index) => {
        if (cells.length !== headers.length) errors.push(`Row ${index + 2}: column count does not match the header row.`)
        const value = (key: string) => cells[headers.indexOf(key)]?.trim() ?? ''
        const row = index + 2; const name = value('name'); const priceText = value('price'); let price = Number(priceText); const sku = value('sku'); const weightText = value('weight_grams'); const stockText=value('stock_quantity'); const foodMetadataText=value('food_metadata_json'); const variantsText=value('variants_json')
        if (name.length < 2 || !Number.isFinite(price) || price <= 0 || !sku) errors.push(`Row ${row}: name, SKU and positive price are required.`)
        if (sku && seen.has(sku.toLowerCase())) errors.push(`Row ${row}: duplicate SKU in this file.`); if (sku) seen.add(sku.toLowerCase())
        if (weightText && (!/^\d+$/.test(weightText) || Number(weightText) > 100000)) errors.push(`Row ${row}: weight_grams must be a whole number from 0 to 100000.`)
        if (stockText && (!/^\d+$/.test(stockText) || Number(stockText) > 1000000)) errors.push(`Row ${row}: stock_quantity must be a whole number from 0 to 1000000.`)
        if (foodMetadataText) { try { const parsed=JSON.parse(foodMetadataText); if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)) throw new Error(); } catch { errors.push(`Row ${row}: food_metadata_json must be a valid JSON object.`) } }
        if (variantsText) { try { const parsed=JSON.parse(variantsText); if(!Array.isArray(parsed)) throw new Error(); for(const variant of parsed){ if(!variant||typeof variant.option_label!=='string'||typeof variant.option_value!=='string'||!Number.isFinite(Number(variant.price_override))||Number(variant.price_override)<=0) throw new Error() } } catch { errors.push(`Row ${row}: variants_json must be a JSON array with option_label, option_value and positive price_override for every portion.`) } }
        if (!priceText && variantsText) { try { const parsed=JSON.parse(variantsText) as Array<{price_override:number}>; if(parsed.length && parsed.every(variant=>Number(variant.price_override)>0)) price=Math.min(...parsed.map(variant=>Number(variant.price_override))) } catch { /* Detailed JSON error is reported above. */ } }
        if (foodMode && (foodMetadataText || variantsText) && !value('category')) errors.push(`Row ${row}: category is required when importing food metadata or portions.`)
        const provided_fields: VendorCsvRow['provided_fields'] = []
        for (const field of ['category','description','short_description'] as const) if (headers.includes(field) && value(field)) provided_fields.push(field)
        if (weightText) provided_fields.push('weight_grams')
        if (stockText) provided_fields.push('stock_quantity')
        if (foodMetadataText) provided_fields.push('food_metadata_json')
        if (variantsText) provided_fields.push('variants_json')
        return { row, name, sku, ...(value('category') ? { category: value('category') } : {}), ...(value('description') ? { description: value('description') } : {}), ...(value('short_description') ? { short_description: value('short_description') } : {}), price, ...(weightText ? { weight_grams: Number(weightText) } : {}), ...(stockText ? { stock_quantity: Number(stockText) } : {}), ...(foodMetadataText ? { food_metadata_json: foodMetadataText } : {}), ...(variantsText ? { variants_json: variantsText } : {}), provided_fields }
      })
      setCsvRows(rows); setCsvErrors(errors)
    } catch (cause) { setCsvErrors([cause instanceof Error ? cause.message : 'CSV could not be parsed.']) }
  }
  const confirmCsv = async () => { setCsvBusy(true); try { const results = await importVendorProductsCsv(csvRows); const failures = results.filter(r => !r.ok); setCsvErrors(failures.map(r => `Row ${r.row}: ${r.message}`)); await load(true); if (!failures.length) setCsvRows([]); window.alert(`Import complete: ${results.filter(r=>r.action==='created').length} created, ${results.filter(r=>r.action==='updated').length} updated, ${failures.length} rejected.`) } catch (cause) { setCsvErrors([cause instanceof Error ? cause.message : 'Import failed.']) } finally { setCsvBusy(false) } }
  const exportCsv = async () => { setCsvBusy(true); try { let rows = await exportVendorProductsCsv(); const q=search.trim().toLowerCase(); rows=rows.filter(row=>(!foodMode||categories.some(category=>category.id===row.category_id&&isFoodCategoryRow(category)))&&(!q||[row.name,row.sku,row.category].some(v=>String(v??'').toLowerCase().includes(q)))&&(categoryFilter==='all'||row.category_id===categoryFilter)&&(moderation==='all'||row.moderation_status===moderation)&&(visibility==='all'||(visibility==='hidden')===Boolean(row.vendor_hidden))&&(stockFilter==='all'||(stockFilter==='in_stock'?Number(row.stock_quantity)>0:stockFilter==='out_of_stock'?Number(row.stock_quantity)<=0:Number(row.stock_quantity)>0&&Number(row.stock_quantity)<=Number(row.low_stock_threshold??5)))); downloadCsv(`jtbazar-${foodMode?'food-menu':'products'}-${new Date().toISOString().replace(/[:.]/g,'-')}.csv`, foodMode ? [['name','sku','category','description','short_description','price','food_metadata_json','variants_json'], ...rows.map(row => [row.name,row.sku,row.category,row.description,row.short_description,row.price,JSON.stringify(row.food_metadata??{}),JSON.stringify(row.variants??[])])] : [['name','sku','category','description','short_description','price','weight_grams','stock_quantity'], ...rows.map(row => [row.name,row.sku,row.category,row.description,row.short_description,row.price,row.weight_grams,row.stock_quantity])]) } catch (cause) { setError(cause instanceof Error ? cause.message : 'CSV export failed.') } finally { setCsvBusy(false) } }
  const resetPage=()=>setPage(0)

  const toggleVisibility=async(product:VendorProduct)=>{
    const id=String(product.id);setActionId(id);setError('')
    try{
      const updated=await setProductVisibility(id,!Boolean(product.vendor_hidden))
      setProducts(current=>current.map(row=>String(row.id)===id?updated as VendorProduct:row))
    }
    catch(cause){setError(cause instanceof Error?cause.message:'Product visibility could not be updated.')}
    finally{setActionId(null)}
  }
  const submitDeletion=async()=>{
    if(!deletionTarget||deletionReason.trim().length<3)return
    setDeleting(true);setError('')
    try{await requestVendorProductDeletion(String(deletionTarget.id),deletionReason);setDeletionTarget(null);setDeletionReason('');await load(true)}
    catch(cause){setError(cause instanceof Error?cause.message:'Deletion request could not be submitted.')}
    finally{setDeleting(false)}
  }
  const saveComplete=async()=>{setCreating(false);setEditing(null);await load(true)}

  const renderActions=(product:VendorProduct,compact=false)=>{
    const id=String(product.id)
    const hidden=Boolean(product.vendor_hidden)
    const approved=product.moderation_status==='approved'
    const request=deletionByProduct.get(id)
    return <div className={cx('flex flex-wrap items-center gap-1.5',compact&&'sm:justify-end')}>
      <Button size="sm" variant="secondary" onClick={()=>{setEditing(product);setCreating(false)}} aria-label={`Edit ${String(product.name)}`}><Pencil size={12}/> Edit</Button>
      <Button size="sm" variant="secondary" disabled={!approved||actionId===id} onClick={()=>void toggleVisibility(product)} aria-label={hidden?`Show ${String(product.name)}`:`Hide ${String(product.name)}`}>
        {actionId===id?<LoaderCircle size={12} className="animate-spin"/>:hidden?<Eye size={12}/>:<EyeOff size={12}/>} {hidden?'Show':'Hide'}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="text-[#A14B38] hover:bg-[#F9EAE6] hover:text-[#8A3C36]"
        disabled={request?.status==='pending'}
        onClick={()=>{setDeletionTarget(product);setDeletionReason('')}}
        aria-label={`Request removal for ${String(product.name)}`}
      >
        <Trash2 size={12}/> Request removal
      </Button>
    </div>
  }

  return <div className="space-y-4">
    <PageHeader eyebrow={<><Package size={12}/> {foodMode ? 'Daily food menu' : 'Product catalogue'}</>} title={foodMode ? 'Your menu, available today.' : 'Your products, your business.'} description={foodMode ? 'Create food listings, manage portions and quantity rules, and set daily availability.' : 'Create and edit your own listings, manage variants, pricing, images and moderation requests using existing vendor-authorized marketplace workflows. Switch between list and card views at any time.'} actions={<><Button variant="secondary" onClick={()=>void load(true)} disabled={loading||refreshing}>{refreshing?<LoaderCircle size={13} className="animate-spin"/>:<RefreshCw size={13}/>} Refresh</Button><><Button variant="secondary" onClick={()=>downloadCsv(foodMode?'jtbazar-food-menu-template.csv':'jtbazar-products-template.csv',foodMode? [['name','sku','category','description','short_description','price','food_metadata_json','variants_json'],['Chicken Biryani','FOOD-001','Food category','Rice, chicken and spices','Chicken biryani',650,JSON.stringify({ingredients:['Rice','Chicken'],allergens:[],dietary_labels:[],vegetarian_status:'non_vegetarian',spice_level:'medium',preparation_minutes:25,availability_schedule:{timezone:'Asia/Karachi',weekly:{monday:[{start:'11:00',end:'22:00'}]},date_overrides:[]}}),JSON.stringify([{option_label:'Portion',option_value:'Regular',price_override:650},{option_label:'Portion',option_value:'Large',price_override:950}])]]:[['name','sku','category','description','short_description','price','weight_grams'],['Example product','SKU-001','Category name','Product description','Short description',1000,500]])}><Download size={13}/> Template</Button><label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-[10px] font-semibold"><FileUp size={13}/> Import CSV<input type="file" accept=".csv,text/csv" className="hidden" onChange={e=>{void readCsv(e.target.files?.[0]);e.currentTarget.value=''}}/></label><Button variant="secondary" onClick={()=>void exportCsv()} disabled={csvBusy}><Download size={13}/> Export CSV</Button></><Button variant="primary" onClick={()=>{setEditing(null);setCreating(true)}}><Plus size={13}/> {foodMode ? 'Add menu item' : 'Add product'}</Button></>}/>
    {csvRows.length>0?<Card className="space-y-3 border border-line p-4"><div className="flex items-center justify-between"><strong className="text-xs">CSV preview · {csvRows.length} rows</strong><Button variant="ghost" onClick={()=>{setCsvRows([]);setCsvErrors([])}}><X size={13}/></Button></div><p className="text-[10px] text-muted">{csvRows.filter(r=>r.sku&&products.some(p=>String(p.sku??'').toLowerCase()===r.sku!.toLowerCase())).length} matching vendor SKUs will update; the rest will be created. Imports set new stock to zero and send edited listings through review.</p><div className="max-h-40 overflow-auto text-[10px]">{csvRows.slice(0,8).map(r=><div key={r.row} className="border-t border-line py-1">Row {r.row}: {r.name} · {r.sku||'no SKU'} · PKR {r.price}</div>)}</div>{csvErrors.map((message,i)=><p key={i} className="text-[10px] text-red-700">{message}</p>)}<Button variant="primary" disabled={csvBusy||csvErrors.length>0} onClick={()=>void confirmCsv()}>{csvBusy?'Importing…':'Confirm import'}</Button></Card>:null}
    {error?<Card className="border border-red-200 bg-red-50 p-3 text-[10px] text-red-800">{error}</Card>:null}
    {creating||editing?<ProductEditor key={editing?.id??'new'} product={editing} categories={categories} foodMode={foodMode} onCancel={()=>{setCreating(false);setEditing(null)}} onSaved={saveComplete}/>:<>
      <Card className="grid grid-cols-2 divide-x divide-y divide-line overflow-hidden sm:grid-cols-4 sm:divide-y-0">
        {[['Total listings',products.length],['Approved',products.filter(p=>p.moderation_status==='approved').length],['Under review',products.filter(p=>p.moderation_status==='pending_review').length],['Deletion requests',deletionRequests.filter(r=>r.status==='pending').length]].map(([label,value])=><div key={String(label)} className="p-4"><p className="font-display text-xl font-semibold text-forest tabular">{loading?'—':value}</p><p className="mt-1 text-[9px] font-semibold uppercase tracking-wider text-muted">{label}</p></div>)}
      </Card>
      <Card className="p-3"><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-7">
        <label className="relative sm:col-span-2 xl:col-span-1"><Search size={13} className="absolute left-3 top-3 text-muted"/><input value={search} onChange={e=>{setSearch(e.target.value);resetPage()}} placeholder="Search name, SKU, slug…" className="h-9 w-full rounded-lg border border-line pl-8 pr-2 text-[10px]"/></label>
        <select value={categoryFilter} onChange={e=>{setCategoryFilter(e.target.value);resetPage()}} className="h-9 rounded-lg border border-line bg-white px-2 text-[10px]"><option value="all">All categories</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select value={moderation} onChange={e=>{setModeration(e.target.value);resetPage()}} className="h-9 rounded-lg border border-line bg-white px-2 text-[10px]"><option value="all">All approval statuses</option><option value="approved">Approved</option><option value="pending_review">Under review</option><option value="rejected">Rejected</option></select>
        <select value={visibility} onChange={e=>{setVisibility(e.target.value);resetPage()}} className="h-9 rounded-lg border border-line bg-white px-2 text-[10px]"><option value="all">All visibility</option><option value="visible">Visible</option><option value="hidden">Hidden</option></select>
        <select value={stockFilter} onChange={e=>{setStockFilter(e.target.value);resetPage()}} className="h-9 rounded-lg border border-line bg-white px-2 text-[10px]"><option value="all">All stock levels</option><option value="in_stock">In stock</option><option value="low_stock">Low stock</option><option value="out_of_stock">Out of stock</option></select>
        <select aria-label="Sort products" value={sort} onChange={e=>{setSort(e.target.value);resetPage()}} className="h-9 rounded-lg border border-line bg-white px-2 text-[10px]"><option value="name_asc">Sort: Name A–Z</option><option value="name_desc">Sort: Name Z–A</option><option value="price_asc">Sort: Price low to high</option><option value="price_desc">Sort: Price high to low</option><option value="newest">Sort: Newest first</option><option value="stock_asc">Sort: Stock low to high</option><option value="stock_desc">Sort: Stock high to low</option></select>
        <div className="flex items-center justify-end gap-1 rounded-lg border border-line bg-white p-0.5" role="group" aria-label="Product view">
          <Button size="sm" variant={viewMode==='list'?'soft':'ghost'} onClick={()=>setViewMode('list')} aria-label="List view" title="List view"><List size={13}/></Button>
          <Button size="sm" variant={viewMode==='grid'?'soft':'ghost'} onClick={()=>setViewMode('grid')} aria-label="Card view" title="Card view"><LayoutGrid size={13}/></Button>
        </div>
      </div></Card>
      {loading ? (
        <Card className="flex justify-center p-10 text-xs text-muted"><LoaderCircle size={15} className="mr-2 animate-spin" />Loading live products…</Card>
      ) : filtered.length === 0 ? (
        <Card className="p-10 text-center"><Package size={24} className="mx-auto text-muted" /><p className="mt-2 text-xs font-semibold text-ink">{products.length ? 'No products match these filters' : 'No products found'}</p><p className="mt-1 text-[9px] text-muted">Create a listing or adjust your filters.</p></Card>
      ) : viewMode === 'list' ? (
        <div className="space-y-2">
          {visibleProducts.map(product => {
            const id = String(product.id)
            const hidden = Boolean(product.vendor_hidden)
            const qty = stockByProduct.get(id) ?? 0
            const request = deletionByProduct.get(id)
            return (
              <article key={id} className="flex flex-col gap-3 rounded-xl border border-line bg-white p-3 shadow-card sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={() => { setEditing(product); setCreating(false) }}
                  className="group relative h-16 w-16 flex-none overflow-hidden rounded-lg border border-line bg-cream-50 sm:h-[68px] sm:w-[68px]"
                  aria-label={`Edit ${String(product.name)}`}
                >
                  {images[id] ? <img src={images[id]} alt={String(product.name)} className="h-full w-full object-cover" /> : <Package size={22} className="absolute inset-0 m-auto text-muted" />}
                  <span className="absolute inset-0 grid place-items-center bg-forest/0 text-white opacity-0 transition group-hover:bg-forest/45 group-hover:opacity-100"><Pencil size={15} /></span>
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={moderationTone(product.moderation_status)}>{String(product.moderation_status ?? 'not submitted').replaceAll('_', ' ')}</Badge>
                    {hidden ? <Badge tone="amber">Hidden</Badge> : null}
                    {request ? <Badge tone="outline">Deletion: {request.status}</Badge> : null}
                  </div>
                  <h3 className="mt-1.5 truncate font-display text-sm font-semibold text-ink">{String(product.name)}</h3>
                  <p className="mt-0.5 truncate text-[9px] text-muted">{categoryNames.get(String(product.category_id ?? '')) ?? 'Uncategorized'} · SKU: {String(product.sku ?? '—')}</p>
                </div>
                <div className="shrink-0 sm:min-w-[110px] sm:text-right">
                  <p className="font-display text-sm font-semibold text-forest">{formatPKR(Number(product.vendor_base_price ?? product.price ?? 0))}</p>
                  <p className="mt-0.5 text-[9px] text-muted"><strong className="text-ink">{qty}</strong> in stock</p>
                </div>
                <div className="border-t border-line pt-3 sm:border-l sm:border-t-0 sm:pl-3 sm:pt-0">{renderActions(product, true)}</div>
              </article>
            )
          })}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visibleProducts.map(product => {
            const id = String(product.id)
            const hidden = Boolean(product.vendor_hidden)
            const qty = stockByProduct.get(id) ?? 0
            const request = deletionByProduct.get(id)
            return (
              <article key={id} className="overflow-hidden rounded-2xl border border-line bg-white shadow-card">
                <div className="relative h-32 sm:h-36">
                  {images[id] ? <img src={images[id]} alt={String(product.name)} className="h-full w-full object-cover" /> : <div className="grid h-full w-full place-items-center bg-cream-50"><Package size={26} className="text-muted" /></div>}
                  <div className="absolute left-2 top-2 flex flex-wrap gap-1">
                    <Badge tone={moderationTone(product.moderation_status)}>{String(product.moderation_status ?? 'not submitted').replaceAll('_', ' ')}</Badge>
                    {hidden ? <Badge tone="amber">Hidden</Badge> : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => { setEditing(product); setCreating(false) }}
                    className="absolute right-2 top-2 inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/70 bg-white/95 px-2.5 text-[10px] font-semibold text-forest shadow-sm transition hover:bg-white"
                    aria-label={`Edit ${String(product.name)}`}
                  >
                    <Pencil size={12} /> Edit
                  </button>
                </div>
                <div className="p-4">
                  <p className="text-[8px] font-semibold uppercase tracking-wider text-sage-700">{categoryNames.get(String(product.category_id ?? '')) ?? 'Uncategorized'}</p>
                  <h3 className="mt-1 font-display text-sm font-semibold text-ink">{String(product.name)}</h3>
                  <p className="mt-1 truncate text-[9px] text-muted">SKU: {String(product.sku ?? '—')}</p>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <strong className="font-display text-base text-forest">{formatPKR(Number(product.vendor_base_price ?? product.price ?? 0))}</strong>
                    <span className="text-right text-[10px]"><strong>{qty}</strong><span className="block text-[8px] text-muted">in stock</span></span>
                  </div>
                  {request ? <p className="mt-2 text-[9px] text-amber-700">Deletion request: {request.status}</p> : null}
                  <div className="mt-3 rounded-xl border-t border-line bg-cream-50/70 px-2 py-2.5">{renderActions(product)}</div>
                </div>
              </article>
            )
          })}
        </div>
      )}
       {!loading&&filtered.length>0?<Card className="flex flex-wrap items-center justify-between gap-3 p-3">
         <p className="text-[10px] text-muted">Showing {currentPage*pageSize+1}–{Math.min((currentPage+1)*pageSize,filtered.length)} of {filtered.length} products</p>
         <div className="flex flex-wrap items-center gap-2">
           <label className="text-[10px] text-muted">Per page<select aria-label="Products per page" value={pageSize} onChange={e=>{setPageSize(Number(e.target.value));setPage(0)}} className="ml-2 h-8 rounded-lg border border-line bg-white px-2 text-[10px]"><option value={9}>9</option><option value={12}>12</option><option value={24}>24</option></select></label>
           <Button size="sm" variant="secondary" disabled={currentPage<=0} onClick={()=>setPage(current=>Math.max(0,current-1))}>Previous</Button>
           <span className="text-[10px] font-semibold text-ink">Page {currentPage+1} of {pageCount}</span>
           <Button size="sm" variant="secondary" disabled={currentPage>=pageCount-1} onClick={()=>setPage(current=>Math.min(pageCount-1,current+1))}>Next</Button>
         </div>
       </Card>:null}
    </>}
    {deletionTarget?<div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"><Card className="w-full max-w-md p-5"><div className="flex items-center justify-between"><h2 className="font-display text-base font-semibold text-forest">Request product deletion</h2><Button size="sm" variant="ghost" onClick={()=>setDeletionTarget(null)}><X size={14}/></Button></div><p className="mt-2 text-xs text-muted">{deletionTarget.name}</p><label className="mt-4 block text-[10px] font-semibold text-muted">Reason for deletion<textarea rows={4} minLength={3} value={deletionReason} onChange={e=>setDeletionReason(e.target.value)} className="mt-1 w-full rounded-lg border border-line p-3 text-xs text-ink"/></label><p className="mt-2 text-[9px] text-muted">The listing is not deleted automatically. JTBazar Admin must review and approve this request.</p><div className="mt-4 flex justify-end gap-2"><Button variant="secondary" onClick={()=>setDeletionTarget(null)}>Cancel</Button><Button variant="primary" disabled={deleting||deletionReason.trim().length<3} onClick={()=>void submitDeletion()}>{deleting?<LoaderCircle size={12} className="animate-spin"/>:'Submit request'}</Button></div></Card></div>:null}
  </div>
}
