import { apiGet } from '../../lib/apiClient'
import { DEFAULT_SUPPORT_EMAIL, STORE_NAME } from '../../config/store'

export interface StoreSettings {
  storeName: string
  supportEmail: string | null
  supportPhone: string | null
  supportWhatsapp: string | null
  deliveryFee: number
  freeDeliveryEnabled: boolean
  additionalDeliveryFee: number
  codEnabled: boolean
  returnWindowDays: number
}

export const FALLBACK_STORE_SETTINGS: StoreSettings = {
  storeName: STORE_NAME,
  supportEmail: DEFAULT_SUPPORT_EMAIL,
  supportPhone: null,
  supportWhatsapp: null,
  deliveryFee: 250,
  freeDeliveryEnabled: false,
  additionalDeliveryFee: 0,
  codEnabled: true,
  returnWindowDays: 7,
}

let settingsPromise: Promise<StoreSettings> | null = null

async function fetchStoreSettings(): Promise<StoreSettings> {
  const response = await apiGet<{ settings: StoreSettings }>('/catalog/store-settings', { auth: false })
  return response.settings
}

export function loadStoreSettings(): Promise<StoreSettings> {
  if (!settingsPromise) {
    settingsPromise = fetchStoreSettings().catch(() => FALLBACK_STORE_SETTINGS)
  }
  return settingsPromise
}

export function invalidateStoreSettings() {
  settingsPromise = null
}
