# Supabase operational logging

This folder prepares an **isolated, non-authoritative** logging sink in Supabase.
The MySQL/Prisma application remains the single source of truth for all business
data. Supabase only receives operational events and can disappear without
affecting orders, auth, payments, notifications or admin actions.

## Safety model

- Disabled by default (`SUPABASE_LOGGING_ENABLED=false`). When disabled the
  backend does not create timers, open sockets or make network calls for logs.
- Writes happen only from the Node backend using the service-role key. The key
  is never exposed to any frontend or bundled anywhere.
- `logEvent()` is fire-and-forget: it enqueues in memory and returns. Failures,
  timeouts and retries never propagate into a request or worker.
- Metadata is bounded and sanitized: passwords, tokens, cookies, authorization
  headers, OTPs, card data and email addresses are removed/redacted.
- The queue is bounded. When full, the oldest record is dropped and counted.
- Delivery is retried with exponential backoff, up to a fixed attempt limit.
- Duplicate event keys are ignored by a unique `dedupe_key` and PostgREST's
  `resolution=ignore-duplicates` preference.

## Manual setup (not run by the agent)

1. Confirm the target project with the owner. The intended project is
   `aegkwgkljwystgvxzpkk`, but no credentials were verified locally.
2. Open the Supabase SQL editor and apply
   `migrations/20261202000000_system_logs.sql`.
3. Optionally review and apply `retention.sql`, then schedule
   `prune_system_logs(90)` if a retention policy is agreed.
4. Add the server-side values to the backend `.env` (never to a frontend):

   ```dotenv
   SUPABASE_LOGGING_ENABLED=true
   SUPABASE_URL=https://<project-ref>.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=<server-side-service-role-key>
   SUPABASE_LOGGING_TABLE=system_logs
   ```

5. Restart the backend. It writes to
   `POST {SUPABASE_URL}/rest/v1/system_logs?on_conflict=dedupe_key`.

## Verifying

- With logging disabled: no requests are made and `loggingEnabled()` is false.
- With logging enabled: trigger a login or a 5xx response and confirm rows in
  `public.system_logs`.
- Simulate an outage by pointing `SUPABASE_URL` at an unreachable host: the
  application must keep serving requests normally while local warnings are
  emitted.

## Rollback

Stopping all writes requires only `SUPABASE_LOGGING_ENABLED=false` and a restart.
Dropping the table is optional and removes historical logs; it does not touch
the MySQL application.
