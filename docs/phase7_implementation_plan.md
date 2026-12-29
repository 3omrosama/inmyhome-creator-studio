# NDS Creator Studio — Phase 7 Implementation Plan
## AI Content Studio (Module 3) & Final Platform Hardening

> **Baseline Status:**
> - Target baseline: `main` at Phase 6 commit `fe3a6c1e` (reported externally deployed and verified on production; independent verification inside this sandbox is limited because no `.git` directory, Docker Engine, live PostgreSQL, or live Redis exist in `/app/applet`).
> - Module registry audit (`src/config/modules.ts`): **20 of 21** registered modules are currently `implemented`. Exactly **1 module** remains `planned`: **`ai-content-studio`** (Module 3, domain `ai-creation`, current route `/ai/studio`).
> - Scope: Workstream A (**AI Content Studio** orchestrating existing Phase 2–6 capabilities) + Workstream B (**Final Platform Hardening** targeting verified, surgical fixes without rewriting stable Phase 1–6 modules).
> - Target outcome: **21 of 21** registered modules implemented with zero duplicated AI Gateways, zero duplicated Draft Libraries, zero duplicated Publishing/Approval engines, and external YouTube publishing strictly disabled (`EXTERNAL_PUBLISHING_DISABLED`).

---

## 1. Platform Architecture Audit

### 1.1 Existing Backend Layers (Inspected)
- **Entry & App Factory:** `server.ts` (graceful shutdown, startup env check, DB backoff, Redis check, BullMQ workers for `youtube-sync`, `ai-batch`, and optional `video-media`), `server/app.ts` (Express app with `trust proxy`, `x-powered-by` disabled, 1MB default JSON limit, route mounting, and `/api/*` JSON 404 guard).
- **Database & Migrations (`prisma/schema.prisma`):**
  1. `20261228000000_phase1_foundation`
  2. `20261228100000_phase2_youtube_foundation`
  3. `20261228120000_phase3_ai_content_engine`
  4. `20261229010000_phase4_analytics_intelligence`
  5. `20261229020000_phase5_video_processing_shorts_chapters`
  6. `20261229030000_phase6_publishing_approval_workflow`
  - Next valid chronological additive migration: **`20261229040000_phase7_ai_content_studio`**.
- **Existing API Routers (`server/routes/`):**
  - `ai-content.routes.ts` (`/api/v1/ai`)
  - `content-drafts.routes.ts` (`/api/v1/content/drafts`)
  - `youtube.routes.ts` (`/api/v1/youtube`)
  - `analytics.routes.ts` (`/api/v1/analytics`)
  - `comments-intelligence.routes.ts` (`/api/v1/intelligence/comments`)
  - `competitor.routes.ts` (`/api/v1/intelligence/competitors`)
  - `media.routes.ts` (`/api/v1/media`)
  - `chapters.routes.ts` (`/api/v1/videos`)
  - `shorts.routes.ts` (`/api/v1/videos`, `/api/v1/shorts`)
  - `publishing.routes.ts` (`/api/v1/publishing`)
- **AI Gateway & Routing (`server/ai/`):**
  - `orchestrator.ts` (`AiOrchestrator`): centralized routing across Gemini, OpenAI, and planned Anthropic/Custom OpenAI-Compatible adapters; records single authoritative `AiUsageLog` per call; enforces model capability checks (e.g., vision).
  - `content-engine.service.ts` (`AiContentEngineService`): Script Writer, Hook Lab, Title & Thumbnail Lab, SEO Studio; records `AiGenerationRun` and audit logs.
  - `prompts.ts` & `validation.ts`: XML-delimited anti-injection tags (`<user_input>`, `<channel_context>`), strict output parsing, input length limits.
  - `image-security.ts`: magic-byte validation, max byte limit, remote URL SSRF blocking.
  - `worker.ts`: BullMQ worker on `ai-batch` queue (`concurrency: 2`).
