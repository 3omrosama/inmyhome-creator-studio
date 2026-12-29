import path from 'node:path';

export type ToolkitFlagType = 'boolean' | 'integer' | 'number' | 'string';

export interface ToolkitFlagDefinition {
  key: string;
  cliFlag: string;
  label: string;
  type: ToolkitFlagType;
  defaultValue?: boolean | number | string;
  min?: number;
  max?: number;
  maxLength?: number;
  allowedValues?: readonly string[];
}

export type ToolkitInputMode = 'file' | 'text' | 'text_or_flags';

export interface ToolkitToolDefinition {
  id: string;
  skillId: string;
  label: string;
  description: string;
  scriptPath: string;
  inputMode: ToolkitInputMode;
  acceptedExtensions: readonly string[];
  defaultExtension: string;
  inputLabel: string;
  inputHint: string;
  supportsJson: boolean;
  flags: readonly ToolkitFlagDefinition[];
  example: string;
}

export const MAX_TOOLKIT_INPUT_BYTES = 2 * 1024 * 1024; // 2 MB

export const TOOLKIT_TOOLS: readonly ToolkitToolDefinition[] = [
  {
    id: 'yt-chapters',
    skillId: 'yt-chapters',
    label: 'Chapters Generator',
    description: 'Generates YouTube chapter timestamps from an SRT, VTT, or Whisper JSON transcript.',
    scriptPath: 'skills/yt-chapters/chapters.py',
    inputMode: 'file',
    acceptedExtensions: ['.srt', '.vtt', '.json'],
    defaultExtension: '.srt',
    inputLabel: 'Transcript file (.srt, .vtt, .json)',
    inputHint: 'Upload a caption or Whisper JSON transcript file.',
    supportsJson: true,
    flags: [
      {
        key: 'target',
        cliFlag: '--target',
        label: 'Target chapters',
        type: 'integer',
        min: 1,
        max: 100,
      },
      {
        key: 'json',
        cliFlag: '--json',
        label: 'JSON output',
        type: 'boolean',
        defaultValue: true,
      },
    ],
    example: 'chapters.py transcript.srt --target 8 --json',
  },
  {
    id: 'yt-edit',
    skillId: 'yt-edit',
    label: 'Dead Air Detector',
    description: 'Finds pauses and dead-air segments in a transcript above the configured floor threshold.',
    scriptPath: 'skills/yt-edit/deadair.py',
    inputMode: 'file',
    acceptedExtensions: ['.srt', '.vtt', '.json'],
    defaultExtension: '.srt',
    inputLabel: 'Transcript file (.srt, .vtt, .json)',
    inputHint: 'Upload a caption or JSON transcript file.',
    supportsJson: true,
    flags: [
      {
        key: 'floor',
        cliFlag: '--floor',
        label: 'Silence floor (seconds)',
        type: 'number',
        defaultValue: 0.35,
        min: 0.05,
        max: 30,
      },
      {
        key: 'json',
        cliFlag: '--json',
        label: 'JSON output',
        type: 'boolean',
        defaultValue: true,
      },
    ],
    example: 'deadair.py transcript.srt --floor 0.35 --json',
  },
  {
    id: 'yt-package',
    skillId: 'yt-package',
    label: 'Title & Thumbnail Checker',
    description: 'Checks a single title + thumbnail pairing or a newline-separated list of candidate titles.',
    scriptPath: 'skills/yt-package/title.py',
    inputMode: 'text_or_flags',
    acceptedExtensions: ['.txt'],
    defaultExtension: '.txt',
    inputLabel: 'Candidate titles (one per line, optional when --title is provided)',
    inputHint: 'Paste multiple titles one per line, or leave empty and pass Title + Thumbnail text flags.',
    supportsJson: true,
    flags: [
      {
        key: 'title',
        cliFlag: '--title',
        label: 'Title',
        type: 'string',
        maxLength: 300,
      },
      {
        key: 'thumb',
        cliFlag: '--thumb',
        label: 'Thumbnail text',
        type: 'string',
        maxLength: 200,
      },
      {
        key: 'json',
        cliFlag: '--json',
        label: 'JSON output',
        type: 'boolean',
        defaultValue: true,
      },
    ],
    example: 'title.py --title "How I Edit Faster" --thumb "3X SPEED" --json',
  },
  {
    id: 'yt-retention',
    skillId: 'yt-retention',
    label: 'Retention Curve Analyzer',
    description: 'Analyzes a YouTube Studio audience retention CSV export and surfaces drop-off points.',
    scriptPath: 'skills/yt-retention/retention.py',
    inputMode: 'file',
    acceptedExtensions: ['.csv'],
    defaultExtension: '.csv',
    inputLabel: 'Retention CSV file (.csv)',
    inputHint: 'Upload a YouTube Studio retention CSV export.',
    supportsJson: true,
    flags: [
      {
        key: 'duration',
        cliFlag: '--duration',
        label: 'Video duration (seconds)',
        type: 'integer',
        min: 1,
        max: 86400,
      },
      {
        key: 'json',
        cliFlag: '--json',
        label: 'JSON output',
        type: 'boolean',
        defaultValue: true,
      },
    ],
    example: 'retention.py retention.csv --duration 600 --json',
  },
  {
    id: 'yt-script',
    skillId: 'yt-script',
    label: 'Hook Scorer',
    description: 'Scores opening hooks for strength and retention potential from a list or a single line.',
    scriptPath: 'skills/yt-script/hookscore.py',
    inputMode: 'text_or_flags',
    acceptedExtensions: ['.txt'],
    defaultExtension: '.txt',
    inputLabel: 'Hooks list (one per line, optional when --hook is provided)',
    inputHint: 'Paste one or more hooks per line, or use the single Hook field.',
    supportsJson: false,
    flags: [
      {
        key: 'hook',
        cliFlag: '--hook',
        label: 'Single hook',
        type: 'string',
        maxLength: 1000,
      },
    ],
    example: 'hookscore.py --hook "Most creators waste 4 hours before hitting record."',
  },
  {
    id: 'yt-viral',
    skillId: 'yt-viral',
    label: 'Viral Outliers (Swipe)',
    description: 'Filters collected channel video JSON data for outlier performance above a multiplier.',
    scriptPath: 'skills/yt-viral/swipe.py',
    inputMode: 'file',
    acceptedExtensions: ['.json'],
    defaultExtension: '.json',
    inputLabel: 'Collected videos JSON (.json)',
    inputHint: 'Upload a collected.json file.',
    supportsJson: true,
    flags: [
      {
        key: 'min',
        cliFlag: '--min',
        label: 'Minimum outlier ratio',
        type: 'number',
        defaultValue: 2.0,
        min: 0.1,
        max: 1000,
      },
      {
        key: 'json',
        cliFlag: '--json',
        label: 'JSON output',
        type: 'boolean',
        defaultValue: true,
      },
    ],
    example: 'swipe.py collected.json --min 1.5 --json',
  },
] as const;

