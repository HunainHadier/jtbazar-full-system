# 12 - Ordered Fix Plan

**Audit mode:** READ-ONLY. This is a planning document only. No item below has been implemented.  
**Ordering rule:** security/authorization first, then money, then order lifecycle, then delivery, then remaining quality/enablement work.

**Verification note:** Each item cites the static evidence that motivates it. `[READ-ONLY]` means the evidence was inspected but no fix or test was run. Acceptance tests are definitions to run later on an isolated test DB and are currently `[NOT-VERIFIED]`.

---

## 1. Bind access-token assurance to stored session state and revoke sessions correctly

**Priority:** Security / authorization  
**Evidence:** Refresh always mints `aal: 'aal2'` (`src/modules/auth/service.ts:559-607`); admin guard checks only `aal` (`src/middleware/admin.ts:15-33`; `src/middleware/auth.ts:44-56`); `RefreshToken` has no assurance fields (`prisma/schema.prisma:474-487`); logout/password update do not invalidate access tokens/sessions (`src/modules/auth/service.ts:609-619`; `src/modules/auth/service.ts:356-362`). `[READ-ONLY]`

- **Scope:** Make access-token claims derive from persisted session assurance; make logout, password change, MFA enable/disable, and suspension revoke the session family; stop trusting client-supplied `aal`/`mfaVerified` claims for privilege decisions.
- **Files:** `src/modules/auth/tokens.ts`, `src/modules/auth/service.ts`, `src/middleware/auth.ts`, `src/middleware/admin.ts`, `prisma/schema.prisma`, new migration, affected tests.
- **DB changes:** Add `aal`, `mfaVerified`, and session status/revocation metadata to `RefreshToken` or introduce an explicit `Session` model; add indexes for active-family lookup.
- **Acceptance tests (to run later):** `[NOT-VERIFIED]` Aal1-refreshed admin token cannot call `/admin/*`; genuine MFA-refreshed token can; logout invalidates both refresh and access; password update revokes all families; suspended user is denied immediately.
- **Dependencies:** Owner decision on whether refresh may ever elevate assurance (recommended: never).
- **Risk:** High. Incorrect rollout can lock out admins or leave a privilege-escalation window.

## 2. Harden password recovery as a step-up-only flow

**Priority:** Security / authorization  
**Evidence:** Recovery OTP issues a session directly (`src/modules/auth/service.ts:314-319`) and password update needs only `requireAuth` (`src/routes/auth.routes.ts:143-159`). `[READ-ONLY]`

- **Scope:** Recovery OTP may authorize only a narrow password-reset intent, not a general session; require fresh email-code plus TOTP (when enrolled) before changing password; invalidate all existing sessions after reset.
- **Files:** `src/modules/auth/service.ts`, `src/routes/auth.routes.ts`, client reset screens in `jt-bazar-dev/front-ecommerce/src`, `jt-bazar-dev/admin-dashboard-ecommers/ecommers-admin-dashboard/src`.
- **DB changes:** Add recovery-intent/challenge metadata if the existing `AuthChallenge` purpose is insufficient (`prisma/schema.prisma:503-519`).
- **Acceptance tests (to run later):** `[NOT-VERIFIED]` Recovery OTP alone cannot call `/auth/password/update`; TOTP-enrolled account requires TOTP; unenrolled account follows owner-approved alternate path; all sessions revoked after reset.
- **Dependencies:** Item 1; owner decision on unenrolled recovery policy.
- **Risk:** High. Account-recovery UX will change.

## 3. Add per-identity and per-IP abuse controls

**Priority:** Security / authorization  
**Evidence:** Only broad `/api/v1` 300/min limiter (`src/middleware/security.ts:31-45`); OTP attempts are challenge-local (`src/modules/auth/service.ts:156-183`; `src/modules/auth/service.ts:252-306`). `[READ-ONLY]`

- **Scope:** Add per-email OTP-send limits, per-IP limits, per-account login failure limits, Google bridge consume limits, and clear `Retry-After` behavior.
- **Files:** `src/middleware/security.ts`, `src/modules/auth/service.ts`, `src/routes/auth.routes.ts`, `src/routes/google.routes.ts`, `src/config/env.ts`.
- **DB changes:** Optional `RateLimitCounter` table or Redis-equivalent store; no production data changes now.
- **Acceptance tests (to run later):** `[NOT-VERIFIED]` Repeated sends to one email and one IP return 429; unrelated identities are unaffected; counters expire; challenge-local `OTP_MAX_ATTEMPTS` still applies.
- **Dependencies:** Owner decision on shared NAT/IP policy and Redis availability.
- **Risk:** Medium. Too-strict limits can block legitimate users.

## 4. Move web sessions out of `localStorage` into HttpOnly cookies

