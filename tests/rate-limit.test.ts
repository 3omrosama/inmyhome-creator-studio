import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../server/app.ts';
import {
  consumeRateLimit,
  RateLimitBackendUnavailableError,
  resetLocalRateLimitBuckets,
  type RateLimitRedisClient,
} from '../server/redis/client.ts';
import type { AuditRepository } from '../server/repositories/audit.repository.ts';
import type { AuthRepository } from '../server/repositories/auth.repository.ts';
import type { WorkspaceRepository } from '../server/repositories/workspace.repository.ts';

function createHealthyMockRedis(): RateLimitRedisClient {
  const counts = new Map<string, number>();
  const ttls = new Map<string, number>();

  return {
    status: 'ready',
    async connect() {
      return undefined;
    },
    async incr(key: string) {
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return next;
    },
    async expire(key: string, seconds: number) {
      ttls.set(key, seconds);
      return 1;
    },
    async ttl(key: string) {
      return ttls.get(key) ?? 60;
    },
  };
}

function createAuthTestApp(rateLimiter: typeof consumeRateLimit) {
  const workspaceRepo = {
    ensurePrimaryWorkspace: async () => ({
      workspaceId: 'ws_rl_test',
      workspaceName: 'NDS Creator Studio',
      defaultLocale: 'en' as const,
      defaultTheme: 'dark' as const,
      timezone: 'UTC',
      youtubeQuotaHardStopPct: 85,
      requireExplicitPublishApproval: true,
      invalidateApprovalOnEdit: true,
      updatedAt: new Date().toISOString(),
    }),
  } as unknown as WorkspaceRepository;

  const authRepo = {
    findPrimaryAdmin: async () => null,
    createOwnerAdmin: async () => {
      throw new Error('SHOULD_NOT_BE_REACHED_WHEN_RATE_LIMIT_UNAVAILABLE');
    },
  } as unknown as AuthRepository;

  const auditRepo = {
    append: async () => ({}),
  } as unknown as AuditRepository;

  return createApiApp({
    workspaceRepo,
    authRepo,
    auditRepo,
    rateLimiter,
  });
}

