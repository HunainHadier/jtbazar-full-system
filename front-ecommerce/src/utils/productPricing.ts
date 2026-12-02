import type { ProductVariant } from '../types/product'

export interface VariantPriceRange {
  min: number
  max: number
  originalMin: number
  originalMax: number
}

export function getVariantPriceRange(variants: ProductVariant[]): VariantPriceRange | null {
  const priced = variants.filter((variant) => Number.isFinite(variant.price) && Number(variant.price) > 0)
  if (!priced.length) return null
  const prices = priced.map((variant) => Number(variant.price))
  const originalPrices = priced.map((variant) => Number.isFinite(variant.originalPrice) && Number(variant.originalPrice) > 0
    ? Number(variant.originalPrice)
    : Number(variant.price))
  return {
    min: Math.min(...prices),
    max: Math.max(...prices),
    originalMin: Math.min(...originalPrices),
    originalMax: Math.max(...originalPrices),
  }
}
