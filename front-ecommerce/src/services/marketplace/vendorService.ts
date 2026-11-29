import { ApiRequestError, apiGet, apiPost, apiPut } from '../../lib/apiClient'
import { requireCurrentUser, requireUserId } from '../../lib/authSession'
import { getSignedFileUrl, removeUpload, uploadImage } from '../../lib/upload'
import type { Database } from '../../types/database'

export type SellerProfile = Database['public']['Tables']['seller_profiles']['Row']

export interface VendorShopInput {
  shop_name: string
  slug: string
  description: string
  current_address?: string
  complete_address?: string
  contact_email: string | null
  phone: string | null
  shop_image_url?: string | null
  shop_lat?: number | null
  shop_lng?: number | null
  shop_location_label?: string
  show_shop_on_map?: boolean
  vendor_type?: string
  business_type?: 'individual_seller' | 'retail_store' | 'restaurant' | 'grocery_store' | 'bakery' | 'cafe'
  owner_full_name?: string
  cnic_number?: string
  cnic_front_path?: string | null
  cnic_back_path?: string | null
  shop_location_text?: string
}

function assertError(error: unknown): never {
  if (error instanceof ApiRequestError) {
    if (error.code === 'DUPLICATE_VALUE') {
      const message = error.message.toLowerCase()
      if (message.includes('shop url') || message.includes('slug')) {
        throw new Error('This shop URL is already in use. Please choose a different shop name.')
      }
      throw new Error('This shop name is already in use. Please choose a different shop name.')
    }
    throw new Error(error.message)
  }
  throw error instanceof Error ? error : new Error(String(error))
}

export async function removeVendorDocument(path: string): Promise<void> {
  const userId = requireUserId()
  if (!path.startsWith(`${userId}/`)) throw new Error('You can only remove your own documents.')
  await removeUpload('vendor-documents', path)
}

export async function uploadVendorCnicImage(file: File, side: 'cnic-front' | 'cnic-back'): Promise<string> {
  if (file.size > 10 * 1024 * 1024) throw new Error('CNIC images must be 10 MB or smaller.')
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('CNIC images must be JPG, PNG or WebP.')
  const userId = requireUserId()
  const ext = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1]
  const path = `${userId}/${side}-${Date.now()}-${crypto.randomUUID()}.${ext}`
  await uploadImage({ bucket: 'vendor-documents', key: path, file })
  return path
}

export async function getOwnSellerDocumentUrls(paths: {
  cnicFront?: string | null
  cnicBack?: string | null
  verification?: string | null
}): Promise<{ cnicFront: string | null; cnicBack: string | null; verification: string | null }> {
  const [cnicFront, cnicBack, verification] = await Promise.all([
    paths.cnicFront ? getSignedFileUrl('vendor-documents', paths.cnicFront) : null,
    paths.cnicBack ? getSignedFileUrl('vendor-documents', paths.cnicBack) : null,
    paths.verification ? getSignedFileUrl('vendor-documents', paths.verification) : null,
  ])
  return { cnicFront, cnicBack, verification }
}

type OwnProfileCache = { userId: string; value: SellerProfile | null; at: number }
type OwnProfilePending = { userId: string; promise: Promise<SellerProfile | null> }

const OWN_PROFILE_TTL_MS = 30_000
let ownProfileCache: OwnProfileCache | null = null
let ownProfilePending: OwnProfilePending | null = null

export function clearOwnSellerProfileCache() {
  ownProfileCache = null
  ownProfilePending = null
}

