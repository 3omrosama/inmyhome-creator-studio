# NDS Creator Studio — Phase 6 Implementation Plan: Publishing Workflow & Approval Management

> **Status:** Implementation plan authored prior to any Phase 6 code or schema modification. Autonomous end-to-end execution follows immediately.
> **Critical Boundary:** **External YouTube publishing is strictly disabled in Phase 6.** No video uploads, metadata mutations, thumbnail uploads, playlist mutations, or scheduled YouTube uploads are performed anywhere in Phase 6.

---

## 1. Baseline & Existing Architecture Audit

- **Known Baseline Commits (from prompt brief):**
  - Phase 1: `78733d8` | 1.1: `7dbc2bc` | 1.2: `bde1b75` | 1.3: `f9b1a7b`
  - Phase 2: `3281f50`
  - Phase 3: `0904095`
  - Phase 4: `33469317f1c9c4a2f62c94c6e936387429342e0c`
  - Phase 5: `e56d20be7faffa804be7a97d8411514f526fce65`
- **Sandbox Git Note:** The current AI Studio workspace does not contain a `.git` directory; Git commit/push must be executed via external Git or AI Studio GitHub sync after review.
- **Production Deployment Context:** Production currently runs the Phase 2 container. Phases 3, 4, and 5 have NOT yet been deployed via combined rebuild. The next combined deployment must build both `app` and `worker-media` and apply all pending additive migrations (`phase3`, `phase4`, `phase5`, and `phase6`) in chronological order.
- **Existing Verified Migrations:**
  1. `20261228000000_phase1_foundation`
  2. `20261228100000_phase2_youtube_foundation`
  3. `20261228120000_phase3_ai_content_engine`
  4. `20261229010000_phase4_analytics_intelligence`
  5. `20261229020000_phase5_video_processing_shorts_chapters`
  - **Selected Phase 6 Migration:** `20261229030000_phase6_publishing_approval_workflow` (zero collision, chronologically ordered).

### Existing Systems Reused (No Duplication)
- **Authentication & Sessions (Phase 1):** `requireAuth` (`server/auth.ts`), HttpOnly `nds_session` + `X-CSRF-Token` double-submit validation, workspace-scoped `req.session.workspaceId`.
- **Workspace Roles (Phase 1 Prisma Enum):** `WorkspaceRole` (`OWNER`, `ADMIN`, `EDITOR`, `APPROVER`, `VIEWER`) already exists in `prisma/schema.prisma`.
- **Audit Logging (Phase 1):** `auditRepository.append` (`server/repositories/audit.repository.ts`) with serializable SHA-256 hash chaining and automatic secret redaction.
- **Rate Limiting & Redis (Phase 1):** `consumeRateLimit` (`server/redis/client.ts`), fail-closed in production.
- **YouTube Foundation (Phase 2):** Read-only references to `YouTubeChannel` and `YouTubeVideo` via `youtubeRepository`. No OAuth changes, no upload calls.
- **Draft Library (Phase 3):** Reference links to `ContentDraft` (scripts, SEO packages, hooks, titles) via `contentDraftRepository`.
- **Media, Chapters & Shorts (Phase 5):** Reference links to `MediaAsset` (source, derivatives, thumbnails), `ProcessingJob`, `VideoChapterDraft` (using `validateYouTubeChapters`), and `ShortsCandidate` via `mediaRepository`, `chaptersRepository`, and `shortsRepository`.

### Existing Draft & Approval Audit
- Phase 1 contains legacy placeholder tables `PublishRequest`, `ApprovalRecord`, and `PublishExecution` tied to a single required `channelId` and `videoAssetId` (not nullable, incompatible with channel-less drafts, Shorts packages, or pre-media planning). They will remain **completely untouched** for backward compatibility and zero destructive drops.
- Phase 3 `ContentDraft` supports `DRAFT | IN_REVIEW | APPROVED | ARCHIVED` with immutable `ContentDraftVersion`.
- Phase 5 `VideoChapterDraft` supports explicit approval + SHA-256 `contentDigest` + automatic `NEEDS_REAPPROVAL` invalidation on edits. `ShortsCandidate` tracks `DISCOVERED | APPROVED | REJECTED | RENDERING | RENDERED | FAILED` with version optimistic locking.
- Phase 6 generalizes this proven version-bound approval & digest-invalidation pattern across full **Publishing Packages** without duplicating source records.

