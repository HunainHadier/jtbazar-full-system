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

export async function createGuestSupportTicket(input: { requesterName: string; requesterEmail: string; subject: string; message: string }): Promise<{ id: string; status: string; subject: string }> {
  const response = await apiPost<{ ticket: { id: string; status: string; subject: string } }>('/public/support/tickets', {
    requester_name: input.requesterName.trim(), requester_email: input.requesterEmail.trim(), subject: input.subject.trim(), message: input.message.trim(),
  })
  return response.ticket
}

export async function getGuestSupportTicket(reference: string, email: string): Promise<{ id: string; status: string; subject: string; adminResponse: string | null }> {
  const response = await apiGet<{ ticket: { id: string; status: string; subject: string; adminResponse: string | null } }>(`/public/support/tickets/${encodeURIComponent(reference)}?email=${encodeURIComponent(email.trim())}`)
  return response.ticket
}

export async function createAccountDeletionRequest(message: string, requesterName: string): Promise<{ id: string; status: string; subject: string }> {
  const response = await apiPost<{ ticket: { id: string; status: string; subject: string } }>('/customer/account-deletion-requests', {
    requester_name: requesterName.trim(), subject: 'Account deletion request', message: message.trim(),
  })
  return response.ticket
}

export async function createGuestAccountDeletionRequest(input: { requesterName: string; requesterEmail: string; message: string }): Promise<{ id: string; status: string; subject: string }> {
  const response = await apiPost<{ ticket: { id: string; status: string; subject: string } }>('/public/account-deletion-requests', {
    requester_name: input.requesterName.trim(), requester_email: input.requesterEmail.trim(), subject: 'Account deletion request', message: input.message.trim(),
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
