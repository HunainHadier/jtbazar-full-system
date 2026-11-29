# Admin Dashboard → Central Backend API Mapping

**Status:** implemented mapping; final status is recorded in `ADMIN_MIGRATION_REPORT.md`.  
**Base URL:** `/api/v1` (file routes remain `/files`).  
**Current state:** the Admin Dashboard now has a mounted, server-authorized `/api/v1/admin` surface. Existing customer/vendor/public endpoints are reused only where they do not leak cross-user or cross-seller data. The table below is the authoritative route inventory; every listed write path is behind `requireAdmin`, Zod validation and an `AuditLog` record where a sensitive mutation occurs. The implemented router contains 136 route handlers (`src/routes/admin.routes.ts`); `src/docs/openapi.ts` is the generated contract reference.

---

## 1. Reused existing endpoints (no new admin write path required)

| Admin use | Existing endpoint | Reuse constraint |
|---|---|---|
| Admin login password step | `POST /auth/password/verify`, `POST /auth/login/password` | Existing user only; OTP still required |
| Email OTP | `POST /auth/otp/send`, `POST /auth/otp/verify-email` | `shouldCreateUser:false` equivalent; no silent registration |
| Password recovery/update | `POST /auth/recovery/request`, `POST /auth/password/update` | Recovery token flow only |
| MFA status/setup/challenge/verify | `GET /auth/mfa/status`, `POST /auth/mfa/setup`, `POST /auth/mfa/challenge`, `POST /auth/mfa/verify` | AAL2 required before protected admin API access |
| Session refresh/logout/current user | `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me` | Rotating refresh tokens; no tokens in URL |
| Role signal | `GET /account/admin-status` | Low-risk boolean; admin API still re-checks role |
| Public catalog reads | `GET /catalog/metadata`, `/catalog/products`, `/catalog/shops/:sellerId/categories`, `/catalog/heroes`, `/catalog/promotions`, `/catalog/campaigns`, `/catalog/store-settings` | Public filters already applied; safe as reference data |
| Public/vendor reviews | `GET /reviews`, `GET /vendor/reviews` | Approved-only / seller-scoped; admin moderation still needs new endpoint |
| Self notifications (admin shell fallback) | `GET /customer/notifications?audience=admin`, `POST /customer/notifications/:id/read`, `POST /customer/notifications/read-all` | Scoped to acting user only |

---

## 2. New admin endpoints by section

All endpoints below are mounted under `/api/v1/admin`, use Zod validation, `requireAdmin`, and write an `AuditLog` record for sensitive mutations.

### 2.1 Dashboard / finance / reports

| Endpoint | Purpose | Prisma models |
|---|---|---|
| `GET /admin/overview` | Counts, revenue, pending approvals, open cases/tickets, low stock | `Order`, `OrderItem`, `Product`, `User`, `SellerProfile`, `Case`, `SupportTicket`, `Inventory`, `RefundRecord`, `SettlementItem` |
| `GET /admin/finance-summary` | Bounded finance cards (collected sales, gross/net profit, refunds, payables) | `Order`, `OrderItem`, `RefundRecord`, `SettlementItem` |
| `GET /admin/reports/export?entity=&from=&to=` | Bounded rows for client-side CSV | same as above plus `AuditLog` |

### 2.2 Products / catalogue

| Endpoint | Purpose | Prisma models |
|---|---|---|
| `GET /admin/products` | Searchable paged list with moderation/status/seller filters | `Product`, `ProductMedia`, `Inventory`, `SellerProfile`, `Category` |
| `GET /admin/products/:id` | Full editor payload | `Product`, `ProductVariant`, `ProductMedia`, `Inventory`, `SellerProfile`, `Category` |
| `POST /admin/products` | Create platform product | `Product` |
| `PATCH /admin/products/:id` | Edit product fields | `Product` |
| `PATCH /admin/products/:id/status` | draft/published/archived | `Product` |
| `PATCH /admin/products/:id/moderation` | pending/approved/hidden/rejected with reason | `Product` |
| `DELETE /admin/products/:id` | Permanent delete with relational cleanup | `Product` + dependent tables |
| `PUT /admin/products/:id/variants` | Save variants | `ProductVariant` |
| `DELETE /admin/products/variants/:id` | Delete variant | `ProductVariant` |
| `POST /admin/products/:id/images` | Upload image (base64) | `ProductMedia`, `StorageObject` |
| `DELETE /admin/products/images/:id` | Delete admin product image | `ProductMedia`, `StorageObject` |
| `PATCH /admin/products/images/sort` | Reorder images | `ProductMedia` |
| `POST /admin/products/:id/inventory` | Set/adjust stock with movement | `Inventory`, `InventoryMovement` |
| `PATCH /admin/products/:id/track-inventory` | Toggle tracking | `Product` |
| `PATCH /admin/products/hot-deal` | Bulk discount apply/remove | `Product` |
| `GET /admin/product-deletion-requests` | Deletion queue | `ProductDeletionRequest` |
| `PATCH /admin/product-deletion-requests/:id/review` | Approve/reject deletion | `ProductDeletionRequest`, `Product` |
| `GET /admin/categories` | Full/paged category list incl. subcategories | `Category` |
| `POST /admin/categories` | Create category/subcategory | `Category` |
| `PATCH /admin/categories/:id` | Edit category | `Category` |