### Existing YouTube Integration Boundaries
- `QUEUE_NAMES.YOUTUBE_PUBLISH` (`youtube-publish`) is declared as a string constant in `server/redis/client.ts`, but **no worker is registered** for it. Phase 6 keeps it completely inactive and enforces a hard application-level `EXTERNAL_PUBLISHING_DISABLED` guard across API, service, and UI layers.

---

## 2. Publishing Lifecycle State Machine

Centralized in `server/publishing/lifecycle.ts` (never mutated directly via generic `PUT` endpoints):

States (`PublishingPackageStatus` enum):
- `DRAFT`
- `IN_REVIEW`
- `CHANGES_REQUESTED`
- `APPROVED`
- `SCHEDULED`
- `READY_TO_PUBLISH`
- `PUBLISHING_DISABLED` (hard guard state / capability status)
- `PUBLISHED_EXTERNAL` (future-compatible read-only terminal state; **unreachable via any Phase 6 API action**)

Allowed Transitions:
| From | Allowed To | Trigger / Guard |
|---|---|---|
| `DRAFT` | `IN_REVIEW` | `submit-review` (requires valid title & permission) |
| `CHANGES_REQUESTED` | `IN_REVIEW` | `submit-review` |
| `IN_REVIEW` | `APPROVED` | `approve` (explicit user action, permission, current version match) |
| `IN_REVIEW` | `CHANGES_REQUESTED` | `request-changes` (explicit comment required) |
| `IN_REVIEW` | `DRAFT` | `withdraw-review` |
| `APPROVED` | `SCHEDULED` | `schedule` (current approval valid, future UTC timestamp, no conflict) |
| `APPROVED` | `READY_TO_PUBLISH` | `preflight` (when overall readiness is `READY` and approval is valid) |
| `APPROVED` | `IN_REVIEW` | substantive edit invalidates approval (or explicit cancel-approval) |
| `APPROVED` | `DRAFT` | explicit cancel-approval / revert |
| `SCHEDULED` | `APPROVED` | `cancel` schedule (explicit cancellation) |
| `SCHEDULED` | `READY_TO_PUBLISH` | `preflight` passes `READY` |
| `SCHEDULED` | `IN_REVIEW` | substantive edit invalidates both schedule & approval |
| `READY_TO_PUBLISH` | `SCHEDULED` | `schedule` |
| `READY_TO_PUBLISH` | `APPROVED` | explicit cancel-approval/revert or schedule cancel |
| `READY_TO_PUBLISH` | `IN_REVIEW` | substantive edit invalidates approval & readiness |
| `PUBLISHING_DISABLED` | `APPROVED`, `DRAFT` | safe revert if ever marked disabled |

All other transitions return **HTTP 409 `INVALID_STATE_TRANSITION`**. `PUBLISHED_EXTERNAL` has **no incoming transition** in Phase 6.

---

## 3. Substantive-Change Classification & Approval Invalidation

Each `PublishingPackage` stores an integer `version` (optimistic locking) and canonical SHA-256 `contentDigest` over all substantive fields:
- **Substantive fields (increment `version`, recompute digest, invalidate active approval, invalidate active schedule, mark prior preflight runs stale, move `APPROVED`/`SCHEDULED`/`READY_TO_PUBLISH` back to `IN_REVIEW`):**
  `contentType`, `title`, `description`, `tags`, `categoryId`, `visibility`, `intendedPublishAt`, `timezone`, `channelId`, `youtubeVideoId`, `scriptDraftId`, `seoDraftId`, `sourceAssetId`, `derivativeAssetId`, `thumbnailAssetId`, `chapterDraftId`, `shortsCandidateId`.
