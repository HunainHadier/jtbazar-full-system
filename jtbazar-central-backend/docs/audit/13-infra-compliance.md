# 13 — Infrastructure / event compliance (read-only audit)

**Scope:** backend `E:\Personal doc\jtbazar-central-backend`, active web apps, active Android app, legacy SQL, prompts and duplicate/backup trees.
**Date:** 2026-11-29
**Mode:** Read-only. No DB connection was opened, no row was written, no email was sent, no production resource was contacted.

## 0. Conventions

- Every finding carries exactly one tag:
  - `[VERIFIED-BY-RUNNING]` — verified by an executed read-only command.
  - `[READ-ONLY]` — verified by file inspection.
  - `[NOT-VERIFIED]` — not checked; exact reason stated.
- Secret values are redacted; only variable **names** and redaction markers appear.
- "Same DB" means the MySQL database selected by `DATABASE_URL` (validated as `mysql://` at `src\config\env.ts:13-17`) — `[READ-ONLY]`.

---

## 1. Audit logs

| Finding | Evidence | Tag |
|---|---|---|
| Dedicated `AuditLog` model exists with actor, action, entity, entityId, JSON details and timestamps | `prisma\schema.prisma:1447-1460` | `[READ-ONLY]` |
| Audit writes are concentrated in admin routes (72 call sites) and vendor routes (4), 76 total | `src\routes\admin.routes.ts:148,399`; `src\routes\vendor.routes.ts:1522`; scripted count | `[VERIFIED-BY-RUNNING]` |
| Helper builds a JSON details payload before writing | `src\routes\admin.routes.ts:148` | `[READ-ONLY]` |
| Admin boundary re-verifies token, role, active state and AAL2 before audited mutations | `src\middleware\admin.ts:12-17` | `[READ-ONLY]` |
| Legacy equivalent (`admin_audit_logs` table + audit triggers) is dead | `E:\Personal doc\jt-bazar-dev\front-ecommerce\supabase\migrations\20261023074811_20261023073300_order_operations.sql:93`; `...\20261023074842_20261023073400_secure_functions.sql:196-202` | `[READ-ONLY]` |

---

## 2. Notifications

| Finding | Evidence | Tag |
|---|---|---|
| In-app `Notification` model with audience, read state, order link | `prisma\schema.prisma:1393-1410` | `[READ-ONLY]` |
| Browser/web push tokens stored per user and platform | `prisma\schema.prisma:1412-1424` | `[READ-ONLY]` |
| Notifications are created inside order transactions | `src\routes\orders.routes.ts:522-532` | `[READ-ONLY]` |
| Web push registration lives in the customer SPA | `E:\Personal doc\jt-bazar-dev\front-ecommerce\src\services\notifications\webPush.ts:61`; `src\contexts\AuthContext.tsx:55` | `[READ-ONLY]` |
| Legacy audience-assignment and push triggers are dead | `...\20261025102827_seller_documents_and_notification_audiences.sql:38`; `...\20261110150000_wire_order_and_campaign_push_notifications.sql:48` | `[READ-ONLY]` |

---

## 3. Login / security events

| Finding | Evidence | Tag |
|---|---|---|
| Auth challenges persist hashed IP/device and attempt counters (structured security telemetry at identity layer) | `prisma\schema.prisma:503-519`; `src\modules\auth\service.ts:104-123` | `[READ-ONLY]` |
| Failed verification increments `attempts` and returns `INVALID_CODE`; no `AuditLog`/security-event row is written on that path | `src\modules\auth\service.ts:170-182` | `[READ-ONLY]` |
| Refresh-token family metadata exists (hash, family, revocation) | `prisma\schema.prisma:474-487` | `[READ-ONLY]` |
| TOTP factors store encrypted secrets only | `prisma\schema.prisma:489-501`; `src\modules\auth\service.ts:514,529` | `[READ-ONLY]` |
| No dedicated `LoginEvent` / `SecurityEvent` model exists in the Prisma schema | `prisma\schema.prisma` model inventory reviewed; only `LOGIN` enum members at `:30,370` | `[READ-ONLY]` |
| Legacy security-email hook is dead for Node clients but still used by Android | `E:\Personal doc\jt-bazar-dev\jtbazar-ecommer-mobile-app\app\src\main\java\com\example\data\supabase\SupabaseAuthService.kt:203-217` | `[READ-ONLY]` |

