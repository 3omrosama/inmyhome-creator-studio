export interface ParsedCompetitorIdentifier {
  kind: 'channel_id' | 'handle';
  youtubeChannelId: string | null;
  handle: string | null; // always normalized with leading '@'
  canonicalUrl: string;
}

export class InvalidCompetitorIdentifierError extends Error {
  readonly code = 'INVALID_COMPETITOR_IDENTIFIER';
  readonly httpStatus = 400;

  constructor(message: string) {
    super(message);
  }
}

const CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{22}$/;
const HANDLE_BODY_RE = /^[A-Za-z0-9._-]{3,30}$/;
const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
]);

/**
 * Strictly validates and normalizes YouTube competitor identifiers.
 * Accepts ONLY:
 * - YouTube Channel ID (`UC` + 22 characters)
 * - YouTube Handle (`@handle`)
 * - Official YouTube URLs (`https://www.youtube.com/channel/UC...` or `https://www.youtube.com/@handle`)
 *
 * Rejects arbitrary URLs, IP literals, localhost, custom protocols, and non-YouTube hosts to eliminate SSRF.
 */
export function parseCompetitorIdentifier(rawInput: string): ParsedCompetitorIdentifier {
  if (typeof rawInput !== 'string') {
    throw new InvalidCompetitorIdentifierError(
      'Provide a YouTube Channel ID (UC...), @handle, or official youtube.com channel URL.',
    );
  }

  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 200) {
    throw new InvalidCompetitorIdentifierError(
      'Competitor identifier must be between 3 and 200 characters.',
    );
  }

  // Reject whitespace or control characters
  if (/[\s\u0000-\u001F\u007F]/.test(trimmed)) {
    throw new InvalidCompetitorIdentifierError(
      'Competitor identifier cannot contain spaces or control characters.',
    );
  }

  // 1. Direct YouTube Channel ID
  if (CHANNEL_ID_RE.test(trimmed)) {
    return {
      kind: 'channel_id',
      youtubeChannelId: trimmed,
      handle: null,
      canonicalUrl: `https://www.youtube.com/channel/${trimmed}`,
    };
  }

  // 2. Direct @handle
  if (trimmed.startsWith('@')) {
    const body = trimmed.slice(1);
    if (!HANDLE_BODY_RE.test(body)) {
      throw new InvalidCompetitorIdentifierError(
        'YouTube @handle must be 3–30 characters using letters, numbers, dots, hyphens, or underscores.',
      );
    }
    const normalizedHandle = `@${body}`;
    return {
      kind: 'handle',
      youtubeChannelId: null,
      handle: normalizedHandle,
      canonicalUrl: `https://www.youtube.com/${normalizedHandle}`,
    };
  }

  // 3. Official YouTube URL
  let url: URL;
  try {
    const withProto =
      trimmed.startsWith('http://') || trimmed.startsWith('https://')
        ? trimmed
        : trimmed.startsWith('youtube.com/') ||
            trimmed.startsWith('www.youtube.com/') ||
            trimmed.startsWith('m.youtube.com/')
          ? `https://${trimmed}`
          : '';
    if (!withProto) {
      throw new Error('Not a supported URL or identifier');
    }
    url = new URL(withProto);
  } catch {
    throw new InvalidCompetitorIdentifierError(
      'Unsupported competitor identifier. Use a YouTube Channel ID (UC...), @handle, or youtube.com channel URL.',
    );
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new InvalidCompetitorIdentifierError('Only official https://www.youtube.com channel URLs are allowed.');
  }

  if (url.username || url.password || url.port) {
    throw new InvalidCompetitorIdentifierError('Invalid YouTube channel URL.');
  }

  const host = url.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(host)) {
    throw new InvalidCompetitorIdentifierError(
      'Only official youtube.com channel URLs are accepted. External domains are not permitted.',
    );
  }

  const segments = url.pathname
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length >= 2 && segments[0].toLowerCase() === 'channel') {
    const channelId = segments[1];
    if (!CHANNEL_ID_RE.test(channelId)) {
      throw new InvalidCompetitorIdentifierError(
        'Invalid YouTube channel ID in URL. Expected format UC followed by 22 characters.',
      );
    }
    return {
      kind: 'channel_id',
      youtubeChannelId: channelId,
      handle: null,
      canonicalUrl: `https://www.youtube.com/channel/${channelId}`,
    };
  }

  if (segments.length >= 1 && segments[0].startsWith('@')) {
    const body = segments[0].slice(1);
    if (!HANDLE_BODY_RE.test(body)) {
      throw new InvalidCompetitorIdentifierError(
        'Invalid YouTube @handle in URL.',
      );
    }
    const normalizedHandle = `@${body}`;
    return {
      kind: 'handle',
      youtubeChannelId: null,
      handle: normalizedHandle,
      canonicalUrl: `https://www.youtube.com/${normalizedHandle}`,
    };
  }

  throw new InvalidCompetitorIdentifierError(
    'URL must point to /channel/UC... or /@handle on youtube.com.',
  );
}
