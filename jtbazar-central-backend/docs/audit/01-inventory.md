# 01 — Inventory (read-only audit)

**Audit root:** `E:\Personal doc\jtbazar-central-backend\docs\audit\`
**Date:** 2026-11-29
**Mode:** Audit only. No install, build, Gradle, test, deployment, DB write, or file outside the audit root was created/modified.

## 0. Conventions

- Every finding carries exactly one tag:
  - `[VERIFIED-BY-RUNNING]` — verified by a command that was actually executed (version checks, typechecks, scripted read-only counts).
  - `[READ-ONLY]` — verified by inspecting file contents without executing the application.
  - `[NOT-VERIFIED]` — could not be verified; the exact reason is stated.
- Secret values are **never printed**. Environment variable **names** are listed; hostnames, publishable keys, passwords, and connection strings are written as `[REDACTED]`.
- Paths are absolute where the root is ambiguous, otherwise relative to the active repo named in the section.
- `/docs/ARCHITECTURE.md` was searched for recursively under `E:\Personal doc` and **not found** — `[NOT-VERIFIED]`. Exact reason: no file with that name exists in any inspected directory, so no architecture input could be read.

---

## 1. Workspace map

### 1.1 Active migration targets

| Role | Path | State | Tag |
|---|---|---|---|
| Central backend | `E:\Personal doc\jtbazar-central-backend` | Node + Express + Prisma/MySQL; active source of truth | `[READ-ONLY]` |
| Customer web | `E:\Personal doc\jt-bazar-dev\front-ecommerce` | Vite/React on central REST API; `supabase/` retained as archive | `[READ-ONLY]` |
| Vendor web | `E:\Personal doc\jt-bazar-dev\jt-vendor-dashboard` | Vite/React on central REST API | `[READ-ONLY]` |
| Admin web | `E:\Personal doc\jt-bazar-dev\admin-dashboard-ecommers\ecommers-admin-dashboard` | Vite/React on central REST API via compatibility shim | `[READ-ONLY]` |
| Android app | `E:\Personal doc\jt-bazar-dev\jtbazar-ecommer-mobile-app` | Still Supabase-backed; migration not started | `[READ-ONLY]` |

Evidence for the last row: `E:\Personal doc\jtbazar-central-backend\docs\ADMIN_MIGRATION_REPORT.md:154` states "Mobile App and production cutover are not started" — `[READ-ONLY]`.

### 1.2 Duplicate / backup / unrelated copies (do not treat as active)

| Path | Classification | Evidence | Tag |
|---|---|---|---|
| `E:\Personal doc\jt-bazar-dev\.worktrees\align-rpcs\front-ecommerce` | Git worktree copy of customer web; still declares `@supabase/supabase-js` at `package.json:16` | `E:\Personal doc\jt-bazar-dev\.worktrees\align-rpcs\front-ecommerce\package.json:2,6,16` | `[READ-ONLY]` |
| `E:\Personal doc\front-ecommerce` | Older duplicate; `package.json:16` declares `@supabase/supabase-js`; 101 `src` files, 2 Supabase-named files | `E:\Personal doc\front-ecommerce\package.json:2,6,16`; scripted count | `[VERIFIED-BY-RUNNING]` |
| `E:\Personal doc\Backup\front-ecommerce` | Backup duplicate; same Supabase dependency | `E:\Personal doc\Backup\front-ecommerce\package.json:2,6,16` | `[READ-ONLY]` |
| `E:\Personal doc\Backup\admin-dashboard-ecommers\ecommers-admin-dashboard` | Backup of legacy admin app; declares `@supabase/supabase-js` | `E:\Personal doc\Backup\admin-dashboard-ecommers\ecommers-admin-dashboard\package.json:2,6,8` | `[READ-ONLY]` |
| `E:\Personal doc\Backup\jt-vendor-dashboard` | Backup of legacy vendor app; declares `@supabase/supabase-js` | `E:\Personal doc\Backup\jt-vendor-dashboard\package.json:2,6,18` | `[READ-ONLY]` |
| `E:\Personal doc\jtbazar-mobile-build\jtbazar-ecommer-mobile-app-main - mered` | Duplicate Android build copy with `.env` / `.env.example`; key names only at `.env:1-2` (values redacted) | `E:\Personal doc\jtbazar-mobile-build\jtbazar-ecommer-mobile-app-main - mered\.env:1-2` | `[READ-ONLY]` |
| `E:\Personal doc\jt-bazar-dev\admin-dashboard-ecommers\supabase` | Legacy SQL/edge-function folder under active admin repo; no migrations subfolder found | `E:\Personal doc\jt-bazar-dev\admin-dashboard-ecommers\supabase\schema.sql:13` | `[READ-ONLY]` |
| `E:\Personal doc\Jtbazar`, `E:\Personal doc\Personal doc\...`, `E:\Personal doc\Products vendors chat` | Unrelated media/docs/personal portfolio; not part of migration apps | `E:\Personal doc\Personal doc\hunain porfolio\personal-portfolio\src\lib\supabaseClient.ts:1-9` (separate portfolio project, credentials redacted) | `[READ-ONLY]` |

The active customer app explicitly marks its own legacy folder as archive: `E:\Personal doc\jt-bazar-dev\front-ecommerce\README.md:43` — `[READ-ONLY]`.

---

## 2. Central backend inventory

### 2.1 Stack and exact versions

Source: `E:\Personal doc\jtbazar-central-backend\package.json`

| Item | Declared value | Line | Tag |
|---|---|---|---|
| Package / version | `jtbazar-central-backend` `0.1.0` | `:2-3` | `[READ-ONLY]` |
| Node engine | `>=20` | `:24` | `[READ-ONLY]` |
| Express | `^4.21.2` | `:35` | `[READ-ONLY]` |
| `@prisma/client` | `^7.10.1` | `:31` | `[READ-ONLY]` |
| Prisma CLI | `^7.10.1` | `:53` | `[READ-ONLY]` |
| TypeScript | `^5.7.3` | `:56` | `[READ-ONLY]` |
| Vitest | `^5.1.2` | `:58` | `[READ-ONLY]` |
| nodemailer | `^10.6.1` | `:40` | `[READ-ONLY]` |
| jsonwebtoken | `^9.0.2` | `:39` | `[READ-ONLY]` |
| zod | `^4.6.7` | `:42` | `[READ-ONLY]` |
| Vite (tooling) | `^8.4.0` | `:57` | `[READ-ONLY]` |
| Adapter | `@prisma/adapter-mariadb` `^7.10.1` | `:32` | `[READ-ONLY]` |

Schema scale: `README.md:18` describes a 48-table Prisma schema with a version-controlled initial migration — `[READ-ONLY]`.

### 2.2 Scripts

| Script | Command | Line | Tag |
|---|---|---|---|
| `dev` | `tsx watch src/server.ts` | `package.json:8` | `[READ-ONLY]` |
| `build` | `tsc -p tsconfig.json` | `package.json:9` | `[READ-ONLY]` |
| `start` | `node dist/src/server.js` | `package.json:10` | `[READ-ONLY]` |
| `test` | `vitest run` | `package.json:11` | `[READ-ONLY]` |
| `outbox:worker` | `tsx src/modules/notifications/worker.ts` | `package.json:13` | `[READ-ONLY]` |
| `prisma:generate` / `validate` / `migrate` / `migrate:deploy` / `migrate:status` / `studio` | `package.json:14-19` | `[READ-ONLY]` |
| `typecheck` | `tsc -p tsconfig.json --noEmit` | `package.json:20` | `[READ-ONLY]` |

### 2.3 Environment variable names (values redacted)

Source: `E:\Personal doc\jtbazar-central-backend\.env.example`

| Group | Names | Lines | Tag |
|---|---|---|---|
| Runtime | `NODE_ENV`, `PORT`, `DATABASE_URL` | `:2,3,6` | `[READ-ONLY]` |
| Secrets | `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `OTP_PEPPER` | `:9,10,11` | `[READ-ONLY]` |
| Token TTL | `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL` | `:12,13` | `[READ-ONLY]` |
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `:16,17` | `[READ-ONLY]` |
| OTP | `OTP_TTL_SECONDS`, `OTP_MAX_ATTEMPTS` | `:18,19` | `[READ-ONLY]` |
| Email/outbox | `EMAIL_DELIVERY_ENABLED`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `OUTBOX_POLL_INTERVAL_MS`, `OUTBOX_BATCH_SIZE` | `:23-31` | `[READ-ONLY]` |
| Access control | `PROTECTED_USER_IDS`, `CORS_ALLOWED_ORIGINS` | `:34,37` | `[READ-ONLY]` |
| Storage | `STORAGE_DRIVER`, `LOCAL_STORAGE_DIR`, `R2_ENABLED`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_BASE_URL` | `:40-49` | `[READ-ONLY]` |

- Current local `.env` contains only a subset of these names: `E:\Personal doc\jtbazar-central-backend\.env:2,3,6,9-13,16-18,21,24,27,28,31-36`. In particular, no `EMAIL_DELIVERY_ENABLED` / `SMTP_*` keys are present — `[READ-ONLY]`.
- Current local `STORAGE_DRIVER=local` at `.env:27` and `R2_ENABLED=false` at `.env:31` — `[READ-ONLY]`.
- Values of all secrets are redacted — `[READ-ONLY]`.

### 2.4 README run instructions

| Step | Instruction | Line | Tag |
|---|---|---|---|
| Install/configure | `npm install`, `cp .env.example .env`, fill local secrets | `README.md:24-26` | `[READ-ONLY]` |
| Generate/verify | `npm run prisma:generate`, `npm test`, `npm run build` | `README.md:27-29` | `[READ-ONLY]` |
| Run | `npm run dev` | `README.md:30` | `[READ-ONLY]` |
| Local DB boundary | local MySQL only at `127.0.0.1:3307`, database `jtbazar_dev`, user `jtbazar_app` | `README.md:9` | `[READ-ONLY]` |
| Storage boundary | local file storage only in development; R2 prepared but disabled | `README.md:11` | `[READ-ONLY]` |
| Endpoints | Swagger `:4000/api/v1/docs`, OpenAPI `.../openapi.json`, health `.../health` | `README.md:33-35` | `[READ-ONLY]` |

### 2.5 Observed runtime versions

| Tool | Version/output | Tag |
|---|---|---|
| Node | `v24.11.0` | `[VERIFIED-BY-RUNNING]` |
| npm | `11.6.1` | `[VERIFIED-BY-RUNNING]` |
| pnpm | `10.33.0` | `[VERIFIED-BY-RUNNING]` |
| `npx` | available; invoked with `--no-install` for all typechecks | `[VERIFIED-BY-RUNNING]` |

---

## 3. Web frontend inventory

### 3.1 Customer web — `E:\Personal doc\jt-bazar-dev\front-ecommerce`

| Item | Value | Line | Tag |
|---|---|---|---|
| Package / version | `paperloom-stationery-store` `0.1.0` | `package.json:2,4` | `[READ-ONLY]` |
| Package manager | `pnpm@11.25.0` | `package.json:6` | `[READ-ONLY]` |
| React / router | `^18.3.1` / `^6.28.1` | `package.json:17,19` | `[READ-ONLY]` |
| TypeScript / Vite | `~5.7.2` / `^6.0.5` | `package.json:28,29` | `[READ-ONLY]` |
| Scripts | `dev` port 3000, `build`, `preview`, `typecheck` | `package.json:8,10,12,13` | `[READ-ONLY]` |
| Env names | `VITE_API_BASE_URL`, `VITE_SITE_URL`, `VITE_GEOCODER_REVERSE_ENDPOINT`, `VITE_GEOCODER_SEARCH_ENDPOINT`, `VITE_GEOCODER_API_KEY`, `VITE_VENDOR_DASHBOARD_URL` | `.env.example:2,5,10,13,14,18` | `[READ-ONLY]` |
| Run | `pnpm install`, `cp .env.example .env.local`, `pnpm dev`; local API `http://localhost:4000/api/v1` | `README.md:10-12,20` | `[READ-ONLY]` |
| Boundary | README warns never to put DB/service-role/privileged secrets in Vite vars | `README.md:23` | `[READ-ONLY]` |