- **Draft Library (`server/repositories/content-draft.repository.ts`):** immutable `ContentDraftVersion`, optimistic locking, workspace isolation.
- **Analytics, Retention & Comments (`server/analytics/`, `server/intelligence/`):** read-only YouTube metrics, retention points, comment clusters & opportunities.
- **Video Processing, Chapters & Shorts (`server/media/`, `server/chapters/`, `server/shorts/`):** isolated `worker-media` container with FFmpeg/FFprobe (`cpus: 2.0`, `mem_limit: 2g`, `read_only: true`), deterministic `validateYouTubeChapters`, Shorts candidate scoring & 9:16 vertical rendering.
- **Publishing & Approval (`server/publishing/`):** `PublishingPackage` versioning with SHA-256 digest, substantive-change invalidation of approvals/schedules/preflight, internal calendar scheduling (UTC + IANA timezone), local safe exports (`json`, `markdown`, `text`), fail-closed 13-permission RBAC, and hard `EXTERNAL_PUBLISHING_DISABLED` guard (`403`).
- **Infrastructure (`docker-compose.yml`):** `postgres:16-alpine`, `redis:7-alpine`, `app` (runner target), `worker-media` (FFmpeg target), private `nds_internal` bridge network, persistent volumes `pg_data`, `redis_data`, `media_storage`.

### 1.2 Confirmed Module Registry Audit (`src/config/modules.ts`)
21 unique `ModuleId` entries exist:
- **Implemented (20):** `dashboard`, `youtube-accounts`, `script-writer`, `hook-generator`, `title-thumbnail`, `seo-assistant`, `ai-history`, `draft-library`, `channel-analytics`, `audience-retention`, `competitor-intelligence`, `content-calendar`, `comments-intelligence`, `video-processing`, `shorts-discovery`, `chapters-generator`, `publishing-workflow`, `approval-management`, `ai-provider-settings`, `application-settings`.
- **Planned (1):** `ai-content-studio` (Module 3).

---

## 2. Workstream A — AI Content Studio Architecture

### 2.1 Guiding Principles
- **Orchestrate, do not duplicate:**
  - Brief Analysis & Content Outline call `AiOrchestrator.executeStructuredTask` with existing task route `content_ideation` and anti-injection prompt envelopes.
  - Script Generation calls `AiContentEngineService.generateScript` directly.
  - Hook Generation calls `AiContentEngineService.improveHook` / `evaluateHook` directly.
  - Title & Thumbnail Concepts call `AiContentEngineService.analyzeTitles` (plus brief-aware structured concept generation via `title_thumbnail_analysis` task route).
  - SEO Generation calls `AiContentEngineService.generateSeo` directly.
  - Draft saving calls `ContentDraftRepository.createDraft` / `createVersion` (preserving version history and HTTP `409` stale-version protection).
  - Publishing handoff calls `PublishingService.createPackage` (preserving Phase 6 versioning, approval workflow, invalidation rules, and `EXTERNAL_PUBLISHING_DISABLED`).
  - Chapters & Shorts read/link existing `VideoChapterDraft` and `ShortsCandidate` records without duplicating them.
  - Background job orchestration extends the existing `ai-batch` queue (`studio_generate` job kind) without creating a new queue.

### 2.2 Content Project Lifecycle
- States (`ContentStudioStatus`):
  - `IDEA` → `BRIEF_READY` → `GENERATING` → `DRAFT_READY` → `REFINING` → `CONTENT_REVIEW` → `SAVED` → `READY_FOR_PUBLISHING` → `ARCHIVED`
- Section Provenance (`ContentStudioOrigin`):
  - `AI_GENERATED` | `USER_EDITED` | `USER_SELECTED` | `IMPORTED`
- **No-Silent-Overwrite Guarantee:** Regenerating a section creates a new immutable `ContentStudioVariant` candidate. Manually edited sections (`USER_EDITED`) are **never** overwritten automatically — the user must explicitly compare and select a variant to promote it.

### 2.3 Additive Database Migration (`20261229040000_phase7_ai_content_studio`)
Minimal, strictly additive tables reusing existing `Workspace`, `User`, `YouTubeChannel`, `YouTubeVideo`, `ContentDraft`, `PublishingPackage`, `VideoChapterDraft`, `ShortsCandidate`, `MediaAsset`, and `AiGenerationRun`:
1. `ContentStudioProject` — top-level studio project with `version` (optimistic locking), `status`, `language`, `contentFormat`, `briefJson`, `linkedDraftId`, `linkedPublishingPackageId`, `linkedChannelId`, `linkedVideoId`, `linkedChapterDraftId`, `linkedShortsCandidateId`, `linkedMediaAssetId`, `archivedAt`.
2. `ContentStudioSection` — per-section active state (`BRIEF_ANALYSIS`, `OUTLINE`, `SCRIPT`, `HOOKS`, `TITLES`, `THUMBNAIL_CONCEPTS`, `SEO`), `version`, `origin`, `contentJson`, `selectedVariantId`, `lastEditedByUserId`.
3. `ContentStudioVariant` — immutable candidate variants produced by AI generation or regeneration, linked to `AiGenerationRun` (`runId`), `providerId`, `model`, `promptSummary`, `inputTokens`, `outputTokens`, `totalTokens`, `estimatedCostUsd`.
4. `ContentStudioSourceRef` — typed references to real existing workspace entities (`TOPIC`, `CONCEPT`, `SCRIPT_DRAFT`, `DRAFT_ITEM`, `COMMENT_INSIGHT`, `ANALYTICS_INSIGHT`, `RETENTION_INSIGHT`, `SHORTS_CANDIDATE`, `CHAPTER_DRAFT`, `TRANSCRIPT`) storing ID + verified snapshot metadata (never fabricated).
5. `ContentStudioGenerationJob` — idempotent orchestration job tracking (`FULL_PIPELINE` or single task type), `status` (`QUEUED | PROCESSING | COMPLETED | PARTIAL | FAILED | CANCELLED`), per-step status JSON (`stepsJson`), `progressPct`, `queueJobId`, `errorCategory`, `errorMessageSafe`, `cancelledAt`.

