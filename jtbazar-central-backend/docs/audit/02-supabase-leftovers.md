# 02 — Supabase leftovers (read-only audit)

**Scope:** `E:\Personal doc\jtbazar-central-backend`, `E:\Personal doc\jt-bazar-dev` (all apps), legacy `supabase/` folders, and duplicate/backup copies under `E:\Personal doc`.
**Date:** 2026-11-29
**Mode:** Read-only. No Supabase project, database, storage bucket, or external endpoint was contacted.

## 0. Conventions

- Every finding carries exactly one tag:
  - `[VERIFIED-BY-RUNNING]` — verified by an executed read-only command.
  - `[READ-ONLY]` — verified by file inspection.
  - `[NOT-VERIFIED]` — not checked; exact reason given.
- Status values: **dead** (archived/reference only), **still used** (active runtime path), **broken** (active code that would fail against the migration target).
- Keys, tokens, passwords, and full Supabase hostnames are `[REDACTED]`. The legacy project reference is also redacted.

---

## 1. Measured legacy footprint

Counts produced by read-only scripted scans of `E:\Personal doc\jt-bazar-dev\front-ecommerce\supabase` (count method: whole-file regex, case-insensitive for statement keywords).

| Measure | Result | Tag |
|---|---|---|
| SQL files in `supabase\migrations` | 155 | `[VERIFIED-BY-RUNNING]` |
| `CREATE [OR REPLACE] FUNCTION` statements in migrations | 268 | `[VERIFIED-BY-RUNNING]` |
| Distinct qualified function names | 162 | `[VERIFIED-BY-RUNNING]` |
| `CREATE POLICY` statements in migrations | 186 | `[VERIFIED-BY-RUNNING]` |
| `auth.uid()` occurrences across legacy `supabase` tree | 379 | `[VERIFIED-BY-RUNNING]` |
| `bucket_id` occurrences across legacy `supabase` tree | 88 | `[VERIFIED-BY-RUNNING]` |
| `INSERT INTO storage.buckets` statements | 11 | `[VERIFIED-BY-RUNNING]` |
| `supabase_realtime` publication lines | 3 | `[VERIFIED-BY-RUNNING]` |
| `SUPABASE_SERVICE_ROLE_KEY` reads in legacy edge-function code | 8 | `[VERIFIED-BY-RUNNING]` |

Representative definition sites: `20261023074659_20261023073000_identity_and_authorization.sql:4-5,36-44` (role grants + `auth.uid()` RLS), `20261023074724_20261023073100_catalog_inventory_storage.sql:145-196,261-275` (catalog policies, storage buckets and policies), `20261023074811_20261023073300_order_operations.sql:80,93` (notifications / admin audit tables) — `[READ-ONLY]`.

---

## 2. Search results by target and classification

### 2.1 Central backend — dead

| Observation | Evidence | Status | Tag |
|---|---|---|---|
| No Supabase client import or `supabase.co` reference in backend `src` | recursive search of `E:\Personal doc\jtbazar-central-backend\src` returned 0 matches for `@supabase/supabase-js`, `createClient`, `supabase.co`, `SUPABASE_`, `service_role` | dead | `[VERIFIED-BY-RUNNING]` |
| No `.rpc(` calls in backend `src` | recursive count = 0 | dead | `[VERIFIED-BY-RUNNING]` |
| API surface is explicit Express routers | `E:\Personal doc\jtbazar-central-backend\src\routes\index.ts:4-25` | dead | `[READ-ONLY]` |
| Storage env flags exist but no R2/storage dispatch module | `src\config\env.ts:44-52`; only `src\modules\storage\localStorage.ts:1-88` present | dead | `[READ-ONLY]` |

### 2.2 Customer web — dead

