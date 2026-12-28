# NDS Creator Studio — Phase 5 Combined Production Deployment Guide (Phase 2 → Phase 3 + 4 + 5)

This guide covers deploying **Phase 3 (AI Content Engine)**, **Phase 4 (Advanced Analytics & Intelligence)**, and **Phase 5 (Video Processing, Shorts Discovery & Chapters Generator)** together onto the production server currently running **Phase 2**.

---

## 1. Pre-Deployment Checklist & Backup

1. **Back up PostgreSQL before running migrations** (critical because three additive migrations will be applied in sequence):
   ```bash
   docker compose exec -T postgres pg_dump -U "${POSTGRES_USER:-nds_app}" "${POSTGRES_DB:-nds_studio}" \
     > "backup_pre_phase5_$(date +%Y%m%d_%H%M%S).sql"
   ```
2. **Pull latest `main` branch** (after pushing the Phase 5 commit to GitHub):
   ```bash
   git fetch origin
   git checkout main
   git pull --ff-only origin main
   ```
3. **Verify `.env` contains required variables** (check `.env.example` for full list — never commit real secrets):
   - Existing required secrets: `DATABASE_URL`, `REDIS_URL`, `ENCRYPTION_MASTER_KEY`, `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REDIRECT_URI`, and at least one AI provider key (`GEMINI_API_KEY` / `OPENAI_API_KEY`).
   - Phase 5 media settings (defaults are safe, override if desired):
     ```env
     MEDIA_STORAGE_PATH=/data/media
     MEDIA_MAX_UPLOAD_MB=512
     FFMPEG_CONCURRENCY=2
     FFMPEG_JOB_TIMEOUT_MS=600000
     MEDIA_WORKERS_ENABLED=false
     ```
   > `MEDIA_WORKERS_ENABLED=false` keeps the main `app` web container lean (no FFmpeg installed in `app`), while the dedicated `worker-media` container runs FFmpeg/FFprobe with `cpus: 2.0`, `mem_limit: 2g`, and `read_only: true`.

---

## 2. Build Multi-Stage Images (`app` + `worker-media`)

The `Dockerfile` uses `node:22-bookworm-slim` (matching Linux x64 glibc native bindings in `package-lock.json`) and provides two runtime targets:
- `runner` (`app` service): Lean Node.js + Prisma runtime without FFmpeg.
- `worker-media` (`worker-media` service): Same hardened runtime + `ffmpeg` / `ffprobe` installed cleanly via `apt-get`.

```bash
docker compose build app worker-media
```

---

## 3. Apply Combined Prisma Migrations (Phase 3 + Phase 4 + Phase 5)

All three migrations are **strictly additive** (no destructive drops or column rewrites):
1. `20261229000000_phase3_ai_content_engine`
2. `20261229010000_phase4_analytics_intelligence`
3. `20261229020000_phase5_video_processing_shorts_chapters`

Apply them safely using Prisma Migrate Deploy before starting the new containers:

```bash
docker compose run --rm app npx prisma migrate deploy
docker compose run --rm app npx prisma migrate status
```

Verify output shows all migrations applied and `Database schema is up to date!`.

---

## 4. Verify Shared Media Volume Permissions & Start Services

Both `app` (uploads & Range streaming) and `worker-media` (FFprobe/FFmpeg transcoding & Shorts rendering) mount the shared `media_storage` volume at `/data/media` and run as non-root `node` (UID 1000).

Ensure the volume is writable by UID 1000 (especially on first deployment):

```bash
docker compose run --rm --user root app sh -c "mkdir -p /data/media/.tmp && chown -R node:node /data/media && chmod 750 /data/media"
```

Bring up all services (`postgres`, `redis`, `app`, `worker-media`):

```bash
docker compose up -d
docker compose ps
```

Inspect logs to confirm `worker-media` detects FFmpeg/FFprobe and connects to BullMQ `video-media`:

```bash
docker compose logs --tail=50 app
docker compose logs --tail=50 worker-media
```

Expected log from `worker-media`:
`[MediaWorker] BullMQ video-media worker started (concurrency=2, ffmpeg=true, ffprobe=true)`

---

## 5. Production HTTP Verification Matrix (Safe Placeholders)

Replace `https://studio.example.com`, `<ADMIN_EMAIL>`, and `<ADMIN_PASSWORD>` with your real deployment values.

