import crypto from 'node:crypto';
import {
  YouTubeSyncJobStatus,
  YouTubeSyncMode,
  YouTubeSyncType,
} from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { encryptSecret } from '../server/crypto.ts';
import {
  resetLocalRateLimitBuckets,
  resetLocalYouTubeRedisFallbacks,
} from '../server/redis/client.ts';
import type { AiRepository } from '../server/repositories/ai.repository.ts';
import type {
  AuthRepository,
  PersistedSession,
  PersistedUser,
} from '../server/repositories/auth.repository.ts';
import {
  getNextPacificQuotaResetIso,
  getPacificQuotaDateString,
  YOUTUBE_OPERATION_COSTS,
} from '../server/youtube/config.ts';
import { YouTubeDataApiClient } from '../server/youtube/data-api.client.ts';
import { YouTubeQuotaExhaustedError } from '../server/youtube/errors.ts';
import { YouTubeOAuthService } from '../server/youtube/oauth.service.ts';
import {
  computeBackoffDelayMs,
  executeWithRetry,
  YouTubeQuotaService,
} from '../server/youtube/quota.service.ts';
import { YouTubeSyncService } from '../server/youtube/sync.service.ts';
import { YouTubeSyncOrchestrator, type QueueDispatcher } from '../server/youtube/worker.ts';
import { createInMemoryYouTubeHarness } from './helpers/in-memory-youtube-repo.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Phase 2 Modules F, G & I: Quota Guard, Backoff, BullMQ Deduplication & Workspace Anti-IDOR', () => {
  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    process.env.COOKIE_SECURE = 'false';
    process.env.ENCRYPTION_MASTER_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    process.env.YOUTUBE_CLIENT_ID = 'cid';
    process.env.YOUTUBE_CLIENT_SECRET = 'csec';
    process.env.YOUTUBE_REDIRECT_URI = 'http://localhost:3000/api/v1/youtube/oauth/callback';
    resetLocalRateLimitBuckets();
    resetLocalYouTubeRedisFallbacks();
  });

  it('computes Pacific Time (America/Los_Angeles) quota date and DST-aware reset timestamps accurately', () => {
    // 2026-12-28 06:30 UTC is still 2026-12-27 22:30 PST in Los Angeles!
    const lateUtcWinter = new Date('2026-12-28T06:30:00.000Z');
    expect(getPacificQuotaDateString(lateUtcWinter)).toBe('2026-12-27');
    expect(getNextPacificQuotaResetIso(lateUtcWinter)).toBe('2026-12-28T08:00:00.000Z'); // PST = UTC-8

    // 2026-07-15 15:00 UTC is 2026-07-15 08:00 PDT in Los Angeles -> next reset 07:00 UTC (PDT = UTC-7)
    const summerDate = new Date('2026-07-15T15:00:00.000Z');
    expect(getPacificQuotaDateString(summerDate)).toBe('2026-07-15');
    expect(getNextPacificQuotaResetIso(summerDate)).toBe('2026-07-16T07:00:00.000Z');

    // Official operation cost check
    expect(YOUTUBE_OPERATION_COSTS['playlistItems.list'].units).toBe(1);
    expect(YOUTUBE_OPERATION_COSTS['videos.list'].units).toBe(1);
    expect(YOUTUBE_OPERATION_COSTS['search.list'].units).toBe(100);
    expect(YOUTUBE_OPERATION_COSTS['analytics.reports.query'].countsAgainstDataApiPool).toBe(false);
  });

  it('blocks external HTTP calls before execution when quota hard-stop cap is reached', async () => {
    const harness = createInMemoryYouTubeHarness(80); // 80% of 10 = cap 8
    const encA = encryptSecret('ya29.test-token');
    const encR = encryptSecret('1//test-refresh');
    const acct = await harness.youtubeRepo.upsertAccountTokens({
      workspaceId: 'ws_1',
      googleSubjectId: 'sub-q-1',
      email: 'q@nds.local',
      accessTokenEnc: encA.ciphertext,
      encryptionIv: encA.iv,
      encryptionAuthTag: encA.authTag,
      refreshTokenEnc: encR.ciphertext,
      refreshTokenIv: encR.iv,
      refreshTokenAuthTag: encR.authTag,
      encryptionKeyVersion: encA.keyVersion,
      tokenExpiresAt: new Date(Date.now() + 3600_000),
      scopes: ['https://www.googleapis.com/auth/youtube.readonly'],
    });

    const quota = new YouTubeQuotaService({
      youtubeRepo: harness.youtubeRepo,
      workspaceRepo: harness.workspaceRepo,
      dailyLimitOverride: 10, // Hard-stop cap = 8
    });

    // Consume 8 units directly
    for (let i = 0; i < 8; i += 1) {
      await quota.recordCall({
        workspaceId: 'ws_1',
        operation: 'videos.list',
        status: 'SUCCEEDED',
        httpStatus: 200,
      });
    }

    const fetchSpy = vi.fn<typeof fetch>();
    const oauth = new YouTubeOAuthService({
      youtubeRepo: harness.youtubeRepo,
      auditRepo: harness.auditRepo,
      fetchFn: fetchSpy,
    });
    const dataApi = new YouTubeDataApiClient({
      oauthService: oauth,
      quotaService: quota,
      fetchFn: fetchSpy,
    });

    await expect(
      dataApi.fetchChannelById({ workspaceId: 'ws_1', accountId: acct.id }, 'UC_BLOCKED'),
    ).rejects.toThrow(YouTubeQuotaExhaustedError);

    // Proves zero external HTTP calls fired once hard-stop was reached!
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('retries rateLimitExceeded with exponential backoff & jitter, but NEVER hot-retries quotaExceeded', async () => {
    const harness = createInMemoryYouTubeHarness();
    const encA = encryptSecret('ya29.test-token');
    const encR = encryptSecret('1//test-refresh');
    const acct = await harness.youtubeRepo.upsertAccountTokens({
      workspaceId: 'ws_1',
      googleSubjectId: 'sub-rl-1',
      email: 'rl@nds.local',
      accessTokenEnc: encA.ciphertext,
      encryptionIv: encA.iv,
      encryptionAuthTag: encA.authTag,
      refreshTokenEnc: encR.ciphertext,
      refreshTokenIv: encR.iv,
      refreshTokenAuthTag: encR.authTag,
      encryptionKeyVersion: encA.keyVersion,
      tokenExpiresAt: new Date(Date.now() + 3600_000),
      scopes: ['https://www.googleapis.com/auth/youtube.readonly'],
    });

    // Verify backoff growth + jitter bounds
    expect(computeBackoffDelayMs(1, 1000, 30_000, () => 0)).toBe(500);
    expect(computeBackoffDelayMs(2, 1000, 30_000, () => 1)).toBe(2000);
    expect(computeBackoffDelayMs(3, 1000, 30_000, () => 1)).toBe(4000);

    // 1. rateLimitExceeded succeeds on 3rd attempt
    let rateAttempts = 0;
    const sleepCalls: number[] = [];
    const rateFetch = vi.fn<typeof fetch>(async () => {
      rateAttempts += 1;
      if (rateAttempts < 3) {
        return jsonResponse({ error: { errors: [{ reason: 'rateLimitExceeded' }] } }, 429);
      }
      return jsonResponse({ items: [{ id: 'UC_OK', snippet: { title: 'Recovered' } }] }, 200);
    });

    const quota = new YouTubeQuotaService({
      youtubeRepo: harness.youtubeRepo,
      workspaceRepo: harness.workspaceRepo,
    });
    const oauth = new YouTubeOAuthService({
      youtubeRepo: harness.youtubeRepo,
      auditRepo: harness.auditRepo,
      fetchFn: rateFetch,
    });
    const dataApi = new YouTubeDataApiClient({
      oauthService: oauth,
      quotaService: quota,
      fetchFn: rateFetch,
      retryOptions: {
        maxAttempts: 4,
        baseDelayMs: 200,
        sleepFn: async (ms) => {
          sleepCalls.push(ms);
        },
        randomFn: () => 0.5,
      },
    });

    const okRes = await dataApi.fetchChannelById({ workspaceId: 'ws_1', accountId: acct.id }, 'UC_OK');
    expect(okRes.channel?.id).toBe('UC_OK');
    expect(rateAttempts).toBe(3);
    expect(sleepCalls).toHaveLength(2);

    // 2. quotaExceeded must stop immediately on attempt 1 (no retry loop!)
    let quotaAttempts = 0;
    const quotaFetch = vi.fn<typeof fetch>(async () => {
      quotaAttempts += 1;
      return jsonResponse({ error: { errors: [{ reason: 'quotaExceeded' }] } }, 403);
    });
    const quotaApi = new YouTubeDataApiClient({
      oauthService: oauth,
      quotaService: quota,
      fetchFn: quotaFetch,
      retryOptions: { maxAttempts: 4, sleepFn: async () => {} },
    });

    await expect(
      quotaApi.fetchChannelById({ workspaceId: 'ws_1', accountId: acct.id }, 'UC_Q'),
    ).rejects.toThrow(YouTubeQuotaExhaustedError);
    expect(quotaAttempts).toBe(1);

    // 3. Max retry cap stops retryable errors cleanly
    let capAttempts = 0;
    await expect(
      executeWithRetry(
        async () => {
          capAttempts += 1;
          throw new Error('transient network failure');
        },
        { maxAttempts: 3, sleepFn: async () => {} },
      ),
    ).rejects.toThrow('transient network failure');
    expect(capAttempts).toBe(3);
  });

  it('deduplicates active BullMQ sync jobs, keeps payloads credential-free, and transitions quota exhaustion to DEFERRED_QUOTA', async () => {
    const harness = createInMemoryYouTubeHarness();
    const encA = encryptSecret('ya29.super-secret-token-never-in-queue');
    const encR = encryptSecret('1//super-secret-refresh-never-in-queue');
    const acct = await harness.youtubeRepo.upsertAccountTokens({
      workspaceId: 'ws_1',
      googleSubjectId: 'sub-job-1',
      email: 'job@nds.local',
      accessTokenEnc: encA.ciphertext,
      encryptionIv: encA.iv,
      encryptionAuthTag: encA.authTag,
      refreshTokenEnc: encR.ciphertext,
      refreshTokenIv: encR.iv,
      refreshTokenAuthTag: encR.authTag,
      encryptionKeyVersion: encA.keyVersion,
      tokenExpiresAt: new Date(Date.now() + 3600_000),
      scopes: ['https://www.googleapis.com/auth/youtube.readonly'],
    });
    const channel = await harness.youtubeRepo.upsertChannel({
      workspaceId: 'ws_1',
      accountId: acct.id,
      youtubeChannelId: 'UC_JOB_1',
      title: 'Worker Channel',
      subscriberCount: 100n,
      videoCount: 5,
      viewCount: 500n,
    });

    const dispatchedPayloads: unknown[] = [];
    const mockQueue: QueueDispatcher = {
      add: async (_name, data) => {
        dispatchedPayloads.push(data);
        return { id: data.syncJobId };
      },
    };

    const quota = new YouTubeQuotaService({
      youtubeRepo: harness.youtubeRepo,
      workspaceRepo: harness.workspaceRepo,
    });
    const failingQuotaSync = {
      syncVideos: async () => {
        throw new YouTubeQuotaExhaustedError({
          remainingUnits: 0,
          requiredUnits: 1,
          resetAtIso: '2026-12-29T08:00:00.000Z',
        });
      },
    } as unknown as YouTubeSyncService;

    const orchestrator = new YouTubeSyncOrchestrator({
      youtubeRepo: harness.youtubeRepo,
      syncService: failingQuotaSync,
      quotaService: quota,
      auditRepo: harness.auditRepo,
      queueProvider: () => mockQueue,
    });

    const first = await orchestrator.enqueueSyncJob({
      workspaceId: 'ws_1',
      channelId: channel.id,
      syncType: YouTubeSyncType.VIDEO_SYNC,
      mode: YouTubeSyncMode.INCREMENTAL,
      actorUserId: 'usr_1',
      actorEmail: 'admin@nds.local',
      ipAddress: '127.0.0.1',
    });
    expect(first.deduplicated).toBe(false);
    expect(first.dispatchedToQueue).toBe(true);

    // Second identical enqueue while active MUST deduplicate cleanly
    const second = await orchestrator.enqueueSyncJob({
      workspaceId: 'ws_1',
      channelId: channel.id,
      syncType: YouTubeSyncType.VIDEO_SYNC,
      mode: YouTubeSyncMode.INCREMENTAL,
    });
    expect(second.deduplicated).toBe(true);
    expect(second.job.id).toBe(first.job.id);
    expect(dispatchedPayloads).toHaveLength(1);

    // Verify BullMQ payload contains ZERO tokens or secrets
    const serializedPayload = JSON.stringify(dispatchedPayloads[0]);
    expect(serializedPayload).not.toContain('ya29.super-secret-token');
    expect(serializedPayload).not.toContain('1//super-secret-refresh');
    expect(serializedPayload).not.toContain('accessToken');
    expect(serializedPayload).not.toContain('refreshToken');

    // Processing a job that hits YouTubeQuotaExhaustedError transitions cleanly to DEFERRED_QUOTA
    await expect(
      orchestrator.processSyncJobPayload(
        dispatchedPayloads[0] as Parameters<YouTubeSyncOrchestrator['processSyncJobPayload']>[0],
        1,
        false,
      ),
    ).rejects.toThrow(YouTubeQuotaExhaustedError);

    const updatedJob = harness.stores.syncJobs.get(first.job.id)!;
    expect(updatedJob.status).toBe(YouTubeSyncJobStatus.DEFERRED_QUOTA);
    expect(updatedJob.errorCategory).toBe('quota_exceeded');
  });

  it('enforces strict workspace isolation (anti-IDOR), exposes real overview counts, and exposes zero comment write routes', async () => {
    const harness = createInMemoryYouTubeHarness();

    // Seed workspace 1 channel (belongs to logged-in admin) and workspace 2 channel (foreign workspace!)
    const encA = encryptSecret('ya29.ws-token');
    const encR = encryptSecret('1//ws-refresh');
    const acct1 = await harness.youtubeRepo.upsertAccountTokens({
      workspaceId: 'ws_1',
      googleSubjectId: 'sub-ws1',
      email: 'ws1@nds.local',
      accessTokenEnc: encA.ciphertext,
      encryptionIv: encA.iv,
      encryptionAuthTag: encA.authTag,
      refreshTokenEnc: encR.ciphertext,
      refreshTokenIv: encR.iv,
      refreshTokenAuthTag: encR.authTag,
      encryptionKeyVersion: encA.keyVersion,
      tokenExpiresAt: new Date(Date.now() + 3600_000),
      scopes: ['https://www.googleapis.com/auth/youtube.readonly'],
    });
    const ch1 = await harness.youtubeRepo.upsertChannel({
      workspaceId: 'ws_1',
      accountId: acct1.id,
      youtubeChannelId: 'UC_WS1',
      title: 'Workspace 1 Channel',
      subscriberCount: 1000n,
      videoCount: 3,
      viewCount: 50000n,
    });

    const acct2 = await harness.youtubeRepo.upsertAccountTokens({
      workspaceId: 'ws_other',
      googleSubjectId: 'sub-ws2',
      email: 'ws2@nds.local',
      accessTokenEnc: encA.ciphertext,
      encryptionIv: encA.iv,
      encryptionAuthTag: encA.authTag,
      refreshTokenEnc: encR.ciphertext,
      refreshTokenIv: encR.iv,
      refreshTokenAuthTag: encR.authTag,
      encryptionKeyVersion: encA.keyVersion,
      tokenExpiresAt: new Date(Date.now() + 3600_000),
      scopes: ['https://www.googleapis.com/auth/youtube.readonly'],
    });
    const chForeign = await harness.youtubeRepo.upsertChannel({
      workspaceId: 'ws_other',
      accountId: acct2.id,
      youtubeChannelId: 'UC_FOREIGN',
      title: 'Foreign Workspace Channel',
      subscriberCount: 999999n,
      videoCount: 50,
      viewCount: 1000000n,
    });

    // Build minimal auth harness for ws_1
    let adminUser: PersistedUser | null = null;
    const sessions = new Map<string, PersistedSession>();
    const authRepo = {
      findPrimaryAdmin: async () => (adminUser ? { ...adminUser } : null),
      createOwnerAdmin: async (input: {
        workspaceId: string;
        email: string;
        displayName: string;
        passwordHash: string;
      }) => {
        adminUser = {
          id: 'usr_1',
          email: input.email,
          displayName: input.displayName,
          passwordHash: input.passwordHash,
          role: 'OWNER',
          workspaceId: 'ws_1',
          createdAt: new Date().toISOString(),
          lastLoginAt: new Date().toISOString(),
        };
        return { ...adminUser };
      },
      touchUserLastLogin: async () => {},
      createSession: async (input: {
        userId: string;
        workspaceId: string;
        tokenHash: string;
        csrfTokenHash: string;
        ipAddress: string;
        userAgent: string;
        expiresAt: Date;
      }) => {
        const s: PersistedSession = {
          id: `sess_${crypto.randomUUID().slice(0, 6)}`,
          userId: input.userId,
          workspaceId: 'ws_1',
          email: adminUser!.email,
          displayName: adminUser!.displayName,
          role: 'OWNER',
          tokenHash: input.tokenHash,
          csrfTokenHash: input.csrfTokenHash,
          ipAddress: input.ipAddress,
          userAgent: input.userAgent,
          expiresAt: input.expiresAt,
          revokedAt: null,
          revokedReason: null,
          createdAt: new Date(),
          lastSeenAt: new Date(),
        };
        sessions.set(input.tokenHash, s);
        return { id: s.id, expiresAt: s.expiresAt };
      },
      findActiveSessionByTokenHash: async (h: string) => sessions.get(h) ?? null,
      touchSession: async () => {},
      revokeSessionById: async () => {},
      revokeAllUserSessions: async () => 0,
    } as unknown as AuthRepository;

    const aiRepo = {
      countUsageLogs: async () => 0,
      listProviderStates: async () => ({}),
      listTaskRoutes: async () => [],
      listUsageLogs: async () => [],
    } as unknown as AiRepository;

    const mockOrchestrator = {
      listProviders: async () => [],
      listTaskRoutes: async () => [],
    } as unknown as NonNullable<Parameters<typeof createApiApp>[0]>['orchestrator'];

    const ytQuota = new YouTubeQuotaService({
      youtubeRepo: harness.youtubeRepo,
      workspaceRepo: harness.workspaceRepo,
    });
    const ytOAuth = new YouTubeOAuthService({
      youtubeRepo: harness.youtubeRepo,
      auditRepo: harness.auditRepo,
      fetchFn: vi.fn(async () => jsonResponse({}, 200)),
    });
    const ytOrchestrator = new YouTubeSyncOrchestrator({
      youtubeRepo: harness.youtubeRepo,
      quotaService: ytQuota,
      auditRepo: harness.auditRepo,
      queueProvider: () => null,
    });

    const app = createApiApp({
      authRepo,
      workspaceRepo: harness.workspaceRepo,
      auditRepo: harness.auditRepo,
      aiRepo,
      orchestrator: mockOrchestrator,
      youtubeRepo: harness.youtubeRepo,
      youtubeOAuth: ytOAuth,
      youtubeQuota: ytQuota,
      youtubeOrchestrator: ytOrchestrator,
      checkDb: async () => ({ ok: true, latencyMs: 1 }),
      checkRedis: async () => ({ ok: true, configured: true, latencyMs: 1 }),
    });

    const boot = await request(app).post('/api/v1/auth/bootstrap').send({
      email: 'owner@ws1.local',
      displayName: 'WS1 Owner',
      password: 'StrongPassword#1',
    });
    expect(boot.status).toBe(201);
    const cookieHeader = (boot.headers['set-cookie'] as unknown as string[])
      .map((c) => c.split(';')[0])
      .join('; ');
    const csrf = boot.body.data.csrfToken as string;

    // 1. /api/v1/system/overview reports live ws_1 counts (1 account, 1 channel — NOT foreign workspace!)
    const overview = await request(app).get('/api/v1/system/overview').set('Cookie', cookieHeader);
    expect(overview.status).toBe(200);
    expect(overview.body.data.youtube.connectedAccounts).toBe(1);
    expect(overview.body.data.youtube.connectedChannels).toBe(1);

    // 2. Listing channels returns ONLY ws_1 channel
    const listRes = await request(app).get('/api/v1/youtube/channels').set('Cookie', cookieHeader);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.channels).toHaveLength(1);
    expect(listRes.body.data.channels[0].id).toBe(ch1.id);

    // 3. Cross-workspace IDOR probes MUST all return 404
    expect(
      (await request(app).get(`/api/v1/youtube/channels/${chForeign.id}`).set('Cookie', cookieHeader))
        .status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .get(`/api/v1/youtube/channels/${chForeign.id}/videos`)
          .set('Cookie', cookieHeader)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .get(`/api/v1/youtube/channels/${chForeign.id}/analytics`)
          .set('Cookie', cookieHeader)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .get(`/api/v1/youtube/channels/${chForeign.id}/comments`)
          .set('Cookie', cookieHeader)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .post(`/api/v1/youtube/channels/${chForeign.id}/disconnect`)
          .set('Cookie', cookieHeader)
          .set('X-CSRF-Token', csrf)
      ).status,
    ).toBe(404);

    // 4. Phase 2 read-only comment guarantee: NO write/reply/delete comment routes exist
    expect(
      (
        await request(app)
          .post(`/api/v1/youtube/channels/${ch1.id}/comments`)
          .set('Cookie', cookieHeader)
          .set('X-CSRF-Token', csrf)
          .send({ text: 'Unauthorized reply attempt' })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .delete(`/api/v1/youtube/channels/${ch1.id}/comments/c1`)
          .set('Cookie', cookieHeader)
          .set('X-CSRF-Token', csrf)
      ).status,
    ).toBe(404);
  });
});
