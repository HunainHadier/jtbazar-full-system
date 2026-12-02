import { OutboxChannel, type Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { logEvent } from '../logging';
import { opaqueToken } from '../auth/crypto';

export interface EmailOutboxInput {
  recipientUserId: string;
  recipientEmail: string;
  subject: string;
  payload: Prisma.InputJsonObject;
}

export async function enqueueEmail(input: EmailOutboxInput) {
  const row = await prisma.notificationOutbox.create({
    data: {
      channel: OutboxChannel.EMAIL,
      dedupeKey: `email:${opaqueToken(16)}`,
      recipientUserId: input.recipientUserId,
      recipientEmail: input.recipientEmail,
      subject: input.subject,
      payload: input.payload,
    },
  });
  logEvent({
    eventType: 'email.enqueued',
    category: 'email',
    severity: 'info',
    actorId: input.recipientUserId,
    actorType: 'user',
    entityType: 'notification_outbox',
    entityId: row.id,
    action: 'enqueue_email',
    status: 'pending',
    metadata: { subject: input.subject },
  });
  return row;
}
