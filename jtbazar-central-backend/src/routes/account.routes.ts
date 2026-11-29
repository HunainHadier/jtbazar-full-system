import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/database';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { isSafeAvatarUrl } from '../utils/avatarUrl';

const router = Router();

function mapProfile(row: {
  id: string;
  fullName: string | null;
  phone: string | null;
  avatarUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: row.id,
    full_name: row.fullName,
    phone: row.phone,
    avatar_url: row.avatarUrl,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
  };
}

const updateProfileSchema = z.object({
  body: z.object({
    fullName: z.string().trim().min(1).max(120).optional(),
    phone: z.union([z.string().trim().max(30), z.null()]).optional(),
    avatarUrl: z.union([
      z.string().trim().max(512).refine(isSafeAvatarUrl, 'Use a valid http(s) image URL.'),
      z.null(),
    ]).optional(),
  }),
});

router.get(
  '/profile',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId } });
    res.json({ profile: mapProfile(user) });
  }),
);

router.post(
  '/profile',
  requireAuth,
  validate(updateProfileSchema),
  asyncHandler(async (req, res) => {
    const body = (req.parsed as { body: z.infer<typeof updateProfileSchema>['body'] }).body;
    const data: Record<string, unknown> = {};
    if (body.fullName !== undefined) data.fullName = body.fullName;
    if (body.phone !== undefined) data.phone = body.phone;
    if (body.avatarUrl !== undefined) data.avatarUrl = body.avatarUrl;
    const user = await prisma.user.update({ where: { id: req.auth!.userId }, data });
    res.json({ profile: mapProfile(user) });
  }),
);

router.get(
  '/admin-status',
  requireAuth,
  asyncHandler(async (req, res) => {
    const roles = req.auth!.roles;
    res.json({ isAdmin: roles.includes('ADMIN') });
  }),
);

export default router;
