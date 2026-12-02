import { randomUUID } from 'node:crypto';
import { CleanupStatus, Prisma, StorageStatus, type StorageCleanupJob, type StorageObject } from '@prisma/client';
import { prisma } from '../../config/database';
import { env } from '../../config/env';
import { logEvent } from '../logging';
import { deleteUpload } from './localStorage';

export type StorageCleanupFile = {
  bucket: string;
  storageKey: string;
  publicUrl?: string | null;
  ownerUserId?: string | null;
};

type CleanupJobWithObject = StorageCleanupJob & { object: StorageObject };

function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : 'Physical file deletion failed.';
  return message.replace(/\b\d{6}\b/g, '******').slice(0, 1000);
}

export function productMediaBucket(kind: unknown): 'product-images' | 'product-videos' {
  return String(kind ?? '').toUpperCase() === 'VIDEO' ? 'product-videos' : 'product-images';
}

/**
 * Enqueues durable physical-file cleanup inside the caller's transaction.
 * The StorageObject is deliberately left PENDING_DELETE until a worker proves
 * that the file is gone; this prevents a failed unlink from looking complete.
 */
export async function enqueueStorageCleanup(
  tx: Prisma.TransactionClient,
  files: StorageCleanupFile[],
): Promise<string[]> {
  const jobIds: string[] = [];
  for (const file of files) {
    if (!file.storageKey) continue;
    const object = await tx.storageObject.upsert({
      where: { storageKey: file.storageKey },
      create: {
        bucket: file.bucket,
        storageKey: file.storageKey,
        publicUrl: file.publicUrl ?? null,
        ownerUserId: file.ownerUserId ?? null,
        ownerType: 'PRODUCT',
        status: StorageStatus.PENDING_DELETE,
      },
      update: {
        bucket: file.bucket,
        publicUrl: file.publicUrl ?? null,
        status: StorageStatus.PENDING_DELETE,
      },
      select: { id: true },
    });
    const pending = await tx.storageCleanupJob.findFirst({
      where: {
        objectId: object.id,
        status: { in: [CleanupStatus.PENDING, CleanupStatus.PROCESSING, CleanupStatus.FAILED] },
        attempts: { lt: env.STORAGE_CLEANUP_MAX_ATTEMPTS },
      },
      select: { id: true },
    });
    if (pending) {
      jobIds.push(pending.id);
      continue;
    }
    const job = await tx.storageCleanupJob.create({ data: { objectId: object.id } });
    jobIds.push(job.id);
  }
  return jobIds;
}

async function claimBatch(limit: number): Promise<CleanupJobWithObject[]> {
  // A worker that crashed mid-job leaves PROCESSING rows behind; reset those
  // after a conservative timeout so their physical files are still cleaned.
  const staleBefore = new Date(Date.now() - Math.max(env.STORAGE_CLEANUP_POLL_INTERVAL_MS * 4, 60_000));
  await prisma.storageCleanupJob.updateMany({
    where: { status: CleanupStatus.PROCESSING, updatedAt: { lt: staleBefore } },
    data: { status: CleanupStatus.PENDING },
  });
  const candidates = await prisma.storageCleanupJob.findMany({
    where: {
      status: { in: [CleanupStatus.PENDING, CleanupStatus.FAILED] },
      attempts: { lt: env.STORAGE_CLEANUP_MAX_ATTEMPTS },
    },
    orderBy: { createdAt: 'asc' },
    take: limit,
    select: { id: true },
  });
  if (!candidates.length) return [];
  const ids = candidates.map((row) => row.id);
  const claimToken = `claim:${randomUUID()}`;
  const claimed = await prisma.storageCleanupJob.updateMany({
    where: {
      id: { in: ids },
      status: { in: [CleanupStatus.PENDING, CleanupStatus.FAILED] },
      attempts: { lt: env.STORAGE_CLEANUP_MAX_ATTEMPTS },
    },
    data: { status: CleanupStatus.PROCESSING, lastError: claimToken },
  });
  if (!claimed.count) return [];
  return prisma.storageCleanupJob.findMany({
    where: { id: { in: ids }, status: CleanupStatus.PROCESSING, lastError: claimToken },
    include: { object: true },
  });
}

async function processJob(job: CleanupJobWithObject): Promise<'completed' | 'failed'> {
  try {
    await deleteUpload(job.object.bucket, job.object.storageKey);
    await prisma.storageObject.update({
      where: { id: job.objectId },
      data: { status: StorageStatus.DELETED },
    });
    await prisma.storageCleanupJob.update({
      where: { id: job.id },
      data: { status: CleanupStatus.COMPLETED, completedAt: new Date(), lastError: null },
    });
    return 'completed';
  } catch (error) {
    const attempts = job.attempts + 1;
    await prisma.storageCleanupJob.update({
      where: { id: job.id },
      data: {
        status: CleanupStatus.FAILED,
        attempts,
        lastError: safeError(error),
        ...(attempts >= env.STORAGE_CLEANUP_MAX_ATTEMPTS ? { completedAt: new Date() } : {}),
      },
    });
    return 'failed';
  }
}

/** Processes one batch. A failed file never blocks the remaining jobs. */
export async function processCleanupJobs(limit = env.STORAGE_CLEANUP_BATCH_SIZE): Promise<{ processed: number; completed: number; failed: number }> {
  const jobs = await claimBatch(limit);
  if (!jobs.length) return { processed: 0, completed: 0, failed: 0 };
  const counts = { processed: jobs.length, completed: 0, failed: 0 };
  for (const job of jobs) {
    counts[await processJob(job)] += 1;
  }
  return counts;
}

let timer: NodeJS.Timeout | null = null;

export async function startStorageCleanupWorker(): Promise<void> {
  if (timer) return;
  await processCleanupJobs().catch((error) => {
    console.error('[storage-cleanup] initial batch failed', safeError(error));
    logEvent({
      eventType: 'job.storage_cleanup.failed',
      category: 'job',
      severity: 'error',
      entityType: 'background_job',
      entityId: 'storage_cleanup',
      action: 'cleanup_batch',
      status: 'failed',
      metadata: { reason: safeError(error) },
    });
  });
  timer = setInterval(() => {
    void processCleanupJobs().catch((error) => {
      console.error('[storage-cleanup] batch failed', safeError(error));
      logEvent({
        eventType: 'job.storage_cleanup.failed',
        category: 'job',
        severity: 'error',
        entityType: 'background_job',
        entityId: 'storage_cleanup',
        action: 'cleanup_batch',
        status: 'failed',
        metadata: { reason: safeError(error) },
      });
    });
  }, env.STORAGE_CLEANUP_POLL_INTERVAL_MS);
  console.info('[storage-cleanup] worker started', {
    intervalMs: env.STORAGE_CLEANUP_POLL_INTERVAL_MS,
    batchSize: env.STORAGE_CLEANUP_BATCH_SIZE,
  });
}

export function stopStorageCleanupWorker(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

if (require.main === module) {
  void startStorageCleanupWorker();
  const shutdown = () => {
    stopStorageCleanupWorker();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
