# NDS Creator Studio — Phase 5 Implementation Plan
## Video Processing, Chapters Generator & Shorts Discovery

**Status:** Approved for autonomous execution  
**Baseline:** Phase 1 (`78733d8`), Phase 1.1 (`7dbc2bc`), Phase 1.2 (`bde1b75`), Phase 1.3 (`f9b1a7b`), Phase 2 (`3281f50`), Phase 3 (`0904095`), Phase 4 (`3346931`)  
**Production Deployment Note:** Production currently runs the Phase 2 container; Phases 3, 4, and 5 will be deployed together as a combined non-destructive release (`prisma migrate deploy`, preserving `pg_data`, `redis_data`, and `media_storage`).

---

## 1. Existing Architecture Audit

### 1.1 Core Application & Security (Phase 1)
- **Runtime:** Node.js 22 (`node:22-bookworm-slim`), Express (`server/app.ts`), Vite SPA (`server.ts`), TypeScript (`tsx`).
- **Database:** PostgreSQL 16 via Prisma ORM (`prisma/schema.prisma`, `server/db/prisma.ts`).
- **Redis & Queues:** Redis 7 + `ioredis` + `bullmq` (`server/redis/client.ts`). Existing `QUEUE_NAMES` already define:
  - `youtube-sync` (active worker in `server/youtube/worker.ts`)
  - `youtube-publish` (reserved for Phase 6)
  - `ai-batch` (active worker in `server/ai/worker.ts`)
  - `video-media` (registered queue name, ready for Phase 5 worker activation)
- **Auth & Authorization:** HttpOnly session cookies + CSRF header validation + workspace membership enforcement (`server/auth.ts`, `createRequireAuthMiddleware`).
- **Security & Audit:** AES-256-GCM encryption (`server/crypto.ts`), fail-closed Redis rate limiting (`consumeRateLimit`), hash-chained `AuditLog` (`server/repositories/audit.repository.ts`), SSRF guards (`server/ai/image-security.ts`, `server/intelligence/competitor-identifier.ts`).

### 1.2 Existing Media & Worker Infrastructure Audit
- `prisma/schema.prisma` already includes foundational `MediaAsset` (lines 675–689) and `ProcessingJob` (lines 691–707) models and `JobStatus` enum (`QUEUED`, `PROCESSING`, `COMPLETED`, `FAILED`, `CANCELLED`).
- `server/config/env.ts` already resolves `mediaStoragePath` (`MEDIA_STORAGE_PATH`, default `/data/media`).
- `Dockerfile` already creates `/data/media` owned by non-root user `nds`.
- `docker-compose.yml` already provisions the named volume `media_storage:/data/media` and contains a placeholder `worker-media` service (currently using `python:3.12-slim` with `profiles: ["media-worker"]`) that will be upgraded to a dedicated Node 22 + FFmpeg worker stage built from `Dockerfile`.

### 1.3 Existing AI Gateway Integration Points (Phase 3)
- `server/ai/orchestrator.ts` (`AiOrchestrator.executeStructuredTask`) handles provider routing, BYOK decryption, fallback, token/cost logging (`AiUsageLog`), and safe error classification (`server/ai/errors.ts`).
- `AiTaskTypeEnum` in `prisma/schema.prisma` **already contains** `chapters_generation` and `shorts_discovery`!
- `server/repositories/content-draft.repository.ts` tracks `AiGenerationRun` and `ContentDraft` / `ContentDraftVersion`.
- `server/ai/worker.ts` runs BullMQ `ai-batch` jobs (`script_generate`, `seo_generate`, `comments_analyze`) and will be extended with `chapters_generate` and `shorts_discover` without creating a second queue or second AI Gateway.
- **Speech-to-Text capability audit:** Existing AI adapters (`server/ai/adapters/gemini.ts`, `openai.ts`, `extensible.ts`) implement text/vision structured generation only — none currently implement binary audio speech-to-text transcription. Phase 5 therefore:
  1. Persists `VideoTranscript` & `TranscriptSegment` records from user-provided timestamped transcripts (SRT, VTT, `MM:SS` / `HH:MM:SS` lines, or structured JSON) or already-stored transcripts.
  2. Exposes a clean `TranscriptProviderBoundary` (`server/media/transcript.ts`) that parses SRT/VTT/plain timestamped transcripts deterministically and honestly reports `STT_PROVIDER_NOT_CONFIGURED` if automatic audio-to-text transcription is requested without a configured STT provider — never fabricating transcripts or inventing provider keys/endpoints.

