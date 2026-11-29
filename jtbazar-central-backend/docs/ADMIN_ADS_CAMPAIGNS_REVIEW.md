# Admin Banner, Ads, Promotion and Campaign Review

**Date:** 2026-11-29  
**Scope:** actual Admin Dashboard code plus central backend schema/routes. Read-only audit basis; no production data or external resource touched.

---

## 1. Existing implementation (source of truth)

### 1.1 Banners / Homepage heroes

- Route `/admin/heroes`, component `Heroes` (`AdminPages.tsx:3357-3573`).
- Fields: title, subtitle, CTA text/destination, desktop image, mobile image, alt text, display order, status `draft/published/archived`.
- Actions: search, pagination, create/edit, delete confirm, file upload or HTTPS/path URL.
- Source: `homepage_heroes` table via `listAdminHeroesPage`, `saveAdminHero`, `deleteAdminHero`, `uploadPublicMedia`.
- Public consumption already exists in central backend: `GET /api/v1/catalog/heroes` via `listActiveHeroes()` (`catalog.service.ts:445-477`), filtering published/active date window.

### 1.2 Banners & Ads / Promotions

- Route `/admin/promotions`, component `Promotions` (`AdminPages.tsx:2991-3355`).
- Tabs: **Platform Promotions** and **Vendors** (`:3143-3146`).
- Platform form fields (`3148-3285`): title, coupon code, discount %, display position, campaign type `banner/popup`, target platform `website/android/both`, start/end datetime, show-on-launch, priority, status `draft/pending_review/hidden/archived`, description, CTA text/link, platform-wide flag, multiple images.
- Vendor campaigns: placement limited to approved shop placements; vendor ownership/audience/campaign type/target/show-on-launch/status cannot be changed by admin edit form (`3009-3110,3210-3221`).
- Approval/rejection: Approve/Reject with reason via `reviewAdminPromotion` (`3320-3352`).
- Delete with confirmation (`3112-3121`). Legacy shop-placement repair notice preserved (`3180,3070-3071`).
- Source: `promotions` table + `public-media`/`product-images` storage.
- Public consumption exists: `GET /api/v1/catalog/promotions?position=&sellerId=&platformWide=` via `listActivePromotions()` (`catalog.service.ts:479-523`).
- Vendor creation exists: `POST/PATCH/DELETE /api/v1/vendor/promotions` (`vendor.routes.ts:1214-1305`), forcing shop placements, `PENDING_REVIEW`, `isPlatformWide=false`, `campaignType=BANNER`.

### 1.3 Vendor advertising request flow (actual flow)

1. Vendor creates a shop promotion from Vendor Dashboard using allowed shop placements only (`shop_top`, `shop_before_products`, `shop_after_products`).
2. Backend stores it with `PENDING_REVIEW`, `isPlatformWide=false`, `campaignType=BANNER`, vendor ownership and target platform default.
3. Admin opens **Banners & Ads → Vendors**, inspects the request, and approves or rejects with a reason.
4. Public storefront/mobile reads see only active, approved, date-windowed promotions for the requested position/platform.
5. Rejected/hidden/archived rows remain in the admin queue for audit/history.

### 1.4 Product campaigns / Hot Deals

- Route `/admin/hot-deals`, component `HotDeals` (`AdminPages.tsx:904-1085`).
- Simple hot deals apply/remove a product discount (`905-972`).
- Advanced campaigns CRUD `product_campaigns` + `product_campaign_items`: flash sale, seasonal, custom, BOGO, bundle; title/description, discount/buy-get/bundle price, start/end, eligible product multi-select, status update, delete (`914-1085`).
- Current create path always sets status `active` (`995`); no draft/scheduled UI.
- Direct Supabase table writes bypass `adminService` (`933-943,988-1043`).
- Public consumption exists: `GET /api/v1/catalog/campaigns` via `listActiveCampaigns()` (`catalog.service.ts:525-566`).

### 1.5 Product videos and customer reviews

- `/admin/product-videos` (`src/pages/ProductVideos.tsx:1-126`): list, add via product picker/caption/file upload (mp4/webm/mov/m4v, 50 MB), delete. No moderation UI despite module-help text mentioning approve/reject/hide (`AdminPages.tsx:4182`).
- `/admin/reviews` (`AdminPages.tsx:1134-1178`): filter all/product/seller, hide/unhide mapped to `rejected/approved`. No pagination/search.

---

## 2. Separation assessment

| Concern | Currently separated? | Evidence / gap |
|---|---|---|
| Banner management | Yes | `HomepageHero` distinct from `Promotion` |
| Vendor advertising requests | Yes | Vendor endpoint forces shop-only pending rows; admin review endpoint separate |
| Product campaigns and discounts | Yes | `ProductCampaign`/`ProductCampaignItem` and `Product.discountPercent` |
| Campaign scheduling and placement | Partly | `startDate/endDate`, `startsAt/endsAt`, `displayPosition`, `priority`, `targetPlatform` exist; overlap validation is not implemented in UI |
| Approval and moderation | Yes for vendor promotions/reviews; no for campaigns/hero | Hero has direct status; campaign create always active; review metadata fields exist for promotions |
| Performance and analytics | No | No impressions/clicks/conversions tables or UI values; must not be invented |

