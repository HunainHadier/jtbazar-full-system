import { OutboxChannel, OutboxStatus, type NotificationOutbox } from '@prisma/client';
import { prisma } from '../../config/database';
import { env } from '../../config/env';
import { logEvent } from '../logging';
import { isEmailDeliveryConfigured, sendEmail } from './mailer';
import { renderEmail } from './templates';

const MAX_ATTEMPTS = 5;

function nextDelay(attempts: number): number {
  return Math.min(60_000 * 2 ** Math.max(0, attempts - 1), 3_600_000);
}

function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : 'Delivery failed.';
  return message.replace(/\b\d{6}\b/g, '******').slice(0, 1000);
}

async function claimBatch(): Promise<NotificationOutbox[]> {
  const now = new Date();
  const candidates = await prisma.notificationOutbox.findMany({
    where: {
      channel: OutboxChannel.EMAIL,
      status: OutboxStatus.PENDING,
      nextAttemptAt: { lte: now },
    },
    orderBy: { createdAt: 'asc' },
    take: env.OUTBOX_BATCH_SIZE,
    select: { id: true },
  });
  if (!candidates.length) return [];

  const ids = candidates.map((row) => row.id);
  await prisma.notificationOutbox.updateMany({
    where: {
      id: { in: ids },
      status: OutboxStatus.PENDING,
      nextAttemptAt: { lte: now },
    },
    data: { status: OutboxStatus.PROCESSING },
  });
  return prisma.notificationOutbox.findMany({
    where: { id: { in: ids }, status: OutboxStatus.PROCESSING },
  });
}

async function deliver(row: NotificationOutbox): Promise<'sent' | 'retry' | 'dead'> {
  try {
    if (!row.recipientEmail) throw new Error('The outbox row has no recipient email.');
    const content = renderEmail(row.payload, row.subject);
    await sendEmail({
      to: row.recipientEmail,
      subject: content.subject,
      text: content.text,
      html: content.html,
    });
    await prisma.notificationOutbox.update({
      where: { id: row.id },
      data: { status: OutboxStatus.SENT, sentAt: new Date(), lastError: null },
    });
    logEvent({
      eventType: 'email.delivered',
      category: 'email',
      severity: 'info',
      actorId: row.recipientUserId,
      actorType: 'user',
      entityType: 'notification_outbox',
      entityId: row.id,
      action: 'deliver_email',
      status: 'success',
      metadata: { attempt: row.attempts + 1 },
    });
    return 'sent';
  } catch (error) {
    const attempts = row.attempts + 1;
    const terminal = attempts >= MAX_ATTEMPTS;
    await prisma.notificationOutbox.update({
      where: { id: row.id },
      data: {
        status: terminal ? OutboxStatus.DEAD_LETTER : OutboxStatus.PENDING,
        attempts,
        nextAttemptAt: new Date(Date.now() + nextDelay(attempts)),
        lastError: safeError(error),
      },
    });
    logEvent({
      eventType: 'email.delivery_failed',
      category: 'email',
      severity: terminal ? 'error' : 'warn',
      actorId: row.recipientUserId,
      actorType: 'user',
      entityType: 'notification_outbox',
      entityId: row.id,
      action: 'deliver_email',
      status: terminal ? 'dead_letter' : 'retry',
      metadata: { attempt: attempts, terminal },
    });
    return terminal ? 'dead' : 'retry';
  }
}

export async function tick(): Promise<void> {
  if (!isEmailDeliveryConfigured()) return;
  const rows = await claimBatch();
  if (!rows.length) return;
  const counts = { sent: 0, retry: 0, dead: 0 };
  for (const row of rows) {
    counts[await deliver(row)] += 1;
  }
  console.info('[outbox] email batch processed', counts);
}

let timer: NodeJS.Timeout | null = null;

export async function startOutboxWorker(): Promise<boolean> {
  if (!isEmailDeliveryConfigured()) {
    console.warn('[outbox] SMTP delivery is disabled; set EMAIL_DELIVERY_ENABLED=true and SMTP credentials to enable it.');
    return false;
  }
  await tick();
  timer = setInterval(() => {
    void tick().catch((error) => {
      console.error('[outbox] batch failed', safeError(error));
      logEvent({
        eventType: 'job.email_outbox.failed',
        category: 'job',
        severity: 'error',
        entityType: 'background_job',
        entityId: 'email_outbox',
        action: 'outbox_tick',
        status: 'failed',
        metadata: { reason: safeError(error) },
      });
    });
  }, env.OUTBOX_POLL_INTERVAL_MS);
  console.info('[outbox] worker started', { intervalMs: env.OUTBOX_POLL_INTERVAL_MS, batchSize: env.OUTBOX_BATCH_SIZE });
  return true;
}

export function stopOutboxWorker(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

if (require.main === module) {
  void startOutboxWorker().then((started) => {
    if (!started) process.exitCode = 0;
  });
  const shutdown = () => {
    stopOutboxWorker();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
