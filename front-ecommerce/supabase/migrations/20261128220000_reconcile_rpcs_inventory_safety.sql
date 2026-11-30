BEGIN;

-- 1) Restore the exact public RPC/trigger definitions from the Admin schema snapshot.
CREATE OR REPLACE FUNCTION public.get_auth_method_for_email(p_email text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  normalized_email text := lower(btrim(coalesce(p_email, '')));
  has_google boolean := false;
  has_password boolean := false;
begin
  if normalized_email = '' or length(normalized_email) > 320 or normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'A valid email address is required.' using errcode = '22023';
  end if;

  select
    exists (
      select 1
      from auth.identities i
      join auth.users u on u.id = i.user_id
      where lower(u.email) = normalized_email
        and i.provider = 'google'
        and u.deleted_at is null
    ),
    exists (
      select 1
      from auth.users u
      where lower(u.email) = normalized_email
        and u.deleted_at is null
        and (
          coalesce(u.encrypted_password, '') <> ''
          or exists (
            select 1
            from auth.identities i
            where i.user_id = u.id and i.provider = 'email'
          )
        )
    )
  into has_google, has_password;

  if has_google and has_password then return 'mixed'; end if;
  if has_google then return 'google'; end if;
  if has_password then return 'password'; end if;
  return 'none';
end;
$function$
;

CREATE OR REPLACE FUNCTION public.get_delivery_fee_quote(p_delivery_lat numeric, p_delivery_lng numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v public.delivery_pricing_settings%rowtype; item jsonb; km numeric; fee numeric; matched boolean := false;
begin
  if p_delivery_lat is null or p_delivery_lng is null or p_delivery_lat not between -90 and 90 or p_delivery_lng not between -180 and 180 then
    raise exception using errcode='22023', message='A valid delivery map pin is required.';
  end if;
  select * into v from public.delivery_pricing_settings where singleton=true;
  if not found or v.origin_lat is null then
    select delivery_fee into fee from public.store_settings where id='default';
    return jsonb_build_object('distance_km',null,'delivery_fee',coalesce(fee,250),'pricing_mode','standard');
  end if;
  km := 6371 * 2 * asin(sqrt(
    power(sin(radians((p_delivery_lat-v.origin_lat)/2)),2) +
    cos(radians(v.origin_lat))*cos(radians(p_delivery_lat))*
    power(sin(radians((p_delivery_lng-v.origin_lng)/2)),2)
  ));
  for item in select value from jsonb_array_elements(v.slabs) loop
    if km <= (item->>'max_km')::numeric then
      fee := (item->>'fee')::numeric; matched := true; exit;
    end if;
  end loop;
  if not matched then fee := (v.slabs->(jsonb_array_length(v.slabs)-1)->>'fee')::numeric; end if;
  return jsonb_build_object('distance_km',round(km,2),'delivery_fee',fee,'pricing_mode','distance');
end;
$function$
;

CREATE OR REPLACE FUNCTION public.apply_distance_delivery_fee()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare q jsonb;
begin
  if new.delivery_lat is not null and new.delivery_lng is not null then
    q := public.get_delivery_fee_quote(new.delivery_lat,new.delivery_lng);
    if (q->>'pricing_mode') = 'distance' then
      new.delivery_fee := (q->>'delivery_fee')::numeric;
    end if;
  end if;
  if exists(select 1 from public.store_settings where id='default' and free_delivery_enabled=true) then
    new.delivery_fee := 0;
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_set_product_visibility(p_product_id uuid, p_hidden boolean)
 RETURNS products
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_product public.products;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  UPDATE public.products p
  SET vendor_hidden=p_hidden,
      vendor_hidden_at=CASE WHEN p_hidden THEN now() ELSE NULL END,
      updated_at=now()
  WHERE p.id=p_product_id
    AND p.seller_id IN (SELECT s.id FROM public.seller_profiles s WHERE s.user_id=(SELECT auth.uid()) AND s.status='approved')
    AND p.moderation_status='approved'
  RETURNING p.* INTO v_product;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Approved product access required.'; END IF;
  RETURN v_product;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_set_product_inventory(p_product_id uuid, p_variant_id uuid, p_new_quantity integer, p_note text)
 RETURNS product_inventory
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_existing public.product_inventory; v_saved public.product_inventory; v_old integer:=0;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF p_new_quantity<0 OR p_new_quantity IS NULL OR char_length(btrim(COALESCE(p_note,'')))<2 THEN
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Enter a valid stock quantity and adjustment note.';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.products p JOIN public.seller_profiles s ON s.id=p.seller_id
    WHERE p.id=p_product_id AND s.user_id=(SELECT auth.uid()) AND s.status='approved') THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Product inventory access was denied.';
  END IF;
  IF p_variant_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.product_variants WHERE id=p_variant_id AND product_id=p_product_id) THEN
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Selected variant does not belong to this product.';
  END IF;
  SELECT * INTO v_existing FROM public.product_inventory
    WHERE product_id=p_product_id AND variant_id IS NOT DISTINCT FROM p_variant_id FOR UPDATE;
  IF FOUND THEN
    v_old:=v_existing.quantity;
    UPDATE public.product_inventory SET quantity=p_new_quantity,updated_at=now()
      WHERE id=v_existing.id RETURNING * INTO v_saved;
  ELSE
    INSERT INTO public.product_inventory(product_id,variant_id,quantity,low_stock_threshold)
      VALUES(p_product_id,p_variant_id,p_new_quantity,5) RETURNING * INTO v_saved;
  END IF;
  UPDATE public.products SET track_inventory=true,updated_at=now() WHERE id=p_product_id;
  IF p_new_quantity<>v_old OR v_existing.id IS NULL THEN
    INSERT INTO public.inventory_movements(product_id,variant_id,quantity_delta,movement_type,note,actor_id)
      VALUES(p_product_id,p_variant_id,p_new_quantity-v_old,'adjustment',btrim(p_note),(SELECT auth.uid()));
  END IF;
  RETURN v_saved;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_mark_order_ready(p_order_id uuid, p_vendor_note text DEFAULT NULL::text)
 RETURNS vendor_order_pickups
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_pickup public.vendor_order_pickups; v_seller_id uuid;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  SELECT s.id INTO v_seller_id FROM public.seller_profiles s
  WHERE s.user_id=(SELECT auth.uid()) AND s.status='approved';
  IF v_seller_id IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Approved vendor account required.'; END IF;
  UPDATE public.vendor_order_pickups p
  SET status='ready_for_pickup',ready_at=COALESCE(p.ready_at,now()),
      vendor_note=COALESCE(NULLIF(left(COALESCE(p_vendor_note,''),500),''),p.vendor_note),
      updated_at=now()
  WHERE p.order_id=p_order_id AND p.seller_id=v_seller_id
    AND p.status IN ('awaiting_vendor','ready_for_pickup')
    AND EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id=p.order_id AND o.confirmation_status='confirmed'
        AND o.order_status NOT IN ('cancelled'::public.order_status,'delivered'::public.order_status)
    )
  RETURNING p.* INTO v_pickup;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Only customer-confirmed orders can be marked ready for pickup.'; END IF;
  RETURN v_pickup;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.vendor_request_product_deletion(p_product_id uuid, p_reason text)
 RETURNS product_deletion_requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_seller public.seller_profiles; v_request public.product_deletion_requests;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role' AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF char_length(btrim(COALESCE(p_reason,'')))<3 THEN
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Please provide a reason for the product deletion request.';
  END IF;
  SELECT * INTO v_seller FROM public.seller_profiles
  WHERE user_id=(SELECT auth.uid()) AND status='approved';
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='An approved seller account is required.'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.products WHERE id=p_product_id AND seller_id=v_seller.id) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='You can only request deletion of your own product.';
  END IF;
  INSERT INTO public.product_deletion_requests(product_id,seller_id,requested_by,reason)
  VALUES(p_product_id,v_seller.id,(SELECT auth.uid()),btrim(p_reason))
  RETURNING * INTO v_request;
  RETURN v_request;
