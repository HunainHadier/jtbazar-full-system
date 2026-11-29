import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

export const requestContext: RequestHandler = (req, res, next) => {
  const incoming = req.header('x-trace-id');
  req.traceId = incoming && /^[a-zA-Z0-9._-]{8,64}$/.test(incoming) ? incoming : randomUUID();
  res.setHeader('x-trace-id', req.traceId);

  const idempotencyKey = req.header('idempotency-key');
  if (idempotencyKey && idempotencyKey.length <= 120) {
    req.idempotencyKey = idempotencyKey;
  }

  next();
};
