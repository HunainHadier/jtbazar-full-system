# Vendor Dashboard → Central Backend: Feature-to-API Mapping

Audit source: `E:\Personal doc\jt-bazar-dev\jt-vendor-dashboard` (Git worktree on `main`; only pre-existing local change is `src/pages/Promotions.tsx` — preserved).
Secondary worktree `.worktrees/align-rpcs/jt-vendor-dashboard` (`code/align-reconcile-rpcs`) was inspected only and left untouched.
Backend reference: `E:\Personal doc\jtbazar-central-backend` (48-table Prisma schema, existing `/api/v1` routers).
No production system, live Supabase, database migration or SQL execution was performed.

## 1. Audited features and current behavior

| # | Feature | Current Vendor implementation | Preserved constraint |
|---|---|---|---|
| 1 | Routes / access gate | `src/App.tsx` — `/vendor-login`, `/auth/callback`, protected `/`, `/orders`, `/products`, `/menu → /products`, `/promotions`, `/reviews`, `/inventory`, `/guide`, `/support`, `/settings`, fallback `*` | Same routes, same redirects and screens |
| 2 | Login (password + email OTP) | `VendorLogin.tsx`, `marketplaceApi.ts:35-56` | Same two-step UI, 60s resend, 6-digit inputs |
| 3 | Google sign-in / callback | `marketplaceApi.ts:58-116`, `VendorAuthCallback.tsx` | Same identity rules; no silent account creation |
| 4 | Session / seller status | `VendorAuthContext.tsx` | Suspension lookup failure must stay "unverified", not "not suspended" |
| 5 | MFA gate | `components/auth/VendorMfaGate.tsx` | TOTP holders must reach AAL2 before data loads |
| 6 | Overview | `pages/Overview.tsx` | Sales totals/ratings/margins/settlements remain hidden |
| 7 | Orders | `pages/Orders.tsx` | Page size ≤12; no customer contact/payment/delivery data in vendor view |
| 8 | Products / variants | `pages/Menu.tsx` | Commission preview verified before submit; max 8 images, 100 variants |
| 9 | Promotions | `pages/Promotions.tsx` | `pending_review` on create/edit; only `shop_top`, `shop_before_products`, `shop_after_products`; max 2 banners; preserved `shop_top` normalization |
| 10 | Reviews | `pages/Reviews.tsx` | Read-only, approved reviews only |
| 11 | Inventory | `pages/Inventory.tsx` | Quick stock, bulk 1–100 records with reason |
| 12 | Settings | `pages/Settings.tsx` | PK phone validation; shop status read-only; documents read-only links |
| 13 | Support | `pages/Support.tsx` | Cases + seller tickets, replies, evidence links |
| 14 | Notifications / alerts | `Topbar.tsx`, `VendorActivityAlerts.tsx` | Realtime-equivalent refresh on focus/return |
| 15 | Guide / help assistant | `pages/Guide.tsx`, `VendorHelpAssistant.tsx` | Static, no backend calls |
| 16 | Uploads | `marketplaceApi.ts` storage calls | Local filesystem only; buckets mapped to local dirs |
| 17 | CSV import/export | No active UI caller found | No new CSV feature invented |

Service helpers present but not wired to any page: `vendor_adjust_inventory`, `vendor_set_daily_availability`, `vendor_update_food_product_details`, `listVendorInventoryMovements`, `uploadVendorDocument`, `removeVendorDocument`, `uploadVendorCnicImage`. They are included in the API mapping so existing service parity is retained.

## 2. Feature → central backend mapping

Existing routes are reused wherever they already provide the behavior:

| Feature | Existing central route / model | Action |
|---|---|---|
| Password verify, email OTP, MFA challenge/verify, refresh, logout, `/auth/me` | `auth.routes.ts`, `auth/service.ts` | **Reused** |
| Auth-method lookup | `POST /auth/auth-method` | **Reused** (replaces `get_auth_method_for_email`) |
| Google identity | `auth/google` + `/auth/google/consume` bridge | **Reused** (no tokens in redirect URL) |
| Seller application/profile status | `GET /customer/seller-profile` | **Reused** for status display |
| Customer-account suspension notices | `/customer/account-status` and `Notification` records | **Reused** semantics in `/vendor/me` |
| Vendor notifications read | `/customer/notifications?audience=vendor`, `/customer/notifications/:id/read`, `/customer/notifications/read-all?audience=vendor` | **Reused** |
| Public catalog categories | `/catalog/metadata` | Available for categories; vendor list added for edit forms |
| Reviews (approved) | `Review` model, `/reviews` | Vendor-scoped read added |
| Signed files | `/customer/file-url`, `/files/signed` | Vendor-scoped file URL endpoint added |

