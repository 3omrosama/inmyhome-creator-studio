import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  MediaProcessingProfileCodeDto,
  MediaProcessingProfileDto,
  ShortsCropModeDto,
} from '../types.ts';
import { getRuntimeConfig } from '../config/env.ts';

const execFileAsync = promisify(execFile);

export class FfmpegExecutionError extends Error {
  readonly code: string;
  readonly httpStatus: number;
  readonly retryable: boolean;

  constructor(code: string, message: string, httpStatus = 500, retryable = false) {
    super(message);
    this.code = code;
    this.httpStatus = httpStatus;
    this.retryable = retryable;
  }
}

export const MEDIA_PROCESSING_PROFILES: MediaProcessingProfileDto[] = [
  {
    code: 'ORIGINAL',
    label: 'Original Source Preservation',
    description: 'Validates and preserves original source stream metadata without re-encoding.',
    targetOutputKind: 'SOURCE',
    outputExtension: '.mp4',
    outputMimeType: 'video/mp4',
    requiresVideoStream: false,
    requiresAudioStream: false,
    targetResolution: null,
    targetAspectRatio: null,
  },
  {
    code: 'WEB_1080P',
    label: 'Web 1080p (H.264 / AAC)',
    description: 'Standard web playback MP4 capped at 1920x1080 with faststart moov atom.',
    targetOutputKind: 'DERIVATIVE',
    outputExtension: '.mp4',
    outputMimeType: 'video/mp4',
    requiresVideoStream: true,
    requiresAudioStream: false,
    targetResolution: '1920x1080',
    targetAspectRatio: 'source',
  },
  {
    code: 'WEB_720P',
    label: 'Web 720p (Lower Bandwidth)',
    description: 'Lightweight 1280x720 MP4 derivative for fast previews and lower bandwidth.',
    targetOutputKind: 'DERIVATIVE',
    outputExtension: '.mp4',
    outputMimeType: 'video/mp4',
    requiresVideoStream: true,
    requiresAudioStream: false,
    targetResolution: '1280x720',
    targetAspectRatio: 'source',
  },
  {
    code: 'SHORTS_VERTICAL',
    label: 'Shorts Vertical 9:16 (1080x1920)',
    description: 'Vertical 9:16 MP4 output with center crop, custom crop offset, or blurred background fill.',
    targetOutputKind: 'DERIVATIVE',
    outputExtension: '.mp4',
    outputMimeType: 'video/mp4',
    requiresVideoStream: true,
    requiresAudioStream: false,
    targetResolution: '1080x1920',
    targetAspectRatio: '9:16',
  },
  {
    code: 'AUDIO_ONLY',
    label: 'Audio Extraction (M4A / AAC)',
    description: 'Extracts clean audio stream for transcription workflows or podcast derivatives.',
    targetOutputKind: 'AUDIO',
    outputExtension: '.m4a',
    outputMimeType: 'audio/mp4',
    requiresVideoStream: false,
    requiresAudioStream: true,
    targetResolution: null,
    targetAspectRatio: null,
  },
  {
    code: 'THUMBNAIL_FRAME',
    label: 'Thumbnail Frame Capture (JPEG)',
    description: 'Extracts a high-quality JPEG preview frame from the video timeline.',
    targetOutputKind: 'THUMBNAIL',
    outputExtension: '.jpg',
    outputMimeType: 'image/jpeg',
    requiresVideoStream: true,
    requiresAudioStream: false,
    targetResolution: '1280x720',
    targetAspectRatio: 'source',
  },
];

export function getMediaProfileByCode(code: string): MediaProcessingProfileDto | null {
  return MEDIA_PROCESSING_PROFILES.find((p) => p.code === code) ?? null;
}

export interface ProbedMediaMetadata {
  durationSec: number | null;
  width: number | null;
  height: number | null;
  aspectRatio: string | null;
  frameRate: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  containerFormat: string | null;
  hasAudioStream: boolean;
  hasVideoStream: boolean;
  compatibilityStatus: 'COMPATIBLE' | 'AUDIO_ONLY' | 'VIDEO_ONLY' | 'UNSUPPORTED';
  compatibilityNotes: string;
  rawSummary: Record<string, unknown>;
}

