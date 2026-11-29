# Vendor Dashboard → Central Backend Migration Report

**Tarikh:** 2026-11-29  
**Phase:** Vendor Dashboard migration complete (Admin Dashboard aur Mobile App shuru nahi kiye)  
**Scope:** sirf `E:\Personal doc\jt-bazar-dev\jt-vendor-dashboard` aur `E:\Personal doc\jtbazar-central-backend`  
**Local DB:** `127.0.0.1:3307`, database `jtbazar_dev`, user `jtbazar_app` (root credentials use nahi hue)  
**External/production:** live Supabase, live website, production DB, production vendor site, koi bhi deploy/DNS change, Cloudflare R2 aur dosri repos par koi change nahi hua.

---

## 1. Kya kiya gaya (Roman Urdu summary)

Vendor Dashboard ka poora runtime Supabase se hata kar centralized backend ke REST API par shift kar diya gaya hai. UI, design, routes, responsive behavior, UX, business rules, CSV/variant behavior aur auth behavior preserve kiye gaye hain; sirf data/auth/upload layer badli hai.

- Vendor ke liye naya `requireVendor` middleware aur `/api/v1/vendor` router banaya gaya. Har protected endpoint par approved seller, unlocked account aur ownership check hoti hai.
- Vendor frontend ke shared modules banaye gaye: `apiClient`, `authSession`, `authService`, `upload`. Ye Customer Frontend ke already-proven patterns ka reuse hain; koi doosra auth system nahi banaya gaya.
- `marketplaceApi.ts` ko Supabase RPC calls se badal kar central REST calls par likha gaya. Exported service shapes waisi hi rakhi gayin taake pages aur components ko touch kam se kam ho.
- Auth: email/password verify + email OTP, Google start/callback/consume (HttpOnly bridge cookie), secure refresh rotation, logout aur TOTP MFA challenge ab centrally handle hote hain.
- Google sign-in me silent account creation hata diya gaya: jis Google email se koi existing JTBazar account nahi milta, usme `ACCOUNT_NOT_FOUND` error milta hai.
- Seller approval/lock/suspension state `/vendor/me` se aati hai. Customer ke contact, payment aur delivery-address fields vendor order responses me jaan-bujh kar nahi bheje jate.
- Orders pagination client/server dono taraf **12 distinct orders** par cap hai; ek order ke multiple vendor items ek hi page par rehte hain aur `total_orders` order count hai, item count nahi. Platform-derived totals, commission aur customer price server se aate hain.
- Products, variants, images, visibility, deletion requests, daily availability, food details, finalize submission, inventory set/bulk/adjust/movements, promotions, reviews, cases, support tickets/messages, shop profile/documents aur notifications sab central endpoints par chalte hain.
- Local filesystem storage use hota hai. `R2_ENABLED=false`; koi R2 bucket, connection ya cost activate nahi hua.
- SMTP outbox/mailer/worker pehle se central backend me hai; is phase me koi real SMTP credential configure nahi kiya gaya aur real delivery claim nahi ki ja rahi.
- Koi AI chatbot / Jaffar AI / AI assistant Vendor Dashboard me add nahi kiya gaya.

---

## 2. Verification results (actual commands)

### Backend — `E:\Personal doc\jtbazar-central-backend`

| Command | Result |
|---|---|
| `npm run typecheck` | PASS |
| `npm run build` | PASS (`tsc -p tsconfig.json`) |
| `npm test` | **13 test files, 78/78 tests passed** |
| `npm audit --audit-level=moderate` | **found 0 vulnerabilities** |
| `npm run prisma:validate` | `The schema at prisma\schema.prisma is valid 🚀` |

Contract tests is phase me badhaye gaye: distinct-order page cap `12`, ek order ke multiple items ka same page par rehna, `total_orders` ka order count hona, `pickup_status = awaiting_vendor` jab pickup record na ho, customer contact/payment/address fields ka absence, aur guarded pickup message. Ek flaky delivery-OTP assertion bhi random `traceId` ko exclude karke stabilize kiya gaya.

### Frontend — `E:\Personal doc\jt-bazar-dev\jt-vendor-dashboard`

| Command | Result |
|---|---|
| `npm run typecheck` | PASS (`tsc -b --pretty`) |
| `npm run build` | PASS — 1619 modules transformed; `index.html` 1.40 kB, CSS 40.84 kB / gzip 8.14 kB, JS 429.35 kB / gzip 123.58 kB |
| `npm audit --audit-level=moderate` | **found 0 vulnerabilities** |
| Supabase grep (`*.ts,tsx,js,jsx,json,yaml,yml,env,example,html,md`) | **No matches found** |

