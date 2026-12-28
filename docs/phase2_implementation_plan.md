# NDS Creator Studio — Phase 2: YouTube Integration & Data Foundation
## Repository Audit & Approved Implementation Plan

- **Repository:** `https://github.com/3omrosama/inmyhome-creator-studio`
- **Target Branch:** `main`
- **Approved Phase 1 Baseline Commits:** `78733d8` (Phase 1), `7dbc2bc` (Phase 1.1), `bde1b75` (Phase 1.2), `f9b1a7b` (Phase 1.3)
- **Pending Phase 1 Runtime Verification (Independent of Phase 2):** Two live infrastructure integration tests in `tests/infrastructure.integration.test.ts` remain pending server execution (`RUN_INFRA_TESTS=true`).

---

## 1. Current Architecture Assessment

The existing codebase is a **Modular Monolith** built on Node.js 22 (`node:22-bookworm-slim`), TypeScript, Express, Prisma 6 (PostgreSQL 16), ioredis + BullMQ (Redis 7), and React 19 + Vite 8 + Tailwind CSS v4 with full EN (LTR) / AR (RTL) localization and Dark / Light themes.

### Reusable Phase 1 Components
- `server/crypto.ts` — AES-256-GCM encryption (`encryptSecret`, `decryptSecret`), `generateOpaqueToken`, `sha256Hex`, `timingSafeCompareSecret`, `sanitizeAuditMetadata`.
- `server/auth.ts` & `server/repositories/auth.repository.ts` — `requireAuth`, strict workspace membership validation, CSRF verification, `HttpOnly` sessions.
- `server/repositories/audit.repository.ts` — Tamper-evident hash-chained PostgreSQL audit trail (`trg_audit_log_immutable`).
- `server/repositories/workspace.repository.ts` — Primary workspace settings including `youtubeQuotaHardStopPct` (50–95%, default 85%).
- `server/db/prisma.ts` — Singleton Prisma client and health checks.
- `server/redis/client.ts` — Redis client, caching, safe category-only diagnostics, fail-closed production rate limiting, and BullMQ `getQueue(QUEUE_NAMES.YOUTUBE_SYNC)`.
- `src/lib/api.ts`, `src/App.tsx`, `src/components/Sidebar.tsx`, `src/components/TopBar.tsx`, `src/i18n/translations.ts` — Existing UI shell, cookie/CSRF API helper, RTL/LTR & theme management.

---

## 2. Codebase Conflicts Identified & Resolved

1. **`YouTubeAccount` AES-256-GCM IV Reuse Hazard:** Phase 1 schema defined both `accessTokenEnc` and `refreshTokenEnc` with only a single `encryptionIv`/`encryptionAuthTag`. **Fix:** Preserve `accessTokenEnc`/`encryptionIv`/`encryptionAuthTag` for access tokens, add dedicated `refreshTokenIv` and `refreshTokenAuthTag`, and make encrypted token columns nullable so soft disconnect/revocation can wipe token ciphertexts cleanly.
2. **`YouTubeChannel` Missing Sync Metadata & Uploads Playlist:** Added additive columns (`description`, `customUrl`, `publishedAt`, `country`, `uploadsPlaylistId`, `hiddenSubscriberCount`, `connectionStatus`, `connectedAt`, `disconnectedAt`, `lastSuccessfulSyncAt`, `lastSyncErrorCode`, `etag`, `videoSyncCursor`, `lastVideoPublishedAt`, `commentsSyncedAt`, `analyticsSyncedAt`) so video sync uses `playlistItems.list` (1 unit) instead of `search.list` (100 units).
3. **Soft Disconnect Preserving History:** `YouTubeChannel.accountId` has `onDelete: Cascade`; disconnect therefore revokes at Google (best-effort), wipes encrypted token columns, sets `YouTubeAccount.status = REVOKED` and `YouTubeChannel.connectionStatus = DISCONNECTED`, and never hard-deletes accounts/channels or cascades away video/analytics/comment history.
4. **Dedicated `YouTubeSyncJob` Table:** Phase 1 `ProcessingJob` is strictly bound to Phase 5 `MediaAsset` (`mediaAssetId` NOT NULL). Leave `ProcessingJob` untouched and introduce a dedicated `YouTubeSyncJob` model.
5. **Pacific Time Quota Boundary:** YouTube Data API v3 daily quotas reset at midnight `America/Los_Angeles` (not UTC). Compute `quotaDate` in `America/Los_Angeles` and extend `YouTubeQuotaLedger` with optional `channelId`, `operationName`, `status`, `httpStatus`, `errorReason`.
6. **OAuth Callback Cookie/CSRF Safety:** Google redirects via cross-site top-level `GET` to `/api/v1/youtube/oauth/callback`. Store single-use `state` + PKCE `code_verifier` + `workspaceId` + `userId` + `browserNonceHash` in Redis (`TTL=600s`, fail-closed in production) and bind it to a short-lived `HttpOnly; SameSite=Lax` cookie (`nds_yt_oauth_state`).
7. **Zero New npm Dependencies:** No charting library is installed in `package.json`; analytics charts are rendered as lightweight, responsive, RTL-safe SVG components so `package.json` and `package-lock.json` stay completely unchanged.
8. **`BigInt` JSON Serialization:** All Prisma `BigInt` fields (`subscriberCount`, `viewCount`, `likeCount`, `commentCount`, `estimatedMinutesWatched`) are normalized safely in repository mappers.
9. **Live System Overview Counts:** `/api/v1/system/overview` queries real `connectedAccounts` and `connectedChannels` counts from PostgreSQL.

