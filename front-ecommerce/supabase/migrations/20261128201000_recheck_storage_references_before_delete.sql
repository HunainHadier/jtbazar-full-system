create or replace function public.claim_storage_cleanup_batch(p_limit integer default 100)
returns table(queue_id uuid, bucket_id text, object_path text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (auth.jwt() ->> 'role') is distinct from 'service_role' then
    raise exception using errcode='42501', message='Service role is required.';
  end if;

  -- A reference may have been re-added after it was queued. Re-check at
  -- execution time so an old cleanup job can never remove a live asset.
  update public.storage_cleanup_queue q
  set status='completed',
      last_error='Skipped: object is still referenced by live data.',
      completed_at=now(),
      updated_at=now()
  where q.status in ('pending','failed','processing')
    and public.storage_object_is_referenced(q.bucket_id,q.object_path);

  return query
  with candidates as (
    select q.id
    from public.storage_cleanup_queue q
    where q.attempts < 12
      and (q.status in ('pending','failed')
        or (q.status='processing' and q.updated_at < now() - interval '10 minutes'))
      and not public.storage_object_is_referenced(q.bucket_id,q.object_path)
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

revoke all on function public.claim_storage_cleanup_batch(integer) from public, anon, authenticated;
grant execute on function public.claim_storage_cleanup_batch(integer) to service_role;