### 1.4 Existing Phase 4 Analytics & Retention Integration Points
- `server/repositories/analytics.repository.ts` persists `YouTubeVideoAnalyticsDaily` and `YouTubeVideoRetentionReport` / `YouTubeVideoRetentionPoint`.
- `server/analytics/retention.service.ts` exports `computeRetentionCurveStats`.
- **Phase 5 integration rule:** Shorts Discovery reads Phase 4 retention curves and video analytics *only when genuinely present and `availabilityStatus === 'AVAILABLE'`* for an owned workspace video. Missing retention/analytics are explicitly marked unavailable (never coerced to `0`), competitor private metrics are never touched, and Video Processing / Chapters / Shorts remain 100% functional without any connected YouTube channel.

---

## 2. Proposed Database Model Changes & Migration

### 2.1 Existing Migration History Audit
Existing migrations in `prisma/migrations/`:
1. `20261228000000_phase1_foundation`
2. `20261228100000_phase2_youtube_foundation`
3. `20261228120000_phase3_ai_content_engine`
4. `20261229010000_phase4_analytics_intelligence`

### 2.2 Selected Migration Name & Rationale
- **Migration:** `20261229020000_phase5_video_processing_shorts_chapters`
- **Rationale:** Strictly follows `20261229010000_phase4_analytics_intelligence`, is 100% additive (`CREATE TYPE`, `ALTER TABLE ... ADD COLUMN` with safe defaults/nullability, `CREATE TABLE`, `CREATE INDEX`), never edits or drops Phase 1–4 tables or columns, and is safe for `prisma migrate deploy` on live production data.

### 2.3 Schema Extensions (Prisma)
- **New Enums:** `MediaAssetStatus`, `MediaAssetKind`, `MediaProcessingProfileCode`, `TranscriptSourceType`, `ChapterDraftStatus`, `ShortsCandidateStatus`, `ShortsCropMode`.
- **Additive Columns on `MediaAsset`:** `youtubeVideoId` (nullable FK -> `YouTubeVideo`), `parentAssetId` (nullable self-FK -> `MediaAsset` for derivatives), `title`, `originalFileName`, `assetKind` (default `SOURCE`), `profileCode`, `status` (default `UPLOADED`), `aspectRatio`, `frameRate`, `videoCodec`, `audioCodec`, `containerFormat`, `hasAudioStream`, `hasVideoStream`, `compatibilityStatus`, `compatibilityNotes`, `metadataJson`, `probedAt`, `updatedAt`.
- **Additive Columns on `ProcessingJob`:** `workspaceId` (nullable FK -> `Workspace`), `profileCode`, `dedupeKey`, `inputParamsJson`, `outputAssetId` (nullable FK -> `MediaAsset`), `startedAt`, `completedAt`, `cancelledAt`.
- **New Models:**
  - `VideoTranscript` & `TranscriptSegment`
  - `VideoChapterDraft` & `VideoChapterItem`
  - `ShortsDiscoveryJob`, `ShortsCandidate`, & `ShortsRenderJob`

---

## 3. Backend Architecture & Modules

### 3.1 Module One — Video Processing (`server/media/*`, `server/repositories/media.repository.ts`, `server/routes/media.routes.ts`)
- **Confined Storage (`server/media/storage.ts`):**
  - Workspace-partitioned paths: `<MEDIA_STORAGE_PATH>/<workspaceId>/sources/<uuid>.<ext>`, `<workspaceId>/derivatives/<uuid>.<ext>`, and `<MEDIA_STORAGE_PATH>/.tmp/<uuid>`.
  - Strict canonical path containment (`path.resolve` starts with confined root) preventing path traversal.
  - Zero-dependency streaming upload parser supporting both `multipart/form-data` (`FormData` / `curl -F`) and direct binary stream uploads (`application/octet-stream` / `video/*`).
  - Real-time SHA-256 checksum calculation, magic-byte inspection (MP4/MOV `ftyp`, WebM/MKV EBML `1A 45 DF A3`, MP3 `ID3`/sync, WAV `RIFF..WAVE`), strict size limit (`MEDIA_MAX_UPLOAD_BYTES`, default 512 MB, `413` on overflow), and guaranteed temp cleanup on error/abort.