### 3.2 Vendor web — `E:\Personal doc\jt-bazar-dev\jt-vendor-dashboard`

| Item | Value | Line | Tag |
|---|---|---|---|
| Package / version | `jtbazar-vendor-center` `0.1.0` | `package.json:2,4` | `[READ-ONLY]` |
| Package manager | `pnpm@10.33.0` | `package.json:6` | `[READ-ONLY]` |
| React / router | `^18.3.1` / `^7.18.7` | `package.json:15,17` | `[READ-ONLY]` |
| TypeScript / Vite | `~5.7.2` / `^6.0.5` | `package.json:26,27` | `[READ-ONLY]` |
| Scripts | `dev` port 3002, `build`, `typecheck`, `preview` | `package.json:8-11` | `[READ-ONLY]` |
| Env names | `VITE_API_BASE_URL` | `.env.example:1` | `[READ-ONLY]` |
| Run | `pnpm install`, `pnpm dev`; `pnpm typecheck`, `pnpm build`, `pnpm preview`; `VITE_API_BASE_URL=http://localhost:4000/api/v1` | `README.md:8-9,17-19,46` | `[READ-ONLY]` |

### 3.3 Admin web — `E:\Personal doc\jt-bazar-dev\admin-dashboard-ecommers\ecommers-admin-dashboard`

