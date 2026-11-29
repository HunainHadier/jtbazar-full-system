# Supabase — PRODUCTION apply prompt (user-approved)

> Copy-paste to ChatGPT. User has explicitly approved applying the prepared migration to the same/live Supabase project.

```text
The user has explicitly approved applying the prepared migration to PRODUCTION now. Use your connected Supabase connector only. Do NOT ask me to paste secrets, tokens, database passwords, or service_role keys, and do NOT print them.

Repository: jtbazar/front-ecommerce
Branch: reconcile-rpcs-inventory-safety
Migration: supabase/migrations/20261128220000_reconcile_rpcs_inventory_safety.sql

STRICT SAFETY:
- Use the already prepared migration file. Do not improvise new destructive SQL.
- Keep the single transaction. If any statement fails, roll back and report; never leave a partial state.
- Do NOT delete storage objects, rows, tables, or columns. No truncate, no drop column, no backfill.
- Do NOT change production customer data except the explicitly tested test-account fixtures you create yourself for smoke tests. Remove those test fixtures after verification if they are not needed, using only rows you created.
- Do NOT touch campaign 8dcc4b39-21cc-4000-a1fc-815f4c9a7f3a. Its live display_position is shop_banner and the original vendor-selected position is still unverifiable. No repair without separate confirmation.
- Do NOT try to edit Auth redirect settings through SQL. Report that manual step separately.

PRE-APPLY CHECKS (must pass before applying):
1. Record a production rollback/restore point and save the current definitions + grants of every object the migration touches:
   - functions: get_auth_method_for_email, get_delivery_fee_quote, apply_distance_delivery_fee, vendor_set_product_visibility, vendor_set_product_inventory, vendor_mark_order_ready, vendor_request_product_deletion, vendor_order_items_page_v2, place_order, place_order_with_result, admin_adjust_inventory_batch, admin_create_inventory_with_note, admin_unread_notification_count
   - trigger: orders_apply_distance_delivery_fee
   - index: marketplace_cases_buyer_item_type_uidx
2. Re-check marketplace_cases for duplicate (buyer_id, order_item_id, case_type) rows where order_item_id is not null. If any duplicates exist, STOP and report. Do not create the unique index over duplicates.
3. Confirm all 12 prepared function definitions/grants in the migration are compatible with current production. You already verified signatures; re-confirm quickly before apply.

APPLY:
- Apply 20261128220000_reconcile_rpcs_inventory_safety.sql to production from the stated branch.
- Report clearly: applied / failed / rolled back.

POST-APPLY VERIFICATION (must all be done):
1. Verify all functions exist with expected signatures and return types.
2. Verify grants exactly:
   - anon: EXECUTE only on get_auth_method_for_email and get_delivery_fee_quote.
   - authenticated + service_role: vendor RPCs, admin RPCs, admin_unread_notification_count, place_order_with_result.
   - apply_distance_delivery_fee: service_role only; PUBLIC, anon, authenticated denied.
3. Verify trigger orders_apply_distance_delivery_fee exists exactly once.
4. Verify index marketplace_cases_buyer_item_type_uidx exists.
5. CRITICAL delivery-fee trigger test:
   - Use a dedicated test buyer in production, authenticate as that buyer, and place ONE real test order through the authenticated order flow.
   - Confirm the delivery-fee trigger fires, writes the expected delivery_fee, and includes it in the order total.
   - Confirm there is NO permission error after restricting direct EXECUTE on apply_distance_delivery_fee.
   - If authenticated buyer ordering breaks, fix the SECURITY DEFINER ownership/grant shape safely and re-test before finishing.
6. Order idempotency:
   - Call place_order_with_result first time: is_new_order = true.
   - Replay with same idempotency key: is_new_order = false, no second order, no duplicate stock movement.
7. Admin AAL2 tests:
   - admin_adjust_inventory_batch valid batch: atomic update.
   - invalid third row: entire batch rolls back.
   - zero-delta row: explicit audit movement exists.
   - admin_create_inventory_with_note: new row + reason stored in inventory_movements.
   - admin_unread_notification_count: exact unread count matches.
8. Vendor AAL2 tests with an approved test seller:
   - vendor_set_product_visibility, vendor_set_product_inventory, vendor_mark_order_ready, vendor_request_product_deletion.
   - vendor_order_items_page_v2 with p_limit 24 and 48: full pages, no skipped/duplicated orders, AAL2/admin/TOTP checks intact.
9. Case tests:
   - same buyer + same order_item + same case_type rejected.
   - different case_type allowed.
   - ownership/evidence checks still reject invalid submissions.

FINAL OUTPUT REQUIRED:
1. What you verified before apply, with exact objects checked.
2. Migration status: applied / failed / rolled back.
3. Smoke-test table: test / result / notes.
4. Grants/security status after apply.
5. Delivery-fee trigger proof with an authenticated buyer, not service-role-only.
6. Campaign status: unchanged, still shop_banner, original position not verified.
7. Auth redirect allowlist: still manual/pending unless already configured outside SQL.
8. Explicit statement: no secrets printed, no storage deletion, no customer data deleted, no campaign update, no unapproved change.
```
