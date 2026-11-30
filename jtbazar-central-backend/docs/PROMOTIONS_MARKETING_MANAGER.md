# Promotions & Marketing Manager

## Existing systems reused

- `HomepageHero` remains the Admin-managed homepage hero entity.
- `ProductCampaign` and `ProductCampaignItem` remain the source of product eligibility and campaign pricing.
- `Promotion` remains the banner/ad entity, and may optionally link to a campaign.
- Public homepage, shop and campaign endpoints continue to feed the existing storefront components.
- Media continues through the existing local `shop-images` upload bucket. No R2/Supabase path was introduced.

## Vendor homepage request rules

- Seller identity always comes from the authenticated vendor profile.
- Vendors can save a completed request as a draft and later submit or revise it.
- Submitted artwork must be a local shop-image path owned by that vendor.
- CTA destinations are internal paths; arbitrary external destinations are rejected.
- Vendor requests cannot create a public placement. An Admin review action is required.
- Reject and changes-requested decisions require feedback. Resubmissions preserve prior event history.
- Approval creates one linked `Promotion`, preserving desktop/mobile artwork and the requested schedule.
- The request and event history cannot be deleted by deleting the seller profile; the FK restricts that deletion.

## Publishing and campaign rules

- Timestamps are persisted as UTC `DATETIME(6)` values. Browser date-time inputs display in the operator's local timezone and submit ISO timestamps.
- Public APIs filter hero and banner schedules on every request. Expired/paused/archived campaigns are excluded independently of background workers.
- A campaign-linked banner is public only while the campaign is active and inside its own schedule. Banner schedules must fit inside linked campaign dates where those bounds exist.
- Banner records do not create or copy discount rules.
- Checkout keeps the existing server-calculated single-best-offer precedence; incompatible campaign discounts do not stack.
- Current campaign models support the existing percent, BOGO and bundle behavior for explicitly selected products. Fixed amount, category-wide eligibility, minimum basket conditions and maximum discount caps are not represented by the current campaign schema and are not advertised as supported.
- Impression, click and conversion analytics are not displayed because the system does not currently collect those events.
