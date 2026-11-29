# Audit Progress

**Started:** 2026-11-29  
**Mode:** AUDIT ONLY. No source, schema, migration, config or deployment changes.  
**Audit output root:** `E:\Personal doc\jtbazar-central-backend\docs\audit\`  
**Required input `/docs/ARCHITECTURE.md`:** searched recursively under `E:\Personal doc`; not found. This is recorded in `13-infra-compliance.md` as `[NOT-VERIFIED]` / missing input.

## Stage plan

- [x] A — Inventory, scripts, env, run checks → `01-inventory.md` (saved; safe typechecks run, artifact-writing checks skipped with reasons)
- [x] B — Supabase leftovers → `02-supabase-leftovers.md` (saved; Android remains fully Supabase-backed)
- [x] C — Database / Prisma vs MySQL → `03-database.md` (saved; safe Prisma checks run)
- [x] D — API map → `04-api-map.md` (saved; 266 endpoints mapped)
- [x] E — Authorization + negative tests → `05-authorization.md` (saved; 144 RLS policies / 120 RPC functions extracted; HTTP/DB negative probes `[NOT-VERIFIED]`)
- [x] F — Business logic from SQL functions → `06-business-logic.md` (saved; existing Vitest suite run: 14 files / 105 tests passed)
- [x] G — Feature matrix → `feature-matrix.csv` (saved; 41 rows)
- [x] H — E2E scripts/results on isolated test DB → `e2e-results.md` (saved; all flows `[NOT-VERIFIED]` because no isolated seeded test DB exists; scripts saved under `scripts/`)
- [x] I — Status machines → `07-status-machines.md` (saved)
- [x] J — Money → `08-money.md` (saved)
- [x] K — Security → `09-security.md` (saved)
- [x] L — Code quality → `10-quality.md` (saved)
- [x] M — Business-rule gap analysis → `11-rules-gap.md` (saved)
- [x] N — Infrastructure compliance → `13-infra-compliance.md` (saved; `/docs/ARCHITECTURE.md` missing, no MySQL backup/restore procedure found)
- [x] Fix plan → `12-fix-plan.md` (saved)
- [x] Owner questions → `99-questions.md` (saved)
- [x] Ranked summary → `00-summary.md` (saved; top 25 issues ranked by severity, all tagged with file:line evidence)

## Completed stage notes

- Stage K/L/M `[READ-ONLY]` static audit saved. Highest-severity reported issues include refresh-to-`aal2` elevation, recovery-OTP password change path, public `/files` exposure of private buckets, localStorage token storage, and checkout commission snapshot omission. Runtime probes were not run and are tagged `[NOT-VERIFIED]`.
- `11-rules-gap.md` and `99-questions.md` were corrected to use the nine business rules supplied directly in the audit request; the earlier PDF-based inferred mapping was removed. No source code was changed.

## Completed stage notes

- Stage C/I/J `[VERIFIED-BY-RUNNING]`: `npm run prisma:validate`, `npm run prisma:migrate:status`, and `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` passed against configured local dev DB; no schema changes were made. `SHOW CREATE TABLE` and `prisma db pull` were intentionally not run (no separate test DB; `db pull` writes schema).

## Safety constraints

- No install/build command may be run if it creates `node_modules`, `dist`, `tsbuildinfo`, or lockfiles outside `docs/audit/`. Such checks are reported with exact reason as `[NOT-VERIFIED]`.
- No real DB data may be read or modified. A separate test DB must be used for runtime verification; if unavailable, runtime stages are marked `[NOT-VERIFIED]`.
- Every finding must include a file path and line number, and a verification tag.
