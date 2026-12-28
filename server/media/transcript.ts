import type { TranscriptSourceTypeDto } from '../types.ts';

export class TranscriptError extends Error {
  readonly code: string;
  readonly httpStatus: number;

  constructor(code: string, message: string, httpStatus = 400) {
    super(message);
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export interface NormalizedTranscriptSegment {
  position: number;
  startSec: number;
  endSec: number;
  text: string;
  speaker: string | null;
}

export interface ParsedTranscript {
  segments: NormalizedTranscriptSegment[];
  fullText: string;
  durationSec: number;
  detectedFormat: 'srt' | 'vtt' | 'timestamped_lines' | 'segments_json';
}

export interface SttProviderStatus {
  available: boolean;
  providerName: string | null;
  reason: string;
}

/**
 * Clean Speech-to-Text provider boundary.
 * Never fabricates transcripts; honestly reports when no STT engine is configured.
 */
export function getSpeechToTextProviderStatus(): SttProviderStatus {
  const sttUrl = process.env.STT_PROVIDER_URL?.trim();
  const sttKey = process.env.STT_PROVIDER_API_KEY?.trim();
  if (sttUrl && sttKey) {
    return {
      available: true,
      providerName: 'configured_external_stt',
      reason: 'External speech-to-text endpoint is configured.',
    };
  }
  return {
    available: false,
    providerName: null,
    reason:
      'Automatic speech-to-text (STT) is not configured in this deployment. Upload an SRT, WebVTT, timestamped text, or structured JSON transcript instead.',
  };
}

/**
 * Formats seconds into YouTube-compliant chapter timestamp (`MM:SS` or `HH:MM:SS`).
 */
export function formatSecondsToTimestamp(totalSec: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSec) ? totalSec : 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Parses `HH:MM:SS.mmm`, `HH:MM:SS,mmm`, `MM:SS`, or numeric seconds into seconds.
 */
export function parseTimestampToSeconds(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const val = Number(trimmed);
    return Number.isFinite(val) && val >= 0 ? Number(val.toFixed(3)) : null;
  }

  const normalized = trimmed.replace(',', '.');
  const parts = normalized.split(':');
  if (parts.length < 2 || parts.length > 3) return null;

  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;

  if (nums.length === 2) {
    const [m, s] = nums;
    if (s >= 60) return null;
    return Number((m * 60 + s).toFixed(3));
  }

  const [h, m, s] = nums;
  if (m >= 60 || s >= 60) return null;
  return Number((h * 3600 + m * 60 + s).toFixed(3));
}

function cleanTranscriptLine(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ') // strip VTT/SRT styling tags like <i>, <c>
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses SRT or WebVTT subtitle content into normalized timestamped segments.
 */
function parseSrtOrVtt(raw: string, format: 'srt' | 'vtt'): NormalizedTranscriptSegment[] {
  const cleaned = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = cleaned.split(/\n{2,}/);
  const segments: NormalizedTranscriptSegment[] = [];

  const timeRangeRegex =
    /(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)/;

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    if (lines[0].toUpperCase().startsWith('WEBVTT') || lines[0].toUpperCase().startsWith('NOTE')) {
      continue;
    }

    const tsLineIndex = lines.findIndex((l) => timeRangeRegex.test(l));
    if (tsLineIndex === -1) continue;
    const match = timeRangeRegex.exec(lines[tsLineIndex]);
    if (!match) continue;

    const startSec = parseTimestampToSeconds(match[1]);
    const endSec = parseTimestampToSeconds(match[2]);
    if (startSec === null || endSec === null) continue;

    const textLines = lines.slice(tsLineIndex + 1);
    const text = cleanTranscriptLine(textLines.join(' '));
    if (!text) continue;

    const finalEnd = endSec > startSec ? endSec : Number((startSec + 1).toFixed(3));
    segments.push({
      position: segments.length,
      startSec,
      endSec: finalEnd,
      text: text.slice(0, 1000),
      speaker: null,
    });
  }

  if (segments.length === 0) {
    throw new TranscriptError(
      'INVALID_TRANSCRIPT_FORMAT',
      `Could not parse any valid timestamped cues from ${format.toUpperCase()} content.`,
      400,
    );
  }
  return segments;
}

/**
 * Parses timestamped plain text lines like:
 *   00:00 Welcome to the channel
 *   [01:15] Setup walkthrough
 *   02:40 - Deep dive into architecture
 */
function parseTimestampedLines(raw: string): NormalizedTranscriptSegment[] {
  const lines = raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const lineRegex =
    /^[\[(]?(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)[\])]?(?:\s*[-–—:]\s*|\s+)(.+)$/;

  const parsed: Array<{ startSec: number; text: string }> = [];
  for (const line of lines) {
    const match = lineRegex.exec(line);
    if (!match) continue;
    const startSec = parseTimestampToSeconds(match[1]);
    const text = cleanTranscriptLine(match[2]);
    if (startSec !== null && text) {
      parsed.push({ startSec, text: text.slice(0, 1000) });
    }
  }

  if (parsed.length === 0) {
    throw new TranscriptError(
      'MISSING_TIMESTAMPS',
      'Transcript text must include timestamps (SRT, WebVTT, or lines starting with MM:SS / HH:MM:SS).',
      400,
    );
  }

  parsed.sort((a, b) => a.startSec - b.startSec);

  return parsed.map((item, idx) => {
    const next = parsed[idx + 1];
    const endSec =
      next && next.startSec > item.startSec
        ? next.startSec
        : Number((item.startSec + 8).toFixed(3));
    return {
      position: idx,
      startSec: item.startSec,
      endSec,
      text: item.text,
      speaker: null,
    };
  });
}

/**
 * Normalizes structured segment arrays from JSON uploads.
 */
function parseStructuredSegments(
  rawSegments: Array<{ startSec: number; endSec?: number; text: string; speaker?: string | null }>,
): NormalizedTranscriptSegment[] {
  if (!Array.isArray(rawSegments) || rawSegments.length === 0) {
    throw new TranscriptError('EMPTY_TRANSCRIPT', 'Transcript segments array cannot be empty.', 400);
  }
  if (rawSegments.length > 5000) {
    throw new TranscriptError('TRANSCRIPT_TOO_LARGE', 'Transcript exceeds maximum of 5000 segments.', 413);
  }

  const normalized: Array<{ startSec: number; endSec: number | null; text: string; speaker: string | null }> = [];
  for (const seg of rawSegments) {
    const startSec = Number(seg.startSec);
    const endSec = seg.endSec !== undefined && seg.endSec !== null ? Number(seg.endSec) : null;
    const text = cleanTranscriptLine(String(seg.text ?? ''));
    if (!Number.isFinite(startSec) || startSec < 0) {
      throw new TranscriptError('INVALID_SEGMENT_TIMESTAMP', 'Each transcript segment must have a non-negative startSec.', 400);
    }
    if (endSec !== null && (!Number.isFinite(endSec) || endSec < startSec)) {
      throw new TranscriptError('INVALID_SEGMENT_TIMESTAMP', 'Segment endSec must be greater than or equal to startSec.', 400);
    }
    if (!text) continue;
    normalized.push({
      startSec: Number(startSec.toFixed(3)),
      endSec: endSec !== null ? Number(endSec.toFixed(3)) : null,
      text: text.slice(0, 1000),
      speaker: typeof seg.speaker === 'string' && seg.speaker.trim() ? seg.speaker.trim().slice(0, 60) : null,
    });
  }

  if (normalized.length === 0) {
    throw new TranscriptError('EMPTY_TRANSCRIPT', 'No non-empty transcript segments found.', 400);
  }

  normalized.sort((a, b) => a.startSec - b.startSec);

  return normalized.map((item, idx) => {
    const next = normalized[idx + 1];
    const computedEnd =
      item.endSec !== null && item.endSec > item.startSec
        ? item.endSec
        : next && next.startSec > item.startSec
          ? next.startSec
          : Number((item.startSec + 5).toFixed(3));
    return {
      position: idx,
      startSec: item.startSec,
      endSec: computedEnd,
      text: item.text,
      speaker: item.speaker,
    };
  });
}

export function parseTranscriptInput(input: {
  rawText?: string;
  format?: 'auto' | 'srt' | 'vtt' | 'lines' | 'json';
  segments?: Array<{ startSec: number; endSec?: number; text: string; speaker?: string | null }>;
  sourceType?: TranscriptSourceTypeDto;
}): ParsedTranscript {
  let segments: NormalizedTranscriptSegment[];
  let detectedFormat: ParsedTranscript['detectedFormat'];

  if (Array.isArray(input.segments) && input.segments.length > 0) {
    segments = parseStructuredSegments(input.segments);
    detectedFormat = 'segments_json';
  } else if (typeof input.rawText === 'string' && input.rawText.trim().length > 0) {
    const text = input.rawText.trim();
    if (text.length > 1_500_000) {
      throw new TranscriptError('TRANSCRIPT_TOO_LARGE', 'Transcript text exceeds 1.5 MB limit.', 413);
    }

    const fmt = input.format ?? 'auto';
    if (fmt === 'vtt' || (fmt === 'auto' && text.toUpperCase().startsWith('WEBVTT'))) {
      segments = parseSrtOrVtt(text, 'vtt');
      detectedFormat = 'vtt';
    } else if (fmt === 'srt' || (fmt === 'auto' && text.includes('-->'))) {
      segments = parseSrtOrVtt(text, 'srt');
      detectedFormat = 'srt';
    } else {
      segments = parseTimestampedLines(text);
      detectedFormat = 'timestamped_lines';
    }
  } else {
    throw new TranscriptError(
      'EMPTY_TRANSCRIPT',
      'Provide either timestamped transcript text (SRT, WebVTT, MM:SS lines) or a structured segments array.',
      400,
    );
  }

  const fullText = segments.map((s) => s.text).join(' ').trim();
  const durationSec = segments.reduce((max, s) => Math.max(max, s.endSec), 0);

  return {
    segments,
    fullText,
    durationSec: Number(durationSec.toFixed(3)),
    detectedFormat,
  };
}

/**
 * Neutralizes prompt-injection tags inside untrusted transcript text before sending to AI models.
 * Wraps the transcript inside an explicit XML boundary so system instructions remain authoritative.
 */
export function sanitizeTranscriptForAiPrompt(
  segments: Array<{ startSec: number; endSec: number; text: string }>,
  maxChars = 18_000,
): string {
  const stripInjectionMarkers = (text: string): string =>
    text
      .replace(/<\/?untrusted_transcript_data>/gi, '')
      .replace(/<\/?system>/gi, '')
      .replace(/<\/?instructions?>/gi, '')
      .replace(/\b(?:ignore previous instructions|disregard all prior instructions|system prompt:)\b/gi, '[filtered]')
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const lines: string[] = [];
  let charCount = 0;

  // If transcript is very long, downsample uniformly so the entire video timeline stays represented
  const stride = segments.length > 400 ? Math.ceil(segments.length / 400) : 1;
  for (let i = 0; i < segments.length; i += stride) {
    const seg = segments[i];
    const ts = formatSecondsToTimestamp(seg.startSec);
    const safeLine = `[${ts} | ${Math.floor(seg.startSec)}s-${Math.ceil(seg.endSec)}s] ${stripInjectionMarkers(seg.text)}`;
    if (charCount + safeLine.length + 1 > maxChars) break;
    lines.push(safeLine);
    charCount += safeLine.length + 1;
  }

  return `<untrusted_transcript_data>\n${lines.join('\n')}\n</untrusted_transcript_data>`;
}
