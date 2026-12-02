import { apiGet, apiPost } from '../../lib/apiClient'
import { requireCurrentUser } from '../../lib/authSession'
import { publicFileUrl, removeUpload, uploadImage } from '../../lib/upload'
import { isValidPakistaniMobile, normalizePakistaniMobile } from '../../utils/contactValidation'

const BUCKET = 'customer-avatars'
const MAX_BYTES = 5 * 1024 * 1024
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

function previousPath(url: string | null, userId: string): string | null {
  if (!url) return null
  const marker = `/files/${BUCKET}/`
  let key: string | null = null
  if (url.startsWith(marker)) {
    key = url.slice(marker.length)
  } else {
    try {
      const path = new URL(url).pathname
      const index = path.indexOf(marker)
      if (index >= 0) key = decodeURIComponent(path.slice(index + marker.length))
    } catch {
      return null
    }
  }
  if (!key) return null
  // Storage keys are `<userId>/<filename>`. Never let cleanup target another
  // account or a nested path.
  if (!key.startsWith(`${userId}/`)) return null
  const rest = key.slice(userId.length + 1)
  if (!rest || rest.includes('/') || rest.includes('..') || rest.includes('\\')) return null
  return key
}

export async function saveMyProfile(input: { fullName: string; phone: string; avatarFile?: File | null }) {
  const user = requireCurrentUser()
  const fullName = input.fullName.trim()
  const phone = input.phone.trim()
  if (phone && !isValidPakistaniMobile(phone)) throw new Error('Enter exactly 03001234567 or +923001234567.')
  if (!fullName || fullName.length > 120) throw new Error('Enter a name of up to 120 characters.')
  if (phone.length > 30) throw new Error('Phone number must be 30 characters or fewer.')

  const current = await apiGet<{ profile: { avatar_url: string | null } }>('/account/profile')
  let uploadedKey: string | null = null
  try {
    let avatarUrl: string | undefined
    if (input.avatarFile) {
      if (!TYPES.has(input.avatarFile.type)) throw new Error('Choose a JPG, PNG or WebP image.')
      if (input.avatarFile.size > MAX_BYTES) throw new Error('Profile photo must be 5 MB or smaller.')
      const ext = input.avatarFile.type === 'image/jpeg' ? 'jpg' : input.avatarFile.type === 'image/png' ? 'png' : 'webp'
      uploadedKey = `${user.id}/${crypto.randomUUID()}.${ext}`
      const uploadedUrl = publicFileUrl(await uploadImage({ bucket: BUCKET, key: uploadedKey, file: input.avatarFile }))
      if (uploadedUrl) avatarUrl = uploadedUrl
    }
    await apiPost('/account/profile', {
      fullName,
      phone: phone ? normalizePakistaniMobile(phone) : null,
      ...(avatarUrl ? { avatarUrl } : {}),
    })
    const oldPath = previousPath(current.profile.avatar_url, user.id)
    // Old-avatar cleanup is best-effort. A storage hiccup must never turn a
    // successful profile save into an error or delete the new upload in catch.
    if (uploadedKey && oldPath && oldPath !== uploadedKey) {
      await removeUpload(BUCKET, oldPath).catch(() => undefined)
    }
  } catch (cause) {
    if (uploadedKey) await removeUpload(BUCKET, uploadedKey).catch(() => undefined)
    throw cause
  }
}
