# 10 - Code Quality Audit

**Scope:** backend error handling, logging, transaction boundaries, query patterns, pagination, duplication, tests, and dead-code tooling. Sampling is source-based only.  
**Audit mode:** READ-ONLY. No code, tests, build, DB, or artifact changes were made.

**Path roots used below**

- Backend paths are relative to `E:\Personal doc\jtbazar-central-backend\`.
- Client paths are relative to `E:\Personal doc\`.

## Verification tags

- `[VERIFIED-BY-RUNNING]` - safe read-only command or repo/env check executed in the audit session.
- `[READ-ONLY]` - static source inspection.
- `[NOT-VERIFIED]` - behavior not proven by running tests/build/E2E.

## Evidence and limitations

- `[NOT-VERIFIED]` No test, typecheck, build, or E2E run was performed. Reason: audit-only scope, no separate test DB was provided, and these commands can write artifacts outside `docs\audit\`.
- `[READ-ONLY]` Test observations are based on reading the test files, not executing them.

## L1 - Error handling and sensitive logs

1. **The global error handler hides internal errors from clients and returns a consistent `{ error }` envelope.** `[READ-ONLY]` (`src/middleware/errorHandler.ts:27-65`)
2. **Unhandled errors log only `traceId` and error name, reducing secret leakage but also reducing diagnosability.** `[READ-ONLY]` (`src/middleware/errorHandler.ts:54-58`; `src/config/logger.ts:1-17`)
3. **Outbox email errors redact 6-digit codes before logging.** `[READ-ONLY]` (`src/modules/notifications/worker.ts:32-35`)
4. **Reviewed auth code does not log passwords, OTPs, or tokens directly.** `[READ-ONLY]` (`src/modules/auth/service.ts:197-205`; `src/modules/auth/service.ts:374-395`; `src/modules/auth/service.ts:559-607`)
5. **Runtime log-output inspection was not performed.** `[NOT-VERIFIED]` Reason: running the worker/app would create runtime side effects outside the allowed audit directory.

## L2 - Transaction boundaries

1. **Positive: checkout, manual orders, and cart upserts use Prisma transactions.** `[READ-ONLY]` (`src/routes/orders.routes.ts:450-544`; `src/routes/admin.routes.ts:1665-1694`; `src/routes/customer.routes.ts:391-407`)
2. **Default-address updates are split: `addressData()` clears old defaults before the caller creates/updates the new address, outside one transaction.** `[READ-ONLY]` (`src/routes/customer.routes.ts:85-88`; `src/routes/customer.routes.ts:113-128`)
3. **Cart stale-item deletion happens after the transaction that upserts incoming items, so a failure between steps can leave stale entries.** `[READ-ONLY]` (`src/routes/customer.routes.ts:387-412`)
4. **Idempotency lookup, pricing, and order creation are not inside the same transaction; concurrent requests with the same key can race before the row exists.** `[READ-ONLY]` (`src/routes/orders.routes.ts:428-450`)
5. **Actual isolation/concurrency behavior was not tested.** `[NOT-VERIFIED]` Reason: no isolated test DB or concurrent runtime harness was provided.

## L3 - N+1 and query patterns

1. **Checkout calls `sellerProfile.findUnique` inside the per-item pricing loop.** `[READ-ONLY]` (`src/routes/orders.routes.ts:234-248`)
2. **Checkout calls `product.findUniqueOrThrow` again inside the per-item inventory loop after products were already fetched in bulk.** `[READ-ONLY]` (`src/routes/orders.routes.ts:477-493`)
3. **Case listing maps each row with `mapCase()`, which performs per-row lookups for order/item/image data.** `[READ-ONLY]` (`src/routes/orders.routes.ts:727-739`; `src/routes/orders.routes.ts:765-773`)
4. **Vendor inventory movement listing uses a fixed `take: 100` with no page/continuation token.** `[READ-ONLY]` (`src/routes/vendor.routes.ts:919-924`)
5. **No query-count profiling was performed.** `[NOT-VERIFIED]` Reason: no runtime DB instrumentation was run.

## L4 - Pagination and list endpoints

1. **Customer order list hard-caps at 100 with no offset/cursor.** `[READ-ONLY]` (`src/routes/orders.routes.ts:556-563`)
2. **Customer case list hard-caps at 100 with no offset/cursor.** `[READ-ONLY]` (`src/routes/orders.routes.ts:765-773`)
3. **Vendor list endpoints use hard `take: 100` caps.** `[READ-ONLY]` (`src/routes/vendor.routes.ts:923`; `src/routes/vendor.routes.ts:1136`; `src/routes/vendor.routes.ts:1192`; `src/routes/vendor.routes.ts:1218`; `src/routes/vendor.routes.ts:1372`)
4. **Admin lookups hard-cap at 100/1000.** `[READ-ONLY]` (`src/routes/admin.routes.ts:1348-1352`; `src/routes/admin.routes.ts:2039-2041`)
5. **Some admin list routes use a generic paged helper, so pagination behavior is inconsistent across the API.** `[READ-ONLY]` (`src/routes/admin.routes.ts:2508-2517`)

## L5 - Duplication

1. **The same localStorage-backed session/token client is duplicated in customer, vendor, and admin web apps.** `[READ-ONLY]` (`jt-bazar-dev/front-ecommerce/src/lib/apiClient.ts:1-70`; `jt-bazar-dev/jt-vendor-dashboard/src/lib/apiClient.ts:1-71`; `jt-bazar-dev/admin-dashboard-ecommers/ecommers-admin-dashboard/src/lib/apiClient.ts:1-72`)
2. **The Supabase-shaped `AuthSession`, `decodeClaims`, `applyTokens`, and `restoreSession` pattern is duplicated across the same three clients.** `[READ-ONLY]` (`jt-bazar-dev/front-ecommerce/src/lib/authSession.ts:24-46,83-99,138-163`; `jt-bazar-dev/jt-vendor-dashboard/src/lib/authSession.ts:21-43,80-97,125-149`; `jt-bazar-dev/admin-dashboard-ecommers/ecommers-admin-dashboard/src/lib/authSession.ts:21-55,98-115,143-175`)
3. **Money conversion/rounding helpers are duplicated across route files with inconsistent semantics (`money()`, `num()`, `Number(...toFixed(2))`).** `[READ-ONLY]` (`src/routes/orders.routes.ts:32-35`; `src/routes/admin.routes.ts:87-95`; `docs/audit/08-money.md:34,61-62`)
4. **The Android app retains a separate Supabase auth/storage stack while web clients use the centralized backend, creating duplicated identity logic across the product.** `[READ-ONLY]` (`jt-bazar-dev/jtbazar-ecommer-mobile-app/app/src/main/java/com/example/data/supabase/SupabaseAuthService.kt:31-44`; `jt-bazar-dev/jtbazar-ecommer-mobile-app/app/src/main/java/com/example/data/supabase/SupabaseClient.kt:69-134`)

## L6 - Tests

1. **`tests/setup.ts` points `DATABASE_URL` at `mysql://...@127.0.0.1:3307/jtbazar_dev`; no separate test DB is configured.** `[READ-ONLY]` (`tests/setup.ts:1-16`)
2. **Auth route tests mock the database and the entire auth service, so they verify route wiring rather than auth behavior.** `[READ-ONLY]` (`tests/auth.routes.test.ts:7-31`)
3. **Order route tests mock Prisma/$transaction and exercise mocked writes, not real DB transactions or invariants.** `[READ-ONLY]` (`tests/orders.routes.test.ts:4-35`)
4. **No test execution or coverage measurement was run.** `[NOT-VERIFIED]` Reason: no isolated test DB was provided and running tests may write artifacts outside `docs\audit\`.

## L7 - Dead code / unused code

1. **No dead-code finding is proven in this audit.** `[NOT-VERIFIED]` Reason: no dead-code tool (for example `ts-prune`) or full typecheck/build was run, and static grep for TODO/FIXME/XXX/@deprecated markers in `src` returned no matches.
2. **The package scripts contain `test`, `typecheck`, and `build`, but no lint or dead-code script.** `[READ-ONLY]` (`package.json:7-21`)
3. **Not running `typecheck`/`build` means unused exports and unreachable code are not confirmed either way.** `[NOT-VERIFIED]` (`package.json:9`; `package.json:20`)

## L8 - Loose typing and passthrough boundaries

1. **Admin route helpers cast parsed data to `any` and fall back to raw request body/query.** `[READ-ONLY]` (`src/routes/admin.routes.ts:75-85`)
2. **Manual-order and upload schemas use `.passthrough()`, so unknown client fields survive into handlers.** `[READ-ONLY]` (`src/routes/admin.routes.ts:1643-1657`; `src/routes/admin.routes.ts:2520-2529`)
3. **Customer push-token registration reads raw `req.body` without Zod.** `[READ-ONLY]` (`src/routes/customer.routes.ts:461-470`)

## Top quality risks

1. Mock-only tests cannot prove money, transaction, or authorization invariants (`tests/orders.routes.test.ts:4-35`; `tests/auth.routes.test.ts:7-31`). `[READ-ONLY]`
2. Transaction gaps in address/cart/idempotency flows can leave partial state (`src/routes/customer.routes.ts:85-88,113-128,387-412`; `src/routes/orders.routes.ts:428-450`). `[READ-ONLY]`
3. Hard pagination caps will silently truncate large datasets (`src/routes/orders.routes.ts:556-563,765-773`). `[READ-ONLY]`
4. N+1 queries in checkout/case mapping will degrade under load (`src/routes/orders.routes.ts:234-248,477-493,727-739`). `[READ-ONLY]`
5. Duplicated auth/session clients increase the chance of divergent security behavior (`jt-bazar-dev/front-ecommerce/src/lib/apiClient.ts:1-70`; `jt-bazar-dev/jt-vendor-dashboard/src/lib/apiClient.ts:1-71`). `[READ-ONLY]`
