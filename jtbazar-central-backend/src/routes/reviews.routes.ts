import { ReviewStatus, ReviewTarget } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/database';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

const listSchema = z.object({
  query: z.object({
    target: z.enum(['product', 'seller']).default('product'),
    targetId: z.string().uuid(),
  }),
});

router.get('/', validate(listSchema), asyncHandler(async (req, res) => {
  const { target, targetId } = (req.parsed as z.infer<typeof listSchema>).query;
  const rows = await prisma.review.findMany({
    where: {
      status: ReviewStatus.APPROVED,
      targetType: target === 'seller' ? ReviewTarget.SELLER : ReviewTarget.PRODUCT,
      ...(target === 'seller' ? { sellerId: targetId } : { productId: targetId }),
    },
    include: { buyer: { select: { fullName: true } } },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
  res.json({
    reviews: rows.map((row) => ({
      id: row.id,
      product_id: row.productId,
      seller_id: row.sellerId,
      order_id: row.orderId,
      buyer_id: row.buyerId,
      buyer_name: row.buyer.fullName,
      rating: row.rating,
      title: row.title,
      comment: row.comment,
      created_at: row.createdAt.toISOString(),
    })),
  });
}));

export default router;
