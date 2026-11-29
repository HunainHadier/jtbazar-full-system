-- Enforce one active seller/shop per normalized shop name.
-- Rejected applications release the name so another seller can apply with it.
CREATE UNIQUE INDEX IF NOT EXISTS seller_profiles_shop_name_normalized_key
  ON public.seller_profiles (lower(btrim(shop_name)))
  WHERE status <> 'rejected'::public.seller_status;
