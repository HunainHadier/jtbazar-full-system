# Admin Dashboard Complete Feature Inventory (pre-migration audit)

**Audit date:** 2026-11-29  
**Source of truth:** actual local development code, not any previous GitHub feature list.  
**Primary app:** `E:\Personal doc\jt-bazar-dev\admin-dashboard-ecommers\ecommers-admin-dashboard`  
**Outer repo evidence:** `E:\Personal doc\jt-bazar-dev\admin-dashboard-ecommers\supabase\` (read-only SQL/config/function manifest)  
**Central backend:** `E:\Personal doc\jtbazar-central-backend`  
**Method:** static read-only inspection only. No code was changed, no SQL/migration/database command was run, no deploy/commit/push occurred.

---

## 0. Application shell and routes

Router: `src/app/router.tsx:10-16`; providers: `src/app/providers.tsx:1-7`; root: `src/app/App.tsx:1-7`.

| Route | Component | Current source | Notes |
|---|---|---|---|
| `/login` | `AdminLogin` (`src/pages/auth/AdminLogin.tsx:1-58`) | Supabase Auth password + OTP trigger | Password -> email OTP -> MFA progression |
| `/admin-forgot-password`, `/admin-reset-password` | `AdminPasswordReset.tsx:1-179` | Supabase Auth recovery | Redirect URL `origin/admin-reset-password` |
| `/admin-email-otp` | `AdminEmailOtp.tsx:1-96` | Supabase `verifyOtp`, resend | Garbled loading text observed at `:16` |
| `/admin-mfa` | `AdminMfa.tsx:1-101` | Supabase MFA enroll/challenge/verify | TOTP/AAL2 gate |
| `/admin/*` | `AdminPage` (`src/pages/AdminPages.tsx:171-190`) | `Guard` + `AdminShell` + `AdminContent` + `AdminModuleHelp` | Global admin/progress gate only |
| `*` | redirect `/admin` | router | — |

**Shell functionality** (`AdminPages.tsx:193-377`): sidebar nav with collapse/expand and mobile overlay, per-section unread badges, topbar notification bell/popover, mark-one/mark-all-read, notification sound toggle, desktop Notification permission request, storefront link, sign out, Roman-Urdu module help (`4175-4213`).

**Nav sections actually present** (`AdminPages.tsx:18-41,379-406`): Dashboard, Products, Categories, Heroes, Promotions, Product Videos, Hot Deals, Vendor Products, Vendor Pickups, Orders, Manual Orders, Sellers, Customers, Inventory, Drivers, Push Notifications, Cases, Tickets, Reviews, Settings, Audit. All known audit targets exist; none absent. Additional found: auth pages, shell notification center, module help, report export, finance tabs, manual-order fulfillment.

---

## 1. Dashboard / Overview — `/admin`

- **Existing functionality:** summary cards (revenue, orders, products, customers, vendors, pending vendor approvals, pending vendor products, open cases/tickets, low stock) `AdminPages.tsx:433-444`; finance period filters `7d/30d/mtd/custom` `:445-453`; finance cards (collected sales, gross/net profit, JTBazar gross/net, margin, loss-making orders, pending refunds, vendor payable/paid, recent payout) `:454-466`; recent orders `:467-473`; CSV report export `:474-493,512-556`.
- **Current data source:** `getAdminSummary` -> RPC `admin_dashboard_summary` (`adminService.ts:6,107-116`); direct `orders`, `refund_records`, `vendor_settlement_items` selects for finance; direct table selects for export (bounded 1000/page, max 50k rows, truncation marked in CSV) `AdminPages.tsx:97-109`.
- **Current workflow:** read-only; export generates CSV client-side.
- **Required backend API:** admin-only `GET /admin/overview`, `GET /admin/finance-summary`, `GET /admin/reports/export`.
- **Prisma models:** `Order`, `OrderItem`, `Product`, `User`, `SellerProfile`, `Case`, `SupportTicket`, `Inventory`, `RefundRecord`, `SettlementItem`, `AuditLog`.
- **Authorization:** server-side admin role; financially sensitive aggregates must avoid unnecessary PII.
- **Gaps/bugs:** browser-direct financial table reads depend on RLS; export truncation is client-visible only; fallback finance math may be approximate.
- **Migration status:** planned to central REST; no admin endpoint exists yet.

---

## 2. Products — `/admin/products`

- **Existing functionality:** search/page size/add/refresh/paginated table `AdminPages.tsx:642-669`; row actions view/edit/hide-unhide/approve/publish-draft/archive/delete `:621-640,650-664`; confirmation modals with moderation reason and optional publish-on-unhide; details drawer with metadata/specs/dimensions/variants/images/stock `:835-844`; large editor with local draft autosave, image upload/remove, variants, inventory, food/daily fields, SEO, JSON specs/dimensions `:854-900+`.
- **Current data source:** `listAdminProductsPage`, `listAdminCategories`, `updateProductStatus`, `moderateProduct`, `deleteAdminProductPermanently`, `getAdminProductEditor`, `saveProduct`, upload/delete image/variant/inventory helpers (`adminService.ts:7`).
- **Workflow:** draft -> published -> archived; moderation pending/approved/hidden/rejected; approve may optionally publish hidden; permanent delete.
- **Required API:** `GET /admin/products`, `GET /admin/products/:id`, `POST /admin/products`, `PATCH /admin/products/:id`, `PATCH /admin/products/:id/status`, `PATCH /admin/products/:id/moderation`, `DELETE /admin/products/:id`, admin variant/image/inventory endpoints equivalent to existing vendor operations but admin-scoped.
- **Prisma models:** `Product`, `ProductMedia`, `ProductVariant`, `Inventory`, `InventoryMovement`, `ProductDeletionRequest`, `Category`.
- **Authorization:** admin-only; moderation/permanent delete should be owner-sensitive and audited.
- **Gaps/bugs:** delete confirmation lacks typed confirmation; local draft restore may surprise; direct storage/public URL assumptions.
- **Migration status:** planned; vendor endpoints are seller-scoped and cannot simply be reused for cross-seller admin.

---

## 3. Categories / subcategories — `/admin/categories`

- **Existing functionality:** search, pagination, create/edit inline form, parent select (subcategory), slug/name/description/sort, active/visible, coming soon, food-category flag, image upload/preview, edit action `AdminPages.tsx:1086-1133`.
- **Current source:** `listAdminCategoriesPage`, `listAdminCategories`, `saveCategory`, `uploadPublicMedia` (`adminService.ts`); `categories` table; storage `public-media`.
- **Workflow:** save create/update; no delete; cycle prevention only excludes self.
- **Required API:** `GET /admin/categories`, `POST /admin/categories`, `PATCH /admin/categories/:id`, admin category image upload.
- **Prisma models:** `Category` (self relation, slug unique, `isActive`, `sortOrder`, `isComingSoon`, `isFoodCategory`, SEO fields).
- **Authorization:** admin-only for writes; public reads remain in catalog.
- **Gaps/bugs:** no delete/archive; client-only image validation; no server cycle guard visible.
- **Migration status:** planned.

---

## 4. Hero slides — `/admin/heroes`

- **Existing functionality:** search, pagination, create/edit, delete confirm, file or HTTPS/path URL, title/subtitle/CTA/order/status draft/published/archived `AdminPages.tsx:3357-3573`.
- **Current source:** `listAdminHeroesPage`, `saveAdminHero`, `deleteAdminHero`, `uploadPublicMedia`; `homepage_heroes` table.
- **Required API:** `GET /admin/heroes`, `POST /admin/heroes`, `PATCH /admin/heroes/:id`, `DELETE /admin/heroes/:id`.
- **Prisma models:** `HomepageHero`, `HeroStatus` (image/mobile image/alt/CTA/order/start/end/createdBy).
- **Authorization:** admin-only writes; public catalog endpoint already serves active window.
- **Gaps/bugs:** no CTA destination validation beyond string rule; no preview.
- **Migration status:** planned.

---

## 5. Banners & Ads / Promotions — `/admin/promotions`

- **Existing functionality:** tabs Platform Promotions / Vendors `AdminPages.tsx:3143-3146`; platform form with title, coupon, discount %, position, campaign type banner/popup, target platform website/android/both, start/end, show-on-launch, priority, status, description, CTA, platform-wide, multi-image upload/remove `3148-3285`; vendor campaigns restricted placement/ownership, Approve/Reject with reason `3009-3110,3320-3352`; delete confirm `3112-3121`; legacy placement repair notice `3180`.
- **Current source:** `listAdminPromotionsPage`, `saveAdminPromotion`, `reviewAdminPromotion`, `deleteAdminPromotion`, `uploadPublicMedia`; `promotions` table/storage.
- **Workflow:** created -> draft/pending_review/hidden/archived; vendor request -> admin approve/reject with reason; schedule via start/end; platform-wide flag.
- **Required API:** `GET /admin/promotions`, `POST /admin/promotions`, `PATCH /admin/promotions/:id`, `POST /admin/promotions/:id/review`, `DELETE /admin/promotions/:id`, admin image upload.
- **Prisma models:** `Promotion`, enums `PromotionStatus`, `PromotionPosition`, `BannerCampaignType`, `TargetPlatform`; fields for scheduling, priority, target platform/category/product, images, CTA, coupon/discount, `reviewedBy`.
- **Authorization:** admin-only for platform-wide/review; vendor rows remain vendor-owned but admin may moderate.
- **Gaps/bugs:** platform status can be set to `pending_review` directly while note says review action records reviewer metadata; no explicit end>start client check; no real analytics/billing.
- **Migration status:** planned. Detailed review in `ADMIN_ADS_CAMPAIGNS_REVIEW.md`.

---

## 6. Product Videos — `/admin/product-videos`

- **Existing functionality:** list with product/creator/caption/date, refresh, pagination, add modal with product search/select, caption, video upload (mp4/webm/mov/m4v, 50 MB), delete confirm `src/pages/ProductVideos.tsx:1-126`.
- **Current source:** `listAdminProductVideos`, `listAdminProductsPage`, `uploadAdminProductVideo`, `deleteAdminProductVideo`; `product_videos` table + `product-videos` bucket.
- **Required API:** `GET /admin/product-videos`, `POST /admin/product-videos`, `DELETE /admin/product-videos/:id`.
- **Prisma models:** `ProductMedia` has `MediaKind.VIDEO`, `durationSeconds`, `fileSizeBytes`, `mimeType`; no separate `ProductVideo` model was found in the central schema.
- **Authorization:** admin-only; product relationship validation; local storage bucket must be added for video MIME or mapped to existing allowed bucket without schema change.
- **Gaps/bugs:** module guide claims approve/reject/hide/delete but UI only has add/delete/list (`AdminPages.tsx:4182`); product picker loads first 24 matches; no edit caption/status.
- **Migration status:** planned; must document whether legacy `product_videos` maps to `ProductMedia(kind=VIDEO)` without schema change.

---

## 7. Campaign Manager / Hot Deals — `/admin/hot-deals`

- **Existing functionality:** simple hot-deal discount apply/remove on eligible products `AdminPages.tsx:905-972`; advanced campaigns CRUD for `product_campaigns`/`product_campaign_items` with type flash_sale/seasonal/custom/bogo/bundle, title/description, discount/buy-get/bundle, start/end, product multi-select, status update, delete `914-1085`.
- **Current source:** `listAdminProducts`, `updateProductsHotDeal`; **direct Supabase** `product_campaigns`, `product_campaign_items` reads/writes `933-943,988-1043`.
- **Required API:** `PATCH /admin/products/hot-deal`, `GET /admin/campaigns`, `POST /admin/campaigns`, `PATCH /admin/campaigns/:id`, `DELETE /admin/campaigns/:id`, `PATCH /admin/campaigns/:id/status`, `PATCH /admin/campaigns/:id/items`.
- **Prisma models:** `ProductCampaign`, `ProductCampaignItem`, enums `CampaignType`, `CampaignStatus`.
- **Authorization:** admin-only; transactions for campaign + items.
- **Gaps/bugs:** direct table writes bypass service abstraction/RLS review; campaign create always sets `active` (no draft/scheduled UI); no overlapping-campaign validation visible.
- **Migration status:** planned.

---

## 8. Customer Reviews — `/admin/reviews`

- **Existing functionality:** load/refresh, filter all/product/seller, table with type/target/customer/rating/comment/order/status/date, hide/unhide mapped to rejected/approved `AdminPages.tsx:1134-1178`; optimistic update with rollback.
- **Current source:** `listAdminCustomerReviews`, `setAdminCustomerReviewStatus`.
- **Required API:** `GET /admin/reviews`, `PATCH /admin/reviews/:id/status`.
- **Prisma models:** `Review`, `ReviewTarget`, `ReviewStatus`.
- **Authorization:** admin-only moderation; no PII beyond needed customer display name.
- **Gaps/bugs:** no pagination/search; hide and reject share one status value.
- **Migration status:** planned.

---

## 9. Vendor Products — `/admin/vendor-products`, `/admin/vendor-products/:sellerId`

- **Existing functionality:** overview vendor search/pagination `AdminPages.tsx:671-767`; seller queue tabs Pending/Approved/Rejected/Deletion requests, search, pagination, select-all bulk approve, inspect/edit/approve/reject with reason, deletion request approve/reject `768-834`.
- **Current source:** `listAdminVendorDirectoryPage`, `listAdminProductsPage`, `listAdminProductDeletionRequests`, `moderateProduct`, `reviewAdminProductDeletion`, `getAdminProductEditor`.
- **Required API:** `GET /admin/vendors`, `GET /admin/vendors/:sellerId/products`, reuse admin product moderation/deletion-request review endpoints.
- **Prisma models:** `SellerProfile`, `Product`, `ProductDeletionRequest`.
- **Authorization:** admin-only; seller/product relationships validated server-side; audited.
- **Gaps/bugs:** bulk approve stops on first failure; no seller-level filters beyond search.
- **Migration status:** planned.

---

## 10. Sellers — `/admin/sellers`

- **Existing functionality:** search/status filter/pagination `2186-2214`; approve/reject/suspend with reason, vendor lock/unlock, commission enable/disable, trusted publishing toggle, details modal tabs overview/documents/location, signed document open `2216-2313,2668-2690`; in-flight refs prevent duplicate clicks; reason min 3 chars `2323-2325`.
- **Current source:** `listSellerApplicationsPage`, `reviewSellerApplication`, `setAdminVendorLock`, `setAdminVendorCommissionEnabled`, `setAdminVendorProductPublishingPermission`, `getVendorDocumentSignedUrl`.
- **Required API:** `GET /admin/sellers`, `GET /admin/sellers/:id`, `PATCH /admin/sellers/:id/review`, `PATCH /admin/sellers/:id/lock`, `PATCH /admin/sellers/:id/commission`, `PATCH /admin/sellers/:id/publishing`, `GET /admin/sellers/:id/document-url`.
- **Prisma models:** `SellerProfile`, `User`, `AuditLog`, `Product`, `Promotion`, `VendorPickup`, `Case`, `SettlementBatch`.
- **Authorization:** admin-only; owner/protected account rules; sensitive documents short-lived signed URLs and audit on view; suspension must call `assertNotProtected`.
- **Gaps/bugs:** document `window.open` popup blocker; client-only approval gating for publishing toggle.
- **Migration status:** planned.

---

## 11. Vendor Pickups — `/admin/vendor-pickups`

- **Existing functionality:** tabs ready/waiting/collected/all with counts, refresh, realtime + 20s polling, cards show vendor/customer/admin-only address/items/timeline, confirm collection `1929-2005`; collection does not complete customer delivery.
- **Current source:** `listAdminVendorPickups`, `markAdminVendorPickedUp`; direct Supabase channel on `vendor_order_pickups`.
- **Required API:** `GET /admin/vendor-pickups?status=`, `POST /admin/vendor-pickups/:id/collected`.
- **Prisma models:** `VendorPickup`, `Order`, `OrderItem`, `SellerProfile`.
- **Authorization:** admin-only; pickup state machine (only expected transitions); audit.
- **Gaps/bugs:** no pagination/search/filter text; loose address rendering.
- **Migration status:** planned.

---

## 12. Refunds & Settlements — `/admin/finance`

- **Existing functionality:** tabs Record Refund, Settlement Balances, Settlement Ledger, Vendor Item Ledger, Refund History `3670-3741`; create pending refund from case ID/amount/method/reference/note; payout selection and recording; refund history filters/pagination and status/method actions `3576-3667`.
- **Current source:** `listAdminVendorSettlementBalances/Candidates/BatchesPage/ItemsPage`, `listAdminRefundRecordsPage`, `recordAdminCaseRefund`, `updateAdminRefundStatus`, `setAdminRefundMethod`, `createAdminVendorSettlement`.
- **Required API:** `GET /admin/refunds`, `POST /admin/refunds`, `PATCH /admin/refunds/:id/status`, `PATCH /admin/refunds/:id/method`, `GET /admin/settlements/balances`, `GET /admin/settlements/candidates`, `GET /admin/settlements/batches`, `GET /admin/settlements/items`, `POST /admin/settlements`.
- **Prisma models:** `RefundRecord`, `SettlementBatch`, `SettlementItem`, `Case`, `OrderItem`, `SellerProfile`.
- **Authorization:** admin-only, financial actions audited; amount validation and case eligibility server-side.
- **Gaps/bugs:** case ID manually pasted; `window.prompt` for sensitive updates; no idempotency UI.
- **Migration status:** planned.

---

## 13. Orders — `/admin/orders`, `/admin/orders/:id`

- **Existing functionality:** workflow tabs/counts (all/pending/waiting_vendor/ready_for_delivery/shipped/partially_delivered), search/status/vendor/sort, pagination, realtime refresh, confirm/reject pending, COD collection, large workspace modal for cash reconciliation, item stock hold/cancel-after-7-days, follow-up batches, vendor pickup collection, combine orders into batch, assign rider `1245-1926`; detail page read-only with print slip, buyer/delivery/payment/totals, batch history, item grouping, map links `2036-2075`.
- **Current source:** `listAdminOrders`, `countAdminOrdersByWorkflow`, `listAdminOrderVendors`, `getAdminOrderDetail`, `listOrderDeliveryBatches`, `findCustomerDeliveryOrders`, `createFollowupDeliveryBatch`, `confirmOrdersWithDeliveryBatch`, `saveDeliveryCollection`, `addOrderNote`, `rejectAdminOrder`, `listAdminVendorPickups`, `markAdminVendorPickedUp`, `getAdminStoreSettings`; direct RPC/table/channel for overdue pickups, driver assignments, cash reconciliation, cancel item, stock hold, combined batch.
- **Required API:** `GET /admin/orders`, `GET /admin/orders/:id`, `GET /admin/orders/workflow-counts`, `POST /admin/orders/:id/confirm`, `POST /admin/orders/:id/reject`, `POST /admin/orders/:id/cod-collection`, `POST /admin/orders/:id/notes`, `GET /admin/orders/vendors`, `GET /admin/orders/:id/batches`, delivery batch/follow-up/batch-assign endpoints, vendor pickup collection, item stock/cancel endpoints.
- **Prisma models:** `Order`, `OrderItem`, `AdminOrderNote`, `DeliveryBatch`, `DeliveryBatchOrder`, `DriverAssignment`, `VendorPickup`, `PaymentTransaction`, `OrderCancellationRequest`.
- **Authorization:** admin-only; order/customer PII must be limited to what workflow needs; every status transition audited; guarded OTP rules untouched.
- **Gaps/bugs:** highly complex direct-RPC surface with race/staleness risk; encoding artifacts in some copy; third-party map iframes expose coordinates when loaded.
- **Migration status:** planned. This is the highest-risk workflow; no admin endpoint exists.

---

## 14. Manual Orders — `/admin/manual-orders`, `/admin/manual-orders/:id`

- **Existing functionality:** list/search/pagination, create/edit/delete, customer/source/address/note/reference, catalog/custom items, category filter/product search, quantity/unit price/seller/SKU, delivery fee/discount/payment/status/paid amount/external reference, totals preview `3747-3971`; detail print slip and embedded fulfillment `3974-4015`.
- **Current source:** direct `manual_orders`, `manual_order_items` selects; RPCs `admin_save_manual_order`, `admin_delete_manual_order`; adminService product/category reads.
- **Manual-order fulfillment subsection** (`src/components/manual-orders/ManualOrderFulfillment.tsx:1-330`): load fulfillment, set order status, approve/reject vendor items, mark collected/ready/unpicked, assign driver, generate/get delivery OTP, show signed delivery proof, driver cash reconciliation.
- **Required API:** `GET /admin/manual-orders`, `GET /admin/manual-orders/:id`, `POST /admin/manual-orders`, `PATCH /admin/manual-orders/:id`, `DELETE /admin/manual-orders/:id`, plus fulfillment endpoints mapped onto existing `Order`/`OrderItem`/`DriverAssignment`/`DeliveryBatch`/`VendorPickup` models.
- **Prisma models:** `Order.source` supports `MANUAL_ADMIN`; `Order`, `OrderItem`, `PaymentTransaction`, `AdminOrderNote`, `DriverAssignment`, `VendorPickup`, `StorageObject`.
- **Authorization:** admin-only; financial/inventory side effects transactional; OTP secret never returned to browser beyond guarded flow.
- **Gaps/bugs:** no separate central `ManualOrder` model existed in the 48-table schema; must map to `Order(source=MANUAL_ADMIN)` rather than create a duplicate table. Product lookup fallback can turn a missing catalog item into a custom item.
- **Migration status:** planned; may need a documented schema gap for legacy-only fields that cannot map.

---

## 15. Inventory — `/admin/inventory`

- **Existing functionality:** list grouped by product, add/update stock form (product/variant/quantity/reason), adjust all variants in modal with shared reason, reconciled RPC/batch vs sequential fallback with rollback attempt `2078-2182`.
- **Current source:** `listAdminInventory`, `listAdminProducts`, `getAdminProductEditor`, `adjustInventory`, `adjustInventoryBatch`, `saveAdminProductInventory`.
- **Required API:** `GET /admin/inventory`, `POST /admin/inventory/adjust`, `POST /admin/inventory/bulk`.
- **Prisma models:** `Inventory`, `InventoryMovement`, `Product`, `ProductVariant`.
- **Authorization:** admin-only; audit reason required; ownership/product relationship validated.
- **Gaps/bugs:** sequential fallback partial rollback risk; no server-visible pagination in UI.
- **Migration status:** planned.

---

## 16. Drivers — `/admin/drivers`

- **Existing functionality:** search/select customer driver access, enable/disable driver access; applications list/status/company notes, approve/reject/suspend, company-name update; assignment tracking and cash reconciliation; proof signed URL; realtime refresh `src/pages/DriverManagement.tsx:1-334`.
- **Current source:** direct RPCs `admin_list_driver_customers`, `admin_set_customer_driver_access`, `admin_list_driver_applications`, `admin_review_driver_application`, `admin_update_driver_company_name`, `admin_list_driver_assignments_v2`, `admin_list_driver_cash_reconciliation`, manual-order driver RPCs/storage proof.
- **Required API:** `GET /admin/drivers/customers`, `PATCH /admin/drivers/customers/:id/access`, `GET /admin/drivers/applications`, `PATCH /admin/drivers/applications/:id/review`, `PATCH /admin/drivers/applications/:id/company`, `GET /admin/drivers/assignments`, `GET /admin/drivers/cash-reconciliation`, `POST /admin/manual-orders/:id/assign-driver`.
- **Prisma models:** `DriverApplication`, `DriverAssignment`, `DriverEvent`, `DeliveryBatch`, `DeliveryBatchOrder`, `CustomerDriverAccess`, `DeliveryOtpSecret`.
- **Authorization:** admin-only; driver documents/evidence private and signed; cash reconciliation financial and audited.
- **Gaps/bugs:** heavy direct-RPC component; no granular permission UI; assumed RPC availability.
- **Migration status:** planned.

---

## 17. Customers — `/admin/customers`

- **Existing functionality:** avatar/name/email/phone/orders/LTV/joined/access status; profile modal tabs Profile/Order record/Account access; suspend/restore with reason; owner protection `AdminPages.tsx:2599-2666`.
- **Current source:** `listAdminCustomers`, `listAdminAccountSuspensions`, `setAdminAccountSuspension`.
- **Required API:** `GET /admin/customers`, `GET /admin/customers/:id`, `PATCH /admin/customers/:id/suspension`, `GET /admin/account-suspensions`.
- **Prisma models:** `User`, `Order`, `Address`, `Notification`, `AuditLog`.
- **Authorization:** admin-only; `assertNotProtected` must run server-side; no impersonation; PII minimized.
- **Gaps/bugs:** UI uses hardcoded protected owner ID; backend must be canonical. If suspension API unavailable UI only shows notice.
- **Migration status:** planned.

---

## 18. Push Notifications — `/admin/push-notifications`

- **Existing functionality:** load customers/products; select customer; send test push; compose manual in-app notification; product broadcast to all/selected with product image/link/message; result counters `4020-4172`.
- **Current source:** `listAdminPushRecipients`, `listAdminProducts`, `sendAdminPushTest`, `sendAdminManualNotification`, `sendAdminProductBroadcast`.
- **Required API:** `GET /admin/push/recipients`, `POST /admin/push/test`, `POST /admin/notifications`, `POST /admin/notifications/broadcast`.
- **Prisma models:** `Notification`, `PushToken`, `NotificationOutbox`, `User`, `Product`.
- **Authorization:** admin-only; no secrets in client; outbox used for email/push; audit broadcast.
- **Gaps/bugs:** manual message explicitly saves to inbox, not device push; product counter uses `body.length` instead of `productMessage.length` (`4166`); no payload preview.
- **Migration status:** planned.

---

## 19. Cases — `/admin/cases`

- **Existing functionality:** status filter, list, details, approve/reject with `window.prompt`, detail shows customer/order/product/reason/seller response/admin decision/evidence link `2422-2470`.
- **Current source:** `listMarketplaceCases`, `decideMarketplaceCase`.
- **Required API:** `GET /admin/cases`, `PATCH /admin/cases/:id/decision`, `GET /admin/cases/:id/evidence-url`.
- **Prisma models:** `Case`, `RefundRecord`, `OrderItem`, `User`, `SellerProfile`.
- **Authorization:** admin-only; evidence signed URL audited; decision recorded with `decidedBy`/`decidedAt`.
- **Gaps/bugs:** `window.prompt` decision capture; no pagination/search.
- **Migration status:** planned.

---

## 20. Support Tickets — `/admin/tickets`

- **Existing functionality:** unified seller/customer inbox, refresh, conversation modal, chat thread, reply composer, status open/in_progress/resolved, 10s polling while open `2472-2597`.
- **Current source:** `listAdminSupportTickets`, `listAdminSellerSupportMessages`, `sendAdminSellerSupportMessage`, `listAdminCustomerSupportMessages`, `sendAdminCustomerSupportMessage`, `updateAdminSupportTicket`, `setAdminSupportTicketStatus`.
- **Required API:** `GET /admin/support/tickets`, `GET /admin/support/tickets/:id/messages`, `POST /admin/support/tickets/:id/messages`, `PATCH /admin/support/tickets/:id`, `PATCH /admin/support/tickets/:id/status`.
- **Prisma models:** `SupportTicket`, `SupportMessage`, `NotificationOutbox`.
- **Authorization:** admin-only; ticket kind determines requester mapping; outbox email only via central service.
- **Gaps/bugs:** replying disabled when status resolved; polling per open ticket.
- **Migration status:** planned.

---

## 21. Store Settings — `/admin/settings`

- **Existing functionality:** tabs General, Delivery rates, Commission, Food delivery area `2830-2945`; store name/support contacts, delivery/additional fee, free-delivery and COD toggles, return window, marketplace hours with overnight offset `2946`; origin map picker/address/JSON slab editor `2903-2954`; default commission and per-category overrides `2921-2954`; food area map/current location/radius `2845-2869,2954`.
- **Current source:** `getAdminStoreSettings`, `updateAdminStoreSettings`, `getAdminDeliveryPricingSettings`, `updateAdminDeliveryPricingSettings`, `getAdminCommissionSettings`, `updateAdminCommissionSettings`, `listAdminCategories`, `getAdminFoodDeliverySettings`, `updateAdminFoodDeliverySettings`; Leaflet/OSM via CDN.
- **Required API:** `GET /admin/store-settings`, `PATCH /admin/store-settings`, `GET /admin/store-settings/delivery`, `PATCH /admin/store-settings/delivery`, `GET /admin/store-settings/commission`, `PATCH /admin/store-settings/commission`, `GET /admin/store-settings/food-area`, `PATCH /admin/store-settings/food-area`.
- **Prisma models:** `AppSetting` (key + JSON value, `updatedBy`), `Category`.
- **Authorization:** admin-only writes; all changes audited; public `catalog/store-settings` allowlist unchanged.
- **Gaps/bugs:** raw JSON slab editor; external CDN dependency; commission copy says applies only to new/edited listings.
- **Migration status:** planned.

---

## 22. Audit Log — `/admin/audit`

- **Existing functionality:** filters search/actor/action/entity/date, clear, paginated table, auto-refresh `2957-2989`.
- **Current source:** `listAdminAuditLogsPage`.
- **Required API:** `GET /admin/audit-log` with bounded filters/pagination.
- **Prisma models:** `AuditLog`, `AuditAction`.
- **Authorization:** admin-only; immutable read model; redaction of sensitive details.
- **Gaps/bugs:** exact filters labeled but service behavior unknown; no export/drilldown.
- **Migration status:** planned.

---

## 23. Cross-cutting findings

- **Frontend authorization is global only.** `Guard` checks Supabase config, session, admin flag and password/OTP/AAL2 progression (`AdminPages.tsx:171-185`, `AuthContext.tsx:70-154`). No per-section/per-action permission model exists in UI. Server must enforce all permissions.
- **Mixed data access.** Many screens use `adminService`, but critical flows still call Supabase directly from components (`AdminPages.tsx:933-1043,1298-1350,1365,1383-1393,1407,1544,1670,1684,1742,1759`; `DriverManagement.tsx:96-220`; `ManualOrderFulfillment.tsx:39-154`). These must be centralized.
- **Realtime/polling.** Notifications, orders, pickups, drivers use Supabase channels and/or polling. These become visibility-aware REST polling with the same refresh intent.
- **Observed UI bugs to preserve or fix only if genuine:** encoding artifacts in `AdminEmailOtp.tsx:16`, some AdminPages strings; push-notification counter bug `AdminPages.tsx:4166`; Product Videos help copy mismatch. Fixes are scoped to obvious text/counter errors, not redesign.
- **Central backend gap at audit time.** No `/admin` router, no `requireAdmin`, no admin audit-log/settings/finance/driver/notification endpoints existed. This gap was closed in the implementation phase; see below.

---

## 24. Implementation status addendum (2026-11-29)

The section-level rows above remain the original pre-migration audit record. After implementation:

- All 22 Admin sections and the auth shell are backed by the mounted `/api/v1/admin` router or by reused central auth/catalog endpoints.
- `requireAdmin` enforces authenticated session, `ADMIN` role, active account status and `aal2` before any admin route handler runs.
- `manual_orders` / `manual_order_items` map to `Order(source=MANUAL)` + `OrderItem`; `product_videos` maps to `ProductMedia(kind=VIDEO)`. No new Prisma model or migration was introduced.
- Direct browser table/RPC/storage/realtime calls were replaced with REST reads/writes, short-lived signed file URLs and visibility-aware refresh semantics.
- The legacy product-video help copy mismatch was corrected to describe the actual list/add/delete workflow; no approve/reject/hide workflow was invented. The product-broadcast character counter was corrected from `body.length` to `productMessage.length`, and the MFA error toast was simplified without changing the guarded server string.
- Guarded strings listed in `ADMIN_SECURITY_REVIEW.md` remain present in the implemented paths.

## 25. Migration status legend

- **Planned (historical):** feature audited before the central endpoint was implemented.
- **Implemented:** feature is served by a mounted `/api/v1/admin` endpoint or a reused central endpoint in this phase.
- **Reusable read:** public/customer/vendor endpoints consumed with no new admin write path (limited to catalog/public safe reads).
- **No schema gap:** legacy manual-order and product-video surfaces map to existing 48-table models; no speculative table was added.
