import type {
  SwipeOutlierDto,
  SwipeSkippedChannelDto,
  SwipeVideoInputDto,
} from '../types.ts';
import { getToolkitRoot, resolveToolkitScript, toolkitAvailable } from './toolkit.paths.ts';
import { validateToolkitRunRequest } from './toolkit.registry.ts';
import { runToolkitTool } from './toolkit.runner.ts';

export const YT_VIRAL_TOOL_ID = 'yt-viral';
export const YT_VIRAL_SCRIPT_PATH = 'skills/yt-viral/swipe.py';
export const MAX_SWIPE_VIDEOS = 500;
export const MAX_SWIPE_PAYLOAD_BYTES = 1024 * 1024; // 1 MB
export const DEFAULT_SWIPE_MIN = 1.5;

export interface AnalyzeSwipeVideosInput {
  videos: unknown;
  min?: number;
}

export interface AnalyzeSwipeVideosDeps {
  root?: string;
  runner?: typeof runToolkitTool;
  isAvailable?: (root?: string) => boolean;
}

export interface ParsedSwipeOutput {
  outliers: SwipeOutlierDto[];
  skippedThinChannels: SwipeSkippedChannelDto[];
}

export type ToolkitSwipeErrorCode =
  | 'TOOLKIT_NOT_INSTALLED'
  | 'INVALID_SWIPE_INPUT'
  | 'TOOLKIT_TIMEOUT'
  | 'TOOLKIT_EXECUTION_ERROR'
  | 'TOOLKIT_INVALID_OUTPUT';

export class ToolkitSwipeError extends Error {
  readonly code: ToolkitSwipeErrorCode;
  readonly httpStatus: number;
  readonly exitCode: number | null;

  constructor(
    code: ToolkitSwipeErrorCode,
    message: string,
    httpStatus = 502,
    exitCode: number | null = null,
  ) {
    super(message);
    this.name = 'ToolkitSwipeError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.exitCode = exitCode;
  }
}

function sanitizeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2000) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function toFiniteNumber(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim() !== '') {
    const n = Number(raw.trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Validates the collected video list passed to `skills/yt-viral/swipe.py`.
 * Rejects empty lists, lists over 500 items, oversized JSON payloads (> 1 MB),
 * and entries missing `channel`, `title`, or finite non-negative `views`.
 */
export function validateSwipeVideosInput(videos: unknown): {
  videos: SwipeVideoInputDto[];
  serialized: string;
} {
  if (!Array.isArray(videos)) {
    throw new ToolkitSwipeError(
      'INVALID_SWIPE_INPUT',
      'videos must be a JSON array of collected video objects.',
      400,
    );
  }

  if (videos.length === 0) {
    throw new ToolkitSwipeError(
      'INVALID_SWIPE_INPUT',
      'videos array must contain at least 1 video.',
      400,
    );
  }

  if (videos.length > MAX_SWIPE_VIDEOS) {
    throw new ToolkitSwipeError(
      'INVALID_SWIPE_INPUT',
      `videos array exceeds the maximum of ${MAX_SWIPE_VIDEOS} videos (received ${videos.length}).`,
      400,
    );
  }

  const normalized: SwipeVideoInputDto[] = [];

  for (let i = 0; i < videos.length; i += 1) {
    const item = videos[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new ToolkitSwipeError(
        'INVALID_SWIPE_INPUT',
        `Video entry at index ${i} must be an object with channel, title, and views.`,
        400,
      );
    }

    const rec = item as Record<string, unknown>;
    const channel = typeof rec.channel === 'string' ? rec.channel.trim() : '';
    const title = typeof rec.title === 'string' ? rec.title.trim() : '';
    const views = rec.views;

    if (!channel) {
      throw new ToolkitSwipeError(
        'INVALID_SWIPE_INPUT',
        `Video entry at index ${i} is missing a non-empty channel name.`,
        400,
      );
    }
    if (!title) {
      throw new ToolkitSwipeError(
        'INVALID_SWIPE_INPUT',
        `Video entry at index ${i} is missing a non-empty title.`,
        400,
      );
    }
    if (typeof views !== 'number' || !Number.isFinite(views) || views < 0) {
      throw new ToolkitSwipeError(
        'INVALID_SWIPE_INPUT',
        `Video entry at index ${i} is missing a valid non-negative numeric views value.`,
        400,
      );
    }

    const entry: SwipeVideoInputDto = {
      channel: channel.slice(0, 200),
      title: title.slice(0, 300),
      views,
    };

    const safeUrl = sanitizeHttpUrl(rec.url);
    if (safeUrl) {
      entry.url = safeUrl;
    }

    if (rec.duration !== undefined && rec.duration !== null) {
      if (typeof rec.duration !== 'number' || !Number.isFinite(rec.duration) || rec.duration < 0) {
        throw new ToolkitSwipeError(
          'INVALID_SWIPE_INPUT',
          `Video entry at index ${i} has an invalid duration value.`,
          400,
        );
      }
      entry.duration = rec.duration;
    }

    normalized.push(entry);
  }

  const serialized = JSON.stringify(normalized);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_SWIPE_PAYLOAD_BYTES) {
    throw new ToolkitSwipeError(
      'INVALID_SWIPE_INPUT',
      'Collected videos JSON payload exceeds the 1 MB size limit.',
      400,
    );
  }

  return { videos: normalized, serialized };
}

export function validateSwipeMin(min: unknown): number {
  if (min === undefined || min === null || min === '') {
    return DEFAULT_SWIPE_MIN;
  }
  const num = typeof min === 'number' ? min : Number(min);
  if (!Number.isFinite(num) || num < 0.1 || num > 1000) {
    throw new ToolkitSwipeError(
      'INVALID_SWIPE_INPUT',
      'min threshold must be a finite number between 0.1 and 1000.',
      400,
    );
  }
  return num;
}

function parseOutlier(raw: unknown): SwipeOutlierDto | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const channel = typeof rec.channel === 'string' ? rec.channel.trim() : '';
  const title = typeof rec.title === 'string' ? rec.title.trim() : '';
  const views = toFiniteNumber(rec.views);
  const median = toFiniteNumber(rec.median);
  const multiple = toFiniteNumber(rec.multiple);

  if (!channel || !title || views === null || median === null || multiple === null) {
    return null;
  }

  const formula =
    typeof rec.formula === 'string' && rec.formula.trim().length > 0 ? rec.formula.trim() : null;

  return {
    channel,
    title,
    views,
    median,
    multiple,
    formula,
    url: sanitizeHttpUrl(rec.url),
  };
}

function parseSkippedChannel(raw: unknown): SwipeSkippedChannelDto | null {
  if (Array.isArray(raw) && raw.length >= 2) {
    const channel = typeof raw[0] === 'string' ? raw[0].trim() : '';
    const count = toFiniteNumber(raw[1]);
    if (!channel || count === null) return null;
    return { channel, count: Math.max(0, Math.round(count)) };
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const rec = raw as Record<string, unknown>;
    const channel = typeof rec.channel === 'string' ? rec.channel.trim() : '';
    const count = toFiniteNumber(rec.count);
    if (!channel || count === null) return null;
    return { channel, count: Math.max(0, Math.round(count)) };
  }
  return null;
}

/**
 * Parses JSON stdout emitted by `skills/yt-viral/swipe.py --json`.
 * Returns `{ outliers, skippedThinChannels }`.
 */
