import path from 'node:path';
import { AiGatewayError } from './errors.ts';

export const THUMBNAIL_MAX_BYTES = 5 * 1024 * 1024; // 5 MB

export type AllowedThumbnailMime = 'image/png' | 'image/jpeg' | 'image/webp';

export interface ValidatedThumbnailImage {
  mimeType: AllowedThumbnailMime;
  buffer: Buffer;
  base64: string;
  sizeBytes: number;
  filename: string;
}

/**
 * Inspects binary magic bytes to determine real image format.
 * Never trusts client-provided Content-Type headers or file extensions.
 */
export function detectImageMimeByMagicBytes(buf: Buffer): AllowedThumbnailMime | null {
  if (!buf || buf.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }

  // WEBP: "RIFF" .... "WEBP"
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

export function sanitizeUploadFilename(rawName?: string): string {
  const base = path.basename(rawName || 'thumbnail.png');
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  return cleaned || 'thumbnail.png';
}

/**
 * Validates size, magic-byte MIME signature, and returns a normalized image payload.
 * Throws 413 on oversized files and 415 on unsupported/spoofed file types.
 */
export function validateThumbnailBuffer(
  buffer: Buffer,
  filename?: string,
  maxBytes = THUMBNAIL_MAX_BYTES,
): ValidatedThumbnailImage {
  if (!buffer || buffer.length === 0) {
    throw new AiGatewayError({
      message: 'A thumbnail image file (PNG, JPEG, or WEBP) is required.',
      status: 400,
      code: 'IMAGE_REQUIRED',
      category: 'invalid_input',
    });
  }

  if (buffer.length > maxBytes) {
    throw new AiGatewayError({
      message: `Thumbnail image exceeds the maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))} MB.`,
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
      category: 'media_too_large',
    });
  }

  const detectedMime = detectImageMimeByMagicBytes(buffer);
  if (!detectedMime) {
    throw new AiGatewayError({
      message:
        'Unsupported image type. Upload a valid PNG, JPEG, or WEBP image (verified by file signature).',
      status: 415,
      code: 'UNSUPPORTED_MEDIA_TYPE',
      category: 'unsupported_media_type',
    });
  }

  return {
    mimeType: detectedMime,
    buffer,
    base64: buffer.toString('base64'),
    sizeBytes: buffer.length,
    filename: sanitizeUploadFilename(filename),
  };
}

export function decodeBase64Image(rawBase64: string, filename?: string): ValidatedThumbnailImage {
  const trimmed = rawBase64.trim();
  // Reject arbitrary URLs (SSRF prevention)
  if (/^https?:\/\//i.test(trimmed) || /^file:\/\//i.test(trimmed)) {
    throw new AiGatewayError({
      message: 'Remote image URLs are not accepted. Upload an image file directly.',
      status: 400,
      code: 'REMOTE_URL_REJECTED',
      category: 'invalid_input',
    });
  }

  const dataUrlMatch = /^data:([^;]+);base64,(.+)$/i.exec(trimmed);
  const pureBase64 = (dataUrlMatch ? dataUrlMatch[2] : trimmed).replace(/\s+/g, '');

  // Quick pre-check before allocating full buffer
  const estimatedBytes = Math.floor((pureBase64.length * 3) / 4);
  if (estimatedBytes > THUMBNAIL_MAX_BYTES + 1024) {
    throw new AiGatewayError({
      message: `Thumbnail image exceeds the maximum allowed size of ${Math.round(THUMBNAIL_MAX_BYTES / (1024 * 1024))} MB.`,
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
      category: 'media_too_large',
    });
  }

  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(pureBase64) || pureBase64.length < 16) {
    throw new AiGatewayError({
      message: 'Invalid base64 image payload.',
      status: 400,
      code: 'INVALID_IMAGE_ENCODING',
      category: 'invalid_input',
    });
  }

  const buf = Buffer.from(pureBase64, 'base64');
  return validateThumbnailBuffer(buf, filename);
}

/**
 * Confines any local media path strictly inside baseDir (prevents path traversal).
 */
