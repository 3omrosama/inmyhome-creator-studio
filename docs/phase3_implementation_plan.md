# NDS Creator Studio — Phase 3 Implementation Plan
**AI Content Engine & Content Intelligence**

---

## 1. Repository Audit & Baseline Verification

- **Repository:** `https://github.com/3omrosama/inmyhome-creator-studio`
- **Target Branch:** `main`
- **Phase 2 Baseline Commit (reported by operator):** `3281f50752fec4afa135ac8828d2bc94490b9d69` (`feat(youtube): add phase 2 YouTube integration and background sync workers`)
- **Sandbox Workspace State:** The local build workspace does not contain a `.git` directory (`git` metadata is not mounted in this environment), so commit/push steps cannot execute directly inside this container; exact file changes and deployment/commit instructions are documented in the final report.
- **Approved Phase 1 & Phase 2 Baseline (Preserved Intact):**
  - **Runtime & Build:** React 19 + TypeScript + Vite 8 frontend, Node.js + TypeScript (`tsx`) + Express 4 backend, PostgreSQL 16 + Prisma 6, Redis 7 + BullMQ 6, Docker Compose (`node:22-bookworm-slim`, host port `3210`).
  - **Zero New Dependencies Policy:** `package.json` and `package-lock.json` remain unchanged so Docker `npm ci` builds stay deterministic on `node:22-bookworm-slim`.
  - **Existing Security & Auth:** Persistent PostgreSQL `AuthSession` with HttpOnly session cookie + double-submit `X-CSRF-Token`, scrypt password hashing, Redis-backed fail-closed production rate limiting, AES-256-GCM encryption (`server/crypto.ts`), tamper-evident SHA-256 hash-chained `AuditLog`.
  - **Existing Phase 2 YouTube Surface:** All `/api/v1/youtube/*` endpoints (`/channels`, `/config`, `/quota`, `/sync/jobs`, `/sync/trigger`, `/oauth/*`, `/videos`, `/analytics`, `/comments`), `YouTubeSyncWorker` (`youtube-sync` queue, concurrency 2), and Phase 1/2 Prisma migrations remain completely untouched.
  - **Outstanding Pre-Existing Items (Documented, Non-Blocking):**
    1. Two live PostgreSQL/Redis integration tests in `tests/infrastructure.integration.test.ts` remain skipped in sandbox environments without live DB/Redis daemons.
    2. Real Google Cloud OAuth configuration and live YouTube channel connection remain intentionally paused by operator decision; Phase 3 works fully with zero YouTube OAuth credentials and uses local channel/video records only as optional context.

---

## 2. Existing Architecture Assessment

### 2.1 Existing AI Gateway & Provider Infrastructure
- **`server/ai/interface.ts`**: Defines `AiProviderAdapter`, `AiGenerationRequest`, `AiGenerationResponse`, `AiHealthResult`, `AiProviderCapabilities` (`streaming`, `structuredJson`, `visionMultimodal`, `audioInput`).
- **`server/ai/adapters/gemini.ts`**: Uses `@google/genai` SDK (`GoogleGenAI`) via `ai.interactions.create()` with `GEMINI_API_KEY` from `process.env`. Models: `gemini-helium`, `gemini-3.5-flash-lite`, `gemini-4-neon`. Supports vision and structured JSON.
- **`server/ai/adapters/openai.ts`**: Calls `https://api.openai.com/v1/chat/completions` with `OPENAI_API_KEY` from `process.env`. Models: `gpt-4o-mini`, `gpt-4o`, `o3-mini`. Supports vision (`gpt-4o`, `gpt-4o-mini`) and JSON object mode.
- **`server/ai/adapters/extensible.ts`**: Planned stubs for `anthropic` and `custom_openai_compat` (left intact).
- **`server/ai/orchestrator.ts`**: Single central `AiOrchestrator` reading `AiProviderConfig` and `AiTaskRoute` from `AiRepository` (`server/repositories/ai.repository.ts`) and writing every call to `AiUsageLog`.
- **Phase 3 Gateway Extensions:** Extend `AiGenerationRequest`, `GeminiProviderAdapter`, `OpenAiProviderAdapter`, and `AiOrchestrator` in place to support structured JSON output, multimodal image inputs (for vision-capable models only), strict request timeouts, normalized error classification (429 rate limits, timeouts, missing configuration, malformed outputs, unsupported vision capability), and optional `estimatedCostUsd` accounting on `AiUsageLog`.

