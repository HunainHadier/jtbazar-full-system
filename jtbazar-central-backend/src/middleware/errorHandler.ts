import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError, z } from 'zod';
import { logger } from '../config/logger';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details: unknown = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const notFound: RequestHandler = (req, res) => {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.path} was not found.`,
      traceId: req.traceId,
    },
  });
};

export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  let status = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'An unexpected error occurred.';
  let details: unknown = null;

  if (error instanceof ApiError) {
    status = error.status;
    code = error.code;
    message = error.message;
    details = error.details;
  } else if (error instanceof ZodError) {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = 'The request is not valid.';
    details = z.flattenError(error);
  } else if ((error as { type?: string } | null)?.type === 'entity.parse.failed') {
    status = 400;
    code = 'INVALID_JSON';
    message = 'Request body must be valid JSON.';
  } else if ((error as { code?: string } | null)?.code === 'P2002') {
    status = 409;
    code = 'DUPLICATE_VALUE';
    const target = (error as { meta?: { target?: string[] } }).meta?.target?.join(', ') ?? 'value';
    message = target.includes('slug')
      ? 'This shop URL is already in use. Please choose a different shop name.'
      : 'This value is already in use. Please choose another one.';
  } else {
    logger.error('Unhandled request error', {
      traceId: req.traceId,
      reason: error instanceof Error ? error.name : 'UnknownError',
    });
  }

  if (res.headersSent) return;

  res.status(status).json({
    error: { code, message, details, traceId: req.traceId },
  });
};
