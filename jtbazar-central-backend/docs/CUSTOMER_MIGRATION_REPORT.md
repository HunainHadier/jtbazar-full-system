# Customer Frontend → Central Backend Migration Report

**Tarikh:** 2026-11-29  
**Phase:** Customer Frontend migration complete (Vendor Dashboard se pehle STOP)  
**Scope:** sirf `E:\Personal doc\jt-bazar-dev\front-ecommerce` aur `E:\Personal doc\jtbazar-central-backend`  
**Local DB:** `127.0.0.1:3307`, database `jtbazar_dev`, user `jtbazar_app`  
**External/production:** koi live Supabase, live website, production DB, deploy, Cloudflare R2 ya dosri repo par change nahi hua.

---

## 1. Kya kiya gaya (Roman Urdu summary)

Customer Frontend ka poora runtime Supabase se hata kar local centralized Node.js/TypeScript/Express/MySQL backend par shift kar diya gaya hai. UI, design, routes, UX, business rules aur auth behavior ko preserve kiya gaya hai; sirf services, contexts aur build scripts ke andar implementation badli hai.

- Ek hi backend ab customer, future vendor, admin aur mobile ke liye foundation hai (modular monolith).
- 48-table Prisma schema local MySQL par apply ho chuka hai aur `No difference detected.` hai.
- Catalog, auth/MFA/Google, cart, checkout/COD, addresses, orders, reviews, cases, wishlist, notifications, support, seller application, uploads aur local file serving ke APIs ban gaye hain.
- Frontend ke tamam runtime services ab `/api/v1/*` ko call karte hain. `@supabase/supabase-js`, `src/lib/supabase.ts`, `VITE_SUPABASE_*` env vars aur browser code se Supabase calls hat gaye.
- Google callback ko secure kiya gaya: access/refresh tokens ab URL query/hash mein nahi jate; backend short-lived HttpOnly cookie set karta hai aur frontend `/auth/google/consume` se tokens exchange karta hai.
- Build scripts (`generate-sitemap.mjs`, `prerender-search-metadata.mjs`) ab sirf `VITE_API_BASE_URL` se backend catalog padhte hain; live Supabase/live site calls disabled hain.
- Backend contract tests: **11 files, 59 tests, sab pass**.
- Backend typecheck/build/audit/Prisma validation/migrate status/diff sab clean.
- Frontend typecheck/build pass. Local backend ke against sitemap/SEO scripts bhi successfully chal gaye.

---

## 2. Verification results

### Backend

| Command | Result |
|---|---|
| `npm run typecheck` | PASS |
| `npm run build` | PASS |
| `npm test` | **11 test files, 59/59 tests passed** |
| `npm audit --audit-level=moderate` | **0 vulnerabilities** |
| `npx prisma validate` | Schema valid |
| `npx prisma migrate status` | `Database schema is up to date!` |
| `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` | `No difference detected.` |

### Frontend

| Command | Result |
|---|---|
| `npm run typecheck` | PASS |
| `npm run build` | PASS (sirf existing chunk-size warning; 840 kB JS bundle) |
| `npm audit --audit-level=moderate` | **2 moderate advisories** — existing `react-router-dom` v6 chain; major v7 upgrade ish ne kiya (neeche limitations dekhein) |
| `node scripts/generate-sitemap.mjs` with local `VITE_API_BASE_URL` | PASS — backend se metadata/products padhe, 13 core URLs generate hue |
| `node scripts/prerender-search-metadata.mjs` with local `VITE_API_BASE_URL` | PASS — DB khali hone ki wajah se 0 dynamic product/category/shop pages, core routes generate hue |

### Local runtime smoke test

Backend `npm start` par `http://localhost:4000` chala kar:

- `GET /api/v1/health` → `status: ok`, DB `up`
- `GET /api/v1/catalog/metadata` → `{ "categories": [], "shops": [] }` (DB abhi business data se khali hai)
- `GET /api/v1/catalog/products?page=0&pageSize=3` → empty bounded page
- `GET /api/v1/customer/cart` bina token → `401 UNAUTHENTICATED`

Backend test ke baad process band kar diya gaya.

---

## 3. Schema aur DB state

### Migration

- Migration: `20261129000000_init`
- Domain tables: **48**
- `_prisma_migrations`: **1**
- Total base tables: **49**
- Foreign keys: **105**
- Declared indexes present: **81**
- Actual non-primary indexes: **143**
- Missing/extra tables: **0**

### DB change se pehle schema corrections (already applied, report ke liye record)

DB par migration apply karne se pehle ye corrections ki gayin:

1. `Category.description` → nullable `TEXT`
2. `Product.description` → nullable `TEXT`
3. `PushToken.token` → `VarChar(512)` (index length safety)

