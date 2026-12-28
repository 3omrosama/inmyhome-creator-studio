import { Queue } from 'bullmq';
import Redis from 'ioredis';

export const QUEUE_NAMES = {
  YOUTUBE_SYNC: 'youtube-sync',
  YOUTUBE_PUBLISH: 'youtube-publish',
  AI_BATCH: 'ai-batch',
  VIDEO_MEDIA: 'video-media',
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

let redisClient: Redis | null = null;
const queues = new Map<QueueName, Queue>();

// In-memory rate limit fallback used strictly when Redis is unreachable in local dev/test
const localRateLimitBuckets = new Map<string, { count: number; resetAtMs: number }>();

function parseRedisConnectionOptions(redisUrl: string) {
  const parsed = new URL(redisUrl);
  const dbIndex = parsed.pathname && parsed.pathname.length > 1 ? Number(parsed.pathname.slice(1)) : 0;
  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 6379,
    password: parsed.password || undefined,
    username: parsed.username || undefined,
    db: Number.isFinite(dbIndex) ? dbIndex : 0,
    tls: parsed.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    lazyConnect: true,
  };
}

export function isRedisConfigured(): boolean {
  const url = process.env.REDIS_URL?.trim();
  return Boolean(url && /^rediss?:\/\//i.test(url));
}

export type RedisErrorCategory =
  | 'auth_failed'
  | 'connection_refused'
  | 'connection_reset'
  | 'dns_lookup_failed'
  | 'timeout'
  | 'tls_error'
  | 'connection_closed'
  | 'command_error'
  | 'unknown';

/**
 * Maps an arbitrary Redis/network error to a fixed, safe operational category.
 * Never returns raw error messages, URLs, credentials, hostnames, or stack traces.
 */
export function classifyRedisError(error: unknown): RedisErrorCategory {
  if (!error || typeof error !== 'object') {
    return 'unknown';
  }

  const record = error as { code?: unknown; name?: unknown; message?: unknown };
  const code = typeof record.code === 'string' ? record.code.toUpperCase() : '';
  const name = typeof record.name === 'string' ? record.name.toLowerCase() : '';
  const message = typeof record.message === 'string' ? record.message.toLowerCase() : '';

  if (code === 'ECONNREFUSED' || message.includes('econnrefused') || message.includes('connection refused')) {
    return 'connection_refused';
  }
  if (code === 'ECONNRESET' || code === 'EPIPE' || message.includes('econnreset') || message.includes('epipe')) {
    return 'connection_reset';
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || message.includes('enotfound') || message.includes('eai_again')) {
    return 'dns_lookup_failed';
  }
  if (code === 'ETIMEDOUT' || message.includes('etimedout') || message.includes('timed out') || message.includes('timeout')) {
    return 'timeout';
  }
  if (
    code.startsWith('ERR_TLS_') ||
    code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
    code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
    message.includes('tls') ||
    message.includes('ssl') ||
    message.includes('certificate')
  ) {
    return 'tls_error';
  }
  if (
    message.includes('noauth') ||
    message.includes('wrongpass') ||
    message.includes('invalid username-password') ||
    message.includes('authentication') ||
    message.includes('auth failed')
  ) {
    return 'auth_failed';
  }
  if (message.includes('connection is closed') || message.includes("stream isn't writeable")) {
    return 'connection_closed';
  }
  if (name === 'replyerror') {
    return 'command_error';
  }

  return 'unknown';
}

export interface SafeRedisErrorLogOptions {
  suppressInTest?: boolean;
  logger?: (message: string) => void;
}

/**
 * Emits a generic, credential-free Redis connection diagnostic containing only a controlled error category.
 * Never logs raw error messages, exception objects, URLs, hostnames, usernames, or passwords.
 */
export function logSafeRedisConnectionError(
  error: unknown,
  options: SafeRedisErrorLogOptions = {},
): void {
  if (options.suppressInTest && process.env.NODE_ENV === 'test') {
    return;
  }
  const category = classifyRedisError(error);
  const logFn = options.logger ?? console.error;
  logFn(`[Redis] connection error (category=${category})`);
}

export interface RedisErrorEventEmitter {
  on(event: 'error', listener: (err: unknown) => void): unknown;
}

export function attachSafeRedisErrorHandler(
  emitter: RedisErrorEventEmitter,
  options: SafeRedisErrorLogOptions = { suppressInTest: true },
): void {
  emitter.on('error', (err) => {
    logSafeRedisConnectionError(err, options);
  });
}

export function getRedisClient(): Redis | null {
  if (!isRedisConfigured()) {
    return null;
  }
  if (!redisClient) {
    redisClient = new Redis(process.env.REDIS_URL!.trim(), {
      maxRetriesPerRequest: null,
      lazyConnect: true,
      enableOfflineQueue: false,
      retryStrategy(times) {
        if (times > 10) return null;
        return Math.min(times * 250, 3000);
      },
    });
    attachSafeRedisErrorHandler(redisClient, { suppressInTest: true });
  }
  return redisClient;
}

export async function checkRedisHealth(): Promise<{
  ok: boolean;
  configured: boolean;
  latencyMs: number;
  error?: string;
}> {
  if (!isRedisConfigured()) {
    return {
      ok: false,
      configured: false,
      latencyMs: 0,
      error: 'REDIS_URL is not configured.',
    };
  }

  const client = getRedisClient();
  if (!client) {
    return {
      ok: false,
      configured: false,
      latencyMs: 0,
      error: 'Redis client unavailable.',
    };
  }

  const started = Date.now();
  try {
    if (client.status === 'wait') {
      await client.connect();
    }
    const pong = await client.ping();
    return {
      ok: pong === 'PONG',
      configured: true,
      latencyMs: Date.now() - started,
    };
  } catch (error) {
    const category = classifyRedisError(error);
    return {
      ok: false,
      configured: true,
      latencyMs: Date.now() - started,
      error: `Redis health check failed (${category}).`,
    };
  }
}

/**
 * Temporary JSON cache backed by Redis with explicit TTL.
 */
export async function cacheGetJson<T>(key: string): Promise<T | null> {
  const client = getRedisClient();
  if (!client) return null;
  try {
    if (client.status === 'wait') await client.connect();
    const raw = await client.get(`nds:cache:${key}`);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function cacheSetJson(key: string, value: unknown, ttlSeconds: number): Promise<boolean> {
  const client = getRedisClient();
  if (!client) return false;
  try {
    if (client.status === 'wait') await client.connect();
    await client.set(`nds:cache:${key}`, JSON.stringify(value), 'EX', Math.max(1, Math.floor(ttlSeconds)));
    return true;
  } catch {
    return false;
  }
}

export async function cacheDelete(key: string): Promise<void> {
  const client = getRedisClient();
  if (!client) return;
  try {
    if (client.status === 'wait') await client.connect();
    await client.del(`nds:cache:${key}`);
  } catch {
    // Non-fatal cache invalidation error
  }
}

export class RateLimitBackendUnavailableError extends Error {
  readonly code = 'RATE_LIMIT_BACKEND_UNAVAILABLE';

  constructor(message = 'Rate limiting infrastructure is temporarily unavailable.') {
    super(message);
    this.name = 'RateLimitBackendUnavailableError';
  }
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  backend: 'redis' | 'memory_fallback';
}

export interface RateLimitRedisClient {
  status: string;
  connect(): Promise<unknown>;
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<number>;
  ttl(key: string): Promise<number>;
}

export interface ConsumeRateLimitOptions {
  isProduction?: boolean;
  redisClientOverride?: RateLimitRedisClient | null;
}

function logSafeRateLimitDiagnostic(reason: string, bucketPrefix: string): void {
  if (process.env.NODE_ENV !== 'test') {
    console.error(`[RateLimit] ${reason} (scope=${bucketPrefix})`);
  }
}

/**
 * Fixed-window rate limiter backed by Redis (atomic INCR + EXPIRE).
 * - In production: Redis is strictly authoritative. If Redis is unconfigured,
 *   disconnected, or any command fails, throws RateLimitBackendUnavailableError (fail closed).
 * - In development/test: falls back to in-memory tracking when Redis is unavailable.
 */
export async function consumeRateLimit(
  bucketKey: string,
  maxAttempts: number,
  windowSeconds: number,
  options: ConsumeRateLimitOptions = {},
): Promise<RateLimitResult> {
  const isProd = options.isProduction ?? process.env.NODE_ENV === 'production';
  const bucketScope = bucketKey.split(':').slice(0, 2).join(':') || 'auth';
  const client: RateLimitRedisClient | null =
    options.redisClientOverride !== undefined ? options.redisClientOverride : getRedisClient();

  if (client) {
    try {
      if (client.status === 'wait') {
        await client.connect();
      }
      const redisKey = `nds:rl:${bucketKey}`;
      const count = await client.incr(redisKey);
      if (count === 1) {
        await client.expire(redisKey, windowSeconds);
      }
      const ttl = await client.ttl(redisKey);
      const retryAfterSeconds = ttl > 0 ? ttl : windowSeconds;
      return {
        allowed: count <= maxAttempts,
        remaining: Math.max(0, maxAttempts - count),
        retryAfterSeconds,
        backend: 'redis',
      };
    } catch {
      logSafeRateLimitDiagnostic(
        isProd
          ? 'Redis rate-limit operation failed in production; failing closed'
          : 'Redis rate-limit operation failed in non-production; using memory fallback',
        bucketScope,
      );
      if (isProd) {
        throw new RateLimitBackendUnavailableError();
      }
    }
  } else if (isProd) {
    logSafeRateLimitDiagnostic(
      'Redis rate-limit backend is not configured or unavailable in production; failing closed',
      bucketScope,
    );
    throw new RateLimitBackendUnavailableError();
  }

  const now = Date.now();
  const existing = localRateLimitBuckets.get(bucketKey);
  if (!existing || existing.resetAtMs <= now) {
    localRateLimitBuckets.set(bucketKey, {
      count: 1,
      resetAtMs: now + windowSeconds * 1000,
    });
    return {
      allowed: true,
      remaining: Math.max(0, maxAttempts - 1),
      retryAfterSeconds: windowSeconds,
      backend: 'memory_fallback',
    };
  }

  existing.count += 1;
  const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000));
  return {
    allowed: existing.count <= maxAttempts,
    remaining: Math.max(0, maxAttempts - existing.count),
    retryAfterSeconds,
    backend: 'memory_fallback',
  };
}

export function resetLocalRateLimitBuckets(): void {
  localRateLimitBuckets.clear();
}

export class RedisStateStoreUnavailableError extends Error {
  readonly code = 'REDIS_STATE_UNAVAILABLE';

  constructor(message = 'Session/OAuth state store is temporarily unavailable.') {
    super(message);
    this.name = 'RedisStateStoreUnavailableError';
  }
}

// Strictly non-production in-memory stores for dev/test when Redis is not configured
const localSingleUseStore = new Map<string, { raw: string; expiresAtMs: number }>();
const localLockStore = new Map<string, { owner: string; expiresAtMs: number }>();

export function resetLocalYouTubeRedisFallbacks(): void {
  localSingleUseStore.clear();
  localLockStore.clear();
}

export interface StateStoreRedisClient {
  status: string;
  connect(): Promise<unknown>;
  set(key: string, value: string, ...args: (string | number)[]): Promise<unknown>;
  getdel?(key: string): Promise<string | null>;
  get(key: string): Promise<string | null>;
  del(key: string): Promise<number>;
  eval?(script: string, numkeys: number, ...args: (string | number)[]): Promise<unknown>;
}

export interface StateStoreOptions {
  isProduction?: boolean;
  redisClientOverride?: StateStoreRedisClient | null;
}

/**
 * Stores a short-lived single-use JSON payload in Redis (used for OAuth state + PKCE).
 * Fails closed in production if Redis is unavailable.
 */
export async function setSingleUseJson(
  key: string,
  value: unknown,
  ttlSeconds: number,
  options: StateStoreOptions = {},
): Promise<void> {
  const isProd = options.isProduction ?? process.env.NODE_ENV === 'production';
  const client: StateStoreRedisClient | null =
    options.redisClientOverride !== undefined
      ? options.redisClientOverride
      : (getRedisClient() as unknown as StateStoreRedisClient | null);

  const raw = JSON.stringify(value);
  const safeTtl = Math.max(1, Math.floor(ttlSeconds));

  if (client) {
    try {
      if (client.status === 'wait') {
        await client.connect();
      }
      await client.set(`nds:su:${key}`, raw, 'EX', safeTtl);
      return;
    } catch (err) {
      logSafeRedisConnectionError(err, { suppressInTest: true });
      if (isProd) {
        throw new RedisStateStoreUnavailableError();
      }
    }
  } else if (isProd) {
    throw new RedisStateStoreUnavailableError();
  }

  localSingleUseStore.set(key, { raw, expiresAtMs: Date.now() + safeTtl * 1000 });
}

/**
 * Atomically reads and deletes a single-use JSON payload from Redis (GETDEL).
 * Returns null if missing or expired. Fails closed in production if Redis fails.
 */
export async function consumeSingleUseJson<T>(
  key: string,
  options: StateStoreOptions = {},
): Promise<T | null> {
  const isProd = options.isProduction ?? process.env.NODE_ENV === 'production';
  const client: StateStoreRedisClient | null =
    options.redisClientOverride !== undefined
      ? options.redisClientOverride
      : (getRedisClient() as unknown as StateStoreRedisClient | null);

  if (client) {
    try {
      if (client.status === 'wait') {
        await client.connect();
      }
      const redisKey = `nds:su:${key}`;
      let raw: string | null = null;
      if (typeof client.getdel === 'function') {
        raw = await client.getdel(redisKey);
      } else {
        raw = await client.get(redisKey);
        if (raw !== null) {
          await client.del(redisKey);
        }
      }
      if (!raw) return null;
      return JSON.parse(raw) as T;
    } catch (err) {
      logSafeRedisConnectionError(err, { suppressInTest: true });
      if (isProd) {
        throw new RedisStateStoreUnavailableError();
      }
    }
  } else if (isProd) {
    throw new RedisStateStoreUnavailableError();
  }

  const entry = localSingleUseStore.get(key);
  localSingleUseStore.delete(key);
  if (!entry || entry.expiresAtMs <= Date.now()) {
    return null;
  }
  return JSON.parse(entry.raw) as T;
}

const RELEASE_LOCK_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`;

/**
 * Acquires a distributed lock in Redis (`SET key owner NX PX ttlMs`).
 * Falls back to an in-process mutex only in non-production when Redis is unavailable.
 */
export async function acquireDistributedLock(
  lockKey: string,
  ownerToken: string,
  ttlMs: number,
  options: StateStoreOptions = {},
): Promise<boolean> {
  const isProd = options.isProduction ?? process.env.NODE_ENV === 'production';
  const client: StateStoreRedisClient | null =
    options.redisClientOverride !== undefined
      ? options.redisClientOverride
      : (getRedisClient() as unknown as StateStoreRedisClient | null);
  const safeTtlMs = Math.max(500, Math.floor(ttlMs));

  if (client) {
    try {
      if (client.status === 'wait') {
        await client.connect();
      }
      const res = await client.set(`nds:lock:${lockKey}`, ownerToken, 'PX', safeTtlMs, 'NX');
      return res === 'OK';
    } catch (err) {
      logSafeRedisConnectionError(err, { suppressInTest: true });
      if (isProd) {
        throw new RedisStateStoreUnavailableError('Distributed lock backend is unavailable.');
      }
    }
  } else if (isProd) {
    throw new RedisStateStoreUnavailableError('Distributed lock backend is unavailable.');
  }

  const now = Date.now();
  const existing = localLockStore.get(lockKey);
  if (existing && existing.expiresAtMs > now) {
    return false;
  }
  localLockStore.set(lockKey, { owner: ownerToken, expiresAtMs: now + safeTtlMs });
  return true;
}

/**
 * Safely releases a distributed lock only if owned by `ownerToken`.
 */
export async function releaseDistributedLock(
  lockKey: string,
  ownerToken: string,
  options: StateStoreOptions = {},
): Promise<void> {
  const client: StateStoreRedisClient | null =
    options.redisClientOverride !== undefined
      ? options.redisClientOverride
      : (getRedisClient() as unknown as StateStoreRedisClient | null);

  if (client) {
    try {
      if (client.status === 'wait') {
        await client.connect();
      }
      if (typeof client.eval === 'function') {
        await client.eval(RELEASE_LOCK_LUA, 1, `nds:lock:${lockKey}`, ownerToken);
      } else {
        const current = await client.get(`nds:lock:${lockKey}`);
        if (current === ownerToken) {
          await client.del(`nds:lock:${lockKey}`);
        }
      }
      return;
    } catch {
      // Lock will expire via PX TTL automatically
      return;
    }
  }

  const existing = localLockStore.get(lockKey);
  if (existing && existing.owner === ownerToken) {
    localLockStore.delete(lockKey);
  }
}

export function getBullMqConnectionOptions() {
  if (!isRedisConfigured()) {
    return null;
  }
  return parseRedisConnectionOptions(process.env.REDIS_URL!.trim());
}

/**
 * Initializes BullMQ queue handles on demand for background jobs.
 */
export function getQueue(name: QueueName): Queue | null {
  if (!isRedisConfigured()) {
    return null;
  }
  let queue = queues.get(name);
  if (!queue) {
    queue = new Queue(name, {
      connection: parseRedisConnectionOptions(process.env.REDIS_URL!.trim()),
      defaultJobOptions: {
        attempts: 5,
        backoff: {
          type: 'exponential',
          delay: 2000,
        },
        removeOnComplete: { count: 200 },
        removeOnFail: { count: 500 },
      },
    });
    queues.set(name, queue);
  }
  return queue;
}

export function listRegisteredQueueNames(): QueueName[] {
  return Object.values(QUEUE_NAMES);
}

export async function disconnectRedis(): Promise<void> {
  for (const queue of queues.values()) {
    await queue.close().catch(() => {});
  }
  queues.clear();

  if (redisClient) {
    try {
      await redisClient.quit();
    } catch {
      redisClient.disconnect();
    }
    redisClient = null;
  }
}
