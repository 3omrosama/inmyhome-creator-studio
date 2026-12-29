import type {
  RetentionCliffDto,
  RetentionToolkitAnalysisDto,
  RetentionToolkitPointDto,
} from '../types.ts';
import { getToolkitRoot, resolveToolkitScript, toolkitAvailable } from './toolkit.paths.ts';
import { validateToolkitRunRequest } from './toolkit.registry.ts';
import { runToolkitTool } from './toolkit.runner.ts';

export const YT_RETENTION_TOOL_ID = 'yt-retention';
export const YT_RETENTION_SCRIPT_PATH = 'skills/yt-retention/retention.py';
export const MAX_RETENTION_CSV_BYTES = 1024 * 1024; // 1 MB
export const MIN_RETENTION_CSV_POINTS = 8;

export interface AnalyzeRetentionCsvInput {
  csv: string;
  duration?: number;
}

export interface AnalyzeRetentionCsvDeps {
  root?: string;
  runner?: typeof runToolkitTool;
  isAvailable?: (root?: string) => boolean;
}

export type ToolkitRetentionErrorCode =
  | 'TOOLKIT_NOT_INSTALLED'
  | 'INVALID_RETENTION_CSV'
  | 'INVALID_DURATION'
  | 'TOOLKIT_TIMEOUT'
  | 'TOOLKIT_EXECUTION_ERROR'
  | 'TOOLKIT_INVALID_OUTPUT';

export class ToolkitRetentionError extends Error {
  readonly code: ToolkitRetentionErrorCode;
  readonly httpStatus: number;
  readonly exitCode: number | null;

  constructor(
    code: ToolkitRetentionErrorCode,
    message: string,
    httpStatus = 502,
    exitCode: number | null = null,
  ) {
    super(message);
    this.name = 'ToolkitRetentionError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.exitCode = exitCode;
  }
}

function parseNumericCell(raw: string): number | null {
  const cleaned = raw.trim().replace(/^["']|["']$/g, '').replace(/%$/, '').replace(/,/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === ',' && !inQuotes) {
      cells.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current);
  return cells;
}

/**
 * Validates a YouTube Studio audience-retention CSV export before sending it to
 * `skills/yt-retention/retention.py`. Expects two numeric columns (position and
 * percentage still watching) with an optional header row and at least 8 data points.
 */
export function parseRetentionCsvInput(csv: string): { rowCount: number } {
  if (typeof csv !== 'string' || csv.trim().length === 0) {
    throw new ToolkitRetentionError(
      'INVALID_RETENTION_CSV',
      'Retention CSV text must be a non-empty string.',
      400,
    );
  }

  if (Buffer.byteLength(csv, 'utf8') > MAX_RETENTION_CSV_BYTES) {
    throw new ToolkitRetentionError(
      'INVALID_RETENTION_CSV',
      'Retention CSV exceeds the 1 MB size limit.',
      400,
    );
  }

  const lines = csv
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    throw new ToolkitRetentionError(
      'INVALID_RETENTION_CSV',
      'Retention CSV contains no rows.',
      400,
    );
  }

  let dataRows = 0;
  let malformedRows = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const cells = splitCsvLine(lines[i]);
    if (cells.length < 2) {
      if (i === 0) {
        throw new ToolkitRetentionError(
          'INVALID_RETENTION_CSV',
          'Retention CSV must have two columns: position and percentage still watching.',
          400,
        );
      }
      malformedRows += 1;
      continue;
    }

    const pos = parseNumericCell(cells[0]);
    const watch = parseNumericCell(cells[1]);

    if (pos === null || watch === null) {
      // Allow a single header row at the start of the CSV
      if (i === 0) continue;
      malformedRows += 1;
      continue;
    }

    if (pos < 0 || watch < 0 || watch > 200) {
      malformedRows += 1;
      continue;
    }

    dataRows += 1;
  }

  if (malformedRows > 0 && dataRows === 0) {
    throw new ToolkitRetentionError(
      'INVALID_RETENTION_CSV',
      'Retention CSV is malformed: expected two numeric columns (position, watch percentage).',
      400,
    );
  }

  if (dataRows < MIN_RETENTION_CSV_POINTS) {
    throw new ToolkitRetentionError(
      'INVALID_RETENTION_CSV',
      `Retention CSV must contain at least ${MIN_RETENTION_CSV_POINTS} valid data points (received ${dataRows}).`,
      400,
    );
  }

  return { rowCount: dataRows };
}

