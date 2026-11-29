# JTBazar Supabase snapshot — current completeness status

Source production project: `xrrhbnnzjqkqnqdvayjw` (PostgreSQL 17.11). Development project reference: `emepdqojkxgmyhslxrhx`.

## Honest status: NOT a complete database clone yet

This folder now contains a catalog-generated schema reference and the source code for all 9 active production Edge Functions. It is still **not a verified, restorable full backup**.

### Included
- `schema.sql`: catalog-generated DDL snapshot for 60 custom tables, 8 enums, 453 constraints, 163 indexes, 223 functions, 129 triggers, 204 RLS policies, and 1,349 grants.
- `manifest.json`: 237 applied production migration-history records (versions/names only; not SQL bodies).
- `storage-buckets.json`: 10 Storage bucket configurations; no stored files or object rows.
- `functions/`: source for all 9 active production Edge Functions.
- `edge-functions-manifest.json`: hosted function versions and JWT verification flags.
- `config.toml`: local CLI project configuration set to the separate development project.

### Missing / not yet verified
1. **Actual table data:** no production rows are included. Products, categories, settings, orders, vendors, customers, etc. are not copied.
2. **Canonical SQL dump:** `schema.sql` was assembled from catalog metadata; it has not passed a clean restore test and is not a substitute for `supabase db dump`.
3. **Original migration SQL:** production has 237 applied migration-history records. The accessible frontend repository currently contains 145 migration SQL files, and only 38 match the live history by exact version+filename. The remaining history entries cannot safely be reconstructed from the migration-history table alone. Do not blindly replay these files as a canonical migration set.
4. **Supabase platform configuration:** Auth provider/SMTP settings, JWT/API secrets, Vault values, Realtime publication settings, scheduled jobs, webhooks, and other project-level settings need separate review/configuration.
5. **Storage file objects:** only bucket metadata is included; actual uploaded product images, vendor documents, and other objects are not copied.
6. **Restore verification:** no restore has been run against the development project.

## Sensitive-data rules
No production customer/vendor/order rows, addresses, CNIC documents, auth passwords/hashes, sessions, refresh tokens, OTP values, production service-role keys, SMTP passwords, Firebase service-account credentials, or other production secrets are stored in this repository. Edge Function code reads secrets from environment variables; only variable names are documented.

Do not place a raw production data dump in Git history, even for a private repository. Keep any authorized full-data backup in encrypted, access-controlled storage. Use synthetic or anonymized data for ordinary development wherever possible.

## Canonical backup/restore path
Supabase documents `supabase db dump` as a CLI wrapper around `pg_dump` with Supabase-specific filtering. A proper backup requires authenticated database connectivity and separate handling for schema, data, roles, platform configuration, Edge Functions, and Storage objects. The connected database tools used for this snapshot do not expose a binary/full-database export or a way to write a backup directly onto the user's computer.

Use the official guides:
- https://supabase.com/docs/reference/cli/supabase-db-dump
- https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore

Production has only been read. No production writes, migrations, or deployments were performed. Existing Admin Dashboard application files were not modified.