- **Non-substantive fields (do NOT invalidate approval or preflight):**
  `internalNotes`, `uiLabelColor`, `reviewerTags`.

Every substantive change appends an immutable `PublishingPackageVersion` snapshot row, marks prior `PublishingApprovalDecision` records with `invalidatedAt` (preserving history forever), cancels any active `PublishingSchedule` with `INVALIDATED_BY_EDIT` recorded in `PublishingScheduleHistory`, and marks prior `PublishingPreflightRun` rows `isStale = true`.

---

## 4. Role & Permission Matrix (Zero Fallbacks)

Reuses existing `WorkspaceRole` from `prisma/schema.prisma`:

| Permission | `OWNER` | `ADMIN` | `EDITOR` | `APPROVER` | `VIEWER` |
|---|:---:|:---:|:---:|:---:|:---:|
| `publishing.view` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `publishing.create` | ✅ | ✅ | ✅ | ❌ | ❌ |
| `publishing.edit` | ✅ | ✅ | ✅ | ❌ | ❌ |
| `publishing.delete` | ✅ | ✅ | ❌ | ❌ | ❌ |
| `publishing.submit_review` | ✅ | ✅ | ✅ | ❌ | ❌ |
| `publishing.withdraw_review` | ✅ | ✅ | ✅ | ❌ | ❌ |
| `publishing.approve` | ✅ | ✅ | ❌ | ✅ | ❌ |
| `publishing.request_changes` | ✅ | ✅ | ❌ | ✅ | ❌ |
| `publishing.cancel_approval` | ✅ | ✅ | ❌ | ✅ | ❌ |
| `publishing.schedule` | ✅ | ✅ | ❌ | ✅ | ❌ |
| `publishing.cancel_schedule` | ✅ | ✅ | ❌ | ✅ | ❌ |
| `publishing.preflight` | ✅ | ✅ | ✅ | ✅ | ❌ |
| `publishing.export` | ✅ | ✅ | ✅ | ✅ | ✅ |

Unknown or missing roles strictly return `403 INSUFFICIENT_PERMISSION`. Single-admin workspaces (`OWNER`) can perform the complete workflow without requiring multiple users.

---

## 5. Publishing Constraints & Sources (Package Validation + Preflight)

All limits are documented and aligned with YouTube Data API v3 documentation & project assumptions:
- **Title:** Required, 1–100 chars (YouTube Data API v3 `snippet.title` max 100 chars).
- **Description:** Max 5,000 bytes UTF-8 (YouTube Data API v3 `snippet.description` max 5,000 bytes). Warning when empty.
- **Tags:** Each tag trimmed/non-empty; total combined tag length ≤ 500 chars (YouTube Data API v3 `snippet.tags` limit).
- **Thumbnail:** Optional/warning when missing; if attached, must exist in workspace, readable, and MIME `image/jpeg` or `image/png`.
- **Source Media & Derivative:** Checked against workspace `MediaAsset` and active/failed `ProcessingJob` rows.
- **Chapters:** If `chapterDraftId` attached, validated deterministically using Phase 5 `validateYouTubeChapters` (`00:00` start, ≥3 chapters, ≥10s each, strictly ascending).
- **Shorts:** For `contentType === 'SHORT'`, checks derivative/source aspect ratio (`9:16` or height > width) and duration (≤ 180s; warning > 60s).
- **Target Channel:** Optional reference to existing local `YouTubeChannel`; reported as `UNAVAILABLE` / `WARNING` when not connected — never fabricated.
- **Approval:** Must have an active, non-invalidated `APPROVED` decision matching the exact current `version` and `contentDigest`.
- **Validation Statuses:** `VALID`, `INVALID`, `WARNING`, `UNAVAILABLE`, `NOT_APPLICABLE`.
- **Preflight Overall Readiness:** `READY` (all required pass, no blocking errors or unavailable required checks), `BLOCKED` (any blocking error), `NEEDS_REVIEW` (approval missing/stale), `WARNING` (only non-blocking warnings), `UNAVAILABLE` (required data/check unavailable).