Koi speculative table, duplicate domain table ya production schema change nahi hua. Duplicates ko unify kiya gaya:

- Ek hi `Case` table (return/refund/complaint)
- Ek hi order status machine
-Ek hi fulfillment set with `source = WEBSITE / ANDROID / MANUAL`
- Delivery pricing ke liye naya table nahi; `AppSetting` keys use hote hain.

### Security-first design

- RLS clone nahi; explicit server-side authorization.
- OTP hashed, plaintext kabhi response mein nahi.
- Protected IDs config-driven hain (`PROTECTED_USER_IDS`).
- Transactional outbox for notifications/email/push.
- No service-role key in business logic.
- Access token mein `amr` hai; backward compatibility ke liye optional.

---

## 4. Backend APIs jo Customer Frontend ab use karta hai

Base: `/api/v1`

### System / docs
- `GET /health`, `GET /health/ready`
- `GET /openapi.json`, Swagger UI

### Auth / session / MFA / Google
- `POST /auth/register`
- `POST /auth/password/verify`
- `POST /auth/auth-method`
- `POST /auth/otp/send`
- `POST /auth/otp/verify-email`
- `POST /auth/recovery/request`
- `POST /auth/password/update`
- `POST /auth/mfa/challenge`
- `POST /auth/mfa/status` (`GET`)
- `POST /auth/mfa/setup`, `POST /auth/mfa/enable`
- `POST /auth/login/password`
- `POST /auth/otp/verify`
- `POST /auth/mfa/verify`
- `POST /auth/google`
- `GET /auth/google/start`, `GET /auth/google/callback`
- `POST /auth/google/consume` — HttpOnly bridge cookie se session tokens
- `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`

### Account
- `GET /account/profile`, `POST /account/profile`
- `GET /account/admin-status`

### Catalog (public)
- `GET /catalog/metadata`
- `GET /catalog/products`
- `GET /catalog/products/by-ids`
- `GET /catalog/products/slug/:slug`
- `GET /catalog/shops`
- `GET /catalog/shops/:sellerId/categories`
- `GET /catalog/heroes`
- `GET /catalog/promotions`
- `GET /catalog/campaigns`
- `GET /catalog/store-settings`
- `POST /catalog/newsletter`

### Customer (authenticated)
- Addresses: `GET/POST /customer/addresses`, `PUT/DELETE /customer/addresses/:id`, `POST /customer/addresses/:id/default`
- Wishlist: `GET/POST/DELETE /customer/wishlist`
- Notifications: `GET /customer/notifications`, `POST /customer/notifications/:id/read`, `POST /customer/notifications/read-all`
- Support: `GET/POST /customer/support/tickets`, `GET/POST /customer/support/tickets/:id/messages`
- Cart: `GET/POST/DELETE /customer/cart`
- Uploads: `POST/DELETE /customer/uploads`
- Push: `POST/DELETE /customer/push-token`, `POST /customer/push-test`
- Account: `GET /customer/account-status`
- Seller application: `GET/POST/PUT /customer/seller-profile`, `POST /customer/seller-profile/resubmit`
- Files: `GET /customer/evidence-url`, `GET /customer/file-url`, `POST /customer/email-event`
- Public signed files: `GET /files/evidence`, `GET /files/signed`

### Orders / post-sale
- `GET /orders/delivery-quote`
- `GET/POST /orders` (website COD checkout)
- `GET /orders/by-number/:orderNumber`
- `GET /orders/items`, `GET /orders/:id/items`
- `POST /orders/delivery-otp-eligible`
- `POST /orders/:id/cancel`
- `POST /orders/:id/delivery-otp/request`
- `GET /orders/cases/mine`, `POST /orders/cases`
- `GET/POST /orders/reviews`
- `GET /orders/reviews/reviewable`, `GET /orders/reviews/ownership`
- `GET /reviews` (public approved reviews)

---

## 5. Frontend feature → Prisma table / DTO mapping

