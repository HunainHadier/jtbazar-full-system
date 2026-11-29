import { apiPost } from '../../lib/apiClient'

export type CommerceEmailEvent =
  | { event: 'order_placed'; order_id: string }
  | { event: 'order_status'; order_id: string; status: string }
  | { event: 'vendor_fulfillment'; order_item_id: string; status: string }
  | { event: 'seller_approved' | 'seller_rejected'; seller_profile_id: string }
  | { event: 'delivery_otp'; order_id: string }
  | { event: 'security_login' | 'security_password_changed'; platform: 'website'; event_id: string }

export async function sendCommerceEmail(payload: CommerceEmailEvent): Promise<boolean> {
  try {
    const response = await apiPost<{ accepted?: boolean; sent?: boolean }>('/customer/email-event', payload)
    return response.accepted === true || response.sent === true
  } catch {
    return false
  }
}
