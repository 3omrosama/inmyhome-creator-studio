import type {
  TitleAnalysisResultDto,
  TitleCandidateLintDto,
  TitleLintIssueDto,
  TitleLintResultDto,
} from '../types.ts';
import { getToolkitRoot, resolveToolkitScript, toolkitAvailable } from './toolkit.paths.ts';
import { validateToolkitRunRequest } from './toolkit.registry.ts';
import { runToolkitTool } from './toolkit.runner.ts';

export const YT_PACKAGE_TOOL_ID = 'yt-package';
export const YT_PACKAGE_SCRIPT_PATH = 'skills/yt-package/title.py';
export const MAX_TITLE_LINT_CANDIDATES = 20;
export const MAX_TITLE_LENGTH_CHARS = 300;
export const MAX_THUMB_LENGTH_CHARS = 200;

export interface TitleLintSummary {
  score: number;
  chars: number;
  issues: TitleLintIssueDto[];
  good: string[];
  ranked: TitleLintResultDto[];
}

export interface LintTitlePackageInput {
  title?: string;
  thumb?: string;
  titles?: string[];
}

export interface LintTitlePackageDeps {
  root?: string;
  runner?: typeof runToolkitTool;
  isAvailable?: (root?: string) => boolean;
}

export type ToolkitTitleLintErrorCode =
  | 'TOOLKIT_NOT_INSTALLED'
  | 'INVALID_TITLE_INPUT'
  | 'TOOLKIT_TIMEOUT'
  | 'TOOLKIT_EXECUTION_ERROR'
  | 'TOOLKIT_INVALID_OUTPUT';

export class ToolkitTitleLintError extends Error {
  readonly code: ToolkitTitleLintErrorCode;
  readonly httpStatus: number;
  readonly exitCode: number | null;

  constructor(
    code: ToolkitTitleLintErrorCode,
    message: string,
    httpStatus = 502,
    exitCode: number | null = null,
  ) {
    super(message);
    this.name = 'ToolkitTitleLintError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.exitCode = exitCode;
  }
}

function normalizeForMatch(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

function parseIssueItem(item: unknown): TitleLintIssueDto | null {
  if (Array.isArray(item) && item.length >= 2) {
    const key = typeof item[0] === 'string' ? item[0].trim() : '';
    const message = typeof item[1] === 'string' ? item[1].trim() : '';
    if (!key && !message) return null;
    return { key: key || 'issue', message: message || key };
  }
  if (item && typeof item === 'object' && !Array.isArray(item)) {
    const rec = item as Record<string, unknown>;
    const key = typeof rec.key === 'string' ? rec.key.trim() : '';
    const message = typeof rec.message === 'string' ? rec.message.trim() : '';
    if (!key && !message) return null;
    return { key: key || 'issue', message: message || key };
  }
  if (typeof item === 'string' && item.trim()) {
    return { key: 'issue', message: item.trim() };
  }
  return null;
}

function parseSingleLintEntry(
  raw: unknown,
  fallbackTitle?: string,
): TitleLintResultDto {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ToolkitTitleLintError(
      'TOOLKIT_INVALID_OUTPUT',
      'title.py returned an invalid JSON entry.',
      502,
      0,
    );
  }
  const rec = raw as Record<string, unknown>;
  const title =
    typeof rec.title === 'string' && rec.title.trim().length > 0
      ? rec.title.trim()
      : fallbackTitle?.trim() ?? '';

  if (typeof rec.score !== 'number' || !Number.isFinite(rec.score)) {
    throw new ToolkitTitleLintError(
      'TOOLKIT_INVALID_OUTPUT',
      'title.py JSON output is missing a numeric score.',
      502,
      0,
    );
  }

  const chars =
    typeof rec.chars === 'number' && Number.isFinite(rec.chars)
      ? Math.max(0, Math.round(rec.chars))
      : title.length;
  const score = Math.max(0, Math.min(100, Math.round(rec.score)));

  const rawIssues = Array.isArray(rec.issues) ? rec.issues : [];
  const issues: TitleLintIssueDto[] = [];
  for (const item of rawIssues) {
    const parsed = parseIssueItem(item);
    if (parsed) issues.push(parsed);
  }

  const rawGood = Array.isArray(rec.good) ? rec.good : [];
  const good = rawGood
    .filter((g): g is string => typeof g === 'string' && g.trim().length > 0)
    .map((g) => g.trim());

  return { title, chars, score, issues, good };
}

