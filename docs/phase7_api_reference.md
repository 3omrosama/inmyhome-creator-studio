# Phase 7 — AI Content Studio API Reference

Base prefix: `/api/v1/studio`  
Authentication: All routes require a valid session cookie or `Authorization: Bearer <token>` header (`requireAuth`).  
Mutations: Cookie-authenticated state-changing requests enforce CSRF verification (`x-csrf-token`).  
Rate limiting: Generation routes enforce `ai:studio:<workspaceId>` (30 requests / 60s window, returns `429` with `Retry-After`).  
External YouTube publishing: Strictly disabled (`EXTERNAL_PUBLISHING_DISABLED`). No endpoint triggers outbound YouTube publishing or uploads.

## Standard Response Envelopes

Success:
```json
{
  "data": { ... },
  "meta": { "requestId": "<uuid>", "timestamp": "<iso-8601>" }
}
```

Error:
```json
{
  "error": { "code": "<ERROR_CODE>", "message": "<safe-message>", "details": {} },
  "meta": { "requestId": "<uuid>", "timestamp": "<iso-8601>" }
}
```

## 1. Projects, History & Sources

| Method | Endpoint | Success | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/studio/projects` | `200` | List workspace projects (filters: `status`, `language`, `q`, `includeArchived`, `limit`, `offset`). |
| `POST` | `/api/v1/studio/projects` | `201` | Create a new project with optional brief fields, linked workspace references, and source snapshots. |
| `GET` | `/api/v1/studio/projects/:projectId` | `200` | Fetch project detail along with its sections, sources, and generation jobs. |
| `PUT` | `/api/v1/studio/projects/:projectId` | `200` | Update project metadata, status, brief, outline, or links (requires `expectedVersion`; returns `409` on conflict). |
| `DELETE` | `/api/v1/studio/projects/:projectId` | `204` | Delete project and cascaded sections, variants, sources, and jobs (`OWNER`/`ADMIN` only). |
| `GET` | `/api/v1/studio/projects/:projectId/history` | `200` | Fetch project record, all immutable section variants, and generation jobs. |
| `GET` | `/api/v1/studio/projects/:projectId/sources` | `200` | List attached workspace source references. |

## 2. Brief & Outline

| Method | Endpoint | Success | Purpose |
|---|---|---|---|
| `PUT` | `/api/v1/studio/projects/:projectId/brief` | `200` | Validate and save structured brief with optimistic locking (`expectedVersion`). Returns `422` for invalid brief structure. |
| `POST` | `/api/v1/studio/projects/:projectId/brief/validate` | `200` | Validate brief payload (or current saved brief) without mutating state. |
| `POST` | `/api/v1/studio/projects/:projectId/analyze` | `202` | Execute `brief_analysis` through existing `AiOrchestrator` (rate limited). |
| `GET` | `/api/v1/studio/projects/:projectId/outline` | `200` | Return current project outline array and outline section record. |
| `PUT` | `/api/v1/studio/projects/:projectId/outline` | `200` | Save edited/reordered outline items (`kind`, `heading`, `summary`, `supportingPoints`, `estimatedSeconds`) as `USER_EDITED`. |
| `POST` | `/api/v1/studio/projects/:projectId/outline/generate` | `202` | Generate outline via AI Gateway (rate limited). |

## 3. Generation Jobs

| Method | Endpoint | Success | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/studio/projects/:projectId/generate` | `202` | Run full 7-step pipeline (`brief_analysis`, `outline`, `script`, `hooks`, `titles`, `thumbnail_concepts`, `seo`) or a subset via `taskTypes`. |
| `POST` | `/api/v1/studio/projects/:projectId/generate/:taskType` | `202` | Run a single studio task (`brief_analysis`, `outline`, `script`, `hooks`, `titles`, `thumbnail_concepts`, `seo`). |
| `GET` | `/api/v1/studio/projects/:projectId/jobs` | `200` | List generation jobs (up to 40 most recent). |
| `GET` | `/api/v1/studio/jobs/:jobId` | `200` | Fetch generation job status and per-step outcomes. |
| `POST` | `/api/v1/studio/jobs/:jobId/retry` | `202` | Retry failed, cancelled, or pending steps from a prior job (rate limited). |
| `POST` | `/api/v1/studio/jobs/:jobId/cancel` | `200` | Cancel an active or partial job record. |

## 4. Sections & Variants

| Method | Endpoint | Success | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/studio/projects/:projectId/sections` | `200` | List all sections for the project. |
| `GET` | `/api/v1/studio/projects/:projectId/sections/:sectionId` | `200` | Fetch one section with active content and `selectedVariantId`. |
| `PUT` | `/api/v1/studio/projects/:projectId/sections/:sectionId` | `200` | Manually edit section content (`expectedVersion` required). Marks section `USER_EDITED` and appends an immutable variant. |
| `GET` | `/api/v1/studio/projects/:projectId/sections/:sectionId/variants` | `200` | List all immutable variants for a section (newest first). |
| `POST` | `/api/v1/studio/projects/:projectId/sections/:sectionId/variants/:variantId/select` | `200` | Explicitly promote a variant as active (`origin: USER_SELECTED`). |
| `POST` | `/api/v1/studio/projects/:projectId/sections/:sectionId/regenerate` | `202` | Generate a new AI variant without silently overwriting existing section content. |

## 5. Assembly, Draft Library Save, Publishing Handoff & Usage

| Method | Endpoint | Success | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/studio/projects/:projectId/assembly` | `200` | Assemble active title, hook, script, description, tags, hashtags, thumbnail concept, outline, links, section statuses, and `externalPublishingState`. |
| `POST` | `/api/v1/studio/projects/:projectId/assembly/validate` | `200` | Return `{ ready, issues[] }` separating blocking vs advisory issues. |
| `POST` | `/api/v1/studio/projects/:projectId/save-draft` | `201` / `200` | Create (`201`) or append a new version (`200`) to the linked Phase 3 Draft Library item. Returns `409` if `expectedDraftVersion` mismatches. |
| `POST` | `/api/v1/studio/projects/:projectId/prepare-publishing` | `201` | Create a Phase 6 publishing package via `PublishingService.createPackage`. Always returns `externalPublishingState: "EXTERNAL_PUBLISHING_DISABLED"`. |
| `GET` | `/api/v1/studio/projects/:projectId/usage` | `200` | Return honest AI run count, provider-reported token totals (`null` when unavailable), estimated local cost, and per-section breakdown. |

## HTTP Error Semantics

| Status | Meaning |
|---|---|
| `400` | Invalid input, missing `expectedVersion`, unsupported task type, or malformed JSON |
| `401` | Unauthenticated request |
| `403` | Insufficient role permission (`studio:write`, `studio:generate`, `studio:delete`, `studio:prepare_publishing`) or `EXTERNAL_PUBLISHING_DISABLED` |
| `404` | Project, section, variant, job, or linked workspace record not found in caller workspace |
| `409` | Optimistic-lock version conflict, stale linked draft conflict, or invalid lifecycle transition |
| `422` | Valid JSON failing brief or outline validation rules |
| `429` | Workspace generation rate limit or provider rate limit exceeded |
| `502` / `503` | AI provider failure/unavailability or backend error |
