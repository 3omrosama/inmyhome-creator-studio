# NDS Creator Studio — Phase 6 Combined Production Deployment Guide (Phase 2 → Phases 3 + 4 + 5 + 6)

Production currently runs **Phase 2**. This guide deploys **Phase 3 (AI Content Engine)**, **Phase 4 (Advanced Analytics & Intelligence)**, **Phase 5 (Video Processing, Shorts Discovery & Chapters Generator)**, and **Phase 6 (Publishing Workflow & Approval Management)** together onto the existing self-hosted Docker stack.

> **Important Scope Notice:** External YouTube publishing is intentionally **disabled** in Phase 6 (`EXTERNAL_PUBLISHING_DISABLED`). Internal scheduling does **not** create a YouTube scheduled upload or trigger any remote API write. Do **not** run `docker compose down -v` at any point.

---

## 1. Pre-Deployment Backup & Pull

1. **Back up PostgreSQL before applying migrations** (four additive migrations will run in sequence):
   ```bash
   docker compose exec -T postgres pg_dump -U "${POSTGRES_USER:-nds_app}" "${POSTGRES_DB:-nds_studio}" \
     > "backup_pre_phase6_$(date +%Y%m%d_%H%M%S).sql"
   ```
2. **Pull latest `main` branch** (after Phase 6 is committed and pushed to GitHub):
   ```bash
   git fetch origin
   git checkout main
   git pull --ff-only origin main
   ```
3. **Verify `.env` configuration** (see `.env.example`; never commit real secrets):
   - Core secrets: `DATABASE_URL`, `REDIS_URL`, `ENCRYPTION_MASTER_KEY`, `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REDIRECT_URI`, AI provider key(s).
   - Phase 5 media worker configuration (safe defaults):
     ```env
     MEDIA_STORAGE_PATH=/data/media
     MEDIA_MAX_UPLOAD_MB=512
     FFMPEG_CONCURRENCY=2
     FFMPEG_JOB_TIMEOUT_MS=600000
     MEDIA_WORKERS_ENABLED=false
     ```
   - **No new required environment variables** were introduced in Phase 6, and **no new npm dependencies** were added (`package.json` and `package-lock.json` are unchanged from Phase 5).

---

## 2. Rebuild Both Runtime Containers (`app` and `worker-media`)

Both `app` (Express API + built React SPA) and `worker-media` (FFmpeg/FFprobe BullMQ worker for Phase 5) must be rebuilt together:

```bash
docker compose build app worker-media
```

---

## 3. Apply All Pending Additive Prisma Migrations

All pending migrations are strictly additive and must run in chronological order:
1. `20261228120000_phase3_ai_content_engine`
2. `20261229010000_phase4_analytics_intelligence`
3. `20261229020000_phase5_video_processing_shorts_chapters`
4. `20261229030000_phase6_publishing_approval_workflow`

(Phase 1 `20261228000000_phase1_foundation` and Phase 2 `20261228100000_phase2_youtube_foundation` are already applied on production.)

Apply migrations and confirm status:

```bash
docker compose run --rm app npx prisma migrate deploy
docker compose run --rm app npx prisma migrate status
```

Confirm output reports `Database schema is up to date!`.

---

## 4. Verify Shared Media Volume & Start Services

Ensure the shared `media_storage` volume is writable by non-root `node` (UID 1000):

```bash
docker compose run --rm --user root app sh -c "mkdir -p /data/media/.tmp && chown -R node:node /data/media && chmod 750 /data/media"
```

Start the updated stack:

```bash
docker compose up -d
docker compose ps
docker compose logs --tail=50 app
docker compose logs --tail=50 worker-media
```

Confirm `worker-media` reports FFmpeg/FFprobe available and BullMQ `video-media` running, and confirm no worker is registered for `YOUTUBE_PUBLISH`.

---

## 5. Safe Production HTTP Verification Matrix (`curl`)