**Gap:** login/failure/IP/device signals exist in `AuthChallenge`, but are not promoted to a durable, queryable login/security event log — `[READ-ONLY]`.

---

## 4. Email delivery records

| Finding | Evidence | Tag |
|---|---|---|
| Outbox row carries status, attempts, next attempt time, sent time and truncated last error | `prisma\schema.prisma:1426-1445` | `[READ-ONLY]` |
| Worker writes `SENT` on success and `PENDING`/`DEAD_LETTER` on failure | `src\modules\notifications\worker.ts:73-90` | `[READ-ONLY]` |
| Outbox rows use dedupe keys (`email:` for helper enqueues) | `src\modules\notifications\outbox.ts:16` | `[READ-ONLY]` |
| No separate per-message delivery log table found | `prisma\schema.prisma:1426-1445` is the only email-related model | `[READ-ONLY]` |
| Legacy `email_notification_events` table is dead | `...\20261027170000_commerce_email_notification_log.sql:2,12-14` | `[READ-ONLY]` |
| Actual SMTP delivery was not exercised | No `EMAIL_DELIVERY_ENABLED` / `SMTP_*` keys in current `.env`; no email sent in this audit | `[NOT-VERIFIED]` |

The last item's exact reason: the local `.env` has no email keys (`E:\Personal doc\jtbazar-central-backend\.env:2-36` name inventory) and sending email would contact an external service, which is out of scope — `[NOT-VERIFIED]`.

---

## 5. Analytics events

| Finding | Evidence | Tag |
|---|---|---|
| No analytics SDK or analytics route declared in the backend | `package.json:31-58` (dependency list); `src\routes\index.ts:4-25` (route list) | `[READ-ONLY]` |
| No analytics dependency in any active web app | `E:\Personal doc\jt-bazar-dev\front-ecommerce\package.json:17-29`; `...\jt-vendor-dashboard\package.json:15-27`; `...\ecommers-admin-dashboard\package.json:15-27` | `[READ-ONLY]` |
| Recursive search for `analytics`, `gtag`, `mixpanel`, `posthog`, `trackEvent`, `logEvent` in `jt-bazar-dev` packages and active customer `src` returned 0 matches | `E:\Personal doc\jt-bazar-dev\front-ecommerce\src` (searched root, 105 files) | `[VERIFIED-BY-RUNNING]` |
| Legacy SQL has no analytics event table | `E:\Personal doc\jt-bazar-dev\front-ecommerce\supabase\migrations` (186 policies / 268 functions inventory, no analytics table definition) | `[VERIFIED-BY-RUNNING]` |

**Gap:** no product-analytics event module exists in the current architecture — `[READ-ONLY]`.

---

## 6. Integration logs

| Finding | Evidence | Tag |
|---|---|---|
| Legacy push webhook verifier is dead | `...\20261110150000_wire_order_and_campaign_push_notifications.sql:10` | `[READ-ONLY]` |
| Driver push event trigger is dead | `...\20261112123000_driver_push_notification_events.sql:1,57-59` | `[READ-ONLY]` |
| Push tokens are stored but no integration request/response log model exists | `prisma\schema.prisma:1412-1424` | `[READ-ONLY]` |
| Google sign-in integrates externally but logs only configuration/state errors | `src\routes\google.routes.ts:100-110,114-120` | `[READ-ONLY]` |
| SMTP transport is constructed at send time, no integration log table | `src\modules\notifications\mailer.ts:15-31` | `[READ-ONLY]` |

**Gap:** integration outcomes (push, OAuth, SMTP) are not persisted as structured logs; only outbox status and console logs exist — `[READ-ONLY]`.

---

## 7. Outbox worker and same-DB transactions

### 7.1 Worker lifecycle

