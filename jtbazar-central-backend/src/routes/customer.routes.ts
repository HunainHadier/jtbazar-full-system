import { Router } from 'express';
import jwt from 'jsonwebtoken';
import {
  NotificationAudience,
  OutboxChannel,
  SellerStatus,
  SenderRole,
  SupportTicketKind,
} from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { requireAuth } from '../middleware/auth';
import { ApiError } from '../middleware/errorHandler';
import { validate } from '../middleware/validate';
import {
  addressIdSchema,
  createAddressSchema,
  createCustomerAddress,
  deleteCustomerAddress,
  listCustomerAddresses,
  setCustomerDefaultAddress,
  updateAddressSchema,
  updateCustomerAddress,
} from '../modules/customer/customerAddresses.service';
import {
  addCustomerWishlistItem,
  deleteCustomerCartItems,
  listCustomerCart,
  listCustomerWishlist,
  removeCustomerWishlistItem,
  replaceCustomerCart,
} from '../modules/customer/customerLists.service';
import { readUpload, saveBase64Upload, removeUpload } from '../modules/storage/localStorage';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();
router.use(requireAuth);

function decimal(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function normalizePhone(phone: string): string {
  return phone.startsWith('+') ? phone : `+92${phone.slice(1)}`;
}

router.get('/addresses', asyncHandler(async (req, res) => {
  res.json(await listCustomerAddresses(req.auth!.userId));
}));

router.post('/addresses', validate(createAddressSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof createAddressSchema>).body;
  res.status(201).json(await createCustomerAddress(req.auth!.userId, body));
}));

const updateAddress = asyncHandler(async (req, res) => {
  const parsed = req.parsed as z.infer<typeof updateAddressSchema>;
  res.json(await updateCustomerAddress(req.auth!.userId, parsed.params.id, parsed.body));
});

router.put('/addresses/:id', validate(updateAddressSchema), updateAddress);
router.patch('/addresses/:id', validate(updateAddressSchema), updateAddress);

const setDefaultAddress = asyncHandler(async (req, res) => {
  const parsed = req.parsed as z.infer<typeof addressIdSchema>;
  res.json(await setCustomerDefaultAddress(req.auth!.userId, parsed.params.id));
});

router.post('/addresses/:id/default', validate(addressIdSchema), setDefaultAddress);
router.patch('/addresses/:id/default', validate(addressIdSchema), setDefaultAddress);

router.delete('/addresses/:id', validate(addressIdSchema), asyncHandler(async (req, res) => {
  const parsed = req.parsed as z.infer<typeof addressIdSchema>;
  await deleteCustomerAddress(req.auth!.userId, parsed.params.id);
  res.status(204).send();
}));

router.get('/wishlist', asyncHandler(async (req, res) => {
  res.json(await listCustomerWishlist(req.auth!.userId));
}));

const wishlistSchema = z.object({
  body: z.object({
    productId: z.string().uuid(),
    variantId: z.string().uuid().nullable().optional(),
  }),
});

router.post('/wishlist', validate(wishlistSchema), asyncHandler(async (req, res) => {
  const { productId, variantId } = (req.parsed as z.infer<typeof wishlistSchema>).body;
  res.status(201).json(await addCustomerWishlistItem(req.auth!.userId, productId, variantId ?? null));
}));

router.delete('/wishlist', validate(wishlistSchema), asyncHandler(async (req, res) => {
  const { productId, variantId } = (req.parsed as z.infer<typeof wishlistSchema>).body;
  await removeCustomerWishlistItem(
    req.auth!.userId,
    productId,
    variantId === undefined ? undefined : variantId,
  );
  res.status(204).send();
}));

const audienceSchema = z.object({
  query: z.object({ audience: z.enum(['customer', 'vendor', 'admin']).default('customer') }),
});

function toAudience(value: string): NotificationAudience {
  return value === 'vendor' ? NotificationAudience.VENDOR : value === 'admin' ? NotificationAudience.ADMIN : NotificationAudience.CUSTOMER;
}