---

## 6. Internal Scheduling & Timezone Model

- Stored in UTC (`scheduledAtUtc: DateTime`) with preserved IANA timezone (`timezone: String`, defaulting to `Workspace.timezone` or `'UTC'`).
- Validates IANA timezone via `Intl.DateTimeFormat(undefined, { timeZone })`.
- Only `APPROVED` / `READY_TO_PUBLISH` packages with valid current-version approval may be scheduled.
- Detects duplicate active schedule for the same package (`409 SCHEDULE_ALREADY_ACTIVE`) and optional overlapping slot conflict within the same channel/timezone window (warning or `409` if exact slot collision).
- Every create, edit, reschedule, cancel, and edit-invalidation appends an immutable `PublishingScheduleHistory` row.
- Strictly internal planning — zero external YouTube scheduled uploads or timers.

---

## 7. Additive Prisma Schema & Migration (`20261229030000_phase6_publishing_approval_workflow`)

New enums:
- `PublishingContentType`: `LONG_FORM`, `SHORT`, `CLIP`
- `PublishingPackageStatus`: `DRAFT`, `IN_REVIEW`, `CHANGES_REQUESTED`, `APPROVED`, `SCHEDULED`, `READY_TO_PUBLISH`, `PUBLISHING_DISABLED`, `PUBLISHED_EXTERNAL`
- `PublishingVisibility`: `PRIVATE`, `UNLISTED`, `PUBLIC`
- `PublishingApprovalDecisionType`: `SUBMITTED`, `APPROVED`, `CHANGES_REQUESTED`, `WITHDRAWN`, `APPROVAL_CANCELLED`, `INVALIDATED`
- `PublishingScheduleStatus`: `SCHEDULED`, `RESCHEDULED`, `CANCELLED`, `INVALIDATED_BY_EDIT`
- `PublishingReadinessStatus`: `READY`, `BLOCKED`, `NEEDS_REVIEW`, `WARNING`, `UNAVAILABLE`
- `PublishingCheckStatus`: `VALID`, `INVALID`, `WARNING`, `UNAVAILABLE`, `NOT_APPLICABLE`

New models (all workspace-scoped with FKs and indexes):
- `PublishingPackage`
- `PublishingPackageVersion` (unique `[packageId, version]`)
- `PublishingApprovalDecision` (append-only decision & comment history)
- `PublishingSchedule`
- `PublishingScheduleHistory` (append-only schedule change trail)
- `PublishingPreflightRun` (version-bound readiness snapshot + `isStale`)
- `PublishingPreflightCheck` (individual structured check rows)

---

## 8. Backend Services & API Routes

Services:
- `server/publishing/permissions.ts` — strict role-based permission matrix (zero fallbacks)
- `server/publishing/lifecycle.ts` — centralized state machine, substantive-change detection, canonical SHA-256 digest
- `server/publishing/guard.ts` — hard `EXTERNAL_PUBLISHING_DISABLED` execution guard
- `server/publishing/validation.ts` — package validator & preflight check runner
- `server/publishing/export.ts` — safe local JSON, Markdown, and plain-text exporters (no secrets, no private paths)
- `server/repositories/publishing.repository.ts` — workspace-scoped Prisma repository
- `server/publishing/publishing.service.ts` — orchestrates packages, approvals, schedules, calendar, preflight, export, audit logging
- `server/routes/publishing.routes.ts` — mounted at `/api/v1/publishing`

