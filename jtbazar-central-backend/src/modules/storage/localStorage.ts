import { createHash } from 'node:crypto';
import { access, mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { env } from '../../config/env';
import { ApiError } from '../../middleware/errorHandler';

export const ALLOWED_BUCKETS = [
  'customer-avatars',
  'vendor-documents',
  'product-images',
  'product-drafts',
  'product-videos',
  'shop-images',
  'public-media',
  'complaint-evidence',
  'driver-documents',
  'delivery-proofs',
] as const;
export type StorageBucket = (typeof ALLOWED_BUCKETS)[number];

const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
]);

function safeKey(key: string): string {
  const normalized = key.replace(/\\/g, '/').replace(/^\/+/, '');
  const segments = normalized.split('/').filter((segment) => segment && segment !== '.' && segment !== '..');
  if (!segments.length || segments.length !== normalized.split('/').filter(Boolean).length) {
    throw new ApiError(400, 'INVALID_UPLOAD_PATH', 'The upload path is not valid.');
  }
  return segments.join('/');
}

function bucketDirectory(bucket: string): string {
  if (!ALLOWED_BUCKETS.includes(bucket as StorageBucket)) {
    throw new ApiError(400, 'INVALID_BUCKET', 'The storage bucket is not allowed.');
  }
  return path.resolve(env.LOCAL_STORAGE_DIR, bucket);
}

export async function saveBase64Upload(
  bucket: string,
  key: string,
  base64: string,
  mimeType: string,
  maxBytes: number,
  extraAllowedMime: readonly string[] = [],
): Promise<{ bucket: string; key: string; url: string }> {
  if (!ALLOWED_MIME.has(mimeType) && !extraAllowedMime.includes(mimeType)) {
    throw new ApiError(400, 'INVALID_FILE_TYPE', 'Only JPEG, PNG, WebP, AVIF and approved document files are allowed.');
  }
  const buffer = Buffer.from(base64, 'base64');
  if (!buffer.length || buffer.length > maxBytes) {
    throw new ApiError(400, 'INVALID_FILE_SIZE', 'The image must be between 1 byte and the allowed size limit.');
  }
  const safe = safeKey(key);
  const directory = bucketDirectory(bucket);
  await mkdir(path.dirname(path.join(directory, safe)), { recursive: true });
  await writeFile(path.join(directory, safe), buffer);
  return { bucket, key: safe, url: `/files/${bucket}/${safe}` };
}

export async function removeUpload(bucket: string, key: string): Promise<void> {
  const target = path.join(bucketDirectory(bucket), safeKey(key));
  await unlink(target).catch(() => undefined);
}

function isMissingFile(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as NodeJS.ErrnoException).code === 'ENOENT';
}

/**
 * Removes a local upload and reports the result. Missing files count as success
 * so cleanup jobs are idempotent; every other filesystem error is thrown so a
 * cleanup job can retry instead of being marked complete by mistake.
 */
export async function deleteUpload(bucket: string, key: string): Promise<{ existed: boolean; deleted: boolean }> {
  const target = path.join(bucketDirectory(bucket), safeKey(key));
  try {
    await access(target);
  } catch (error) {
    if (isMissingFile(error)) return { existed: false, deleted: true };
    throw error;
  }
  await unlink(target);
  try {
    await access(target);
    throw new Error('The file still exists after deletion.');
  } catch (error) {
    if (isMissingFile(error)) return { existed: true, deleted: true };
    throw error;
  }
}

export async function readUpload(bucket: string, key: string): Promise<{ buffer: Buffer; mimeType: string }> {
  const target = path.join(bucketDirectory(bucket), safeKey(key));
  const buffer = await readFile(target).catch(() => {
    throw new ApiError(404, 'FILE_NOT_FOUND', 'The requested file was not found.');
  });
  const extension = path.extname(target).toLowerCase();
  const mimeType =
    extension === '.png' ? 'image/png'
      : extension === '.webp' ? 'image/webp'
        : extension === '.avif' ? 'image/avif'
          : extension === '.pdf' ? 'application/pdf'
            : 'image/jpeg';
  return { buffer, mimeType };
}

export function uploadSignature(base64: string): string {
  return createHash('sha256').update(base64).digest('hex');
}