### 2.2 Existing Queue & Worker Architecture
- **`server/redis/client.ts`**: Registers `QUEUE_NAMES = { YOUTUBE_SYNC: 'youtube-sync', YOUTUBE_PUBLISH: 'youtube-publish', AI_BATCH: 'ai-batch', VIDEO_MEDIA: 'video-media' }`.
- **`server/youtube/worker.ts`**: BullMQ worker on `youtube-sync` (concurrency 2) started/stopped cleanly in `server.ts`. Remains untouched.
- **Phase 3 Queue Integration:** Add `server/ai/worker.ts` reusing the existing `ai-batch` queue for optional async AI generation runs with strict concurrency, retry limits, idempotent run updates, and zero credentials in payloads or logs, while serving interactive studio generation endpoints synchronously through `AiOrchestrator` with timeout protection.

### 2.3 Existing Prisma Schema & Migrations
- Existing migrations (immutable):
  - `prisma/migrations/20261228000000_phase1_foundation/migration.sql`
  - `prisma/migrations/20261228100000_phase2_youtube_foundation/migration.sql`
- Existing AI models: `AiProviderConfig`, `AiTaskRoute`, `AiUsageLog`.
- Existing content placeholder: `ContentProject` (left intact for future editorial calendar/publishing phases).

### 2.4 Existing Frontend Routing & Navigation
- **`src/App.tsx`**: Previously tracked `activeModule` purely in React state (`useState<ModuleId>('dashboard')`) without syncing `window.location.pathname` or handling `popstate`, causing nested URLs and refreshes to remain at `/`.
- **`src/config/modules.ts`**: Registry of 19 studio modules across 7 domains.
- **`src/components/Sidebar.tsx`** & **`src/components/TopBar.tsx`**: Dual-theme (Dark/Light), bilingual (EN LTR / AR RTL) layout shell.

---

## 3. Phase 3 Screens & Route Architecture

| Navigation Area | Screen | Route | Module ID |
| --- | --- | --- | --- |
| AI Studio (`ai-creation`) | Script Writer | `/ai/script-writer` | `script-writer` |
| AI Studio (`ai-creation`) | Hook Lab | `/ai/hook-lab` | `hook-generator` |
| AI Studio (`ai-creation`) | Title & Thumbnail Lab | `/ai/title-thumbnail` | `title-thumbnail` |
| AI Studio (`ai-creation`) | SEO Studio | `/ai/seo-studio` | `seo-assistant` |
| AI Studio (`ai-creation`) | Generation History | `/ai/history` | `ai-history` |
| Content (`production`) | Draft Library | `/content/drafts` | `draft-library` |

Existing modules also receive canonical URL paths (`/`, `/youtube`, `/analytics`, `/comments`, `/settings/ai`, `/settings/app`, etc.) with `window.history.pushState`, `popstate` support, `<a href>` sidebar navigation, and an Express `/api/*` JSON 404 guard so API endpoints never fall through to SPA HTML.

---

## 4. Phase 3 Backend API Contract

All endpoints require existing `requireAuth` session authentication, CSRF validation on mutations, workspace ownership checks, and safe sanitized errors:

- **Script Writer**
  - `POST /api/v1/ai/scripts/generate` (`200`/`201`, `400`, `401`, `403`, `429`, `503`)
  - `POST /api/v1/ai/scripts/:id/regenerate` (`200`, `400`, `401`, `403`, `404`, `429`, `503`)
- **Hook Lab**
  - `POST /api/v1/ai/hooks/evaluate` (`200`, `400`, `401`, `403`, `429`, `503`)
  - `POST /api/v1/ai/hooks/improve` (`200`, `400`, `401`, `403`, `429`, `503`)
- **Title & Thumbnail Lab**
  - `POST /api/v1/ai/titles/analyze` (`200`, `400`, `401`, `403`, `413`, `429`, `503`)
  - `POST /api/v1/ai/thumbnails/analyze` (`200`, `400`, `401`, `403`, `413`, `415`, `429`, `503`)
- **SEO Studio**
  - `POST /api/v1/ai/seo/generate` (`200`, `400`, `401`, `403`, `429`, `503`)