| Frontend feature | Backend API | Prisma tables / DTO |
|---|---|---|
| Login, register, OTP, recovery, MFA, Google | `/auth/*` | `User`, `UserRole`, `RefreshToken`, `MfaFactor`, `AuthChallenge` |
| Profile display/update, admin status | `/account/*` | `User`, `UserRole` |
| Categories, shops, products, filters, search | `/catalog/*` | `Category`, `SellerProfile`, `Product`, `ProductMedia`, `ProductVariant`, `Inventory` |
| Homepage heroes, promotions, campaigns | `/catalog/heroes`, `/catalog/promotions`, `/catalog/campaigns` | `HomepageHero`, `Promotion`, `ProductCampaign`, `ProductCampaignItem` |
| Store settings, newsletter | `/catalog/store-settings`, `/catalog/newsletter` | `AppSetting`, `NewsletterSubscriber` |
| Guest cart → signed-in cart merge | `/customer/cart` | `CartItem` |
| Checkout, delivery quote, COD, stock lock | `/orders/delivery-quote`, `POST /orders` | `Order`, `OrderItem`, `PaymentTransaction`, `Inventory`, `InventoryMovement`, `AppSetting` |
| Address book | `/customer/addresses*` | `Address` |
| Wishlist | `/customer/wishlist` | `WishlistItem` |
| Notifications / web push | `/customer/notifications*`, `/customer/push-token`, `/customer/push-test` | `Notification`, `PushToken`, `NotificationOutbox` |
| Support tickets/messages | `/customer/support/tickets*` | `SupportTicket`, `SupportMessage`, `NotificationOutbox` |
| Seller application/resubmit | `/customer/seller-profile*` | `SellerProfile`, `AuditLog` |
| Reviews (own + public) | `/orders/reviews*`, `/reviews` | `Review`, `OrderItem`, `User` |
| Returns/refunds/complaints + evidence | `/orders/cases*`, `/customer/evidence-url`, `/files/evidence` | `Case`, `RefundRecord`, `StorageObject` |
| Avatar/product/complaint image uploads | `/customer/uploads`, `/files/signed` | local filesystem + `StorageObject` |
| Delivery OTP visibility | `/orders/delivery-otp-eligible`, `/orders/:id/delivery-otp/request` | `DeliveryOtpSecret`, `DriverAssignment`, `NotificationOutbox` |
| Sitemap/SEO prerender | `/catalog/products`, `/catalog/metadata` | same public DTOs as storefront |

---

## 6. Preserved behavior / guards

Ye safeguards verify kiye gaye hain:

- Checkout endpoint sirf website ke liye: invalid platform par `"This checkout endpoint is reserved for the website."`
- Return/case: `"Returns must reference a delivered order item and include required evidence."`
- Delivery OTP: `"There is no active picked-up delivery for this order. OTP becomes available after the assigned driver picks up the parcel."`
- Vendor pickup: `"Vendor product must be collected by JTBazar before it can be scheduled for customer delivery."`
- MFA: `"JTBazar authenticator verification is required."`
- Protected owner: `"The JTBazar owner account is permanently protected and cannot be suspended."`
- COD default `true`; client price/payment method trusted nahi.
- 50 lines / 99 quantity limits.
- City/area/street edit → pin/quote clear.
- `delivery_instructions`, `location_label` save hote hain.
- Website checkout `p_platform='website'` equivalent (`platform: 'website'`, `source: 'WEBSITE'`).
- Promo placements: `shop_top`, `shop_before_products`, `shop_after_products`; `shop_banner → shop_top`.
- Catalog Realtime ki jagah visibility-aware polling (5 minute) jo tab hi chaltti hai jab page visible ho.
- OTP/code/token plaintext response mein nahi.

---

## 7. Tests jo add kiye gaye

`tests/` mein 11 files hain:

1. `schema.test.ts` — 48 tables, FK/index counts
2. `health.test.ts`
3. `auth-utils.test.ts` — TOTP, OTP auth URI, JWT claims
4. `auth.middleware.test.ts` — bearer, role, AAL/MFA guards
5. `auth.routes.test.ts` — register, password verify, OTP no-plaintext, recovery, MFA, auth-method, Google bridge cookie
6. `catalog.routes.test.ts` — public metadata, bounded filters, by-ids/slug, shop categories, newsletter validation
7. `customer.routes.test.ts` — auth scope, address/wishlist/cart ownership, upload path scope, support outbox, seller email match, push-test guard
8. `orders.routes.test.ts` — website guard, line/qty limits, server-derived COD fee, delivery slabs, order scoping, OTP pickup guard, evidence/delivered guards, review eligibility
9. `files.routes.test.ts` — signed URL issuer/bucket/path tamper rejection, no-store headers
10. `public.routes.test.ts` — public approved reviews, profile auth, admin status
11. `protectedIds.test.ts` — protected owner account guard

Total: **59 passing tests**.

---

## 8. Modified / new files

### Backend (naya centralized project)
- `prisma/schema.prisma`, `prisma.config.ts`, `prisma/migrations/20261129000000_init/*`
- `src/app.ts`, `src/server.ts`, `src/config/*`, `src/middleware/*`, `src/modules/*`, `src/routes/*`, `src/docs/openapi.ts`, `src/utils/*`
- `src/routes/customer.routes.ts`, `orders.routes.ts`, `catalog.routes.ts`, `auth.routes.ts`, `google.routes.ts`, `account.routes.ts`, `file.routes.ts`, `reviews.routes.ts`
- `src/modules/storage/localStorage.ts`
- `tests/*.test.ts`
- `docs/AUDIT.md`, `docs/CUSTOMER_MIGRATION_REPORT.md`
- `.env` local (secrets kabhi print nahi kiye), `.env.example`

