import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { env } from '../../config/env';
import { ApiError } from '../../middleware/errorHandler';
import { apiMoney, decimal, money, type Money } from './money';

export const DELIVERY_QUOTE_TTL_MS = 15 * 60 * 1000;
export const DELIVERY_QUOTE_TTL_SECONDS = DELIVERY_QUOTE_TTL_MS / 1000;

interface DeliverySettingsClient {
  appSetting: {
    findUnique(args: { where: { key: string } }): Promise<{ value: unknown } | null>;
  };
}

export interface DeliveryPricing {
  standardFee: Money;
  fee: Money;
  distanceKm: Money | null;
  pricingMode: 'standard' | 'distance';
  freeDelivery: boolean;
  configFingerprint: string;
  maxDistanceKm: number | null;
}

interface QuoteTokenPayload {
  v: 1;
  jti: string;
  sub: string;
  iat: number;
  exp: number;
  mode: 'standard' | 'distance';
  lat: string;
  lng: string;
  cfg: string;
  fee: string;
}

export interface DeliveryQuoteResponse {
  distance_km: number | null;
  delivery_fee: number;
  pricing_mode: 'standard' | 'distance';
  currency: 'PKR';
  token: string;
  quote_id: string;
  issued_at: string;
  expires_at: string;
  valid_for_seconds: number;
}

function settingValue(setting: { value: unknown } | null): unknown {
  return setting?.value ?? null;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value as Record<string, unknown>)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const radians = (value: number) => (value * Math.PI) / 180;
  const dLat = radians(lat2 - lat1);
  const dLng = radians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

function coordinateKey(value: number | null | undefined): string {
  return value === null || value === undefined || !Number.isFinite(value)
    ? ''
    : decimal(value).toDecimalPlaces(7, Prisma.Decimal.ROUND_HALF_UP).toFixed(7);
}

function signingKey(): Buffer {
  // Domain separation keeps quote tokens unrelated to auth tokens while using
  // an existing server secret; no new environment variable is required.
  return createHash('sha256').update(`jtbazar-delivery-quote:${env.JWT_ACCESS_SECRET}`).digest();
}

function encodePayload(payload: QuoteTokenPayload): string {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

function signBody(body: string): string {
  return createHmac('sha256', signingKey()).update(body).digest('base64url');
}

export function issueDeliveryQuote(
  userId: string,
  pricing: DeliveryPricing,
  lat: number | null,
  lng: number | null,
  now = Date.now(),
): DeliveryQuoteResponse {
  const issuedAt = now;
  const payload: QuoteTokenPayload = {
    v: 1,
    jti: randomUUID(),
    sub: userId,
    iat: issuedAt,
    exp: issuedAt + DELIVERY_QUOTE_TTL_MS,
    mode: pricing.pricingMode,
    lat: coordinateKey(lat),
    lng: coordinateKey(lng),
    cfg: pricing.configFingerprint,
    fee: money(pricing.fee).toFixed(2),
  };
  const body = encodePayload(payload);
  return {
    distance_km: pricing.distanceKm?.toNumber() ?? null,
    delivery_fee: apiMoney(pricing.fee),
    pricing_mode: pricing.pricingMode,
    currency: 'PKR',
    token: `${body}.${signBody(body)}`,
    quote_id: payload.jti,
    issued_at: new Date(payload.iat).toISOString(),
    expires_at: new Date(payload.exp).toISOString(),
    valid_for_seconds: DELIVERY_QUOTE_TTL_SECONDS,
  };
}

export function verifyDeliveryQuote(
  token: string | null | undefined,
  expected: {
    userId: string;
    lat: number | null;
    lng: number | null;
    pricing: DeliveryPricing;
    now?: number;
  },
): void {
  const invalid = () => new ApiError(
    409,
    'DELIVERY_QUOTE_INVALID',
    'The delivery quote could not be verified. Refresh your delivery location and try again.',
    { requires_requote: true },
  );

  if (!token || typeof token !== 'string') {
    throw new ApiError(
      409,
      'DELIVERY_QUOTE_REQUIRED',
      'Refresh your delivery location to get a current delivery quote.',
      { requires_requote: true },
    );
  }
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) throw invalid();

  const expectedSignature = Buffer.from(signBody(parts[0]), 'utf8');
  const suppliedSignature = Buffer.from(parts[1], 'utf8');
  if (
    expectedSignature.length !== suppliedSignature.length ||
    !timingSafeEqual(expectedSignature, suppliedSignature)
  ) {
    throw invalid();
  }

  let payload: QuoteTokenPayload;
  try {
    payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as QuoteTokenPayload;
  } catch {
    throw invalid();
  }
  if (
    payload?.v !== 1 ||
    typeof payload.jti !== 'string' ||
    typeof payload.sub !== 'string' ||
    !Number.isInteger(payload.iat) ||
    !Number.isInteger(payload.exp) ||
    (payload.exp - payload.iat) !== DELIVERY_QUOTE_TTL_MS ||
    (payload.mode !== 'standard' && payload.mode !== 'distance')
  ) {
    throw invalid();
  }
  if (payload.sub !== expected.userId) throw invalid();
  if (
    payload.lat !== coordinateKey(expected.lat) ||
    payload.lng !== coordinateKey(expected.lng) ||
    payload.mode !== expected.pricing.pricingMode
  ) {
    throw invalid();
  }
  if (payload.cfg !== expected.pricing.configFingerprint) {
    throw new ApiError(
      409,
      'DELIVERY_CONFIG_CHANGED',
      'Delivery charges changed after your quote. Review the new delivery fee and try again.',
      { requires_requote: true },
    );
  }
  if (payload.fee !== expected.pricing.fee.toFixed(2)) throw invalid();

  const now = expected.now ?? Date.now();
  if (payload.exp <= now) {
    throw new ApiError(
      409,
      'DELIVERY_QUOTE_EXPIRED',
      'Your delivery quote expired. Refresh your location to get a current quote.',
      {
        requires_requote: true,
        issued_at: new Date(payload.iat).toISOString(),
        expires_at: new Date(payload.exp).toISOString(),
      },
    );
  }
}

