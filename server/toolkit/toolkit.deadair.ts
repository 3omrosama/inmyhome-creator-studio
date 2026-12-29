import type { DeadAirCutDto } from '../types.ts';
import { getToolkitRoot, resolveToolkitScript, toolkitAvailable } from './toolkit.paths.ts';
import { validateToolkitRunRequest } from './toolkit.registry.ts';
import { runToolkitTool } from './toolkit.runner.ts';

export const YT_EDIT_TOOL_ID = 'yt-edit';
export const YT_EDIT_SCRIPT_PATH = 'skills/yt-edit/deadair.py';
export const DEFAULT_DEADAIR_FLOOR = 0.6;
export const MIN_DEADAIR_FLOOR = 0.05;
export const MAX_DEADAIR_FLOOR = 30;

export type DeadAirTranscriptFormat = 'srt' | 'vtt' | 'json';

export interface AnalyzeDeadAirInput {
  transcript: string;
  format?: DeadAirTranscriptFormat;
  floor?: number;
}

export interface AnalyzeDeadAirDeps {
  root?: string;
  runner?: typeof runToolkitTool;
  isAvailable?: (root?: string) => boolean;
}

export interface ParsedDeadAirOutput {
  cuts: DeadAirCutDto[];
  removedSeconds: number;
  percentShorter: number;
  totalSeconds: number;
}

export type ToolkitDeadAirErrorCode =
  | 'TOOLKIT_NOT_INSTALLED'
  | 'INVALID_DEADAIR_INPUT'
  | 'TOOLKIT_TIMEOUT'
  | 'TOOLKIT_EXECUTION_ERROR'
  | 'TOOLKIT_INVALID_OUTPUT';

export class ToolkitDeadAirError extends Error {
  readonly code: ToolkitDeadAirErrorCode;
  readonly httpStatus: number;
  readonly exitCode: number | null;

  constructor(
    code: ToolkitDeadAirErrorCode,
    message: string,
    httpStatus = 502,
    exitCode: number | null = null,
  ) {
    super(message);
    this.name = 'ToolkitDeadAirError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.exitCode = exitCode;
  }
}

export function validateDeadAirFloor(floor: unknown): number {
  if (floor === undefined || floor === null || floor === '') {
    return DEFAULT_DEADAIR_FLOOR;
  }
  const num = typeof floor === 'number' ? floor : Number(floor);
  if (!Number.isFinite(num) || num < MIN_DEADAIR_FLOOR || num > MAX_DEADAIR_FLOOR) {
    throw new ToolkitDeadAirError(
      'INVALID_DEADAIR_INPUT',
      `floor threshold must be a finite number between ${MIN_DEADAIR_FLOOR} and ${MAX_DEADAIR_FLOOR} seconds.`,
      400,
    );
  }
  return num;
}

export function detectTranscriptExtension(
  transcript: string,
  explicitFormat?: DeadAirTranscriptFormat,
): '.srt' | '.vtt' | '.json' {
  if (explicitFormat === 'srt' || explicitFormat === 'vtt' || explicitFormat === 'json') {
    return `.${explicitFormat}`;
  }
  const trimmed = transcript.replace(/^\uFEFF/, '').trimStart();
  if (/^WEBVTT\b/i.test(trimmed)) return '.vtt';
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return '.json';
  return '.srt';
}

function toFiniteNumber(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim() !== '') {
    const n = Number(raw.trim().replace(/%$/, '').replace(/s$/, ''));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function parseTimestampValue(raw: unknown): number | null {
  const num = toFiniteNumber(raw);
  if (num !== null) return Math.max(0, num);
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = /^(?:(\d+):)?(\d{1,2}):(\d{2}(?:[.,]\d+)?)$/.exec(trimmed);
  if (!match) return null;
  const hours = match[1] ? Number(match[1]) : 0;
  const minutes = Number(match[2]);
  const seconds = Number(match[3].replace(',', '.'));
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || !Number.isFinite(seconds)) {
    return null;
  }
  return hours * 3600 + minutes * 60 + seconds;
}