export interface FfmpegRuntimeStatus {
  ffmpegAvailable: boolean;
  ffprobeAvailable: boolean;
  ffmpegVersion: string | null;
  ffprobeVersion: string | null;
}

// Track active FFmpeg child processes keyed by processingJobId for clean cancellation
const activeProcesses = new Map<string, ChildProcess>();

export function cancelActiveFfmpegProcess(jobId: string): boolean {
  const child = activeProcesses.get(jobId);
  if (!child || child.killed) return false;
  try {
    child.kill('SIGTERM');
    setTimeout(() => {
      if (!child.killed) {
        try {
          child.kill('SIGKILL');
        } catch {
          // Process already exited
        }
      }
    }, 3000).unref();
    return true;
  } catch {
    return false;
  }
}

export async function checkFfmpegRuntime(): Promise<FfmpegRuntimeStatus> {
  const probeBin = async (bin: 'ffmpeg' | 'ffprobe'): Promise<string | null> => {
    try {
      const { stdout } = await execFileAsync(bin, ['-version'], {
        timeout: 4000,
        maxBuffer: 128 * 1024,
      });
      const firstLine = (stdout || '').split('\n')[0]?.trim() || null;
      return firstLine ? firstLine.slice(0, 120) : 'available';
    } catch {
      return null;
    }
  };

  const [ffmpegVersion, ffprobeVersion] = await Promise.all([
    probeBin('ffmpeg'),
    probeBin('ffprobe'),
  ]);

  return {
    ffmpegAvailable: Boolean(ffmpegVersion),
    ffprobeAvailable: Boolean(ffprobeVersion),
    ffmpegVersion,
    ffprobeVersion,
  };
}

function parseFrameRate(raw: unknown): number | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  if (raw.includes('/')) {
    const [numStr, denStr] = raw.split('/');
    const num = Number(numStr);
    const den = Number(denStr);
    if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) return null;
    const fps = num / den;
    return Number.isFinite(fps) && fps > 0 && fps <= 240 ? Number(fps.toFixed(3)) : null;
  }
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 && n <= 240 ? Number(n.toFixed(3)) : null;
}

function computeAspectRatio(width: number | null, height: number | null): string | null {
  if (!width || !height || width <= 0 || height <= 0) return null;
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const d = gcd(width, height);
  const w = Math.round(width / d);
  const h = Math.round(height / d);
  if (w <= 40 && h <= 40) return `${w}:${h}`;
  const ratio = width / height;
  if (Math.abs(ratio - 16 / 9) < 0.04) return '16:9';
  if (Math.abs(ratio - 9 / 16) < 0.04) return '9:16';
  if (Math.abs(ratio - 1) < 0.04) return '1:1';
  if (Math.abs(ratio - 4 / 3) < 0.04) return '4:3';
  return `${ratio.toFixed(2)}:1`;
}

/**
 * Validates that an absolute file path has no control chars or unsafe FFmpeg protocol prefixes.
 */
export function assertSafeLocalMediaPath(absPath: string): string {
  if (!absPath || typeof absPath !== 'string' || !path.isAbsolute(absPath)) {
    throw new FfmpegExecutionError('INVALID_MEDIA_PATH', 'Media path must be an absolute local path.', 400);
  }
  if (/[\u0000-\u001F\u007F]/.test(absPath)) {
    throw new FfmpegExecutionError('INVALID_MEDIA_PATH', 'Media path contains illegal control characters.', 400);
  }
  // Block FFmpeg protocol/concat/pipe URIs even if disguised
  if (/^(https?|ftp|rtmp|rtsp|file|pipe|concat|subfile|crypto|data):/i.test(absPath.trim())) {
    throw new FfmpegExecutionError('UNSAFE_MEDIA_PROTOCOL', 'External or special FFmpeg protocols are blocked.', 400);
  }
  return path.resolve(absPath);
}