### 2.4 Backend Modules
- `server/studio/lifecycle.ts` — allowed status transitions, task types, section types, provenance rules, content digest & change detection.
- `server/studio/validation.ts` — brief builder validation, outline validation, input size limits, anti-injection XML sanitization (reusing `server/ai/prompts.ts` principles), safe structured output parsers for brief analysis, outline, and thumbnail concepts.
- `server/studio/prompts.ts` — strict bilingual EN/AR system & user prompt builders for Brief Analysis, Outline Generation, and Thumbnail Concepts (all untrusted source content wrapped in `<user_input>` / `<source_context>` tags with explicit untrusted-data rules).
- `server/repositories/content-studio.repository.ts` — workspace-scoped Prisma CRUD, optimistic locking updates, source reference resolution against real workspace tables, immutable variant persistence, job tracking & idempotency checks.
- `server/studio/content-studio.service.ts` — orchestrates lifecycle, brief validation, source resolution (analytics/retention/comments/chapters/shorts), AI generation pipeline (single task or full pipeline with partial-failure preservation), variant comparison & explicit selection, Draft Library save/sync, Publishing Package handoff (calling `PublishingService.createPackage` & marking linked package stale on substantive edits), usage aggregation, and audit logging.
- `server/routes/content-studio.routes.ts` — mounted at `/api/v1/studio`, implementing all Phase 7 contracts under `requireAuth` + CSRF + rate limiting.

### 2.5 API Contracts (`/api/v1/studio`)
- Projects:
  - `POST /projects` (`201`)
  - `GET /projects` (`200`, filters + pagination)
  - `GET /projects/:projectId` (`200`)
  - `PUT /projects/:projectId` (`200`, optimistic lock `409`)
  - `DELETE /projects/:projectId` (`204`)
  - `GET /projects/:projectId/history` (`200`)
  - `GET /projects/:projectId/sources` (`200`)
- Brief & Outline:
  - `PUT /projects/:projectId/brief` (`200`)
  - `POST /projects/:projectId/brief/validate` (`200`)
  - `POST /projects/:projectId/analyze` (`202`)
  - `GET /projects/:projectId/outline` (`200`)
  - `PUT /projects/:projectId/outline` (`200`)
  - `POST /projects/:projectId/outline/generate` (`202`)
- Generation Orchestration:
  - `POST /projects/:projectId/generate` (`202`)
  - `POST /projects/:projectId/generate/:taskType` (`202`)
  - `GET /projects/:projectId/jobs` (`200`)
  - `GET /jobs/:jobId` (`200`)
  - `POST /jobs/:jobId/retry` (`202`)
  - `POST /jobs/:jobId/cancel` (`200`)
- Sections & Variants:
  - `GET /projects/:projectId/sections` (`200`)
  - `GET /projects/:projectId/sections/:sectionId` (`200`)
  - `PUT /projects/:projectId/sections/:sectionId` (`200`)
  - `GET /projects/:projectId/sections/:sectionId/variants` (`200`)
  - `POST /projects/:projectId/sections/:sectionId/variants/:variantId/select` (`200`)
  - `POST /projects/:projectId/sections/:sectionId/regenerate` (`202`)
- Assembly & Handoff:
  - `GET /projects/:projectId/assembly` (`200`)
  - `POST /projects/:projectId/assembly/validate` (`200`)
  - `POST /projects/:projectId/save-draft` (`201` / `200`)
  - `POST /projects/:projectId/prepare-publishing` (`201`)
  - `GET /projects/:projectId/usage` (`200`)

