import { apiGet, apiPost } from '../../lib/apiClient'
import type { Database } from '../../types/database'

export type CustomerSupportTicket = Database['public']['Tables']['customer_support_tickets']['Row'] & {
  ticket_kind?: 'customer' | 'seller'
}
export type SupportTicketKind = 'customer' | 'seller'
export type SupportTicketEmailEvent = 'created' | 'admin_reply'
export type CustomerSupportMessage = {
  id: string
  ticket_id: string
  sender_id: string
  sender_role: 'customer' | 'admin'
  message: string
  created_at: string
}

export async function listMyCustomerSupportTickets(): Promise<CustomerSupportTicket[]> {
  const response = await apiGet<{ tickets: CustomerSupportTicket[] }>('/customer/support/tickets')
  return response.tickets
}

export async function createCustomerSupportTicket(subject: string, message: string): Promise<CustomerSupportTicket> {
  const response = await apiPost<{ ticket: CustomerSupportTicket }>('/customer/support/tickets', {
    subject: subject.trim(),
    message: message.trim(),
  })
  return response.ticket
}

export async function notifySupportEmail(ticketId: string, ticketKind: SupportTicketKind, event: SupportTicketEmailEvent): Promise<boolean> {
  try {
    const response = await apiPost<{ accepted?: boolean; sent?: boolean }>('/customer/email-event', {
      event: 'support_ticket',
      ticket_id: ticketId,
      ticket_kind: ticketKind,
      status: event,
    })
    return response.accepted === true || response.sent === true
  } catch {
    return false
  }
}

export async function listMyCustomerSupportMessages(ticketId: string): Promise<CustomerSupportMessage[]> {
  const response = await apiGet<{ messages: CustomerSupportMessage[] }>(`/customer/support/tickets/${encodeURIComponent(ticketId)}/messages`)
  return response.messages
}

export async function sendCustomerSupportMessage(ticketId: string, message: string): Promise<CustomerSupportMessage> {
  const response = await apiPost<{ message: CustomerSupportMessage }>(
    `/customer/support/tickets/${encodeURIComponent(ticketId)}/messages`,
    { message: message.trim() },
  )
  return response.message
}