---

## 3. Database Schema & Non-Destructive Migration

Additive migration `prisma/migrations/20261228100000_phase2_youtube_foundation/migration.sql`:
- Extends `YouTubeAccountStatus` with `DISCONNECTED`.
- Adds enums: `YouTubeChannelConnectionStatus`, `YouTubeAvailabilityStatus`, `YouTubeMetricAvailability`, `YouTubeSyncType`, `YouTubeSyncMode`, `YouTubeSyncJobStatus`.
- Extends `YouTubeAccount`, `YouTubeChannel`, and `YouTubeQuotaLedger` non-destructively.
- Creates `YouTubeVideo`, `YouTubeAnalyticsDaily`, `YouTubeVideoAnalyticsDaily`, `YouTubeComment`, and `YouTubeSyncJob` with full workspace foreign keys, unique constraints, and query indexes.

---

## 4. Architecture & Scope Coverage (Modules A–I)

- **Module A (OAuth 2.0 + PKCE):** Minimum read-only scopes (`openid`, `email`, `youtube.readonly`, `yt-analytics.readonly`, plus optional `yt-analytics-monetary.readonly` gated by config), Redis single-use state + `SameSite=Lax` nonce cookie, independent AES-256-GCM IVs for access & refresh tokens, Redis distributed lock for concurrent access token refresh, refresh token rotation, `invalid_grant` revocation handling, soft disconnect.
- **Module B (Channel Management):** Discovery via `channels.list?mine=true`, duplicate prevention via `@@unique([workspaceId, youtubeChannelId])`, metadata/statistics/status tracking, workspace-isolated endpoints.
- **Module C (Video Synchronization):** Initial & incremental paginated sync via `uploadsPlaylistId` → `playlistItems.list` (1 unit) + batched `videos.list` (50 IDs = 1 unit), checkpoint persistence, safe upserts, unavailable/deleted reconciliation.
- **Module D (YouTube Analytics API):** Separate `YouTubeAnalyticsApiClient` (`youtubeanalytics.googleapis.com/v2/reports`), daily channel & video-level metrics, unique constraints preventing duplicates, historical period re-sync, strict separation of `0` vs `UNAVAILABLE` vs `UNAUTHORIZED`.
- **Module E (Read-Only Comments):** Paginated `commentThreads.list` + `comments.list` replies, duplicate prevention, unavailable/deleted reconciliation. Write/reply/moderation endpoints are explicitly excluded.
- **Module F (Quota Management):** Official cost map, Pacific Time reset window, pre-execution hard-stop guard using `Workspace.youtubeQuotaHardStopPct`, `quotaExceeded` deferral, `rateLimitExceeded` exponential backoff with jitter & max retry cap, priority-aware scheduling.
- **Module G (BullMQ Background Jobs):** Worker on existing `QUEUE_NAMES.YOUTUBE_SYNC`, deduplicated enqueueing, checkpoints, concurrency limits, graceful shutdown in `server.ts`, zero secrets in payloads/logs.
- **Module H (Frontend Integration):** Module 2 YouTube Hub (Connections, Channel Details, Videos, Sync Center, Quota Monitor), Module 8 Channel Analytics (zero-dependency SVG charts, date ranges, availability badges), Module 12 Read-Only Comments Explorer, live Dashboard KPIs—all EN (LTR) / AR (RTL) and Dark / Light.
- **Module I (Security & Data Integrity):** Anti-IDOR workspace scoping, strict CSRF, zero token leakage, audit logging, preserved Phase 1 security invariants.

---

## 5. Explicitly Excluded From Phase 2

Video publishing, scheduled publishing, video editing/deletion, comment replies/moderation, audience retention curves, competitor analysis, Shorts generation, video editing, and SaaS billing remain out of scope for Phase 2.