### 2.6 Frontend Screen (`src/views/ContentStudioView.tsx`)
- Canonical routes: `/studio/content` and `/studio/content/:projectId` (legacy `/ai/studio` kept as alias in `src/config/routes.ts`).
- Full bilingual EN/AR + RTL/LTR + Dark/Light design matching the existing studio shell.
- Includes: project list (search, status/language/format filters, empty/loading/error states, create modal), structured Brief Builder, Brief Analysis view, editable Outline section with reordering, Script/Hooks/Titles/Thumbnail Concepts/SEO tabs with inline editing, variant comparison & explicit selection, non-blocking generation progress bar with partial-failure retry & cancel, source references panel (analytics/retention/comments/chapters/shorts clearly showing unavailable vs real data), Draft Library save action, Assembly preview, Publishing Package handoff action (respecting `EXTERNAL_PUBLISHING_DISABLED`), and AI usage breakdown (explicitly distinguishing real token counts from unavailable metadata).

---

## 3. Workstream B — Final Platform Hardening Checklist
1. **Health & Readiness Info Disclosure (`server/app.ts`, `server/db/prisma.ts`):**
   - Remove internal filesystem `storagePath` from public unauthenticated `/api/v1/health/ready`.
   - Sanitize PostgreSQL health probe error messages in `checkDatabaseHealth` so internal hostnames/ports/paths are never returned on `/api/v1/health/ready`.
2. **System Overview Accuracy:**
   - Bump `currentPhase: 7` and `implementedModulesCount: 21` in `server/app.ts`.
3. **Module Registry Integrity:**
   - Flip `ai-content-studio` to `status: 'implemented'`, `phase: 7` ONLY after backend + frontend + tests are complete.
   - Verify 21 unique module IDs, valid routes, navigation visibility, and EN/AR labels.
4. **Queue Safety Verification:**
   - Confirm `QUEUE_NAMES.YOUTUBE_PUBLISH` has zero registered workers and zero outbound YouTube publishing calls.
   - Reuse existing `ai-batch` worker for `studio_generate` background jobs.
5. **Security & Isolation Audit:**
   - Confirm workspace scoping on every new repository query, CSRF + `requireAuth` on all mutations, anti-injection XML delimiters on all untrusted brief/source inputs, no secret logging, no weakened Phase 1–6 protections.
6. **API Inventory & Unknown Route Handling:**
   - Confirm `/api/*` JSON 404 catch-all runs after all Phase 1–7 routers (no SPA fallback for unknown APIs, no shadowed routes).

---

## 4. Testing & Validation Strategy
- Unit tests (`tests/phase7-studio-lifecycle.test.ts`): brief validation, lifecycle transitions, outline validation, prompt-injection sanitization, variant preservation (no silent overwrite of `USER_EDITED`), assembly completeness, usage aggregation.
- Integration & security tests (`tests/phase7-studio-api.test.ts`): project CRUD, optimistic lock `409`, brief analysis, outline generation, full & partial pipeline orchestration through mocked `AiOrchestrator` + `AiContentEngineService`, partial failure preservation & retry, cancel, variant comparison & explicit selection, Draft Library save + `409` conflict, Publishing Package handoff reusing Phase 6 service + `EXTERNAL_PUBLISHING_DISABLED` guard, cross-workspace isolation (`404`), unauthorized access (`401`).
- Final platform verification test (`tests/phase7-platform-completion.test.ts`): all **21/21** module registrations, unique IDs, route resolution (`/studio/content`, `/studio/content/:projectId`, `/ai/studio`), EN/AR translation completeness, `storagePath` removed from public `/api/v1/health/ready`, DB health error sanitization, zero active `youtube-publish` worker, and unknown `/api/*` returning JSON `404`.
- Regression: update phase/module count assertions (`7`, `21`) in existing Phase 3–6 tests and run the full suite (`db:validate`, `lint`, `build`, `test`).

---

## 5. Known Limitations & External Prerequisites
- **No `.git` repository inside `/app/applet`:** Git commits and pushes to GitHub cannot be executed from inside this sandbox.
- **No Docker Engine, live PostgreSQL, or live Redis in sandbox:** `prisma migrate deploy`, `docker compose build app worker-media`, and live DB/Redis integration tests (`tests/infrastructure.integration.test.ts`) will be honestly reported as **blocked/skipped**.
- **No live YouTube OAuth or external AI provider credentials in sandbox:** AI generation tests use mocked providers; external YouTube publishing remains disabled.
