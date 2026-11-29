import { OutboxChannel, type Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { opaqueToken } from '../auth/crypto';

export interface EmailOutboxInput {
  recipientUserId: string;
  recipientEmail: string;
  subject: string;
  payload: Prisma.InputJsonObject;
}

export async function enqueueEmail(input: EmailOutboxInput) {
  return prisma.notificationOutbox.create({
    data: {
      channel: OutboxChannel.EMAIL,
      dedupeKey: `email:${opaqueToken(16)}`,
      recipientUserId: input.recipientUserId,
      recipientEmail: input.recipientEmail,
      subject: input.subject,
      payload: input.payload,
    },
  });
}
