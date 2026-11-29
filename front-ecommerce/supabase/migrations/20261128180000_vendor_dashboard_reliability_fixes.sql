create policy promotions_vendor_update_own
on public.promotions
for update
to authenticated
using (
  seller_id is not null
  and is_platform_wide = false
  and exists (
    select 1
    from public.seller_profiles s
    where s.id = promotions.seller_id
      and s.user_id = (select auth.uid())
      and s.status = 'approved'
      and coalesce(s.vendor_locked, false) = false
  )
)
with check (
  seller_id is not null
  and is_platform_wide = false
  and status = 'pending_review'
  and target_platform = 'website'
  and campaign_type = 'banner'
  and show_on_launch = false
  and display_position in ('shop_top', 'shop_before_products', 'shop_after_products')
  and exists (
    select 1
    from public.seller_profiles s
    where s.id = promotions.seller_id
      and s.user_id = (select auth.uid())
      and s.status = 'approved'
      and coalesce(s.vendor_locked, false) = false
  )
);

create or replace function public.vendor_set_product_inventory_bulk(
  p_product_id uuid,
  p_changes jsonb,
  p_note text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_seller_id uuid;
  v_existing public.product_inventory;
  v_saved public.product_inventory;
  v_item jsonb;
  v_variant_id uuid;
  v_quantity integer;
  v_old_quantity integer;
  v_count integer := 0;
begin
  if (select auth.uid()) is null then
    raise exception using errcode = '42501', message = 'Sign in to manage product inventory.';
  end if;

  if (auth.jwt() ->> 'role') is distinct from 'service_role'
     and (auth.jwt() ->> 'aal') is distinct from 'aal2'
     and (private.has_role('admin'::public.app_role) or private.has_verified_totp_factor()) then
    raise exception using errcode = '42501', message = 'JTBazar authenticator verification is required.';
  end if;

  if jsonb_typeof(coalesce(p_changes, 'null'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p_changes, '[]'::jsonb)) < 1
     or jsonb_array_length(coalesce(p_changes, '[]'::jsonb)) > 100
     or char_length(btrim(coalesce(p_note, ''))) < 2 then
    raise exception using errcode = '22023', message = 'Provide 1–100 valid stock changes and an adjustment reason.';
  end if;

  select s.id into v_seller_id
  from public.seller_profiles s
  where s.user_id = (select auth.uid())
    and s.status = 'approved'
    and coalesce(s.vendor_locked, false) = false
  for share;

  if not found then
    raise exception using errcode = '42501', message = 'An unlocked, approved seller account is required.';
  end if;

  perform 1
  from public.products p
  where p.id = p_product_id and p.seller_id = v_seller_id
  for update;

  if not found then
    raise exception using errcode = '42501', message = 'You can only update stock for your own products.';
  end if;

  for v_item in
    select value from jsonb_array_elements(p_changes)
  loop
    begin
      v_variant_id := nullif(v_item ->> 'variant_id', '')::uuid;
      v_quantity := (v_item ->> 'quantity')::integer;
    exception when others then
      raise exception using errcode = '22023', message = 'Each stock change needs a valid variant ID and whole-number quantity.';
    end;

    if v_quantity is null or v_quantity < 0 then
      raise exception using errcode = '22023', message = 'Stock quantities must be whole numbers of zero or more.';
    end if;

    if v_variant_id is not null and not exists (
      select 1 from public.product_variants pv
      where pv.id = v_variant_id and pv.product_id = p_product_id
    ) then
      raise exception using errcode = '42501', message = 'A selected variant does not belong to this product.';
    end if;

    select * into v_existing
    from public.product_inventory pi
    where pi.product_id = p_product_id
      and pi.variant_id is not distinct from v_variant_id
    for update;

    if found then
      v_old_quantity := v_existing.quantity;
      update public.product_inventory
      set quantity = v_quantity, updated_at = now()
      where id = v_existing.id
      returning * into v_saved;
    else
      v_old_quantity := 0;
      insert into public.product_inventory(product_id, variant_id, quantity, low_stock_threshold)
      values (p_product_id, v_variant_id, v_quantity, 5)
      returning * into v_saved;
    end if;

    if v_quantity <> v_old_quantity or v_existing.id is null then
      insert into public.inventory_movements(product_id, variant_id, quantity_delta, movement_type, note, actor_id)
      values (p_product_id, v_variant_id, v_quantity - v_old_quantity, 'adjustment', btrim(p_note), (select auth.uid()));
    end if;

    v_count := v_count + 1;
    v_existing := null;
  end loop;

  update public.products
  set track_inventory = true, updated_at = now()
  where id = p_product_id;

  return v_count;
end;
$function$;

revoke all on function public.vendor_set_product_inventory_bulk(uuid, jsonb, text) from public, anon;
grant execute on function public.vendor_set_product_inventory_bulk(uuid, jsonb, text) to authenticated;

do $publication$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'notifications'
     ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$publication$;