router.get('/notifications', validate(audienceSchema), asyncHandler(async (req, res) => {
  const { audience } = (req.parsed as z.infer<typeof audienceSchema>).query;
  const rows = await prisma.notification.findMany({
    where: { userId: req.auth!.userId, audience: toAudience(audience) },
    orderBy: { createdAt: 'desc' },
    take: 30,
  });
  res.json({
    notifications: rows.map((row) => ({
      id: row.id,
      kind: row.kind.toLowerCase(),
      title: row.title,
      body: row.body,
      related_order_id: row.relatedOrderId,
      link_url: row.linkUrl,
      read_at: iso(row.readAt),
      created_at: row.createdAt.toISOString(),
      audience: row.audience.toLowerCase(),
    })),
  });
}));

router.post('/notifications/:id/read', asyncHandler(async (req, res) => {
  await prisma.notification.updateMany({
    where: { id: req.params.id, userId: req.auth!.userId, readAt: null },
    data: { readAt: new Date() },
  });
  res.json({ updated: true });
}));

router.post('/notifications/read-all', validate(audienceSchema), asyncHandler(async (req, res) => {
  const { audience } = (req.parsed as z.infer<typeof audienceSchema>).query;
  await prisma.notification.updateMany({
    where: { userId: req.auth!.userId, audience: toAudience(audience), readAt: null },
    data: { readAt: new Date() },
  });
  res.json({ updated: true });
}));

router.get('/support/tickets', asyncHandler(async (req, res) => {
  const rows = await prisma.supportTicket.findMany({
    where: { requesterId: req.auth!.userId, kind: SupportTicketKind.CUSTOMER },
    orderBy: { updatedAt: 'desc' },
    take: 30,
  });
  res.json({
    tickets: rows.map((row) => ({
      id: row.id,
      user_id: row.requesterId,
      requester_name: row.requesterName,
      requester_email: row.requesterEmail,
      subject: row.subject,
      message: row.message,
      status: row.status.toLowerCase(),
      admin_response: row.adminResponse,
      ticket_kind: row.kind.toLowerCase(),
      created_at: row.createdAt.toISOString(),
      updated_at: row.updatedAt.toISOString(),
    })),
  });
}));

const ticketSchema = z.object({
  body: z.object({
    subject: z.string().trim().min(3).max(180),
    message: z.string().trim().min(3).max(4000),
    requester_name: z.string().trim().max(120).optional(),
  }),
});

router.post('/support/tickets', validate(ticketSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof ticketSchema>).body;
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId } });
  const row = await prisma.$transaction(async (tx) => {
    const created = await tx.supportTicket.create({
      data: {
        kind: SupportTicketKind.CUSTOMER,
        requesterId: user.id,
        requesterName: body.requester_name ?? user.fullName ?? 'Customer',
        requesterEmail: user.email,
        subject: body.subject,
        message: body.message,
      },
    });
    await tx.notificationOutbox.create({
      data: {
        channel: OutboxChannel.EMAIL,
        dedupeKey: `support-ticket:${created.id}:created`,
        recipientUserId: user.id,
        recipientEmail: user.email,
        subject: `Support request received: ${created.subject}`,
        payload: { event: 'support_ticket_created', ticket_id: created.id, ticket_kind: 'customer', ticket_subject: created.subject },
      },
    });
    return created;
  });
  res.status(201).json({
    ticket: {
      id: row.id,
      user_id: row.requesterId,
      requester_name: row.requesterName,
      requester_email: row.requesterEmail,
      subject: row.subject,
      message: row.message,
      status: row.status.toLowerCase(),
      admin_response: row.adminResponse,
      ticket_kind: row.kind.toLowerCase(),
      created_at: row.createdAt.toISOString(),
      updated_at: row.updatedAt.toISOString(),
    },
  });
}));

