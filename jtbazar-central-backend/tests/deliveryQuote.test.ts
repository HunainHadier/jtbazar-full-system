import { describe, expect, it } from 'vitest';
import {
  DELIVERY_QUOTE_TTL_MS,
  issueDeliveryQuote,
  resolveDeliveryPricing,
  verifyDeliveryQuote,
  type DeliveryPricing,
} from '../src/modules/checkout/deliveryQuote';
import { money } from '../src/modules/checkout/money';

const userId = '11111111-1111-4111-8111-111111111111';
const origin = { lat: 33.6844, lng: 73.0479 };

function settingClient(values: Record<string, unknown>) {
  return {
    appSetting: {
      findUnique: async ({ where }: { where: { key: string } }) => {
        const value = values[where.key];
        return value === undefined ? null : { value };
      },
    },
  };
}

function errorCode(run: () => void): string | null {
  try {
    run();
    return null;
  } catch (error) {
    return (error as { code?: string }).code ?? null;
  }
}

function destinationKm(lat: number, lng: number, km: number) {
  const radians = (value: number) => (value * Math.PI) / 180;
  const degrees = (value: number) => (value * 180) / Math.PI;
  const angular = km / 6371;
  const northLat = Math.asin(
    Math.sin(radians(lat)) * Math.cos(angular) + Math.cos(radians(lat)) * Math.sin(angular),
  );
  // Due north keeps longitude fixed and makes boundary distances deterministic.
  return { lat: degrees(northLat), lng };
}

const distanceSettings = {
  'store.delivery_fee': 250,
  'store.free_delivery_enabled': false,
  'store.delivery_pricing': {
    origin_lat: origin.lat,
    origin_lng: origin.lng,
    slabs: [{ max_km: 5, fee: 180 }, { max_km: 10, fee: 350 }],
  },
};

function standardPricing(fingerprint = 'cfg-standard'): DeliveryPricing {
  return {
    standardFee: money(250),
    fee: money(250),
    distanceKm: null,
    pricingMode: 'standard',
    freeDelivery: false,
    configFingerprint: fingerprint,
    maxDistanceKm: null,
  };
}

