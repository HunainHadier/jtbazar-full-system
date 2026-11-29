/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string
  readonly VITE_SITE_URL?: string
  readonly VITE_GEOCODER_REVERSE_ENDPOINT?: string
  readonly VITE_GEOCODER_SEARCH_ENDPOINT?: string
  readonly VITE_GEOCODER_API_KEY?: string
  readonly VITE_VENDOR_DASHBOARD_URL?: string
  readonly VITE_RECONCILED_RPCS_ENABLED?: string
}