router.post('/account-deletion-requests', validate(ticketSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof ticketSchema>).body;
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, select: { id: true, email: true, fullName: true } });
  const subject = 'Account deletion request';
  const existing = await prisma.supportTicket.findFirst({ where: { requesterId: user.id, subject, status: { in: ['OPEN', 'IN_PROGRESS'] } }, select: { id: true, status: true, subject: true } });
  if (existing) { res.status(200).json({ ticket: { id: existing.id, status: existing.status.toLowerCase(), subject }, duplicate: true }); return; }
  const row = await prisma.$transaction(async tx => {
    const ticket = await tx.supportTicket.create({ data: {
      kind: SupportTicketKind.CUSTOMER, requesterId: user.id, requesterName: user.fullName ?? body.requester_name ?? 'Customer',
      requesterEmail: user.email, subject, message: body.message,
    } });
    await tx.notificationOutbox.create({ data: {
      channel: OutboxChannel.EMAIL, dedupeKey: `account-deletion-request:${ticket.id}`,
      recipientUserId: user.id, recipientEmail: user.email, subject: 'JTBazar account deletion request received',
      payload: { event: 'support_ticket_created', ticket_id: ticket.id, ticket_kind: 'customer', ticket_subject: subject },
    } });
    return ticket;
  });
  res.status(201).json({ ticket: { id: row.id, status: row.status.toLowerCase(), subject }, duplicate: false });
}));

router.get('/support/tickets/:id/messages', asyncHandler(async (req, res) => {
  const ticket = await prisma.supportTicket.findFirst({
    where: { id: req.params.id, requesterId: req.auth!.userId },
  });
  if (!ticket) throw new ApiError(404, 'NOT_FOUND', 'Support ticket not found.');
  const rows = await prisma.supportMessage.findMany({
    where: { ticketId: ticket.id },
    orderBy: { createdAt: 'asc' },
    take: 500,
  });
  res.json({
    messages: rows.map((row) => ({
      id: row.id,
      ticket_id: row.ticketId,
      sender_id: row.senderId,
      sender_role: row.senderRole.toLowerCase(),
      message: row.message,
      created_at: row.createdAt.toISOString(),
    })),
  });
}));

const messageSchema = z.object({
  body: z.object({ message: z.string().trim().min(1).max(4000) }),
});

router.post('/support/tickets/:id/messages', validate(messageSchema), asyncHandler(async (req, res) => {
  const ticket = await prisma.supportTicket.findFirst({
    where: { id: req.params.id, requesterId: req.auth!.userId },
  });
  if (!ticket) throw new ApiError(404, 'NOT_FOUND', 'Support ticket not found.');
  if (ticket.status === 'RESOLVED') throw new ApiError(400, 'TICKET_CLOSED', 'This support ticket is closed.');
  const body = (req.parsed as z.infer<typeof messageSchema>).body;
  const row = await prisma.supportMessage.create({
    data: {
      ticketId: ticket.id,
      senderId: req.auth!.userId,
      senderRole: SenderRole.CUSTOMER,
      message: body.message,
    },
  });
  await prisma.supportTicket.update({ where: { id: ticket.id }, data: { updatedAt: new Date() } });
  res.status(201).json({
    message: {
      id: row.id,
      ticket_id: row.ticketId,
      sender_id: row.senderId,
      sender_role: row.senderRole.toLowerCase(),
      message: row.message,
      created_at: row.createdAt.toISOString(),
    },
  });
}));

router.get('/cart', asyncHandler(async (req, res) => {
  res.json(await listCustomerCart(req.auth!.userId));
}));

const cartItemSchema = z.object({
  productId: z.string().uuid(),
  variantId: z.string().uuid().nullable().optional(),
  quantity: z.number().int().min(1).max(99),
  foodConfiguration: z.object({
    selections: z.array(z.object({ group_id: z.string().min(1).max(80), option_ids: z.array(z.string().min(1).max(80)).max(50) })).max(30).default([]),
    special_instructions: z.string().max(500).optional(),
  }).optional(),
});

const cartSchema = z.object({
  body: z.object({
    items: z.array(cartItemSchema).max(50),
  }),
});

const cartRemoveSchema = z.object({
  body: z.object({
    items: z.array(cartItemSchema.omit({ quantity: true })).max(50),
  }),
});

router.post('/cart', validate(cartSchema), asyncHandler(async (req, res) => {
  const { items } = (req.parsed as z.infer<typeof cartSchema>).body;
  res.json(await replaceCustomerCart(req.auth!.userId, items));
}));