| Finding | Evidence | Tag |
|---|---|---|
| Separate process/script, not started by the API server | `package.json:13`; `src\server.ts:1-26` (no worker import); `src\modules\notifications\worker.ts:129-139` | `[READ-ONLY]` |
| Disabled when email delivery is unconfigured; emits a warning with **no values** | `src\modules\notifications\worker.ts:107-111` (message at `:109`) | `[READ-ONLY]` |
| Poll interval and batch size configurable | `src\config\env.ts:37-38`; `worker.ts:113-118` | `[READ-ONLY]` |
| Retry ceiling 5 attempts, exponential backoff capped at 1 hour | `worker.ts:7,28-30,78-90` | `[READ-ONLY]` |
| Claim uses two sequential statements (find candidates → mark PROCESSING → re-read), not one `$transaction` | `worker.ts:37-63` | `[READ-ONLY]` |
| Success/failure status updates are standalone statements | `worker.ts:73-89` | `[READ-ONLY]` |
| Batch counts logged; failures logged with redacted error text | `worker.ts:98-102,114-116` | `[READ-ONLY]` |
| 6-digit OTP redaction in error messages | `worker.ts:32-35` | `[READ-ONLY]` |
| Plaintext code exists only inside the generated email body; DB stores encrypted payload | `worker.ts:15-25`; `src\modules\auth\service.ts:125-136` | `[READ-ONLY]` |

### 7.2 Enqueue write sites (same MySQL DB, transaction status varies)

| Call site | In caller transaction? | Evidence | Tag |
|---|---|---|---|
| Generic email helper `enqueueEmail()` | No — standalone `prisma.notificationOutbox.create` | `src\modules\notifications\outbox.ts:12-22`; called from `src\modules\auth\service.ts:127` | `[READ-ONLY]` |
| Customer support ticket | Yes — `tx.notificationOutbox.create` inside `$transaction` | `src\routes\customer.routes.ts:271,282-284` | `[READ-ONLY]` |
| Order placed | Yes — inside `$transaction` at `:450` | `src\routes\orders.routes.ts:450,533-535` | `[READ-ONLY]` |
| Vendor support ticket | Yes — `tx.notificationOutbox.create` inside `$transaction` | `src\routes\vendor.routes.ts:1396-1413` | `[READ-ONLY]` |
| Admin flows (2 sites) | Yes — `tx.notificationOutbox.create` | `src\routes\admin.routes.ts:1995-1996,2202` | `[READ-ONLY]` |
| Customer delivery OTP email | No — standalone create | `src\routes\orders.routes.ts:684-688` | `[READ-ONLY]` |
| Customer PUSH outbox row | No — standalone create | `src\routes\customer.routes.ts:712-716` | `[READ-ONLY]` |

**Conclusion:** outbox writes go to the same MySQL database, and several business flows enqueue atomically with their domain writes, but this is **not universal**; the helper path and two route paths commit separately, and worker claim/delivery updates are not wrapped in a transaction — `[READ-ONLY]`.

---

## 8. Frontend direct Supabase / DB access and credentials

| Target | Finding | Evidence | Tag |
|---|---|---|---|
| Customer web | No Supabase client, no Supabase env names, no DB credentials; only stale comments | `src\lib\authSession.ts:4`; `src\pages\AuthPages.tsx:208,338,345`; `.env.example:2-18`; `README.md:23` | `[READ-ONLY]` |
| Vendor web | No Supabase client; only stale comments | `src\lib\authSession.ts:3`; `src\components\layout\Topbar.tsx:117`; `.env.example:1` | `[READ-ONLY]` |
| Admin web | No Supabase client; 67 legacy RPC names resolved locally to REST | `src\lib\adminClient.ts:1367-1425`; `.env.example:2` | `[READ-ONLY]` |
| Android | Direct Supabase REST/Auth/Storage/Realtime/Edge Functions from device; publishable key injected via secrets plugin with hardcoded fallback (values redacted) | `app\build.gradle.kts:75-78`; `...\data\supabase\SupabaseConfig.kt:13-29,40-46`; `SupabaseClient.kt:178-188`; `SupabaseAuthService.kt:211,788,1124`; `SupabaseRealtimeClient.kt:84` | `[READ-ONLY]` |
| Android no service-role key in client code | only publishable/anon key names appear in client headers | `SupabaseClient.kt:178-188`; `supabase\functions\auth-login-challenge\index.ts:13,18-19,26` | `[READ-ONLY]` |
| Edge Functions still read service-role key server-side | env var name only, value redacted | `supabase\functions\verify-current-password\index.ts:13,18-19,26` | `[READ-ONLY]` |
| Duplicate Android build copy has a `.env` with the same two key names | values redacted | `E:\Personal doc\jtbazar-mobile-build\jtbazar-ecommer-mobile-app-main - mered\.env:1-2` | `[READ-ONLY]` |