Dependency cleanup:

- `@supabase/supabase-js` remove kiya gaya; `package.json`, `package-lock.json` aur `pnpm-lock.yaml` update hue.
- `react-router-dom` ko `6.30.6` se `7.18.7` par upgrade kiya gaya taake do moderate advisories clear ho sakein. Audit ab clean hai.
- `.env.example` aur local `.env` me ab `VITE_API_BASE_URL=http://localhost:4000/api/v1` hai; `VITE_SUPABASE_*` keys hata di gayin.
- `src/lib/supabase.ts` delete kiya gaya.

---

## 3. Audited features aur unka migration status

| Feature | Status |
|---|---|
| Vendor login (email/password + OTP) | Central `/auth/password/verify`, `/auth/otp/send`, `/auth/otp/verify-email` par |
| Google existing-account login | `/auth/google/start`, `/auth/google/callback`, `/auth/google/consume`; silent create nahi |
| MFA gate | `/auth/mfa/status`, `/auth/mfa/challenge`, `/auth/mfa/verify`; admin message aur requirement behavior preserved |
| Session restore / refresh / logout | Shared client ke through; rotating refresh tokens |
| Protected routes + seller approval | `/vendor/me`; approved seller aur unlocked account check |
| Overview counts | `/vendor/overview` |
| Products / Menu | list, create, update, visibility, variants, images, finalize, deletion request |
| Commission preview | `/vendor/commission-preview`; customer price/commission server-derived |
| Daily availability / food details | `/vendor/products/:id/daily-availability`, `/vendor/products/:id/food-details` |
| Orders | bounded **distinct-order** page size 12, grouped UI pickup statuses, `/vendor/orders/:id/ready` grouped items ke saath |
| Inventory | list, set, bulk, adjust, movements; quantity mutations transactional |
| Promotions | create/update/list/delete, banner upload/remove; pre-existing `shop_top` normalization preserved |
| Reviews | shop/product source filtering ke saath `/vendor/reviews` |
| Cases & support | `/vendor/cases`, `/vendor/cases/:id/reply`, evidence URL, support tickets/messages |
| Settings | shop profile, phone normalization, map visibility, shop image, private documents, signed URLs |
| Notifications | `/customer/notifications?audience=vendor` aur read-all; 300s visibility-aware polling |
| Topbar search/command palette, Urdu RTL, forest/cream/sage/clay theme, 390px-to-desktop responsive drawer | UI untouched; sirf data source badla |

---

## 4. APIs implemented / reused

Base: `/api/v1`

### Vendor (`/vendor`) — 43 endpoints

Auth/session: `GET /me`, `GET /overview`, `GET /categories`, `GET /commission-preview`

Products: `GET /products`, `POST /products`, `PATCH /products/:id`, `POST /products/:id/visibility`, `PATCH /products/:id/daily-availability`, `PATCH /products/:id/food-details`, `POST /products/:id/finalize`, `POST /products/:id/deletion-request`, `GET /deletion-requests`, `GET /products/:id/variants`, `PUT /products/:id/variants`, `GET /products/:id/images`, `POST /products/:id/images`, `DELETE /images/:id`, `PATCH /images/sort`

Inventory: `GET /inventory`, `POST /inventory/set`, `POST /inventory/bulk`, `POST /inventory/adjust`, `GET /inventory/movements`

Orders: `GET /orders`, `GET /orders/pickup-statuses`, `POST /orders/:id/ready`

Cases/promotions/reviews: `GET /cases`, `POST /cases/:id/reply`, `GET /case-evidence-url`, `GET /promotions`, `POST /promotions`, `PATCH /promotions/:id`, `DELETE /promotions/:id`, `GET /reviews`

Support/shop/files: `GET /support/tickets`, `POST /support/tickets`, `GET /support/tickets/:id/messages`, `POST /support/tickets/:id/messages`, `PATCH /shop`, `POST /uploads`, `DELETE /uploads`, `GET /file-url`

### Reused auth/session endpoints

`POST /auth/password/verify`, `POST /auth/auth-method`, `POST /auth/otp/send`, `POST /auth/otp/verify-email`, `POST /auth/recovery/request`, `POST /auth/login/password`, `POST /auth/otp/verify`, `POST /auth/mfa/challenge`, `POST /auth/mfa/verify`, `GET /auth/mfa/status`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, `GET /auth/google/start`, `GET /auth/google/callback`, `POST /auth/google/consume`