function toFiniteNumberOrNull(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val.trim().replace(/%$/, ''));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function parseCliff(raw: unknown): RetentionCliffDto | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const from = toFiniteNumberOrNull(rec.from);
  const to = toFiniteNumberOrNull(rec.to);
  const lost = toFiniteNumberOrNull(rec.lost ?? rec.drop ?? rec.delta);
  const atSeconds = toFiniteNumberOrNull(rec.at_seconds ?? rec.atSeconds ?? rec.seconds);
  if (from === null || to === null || lost === null) return null;
  return {
    from,
    to,
    lost,
    atSeconds: atSeconds !== null ? Math.round(atSeconds) : null,
  };
}

function parsePoint(raw: unknown): RetentionToolkitPointDto | null {
  if (Array.isArray(raw) && raw.length >= 2) {
    const position = toFiniteNumberOrNull(raw[0]);
    const watchPct = toFiniteNumberOrNull(raw[1]);
    if (position === null || watchPct === null) return null;
    return { position, watchPct };
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const rec = raw as Record<string, unknown>;
    const position = toFiniteNumberOrNull(rec.position ?? rec.elapsed ?? rec.pos ?? rec.x ?? rec.t);
    const watchPct = toFiniteNumberOrNull(rec.watchPct ?? rec.watch_pct ?? rec.watch ?? rec.retention ?? rec.y);
    if (position === null || watchPct === null) return null;
    return { position, watchPct };
  }
  return null;
}

/**
 * Parses JSON stdout emitted by `skills/yt-retention/retention.py --json`.
 * Returns `{ hookLeak, cliffs, slide, points }`.
 */
export function parseRetentionJson(payload: unknown): RetentionToolkitAnalysisDto {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new ToolkitRetentionError(
      'TOOLKIT_INVALID_OUTPUT',
      'retention.py returned an invalid JSON payload.',
      502,
      0,
    );
  }

  const rec = payload as Record<string, unknown>;

  const rawHookLeak = rec.hookLeak ?? rec.hook_leak;
  let hookLeak: number | null = toFiniteNumberOrNull(rawHookLeak);
  if (hookLeak === null && rawHookLeak && typeof rawHookLeak === 'object' && !Array.isArray(rawHookLeak)) {
    const hl = rawHookLeak as Record<string, unknown>;
    hookLeak = toFiniteNumberOrNull(hl.lost ?? hl.drop ?? hl.loss ?? hl.pct ?? hl.value);
  }

  const rawSlide = rec.slide ?? rec.slideRate ?? rec.slide_rate;
  let slide: number | null = toFiniteNumberOrNull(rawSlide);
  if (slide === null && rawSlide && typeof rawSlide === 'object' && !Array.isArray(rawSlide)) {
    const sl = rawSlide as Record<string, unknown>;
    slide = toFiniteNumberOrNull(sl.rate ?? sl.per_minute ?? sl.perMinute ?? sl.lost ?? sl.value);
  }

  const rawCliffs = Array.isArray(rec.cliffs) ? rec.cliffs : [];
  const cliffs: RetentionCliffDto[] = [];
  for (const item of rawCliffs) {
    const parsed = parseCliff(item);
    if (parsed) cliffs.push(parsed);
  }

  const rawPoints = Array.isArray(rec.points)
    ? rec.points
    : Array.isArray(rec.curve)
      ? rec.curve
      : [];
  const points: RetentionToolkitPointDto[] = [];
  for (const item of rawPoints) {
    const parsed = parsePoint(item);
    if (parsed) points.push(parsed);
  }

  // Ensure the payload actually resembled a retention.py report
  const hasRetentionShape =
    'hookLeak' in rec ||
    'hook_leak' in rec ||
    'cliffs' in rec ||
    'slide' in rec ||
    'slideRate' in rec ||
    'slide_rate' in rec ||
    points.length > 0;

  if (!hasRetentionShape) {
    throw new ToolkitRetentionError(
      'TOOLKIT_INVALID_OUTPUT',
      'retention.py JSON output is missing expected retention fields.',
      502,
      0,
    );
  }

  return {
    hookLeak,
    cliffs,
    slide,
    points,
  };
}