### 2.3 Merchandising / ads / campaigns / reviews

| Endpoint | Purpose | Prisma models |
|---|---|---|
| `GET /admin/heroes` | Paged hero list | `HomepageHero` |
| `POST /admin/heroes` | Create hero | `HomepageHero` |
| `PATCH /admin/heroes/:id` | Edit hero | `HomepageHero` |
| `DELETE /admin/heroes/:id` | Delete hero | `HomepageHero` |
| `GET /admin/promotions?tab=platform\|vendor` | Paged promotion/banner list | `Promotion`, `SellerProfile` |
| `POST /admin/promotions` | Create platform campaign/banner | `Promotion` |
| `PATCH /admin/promotions/:id` | Edit platform campaign | `Promotion` |
| `POST /admin/promotions/:id/review` | Approve/reject vendor promotion with reason | `Promotion` |
| `DELETE /admin/promotions/:id` | Delete campaign | `Promotion` |
| `GET /admin/product-videos` | List product videos | `ProductMedia(kind=VIDEO)` |
| `POST /admin/product-videos` | Upload/attach video | `ProductMedia`, `StorageObject` |
| `DELETE /admin/product-videos/:id` | Delete video | `ProductMedia`, `StorageObject` |
| `GET /admin/campaigns` | List product campaigns/items | `ProductCampaign`, `ProductCampaignItem` |
| `POST /admin/campaigns` | Create campaign + items | `ProductCampaign`, `ProductCampaignItem` |
| `PATCH /admin/campaigns/:id` | Edit campaign + items | `ProductCampaign`, `ProductCampaignItem` |
| `PATCH /admin/campaigns/:id/status` | Status transition | `ProductCampaign` |
| `DELETE /admin/campaigns/:id` | Delete campaign | `ProductCampaign`, `ProductCampaignItem` |

Campaign product targets are replaced atomically inside `POST /admin/campaigns` and `PATCH /admin/campaigns/:id` through `product_ids`; no separate items endpoint was introduced.
| `GET /admin/reviews` | All reviews with moderation filters | `Review` |
| `PATCH /admin/reviews/:id/status` | Approve/reject/hide | `Review` |

### 2.4 Vendor marketplace

| Endpoint | Purpose | Prisma models |
|---|---|---|
| `GET /admin/sellers` | Seller directory/applications paged | `SellerProfile`, `User` |
| `GET /admin/sellers/:id` | Seller detail + document metadata | `SellerProfile`, `User` |
| `PATCH /admin/sellers/:id/review` | approve/reject/suspend with reason | `SellerProfile`, `User` |
| `PATCH /admin/sellers/:id/lock` | lock/unlock shop | `SellerProfile` |
| `PATCH /admin/sellers/:id/commission` | enable/disable commission | `SellerProfile` |
| `PATCH /admin/sellers/:id/publishing` | trusted publishing permission | `SellerProfile` |
| `GET /admin/sellers/:id/document-url?path=` | Short-lived signed private document URL + audit | `SellerProfile`, `StorageObject` |
| `GET /admin/vendor-pickups` | Cross-seller pickup queue | `VendorPickup`, `Order`, `SellerProfile` |
| `POST /admin/vendor-pickups/:id/collected` | Mark collected (not customer delivery) | `VendorPickup` |

### 2.5 Orders / fulfilment / manual orders