describe('delivery quote validity and distance slabs', () => {
  it('accepts a server-issued quote inside the 15-minute window', () => {
    const now = 1_800_000_000_000;
    const quote = issueDeliveryQuote(userId, standardPricing(), null, null, now);
    expect(quote.valid_for_seconds).toBe(900);
    expect(quote.issued_at).toBe(new Date(now).toISOString());
    expect(quote.expires_at).toBe(new Date(now + DELIVERY_QUOTE_TTL_MS).toISOString());
    expect(errorCode(() => verifyDeliveryQuote(quote.token, {
      userId,
      lat: null,
      lng: null,
      pricing: standardPricing(),
      now: now + 14 * 60_000,
    }))).toBeNull();
  });

  it('rejects an expired quote with a structured re-quote response', () => {
    const now = 1_800_000_000_000;
    const quote = issueDeliveryQuote(userId, standardPricing(), null, null, now);
    expect(errorCode(() => verifyDeliveryQuote(quote.token, {
      userId,
      lat: null,
      lng: null,
      pricing: standardPricing(),
      now: now + DELIVERY_QUOTE_TTL_MS + 1,
    }))).toBe('DELIVERY_QUOTE_EXPIRED');
  });

  it('ignores client-supplied timestamps and rejects altered quote payloads', () => {
    const now = 1_800_000_000_000;
    const quote = issueDeliveryQuote(userId, standardPricing(), null, null, now);
    // delivery_location_captured_at is provenance only; it cannot extend the quote.
    expect(errorCode(() => verifyDeliveryQuote(quote.token, {
      userId,
      lat: null,
      lng: null,
      pricing: standardPricing(),
      now: now + 60_000,
    }))).toBeNull();

    const [body, signature] = quote.token.split('.');
    const alteredBody = `${body!.slice(0, -2)}AA`;
    expect(errorCode(() => verifyDeliveryQuote(`${alteredBody}.${signature}`, {
      userId,
      lat: null,
      lng: null,
      pricing: standardPricing(),
      now,
    }))).toBe('DELIVERY_QUOTE_INVALID');
    expect(errorCode(() => verifyDeliveryQuote(`${body}.${signature}X`, {
      userId,
      lat: null,
      lng: null,
      pricing: standardPricing(),
      now,
    }))).toBe('DELIVERY_QUOTE_INVALID');
  });

  it('binds the quote to the authenticated customer, coordinates and delivery config', () => {
    const now = 1_800_000_000_000;
    const pricing = standardPricing();
    const quote = issueDeliveryQuote(userId, pricing, 31.5204, 74.3587, now);

    expect(errorCode(() => verifyDeliveryQuote(quote.token, {
      userId: '22222222-2222-4222-8222-222222222222',
      lat: 31.5204,
      lng: 74.3587,
      pricing,
      now,
    }))).toBe('DELIVERY_QUOTE_INVALID');
    expect(errorCode(() => verifyDeliveryQuote(quote.token, {
      userId,
      lat: 31.5205,
      lng: 74.3587,
      pricing,
      now,
    }))).toBe('DELIVERY_QUOTE_INVALID');
    expect(errorCode(() => verifyDeliveryQuote(quote.token, {
      userId,
      lat: 31.5204,
      lng: 74.3587,
      pricing: standardPricing('cfg-changed'),
      now,
    }))).toBe('DELIVERY_CONFIG_CHANGED');
  });

  it('prices inside the first slab, on the boundary and inside the final slab', async () => {
    const client = settingClient(distanceSettings);
    const first = await resolveDeliveryPricing(client, origin.lat + 0.001, origin.lng);
    expect(first.pricingMode).toBe('distance');
    expect(first.fee.toFixed(2)).toBe('180.00');

    const boundary = destinationKm(origin.lat, origin.lng, 5);
    const atBoundary = await resolveDeliveryPricing(client, boundary.lat, boundary.lng);
    expect(atBoundary.pricingMode).toBe('distance');
    expect(Number(atBoundary.distanceKm!.toFixed(3))).toBe(5);
    expect(atBoundary.fee.toFixed(2)).toBe('180.00');

    const finalSlab = destinationKm(origin.lat, origin.lng, 9);
    const insideFinal = await resolveDeliveryPricing(client, finalSlab.lat, finalSlab.lng);
    expect(insideFinal.fee.toFixed(2)).toBe('350.00');
  });

  it('blocks delivery beyond the final slab and handles missing or invalid config safely', async () => {
    const beyond = destinationKm(origin.lat, origin.lng, 10.01);
    let code: string | null = null;
    try {
      await resolveDeliveryPricing(settingClient(distanceSettings), beyond.lat, beyond.lng);
    } catch (error) {
      code = (error as { code?: string }).code ?? null;
    }
    expect(code).toBe('DELIVERY_UNAVAILABLE');

    const noConfig = await resolveDeliveryPricing(
      settingClient({ 'store.delivery_fee': 250 }),
      origin.lat,
      origin.lng,
    );
    expect(noConfig.pricingMode).toBe('standard');
    expect(noConfig.fee.toFixed(2)).toBe('250.00');

    const invalidConfig = await resolveDeliveryPricing(
      settingClient({
        'store.delivery_fee': 250,
        'store.delivery_pricing': { origin_lat: origin.lat, origin_lng: origin.lng, slabs: [] },
      }),
      origin.lat,
      origin.lng,
    );
    expect(invalidConfig.pricingMode).toBe('standard');
  });

  it('rejects out-of-range coordinates instead of silently pricing them', async () => {
    const pricing = await resolveDeliveryPricing(settingClient(distanceSettings), 91, origin.lng);
    expect(pricing.pricingMode).toBe('standard');
    expect(pricing.distanceKm).toBeNull();
  });
});
