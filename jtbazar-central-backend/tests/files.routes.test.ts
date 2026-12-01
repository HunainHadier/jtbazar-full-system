import jwt from 'jsonwebtoken';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import pathModule from 'node:path';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/modules/storage/localStorage', () => ({
  ALLOWED_BUCKETS: ['customer-avatars', 'vendor-documents', 'product-images', 'complaint-evidence'],
  saveBase64Upload: vi.fn(),
  removeUpload: vi.fn(),
  readUpload: vi.fn(),
  uploadSignature: vi.fn(),
}));

import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { readUpload } from '../src/modules/storage/localStorage';

const app = createApp();
const read = readUpload as ReturnType<typeof vi.fn>;
const userId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const path = `${userId}/avatar.png`;

beforeEach(() => {
  vi.clearAllMocks();
  read.mockResolvedValue({ buffer: Buffer.from('image-bytes'), mimeType: 'image/png' });
});

function signed(bucket: string, filePath: string, issuer: string) {
  return jwt.sign({ bucket, path: filePath }, env.JWT_ACCESS_SECRET, { issuer, expiresIn: '10m' });
}

describe('Signed local file API contracts', () => {
  it.each(['vendor-documents', 'complaint-evidence', 'customer-avatars', 'driver-documents', 'delivery-proofs', 'product-drafts'])(
    'does not expose private bucket %s through the static route', async (bucket) => {
      const response = await request(app).get(`/files/${bucket}/${path}`);
      expect(response.status).toBe(404);
      expect(read).not.toHaveBeenCalled();
    },
  );

  it('continues serving explicitly public product assets', async () => {
    const root = pathModule.resolve(env.LOCAL_STORAGE_DIR, 'product-images');
    const filename = `regression-${Date.now()}.txt`;
    await mkdir(root, { recursive: true });
    await writeFile(pathModule.join(root, filename), 'public asset');
    try {
      const response = await request(app).get(`/files/product-images/${filename}`);
      expect(response.status).toBe(200);
      expect(response.text).toBe('public asset');
    } finally {
      await rm(pathModule.join(root, filename), { force: true });
    }
  });

  it('serves a valid signed local file with no-store headers', async () => {
    const token = signed('customer-avatars', path, 'jtbazar-file');
    const response = await request(app)
      .get(`/files/signed?bucket=customer-avatars&path=${encodeURIComponent(path)}&token=${encodeURIComponent(token)}`);
    expect(response.status).toBe(200);
    expect(Buffer.from(response.body as Uint8Array).toString()).toBe('image-bytes');
    expect(response.headers['content-type']).toContain('image/png');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(read).toHaveBeenCalledWith('customer-avatars', path);
  });

  it('rejects tampered bucket, path and issuer values', async () => {
    const token = signed('customer-avatars', path, 'jtbazar-file');
    const wrongBucket = await request(app)
      .get(`/files/signed?bucket=complaint-evidence&path=${encodeURIComponent(path)}&token=${encodeURIComponent(token)}`);
    expect(wrongBucket.status).toBe(403);
    expect(wrongBucket.body.error.code).toBe('INVALID_LINK');

    const wrongPath = await request(app)
      .get(`/files/signed?bucket=customer-avatars&path=${encodeURIComponent(`${userId}/other.png`)}&token=${encodeURIComponent(token)}`);
    expect(wrongPath.status).toBe(403);

    const wrongIssuer = await request(app)
      .get(`/files/signed?bucket=customer-avatars&path=${encodeURIComponent(path)}&token=${encodeURIComponent(signed('customer-avatars', path, 'jtbazar-evidence'))}`);
    expect(wrongIssuer.status).toBe(403);
    expect(read).not.toHaveBeenCalled();
  });

  it('serves evidence links with the dedicated issuer', async () => {
    const token = jwt.sign({ path }, env.JWT_ACCESS_SECRET, { issuer: 'jtbazar-evidence', expiresIn: '10m' });
    const response = await request(app)
      .get(`/files/evidence?path=${encodeURIComponent(path)}&token=${encodeURIComponent(token)}`);
    expect(response.status).toBe(200);
    expect(Buffer.from(response.body as Uint8Array).toString()).toBe('image-bytes');
    expect(read).toHaveBeenCalledWith('complaint-evidence', path);
  });
});