**Priority:** Security / authorization  
**Evidence:** Tokens stored in browser `localStorage` in all three web clients (`jt-bazar-dev/front-ecommerce/src/lib/apiClient.ts:1-3,33-70`; `jt-bazar-dev/jt-vendor-dashboard/src/lib/apiClient.ts:1-3,34-71`; `jt-bazar-dev/admin-dashboard-ecommers/ecommers-admin-dashboard/src/lib/apiClient.ts:1-3,35-72`). `[READ-ONLY]`

- **Scope:** Keep access token in memory, refresh token in Secure HttpOnly SameSite cookie; add CSRF protection for cookie-authenticated writes; remove refresh token from JSON responses and client storage.
- **Files:** `src/modules/auth/service.ts`, `src/routes/auth.routes.ts`, `src/routes/google.routes.ts`, `src/middleware/security.ts`, and the three web clients' `lib/apiClient.ts`/`lib/authSession.ts`.
- **DB changes:** None required beyond item 1 session metadata.
- **Acceptance tests (to run later):** `[NOT-VERIFIED]` Browser storage contains no access/refresh token after login; refresh works via cookie; cross-site write without CSRF token fails; logout clears cookie and session.
- **Dependencies:** Item 1; owner approval for cookie-based auth and CSRF token header.
- **Risk:** Medium-high. All web clients must be coordinated to avoid session loss.

## 5. Isolate private uploads from public static serving

**Priority:** Security / authorization  
**Evidence:** Private buckets listed (`src/modules/storage/localStorage.ts:7-18`); uploads return `/files/<bucket>/<key>` (`src/modules/storage/localStorage.ts:44-63`); `/files` static mount is public (`src/app.ts:20-26`); signed routes cover only explicit signed paths (`src/routes/file.routes.ts:37-64`); client MIME is trusted (`src/modules/storage/localStorage.ts:21-58`). `[READ-ONLY]`

- **Scope:** Store private buckets outside the static web root; serve them only through signed, audited endpoints; magic-sniff content; enforce per-bucket upload authorization; remove direct `/files/<private-bucket>/...` URLs.
- **Files:** `src/app.ts`, `src/modules/storage/localStorage.ts`, `src/routes/file.routes.ts`, `src/routes/customer.routes.ts`, `src/routes/vendor.routes.ts`, `src/routes/admin.routes.ts`, `prisma/schema.prisma`.
- **DB changes:** Add storage-object visibility/owner ACLs and service-level signed-link audit records.
- **Acceptance tests (to run later):** `[NOT-VERIFIED]` Direct private URL returns 404; signed URL works with short TTL and correct path; MIME mismatch rejected; caller cannot upload into another owner's prefix; admin/vendor document access is audited.
- **Dependencies:** Owner decision on which buckets are public (`product-images`, `shop-images`, `public-media`) vs private; storage backend choice (local vs R2).
- **Risk:** Medium. Existing stored URLs may need migration/re-signing.

## 6. Enforce Zod schemas and minimize PII in responses

**Priority:** Security / authorization  
**Evidence:** Loose helpers/passthrough schemas (`src/routes/admin.routes.ts:75-85`; `src/routes/admin.routes.ts:1643-1657`; `src/routes/customer.routes.ts:451-470`); PII/CNIC returned or linked (`src/routes/customer.routes.ts:556-595`; `src/routes/admin.routes.ts:1212-1222`); public reviews expose `buyer_id` (`src/routes/orders.routes.ts:885-912`). `[READ-ONLY]`

- **Scope:** Require `validate()` on all mutating endpoints; remove `.passthrough()` from admin schemas; split public/owner/admin response mappers; hide `buyer_id` publicly; return document URLs only through audited signed endpoints.
- **Files:** `src/middleware/validate.ts`, `src/routes/admin.routes.ts`, `src/routes/customer.routes.ts`, `src/routes/orders.routes.ts`, `src/routes/vendor.routes.ts`.
- **DB changes:** None required.
- **Acceptance tests (to run later):** `[NOT-VERIFIED]` Malformed bodies/query/params return 400; unknown fields rejected; public reviews contain no buyer identifier; CNIC fields visible only to owner/admin as approved.
- **Dependencies:** Owner decision on exact PII visibility policy.
- **Risk:** Low-medium. Some admin clients may depend on currently loose payloads.

## 7. Populate and enforce commission snapshots on every order line

**Priority:** Money  
**Evidence:** Snapshot columns exist (`prisma/schema.prisma:923-925`); checkout omits them (`src/routes/orders.routes.ts:477-491`); manual order sets only base (`src/routes/admin.routes.ts:1681-1688`); settlement falls back to 0 (`src/routes/admin.routes.ts:2380-2391`); commission toggle writes 0 regardless of enabled (`src/routes/admin.routes.ts:1189-1195`). `[READ-ONLY]`

