# NDS Creator Studio — Phase 4 Implementation Plan

**Phase:** Phase 4 — Advanced Analytics & Intelligence Engine  
**Target Repository:** `https://github.com/3omrosama/inmyhome-creator-studio` (`main`)  
**Approved Phase 3 Source Baseline:** `090409533f726dc8818d70d6fe38b45581f88d52` (`feat(studio): integrate Phase 3 AI Content Engine and draft library`)  
**Previous Phase 2 Baseline:** `3281f50752fec4afa135ac8828d2bc94490b9d69` (`feat(youtube): add phase 2 YouTube integration and background sync workers`)  
**Sandbox Note:** The AI Studio workspace sandbox does not mount `.git` metadata (`git rev-parse` is unavailable), nor does it provide live PostgreSQL, Redis, Docker Engine, YouTube OAuth credentials, or AI provider API keys. All verification claims in this plan and the final report strictly reflect what actually ran locally versus what remains to be executed on the production server.

---

## 1. Repository & Current Baseline Audit

### Phase 1–3 Implemented Foundation
- **Phase 1 (Closed & Approved):** PostgreSQL 16 + Prisma ORM, Redis 7 + fail-closed rate limiting, persistent HTTP-only cookie sessions + double-submit CSRF protection, AES-256-GCM encryption vault, tamper-evident SHA-256 audit log chain, deterministic `node:22-bookworm-slim` multi-stage Docker build, bilingual EN/AR + RTL/LTR + Dark/Light UI shell.
- **Phase 2 (Closed & Approved):** Read-only Google OAuth 2.0 + PKCE (`youtube.readonly`, `yt-analytics.readonly`, optional `yt-analytics-monetary.readonly`), encrypted token vault with separate access/refresh IVs and auth tags, soft disconnect preserving history, `YouTubeDataApiClient`, `YouTubeAnalyticsApiClient`, Pacific Time daily quota ledger (`YouTubeQuotaLedger`) with configurable hard-stop %, BullMQ `youtube-sync` worker (`YouTubeSyncJob`), and read-only Phase 2 endpoints under `/api/v1/youtube/*`.
- **Phase 3 (Committed to GitHub & copied to production host, NOT yet rebuilt/migrated in Docker):** Multi-provider `AiOrchestrator` (Gemini + OpenAI adapters with structured JSON & multimodal vision), `AiUsageLog`, `AiGenerationRun`, versioned `ContentDraft` / `ContentDraftVersion`, `ai-batch` BullMQ worker, and 6 AI creation views (Script Writer, Hook Lab, Title & Thumbnail Lab, SEO Studio, Draft Library, AI History).

### Existing Reusable Prisma Models (Preserved — Never Duplicated)
- `Workspace`, `User`, `UserSession`, `AuditLog`
- `AiProviderConfig`, `AiTaskRoute`, `AiUsageLog`, `AiGenerationRun`, `ContentDraft`, `ContentDraftVersion`
- `YouTubeAccount`, `YouTubeChannel`, `YouTubeVideo`
- `YouTubeAnalyticsDaily`, `YouTubeVideoAnalyticsDaily` (already store `metricDate`, `views`, `estimatedMinutesWatched`, `averageViewDurationSec`, `averageViewPercentage`, `subscribersGained`, `subscribersLost`, `estimatedRevenueUsd`, `revenueAvailability`, `metricAvailabilityJson`)
- `YouTubeComment` (already stores top-level comments & replies, `textDisplay`, `textOriginal`, `likeCount`, `totalReplyCount`, `publishedAt`, `availabilityStatus`)
- `YouTubeSyncJob`, `YouTubeQuotaLedger`

### Existing Migrations (Untouched)
1. `20261228000000_phase1_foundation`
2. `20261228100000_phase2_youtube_foundation`
3. `20261228120000_phase3_ai_content_engine`

**New Additive Migration:** `20261229010000_phase4_analytics_intelligence` (strictly later timestamp; purely additive `CREATE TYPE` / `ALTER TYPE ... ADD VALUE IF NOT EXISTS` / `CREATE TABLE` / `CREATE INDEX`).

---

## 2. Phase 4 Module Architecture & Execution Order