Endpoints (exact Phase 6 spec):
- Packages: `POST/GET /packages`, `GET/PUT/DELETE /packages/:packageId`, `GET /packages/:packageId/history`, `GET /packages/:packageId/export`
- Approvals: `POST /packages/:packageId/submit-review`, `/approve`, `/request-changes`, `/withdraw-review`, `/cancel-approval`, `GET /packages/:packageId/approvals`, `GET /approvals/pending`, `GET /approvals/history`
- Scheduling & Calendar: `POST /packages/:packageId/schedule`, `GET /schedules`, `GET/PUT /schedules/:scheduleId`, `POST /schedules/:scheduleId/cancel`, `POST /schedules/:scheduleId/reschedule`, `GET /calendar`
- Preflight: `POST/GET /packages/:packageId/preflight`, `GET /packages/:packageId/preflight/history`
- Guarded Disabled Endpoint: `POST /packages/:packageId/publish` -> always `403 EXTERNAL_PUBLISHING_DISABLED` (audit-logged, zero network calls, zero queue jobs)

---

## 9. Frontend Routes & Bilingual Screens (EN/AR, RTL/LTR, Dark/Light)

Modules marked `implemented` (17 → **20 of 21 implemented**):
- Module 16 (`publishing-workflow`): `/governance/publishing`, `/publishing`, `/publishing/packages`, `/publishing/packages/:packageId`, `/publishing/preflight/:packageId`
- Module 17 (`approval-management`): `/governance/approvals`, `/publishing/approvals`, `/publishing/approvals/:packageId`
- Module 11 (`content-calendar`): `/production/calendar`, `/publishing/calendar`

Views:
- `src/views/PublishingWorkspaceView.tsx` (package list, search/filters, create/edit package referencing Phase 2–5 entities, version history, preflight panel, safe local export modal, disabled external publish banner)
- `src/views/ApprovalCenterView.tsx` (pending queue, version preview, metadata validation summary, explicit approve / request changes / withdraw / cancel approval actions, immutable approval history)
- `src/views/PublishingCalendarView.tsx` (Month, Week, Agenda views, timezone display, unscheduled approved queue, schedule/reschedule/cancel with conflict detection, explicit *"Internal schedule only — no external YouTube upload will occur."* banner)

---

## 10. Queue, Worker, Docker & Security Considerations

- **No new queue system and no publishing worker.** `QUEUE_NAMES.YOUTUBE_PUBLISH` remains strictly inactive with zero consumer.
- **No new Docker container.** Existing `app` (`runner`) and `worker-media` (`ffmpeg`) services remain intact and unchanged.
- **Security:** Backend auth + role permission checks on every route, optimistic locking (`409`), workspace anti-IDOR (`404`), secret-free exports, hash-chained audit logging on every action including blocked publish attempts.

---

## 11. Test Plan & Known Limitations

- **Unit + Integration + Security + Publishing Safety Tests:**
  - `tests/phase6-lifecycle-and-validation.test.ts` — state machine, invalid transitions `409`, substantive vs non-substantive edits, digest, permissions (zero fallbacks), validation statuses, preflight aggregation, timezone conversion, export safety.
  - `tests/phase6-api-and-approval.test.ts` — full HTTP workflow (create `201`, edit, submit `200`, approve `200`, request changes `200`, withdraw `200`, invalid transition `409`, stale version `409`, approval invalidation on substantive edit, non-substantive edit preserves approval, role `403`, cross-workspace `404`, audit log entries, export `200`).
  - `tests/phase6-calendar-preflight-safety.test.ts` — schedule `201`, conflict `409`, cancel `200`, reschedule `200`, schedule invalidation on substantive edit, calendar Month/Week/Agenda data, preflight `READY`/`BLOCKED`/`NEEDS_REVIEW`/stale invalidation, **mandatory publishing safety proof tests** (mocked global `fetch` proves zero external YouTube calls across approve, schedule, preflight, export, and blocked `POST /publish` `403 EXTERNAL_PUBLISHING_DISABLED`).
  - `tests/phase6-frontend-routes.test.ts` — 20 implemented modules, all legacy & `/publishing/*` deep-link routes, complete EN/AR translation parity.
- **Known Limitations:**
  - External YouTube publishing is intentionally disabled.
  - Internal scheduling does not create YouTube scheduled uploads.
  - No automatic external email/SMS/push reminder providers are integrated.
  - Sandbox cannot run Docker Engine, live PostgreSQL/Redis migrations, or Git push (no `.git` directory).