Replace `https://studio.example.com`, `<ADMIN_EMAIL>`, and `<ADMIN_PASSWORD>` with real production values.

```bash
BASE_URL="https://studio.example.com"

# 1. Health & Readiness
curl -sS "${BASE_URL}/api/v1/health/live"
curl -sS "${BASE_URL}/api/v1/health/ready"

# 2. Authenticate (captures HttpOnly cookie + CSRF token)
curl -sS -c /tmp/nds_cookies.txt -H "Content-Type: application/json" \
  -d '{"email":"<ADMIN_EMAIL>","password":"<ADMIN_PASSWORD>"}' \
  "${BASE_URL}/api/v1/auth/login" > /tmp/nds_login.json

CSRF=$(node -e "console.log(require('/tmp/nds_login.json').data.csrfToken)")

# 3. Verify System Overview (expect currentPhase: 6, implementedModulesCount: 20)
curl -sS -b /tmp/nds_cookies.txt "${BASE_URL}/api/v1/system/overview"

# 4. Verify Phase 6 Publishing Workspace, Approvals & Calendar read endpoints
curl -sS -b /tmp/nds_cookies.txt "${BASE_URL}/api/v1/publishing/packages"
curl -sS -b /tmp/nds_cookies.txt "${BASE_URL}/api/v1/publishing/approvals/pending"
curl -sS -b /tmp/nds_cookies.txt "${BASE_URL}/api/v1/publishing/approvals/history"
curl -sS -b /tmp/nds_cookies.txt "${BASE_URL}/api/v1/publishing/calendar?view=month&timezone=UTC"

# 5. Create smoke-test package, run preflight, export JSON, and verify publish guard returns HTTP 403
curl -sS -b /tmp/nds_cookies.txt -H "X-CSRF-Token: ${CSRF}" -H "Content-Type: application/json" \
  -d '{"contentType":"VIDEO","title":"Smoke Test Package","description":"Internal verification only","tags":["smoke"],"visibility":"PRIVATE","timezone":"UTC"}' \
  "${BASE_URL}/api/v1/publishing/packages" > /tmp/nds_pkg.json

PKG_ID=$(node -e "console.log(require('/tmp/nds_pkg.json').data.package.id)")

curl -sS -b /tmp/nds_cookies.txt -H "X-CSRF-Token: ${CSRF}" -X POST \
  "${BASE_URL}/api/v1/publishing/packages/${PKG_ID}/preflight"

curl -sS -b /tmp/nds_cookies.txt \
  "${BASE_URL}/api/v1/publishing/packages/${PKG_ID}/export?format=json"

# Expect HTTP 403 and error.code === "EXTERNAL_PUBLISHING_DISABLED"
curl -sS -i -b /tmp/nds_cookies.txt -H "X-CSRF-Token: ${CSRF}" -X POST \
  "${BASE_URL}/api/v1/publishing/packages/${PKG_ID}/publish"

# 6. Clean up smoke-test package and temporary auth files
curl -sS -i -b /tmp/nds_cookies.txt -H "X-CSRF-Token: ${CSRF}" -X DELETE \
  "${BASE_URL}/api/v1/publishing/packages/${PKG_ID}"

rm -f /tmp/nds_cookies.txt /tmp/nds_login.json /tmp/nds_pkg.json
```

---

## 6. Rollback Guidance

Because Phases 3, 4, 5, and 6 migrations are strictly additive (no existing Phase 1–2 tables or legacy `PublishRequest` / `ApprovalRecord` / `PublishExecution` tables are dropped or altered incompatibly), reverting container images to Phase 2 does not require dropping database objects:

```bash
git checkout <PREVIOUS_PHASE2_COMMIT_SHA>
docker compose build app
docker compose stop worker-media
docker compose up -d app
```

Never execute `docker compose down -v`. Only restore the `pg_dump` backup if you intentionally need to remove newly created Phase 3–6 tables and records.
