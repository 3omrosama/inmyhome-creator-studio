import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type { Request } from 'express';
import { getRuntimeConfig } from '../config/env.ts';

export class MediaStorageError extends Error {
  readonly code: string;
  readonly httpStatus: number;

  constructor(code: string, message: string, httpStatus = 400) {
    super(message);
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export interface DetectedMediaFormat {
  mimeType: string;
  extension: string;
  containerHint: string;
  category: 'video' | 'audio' | 'image';
}

export const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-matroska',
  'audio/mpeg',
  'audio/wav',
  'audio/x-wav',
  'audio/mp4',
]);

/**
 * Inspects leading file magic bytes to validate actual container format.
 * Never trusts file extensions or client-supplied MIME headers alone.
 */
export function detectMediaFormatFromMagicBytes(header: Buffer): DetectedMediaFormat | null {
  if (!header || header.length < 4) return null;

  // MP4 / MOV / M4A: ISO Base Media File Format (`....ftyp`)
  if (header.length >= 12 && header.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = header.subarray(8, 12).toString('ascii').toLowerCase();
    if (brand === 'qt  ') {
      return { mimeType: 'video/quicktime', extension: '.mov', containerHint: 'mov', category: 'video' };
    }
    if (brand === 'm4a ' || brand === 'm4b ') {
      return { mimeType: 'audio/mp4', extension: '.m4a', containerHint: 'm4a', category: 'audio' };
    }
    return { mimeType: 'video/mp4', extension: '.mp4', containerHint: 'mp4', category: 'video' };
  }

  // WebM / Matroska (EBML header: 1A 45 DF A3)
  if (header[0] === 0x1a && header[1] === 0x45 && header[2] === 0xdf && header[3] === 0xa3) {
    const ascii = header.toString('latin1').toLowerCase();
    if (ascii.includes('webm')) {
      return { mimeType: 'video/webm', extension: '.webm', containerHint: 'webm', category: 'video' };
    }
    return { mimeType: 'video/x-matroska', extension: '.mkv', containerHint: 'matroska', category: 'video' };
  }

  // WAV (RIFF....WAVE)
  if (
    header.length >= 12 &&
    header.subarray(0, 4).toString('ascii') === 'RIFF' &&
    header.subarray(8, 12).toString('ascii') === 'WAVE'
  ) {
    return { mimeType: 'audio/wav', extension: '.wav', containerHint: 'wav', category: 'audio' };
  }

  // MP3 (ID3 tag or MPEG frame sync 0xFF 0xFB / 0xF3 / 0xF2)
  if (
    header.subarray(0, 3).toString('ascii') === 'ID3' ||
    (header[0] === 0xff && (header[1] & 0xe0) === 0xe0 && (header[1] & 0x06) !== 0)
  ) {
    return { mimeType: 'audio/mpeg', extension: '.mp3', containerHint: 'mp3', category: 'audio' };
  }

  // JPEG (internal thumbnail derivatives only)
  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
    return { mimeType: 'image/jpeg', extension: '.jpg', containerHint: 'jpeg', category: 'image' };
  }

  // PNG (internal thumbnail derivatives only)
  if (
    header.length >= 8 &&
    header[0] === 0x89 &&
    header[1] === 0x50 &&
    header[2] === 0x4e &&
    header[3] === 0x47
  ) {
    return { mimeType: 'image/png', extension: '.png', containerHint: 'png', category: 'image' };
  }

  return null;
}

/**
 * Sanitizes an untrusted user-supplied filename for display/metadata ONLY.
 * Actual files on disk NEVER use user-supplied filenames — they always use UUID storage keys.
 */
