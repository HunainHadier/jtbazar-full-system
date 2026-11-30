# Checkout & COD implementation notes

These notes record the implemented checkout rules where `docs/DECISIONS.md`
contains recommendations rather than already-approved customer pricing changes.

## Combined delivery fee (implemented)

- The customer-facing Parent Order is charged exactly one combined delivery fee.
- Fee allocation to the first Suborder is reporting-only; no additional fee is
  charged per vendor or per Suborder.
- `docs/DECISIONS.md` recommends `additional_delivery_fee` for each extra vendor.
  That recommendation has **not** been approved as a customer-pricing change, so
  it is intentionally not implemented. Enabling it would require an explicit
  business decision and a separate frontend/API pricing review.

## Delivery quote validity (implemented)

- `GET /api/v1/orders/delivery-quote` returns a signed, opaque token with
  server-generated `issued_at` and `expires_at` (15 minutes).
- The token binds the authenticated customer, coordinates, pricing mode,
  delivery-configuration fingerprint and quoted fee.
- Checkout re-reads delivery settings and verifies the token age and bindings.
  Client timestamps and client-supplied fees are never trusted.
- Expired, altered, wrong-user, wrong-coordinate or changed-configuration quotes
  return structured `409` errors with `requires_requote: true`.
- The token is excluded from the idempotency fingerprint because it is a
  short-lived proof, not a business payload. A customer can refresh an expired
  quote and retry the same logical checkout with the same idempotency key.
- Duplicate order creation remains prevented by the checkout idempotency key.

## Delivery distance boundary (implemented)

- Distance is computed server-side from `store.delivery_pricing.origin_lat`,
  `origin_lng` and configured slabs using the haversine formula.
- A distance inside a slab, including its upper boundary, uses that slab's fee.
- A distance beyond the final slab returns `422 DELIVERY_UNAVAILABLE`; the final
  slab fee is never applied to unlimited distances.
- Missing or malformed slab configuration safely falls back to the standard
  `store.delivery_fee` instead of inventing slabs or prices.

## Money precision (implemented)

- Checkout calculations use `Prisma.Decimal` (decimal.js) from catalog input
  through line totals, discounts, delivery fee, Parent Order total, Suborder
  totals, COD expectations and the PaymentTransaction amount.
- Rounding is half-up to two decimals at the line-item boundary and again when
  writing the existing two-decimal API/database contract. There is no JS float
  arithmetic in the calculation pipeline.
- API responses still expose numeric money values to preserve the existing
  Customer Website contract.
- No database-wide money migration was performed; existing `DECIMAL(12,2)`
  columns remain authoritative.

## Still requires explicit business approval

- Per-extra-vendor delivery fee (`store.additional_delivery_fee`).
- Quote locking beyond the implemented 15-minute expiry and any order-level
  coupon redemption flow.
