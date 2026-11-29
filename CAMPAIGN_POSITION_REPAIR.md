# Vendor banner position — root cause and repair note

## Root cause (confirmed)

The vendor correctly writes one of the three permitted shop positions:

- `jt-vendor-dashboard/src/services/marketplaceApi.ts:265-283` — create promotion writes `display_position: input.displayPosition`
- `jt-vendor-dashboard/src/services/marketplaceApi.ts:310-328` — vendor edit writes the same value
- `jt-vendor-dashboard/src/pages/Promotions.tsx:363-366` — only the three permitted options exist in vendor UI

Admin approval is done through **Edit → change status → Save**. There is no separate approve RPC/button.

The overwrite happens in the admin form:

- `admin-dashboard-ecommers/ecommers-admin-dashboard/src/pages/AdminPages.tsx:2879-2890`
  - `<select name="display_position" defaultValue={editingPromo?.display_position ?? 'hero_banner'}>`
  - The option list has `hero_banner`, `shop_banner`, `seller_banner`, … but **does not include**
    `shop_top`, `shop_before_products`, `shop_after_products`.
  - When the stored value is `shop_top` (etc.), the browser cannot select it, so the first option
    `hero_banner` is submitted.
- `AdminPages.tsx:2794`
  - `display_position: String(data.get('display_position') ?? 'hero_banner')`
  - This writes the submitted `hero_banner` into the full update payload.
- `adminService.ts:1119-1126`
  - `saveAdminPromotion()` updates the whole row with that payload.

The DB trigger `promotions_normalize_launch_promotion()` is **not** the cause. It only sets
`hero_banner` when `display_position IS NULL`; here the client explicitly submits `hero_banner`.

## Website behavior (verified correct)

- `front-ecommerce/src/pages/PublicShopPage.tsx:56-63` filters:
  `seller_id = shop.id`, `is_platform_wide = false`, `status = approved`,
  `display_position IN ('shop_top','shop_before_products','shop_after_products')`,
  `target_platform IN ('website','both')`, `campaign_type = banner`.
- `front-ecommerce/src/services/marketplace/promotionsService.ts:60-61` filters homepage banners by
  `status = approved` and `is_platform_wide = true`, so vendor campaigns stay off the homepage.

## Affected campaign

- ID: `8dcc4b39-21cc-4000-a1fc-815f4c9a7f3a`
- Seller: `38b5c269-3830-48ce-9ee6-c8278accbc18`
- Earlier report said current: `hero_banner`
- **Live production query (verified later): `shop_banner`**

Both `hero_banner` and `shop_banner` are outside the three permitted vendor shop positions, so the
campaign is still affected. The exact value written during the original overwrite is not certain;
it may have changed again during a later admin edit.

Evidence search (local repo + live read-only audit) found **no promotions audit trigger/history table**:

- `admin_audit_logs`: no matching campaign/seller records
- `notifications`: no stored original placement
- `email_notification_events`: no matching campaign ID
- No promotion revision/history table exists
- Backups/WAL could not be checked with the available connector

Therefore the original vendor-selected position **cannot be verified**. Do not guess. Ask the
vendor/admin for the original submission (screenshot, old row backup, WAL, or notification record)
before repairing.

## Safe targeted repair (only after position is confirmed)

Replace `:confirmed_position` with the verified one of:
`shop_top`, `shop_before_products`, `shop_after_products`.

```sql
-- DRY RUN first
select id, title, seller_id, status, display_position, is_platform_wide,
       target_platform, campaign_type, reviewed_by, reviewed_at
from public.promotions
where id = '8dcc4b39-21cc-4000-a1fc-815f4c9a7f3a';

-- APPLY only after confirmation
update public.promotions
set display_position = :confirmed_position,
    updated_at = now()
where id = '8dcc4b39-21cc-4000-a1fc-815f4c9a7f3a'
  and seller_id = '38b5c269-3830-48ce-9ee6-c8278accbc18'
  and coalesce(is_platform_wide, false) = false
  and display_position in ('hero_banner', 'shop_banner');
```

Never run a broad `UPDATE promotions SET display_position = 'shop_top'`.

## Verification checklist

1. Vendor selects `shop_top` → submit → admin approve → still `shop_top` → appears at top of vendor shop.
2. Vendor selects `shop_before_products` → submit → approve → unchanged → appears before products.
3. Vendor selects `shop_after_products` → submit → approve → unchanged → appears after products.
4. Admin rejection does not change `display_position`.
5. Platform-wide campaigns keep their existing placements and homepage rendering.
6. Vendor campaigns remain absent from homepage queries (`is_platform_wide = false`).
7. Campaign images keep loading from `banner_image_url` / `banner_image_urls`.