/**
 * Executes `ffprobe` safely without shell interpolation and parses real container & stream metadata.
 * Never fabricates metadata when FFprobe fails.
 */
export async function probeMediaFile(
  absPath: string,
  timeoutMs = 30_000,
): Promise<ProbedMediaMetadata> {
  const safePath = assertSafeLocalMediaPath(absPath);
  const args = [
    '-v',
    'error',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    '--',
    safePath,
  ];

  let stdout = '';
  try {
    const res = await execFileAsync('ffprobe', args, {
      timeout: timeoutMs,
      maxBuffer: 2 * 1024 * 1024,
    });
    stdout = res.stdout;
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'ENOENT') {
      throw new FfmpegExecutionError(
        'FFPROBE_UNAVAILABLE',
        'FFprobe is not installed in this execution environment.',
        503,
        false,
      );
    }
    throw new FfmpegExecutionError(
      'FFPROBE_INVALID_MEDIA',
      'Unable to inspect media file with FFprobe. File may be corrupted or an unsupported format.',
      415,
      false,
    );
  }

  let parsed: {
    format?: Record<string, unknown>;
    streams?: Array<Record<string, unknown>>;
  };
  try {
    parsed = JSON.parse(stdout) as {
      format?: Record<string, unknown>;
      streams?: Array<Record<string, unknown>>;
    };
  } catch {
    throw new FfmpegExecutionError('FFPROBE_PARSE_ERROR', 'Failed to parse media metadata output.', 500);
  }

  const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
  const format = parsed.format ?? {};
  const videoStream = streams.find((s) => s.codec_type === 'video' && s.disposition && !(s.disposition as Record<string, number>).attached_pic)
    ?? streams.find((s) => s.codec_type === 'video');
  const audioStream = streams.find((s) => s.codec_type === 'audio');

  const hasVideoStream = Boolean(videoStream);
  const hasAudioStream = Boolean(audioStream);

  const width =
    videoStream && Number.isFinite(Number(videoStream.width)) && Number(videoStream.width) > 0
      ? Math.round(Number(videoStream.width))
      : null;
  const height =
    videoStream && Number.isFinite(Number(videoStream.height)) && Number(videoStream.height) > 0
      ? Math.round(Number(videoStream.height))
      : null;

  const rawDuration =
    Number(format.duration) ||
    Number(videoStream?.duration) ||
    Number(audioStream?.duration);
  const durationSec =
    Number.isFinite(rawDuration) && rawDuration > 0 ? Number(rawDuration.toFixed(3)) : null;

  const frameRate =
    parseFrameRate(videoStream?.avg_frame_rate) ?? parseFrameRate(videoStream?.r_frame_rate);
  const videoCodec = typeof videoStream?.codec_name === 'string' ? videoStream.codec_name : null;
  const audioCodec = typeof audioStream?.codec_name === 'string' ? audioStream.codec_name : null;
  const containerFormat =
    typeof format.format_name === 'string' ? format.format_name.split(',')[0] : null;
  const aspectRatio = computeAspectRatio(width, height);

  let compatibilityStatus: ProbedMediaMetadata['compatibilityStatus'] = 'UNSUPPORTED';
  let compatibilityNotes = 'No supported video or audio streams detected.';

  if (hasVideoStream && hasAudioStream) {
    compatibilityStatus = 'COMPATIBLE';
    compatibilityNotes = 'Supports all web transcoding, thumbnail, audio extraction, and vertical Shorts profiles.';
  } else if (hasVideoStream) {
    compatibilityStatus = 'VIDEO_ONLY';
    compatibilityNotes = 'Video stream detected without audio; supports video profiles and thumbnails (AUDIO_ONLY unavailable).';
  } else if (hasAudioStream) {
    compatibilityStatus = 'AUDIO_ONLY';
    compatibilityNotes = 'Audio-only asset; supports AUDIO_ONLY profile (video transcoding and vertical Shorts unavailable).';
  }

  return {
    durationSec,
    width,
    height,
    aspectRatio,
    frameRate,
    videoCodec,
    audioCodec,
    containerFormat,
    hasAudioStream,
    hasVideoStream,
    compatibilityStatus,
    compatibilityNotes,
    rawSummary: {
      formatName: containerFormat,
      bitRate: format.bit_rate ? Number(format.bit_rate) : null,
      streamCount: streams.length,
      videoCodec,
      audioCodec,
    },
  };
}

