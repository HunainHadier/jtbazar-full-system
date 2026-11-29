import { API_BASE_URL, apiDelete, apiGet, apiPost } from './apiClient'

const ORIGIN = API_BASE_URL.replace(/\/api\/v1$/, '')

export type VendorBucket = 'shop-images' | 'product-images' | 'vendor-documents' | 'complaint-evidence'

export async function fileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  const chunkSize = 0x8000
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize))
  }
  return btoa(binary)
}

export function publicFileUrl(path: string | null | undefined): string | null {
  if (!path) return null
  if (/^https?:\/\//i.test(path)) return path
  if (path.startsWith('/files/')) return `${ORIGIN}${path}`
  return `${ORIGIN}/files/${path.replace(/^\/+/, '')}`
}

export async function uploadVendorFile(input: {
  bucket: VendorBucket
  key: string
  file: File
}): Promise<{ url: string; path: string; bucket: string }> {
  const base64 = await fileToBase64(input.file)
  return apiPost('/vendor/uploads', {
    bucket: input.bucket,
    key: input.key,
    mime_type: input.file.type || (input.key.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
    base64,
  })
}

export async function removeVendorFile(bucket: VendorBucket, key: string): Promise<void> {
  const query = new URLSearchParams({ bucket, key })
  await apiDelete(`/vendor/uploads?${query.toString()}`)
}

export async function getVendorSignedFileUrl(bucket: VendorBucket, path: string): Promise<string | null> {
  try {
    const query = new URLSearchParams({ bucket, path })
    const response = await apiGet<{ url: string }>(`/vendor/file-url?${query.toString()}`)
    return publicFileUrl(response.url)
  } catch {
    return null
  }
}
