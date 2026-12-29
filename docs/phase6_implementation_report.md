# NDS Creator Studio — Phase 6 Implementation Report

## 1. Summary

Phase 6 (**Publishing Workflow & Approval Management**) is implemented end-to-end as a strictly internal, versioned, auditable extension of NDS Creator Studio. It brings implemented platform modules from **17/21 → 20/21** (`content-calendar`, `publishing-workflow`, and `approval-management`).

> **External Publishing Status:** External YouTube publishing is intentionally **disabled** (`EXTERNAL_PUBLISHING_DISABLED`). Internal calendar schedules do **not** create YouTube scheduled uploads, and no publishing worker or outbound YouTube publish request exists anywhere in this phase.

---

## 2. Database Migration (Additive)

- **Migration Name:** `20261229030000_phase6_publishing_approval_workflow`
- **Status:** Validated with `prisma validate` and generated with `prisma generate` (Prisma v6.19.3). Not yet applied to a live PostgreSQL instance from this sandbox.
- **New Enums (7):** `PublishingContentType`, `PublishingPackageStatus`, `PublishingVisibility`, `PublishingApprovalDecisionType`, `PublishingScheduleStatus`, `PublishingReadinessStatus`, `PublishingCheckStatus`.
- **New Tables (7):**
  - `PublishingPackage`
  - `PublishingPackageVersion`
  - `PublishingApprovalDecision`
  - `PublishingSchedule`
  - `PublishingScheduleHistory`
  - `PublishingPreflightRun`
  - `PublishingPreflightCheck`
- **Legacy Compatibility:** Existing `PublishRequest`, `ApprovalRecord`, and `PublishExecution` models remain untouched.

---

## 3. Core Architecture & Backend Modules

| File | Responsibility |
| --- | --- |
| `server/publishing/guard.ts` | Hard application-level guard (`EXTERNAL_PUBLISHING_DISABLED_CODE`, `ExternalPublishingDisabledError`, `assertExternalPublishingDisabled`, `isExternalPublishingEnabled(): false`). |
| `server/publishing/permissions.ts` | Fail-closed 13-permission `WorkspaceRole` matrix (`OWNER`, `ADMIN`, `EDITOR`, `APPROVER`, `VIEWER`); unknown roles always deny with `403 INSUFFICIENT_PERMISSION`. |
| `server/publishing/lifecycle.ts` | Explicit state machine (`ALLOWED_PACKAGE_TRANSITIONS`), substantive vs non-substantive field classification, canonical SHA-256 `computePackageContentDigest`, `detectPackageChanges`, `isApprovalCurrentlyValid`. |
| `server/publishing/validation.ts` | Deterministic preflight checks (title, description bytes, tags total chars, thumbnail MIME/status, video asset, derivative processing, Phase 5 `validateYouTubeChapters` reuse, Shorts 9:16 & `<=180s`, target channel, cross-ref consistency, version-bound approval, hard publish guard), IANA timezone validation & formatting. |
| `server/publishing/export.ts` | Safe local handoff exports (`json`, `markdown`, `text`) stripping secrets, tokens, cookies, and private server filesystem paths while marking `EXTERNAL_PUBLISHING_DISABLED`. |
| `server/repositories/publishing.repository.ts` | Workspace-scoped Prisma CRUD, optimistic locking updates, reference resolution, immutable version/approval/schedule history, preflight run/check persistence and staleness marking. |
| `server/publishing/publishing.service.ts` | Orchestrates package versioning, HTTP `409` optimistic locking, substantive-change invalidation of approvals/schedules/preflight, explicit approvals, internal UTC+IANA scheduling with conflict detection, preflight, safe export, hard `403` publish guard, and `auditRepository.append(...)`. |
| `server/routes/publishing.routes.ts` | Express router mounted at `/api/v1/publishing` with all package, approval, schedule, calendar, preflight, export, and blocked `/publish` endpoints. |

### Lifecycle State Machine
- States: `DRAFT`, `IN_REVIEW`, `CHANGES_REQUESTED`, `APPROVED`, `SCHEDULED`, `READY_TO_PUBLISH`, `EXTERNAL_PUBLISHING_DISABLED`, `CANCELLED`, `ARCHIVED`.
- There is intentionally **no** `PUBLISHED_EXTERNAL` state.
- `EXTERNAL_PUBLISHING_DISABLED` has no outbound publishing transition.

### Versioning & Invalidation Rules
- Every substantive edit computes a new SHA-256 `contentDigest`, increments `version`, stores an immutable `PublishingPackageVersion`, and automatically invalidates:
  - Prior approvals (`approvalInvalidatedAt`, `INVALIDATED` decision record if approved)
  - Active internal schedules
  - Prior preflight readiness evaluations (marked stale)
