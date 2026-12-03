export interface CartLine {
  productId: string
  quantity: number
  variantId?: string
  variantLabel?: string
  foodConfiguration?: { selections: Array<{ group_id: string; option_ids: string[] }>; special_instructions?: string }
}

export interface EnrichedCartLine extends CartLine {
  name: string
  slug: string
  image: string
  unitPrice: number
  currency: 'PKR'
  isPublished: boolean
  availabilityStatus: 'unavailable' | 'out-of-stock'
  lineTotal: number
}
