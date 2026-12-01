import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { OutboxChannel, SupportTicketKind } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/database';
import { ApiError } from '../middleware/errorHandler';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();
const requestLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 6, standardHeaders: 'draft-7', legacyHeaders: false });
const requestSchema = z.object({ body: z.object({
  requester_name: z.string().trim().min(2).max(120),
  requester_email: z.email().max(254),
  subject: z.string().trim().min(3).max(180),
  message: z.string().trim().min(10).max(4000),
}).strict() });

router.post('/support/tickets', requestLimit, validate(requestSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof requestSchema>).body;
  const recent = await prisma.supportTicket.findFirst({ where: {
    requesterId: null, kind: SupportTicketKind.CUSTOMER,
    requesterEmail: body.requester_email.trim().toLowerCase(), subject: body.subject,
    status: { in: ['OPEN', 'IN_PROGRESS'] }, createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) },
  } });
  if (recent) {
    res.status(200).json({ ticket: { id: recent.id, status: recent.status.toLowerCase(), subject: recent.subject }, duplicate: true });
    return;
  }
  const row = await prisma.$transaction(async tx => {
    const ticket = await tx.supportTicket.create({ data: {
      kind: SupportTicketKind.CUSTOMER, requesterId: null,
      requesterName: body.requester_name, requesterEmail: body.requester_email.trim().toLowerCase(),
      subject: body.subject, message: body.message,
    } });
    await tx.notificationOutbox.create({ data: {
      channel: OutboxChannel.EMAIL, dedupeKey: `guest-support:${ticket.id}:${randomUUID()}`,
      recipientEmail: ticket.requesterEmail, subject: `JTBazar support request received: ${ticket.subject}`,
      payload: { event: 'support_ticket_created', ticket_id: ticket.id, ticket_kind: 'customer', ticket_subject: ticket.subject },
    } });
    return ticket;
  });
  res.status(201).json({ ticket: { id: row.id, status: row.status.toLowerCase(), subject: row.subject }, duplicate: false });
}));

router.post('/account-deletion-requests', requestLimit, validate(requestSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof requestSchema>).body;
  const subject = 'Account deletion request';
  const email = body.requester_email.trim().toLowerCase();
  const recent = await prisma.supportTicket.findFirst({ where: {
    kind: SupportTicketKind.CUSTOMER, requesterEmail: email, subject,
    status: { in: ['OPEN', 'IN_PROGRESS'] }, createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
  } });
  if (recent) {
    res.status(200).json({ ticket: { id: recent.id, status: recent.status.toLowerCase(), subject }, duplicate: true });
    return;
  }
  const row = await prisma.$transaction(async tx => {
    const ticket = await tx.supportTicket.create({ data: {
      kind: SupportTicketKind.CUSTOMER, requesterId: null,
      requesterName: body.requester_name, requesterEmail: email, subject,
      message: body.message,
    } });
    await tx.notificationOutbox.create({ data: {
      channel: OutboxChannel.EMAIL, dedupeKey: `account-deletion-request:${ticket.id}`,
      recipientEmail: email, subject: 'JTBazar account deletion request received',
      payload: { event: 'support_ticket_created', ticket_id: ticket.id, ticket_kind: 'customer', ticket_subject: subject },
    } });
    return ticket;
  });
  res.status(201).json({ ticket: { id: row.id, status: row.status.toLowerCase(), subject }, duplicate: false });
}));

router.get('/support/tickets/:id', requestLimit, asyncHandler(async (req, res) => {
  const id = z.uuid().safeParse(req.params.id);
  const email = z.email().safeParse(String(req.query.email ?? '').trim().toLowerCase());
  if (!id.success || !email.success) throw new ApiError(400, 'VALIDATION_ERROR', 'A valid ticket reference and requester email are required.');
  const ticket = await prisma.supportTicket.findFirst({ where: { id: id.data, requesterId: null, requesterEmail: email.data }, select: { id: true, subject: true, status: true, adminResponse: true, createdAt: true, updatedAt: true } });
  if (!ticket) throw new ApiError(404, 'NOT_FOUND', 'Support request not found.');
  res.json({ ticket: { ...ticket, status: ticket.status.toLowerCase() } });
}));

export default router;
