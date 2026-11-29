-- Allow vendors to choose one of three positions on their own shop page.
-- Vendor submissions remain non-platform-wide and require Admin approval.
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
      'shop_top',
      'shop_before_products',
      'shop_after_products',
      'app_download_banner'
    ]::text[])
  );

-- Preserve visibility of existing approved vendor shop banners in the default top position.
UPDATE public.promotions
SET display_position = 'shop_top'
WHERE seller_id IS NOT NULL
  AND is_platform_wide = false
  AND display_position = 'shop_banner';
