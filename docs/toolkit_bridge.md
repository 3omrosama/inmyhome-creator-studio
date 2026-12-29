# Phase 8 — Toolkit Bridge (`youtube-agent-skill`)

This document describes how NDS Creator Studio integrates and executes the unmodified MIT-licensed [`jakeschincariol/youtube-agent-skill`](https://github.com/jakeschincariol/youtube-agent-skill) toolkit alongside its existing modules.

## 1. Vendored Repository & Pinned Commit

- **Upstream repository:** `https://github.com/jakeschincariol/youtube-agent-skill`
- **License:** MIT (preserved in `/opt/yt-skill/LICENSE` alongside `README.md`)
- **Pinned commit (`TOOLKIT_COMMIT`):** `a2feb2104981a375ffd4f87ee04f4f5344ac43c6`
- **Runtime location (`TOOLKIT_ROOT`):** `/opt/yt-skill`

The toolkit is cloned during the Docker image build at the pinned commit, its `.git` directory is stripped, and permissions are set to `a+rX` (owned by `root`, read-only to the unprivileged `nds` runtime user). No upstream files are modified.

## 2. Why Python 3 Is Installed Only in `runner`

All six toolkit scripts use only the Python 3.10+ standard library (zero pip packages). Installing `python3` and `git` strictly inside the `runner` stage of `Dockerfile`:

- Enables direct execution of the six whitelisted Python tools from the Node.js API server.
- Keeps the `worker-media` stage and all other containers completely untouched.
- Avoids bundling unnecessary Python packages or mutating any media-processing runtime.

## 3. Tool Registry Contract

Only the six tools defined statically in `server/toolkit/toolkit.registry.ts` can be executed:

| Tool ID | Script | Input Mode | Accepted Extensions | Allowed Flags |
| --- | --- | --- | --- | --- |
| `yt-chapters` | `skills/yt-chapters/chapters.py` | `file` | `.srt`, `.vtt`, `.json` | `--target` (int 1–100), `--json` (bool) |
| `yt-edit` | `skills/yt-edit/deadair.py` | `file` | `.srt`, `.vtt`, `.json` | `--floor` (number 0.05–30), `--json` (bool) |
| `yt-package` | `skills/yt-package/title.py` | `text_or_flags` | `.txt` | `--title` (string ≤ 300), `--thumb` (string ≤ 200), `--json` (bool) |
| `yt-retention` | `skills/yt-retention/retention.py` | `file` | `.csv` | `--duration` (int 1–86400), `--json` (bool) |
| `yt-script` | `skills/yt-script/hookscore.py` | `text_or_flags` | `.txt` | `--hook` (string ≤ 1000) |
| `yt-viral` | `skills/yt-viral/swipe.py` | `file` | `.json` | `--min` (number 0.1–1000), `--json` (bool) |

> **Intentional exclusion:** `--transcript` on `yt-retention` is deliberately omitted from the registry because it expects a server-side file path, and the Toolkit Bridge never accepts user-supplied paths.

## 4. API Routes

All routes are mounted behind `requireAuth` at `/api/v1/toolkit`:

- `GET /api/v1/toolkit/tools` — returns `{ available, tools }` from the static registry.
- `GET /api/v1/toolkit/skills` — lists the 11 `SKILL.md` skills (`id`, `name`, `description`, `hasTool`, `toolId`, `runnable`). Returns `503 TOOLKIT_NOT_INSTALLED` when the toolkit directory is absent.
- `GET /api/v1/toolkit/skills/:id` — returns `{ skill }` including full verbatim `SKILL.md` body and `runnable`. Rejects malformed IDs with `400`, missing skills with `404`, and missing toolkit installs with `503`.
- `POST /api/v1/toolkit/skills/:id/run` — runs one of the five prompt-only skills (`yt-audit`, `yt-comment`, `yt-plan`, `yt-seo`, `yt-shorts`) through the workspace AI orchestrator with `systemInstruction` set to the skill's frontmatter-stripped `SKILL.md` body and `prompt` set to the user input. Accepts `{ input, providerId?, model?, locale? }` (input must be non-empty and ≤ 20,000 characters), returns `{ skillId, text, providerId, model, latencyMs }`, and maps missing/disabled provider configuration (`AiConfigurationError`) to HTTP `422` (`AI_PROVIDER_NOT_CONFIGURED`) directing the user to AI Provider Settings.
- `POST /api/v1/toolkit/run` — validates `{ toolId, text?, filename?, flags? }` (scoped 3 MB JSON body limit; 2 MB max input content), executes the whitelisted script, logs metadata-only audit event `toolkit.tool_executed`, and returns `{ exitCode, stdout, stderr, timedOut, json }`.
- `POST /api/v1/toolkit/title-lint` — runs `yt-package` (`skills/yt-package/title.py --json`) directly without requiring an AI provider. Accepts `{ title, thumb? }` or `{ titles: [], thumb? }`, returns `{ score, chars, issues: [{ key, message }], good, ranked }`, maps missing toolkit to HTTP `503 TOOLKIT_NOT_INSTALLED`, and logs metadata-only audit event `toolkit.title_linted` (never logs title/thumbnail text).
- `POST /api/v1/analytics/retention/toolkit` — mounted under `/api/v1/analytics` behind `requireAuth` with a scoped 1.5 MB JSON body limit; runs `yt-retention` (`skills/yt-retention/retention.py <file.csv> [--duration <seconds>] --json`, no `--transcript`) on an uploaded YouTube Studio retention CSV (max 1 MB). Rejects malformed CSV, fewer than 8 points, or invalid duration with HTTP `400`, maps missing toolkit to HTTP `503 TOOLKIT_NOT_INSTALLED`, persists the analysis additively when `videoId` is supplied, and logs metadata-only audit event `analytics.retention_toolkit_analyzed`.
- `POST /api/v1/intelligence/competitor/swipe-toolkit` — mounted under `/api/v1/intelligence/competitor` behind `requireAuth` with a scoped 1.2 MB JSON body limit; runs `yt-viral` (`skills/yt-viral/swipe.py collected.json [--min 1.5] --json`) on a collected video JSON list (1–500 videos, max 1 MB). Rejects empty, over-cap, or malformed entries with HTTP `400`, maps missing toolkit to HTTP `503 TOOLKIT_NOT_INSTALLED`, returns `{ outliers, skippedThinChannels, minMultiple, videoCount, analyzedAt }`, and logs metadata-only audit event `intelligence.competitor_swipe_analyzed` (no titles, URLs, or channel payloads logged).
- `POST /api/v1/media/assets/:id/deadair` — mounted under `/api/v1/media` behind `requireAuth`; resolves the asset's saved transcript from `chaptersRepository`, runs `yt-edit` (`skills/yt-edit/deadair.py <transcript.srt|vtt|json> [--floor 0.6] --json`), and returns `{ assetId, transcriptId, floor, cuts, removedSeconds, percentShorter, totalSeconds, analyzedAt }`. Returns `404` for an unknown asset, `400` when the asset has no saved transcript or `floor` is out of range (`0.05..30`), `503 TOOLKIT_NOT_INSTALLED` when the toolkit is absent, and logs metadata-only audit event `media.asset_deadair_analyzed` (never logs transcript text).

Existing endpoints (including `/api/v1/system/overview`) and prior database migrations remain unchanged; Part 7 adds a single nullable JSON column `toolkitAnalysisJson` on `YouTubeVideoRetentionReport` (`20261229050000_phase8_retention_toolkit_json`). Parts 8 and 9 add no database migrations.

### Five Runnable Prompt-Only Skills

| Skill ID | Mapped `AiTaskType` | Backing |
| --- | --- | --- |
| `yt-audit` | `content_ideation` | Prompt-only (`runnable: true`) |
| `yt-comment` | `comment_intelligence` | Prompt-only (`runnable: true`) |
| `yt-plan` | `content_ideation` | Prompt-only (`runnable: true`) |
| `yt-seo` | `seo_optimization` | Prompt-only (`runnable: true`) |
| `yt-shorts` | `shorts_discovery` | Prompt-only (`runnable: true`) |

**AI Provider requirement:** Running prompt-only skills requires at least one implemented AI provider configured via server environment variables and enabled for the workspace in **AI Provider Settings**. Because `aiOrchestrator.executeRoutedPrompt` hardcodes a generic system instruction and cannot accept a custom prompt body without modifying its contract, `server/toolkit/toolkit.skill-runner.ts` delegates directly to `aiOrchestrator.executeStructuredTask` (the exact underlying method `executeRoutedPrompt` calls) with `responseFormat: 'text'`, preserving workspace routing, fallback, and `AiUsageLog` accounting without modifying existing behavior.

The six tool-backed skills (`yt-chapters`, `yt-edit`, `yt-package`, `yt-retention`, `yt-script`, `yt-viral`) have `runnable: false` and link directly to their Python tool cards in the UI.

## 5. Security Controls

- **Static whitelist:** Only the six script paths in `TOOLKIT_TOOLS` may run. Unknown tool IDs, flags, out-of-range values, oversized payloads, and disallowed extensions are rejected with `400`.
- **Path confinement:** `resolveToolkitScript()` resolves scripts strictly inside `TOOLKIT_ROOT` and rejects traversal attempts.
- **No shell invocation:** `child_process.spawn('python3', argv, { cwd: skillDir, shell: false, stdio: ['ignore', 'pipe', 'pipe'] })`. Setting `cwd` to the skill directory allows sibling imports (e.g., `chapters.py` and `retention.py` importing `deadair.py`).
- **Ephemeral temp files:** Uploaded/pasted text is written to `os.tmpdir()/nds-yt-<uuid><ext>` with mode `0o600` using a fixed extension from `acceptedExtensions`, and unconditionally unlinked in `finally`.
- **Resource limits:** 60-second hard timeout (`SIGKILL`) and 1 MB caps on both `stdout` and `stderr`.
- **Read-only vendored code:** `/opt/yt-skill` is owned by `root` and read-only to `USER nds`.
- **Audit hygiene:** Every `/run` call records `toolId`, `exitCode`, `timedOut`, and `durationMs` via `auditRepository.append`. Every `/skills/:id/run` call records `skillId`, `providerId`, `model`, `inputChars`, `outputChars`, and `latencyMs`. User input text, file contents, prompt bodies, and AI completions are **never** logged.

## 6. How to Bump the Pinned Commit

1. Choose the desired verified commit SHA in `https://github.com/jakeschincariol/youtube-agent-skill`.
2. Update `ARG TOOLKIT_COMMIT=<new-sha>` in `Dockerfile` (or override at build time with `docker build --build-arg TOOLKIT_COMMIT=<new-sha> .`).
3. Verify script paths, CLI flags, and `SKILL.md` frontmatter match `server/toolkit/toolkit.registry.ts`, then rebuild the image and run `tests/phase8-toolkit.test.ts`.

## 7. Delegated Modules

| App Module | Service / Entry Point | Delegated Toolkit Tool | Failure Behavior When Toolkit Missing |
| --- | --- | --- | --- |
| Chapters Generator | `server/chapters/chapters.service.ts` (`generateChapters`) | `yt-chapters` (`skills/yt-chapters/chapters.py --target N --json`) via `runToolkitTool` | Returns HTTP `503 TOOLKIT_NOT_INSTALLED` via the existing Chapters error envelope (no fallback to legacy AI/TypeScript selection) |
| Hook Scoring (Hook Lab) | `server/ai/content-engine.service.ts` (`evaluateHook`, `improveHook`) + `server/toolkit/toolkit.hookscore.ts` | `yt-script` (`skills/yt-script/hookscore.py`, one hook per line) via `runToolkitTool` | Additive only: never fails the request; returns hooks unchanged with `toolkitScoring: { scored: false, reason }` (no DB migration) |
| Title & Thumbnail Lab | `server/studio/content-studio.service.ts` (`titles` task) + `server/toolkit/toolkit.title.ts` + `POST /api/v1/toolkit/title-lint` | `yt-package` (`skills/yt-package/title.py --title "<t>" [--thumb "<t>"] --json` or `titles.txt --json`) via `runToolkitTool` | In Studio `titles` task: keeps AI result unchanged with `toolkitLint: { available: false, reason, ranked: [] }`. Direct `/title-lint` route returns HTTP `503 TOOLKIT_NOT_INSTALLED`. |
| Audience Retention | `server/analytics/retention.service.ts` (`analyzeStudioRetentionCsv`) + `server/toolkit/toolkit.retention.ts` + `POST /api/v1/analytics/retention/toolkit` | `yt-retention` (`skills/yt-retention/retention.py <file.csv> [--duration <seconds>] --json`) via `runToolkitTool` | Returns HTTP `503 TOOLKIT_NOT_INSTALLED`; existing API retention curve and AI insights continue to work unchanged, and the UI displays an Arabic/English fallback notice. |
| Competitor Intelligence (Viral Outliers) | `server/intelligence/competitor.service.ts` (`analyzeSwipeWithToolkit`) + `server/toolkit/toolkit.swipe.ts` + `POST /api/v1/intelligence/competitor/swipe-toolkit` | `yt-viral` (`skills/yt-viral/swipe.py collected.json [--min 1.5] --json`) via `runToolkitTool` | Returns HTTP `503 TOOLKIT_NOT_INSTALLED`; existing watchlist, public comparison, and AI insights continue to work unchanged, and the UI displays an Arabic/English fallback notice. |
| Video Processing (Dead Air / Cut List) | `server/media/media.service.ts` (`analyzeAssetDeadAir`) + `server/toolkit/toolkit.deadair.ts` + `POST /api/v1/media/assets/:id/deadair` | `yt-edit` (`skills/yt-edit/deadair.py <transcript.srt|vtt|json> [--floor 0.6] --json`) via `runToolkitTool` | Returns HTTP `503 TOOLKIT_NOT_INSTALLED`; media upload, preview, and FFmpeg transcoding continue to work unchanged, and the UI displays an Arabic/English fallback notice. |

> **All six toolkit tools are now delegated:** `yt-chapters` (Part 4), `yt-script` hook scoring (Part 5), `yt-package` title linting (Part 6), `yt-retention` retention CSV analysis (Part 7), `yt-viral` swipe ranking (Part 8), and `yt-edit` dead-air cut-list detection (Part 9) are all wired to their respective app screens and API routes through `runToolkitTool`.

**Removed legacy helper:** `parseAiChaptersJson` in `server/chapters/chapters.service.ts` has been removed, and chapter generation no longer calls the AI orchestrator.

**Hook scoring notes:** Scores are returned in the response payload only (no schema migration required) and audit logging records `ai.hook_toolkit_scored` with `{ toolId, scored, exitCode, hookCount }` — hook text is never logged.

**Title linting (`yt-package`) contract & section JSON shape:**
- Single CLI: `python3 title.py --title "<t>" [--thumb "<t>"] --json` → `{ title, chars, score, issues: [[key, message], ...], good: [message, ...] }`.
- Batch CLI: `python3 title.py titles.txt --json` → ranked array of the same objects.
- Additive `TITLES` section JSON fields: each entry in `candidates[]` gains optional `lint: { score, chars, issues: [{ key, message }], good: string[] }`; the top-level section gains optional `toolkitLint: { available, reason?, ranked }`. `recommendedTitle` is chosen by `title.py` score first with the AI recommendation/score as tie-break.
- Audit logging records `studio.titles_toolkit_linted` / `toolkit.title_linted` with metadata only — title and thumbnail text are never logged.

**Audience retention (`yt-retention`) contract, CSV shape & response shape:**
- CLI: `python3 retention.py <file.csv> [--duration <seconds>] --json` using a fixed `.csv` ephemeral temp file (`--transcript` is intentionally NOT exposed).
- CSV shape: YouTube Studio export with two numeric columns — position (percent or seconds) and percentage still watching — optional header row, at least 8 valid data points, max 1 MB. Malformed CSV, `< 8` points, `> 1 MB`, or out-of-range duration (`1..86400` int) returns HTTP `400`.
- Response shape: `{ hookLeak: number | null, cliffs: [{ from, to, lost, atSeconds }], slide: number | null, points: [{ position, watchPct }] }` (the route also includes `{ videoId, persisted }`). Both snake_case (`hook_leak`, `at_seconds`, `slide_rate`) and camelCase keys emitted by `retention.py` are accepted by `parseRetentionJson`.
- Additive persistence: nullable `toolkitAnalysisJson Json?` on `YouTubeVideoRetentionReport` (migration `20261229050000_phase8_retention_toolkit_json`) stores `{ hookLeak, cliffs, slide, points }` alongside the existing retention curve and is surfaced additively as `toolkitAnalysis` on `VideoRetentionReportDto`.
- Fallback behavior: when `/opt/yt-skill` is unavailable, `POST /api/v1/analytics/retention/toolkit` returns HTTP `503 TOOLKIT_NOT_INSTALLED` without crashing the request; the Audience Retention UI renders a clear localized EN/AR fallback notice while preserving the existing chart and AI insights flow.
- Audit logging records `analytics.retention_toolkit_analyzed` with `{ toolId, persisted, durationSec, pointCount, cliffCount }` — raw CSV contents are never logged.

**Viral outliers (`yt-viral`) contract, input shape & response shape:**
- CLI: `python3 swipe.py collected.json [--min 1.5] --json` using a fixed `.json` ephemeral temp file.
- Input shape: `{ videos: [{ channel, title, views, url?, duration? }], min? }` (1–500 videos, serialized payload max 1 MB, `min` in `0.1..1000` defaulting to `1.5`). Empty arrays, lists over 500 items, missing `channel`/`title`/numeric `views`, or oversized payloads return HTTP `400`. Non-`http(s)` URLs are stripped for safety.
- Response shape: `{ outliers: [{ channel, title, views, median, multiple, formula, url }], skippedThinChannels: [{ channel, count }], minMultiple, videoCount, analyzedAt }`. `swipe.py` ranks each video as a multiple of its own channel's median views (requiring ≥ 4 videos per channel), matches outlier title formulas from `skills/yt-script/hooks.json`, and returns thin channels in `skipped_thin_channels`.
- Fallback behavior: when `/opt/yt-skill` is unavailable, `POST /api/v1/intelligence/competitor/swipe-toolkit` returns HTTP `503 TOOLKIT_NOT_INSTALLED` without crashing; the Competitor Intelligence UI displays a clear localized EN/AR fallback notice while preserving the watchlist, public comparison, and AI insights tabs.
- Audit logging records `intelligence.competitor_swipe_analyzed` with `{ toolId, videoCount, outlierCount, skippedChannelCount, minMultiple }` — raw video titles, URLs, and channel lists are never logged.

**Dead air / cut list (`yt-edit`) contract, response shape & fallback behavior:**
- CLI: `python3 deadair.py <transcript.srt|vtt|json> [--floor 0.6] --json` using a fixed transcript extension (`.srt`, `.vtt`, or `.json`). Pure analysis — never modifies media files.
- Route inputs: optional JSON body `{ floor }` (`0.05..30`, default `0.6`). Out-of-range `floor` or assets without a saved transcript return HTTP `400`; unknown assets return HTTP `404`.
- Response shape: `{ assetId, transcriptId, floor, cuts: [{ start, end, seconds }], removedSeconds, percentShorter, totalSeconds, analyzedAt }`.
- Persistence: none required (re-computable on demand from the asset's existing saved `VideoTranscript` in `chaptersRepository`; zero schema migration).
- Fallback behavior: when `/opt/yt-skill` is unavailable, `POST /api/v1/media/assets/:id/deadair` returns HTTP `503 TOOLKIT_NOT_INSTALLED` without crashing; the Video Processing UI renders a clear localized EN/AR fallback notice while keeping upload, preview, and FFmpeg transcoding fully available.
- Audit logging records `media.asset_deadair_analyzed` with `{ toolId, transcriptId, floor, cutCount, removedSeconds, percentShorter, totalSeconds }` — transcript text is never logged.

**What still runs in TypeScript:**
- `validateYouTubeChapters` in `server/chapters/chapters.service.ts` — retained because it is imported by `server/publishing/validation.ts` and used by `updateDraft`, `validateDraft`, `approveDraft`, and `exportDraft`.
- `computeChapterContentDigest` and `ChaptersServiceError` (imported by `server/routes/shorts.routes.ts` and `server/shorts/shorts.service.ts`).
- Transcript parsing/persistence (`server/media/transcript.ts` and `chaptersRepository`), SRT serialization (`segmentsToSrt` / `serializeSegmentsToSrt`), toolkit JSON mapping, draft versioning/approval invalidation, FFmpeg/FFprobe media processing, and audit logging.
- All other core modules (`script-writer`, official YouTube Analytics retention sync/insights, official YouTube Data API competitor tracking/comparison, `shorts-discovery`, etc.) still run their existing TypeScript/service implementations.

## 8. Deliberately Not Done Yet

- **No `--transcript` flag on `yt-retention`:** Excluded so the API never accepts caller-controlled filesystem paths.
- **No YouTube API calls or external publishing:** Everything executes locally on user-supplied inputs (or through the workspace's configured AI provider for prompt-only skills).
