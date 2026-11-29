import { apiPost } from '../../lib/apiClient'

export async function subscribeToNewsletter(email: string, source = 'storefront'): Promise<void> {
  await apiPost('/catalog/newsletter', { email: email.trim().toLowerCase(), source }, { auth: false })
}