---

## 9. Env-switchable storage / R2

| Finding | Evidence | Tag |
|---|---|---|---|
| `STORAGE_DRIVER` enum `local|r2` and six `R2_*` vars declared | `src\config\env.ts:44-52`; `.env.example:40-49` | `[READ-ONLY]` |
| Driver and R2 flag are logged at startup | `src\server.ts:9-14` | `[READ-ONLY]` |
| Local config selects local storage and R2 off | `E:\Personal doc\jtbazar-central-backend\.env:27,31` (non-secret values) | `[READ-ONLY]` |
| Only a local filesystem storage module exists; no R2 client/dispatch | `src\modules\storage\localStorage.ts:1-88` | `[READ-ONLY]` |
| R2 appears only in env schema, startup log and tests | `src\config\env.ts:44-52`; `src\server.ts:12-13`; `tests\schema.test.ts:88-91`; `tests\setup.ts:16` | `[VERIFIED-BY-RUNNING]` |
| README confirms R2 code is prepared but disabled | `README.md:11` | `[READ-ONLY]` |

**Conclusion:** switching env flags alone would not activate R2; there is no implementation to select — `[READ-ONLY]`.

---

## 10. Private files

| Finding | Evidence | Tag |
|---|---|---|---|
| Private buckets are declared | `src\modules\storage\localStorage.ts:9,15-18` (`vendor-documents`, `complaint-evidence`, `driver-documents`, `delivery-proofs`) | `[READ-ONLY]` |
| Signed evidence route verifies issuer, exact path, UUID-shaped key and sets `no-store` | `src\routes\file.routes.ts:10-34` (issuer `:17`, path `:25-26`, header `:32`) | `[READ-ONLY]` |
| Signed generic route verifies issuer, bucket+path match and sets `no-store` | `src\routes\file.routes.ts:37-64` (issuer `:45`, match `:49-57`, header `:62`) | `[READ-ONLY]` |
| Admin issues short-lived signed URLs for private buckets | `src\routes\admin.routes.ts:180-183,1212-1222,1567-1572,1906-1918,1921-1930,2166-2170,2562` | `[READ-ONLY]` |
| Vendor upload/delete enforce `<userId>/<file>` ownership | `src\routes\vendor.routes.ts:212-218,1535-1537,1580,1596` | `[READ-ONLY]` |
| Customer upload/delete and evidence/file URL generation enforce ownership | `src\routes\customer.routes.ts:443-445,454-455,678-687,697-706` | `[READ-ONLY]` |
| All buckets share one local root, and a public `express.static` mount is registered at `/files` after the signed routes | `src\app.ts:20-26`; `src\modules\storage\localStorage.ts:37-42,63` (stored at `<root>/<bucket>/<key>`) | `[READ-ONLY]` |

- **Risk (static finding):** the `/files` static mount may serve private-bucket objects directly (e.g. `/files/vendor-documents/<uuid>/<file>`) without a signed token, bypassing `file.routes.ts` verification — `[READ-ONLY]`.
- A live HTTP probe was not performed; exact reason: no server was started because it requires a live env/DB connection outside the approved safe-check set — `[NOT-VERIFIED]`.

---

## 11. Secret logging