### 5.1 Health & Readiness (Verify DB, Redis, Storage & Media Worker Heartbeat)
```bash
curl -sS https://studio.example.com/api/v1/health/live
curl -sS https://studio.example.com/api/v1/health/ready
```
Confirm in `/api/v1/health/ready`:
- `data.status === "ready"`
- `data.database.ok === true`
- `data.redis.ok === true`
- `data.media.storageWritable === true`
- `data.media.workerActive === true`
- `data.media.workerFfmpegAvailable === true`
- `data.media.workerFfprobeAvailable === true`

### 5.2 Authenticate & Verify System Overview
```bash
curl -sS -c /tmp/nds_cookies.txt -H "Content-Type: application/json" \
  -d '{"email":"<ADMIN_EMAIL>","password":"<ADMIN_PASSWORD>"}' \
  https://studio.example.com/api/v1/auth/login > /tmp/nds_login.json

CSRF=$(node -e "console.log(require('/tmp/nds_login.json').data.csrfToken)")

curl -sS -b /tmp/nds_cookies.txt https://studio.example.com/api/v1/system/overview
```
Confirm `currentPhase: 5` and `implementedModulesCount: 17`.

### 5.3 Video Processing End-to-End Smoke Test
```bash
# List profiles
curl -sS -b /tmp/nds_cookies.txt https://studio.example.com/api/v1/media/profiles

# Upload a small test MP4 (replace /path/to/sample.mp4)
curl -sS -b /tmp/nds_cookies.txt -H "X-CSRF-Token: ${CSRF}" \
  -F "file=@/path/to/sample.mp4;type=video/mp4" \
  -F "title=Smoke Test Clip" \
  https://studio.example.com/api/v1/media/assets > /tmp/nds_asset.json

ASSET_ID=$(node -e "console.log(require('/tmp/nds_asset.json').data.asset.id)")

# Verify Range streaming (expect HTTP 206)
curl -sS -I -b /tmp/nds_cookies.txt -H "Range: bytes=0-1023" \
  "https://studio.example.com/api/v1/media/assets/${ASSET_ID}/stream"

# Trigger WEB_720P transcode on worker-media
curl -sS -b /tmp/nds_cookies.txt -H "X-CSRF-Token: ${CSRF}" -H "Content-Type: application/json" \
  -d '{"profileCode":"WEB_720P"}' \
  "https://studio.example.com/api/v1/media/assets/${ASSET_ID}/process"

# Poll processing jobs
curl -sS -b /tmp/nds_cookies.txt "https://studio.example.com/api/v1/media/jobs?mediaAssetId=${ASSET_ID}"
```

### 5.4 Chapters Generator & Shorts Discovery Smoke Test
```bash
# Save timestamped transcript
curl -sS -b /tmp/nds_cookies.txt -H "X-CSRF-Token: ${CSRF}" -H "Content-Type: application/json" \
  -d '{"rawText":"00:00 Intro to studio\n00:25 Database setup\n00:55 Media pipeline demo","format":"auto","language":"en"}' \
  "https://studio.example.com/api/v1/videos/${ASSET_ID}/transcript"

# Generate chapters (requires configured AI provider key)
curl -sS -b /tmp/nds_cookies.txt -H "X-CSRF-Token: ${CSRF}" -H "Content-Type: application/json" \
  -d '{"locale":"en","maxChapters":6}' \
  "https://studio.example.com/api/v1/videos/${ASSET_ID}/chapters/generate"

# Discover Shorts candidates
curl -sS -b /tmp/nds_cookies.txt -H "X-CSRF-Token: ${CSRF}" -H "Content-Type: application/json" \
  -d '{"locale":"en","maxCandidates":3}' \
  "https://studio.example.com/api/v1/videos/${ASSET_ID}/shorts/discover"
```

### 5.5 Clean Up Temporary Auth Files
```bash
rm -f /tmp/nds_cookies.txt /tmp/nds_login.json /tmp/nds_asset.json
```

---

## 6. Rollback Plan

Because Phase 3, 4, and 5 migrations are strictly additive (no existing Phase 1–2 tables or columns are dropped or altered incompatibly), rolling back application containers to the previous Phase 2 image tag is safe without destructive database downtime:

```bash
git checkout <PREVIOUS_PHASE2_COMMIT_SHA>
docker compose build app
docker compose stop worker-media
docker compose up -d app
```

Only restore the `pg_dump` backup if you intentionally wish to discard newly written Phase 3–5 tables/records.