- **Draft Library**
  - `GET /api/v1/content/drafts` (`200`, `401`, `403`)
  - `POST /api/v1/content/drafts` (`201`, `400`, `401`, `403`, `409`)
  - `GET /api/v1/content/drafts/:id` (`200`, `401`, `403`, `404`)
  - `PATCH /api/v1/content/drafts/:id` (`200`, `400`, `401`, `403`, `404`, `409`)
  - `DELETE /api/v1/content/drafts/:id` (`204`, `401`, `403`, `404`)
  - `GET /api/v1/content/drafts/:id/versions` (`200`, `401`, `403`, `404`)
  - `POST /api/v1/content/drafts/:id/versions` (`201`, `400`, `401`, `403`, `404`)
- **Generation History & Usage**
  - `GET /api/v1/ai/history` (`200`, `401`, `403`)
  - `GET /api/v1/ai/history/:id` (`200`, `401`, `403`, `404`)
  - `GET /api/v1/ai/usage` (`200`, `401`, `403`)

---

## 5. Database Design & Additive Migration

- **New Migration:** `prisma/migrations/20261228120000_phase3_ai_content_engine/migration.sql`
- **New Enums:** `ContentDraftType` (`SCRIPT`, `HOOK`, `TITLE_ANALYSIS`, `THUMBNAIL_ANALYSIS`, `SEO_PACKAGE`), `ContentDraftStatus` (`DRAFT`, `IN_REVIEW`, `APPROVED`, `ARCHIVED`), `AiGenerationRunStatus` (`QUEUED`, `PROCESSING`, `COMPLETED`, `FAILED`).
- **New Models:**
  - `ContentDraft` (workspace-scoped, optional `channelId` & `videoId` with `ON DELETE SET NULL`, `currentVersionNumber`, `status`, `archivedAt`).
  - `ContentDraftVersion` (immutable snapshots, `@@unique([draftId, versionNumber])`, optional `generationRunId`, created inside Prisma `$transaction`).
  - `AiGenerationRun` (lightweight execution tracking linked to `AiUsageLog` via `usageLogId` and optional `draftId`, stores safe metadata only — zero secrets and zero raw prompts).
- **Additive Column on `AiUsageLog`:** `estimatedCostUsd DOUBLE PRECISION` (nullable) to keep `AiUsageLog` as the single authoritative usage accounting table.

---

## 6. Phase 2 UI Defect Remediation Locations

1. **Defect 1 — Arabic Bidi Counter Reversal (`2/7` -> `7/2`):**
   - Add `src/components/BidiCounter.tsx` using `<bdi dir="ltr" className="inline-block [unicode-bidi:isolate] font-mono tabular-nums">`.
   - Apply in `src/views/DashboardView.tsx` (phase counter, module count, active AI providers counter) and `src/views/YouTubeWorkspaceView.tsx` (quota ratio counter).
2. **Defect 2 — YouTube Environment Labels Spacing (`YOUTUBE_CLIENT_SECRET` / `YOUTUBE_REDIRECT_URI`):**
   - Fix cramped 3-column grid in `src/views/DashboardView.tsx` (replace with clean stacked key-value rows with `dir="ltr"` env labels and generous horizontal gap) and add clear spacing/wrapping in `src/views/YouTubeWorkspaceView.tsx`.
3. **Defect 3 — Quota Monitor Misleading Wording (`Remaining Before Hard Stop`):**
   - Update `src/views/YouTubeWorkspaceView.tsx` and `src/i18n/translations.ts` (EN & AR) to separate **Consumed Today** (`used / dailyLimit` + `% consumed`), **Safety Hard-Stop Cap** (`effectiveCap` units = `hardStopPct%` of pool), and **Remaining Before Cap** (`remainingBeforeHardStop` units left before cap). Preserve exact backend quota math and API payload.
4. **Defect 4 — Sync Center Raw Enums, Videos Empty State, and Deep Links:**
   - Translate all user-facing enum labels (`CHANNEL_SYNC`, `VIDEO_SYNC`, `ANALYTICS_SYNC`, `COMMENTS_SYNC`, `INITIAL`, `INCREMENTAL`, `MANUAL`, `QUEUED`, `PROCESSING`, `COMPLETED`, `FAILED`, `DEFERRED_QUOTA`, `CANCELLED`, `AVAILABLE`, `UNAVAILABLE`, `DELETED`, `CONNECTED`, `DISCONNECTED`) in `src/views/YouTubeWorkspaceView.tsx` and `src/i18n/translations.ts` while keeping raw enum values in API payloads and `<option value>`.
   - Show a generic channel-independent empty state on the Videos tab when `channels.length === 0`.
   - Implement History API URL routing (`src/config/routes.ts`, `src/App.tsx`, `src/components/Sidebar.tsx`) so all routes update the URL, support direct deep links, survive browser refresh, and work with Back/Forward.

