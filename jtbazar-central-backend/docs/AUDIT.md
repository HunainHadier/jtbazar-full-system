# Phase 0 — Existing System Audit (read-only)

Audit date: 2026-11-29. No repository was edited. No database, Supabase project, API or storage was contacted. Only source files were read.

## 1. Working tree boundary

| Repository | Status observed | Action taken |
|---|---|---|
| `E:\Personal doc\jt-bazar-dev\front-ecommerce` | clean | none |
| `E:\Personal doc\jt-bazar-dev\jt-vendor-dashboard` | pre-existing modified `src/pages/Promotions.tsx` | left untouched |
| `E:\Personal doc\jt-bazar-dev\admin-dashboard-ecommers` | clean | none |

The new backend lives outside all three trees at `E:\Personal doc\jtbazar-central-backend`.

## 2. Client surface

| App | Stack | Routes / pages | Main flows |
|---|---|---|---|
| Customer frontend | Vite 6 + React 18 + TS + Tailwind + `@supabase/supabase-js` | 34 routes, 17 page files | catalog, shops, cart/wishlist, checkout, orders, cancellations/returns, seller application, auth/OTP/Google/MFA, support, profile/addresses/GPS |
| Vendor dashboard | same stack, pnpm 10 | 17 routes, 11 page files, 9 nav items | pickup, products/variants, inventory, promotions, reviews, support, settings, login/OTP/Google/MFA |
| Admin dashboard | same stack, pnpm 11, nested at `ecommers-admin-dashboard` | 7 router routes, 7 page files, 22 nav tabs | moderation, vendors/pickups, orders/manual orders/batches, drivers, refunds/settlements, cases/tickets, finance/settings/suspensions, 3-step auth |

## 3. Supabase surface

- Customer migrations: `front-ecommerce/supabase/migrations` — **155 SQL files + 1 test SQL**.
- Admin snapshot: `admin-dashboard-ecommers/supabase/schema.sql`, `manifest.json`, `storage-buckets.json`, `edge-functions-manifest.json`; **0 migration files**.
- Vendor: no Supabase folder.
- Edge Function sources: customer **8**, admin **9**. Customer-only: `storage-cleanup`. Admin-only: `auth-login-challenge`, `verify-current-password`.
- Client RPC calls: customer **13**, vendor **18**, admin **68**.
- Server/Edge RPC calls include `current_user_is_admin`, `customer_generate_delivery_otp`, `verify_push_webhook`, CNIC retention claim/complete/validate, and customer-only storage cleanup RPCs. One source string spells a completion RPC `...cnn...` instead of `...cnic...` — live verification pending.
- Directly referenced tables: customer **23**, vendor **19**, admin **34**.
- Storage buckets (10): `product-images`, `product-drafts`, `vendor-documents`, `complaint-evidence`, `shop-images`, `driver-documents`, `delivery-proofs`, `product-videos`, `customer-avatars`, `public-media`.
- Realtime: customer 1 channel (`storefront-catalog-changes`); vendor 0; admin 5 channels.
- Migration drift already recorded earlier: 237 live history versions vs 155 local files, only 38 exact matches. Snapshot is catalog-only, not a restorable backup.

## 4. Specific flows

### Checkout
`front-ecommerce/src/pages/CheckoutPage.tsx` + `src/services/orders/orderService.ts`:

- `p_platform='website'` only.
- `MAX_ORDER_LINES=50`; per-line quantity max `99`.
- Availability/stock guard plus food increment/minimum rules.
- Idempotency key `p_idempotency_key`, 8–120 chars, hashed with buyer in SQL.
- GPS optional; pin must be inside Pakistan, accuracy <= 500m, reverse-geocoded, saved with address + coordinates.
- COD gated by `store_settings.cod_enabled`; COD default on.
- Campaigns: single best offer, no stacking.