### Reused customer/file endpoints

`GET /customer/notifications?audience=vendor`, `POST /customer/notifications/read-all?audience=vendor` (response me `link_url` bhi hai), `GET /files/signed`, `GET /files/evidence`, direct static `/files/<bucket>/<path>`.

### Swagger

Vendor tag aur upar wale paths `src/docs/openapi.ts` me documented hain.

---

## 5. Auth aur seller authorization

- `requireVendor` pehle authenticated user verify karta hai, phir approved seller profile aur suspension/lock state check karta hai.
- Har product, image, inventory, promotion, case aur support mutation me seller ownership check hoti hai; cross-seller ID par `404` ya authorization error milta hai, data nahi.
- Customer email/phone/address/payment details vendor order response me nahi jate; backend mapping explicitly unhe omit karta hai.
- Commission aur customer price frontend input se trust nahi kiye jate; server category commission setting se derive karta hai.

- OTP encrypted/hashed storage me rehta hai aur plaintext response me nahi jata.
- MFA required account par protected vendor data tab nahi milti jab tak challenge verify na ho.
- Protected owner rule (`The JTBazar owner account is permanently protected and cannot be suspended.`) backend behavior me preserved hai.
- Google-only account password login/register nahi kar sakta; forgot-password flow Google login ki wazahat karta hai.
- Error responses me stack trace, secrets, password hash, OTP ya internal DB details nahi jate; `traceId` sirf support correlation ke liye hai.

### Contract parity fixes (final review)

- Product edit ab `track_inventory` bhi bhejta hai; pehle omit hone ki wajah se disabled tracking silently re-enable ho sakti thi.
- `food_unit_price` ko frontend me dobara commission multiplier se divide nahi kiya jata; backend already vendor/base value bhejta hai.
- `/vendor/orders` ab item-based pagination ki jagah **distinct-order** pagination karta hai, taake ek order ke multiple items page boundaries par split na hon aur `total_orders` sahi order count dikha sake.
- Support messages me `vendor → seller` sender normalization aur Promotions me legacy `shop_top` display-position normalization preserved hain.

### Guarded strings

Ye guarded messages code paths me preserved hain:

- `"This checkout endpoint is reserved for the website."`
- `"Returns must reference a delivered order item and include required evidence."`
- `"There is no active picked-up delivery for this order. OTP becomes available after the assigned driver picks up the parcel."`
- `"Vendor product must be collected by JTBazar before it can be scheduled for customer delivery."`
- `"JTBazar authenticator verification is required."`
- `"The JTBazar owner account is permanently protected and cannot be suspended."`

---

## 6. Changed files

### Vendor Dashboard

Modified:

- `.env.example`, local `.env` (git-ignored)
- `README.md`
- `docs/WEBSITE_VENDOR_PARITY.md`
- `package.json`, `package-lock.json`, `pnpm-lock.yaml`
- `src/components/auth/VendorMfaGate.tsx`
- `src/components/layout/Topbar.tsx`
- `src/context/VendorAuthContext.tsx`
- `src/pages/Menu.tsx`
- `src/pages/Promotions.tsx` (pre-existing uncommitted `shop_top` normalization preserved)
- `src/pages/VendorAuthCallback.tsx`
- `src/services/marketplaceApi.ts`

Deleted:

- `src/lib/supabase.ts`

Added:

- `src/lib/apiClient.ts`
- `src/lib/authService.ts`
- `src/lib/authSession.ts`
- `src/lib/upload.ts`
- `src/vite-env.d.ts`

### Central backend (Vendor phase)

- `src/middleware/vendor.ts`
- `src/types/express.d.ts`
- `src/routes/vendor.routes.ts`
- route mounting in `src/routes/index.ts`
- `src/docs/openapi.ts`
- `src/config/env` / `.env.example` CORS allow-list (`http://localhost:3002`)
- `src/modules/storage/localStorage.ts`
- `src/routes/customer.routes.ts` (`link_url`)
- `src/routes/google.routes.ts` (local redirect allow-list)
- `src/modules/auth/service.ts` (Google no-silent-create)
- `tests/vendor.routes.test.ts`
- `tests/orders.routes.test.ts`
- `docs/VENDOR_FEATURE_API_MAPPING.md`
- `docs/VENDOR_MIGRATION_REPORT.md` (ye report)