export function parseSwipeJson(payload: unknown): ParsedSwipeOutput {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new ToolkitSwipeError(
      'TOOLKIT_INVALID_OUTPUT',
      'swipe.py returned an invalid JSON payload.',
      502,
      0,
    );
  }

  const rec = payload as Record<string, unknown>;
  const hasOutliers = Array.isArray(rec.outliers);
  const rawSkipped = Array.isArray(rec.skipped_thin_channels)
    ? rec.skipped_thin_channels
    : Array.isArray(rec.skippedThinChannels)
      ? rec.skippedThinChannels
      : null;

  if (!hasOutliers || rawSkipped === null) {
    throw new ToolkitSwipeError(
      'TOOLKIT_INVALID_OUTPUT',
      'swipe.py JSON output is missing expected outliers or skipped_thin_channels arrays.',
      502,
      0,
    );
  }

  const outliers: SwipeOutlierDto[] = [];
  for (const item of rec.outliers as unknown[]) {
    const parsed = parseOutlier(item);
    if (parsed) outliers.push(parsed);
  }

  const skippedThinChannels: SwipeSkippedChannelDto[] = [];
  for (const item of rawSkipped) {
    const parsed = parseSkippedChannel(item);
    if (parsed) skippedThinChannels.push(parsed);
  }

  return { outliers, skippedThinChannels };
}

/**
 * Executes the vendored `yt-viral` tool (`skills/yt-viral/swipe.py`) through `runToolkitTool`
 * using a fixed `.json` ephemeral temp file. Never invokes a shell or accepts user paths.
 */
export async function analyzeSwipeVideos(
  input: AnalyzeSwipeVideosInput,
  deps: AnalyzeSwipeVideosDeps = {},
): Promise<ParsedSwipeOutput & { minMultiple: number; videoCount: number }> {
  const { videos, serialized } = validateSwipeVideosInput(input.videos);
  const minMultiple = validateSwipeMin(input.min);

  const root = deps.root ?? getToolkitRoot();
  const isAvailable = deps.isAvailable ?? toolkitAvailable;
  const runner = deps.runner ?? runToolkitTool;

  if (!isAvailable(root)) {
    throw new ToolkitSwipeError(
      'TOOLKIT_NOT_INSTALLED',
      'The vendored youtube-agent-skill toolkit is not installed on this server.',
      503,
    );
  }

  if (!deps.runner) {
    try {
      resolveToolkitScript(YT_VIRAL_SCRIPT_PATH, root);
    } catch {
      throw new ToolkitSwipeError(
        'TOOLKIT_NOT_INSTALLED',
        'The yt-viral swipe.py script is not available in the toolkit directory.',
        503,
      );
    }
  }

  const validation = validateToolkitRunRequest({
    toolId: YT_VIRAL_TOOL_ID,
    text: serialized,
    filename: 'collected.json',
    flags: {
      min: minMultiple,
      json: true,
    },
  });

  if (!validation.ok) {
    throw new ToolkitSwipeError('INVALID_SWIPE_INPUT', validation.message, 400);
  }

  const result = await runner(validation.value, { root });

  if (result.timedOut) {
    throw new ToolkitSwipeError(
      'TOOLKIT_TIMEOUT',
      'The yt-viral swipe.py script timed out.',
      504,
      result.exitCode,
    );
  }

  if (result.exitCode !== 0) {
    throw new ToolkitSwipeError(
      'TOOLKIT_EXECUTION_ERROR',
      'The yt-viral swipe.py script exited with a non-zero status.',
      502,
      result.exitCode,
    );
  }

  let payload: unknown = result.json;
  if (payload === null || payload === undefined) {
    const trimmed = result.stdout.trim();
    if (!trimmed) {
      throw new ToolkitSwipeError(
        'TOOLKIT_INVALID_OUTPUT',
        'swipe.py produced empty output.',
        502,
        result.exitCode,
      );
    }
    try {
      payload = JSON.parse(trimmed);
    } catch {
      throw new ToolkitSwipeError(
        'TOOLKIT_INVALID_OUTPUT',
        'swipe.py did not return valid JSON output.',
        502,
        result.exitCode,
      );
    }
  }

  const parsed = parseSwipeJson(payload);
  return {
    ...parsed,
    minMultiple,
    videoCount: videos.length,
  };
}