| Item | Value | Line | Tag |
|---|---|---|---|
| Package / version | `paperloom-admin` `0.1.0` | `package.json:2,4` | `[READ-ONLY]` |
| Package manager | `pnpm@11.25.0` | `package.json:6` | `[READ-ONLY]` |
| React / router | `^18.3.1` / `^7.18.7` | `package.json:15,17` | `[READ-ONLY]` |
| TypeScript / Vite | `~5.7.2` / `^6.0.5` | `package.json:26,27` | `[READ-ONLY]` |
| Scripts | `dev` port 3001, `build`, `typecheck`, `preview` | `package.json:8-11` | `[READ-ONLY]` |
| Env names | `VITE_API_BASE_URL` | `.env.example:2` | `[READ-ONLY]` |
| Run | `pnpm install`, `cp .env.example .env.local`, `pnpm dev`; `VITE_API_BASE_URL=http://localhost:4000/api/v1`; `pnpm typecheck`, `pnpm build` | `README.md:29-31,34,37,63-64` | `[READ-ONLY]` |

### 3.4 TypeScript solution-file caveat

- All three frontend `tsconfig.json` files are solution files with `"files": []` and project references — `customer/tsconfig.json:2-3`, `vendor/tsconfig.json:2`, `admin/tsconfig.json:2-3` — `[READ-ONLY]`.
- Therefore the requested `-p tsconfig.json` check cannot check application sources; `tsconfig.app.json` was checked additionally — `[VERIFIED-BY-RUNNING]`.