/**
 * Resolve delivery charges from AppSetting only. Coordinates, slabs and
 * configuration are always interpreted server-side.
 */
export async function resolveDeliveryPricing(
  client: DeliverySettingsClient,
  lat: number | null,
  lng: number | null,
): Promise<DeliveryPricing> {
  const [feeSetting, pricingSetting, freeSetting] = await Promise.all([
    client.appSetting.findUnique({ where: { key: 'store.delivery_fee' } }),
    client.appSetting.findUnique({ where: { key: 'store.delivery_pricing' } }),
    client.appSetting.findUnique({ where: { key: 'store.free_delivery_enabled' } }),
  ]);
  const standardFee = money(settingValue(feeSetting) ?? 250);
  const freeDelivery = settingValue(freeSetting) === true;
  const rawPricing = settingValue(pricingSetting);
  const fingerprint = createHash('sha256').update(stableJson({
    standard_fee: standardFee.toFixed(2),
    free_delivery: freeDelivery,
    pricing: rawPricing,
  })).digest('hex');

  const base: DeliveryPricing = {
    standardFee,
    fee: standardFee,
    distanceKm: null,
    pricingMode: 'standard',
    freeDelivery,
    configFingerprint: fingerprint,
    maxDistanceKm: null,
  };

  if (
    lat === null || lng === null ||
    !Number.isFinite(lat) || !Number.isFinite(lng) ||
    lat < -90 || lat > 90 || lng < -180 || lng > 180 ||
    !rawPricing || typeof rawPricing !== 'object' || Array.isArray(rawPricing)
  ) {
    return base;
  }

  const record = rawPricing as Record<string, unknown>;
  const originLat = Number(record.origin_lat ?? record.originLat);
  const originLng = Number(record.origin_lng ?? record.originLng);
  const rawSlabs = Array.isArray(record.slabs) ? record.slabs : [];
  const slabs = rawSlabs
    .map((slab) => {
      if (!slab || typeof slab !== 'object') return null;
      const entry = slab as Record<string, unknown>;
      const maxKm = Number(entry.max_km ?? entry.maxKm);
      const fee = money(entry.fee);
      return Number.isFinite(maxKm) && maxKm > 0 && fee.greaterThanOrEqualTo(0)
        ? { maxKm, fee }
        : null;
    })
    .filter((slab): slab is { maxKm: number; fee: Money } => slab !== null)
    .sort((left, right) => left.maxKm - right.maxKm);

  if (
    !Number.isFinite(originLat) || !Number.isFinite(originLng) ||
    originLat < -90 || originLat > 90 || originLng < -180 || originLng > 180 ||
    slabs.length === 0
  ) {
    return base;
  }

  const rawDistance = haversineKm(originLat, originLng, lat, lng);
  if (!Number.isFinite(rawDistance) || rawDistance < 0) return base;
  const distanceKm = money(rawDistance);
  const finalSlab = slabs[slabs.length - 1]!;
  if (rawDistance > finalSlab.maxKm) {
    throw new ApiError(
      422,
      'DELIVERY_UNAVAILABLE',
      'Delivery is not available for this address.',
      {
        distance_km: distanceKm.toNumber(),
        max_delivery_km: finalSlab.maxKm,
        requires_new_location: true,
      },
    );
  }
  const matched = slabs.find((slab) => rawDistance <= slab.maxKm) ?? finalSlab;
  return {
    ...base,
    fee: matched.fee,
    distanceKm,
    pricingMode: 'distance',
    maxDistanceKm: finalSlab.maxKm,
  };
}