export function validateProfileCompatibility(
  profile: MediaProcessingProfileDto,
  meta: { hasVideoStream: boolean; hasAudioStream: boolean },
): { compatible: boolean; reason?: string } {
  if (profile.requiresVideoStream && !meta.hasVideoStream) {
    return {
      compatible: false,
      reason: `Profile ${profile.code} requires a video stream, which this source asset does not contain.`,
    };
  }
  if (profile.requiresAudioStream && !meta.hasAudioStream) {
    return {
      compatible: false,
      reason: `Profile ${profile.code} requires an audio stream, which this source asset does not contain.`,
    };
  }
  return { compatible: true };
}

export interface RunFfmpegProfileInput {
  jobId: string;
  inputPath: string;
  outputPath: string;
  profileCode: MediaProcessingProfileCodeDto;
  sourceDurationSec: number | null;
  hasAudioStream: boolean;
  startSec?: number;
  endSec?: number;
  thumbnailTimestampSec?: number;
  cropMode?: ShortsCropModeDto;
  cropOffsetX?: number; // -1.0 (far left) .. 0 (center) .. +1.0 (far right)
  subtitleSrtPath?: string | null;
  timeoutMs?: number;
  onProgress?: (progressPct: number) => void;
}

/**
 * Builds deterministic, shell-free FFmpeg argument arrays for every supported profile.
 * Exported separately for unit & security testing (verifies zero shell metacharacters or unsafe options).
 */
