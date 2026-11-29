import { API_BASE_URL, apiDelete, apiGet, apiPost } from './apiClient'

const ORIGIN = API_BASE_URL.replace(/\/api\/v1$/, '')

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

export async function uploadImage(input: {
  bucket: 'customer-avatars' | 'vendor-documents' | 'complaint-evidence'
  key: string
  file: File
}): Promise<string> {
  const base64 = await fileToBase64(input.file)
  const response = await apiPost<{ url: string }>('/customer/uploads', {
    bucket: input.bucket,
    key: input.key,
    mimeType: input.file.type,
    base64,
  })
  return response.url
}

export async function removeUpload(bucket: string, key: string): Promise<void> {
  const query = new URLSearchParams({ bucket, key })
  await apiDelete(`/customer/uploads?${query.toString()}`)
}

export async function getSignedFileUrl(bucket: 'customer-avatars' | 'vendor-documents' | 'complaint-evidence', path: string): Promise<string | null> {
  try {
    const query = new URLSearchParams({ bucket, path })
    const response = await apiGet<{ url: string }>(`/customer/file-url?${query.toString()}`)
    return publicFileUrl(response.url)
  } catch {
    return null
  }
}
