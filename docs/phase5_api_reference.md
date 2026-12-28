# NDS Creator Studio — Phase 5 API Reference

All Phase 5 endpoints are authenticated via the existing Phase 1 session cookie (`nds_session` + `X-CSRF-Token` on mutations) or `Authorization: Bearer <token>`, strictly workspace-scoped (anti-IDOR), rate-limited via Redis (fail-closed in production), and return the standard `{ data, meta }` / `{ error, meta }` JSON envelope.

> **Governance & Platform Policy Guarantees**
> - No automatic YouTube publishing or video metadata mutation endpoints exist in Phase 5.
> - No unofficial YouTube video downloading (`yt-dlp` / scraping) exists; vertical Shorts rendering requires an uploaded local source media asset (`422 LOCAL_MEDIA_REQUIRED` otherwise).
> - Original uploaded source files are never overwritten; FFmpeg outputs are saved as linked derivatives.

---

## 1. Video Processing & Media Pipeline (`/api/v1/media/*`)

### `POST /api/v1/media/assets`
Streams a video or audio file directly to confined local storage (`MEDIA_STORAGE_PATH`) using either `multipart/form-data` (`file` field + optional `title`, `youtubeVideoId`) or direct binary body (`Content-Type: video/mp4`, etc. + optional `X-File-Name`, `X-Asset-Title`, `X-YouTube-Video-Id`).

- **Security:** Enforces `MEDIA_MAX_UPLOAD_MB` (`413 UPLOAD_TOO_LARGE`), computes SHA-256 during streaming, inspects leading magic bytes (`415 UNSUPPORTED_MEDIA_TYPE` for disguised/unsupported payloads), sanitizes display filenames, and stores files exclusively under UUID storage keys.
- **Metadata:** Executes `ffprobe` (shell-free) when available to populate duration, dimensions, aspect ratio, FPS, codecs, stream presence, and compatibility status.
- **Response:** `201 Created` -> `{ data: { asset: MediaAssetDto } }`

### `GET /api/v1/media/assets`
Lists workspace media assets with optional filters: `assetKind` (`SOURCE` | `DERIVATIVE` | `THUMBNAIL` | `AUDIO` | `SUBTITLE`), `youtubeVideoId`, `parentAssetId`, `q`, `limit`, `offset`.
- **Response:** `200 OK` -> `{ data: { items: MediaAssetDto[], total: number } }`

### `GET /api/v1/media/assets/:assetId`
Returns single asset details including probed stream metadata and derivative/job counts.
- **Errors:** `404 MEDIA_ASSET_NOT_FOUND`

### `GET /api/v1/media/assets/:assetId/metadata`
Returns `{ assetId, status, mimeType, sizeBytes, sizeBytesExact, sha256Checksum, metadata }`.

### `GET /api/v1/media/assets/:assetId/derivatives`
Returns all derivative assets (`WEB_1080P`, `WEB_720P`, `SHORTS_VERTICAL`, `AUDIO_ONLY`, `THUMBNAIL_FRAME`) linked to a source asset.