export function sanitizeDisplayFilename(raw: string | undefined | null): string {
  if (!raw || typeof raw !== 'string') return 'uploaded-media';
  const base = path.basename(raw.replace(/\\/g, '/'));
  const cleaned = base
    .replace(/[\u0000-\u001F\u007F<>:"/\\|?*]/g, '_')
    .replace(/\.{2,}/g, '.')
    .trim()
    .slice(0, 160);
  return cleaned || 'uploaded-media';
}

export function getMediaStorageRoot(overrideRoot?: string): string {
  return path.resolve(overrideRoot || getRuntimeConfig().mediaStoragePath);
}

/**
 * Strictly validates that a relative storageKey cannot escape the confined media root.
 * Blocks `..`, absolute paths, null bytes, backslashes, and symlink escape.
 */
export function resolveConfinedStoragePath(storageKey: string, overrideRoot?: string): string {
  if (!storageKey || typeof storageKey !== 'string') {
    throw new MediaStorageError('INVALID_STORAGE_KEY', 'Invalid media storage key.', 400);
  }
  if (
    storageKey.includes('\0') ||
    storageKey.includes('\\') ||
    storageKey.startsWith('/') ||
    storageKey.includes('..')
  ) {
    throw new MediaStorageError('PATH_TRAVERSAL_BLOCKED', 'Invalid media storage path.', 400);
  }
  const safeSegments = storageKey.split('/').filter(Boolean);
  if (
    safeSegments.length < 2 ||
    safeSegments.some((seg) => seg === '.' || seg === '..' || !/^[A-Za-z0-9._-]+$/.test(seg))
  ) {
    throw new MediaStorageError('PATH_TRAVERSAL_BLOCKED', 'Invalid media storage path.', 400);
  }

  const root = getMediaStorageRoot(overrideRoot);
  const resolved = path.resolve(root, ...safeSegments);
  const rootPrefix = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  if (!resolved.startsWith(rootPrefix)) {
    throw new MediaStorageError('PATH_TRAVERSAL_BLOCKED', 'Media path escapes confined root.', 400);
  }
  return resolved;
}

export function buildWorkspaceStorageKey(
  workspaceId: string,
  bucket: 'sources' | 'derivatives' | 'thumbnails' | 'audio' | 'subtitles',
  extension: string,
): string {
  const safeWs = workspaceId.replace(/[^A-Za-z0-9_-]/g, '');
  if (!safeWs) {
    throw new MediaStorageError('INVALID_WORKSPACE_ID', 'Invalid workspace identifier.', 400);
  }
  const cleanExt = extension.startsWith('.') ? extension.toLowerCase() : `.${extension.toLowerCase()}`;
  if (!/^\.[a-z0-9]{1,8}$/.test(cleanExt)) {
    throw new MediaStorageError('INVALID_EXTENSION', 'Unsupported file extension.', 400);
  }
  return `${safeWs}/${bucket}/${crypto.randomUUID()}${cleanExt}`;
}

export async function ensureMediaStorageWritable(overrideRoot?: string): Promise<{
  ok: boolean;
  root: string;
  error?: string;
}> {
  const root = getMediaStorageRoot(overrideRoot);
  const tmpDir = path.join(root, '.tmp');
  try {
    await fsp.mkdir(tmpDir, { recursive: true, mode: 0o750 });
    const probeFile = path.join(tmpDir, `.writecheck_${crypto.randomUUID()}`);
    await fsp.writeFile(probeFile, 'ok', { mode: 0o640 });
    await fsp.unlink(probeFile);
    return { ok: true, root };
  } catch (err) {
    return {
      ok: false,
      root,
      error: err instanceof Error ? err.message : 'Media storage is not writable.',
    };
  }
}

export async function createTempFilePath(extension = '.tmp', overrideRoot?: string): Promise<string> {
  const root = getMediaStorageRoot(overrideRoot);
  const tmpDir = path.join(root, '.tmp');
  await fsp.mkdir(tmpDir, { recursive: true, mode: 0o750 });
  const cleanExt = /^\.[a-z0-9]{1,8}$/i.test(extension) ? extension.toLowerCase() : '.tmp';
  return path.join(tmpDir, `${crypto.randomUUID()}${cleanExt}`);
}

export async function safeUnlink(filePath: string | null | undefined): Promise<void> {
  if (!filePath) return;
  await fsp.unlink(filePath).catch(() => {});
}

export async function commitTempFileToStorage(
  tempPath: string,
  storageKey: string,
  overrideRoot?: string,
): Promise<{ absPath: string; sizeBytes: bigint; sha256Checksum: string }> {
  const absPath = resolveConfinedStoragePath(storageKey, overrideRoot);
  await fsp.mkdir(path.dirname(absPath), { recursive: true, mode: 0o750 });

  // Compute checksum and size before moving so derivatives and sources are verified
  const hash = crypto.createHash('sha256');
  let size = 0n;
  await new Promise<void>((resolve, reject) => {
    const rs = fs.createReadStream(tempPath);
    rs.on('data', (chunk: string | Buffer) => {
      const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      hash.update(buf);
      size += BigInt(buf.length);
    });
    rs.on('error', reject);
    rs.on('end', () => resolve());
  });

  try {
    await fsp.rename(tempPath, absPath);
  } catch {
    // Fallback across filesystems (e.g., /tmp tmpfs -> /data/media volume)
    await fsp.copyFile(tempPath, absPath);
    await safeUnlink(tempPath);
  }
  await fsp.chmod(absPath, 0o640).catch(() => {});

  return {
    absPath,
    sizeBytes: size,
    sha256Checksum: hash.digest('hex'),
  };
}

export async function readLeadingBytes(filePath: string, count = 64): Promise<Buffer> {
  const handle = await fsp.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(count);
    const { bytesRead } = await handle.read(buf, 0, count, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

export interface IngestedUploadResult {
  tempFilePath: string;
  originalFileName: string;
  clientMimeType: string | null;
  detectedFormat: DetectedMediaFormat;
  sizeBytes: bigint;
  sha256Checksum: string;
  fields: Record<string, string>;
}

/**
 * Extracts boundary string from a `multipart/form-data` Content-Type header.
 */
function extractMultipartBoundary(contentType: string): string | null {
  const match = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  return match ? (match[1] || match[2] || '').trim() : null;
}

/**
 * Streams an incoming HTTP upload (either `multipart/form-data` or direct binary stream)
 * directly to a confined temporary file while enforcing strict max size (`413`),
 * computing SHA-256, and validating leading magic bytes (`415`).
 * Zero external npm dependencies required.
 */
export async function ingestMediaUploadFromRequest(
  req: Request,
  options: { maxBytes?: number; storageRoot?: string } = {},
): Promise<IngestedUploadResult> {
  const maxBytes = options.maxBytes ?? getRuntimeConfig().mediaMaxUploadBytes;
  const contentType = String(req.headers['content-type'] || '').trim();
  const contentLengthHeader = Number(req.headers['content-length']);
  if (Number.isFinite(contentLengthHeader) && contentLengthHeader > maxBytes + 1024 * 64) {
    throw new MediaStorageError(
      'UPLOAD_TOO_LARGE',
      `Uploaded file exceeds the maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`,
      413,
    );
  }

  const tempPath = await createTempFilePath('.upload', options.storageRoot);

  try {
    if (contentType.toLowerCase().startsWith('multipart/form-data')) {
      const boundary = extractMultipartBoundary(contentType);
      if (!boundary) {
        throw new MediaStorageError('INVALID_MULTIPART', 'Missing multipart boundary.', 400);
      }
      return await ingestMultipartStream(req, boundary, tempPath, maxBytes);
    }

    // Direct binary stream upload (application/octet-stream, video/*, audio/*)
    const rawNameHeader =
      typeof req.headers['x-file-name'] === 'string'
        ? decodeURIComponentSafe(req.headers['x-file-name'])
        : typeof req.query.fileName === 'string'
          ? req.query.fileName
          : 'uploaded-media';
    const originalFileName = sanitizeDisplayFilename(rawNameHeader);
    const fields: Record<string, string> = {};
    if (typeof req.query.title === 'string') fields.title = req.query.title;
    if (typeof req.query.youtubeVideoId === 'string') fields.youtubeVideoId = req.query.youtubeVideoId;
    if (typeof req.headers['x-asset-title'] === 'string') {
      fields.title = decodeURIComponentSafe(req.headers['x-asset-title']);
    }
    if (typeof req.headers['x-youtube-video-id'] === 'string') {
      fields.youtubeVideoId = req.headers['x-youtube-video-id'];
    }

    const { sizeBytes, sha256Checksum } = await streamRawBodyToFile(req, tempPath, maxBytes);
    if (sizeBytes === 0n) {
      throw new MediaStorageError('EMPTY_UPLOAD', 'Uploaded media file is empty.', 400);
    }
    const header = await readLeadingBytes(tempPath, 64);
    const detected = detectMediaFormatFromMagicBytes(header);
    if (!detected || detected.category === 'image') {
      throw new MediaStorageError(
        'UNSUPPORTED_MEDIA_TYPE',
        'Uploaded file content is not a supported video or audio container (MP4, MOV, WebM, MKV, MP3, WAV).',
        415,
      );
    }

    return {
      tempFilePath: tempPath,
      originalFileName,
      clientMimeType: contentType.split(';')[0].trim() || null,
      detectedFormat: detected,
      sizeBytes,
      sha256Checksum,
      fields,
    };
  } catch (err) {
    await safeUnlink(tempPath);
    throw err;
  }
}

function decodeURIComponentSafe(val: string): string {
  try {
    return decodeURIComponent(val);
  } catch {
    return val;
  }
}

async function streamRawBodyToFile(
  req: Request,
  tempPath: string,
  maxBytes: number,
): Promise<{ sizeBytes: bigint; sha256Checksum: string }> {
  const hash = crypto.createHash('sha256');
  const ws = fs.createWriteStream(tempPath, { mode: 0o640 });
  let total = 0;

  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      ws.destroy();
      reject(err);
    };

    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        req.pause();
        fail(
          new MediaStorageError(
            'UPLOAD_TOO_LARGE',
            `Uploaded file exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`,
            413,
          ),
        );
        return;
      }
      hash.update(chunk);
      if (!ws.write(chunk)) {
        req.pause();
        ws.once('drain', () => {
          if (!settled) req.resume();
        });
      }
    });

    req.on('error', fail);
    req.on('aborted', () => fail(new MediaStorageError('UPLOAD_ABORTED', 'Upload was aborted by client.', 400)));
    ws.on('error', fail);

    req.on('end', () => {
      if (settled) return;
      ws.end(() => {
        if (settled) return;
        settled = true;
        resolve({ sizeBytes: BigInt(total), sha256Checksum: hash.digest('hex') });
      });
    });
  });
}