### Frontend (38 tracked files + new helper files)
- New: `src/lib/apiClient.ts`, `src/lib/authSession.ts`, `src/lib/upload.ts`, `scripts/backendCatalog.mjs`
- Renamed: `src/services/products/supabaseCatalogService.ts` → `src/services/products/catalogService.ts`
- Deleted: `src/lib/supabase.ts`
- Contexts: `AuthContext.tsx`, `CartContext.tsx`, `CatalogContext.tsx`
- Auth UI/flow: `src/components/auth/MfaGate.tsx`, `src/pages/AuthPages.tsx`
- Services: `auth`, `address`, `commerceEmail`, `notification`, `profile`, `support`, `wishlist`, `vendor`, `promotions`, `productCampaign`, `webPush`, `order`, `catalog`, `review`, `newsletter`, `storeSettings`
- Pages/components: `CheckoutPage.tsx`, `HomePage.tsx`, `PublicShopPage.tsx`, `ReviewComposer.tsx`
- Build/config/docs: `scripts/generate-sitemap.mjs`, `scripts/prerender-search-metadata.mjs`, `.env.example`, `.env`, `package.json`, `package-lock.json`, `pnpm-lock.yaml`, `src/vite-env.d.ts`, `README.md`, `TODO.md`, `plan.md`, `public/sitemap.xml`

---

## 9. Remaining Supabase references

**Runtime/code/mein zero Supabase dependency:**

- `src/` me `supabase`/`SUPABASE` ka koi match nahi.
- `scripts/` me koi match nahi.
- `package.json`, `package-lock.json`, `pnpm-lock.yaml` me `@supabase/supabase-js` nahi.
- `.env` aur `.env.example` me `VITE_SUPABASE_*` nahi.
- `src/lib/supabase.ts` delete ho chuka hai.

**Sirf archived/historical references baqi hain:**

- `supabase/` directory (old migrations/functions/README) — archived historical reference; runtime/build se disconnected.
- `TODO.md` aur `plan.md` me historical notes (upar clear note daal diya gaya hai).
- `README.md` me sirf itna zikr hai ye directory archive hai.

Ye archived files kabhi deploy/runtime me import nahi hote aur koi live call nahi karte.

---

## 10. Limitations / open items

1. **Customer E2E real data ke saath nahi chalaya:** local DB abhi business data se khali hai. Auth/MFA/cart/checkout/COD/orders/profile/wishlist/reviews/notifications/support/seller flow ko user ko personally test karna hai. Smoke test sirf health, public catalog aur unauthorized guard tak tha.
2. **Live Supabase RPC bodies verify nahi hue** (aur verify karne ki ijazat bhi nahi): `get_delivery_fee_quote`, `place_order_with_result`, `admin_adjust_inventory_batch`, `admin_create_inventory_with_note`, `admin_unread_notification_count`, `vendor_set_product_inventory_bulk`. Jab vendor/admin phase aayega tab unke canonical SQL bodies aur backup/restore proof ke bina cutover nahi.
3. **Frontend `npm audit`:** 2 moderate advisories existing `react-router-dom` v6 dependency chain mein hain. Fix v7 major upgrade hai; UI/routes preserve karne ke liye ye abhi nahi kiya. Alag se approval ke baad upgrade kiya ja sakta hai.
4. **Frontend JS/TS test framework nahi:** sirf `typecheck` aur `build` available hain. Isliye frontend behavior verification build + local smoke + user testing par depend hai.
5. **Bundle size warning:** Vite 840 kB JS chunk warning hai; functionality par asar nahi, performance optimization future item hai.
6. **Google OAuth real credentials:** flow code aur contract test ready hai, lekin actual Google callback tab verify hoga jab local `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` configured honge. Tokens URL se hata diye gaye hain.
7. **R2 disabled:** `R2_ENABLED=false`; local file storage merger ke liye developer testing ke liye.
8. **Backup/cutover:** initial DB khali tha, isliye backup naya banaya gaya; production cutover se pehle verified restorable backup, canonical SQL bodies, storage objects aur restore proof zaroori hain.
9. **Vendor/Admin/Mobile:** is phase me unmein koi change nahi hua. Mobile ke 159 `@Test` methods abhi backend contract tests me port nahi hue (future phase).

---

## 11. STOP point

Customer Frontend migration yahan complete hai. Ab **Vendor Dashboard, Admin Dashboard aur Mobile App par kaam shuru nahi kiya jayega**. User ko pehle personally local app test karna hai; uske baad explicit approval milne par hi agla phase shuru hoga.

Koi commit, push, deploy, production change ya external service call is phase me nahi hua.
