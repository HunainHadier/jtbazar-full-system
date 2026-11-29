-- Prevent accidental deletion when an object is still referenced by another row/field.
-- Cover all Storage-backed media/document columns in the live schema.

create or replace function public.storage_ref_matches(
  p_value text,
  p_default_bucket text,
  p_target_bucket text,
  p_target_path text,
  p_product_id text default null,
  p_infer_product_bucket boolean default false
) returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_bucket text := p_default_bucket;
  v_path text := btrim(coalesce(p_value,''));
  v_match text[];
  v_segments text[];
begin
  if v_path = '' then return false; end if;
  v_match := regexp_match(v_path, '/storage/v1/object/(?:public|sign|authenticated)/([^/]+)/(.+)$');
  if v_match is not null then
    v_bucket := v_match[1];
    v_path := v_match[2];
  elsif v_path ~* '^https?://' then
    return false;
  elsif p_infer_product_bucket and p_product_id is not null then
    v_segments := string_to_array(v_path,'/');
    if (v_segments[1] = p_product_id and coalesce(array_length(v_segments,1),0) >= 3)
       or v_segments[2] = p_product_id then
      v_bucket := 'product-images';
    else
      v_bucket := 'product-drafts';
    end if;
  end if;
  return v_bucket = p_target_bucket and v_path = p_target_path;
end;
$$;

create or replace function public.storage_object_is_referenced(p_bucket text, p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists(select 1 from public.product_images pi
      where public.storage_ref_matches(pi.storage_path,'product-drafts',p_bucket,p_path,pi.product_id::text,true)
         or public.storage_ref_matches(pi.image_url,'product-images',p_bucket,p_path))
    or exists(select 1 from public.product_variants pv
      where public.storage_ref_matches(pv.image_url,'product-images',p_bucket,p_path))
    or exists(select 1 from public.product_videos v
      where public.storage_ref_matches(v.storage_path,'product-videos',p_bucket,p_path)
         or public.storage_ref_matches(v.video_url,'product-videos',p_bucket,p_path))
    or exists(select 1 from public.promotions p
      where public.storage_ref_matches(p.banner_image_url,'shop-images',p_bucket,p_path)
         or exists(select 1 from unnest(coalesce(p.banner_image_urls, array[]::text[])) u(value)
           where public.storage_ref_matches(u.value,'shop-images',p_bucket,p_path)))
    or exists(select 1 from public.homepage_heroes h
      where public.storage_ref_matches(h.image_url,'product-images',p_bucket,p_path)
         or public.storage_ref_matches(h.mobile_image_url,'product-images',p_bucket,p_path))
    or exists(select 1 from public.categories c
      where public.storage_ref_matches(c.image_url,'product-images',p_bucket,p_path))
    or exists(select 1 from public.profiles p
      where public.storage_ref_matches(p.avatar_url,'customer-avatars',p_bucket,p_path))
    or exists(select 1 from public.seller_profiles s
      where public.storage_ref_matches(s.shop_image_url,'shop-images',p_bucket,p_path)
         or public.storage_ref_matches(s.document_path,'vendor-documents',p_bucket,p_path)
         or public.storage_ref_matches(s.cnic_front_path,'vendor-documents',p_bucket,p_path)
         or public.storage_ref_matches(s.cnic_back_path,'vendor-documents',p_bucket,p_path))
    or exists(select 1 from public.driver_applications d
      where public.storage_ref_matches(d.cnic_front_path,'driver-documents',p_bucket,p_path)
         or public.storage_ref_matches(d.cnic_back_path,'driver-documents',p_bucket,p_path)
         or public.storage_ref_matches(d.vehicle_plate_image_path,'driver-documents',p_bucket,p_path))
    or exists(select 1 from public.driver_assignments d
      where public.storage_ref_matches(d.delivery_proof_path,'delivery-proofs',p_bucket,p_path))
    or exists(select 1 from public.manual_order_driver_assignments d
      where public.storage_ref_matches(d.delivery_proof_path,'delivery-proofs',p_bucket,p_path))
    or exists(select 1 from public.marketplace_cases c
      where public.storage_ref_matches(c.evidence_path,'complaint-evidence',p_bucket,p_path))
    or exists(select 1 from public.notifications n
      where public.storage_ref_matches(n.image_url,'product-images',p_bucket,p_path));
$$;

create or replace function public.queue_storage_cleanup_ref(
  p_value text,
  p_default_bucket text,
  p_source_table text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bucket text;
  v_path text;
  v_match text[];
begin
  if p_value is null or btrim(p_value) = '' then return; end if;
  v_bucket := p_default_bucket;
  v_path := btrim(p_value);

  v_match := regexp_match(v_path, '/storage/v1/object/(?:public|sign|authenticated)/([^/]+)/(.+)$');
  if v_match is not null then
    v_bucket := v_match[1];
    v_path := v_match[2];
  elsif v_path ~* '^https?://' then
    return;
  end if;

  if v_bucket not in (
    'product-images','product-drafts','product-videos','shop-images',
    'customer-avatars','vendor-documents','complaint-evidence','driver-documents','delivery-proofs','public-media'
  ) then return; end if;
  if v_path = '' or v_path like '%..%' then return; end if;
  if public.storage_object_is_referenced(v_bucket,v_path) then return; end if;

  insert into public.storage_cleanup_queue(bucket_id, object_path, source_table)
  values (v_bucket, v_path, p_source_table)
  on conflict (bucket_id, object_path) where status <> 'completed' do nothing;
end;
$$;

drop trigger if exists storage_cleanup_driver_applications on public.driver_applications;
create trigger storage_cleanup_driver_applications
after update or delete on public.driver_applications
for each row execute function public.enqueue_old_storage_refs(
  'cnic_front_path','driver-documents',
  'cnic_back_path','driver-documents',
  'vehicle_plate_image_path','driver-documents'
);

drop trigger if exists storage_cleanup_driver_assignments on public.driver_assignments;
create trigger storage_cleanup_driver_assignments
after update or delete on public.driver_assignments
for each row execute function public.enqueue_old_storage_refs('delivery_proof_path','delivery-proofs');

drop trigger if exists storage_cleanup_manual_driver_assignments on public.manual_order_driver_assignments;
create trigger storage_cleanup_manual_driver_assignments
after update or delete on public.manual_order_driver_assignments
for each row execute function public.enqueue_old_storage_refs('delivery_proof_path','delivery-proofs');

drop trigger if exists storage_cleanup_marketplace_cases on public.marketplace_cases;
create trigger storage_cleanup_marketplace_cases
after update or delete on public.marketplace_cases
for each row execute function public.enqueue_old_storage_refs('evidence_path','complaint-evidence');

drop trigger if exists storage_cleanup_notifications on public.notifications;
create trigger storage_cleanup_notifications
after update or delete on public.notifications
for each row execute function public.enqueue_old_storage_refs('image_url','product-images');

revoke all on function public.storage_ref_matches(text,text,text,text,text,boolean) from public, anon, authenticated;
revoke all on function public.storage_object_is_referenced(text,text) from public, anon, authenticated;