- Stale writes using an outdated `expectedVersion` fail with HTTP `409`.

### Publishing Execution Guard
- `POST /api/v1/publishing/packages/:packageId/publish` invokes `assertExternalPublishingDisabled`, always responds with HTTP `403 EXTERNAL_PUBLISHING_DISABLED`, records audit event `publishing.external_publish_blocked`, initiates zero outbound network requests, and enqueues zero BullMQ jobs.
- `QUEUE_NAMES.YOUTUBE_PUBLISH` remains inactive with no registered worker.

---

## 4. Frontend Implementation (EN / AR, RTL / LTR, Dark / Light)

- **Views Added:**
  - `src/views/PublishingWorkspaceView.tsx` — package CRUD, Phase 2–5 reference linking, version history, preflight tab, approval log tab, safe local exports, stale warnings, disabled external publishing banner/button.
  - `src/views/ApprovalCenterView.tsx` — pending review queue, explicit approve / request changes / cancel approval actions, immutable approval history, stale approval warnings.
  - `src/views/PublishingCalendarView.tsx` — Month, Week, and Agenda views, UTC + IANA timezone display, unscheduled approved items, drafts list, reschedule/cancel modals, conflict warnings, and explicit `"Internal schedule only — no external YouTube upload will occur."` notice.
- **Routes Added (`src/config/routes.ts`):** `/publishing`, `/publishing/packages`, `/publishing/packages/:id`, `/publishing/approvals`, `/publishing/approvals/:id`, `/publishing/calendar`, `/publishing/preflight/:id` (legacy `/production/calendar`, `/governance/publishing`, `/governance/approvals` preserved).
- **Modules Updated (`src/config/modules.ts`):** 20 of 21 implemented (`ai-content-studio` Module 3 remains planned).
- **Translations (`src/i18n/translations.ts`):** Complete `phase6` dictionary type and matching English & Arabic runtime translations.

---

## 5. Validation & Test Results

Executed locally in this sandbox:
```bash
DATABASE_URL="postgresql://validate:validate@localhost:5432/validate" npm run db:validate && npm run lint && npm run build && npm test
```

| Check | Result |
| --- | --- |
| `prisma validate` | **PASSED** (`schema.prisma is valid`) |
| `tsc --noEmit` (`npm run lint`) | **PASSED** (0 errors) |
| `prisma generate && vite build` (`npm run build`) | **PASSED** (`1692 modules transformed`, built in `981ms`) |
| `vitest run` (`npm test`) | **23 passed \| 1 skipped (24 test files)** — **102 passed \| 2 skipped (104 tests)** — **0 failed** |

### Phase 6 Test Suites Added
- `tests/phase6-lifecycle-and-validation.test.ts` (4 tests passed)
- `tests/phase6-api-and-approval.test.ts` (3 tests passed)
- `tests/phase6-calendar-preflight-safety.test.ts` (1 test passed — mocks `globalThis.fetch` and proves zero outbound YouTube network calls across approve, schedule, preflight, export, and blocked `POST /publish`)
- `tests/phase6-frontend-routes.test.ts` (3 tests passed)

All Phase 1–5 regression suites remain green (including real FFmpeg/FFprobe processing and Shorts vertical 9:16 rendering tests).

---

## 6. Blocked / Not Executed Items (Honest Reporting)

The following could **not** be executed inside the AI Studio sandbox and are explicitly reported as **BLOCKED / SKIPPED** (never counted as passed):
- **Skipped Integration Suite:** `tests/infrastructure.integration.test.ts` (**2 tests skipped**) — no live PostgreSQL or Redis service available in sandbox.
- **Database Migration Deployment:** `prisma migrate deploy` against PostgreSQL — blocked (no live DB).
- **Docker Build & Runtime:** `docker compose build app worker-media` / `docker compose up -d` — blocked (no Docker Engine).
- **Git Commit & Push:** No `.git` repository exists at `/app/applet`, so committing/pushing Phase 6 to GitHub (`https://github.com/3omrosama/inmyhome-creator-studio`) could not be performed from this sandbox.
- **Live External Providers:** No live YouTube OAuth or external AI provider credentials exist in this sandbox.
- **Production Verification:** Production still runs Phase 2 and has **not** been verified live for Phases 3–6. See `docs/phase6_deployment_guide.md`.

---

## 7. Dependencies & Cleanup

- **npm dependencies:** Zero new dependencies added (`package.json` and `package-lock.json` untouched).
- **Cleanup:** Removed stray `/bun.lock` file.