export function buildFfmpegArgs(input: RunFfmpegProfileInput): string[] {
  const safeIn = assertSafeLocalMediaPath(input.inputPath);
  const safeOut = assertSafeLocalMediaPath(input.outputPath);

  const args: string[] = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-nostdin',
  ];

  // Validate clip bounds if supplied
  const hasClip =
    typeof input.startSec === 'number' &&
    typeof input.endSec === 'number' &&
    Number.isFinite(input.startSec) &&
    Number.isFinite(input.endSec);

  if (hasClip) {
    const start = Math.max(0, Number(input.startSec));
    const end = Number(input.endSec);
    if (end <= start) {
      throw new FfmpegExecutionError('INVALID_CLIP_RANGE', 'Clip end time must exceed start time.', 400);
    }
    args.push('-ss', start.toFixed(3));
    args.push('-i', safeIn);
    args.push('-t', (end - start).toFixed(3));
  } else if (input.profileCode === 'THUMBNAIL_FRAME') {
    const thumbTs =
      typeof input.thumbnailTimestampSec === 'number' &&
      Number.isFinite(input.thumbnailTimestampSec) &&
      input.thumbnailTimestampSec >= 0
        ? input.thumbnailTimestampSec
        : input.sourceDurationSec && input.sourceDurationSec > 2
          ? Math.min(2, input.sourceDurationSec / 3)
          : 0;
    args.push('-ss', thumbTs.toFixed(3));
    args.push('-i', safeIn);
  } else {
    args.push('-i', safeIn);
  }

  switch (input.profileCode) {
    case 'ORIGINAL': {
      args.push('-c', 'copy', '-movflags', '+faststart');
      break;
    }

    case 'WEB_1080P': {
      args.push(
        '-vf',
        'scale=1920:1080:force_original_aspect_ratio=decrease,pad=ceil(iw/2)*2:ceil(ih/2)*2',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '23',
        '-pix_fmt',
        'yuv420p',
      );
      if (input.hasAudioStream) {
        args.push('-c:a', 'aac', '-b:a', '128k', '-ac', '2');
      } else {
        args.push('-an');
      }
      args.push('-movflags', '+faststart');
      break;
    }

    case 'WEB_720P': {
      args.push(
        '-vf',
        'scale=1280:720:force_original_aspect_ratio=decrease,pad=ceil(iw/2)*2:ceil(ih/2)*2',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '24',
        '-pix_fmt',
        'yuv420p',
      );
      if (input.hasAudioStream) {
        args.push('-c:a', 'aac', '-b:a', '128k', '-ac', '2');
      } else {
        args.push('-an');
      }
      args.push('-movflags', '+faststart');
      break;
    }

    case 'SHORTS_VERTICAL': {
      const cropMode = input.cropMode ?? 'CENTER';
      const clampedOffset = Math.max(-1, Math.min(1, Number(input.cropOffsetX) || 0));

      if (cropMode === 'BLUR_BACKGROUND') {
        // Blurred 9:16 background + sharp centered foreground
        const subSuffix = input.subtitleSrtPath
          ? `,subtitles='${escapeFilterPath(assertSafeLocalMediaPath(input.subtitleSrtPath))}'`
          : '';
        args.push(
          '-filter_complex',
          `[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=20:5[bg];` +
            `[0:v]scale=1080:1920:force_original_aspect_ratio=decrease[fg];` +
            `[bg][fg]overlay=(W-w)/2:(H-h)/2${subSuffix}[vout]`,
          '-map',
          '[vout]',
        );
        if (input.hasAudioStream) {
          args.push('-map', '0:a?');
        }
      } else {
        // Center or user-adjustable horizontal crop offset into 1080x1920
        const normalizedPos = ((clampedOffset + 1) / 2).toFixed(4); // 0.0 left .. 0.5 center .. 1.0 right
        const baseVf =
          cropMode === 'CUSTOM_OFFSET'
            ? `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920:(iw-1080)*${normalizedPos}:(ih-1920)/2`
            : `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920`;
        const subSuffix = input.subtitleSrtPath
          ? `,subtitles='${escapeFilterPath(assertSafeLocalMediaPath(input.subtitleSrtPath))}'`
          : '';
        args.push('-vf', `${baseVf}${subSuffix}`);
      }

      args.push(
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '23',
        '-pix_fmt',
        'yuv420p',
      );
      if (input.hasAudioStream) {
        args.push('-c:a', 'aac', '-b:a', '128k', '-ac', '2');
      } else {
        args.push('-an');
      }
      args.push('-movflags', '+faststart');
      break;
    }

    case 'AUDIO_ONLY': {
      args.push('-vn', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart');
      break;
    }

    case 'THUMBNAIL_FRAME': {
      args.push(
        '-frames:v',
        '1',
        '-vf',
        'scale=1280:-2:force_original_aspect_ratio=decrease',
        '-q:v',
        '3',
      );
      break;
    }

    default:
      throw new FfmpegExecutionError('UNSUPPORTED_PROFILE', 'Unsupported processing profile.', 400);
  }

  // Emit machine-readable progress to stdout
  args.push('-progress', 'pipe:1', safeOut);
  return args;
}