- **FFmpeg / FFprobe Wrapper (`server/media/ffmpeg.ts`):**
  - Strictly `child_process.execFile` / `spawn` with `shell: false` and explicit argument arrays — zero shell interpolation.
  - Supported profiles: `ORIGINAL`, `WEB_1080P`, `WEB_720P`, `SHORTS_VERTICAL`, `AUDIO_ONLY`, `THUMBNAIL_FRAME`.
  - Validates source stream compatibility before transcoding (e.g., rejects `AUDIO_ONLY` when source has no audio stream; rejects video transcode when source has no video stream).
  - Enforces hard execution timeouts (`FFMPEG_JOB_TIMEOUT_MS`), tracks active child processes by job ID so `POST /api/v1/media/jobs/:jobId/cancel` cleanly sends `SIGTERM` / `SIGKILL` without leaving orphans, and parses `-progress pipe:1` to persist live `progressPct`.
- **Source Preservation & Idempotency:**
  - Original source assets are immutable; derivatives are registered as separate `MediaAsset` rows with `parentAssetId`.
  - Active job deduplication via `dedupeKey` returns `409 Conflict` when an identical processing job is already `QUEUED` or `PROCESSING`.

### 3.2 Module Two — Chapters Generator (`server/chapters/*`, `server/repositories/chapters.repository.ts`, `server/routes/chapters.routes.ts`)
- **Transcript Resolution & Validation (`server/media/transcript.ts`):**
  - Resolves transcripts in priority order: stored `VideoTranscript` -> user-provided transcript payload (SRT, VTT, `MM:SS` / `HH:MM:SS` lines, or segments JSON) -> explicit unavailable state explaining required input.
  - Never fabricates transcript text or timestamps.
  - Prompt-injection sanitizer wraps transcript data inside `<untrusted_transcript_data>` delimiters and instructs the AI model to treat it strictly as passive source text.
- **Deterministic YouTube Chapter Validator:**
  - Enforces: first chapter starts at `00:00`, at least 3 chapters, strictly increasing timestamps, minimum 10-second chapter duration (YouTube specification), all timestamps within actual video duration when known, non-empty titles (<= 100 chars), no duplicate start times.
- **Draft & Explicit Approval Lifecycle:**
  - Generated suggestions are always saved as `DRAFT` with canonical SHA-256 `contentDigest`.
  - Editing a draft after approval automatically transitions status to `NEEDS_REAPPROVAL`, invalidates `approvedDigest`, and records `invalidationReason`.
  - Optimistic concurrency (`expectedVersion`) returns `409 Conflict` on stale edits.
  - Export endpoint returns YouTube-ready plain-text timestamp block (`00:00 Intro\n...`) without publishing to YouTube.

### 3.3 Module Three — Shorts Discovery (`server/shorts/*`, `server/repositories/shorts.repository.ts`, `server/routes/shorts.routes.ts`)
- **Discovery & Signal Grounding:**
  - Combines available transcript segments, chapter boundaries, local media duration/stream info, and (when genuinely `AVAILABLE` in Phase 4) YouTube retention curves and video analytics.
  - Strictly separates **measured signals** (`measuredSignalsJson`: duration, retention peak overlap, word density) from **AI editorial assessment** (`aiScore`, `scoreBreakdownJson`, `discoveryReasonsJson`).
  - Rejects candidates with invalid timestamps or boundaries exceeding actual source duration.
  - Explicitly notes when local media is missing (rendering blocked with `422` until a local `MediaAsset` is attached) or when retention data is unavailable.
- **Editing, Approval & Vertical 9:16 Rendering:**
  - Supports adjusting `startSec`/`endSec`, editing title & excerpt, choosing crop mode (`CENTER`, `CUSTOM_OFFSET`, `BLUR_BACKGROUND`), optional crop X offset (`-1.0` to `1.0`), and optional SRT subtitle burn-in derived strictly from verified transcript timestamps.
  - Renders via the `video-media` BullMQ worker (FFmpeg `SHORTS_VERTICAL` profile), preserving source media, saving the 9:16 derivative to `MediaAsset`, and exposing authenticated preview/download via `/api/v1/shorts/candidates/:candidateId/output`.