### `GET /api/v1/media/assets/:assetId/stream`
Authenticated byte-range streaming endpoint (`Accept-Ranges: bytes`, supports `Range: bytes=start-end` -> `206 Partial Content`). Add `?download=1` for `Content-Disposition: attachment`.
- **Security:** `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, confined storage path validation.

### `DELETE /api/v1/media/assets/:assetId`
Deletes a media asset and its physical file on disk.
- **Guards:** Returns `409 ASSET_HAS_ACTIVE_JOBS` if any `QUEUED` or `PROCESSING` job references the asset.
- **Response:** `204 No Content`

### `GET /api/v1/media/profiles`
Lists all 6 supported FFmpeg processing profiles (`ORIGINAL`, `WEB_1080P`, `WEB_720P`, `SHORTS_VERTICAL`, `AUDIO_ONLY`, `THUMBNAIL_FRAME`) and live FFmpeg/FFprobe runtime availability.

### `POST /api/v1/media/assets/:assetId/process`
Enqueues a background FFmpeg processing job on the BullMQ `video-media` queue.
- **Body:**
  ```json
  {
    "profileCode": "WEB_720P",
    "startSec": 0,
    "endSec": 30,
    "thumbnailTimestampSec": 2,
    "cropMode": "CENTER",
    "cropOffsetX": 0
  }
  ```
- **Responses:**
  - `202 Accepted` -> `{ data: { job: MediaProcessingJobDto, queuedInBullMq: boolean } }`
  - `409 PROCESSING_JOB_ALREADY_ACTIVE` (deduplication guard for same asset+profile)
  - `422 PROFILE_INCOMPATIBLE` (e.g., `AUDIO_ONLY` on a video without an audio stream)

### `GET /api/v1/media/jobs` & `GET /api/v1/media/jobs/:jobId`
Lists or fetches media processing jobs (`status`, `progressPct`, `attemptCount`, `errorCode`, `errorMessageSafe`, `outputAssetId`).

### `POST /api/v1/media/jobs/:jobId/retry`
Re-queues a `FAILED` or `CANCELLED` job (`202 Accepted`; `409 JOB_NOT_RETRYABLE` otherwise).

### `POST /api/v1/media/jobs/:jobId/cancel`
Cancels a `QUEUED` or `PROCESSING` job and terminates its active FFmpeg child process if running (`200 OK`; `409 JOB_NOT_CANCELLABLE` otherwise).

---

## 2. Transcripts & Chapters Generator (`/api/v1/videos/:videoId/*`)

`:videoId` accepts either a synced YouTube video ID (`YouTubeVideo.id`) or a local uploaded media asset ID (`MediaAsset.id`) in the active workspace.

### `GET /api/v1/videos/:videoId/transcript`
Returns resolved video target, latest stored `VideoTranscriptDto` (or `null`), and honest `sttProvider` availability status.

### `POST /api/v1/videos/:videoId/transcript`
Parses and persists a timestamped transcript in SRT, WebVTT, `MM:SS` / `HH:MM:SS` lines, or structured JSON segments.
- **Body:**
  ```json
  {
    "rawText": "00:00 Intro\n00:35 Setup\n01:20 Demo",
    "format": "auto",
    "language": "en",
    "sourceType": "USER_UPLOADED"
  }
  ```
- **Errors:** `400 MISSING_TIMESTAMPS` / `400 INVALID_TRANSCRIPT_FORMAT`, `422 STT_PROVIDER_NOT_CONFIGURED` (if `requestAutomaticStt: true` when no STT engine is configured).
- **Response:** `201 Created`

### `POST /api/v1/videos/:videoId/chapters/generate`
Generates a grounded YouTube chapter draft via the existing `AiOrchestrator` (`taskType: 'chapters_generation'`). Transcript content is sanitized and isolated inside `<untrusted_transcript_data>` boundaries to prevent prompt injection.
- **Body:** `{ "locale": "en", "maxChapters": 10, "draftTitle": "Optional Title" }`
- **Errors:** `422 TRANSCRIPT_REQUIRED` if no timestamped transcript exists.
- **Response:** `202 Accepted` -> `{ data: { draft: VideoChapterDraftDto, transcript: VideoTranscriptDto } }`

### `GET /api/v1/videos/:videoId/chapters` & `GET /api/v1/videos/:videoId/chapters/drafts` & `GET /api/v1/videos/:videoId/chapters/drafts/:draftId`
Retrieves latest chapter draft, draft history, or a specific draft with deterministic `validation` report and ready-to-paste `formattedText`.

### `PUT /api/v1/videos/:videoId/chapters/drafts/:draftId`
Updates chapter items/timestamps with optimistic locking (`expectedVersion`).
- **Approval Invalidation Rule:** Editing timestamps or titles on an `APPROVED` draft automatically transitions status to `NEEDS_REAPPROVAL` and logs an `chapters.approval_invalidated` audit event.
- **Errors:** `409 DRAFT_VERSION_CONFLICT` when `expectedVersion` is stale.

### `POST /api/v1/videos/:videoId/chapters/drafts/:draftId/validate`
Runs deterministic YouTube Chapter compliance rules (`startsAtZero`, `minimumCountMet >= 3`, `strictlyIncreasing`, `minimumDurationMet >= 10s`, `withinVideoDuration`).

### `POST /api/v1/videos/:videoId/chapters/drafts/:draftId/approve`
Explicitly approves a chapter draft (`200 OK`, records `approvedAt`, `approvedByUserId`, `approvedDigest`).
- **Errors:** `422 CHAPTERS_VALIDATION_FAILED` if any YouTube chapter rule fails.

### `GET /api/v1/videos/:videoId/chapters/drafts/:draftId/export`
Returns `{ draftId, title, status, valid, plainText, youtubeDescriptionBlock, items }` for one-click copy/paste into YouTube Studio (never auto-publishes).

---

## 3. Shorts Discovery & Vertical Rendering (`/api/v1/videos/:videoId/shorts/*` & `/api/v1/shorts/*`)

### `POST /api/v1/videos/:videoId/shorts/discover`
Runs grounded Shorts candidate discovery via `AiOrchestrator` (`taskType: 'shorts_discovery'`) using real timestamped transcript segments, optional chapters, local media presence, and Phase 4 Audience Retention data **only when `availabilityStatus === 'AVAILABLE'`**.
- **Strict Metric Honesty:** Measured signals (`durationSec`, `transcriptWordCount`, `wordsPerMinute`, `hasLocalSourceMedia`, `retentionDataAvailable`, `retentionAvgWatchPct`, `retentionPeakWatchPct`) are strictly separated from AI editorial scores (`aiScore`, `hookStrength`, `standaloneClarity`, `pacingFit`). Unavailable retention is always `null`, never `0`.
- **Responses:** `202 Accepted`, `409 SHORTS_DISCOVERY_ALREADY_RUNNING`, `422 TRANSCRIPT_REQUIRED`.

### `GET /api/v1/videos/:videoId/shorts/candidates` & `GET /api/v1/shorts/candidates/:candidateId`
Lists or inspects Shorts candidates with measured signals, AI score breakdown, framing settings, and latest render job.

### `PUT /api/v1/shorts/candidates/:candidateId`
Updates clip boundaries (`startSec`, `endSec`), `title`, `explanation`, `cropMode` (`CENTER` | `CUSTOM_OFFSET` | `BLUR_BACKGROUND`), `cropOffsetX` (`-1..1`), `burnSubtitles`, or `status` (`DISCOVERED` | `REJECTED`), with optimistic locking (`expectedVersion` -> `409 CANDIDATE_VERSION_CONFLICT`). Modifying boundaries or framing on an `APPROVED` candidate resets approval to `DISCOVERED`.

### `POST /api/v1/shorts/candidates/:candidateId/approve`
Explicitly approves a Shorts candidate for vertical rendering (`200 OK`).

### `POST /api/v1/shorts/candidates/:candidateId/render`
Enqueues a 9:16 vertical MP4 render (`1080x1920`, H.264/AAC, `+faststart`, optional burned-in SRT subtitles) via FFmpeg on the `video-media` queue.
- **Body:** `{ "sourceAssetId": "optional_override", "cropMode": "BLUR_BACKGROUND", "cropOffsetX": 0, "burnSubtitles": true }`
- **Errors:**
  - `422 LOCAL_MEDIA_REQUIRED` when no local uploaded source video is linked
  - `409 SHORTS_RENDER_ALREADY_ACTIVE` if a render is already queued/running
- **Response:** `202 Accepted` -> `{ data: { renderJob: ShortsRenderJobDto, queuedInBullMq: boolean } }`

### `GET /api/v1/shorts/candidates/:candidateId/jobs/:jobId`
Polls render job status and progress (`0–100%`).

### `GET /api/v1/shorts/candidates/:candidateId/output`
Returns the rendered vertical Short `outputAsset` metadata plus authenticated `streamUrl` and `downloadUrl` (`404 SHORTS_OUTPUT_NOT_RENDERED` if not yet rendered).

---

## 4. Health & System Readiness Extensions

- `GET /api/v1/health/ready` now includes a `media` block:
  - `storageWritable`, `storagePath`, `workerActive`, `workerFfmpegAvailable`, `workerFfprobeAvailable`, `workerLastHeartbeatAt`.
- `GET /api/v1/system/overview` now reports `currentPhase: 5`, `implementedModulesCount: 17`, `totalModulesCount: 21`.