---

## 7. Exact File Change Inventory

| File Path | Status | Purpose | Planned Change |
| --- | --- | --- | --- |
| `docs/phase3_implementation_plan.md` | New | Phase 3 architectural plan & inventory | Create repository-specific plan before coding |
| `prisma/schema.prisma` | Existing | Relational schema | Add `ContentDraft`, `ContentDraftVersion`, `AiGenerationRun`, enums, relations, and nullable `AiUsageLog.estimatedCostUsd` |
| `prisma/migrations/20261228120000_phase3_ai_content_engine/migration.sql` | New | Additive PostgreSQL migration | Create Phase 3 enums, tables, indexes, foreign keys, and `AiUsageLog.estimatedCostUsd` column |
| `server/types.ts` | Existing | Shared backend TypeScript types | Add Phase 3 AI content, draft, version, and history DTO types |
| `server/ai/interface.ts` | Existing | AI provider adapter contract | Extend `AiGenerationRequest` with optional `responseFormat`, `jsonSchema`, `image`, `timeoutMs` |
| `server/ai/errors.ts` | New | AI gateway typed errors & cost estimator | Add safe classified AI errors (`503`, `429`, `502`, `400`, `413`, `415`) and token cost estimates |
| `server/ai/adapters/gemini.ts` | Existing | Google Gemini adapter | Add structured JSON, multimodal vision input, timeout handling, and safe error classification |
| `server/ai/adapters/openai.ts` | Existing | OpenAI adapter | Add JSON mode, multimodal vision input on vision models, timeout handling, and safe error classification |
| `server/ai/orchestrator.ts` | Existing | Central AI Gateway | Add `executeStructuredTask` with vision capability check, timeout handling, `estimatedCostUsd`, and unified `AiUsageLog` recording |
| `server/ai/prompts.ts` | New | Prompt engineering templates | Isolated bilingual (AR/EN) templates for Script, Hook, Title, Thumbnail, and SEO with prompt-injection boundaries |
| `server/ai/validation.ts` | New | Input & structured output validators | Validate API payloads, safely parse/validate structured JSON responses, enforce tag/length limits |
| `server/ai/image-security.ts` | New | Thumbnail upload security | Magic-byte MIME verification, 5 MB limit, multipart/JSON parsing, path-traversal-safe helpers, SSRF guard |
| `server/repositories/ai.repository.ts` | Existing | AI provider & usage repository | Support `estimatedCostUsd`, usage aggregation summary (`getUsageSummary`), and filtered queries |
| `server/repositories/content-draft.repository.ts` | New | Draft, version & run persistence | Workspace-isolated CRUD, transactional version creation, conflict checking, and generation run history queries |
| `server/ai/content-engine.service.ts` | New | Phase 3 AI orchestration service | Unified service executing Script, Hook, Title, Thumbnail, and SEO tasks via `AiOrchestrator` + optional local YouTube context |
| `server/ai/worker.ts` | New | BullMQ worker for `ai-batch` queue | Safe async job runner on existing `ai-batch` queue with zero credentials in payloads |
| `server/routes/ai-content.routes.ts` | New | Phase 3 AI generation & history routes | Mount Script, Hook, Title, Thumbnail, SEO, History, and Usage endpoints with auth + rate limits |
| `server/routes/content-drafts.routes.ts` | New | Content Draft Library routes | Mount Draft CRUD and immutable Version endpoints with auth, CSRF, and anti-IDOR checks |
| `server/app.ts` | Existing | Express API app factory | Mount Phase 3 routers, update overview counts (`currentPhase: 3`), add `/api/*` JSON 404 guard |
| `server.ts` | Existing | Server entrypoint & lifecycle | Start/stop optional `ai-batch` worker cleanly alongside `youtube-sync` worker |
| `src/types/studio.ts` | Existing | Frontend studio TypeScript contracts | Add Phase 3 module IDs (`ai-history`, `draft-library`) and draft/AI DTO interfaces |
| `src/config/routes.ts` | New | Frontend URL route mapping | Bidirectional `ModuleId <-> pathname` resolver supporting all 6 Phase 3 routes and existing modules |
| `src/config/modules.ts` | Existing | Module registry | Mark Script Writer, Hook Lab, Title & Thumbnail Lab, SEO Studio implemented; add Generation History & Draft Library |
| `src/i18n/translations.ts` | Existing | EN & AR localization dictionaries | Add full EN/AR strings for all 6 Phase 3 screens and Phase 2 defect fixes |
| `src/lib/api.ts` | Existing | API client helper | Support `204 No Content` responses and multipart/FormData uploads with CSRF header |
| `src/components/BidiCounter.tsx` | New | Bidi-isolated numeric counter | Prevent RTL reversal of numeric ratios like `2/7` |
| `src/components/Sidebar.tsx` | Existing | Primary navigation sidebar | Render `<a href>` deep links matching canonical URLs with active route highlight |
| `src/App.tsx` | Existing | Application shell & routing | Sync URL via History API (`pushState`/`popstate`), route all 6 Phase 3 views, support draft deep-linking |
| `src/views/DashboardView.tsx` | Existing | Studio overview | Fix Defects 1 & 2 (bidi counters + env label spacing) and show Phase 3 draft/AI links |
| `src/views/YouTubeWorkspaceView.tsx` | Existing | YouTube workspace | Fix Defects 1, 3, and 4 (bidi quota counter, unambiguous Quota Monitor wording, translated Sync Center enums, generic Videos empty state) |
| `src/views/ScriptWriterView.tsx` | New | Module A — Script Writer | Bilingual structured script generator, editor, section actions, draft/version save, copy/export |
| `src/views/HookLabView.tsx` | New | Module B — Hook Lab | 8-criterion hook scoring, improvement, 3 alternatives, version comparison, draft save |
| `src/views/TitleThumbnailLabView.tsx` | New | Module C — Title & Thumbnail Lab | Title analysis, secure thumbnail upload + vision critique, title+thumbnail comparison, draft save |
| `src/views/SeoStudioView.tsx` | New | Module D — SEO Studio | Editable SEO package generator, 500-char tag monitor, description improver, draft save/export |
| `src/views/DraftLibraryView.tsx` | New | Module E — Draft Library | Search/filter drafts, inline edit, status lifecycle, immutable version history & diff compare, duplicate/archive/delete |
| `src/views/AiHistoryView.tsx` | New | Module F — Generation History | Filterable generation runs, usage summary metrics, safe detail drawer, link to draft |
| `tests/helpers/in-memory-phase3-repo.ts` | New | Phase 3 test harness | In-memory `ContentDraftRepository`, `AiRepository`, and mock `AiOrchestrator` adapters |
| `tests/phase3-ai-engine.test.ts` | New | Phase 3 AI & validation unit tests | Prompt/input validation, output parsing, AR/EN handling, provider errors/timeouts/rate limits, image security |
| `tests/phase3-api-and-drafts.test.ts` | New | Phase 3 API & draft integration tests | All Phase 3 endpoints, auth/401, workspace anti-IDOR, draft versioning immutability, Phase 2 401 regression |
| `tests/phase3-frontend-and-defects.test.ts` | New | Frontend routing & Phase 2 defect regression tests | All 6 routes, deep links, Arabic bidi counter isolation, env label spacing, Quota wording, Sync Center enum translations, Videos empty state |

---

## 8. Security, Testing & Deployment Strategy

- **Security:** Server-only API keys, zero raw prompt or secret logging, strict workspace anti-IDOR on all drafts/versions/history, magic-byte MIME validation + 5 MB cap + zero client filename trust on thumbnail uploads, React text bindings only (no `dangerouslySetInnerHTML`), strict `/api/*` 404 JSON boundary.
- **Testing:** Run `npm ci`, `npm run db:validate`, `npm run build`, `npm run lint`, and `npm test` (Vitest) covering Phase 1, Phase 2, and all new Phase 3 unit/integration/regression tests.
- **Deployment:** Fully compatible with existing `Dockerfile` (`node:22-bookworm-slim`), `docker-compose.yml` (port `3210`, PostgreSQL 16, Redis 7, persistent named volumes), and automatic `prisma migrate deploy` without dropping volumes or requiring YouTube OAuth.