/**
 * Executes the vendored `yt-retention` tool (`skills/yt-retention/retention.py`) through
 * `runToolkitTool` using a fixed `.csv` temp extension. Never exposes `--transcript` and
 * never invokes a shell directly.
 */
export async function analyzeRetentionCsv(
  input: AnalyzeRetentionCsvInput,
  deps: AnalyzeRetentionCsvDeps = {},
): Promise<RetentionToolkitAnalysisDto> {
  parseRetentionCsvInput(input.csv);

  let duration: number | undefined;
  if (input.duration !== undefined && input.duration !== null) {
    if (
      typeof input.duration !== 'number' ||
      !Number.isInteger(input.duration) ||
      input.duration < 1 ||
      input.duration > 86400
    ) {
      throw new ToolkitRetentionError(
        'INVALID_DURATION',
        'Video duration must be an integer between 1 and 86400 seconds.',
        400,
      );
    }
    duration = input.duration;
  }

  const root = deps.root ?? getToolkitRoot();
  const isAvailable = deps.isAvailable ?? toolkitAvailable;
  const runner = deps.runner ?? runToolkitTool;

  if (!isAvailable(root)) {
    throw new ToolkitRetentionError(
      'TOOLKIT_NOT_INSTALLED',
      'The vendored youtube-agent-skill toolkit is not installed on this server.',
      503,
    );
  }

  if (!deps.runner) {
    try {
      resolveToolkitScript(YT_RETENTION_SCRIPT_PATH, root);
    } catch {
      throw new ToolkitRetentionError(
        'TOOLKIT_NOT_INSTALLED',
        'The yt-retention retention.py script is not available in the toolkit directory.',
        503,
      );
    }
  }

  const validation = validateToolkitRunRequest({
    toolId: YT_RETENTION_TOOL_ID,
    text: input.csv,
    filename: 'retention.csv',
    flags: {
      ...(duration !== undefined ? { duration } : {}),
      json: true,
    },
  });

  if (!validation.ok) {
    throw new ToolkitRetentionError('INVALID_RETENTION_CSV', validation.message, 400);
  }

  const result = await runner(validation.value, { root });

  if (result.timedOut) {
    throw new ToolkitRetentionError(
      'TOOLKIT_TIMEOUT',
      'The yt-retention retention.py script timed out.',
      504,
      result.exitCode,
    );
  }

  if (result.exitCode !== 0) {
    throw new ToolkitRetentionError(
      'TOOLKIT_EXECUTION_ERROR',
      'The yt-retention retention.py script exited with a non-zero status.',
      502,
      result.exitCode,
    );
  }

  let payload: unknown = result.json;
  if (payload === null || payload === undefined) {
    const trimmed = result.stdout.trim();
    if (!trimmed) {
      throw new ToolkitRetentionError(
        'TOOLKIT_INVALID_OUTPUT',
        'retention.py produced empty output.',
        502,
        result.exitCode,
      );
    }
    try {
      payload = JSON.parse(trimmed);
    } catch {
      throw new ToolkitRetentionError(
        'TOOLKIT_INVALID_OUTPUT',
        'retention.py did not return valid JSON output.',
        502,
        result.exitCode,
      );
    }
  }

  return parseRetentionJson(payload);
}
