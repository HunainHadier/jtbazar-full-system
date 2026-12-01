import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/database';
import { requireAuth } from '../middleware/auth';
import { ApiError } from '../middleware/errorHandler';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

const recoverySchema = z.object({
  query: z.object({
    cursor: z.coerce.bigint().min(0n).default(0n),
    page_size: z.coerce.number().int().min(1).max(100).default(50),
  }),
});

router.get(
  '/recovery',
  requireAuth,
  validate(recoverySchema),
  asyncHandler(async (req, res) => {
    const q = (req.parsed as z.infer<typeof recoverySchema>).query;
    const roles = req.auth!.roles;
    let rows: Array<{ id: string; sequence: bigint; name: string; payload: unknown; createdAt: Date }>;

    if (roles.includes('ADMIN')) {
      rows = await prisma.$queryRaw<Array<{ id: string; sequence: bigint; name: string; payload: unknown; createdAt: Date }>>(Prisma.sql`
        SELECT id, sequence, name, payload, createdAt
        FROM RealtimeEvent
        WHERE audience = 'ADMIN' AND sequence > ${q.cursor}
        ORDER BY sequence ASC LIMIT ${q.page_size}
      `);
    } else if (roles.includes('SELLER') || roles.includes('VENDOR')) {
      const seller = await prisma.sellerProfile.findUnique({ where: { userId: req.auth!.userId }, select: { id: true } });
      if (!seller) throw new ApiError(403, 'FORBIDDEN', 'This account does not own an approved vendor profile.');
      rows = await prisma.$queryRaw<Array<{ id: string; sequence: bigint; name: string; payload: unknown; createdAt: Date }>>(Prisma.sql`
        SELECT id, sequence, name, payload, createdAt
        FROM RealtimeEvent
        WHERE ((audience = 'VENDOR' AND sellerId = ${seller.id})
          OR (audience = 'CUSTOMER' AND userId = ${req.auth!.userId}))
          AND sequence > ${q.cursor}
        ORDER BY sequence ASC LIMIT ${q.page_size}
      `);
    } else {
      rows = await prisma.$queryRaw<Array<{ id: string; sequence: bigint; name: string; payload: unknown; createdAt: Date }>>(Prisma.sql`
        SELECT id, sequence, name, payload, createdAt
        FROM RealtimeEvent
        WHERE audience = 'CUSTOMER' AND userId = ${req.auth!.userId} AND sequence > ${q.cursor}
        ORDER BY sequence ASC LIMIT ${q.page_size}
      `);
    }

    res.json({
      events: rows.map((row) => ({
        id: row.id,
        sequence: row.sequence.toString(),
        name: row.name,
        payload: row.payload,
        created_at: row.createdAt.toISOString(),
      })),
      next_cursor: rows.length ? rows[rows.length - 1].sequence.toString() : q.cursor.toString(),
    });
  }),
);

export default router;