| Endpoint | Purpose | Prisma models |
|---|---|---|
| `GET /admin/orders` | Paged/search/filter order list | `Order`, `OrderItem` |
| `GET /admin/orders/workflow-counts` | Tab counts | `Order`, `OrderItem`, `VendorPickup` |
| `GET /admin/orders/vendors` | Vendor filter options | `SellerProfile` |
| `GET /admin/orders/:id` | Full admin order detail | `Order`, `OrderItem`, `AdminOrderNote`, `VendorPickup` |
| `POST /admin/orders/:id/confirm` | Confirm pending order | `Order` |
| `POST /admin/orders/:id/reject` | Reject pending order | `Order` |
| `POST /admin/orders/:id/cod-collection` | Record COD collection/reconciliation | `PaymentTransaction`, `OrderItem` |
| `POST /admin/orders/:id/notes` | Add admin note | `AdminOrderNote` |
| `GET /admin/orders/:id/batches` | Delivery batch history | `DeliveryBatch`, `DeliveryBatchOrder`, `DriverAssignment` |
| `POST /admin/orders/batches/find-customers` | Find customer delivery orders | `Order` |
| `POST /admin/orders/batches/followup` | Create follow-up batch | `DeliveryBatch`, `DeliveryBatchOrder` |
| `POST /admin/orders/batches/combined` | Combine orders into one batch | `DeliveryBatch`, `DeliveryBatchOrder` |
| `POST /admin/orders/batches/:id/assign-driver` | Assign driver to batch | `DriverAssignment` |
| `POST /admin/orders/items/:id/cancel` | Cancel item with reason | `OrderItem` |
| `PATCH /admin/orders/items/:id/stock` | Mark stock unavailable/arranged | `OrderItem` |
| `GET /admin/orders/pickups/overdue` | Overdue vendor pickups | `VendorPickup` |
| `GET /admin/orders/drivers` | Approved driver options | `User`, `DriverApplication` |
| `GET /admin/orders/drivers/cash` | Driver cash reconciliation | `DriverAssignment` |
| `POST /admin/orders/drivers/cash/reconcile` | Reconcile driver cash | `DriverAssignment`, `DriverEvent` |
| `GET /admin/manual-orders` | Paged manual orders | `Order(source=MANUAL_ADMIN)` |
| `GET /admin/manual-orders/:id` | Manual order detail | `Order`, `OrderItem` |
| `POST /admin/manual-orders` | Create manual order | `Order`, `OrderItem`, `PaymentTransaction` |
| `PATCH /admin/manual-orders/:id` | Update manual order + items | `Order`, `OrderItem` |
| `DELETE /admin/manual-orders/:id` | Delete manual order | `Order`, `OrderItem` |
| `GET /admin/manual-orders/:id/fulfillment` | Fulfilment state | `Order`, `OrderItem`, `DriverAssignment`, `VendorPickup` |
| `PATCH /admin/manual-orders/items/:id/fulfillment` | Approve/reject/collect/ready/unpicked | `OrderItem` |
| `GET /admin/manual-orders/drivers` | Drivers eligible for manual orders | `DriverApplication`, `User` |
| `POST /admin/manual-orders/:id/assign-driver` | Assign driver | `DriverAssignment` |
| `POST /admin/manual-orders/:id/otp/generate` | Generate delivery OTP; code returned once and never logged | `DeliveryOtpSecret` |
| `GET /admin/manual-orders/:id/otp` | Read OTP availability only; regenerating reveals the code | `DeliveryOtpSecret` |
| `GET /admin/manual-orders/:id/proof-url` | Signed delivery proof URL | `StorageObject` |

### 2.6 Inventory / drivers / customers

| Endpoint | Purpose | Prisma models |
|---|---|---|
| `GET /admin/inventory` | Cross-product stock list | `Inventory`, `Product`, `ProductVariant` |
| `POST /admin/inventory/adjust` | Single adjust with reason | `Inventory`, `InventoryMovement` |
| `POST /admin/inventory/bulk` | Bounded batch adjust in transaction | `Inventory`, `InventoryMovement` |
| `GET /admin/drivers/customers` | Driver-access customers | `CustomerDriverAccess`, `User` |
| `PATCH /admin/drivers/customers/:id/access` | Enable/disable driver access | `CustomerDriverAccess` |
| `GET /admin/drivers/applications` | Driver applications | `DriverApplication` |
| `PATCH /admin/drivers/applications/:id/review` | approve/reject/suspend | `DriverApplication` |
| `PATCH /admin/drivers/applications/:id/company` | Company name update | `DriverApplication` |
| `GET /admin/drivers/assignments` | Assignment tracking | `DriverAssignment`, `DriverEvent` |
| `GET /admin/drivers/cash` | Cash reconciliation | `DriverAssignment` |
| `POST /admin/drivers/cash/reconcile` | Reconcile cash | `DriverAssignment`, `DriverEvent` |
| `GET /admin/drivers/:id/document-url` | Signed driver document URL | `StorageObject` |
| `GET /admin/drivers/:id/proof-url` | Signed delivery proof URL | `StorageObject` |
| `GET /admin/customers` | Customer list + lifetime value | `User`, `Order` |
| `GET /admin/customers/:id` | Customer profile | `User`, `Address`, `Order` |
| `PATCH /admin/customers/:id/suspension` | Suspend/restore with `assertNotProtected` | `User`, `AuditLog` |
| `GET /admin/account-suspensions` | Suspension history | `AuditLog` |

### 2.7 Communication / support / cases

