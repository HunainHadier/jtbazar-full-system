import { z } from 'zod';
import { prisma } from '../../config/database';
import { ApiError } from '../../middleware/errorHandler';

export const addressBodySchema = z.object({
  recipient_name: z.string().trim().min(1).max(150),
  phone: z.string().trim().regex(/^(?:03\d{9}|\+923\d{9})$/, 'Enter exactly 03001234567 or +923001234567.'),
  address_line_1: z.string().trim().min(1).max(240),
  address_line_2: z.string().trim().max(240).nullable().optional(),
  city: z.string().trim().min(1).max(120),
  province: z.string().trim().max(120).nullable().optional(),
  postal_code: z.string().trim().max(32).nullable().optional(),
  delivery_instructions: z.string().trim().max(500).nullable().optional(),
  location_label: z.string().trim().max(60).nullable().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  is_default: z.boolean().optional(),
});

export const createAddressSchema = z.object({ body: addressBodySchema });
export const updateAddressSchema = z.object({
  body: addressBodySchema.partial(),
  params: z.object({ id: z.string().uuid() }),
});
export const addressIdSchema = z.object({ params: z.object({ id: z.string().uuid() }) });

export type AddressBody = z.infer<typeof addressBodySchema>;
export type AddressPatch = z.infer<typeof updateAddressSchema>['body'];

export interface AddressView {
  id: string;
  recipient_name: string;
  phone: string;
  address_line_1: string;
  address_line_2: string | null;
  city: string;
  province: string | null;
  postal_code: string | null;
  delivery_instructions: string | null;
  location_label: string | null;
  latitude: number | null;
  longitude: number | null;
  is_default: boolean;
  created_at: string | null;
  updated_at: string | null;
}

type AddressRow = {
  id: string;
  recipientName: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  province: string | null;
  postalCode: string | null;
  deliveryInstructions: string | null;
  locationLabel: string | null;
  latitude: unknown;
  longitude: unknown;
  isDefault: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
};

type AddressDelegate = typeof prisma.address;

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

function mapAddress(row: AddressRow): AddressView {
  return {
    id: row.id,
    recipient_name: row.recipientName,
    phone: row.phone,
    address_line_1: row.line1,
    address_line_2: row.line2,
    city: row.city,
    province: row.province,
    postal_code: row.postalCode,
    delivery_instructions: row.deliveryInstructions,
    location_label: row.locationLabel,
    latitude: decimal(row.latitude),
    longitude: decimal(row.longitude),
    is_default: row.isDefault,
    created_at: iso(row.createdAt ?? null),
    updated_at: iso(row.updatedAt ?? null),
  };
}

function toBody(row: AddressRow): AddressBody {
  return {
    recipient_name: row.recipientName,
    phone: row.phone,
    address_line_1: row.line1,
    address_line_2: row.line2,
    city: row.city,
    province: row.province,
    postal_code: row.postalCode,
    delivery_instructions: row.deliveryInstructions,
    location_label: row.locationLabel,
    latitude: decimal(row.latitude),
    longitude: decimal(row.longitude),
    is_default: row.isDefault,
  };
}

function dataFrom(body: AddressBody, userId: string, isDefault: boolean) {
  return {
    recipientName: body.recipient_name,
    phone: normalizePhone(body.phone),
    line1: body.address_line_1,
    line2: body.address_line_2 ?? null,
    city: body.city,
    province: body.province ?? null,
    postalCode: body.postal_code ?? null,
    deliveryInstructions: body.delivery_instructions ?? null,
    locationLabel: body.location_label ?? null,
    latitude: body.latitude ?? null,
    longitude: body.longitude ?? null,
    isDefault,
    defaultScopeKey: isDefault ? userId : null,
  };
}

function isDefaultConflict(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === 'object' &&
      'code' in error &&
      (error as { code?: unknown }).code === 'P2002',
  );
}

function translateWriteError(error: unknown): never {
  if (isDefaultConflict(error)) {
    throw new ApiError(409, 'ADDRESS_DEFAULT_CONFLICT', 'The default address changed. Please try again.');
  }
  if (
    error &&
    typeof error === 'object' &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2003'
  ) {
    throw new ApiError(400, 'NOT_FOUND', 'The address is no longer available.');
  }
  throw error;
}