New vendor router (`src/routes/vendor.routes.ts`, mounted at `/api/v1/vendor`; all protected by `requireAuth` + `requireVendor` unless noted):

| Endpoint | Feature | Central model(s) / behavior |
|---|---|---|
| `GET /me` | Session + seller + suspension status (`requireAuth` only) | `User`, `SellerProfile`, `MfaFactor`, `Notification` |
| `GET /overview` | Dashboard counts | `Product`, `Inventory`, `OrderItem`, `Case` |
| `GET /products` | Product list | `Product` (sellerId-scoped) |
| `POST /products` | Create product, server-derived commission | `Product`, `Inventory`, `AppSetting` |
| `PATCH /products/:id` | Edit product | `Product` |
| `POST /products/:id/visibility` | Show/hide | `Product.vendorHidden` |
| `POST /products/:id/finalize` | Finalize submission | `Product.publicationStatus`, `moderationStatus` |
| `POST /products/:id/deletion-request`, `GET /deletion-requests` | Removal request | `ProductDeletionRequest` |
| `GET /products/:id/variants`, `PUT /products/:id/variants` | Variant CRUD + stock | `ProductVariant`, `Inventory`, transaction |
| `GET /products/:id/images`, `POST /products/:id/images`, `DELETE /images/:id`, `PATCH /images/sort` | Product media | `ProductMedia`, local storage |
| `GET /categories` | Categories/subcategories | `Category` |
| `GET /commission-preview` | Server-derived commission | `AppSetting` / category default |
| `GET /inventory`, `POST /inventory/set`, `POST /inventory/bulk`, `POST /inventory/adjust`, `GET /inventory/movements` | Inventory | `Inventory`, `InventoryMovement`, transaction |
| `GET /orders`, `GET /orders/pickup-statuses`, `POST /orders/:id/ready` | Orders + pickup | `OrderItem`, `Order`, `VendorPickup` |
| `GET /cases`, `POST /cases/:id/reply`, `GET /case-evidence-url` | Returns/refunds/complaints | `Case`, signed evidence URL |
| `GET /promotions`, `POST /promotions`, `PATCH /promotions/:id`, `DELETE /promotions/:id` | Shop promotions | `Promotion`, local storage cleanup |
| `GET /reviews` | Shop + product reviews | `Review` |
| `GET /support/tickets`, `POST /support/tickets`, `GET /support/tickets/:id/messages`, `POST /support/tickets/:id/messages` | Seller support | `SupportTicket`, `SupportMessage`, outbox email |
| `PATCH /shop` | Shop settings/documents | `SellerProfile` |
| `POST /uploads`, `DELETE /uploads`, `GET /file-url` | Images/documents/evidence | Local filesystem, signed URLs |

## 3. Authorization model

- One identity: central `User`; no vendor registration endpoint.
- `requireVendor` rejects: missing auth, non-active user, missing/rejected/pending/suspended seller profile, `vendorLocked`, and AAL1 when an enabled TOTP factor exists.
- Every product, order, case, promotion, ticket, file path and inventory row is filtered by the authenticated user's `SellerProfile.id` (or user id for files). Cross-vendor IDs return `404 NOT_FOUND` or `403 FORBIDDEN`.
- Commission, prices, totals and permissions are derived on the server; client-supplied commission values are ignored.
- Sensitive actions append `AuditLog` rows where the existing schema supports an actor.

## 4. Schema changes

**None.** All 48 existing tables cover the audited Vendor features. No Prisma migration is proposed or applied in this phase.

## 5. Intentionally not implemented

- AI chatbot / Jaffar AI (explicitly prohibited).
- Vendor earnings/settlements UI (not present in the dashboard; overview keeps totals hidden).
- CSV import/export UI (no current caller found; no new feature invented).
- Admin approval workflows (future Admin Dashboard phase).
