# 14 — Runtime Verification (Step 0)

**Mode:** AUDIT / Step 0 runtime verification only. No application source, Prisma schema, migration, deployment, production data, old Supabase project, or Cloudflare R2 resource was modified or contacted.

**Target:** `mysql://jtbazar_app:***@127.0.0.1:3307/jtbazar_dev` only. All test data used tagged emails `audit+*@test.local`, tagged names/slugs `audit-*`, and scoped cleanup.

**Superseded blocker:** the earlier `[NOT-VERIFIED]` statements about needing a separate `jtbazar_audit_test` database are superseded by the owner's correction: `jtbazar_dev` on `127.0.0.1:3307` is the approved local development database. No `jtbazar_audit_test` database was created.

## Commands actually run

| Check | Result |
|---|---|
| `node tests/with-audit-env.mjs npm run prisma:validate` | PASS — schema valid |
| `node tests/with-audit-env.mjs npm run prisma:migrate:deploy` | PASS — 1 migration found, no pending migrations |
| `node tests/with-audit-env.mjs npm run prisma:migrate:status` | PASS — database schema up to date |
| `node tests/with-audit-env.mjs npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` | PASS — no difference detected |
| `npx vitest run tests/runtime-integration.test.ts` | PASS — 10 real DB/HTTP integration probes |
| `npm test` | PASS — 15 files / 115 tests, including the 10 real integration probes |
| `npm run typecheck` | PASS |
| Local API on `127.0.0.1:4000` with `.env.test` | Started; health check reported DB `up` |

Forbidden operations were not used: no `prisma migrate reset`, no `db push --force-reset`, no `DROP`, no `TRUNCATE`, and no unscoped `DELETE`.

## E2E flow results

Seven flow scripts were executed against the local API with `E2E_CONFIRM_ISOLATED=1`.

| Flow | Result | Runtime observation |
|---|---|---|
| `flow-01-ecommerce-cod-settlement.mjs` | FAIL | Settlement paid `1000` with `0` commission instead of `900` with `100` commission. Confirms missing commission snapshot. |
| `flow-02-platform-no-commission.mjs` | PASS | Platform-owned item settled with zero commission. |
| `flow-03-home-food-order.mjs` | FAIL | No `ACCEPTED`/`PREPARING` state exists before `/vendor/orders/:id/ready`. |
| `flow-04-cancel-rto.mjs` | FAIL | Customer cancellation was blocked after pickup, but no admin RTO / return-to-vendor endpoint was available. |
| `flow-05-return-refund-vendor-balance.mjs` | FAIL | Completed refund did not reduce vendor payable balance by `200`. |
| `flow-06-coupon-campaign-multivendor.mjs` | FAIL | Campaign discount applied, but coupon discount did not; expected `1620`, observed campaign-only subtotal. |
| `flow-07-vendor-kind-change-ticket.mjs` | FAIL | Direct `vendor_type` self-change was not blocked while an active order existed. |

All tagged E2E rows were removed afterward with `npx tsx tests/seed.ts --cleanup`.

## Finding classification

Statuses use the requested vocabulary: `CONFIRMED`, `DISPROVED`, or `UNTESTED`. A `DISPROVED` row records where runtime contradicts the blanket audit statement.