| Observation | Evidence | Status | Tag |
|---|---|---|---|
| Only Supabase **comments** remain in active source | `E:\Personal doc\jt-bazar-dev\front-ecommerce\src\lib\authSession.ts:4`; `src\pages\AuthPages.tsx:208,338,345` | dead | `[READ-ONLY]` |
| No `.rpc(` calls; no Supabase dependency or env names | recursive count = 0; `package.json:17-29`; `.env.example:2-18` | dead | `[VERIFIED-BY-RUNNING]` |
| Repo README marks `supabase/` as archived historical reference | `E:\Personal doc\jt-bazar-dev\front-ecommerce\README.md:43` | dead | `[READ-ONLY]` |
| Local `supabase/migrations` still on disk | `E:\Personal doc\jt-bazar-dev\front-ecommerce\supabase\migrations\20261023074741_20261023073200_customer_data.sql:52-88` | dead | `[READ-ONLY]` |

### 2.3 Vendor web — dead

| Observation | Evidence | Status | Tag |
|---|---|---|---|
| Only Supabase **comments** remain | `E:\Personal doc\jt-bazar-dev\jt-vendor-dashboard\src\lib\authSession.ts:3`; `src\components\layout\Topbar.tsx:117` | dead | `[READ-ONLY]` |
| No `.rpc(` calls, no Supabase client/keys | recursive count = 0; `package.json:15-27`; `.env.example:1` | dead | `[VERIFIED-BY-RUNNING]` |

### 2.4 Admin web — still used as a compatibility shim

| Observation | Evidence | Status | Tag |
|---|---|---|---|
| 76 `.rpc(` call sites, 67 distinct legacy RPC names | examples: `services\admin\adminService.ts:589,656,679,748,860`; `pages\AdminPages.tsx:1399,1662` | still used | `[VERIFIED-BY-RUNNING]` |
| Every one of the 67 names has a `case '<name>'` in the local shim; no unhandled names found | `E:\Personal doc\jt-bazar-dev\admin-dashboard-ecommers\ecommers-admin-dashboard\src\lib\adminClient.ts:1367-1425` (examples `:1371-1381`) | still used | `[VERIFIED-BY-RUNNING]` |
| Shim translates legacy RPC/function names to central REST calls | `adminClient.ts:1373` (`apiPatch('/admin/customers/.../suspension')`), `:1377` (`apiGet('/admin/sellers/.../document-url')`), `:1381+` (`firebase-push-notifications`) | still used | `[READ-ONLY]` |
| No `@supabase/supabase-js`, `createClient`, `SUPABASE_`, or `service_role` in active `src` | recursive search returned 0 matches | dead | `[VERIFIED-BY-RUNNING]` |
| Legacy admin `supabase/` schema and edge functions remain on disk | `E:\Personal doc\jt-bazar-dev\admin-dashboard-ecommers\supabase\schema.sql:13` (`supabase_vault`), `:7470` (hardcoded Supabase functions URL, redacted) | dead | `[READ-ONLY]` |

Interpretation: the admin UI still *speaks* legacy RPC names, but they are resolved locally to the central API; there is no live Supabase client in the active admin bundle — `[READ-ONLY]`.

### 2.5 Android app — still used / broken against the migration target