async function withDefaultRetry<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      if (!isDefaultConflict(error)) throw error;
      if (attempt === 2) translateWriteError(error);
    }
  }
  throw new ApiError(409, 'ADDRESS_DEFAULT_CONFLICT', 'The default address changed. Please try again.');
}

async function clearDefaults(address: AddressDelegate, userId: string, exceptId?: string): Promise<void> {
  await address.updateMany({
    where: {
      userId,
      isDefault: true,
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
    data: { isDefault: false, defaultScopeKey: null },
  });
}

async function promoteAnotherAddress(
  address: AddressDelegate,
  userId: string,
  excludedId: string,
): Promise<void> {
  await clearDefaults(address, userId);
  const candidate = await address.findFirst({
    where: { userId, id: { not: excludedId } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  if (!candidate) return;
  await address.update({
    where: { id: candidate.id },
    data: { isDefault: true, defaultScopeKey: userId },
  });
}

async function findOwnedAddress(address: AddressDelegate, userId: string, id: string): Promise<AddressRow> {
  const row = await address.findFirst({ where: { id, userId } });
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'Address not found.');
  return row as AddressRow;
}

export async function listCustomerAddresses(userId: string): Promise<{ addresses: AddressView[] }> {
  const rows = await prisma.address.findMany({
    where: { userId },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
  });
  return { addresses: (rows as AddressRow[]).map(mapAddress) };
}

export async function createCustomerAddress(userId: string, body: AddressBody): Promise<{ address: AddressView }> {
  const input = addressBodySchema.parse(body);
  const isDefault = input.is_default === true;
  const row = await withDefaultRetry(() =>
    prisma.$transaction(async (tx) => {
      if (isDefault) await clearDefaults(tx.address, userId);
      return tx.address.create({ data: { userId, ...dataFrom(input, userId, isDefault) } });
    }),
  );
  return { address: mapAddress(row as AddressRow) };
}

export async function updateCustomerAddress(
  userId: string,
  id: string,
  patch: AddressPatch,
): Promise<{ address: AddressView }> {
  const row = await withDefaultRetry(() =>
    prisma.$transaction(async (tx) => {
      const existing = await findOwnedAddress(tx.address, userId, id);
      const merged = addressBodySchema.parse({ ...toBody(existing), ...patch });
      const isDefault = merged.is_default === true;
      if (isDefault) await clearDefaults(tx.address, userId, existing.id);
      const updated = await tx.address.update({
        where: { id: existing.id },
        data: dataFrom(merged, userId, isDefault),
      });
      if (existing.isDefault && !isDefault) {
        await promoteAnotherAddress(tx.address, userId, existing.id);
      }
      return updated;
    }),
  );
  return { address: mapAddress(row as AddressRow) };
}

export async function deleteCustomerAddress(userId: string, id: string): Promise<{ deleted: true }> {
  await withDefaultRetry(() =>
    prisma.$transaction(async (tx) => {
      const existing = await tx.address.findFirst({
        where: { id, userId },
        select: { id: true, isDefault: true },
      });
      if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Address not found.');
      const removed = await tx.address.deleteMany({ where: { id: existing.id, userId } });
      if (!removed.count) throw new ApiError(404, 'NOT_FOUND', 'Address not found.');
      if (existing.isDefault) await promoteAnotherAddress(tx.address, userId, existing.id);
      return { deleted: true as const };
    }),
  );
  return { deleted: true };
}

export async function setCustomerDefaultAddress(
  userId: string,
  id: string,
): Promise<{ updated: true; address: AddressView }> {
  const row = await withDefaultRetry(() =>
    prisma.$transaction(async (tx) => {
      const existing = await findOwnedAddress(tx.address, userId, id);
      await clearDefaults(tx.address, userId, existing.id);
      return tx.address.update({
        where: { id: existing.id },
        data: { isDefault: true, defaultScopeKey: userId },
      });
    }),
  );
  return { updated: true, address: mapAddress(row as AddressRow) };
}

export async function assertCheckoutAddressOwnership(userId: string, addressId?: string | null): Promise<void> {
  if (!addressId) return;
  const owned = await prisma.address.findFirst({
    where: { id: addressId, userId },
    select: { id: true },
  });
  if (!owned) {
    throw new ApiError(400, 'ADDRESS_NOT_OWNED', 'The selected address is not available.');
  }
}