router.delete('/cart', validate(cartRemoveSchema), asyncHandler(async (req, res) => {
  const { items } = (req.parsed as z.infer<typeof cartRemoveSchema>).body;
  await deleteCustomerCartItems(req.auth!.userId, items);
  res.status(204).send();
}));

const driverApplicationSchema = z.object({
  body: z.object({
    full_name: z.string().trim().min(2).max(150),
    phone: z.string().trim().min(7).max(32),
    vehicle_type: z.string().trim().min(2).max(80),
    current_address: z.string().trim().min(3).max(1000),
    cnic_front_path: z.string().trim().min(1).max(512),
    cnic_back_path: z.string().trim().min(1).max(512),
    vehicle_plate_image_path: z.string().trim().min(1).max(512),
  }),
});

async function driverApplicationAccess(userId: string) {
  const [user, access, application] = await Promise.all([
    prisma.user.findFirst({
      where: { id: userId, status: 'ACTIVE', roles: { some: { role: 'CUSTOMER' } } },
      select: { id: true },
    }),
    prisma.customerDriverAccess.findUnique({ where: { userId }, select: { enabled: true } }),
    prisma.driverApplication.findUnique({ where: { userId }, select: { id: true, status: true, createdAt: true } }),
  ]);
  if (!user) throw new ApiError(403, 'CUSTOMER_REQUIRED', 'An active customer account is required.');
  return { enabled: access?.enabled ?? false, application };
}

router.get('/driver/application-access', asyncHandler(async (req, res) => {
  const state = await driverApplicationAccess(req.auth!.userId);
  res.json({ enabled: state.enabled, application_status: state.application?.status.toLowerCase() ?? null });
}));

router.get('/driver/application', asyncHandler(async (req, res) => {
  const state = await driverApplicationAccess(req.auth!.userId);
  res.json({ application: state.application });
}));

router.post('/driver/application', validate(driverApplicationSchema), asyncHandler(async (req, res) => {
  const userId = req.auth!.userId;
  const state = await driverApplicationAccess(userId);
  if (!state.enabled) throw new ApiError(403, 'DRIVER_APPLICATION_NOT_ENABLED', 'Driver application access has not been enabled for this account.');
  if (state.application) throw new ApiError(409, 'DUPLICATE_APPLICATION', 'A Driver application already exists for this account.');

  const body = (req.parsed as z.infer<typeof driverApplicationSchema>).body;
  const paths = [body.cnic_front_path, body.cnic_back_path, body.vehicle_plate_image_path];
  for (const key of paths) {
    if (!key.startsWith(`${userId}/`) || key.slice(userId.length + 1).includes('/') || key.includes('..') || key.includes('\\')) {
      throw new ApiError(403, 'FORBIDDEN', 'Driver documents must be private uploads owned by this account.');
    }
    await readUpload('driver-documents', key);
  }

  try {
    const application = await prisma.driverApplication.create({
      data: {
        userId,
        fullName: body.full_name,
        phone: body.phone,
        vehicleType: body.vehicle_type,
        currentAddress: body.current_address,
        cnicFrontPath: body.cnic_front_path,
        cnicBackPath: body.cnic_back_path,
        vehiclePlateImagePath: body.vehicle_plate_image_path,
      },
      select: { id: true, status: true, createdAt: true },
    });
    res.status(201).json({ application });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
      throw new ApiError(409, 'DUPLICATE_APPLICATION', 'A Driver application already exists for this account.');
    }
    throw error;
  }
}));

const uploadSchema = z.object({
  body: z.object({
    bucket: z.enum(['customer-avatars', 'vendor-documents', 'complaint-evidence', 'driver-documents']),
    key: z.string().min(1).max(300),
    mimeType: z.string().max(80),
    // 10 MB files become about 14 MB after base64 encoding; keep this aligned
    // with the JSON body limit and the per-bucket decoded-byte limits below.
    base64: z.string().min(1).max(14_000_000),
  }),
});

