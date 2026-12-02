-- Dedicated, non-authoritative operational logging for JTBazar.
--
-- This migration is intentionally isolated from the MySQL/Prisma application
-- schema. Nothing in the business application reads these rows; they exist for
-- operational visibility and incident forensics only.
--
-- Apply manually in the Supabase SQL editor (or `supabase db push`) after the
-- project owner has approved the target project. Do not run automatically from
-- the backend.

create extension if not exists pgcrypto;

create table if not exists public.system_logs (
  id           uuid primary key default gen_random_uuid(),
  occurred_at  timestamptz not null default now(),
  category     text not null,
  event_type   text not null,
  severity     text not null default 'info',
  source       text not null,
  environment  text not null,
  actor_type   text,
  actor_id     text,
  trace_id     text,
  entity_type  text,
  entity_id    text,
  action       text,
  status       text,
  duration_ms  integer,
  dedupe_key   text not null,
  metadata     jsonb not null default '{}'::jsonb,
  ingested_at  timestamptz not null default now(),

  constraint system_logs_category_check check (
    category in ('auth', 'audit', 'email', 'notification', 'error', 'integration', 'analytics', 'job')
  ),
  constraint system_logs_severity_check check (
    severity in ('debug', 'info', 'warn', 'error', 'critical')
  ),
  constraint system_logs_event_type_check check (
    event_type ~ '^[a-z0-9][a-z0-9_.:-]{2,119}$'
  ),
  constraint system_logs_duration_check check (duration_ms is null or duration_ms >= 0),
  constraint system_logs_dedupe_key_key unique (dedupe_key)
);

comment on table public.system_logs is
  'Non-authoritative operational logs written by the JTBazar backend. Never a source of truth for business data.';

-- Query access patterns used by operators/incident review.
create index if not exists system_logs_occurred_at_idx
  on public.system_logs (occurred_at desc);
create index if not exists system_logs_category_occurred_at_idx
  on public.system_logs (category, occurred_at desc);
create index if not exists system_logs_severity_occurred_at_idx
  on public.system_logs (severity, occurred_at desc);
create index if not exists system_logs_event_type_occurred_at_idx
  on public.system_logs (event_type, occurred_at desc);
create index if not exists system_logs_actor_id_idx
  on public.system_logs (actor_id) where actor_id is not null;
create index if not exists system_logs_trace_id_idx
  on public.system_logs (trace_id) where trace_id is not null;
create index if not exists system_logs_entity_idx
  on public.system_logs (entity_type, entity_id)
  where entity_type is not null and entity_id is not null;

-- Least privilege: only the server-side service role may write. Anon and
-- authenticated browser/client roles get no access at all. The backend uses the
-- service-role key exclusively on the server; it is never shipped to a client.
alter table public.system_logs enable row level security;
alter table public.system_logs force row level security;

revoke all on table public.system_logs from anon, authenticated;
grant select, insert on table public.system_logs to service_role;

-- Deliberately no RLS policies are created for anon/authenticated. The service
-- role bypasses RLS, so it can insert and read; every other role is denied.
