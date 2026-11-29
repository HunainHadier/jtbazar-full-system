-- Catch files uploaded successfully but never attached to a database row
-- (for example, a user closes the form or a save fails). Only sweep objects
-- created after this lifecycle was enabled, with a 24-hour grace period.

create table if not exists public.storage_cleanup_config (
  singleton boolean primary key default true check (singleton),
  cleanup_started_at timestamptz not null default now(),
  last_orphan_sweep_at timestamptz
);
insert into public.storage_cleanup_config(singleton)
values (true)
on conflict (singleton) do nothing;

alter table public.storage_cleanup_config enable row level security;
revoke all on public.storage_cleanup_config from public, anon, authenticated;
grant select, insert, update, delete on public.storage_cleanup_config to service_role;

create or replace function public.enqueue_unreferenced_storage_objects(p_limit integer default 500)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_config public.storage_cleanup_config;
  v_added integer := 0;
begin
  if (auth.jwt() ->> 'role') is distinct from 'service_role' then
    raise exception using errcode='42501', message='Service role is required.';
  end if;

  select * into v_config
  from public.storage_cleanup_config
  where singleton = true
  for update;

  if not found then return 0; end if;
  if v_config.last_orphan_sweep_at is not null
     and v_config.last_orphan_sweep_at > now() - interval '1 hour' then
    return 0;
  end if;

  update public.storage_cleanup_config
  set last_orphan_sweep_at = now()
  where singleton = true;

  insert into public.storage_cleanup_queue(bucket_id, object_path, source_table)
  select o.bucket_id, o.name, 'orphan_sweep'
  from storage.objects o
  where o.bucket_id in ('product-images','product-drafts','product-videos','shop-images','customer-avatars')
    and o.created_at >= v_config.cleanup_started_at
    and o.created_at < now() - interval '24 hours'
    and not public.storage_object_is_referenced(o.bucket_id,o.name)
  order by o.created_at
  limit greatest(1, least(coalesce(p_limit,500),2000))
  on conflict (bucket_id, object_path) where status <> 'completed' do nothing;

  get diagnostics v_added = row_count;
  return v_added;
end;
$$;

revoke all on function public.enqueue_unreferenced_storage_objects(integer) from public, anon, authenticated;
grant execute on function public.enqueue_unreferenced_storage_objects(integer) to service_role;