---

## 4. API Endpoint Specifications

All endpoints require Phase 1 session authentication (`401` unauthenticated) and workspace membership (`403`/`404` cross-workspace). State-changing requests enforce CSRF protection and rate limiting.

### 4.1 Media Assets & Video Processing (`/api/v1/media`)
- `POST /api/v1/media/assets` (`201`) — Streaming multipart or binary upload with magic-byte & size validation + automatic FFprobe metadata extraction (or queued probe).
- `GET /api/v1/media/assets` (`200`) — Workspace-scoped asset library (filterable by `kind`, `status`, `youtubeVideoId`, `search`).
- `GET /api/v1/media/assets/:assetId` (`200`) — Asset details + summary metadata + recent jobs.
- `DELETE /api/v1/media/assets/:assetId` (`204`) — Deletes workspace asset (blocks deleting source while active jobs run -> `409`).
- `GET /api/v1/media/assets/:assetId/metadata` (`200`) — Full extracted FFprobe metadata.
- `GET /api/v1/media/assets/:assetId/derivatives` (`200`) — Linked generated derivatives.
- `GET /api/v1/media/assets/:assetId/stream` (`200` / `206`) — Authenticated HTTP Range-enabled preview/download stream (never exposes server paths).
- `GET /api/v1/media/profiles` (`200`) — Supported processing profiles and FFmpeg capability status.
- `POST /api/v1/media/assets/:assetId/process` (`202`) — Enqueues idempotent processing job (`409` if duplicate active job, `422` if incompatible streams).
- `GET /api/v1/media/jobs` (`200`) — Workspace processing job history.
- `GET /api/v1/media/jobs/:jobId` (`200`) — Single job status, progress, output asset, safe error details.
- `POST /api/v1/media/jobs/:jobId/retry` (`202`) — Retries a `FAILED` or `CANCELLED` job (`409` otherwise).
- `POST /api/v1/media/jobs/:jobId/cancel` (`200`) — Cancels a `QUEUED` or `PROCESSING` job safely.

### 4.2 Transcripts & Chapters Generator (`/api/v1/videos`)
- `GET /api/v1/videos/:videoId/transcript` (`200`) — Fetch stored transcript & segments for a YouTube video or local media asset.
- `POST /api/v1/videos/:videoId/transcript` (`201`) — Save/parse a user-provided timestamped transcript (SRT/VTT/lines/JSON).
- `POST /api/v1/videos/:videoId/chapters/generate` (`202`) — Trigger AI-assisted chapter generation grounded in real transcript timestamps (`422` if no valid transcript).
- `GET /api/v1/videos/:videoId/chapters` (`200`) — Latest/approved chapters and availability status.
- `GET /api/v1/videos/:videoId/chapters/drafts` (`200`) — All chapter drafts for the video/asset.
- `GET /api/v1/videos/:videoId/chapters/drafts/:draftId` (`200`) — Single draft with items and validation summary.
- `PUT /api/v1/videos/:videoId/chapters/drafts/:draftId` (`200`) — Update draft chapters (invalidates approval if previously approved; `409` on version mismatch).
- `POST /api/v1/videos/:videoId/chapters/drafts/:draftId/validate` (`200`) — Run deterministic YouTube chapter validator.
- `POST /api/v1/videos/:videoId/chapters/drafts/:draftId/approve` (`200`) — Explicitly approve a valid draft (`422` if validation fails).
- `GET /api/v1/videos/:videoId/chapters/drafts/:draftId/export` (`200`) — Export formatted YouTube chapter text + clipboard payload.