- **Scope:** Capture `vendorBasePriceSnapshot`, `commissionPercentSnapshot`, and `commissionAmountSnapshot` on customer and admin order creation; make settlement require snapshots; define toggle behavior explicitly.
- **Files:** `src/routes/orders.routes.ts`, `src/routes/admin.routes.ts`, `src/routes/vendor.routes.ts`, `prisma/schema.prisma`, migration/test files.
- **DB changes:** Make snapshot columns non-null for new orders; backfill policy for historical orders (no data change in this audit).
- **Acceptance tests (to run later):** `[NOT-VERIFIED]` Every new order line has all three snapshots; settlement never treats missing snapshot as zero commission; disabling commission preserves/restores owner-approved values; platform-owned orders use approved commission rule.
- **Dependencies:** Owner answers on commission edges and platform-owned seller (`docs/audit/99-questions.md`).
- **Risk:** High. Wrong backfill can change historical payouts.

## 8. Introduce decimal-safe money calculations and an immutable ledger

**Priority:** Money  
**Evidence:** JS float math in order/refund/settlement paths (`docs/audit/08-money.md:34,59-62`); payment/refund/settlement tables exist but no ledger (`docs/audit/03-database.md:43`). `[READ-ONLY]`

- **Scope:** Centralize money math with decimal library/DB-side arithmetic; add double-entry `LedgerAccount`/`LedgerEntry`; record payment, COD collection, refund, RTO, commission, and settlement as balanced entries.
- **Files:** New `src/modules/money/` helpers, `src/routes/orders.routes.ts`, `src/routes/admin.routes.ts`, `prisma/schema.prisma`, migration, tests.
- **DB changes:** Add ledger tables, immutable append-only policy, constraints for non-negative amounts where appropriate.
- **Acceptance tests (to run later):** `[NOT-VERIFIED]` Ledger balances equal payment minus refunds minus settlements; penny rounding matches owner-approved rule; refund/RTO entries balance; concurrent refunds cannot over-refund.
- **Dependencies:** Item 7; owner decision on currency/rounding and RTO/refund treatment.
- **Risk:** High. Core financial data model changes.

## 9. Make delivery fee and discount allocation part of the order snapshot

**Priority:** Money  
**Evidence:** Single order-level delivery quote and fee (`src/routes/orders.routes.ts:173-180`; `src/routes/orders.routes.ts:443-447`); batch fee allocation exists but is not integrated (`prisma/schema.prisma:1025,1047`; `docs/audit/08-money.md:46-51`). `[READ-ONLY]`

- **Scope:** Store quoted fee breakdown and seller/allocation split at order time; lock quote validity; define free-delivery and campaign discount precedence.
- **Files:** `src/routes/orders.routes.ts`, `prisma/schema.prisma`, migration, checkout frontend services.
- **DB changes:** Add `Order.deliveryFeeSnapshot`/`feeBreakdown` and per-order-item allocation fields, or reuse `DeliveryBatchOrder.feeAllocated` with explicit linkage.
- **Acceptance tests (to run later):** `[NOT-VERIFIED]` Checkout total equals snapshot; expired quote rejected or re-quoted per owner rule; multi-vendor allocation sums to order fee; free-delivery toggle behavior deterministic.
- **Dependencies:** Owner answers on delivery fee, multi-vendor/food delivery, and quote locking.
- **Risk:** Medium-high. Pricing behavior is user-visible.

## 10. Centralize order lifecycle transitions and add immutable order events

**Priority:** Order lifecycle  
**Evidence:** Multiple parallel status fields and no single transition service (`docs/audit/07-status-machines.md:48`); no `OrderEvent` model (`docs/audit/03-database.md:42`); status writes scattered (`src/routes/admin.routes.ts:1491`; `src/routes/admin.routes.ts:1504`). `[READ-ONLY]`

- **Scope:** Define legal transitions, actor requirements, side effects, and event emission for order/item/pickup/delivery/driver states; route all status writes through one service.
- **Files:** New `src/modules/orders/stateMachine.ts`, `src/routes/admin.routes.ts`, `src/routes/vendor.routes.ts`, `src/routes/orders.routes.ts`, `prisma/schema.prisma`, migration.
- **DB changes:** Add `OrderEvent` with actor, from/to state, reason, immutable append-only semantics.
- **Acceptance tests (to run later):** `[NOT-VERIFIED]` Legal transitions succeed; illegal transitions fail with stable error code; every transition emits exactly one event; order/item/delivery states remain consistent.
- **Dependencies:** Owner confirmation of rule numbering and status vocabulary (`SHIPPED`, `PARTIALLY_DELIVERED`).
- **Risk:** High. Many endpoints must be migrated.

