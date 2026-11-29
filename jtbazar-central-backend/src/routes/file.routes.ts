import jwt from 'jsonwebtoken';
import { Router } from 'express';
import { env } from '../config/env';
import { ApiError } from '../middleware/errorHandler';
import { readUpload } from '../modules/storage/localStorage';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.get(
  '/evidence',
  asyncHandler(async (req, res) => {
    const path = String(req.query.path ?? '');
    const token = String(req.query.token ?? '');
    let payload: unknown;
    try {
      payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { issuer: 'jtbazar-evidence' });
    } catch {
      throw new ApiError(403, 'INVALID_LINK', 'This evidence link is invalid or has expired.');
    }
    if (
      typeof payload !== 'object' ||
      payload === null ||
      !('path' in payload) ||
      payload.path !== path ||
      !/^[0-9a-f-]{36}\/[^/]+$/.test(path)
    ) {
      throw new ApiError(403, 'INVALID_LINK', 'This evidence link is invalid.');
    }
    const file = await readUpload('complaint-evidence', path);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Cache-Control', 'no-store');
    res.send(file.buffer);
  }),
);

router.get(
  '/signed',
  asyncHandler(async (req, res) => {
    const bucket = String(req.query.bucket ?? '');
    const path = String(req.query.path ?? '');
    const token = String(req.query.token ?? '');
    let payload: unknown;
    try {
      payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { issuer: 'jtbazar-file' });
    } catch {
      throw new ApiError(403, 'INVALID_LINK', 'This file link is invalid or has expired.');
    }
    if (
      typeof payload !== 'object' ||
      payload === null ||
      !('path' in payload) ||
      !('bucket' in payload) ||
      payload.path !== path ||
      payload.bucket !== bucket ||
      !/^[0-9a-f-]{36}\/[^/]+$/.test(path)
    ) {
      throw new ApiError(403, 'INVALID_LINK', 'This file link is invalid.');
    }
    const file = await readUpload(bucket, path);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Cache-Control', 'no-store');
    res.send(file.buffer);
  }),
);

export default router;