router.post('/uploads', validate(uploadSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof uploadSchema>).body;
  const ownerPrefix = `${req.auth!.userId}/`;
  if (!body.key.startsWith(ownerPrefix)) {
    throw new ApiError(403, 'FORBIDDEN', 'Uploads must be stored under your own account.');
  }
  const maxBytes = body.bucket === 'complaint-evidence' ? 10 * 1024 * 1024 : 5 * 1024 * 1024;
  res.status(201).json(await saveBase64Upload(body.bucket, body.key, body.base64, body.mimeType, maxBytes));
}));

router.delete('/uploads', asyncHandler(async (req, res) => {
  const bucket = String(req.query.bucket ?? '');
  const key = String(req.query.key ?? '');
  if (!key.startsWith(`${req.auth!.userId}/`)) {
    throw new ApiError(403, 'FORBIDDEN', 'You can only remove your own uploads.');
  }
  await removeUpload(bucket, key);
  res.status(204).send();
}));

router.post('/push-token', asyncHandler(async (req, res) => {
  const token = String(req.body?.token ?? '').trim().slice(0, 512);
  const deviceLabel = String(req.body?.device_label ?? '').trim().slice(0, 120) || null;
  if (!token) throw new ApiError(400, 'VALIDATION_ERROR', 'A push token is required.');
  await prisma.pushToken.upsert({
    where: { token },
    create: { userId: req.auth!.userId, token, platform: 'WEB', deviceLabel },
    update: { userId: req.auth!.userId, deviceLabel },
  });
  res.json({ registered: true });
}));

router.delete('/push-token', asyncHandler(async (req, res) => {
  const token = String(req.query.token ?? '').trim().slice(0, 512);
  if (!token) throw new ApiError(400, 'VALIDATION_ERROR', 'A push token is required.');
  await prisma.pushToken.deleteMany({ where: { token, userId: req.auth!.userId } });
  res.status(204).send();
}));

router.get('/account-status', asyncHandler(async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: req.auth!.userId },
    select: { status: true, suspensionReason: true, suspendedAt: true },
  });
  res.json({
    status: user.status.toLowerCase(),
    suspension_reason: user.suspensionReason,
    suspended_until: iso(user.suspendedAt),
  });
}));