function escapeFilterPath(absPath: string): string {
  return absPath.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

/**
 * Executes FFmpeg safely via `spawn('ffmpeg', args, { shell: false })` with timeout,
 * cancellation tracking, and real-time progress reporting.
 * Never leaks raw command lines or filesystem paths in thrown error messages.
 */
export async function runFfmpegProfile(input: RunFfmpegProfileInput): Promise<void> {
  const args = buildFfmpegArgs(input);
  const timeoutMs = input.timeoutMs ?? getRuntimeConfig().ffmpegJobTimeoutMs;

  const targetDurationSec =
    typeof input.startSec === 'number' && typeof input.endSec === 'number'
      ? Math.max(0.5, input.endSec - input.startSec)
      : input.sourceDurationSec && input.sourceDurationSec > 0
        ? input.sourceDurationSec
        : null;

  await fsp.mkdir(path.dirname(input.outputPath), { recursive: true, mode: 0o750 });

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    let timedOut = false;
    let lastProgress = 0;

    const child = spawn('ffmpeg', args, {
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    activeProcesses.set(input.jobId, child);

    const timer = setTimeout(() => {
      timedOut = true;
      cancelActiveFfmpegProcess(input.jobId);
    }, timeoutMs);
    timer.unref();

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      activeProcesses.delete(input.jobId);
      if (err) reject(err);
      else resolve();
    };

    let stdoutBuf = '';
    child.stdout?.on('data', (chunk: Buffer) => {
      stdoutBuf += chunk.toString('utf8');
      const lines = stdoutBuf.split('\n');
      stdoutBuf = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('out_time_us=') && targetDurationSec) {
          const us = Number(trimmed.slice('out_time_us='.length));
          if (Number.isFinite(us) && us >= 0) {
            const pct = Math.min(99, Math.max(1, Math.round((us / 1_000_000 / targetDurationSec) * 100)));
            if (pct > lastProgress) {
              lastProgress = pct;
              input.onProgress?.(pct);
            }
          }
        }
      }
    });

    // Discard verbose stderr beyond small bounded diagnostic buffer; never expose to client
    let stderrSize = 0;
    child.stderr?.on('data', (chunk: Buffer) => {
      stderrSize += chunk.length;
    });

    child.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') {
        finish(
          new FfmpegExecutionError(
            'FFMPEG_UNAVAILABLE',
            'FFmpeg is not installed in the active media worker runtime.',
            503,
            false,
          ),
        );
        return;
      }
      finish(
        new FfmpegExecutionError(
          'FFMPEG_SPAWN_ERROR',
          'Failed to launch media processing engine.',
          500,
          true,
        ),
      );
    });

    child.on('close', (code, signal) => {
      if (timedOut) {
        finish(
          new FfmpegExecutionError(
            'FFMPEG_TIMEOUT',
            'Media processing exceeded the maximum allowed execution time.',
            504,
            true,
          ),
        );
        return;
      }
      if (signal === 'SIGTERM' || signal === 'SIGKILL') {
        finish(
          new FfmpegExecutionError(
            'FFMPEG_CANCELLED',
            'Media processing job was cancelled.',
            499,
            false,
          ),
        );
        return;
      }
      if (code === 0) {
        input.onProgress?.(100);
        finish();
        return;
      }
      finish(
        new FfmpegExecutionError(
          'FFMPEG_PROCESSING_FAILED',
          `Media processing failed (exit code ${code ?? 'unknown'}, diagnostics=${stderrSize}B). Verify source codec compatibility and try again.`,
          422,
          false,
        ),
      );
    });
  });
}

/**
 * Generates an SRT subtitle file from verified transcript segments clipped to [startSec, endSec].
 */
export function buildClipSrtContent(
  segments: Array<{ startSec: number; endSec: number; text: string }>,
  clipStartSec: number,
  clipEndSec: number,
): string {
  const formatSrtTs = (sec: number): string => {
    const safe = Math.max(0, sec);
    const hrs = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = Math.floor(safe % 60);
    const ms = Math.round((safe - Math.floor(safe)) * 1000);
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(Math.min(999, ms)).padStart(3, '0')}`;
  };

  const overlapping = segments
    .filter((s) => s.endSec > clipStartSec && s.startSec < clipEndSec && s.text.trim().length > 0)
    .sort((a, b) => a.startSec - b.startSec);

  const lines: string[] = [];
  let idx = 1;
  for (const seg of overlapping) {
    const relStart = Math.max(0, seg.startSec - clipStartSec);
    const relEnd = Math.min(clipEndSec - clipStartSec, seg.endSec - clipStartSec);
    if (relEnd <= relStart + 0.05) continue;
    const cleanText = seg.text.replace(/[\r\n]+/g, ' ').replace(/[<>]/g, '').trim().slice(0, 160);
    if (!cleanText) continue;
    lines.push(`${idx}\n${formatSrtTs(relStart)} --> ${formatSrtTs(relEnd)}\n${cleanText}\n`);
    idx += 1;
  }
  return lines.join('\n');
}