Central backend poora naya/untracked project hai; is list me sirf Vendor-phase ke relevant files diye gaye hain.

---

## 7. Reused shared code

- Customer Frontend se prove hua `apiClient` pattern: base URL, Bearer token, `credentials: 'include'`, single-flight refresh, safe error mapping (`ApiRequestError`), no stack trace leak.
- Customer Frontend jaisa `authSession` compatibility layer: pages ko existing `AuthUser`/`AuthSession` shape milta hai, isliye UI me bada refactor nahi hua.
- Central auth service: password verify, OTP, MFA, Google, refresh rotation aur logout — doosra auth system nahi banaya.
- Central storage module: local filesystem, allow-listed buckets, path traversal protection, signed URLs, PDF documents ke liye allowed MIME.
- Central validation/error/audit/database patterns: Zod schemas, `asyncHandler`, `ApiError`, audit log, Prisma transactions.
- Central outbox/mailer/worker: email delivery ka single reusable rasta.

---

## 8. SMTP, storage aur R2 status

- SMTP: `nodemailer`, mailer, worker aur `npm run outbox:worker` central backend me maujood hain. `.env.example` me `EMAIL_DELIVERY_ENABLED=false` hai. Local environment me real SMTP credentials configured nahi hain, isliye **real email delivery verify nahi hui**. Setup steps `docs/SMTP_SETUP.md` me hain.
- Storage: sirf local filesystem (`LOCAL_STORAGE_DIR`) use hota hai. Buckets: `shop-images`, `product-images`, `complaint-evidence`, `vendor-documents`. Uploads backend-authorized hain aur signed/public URLs backend se milti hain.
- Cloudflare R2: `R2_ENABLED=false`; koi activation, connection, bucket creation ya cost nahi hua.
- Supabase Storage: Vendor Dashboard se poora hata diya gaya; grep zero matches.

---

## 9. Migrations / database changes

- Is Vendor phase me **koi naya Prisma migration prepare nahi kiya gaya**, **koi SQL execute nahi hua**, **koi migration apply nahi hui**, aur **koi schema/database change nahi hua**.
- Status: **NOT APPLIED — no Vendor-phase migration exists or was needed.**
- Pehle se complete hua Phase 2 schema (`20261129000000_init`) unchanged hai. Is report ke liye `npm run prisma:validate` pass hua; database parity commands is phase me dobara run nahi kiye gaye kyunki DB change mana tha.

---

## 10. Limitations / unverified items

- Local `jtbazar_dev` me business rows nahi hain; real-data end-to-end vendor workflow is local DB par test nahi ho sakta. Contract tests mocked Prisma layer par hain.
- Real Google OAuth credentials configured nahi hain; live Google callback end-to-end nahi chalaya gaya. Code path, allowed-origin list aur no-silent-create behavior review/test level par verify hua.
- Real SMTP credentials nahi hain; actual inbox delivery verify nahi hui.
- Production cutover abhi blocked hai jab tak verified restorable backup, canonical SQL bodies, storage objects aur restore proof maujood na ho.
- `react-router-dom` v7 upgrade audit clear karta hai, lekin full browser regression is environment me nahi chalayi gayi; typecheck aur production build pass hain.
- Audit doc `docs/WEBSITE_VENDOR_PARITY.md` me pehle branch name `feature/vendor-dashboard-parity` likha tha; actual selected worktree branch `main` hai. Design/audit note preserved hai, production branch change nahi hua.
- Ye report production readiness claim nahi karta; builds aur contract tests pass hone ka matlab sirf local implementation validity hai.

---

## 11. Safety confirmation

- Customer Frontend (`front-ecommerce`) is phase me **untouched** hai; uski uncommitted changes Customer phase se pehle jaisi hi hain. Customer testing combined round ke liye postponed hai.
- Vendor secondary worktree (`code/align-reconcile-rpcs`) **untouched** hai.
- Admin Dashboard aur Mobile App **shuru nahi kiye gaye**; STOP Vendor Dashboard ke baad kiya gaya hai.
- Production Supabase (`https://xrrhbnnzjqkqnqdvayjw.supabase.co`), `https://www.jt-bazar.com/`, `https://vendor.jt-bazar.com/`, production MySQL, DNS aur live deployments **untouched** hain.
- Koi **commit, push, merge, deploy, DNS change ya R2 activation nahi hua**. Sab changes local aur uncommitted hain; central backend untracked naya project hai.