const sellerSchema = z.object({
  body: z.object({
    shop_name: z.string().trim().min(2).max(160),
    slug: z.string().trim().min(2).max(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and hyphens only.'),
    description: z.string().trim().min(1).max(2000),
    current_address: z.string().trim().min(1).max(500),
    complete_address: z.string().trim().min(1).max(500),
    contact_email: z.email(),
    phone: z.string().trim().regex(/^(?:03\d{9}|\+923\d{9})$/, 'Enter exactly 03001234567 or +923001234567.').nullable(),
    shop_image_url: z.string().trim().max(512).nullable().optional(),
    shop_lat: z.number().min(-90).max(90).nullable().optional(),
    shop_lng: z.number().min(-180).max(180).nullable().optional(),
    shop_location_label: z.string().trim().max(160).nullable().optional(),
    show_shop_on_map: z.boolean().optional(),
    vendor_type: z.string().trim().max(40).nullable().optional(),
    business_type: z.enum(['individual_seller', 'retail_store', 'restaurant', 'grocery_store', 'bakery', 'cafe']).optional(),
    owner_full_name: z.string().trim().max(150).nullable().optional(),
    cnic_number: z.string().trim().max(32).nullable().optional(),
    cnic_front_path: z.string().trim().max(512).nullable().optional(),
    cnic_back_path: z.string().trim().max(512).nullable().optional(),
    shop_location_text: z.string().trim().max(500).nullable().optional(),
    document_path: z.string().trim().max(512).nullable().optional(),
  }),
});

type SellerRow = {
  id: string;
  userId: string;
  shopName: string;
  slug: string;
  description: string;
  currentAddress: string | null;
  completeAddress: string | null;
  contactEmail: string | null;
  phone: string | null;
  documentPath: string | null;
  shopImageUrl: string | null;
  shopLat: unknown;
  shopLng: unknown;
  shopLocationLabel: string;
  showShopOnMap: boolean;
  vendorType: string | null;
  businessType: string;
  allowPublishingWithoutReview: boolean;
  ownerFullName: string | null;
  cnicNumber: string | null;
  cnicFrontPath: string | null;
  cnicBackPath: string | null;
  shopLocationText: string | null;
  minimumOrderValue: unknown;
  shopIsOpen: boolean;
  preparationMinutes: number;
  vendorLocked: boolean;
  vendorLockedAt: Date | null;
  vendorLockedById: string | null;
  vendorLockReason: string | null;
  status: SellerStatus;
  rejectionReason: string | null;
  reviewedById: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

function mapSellerProfile(row: SellerRow) {
  return {
    id: row.id,
    user_id: row.userId,
    shop_name: row.shopName,
    slug: row.slug,
    description: row.description,
    current_address: row.currentAddress,
    complete_address: row.completeAddress,
    contact_email: row.contactEmail,
    phone: row.phone,
    document_path: row.documentPath,
    shop_image_url: row.shopImageUrl,
    shop_lat: row.shopLat === null ? null : decimal(row.shopLat),
    shop_lng: row.shopLng === null ? null : decimal(row.shopLng),
    shop_location_label: row.shopLocationLabel,
    show_shop_on_map: row.showShopOnMap,
    business_type: row.businessType,
    allow_product_publishing_without_review: row.allowPublishingWithoutReview,
    vendor_type: row.vendorType,
    owner_full_name: row.ownerFullName,
    cnic_number: row.cnicNumber,
    cnic_front_path: row.cnicFrontPath,
    cnic_back_path: row.cnicBackPath,
    shop_location_text: row.shopLocationText,
    minimum_order_value: decimal(row.minimumOrderValue),
    shop_is_open: row.shopIsOpen,
    preparation_minutes: row.preparationMinutes,
    vendor_locked: row.vendorLocked,
    vendor_locked_at: iso(row.vendorLockedAt),
    vendor_locked_by: row.vendorLockedById,
    vendor_lock_reason: row.vendorLockReason,
    status: row.status.toLowerCase(),
    rejection_reason: row.rejectionReason,
    reviewed_by: row.reviewedById,
    reviewed_at: iso(row.reviewedAt),
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
  };
}

function sellerData(body: z.infer<typeof sellerSchema>['body']) {
  return {
    shopName: body.shop_name,
    slug: body.slug,
    description: body.description,
    currentAddress: body.current_address,
    completeAddress: body.complete_address,
    contactEmail: body.contact_email.trim().toLowerCase(),
    phone: body.phone ? normalizePhone(body.phone) : null,
    shopImageUrl: body.shop_image_url ?? null,
    shopLat: body.shop_lat ?? null,
    shopLng: body.shop_lng ?? null,
    shopLocationLabel: body.shop_location_label ?? body.current_address,
    showShopOnMap: body.show_shop_on_map ?? false,
    vendorType: body.vendor_type ?? null,
    businessType: body.business_type ?? 'individual_seller',
    ownerFullName: body.owner_full_name ?? null,
    cnicNumber: body.cnic_number ?? null,
    cnicFrontPath: body.cnic_front_path ?? null,
    cnicBackPath: body.cnic_back_path ?? null,
    shopLocationText: body.shop_location_text ?? null,
    documentPath: body.document_path ?? null,
    shopHours: {},
  };
}

async function assertSellerEmail(userId: string, contactEmail: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
  if (contactEmail.trim().toLowerCase() !== user.email.trim().toLowerCase()) {
    throw new ApiError(400, 'EMAIL_MISMATCH', 'Seller application email must match the email address of your signed-in JTBazar account.');
  }
}

router.get('/seller-profile', asyncHandler(async (req, res) => {
  const row = await prisma.sellerProfile.findUnique({ where: { userId: req.auth!.userId } });
  res.json({ profile: row ? mapSellerProfile(row) : null });
}));

router.post('/seller-profile', validate(sellerSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof sellerSchema>).body;
  await assertSellerEmail(req.auth!.userId, body.contact_email);
  const existing = await prisma.sellerProfile.findUnique({ where: { userId: req.auth!.userId }, select: { id: true } });
  if (existing) {
    throw new ApiError(409, 'SELLER_PROFILE_EXISTS', 'A seller application already exists. Open your seller application to review or update it.');
  }
  const row = await prisma.sellerProfile.create({
    data: { userId: req.auth!.userId, status: SellerStatus.PENDING, ...sellerData(body) },
  });
  res.status(201).json({ profile: mapSellerProfile(row) });
}));

