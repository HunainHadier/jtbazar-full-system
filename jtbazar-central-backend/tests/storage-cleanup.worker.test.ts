import { CleanupStatus, StorageStatus } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  updateMany: vi.fn(),
  jobUpdate: vi.fn(),
  objectUpdate: vi.fn(),
  deleteUpload: vi.fn(),
}));

vi.mock('../src/config/database', () => ({
  prisma: {
    storageCleanupJob: {
      findMany: mocks.findMany,
      updateMany: mocks.updateMany,
      update: mocks.jobUpdate,
    },
    storageObject: {
      update: mocks.objectUpdate,
    },
  },
}));

vi.mock('../src/modules/storage/localStorage', () => ({
  deleteUpload: mocks.deleteUpload,
}));

import { processCleanupJobs } from '../src/modules/storage/cleanup';

const job = {
  id: 'job-1',
  objectId: 'object-1',
  attempts: 0,
  object: { bucket: 'product-images', storageKey: 'user-1/image.png' },
};

function queueJob(row = job) {
  mocks.findMany
    .mockResolvedValueOnce([{ id: row.id }])
    .mockResolvedValueOnce([row]);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findMany.mockReset();
  mocks.updateMany.mockResolvedValue({ count: 1 });
  mocks.jobUpdate.mockResolvedValue({});
  mocks.objectUpdate.mockResolvedValue({});
  mocks.deleteUpload.mockResolvedValue({ existed: true, deleted: true });
});

describe('Storage cleanup worker', () => {
  it('marks the storage object deleted and completes a successful job', async () => {
    queueJob();
    const result = await processCleanupJobs(1);

    expect(result).toEqual({ processed: 1, completed: 1, failed: 0 });
    expect(mocks.deleteUpload).toHaveBeenCalledWith('product-images', 'user-1/image.png');
    expect(mocks.objectUpdate).toHaveBeenCalledWith({
      where: { id: 'object-1' },
      data: { status: StorageStatus.DELETED },
    });
    expect(mocks.jobUpdate).toHaveBeenCalledWith({
      where: { id: 'job-1' },
      data: expect.objectContaining({ status: CleanupStatus.COMPLETED, lastError: null }),
    });
  });

  it('treats an already-missing physical file as a successful cleanup', async () => {
    queueJob();
    mocks.deleteUpload.mockResolvedValueOnce({ existed: false, deleted: true });

    const result = await processCleanupJobs(1);

    expect(result.completed).toBe(1);
    expect(mocks.objectUpdate).toHaveBeenCalledWith(expect.objectContaining({
      data: { status: StorageStatus.DELETED },
    }));
  });

  it('retries a failed physical deletion without marking the object deleted', async () => {
    queueJob();
    mocks.deleteUpload.mockRejectedValueOnce(new Error('permission denied'));

    const result = await processCleanupJobs(1);

    expect(result.failed).toBe(1);
    expect(mocks.objectUpdate).not.toHaveBeenCalled();
    expect(mocks.jobUpdate).toHaveBeenCalledWith({
      where: { id: 'job-1' },
      data: expect.objectContaining({
        status: CleanupStatus.FAILED,
        attempts: 1,
        lastError: 'permission denied',
      }),
    });
  });

  it('stops retrying after the configured maximum attempts', async () => {
    queueJob({ ...job, attempts: 4 });
    mocks.deleteUpload.mockRejectedValueOnce(new Error('still locked'));

    await processCleanupJobs(1);

    expect(mocks.jobUpdate).toHaveBeenCalledWith({
      where: { id: 'job-1' },
      data: expect.objectContaining({
        status: CleanupStatus.FAILED,
        attempts: 5,
        completedAt: expect.any(Date),
      }),
    });
  });
});
