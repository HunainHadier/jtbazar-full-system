# JTBazar Central Backend

Centralized Node.js backend for JTBazar customer frontend, vendor dashboard, admin dashboard and the future mobile app.

## Safety boundary

- Existing repos are never modified.
- Production Supabase is never contacted or modified.
- Local MySQL only: `127.0.0.1:3307`, database `jtbazar_dev`, app user `jtbazar_app`.
- Root DB credentials are not used by the application.
- Local file storage only in development. R2 code is prepared but disabled until explicit approval.
- `.env` is gitignored; only `.env.example` is committed.

## Phase status

- **Phase 0 — Audit:** complete, recorded in `docs/AUDIT.md` (read-only).
- **Phase 1 — Foundation:** complete — Express server, env validation, Prisma wiring, health API, error envelope, Zod validation helper, security middleware, OpenAPI/Swagger.
- **Phase 2 — Data model:** complete — 48-table Prisma schema, version-controlled initial migration, schema contract tests. See `docs/SCHEMA.md`.
- **Phase 3 — Auth:** complete — password + email OTP, Google ID token, TOTP MFA, refresh-token rotation, RBAC/AAL2 middleware and auth contract tests. Core customer/vendor/admin APIs are next.

## Setup

```bash
npm install
cp .env.example .env
# Fill local secrets in .env. Never commit it.
npm run prisma:generate
npm test
npm run build
npm run dev
```

npm run outbox:worker

Swagger UI: `http://localhost:4000/api/v1/docs`  
OpenAPI JSON: `http://localhost:4000/api/v1/openapi.json`  
Health: `http://localhost:4000/api/v1/health`

## Directory map

```text
src/
  app.ts              Express app factory
  server.ts           HTTP server + graceful shutdown
  config/             env, logger, Prisma client
  docs/               OpenAPI document
  middleware/         request context, security, validation, errors
  routes/             versioned route modules
tests/                Vitest + Supertest contract tests
prisma/               Prisma schema and migrations
var/storage/          local file storage (gitignored)
```
