import { randomUUID } from 'node:crypto';

/**
 * Convert human text into a URL-safe slug. The fallback keeps a generated
 * value valid when the source contains only symbols or non-latin characters.
 */
export function slugify(value: unknown, fallback = 'item'): string {
  const text = String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return (text || fallback).slice(0, 200);
}

/** Short random suffix used to keep generated slugs unique without user input. */
export function shortId(length = 6): string {
  return randomUUID().replace(/-/g, '').slice(0, Math.max(1, length));
}

/** Add a short suffix while respecting a database column length limit. */
export function withUniqueSuffix(base: string, maxLength: number, length = 6): string {
  const suffix = `-${shortId(length)}`;
  return `${base.slice(0, Math.max(1, maxLength - suffix.length))}${suffix}`;
}

/** Generate a readable product/variant code such as JTB-BLUE-COTTON-SHIRT. */
export function codeFromName(value: unknown, prefix = 'JTB'): string {
  const slug = slugify(value, '');
  return (slug ? `${prefix}-${slug.toUpperCase()}` : '').slice(0, 120);
}

/** Generate a deterministic variant code from a product code and option pair. */
export function variantCode(productCode: string, optionLabel: string, optionValue: string): string {
  const base = (productCode.trim() || 'JTB').toUpperCase();
  const parts = [optionLabel, optionValue]
    .map((part) => slugify(part, '').toUpperCase())
    .filter(Boolean);
  return (parts.length ? `${base}-${parts.join('-')}` : base).slice(0, 120);
}
