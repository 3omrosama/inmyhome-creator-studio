# Phase 7 — Deployment & Hardening Guide

This guide covers deploying **NDS Creator Studio** through Phase 7 (21/21 registered modules implemented, external YouTube publishing strictly disabled).

## 1. Prerequisites

- Docker Engine & Docker Compose v2 (or Node.js 20+, PostgreSQL 15+, Redis 7+, FFmpeg/FFprobe)
- Strong production environment variables configured via `.env` (never committed):
  - `NODE_ENV=production`
  - `DATABASE_URL=postgresql://...` (internal Docker network only)
  - `REDIS_URL=redis://...` (internal Docker network only)
  - `ENCRYPTION_MASTER_KEY` (explicit 32+ byte high-entropy key; required in production)
  - Optional AI provider credentials (server-side only): `GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `CUSTOM_OPENAI_API_KEY`
  - Optional YouTube OAuth credentials (server-side only): `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REDIRECT_URI`

## 2. Additive Database Migration

Phase 7 adds **only additive DDL** (`prisma/migrations/20261229040000_phase7_ai_content_studio/migration.sql`):
- 5 new enums (`ContentStudioStatus`, `ContentStudioSectionType`, `ContentStudioOrigin`, `ContentStudioSourceType`, `ContentStudioJobStatus`)
- 5 new tables (`content_studio_projects`, `content_studio_sections`, `content_studio_variants`, `content_studio_source_refs`, `content_studio_generation_jobs`)
- Zero destructive changes to Phases 1–6 tables or existing `ContentProject` table.

Apply safely in production:
```bash
npm run db:generate
npx prisma migrate deploy
```

Never run `prisma migrate reset` or `docker compose down -v` on environments with data you want to retain.

## 3. Build & Run

```bash
docker compose build
docker compose up -d
```

For non-Docker Node.js deployments:
```bash
npm ci
npm run db:generate
npm run build
NODE_ENV=production npm start
```

## 4. Security & Hardening Verification (Phase 7)

1. **No internal path disclosure on public readiness:** `/api/v1/health/ready` no longer returns `media.storagePath`.
2. **Sanitized DB probe errors:** `checkDatabaseHealth()` returns `'Database connectivity check failed.'` instead of raw Prisma/connection-string errors.
3. **JSON 404 guarantee:** Unknown `/api/*` paths always return HTTP `404` JSON (`API_ROUTE_NOT_FOUND`), never SPA HTML.
4. **Hard-disabled external publishing:** `QUEUE_NAMES.YOUTUBE_PUBLISH` is reserved as a constant in `server/redis/client.ts` only; zero BullMQ workers or producers reference it. `POST /api/v1/publishing/packages/:packageId/publish` always returns `403 EXTERNAL_PUBLISHING_DISABLED`.
5. **Internal network boundaries:** PostgreSQL and Redis must remain on internal Docker networks with no public port exposure.
6. **Encryption fail-fast:** Production readiness (`/api/v1/health/ready`) returns `503 SERVICE_NOT_READY` if PostgreSQL, Redis, or `ENCRYPTION_MASTER_KEY` is unavailable.

## 5. Safe `curl` Verification Matrix

```bash
# 1. Public liveness (expect 200 JSON)
curl -i http://127.0.0.1:3000/api/v1/health/live

# 2. Public readiness — confirm NO storagePath field appears in JSON (expect 200 in healthy prod)
curl -s http://127.0.0.1:3000/api/v1/health/ready | jq '.data.media | has("storagePath")'

# 3. Unknown API endpoint — confirm JSON 404 (never HTML)
curl -i http://127.0.0.1:3000/api/v1/non-existent

# 4. Unauthenticated Studio endpoint — confirm 401
curl -i http://127.0.0.1:3000/api/v1/studio/projects

# 5. Authenticated system overview — confirm currentPhase=7, implementedModulesCount=21
curl -s -H "Authorization: Bearer $TOKEN" http://127.0.0.1:3000/api/v1/system/overview | jq '.data.phase'

# 6. Blocked external publish — confirm 403 EXTERNAL_PUBLISHING_DISABLED
curl -i -X POST -H "Authorization: Bearer $TOKEN" http://127.0.0.1:3000/api/v1/publishing/packages/$PKG_ID/publish
```

## 6. Runtime Verification Distinction

This sandbox environment verified Prisma schema validation, TypeScript compilation, Vite production build, and automated unit/API/security tests. **Docker Compose execution, live PostgreSQL migration deployment, live Redis connectivity, live YouTube OAuth sync, and live paid AI provider calls were NOT executed in this sandbox** and must be verified on your target host after deployment.
