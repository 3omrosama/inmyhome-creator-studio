# NDS Creator Studio — Phase 6 API Reference

All Phase 6 endpoints are mounted under `/api/v1/publishing` and require an authenticated HttpOnly session cookie (`requireAuth`). Mutating requests (`POST`, `PUT`, `DELETE`) also enforce CSRF validation (`X-CSRF-Token` header) via the existing Phase 1 Express middleware.

> **Safety Boundary:** External YouTube publishing is intentionally disabled in Phase 6 (`EXTERNAL_PUBLISHING_DISABLED`). No endpoint in this router uploads videos, updates remote YouTube metadata, uploads thumbnails, creates YouTube scheduled publishes, or enqueues a publishing job.

---

## 1. Response Envelopes

### Success
```json
{
  "data": {},
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-12-29T00:00:00.000Z"
  }
}
```

### Error
```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable description",
    "details": {}
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-12-29T00:00:00.000Z"
  }
}
```

---

## 2. Fail-Closed Role Permissions (`server/publishing/permissions.ts`)

Unknown or missing roles always deny with HTTP `403 INSUFFICIENT_PERMISSION`.

| Permission | OWNER | ADMIN | EDITOR | APPROVER | VIEWER |
| --- | :---: | :---: | :---: | :---: | :---: |
| `package:read` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `package:create` | ✓ | ✓ | ✓ | — | — |
| `package:edit` | ✓ | ✓ | ✓ | — | — |
| `package:delete` | ✓ | ✓ | — | — | — |
| `package:submit_review` | ✓ | ✓ | ✓ | — | — |
| `package:withdraw_review` | ✓ | ✓ | ✓ | — | — |
| `approval:approve` | ✓ | ✓ | — | ✓ | — |
| `approval:request_changes` | ✓ | ✓ | — | ✓ | — |
| `approval:cancel` | ✓ | ✓ | — | ✓ | — |
| `schedule:manage` | ✓ | ✓ | ✓ | — | — |
| `calendar:read` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `preflight:run` | ✓ | ✓ | ✓ | ✓ | — |
| `package:export` | ✓ | ✓ | ✓ | ✓ | — |

---

## 3. Publishing Packages & Safe Local Export

| Method | Path | Permission | Success | Key Error Codes |
| --- | --- | --- | --- | --- |
| `POST` | `/api/v1/publishing/packages` | `package:create` | `201` `{ package }` | `400`, `403`, `404` |
| `GET` | `/api/v1/publishing/packages` | `package:read` | `200` `{ packages, total, ... }` | `401`, `403` |
| `GET` | `/api/v1/publishing/packages/:packageId` | `package:read` | `200` `{ package }` | `403`, `404` |
| `PUT` | `/api/v1/publishing/packages/:packageId` | `package:edit` | `200` `{ package }` | `400`, `403`, `404`, `409` |
| `DELETE` | `/api/v1/publishing/packages/:packageId` | `package:delete` | `204` (empty) | `403`, `404` |
| `GET` | `/api/v1/publishing/packages/:packageId/history` | `package:read` | `200` `{ versions }` | `403`, `404` |
| `GET` | `/api/v1/publishing/packages/:packageId/export?format=json\|markdown\|text` | `package:export` | `200` `PublishingExportResultDto` | `403`, `404` |

### Query Filters (`GET /packages`)
- `status`: `DRAFT | IN_REVIEW | CHANGES_REQUESTED | APPROVED | SCHEDULED | READY_TO_PUBLISH | EXTERNAL_PUBLISHING_DISABLED | CANCELLED | ARCHIVED`
- `contentType`: `VIDEO | SHORT`
- `targetChannelId`: local `YouTubeChannel.id`
- `q`: case-insensitive search string
- `includeArchived`: `true` to include `ARCHIVED` packages
- `limit`, `offset`: pagination controls

