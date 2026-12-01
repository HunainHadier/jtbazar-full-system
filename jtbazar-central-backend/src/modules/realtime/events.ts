import { randomUUID } from 'node:crypto';
import { NotificationAudience, Prisma } from '@prisma/client';

export type RealtimeEventName =
  | 'order.created'
  | 'order.confirmed'
  | 'order.accepted'
  | 'order.processing'
  | 'order.ready'
  | 'order.shipped'
  | 'order.delivered'
  | 'order.cancelled'
  | 'order.refund.updated'
  | 'vendor.order.new'
  | 'vendor.order.updated'
  | 'vendor.order.accepted'
  | 'vendor.order.rejected'
  | 'vendor.order.cancelled'
  | 'vendor.inventory.updated'
  | 'vendor.refund.updated'
  | 'admin.order.created'
  | 'admin.order.updated'
  | 'admin.order.status.changed'
  | 'admin.vendor.order.updated'
  | 'admin.refund.updated'
  | 'admin.settlement.updated'
  | 'admin.operational.alert';

type RealtimeClient = Prisma.TransactionClient;

export interface RealtimeEventInput {
  name: RealtimeEventName;
  dedupeKey: string;
  audience: NotificationAudience;
  userId?: string | null;
  sellerId?: string | null;
  orderId?: string | null;
  suborderId?: string | null;
  payload: Prisma.InputJsonObject;
}

export async function enqueueRealtimeEvent(client: RealtimeClient, input: RealtimeEventInput) {
  if (typeof (client as any).$executeRaw !== 'function') return;
  await client.$executeRaw(
    Prisma.sql`
      INSERT IGNORE INTO RealtimeEvent
        (id, name, dedupeKey, audience, userId, sellerId, orderId, suborderId, payload, status, attempts, nextAttemptAt, createdAt, updatedAt)
      VALUES
        (${randomUUID()}, ${input.name}, ${input.dedupeKey}, ${input.audience}, ${input.userId ?? null}, ${input.sellerId ?? null},
         ${input.orderId ?? null}, ${input.suborderId ?? null}, ${JSON.stringify(input.payload)},
         'PENDING', 0, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6), UTC_TIMESTAMP(6))
    `,
  );
}
