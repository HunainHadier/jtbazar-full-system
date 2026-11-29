# 09 - Security Audit

**Scope:** backend auth/session code, middleware, routes, storage, config, Prisma schema, and sampled customer/vendor/admin/mobile clients.  
**Audit mode:** READ-ONLY. No code, schema, config, data, build, test, or deployment changes were made. No real credentials or production data were accessed; secret values are not reproduced.

**Path roots used below**

- Backend paths are relative to `E:\Personal doc\jtbazar-central-backend\`.
- Client paths are relative to `E:\Personal doc\`.

## Verification tags

- `[VERIFIED-BY-RUNNING]` - safe read-only command or repo/env check executed in the audit session.
- `[READ-ONLY]` - static source/schema/config inspection.
- `[NOT-VERIFIED]` - behavior was not proven by runtime test, browser/mobile run, or production-safe check.

## Evidence and limitations

- `[READ-ONLY]` All findings below come from static inspection of the files cited.
- `[VERIFIED-BY-RUNNING]` Safe read-only git checks were attempted. Backend `git log` reported that branch `master` has no commits and `git ls-files` returned 0 tracked files, so committed-secret history cannot be established. Client history review found only `.env.example` files tracked/found in history. These are repository-state results, not source-line findings.
- `[VERIFIED-BY-RUNNING]` Real `.env` values were not printed; only variable names were reviewed. The env variable surface is declared at `src/config/env.ts:13-52`.
- `[NOT-VERIFIED]` Tests, build, typecheck, E2E, HTTP probing, and production DB checks were not run: this is audit-only, no separate test DB was provided, and those commands may write artifacts outside `docs\audit\`.
- `[NOT-VERIFIED]` Browser/mobile runtime storage inspection was not performed for the same reason; frontend exposure findings are static only.

## K1 - Password, OTP, and MFA cryptography

1. **Password hashing is present with bcrypt cost 12.** `[READ-ONLY]` (`src/modules/auth/service.ts:197-205`; `src/modules/auth/service.ts:356-360`; `src/modules/auth/service.ts:374-386`)
2. **OTP codes are HMAC-SHA256 hashed with `OTP_PEPPER`, and TOTP secrets are encrypted at rest with AES-256-GCM.** `[READ-ONLY]` (`src/modules/auth/crypto.ts:14-16`; `src/modules/auth/crypto.ts:34-38`; `src/modules/auth/service.ts:514-529`)
3. **Outbox email delivery decrypts the OTP only when sending and redacts 6-digit sequences in error messages.** `[READ-ONLY]` (`src/modules/notifications/worker.ts:15-25`; `src/modules/notifications/worker.ts:32-35`)
4. **Password strength enforcement is length-only in the API schemas; no complexity rule is enforced server-side.** `[READ-ONLY]` (`src/routes/auth.routes.ts:32-38`; `src/routes/auth.routes.ts:73-75`)
5. **The TOTP setup secret is rendered into the DOM during enrollment.** This is expected for enrollment, but it is sensitive and should not be persisted in screenshots/session replay. `[READ-ONLY]` (`jt-bazar-dev/front-ecommerce/src/components/auth/MfaGate.tsx:49-51`; `jt-bazar-dev/front-ecommerce/src/components/auth/MfaGate.tsx:108`)

## K2 - JWT, access token, refresh token, logout

1. **Access-token middleware trusts signature/claims only; it does not check the refresh/session row, user status, or role changes on each request.** `[READ-ONLY]` (`src/middleware/auth.ts:5-25`; `src/modules/auth/tokens.ts:16-35`)
2. **Critical: refresh always issues `aal: 'aal2'` and sets `mfaVerified` to `hasTotp(...)`, regardless of the original session's step-up state.** `[READ-ONLY]` (`src/modules/auth/service.ts:559-607`)
3. **Admin authorization checks only `req.auth.aal === 'aal2'` and does not require `mfaVerified === true`.** Combined with finding 2, a non-stepped-up session can become admin-eligible after refresh. `[READ-ONLY]` (`src/middleware/admin.ts:15-33`; `src/middleware/auth.ts:44-56`)
4. **`RefreshToken` stores no `aal` or `mfaVerified`, so the original assurance level cannot be preserved across rotation.** `[READ-ONLY]` (`prisma/schema.prisma:474-487`)
5. **Logout revokes the refresh-token family only; already issued access tokens remain valid until expiry.** `[READ-ONLY]` (`src/modules/auth/service.ts:609-619`; `src/modules/auth/tokens.ts:16-22`)
6. **Password update does not revoke refresh families or otherwise invalidate existing sessions.** `[READ-ONLY]` (`src/modules/auth/service.ts:356-362`; `src/routes/auth.routes.ts:152-159`)
7. **Recovery email OTP alone creates a session with `aal: 'aal1', mfaVerified: false`, and `/auth/password/update` requires only `requireAuth`.** If email access is compromised, an attacker can obtain a session and change the password without TOTP step-up. `[READ-ONLY]` (`src/modules/auth/service.ts:314-319`; `src/routes/auth.routes.ts:143-159`)

## K3 - Rate limiting and OTP abuse

1. **Only a broad 300 requests/minute limiter is applied to `/api/v1`; no per-email, per-IP, per-login, or per-OTP-send limiter was found.** `[READ-ONLY]` (`src/middleware/security.ts:31-45`)
2. **OTP attempt counting is challenge-local (`OTP_MAX_ATTEMPTS`) and code validation searches only the latest 8 challenges for a user/kind.** This limits brute force within a challenge but not repeated challenge creation. `[READ-ONLY]` (`src/config/env.ts:26-27`; `src/modules/auth/service.ts:156-183`; `src/modules/auth/service.ts:252-306`)
3. **Google OAuth redirect is allowlisted from `CORS_ALLOWED_ORIGINS`, with localhost origins added in development.** `[READ-ONLY]` (`src/routes/google.routes.ts:54-67`)
4. **The Google bridge cookie is HttpOnly, SameSite=Lax, path-scoped, short-lived, and consumed into tokens only at `/auth/google/consume`.** `[READ-ONLY]` (`src/routes/google.routes.ts:12-25`; `src/routes/google.routes.ts:144-161`; `src/routes/google.routes.ts:164-202`)
5. **Live brute-force simulation and cross-origin cookie behavior were not tested.** `[NOT-VERIFIED]` Reason: no isolated runtime environment was provided and this audit is read-only.

## K4 - Zod/input validation coverage

1. **A shared `validate()` middleware exists and is used on many auth/admin routes.** `[READ-ONLY]` (`src/middleware/validate.ts:5-27`; `src/routes/auth.routes.ts:32-86`)
2. **Several endpoints bypass Zod or use loose helpers that fall back to raw `req.body`/`req.query`.** `[READ-ONLY]` (`src/routes/admin.routes.ts:75-85`; `src/routes/customer.routes.ts:451-470`)
3. **Delivery quote coordinates are validated manually with `Number()`/`isFinite()` instead of a Zod schema.** `[READ-ONLY]` (`src/routes/orders.routes.ts:173-180`)
4. **Seller `vendor_type` is an optional free-form string, so the business rule for a required ecommerce/home-food selection is not enforced by validation.** `[READ-ONLY]` (`src/routes/customer.routes.ts:492-507`; `src/routes/customer.routes.ts:597-620`)
5. **Admin manual-order and upload schemas use `.passthrough()`, retaining unknown client fields.** `[READ-ONLY]` (`src/routes/admin.routes.ts:1643-1657`; `src/routes/admin.routes.ts:2520-2529`)

## K5 - Uploads and private documents

1. **The storage bucket list includes private buckets: `vendor-documents`, `driver-documents`, `delivery-proofs`, `complaint-evidence`, and `product-drafts`.** `[READ-ONLY]` (`src/modules/storage/localStorage.ts:7-18`)
2. **Uploads return `/files/<bucket>/<key>`, and `app.ts` mounts `express.static` on `/files` after the signed-file routes.** Any file written into `LOCAL_STORAGE_DIR` is therefore reachable through a direct unauthenticated static URL unless another layer blocks it. `[READ-ONLY]` (`src/modules/storage/localStorage.ts:44-63`; `src/app.ts:20-26`)
3. **Signed URLs verify a JWT and path/bucket claims, but they do not protect the direct static path.** `[READ-ONLY]` (`src/routes/file.routes.ts:37-64`; `src/routes/customer.routes.ts:683-706`; `src/routes/admin.routes.ts:181-182`)
4. **Upload MIME type is trusted from the client; there is no magic-byte/content sniffing.** `[READ-ONLY]` (`src/modules/storage/localStorage.ts:21-26`; `src/modules/storage/localStorage.ts:44-58`)
5. **Response MIME type is inferred from extension, defaulting to `image/jpeg`, which can mislabel stored content.** `[READ-ONLY]` (`src/modules/storage/localStorage.ts:71-83`)
6. **Customer `/uploads` allows the `vendor-documents` and `complaint-evidence` buckets under the caller's own UUID prefix; the upload itself is not restricted to document-review workflows.** `[READ-ONLY]` (`src/routes/customer.routes.ts:432-449`)
7. **Path traversal is sanitized by removing `.`/`..` segments and normalizing separators.** `[READ-ONLY]` (`src/modules/storage/localStorage.ts:28-35`)
8. **Actual HTTP reachability of a private file was not probed.** `[NOT-VERIFIED]` Reason: probing would require a running app and writing a test file, which is outside this audit's allowed writes.

## K6 - Secrets, CORS, injection, PII, audit logging

1. **Secrets are read from environment variables and validated for minimum lengths; no secret values are emitted in the cited code.** `[READ-ONLY]` (`src/config/env.ts:13-52`; `src/config/logger.ts:1-17`)
2. **CORS uses an explicit allowlist with credentials enabled; CSP is disabled.** `[READ-ONLY]` (`src/middleware/security.ts:10-29`)
3. **The only raw SQL found is a constant health-check query; no user-controlled raw SQL was found in `src`.** `[READ-ONLY]` (`src/config/database.ts:43`)
4. **Seller profile responses expose `cnic_number`, `cnic_front_path`, and `cnic_back_path` to the profile owner.** `[READ-ONLY]` (`src/routes/customer.routes.ts:556-595`)
5. **Admin document/proof URLs are generated for vendor CNIC documents, driver documents, and delivery proofs.** `[READ-ONLY]` (`src/routes/admin.routes.ts:1212-1222`; `src/routes/admin.routes.ts:1906-1930`)
6. **Public review listings expose `buyer_id`.** `[READ-ONLY]` (`src/routes/orders.routes.ts:885-912`)
7. **Generic `AuditLog` rows are written for many admin/vendor actions, but there is no immutable order-event table.** `[READ-ONLY]` (`prisma/schema.prisma:1447-1460`; `docs/audit/03-database.md:42`)
8. **No password/OTP/token logging was found in the reviewed backend files; unhandled errors log only an error name and trace ID.** `[READ-ONLY]` (`src/middleware/errorHandler.ts:54-58`; `src/modules/auth/service.ts:197-205`; `src/modules/notifications/worker.ts:32-35`)

## K7 - Frontend/client credential exposure

1. **Customer, vendor, and admin web clients persist both access and refresh tokens in `window.localStorage`.** `[READ-ONLY]` (`jt-bazar-dev/front-ecommerce/src/lib/apiClient.ts:1-3`; `jt-bazar-dev/front-ecommerce/src/lib/apiClient.ts:33-70`; `jt-bazar-dev/jt-vendor-dashboard/src/lib/apiClient.ts:1-3`; `jt-bazar-dev/jt-vendor-dashboard/src/lib/apiClient.ts:34-71`; `jt-bazar-dev/admin-dashboard-ecommers/ecommers-admin-dashboard/src/lib/apiClient.ts:1-3`; `jt-bazar-dev/admin-dashboard-ecommers/ecommers-admin-dashboard/src/lib/apiClient.ts:35-72`)
2. **All three web clients decode JWT claims client-side and derive roles/MFA state from the token.** `[READ-ONLY]` (`jt-bazar-dev/front-ecommerce/src/lib/authSession.ts:38-46`; `jt-bazar-dev/jt-vendor-dashboard/src/lib/authSession.ts:35-43`; `jt-bazar-dev/admin-dashboard-ecommers/ecommers-admin-dashboard/src/lib/authSession.ts:38-60`)
3. **The Android app still targets Supabase endpoints and stores access/refresh tokens in plain `SharedPreferences` (`jtbazar_auth_prefs`).** `[READ-ONLY]` (`jt-bazar-dev/jtbazar-ecommer-mobile-app/app/src/main/java/com/example/data/supabase/SupabaseAuthService.kt:35-37`; `jt-bazar-dev/jtbazar-ecommer-mobile-app/app/src/main/java/com/example/data/supabase/SupabaseAuthService.kt:238-268`; `jt-bazar-dev/jtbazar-ecommer-mobile-app/app/src/main/java/com/example/data/supabase/SupabaseAuthService.kt:283-303`)
4. **The Android app has hard-coded fallback Supabase URL/publishable-key values in source.** Secret values are redacted here. `[READ-ONLY]` (`jt-bazar-dev/jtbazar-ecommer-mobile-app/app/src/main/java/com/example/data/supabase/SupabaseConfig.kt:12-31`)
5. **Firebase web config and VAPID key are hard-coded in customer web source/service worker.** These are public web-push identifiers, not backend secrets, but they are still hard-coded configuration. Values are redacted here. `[READ-ONLY]` (`jt-bazar-dev/front-ecommerce/src/services/notifications/webPush.ts:9-19`; `jt-bazar-dev/front-ecommerce/public/firebase-messaging-sw.js:1-4`)
6. **Client-side token storage behavior was not exercised in a browser/emulator.** `[NOT-VERIFIED]` Reason: no runtime client test environment was provided for this audit.

## Top security risks

1. Refresh-driven MFA/assurance escalation (`src/modules/auth/service.ts:559-607`; `src/middleware/admin.ts:15-33`). `[READ-ONLY]`
2. Recovery OTP can lead to password change without TOTP step-up (`src/modules/auth/service.ts:314-319`; `src/routes/auth.routes.ts:143-159`). `[READ-ONLY]`
3. Private/static files are served from the same public `/files` tree as signed URLs (`src/app.ts:20-26`; `src/modules/storage/localStorage.ts:7-18,44-63`). `[READ-ONLY]`
4. Access/refresh tokens in browser `localStorage` across all web clients (`jt-bazar-dev/front-ecommerce/src/lib/apiClient.ts:1-3,33-70`). `[READ-ONLY]`
5. Missing per-email/IP abuse controls and challenge-local-only OTP throttling (`src/middleware/security.ts:31-45`; `src/modules/auth/service.ts:252-306`). `[READ-ONLY]`
