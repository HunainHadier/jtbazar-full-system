-- Reliable Storage cleanup for every client (web, admin, vendor dashboard and Android app).
-- Database triggers enqueue old object references on DELETE and on image/file replacement.
-- A scheduled Edge Function removes queued objects with service-role credentials and retries failures.

create table if not exists public.storage_cleanup_queue (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null,
  object_path text not null,
  source_table text not null,
  status text not null default 'pending' check (status in ('pending','processing','failed','completed')),
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

create unique index if not exists storage_cleanup_queue_active_object_uidx
  on public.storage_cleanup_queue(bucket_id, object_path)
  where status <> 'completed';
create index if not exists storage_cleanup_queue_pending_idx
  on public.storage_cleanup_queue(status, created_at)
  where status in ('pending','failed','processing');

alter table public.storage_cleanup_queue enable row level security;
revoke all on public.storage_cleanup_queue from public, anon, authenticated;
grant select, insert, update, delete on public.storage_cleanup_queue to service_role;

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
    -- Unknown/external URLs are never treated as Storage objects.
    return;
  end if;

  if v_bucket not in (
    'product-images','product-drafts','product-videos','shop-images',
    'customer-avatars','vendor-documents','complaint-evidence','driver-documents'
  ) then return; end if;
  if v_path = '' or v_path like '%..%' then return; end if;

  insert into public.storage_cleanup_queue(bucket_id, object_path, source_table)
  values (v_bucket, v_path, p_source_table)
  on conflict (bucket_id, object_path) where status <> 'completed' do nothing;
end;
$$;

create or replace function public.enqueue_old_storage_refs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_col text;
  v_bucket text;
  v_old_value jsonb;
  v_new_value jsonb;
  v_item jsonb;
  v_resolved_bucket text;
  v_segments text[];
  v_product_id text;
  v_is_delete boolean := (TG_OP = 'DELETE');
  i integer;
begin
  if not v_is_delete then
    v_old := to_jsonb(OLD);
    v_new := to_jsonb(NEW);
  else
    v_old := to_jsonb(OLD);
    v_new := '{}'::jsonb;
  end if;

  i := 0;
  while i < TG_NARGS loop
    v_col := TG_ARGV[i];
    v_bucket := TG_ARGV[i+1];
    v_old_value := v_old -> v_col;
    v_new_value := v_new -> v_col;
    v_resolved_bucket := v_bucket;
    v_product_id := v_old ->> 'product_id';

    if v_old_value is not null and v_old_value <> 'null'::jsonb
       and (v_is_delete or v_old_value is distinct from v_new_value) then
      if jsonb_typeof(v_old_value) = 'array' then
        for v_item in select value from jsonb_array_elements(v_old_value)
        loop
          if jsonb_typeof(v_item) = 'string' then
            perform public.queue_storage_cleanup_ref(v_item #>> '{}', v_resolved_bucket, TG_TABLE_NAME);
          end if;
        end loop;
      elsif jsonb_typeof(v_old_value) = 'string' then
        if TG_TABLE_NAME = 'product_images' and v_col = 'storage_path' then
          v_segments := string_to_array(v_old_value #>> '{}', '/');
          if (v_segments[1] = v_product_id and coalesce(array_length(v_segments,1),0) >= 3)
             or v_segments[2] = v_product_id then
            v_resolved_bucket := 'product-images';
          else
            v_resolved_bucket := 'product-drafts';
          end if;
        end if;
        perform public.queue_storage_cleanup_ref(v_old_value #>> '{}', v_resolved_bucket, TG_TABLE_NAME);
      end if;
    end if;
    i := i + 2;
  end loop;

  if v_is_delete then return OLD; end if;
  return NEW;
end;
$$;

drop trigger if exists storage_cleanup_product_images on public.product_images;
create trigger storage_cleanup_product_images
after update or delete on public.product_images
for each row execute function public.enqueue_old_storage_refs('storage_path','product-images','image_url','product-images');

drop trigger if exists storage_cleanup_product_variants on public.product_variants;
create trigger storage_cleanup_product_variants
after update or delete on public.product_variants
for each row execute function public.enqueue_old_storage_refs('image_url','product-images');

drop trigger if exists storage_cleanup_product_videos on public.product_videos;
create trigger storage_cleanup_product_videos
after update or delete on public.product_videos
for each row execute function public.enqueue_old_storage_refs('storage_path','product-videos','video_url','product-videos');

drop trigger if exists storage_cleanup_promotions on public.promotions;
create trigger storage_cleanup_promotions
after update or delete on public.promotions
for each row execute function public.enqueue_old_storage_refs('banner_image_url','shop-images','banner_image_urls','shop-images');

drop trigger if exists storage_cleanup_homepage_heroes on public.homepage_heroes;
create trigger storage_cleanup_homepage_heroes
after update or delete on public.homepage_heroes
for each row execute function public.enqueue_old_storage_refs('image_url','product-images','mobile_image_url','product-images');

drop trigger if exists storage_cleanup_categories on public.categories;
create trigger storage_cleanup_categories
after update or delete on public.categories
for each row execute function public.enqueue_old_storage_refs('image_url','product-images');

drop trigger if exists storage_cleanup_profiles on public.profiles;
create trigger storage_cleanup_profiles
after update or delete on public.profiles
for each row execute function public.enqueue_old_storage_refs('avatar_url','customer-avatars');

drop trigger if exists storage_cleanup_seller_profiles on public.seller_profiles;
create trigger storage_cleanup_seller_profiles
after update or delete on public.seller_profiles
for each row execute function public.enqueue_old_storage_refs(
  'shop_image_url','shop-images',
  'document_path','vendor-documents',
  'cnic_front_path','vendor-documents',
  'cnic_back_path','vendor-documents'
);

create or replace function public.claim_storage_cleanup_batch(p_limit integer default 100)
returns table(queue_id uuid, bucket_id text, object_path text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (auth.jwt() ->> 'role') <> 'service_role' then
    raise exception using errcode='42501', message='Service role is required.';
  end if;
  return query
  with candidates as (
    select q.id
    from public.storage_cleanup_queue q
    where q.attempts < 12
      and (q.status in ('pending','failed')
        or (q.status='processing' and q.updated_at < now() - interval '10 minutes'))
    order by q.created_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit,100),500))
  )
  update public.storage_cleanup_queue q
  set status='processing', attempts=q.attempts+1, updated_at=now(), last_error=null
  from candidates c
  where q.id=c.id
  returning q.id, q.bucket_id, q.object_path;
end;
$$;

create or replace function public.complete_storage_cleanup_item(
  p_queue_id uuid,
  p_success boolean,
  p_error text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (auth.jwt() ->> 'role') <> 'service_role' then
    raise exception using errcode='42501', message='Service role is required.';
  end if;
  update public.storage_cleanup_queue
  set status=case when p_success then 'completed' else 'failed' end,
      last_error=case when p_success then null else left(coalesce(p_error,'Storage deletion failed'),500) end,
      completed_at=case when p_success then now() else null end,
      updated_at=now()
  where id=p_queue_id;
end;
$$;

revoke all on function public.queue_storage_cleanup_ref(text,text,text) from public, anon, authenticated;
revoke all on function public.enqueue_old_storage_refs() from public, anon, authenticated;
revoke all on function public.claim_storage_cleanup_batch(integer) from public, anon, authenticated;
revoke all on function public.complete_storage_cleanup_item(uuid,boolean,text) from public, anon, authenticated;
grant execute on function public.claim_storage_cleanup_batch(integer) to service_role;
grant execute on function public.complete_storage_cleanup_item(uuid,boolean,text) to service_role;

do $$
begin
  if not exists(select 1 from cron.job where jobname='jtbazar-storage-cleanup-every-5-minutes') then
    perform cron.schedule(
      'jtbazar-storage-cleanup-every-5-minutes',
      '*/5 * * * *',
      $job$
        select net.http_post(
          url:=(select decrypted_secret from vault.decrypted_secrets where name='jtbazar_project_url')||'/functions/v1/storage-cleanup',
          headers:=jsonb_build_object(
            'Content-Type','application/json',
            'apikey',(select decrypted_secret from vault.decrypted_secrets where name='jtbazar_publishable_key'),
            'x-cron-token',(select decrypted_secret from vault.decrypted_secrets where name='vendor_cnic_retention_cron_token')
          ),
          body:=jsonb_build_object('source','pg_cron')
        );
      $job$
    );
  end if;
end $$;