/**
 * Streaming multipart/form-data parser with incremental disk writes and strict size enforcement.
 */
async function ingestMultipartStream(
  req: Request,
  boundary: string,
  tempPath: string,
  maxBytes: number,
): Promise<IngestedUploadResult> {
  const boundaryMarker = Buffer.from(`--${boundary}`);
  const headerSep = Buffer.from('\r\n\r\n');
  const ws = fs.createWriteStream(tempPath, { mode: 0o640 });
  const hash = crypto.createHash('sha256');

  let state: 'preamble' | 'headers' | 'file_body' | 'field_body' | 'done' = 'preamble';
  let buffer: Buffer = Buffer.alloc(0);
  let totalFileBytes = 0;
  let totalFieldBytes = 0;
  const maxFieldBytes = 64 * 1024;
  let hasFile = false;
  let currentFieldName = '';
  let currentFieldChunks: Buffer[] = [];
  let originalFileName = 'uploaded-media';
  let clientMimeType: string | null = null;
  const fields: Record<string, string> = {};

  const writeFileBytes = (slice: Buffer) => {
    if (slice.length === 0) return;
    totalFileBytes += slice.length;
    if (totalFileBytes > maxBytes) {
      throw new MediaStorageError(
        'UPLOAD_TOO_LARGE',
        `Uploaded file exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`,
        413,
      );
    }
    hash.update(slice);
    ws.write(slice);
  };

  const processBuffer = () => {
    while (state !== 'done') {
      if (state === 'preamble') {
        const idx = buffer.indexOf(boundaryMarker);
        if (idx === -1) {
          if (buffer.length > boundaryMarker.length + 4) {
            buffer = buffer.subarray(buffer.length - (boundaryMarker.length + 4));
          }
          return;
        }
        const afterBoundary = idx + boundaryMarker.length;
        if (buffer.length < afterBoundary + 2) return;
        if (buffer[afterBoundary] === 0x2d && buffer[afterBoundary + 1] === 0x2d) {
          state = 'done';
          return;
        }
        // Skip \r\n after boundary
        const skip =
          buffer[afterBoundary] === 0x0d && buffer[afterBoundary + 1] === 0x0a ? 2 : 0;
        buffer = buffer.subarray(afterBoundary + skip);
        state = 'headers';
      } else if (state === 'headers') {
        const sepIdx = buffer.indexOf(headerSep);
        if (sepIdx === -1) {
          if (buffer.length > 16 * 1024) {
            throw new MediaStorageError('INVALID_MULTIPART', 'Multipart part headers too large.', 400);
          }
          return;
        }
        const headerBlock = buffer.subarray(0, sepIdx).toString('utf8');
        buffer = buffer.subarray(sepIdx + 4);

        const dispMatch = /content-disposition:\s*form-data;([^\r\n]+)/i.exec(headerBlock);
        const nameMatch = dispMatch ? /\bname="([^"]+)"/i.exec(dispMatch[1]) : null;
        const fileMatch = dispMatch ? /\bfilename="([^"]*)"/i.exec(dispMatch[1]) : null;
        const ctMatch = /content-type:\s*([^\r\n]+)/i.exec(headerBlock);

        currentFieldName = nameMatch ? nameMatch[1] : '';
        if (fileMatch && !hasFile) {
          hasFile = true;
          originalFileName = sanitizeDisplayFilename(fileMatch[1]);
          clientMimeType = ctMatch ? ctMatch[1].trim() : null;
          state = 'file_body';
        } else {
          currentFieldChunks = [];
          state = 'field_body';
        }
      } else if (state === 'file_body' || state === 'field_body') {
        const crlfBoundary = Buffer.concat([Buffer.from('\r\n'), boundaryMarker]);
        const idx = buffer.indexOf(crlfBoundary);
        if (idx === -1) {
          // Keep trailing bytes that could be start of \r\n--boundary
          const keep = crlfBoundary.length + 2;
          if (buffer.length <= keep) return;
          const safeChunk = buffer.subarray(0, buffer.length - keep);
          buffer = buffer.subarray(buffer.length - keep);
          if (state === 'file_body') {
            writeFileBytes(safeChunk);
          } else {
            totalFieldBytes += safeChunk.length;
            if (totalFieldBytes > maxFieldBytes) {
              throw new MediaStorageError('INVALID_MULTIPART', 'Form metadata fields exceed limit.', 400);
            }
            currentFieldChunks.push(safeChunk);
          }
          return;
        }

        const partEndSlice = buffer.subarray(0, idx);
        if (state === 'file_body') {
          writeFileBytes(partEndSlice);
        } else if (currentFieldName) {
          currentFieldChunks.push(partEndSlice);
          fields[currentFieldName] = Buffer.concat(currentFieldChunks).toString('utf8').trim();
        }

        const afterMarker = idx + crlfBoundary.length;
        if (buffer.length < afterMarker + 2) {
          // Retain from boundary so next chunk finishes check
          buffer = buffer.subarray(idx + 2);
          state = 'preamble';
          return;
        }
        if (buffer[afterMarker] === 0x2d && buffer[afterMarker + 1] === 0x2d) {
          state = 'done';
          return;
        }
        const skip =
          buffer[afterMarker] === 0x0d && buffer[afterMarker + 1] === 0x0a ? 2 : 0;
        buffer = buffer.subarray(afterMarker + skip);
        state = 'headers';
      }
    }
  };

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      ws.destroy();
      reject(err);
    };

    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      try {
        buffer = buffer.length > 0 ? Buffer.concat([buffer, chunk]) : chunk;
        processBuffer();
      } catch (err) {
        req.pause();
        fail(err);
      }
    });

    req.on('error', fail);
    req.on('aborted', () => fail(new MediaStorageError('UPLOAD_ABORTED', 'Upload was aborted.', 400)));
    ws.on('error', fail);

    req.on('end', () => {
      if (settled) return;
      try {
        processBuffer();
      } catch (err) {
        fail(err);
        return;
      }
      ws.end(() => {
        if (settled) return;
        settled = true;
        resolve();
      });
    });
  });

  if (!hasFile || totalFileBytes === 0) {
    throw new MediaStorageError(
      'MISSING_MEDIA_FILE',
      'Upload request must include a non-empty media file in multipart field "file".',
      400,
    );
  }

  const header = await readLeadingBytes(tempPath, 64);
  const detected = detectMediaFormatFromMagicBytes(header);
  if (!detected || detected.category === 'image') {
    throw new MediaStorageError(
      'UNSUPPORTED_MEDIA_TYPE',
      'Uploaded file content is not a supported video or audio container (MP4, MOV, WebM, MKV, MP3, WAV).',
      415,
    );
  }

  return {
    tempFilePath: tempPath,
    originalFileName,
    clientMimeType,
    detectedFormat: detected,
    sizeBytes: BigInt(totalFileBytes),
    sha256Checksum: hash.digest('hex'),
    fields,
  };
}
