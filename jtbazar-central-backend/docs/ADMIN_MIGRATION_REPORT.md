# Admin Dashboard Migration Report

**Phase:** Admin Dashboard central-backend migration (final phase of the local migration sequence)  
**Date:** 2026-11-29  
**Status:** local implementation and validation complete; production cutover is **not** approved or performed.  
**Scope:** `E:\Personal doc\jt-bazar-dev\admin-dashboard-ecommers\ecommers-admin-dashboard` and `E:\Personal doc\jtbazar-central-backend` only.

---

## 1. Executive summary

The Admin Dashboard now uses the centralized backend for authentication, authorization, data access, uploads, downloads and audit history. The former browser-side Supabase table/RPC/storage/realtime surface has been removed from the Admin project (case-insensitive `supabase` grep: **0 matches**).

A single mounted `/api/v1/admin` router contains **136 route handlers**. Every handler runs behind `requireAdmin`, which composes central `requireAuth`, an explicit `ADMIN` role check, active-account status and `aal2`. Sensitive writes are Zod-validated and write `AuditLog` rows. No hidden-button security remains: the UI gate is UX-only and the server re-checks every request.

No production resource was touched. No commit, push, merge, deploy, DNS change, R2 activation, SQL execution or new Prisma migration occurred in this phase.

---

## 2. Delivered files

### Central backend

| File | Purpose |
|---|---|
| `src/middleware/admin.ts` | Central `requireAdmin`: auth, `ADMIN` role, active status, `aal2`. |
| `src/routes/admin.routes.ts` | 136 admin endpoints across all 22 audited sections. |
| `src/routes/index.ts` | Mounts the router at `/api/v1/admin`. |
| `src/docs/openapi.ts` | Documents Admin paths and `403` responses. |
| `src/modules/storage/localStorage.ts` | Local bucket allow-list and signed-file boundary. |
| `tests/admin.routes.test.ts` | 27 focused authorization/contract tests. |
| `.env`, `.env.example` | Added `http://localhost:3001` to local CORS origins. |
| `docs/ADMIN_FEATURE_INVENTORY.md` | Full UI/route/form/table/workflow inventory plus implementation addendum. |
| `docs/ADMIN_API_MAPPING.md` | Authoritative endpoint-to-Prisma mapping. |
| `docs/ADMIN_SECURITY_REVIEW.md` | Threat model, controls and verification evidence. |
| `docs/ADMIN_ADS_CAMPAIGNS_REVIEW.md` | Ads/campaign separation review and implementation addendum. |
| `docs/ADMIN_MIGRATION_REPORT.md` | This report. |

### Admin frontend

| File area | Purpose |
|---|---|
| `src/lib/apiClient.ts` | Central REST base URL, Bearer tokens, rotating refresh, `credentials: 'include'`, refresh-on-401. |
| `src/lib/authSession.ts` | Legacy-compatible local session adapter over central JWT claims. |
| `src/lib/authService.ts` | Central `/auth/*` and `/account/*` wrappers. |
| `src/lib/adminClient.ts` | Compatibility adapter for legacy `rpc`, `from`, `storage`, `functions` and `channel` call sites. |
| `src/contexts/AuthContext.tsx` | Central session restore, role/AAL/status checks, UX gates. |
| `src/pages/auth/*` | Password → email OTP → MFA progression via central endpoints. |
| `src/services/admin/adminService.ts` | All 139 legacy exports preserved; data now comes from `/api/v1/admin`. |
| `src/pages/AdminPages.tsx` | Direct Supabase calls removed; product-video help and broadcast counter corrected. |
| `src/pages/DriverManagement.tsx` | Driver operations mapped to central admin REST endpoints. |
| `src/components/manual-orders/ManualOrderFulfillment.tsx` | Manual-order OTP/proof/driver flows mapped to central REST endpoints. |
| `package.json`, `pnpm-lock.yaml`, `package-lock.json` | Supabase client removed; `react-router-dom` raised to `^7.18.7`; both npm and pnpm audits clean. |
| `.env`, `.env.example`, `README.md`, `TASK.md` | Documented central API base `http://localhost:4000/api/v1`. |

`src/lib/supabase.ts` was deleted. The Admin project HEAD remains `b7984e8`; all changes are local and uncommitted.

---

## 3. Feature coverage

All 22 audited Admin sections and the auth shell are covered. Detailed row-by-row findings remain in `ADMIN_FEATURE_INVENTORY.md`; the historical `planned` notes are superseded by its implementation addendum.

| Area | Central coverage |
|---|---|
| Dashboard / finance / reports | `GET /admin/overview`, `GET /admin/finance-summary`, bounded `GET /admin/reports/export`. |
| Products / categories | Full CRUD, status/moderation, variants, images, image sorting, inventory, hot deals, deletion requests. |
| Heroes / promotions / campaigns | Hero CRUD; platform and vendor promotion review; campaign CRUD/status; review moderation. |
| Product videos / reviews | `ProductMedia(kind=VIDEO)` list/add/delete; review approve/reject/pending. |
| Vendor marketplace | Seller directory, review, lock, commission, publishing permission, signed document URLs, pickup queue. |
| Orders / manual orders | Confirm/reject, COD collection, notes, batches, item cancellation, manual-order fulfilment, driver assignment, OTP and proof URLs. |
| Inventory / drivers / customers | Adjustments, driver access, applications, assignments, cash reconciliation, customer lists and protected suspension. |
| Support / cases / notifications | Unified ticket inbox, replies via outbox, case decisions/evidence, manual notifications and product broadcasts. |
| Finance / settings / audit | Refunds, settlements, allow-listed settings, filtered audit log, local uploads and signed file URLs. |