### Module A — Channel Analytics
- **UI Routes:** `/analytics/overview` (canonical; `/analytics` preserved as alias), `/analytics/videos`, `/analytics/videos/:videoId`.
- **API Endpoints (mounted at `/api/v1/analytics`):**
  - `GET /api/v1/analytics/overview?channelId=...&preset=7d|28d|90d|365d|custom&startDate=...&endDate=...`
  - `GET /api/v1/analytics/timeseries?channelId=...&preset=...&startDate=...&endDate=...&metric=views|watchTime|avgViewDuration|avgViewPercentage|subscribers|revenue`
  - `GET /api/v1/analytics/videos?channelId=...&startDate=...&endDate=...&search=...&sort=views|watchTime|avgViewPercentage|avgViewDuration|subscribers|publishedAt&order=asc|desc&limit=...&offset=...`
  - `GET /api/v1/analytics/videos/:videoId?startDate=...&endDate=...`
- **Backward Compatibility:** Existing Phase 2 `GET /api/v1/youtube/channels/:channelId/analytics` remains 100% intact.
- **Metric Semantics & Availability:**
  - Every metric carries explicit `availability`: `AVAILABLE`, `NO_DATA`, `NOT_CONNECTED`, `NOT_AUTHORIZED`, `NOT_SUPPORTED`, `PENDING`, `FAILED`.
  - Strict separation between numeric `0` and `null` (unavailable/unauthorized).
  - Period-over-period comparisons compute prior-window totals/averages safely: if prior baseline is `null` or `0`, `deltaPct` is `null` (never `Infinity`, `NaN`, or fake `+100%`), while `deltaAbsolute` is only returned when both windows have available data.
  - Last synced timestamp (`analyticsSyncedAt`) and freshness indicator (`fresh` <= 24h, `stale` > 24h, `never_synced`) surfaced on every response.
  - Zero-dependency inline SVG trend charts (`AnalyticsChart` reused & enhanced) that never fabricate zero points for missing days.

### Module B — Audience Retention
- **UI Route:** `/analytics/retention` (supports `?videoId=...` and navigation from `/analytics/videos/:videoId`).
- **API Endpoints (mounted at `/api/v1/analytics`):**
  - `GET /api/v1/analytics/retention/:videoId` (supports `?refresh=true` when channel is connected to sync from official YouTube Analytics API v2)
  - `POST /api/v1/analytics/retention/:videoId/insights` (returns `409 Conflict` when retention data is unavailable; never fabricates insights from missing/empty data)
- **Official YouTube Analytics API v2 Integration:**
  - Extends `YouTubeAnalyticsApiClient` with `fetchVideoRetentionReport`:
    - `ids=channel==<youtubeChannelId>`
    - `dimensions=elapsedVideoTimeRatio`
    - `metrics=audienceWatchRatio,relativeRetentionPerformance`
    - `filters=video==<youtubeVideoId>;audienceType==ORGANIC`
    - `startDate` (video publish date or channel fallback) to `endDate` (yesterday UTC)
  - Strictly owner-only: validates the video belongs to a workspace-owned `YouTubeChannel` (never available for competitor channels; competitor IDs explicitly return `NOT_SUPPORTED` / `404`).
  - Persists normalized `YouTubeVideoRetentionReport` + ordered `YouTubeVideoRetentionPoint` rows (`elapsedVideoTimeRatio` in `[0.01..1.00]`, `audienceWatchRatio`, `relativeRetentionPerformance`).
  - Derives honest elapsed-time approximations **only** when `YouTubeVideo.durationSec` is known, explicitly labelled as ratio-derived elapsed seconds (`Math.round(ratio * durationSec)`).
  - Optional AI Retention Insights run through Phase 3 `AiOrchestrator` (`AiUsageLog` + `AiGenerationRun`), returning strictly separated **Observed Data** (computed deterministically from stored retention points: intro retention, steepest drop segment, median watch ratio, end retention), **AI Interpretation**, and **Suggested Actions**.

