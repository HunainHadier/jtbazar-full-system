import { Prisma } from '@prisma/client';

type InventoryClient = Prisma.TransactionClient;

export function availableQuantity(row: { quantity: number; reservedQuantity?: number | null }): number {
  return Math.max(0, Number(row.quantity) - Number(row.reservedQuantity ?? 0));
}

export async function reserveInventory(
  client: InventoryClient,
  input: { productId: string; variantId: string | null; quantity: number },
): Promise<boolean> {
  if (!Number.isInteger(input.quantity) || input.quantity < 1) return false;
  const variantWhere = input.variantId === null
    ? Prisma.sql`variantId IS NULL`
    : Prisma.sql`variantId = ${input.variantId}`;
  const updated = await client.$executeRaw(
    Prisma.sql`
      UPDATE Inventory
      SET reservedQuantity = reservedQuantity + ${input.quantity}, updatedAt = NOW(6)
      WHERE productId = ${input.productId}
        AND ${variantWhere}
        AND quantity - reservedQuantity >= ${input.quantity}
    `,
  );
  return updated === 1;
}

export async function releaseInventoryReservation(
  client: InventoryClient,
  input: { productId: string; variantId: string | null; quantity: number },
): Promise<boolean> {
  if (!Number.isInteger(input.quantity) || input.quantity < 1) return false;
  const variantWhere = input.variantId === null
    ? Prisma.sql`variantId IS NULL`
    : Prisma.sql`variantId = ${input.variantId}`;
  const updated = await client.$executeRaw(
    Prisma.sql`
      UPDATE Inventory
      SET reservedQuantity = reservedQuantity - ${input.quantity}, updatedAt = NOW(6)
      WHERE productId = ${input.productId}
        AND ${variantWhere}
        AND reservedQuantity >= ${input.quantity}
    `,
  );
  return updated === 1;
}

export async function consumeInventoryReservation(
  client: InventoryClient,
  input: { productId: string; variantId: string | null; quantity: number },
): Promise<boolean> {
  if (!Number.isInteger(input.quantity) || input.quantity < 1) return false;
  const variantWhere = input.variantId === null
    ? Prisma.sql`variantId IS NULL`
    : Prisma.sql`variantId = ${input.variantId}`;
  const updated = await client.$executeRaw(
    Prisma.sql`
      UPDATE Inventory
      SET quantity = quantity - ${input.quantity},
          reservedQuantity = reservedQuantity - ${input.quantity},
          updatedAt = NOW(6)
      WHERE productId = ${input.productId}
        AND ${variantWhere}
        AND quantity >= ${input.quantity}
        AND reservedQuantity >= ${input.quantity}
    `,
  );
  return updated === 1;
}

export async function restockInventory(
  client: InventoryClient,
  input: { productId: string; variantId: string | null; quantity: number },
): Promise<boolean> {
  if (!Number.isInteger(input.quantity) || input.quantity < 1) return false;
  const variantWhere = input.variantId === null
    ? Prisma.sql`variantId IS NULL`
    : Prisma.sql`variantId = ${input.variantId}`;
  const updated = await client.$executeRaw(
    Prisma.sql`
      UPDATE Inventory
      SET quantity = quantity + ${input.quantity}, updatedAt = NOW(6)
      WHERE productId = ${input.productId}
        AND ${variantWhere}
    `,
  );
  return updated === 1;
}

export async function setPhysicalStock(
  client: InventoryClient,
  input: { productId: string; variantId: string | null; quantity: number },
): Promise<{ id: string; quantity: number; reservedQuantity: number }> {
  if (!Number.isInteger(input.quantity) || input.quantity < 0) {
    throw new Error('Stock quantity must be a non-negative integer.');
  }
  const existing = await client.inventory.findFirst({
    where: { productId: input.productId, variantId: input.variantId },
  });
  if (!existing) {
    const created = await client.inventory.create({
      data: {
        productId: input.productId,
        variantId: input.variantId,
        quantity: input.quantity,
        reservedQuantity: 0,
      },
      select: { id: true, quantity: true, reservedQuantity: true },
    });
    return {
      id: created.id,
      quantity: Number(created.quantity ?? input.quantity),
      reservedQuantity: Number(created.reservedQuantity ?? 0),
    };
  }
  await client.$executeRaw(
    Prisma.sql`
      UPDATE Inventory
      SET quantity = GREATEST(${input.quantity}, reservedQuantity), updatedAt = NOW(6)
      WHERE id = ${existing.id}
    `,
  );
  const reservedQuantity = Number((existing as { reservedQuantity?: number }).reservedQuantity ?? 0);
  return {
    id: existing.id,
    quantity: Math.max(input.quantity, reservedQuantity),
    reservedQuantity,
  };
}
