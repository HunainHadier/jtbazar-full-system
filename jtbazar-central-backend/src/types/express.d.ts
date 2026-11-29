import type { ZodTypeAny } from 'zod';

declare global {
  namespace Express {
    interface Request {
      traceId: string;
      parsed?: Record<string, unknown>;
      idempotencyKey?: string;
      auth?: {
        userId: string;
        sessionId: string;
        roles: string[];
        aal: 'aal1' | 'aal2';
        mfaVerified: boolean;
      };
      vendor?: { id: string; userId: string };
    }
  }
}

export type ValidationSchema = ZodTypeAny;
