# Supabase / SQL prompt for ChatGPT

> Purpose: fix only the SQL-side gaps found during the audit. Do **not** run destructive commands, do not delete storage/data, do not change production data, do not print secrets, and do not guess schema. Inspect `admin-dashboard-ecommers/supabase/schema.sql` plus `front-ecommerce/supabase/migrations` first. Produce a single new forward migration with `CREATE OR REPLACE` / `IF NOT EXISTS` style where possible and explicit `GRANT EXECUTE`. No `rm`, no `truncate`, no `delete`, no `drop column`.

## Context

Three apps share one Supabase project:

- Website: `front-ecommerce` (has canonical `supabase/migrations`)
- Vendor Center: `jt-vendor-dashboard` (has no local `supabase/` dir)
- Admin: `admin-dashboard-ecommers/ecommers-admin-dashboard` (full schema snapshot at `admin-dashboard-ecommers/supabase/schema.sql`)

The snapshot has several functions that are missing from the website's canonical migration set. Production likely has them, but the repo cannot prove it. Reconcile this safely.

## Tasks

1. **Canonical migration reconciliation**
   - Copy the definitions + ACLs of these functions from `admin-dashboard-ecommers/supabase/schema.sql` into a new migration under `front-ecommerce/supabase/migrations`:
     - `public.get_auth_method_for_email(p_email text)` (schema.sql ~10339)
     - `public.get_delivery_fee_quote(p_delivery_lat numeric, p_delivery_lng numeric)` (~10525) and `public.apply_distance_delivery_fee()` trigger (~10463, trigger at ~10749)
     - `public.vendor_set_product_visibility(p_product_id uuid, p_hidden boolean)` (~5599)
     - `public.vendor_set_product_inventory(...)` (~7677)
     - `public.vendor_mark_order_ready(...)` (~8600)
     - `public.vendor_request_product_deletion(...)` (~8399)
   - Verify exact signatures against current caller usage in `jt-vendor-dashboard/src/services/marketplaceApi.ts` and `front-ecommerce/src/services/auth/authService.ts`.
   - Add least-privilege `REVOKE`/`GRANT EXECUTE` blocks matching the snapshot. Do not change function behavior.

2. **Vendor orders pagination**
   - `vendor_list_orders` in `front-ecommerce/supabase/migrations/20261116160740_vendor_order_confirmation_for_pickup.sql:46` hard-caps `page_size` to 15 while the UI was allowing 24/48.
   - Produce a safe patch to raise the cap to 48 (or add a new `p_limit` variant) while keeping the existing AAL2/admin/TOTP authorization check unchanged. Keep offsets deterministic.

3. **Atomic multi-variant stock update**
   - Add `public.admin_adjust_inventory_batch(p_changes jsonb, p_note text)` that accepts `[{inventory_id, quantity}]`, validates all rows first, then updates all in one transaction.
   - Must enforce admin role + AAL2 exactly like existing `admin_adjust_inventory`, and must record `inventory_movements` with the supplied note for every row.
   - Return affected row count and IDs. No partial commits.

4. **New inventory row reason**
   - `adminService.ts:746-752` inserts a new inventory row directly and drops the admin-entered reason.
   - Ensure the inventory trigger reads `paperloom.inventory_note` and add a small helper RPC (e.g. `admin_create_inventory_with_note`) if needed so the reason is persisted with `movement_type='initial'` or `'restock'`. Do not backfill old rows.

5. **Case/return duplicate protection**
   - `marketplace_cases` has no uniqueness on `(buyer_id, order_item_id, case_type)` and the client can double-submit.
   - Add a safe unique index or `p_idempotency_key` flow to prevent duplicate cases without breaking legitimate different case types. Keep ownership checks and evidence requirements intact.

6. **Unread admin notification count**
   - Admin badge is capped by a `.limit(25)` query. Add `public.admin_unread_notification_count()` returning bigint with admin-only EXECUTE, so the UI can show an accurate count without extra list queries.

7. **Order-placed email idempotency**
   - `place_order` already has an idempotency key, but the website emails on every RPC result.
   - Extend the return payload with a boolean such as `created` / `is_new_order` so the client sends `order_placed` email only for genuinely new orders. Keep the existing return shape backward compatible (add a field, do not remove/rename).

8. **Combined-delivery verification**
   - Verify (do not guess) that the combined-delivery RPC enforces: same customer, same delivery address, vendor collection confirmed, product readiness, and exactly one rider per batch. If a control is missing, produce a targeted patch only; do not weaken existing checks.

9. **Deployment env**
   - Production must set `VITE_VENDOR_DASHBOARD_URL` to the approved-seller Vendor Center URL. No tokens in that URL. This is not SQL.

## Required output format

1. A short "what I verified" section listing the exact schema.sql/migration lines inspected.
2. One new migration file content only (no edits to historical migrations).
3. A rollback-safe note: what is additive, what needs a smoke test, and which RPCs to call with a test admin/vendor account.
4. Explicitly state that no storage deletion, data deletion, or production data change is included.
