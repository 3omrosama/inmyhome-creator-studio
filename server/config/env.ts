export interface RuntimeConfig {
  nodeEnv: string;
  isProduction: boolean;
  port: number;
  databaseUrl: string | null;
  redisUrl: string | null;
  encryptionMasterKeyConfigured: boolean;
  cookieSecure: boolean;
  cookieSameSite: 'strict' | 'lax' | 'none';
  sessionTtlHours: number;
  mediaStoragePath: string;
  mediaMaxUploadBytes: number;
  ffmpegConcurrency: number;
  ffmpegJobTimeoutMs: number;
  mediaWorkersEnabled: boolean;
  youtubeClientId: string | null;
  youtubeClientSecret: string | null;
  youtubeRedirectUri: string | null;
  youtubeDailyQuotaLimit: number;
  youtubeEnableMonetaryScope: boolean;
  youtubeWorkersEnabled: boolean;
  youtubeWorkerConcurrency: number;
}

export class ConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigurationError';
  }
}

export function isEncryptionKeyStrong(raw: string | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) return true;
  return Buffer.byteLength(trimmed, 'utf8') >= 32;
}

export function getRuntimeConfig(): RuntimeConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const isTest = nodeEnv === 'test' || Boolean(process.env.VITEST);
  const isProduction = nodeEnv === 'production';
  const port = Number(process.env.PORT) || 3000;
  const databaseUrl = process.env.DATABASE_URL?.trim() || null;
  const redisUrl = process.env.REDIS_URL?.trim() || null;
  const encryptionMasterKeyConfigured = isEncryptionKeyStrong(process.env.ENCRYPTION_MASTER_KEY);

  const rawSameSite = (process.env.COOKIE_SAME_SITE || 'lax').toLowerCase();
  const cookieSameSite: 'strict' | 'lax' | 'none' =
    rawSameSite === 'strict' || rawSameSite === 'none' ? rawSameSite : 'lax';

  const cookieSecure =
    process.env.COOKIE_SECURE !== undefined
      ? process.env.COOKIE_SECURE.toLowerCase() === 'true'
      : isProduction || cookieSameSite === 'none';

  const parsedTtl = Number(process.env.SESSION_TTL_HOURS);
  const sessionTtlHours =
    Number.isFinite(parsedTtl) && parsedTtl >= 1 && parsedTtl <= 168 ? parsedTtl : 12;

  const parsedQuotaLimit = Number(process.env.YOUTUBE_DAILY_QUOTA_LIMIT);
  const youtubeDailyQuotaLimit =
    Number.isInteger(parsedQuotaLimit) && parsedQuotaLimit >= 100 && parsedQuotaLimit <= 10_000_000
      ? parsedQuotaLimit
      : 10_000;

  const parsedWorkerConcurrency = Number(process.env.YOUTUBE_WORKER_CONCURRENCY);
  const youtubeWorkerConcurrency =
    Number.isInteger(parsedWorkerConcurrency) && parsedWorkerConcurrency >= 1 && parsedWorkerConcurrency <= 10
      ? parsedWorkerConcurrency
      : 2;

  const youtubeWorkersEnabled =
    process.env.YOUTUBE_WORKERS_ENABLED !== undefined
      ? process.env.YOUTUBE_WORKERS_ENABLED.toLowerCase() === 'true'
      : !isTest;

  const parsedFfmpegConcurrency = Number(process.env.FFMPEG_CONCURRENCY);
  const ffmpegConcurrency =
    Number.isInteger(parsedFfmpegConcurrency) && parsedFfmpegConcurrency >= 1 && parsedFfmpegConcurrency <= 8
      ? parsedFfmpegConcurrency
      : 2;

  const parsedMaxUploadMb = Number(process.env.MEDIA_MAX_UPLOAD_MB);
  const mediaMaxUploadBytes =
    Number.isFinite(parsedMaxUploadMb) && parsedMaxUploadMb >= 1 && parsedMaxUploadMb <= 4096
      ? Math.floor(parsedMaxUploadMb * 1024 * 1024)
      : 512 * 1024 * 1024;

  const parsedTimeoutMs = Number(process.env.FFMPEG_JOB_TIMEOUT_MS);
  const ffmpegJobTimeoutMs =
    Number.isFinite(parsedTimeoutMs) && parsedTimeoutMs >= 5_000 && parsedTimeoutMs <= 3_600_000
      ? Math.floor(parsedTimeoutMs)
      : 600_000;

  const mediaWorkersEnabled =
    process.env.MEDIA_WORKERS_ENABLED !== undefined
      ? process.env.MEDIA_WORKERS_ENABLED.toLowerCase() === 'true'
      : !isProduction && !isTest;

  return {
    nodeEnv,
    isProduction,
    port,
    databaseUrl,
    redisUrl,
    encryptionMasterKeyConfigured,
    cookieSecure,
    cookieSameSite,
    sessionTtlHours,
    mediaStoragePath: process.env.MEDIA_STORAGE_PATH?.trim() || (isProduction ? '/data/media' : '/tmp/nds-media'),
    mediaMaxUploadBytes,
    ffmpegConcurrency,
    ffmpegJobTimeoutMs,
    mediaWorkersEnabled,
    youtubeClientId: process.env.YOUTUBE_CLIENT_ID?.trim() || null,
    youtubeClientSecret: process.env.YOUTUBE_CLIENT_SECRET?.trim() || null,
    youtubeRedirectUri: process.env.YOUTUBE_REDIRECT_URI?.trim() || null,
    youtubeDailyQuotaLimit,
    youtubeEnableMonetaryScope:
      (process.env.YOUTUBE_ENABLE_MONETARY_SCOPE || 'false').toLowerCase() === 'true',
    youtubeWorkersEnabled,
    youtubeWorkerConcurrency,
  };
}

/**
 * Validates mandatory production environment invariants before starting traffic.
 * Fails fast and safely when critical production secrets or connections are absent.
 */
export function validateProductionEnvironment(): void {
  const cfg = getRuntimeConfig();
  if (!cfg.isProduction) {
    return;
  }

  const missing: string[] = [];

  if (!cfg.databaseUrl || !/^postgres(ql)?:\/\//i.test(cfg.databaseUrl)) {
    missing.push('DATABASE_URL (valid PostgreSQL connection URL)');
  }
  if (!cfg.redisUrl || !/^rediss?:\/\//i.test(cfg.redisUrl)) {
    missing.push('REDIS_URL (valid Redis connection URL)');
  }
  if (!cfg.encryptionMasterKeyConfigured) {
    missing.push('ENCRYPTION_MASTER_KEY (at least 32 bytes or 64-character hex string)');
  }

  if (missing.length > 0) {
    throw new ConfigurationError(
      `Production startup aborted: missing or invalid required configuration: ${missing.join(', ')}.`,
    );
  }
}