### Module C — Comments Intelligence
- **UI Route:** `/intelligence/comments` (canonical; `/comments` preserved as alias).
- **API Endpoints (mounted at `/api/v1/intelligence/comments`):**
  - `GET /api/v1/intelligence/comments/summary?channelId=...&videoId=...`
  - `GET /api/v1/intelligence/comments/sentiment?channelId=...&videoId=...`
  - `GET /api/v1/intelligence/comments/topics?channelId=...&videoId=...`
  - `GET /api/v1/intelligence/comments/questions?channelId=...&videoId=...`
  - `POST /api/v1/intelligence/comments/analyze` (`202 Accepted` when queued/started, `409 Conflict` when an active job already exists for the same workspace+scope)
  - `GET /api/v1/intelligence/comments/jobs/:jobId`
  - `GET /api/v1/intelligence/comments/:commentId` (inspect source comment + analysis metadata)
- **Read-Only Safety:** Strictly NO auto-reply, NO delete, NO hide, NO moderation actions or routes. Spam-risk indicators (`LOW`, `MEDIUM`, `HIGH`, `UNKNOWN`) are purely advisory for review filtering.
- **Persistence & Processing:**
  - Reuses Phase 2 `YouTubeComment` records (zero text duplication).
  - Adds `YouTubeCommentAnalysis` (1:1 per comment per version), `CommentTopicCluster` (deduplicated normalized topics with `firstObservedAt`, `lastObservedAt`, `commentCount`), `CommentTopicAssignment`, and `CommentAnalysisJob`.
  - Runs asynchronous batch analysis via the existing Phase 3 `ai-batch` BullMQ queue (`server/ai/worker.ts`) with idempotency keys, active-job conflict protection (`409`), analysis versioning (`analysisVersion`), and incremental skip unless `forceReanalyze: true`.
  - Prompt-injection hardening: untrusted viewer comments are wrapped in explicit `<untrusted_comment_data>` delimiters, stripped of control sequences, capped in length, and stripped of author PII (`authorDisplayName`, `authorChannelId`, `authorProfileImageUrl` are NEVER transmitted to AI providers).

### Module D — Competitor Intelligence
- **UI Routes:** `/intelligence/competitors`, `/intelligence/competitors/:competitorId`.
- **API Endpoints (mounted at `/api/v1/intelligence/competitors`):**
  - `GET /api/v1/intelligence/competitors`
  - `POST /api/v1/intelligence/competitors` (`201 Created`, `409 Conflict` on duplicate channel in workspace)
  - `GET /api/v1/intelligence/competitors/compare?channelId=...&competitorIds=...` (registered before `/:competitorId` so `/compare` is never shadowed)
  - `GET /api/v1/intelligence/competitors/:competitorId`
  - `PATCH /api/v1/intelligence/competitors/:competitorId`
  - `DELETE /api/v1/intelligence/competitors/:competitorId` (`204 No Content`)
  - `GET /api/v1/intelligence/competitors/:competitorId/videos`
  - `POST /api/v1/intelligence/competitors/:competitorId/sync` (`202 Accepted`, `409 Conflict` if active sync exists)
  - `POST /api/v1/intelligence/competitors/:competitorId/insights` (optional AI public-pattern summary grounded strictly in tracked public records via Phase 3 `AiOrchestrator`)
- **Public Data & Anti-SSRF Enforcement:**
  - Strictly official YouTube Data API v3 public endpoints only (`channels.list` by `id` or `forHandle` = 1 unit, `playlistItems.list` = 1 unit, `videos.list` = 1 unit; routed through Phase 2 `YouTubeQuotaService` and `YouTubeDataApiClient`). Zero scraping, zero arbitrary URL fetching, zero `search.list` calls.
  - Strict identifier normalizer (`server/intelligence/competitor-identifier.ts`): accepts only `UC[A-Za-z0-9_-]{22}`, `https://(www.|m.)?youtube.com/channel/UC...`, `@handle`, or `https://(www.|m.)?youtube.com/@handle`. Rejects arbitrary domains, IP literals, localhost, custom protocols, and malformed strings.
  - Supports API key (`YOUTUBE_DATA_API_KEY` if configured) OR an active workspace OAuth token via `YouTubeDataApiClient` for official Data API v3 calls; if neither is available, records competitor cleanly with explicit `PENDING` / `NOT_CONNECTED` sync state without failing catastrophically or fabricating metrics.
  - Hidden subscriber counts (`hiddenSubscriberCount: true`) store `subscriberCount = null` and render as `Unavailable (Hidden)` — never `0`.
  - Competitor comparison strictly compares public comparable metrics ONLY (subscribers if public, total views, video count, recent public uploads cadence, average public views/likes/comments per recent video). Never compares private retention, CTR, watch time, or revenue.