### Optimistic Locking & Substantive Invalidation (`PUT /packages/:packageId`)
- Pass `expectedVersion` (or `version`) matching the current package version. Stale writes return HTTP **`409`**.
- Editing any **substantive field** (`contentType`, `title`, `description`, `tags`, `visibility`, `categoryId`, `language`, `targetChannelId`, `sourceYouTubeVideoId`, `draftId`, `draftVersionRef`, `scriptDraftId`, `scriptDraftVersionRef`, `videoAssetId`, `thumbnailAssetId`, `chapterDraftId`, `chapterDraftVersionRef`, `shortsCandidateId`, `shortsCandidateVersion`, `includeChapters`) computes a new SHA-256 `contentDigest`, increments `version`, records an immutable `PublishingPackageVersion` snapshot, and invalidates prior approvals, active internal schedules, and prior preflight runs.
- Non-substantive fields (`internalNotes`, `intendedPublishAt`, `timezone`) do not alter `contentDigest` or invalidate approvals.

### Safe Export Formats (`GET /packages/:packageId/export`)
- Accepted query aliases: `json` (default), `markdown` / `md`, `text` / `txt`.
- Returns `{ packageId, packageVersion, format, filename, mimeType, exportedAt, content, externalPublishingState: "EXTERNAL_PUBLISHING_DISABLED" }`.
- Strips secrets, tokens, cookies, credentials, and private server filesystem paths.

---

## 4. Approval Management (Explicit, Immutable, Version-Bound)

| Method | Path | Permission | Body | Success | Key Errors |
| --- | --- | --- | --- | --- | --- |
| `POST` | `/api/v1/publishing/packages/:packageId/submit-review` | `package:submit_review` | `{ comment? }` | `200` `{ package }` | `403`, `404`, `409` |
| `POST` | `/api/v1/publishing/packages/:packageId/approve` | `approval:approve` | `{ comment?, expectedVersion? }` | `200` `{ package }` | `403`, `404`, `409` |
| `POST` | `/api/v1/publishing/packages/:packageId/request-changes` | `approval:request_changes` | `{ comment }` | `200` `{ package }` | `400`, `403`, `404`, `409` |
| `POST` | `/api/v1/publishing/packages/:packageId/withdraw-review` | `package:withdraw_review` | `{ comment? }` | `200` `{ package }` | `403`, `404`, `409` |
| `POST` | `/api/v1/publishing/packages/:packageId/cancel-approval` | `approval:cancel` | `{ comment? }` | `200` `{ package }` | `403`, `404`, `409` |
| `GET` | `/api/v1/publishing/packages/:packageId/approvals` | `package:read` | — | `200` `{ approvals }` | `403`, `404` |
| `GET` | `/api/v1/publishing/approvals/pending` | `package:read` | — | `200` `{ items }` | `401`, `403` |
| `GET` | `/api/v1/publishing/approvals/history` | `package:read` | — | `200` `{ history }` | `401`, `403` |

Every decision is persisted as an append-only `PublishingApprovalDecision` row bound to `packageVersion` and `contentDigest`.

---

## 5. Internal Scheduling & Calendar

> All schedules are **internal planning records only**. Notice returned in schedule/export payloads:
> `"Internal schedule only — no external YouTube upload will occur."`

| Method | Path | Permission | Body / Query | Success | Key Errors |
| --- | --- | --- | --- | --- | --- |
| `POST` | `/api/v1/publishing/packages/:packageId/schedule` | `schedule:manage` | `{ scheduledAt, timezone?, durationMinutes?, notes?, allowConflict? }` | `201` | `400`, `403`, `404`, `409` |
| `GET` | `/api/v1/publishing/schedules` | `calendar:read` | `?status=&targetChannelId=&from=&to=` | `200` `{ schedules }` | `401`, `403` |
| `GET` | `/api/v1/publishing/schedules/:scheduleId` | `calendar:read` | — | `200` | `403`, `404` |
| `PUT` | `/api/v1/publishing/schedules/:scheduleId` | `schedule:manage` | update fields | `200` `{ schedule }` | `400`, `403`, `404`, `409` |
| `POST` | `/api/v1/publishing/schedules/:scheduleId/cancel` | `schedule:manage` | `{ reason? }` | `200` `{ schedule }` | `403`, `404`, `409` |
| `POST` | `/api/v1/publishing/schedules/:scheduleId/reschedule` | `schedule:manage` | `{ scheduledAt, timezone?, durationMinutes?, reason?, allowConflict? }` | `200` | `400`, `403`, `404`, `409` |
| `GET` | `/api/v1/publishing/calendar` | `calendar:read` | `?view=&from=&to=&timezone=&targetChannelId=` | `200` | `400`, `403` |