function parseCut(raw: unknown): DeadAirCutDto | null {
  if (Array.isArray(raw) && raw.length >= 2) {
    const start = parseTimestampValue(raw[0]);
    const end = parseTimestampValue(raw[1]);
    if (start === null || end === null || end < start) return null;
    const explicitSec = raw.length >= 3 ? toFiniteNumber(raw[2]) : null;
    const seconds = explicitSec !== null ? Math.max(0, explicitSec) : Number((end - start).toFixed(3));
    return { start, end, seconds };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const start = parseTimestampValue(rec.start ?? rec.start_seconds ?? rec.startSeconds ?? rec.from);
  const end = parseTimestampValue(rec.end ?? rec.end_seconds ?? rec.endSeconds ?? rec.to);
  if (start === null || end === null || end < start) return null;
  const explicitSeconds = toFiniteNumber(rec.seconds ?? rec.duration ?? rec.length ?? rec.sec);
  const seconds =
    explicitSeconds !== null
      ? Math.max(0, Number(explicitSeconds.toFixed(3)))
      : Number((end - start).toFixed(3));
  return {
    start: Number(start.toFixed(3)),
    end: Number(end.toFixed(3)),
    seconds,
  };
}

/**
 * Parses JSON stdout emitted by `skills/yt-edit/deadair.py --json`.
 * Returns `{ cuts, removedSeconds, percentShorter, totalSeconds }`.
 */
export function parseDeadAirJson(payload: unknown): ParsedDeadAirOutput {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new ToolkitDeadAirError(
      'TOOLKIT_INVALID_OUTPUT',
      'deadair.py returned an invalid JSON payload.',
      502,
      0,
    );
  }

  const rec = payload as Record<string, unknown>;
  if (!Array.isArray(rec.cuts)) {
    throw new ToolkitDeadAirError(
      'TOOLKIT_INVALID_OUTPUT',
      'deadair.py JSON output is missing the expected cuts array.',
      502,
      0,
    );
  }

  const cuts: DeadAirCutDto[] = [];
  for (const item of rec.cuts) {
    const parsed = parseCut(item);
    if (parsed) cuts.push(parsed);
  }

  const rawRemoved = toFiniteNumber(
    rec.removedSeconds ?? rec.removed_seconds ?? rec.totalRemoved ?? rec.total_removed ?? rec.removed,
  );
  const computedRemoved = Number(cuts.reduce((sum, c) => sum + c.seconds, 0).toFixed(3));
  const removedSeconds = rawRemoved !== null ? Math.max(0, Number(rawRemoved.toFixed(3))) : computedRemoved;

  const rawTotal = toFiniteNumber(
    rec.totalSeconds ?? rec.total_seconds ?? rec.duration ?? rec.duration_seconds ?? rec.total,
  );
  const totalSeconds = rawTotal !== null ? Math.max(0, Number(rawTotal.toFixed(3))) : 0;

  const rawPercent = toFiniteNumber(
    rec.percentShorter ?? rec.percent_shorter ?? rec.pctShorter ?? rec.pct_shorter ?? rec.percent,
  );
  const percentShorter =
    rawPercent !== null
      ? Math.max(0, Number(rawPercent.toFixed(2)))
      : totalSeconds > 0
        ? Math.max(0, Number(((removedSeconds / totalSeconds) * 100).toFixed(2)))
        : 0;

  return {
    cuts,
    removedSeconds,
    percentShorter,
    totalSeconds,
  };
}

/**
 * Executes the vendored `yt-edit` tool (`skills/yt-edit/deadair.py`) through `runToolkitTool`
 * using a fixed transcript extension (`.srt`, `.vtt`, or `.json`). Pure analysis — never
 * modifies media files, never invokes a shell, and never accepts user-supplied paths.
 */
export async function analyzeDeadAir(
  input: AnalyzeDeadAirInput,
  deps: AnalyzeDeadAirDeps = {},
): Promise<ParsedDeadAirOutput & { floor: number }> {
  if (typeof input.transcript !== 'string' || input.transcript.trim().length === 0) {
    throw new ToolkitDeadAirError(
      'INVALID_DEADAIR_INPUT',
      'Transcript text must be a non-empty string.',
      400,
    );
  }

  const floor = validateDeadAirFloor(input.floor);
  const extension = detectTranscriptExtension(input.transcript, input.format);

  const root = deps.root ?? getToolkitRoot();
  const isAvailable = deps.isAvailable ?? toolkitAvailable;
  const runner = deps.runner ?? runToolkitTool;

  if (!isAvailable(root)) {
    throw new ToolkitDeadAirError(
      'TOOLKIT_NOT_INSTALLED',
      'The vendored youtube-agent-skill toolkit is not installed on this server.',
      503,
    );
  }

  if (!deps.runner) {
    try {
      resolveToolkitScript(YT_EDIT_SCRIPT_PATH, root);
    } catch {
      throw new ToolkitDeadAirError(
        'TOOLKIT_NOT_INSTALLED',
        'The yt-edit deadair.py script is not available in the toolkit directory.',
        503,
      );
    }
  }

  const validation = validateToolkitRunRequest({
    toolId: YT_EDIT_TOOL_ID,
    text: input.transcript,
    filename: `transcript${extension}`,
    flags: {
      floor,
      json: true,
    },
  });

  if (!validation.ok) {
    throw new ToolkitDeadAirError('INVALID_DEADAIR_INPUT', validation.message, 400);
  }

  const result = await runner(validation.value, { root });

  if (result.timedOut) {
    throw new ToolkitDeadAirError(
      'TOOLKIT_TIMEOUT',
      'The yt-edit deadair.py script timed out.',
      504,
      result.exitCode,
    );
  }

  if (result.exitCode !== 0) {
    throw new ToolkitDeadAirError(
      'TOOLKIT_EXECUTION_ERROR',
      'The yt-edit deadair.py script exited with a non-zero status.',
      502,
      result.exitCode,
    );
  }

  let payload: unknown = result.json;
  if (payload === null || payload === undefined) {
    const trimmed = result.stdout.trim();
    if (!trimmed) {
      throw new ToolkitDeadAirError(
        'TOOLKIT_INVALID_OUTPUT',
        'deadair.py produced empty output.',
        502,
        result.exitCode,
      );
    }
    try {
      payload = JSON.parse(trimmed);
    } catch {
      throw new ToolkitDeadAirError(
        'TOOLKIT_INVALID_OUTPUT',
        'deadair.py did not return valid JSON output.',
        502,
        result.exitCode,
      );
    }
  }

  const parsed = parseDeadAirJson(payload);
  return {
    ...parsed,
    floor,
  };
}