export function resolveSafeMediaPath(baseDir: string, requestedRelativePath: string): string {
  if (!requestedRelativePath || requestedRelativePath.includes('\0')) {
    throw new AiGatewayError({
      message: 'Invalid media file path.',
      status: 400,
      code: 'INVALID_MEDIA_PATH',
      category: 'invalid_input',
    });
  }
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, requestedRelativePath);
  if (
    resolvedTarget !== resolvedBase &&
    !resolvedTarget.startsWith(`${resolvedBase}${path.sep}`)
  ) {
    throw new AiGatewayError({
      message: 'Path traversal outside the configured media directory is forbidden.',
      status: 400,
      code: 'PATH_TRAVERSAL_BLOCKED',
      category: 'invalid_input',
    });
  }
  return resolvedTarget;
}

/**
 * Rejects any attempt to pass remote URLs for server-side fetching (SSRF prevention).
 */
export function assertNoRemoteImageUrl(value: unknown): void {
  if (typeof value === 'string' && value.trim().length > 0) {
    throw new AiGatewayError({
      message: 'Fetching remote thumbnail URLs is disabled for security. Upload the image file directly.',
      status: 400,
      code: 'REMOTE_URL_REJECTED',
      category: 'invalid_input',
    });
  }
}

export interface ParsedMultipartResult {
  fields: Record<string, string>;
  file: {
    fieldName: string;
    filename: string;
    contentType: string;
    buffer: Buffer;
  } | null;
}

/**
 * Zero-dependency RFC 7578 multipart/form-data parser for single image upload + metadata fields.
 */
export function parseMultipartFormData(
  rawBody: Buffer,
  contentTypeHeader: string,
): ParsedMultipartResult {
  const boundaryMatch = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentTypeHeader || '');
  if (!boundaryMatch) {
    throw new AiGatewayError({
      message: 'Malformed multipart/form-data header: missing boundary.',
      status: 400,
      code: 'INVALID_MULTIPART',
      category: 'invalid_input',
    });
  }
  const boundary = boundaryMatch[1] || boundaryMatch[2];
  const delimiter = Buffer.from(`--${boundary}`);
  const headerSep = Buffer.from('\r\n\r\n');

  const fields: Record<string, string> = {};
  let file: ParsedMultipartResult['file'] = null;

  let pos = rawBody.indexOf(delimiter);
  while (pos !== -1) {
    const partStart = pos + delimiter.length;
    // Check for closing "--"
    if (
      rawBody[partStart] === 0x2d &&
      rawBody[partStart + 1] === 0x2d
    ) {
      break;
    }

    const nextPos = rawBody.indexOf(delimiter, partStart);
    if (nextPos === -1) break;

    // Trim leading CRLF after boundary and trailing CRLF before next boundary
    let contentStart = partStart;
    if (rawBody[contentStart] === 0x0d && rawBody[contentStart + 1] === 0x0a) {
      contentStart += 2;
    }
    let contentEnd = nextPos;
    if (rawBody[contentEnd - 2] === 0x0d && rawBody[contentEnd - 1] === 0x0a) {
      contentEnd -= 2;
    }

    const part = rawBody.subarray(contentStart, contentEnd);
    const sepIdx = part.indexOf(headerSep);
    if (sepIdx !== -1) {
      const headersRaw = part.subarray(0, sepIdx).toString('utf8');
      const bodySlice = part.subarray(sepIdx + headerSep.length);
      const dispMatch = /content-disposition:\s*form-data;\s*([^\r\n]+)/i.exec(headersRaw);
      if (dispMatch) {
        const disp = dispMatch[1];
        const nameMatch = /name="([^"]+)"/i.exec(disp);
        const filenameMatch = /filename="([^"]*)"/i.exec(disp);
        const ctMatch = /content-type:\s*([^\r\n]+)/i.exec(headersRaw);
        const fieldName = nameMatch?.[1] || '';

        if (filenameMatch) {
          file = {
            fieldName,
            filename: sanitizeUploadFilename(filenameMatch[1]),
            contentType: ctMatch?.[1]?.trim() || 'application/octet-stream',
            buffer: Buffer.from(bodySlice),
          };
        } else if (fieldName) {
          fields[fieldName] = bodySlice.toString('utf8');
        }
      }
    }

    pos = nextPos;
  }

  return { fields, file };
}