---

## 3. Gap register (no invented features)

### 3.1 Placement management
- Existing enums cover hero, top promo, category feature, product strip, offer section, seller banner, shop placements and app-download banner (`schema.prisma:272-283`).
- Missing: no dedicated placement-configuration entity, no uniqueness/rotation rules, no overlap check across active rows at same position/platform/date.
- Migration decision: keep enum-driven placement; validate end > start and allowed positions server-side. Do not add a speculative table.

### 3.2 Scheduling / expiry / pause-resume
- Existing fields: `startDate`, `endDate`, `startsAt`, `endsAt`, `showOnLaunch`, `HeroStatus`, `PromotionStatus`, `CampaignStatus`.
- Missing: automatic expiry job, overlap detection, explicit pause for promotions (campaign status has `PAUSED`).
- Migration decision: preserve manual status workflow; public reads already filter by date window. No fake auto-expiry state.

### 3.3 Priority / display order
- `Promotion.priority` and `HomepageHero.displayOrder` exist. `ProductCampaign` has no priority field.
- Migration decision: keep existing fields, validate server-side bounds, do not add schema.

### 3.4 Vendor ownership / admin approval
- Enforced by vendor route constraints and new admin review endpoint writing `reviewedById/reviewedAt/rejectionReason`.
- Admin cannot silently reassign vendor promotions to platform-wide through the vendor form; platform-wide rows are created only through admin endpoint.

### 3.5 Image validation
- Image uploads validated by central local-storage MIME/size allowlist.
- Video uploads allow mp4/webm/mov/m4v with bounded size and local storage only.
- Private evidence/documents never served through public URLs.

### 3.6 Target category/product
- `ProductCampaignItem` provides product targeting. There is no promotion category-target field in the schema.
- Migration decision: document as missing rather than invent a column/table. Existing UI does not expose promotion category targeting.

### 3.7 Website/mobile targeting
- `targetPlatform` exists on `Promotion`; public catalog filters by platform.
- No target-platform field on `HomepageHero` or `ProductCampaign`; do not add.

### 3.8 Analytics
- No impressions, clicks, conversions, pricing, budgets, payments or invoices exist in the 48-table schema or UI.
- Migration decision: no analytics/billing values displayed. Document as missing requirement only.

---

## 4. Proposed improvements that preserve current behavior

1. Move all hero/promotion/campaign/review writes behind admin REST endpoints with Zod validation and audit records.
2. Preserve public read endpoints unchanged so storefront/Android behavior is unaffected.
3. Preserve vendor shop-placement restrictions exactly: shop-only, `PENDING_REVIEW`, platform-wide false, campaign type banner.
4. Validate `endDate > startDate` / `endsAt > startsAt` server-side; current UI does not.
5. Validate platform hero image URLs as HTTPS or leading `/` server-side; current UI already does client-side.
6. Keep platform promotion status editing available, but require the review endpoint for approve/reject so reviewer metadata is consistent.
7. Keep campaign creation status as `ACTIVE` because existing UI does; document that draft/scheduled campaign creation is absent rather than changing workflow silently.
8. No advertising redesign is deployed.

---

## 5. Migration status

| Section | Central endpoint | Status |
|---|---|---|
| Hero slides | `/admin/heroes*` | Added in this phase |
| Platform banners/ads | `/admin/promotions*` | Added in this phase |
| Vendor promotion review | `POST /admin/promotions/:id/review` | Added in this phase |
| Product campaigns/Hot Deals | `/admin/campaigns*`, `PATCH /admin/products/hot-deal` | Added in this phase |
| Product videos | `/admin/product-videos*` | Added via `ProductMedia(kind=VIDEO)` + local storage |
| Reviews | `/admin/reviews*` | Added in this phase |
| Analytics/billing | — | Missing requirement; not implemented, not faked |

---

## 6. Production/external statement

No advertising configuration, campaign, image, analytics record, billing record or external service was touched in production. Cloudflare R2 remains disabled; local filesystem storage only.

## 7. Implementation addendum

- Admin hero, promotion, campaign, hot-deal, product-video and review screens now call the mounted `/api/v1/admin` endpoints through the central REST client; no browser table/RPC/storage calls remain.
- Vendor promotion review still uses `POST /admin/promotions/:id/review`, preserving shop-only ownership and `PENDING_REVIEW` creation from the Vendor Dashboard.
- Campaign product targeting remains atomic through `product_ids`; no separate items write was added.
- No analytics, billing, placement-configuration or automatic-expiry feature was invented. The product-video help copy was corrected to remove unsupported approve/reject/hide claims.