| Observation | Evidence | Status | Tag |
|---|---|---|---|
| Supabase URL and publishable key are injected by the secrets plugin; hardcoded fallbacks are present in source | `E:\Personal doc\jt-bazar-dev\jtbazar-ecommer-mobile-app\app\src\main\java\com\example\data\supabase\SupabaseConfig.kt:13-17` (host redacted), `:24-29` (key redacted) | still used | `[READ-ONLY]` |
| REST/Auth/Storage base URLs derived from that config | `SupabaseConfig.kt:40,43,46` | still used | `[READ-ONLY]` |
| PostgREST calls against legacy tables | `SupabaseApiService.kt:45,114,778-847,880-981,989-992,1069-1108,1384-1434` | still used | `[READ-ONLY]` |
| PostgREST/RPC calls from vendor flows | `VendorService.kt:184,197,225,251,417,495,504,536,742,805` | still used | `[READ-ONLY]` |
| RPC endpoint implementation with `apikey` header | `SupabaseClient.kt:178-188,701`; examples `SupabaseApiService.kt:214,217,530,1048,1061,1334,1458,1550` | still used | `[READ-ONLY]` |
| GoTrue auth (signup, verify, token, MFA, recovery) | `SupabaseAuthService.kt:498,601,692,842,865,929,1005,1253,1299,1350` | still used | `[READ-ONLY]` |
| Realtime WebSocket to legacy Supabase | `SupabaseRealtimeClient.kt:81-84,98-119,159` (channel names `promotions`, `homepage_heroes`, `product_campaigns`, `orders`, `notifications`, `driver_order_assignments`) | still used | `[READ-ONLY]` |
| Storage buckets used by the app | `SupabaseClient.kt:403-449` (public), `:525-595` (private: `vendor-documents`, `driver-documents`, `delivery-proofs`), `:601-635` (signed URLs), `:644-676` (delete); `SupabaseApiService.kt:1145,1235` (`complaint-evidence`); `VendorService.kt:202-215,452,468,898` | still used | `[READ-ONLY]` |
| Edge Functions invoked from the app | `SupabaseAuthService.kt:211` (`commerce-email`), `:788` (`auth-login-challenge`), `:1124` (`verify-current-password`) | still used | `[READ-ONLY]` |
| Edge Function code reads `SUPABASE_SERVICE_ROLE_KEY` / publishable-key env names | `supabase\functions\auth-login-challenge\index.ts:13,18-19,26`; `supabase\functions\verify-current-password\index.ts:13,18-19,26` (values redacted) | still used | `[READ-ONLY]` |
| No central API base URL in Android main source | recursive search for `10.0.2.2`, `localhost:4000`, `api/v1`, `JTBazarBackend`, `API_BASE_URL`, `jtbazar-central` = 0 matches | broken | `[VERIFIED-BY-RUNNING]` |
| Legacy Android tests still import Supabase packages | `app\src\test\java\com\example\SupabaseConnectivityTest.kt:33-48`; `VendorPromotionsAndOrangeUiTest.kt:356-357,668-674` | still used | `[READ-ONLY]` |
| Migration status documented as not started | `E:\Personal doc\jtbazar-central-backend\docs\ADMIN_MIGRATION_REPORT.md:154` | broken | `[READ-ONLY]` |

### 2.6 Duplicates / backups — dead

| Observation | Evidence | Status | Tag |
|---|---|---|---|
| Older customer copies still depend on `@supabase/supabase-js` | `E:\Personal doc\front-ecommerce\package.json:16`; `E:\Personal doc\Backup\front-ecommerce\package.json:16`; `E:\Personal doc\jt-bazar-dev\.worktrees\align-rpcs\front-ecommerce\package.json:16` | dead | `[READ-ONLY]` |
| Backup admin/vendor copies still depend on Supabase JS | `E:\Personal doc\Backup\admin-dashboard-ecommers\ecommers-admin-dashboard\package.json:8`; `E:\Personal doc\Backup\jt-vendor-dashboard\package.json:18` | dead | `[READ-ONLY]` |
| Duplicate Android build copy has Supabase env names | `E:\Personal doc\jtbazar-mobile-build\jtbazar-ecommer-mobile-app-main - mered\.env:1-2` (values redacted) | dead | `[READ-ONLY]` |
| Unrelated personal portfolio uses a different Supabase project | `E:\Personal doc\Personal doc\hunain porfolio\personal-portfolio\src\lib\supabaseClient.ts:1-9` (host/key redacted) | dead | `[READ-ONLY]` |

---

## 3. Legacy SQL: detailed leftovers