router.put('/seller-profile', validate(sellerSchema), asyncHandler(async (req, res) => {
  const body = (req.parsed as z.infer<typeof sellerSchema>).body;
  await assertSellerEmail(req.auth!.userId, body.contact_email);
  const existing = await prisma.sellerProfile.findUnique({ where: { userId: req.auth!.userId }, select: { id: true } });
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Seller application not found.');
  const row = await prisma.sellerProfile.update({
    where: { id: existing.id },
    data: sellerData(body),
  });
  res.json({ profile: mapSellerProfile(row) });
}));

router.post('/seller-profile/resubmit', asyncHandler(async (req, res) => {
  const existing = await prisma.sellerProfile.findUnique({ where: { userId: req.auth!.userId } });
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Seller application not found.');
  if (existing.status !== SellerStatus.REJECTED) {
    throw new ApiError(400, 'INVALID_STATUS', 'Only a rejected seller application can be resubmitted.');
  }
  const row = await prisma.sellerProfile.update({
    where: { id: existing.id },
    data: {
      status: SellerStatus.PENDING,
      rejectionReason: null,
      reviewedById: null,
      reviewedAt: null,
    },
  });
  res.json({ profile: mapSellerProfile(row) });
}));

router.get('/evidence-url', asyncHandler(async (req, res) => {
  const path = String(req.query.path ?? '');
  if (!path.startsWith(`${req.auth!.userId}/`)) {
    throw new ApiError(403, 'FORBIDDEN', 'You can only access your own evidence.');
  }
  const token = jwt.sign({ path }, env.JWT_ACCESS_SECRET, {
    expiresIn: '10m',
    issuer: 'jtbazar-evidence',
  });
  res.json({ url: `/files/evidence?path=${encodeURIComponent(path)}&token=${encodeURIComponent(token)}` });
}));

const signedUrlSchema = z.object({
  query: z.object({
    bucket: z.enum(['customer-avatars', 'vendor-documents', 'complaint-evidence', 'driver-documents']),
    path: z.string().min(1).max(300),
  }),
});

router.get('/file-url', validate(signedUrlSchema), asyncHandler(async (req, res) => {
  const { bucket, path } = (req.parsed as z.infer<typeof signedUrlSchema>).query;
  if (!path.startsWith(`${req.auth!.userId}/`)) {
    throw new ApiError(403, 'FORBIDDEN', 'You can only access your own files.');
  }
  const token = jwt.sign({ bucket, path }, env.JWT_ACCESS_SECRET, {
    expiresIn: '10m',
    issuer: 'jtbazar-file',
  });
  res.json({ url: `/files/signed?bucket=${encodeURIComponent(bucket)}&path=${encodeURIComponent(path)}&token=${encodeURIComponent(token)}` });
}));

router.post('/push-test', asyncHandler(async (req, res) => {
  const token = String(req.body?.token ?? '').trim().slice(0, 512);
  if (!token) throw new ApiError(400, 'VALIDATION_ERROR', 'A registered push token is required.');
  const registered = await prisma.pushToken.findFirst({ where: { token, userId: req.auth!.userId } });
  if (!registered) throw new ApiError(404, 'NOT_FOUND', 'Push token is not registered for this account.');
  await prisma.notificationOutbox.create({
    data: {
      channel: OutboxChannel.PUSH,
      dedupeKey: `push-test:${req.auth!.userId}:${Date.now()}`,
      recipientUserId: req.auth!.userId,
      subject: 'JTBazar test notification',
      payload: { event: 'push_test', token },
    },
  });
  res.json({ accepted: true });
}));

router.post('/email-event', asyncHandler(async (_req, res) => {
  // Email delivery is handled by the transactional outbox; client-triggered
  // notifications are accepted but never trusted as proof of delivery.
  res.json({ accepted: true });
}));

export default router;