## 11. Bind idempotency keys to payload and make duplicates conflict-safe

**Priority:** Order lifecycle  
**Evidence:** Nullable key and composite unique (`prisma/schema.prisma:874,896`); checkout lookup before pricing (`src/routes/orders.routes.ts:428-441`); no payload hash check (`docs/audit/03-database.md:45`). `[READ-ONLY]`

- **Scope:** Store payload hash alongside key; require key for customer orders; return original response for identical payload and 409 for conflicting payload; handle concurrent inserts.
- **Files:** `src/routes/orders.routes.ts`, `prisma/schema.prisma`, migration, tests.
- **DB changes:** Add `idempotencyPayloadHash`; enforce uniqueness on `(customerId, idempotencyKey)` for non-null keys or make key non-null for customer orders.
- **Acceptance tests (to run later):** `[NOT-VERIFIED]` Same key+payload returns one order; same key+different payload returns 409; concurrent requests create one order; manual/admin orders follow owner-approved policy.
- **Dependencies:** Owner decision on key scope/TTL and admin reuse.
- **Risk:** Medium. Client retry logic must be coordinated.

## 12. Complete the JTBazar-driver delivery workflow including RTO, proof, and COD reconciliation

**Priority:** Delivery  
**Evidence:** Driver assignment/event/OTP/proof/cash models exist (`prisma/schema.prisma:1082-1158`); admin OTP generation/availability exists (`src/routes/admin.routes.ts:1575-1601`); transition routes appear incomplete (`docs/audit/07-status-machines.md:52`). `[READ-ONLY]`

- **Scope:** Implement driver-facing assignment acceptance, pickup, OTP verification, proof upload, delivered/failed/RTO transitions, COD collection amount capture, and reconciliation with ledger entries.
- **Files:** New driver routes/controllers, `src/routes/admin.routes.ts`, `src/routes/orders.routes.ts`, `src/modules/storage/localStorage.ts`, `prisma/schema.prisma`, mobile driver screens.
- **DB changes:** Add RTO reason/hold fields and link refund/case to delivery failure if needed; use existing proof/COD fields where sufficient.
- **Acceptance tests (to run later):** `[NOT-VERIFIED]` Pickup→OTP→proof→delivered path succeeds; missing proof blocks delivery; RTO creates approved refund/case; collected COD equals reconciled amount; event history recorded.
- **Dependencies:** Items 5, 8, 10; owner answers on RTO/refund and driver companies.
- **Risk:** High. Operational process change.

## 13. Add admin permission groups and stronger audit controls

**Priority:** Rest  
**Evidence:** Only one `ADMIN` role exists (`prisma/schema.prisma:18-21`; `prisma/schema.prisma:461-472`); admin routes share one `requireAdmin` boundary (`src/middleware/admin.ts:15-33`); generic audit log (`prisma/schema.prisma:1447-1460`). `[READ-ONLY]`

- **Scope:** Define permission groups (finance, seller review, delivery, catalog, support, super-admin), enforce per-route permissions, and make audit entries tamper-evident.
- **Files:** `src/middleware/admin.ts`, `src/routes/admin.routes.ts`, `prisma/schema.prisma`, migration, admin dashboard permission UX.
- **DB changes:** Add permission/group models and actor/permission checks; optional audit hash chain/actor metadata.
- **Acceptance tests (to run later):** `[NOT-VERIFIED]` Finance-only admin cannot edit catalog; catalog admin cannot refund; super-admin can grant/revoke; audit query requires permission; every privileged action logs actor and reason.
- **Dependencies:** Owner decision on permission groups.
- **Risk:** Medium. Existing admin accounts need mapping.

## 14. Establish test/DB isolation and code-quality baselines

**Priority:** Rest  
**Evidence:** Test DB points at `jtbazar_dev` (`tests/setup.ts:1-16`); tests mock Prisma (`tests/orders.routes.test.ts:4-35`; `tests/auth.routes.test.ts:7-31`); no lint/dead-code script (`package.json:7-21`). `[READ-ONLY]`

- **Scope:** Provide separate test DB, real integration tests for money/auth/state flows, CI typecheck/lint/dead-code report, and deterministic pagination contracts.
- **Files:** `tests/setup.ts`, new integration tests, `package.json`, CI config (owner-provided), pagination helper in list routes.
- **DB changes:** No production schema changes; create isolated test DB externally by owner.
- **Acceptance tests (to run later):** `[NOT-VERIFIED]` `test` and `typecheck` pass on isolated DB; integration tests exercise transactions; lint/dead-code report reviewed; no test points at `jtbazar_dev`.
- **Dependencies:** Owner-provided test DB and permission to run tests/build outside the audit directory.
- **Risk:** Low. Enabling environment may reveal pre-existing failures.