| Category | Evidence | Status | Tag |
|---|---|---|---|
| `auth.uid()` / role-based RLS | `20261023074659_20261023073000_identity_and_authorization.sql:36-44`; `20261023074842_20261023073400_secure_functions.sql:196-202` (admin audit triggers) | dead | `[READ-ONLY]` |
| Public/anon policies and grants | `20261023074724_20261023073100_catalog_inventory_storage.sql:145-196`; `20261024132810_marketplace_heroes_promotions_complaints.sql:164` | dead | `[READ-ONLY]` |
| Storage bucket creation | `20261023074724_20261023073100_catalog_inventory_storage.sql:261`; `20261023075515_private_draft_image_storage.sql:3`; `20261024132810_marketplace_heroes_promotions_complaints.sql:164` | dead | `[READ-ONLY]` |
| Storage object policies (`bucket_id`) | `20261023074724_20261023073100_catalog_inventory_storage.sql:272,275`; `20261023074842_20261023073400_secure_functions.sql:196-202` | dead | `[READ-ONLY]` |
| Realtime publication | `20261128180000_vendor_dashboard_reliability_fixes.sql:154,157,161` | dead | `[READ-ONLY]` |
| Push / integration triggers and webhook | `20261110150000_wire_order_and_campaign_push_notifications.sql:10,48`; `20261112123000_driver_push_notification_events.sql:1,57-59` | dead | `[READ-ONLY]` |
| Email delivery log and cleanup queues | `20261027170000_commerce_email_notification_log.sql:2,12-14`; `20261128200000_prevent_shared_storage_cleanup.sql:152` | dead | `[READ-ONLY]` |
| Hardcoded legacy functions URL in admin schema dump | `E:\Personal doc\jt-bazar-dev\admin-dashboard-ecommers\supabase\schema.sql:7470` (URL redacted) | dead | `[READ-ONLY]` |
| Production-only Supabase environment | `E:\Personal doc\jt-bazar-dev\SUPABASE_DB_ONLY_PROMPT.md:18-21`; `E:\Personal doc\jt-bazar-dev\SUPABASE_PRODUCTION_APPLY_PROMPT.md:3,6,10,20-21` | dead | `[READ-ONLY]` |
| Service-role key reads in archived edge functions | `E:\Personal doc\jt-bazar-dev\front-ecommerce\supabase\functions\*\index.ts:39,44,75` (key name only, no value) | dead | `[READ-ONLY]` |

No live RPC, RLS policy, storage bucket, or realtime channel from these files is used by the central Node backend or the three active web apps — `[VERIFIED-BY-RUNNING]`.

---

## 4. Storage bucket inventory (legacy → Node)

| Bucket | Legacy evidence | Node equivalent | Status | Tag |
|---|---|---|---|---|
| `product-images` | `20261023074724_20261023073100_catalog_inventory_storage.sql:261,272,275` | `src\modules\storage\localStorage.ts:10` | dead (legacy) | `[READ-ONLY]` |
| `shop-images` | `20261024132810_marketplace_heroes_promotions_complaints.sql:164`; `20261023074842_20261023073400_secure_functions.sql:199` | `localStorage.ts:13`; `src\routes\vendor.routes.ts:1526-1537` | dead (legacy) | `[READ-ONLY]` |
| `product-drafts` | `20261023075515_private_draft_image_storage.sql:3` | `localStorage.ts:11` | dead (legacy) | `[READ-ONLY]` |
| `vendor-documents` | `supabase\functions\*\index.ts` (legacy upload flows) | `localStorage.ts:9`; `admin.routes.ts:1212-1222`; `vendor.routes.ts:1528,1537` | dead (legacy) | `[READ-ONLY]` |
| `complaint-evidence` | `20261024132810_marketplace_heroes_promotions_complaints.sql:164` | `localStorage.ts:15`; `src\routes\file.routes.ts:10-34` | dead (legacy) | `[READ-ONLY]` |
| `driver-documents`, `delivery-proofs` | `20261112123000_driver_push_notification_events.sql:1,57-59` | `localStorage.ts:16,17`; `admin.routes.ts:1906-1930` | dead (legacy) | `[READ-ONLY]` |
| `customer-avatars`, `product-videos`, `public-media` | legacy public read policies | `localStorage.ts:8,12,14` | dead (legacy) | `[READ-ONLY]` |

---

## 5. High-level legacy RPC / RLS → Node mapping

Authorization detail is intentionally out of scope here (covered by a separate audit workstream). This is a structural mapping only.

