import { apiGet } from '../../lib/apiClient'

export interface ProductCampaign {
  id: string
  name: string
  campaign_type: 'flash_sale' | 'bogo' | 'bundle' | 'seasonal' | 'custom'
  display_title: string
  description: string | null
  discount_percent: number
  buy_quantity: number
  get_quantity: number
  bundle_price: number | null
  starts_at: string | null
  ends_at: string | null
  product_ids: string[]
}

interface CampaignApiRow {
  id: string
  name: string
  campaignType: string
  displayTitle: string
  description: string | null
  discountPercent: number
  buyQuantity: number
  getQuantity: number
  bundlePrice: number | null
  startsAt: string | null
  endsAt: string | null
  productIds: string[]
}

let campaignsCache: { expiresAt: number; items: ProductCampaign[] } | null = null
let campaignsRequest: Promise<ProductCampaign[]> | null = null

export async function fetchActiveProductCampaigns(): Promise<ProductCampaign[]> {
  if (campaignsCache && campaignsCache.expiresAt > Date.now()) return campaignsCache.items
  if (campaignsRequest) return campaignsRequest
  campaignsRequest = (async () => {
    const response = await apiGet<{ campaigns: CampaignApiRow[] }>('/catalog/campaigns', { auth: false })
    return response.campaigns.map((campaign) => ({
      id: campaign.id,
      name: campaign.name,
      campaign_type: campaign.campaignType as ProductCampaign['campaign_type'],
      display_title: campaign.displayTitle,
      description: campaign.description,
      discount_percent: campaign.discountPercent,
      buy_quantity: campaign.buyQuantity,
      get_quantity: campaign.getQuantity,
      bundle_price: campaign.bundlePrice,
      starts_at: campaign.startsAt,
      ends_at: campaign.endsAt,
      product_ids: campaign.productIds,
    }))
  })()
  try {
    const items = await campaignsRequest
    campaignsCache = { items, expiresAt: Date.now() + 15000 }
    return items
  } finally { campaignsRequest = null }
}