/**
 * Parses JSON output from `skills/yt-package/title.py` (`--json` mode).
 * Supports both single-object output (`--title ... [--thumb ...] --json`)
 * and ranked array output (`titles.txt --json`).
 */
export function parseTitleLintJson(
  payload: unknown,
  fallbackTitle?: string,
): TitleLintSummary {
  const ranked: TitleLintResultDto[] = Array.isArray(payload)
    ? payload.map((item) => parseSingleLintEntry(item))
    : [parseSingleLintEntry(payload, fallbackTitle)];

  if (ranked.length === 0) {
    throw new ToolkitTitleLintError(
      'TOOLKIT_INVALID_OUTPUT',
      'title.py returned an empty result list.',
      502,
      0,
    );
  }

  const sorted = [...ranked].sort((a, b) => b.score - a.score);
  const top = sorted[0];

  return {
    score: top.score,
    chars: top.chars,
    issues: top.issues,
    good: top.good,
    ranked: sorted,
  };
}

/**
 * Runs the vendored `yt-package` script (`skills/yt-package/title.py`) via `runToolkitTool`.
 * Never invokes a shell directly and never accepts caller-supplied filesystem paths.
 * Throws `ToolkitTitleLintError` when the toolkit is missing, exits non-zero, times out,
 * or emits invalid JSON.
 */
export async function lintTitlePackage(
  input: LintTitlePackageInput,
  deps: LintTitlePackageDeps = {},
): Promise<TitleLintSummary> {
  const root = deps.root ?? getToolkitRoot();
  const isAvailable = deps.isAvailable ?? toolkitAvailable;
  const runner = deps.runner ?? runToolkitTool;

  const trimmedThumb =
    typeof input.thumb === 'string' && input.thumb.trim().length > 0
      ? input.thumb.trim()
      : undefined;

  if (trimmedThumb && trimmedThumb.length > MAX_THUMB_LENGTH_CHARS) {
    throw new ToolkitTitleLintError(
      'INVALID_TITLE_INPUT',
      `Thumbnail text must be <= ${MAX_THUMB_LENGTH_CHARS} characters.`,
      400,
    );
  }

  const singleTitle =
    typeof input.title === 'string' && input.title.trim().length > 0
      ? input.title.trim()
      : undefined;

  const listTitles = Array.isArray(input.titles)
    ? input.titles
        .filter((t): t is string => typeof t === 'string')
        .map((t) => t.replace(/\r?\n/g, ' ').trim())
        .filter((t) => t.length > 0)
    : [];

  // Deduplicate candidate titles while preserving order
  const seen = new Set<string>();
  const dedupedTitles: string[] = [];
  for (const t of listTitles) {
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    dedupedTitles.push(t);
  }

  if (!singleTitle && dedupedTitles.length === 0) {
    throw new ToolkitTitleLintError(
      'INVALID_TITLE_INPUT',
      'Provide either a non-empty title or a non-empty titles list.',
      400,
    );
  }

  if (singleTitle && singleTitle.length > MAX_TITLE_LENGTH_CHARS) {
    throw new ToolkitTitleLintError(
      'INVALID_TITLE_INPUT',
      `Title must be <= ${MAX_TITLE_LENGTH_CHARS} characters.`,
      400,
    );
  }

  if (dedupedTitles.length > MAX_TITLE_LINT_CANDIDATES) {
    throw new ToolkitTitleLintError(
      'INVALID_TITLE_INPUT',
      `At most ${MAX_TITLE_LINT_CANDIDATES} titles can be linted per request.`,
      400,
    );
  }

  for (const t of dedupedTitles) {
    if (t.length > MAX_TITLE_LENGTH_CHARS) {
      throw new ToolkitTitleLintError(
        'INVALID_TITLE_INPUT',
        `Each title must be <= ${MAX_TITLE_LENGTH_CHARS} characters.`,
        400,
      );
    }
  }

  if (!isAvailable(root)) {
    throw new ToolkitTitleLintError(
      'TOOLKIT_NOT_INSTALLED',
      'The vendored youtube-agent-skill toolkit is not installed on this server.',
      503,
    );
  }

  // Verify script path confinement inside TOOLKIT_ROOT when running the real runner.
  if (!deps.runner) {
    try {
      resolveToolkitScript(YT_PACKAGE_SCRIPT_PATH, root);
    } catch {
      throw new ToolkitTitleLintError(
        'TOOLKIT_NOT_INSTALLED',
        'The yt-package title.py script is not available in the toolkit directory.',
        503,
      );
    }
  }

  const useSingleMode = Boolean(singleTitle) || (dedupedTitles.length === 1 && Boolean(trimmedThumb));
  const resolvedSingleTitle = singleTitle ?? dedupedTitles[0];

  const validation = useSingleMode
    ? validateToolkitRunRequest({
        toolId: YT_PACKAGE_TOOL_ID,
        flags: {
          title: resolvedSingleTitle,
          ...(trimmedThumb ? { thumb: trimmedThumb } : {}),
          json: true,
        },
      })
    : validateToolkitRunRequest({
        toolId: YT_PACKAGE_TOOL_ID,
        text: dedupedTitles.join('\n'),
        filename: 'titles.txt',
        flags: { json: true },
      });

  if (!validation.ok) {
    throw new ToolkitTitleLintError('INVALID_TITLE_INPUT', validation.message, 400);
  }

  const result = await runner(validation.value, { root });

  if (result.timedOut) {
    throw new ToolkitTitleLintError(
      'TOOLKIT_TIMEOUT',
      'The yt-package title.py script timed out.',
      504,
      result.exitCode,
    );
  }

  if (result.exitCode !== 0) {
    throw new ToolkitTitleLintError(
      'TOOLKIT_EXECUTION_ERROR',
      'The yt-package title.py script exited with a non-zero status.',
      502,
      result.exitCode,
    );
  }

  let payload: unknown = result.json;
  if (payload === null || payload === undefined) {
    const trimmed = result.stdout.trim();
    if (!trimmed) {
      throw new ToolkitTitleLintError(
        'TOOLKIT_INVALID_OUTPUT',
        'title.py produced empty output.',
        502,
        result.exitCode,
      );
    }
    try {
      payload = JSON.parse(trimmed);
    } catch {
      throw new ToolkitTitleLintError(
        'TOOLKIT_INVALID_OUTPUT',
        'title.py did not return valid JSON output.',
        502,
        result.exitCode,
      );
    }
  }

  return parseTitleLintJson(payload, useSingleMode ? resolvedSingleTitle : undefined);
}

