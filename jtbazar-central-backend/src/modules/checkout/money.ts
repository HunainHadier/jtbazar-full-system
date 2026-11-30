import { Prisma } from '@prisma/client';

/**
 * Checkout money representation.
 *
 * All internal calculations use Prisma.Decimal (decimal.js). Only the API
 * boundary converts back to a JS number, preserving the existing response
 * contract without introducing floating-point arithmetic into pricing.
 */
export type Money = Prisma.Decimal;

const HALF_UP = Prisma.Decimal.ROUND_HALF_UP;

export function decimal(value: unknown): Money {
  if (value instanceof Prisma.Decimal) return value;
  if (typeof value === 'bigint') return new Prisma.Decimal(value.toString());
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return new Prisma.Decimal(0);
    // decimal.js parses numbers using their shortest decimal representation;
    // stringify first so API/DTO numbers cannot leak binary noise.
    return new Prisma.Decimal(String(value));
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed || !Number.isFinite(Number(trimmed))) return new Prisma.Decimal(0);
    return new Prisma.Decimal(trimmed);
  }
  return new Prisma.Decimal(0);
}

/** Round to the database money boundary (2 decimals, half-up). */
export function money(value: unknown): Money {
  return decimal(value).toDecimalPlaces(2, HALF_UP);
}

/** Clamp a percentage to 0..100 without converting it to a JS float. */
export function percent(value: unknown): Money {
  const parsed = decimal(value);
  if (parsed.isNegative()) return new Prisma.Decimal(0);
  if (parsed.greaterThan(100)) return new Prisma.Decimal(100);
  return parsed;
}

export function sumMoney(values: Money[]): Money {
  return values.reduce((total, value) => total.plus(value), new Prisma.Decimal(0));
}

/** Convert a calculated money value to the legacy numeric API contract. */
export function apiMoney(value: unknown): number {
  return money(value).toNumber();
}

/** Compare money values exactly. */
export function isZero(value: Money): boolean {
  return value.isZero();
}