| Endpoint | Purpose | Prisma models |
|---|---|---|
| `GET /admin/notifications` | Acting admin inbox | `Notification` |
| `PATCH /admin/notifications/:id/read` | Mark one read | `Notification` |
| `POST /admin/notifications/read-all` | Mark all read | `Notification` |
| `GET /admin/push/recipients` | Customer/product recipient options | `User`, `Product` |
| `POST /admin/push/test` | Test push via outbox | `PushToken`, `NotificationOutbox` |
| `POST /admin/notifications` | Manual in-app notification | `Notification`, `NotificationOutbox` |
| `POST /admin/notifications/broadcast` | Product broadcast to selected customers | `Notification`, `NotificationOutbox` |
| `GET /admin/cases` | Marketplace case queue | `Case`, `OrderItem`, `RefundRecord` |
| `PATCH /admin/cases/:id/decision` | approve/reject with decision metadata | `Case` |
| `GET /admin/cases/:id/evidence-url` | Signed complaint-evidence URL + audit | `Case`, `StorageObject` |
| `GET /admin/support/tickets` | Unified seller/customer inbox | `SupportTicket` |
| `GET /admin/support/tickets/:id/messages` | Conversation | `SupportMessage` |
| `POST /admin/support/tickets/:id/messages` | Admin reply, enqueue outbox | `SupportMessage`, `NotificationOutbox` |
| `PATCH /admin/support/tickets/:id` | Update subject/response | `SupportTicket` |
| `PATCH /admin/support/tickets/:id/status` | open/in_progress/resolved | `SupportTicket` |

### 2.8 Finance / settings / files / audit

| Endpoint | Purpose | Prisma models |
|---|---|---|
| `GET /admin/refunds` | Paged refund records | `RefundRecord` |
| `POST /admin/refunds` | Record case refund | `RefundRecord`, `Case` |
| `PATCH /admin/refunds/:id/status` | completed/failed/cancelled | `RefundRecord` |
| `PATCH /admin/refunds/:id/method` | Change method | `RefundRecord` |
| `GET /admin/settlements/balances` | Seller payable balances | `SettlementItem`, `SellerProfile` |
| `GET /admin/settlements/candidates` | Eligible order items | `SettlementItem`, `OrderItem` |
| `GET /admin/settlements/batches` | Paged payout batches | `SettlementBatch` |
| `GET /admin/settlements/items` | Paged payout items | `SettlementItem` |
| `POST /admin/settlements` | Record payout transactionally | `SettlementBatch`, `SettlementItem` |
| `GET /admin/store-settings` | All admin-editable settings | `AppSetting` |
| `PATCH /admin/store-settings` | General settings | `AppSetting` |
| `GET /admin/store-settings/delivery` | Delivery pricing | `AppSetting` |
| `PATCH /admin/store-settings/delivery` | Delivery pricing update | `AppSetting` |
| `GET /admin/store-settings/commission` | Commission defaults/overrides | `AppSetting`, `Category` |
| `PATCH /admin/store-settings/commission` | Commission update | `AppSetting`, `Category` |
| `GET /admin/store-settings/food-area` | Food delivery area | `AppSetting` |
| `PATCH /admin/store-settings/food-area` | Food delivery area update | `AppSetting` |
| `GET /admin/audit-log` | Filtered paged audit log | `AuditLog` |
| `POST /admin/uploads` | Base64 upload to allow-listed bucket | `StorageObject` |
| `DELETE /admin/uploads` | Remove upload | `StorageObject` |
| `GET /admin/file-url` | Short-lived signed URL | `StorageObject` |

---

## 3. Mapping notes / deliberate non-mapping

- Legacy `manual_orders` / `manual_order_items` are mapped to `Order(source=MANUAL_ADMIN)` + `OrderItem`. No duplicate tables are introduced.
- Legacy `product_videos` is mapped to `ProductMedia(kind=VIDEO)` using local storage. No new schema is introduced.
- Legacy `admin_audit_logs` maps to the existing `AuditLog` model. All admin-sensitive actions write here.
- Legacy `store_settings`, delivery pricing, commission and food-area settings map to allow-listed `AppSetting` keys.
- Legacy `vendor_settlement_*` maps to `SettlementBatch` / `SettlementItem`; `admin_refund_records` maps to `RefundRecord`.
- No billing/payment/invoice analytics endpoints are added because the UI does not implement them.
- No Cloudflare R2 and no Supabase Storage are used.
- Frontend realtime channels are compatibility no-ops; affected Admin screens refresh on user action or polling. No client-side state mutation is trusted as a server transition.
- Product Videos retain only list/add/delete behavior. The legacy help text that claimed approve/reject/hide was corrected to match the implemented UI rather than inventing a workflow.