/**
 * Additively merges deterministic `title.py` lint results into an AI `TitleAnalysisResultDto`.
 * Preserves every existing AI field, adds `lint: { score, chars, issues, good }` per candidate,
 * and chooses `recommendedTitle` by `title.py` score first with the AI ranking/score as tie-break.
 */
export function mergeTitleLintIntoSection(
  aiResult: TitleAnalysisResultDto,
  lintSummary: TitleLintSummary,
): TitleAnalysisResultDto {
  const byTitle = new Map<string, TitleLintResultDto>();
  for (const entry of lintSummary.ranked) {
    byTitle.set(normalizeForMatch(entry.title), entry);
  }

  const candidates = aiResult.candidates.map((cand) => {
    const matched = byTitle.get(normalizeForMatch(cand.title));
    if (!matched) return cand;
    const lint: TitleCandidateLintDto = {
      score: matched.score,
      chars: matched.chars,
      issues: matched.issues,
      good: matched.good,
    };
    return {
      ...cand,
      lint,
    };
  });

  // Determine recommendedTitle: highest title.py score first, AI ranking (overallScore / order) as tie-break.
  let recommendedTitle = aiResult.recommendedTitle;
  const aiRecommendedIdx = candidates.findIndex(
    (c) => normalizeForMatch(c.title) === normalizeForMatch(aiResult.recommendedTitle),
  );

  const scoredCandidates = candidates
    .map((c, idx) => ({
      title: c.title,
      lintScore: c.lint?.score ?? -1,
      isAiRecommended: idx === aiRecommendedIdx,
      aiScore: c.overallScore,
      idx,
    }))
    .filter((item) => item.lintScore >= 0);

  if (scoredCandidates.length > 0) {
    scoredCandidates.sort(
      (a, b) =>
        b.lintScore - a.lintScore ||
        Number(b.isAiRecommended) - Number(a.isAiRecommended) ||
        b.aiScore - a.aiScore ||
        a.idx - b.idx,
    );
    const bestCandidate = scoredCandidates[0];
    const topGlobalLint = lintSummary.ranked[0];
    if (topGlobalLint && topGlobalLint.score > bestCandidate.lintScore && topGlobalLint.title) {
      recommendedTitle = topGlobalLint.title;
    } else {
      recommendedTitle = bestCandidate.title;
    }
  } else if (lintSummary.ranked[0]?.title) {
    recommendedTitle = lintSummary.ranked[0].title;
  }

  return {
    ...aiResult,
    candidates,
    recommendedTitle,
    toolkitLint: {
      available: true,
      ranked: lintSummary.ranked,
    },
  };
}