END;
$function$
;

-- Least-privilege EXECUTE grants. Public email-method and delivery quote calls are
-- intentionally available to anon because both are used before/without sign-in.
REVOKE ALL ON FUNCTION public.get_auth_method_for_email(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_auth_method_for_email(text) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_delivery_fee_quote(numeric, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_delivery_fee_quote(numeric, numeric) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.apply_distance_delivery_fee() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_distance_delivery_fee() TO service_role;

REVOKE ALL ON FUNCTION public.vendor_set_product_visibility(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vendor_set_product_visibility(uuid, boolean) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.vendor_set_product_inventory(uuid, uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vendor_set_product_inventory(uuid, uuid, integer, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.vendor_mark_order_ready(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vendor_mark_order_ready(uuid, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.vendor_request_product_deletion(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vendor_request_product_deletion(uuid, text) TO authenticated, service_role;

-- Ensure the delivery-fee trigger exists without replacing or changing an existing trigger.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger t
    WHERE t.tgrelid = 'public.orders'::regclass
      AND t.tgname = 'orders_apply_distance_delivery_fee'
      AND NOT t.tgisinternal
  ) THEN
    CREATE TRIGGER orders_apply_distance_delivery_fee
    BEFORE INSERT ON public.orders
    FOR EACH ROW
    EXECUTE FUNCTION public.apply_distance_delivery_fee();
  END IF;
END;
$$;

-- 2) Raise the vendor page-size cap to 48; preserve the existing authorization block.
CREATE OR REPLACE FUNCTION public.vendor_order_items_page_v2(
  p_limit integer DEFAULT 12,
  p_offset integer DEFAULT 0,
  p_search text DEFAULT NULL,
  p_status text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  order_id uuid,
  order_number text,
  shop_name text,
  customer_name text,
  customer_phone text,
  shipping_address_snapshot jsonb,
  delivery_lat numeric,
  delivery_lng numeric,
  delivery_location_name text,
  payment_method text,
  order_created_at timestamptz,
  product_name_snapshot text,
  product_image_url text,
  sku_snapshot text,
  variant_snapshot jsonb,
  quantity integer,
  unit_price numeric,
  line_total numeric,
  vendor_fulfillment_status text,
  tracking_number text,
  tracking_url text,
  vendor_note text,
  vendor_updated_at timestamptz,
  created_at timestamptz,
  order_confirmation_status text,
  total_orders bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  seller_id_value uuid;
  search_value text := NULLIF(pg_catalog.left(pg_catalog.btrim(p_search), 100), '');
  page_size integer := LEAST(48, GREATEST(1, COALESCE(p_limit, 12)));
  page_offset integer := GREATEST(0, COALESCE(p_offset, 0));
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role'
     AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2'
     AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;

  SELECT s.id INTO seller_id_value
  FROM public.seller_profiles AS s
  WHERE s.user_id = (SELECT auth.uid()) AND s.status = 'approved';
  IF seller_id_value IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An approved seller account is required.';
  END IF;
  IF p_status IS NOT NULL AND p_status NOT IN ('pending', 'delivered', 'not_delivered') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid delivery status filter.';
  END IF;

  RETURN QUERY
  WITH matched_orders AS (
    SELECT o.id, o.created_at
    FROM public.order_items AS oi
    JOIN public.orders AS o ON o.id = oi.order_id
    WHERE oi.seller_id = seller_id_value
      AND (
        p_status IS NULL
        OR (p_status = 'pending' AND o.order_status::text IN ('pending', 'confirmed'))
        OR (p_status = 'delivered' AND o.order_status::text = 'delivered')
        OR (p_status = 'not_delivered' AND o.order_status::text NOT IN ('delivered'))
      )
      AND (
        search_value IS NULL
        OR o.order_number ILIKE '%' || search_value || '%'
        OR EXISTS (
          SELECT 1
          FROM public.order_items AS searched_item
          WHERE searched_item.order_id = o.id
            AND searched_item.seller_id = seller_id_value
            AND searched_item.product_name_snapshot ILIKE '%' || search_value || '%'
        )
      )
    GROUP BY o.id, o.created_at
  ),
  paged_orders AS (
    SELECT matched_orders.id, matched_orders.created_at,
           pg_catalog.count(*) OVER () AS total_orders
    FROM matched_orders
    ORDER BY matched_orders.created_at DESC, matched_orders.id DESC
    LIMIT page_size OFFSET page_offset
  )
  SELECT
    oi.id, oi.order_id, o.order_number, seller.shop_name,
    NULL::text, NULL::text, NULL::jsonb, NULL::numeric, NULL::numeric, NULL::text, NULL::text,
    o.created_at, oi.product_name_snapshot,
    (SELECT pi.image_url FROM public.product_images AS pi
     WHERE pi.product_id = oi.product_id
     ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.created_at ASC
     LIMIT 1),
    oi.sku_snapshot, oi.variant_snapshot,
    oi.quantity, oi.unit_price, oi.line_total,
    CASE
      WHEN o.order_status::text IN ('pending', 'confirmed') THEN 'pending'
      WHEN o.order_status::text = 'delivered' THEN 'delivered'
      WHEN o.order_status::text = 'cancelled' THEN 'cancelled'
      ELSE 'processing'
    END,
    NULL::text, NULL::text, NULL::text, oi.vendor_updated_at, oi.created_at,
    o.confirmation_status::text,
    paged.total_orders
  FROM paged_orders AS paged
  JOIN public.orders AS o ON o.id = paged.id
  JOIN public.order_items AS oi ON oi.order_id = o.id AND oi.seller_id = seller_id_value
  JOIN public.seller_profiles AS seller ON seller.id = seller_id_value
  ORDER BY paged.created_at DESC, o.order_number DESC, oi.created_at ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.vendor_order_items_page_v2(integer, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vendor_order_items_page_v2(integer, integer, text, text) TO authenticated, service_role;

-- 3) Atomic admin inventory batch adjustment. All ids and quantities are validated
-- and all target rows locked in stable order before the first update is issued.
CREATE OR REPLACE FUNCTION public.admin_adjust_inventory_batch(
  p_changes jsonb,
  p_note text
)
RETURNS TABLE(affected_count integer, inventory_ids uuid[])
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_change record;
  v_old_quantity integer;
  v_count integer := 0;
  v_rows integer := 0;
  v_ids uuid[] := ARRAY[]::uuid[];
  v_total integer;
  v_distinct integer;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role'
     AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2'
     AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Administrator access is required.';
  END IF;
  IF p_changes IS NULL OR pg_catalog.jsonb_typeof(p_changes) <> 'array' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Provide between 1 and 100 inventory changes.';
  END IF;
  IF pg_catalog.jsonb_array_length(p_changes) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Provide between 1 and 100 inventory changes.';
  END IF;
  IF p_note IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_note)) < 2
     OR pg_catalog.char_length(p_note) > 500 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Provide an inventory reason between 2 and 500 characters.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(p_changes) AS item(value)
    WHERE pg_catalog.jsonb_typeof(item.value) IS DISTINCT FROM 'object'
       OR NOT (item.value ? 'inventory_id')
       OR pg_catalog.jsonb_typeof(item.value -> 'inventory_id') IS DISTINCT FROM 'string'
       OR COALESCE((item.value ->> 'inventory_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', true)
       OR NOT (item.value ? 'quantity')
       OR pg_catalog.jsonb_typeof(item.value -> 'quantity') IS DISTINCT FROM 'number'
       OR CASE
            WHEN pg_catalog.jsonb_typeof(item.value -> 'quantity') = 'number'
            THEN (item.value ->> 'quantity')::numeric < 0
              OR (item.value ->> 'quantity')::numeric <> pg_catalog.trunc((item.value ->> 'quantity')::numeric)
              OR (item.value ->> 'quantity')::numeric > 2147483647
            ELSE false
          END
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Each change needs a valid inventory_id and a non-negative whole-number quantity.';
  END IF;

  SELECT pg_catalog.count(*)::integer,
         pg_catalog.count(DISTINCT (item.value ->> 'inventory_id')::uuid)::integer
  INTO v_total, v_distinct
  FROM pg_catalog.jsonb_array_elements(p_changes) AS item(value);
  IF v_total <> v_distinct THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Duplicate inventory ids are not allowed in one batch.';
  END IF;

  -- Lock and validate every target first. Any missing row aborts before updates begin.
  FOR v_change IN
    SELECT (item.value ->> 'inventory_id')::uuid AS inventory_id,
           (item.value ->> 'quantity')::integer AS quantity
    FROM pg_catalog.jsonb_array_elements(p_changes) AS item(value)
    ORDER BY (item.value ->> 'inventory_id')::uuid
  LOOP
    SELECT pi.quantity INTO v_old_quantity
    FROM public.product_inventory AS pi
    WHERE pi.id = v_change.inventory_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'An inventory record was not found; no stock was changed.';
    END IF;
    v_ids := pg_catalog.array_append(v_ids, v_change.inventory_id);
  END LOOP;

  PERFORM pg_catalog.set_config('paperloom.inventory_movement_type', 'adjustment', true);
  PERFORM pg_catalog.set_config('paperloom.inventory_note', pg_catalog.btrim(p_note), true);

  FOR v_change IN
    SELECT (item.value ->> 'inventory_id')::uuid AS inventory_id,
           (item.value ->> 'quantity')::integer AS quantity
    FROM pg_catalog.jsonb_array_elements(p_changes) AS item(value)
    ORDER BY (item.value ->> 'inventory_id')::uuid
  LOOP
    SELECT pi.quantity INTO v_old_quantity
    FROM public.product_inventory AS pi
    WHERE pi.id = v_change.inventory_id
    FOR UPDATE;

    UPDATE public.product_inventory
    SET quantity = v_change.quantity, updated_at = pg_catalog.now()
    WHERE id = v_change.inventory_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_count := v_count + v_rows;

    -- The existing movement trigger deliberately skips zero deltas. Record an
    -- explicit zero-delta audit movement so every requested row is represented.
    IF v_old_quantity = v_change.quantity THEN
      INSERT INTO public.inventory_movements
        (product_id, variant_id, quantity_delta, movement_type, note, actor_id)
      SELECT pi.product_id, pi.variant_id, 0, 'adjustment'::public.inventory_movement_type,
             pg_catalog.btrim(p_note), (SELECT auth.uid())
      FROM public.product_inventory AS pi
      WHERE pi.id = v_change.inventory_id;
    END IF;
  END LOOP;

  RETURN QUERY SELECT v_count, v_ids;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_adjust_inventory_batch(jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_adjust_inventory_batch(jsonb, text) TO authenticated, service_role;

-- 4) Admin helper for creating a new inventory row with its initial movement note.
-- private.record_inventory_movement() already reads paperloom.inventory_note.
CREATE OR REPLACE FUNCTION public.admin_create_inventory_with_note(
  p_product_id uuid,
  p_variant_id uuid,
  p_quantity integer,
  p_note text,
  p_low_stock_threshold integer DEFAULT 5
)
RETURNS public.product_inventory
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_inventory public.product_inventory;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role'
     AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2'
     AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Administrator access is required.';
  END IF;
  IF p_product_id IS NULL OR p_quantity IS NULL OR p_quantity < 0
     OR p_low_stock_threshold IS NULL OR p_low_stock_threshold < 0
     OR p_note IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_note)) < 2
     OR pg_catalog.char_length(p_note) > 500 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Provide valid stock quantity, low-stock threshold and reason.';
  END IF;

  PERFORM 1 FROM public.products AS p WHERE p.id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Product was not found.';
  END IF;
  IF p_variant_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.product_variants AS pv
    WHERE pv.id = p_variant_id AND pv.product_id = p_product_id
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Selected variant does not belong to this product.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.product_inventory AS pi
    WHERE pi.product_id = p_product_id
      AND pi.variant_id IS NOT DISTINCT FROM p_variant_id
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'An inventory row already exists for this product and variant. Use the stock adjustment action instead.';
  END IF;

  PERFORM pg_catalog.set_config('paperloom.inventory_movement_type', 'initial', true);
  PERFORM pg_catalog.set_config('paperloom.inventory_note', pg_catalog.btrim(p_note), true);

  INSERT INTO public.product_inventory(product_id, variant_id, quantity, low_stock_threshold)
  VALUES (p_product_id, p_variant_id, p_quantity, p_low_stock_threshold)
  RETURNING * INTO v_inventory;

  UPDATE public.products SET track_inventory = true, updated_at = pg_catalog.now()
  WHERE id = p_product_id;

  -- A zero-stock insert is intentionally logged too (the generic trigger skips delta=0).
  IF p_quantity = 0 THEN
    INSERT INTO public.inventory_movements
      (product_id, variant_id, quantity_delta, movement_type, note, actor_id)
    VALUES (p_product_id, p_variant_id, 0, 'initial'::public.inventory_movement_type,
            pg_catalog.btrim(p_note), (SELECT auth.uid()));
  END IF;

  RETURN v_inventory;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_create_inventory_with_note(uuid, uuid, integer, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_inventory_with_note(uuid, uuid, integer, text, integer) TO authenticated, service_role;

-- 5) Prevent duplicate buyer submissions for the same order item and case type.
-- Different case types remain independent; order-level (NULL item) cases are not conflated.
CREATE UNIQUE INDEX IF NOT EXISTS marketplace_cases_buyer_item_type_uidx
ON public.marketplace_cases (buyer_id, order_item_id, case_type)
WHERE order_item_id IS NOT NULL;

-- 6) Accurate unread admin notification count (the list API remains capped at 25).
CREATE INDEX IF NOT EXISTS notifications_unread_user_idx
ON public.notifications (user_id)
WHERE read_at IS NULL;

CREATE OR REPLACE FUNCTION public.admin_unread_notification_count()
RETURNS bigint
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role'
     AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF NOT private.has_role('admin'::public.app_role) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Administrator access is required.';
  END IF;

  RETURN (
    SELECT pg_catalog.count(*)::bigint
    FROM public.notifications AS n
    WHERE n.user_id = (SELECT auth.uid())
      AND n.read_at IS NULL
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_unread_notification_count() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_unread_notification_count() TO authenticated, service_role;

-- 7) Additive checkout wrapper. PostgreSQL cannot change an existing TABLE return
-- signature with CREATE OR REPLACE, so this preserves place_order and adds is_new_order.
-- The advisory lock matches place_order's idempotency lock to classify replays safely.
CREATE OR REPLACE FUNCTION public.place_order_with_result(
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text,
  p_shipping_address jsonb,
  p_items jsonb,
  p_idempotency_key text,
  p_platform text,
  p_customer_note text DEFAULT NULL,
  p_delivery_lat numeric DEFAULT NULL,
  p_delivery_lng numeric DEFAULT NULL,
  p_delivery_location_name text DEFAULT NULL,
  p_delivery_location_captured_at timestamp with time zone DEFAULT NULL
)
RETURNS TABLE(
  order_id uuid,
  order_number text,
  subtotal numeric,
  delivery_fee numeric,
  total numeric,
  is_new_order boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_buyer_id uuid;
  v_existing boolean;
BEGIN
  IF (auth.jwt() ->> 'role') IS DISTINCT FROM 'service_role'
     AND (auth.jwt() ->> 'aal') IS DISTINCT FROM 'aal2'
     AND (private.has_role('admin'::public.app_role) OR private.has_verified_totp_factor()) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'JTBazar authenticator verification is required.';
  END IF;
  IF p_platform IS DISTINCT FROM 'website' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'This checkout endpoint is reserved for the website.';
  END IF;
  v_buyer_id := (SELECT auth.uid());
  IF v_buyer_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Sign in before placing an order.';
  END IF;
  IF p_idempotency_key IS NULL
     OR pg_catalog.char_length(pg_catalog.btrim(p_idempotency_key)) NOT BETWEEN 8 AND 120 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'A valid checkout key is required.';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_buyer_id::text || ':' || pg_catalog.btrim(p_idempotency_key), 0)
  );
  SELECT EXISTS (
    SELECT 1 FROM public.orders AS o
    WHERE o.customer_id = v_buyer_id
      AND o.idempotency_key = pg_catalog.btrim(p_idempotency_key)
  ) INTO v_existing;

  RETURN QUERY
  SELECT placed.order_id, placed.order_number, placed.subtotal, placed.delivery_fee,
         placed.total, NOT v_existing
  FROM public.place_order(
    p_customer_name, p_customer_phone, p_customer_email, p_shipping_address,
    p_items, p_idempotency_key, p_platform, p_customer_note, p_delivery_lat,
    p_delivery_lng, p_delivery_location_name, p_delivery_location_captured_at
  ) AS placed;
END;
$function$;

REVOKE ALL ON FUNCTION public.place_order_with_result(text, text, text, jsonb, jsonb, text, text, text, numeric, numeric, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_order_with_result(text, text, text, jsonb, jsonb, text, text, text, numeric, numeric, text, timestamptz) TO authenticated, service_role;

COMMIT;
