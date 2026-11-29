-- Allow vendor-submitted banners to use the dedicated shop_banner placement.
-- Vendor promotions remain scoped by seller_id and is_platform_wide = false.
ALTER TABLE public.promotions
  DROP CONSTRAINT IF EXISTS promotions_display_position_check;

ALTER TABLE public.promotions
  ADD CONSTRAINT promotions_display_position_check
  CHECK (
    display_position IS NULL
    OR display_position = ANY (ARRAY[
      'hero_banner',
      'top_promo',
      'category_feature',
      'product_strip',
      'offer_section',
      'seller_banner',
      'shop_banner',
      'app_download_banner'
    ]::text[])
  );
