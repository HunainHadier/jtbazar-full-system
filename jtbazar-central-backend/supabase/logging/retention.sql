-- Optional retention helper for public.system_logs.
--
-- This file is NOT applied automatically. It defines a function but deletes
-- nothing until an operator schedules or calls it explicitly. Review the
-- retention window with the project owner first.

create or replace function public.prune_system_logs(retain_days integer default 90)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_count integer;
begin
  if retain_days is null or retain_days < 7 then
    raise exception 'retain_days must be at least 7';
  end if;

  delete from public.system_logs
  where occurred_at < now() - make_interval(days => retain_days);

  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke all on function public.prune_system_logs(integer) from public, anon, authenticated;
grant execute on function public.prune_system_logs(integer) to service_role;

-- Example: run nightly at 03:00 UTC when pg_cron is available.
-- select cron.schedule('prune-system-logs', '0 3 * * *', $$select public.prune_system_logs(90)$$);
