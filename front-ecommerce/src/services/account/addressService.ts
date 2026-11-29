import { apiDelete, apiGet, apiPost, apiPut } from '../../lib/apiClient'
import { isValidPakistaniMobile, normalizePakistaniMobile } from '../../utils/contactValidation'

export interface SavedAddress {
  id: string
  recipient_name: string
  phone: string
  address_line_1: string
  address_line_2: string | null
  city: string
  province: string | null
  postal_code: string | null
  delivery_instructions: string | null
  location_label: string | null
  latitude: number | null
  longitude: number | null
  is_default: boolean
}

export interface AddressInput {
  recipient_name: string
  phone: string
  address_line_1: string
  address_line_2: string | null
  city: string
  province: string | null
  postal_code: string | null
  delivery_instructions: string | null
  location_label?: string | null
  latitude?: number | null
  longitude?: number | null
  is_default: boolean
}

function payload(input: AddressInput) {
  if (!isValidPakistaniMobile(input.phone)) throw new Error('Enter exactly 03001234567 or +923001234567.')
  return { ...input, phone: normalizePakistaniMobile(input.phone) }
}

export async function listMyAddresses(): Promise<SavedAddress[]> {
  const response = await apiGet<{ addresses: SavedAddress[] }>('/customer/addresses')
  return response.addresses
}

export async function createAddress(input: AddressInput): Promise<SavedAddress> {
  const response = await apiPost<{ address: SavedAddress }>('/customer/addresses', payload(input))
  return response.address
}

export async function updateAddress(id: string, input: AddressInput): Promise<SavedAddress> {
  const response = await apiPut<{ address: SavedAddress }>(`/customer/addresses/${encodeURIComponent(id)}`, payload(input))
  return response.address
}

export async function setDefaultAddress(id: string): Promise<void> {
  await apiPost(`/customer/addresses/${encodeURIComponent(id)}/default`)
}

export async function deleteAddress(id: string): Promise<void> {
  await apiDelete(`/customer/addresses/${encodeURIComponent(id)}`)
}