### Mapping decisions preserved

- Legacy `manual_orders` / `manual_order_items` map to `Order(source=MANUAL_ADMIN)` + `OrderItem`; no duplicate table.
- Legacy `product_videos` maps to `ProductMedia(kind=VIDEO)`; no new schema.
- Legacy `store_settings`, delivery pricing and commission settings use allow-listed `AppSetting` keys.
- No analytics, billing, invoices, placement-configuration table or automatic-expiry feature was invented.

---

## 4. Security outcome

- Central auth/session, OTP, MFA, Google login bridge, account protection and session-security rules are reused; no separate Admin identity system was created.
- `requireAdmin` runs before every admin handler; role/status/AAL claims are never accepted from the request body.
- `assertNotProtected` still blocks suspension of the protected JTBazar owner account.
- Sensitive mutations write `AuditLog`; private document, evidence, delivery-proof and case-evidence files are served only through short-lived signed URLs.
- Delivery OTP generation returns the code once and never logs it; the read endpoint exposes availability only.
- Local filesystem storage only; R2 disabled; no Supabase runtime storage, email, table, RPC or realtime calls remain.
- Browser-supplied filters are bounded; unknown query keys are not trusted by list endpoints.
- Guarded strings remain intact in central paths, including:
  - `No existing JTBazar account uses this Google email. Apply as a customer on JTBazar first.`
  - `This checkout endpoint is reserved for the website.`
  - `Returns must reference a delivered order item and include required evidence.`
  - `There is no active picked-up delivery for this order. OTP becomes available after the assigned driver picks up the parcel.`
  - `Vendor product must be collected by JTBazar before it can be scheduled for customer delivery.`
  - `JTBazar authenticator verification is required.`
  - `The JTBazar owner account is permanently protected and cannot be suspended.`

---

## 5. Validation results

### Central backend

| Command | Result |
|---|---|
| `npm run typecheck` | Passed. |
| `npm run build` | Passed. |
| `npm run test` | Passed: **14 files / 105 tests**. |
| `npx vitest run tests/admin.routes.test.ts` | Passed: **27 Admin contract tests**. |
| `npm run prisma:validate` | Passed: schema valid. |
| `npm run prisma:migrate:status` | Passed: `Database schema is up to date!` (1 existing local migration; no new Admin migration). |
| `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` | Passed: `No difference detected.` |
| `npm audit --audit-level=moderate` | Passed: **0 vulnerabilities**. |

### Admin frontend

| Command / check | Result |
|---|---|
| `npm run typecheck` | Passed. |
| `npm run build` | Passed; only Vite's non-blocking `>500 kB` chunk-size advisory. |
| `npm audit --audit-level=moderate` | Passed: **0 vulnerabilities**. A local `package-lock.json` was generated from a clean temp directory because the project's `pnpm-workspace.yaml` uses `allowBuilds`, which `npm install` rejects as a `workspace:` protocol. |
| `pnpm audit --audit-level=moderate` | Passed: **No known vulnerabilities found** after upgrading `react-router-dom` to `^7.18.7`. |
| Case-insensitive `supabase` grep across the Admin project | Passed: **0 matches**. |
| `git rev-parse --short HEAD` in Admin outer repo | `b7984e8`; no commit created. |

Builds and contract tests confirm local type, build, dependency and route-contract health. They do **not** prove production behavior.

---

## 6. Residual limitations

1. **Realtime is intentionally no-op.** Legacy channel subscriptions no longer deliver table events; affected screens refresh on user action or polling.
2. **Legacy email Edge Functions are no-op.** `commerce-email` and `support-email` invocations return `sent: false`; notification mail is routed through `NotificationOutbox` where an endpoint exists.
3. **Unsupported legacy filters are applied client-side** after bounded REST fetches, with a 5,000-row compatibility cap where a direct server filter was not added.
4. **Delivery OTP UX changed slightly.** The read endpoint exposes availability, not the code; the UI asks the admin to regenerate to view it.
5. **Draft vs public media distinction removed.** Product image/video uploads use central local storage records rather than the former separate draft buckets.
6. **SMTP and Google OAuth are not configured locally** (`EMAIL_DELIVERY_ENABLED=false`, empty Google client ID); live inbox and callback flows remain unverified.
7. **Local database has 0 business rows**, so real-data E2E admin workflows could not be exercised.
8. **Production restore proof is still missing.** Canonical SQL bodies, storage objects and a verified restorable backup are required before any cutover.
9. **No combined E2E has been run** across Customer, Vendor and Admin, and Mobile was not started per the stop instruction.
10. **No advertising analytics/billing exists** in the 48-table schema or UI; nothing was fabricated.

---

## 7. Production and external-resource statement

No production Supabase project, website, vendor site, DNS record, production MySQL database, deployment, repository cache, paid service or Cloudflare R2 bucket was changed. No SQL was executed manually, no Admin migration was created or applied, no commit/push/merge/deploy was performed, and no R2 activation was requested.

The Admin phase is complete. Per the migration plan, work stops here; Mobile App and production cutover are not started.