---

## 3. Exact Planned File Inventory

| File Path | Status | Purpose | Planned Change |
| --- | --- | --- | --- |
| `docs/phase4_implementation_plan.md` | New | Phase 4 audit & architectural blueprint | Create detailed implementation plan |
| `prisma/schema.prisma` | Existing | Database schema | Add additive Phase 4 enums & models |
| `prisma/migrations/20261229010000_phase4_analytics_intelligence/migration.sql` | New | Additive PostgreSQL migration | Create Phase 4 tables, enums, indexes, FKs |
| `server/types.ts` | Existing | Shared backend DTOs | Add Phase 4 analytics, retention, comments & competitor DTOs |
| `server/youtube/config.ts` | Existing | YouTube API constants & sync priorities | Add `RETENTION_SYNC` & `COMPETITOR_SYNC` priorities |
| `server/youtube/analytics-api.client.ts` | Existing | YouTube Analytics API v2 client | Add official `fetchVideoRetentionReport` (`audienceWatchRatio`, `relativeRetentionPerformance`, `elapsedVideoTimeRatio`, `audienceType==ORGANIC`) |
| `server/youtube/data-api.client.ts` | Existing | YouTube Data API v3 client | Add `fetchPublicChannelByHandle`, `fetchPublicChannelById`, `fetchPublicPlaylistItemsPage`, `fetchPublicVideosBatch` (1-unit quota-guarded) |
| `server/youtube/worker.ts` | Existing | BullMQ `youtube-sync` worker | Support `COMPETITOR_SYNC` dispatch cleanly while preserving Phase 2 sync types |
| `server/ai/worker.ts` | Existing | BullMQ `ai-batch` worker | Extend payload union for `comments_analyze` batch jobs |
| `server/repositories/analytics.repository.ts` | New | Channel/video analytics & retention persistence | Query daily trends, prior-period windows, searchable/sortable video metrics, retention reports & points |
| `server/analytics/analytics.service.ts` | New | Module A Channel Analytics business logic | Compute period comparisons, freshness, explicit availability states, video drilldowns |
| `server/analytics/retention.service.ts` | New | Module B Audience Retention & AI insights | Fetch/store retention curves, deterministic curve telemetry, Phase 3 AI Gateway retention insights |
| `server/routes/analytics.routes.ts` | New | Modules A & B REST router | Mount `/overview`, `/timeseries`, `/videos`, `/videos/:videoId`, `/retention/:videoId`, `/retention/:videoId/insights` |
| `server/repositories/comments-intelligence.repository.ts` | New | Module C persistence | Store/query `YouTubeCommentAnalysis`, `CommentTopicCluster`, `CommentTopicAssignment`, `CommentAnalysisJob` |
| `server/intelligence/comments-intelligence.service.ts` | New | Module C AI analysis & aggregation | Batch comment analysis via `AiOrchestrator` + `ai-batch`, prompt-injection isolation, PII redaction, topic dedup, advisory spam scoring |
| `server/routes/comments-intelligence.routes.ts` | New | Module C REST router | Mount `/summary`, `/sentiment`, `/topics`, `/questions`, `POST /analyze`, `/jobs/:jobId`, `/:commentId` |
| `server/intelligence/competitor-identifier.ts` | New | Strict anti-SSRF YouTube identifier validator | Parse & validate channel IDs, `@handles`, and official YouTube channel URLs |
| `server/repositories/competitor.repository.ts` | New | Module D persistence | CRUD for `CompetitorChannel`, `CompetitorSnapshot`, `CompetitorVideo`, `CompetitorSyncRun` |
| `server/intelligence/competitor.service.ts` | New | Module D sync, comparison & AI trends | Official public Data API sync, quota-guarded, public-only comparison, optional AI summary |
| `server/routes/competitor.routes.ts` | New | Module D REST router | Mount competitor CRUD, `/compare`, `/:competitorId/videos`, `/:competitorId/sync`, `/:competitorId/insights` |
| `server/app.ts` | Existing | Express application factory | Mount `/api/v1/analytics`, `/api/v1/intelligence/comments`, `/api/v1/intelligence/competitors`; update overview phase metadata |
| `src/types/studio.ts` | Existing | Frontend TypeScript contracts | Add Phase 4 DTO types |
| `src/config/routes.ts` | Existing | SPA path resolution | Support `/analytics/overview`, `/analytics/videos`, `/analytics/videos/:videoId`, `/analytics/retention`, `/intelligence/comments`, `/intelligence/competitors`, `/intelligence/competitors/:competitorId` + aliases |
| `src/config/modules.ts` | Existing | Sidebar module registry | Mark `audience-retention` & `competitor-intelligence` as `implemented` (Phase 4) |
| `src/i18n/translations.ts` | Existing | Bilingual EN/AR translations | Add complete EN/AR labels for Channel Analytics, Retention, Comments Intelligence, and Competitors |
| `src/components/RetentionCurveChart.tsx` | New | Accessible interactive SVG retention curve | Plot `audienceWatchRatio` & `relativeRetentionPerformance` vs `elapsedVideoTimeRatio` with hover point inspection |
| `src/views/ChannelAnalyticsView.tsx` | Existing | Module A UI | Upgrade to full Overview + Video Analytics list + Video Detail sub-views with period deltas, freshness, and retention deep links |
| `src/views/AudienceRetentionView.tsx` | New | Module B UI | Video selector, interactive retention curve, curve telemetry, availability banners, AI Insights (Observed / Interpretation / Actions) |
| `src/views/CommentsView.tsx` | Existing | Module C UI | Upgrade into full Comments Intelligence dashboard (Summary, Sentiment, Topic Clusters, Questions & Opportunities, Advisory Spam filter, Source Inspector, Analyze Job tracker) |
| `src/views/CompetitorIntelligenceView.tsx` | New | Module D UI | Competitor list, Add/Edit/Delete/Sync, Detail view (public videos + historical snapshots), Public-Only Comparison view, AI Pattern Summary |
| `src/App.tsx` | Existing | Root SPA router | Wire nested route state (`videoId`, `competitorId`, `analyticsSubView`) and render new Phase 4 views |
| `tests/helpers/in-memory-phase4.ts` | New | Unit/API test harnesses | In-memory repositories & mock API clients for Phase 4 tests |
| `tests/phase4-analytics-retention.test.ts` | New | Modules A & B tests | Period math, zero-division, availability states, retention curve & 409 insights, workspace isolation |
| `tests/phase4-comments-intelligence.test.ts` | New | Module C tests | Prompt-injection safety, PII redaction, topic dedup, job 409 conflict, read-only guarantee |
| `tests/phase4-competitors.test.ts` | New | Module D tests | Identifier validation/SSRF rejection, hidden subscribers, quota guard, public-only comparison, CRUD |
| `tests/phase4-frontend-routes.test.ts` | New | Routing & module registry tests | Verify all Phase 4 routes, nested IDs, aliases, and implemented status |