### Orders
- Statuses: `pending, confirmed, processing, shipped, delivered, cancelled` plus `partially_delivered`.
- Admin workflow tabs: `waiting_vendor → ready_for_delivery → shipped → partially_delivered`.
- Vendor pickup states: `awaiting_vendor / ready_for_pickup / picked_up / cancelled`.
- `vendor_mark_order_ready` requires a confirmed order and no cancelled lines.
- Delivery quote client calls `get_delivery_fee_quote`; definition not found in the 155 migrations — live-unverified.
- Customer self-cancel only while `pending` via `cancel_customer_order`.
- Returns/refunds go through `marketplace_cases`; evidence required for return/complaint; admin decides/refunds via admin RPCs; COD today.

### Vendor permissions
- RLS/RPCs require AAL2 when TOTP is enrolled.
- Seller approval, vendor lock and publish permission are admin-only.
- Vendor must confirm pickup before JTBazar collection.
- `vendor_set_product_inventory_bulk` is called by the client but live availability/permissions are unverified.

### Admin controls and auth
- Admin auth is 3-step: password → 6-digit email OTP → TOTP MFA.
- Role check via `current_user_is_admin`; suspension via admin account-suspension function.
- Finance via settlement/refund RPCs.
- Customer: password → email OTP; Google OAuth blocked for password accounts; recovery OTP/link; MFA gate.
- Vendor: password → OTP, Google, opt-in TOTP.

## 5. Patterns to replace in the new backend

1. **Service-role bypass:** Edge Functions create an admin client from `SUPABASE_SERVICE_ROLE_KEY` and then perform their own `current_user_is_admin` check. New backend: scoped DB user plus explicit `requireAuth / requireRole / requireAal2 / scopeOwner` middleware. No service credential in the request path.
2. **Temporary login for password verification:** `auth-login-challenge` and `verify-current-password` do password-grant login then revoke a temporary session. New backend: direct bcrypt verify plus single-use hashed challenge token with TTL and binding.
3. **Plaintext OTP:** `customer_generate_delivery_otp` returns a 6-digit code to `commerce-email`, which embeds it in email HTML; `manual_order_delivery_otp_secrets` stores `otp_code` in plaintext. New backend: HMAC hash, TTL, attempt cap, constant-time compare; response only `dispatched`, `masked_email`, `expires_in_seconds`.
4. **Hard-coded identifiers:** owner account id and Firebase project id appear as literals. New backend: config table/env; no literals in source.
5. **Duplicate domains:** `marketplace_cases` and `buyer_complaints` overlap; normal and manual driver/OTP tables duplicate the same lifecycle. New backend: unified `cases` and `order_source` on shared fulfillment tables.
6. **Legacy config default:** `store_settings.store_name` still defaults to an old marketplace name. New backend config uses JTBazar.
7. **Email dedupe:** `email_notification_events` insert-claim works but is function-local. New backend: transactional outbox with retry and dead-letter.
8. **CORS:** several functions use `*`; new backend uses an explicit origin allowlist.
9. **Realtime + polling:** customer catalog Realtime, admin notification channels, mobile 90s/180s polling. New backend keeps SSE/WebSocket plus polling fallback.
10. **Testing gap:** web/vendor/admin have no automated tests; mobile has 159 `@Test` methods. New backend ports critical behavior into contract tests.

## 6. Decisions feeding Phase 2 schema

- Preserve client-visible UUIDs as `CHAR(36)`.
- Use MySQL `JSON` + Zod validation for JSONB columns; join tables for Postgres arrays.
- Money as `DECIMAL(12,2)` in PKR; timestamps as `DATETIME(6)` UTC.
- One `users` table owns identity; no `auth.users` dependency.
- One `cases` table with `case_kind`, one `order_status` state machine, one fulfillment set with `order_source`.
- Hashed OTP secrets and hashed refresh tokens; no plaintext code storage.
- Append-only audit and outbox tables; every privileged action is recorded.
- R2 integration code only; local file storage active in development.

Phase 0 is complete. Phase 2 may now create the Prisma data model.
