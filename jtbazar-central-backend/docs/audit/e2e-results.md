# Stage H — E2E results

**Overall result:** `[NOT-VERIFIED]` — no E2E flow was executed.

No finding in this file is `[VERIFIED-BY-RUNNING]`. All source findings are `[READ-ONLY]`; all runtime results are `[NOT-VERIFIED]`.

Path aliases used below are relative to `E:\Personal doc\`:
- `jtbazar-central-backend/...` = `E:\Personal doc\jtbazar-central-backend\...`
- `front-ecommerce/...` = `E:\Personal doc\jt-bazar-dev\front-ecommerce\...`
- `vendor-dashboard/...` = `E:\Personal doc\jt-bazar-dev\jt-vendor-dashboard\...`
- `admin-dashboard/...` = `E:\Personal doc\jt-bazar-dev\admin-dashboard-ecommers\ecommers-admin-dashboard\...`
- `android/...` = `E:\Personal doc\jt-bazar-dev\jtbazar-ecommer-mobile-app\app\src\main\java\com\example\...`

## Exact runtime blocker

- `[NOT-VERIFIED]` The only configured application database is the real/dev database `jtbazar_dev`: `jtbazar-central-backend/.env:6` (`DATABASE_URL="mysql://...@127.0.0.1:3307/jtbazar_dev"`). Running flows against it would touch real/dev data.
- `[NOT-VERIFIED]` The test harness also targets `jtbazar_dev`: `jtbazar-central-backend/tests/setup.ts:3` (`DATABASE_URL = 'mysql://...@127.0.0.1:3307/jtbazar_dev'`). This is not an isolated seeded test DB.
- `[READ-ONLY]` No seed script, Docker Compose file, or `*_TEST_DATABASE_URL` / `E2E_DATABASE_URL` configuration exists under `jtbazar-central-backend`; the only DB URLs found are at `jtbazar-central-backend/.env:6` and `jtbazar-central-backend/tests/setup.ts:3`.
- `[READ-ONLY]` Port 3307 was checked only to identify the configured target; MySQL listening does not make `jtbazar_dev` an approved isolated seeded DB (`jtbazar-central-backend/.env:6`).
- `[READ-ONLY]` The scripts fail closed before any DB or HTTP call: `jtbazar-central-backend/docs/audit/scripts/e2e-harness.mjs:11-27` requires `E2E_DATABASE_URL`, rejects any URL containing `jtbazar_dev`, requires `E2E_CONFIRM_ISOLATED=1`, and requires an explicit `E2E_JWT_SECRET`.

## Flow results

| # | Flow | Script | Result | Failing step | Evidence / blocker |
|---|---|---|---|---|---|
| 1 | Ecommerce COD settlement with 10% commission | `docs/audit/scripts/flow-01-ecommerce-cod-settlement.mjs` | `[NOT-VERIFIED]` | Not executed | Same exact blocker: no isolated seeded test DB (`jtbazar-central-backend/.env:6`; `jtbazar-central-backend/tests/setup.ts:3`). Static commission defect: `[READ-ONLY] jtbazar-central-backend/src/routes/orders.routes.ts:477-492`, `jtbazar-central-backend/src/routes/admin.routes.ts:2380-2392`. |
| 2 | JTBazar-own product with no commission | `docs/audit/scripts/flow-02-platform-no-commission.mjs` | `[NOT-VERIFIED]` | Not executed | Same exact blocker (`jtbazar-central-backend/.env:6`; `jtbazar-central-backend/tests/setup.ts:3`). Static toggle defect: `[READ-ONLY] jtbazar-central-backend/src/routes/admin.routes.ts:1189-1195`. |
| 3 | Home food order | `docs/audit/scripts/flow-03-home-food-order.mjs` | `[NOT-VERIFIED]` | Not executed | Same exact blocker (`jtbazar-central-backend/.env:6`; `jtbazar-central-backend/tests/setup.ts:3`). Static lifecycle defect: `[READ-ONLY] jtbazar-central-backend/prisma/schema.prisma:135-142`, `jtbazar-central-backend/src/routes/vendor.routes.ts:1093-1126`. |
| 4 | Cancel before dispatch and after dispatch/RTO | `docs/audit/scripts/flow-04-cancel-rto.mjs` | `[NOT-VERIFIED]` | Not executed | Same exact blocker (`jtbazar-central-backend/.env:6`; `jtbazar-central-backend/tests/setup.ts:3`). Static RTO gap: `[READ-ONLY] jtbazar-central-backend/src/routes/orders.routes.ts:651-653`, `jtbazar-central-backend/prisma/schema.prisma:144-148`. |
| 5 | Return/refund after delivery with vendor balance impact | `docs/audit/scripts/flow-05-return-refund-vendor-balance.mjs` | `[NOT-VERIFIED]` | Not executed | Same exact blocker (`jtbazar-central-backend/.env:6`; `jtbazar-central-backend/tests/setup.ts:3`). Static balance gap: `[READ-ONLY] jtbazar-central-backend/src/routes/admin.routes.ts:2259-2288`, `jtbazar-central-backend/src/routes/admin.routes.ts:2315-2332`. |
| 6 | Coupon/campaign multi-vendor order | `docs/audit/scripts/flow-06-coupon-campaign-multivendor.mjs` | `[NOT-VERIFIED]` | Not executed | Same exact blocker (`jtbazar-central-backend/.env:6`; `jtbazar-central-backend/tests/setup.ts:3`). Static coupon gap: `[READ-ONLY] jtbazar-central-backend/src/routes/orders.routes.ts:64-87`, `jtbazar-central-backend/src/routes/admin.routes.ts:866,883`. |
| 7 | Vendor type change via ticket approval | `docs/audit/scripts/flow-07-vendor-kind-change-ticket.mjs` | `[NOT-VERIFIED]` | Not executed | Same exact blocker (`jtbazar-central-backend/.env:6`; `jtbazar-central-backend/tests/setup.ts:3`). Static ticket/self-change defect: `[READ-ONLY] jtbazar-central-backend/src/routes/customer.routes.ts:611,648-657`, `jtbazar-central-backend/src/routes/admin.routes.ts:2216-2241`. |

## Script artifacts

All scripts are `[READ-ONLY]` artifacts created under `docs/audit/scripts/`. They were not executed.

| Artifact | Tag | Purpose |
|---|---|---|
| `jtbazar-central-backend/docs/audit/scripts/e2e-harness.mjs:1` | `[READ-ONLY]` | Isolated DB guard, JWT minting, API client, fixtures. |
| `jtbazar-central-backend/docs/audit/scripts/flow-01-ecommerce-cod-settlement.mjs:1` | `[READ-ONLY]` | Flow 1 runner. |
| `jtbazar-central-backend/docs/audit/scripts/flow-02-platform-no-commission.mjs:1` | `[READ-ONLY]` | Flow 2 runner. |
| `jtbazar-central-backend/docs/audit/scripts/flow-03-home-food-order.mjs:1` | `[READ-ONLY]` | Flow 3 runner. |
| `jtbazar-central-backend/docs/audit/scripts/flow-04-cancel-rto.mjs:1` | `[READ-ONLY]` | Flow 4 runner. |
| `jtbazar-central-backend/docs/audit/scripts/flow-05-return-refund-vendor-balance.mjs:1` | `[READ-ONLY]` | Flow 5 runner. |
| `jtbazar-central-backend/docs/audit/scripts/flow-06-coupon-campaign-multivendor.mjs:1` | `[READ-ONLY]` | Flow 6 runner. |
| `jtbazar-central-backend/docs/audit/scripts/flow-07-vendor-kind-change-ticket.mjs:1` | `[READ-ONLY]` | Flow 7 runner. |

If an approved isolated seeded DB is supplied later, set `E2E_DATABASE_URL`, `E2E_CONFIRM_ISOLATED=1`, `E2E_JWT_SECRET`, and optionally `E2E_BASE_URL`, then run each file with `node <script>`. Assertions encode the required business rules, so a failure against current code is a finding, not a test setup error.

## Top broken-feature findings

1. `[READ-ONLY]` **Vendor type is not an enforced `ecommerce|home_food` choice.** `SellerProfile.vendorType` is free text (`jtbazar-central-backend/prisma/schema.prisma:593`) and the application API accepts any string up to 40 chars (`jtbazar-central-backend/src/routes/customer.routes.ts:506`). The website offers `restaurant` (`front-ecommerce/src/pages/VendorPages.tsx:320`) despite the home-food-only rule.
2. `[READ-ONLY]` **Vendor type can be self-changed; ticket approval has no effect.** The vendor-facing `PUT /customer/seller-profile` writes `vendorType` directly (`jtbazar-central-backend/src/routes/customer.routes.ts:611,648-657`), while admin ticket routes only edit subject/response/status (`jtbazar-central-backend/src/routes/admin.routes.ts:2216-2241`). No active-order guard or product archive step exists.
3. `[READ-ONLY]` **Commission is not snapshotted, so 10% settlement cannot be verified.** `OrderItem` creation never sets the snapshot fields (`jtbazar-central-backend/src/routes/orders.routes.ts:477-492`) although the schema defines them (`jtbazar-central-backend/prisma/schema.prisma:923-925`); settlement then reads them (`jtbazar-central-backend/src/routes/admin.routes.ts:2380-2392`).
4. `[READ-ONLY]` **The seller commission toggle is broken.** `PATCH /admin/sellers/:id/commission` sets every product to `commissionPercent: 0` for both `enabled=true` and `enabled=false` (`jtbazar-central-backend/src/routes/admin.routes.ts:1189-1195`).
5. `[READ-ONLY]` **No `order_events` source of truth.** The schema has only `DriverEvent` (`jtbazar-central-backend/prisma/schema.prisma:1116-1131`) and status is split across `Order`, `OrderItem`, `VendorPickup` and `DriverAssignment` (`jtbazar-central-backend/prisma/schema.prisma:902-930,1082-1099`).
6. `[READ-ONLY]` **Ecommerce and home food are not separated.** Public catalog filters only on `isFoodCategory` metadata (`jtbazar-central-backend/src/modules/customer/catalog.service.ts:151,184-188,385-438`), with one cart, one checkout and one admin module (`jtbazar-central-backend/src/routes/customer.routes.ts:365-438`; `jtbazar-central-backend/src/routes/orders.routes.ts:422-553`; `admin-dashboard/src/pages/AdminPages.tsx:18-41`).
7. `[READ-ONLY]` **After dispatch there is no RTO path.** Customer cancellation is blocked once an assignment is `PICKED_UP` (`jtbazar-central-backend/src/routes/orders.routes.ts:651-653`) and `DeliveryStatus` has no RTO state (`jtbazar-central-backend/prisma/schema.prisma:144-148`).
8. `[READ-ONLY]` **Refunds do not reduce vendor balance.** Refund creation/status only writes `RefundRecord` (`jtbazar-central-backend/src/routes/admin.routes.ts:2259-2302`), while settlement candidates still select all delivered items (`jtbazar-central-backend/src/routes/admin.routes.ts:2335-2343`) and balances subtract only payouts (`jtbazar-central-backend/src/routes/admin.routes.ts:2315-2332`).
9. `[READ-ONLY]` **Drivers are not integrated into the centralized backend.** `Role.DRIVER` exists (`jtbazar-central-backend/prisma/schema.prisma:18-23`) but no code assigns it (`jtbazar-central-backend/src/modules/auth/service.ts:197-203`) and there is no driver guard (`jtbazar-central-backend/src/middleware/auth.ts:27-41`). The Android driver center still calls Supabase RPCs (`android/ui/screens/DriverCenterScreen.kt:864,2581,3152`).
10. `[READ-ONLY]` **Home food daily controls are dead UI.** APIs exist (`jtbazar-central-backend/src/routes/vendor.routes.ts:442-505`), helpers exist (`vendor-dashboard/src/services/marketplaceApi.ts:577-603`), but the product page has no call sites (`vendor-dashboard/src/pages/Menu.tsx:16`).