### 4.3 Shorts Discovery & Rendering (`/api/v1/videos` & `/api/v1/shorts`)
- `POST /api/v1/videos/:videoId/shorts/discover` (`202`) — Discover Shorts clip candidates from transcript + chapters + available Phase 4 retention/analytics.
- `GET /api/v1/videos/:videoId/shorts/candidates` (`200`) — List candidates, latest discovery job, and source readiness (local media / transcript / Phase 4 retention availability).
- `GET /api/v1/shorts/candidates/:candidateId` (`200`) — Candidate details + measured signals vs AI score + render history.
- `PUT /api/v1/shorts/candidates/:candidateId` (`200`) — Edit timestamps, title, excerpt, crop mode/offset, subtitle toggle (`400`/`422` for invalid boundaries).
- `POST /api/v1/shorts/candidates/:candidateId/approve` (`200`) — Explicitly approve candidate for rendering.
- `POST /api/v1/shorts/candidates/:candidateId/render` (`202`) — Enqueue 9:16 vertical Shorts render on `video-media` (`422` if no local source media attached; `409` if already rendering).
- `GET /api/v1/shorts/candidates/:candidateId/jobs/:jobId` (`200`) — Render job status & progress.
- `GET /api/v1/shorts/candidates/:candidateId/output` (`200`) — Rendered derivative metadata & authenticated stream URL (`404`/`409` if not rendered).

---

## 5. Frontend Routes & Screens

Existing routes (`/production/video-processing`, `/production/chapters`, `/production/shorts`) are preserved as primary navigation paths while also supporting the canonical deep-link routes:
- `/media`, `/media/assets/:assetId`, `/media/processing`, `/production/video-processing` -> `VideoProcessingView`
- `/studio/chapters`, `/studio/chapters/:videoId`, `/production/chapters` -> `ChaptersGeneratorView`
- `/studio/shorts`, `/studio/shorts/:videoId`, `/production/shorts` -> `ShortsDiscoveryView`

All three screens support English + Arabic (RTL/LTR), Dark + Light themes, responsive desktop/mobile layouts, zero raw enum leaks, explicit loading/empty/error/unavailable states, and no fake metrics.

---

## 6. Worker, Queue, Docker & Deployment Design

- **Queues:** Reuses `video-media` (FFmpeg probing, transcoding, thumbnails, audio extraction, vertical Shorts rendering) and `ai-batch` (Chapters generation & Shorts discovery).
- **Readiness Honesty:** `/api/v1/health/ready` reports `mediaWorker` status (Redis heartbeat + local FFmpeg/FFprobe detection) without falsely claiming media processing is ready when no worker or FFmpeg binary is available.
- **Docker:**
  - `Dockerfile` adds stage `worker-media` (`node:22-bookworm-slim` + `ffmpeg` + non-root `nds` user) while keeping the `runner` app stage lightweight without `ffmpeg`.
  - `docker-compose.yml` configures `worker-media` built from `target: worker-media` sharing `media_storage:/data/media`, `read_only: true`, `tmpfs: [/tmp]`, `cpus: "2.0"`, `mem_limit: 2g`, private `nds_internal` network, zero new public ports.
- **Resource & Storage Considerations:** Recommend >= 2 vCPU, >= 2 GB RAM for `worker-media`, `/tmp` tmpfs >= 512 MB, and >= 20 GB persistent disk on `media_storage` volume depending on upload sizes.

---

## 7. Security, Testing & Known Limitations

- **Security:** Streaming upload size caps (`413`), magic-byte + FFprobe content verification (`415`), UUID filenames + canonical path containment, `execFile` (`shell: false`) with timeouts and cancellation kills, transcript prompt-injection isolation, strict workspace scoping on every query and stream endpoint, rate limiting on upload/process/AI routes.
- **Test Plan:** Unit tests (magic-byte & path validation, profiles, FFprobe/FFmpeg real execution on generated tiny lavfi test clip, SRT/VTT/line transcript parsing, YouTube chapter validator, Shorts boundary & scoring separation), HTTP API & integration tests (upload, process, cancel/retry, chapters CRUD/approval/invalidation, shorts discovery/edit/approve/render), security tests (path traversal, spoofed MIME, oversized upload `413`, cross-workspace `404`, prompt injection, unsafe FFmpeg args), plus full Phase 1–4 regression suite.
- **Known Limitations & External Prerequisites:**
  - Automated audio speech-to-text requires a dedicated STT provider (not yet configured); user-provided timestamped transcripts (SRT/VTT/timestamps) are fully supported today.
  - Docker build, live PostgreSQL `prisma migrate deploy`, live Redis BullMQ execution, and real AI provider calls require the production server environment and will be reported honestly as not executed in this sandbox.
