import { QuotaBucket } from '@prisma/client';

/**
 * Official Google OAuth 2.0 endpoints.
 */
export const GOOGLE_OAUTH_ENDPOINTS = {
  AUTHORIZATION: 'https://accounts.google.com/o/oauth2/v2/auth',
  TOKEN: 'https://oauth2.googleapis.com/token',
  REVOKE: 'https://oauth2.googleapis.com/revoke',
  USERINFO: 'https://openidconnect.googleapis.com/v1/userinfo',
} as const;

/**
 * Official YouTube API base URLs (Data API v3 and Analytics API v2 kept strictly separate).
 */
export const YOUTUBE_API_BASES = {
  DATA_V3: 'https://www.googleapis.com/youtube/v3',
  ANALYTICS_V2: 'https://youtubeanalytics.googleapis.com/v2',
} as const;

/**
 * Minimum required OAuth scopes for Phase 2 (strictly read-only).
 * Publishing (youtube.upload) and comment write/moderation (youtube.force-ssl) are explicitly excluded.
 */
export const YOUTUBE_BASE_SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/yt-analytics.readonly',
] as const;

export const YOUTUBE_MONETARY_SCOPE =
  'https://www.googleapis.com/auth/yt-analytics-monetary.readonly';

export function resolveYouTubeOAuthScopes(includeMonetary: boolean): string[] {
  return includeMonetary
    ? [...YOUTUBE_BASE_SCOPES, YOUTUBE_MONETARY_SCOPE]
    : [...YOUTUBE_BASE_SCOPES];
}

export const YOUTUBE_OAUTH_STATE_COOKIE = 'nds_yt_oauth_state';
export const YOUTUBE_OAUTH_STATE_TTL_SECONDS = 600; // 10 minutes
export const YOUTUBE_TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000; // Refresh if expiring within 5 minutes
export const YOUTUBE_TOKEN_REFRESH_LOCK_TTL_MS = 15_000;

/**
 * Official YouTube Data API v3 quota operation definitions.
 * Source: Google Developers YouTube Data API v3 Quota Calculator.
 * - Standard list operations cost 1 unit per call/page from the 10,000 units/day pool.
 * - search.list costs 100 units (intentionally avoided for video sync in favor of uploads playlistItems.list).
 */
export type YouTubeQuotaOperation =
  | 'channels.list'
  | 'playlistItems.list'
  | 'videos.list'
  | 'commentThreads.list'
  | 'comments.list'
  | 'search.list'
  | 'analytics.reports.query';

export interface YouTubeOperationCostSpec {
  operation: YouTubeQuotaOperation;
  endpoint: string;
  units: number;
  bucket: QuotaBucket;
  countsAgainstDataApiPool: boolean;
}

export const YOUTUBE_OPERATION_COSTS: Record<YouTubeQuotaOperation, YouTubeOperationCostSpec> = {
  'channels.list': {
    operation: 'channels.list',
    endpoint: '/youtube/v3/channels',
    units: 1,
    bucket: QuotaBucket.GENERAL_10K,
    countsAgainstDataApiPool: true,
  },
  'playlistItems.list': {
    operation: 'playlistItems.list',
    endpoint: '/youtube/v3/playlistItems',
    units: 1,
    bucket: QuotaBucket.GENERAL_10K,
    countsAgainstDataApiPool: true,
  },
  'videos.list': {
    operation: 'videos.list',
    endpoint: '/youtube/v3/videos',
    units: 1,
    bucket: QuotaBucket.GENERAL_10K,
    countsAgainstDataApiPool: true,
  },
  'commentThreads.list': {
    operation: 'commentThreads.list',
    endpoint: '/youtube/v3/commentThreads',
    units: 1,
    bucket: QuotaBucket.GENERAL_10K,
    countsAgainstDataApiPool: true,
  },
  'comments.list': {
    operation: 'comments.list',
    endpoint: '/youtube/v3/comments',
    units: 1,
    bucket: QuotaBucket.GENERAL_10K,
    countsAgainstDataApiPool: true,
  },
  'search.list': {
    operation: 'search.list',
    endpoint: '/youtube/v3/search',
    units: 100,
    bucket: QuotaBucket.SEARCH_LIST,
    countsAgainstDataApiPool: true,
  },
  'analytics.reports.query': {
    operation: 'analytics.reports.query',
    endpoint: '/v2/reports',
    units: 0, // YouTube Analytics API uses a separate query quota pool, not the Data API v3 10k unit pool
    bucket: QuotaBucket.GENERAL_10K,
    countsAgainstDataApiPool: false,
  },
};