| Finding | Evidence | Tag |
|---|---|---|
| Structured JSON logger writes only caller-provided meta | `src\config\logger.ts:3-11` | `[READ-ONLY]` |
| Env validation errors print issue paths and messages, never values | `src\config\env.ts:55-60` | `[READ-ONLY]` |
| Unhandled request errors log error **name** + traceId, not body or headers | `src\middleware\errorHandler.ts:54-58` | `[READ-ONLY]` |
| Startup log contains only port, environment, storage driver and R2 flag | `src\server.ts:9-14` | `[READ-ONLY]` |
| DB health failure logs a generic error object, not a connection string | `src\config\database.ts:46` | `[READ-ONLY]` |
| SMTP misconfiguration message names variables but includes no credentials | `src\modules\notifications\mailer.ts:15-18` | `[READ-ONLY]` |
| SMTP credentials are used in transporter config only | `src\modules\notifications\mailer.ts:20-31` | `[READ-ONLY]` |
| Outbox worker redacts 6-digit codes and truncates errors | `src\modules\notifications\worker.ts:32-35` | `[READ-ONLY]` |
| Worker disabled warning contains no values | `src\modules\notifications\worker.ts:107-111` | `[READ-ONLY]` |
| Sampled Android logs print status codes, class names, or token lengths — not token/password values | `...\data\supabase\SupabaseClient.kt:107,134`; `SupabaseAuthService.kt:569,579,829,1208,1266`; `...\FirebasePushManager.kt:129` | `[READ-ONLY]` |
| No secret value was printed by any command executed in this audit | all executed commands are listed in `01-inventory.md` §5 | `[VERIFIED-BY-RUNNING]` |

---

## 12. Env separation / production pointers

| Finding | Evidence | Tag |
|---|---|---|
| Backend local env uses local MySQL only; `.env.example` is committed, `.env` gitignored | `README.md:9,12`; `.env.example:2-49` (names only) | `[READ-ONLY]` |
| No `EMAIL_DELIVERY_ENABLED` / `SMTP_*` keys in current backend `.env` | `E:\Personal doc\jtbazar-central-backend\.env:2-36` (name inventory) | `[READ-ONLY]` |
| Web apps point at `http://localhost:4000/api/v1` only | customer `README.md:20,23`; vendor `README.md:46`; admin `README.md:34,37` | `[READ-ONLY]` |
| No production database, storage, DNS or deployment was changed in the delivered phases | `E:\Personal doc\jtbazar-central-backend\docs\ADMIN_MIGRATION_REPORT.md:152` | `[READ-ONLY]` |
| Only a production Supabase project exists; no staging project | `E:\Personal doc\jt-bazar-dev\SUPABASE_DB_ONLY_PROMPT.md:18-21` | `[READ-ONLY]` |
| Legacy apply instructions target the production project | `E:\Personal doc\jt-bazar-dev\SUPABASE_PRODUCTION_APPLY_PROMPT.md:3,6,10` | `[READ-ONLY]` |
| Hardcoded legacy Supabase host/key fallbacks in Android client | `...\data\supabase\SupabaseConfig.kt:13-29` (redacted) | `[READ-ONLY]` |
| Hardcoded legacy Supabase functions URL in admin schema dump | `E:\Personal doc\jt-bazar-dev\admin-dashboard-ecommers\supabase\schema.sql:7470` (redacted) | `[READ-ONLY]` |
| Duplicate Android build copy has Supabase env names | `E:\Personal doc\jtbazar-mobile-build\jtbazar-ecommer-mobile-app-main - mered\.env:1-2` (redacted) | `[READ-ONLY]` |

---

## 13. MySQL backup / restore

| Finding | Evidence | Tag |
|---|---|---|
| Recursive search for `mysqldump`, `mysqlpump`, `mariadb-dump`, `restore script`, `restore procedure`, `PITR` across `E:\Personal doc` and the backend returned 0 matches | `README.md:24-30` (only install/generate/test/build/dev steps) | `[VERIFIED-BY-RUNNING]` |
| Migration tooling is versioned (`prisma:migrate:deploy`, `prisma:migrate:status`) but no dump/restore script exists | `package.json:14-19` | `[READ-ONLY]` |
| Production restore proof is explicitly missing | `docs\ADMIN_MIGRATION_REPORT.md:144` | `[READ-ONLY]` |
| Production cutover not approved/performed | `docs\ADMIN_MIGRATION_REPORT.md:5,16,152` | `[READ-ONLY]` |
| Rollback-point instructions exist for the **legacy Supabase** migration prompt, not for MySQL | `E:\Personal doc\jt-bazar-dev\SUPABASE_PRODUCTION_APPLY_PROMPT.md:20-21` | `[READ-ONLY]` |
| Actual MySQL restorability | no backup artifact or restore script found; no DB connection permitted | `[NOT-VERIFIED]` |