---

## 4. Security, Quota & Combined Deployment Strategy

- **Workspace Isolation (Anti-IDOR):** Every repository query and route handler filters strictly by `req.session!.workspaceId`. Cross-workspace IDs return `404` without revealing existence.
- **No Secret Leakage:** Zero tokens, provider API keys, or encrypted ciphertexts appear in API responses, BullMQ payloads, or error logs.
- **Quota Discipline:** Competitor syncs use `channels.list` (1 unit), `playlistItems.list` (1 unit), and `videos.list` (1 unit per 50 videos) via `YouTubeQuotaService` (Pacific Time ledger + configurable hard-stop %). `search.list` (100 units) is completely avoided. YouTube Analytics API v2 reports (channel daily, video performance, audience retention) use Google's separate Analytics query pool (`countsAgainstDataApiPool: false`).
- **Combined Phase 3 + Phase 4 Production Deployment:** Because Phase 3 is committed on GitHub and copied to the server host but NOT yet rebuilt/migrated inside Docker, production deployment will pull `main`, run `docker compose build app`, apply both `20261228120000_phase3_ai_content_engine` and `20261229010000_phase4_analytics_intelligence` via `npx prisma migrate deploy` (never `docker compose down -v`), and restart `app` with full health verification at `http://SERVER_HOST:3210`.
- **Preserved Open Items (Phase 1–3):** Live Google OAuth activation, real YouTube channel connection, live AI provider API key verification in production, and Phase 5–7 modules remain explicitly open and unmasked.