const TOOL_BY_ID = new Map<string, ToolkitToolDefinition>(
  TOOLKIT_TOOLS.map((tool) => [tool.id, tool]),
);

const TOOL_BY_SKILL_ID = new Map<string, ToolkitToolDefinition>(
  TOOLKIT_TOOLS.map((tool) => [tool.skillId, tool]),
);

export function getToolDefinition(toolId: string): ToolkitToolDefinition | undefined {
  return TOOL_BY_ID.get(toolId);
}

export function getToolBySkillId(skillId: string): ToolkitToolDefinition | undefined {
  return TOOL_BY_SKILL_ID.get(skillId);
}

export interface ValidatedToolkitRunRequest {
  tool: ToolkitToolDefinition;
  text: string | null;
  extension: string;
  cliArgs: string[];
  usedJsonFlag: boolean;
}

export type ToolkitValidationResult =
  | { ok: true; value: ValidatedToolkitRunRequest }
  | { ok: false; code: string; message: string };

/**
 * Strictly validates a /api/v1/toolkit/run request against the static registry.
 * Rejects unknown tools, unknown flags, out-of-range values, invalid extensions,
 * and oversized payloads with explicit error codes.
 */
export function validateToolkitRunRequest(raw: unknown): ToolkitValidationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Request body must be a JSON object.' };
  }

  const body = raw as Record<string, unknown>;
  const toolId = typeof body.toolId === 'string' ? body.toolId.trim() : '';
  const tool = getToolDefinition(toolId);
  if (!tool) {
    return {
      ok: false,
      code: 'UNKNOWN_TOOL',
      message: `Tool "${toolId || '(empty)'}" is not registered in the toolkit whitelist.`,
    };
  }

  // Validate input text if supplied
  let text: string | null = null;
  if (body.text !== undefined && body.text !== null) {
    if (typeof body.text !== 'string') {
      return { ok: false, code: 'INVALID_INPUT_TEXT', message: 'text must be a string.' };
    }
    if (Buffer.byteLength(body.text, 'utf8') > MAX_TOOLKIT_INPUT_BYTES) {
      return {
        ok: false,
        code: 'INPUT_TOO_LARGE',
        message: 'Input content exceeds the 2 MB limit.',
      };
    }
    if (body.text.trim().length > 0) {
      text = body.text;
    }
  }

  // Pick a safe fixed extension strictly from tool.acceptedExtensions
  let extension = tool.defaultExtension;
  if (body.filename !== undefined && body.filename !== null && body.filename !== '') {
    if (typeof body.filename !== 'string') {
      return { ok: false, code: 'INVALID_FILENAME', message: 'filename must be a string.' };
    }
    const baseName = path.basename(body.filename);
    const ext = path.extname(baseName).toLowerCase();
    if (!tool.acceptedExtensions.includes(ext)) {
      return {
        ok: false,
        code: 'UNSUPPORTED_INPUT_EXTENSION',
        message: `Tool "${tool.id}" only accepts: ${tool.acceptedExtensions.join(', ')}.`,
      };
    }
    extension = ext;
  }

  // Validate flags strictly against registry definition
  const rawFlags = body.flags;
  if (rawFlags !== undefined && rawFlags !== null && (typeof rawFlags !== 'object' || Array.isArray(rawFlags))) {
    return { ok: false, code: 'INVALID_FLAGS', message: 'flags must be a plain object.' };
  }
  const flagMap = (rawFlags ?? {}) as Record<string, unknown>;
  const allowedFlags = new Map<string, ToolkitFlagDefinition>(
    tool.flags.map((f) => [f.key, f]),
  );

  for (const key of Object.keys(flagMap)) {
    if (!allowedFlags.has(key)) {
      return {
        ok: false,
        code: 'UNKNOWN_FLAG',
        message: `Flag "${key}" is not allowed for tool "${tool.id}".`,
      };
    }
  }

  const cliArgs: string[] = [];
  let usedJsonFlag = false;
  const suppliedStringFlags = new Set<string>();

  for (const def of tool.flags) {
    const rawVal = Object.prototype.hasOwnProperty.call(flagMap, def.key)
      ? flagMap[def.key]
      : undefined;

    if (rawVal === undefined || rawVal === null || rawVal === '') {
      continue;
    }

    if (def.type === 'boolean') {
      if (typeof rawVal !== 'boolean') {
        return {
          ok: false,
          code: 'INVALID_FLAG_VALUE',
          message: `Flag "${def.key}" must be a boolean.`,
        };
      }
      if (rawVal) {
        cliArgs.push(def.cliFlag);
        if (def.cliFlag === '--json') usedJsonFlag = true;
      }
      continue;
    }

    if (def.type === 'integer') {
      if (typeof rawVal !== 'number' || !Number.isInteger(rawVal)) {
        return {
          ok: false,
          code: 'INVALID_FLAG_VALUE',
          message: `Flag "${def.key}" must be an integer.`,
        };
      }
      if (def.min !== undefined && rawVal < def.min) {
        return {
          ok: false,
          code: 'FLAG_OUT_OF_RANGE',
          message: `Flag "${def.key}" must be >= ${def.min}.`,
        };
      }
      if (def.max !== undefined && rawVal > def.max) {
        return {
          ok: false,
          code: 'FLAG_OUT_OF_RANGE',
          message: `Flag "${def.key}" must be <= ${def.max}.`,
        };
      }
      cliArgs.push(def.cliFlag, String(rawVal));
      continue;
    }

    if (def.type === 'number') {
      if (typeof rawVal !== 'number' || !Number.isFinite(rawVal)) {
        return {
          ok: false,
          code: 'INVALID_FLAG_VALUE',
          message: `Flag "${def.key}" must be a finite number.`,
        };
      }
      if (def.min !== undefined && rawVal < def.min) {
        return {
          ok: false,
          code: 'FLAG_OUT_OF_RANGE',
          message: `Flag "${def.key}" must be >= ${def.min}.`,
        };
      }
      if (def.max !== undefined && rawVal > def.max) {
        return {
          ok: false,
          code: 'FLAG_OUT_OF_RANGE',
          message: `Flag "${def.key}" must be <= ${def.max}.`,
        };
      }
      cliArgs.push(def.cliFlag, String(rawVal));
      continue;
    }

    // string
    if (typeof rawVal !== 'string') {
      return {
        ok: false,
        code: 'INVALID_FLAG_VALUE',
        message: `Flag "${def.key}" must be a string.`,
      };
    }
    const trimmed = rawVal.trim();
    if (!trimmed) continue;
    if (def.maxLength !== undefined && trimmed.length > def.maxLength) {
      return {
        ok: false,
        code: 'FLAG_TOO_LONG',
        message: `Flag "${def.key}" exceeds max length of ${def.maxLength}.`,
      };
    }
    if (def.allowedValues && !def.allowedValues.includes(trimmed)) {
      return {
        ok: false,
        code: 'INVALID_FLAG_VALUE',
        message: `Flag "${def.key}" must be one of: ${def.allowedValues.join(', ')}.`,
      };
    }
    cliArgs.push(def.cliFlag, trimmed);
    suppliedStringFlags.add(def.key);
  }

  // Enforce required input per tool mode
  if (tool.inputMode === 'file' || tool.inputMode === 'text') {
    if (!text) {
      return {
        ok: false,
        code: 'INPUT_REQUIRED',
        message: `Tool "${tool.id}" requires input content.`,
      };
    }
  } else if (tool.id === 'yt-package') {
    if (!text && !suppliedStringFlags.has('title')) {
      return {
        ok: false,
        code: 'INPUT_REQUIRED',
        message: 'Provide either candidate titles text or the "title" flag.',
      };
    }
  } else if (tool.id === 'yt-script') {
    if (!text && !suppliedStringFlags.has('hook')) {
      return {
        ok: false,
        code: 'INPUT_REQUIRED',
        message: 'Provide either a hooks list text or the "hook" flag.',
      };
    }
  }

  return {
    ok: true,
    value: {
      tool,
      text,
      extension,
      cliArgs,
      usedJsonFlag,
    },
  };
}
