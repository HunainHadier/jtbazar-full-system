# JTBazar Owner Decisions (authoritative; answers to docs/audit/99-questions.md)

SCOPE
- Fix allowed in: central backend, customer web, vendor dashboard, admin dashboard, Android app (all under E:\Personal doc\jt-bazar-dev + backend).
- Out of scope: E:\Personal doc\front-ecommerce, \Backup, \jtbazar-mobile-build (duplicates).
- Cloudflare R2 and any paid service stay forbidden. Do not touch the old production Supabase.
- Tests/build/typecheck are allowed, ONLY against DB jtbazar_audit_test (assert host=127.0.0.1 and name ends with _audit_test).
- E2E order: backend + customer + vendor + admin web first, Android last.

ROLES / ADMIN
- One account = one primary role (customer|vendor|driver). Enforce in code. Driver created by admin only.
- Admin permission groups: super_admin, finance, catalog, seller_review, delivery, support, read_only.
- CNIC/vendor docs: super_admin + seller_review. Driver docs + delivery proof: super_admin + delivery. Audit logs: super_admin only.
- Reason/note REQUIRED for: refund, settlement, vendor lock/suspend, role change, vendor_kind change, cash reconcile adjustment, commission change.
- Drivers: new table driver_companies; each driver belongs to one company (JTBazar own team is a company). (recommended)
- No money split with partner companies inside the system now; just record company on each assignment for reports. (recommended)
- COD must be reconciled before vendor settlement. Driver may be marked delivered before reconcile; outstanding cash is shown.

VENDOR KIND / FOOD
- Add vendor_kind enum (ecommerce|home_food), required at application. Rename old vendor_type to business_structure (KYC only; remove "restaurant").
- Vendor cannot change kind. Request via support ticket category "change_vendor_type"; only admin changes it.
- Block change if vendor has active orders = any item not in delivered/cancelled/returned_closed, or any open case. Old-kind products set to ARCHIVED, never deleted.
- Implementation: keep Product table but add kind (ecommerce|food) on product AND category; enforce by vendor_kind. Cart holds ONE kind only (409 if mixed). Separate vendor dashboard modules, separate admin "Food Orders" module. (recommended)
- Food rules: vendor sets cutoff time + prep minutes; daily quantity resets 00:00 Asia/Karachi; sold-out shows "not available today". 
- Forbidden: modifiers, kitchen tickets, rider map, multi-restaurant cart, vendor own drivers.
- Food state flow: placed -> confirmed -> vendor_accepted -> preparing -> ready_for_pickup -> picked_up -> out_for_delivery -> delivered.

COMMISSION / MONEY
- Default 10%. Precedence: vendor override > category override > global default. Editable in admin Settings.
- If no rate resolves at order time: FAIL the order, never default to 0.
- JTBazar-owned products: one platform seller record with isPlatformOwned=true, commission 0.
- Commission is computed at order time and snapshotted on each order item (base price, percent, amount). Never store 0 on product rows to "disable" commission. Re-enabling = back to rule-based rate.
- Money: decimal library, round half-up to 2 decimals per line item. No JS float math. Schema CHECK constraints for non-negative.
- Payments: COD only. Reject any other payment method everywhere, including admin manual orders.
- All money movement via immutable double-entry ledger (payment/COD, commission, refund, settlement).
- Refund cannot exceed amount actually collected for that item.
- Settlement: weekly (Mon-Sun, Asia/Karachi), admin-verified. Item eligible after delivered + COD reconciled + return window (default 7 days) passed + no open case/refund/RTO + seller not locked.
- Settlement amount = base price - refunds charged to vendor. Delivery fee belongs to platform, not in vendor settlement.

DELIVERY
- Delivery always by JTBazar (own team or partner company). Admin confirms order, then assigns driver.
- Customer always pays delivery fee (admin settings). Platform bears actual driver cost.
- Fee = distance slab from JTBazar hub + additional_delivery_fee per extra vendor in the order. One fee per customer order/batch. (recommended)
- Food: same slab, plus max radius from hub; outside radius food checkout is blocked. (recommended)
- Quote locked for 15 minutes; expired quote = re-quote. Beyond last slab = delivery not available.
- Remove SHIPPED. Use out_for_delivery.
- Item status (single source of truth): placed, confirmed, vendor_accepted, ready_for_pickup, picked_up, at_hub, out_for_delivery, delivered, cancelled, delivery_failed, rto_in_transit, returned_to_hub, returned_closed. Order status derived. Every transition writes order_events (MySQL, in same transaction).
- RTO: driver marks delivery_failed (reason) or admin cancels after pickup -> rto_in_transit -> returned_to_hub -> admin inspects: restock or write-off -> returned_closed. COD unpaid = no refund. RTO delivery cost borne by platform unless admin records vendor fault (ledger adjustment with reason).

IDEMPOTENCY
- Key scope per customer, required for customer orders, expires after 24h. Same key + same payload = original order. Same key + different payload = HTTP 409. Not needed for admin manual orders.

AUTH / FILES
- Web: access token in memory, refresh token in Secure HttpOnly SameSite cookie + CSRF protection. (scheduled later, step 10)
- Refresh must NEVER raise AAL. Password change/recovery revokes all sessions. Suspension takes effect immediately.
- Recovery: TOTP-enrolled accounts need email OTP + TOTP or a one-time recovery code (generate 8 at enrollment). Non-enrolled: email OTP is enough. Admin accounts: manual reset by super_admin.
- Private buckets: vendor-documents, driver-documents, delivery-proofs, complaint-evidence, product-drafts. Public: product images, category/banner/shop images. 
- Private files stored outside static root, served only via signed URLs (10 min) and logged. Content sniffing (magic bytes) on every upload.

INFRA (see docs/ARCHITECTURE.md)
- order_events, ledger, business audit data live in MySQL (source of truth). Supabase "System Events" receives copies via MySQL outbox + worker with retry.
