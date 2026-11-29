import { apiGet, apiPost } from '../../lib/apiClient'
import type { NotificationRecord } from '../../types/order'

export type NotificationAudience = 'customer' | 'vendor' | 'admin'

export async function listMyNotifications(audience: NotificationAudience): Promise<NotificationRecord[]> {
  const query = new URLSearchParams({ audience })
  const response = await apiGet<{ notifications: NotificationRecord[] }>(`/customer/notifications?${query.toString()}`)
  return response.notifications
}

export async function getMyAccountSuspensionReason(authUser?: { banned_until?: string | null } | null): Promise<string | null> {
  const activeAuthBan = Boolean(authUser?.banned_until && Date.parse(authUser.banned_until) > Date.now())
  try {
    const status = await apiGet<{
      status: string
      suspension_reason: string | null
      suspended_until: string | null
    }>('/customer/account-status')
    const suspendedUntilActive = status.suspended_until ? Date.parse(status.suspended_until) > Date.now() : true
    if (status.status === 'suspended' && suspendedUntilActive) {
      return status.suspension_reason?.trim() || 'Your account is suspended by marketplace administration.'
    }
    if (status.status === 'active') return null
  } catch {
    // Fall through to the cached session and notification signals below.
  }
  const notices = await listMyNotifications('customer').catch(() => [])
  const suspensionState = notices.find((notice) => notice.kind === 'account' && ['Account suspended', 'Account restored'].includes(notice.title))
  if (suspensionState?.title === 'Account restored') return null
  return (suspensionState?.title === 'Account suspended' ? suspensionState.body.trim() : '') || (activeAuthBan ? 'Your account is suspended by marketplace administration.' : null)
}

export async function markNotificationRead(id: string, _audience: NotificationAudience): Promise<void> {
  await apiPost(`/customer/notifications/${encodeURIComponent(id)}/read`)
}

export async function markAllNotificationsRead(audience: NotificationAudience): Promise<void> {
  const query = new URLSearchParams({ audience })
  await apiPost(`/customer/notifications/read-all?${query.toString()}`)
}