---

## 4. Android inventory

Source root: `E:\Personal doc\jt-bazar-dev\jtbazar-ecommer-mobile-app`

| Item | Value | Line | Tag |
|---|---|---|---|
| Application ID | `com.aistudio.jtbazar.pkapp` | `app/build.gradle.kts:16` | `[READ-ONLY]` |
| SDK levels | compile 36, min 24, target 36 | `app/build.gradle.kts:13,17,18` | `[READ-ONLY]` |
| Version | `versionCode 1`, `versionName 1.0` | `app/build.gradle.kts:19-20` | `[READ-ONLY]` |
| Secrets plugin | aliases `libs.plugins.secrets` at `:7`; `propertiesFileName=".env"`, `defaultPropertiesFileName=".env.example"`, ignore list at `:75-78` | `app/build.gradle.kts:7,73-78` | `[READ-ONLY]` |
| Signing | keystore path and passwords read from environment; no values present in source | `app/build.gradle.kts:29,31,33` | `[READ-ONLY]` |
| Firebase | BOM `34.17.0`; messaging/AppCheck dependencies | `gradle/libs.versions.toml:38,89-93`; `app/build.gradle.kts:87,111-123` | `[READ-ONLY]` |
| Kotlin / AGP | Kotlin `2.2.10`, AGP `9.1.1` | `gradle/libs.versions.toml:2,11` | `[READ-ONLY]` |
| okhttp / google-services | `4.10.0` / `4.5.0` | `gradle/libs.versions.toml:33,40` | `[READ-ONLY]` |
| Gradle wrapper | `gradle-9.3.1-bin.zip` | `gradle/wrapper/gradle-wrapper.properties:3` | `[READ-ONLY]` |
| Env names | `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL` (values redacted) | `.env.example:1-2` | `[READ-ONLY]` |
| README | No README present in the active Android root | directory listing | `[VERIFIED-BY-RUNNING]` |