/**
 * Sync job priorities (lower numeric value = higher BullMQ priority).
 */
export const YOUTUBE_SYNC_PRIORITIES = {
  TOKEN_REFRESH: 1,
  CHANNEL_SYNC: 2,
  VIDEO_SYNC: 3,
  ANALYTICS_SYNC: 4,
  RETENTION_SYNC: 5,
  COMMENTS_SYNC: 6,
  COMPETITOR_SYNC: 7,
} as const;

/**
 * Computes the YouTube API quota calendar date in America/Los_Angeles (Pacific Time),
 * matching Google's official midnight Pacific Time daily quota reset.
 */
export function getPacificQuotaDateString(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now); // YYYY-MM-DD
}

/**
 * Converts a YYYY-MM-DD string into a UTC midnight Date suitable for Prisma `@db.Date` columns.
 */
export function toDateOnlyUtc(dateStr: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date string: ${dateStr}`);
  }
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

/**
 * Computes the exact UTC ISO timestamp for the next midnight in America/Los_Angeles (DST-aware).
 */
export function getNextPacificQuotaResetIso(now: Date = new Date()): string {
  const currentLaDate = getPacificQuotaDateString(now);
  const [y, m, d] = currentLaDate.split('-').map(Number);

  // Target tomorrow's calendar date at 00:00 America/Los_Angeles.
  // Probe UTC 07:00 (PDT) and 08:00 (PST) to handle DST transitions accurately.
  const targetDayUtc = new Date(Date.UTC(y, m - 1, d + 1));
  const targetY = targetDayUtc.getUTCFullYear();
  const targetM = targetDayUtc.getUTCMonth();
  const targetD = targetDayUtc.getUTCDate();
  const targetDateStr = `${targetY}-${String(targetM + 1).padStart(2, '0')}-${String(targetD).padStart(2, '0')}`;

  const partsFmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  // Candidate UTC hours for midnight Pacific Time (UTC-7 = 07:00Z, UTC-8 = 08:00Z)
  for (const utcHour of [7, 8]) {
    const candidate = new Date(Date.UTC(targetY, targetM, targetD, utcHour, 0, 0));
    const parts = partsFmt.formatToParts(candidate);
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    const formattedDate = `${map.year}-${map.month}-${map.day}`;
    const hour = map.hour === '24' ? '00' : map.hour;
    if (formattedDate === targetDateStr && hour === '00' && map.minute === '00') {
      return candidate.toISOString();
    }
  }

  return new Date(Date.UTC(targetY, targetM, targetD, 8, 0, 0)).toISOString();
}

/**
 * Parses ISO 8601 YouTube video duration strings (e.g. PT1H12M34S, PT45S, P1DT2M) into seconds.
 */
export function parseIso8601DurationToSeconds(iso: string | null | undefined): number | null {
  if (!iso || typeof iso !== 'string') return null;
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(iso.trim());
  if (!match) return null;
  const days = Number(match[1] || 0);
  const hours = Number(match[2] || 0);
  const minutes = Number(match[3] || 0);
  const seconds = Number(match[4] || 0);
  return days * 86400 + hours * 3600 + minutes * 60 + seconds;
}