describe('Production Redis Rate Limiting Fail-Closed (Fix #3 Regression Tests)', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    delete process.env.ADMIN_PASSCODE;
    process.env.NODE_ENV = 'test';
    resetLocalRateLimitBuckets();
  });

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    vi.restoreAllMocks();
  });

  it('uses Redis authoritatively in production when Redis is healthy and enforces attempt limits', async () => {
    const mockRedis = createHealthyMockRedis();

    const first = await consumeRateLimit('auth:login:10.0.0.1:admin@nds.local', 2, 900, {
      isProduction: true,
      redisClientOverride: mockRedis,
    });
    expect(first).toEqual({
      allowed: true,
      remaining: 1,
      retryAfterSeconds: 900,
      backend: 'redis',
    });

    const second = await consumeRateLimit('auth:login:10.0.0.1:admin@nds.local', 2, 900, {
      isProduction: true,
      redisClientOverride: mockRedis,
    });
    expect(second).toEqual({
      allowed: true,
      remaining: 0,
      retryAfterSeconds: 900,
      backend: 'redis',
    });

    const third = await consumeRateLimit('auth:login:10.0.0.1:admin@nds.local', 2, 900, {
      isProduction: true,
      redisClientOverride: mockRedis,
    });
    expect(third).toEqual({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 900,
      backend: 'redis',
    });
  });

  it('fails closed in production when Redis is unconfigured or unavailable (never falls back to in-memory)', async () => {
    await expect(
      consumeRateLimit('auth:login:10.0.0.2:admin@nds.local', 10, 900, {
        isProduction: true,
        redisClientOverride: null,
      }),
    ).rejects.toThrow(RateLimitBackendUnavailableError);
  });

  it('fails closed using default runtime NODE_ENV=production when REDIS_URL is missing', async () => {
    const previousRedisUrl = process.env.REDIS_URL;
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    delete process.env.REDIS_URL;
    process.env.NODE_ENV = 'production';

    try {
      await expect(
        consumeRateLimit('auth:login:10.0.0.9:admin@nds.local', 10, 900),
      ).rejects.toThrow(RateLimitBackendUnavailableError);
      expect(errorSpy).toHaveBeenCalledTimes(1);
    } finally {
      if (previousRedisUrl !== undefined) {
        process.env.REDIS_URL = previousRedisUrl;
      }
    }
  });

  it('fails closed in production when a Redis command throws and does not leak Redis credentials in errors or logs', async () => {
    const sensitiveSecret = 'super_secret_redis_password_999';
    const failingRedis: RateLimitRedisClient = {
      status: 'ready',
      async connect() {
        return undefined;
      },
      async incr() {
        throw new Error(`ECONNREFUSED redis://:${sensitiveSecret}@redis-internal:6379/0`);
      },
      async expire() {
        return 1;
      },
      async ttl() {
        return 60;
      },
    };

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    process.env.NODE_ENV = 'production';

    let caughtError: unknown;
    try {
      await consumeRateLimit('auth:login:10.0.0.3:admin@nds.local', 10, 900, {
        isProduction: true,
        redisClientOverride: failingRedis,
      });
    } catch (err) {
      caughtError = err;
    }

    expect(caughtError).toBeInstanceOf(RateLimitBackendUnavailableError);
    expect((caughtError as Error).message).not.toContain(sensitiveSecret);
    expect((caughtError as Error).message).not.toContain('redis://');

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const loggedMessage = String(errorSpy.mock.calls[0]?.[0] ?? '');
    expect(loggedMessage).toContain('[RateLimit]');
    expect(loggedMessage).not.toContain(sensitiveSecret);
    expect(loggedMessage).not.toContain('redis://');
  });

  it('retains in-memory rate limit fallback in non-production (development/test) when Redis is unavailable or fails', async () => {
    const failingRedis: RateLimitRedisClient = {
      status: 'ready',
      async connect() {
        return undefined;
      },
      async incr() {
        throw new Error('Redis offline in local dev');
      },
      async expire() {
        return 1;
      },
      async ttl() {
        return 60;
      },
    };

    const r1 = await consumeRateLimit('auth:login:127.0.0.1:dev@nds.local', 2, 60, {
      isProduction: false,
      redisClientOverride: null,
    });
    expect(r1.backend).toBe('memory_fallback');
    expect(r1.allowed).toBe(true);
    expect(r1.remaining).toBe(1);

    const r2 = await consumeRateLimit('auth:login:127.0.0.1:dev@nds.local', 2, 60, {
      isProduction: false,
      redisClientOverride: failingRedis,
    });
    expect(r2.backend).toBe('memory_fallback');
    expect(r2.allowed).toBe(true);
    expect(r2.remaining).toBe(0);

    const r3 = await consumeRateLimit('auth:login:127.0.0.1:dev@nds.local', 2, 60, {
      isProduction: false,
      redisClientOverride: failingRedis,
    });
    expect(r3.backend).toBe('memory_fallback');
    expect(r3.allowed).toBe(false);
    expect(r3.remaining).toBe(0);
  });

  it('returns HTTP 503 without leaking Redis internals on /api/v1/auth/login and /api/v1/auth/bootstrap when Redis fails in production', async () => {
    const sensitiveSecret = 'prod_redis_pw_do_not_leak';
    const failingRedis: RateLimitRedisClient = {
      status: 'wait',
      async connect() {
        throw new Error(`connect ECONNREFUSED redis://default:${sensitiveSecret}@redis:6379`);
      },
      async incr() {
        return 1;
      },
      async expire() {
        return 1;
      },
      async ttl() {
        return 60;
      },
    };

    const productionRateLimiter: typeof consumeRateLimit = (bucketKey, maxAttempts, windowSeconds) =>
      consumeRateLimit(bucketKey, maxAttempts, windowSeconds, {
        isProduction: true,
        redisClientOverride: failingRedis,
      });

    const app = createAuthTestApp(productionRateLimiter);

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@nds-studio.local',
      password: 'SomePassword#123',
    });

    expect(loginRes.status).toBe(503);
    expect(loginRes.body.error.code).toBe('RATE_LIMIT_UNAVAILABLE');
    const loginBodyText = JSON.stringify(loginRes.body);
    expect(loginBodyText).not.toContain(sensitiveSecret);
    expect(loginBodyText).not.toContain('redis://');
    expect(loginBodyText).not.toContain('ECONNREFUSED');

    const bootstrapRes = await request(app).post('/api/v1/auth/bootstrap').send({
      email: 'admin@nds-studio.local',
      displayName: 'Studio Owner',
      password: 'SomePassword#123',
    });

    expect(bootstrapRes.status).toBe(503);
    expect(bootstrapRes.body.error.code).toBe('RATE_LIMIT_UNAVAILABLE');
    const bootstrapBodyText = JSON.stringify(bootstrapRes.body);
    expect(bootstrapBodyText).not.toContain(sensitiveSecret);
    expect(bootstrapBodyText).not.toContain('redis://');
    expect(bootstrapBodyText).not.toContain('ECONNREFUSED');
  });

  it('preserves HTTP 429 and Retry-After header when Redis-backed rate limit is exceeded in production', async () => {
    const mockRedis = createHealthyMockRedis();
    const productionRateLimiter: typeof consumeRateLimit = (bucketKey, maxAttempts, windowSeconds) =>
      consumeRateLimit(bucketKey, maxAttempts, windowSeconds, {
        isProduction: true,
        redisClientOverride: mockRedis,
      });

    const app = createAuthTestApp(productionRateLimiter);

    for (let i = 0; i < 10; i += 1) {
      const res = await request(app).post('/api/v1/auth/login').send({
        email: 'owner@nds.local',
        password: 'AttemptPassword#1',
      });
      // Admin not initialized yet => 400 until limit hits
      expect(res.status).toBe(400);
    }

    const blocked = await request(app).post('/api/v1/auth/login').send({
      email: 'owner@nds.local',
      password: 'AttemptPassword#1',
    });

    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });
});