- `status` filter values: `SCHEDULED | CANCELLED | INVALIDATED | RESCHEDULED`.
- Timestamps are persisted in UTC alongside validated IANA timezone strings (`validateIanaTimezone`).
- Overlapping slots on the same channel trigger conflict detection unless `allowConflict: true` is explicitly supplied.

---

## 6. Preflight Readiness & Validation

| Method | Path | Permission | Success | Key Errors |
| --- | --- | --- | --- | --- |
| `POST` | `/api/v1/publishing/packages/:packageId/preflight` | `preflight:run` | `200` (run + checks) | `403`, `404` |
| `GET` | `/api/v1/publishing/packages/:packageId/preflight` | `package:read` | `200` `{ run }` | `403`, `404` |
| `GET` | `/api/v1/publishing/packages/:packageId/preflight/history` | `package:read` | `200` `{ runs }` | `403`, `404` |

### Evaluated Checks (`server/publishing/validation.ts`)
1. `metadata_title` — Required, max `100` chars.
2. `metadata_description` — Max `5000` UTF-8 bytes; empty produces `WARNING`.
3. `metadata_tags` — Max `500` combined chars (quotes + commas per YouTube Data API v3 docs).
4. `media_thumbnail` — JPEG/PNG and ready status; optional (`NOT_APPLICABLE`) for Shorts.
5. `media_video_asset` — Linked workspace `MediaAsset` availability and status.
6. `media_processing_status` — Linked derivative processing readiness.
7. `chapters_validity` — Reuses Phase 5 `validateYouTubeChapters` (`00:00` start, `>=3` chapters, `>=10s` spacing) and checks `APPROVED` status.
8. `shorts_constraints` — Vertical (`9:16` / `height > width`) and `<= 180s` for `SHORT` packages.
9. `target_channel` — Local read-only `YouTubeChannel` existence and connection status.
10. `content_consistency` — Cross-reference alignment (e.g., Shorts candidate on `VIDEO` package, mismatched chapter source video).
11. `approval_status` — Verifies valid approval matching current `version` and `contentDigest`.
12. `external_publishing_guard` — Confirms `EXTERNAL_PUBLISHING_DISABLED` safety boundary is active.

Overall readiness statuses: `READY | BLOCKED | NEEDS_REVIEW | WARNING | UNAVAILABLE`.
Individual check statuses: `VALID | INVALID | WARNING | UNAVAILABLE | NOT_APPLICABLE`.

---

## 7. Hard External Publishing Guard

| Method | Path | Behavior |
| --- | --- | --- |
| `POST` | `/api/v1/publishing/packages/:packageId/publish` | **Always returns HTTP `403`** with code `EXTERNAL_PUBLISHING_DISABLED`, logs `publishing.external_publish_blocked` in the audit log, performs **zero network calls**, and enqueues **zero background jobs**. |

Example response:
```json
{
  "error": {
    "code": "EXTERNAL_PUBLISHING_DISABLED",
    "message": "External YouTube publishing is disabled in this phase. No upload or remote YouTube API mutation was attempted. (Blocked action: ...)",
    "details": {
      "externalPublishingState": "EXTERNAL_PUBLISHING_DISABLED",
      "networkCallAttempted": false
    }
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-12-29T00:00:00.000Z"
  }
}
```

---

## 8. Audit Events Recorded

All events are appended via `auditRepository.append(...)`:
- `publishing.package_created`
- `publishing.package_updated`
- `publishing.approval_invalidated_by_edit`
- `publishing.package_deleted`
- `publishing.review_submitted`
- `publishing.package_approved`
- `publishing.changes_requested`
- `publishing.review_withdrawn`
- `publishing.approval_cancelled`
- `publishing.schedule_created`
- `publishing.schedule_updated`
- `publishing.schedule_cancelled`
- `publishing.schedule_rescheduled`
- `publishing.preflight_executed`
- `publishing.package_exported`
- `publishing.external_publish_blocked`