| Legacy family (examples from migration SQL) | Node replacement | Evidence | Tag |
|---|---|---|---|
| Identity + RLS (`auth.uid()`, `has_role`, `current_user_is_admin`, `current_user_is_vendor`); `20261023074659_20261023073000_identity_and_authorization.sql:36-44` | central auth/role/AAL middleware | `src\middleware\auth.ts:5,27,44,58`; `src\middleware\admin.ts:15-17`; `src\middleware\vendor.ts:13,29-43` | `[READ-ONLY]` |
| Catalog read RPCs (`get_public_inventory`, `get_public_availability`, `list_public_shops`) | REST catalog endpoints | `src\routes\catalog.routes.ts:58-179`; `src\routes\vendor.routes.ts:308` | `[READ-ONLY]` |
| Admin catalog/inventory RPCs (`admin_list_products_page`, `admin_adjust_inventory`, `admin_count_products_page`) | REST admin endpoints | `src\routes\admin.routes.ts:372-521`; `src\routes\vendor.routes.ts:368-520` | `[READ-ONLY]` |
| Order RPCs (`place_order`, `create_order`, `cancel_customer_order`, `get_delivery_fee_quote`) | REST order endpoints with Prisma transactions | `src\routes\orders.routes.ts:173,422,450,640,654` | `[READ-ONLY]` |
| Driver/delivery RPCs (`driver_*`, `admin_*driver*`, delivery OTP) | REST admin/order endpoints + `DriverEvent` model | `src\routes\admin.routes.ts:1325,1411,1567-1572`; `src\routes\orders.routes.ts:669,681`; `prisma\schema.prisma:1116-1131` | `[READ-ONLY]` |
| Case/refund/settlement RPCs (`admin_decide_marketplace_case`, `admin_record_case_refund`, `admin_create_vendor_settlement`) | REST admin case/refund/settlement endpoints | `src\routes\admin.routes.ts:205-521` (router block), `prisma\schema.prisma:1019-1055` | `[READ-ONLY]` |
| Audit RPCs/triggers (`audit_admin_change`, `products_admin_audit`) | `AuditLog` writes in route handlers | `prisma\schema.prisma:1447-1460`; `src\routes\admin.routes.ts:148,399`; `src\routes\vendor.routes.ts:1522` | `[READ-ONLY]` |
| Notification/push RPCs (`dispatch_notification_push`, `notify_*`) | `Notification`, `PushToken`, outbox pipeline | `prisma\schema.prisma:1393-1424,1426-1445`; `src\modules\notifications\outbox.ts:12-22` | `[READ-ONLY]` |
| Email event RPCs (`email_notification_events` log) | `NotificationOutbox` row state + worker | `20261027170000_commerce_email_notification_log.sql:2-14`; `src\modules\notifications\worker.ts:73-90` | `[READ-ONLY]` |
| Storage RPCs (`claim_storage_cleanup_batch`, `complete_storage_cleanup_item`, `storage_object_is_referenced`) | `StorageObject` / `StorageCleanupJob` models + local storage module | `prisma\schema.prisma:1462-1490`; `src\modules\storage\localStorage.ts:37-83` | `[READ-ONLY]` |
| Realtime publications | No direct Node equivalent found; web clients use REST | `20261128180000_vendor_dashboard_reliability_fixes.sql:154-161`; `src\routes\index.ts:16-25` | `[READ-ONLY]` |

---

## 6. Most important findings

1. Active backend and all three web apps contain no live Supabase client; all Supabase occurrences there are comments or compatibility RPC **names** routed locally — `[VERIFIED-BY-RUNNING]`.
2. The Android app is still fully Supabase-backed (REST, Auth, Storage, Realtime, Edge Functions) with a hardcoded fallback URL/key in source; it has zero central-API configuration — `[READ-ONLY]`.
3. Legacy SQL (155 migrations, 268 function definitions, 186 policies, 379 `auth.uid()` uses) is substantial and all of it is currently dead for runtime purposes — `[VERIFIED-BY-RUNNING]`.
4. Production-only Supabase prompts and a hardcoded legacy functions URL remain in the repository; no staging Supabase project was documented — `[READ-ONLY]`.
5. Duplicate and backup trees still carry `@supabase/supabase-js`; they are not active apps but can mislead future searches — `[READ-ONLY]`.