| # | Severity | Finding | Status | Runtime / verification evidence |
|---:|---|---|---|---|
| 1 | CRITICAL | Refresh can elevate an AAL1 admin session to AAL2 without a new factor | CONFIRMED | Integration probe: TOTP admin password+email OTP produced `aal1`; `/auth/refresh` produced `aal2` with `mfaVerified=true`; `/admin/overview` returned 200. |
| 2 | CRITICAL | Email recovery OTP alone creates a session and `/auth/password/update` needs only `requireAuth` | CONFIRMED | Integration probe: recovery OTP returned `aal1`, `mfaRequired=false`; that token changed the TOTP account password. |
| 3 | CRITICAL | Private-bucket objects are reachable through the public static mount | CONFIRMED | Integration probe: `complaint-evidence/<uuid>/audit-evidence.txt` returned HTTP 200 without a signed token. |
| 4 | CRITICAL | Android is still fully Supabase-backed and does not use the central API | UNTESTED | No Android build, Gradle, or device/runtime probe was run in Step 0. Static audit evidence remains unchanged. |
| 5 | CRITICAL | Checkout omits commission snapshots; settlement treats missing snapshot as 0 | CONFIRMED | Integration probe found both commission snapshot fields `null`; settlement recorded commission `0` and payout equal to gross. Flow 1 failed for the same reason. |
| 6 | HIGH | No unified money ledger; payment/refund/settlement/COD records cannot be reconciled by balanced entries | CONFIRMED | Applied migration and schema diff contain no ledger/account-entry tables; fragmented models remain. Flow 5 showed refund does not adjust settlement payables. |
| 7 | HIGH | COD-only rule is not enforced by schema/admin manual orders | CONFIRMED | Applied schema still permits non-COD `PaymentMethod`/`PaymentStatus`; admin manual-order input still accepts those values. |
| 8 | HIGH | No `order_events` and no single source of truth for order/status transitions | CONFIRMED | Applied schema has no `order_events` model; statuses remain spread across order/item/pickup/assignment/batch routes. |
| 9 | HIGH | Driver lifecycle incomplete; no audited completion/OTP route | CONFIRMED | Flow 4 failed because no RTO endpoint exists; applied schema has `DriverEvent` types that no route writes; no driver OTP verification route was found. |
| 10 | HIGH | COD collection writes `collectedAmount` but not `codCollectedAmount` | CONFIRMED | Integration probe: admin COD collection set `OrderItem.collectedAmount=600`, while `DriverAssignment.codCollectedAmount` and `cashReconciledAmount` stayed `null`. |
| 11 | HIGH | Refund validation checks item line total only, not payment/captured amount; no gateway or ledger entry | CONFIRMED | Source and applied schema confirm line-total-only validation and no gateway/ledger write. No external payment gateway was contacted. |
| 12 | HIGH | Suspended customers can still use `/customer/*` and `/orders/*` | CONFIRMED | Integration probe: a signed token for `audit+suspended@test.local` with `CUSTOMER` role returned HTTP 200 from `/customer/addresses`. |
| 13 | HIGH | Logout revokes refresh families but leaves access tokens valid | CONFIRMED | Integration probe: after `/auth/logout` returned 204, the same access token still returned 200 from `/auth/me`. |
| 14 | HIGH | Web clients store tokens in `localStorage` and derive roles/MFA from client-side JWT claims | CONFIRMED | Static source verified in all three web clients; no browser runtime was needed for this source-level invariant. |
| 15 | HIGH | One `ADMIN` role and one `requireAdmin` boundary cover all privileged areas | CONFIRMED | Applied schema has one `Role.ADMIN`; admin router uses one `requireAdmin` gate for finance, catalog, delivery, support, and documents. |
| 16 | HIGH | Admin adapter contracts are wrong or dead for several endpoints | UNTESTED | Admin web app was not built or exercised in Step 0; backend route signatures were inspected only. |
| 17 | HIGH | Confirmed `vendor_kind` workflow is missing | CONFIRMED | Flow 7 failed: direct self-change was not blocked, approved ticket did not apply a vendor-kind change, and old products were not archived. |
| 18 | HIGH | E-commerce and Home Food are not fully separated | CONFIRMED | Flow 3 failed because no vendor accept/preparing state exists before ready; shared catalog/checkout and free-form `vendorType` remain in the applied schema. |
| 19 | HIGH | Promotions/coupons are never applied; `discountAmount` hard-coded to `0` | DISPROVED | The blanket "never applied" claim is false: integration and Flow 6 show active campaigns are applied at line level. The narrower coupon/order-level gap remains: coupon code was ignored and `Order.discountAmount` stayed `0`. |
| 20 | HIGH | Sale stock decrement has no quantity predicate, so inventory can go negative | CONFIRMED | Integration probe with two parallel checkouts for the last unit produced inventory quantity `-1`. |
| 21 | MEDIUM | Idempotency key nullable, lookup/pricing/creation not in one transaction, no payload-hash conflict | CONFIRMED | Integration probe: duplicate key with different items returned the first order (`isNewOrder=false`); DB accepted a tagged order with `idempotencyKey=null`. |
| 22 | MEDIUM | Only a broad 300/minute limiter; no per-email/IP/login/OTP abuse control | CONFIRMED | Source and applied middleware confirm one broad limiter; no per-factor controls were found or exercised. |
| 23 | MEDIUM | Outbox enqueues/claims not universally transactional; `PUSH` enqueued but worker claims only `EMAIL` | CONFIRMED | Source and applied schema confirm `PUSH` rows and EMAIL-only worker claiming; non-transactional enqueue sites remain. |
| 24 | MEDIUM | SKU uniqueness and DB-level money non-negative/check constraints absent | CONFIRMED | Applied schema/migration has no unique SKU constraint and no money non-negative checks. |
| 25 | HIGH (operational) | No MySQL dump/restore script found | CONFIRMED | Recursive search found no dump/restore script; only Prisma migrate commands exist. |

## Scope and cleanup notes

- `.env.test`, `tests/auditDbGuard.ts`, `tests/with-audit-env.mjs`, `tests/setup.ts`, `tests/seed.ts`, `tests/runtime-integration.test.ts`, and the seven `docs/audit/scripts/flow-*.mjs` files were changed/added as Step 0 test/config artifacts only.
- `docs/audit/scripts/e2e-harness.mjs` was changed from blocking `jtbazar_dev` to requiring and validating `jtbazar_dev` on `127.0.0.1:3307`, with `E2E_CONFIRM_ISOLATED=1`.
- Cleanup filters require both `audit+` and `@test.local` for emails, and `audit-` prefixes for names/slugs/paths. No untagged rows were targeted.
- `docs/ARCHITECTURE.md` was still not found by recursive search; it remains unavailable as an authoritative reference.