function sellerPayload(input: VendorShopInput & { current_address: string; complete_address: string; document_path?: string | null }) {
  return {
    shop_name: input.shop_name,
    slug: input.slug,
    description: input.description,
    current_address: input.current_address,
    complete_address: input.complete_address,
    contact_email: String(input.contact_email ?? '').trim().toLowerCase(),
    phone: input.phone ?? null,
    ...(input.shop_image_url !== undefined ? { shop_image_url: input.shop_image_url } : {}),
    ...(input.shop_lat !== undefined ? { shop_lat: input.shop_lat } : {}),
    ...(input.shop_lng !== undefined ? { shop_lng: input.shop_lng } : {}),
    ...(input.shop_location_label !== undefined ? { shop_location_label: input.shop_location_label } : {}),
    ...(input.show_shop_on_map !== undefined ? { show_shop_on_map: input.show_shop_on_map } : {}),
    document_path: input.document_path ?? null,
    vendor_type: input.vendor_type ?? null,
    business_type: input.business_type ?? 'individual_seller',
    owner_full_name: input.owner_full_name ?? null,
    cnic_number: input.cnic_number ?? null,
    cnic_front_path: input.cnic_front_path ?? null,
    cnic_back_path: input.cnic_back_path ?? null,
    shop_location_text: input.shop_location_text ?? null,
  }
}

export async function getOwnSellerProfile(userId?: string): Promise<SellerProfile | null> {
  const current = requireCurrentUser()
  const resolvedUserId = userId ?? current.id
  if (resolvedUserId !== current.id) return null
  if (ownProfileCache?.userId === resolvedUserId && Date.now() - ownProfileCache.at < OWN_PROFILE_TTL_MS) return ownProfileCache.value
  if (ownProfilePending?.userId === resolvedUserId) return ownProfilePending.promise
  const promise = (async () => {
    try {
      const response = await apiGet<{ profile: SellerProfile | null }>('/customer/seller-profile')
      return response.profile
    } catch {
      return null
    }
  })()
  ownProfilePending = { userId: resolvedUserId, promise }
  try {
    const value = await promise
    ownProfileCache = { userId: resolvedUserId, value, at: Date.now() }
    return value
  } finally {
    if (ownProfilePending?.promise === promise) ownProfilePending = null
  }
}

export async function applyAsSeller(
  input: VendorShopInput & { current_address: string; complete_address: string; document_path?: string | null },
): Promise<SellerProfile> {
  const user = requireCurrentUser()
  const accountEmail = (user.email ?? '').trim().toLowerCase()
  if (!accountEmail || !user.email_confirmed_at) {
    throw new Error('Verify your JTBazar account email before applying as a seller.')
  }
  if ((input.contact_email ?? '').trim().toLowerCase() !== accountEmail) {
    throw new Error('Seller application email must match the email address of your signed-in JTBazar account.')
  }
  const existing = await getOwnSellerProfile(user.id)
  if (existing) {
    throw new Error(`A seller application already exists with status: ${existing.status}. Open your seller application to review or update it.`)
  }
  try {
    const response = await apiPost<{ profile: SellerProfile }>('/customer/seller-profile', sellerPayload(input))
    clearOwnSellerProfileCache()
    return response.profile
  } catch (cause) {
    assertError(cause)
  }
}

export async function updateOwnShop(input: VendorShopInput & { document_path?: string | null }): Promise<SellerProfile> {
  const user = requireCurrentUser()
  const accountEmail = (user.email ?? '').trim().toLowerCase()
  if (!accountEmail || !user.email_confirmed_at) {
    throw new Error('Verify your JTBazar account email before updating seller details.')
  }
  if ((input.contact_email ?? '').trim().toLowerCase() !== accountEmail) {
    throw new Error('Seller contact email must match the email address of your signed-in JTBazar account.')
  }
  try {
    const response = await apiPut<{ profile: SellerProfile }>('/customer/seller-profile', sellerPayload({
      ...input,
      current_address: input.current_address ?? '',
      complete_address: input.complete_address ?? '',
    }))
    clearOwnSellerProfileCache()
    return response.profile
  } catch (cause) {
    assertError(cause)
  }
}

export async function resubmitSellerApplication(): Promise<SellerProfile> {
  try {
    const response = await apiPost<{ profile: SellerProfile }>('/customer/seller-profile/resubmit')
    clearOwnSellerProfileCache()
    return response.profile
  } catch (cause) {
    assertError(cause)
  }
}