No Gradle command was run — see §6.

---

## 5. Safe run checks performed

All commands below were executed from read-only audit scope with `--no-install` where applicable.

| Check | Command (abridged) | Result | Tag |
|---|---|---|---|
| Tool versions | `node -v`, `npm -v`, `pnpm -v` | `v24.11.0`, `11.6.1`, `10.33.0` | `[VERIFIED-BY-RUNNING]` |
| Backend typecheck | `npm run typecheck` in `jtbazar-central-backend` | exit 0, no output | `[VERIFIED-BY-RUNNING]` |
| Customer solution config | `npx --no-install tsc --noEmit --incremental false -p tsconfig.json` | exit 0; no source files checked (`tsconfig.json:2`) | `[VERIFIED-BY-RUNNING]` |
| Vendor solution config | same with vendor `tsconfig.json` | exit 0; no source files checked (`tsconfig.json:2`) | `[VERIFIED-BY-RUNNING]` |
| Admin solution config | same with admin `tsconfig.json` | exit 0; no source files checked (`tsconfig.json:2`) | `[VERIFIED-BY-RUNNING]` |
| Customer app config | `npx --no-install tsc --noEmit --incremental false -p tsconfig.app.json` | exit 0 | `[VERIFIED-BY-RUNNING]` |
| Vendor app config | same with vendor `tsconfig.app.json` | exit 0 | `[VERIFIED-BY-RUNNING]` |
| Admin app config | same with admin `tsconfig.app.json` | exit 0 | `[VERIFIED-BY-RUNNING]` |
| `rg` availability | `rg --version` | `rg NOT FOUND`; harness `grep` / PowerShell used instead | `[VERIFIED-BY-RUNNING]` |

### 5.1 Observed errors and warnings

- No errors or warnings were emitted by any of the executed checks; all exited 0 — `[VERIFIED-BY-RUNNING]`.
- The only caveat observed was behavioral, not an error: the three `-p tsconfig.json` checks were no-ops because `"files": []` — `[READ-ONLY]`.
- Warning/error **strings** found in source (not emitted during this audit) are catalogued in `13-infra-compliance.md` §11 — `[READ-ONLY]`.

---

## 6. Checks deliberately not run

| Not run | Exact reason | Tag |
|---|---|---|
| `npm install` / `pnpm install` | Creates `node_modules` outside `E:\Personal doc\jtbazar-central-backend\docs\audit\` | `[NOT-VERIFIED]` |
| `npm run build` / `pnpm build` | Creates `dist` outside the audit root | `[NOT-VERIFIED]` |
| `npm test` / Vitest | Would execute app code and may create caches outside the audit root; not part of the approved safe-check set | `[NOT-VERIFIED]` |
| Gradle / `./gradlew` (any task, including typecheck/test) | Creates `.gradle` and build outputs outside the audit root | `[NOT-VERIFIED]` |
| `prisma migrate` / `prisma generate` / DB queries | Would write to a database or generate artifacts outside the audit root; no DB writes permitted | `[NOT-VERIFIED]` |
| Server start / HTTP probes | Requires live env + DB connection; outside the approved safe-check set, so no runtime behavior is claimed | `[NOT-VERIFIED]` |
| Any production Supabase or MySQL contact | Explicitly out of scope | `[NOT-VERIFIED]` |
| `/docs/ARCHITECTURE.md` review | File not found anywhere under `E:\Personal doc` | `[NOT-VERIFIED]` |

---

## 7. Most important findings

1. All four active web/backend packages typecheck cleanly; the three frontend solution-file checks were no-ops, so only `tsconfig.app.json` results are meaningful — `[VERIFIED-BY-RUNNING]`.
2. The Android app is the only active client still wired to Supabase; migration is explicitly not started — `[READ-ONLY]`.
3. Active web clients have no Supabase dependency or Supabase env names; legacy Supabase folders and duplicate/backup copies remain on disk and must not be mistaken for active code — `[READ-ONLY]`.
4. No install/build/Gradle/DB operation was performed; all such claims are unverified for the exact reasons in §6 — `[NOT-VERIFIED]`.
5. `/docs/ARCHITECTURE.md` is absent, so architecture-level intent could not be cross-checked — `[NOT-VERIFIED]`.
