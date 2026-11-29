# Supabase — DATABASE-ONLY pending work prompt

> Copy-paste this to ChatGPT. This prompt deliberately excludes all application code changes.

```text
You are connected to our Supabase project. Please do DATABASE / SUPABASE-SIDE work only.

STRICT SCOPE — MUST FOLLOW:
- Do NOT edit application source code in front-ecommerce, jt-vendor-dashboard, or admin-dashboard-ecommers.
- Do NOT wire clients to any new RPC. Do NOT change .env, .env.example, or secrets.
- Do NOT commit/push app code. Do NOT deploy apps.
- Do NOT delete storage objects, rows, tables, or columns. No truncate, no drop column, no destructive DDL.
- Do NOT backfill or modify existing production rows, except the single explicitly confirmed campaign repair below.
- Do NOT print or expose tokens, keys, passwords, or connection strings.
- Validate on staging first. Ask for explicit confirmation before applying anything to production.

CURRENT ENVIRONMENT NOTE (from your own latest audit):
- No separate staging Supabase project was found; only the production project is available and it has no dev branches.
- Therefore: DO NOT use production as staging.
- If a staging project ref is provided later, validate there first.
- If no staging can be created, ask me for explicit written confirmation before any production apply, and state the backup/rollback plan first.

ALREADY PREPARED (by you earlier, not applied yet):
- Repository: jtbazar/front-ecommerce
- Branch: reconcile-rpcs-inventory-safety
- File: supabase/migrations/20261128220000_reconcile_rpcs_inventory_safety.sql
- Reported contents: one BEGIN/COMMIT, 12 function definitions, grants, vendor page-size cap raised to 48, additive place_order wrapper.
- Reported status: file prepared, NOT applied/executed against staging or production.

PLEASE DO THESE DB-ONLY TASKS:

1) Verify the prepared migration against the live schema and the repo schema snapshot.
   - Confirm exact signatures, return types, and roles for every function it touches.
   - If CREATE OR REPLACE fails because of an existing different RETURNS TABLE signature, produce a corrected FORWARD-ONLY migration. Never drop/recreate dependent objects without asking.
   - Verify the distance-delivery trigger exists exactly once and that its function is not directly executable by anon/authenticated.

2) Apply the migration to STAGING first, then run these smoke tests:
   - Admin with AAL2: admin_adjust_inventory_batch with a valid batch; invalid third row must roll back the whole batch; zero-delta row must still get an audit movement.
   - Admin with AAL2: admin_create_inventory_with_note creates the row and stores the reason in inventory_movements.
   - Admin with AAL2: admin_unread_notification_count equals the exact unread row count.
   - Vendor with AAL2: vendor_set_product_visibility, vendor_set_product_inventory, vendor_mark_order_ready, vendor_request_product_deletion all work for an approved seller.
   - Vendor: vendor_order_items_page_v2 with p_limit = 24 and 48 returns the full requested page with no skipped/duplicated orders. Confirm the existing AAL2/admin/TOTP authorization block is unchanged.
   - Customer: get_auth_method_for_email and get_delivery_fee_quote return correct values.
   - Customer: place_order_with_result first call returns is_new_order = true; same idempotency key replay returns false and creates no second order/stock movement.
   - Customer: after applying the new grants, insert a real test order to confirm the apply_distance_delivery_fee trigger still runs for an authenticated buyer. If revoking anon/authenticated EXECUTE breaks trigger execution, fix the SECURITY DEFINER ownership/grant shape before proceeding.
   - Cases: duplicate same buyer + order_item + case_type is rejected; a different case_type is allowed; ownership/evidence checks still reject invalid submissions.

3) Confirm grants/security exactly:
   - anon: get_auth_method_for_email, get_delivery_fee_quote only.
   - authenticated/service_role: vendor RPCs, admin RPCs, admin_unread_notification_count, place_order_with_result.
   - apply_distance_delivery_fee: service_role only.
   - No PUBLIC grant on any function above.

4) Supabase Auth config (still NOT app code):
   - Add /admin-reset-password to the allowed redirect URLs for every admin host/environment: local, staging, production.
   - Report done/pending. Do not edit app files.

5) Targeted campaign repair — ONLY after verification, never by guessing:
   - Campaign: id = 8dcc4b39-21cc-4000-a1fc-815f4c9a7f3a
   - Seller: 38b5c269-3830-48ce-9ee6-c8278accbc18
   - Earlier report said current display_position = hero_banner
   - LIVE read-only audit later returned current display_position = shop_banner
   - Both values are invalid for a vendor shop banner; do not treat either as the original.
   - First look for reliable evidence of the ORIGINAL vendor-selected value in live audit/history tables, backups, WAL, notifications, or vendor submission records.
   - Acceptable verified values only: shop_top, shop_before_products, shop_after_products.
   - If the original value cannot be verified, STOP and tell me "not verifiable — awaiting confirmation". Do NOT set shop_top.
   - If verified, show a dry-run SELECT first, then run exactly this targeted update with the verified value:

     update public.promotions
     set display_position = '<VERIFIED_POSITION>', updated_at = now()
     where id = '8dcc4b39-21cc-4000-a1fc-815f4c9a7f3a'
       and seller_id = '38b5c269-3830-48ce-9ee6-c8278accbc18'
       and coalesce(is_platform_wide, false) = false
       and display_position in ('hero_banner', 'shop_banner');

   - Do not run any broad update such as "set display_position = shop_top" for all campaigns.

6) Do NOT do client integration. I will handle app code separately after you report the migration is applied and tested.

REQUIRED OUTPUT:
1. "What I verified" — exact schema objects/lines inspected and exact migration file/branch used.
2. Migration status: staging applied? production applied? If production not applied, say so clearly.
3. Smoke-test result table: test / result / notes.
4. Grants/security status.
5. Auth redirect allowlist status for /admin-reset-password.
6. Campaign original position: verified value, or "not verifiable — awaiting confirmation".
7. Explicit statement: no app source code changed, no secrets printed, no storage/data deleted, no unconfirmed production change.
```
