import type { RequestHandler } from 'express';
import { z, type ZodTypeAny } from 'zod';
import { ApiError } from './errorHandler';

export function validate(schema: ZodTypeAny): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse({
      body: req.body,
      query: req.query,
      params: req.params,
    });

    if (!result.success) {
      next(
        new ApiError(
          400,
          'VALIDATION_ERROR',
          'The request is not valid.',
          z.flattenError(result.error),
        ),
      );
      return;
    }

    req.parsed = result.data as Record<string, unknown>;
    next();
  };
}
