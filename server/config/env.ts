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
    mediaStoragePath: process.env.MEDIA_STORAGE_PATH?.trim() || '/data/media',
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