The last item's exact reason: there is no backup artifact or restore procedure in the inspected paths, and opening a DB connection is outside the audit boundary — `[NOT-VERIFIED]`.

---

## 14. Seven event modules — coverage matrix

| # | Module | Legacy Supabase source | Node / current equivalent | Status | Tag |
|---|---|---|---|---|---|
| 1 | Audit logs | `admin_audit_logs` + triggers at `...\20261023074811_20261023073300_order_operations.sql:93`; `...\20261023074842_20261023073400_secure_functions.sql:196-202` | `AuditLog` model `prisma\schema.prisma:1447-1460`; 76 writes `src\routes\admin.routes.ts:148,399`, `src\routes\vendor.routes.ts:1522` | Covered | `[READ-ONLY]` |
| 2 | Notifications | `notifications` table + audience/push triggers at `...\20261023074811_20261023073300_order_operations.sql:80`; `...\20261110150000_wire_order_and_campaign_push_notifications.sql:48` | `Notification` / `PushToken` `prisma\schema.prisma:1393-1424`; `src\routes\orders.routes.ts:522-532` | Covered | `[READ-ONLY]` |
| 3 | Login / security events | Auth triggers in `...\20261023074659_20261023073000_identity_and_authorization.sql:36-44` | `AuthChallenge` hashed IP/device `prisma\schema.prisma:503-519`; failures at `src\modules\auth\service.ts:170-182` | Partial — no dedicated event log | `[READ-ONLY]` |
| 4 | Email delivery logs | `email_notification_events` at `...\20261027170000_commerce_email_notification_log.sql:2-14` | `NotificationOutbox` `prisma\schema.prisma:1426-1445`; worker `src\modules\notifications\worker.ts:73-90` | Covered by outbox state; no per-send log | `[READ-ONLY]` |
| 5 | Analytics events | none found in legacy SQL | none found in active apps (`package.json:31-58`; `src\routes\index.ts:4-25`) | Missing | `[READ-ONLY]` |
| 6 | Integration logs | `verify_push_webhook` / push events at `...\20261110150000_wire_order_and_campaign_push_notifications.sql:10` | Push tokens `prisma\schema.prisma:1412-1424`; OAuth `src\routes\google.routes.ts:100-120`; SMTP `src\modules\notifications\mailer.ts:15-31` | Missing — no structured integration log | `[READ-ONLY]` |
| 7 | Storage / file events | storage bucket policies and cleanup queues at `...\20261023074724_20261023073100_catalog_inventory_storage.sql:261-275`; `...\20261128200000_prevent_shared_storage_cleanup.sql:152` | `StorageObject` / `StorageCleanupJob` `prisma\schema.prisma:1462-1490`; local storage `src\modules\storage\localStorage.ts:37-83`; signed URLs `src\routes\file.routes.ts:10-65` | Covered, with static-mount risk noted in §10 | `[READ-ONLY]` |

---

## 15. Most important findings

1. Audit, notifications, email-outbox and storage-object events have concrete Prisma models and write paths; login/security, analytics and integration logging do not have dedicated event logs — `[READ-ONLY]`.
2. The outbox worker is a separate process; enqueues are same-DB but not universally inside the caller's transaction, and worker claim/delivery updates are not transactional — `[READ-ONLY]`.
3. A public `express.static` mount at `/files` may bypass signed-URL checks for private buckets; runtime impact was not probed — `[READ-ONLY]`.
4. R2 is configuration-only with no implementation; local storage is the only active backend — `[READ-ONLY]`.
5. No MySQL backup/restore procedure exists and production restore proof is explicitly missing; legacy prompts still point to a production-only Supabase project — `[READ-ONLY]`.
6. No secret values were logged or printed by any executed check, and no DB write or external delivery occurred — `[VERIFIED-BY-RUNNING]`.
