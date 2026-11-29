# 99 - Owner Questions Before Fixes

**Purpose:** These questions must be answered unambiguously before implementation starts. They resolve policy choices that change schema, pricing, auth, delivery, or frontends.  
**Audit mode:** READ-ONLY. No answers have been assumed or implemented. The nine business rules supplied in this audit request are treated as authoritative; questions below only cover details those rules do not decide.

**Path roots:** backend paths are relative to `E:\Personal doc\jtbazar-central-backend\`; client paths are relative to `E:\Personal doc\`.

## Verification note

Citations below are static evidence. `[NOT-VERIFIED]` means the answer or runtime behavior is not known from available material.

## A. Scope and rule boundaries

1. **Are the client apps under `E:\Personal doc\jt-bazar-dev\` in scope for fixes, or audit-observation only?** Answer `fix allowed` or `backend only`. `[READ-ONLY]` (`docs/audit/09-security.md:81-88`)
2. **Do any rules beyond the nine supplied in this audit request exist?** If yes, paste them; none were inferred from external files. `[NOT-VERIFIED]`
3. **Is the duplicate/backup app set (`E:\Personal doc\front-ecommerce`, `E:\Personal doc\Backup`, `E:\Personal doc\jtbazar-mobile-build`) out of scope for fixes?** `[NOT-VERIFIED]`

## B. Roles, admin groups, and drivers

4. **What exact admin permission groups are required?** Suggested: `super_admin`, `finance`, `catalog`, `seller_review`, `delivery`, `support`, `read_only`. Current code has only `ADMIN` and one `requireAdmin` boundary. `[READ-ONLY]` (`prisma/schema.prisma:18-21`, `prisma/schema.prisma:461-472`; `src/middleware/admin.ts:7-33`)
5. **Which groups may view CNIC, vendor documents, driver documents, delivery proof, and audit logs?** Current admin routes expose these under one `requireAdmin` boundary. `[READ-ONLY]` (`src/routes/admin.routes.ts:1212-1222`, `src/routes/admin.routes.ts:1906-1930`)
6. **Must every privileged action require a reason/note?** Current audit detail is inconsistent. `[READ-ONLY]` (`src/routes/admin.routes.ts:1447`, `src/routes/admin.routes.ts:2284`)
7. **How is a driver linked to a partner company?** `DriverApplication.companyName` is free text and assignment has no company relation. `[READ-ONLY]` (`prisma/schema.prisma:1070`, `prisma/schema.prisma:1082-1114`)
8. **How are delivery fees/reconciliation split between JTBazar and partner companies?** Current assignment has no company-based split. `[READ-ONLY]` (`prisma/schema.prisma:1082-1114`)
9. **Must COD be reconciled before a driver is marked complete and before vendor settlement?** Fields exist but ordering is not enforced. `[READ-ONLY]` (`prisma/schema.prisma:1094-1099`; `src/routes/admin.routes.ts:1895-1901`)

## C. Vendor kind and food separation

10. **Should the legacy legal-structure field `vendor_type` be removed, renamed, or retained for KYC after introducing `vendor_kind`?** Current values are `individual_seller`/`registered_business` etc. `[READ-ONLY]` (`prisma/schema.prisma:593`; `jt-bazar-dev/front-ecommerce/src/pages/VendorPages.tsx:232-248`)
11. **When a vendor changes kind, what exact product archive rule applies?** The confirmed rule says archive old-type products, never delete; code needs an archive flag/state decision. `[READ-ONLY]` (`docs/audit/03-database.md:40-41`)
12. **What constitutes "active orders" that block a vendor-kind change?** Pending, confirmed, picked-up, delivered-but-unsettled, open cases, or all of these? `[NOT-VERIFIED]`
13. **Should Home Food use a separate menu model or flagged `Product` rows?** Confirmed rule requires full separation, but current schema uses shared `Product` with food flags. `[READ-ONLY]` (`prisma/schema.prisma:557`, `prisma/schema.prisma:651-664`)
14. **Home Food exact daily rules:** cutoff time, prep time unit, available quantity reset time, and whether sold-out items disappear or show unavailable. Current fields exist but no schedule model. `[READ-ONLY]` (`prisma/schema.prisma:584-586`, `prisma/schema.prisma:651-664`)
15. **Are modifier options, kitchen tickets, rider maps, and multi-restaurant carts explicitly forbidden in implementation?** Confirmed rule says this is not a restaurant system; current code does not implement them, but a rule-to-test list is needed. `[READ-ONLY]` (`docs/audit/11-rules-gap.md:24`)

## D. Commission and pricing

16. **What exact precedence applies among vendor override, category override, and global default?** All three are required by the owner; code currently resolves settings/category in vendor paths. `[READ-ONLY]` (`docs/audit/08-money.md:21`, `docs/audit/08-money.md:35`)
17. **What should happen when commission config is missing at order time?** Recommended: fail closed, never default to 0. Current settlement treats missing snapshot as 0. `[READ-ONLY]` (`src/routes/admin.routes.ts:2380-2391`)
18. **What exact rule marks a product seller as JTBazar-owned for zero commission?** Dedicated seller record, `isPlatformOwned` flag, or explicit null-seller rule. `[READ-ONLY]` (`prisma/schema.prisma:566-621`, `prisma/schema.prisma:626`, `prisma/schema.prisma:672`)
19. **What rounding rule is authoritative for PKR money:** half-up to 2 decimals, banker rounding, or DB decimal truncation? Current code mixes `Math.round`, `toFixed`, and raw JS sums. `[READ-ONLY]` (`docs/audit/08-money.md:59-62`)
20. **What should the admin commission toggle do when re-enabled:** restore prior percent, use global/category rate, or keep 0? Current code writes 0 regardless of enabled. `[READ-ONLY]` (`src/routes/admin.routes.ts:1189-1195`)
21. **Are there zero-commission sellers other than JTBazar-owned products?** `[NOT-VERIFIED]`

## E. Delivery fee and delivery model

22. **Who pays delivery fee:** customer always, vendor subsidizes, platform subsidizes, or varies by order type? Current checkout charges one order-level fee. `[READ-ONLY]` (`src/routes/orders.routes.ts:443-447`; `docs/audit/08-money.md:23`)
23. **What is the exact multi-vendor delivery fee formula?** Current model has one order-level quote; batch allocation exists but is not used in checkout. `[READ-ONLY]` (`docs/audit/08-money.md:50-51`; `prisma/schema.prisma:1025`, `prisma/schema.prisma:1047`)
24. **What is the exact Home Food delivery fee formula?** No food-specific rule was found. `[NOT-VERIFIED]`
25. **Should a quoted fee be locked for N minutes?** Current quote is computed before order creation and not locked. `[READ-ONLY]` (`docs/audit/08-money.md:23`)
26. **What happens when distance falls beyond the last configured slab?** Current code picks the last slab. `[READ-ONLY]` (`docs/audit/08-money.md:23`)
27. **Is `SHIPPED` still a valid state anywhere?** Confirmed rule says JTBazar driver delivery; current schema/API include `SHIPPED` and admin "ready" maps to it. `[READ-ONLY]` (`prisma/schema.prisma:100-108`; `src/routes/admin.routes.ts:1629-1635`)

## F. Order lifecycle, RTO, refunds, settlement

28. **What are the legal transitions for each order-item and driver state?** The confirmed rule requires one item-level source of truth, but no transition table was found. `[READ-ONLY]` (`docs/audit/07-status-machines.md:48-52`)
29. **What exact RTO flow is required:** who initiates, statuses, restock rule, proof, and driver return handoff? Current driver workflow appears incomplete. `[READ-ONLY]` (`docs/audit/07-status-machines.md:52`)
30. **For RTO, is the customer refunded fully, partially, or not at all? What happens to delivery fee?** `[NOT-VERIFIED]`
31. **Who bears RTO delivery cost:** platform, vendor, driver, or customer? `[NOT-VERIFIED]`
32. **Can refunds exceed collected COD amount?** Current validation checks item line total, not captured/collected amount. `[READ-ONLY]` (`docs/audit/08-money.md:27`)
33. **What exact settlement cadence and hold period apply?** Owner confirmed weekly/manual with admin verification; need exact week boundary, cutoff, and hold after delivery/refund window. `[NOT-VERIFIED]`
34. **Which statuses block settlement:** open case, pending refund, RTO, unconfirmed COD, suspended seller, or others? `[NOT-VERIFIED]`
35. **Is settlement gross, net of commission, net of refunds/RTO, or net of delivery fee?** Current code recomputes from line total and commission only. `[READ-ONLY]` (`src/routes/admin.routes.ts:2369-2397`)

## G. Idempotency and duplicate orders

36. **What is the idempotency-key scope:** per customer, per device/session, or global? Current unique is `(customerId, idempotencyKey)`. `[READ-ONLY]` (`prisma/schema.prisma:896`)
37. **If the same key is reused with a different payload, should the API return the original order or HTTP 409?** Current code returns the original without payload comparison. `[READ-ONLY]` (`src/routes/orders.routes.ts:428-441`)
38. **Should idempotency keys expire? If yes, after how long?** `[NOT-VERIFIED]`
39. **Do admin/manual orders require idempotency keys?** Current manual-order schema has no field. `[READ-ONLY]` (`src/routes/admin.routes.ts:1643-1657`)

## H. Auth, tokens, and files

40. **Is it approved to move refresh tokens from browser `localStorage` to Secure HttpOnly SameSite cookies with CSRF protection on writes?** Current web clients store both tokens in `localStorage`. `[READ-ONLY]` (`jt-bazar-dev/front-ecommerce/src/lib/apiClient.ts:1-3,33-70`)
41. **May refresh ever elevate a session to `aal2`?** Current code always issues `aal2` on refresh; recommended answer is `no`. `[READ-ONLY]` (`src/modules/auth/service.ts:559-607`)
42. **Must password change/recovery revoke all active sessions?** Current password update does not. `[READ-ONLY]` (`src/modules/auth/service.ts:356-362`)
43. **What is the approved recovery path for a TOTP-enrolled account with no recovery code?** Current recovery OTP can lead to password change without TOTP. `[READ-ONLY]` (`src/modules/auth/service.ts:314-319`; `src/routes/auth.routes.ts:143-159`)
44. **Which storage buckets are definitively private?** Candidate list: `vendor-documents`, `driver-documents`, `delivery-proofs`, `complaint-evidence`, `product-drafts`. `[READ-ONLY]` (`src/modules/storage/localStorage.ts:7-18`)
45. **What signed-link TTL is approved for private documents?** Current helpers use 10 minutes. `[READ-ONLY]` (`src/routes/admin.routes.ts:181-182`; `src/routes/customer.routes.ts:702-706`)
46. **Are Cloudflare R2 and paid services still forbidden during fixes?** Current R2 code is disabled; confirm before any storage work. `[NOT-VERIFIED]` (`docs/audit/13-infra-compliance.md` if present; `src/config/env.ts:13-52`)

## I. Verification environments

47. **Will the owner provide a separate seeded test database and explicit credentials for integration/E2E runs?** No separate test DB was found; `tests/setup.ts:3` points to `jtbazar_dev`. `[READ-ONLY]`
48. **Where may test artifacts be written?** This audit only allowed `docs\audit\`; tests/build/E2E were not run because they may write elsewhere. `[NOT-VERIFIED]`
49. **Are build/typecheck/test commands permitted after this audit, and in which environment?** `[NOT-VERIFIED]`
50. **Which client build is authoritative for E2E:** customer web, vendor web, admin web, Android app, or all four? `[NOT-VERIFIED]`
