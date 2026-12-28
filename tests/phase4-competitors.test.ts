import {
  CompetitorTrackingStatus,
  Phase4DataAvailability,
  YouTubeSyncJobStatus,
} from '@prisma/client';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { AiOrchestrator } from '../server/ai/orchestrator.ts';
import { createApiApp } from '../server/app.ts';
import {
  InvalidCompetitorIdentifierError,
  parseCompetitorIdentifier,
} from '../server/intelligence/competitor-identifier.ts';
import { CompetitorService } from '../server/intelligence/competitor.service.ts';
import type { CompetitorRepository } from '../server/repositories/competitor.repository.ts';
import type {
  CompetitorChannelDto,
  CompetitorSnapshotDto,
  CompetitorSyncRunDto,
  CompetitorVideoDto,
} from '../server/types.ts';
import {
  createInMemoryAiRepository,
  createInMemoryContentDraftRepository,
  createInMemoryCoreAuthHarness,
  createMockAiAdapter,
} from './helpers/in-memory-phase3-repo.ts';
import { createInMemoryYouTubeHarness } from './helpers/in-memory-youtube-repo.ts';

function createInMemoryCompetitorRepo() {
  const channels = new Map<string, CompetitorChannelDto>();
  const videos = new Map<string, CompetitorVideoDto[]>();
  const snapshots = new Map<string, CompetitorSnapshotDto[]>();
  const syncRuns = new Map<string, CompetitorSyncRunDto[]>();

  const repo = {
    async listCompetitors(workspaceId: string) {
      return Array.from(channels.values()).filter((c) => c.workspaceId === workspaceId);
    },
    async getCompetitorById(workspaceId: string, id: string) {
      const c = channels.get(id);
      return c && c.workspaceId === workspaceId ? c : null;
    },
    async findByYouTubeChannelId(workspaceId: string, youtubeChannelId: string) {
      return (
        Array.from(channels.values()).find(
          (c) => c.workspaceId === workspaceId && c.youtubeChannelId === youtubeChannelId,
        ) ?? null
      );
    },
    async findByHandle(workspaceId: string, handle: string) {
      return (
        Array.from(channels.values()).find(
          (c) =>
            c.workspaceId === workspaceId &&
            c.handle?.toLowerCase() === handle.toLowerCase(),
        ) ?? null
      );
    },
    async createCompetitor(input: {
      workspaceId: string;
      youtubeChannelId: string;
      handle?: string | null;
      canonicalUrl: string;
      title: string;
      description?: string | null;
      thumbnailUrl?: string | null;
      country?: string | null;
      publishedAt?: Date | null;
      uploadsPlaylistId?: string | null;
      subscriberCount?: bigint | null;
      hiddenSubscriberCount?: boolean;
      viewCount?: bigint | null;
      videoCount?: number | null;
      notes?: string | null;
      tags?: string[];
      status?: CompetitorTrackingStatus;
      availabilityStatus?: Phase4DataAvailability;
      lastSyncedAt?: Date | null;
    }) {
      const now = new Date().toISOString();
      const hidden = Boolean(input.hiddenSubscriberCount);
      const dto: CompetitorChannelDto = {
        id: `comp_${channels.size + 1}`,
        workspaceId: input.workspaceId,
        youtubeChannelId: input.youtubeChannelId,
        handle: input.handle ?? null,
        canonicalUrl: input.canonicalUrl,
        title: input.title,
        description: input.description ?? null,
        thumbnailUrl: input.thumbnailUrl ?? null,
        country: input.country ?? null,
        publishedAt: input.publishedAt ? input.publishedAt.toISOString() : null,
        uploadsPlaylistId: input.uploadsPlaylistId ?? null,
        subscriberCount: hidden || input.subscriberCount == null ? null : Number(input.subscriberCount),
        subscriberCountExact:
          hidden || input.subscriberCount == null ? null : input.subscriberCount.toString(),
        hiddenSubscriberCount: hidden,
        viewCount: input.viewCount == null ? null : Number(input.viewCount),
        viewCountExact: input.viewCount == null ? null : input.viewCount.toString(),
        videoCount: input.videoCount ?? null,
        notes: input.notes ?? null,
        tags: input.tags ?? [],
        status: input.status ?? 'ACTIVE',
        availabilityStatus: input.availabilityStatus ?? 'AVAILABLE',
        lastSyncedAt: input.lastSyncedAt ? input.lastSyncedAt.toISOString() : null,
        lastSyncErrorCode: null,
        lastSyncErrorMessageSafe: null,
        trackedVideosCount: 0,
        snapshotsCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      channels.set(dto.id, dto);
      return dto;
    },
    async updateCompetitorMetadata(
      workspaceId: string,
      id: string,
      data: { notes?: string | null; tags?: string[]; status?: CompetitorTrackingStatus },
    ) {
      const existing = channels.get(id);
      if (!existing || existing.workspaceId !== workspaceId) return null;
      const next: CompetitorChannelDto = {
        ...existing,
        ...(data.notes !== undefined ? { notes: data.notes } : {}),
        ...(data.tags !== undefined ? { tags: data.tags } : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        updatedAt: new Date().toISOString(),
      };
      channels.set(id, next);
      return next;
    },
    async updateCompetitorSyncedState(
      workspaceId: string,
      id: string,
      data: Record<string, unknown>,
    ) {
      const existing = channels.get(id);
      if (!existing || existing.workspaceId !== workspaceId) return null;
      const hidden =
        typeof data.hiddenSubscriberCount === 'boolean'
          ? data.hiddenSubscriberCount
          : existing.hiddenSubscriberCount;
      const next: CompetitorChannelDto = {
        ...existing,
        ...(typeof data.youtubeChannelId === 'string'
          ? { youtubeChannelId: data.youtubeChannelId }
          : {}),
        ...(typeof data.title === 'string' ? { title: data.title } : {}),
        ...(typeof data.status === 'string'
          ? { status: data.status as CompetitorChannelDto['status'] }
          : {}),
        ...(typeof data.availabilityStatus === 'string'
          ? {
              availabilityStatus: data.availabilityStatus as CompetitorChannelDto['availabilityStatus'],
            }
          : {}),
        hiddenSubscriberCount: hidden,
        subscriberCount: hidden
          ? null
          : data.subscriberCount !== undefined
            ? data.subscriberCount === null
              ? null
              : Number(data.subscriberCount as bigint)
            : existing.subscriberCount,
        updatedAt: new Date().toISOString(),
      };
      channels.set(id, next);
      return next;
    },
    async deleteCompetitor(workspaceId: string, id: string) {
      const existing = channels.get(id);
      if (!existing || existing.workspaceId !== workspaceId) return false;
      channels.delete(id);
      videos.delete(id);
      snapshots.delete(id);
      return true;
    },
    async upsertCompetitorVideos(
      _ws: string,
      competitorId: string,
      items: Array<{
        youtubeVideoId: string;
        title: string;
        description: string;
        thumbnailUrl?: string | null;
        publishedAt?: Date | null;
        durationIso?: string | null;
        durationSec?: number | null;
        viewCount?: bigint | null;
        likeCount?: bigint | null;
        commentCount?: bigint | null;
        tags?: string[];
        categoryId?: string | null;
      }>,
    ) {
      const now = new Date().toISOString();
      const mapped: CompetitorVideoDto[] = items.map((v, idx) => ({
        id: `cvid_${idx + 1}`,
        competitorId,
        youtubeVideoId: v.youtubeVideoId,
        title: v.title,
        description: v.description,
        thumbnailUrl: v.thumbnailUrl ?? null,
        publishedAt: v.publishedAt ? v.publishedAt.toISOString() : null,
        durationIso: v.durationIso ?? null,
        durationSec: v.durationSec ?? null,
        viewCount: v.viewCount == null ? null : Number(v.viewCount),
        likeCount: v.likeCount == null ? null : Number(v.likeCount),
        commentCount: v.commentCount == null ? null : Number(v.commentCount),
        tags: v.tags ?? [],
        categoryId: v.categoryId ?? null,
        lastSyncedAt: now,
      }));
      videos.set(competitorId, mapped);
      const comp = channels.get(competitorId);
      if (comp) comp.trackedVideosCount = mapped.length;
      return mapped.length;
    },
    async listCompetitorVideos(params: { competitorId: string; limit?: number }) {
      const list = videos.get(params.competitorId) ?? [];
      return { videos: list.slice(0, params.limit ?? 30), total: list.length };
    },
    async upsertSnapshot(input: {
      competitorId: string;
      snapshotDate: string;
      subscriberCount?: bigint | null;
      hiddenSubscriberCount?: boolean;
      viewCount?: bigint | null;
      videoCount?: number | null;
      recentAvgViews?: number | null;
      recentAvgLikes?: number | null;
      recentAvgComments?: number | null;
      uploadsLast30d?: number | null;
    }) {
      const list = snapshots.get(input.competitorId) ?? [];
      const dto: CompetitorSnapshotDto = {
        id: `snap_${list.length + 1}`,
        competitorId: input.competitorId,
        snapshotDate: input.snapshotDate,
        subscriberCount:
          input.hiddenSubscriberCount || input.subscriberCount == null
            ? null
            : Number(input.subscriberCount),
        hiddenSubscriberCount: Boolean(input.hiddenSubscriberCount),
        viewCount: input.viewCount == null ? null : Number(input.viewCount),
        videoCount: input.videoCount ?? null,
        recentAvgViews: input.recentAvgViews ?? null,
        recentAvgLikes: input.recentAvgLikes ?? null,
        recentAvgComments: input.recentAvgComments ?? null,
        uploadsLast30d: input.uploadsLast30d ?? null,
        capturedAt: new Date().toISOString(),
      };
      list.unshift(dto);
      snapshots.set(input.competitorId, list);
      const comp = channels.get(input.competitorId);
      if (comp) comp.snapshotsCount = list.length;
      return dto;
    },
    async listSnapshots(_ws: string, competitorId: string) {
      return snapshots.get(competitorId) ?? [];
    },
    async findActiveSyncRun(_ws: string, competitorId: string) {
      const list = syncRuns.get(competitorId) ?? [];
      return list.find((r) => r.status === 'QUEUED' || r.status === 'PROCESSING') ?? null;
    },
    async createSyncRun(_ws: string, competitorId: string) {
      const list = syncRuns.get(competitorId) ?? [];
      const run: CompetitorSyncRunDto = {
        id: `run_${list.length + 1}`,
        competitorId,
        status: YouTubeSyncJobStatus.QUEUED,
        queueJobId: null,
        itemsProcessed: 0,
        quotaUnitsUsed: 0,
        errorCode: null,
        errorMessageSafe: null,
        startedAt: null,
        completedAt: null,
        createdAt: new Date().toISOString(),
      };
      list.unshift(run);
      syncRuns.set(competitorId, list);
      return run;
    },
    async updateSyncRun(runId: string, data: Record<string, unknown>) {
      for (const list of syncRuns.values()) {
        const found = list.find((r) => r.id === runId);
        if (found) {
          if (typeof data.status === 'string') found.status = data.status as CompetitorSyncRunDto['status'];
          if (typeof data.itemsProcessed === 'number') found.itemsProcessed = data.itemsProcessed;
          if (typeof data.quotaUnitsUsed === 'number') found.quotaUnitsUsed = data.quotaUnitsUsed;
          if (data.errorCode !== undefined) found.errorCode = data.errorCode as string | null;
          if (data.errorMessageSafe !== undefined) {
            found.errorMessageSafe = data.errorMessageSafe as string | null;
          }
          if (data.startedAt instanceof Date) found.startedAt = data.startedAt.toISOString();
          if (data.completedAt instanceof Date) found.completedAt = data.completedAt.toISOString();
          return found;
        }
      }
      throw new Error('Run not found');
    },
    async listSyncRuns(_ws: string, competitorId: string) {
      return syncRuns.get(competitorId) ?? [];
    },
  } as unknown as CompetitorRepository;

  return { repo, channels };
}

describe('Phase 4 — Module D (Competitor Intelligence: Anti-SSRF, Public-Only, Quota Guard)', () => {
  it('accepts canonical YouTube channel IDs, @handles, and official youtube.com URLs while blocking SSRF/arbitrary URLs', () => {
    expect(parseCompetitorIdentifier('UC1234567890123456789012')).toEqual({
      kind: 'channel_id',
      youtubeChannelId: 'UC1234567890123456789012',
      handle: null,
      canonicalUrl: 'https://www.youtube.com/channel/UC1234567890123456789012',
    });

    expect(parseCompetitorIdentifier('@NDS_Creator')).toEqual({
      kind: 'handle',
      youtubeChannelId: null,
      handle: '@NDS_Creator',
      canonicalUrl: 'https://www.youtube.com/@NDS_Creator',
    });

    expect(
      parseCompetitorIdentifier('https://www.youtube.com/channel/UC1234567890123456789012/videos'),
    ).toEqual({
      kind: 'channel_id',
      youtubeChannelId: 'UC1234567890123456789012',
      handle: null,
      canonicalUrl: 'https://www.youtube.com/channel/UC1234567890123456789012',
    });

    expect(parseCompetitorIdentifier('https://youtube.com/@techcreator/about')).toEqual({
      kind: 'handle',
      youtubeChannelId: null,
      handle: '@techcreator',
      canonicalUrl: 'https://www.youtube.com/@techcreator',
    });

    const rejected = [
      'http://127.0.0.1:3000/api/v1/health/ready',
      'http://169.254.169.254/latest/meta-data/',
      'https://localhost/@handle',
      'https://evil-youtube.com/@handle',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'https://www.youtube.com/c/LegacyVanityName',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    ];

    for (const bad of rejected) {
      expect(() => parseCompetitorIdentifier(bad)).toThrow(InvalidCompetitorIdentifierError);
    }
  });

  it('tracks competitors with hidden subscribers as null (never 0), enforces 409 duplicates, uses <=3 quota units, and returns strictly public comparison data', async () => {
    const prevKey = process.env.YOUTUBE_DATA_API_KEY;
    process.env.YOUTUBE_DATA_API_KEY = 'test_public_api_key';

    try {
      const core = createInMemoryCoreAuthHarness('ws_p4');
      const aiStore = createInMemoryAiRepository('ws_p4');
      const draftStore = createInMemoryContentDraftRepository();
      const ytHarness = createInMemoryYouTubeHarness();
      const compRepo = createInMemoryCompetitorRepo();

      const apiCalls: string[] = [];
      const mockChannelApiItem = {
        id: 'UCabcdefghijklmnopqrstuv',
        snippet: {
          title: 'Competitor Tech Lab',
          description: 'Public tutorials',
          customUrl: '@competitortech',
          publishedAt: '2022-01-01T00:00:00Z',
          country: 'US',
        },
        contentDetails: {
          relatedPlaylists: { uploads: 'UUabcdefghijklmnopqrstuv' },
        },
        statistics: {
          subscriberCount: '0',
          hiddenSubscriberCount: true, // Hidden! Must store null, NEVER 0
          videoCount: '85',
          viewCount: '950000',
        },
      };

      const mockDataApi = {
        fetchChannelByHandle: async () => {
          apiCalls.push('channels.list:forHandle');
          return { channel: mockChannelApiItem, quotaUnitsUsed: 1 };
        },
        fetchChannelById: async () => {
          apiCalls.push('channels.list:id');
          return { channel: mockChannelApiItem, quotaUnitsUsed: 1 };
        },
        fetchPlaylistItemsPage: async () => {
          apiCalls.push('playlistItems.list');
          return {
            items: [
              { contentDetails: { videoId: 'vid_pub_1' } },
              { contentDetails: { videoId: 'vid_pub_2' } },
            ],
            nextPageToken: null,
            quotaUnitsUsed: 1,
          };
        },
        fetchVideosBatch: async () => {
          apiCalls.push('videos.list');
          return {
            items: [
              {
                id: 'vid_pub_1',
                snippet: {
                  title: '5 Docker Mistakes to Avoid in 2026',
                  description: 'Public description 1',
                  publishedAt: new Date().toISOString(),
                  categoryId: '28',
                  tags: ['docker'],
                },
                contentDetails: { duration: 'PT12M0S' },
                statistics: { viewCount: '45000', likeCount: '2100', commentCount: '180' },
              },
              {
                id: 'vid_pub_2',
                snippet: {
                  title: 'PostgreSQL Indexing Explained Simply',
                  description: 'Public description 2',
                  publishedAt: new Date().toISOString(),
                  categoryId: '28',
                  tags: ['postgres'],
                },
                contentDetails: { duration: 'PT9M30S' },
                statistics: { viewCount: '30000', likeCount: '1500', commentCount: '120' },
              },
            ],
            quotaUnitsUsed: 1,
          };
        },
      } as never;

      const orchestrator = new AiOrchestrator({
        aiRepo: aiStore.repo,
        workspaceRepo: core.workspaceRepo,
        adapters: [
          createMockAiAdapter({
            providerId: 'gemini',
            configured: true,
            onGenerate: async (_req, model) => ({
              providerId: 'gemini',
              model,
              text: JSON.stringify({
                titlePatterns: ['Numbered mistake/listicle hooks'],
                recurringTopics: ['Docker', 'PostgreSQL'],
                cadenceAssessment: 'Consistent recent upload cadence.',
                strategicTakeaways: ['Pair concise tutorials with numbered problem framing'],
              }),
              usage: { inputTokens: 110, outputTokens: 140, totalTokens: 250 },
              latencyMs: 22,
              finishReason: 'stop',
            }),
          }),
        ],
      });

      const service = new CompetitorService({
        competitorRepo: compRepo.repo,
        youtubeRepo: ytHarness.youtubeRepo,
        dataApi: mockDataApi,
        orchestrator,
        draftRepo: draftStore.repo,
        auditRepo: core.auditRepo,
        runSyncInline: false,
      });

      const app = createApiApp({
        authRepo: core.authRepo,
        workspaceRepo: core.workspaceRepo,
        auditRepo: core.auditRepo,
        youtubeRepo: ytHarness.youtubeRepo,
        competitorService: service,
      });

      const boot = await request(app).post('/api/v1/auth/bootstrap').send({
        email: 'admin@nds.local',
        displayName: 'Admin',
        password: 'StrongPassword!123',
      });
      const token = boot.body.data.token as string;
      const csrf = boot.body.data.csrfToken as string;

      // Add competitor -> 201
      const addRes = await request(app)
        .post('/api/v1/intelligence/competitors')
        .set('Authorization', `Bearer ${token}`)
        .set('X-CSRF-Token', csrf)
        .send({ identifier: '@competitortech', tags: ['tech', 'docker'] });
      expect(addRes.status).toBe(201);
      const comp = addRes.body.data.competitor as CompetitorChannelDto;
      expect(comp.hiddenSubscriberCount).toBe(true);
      expect(comp.subscriberCount).toBeNull(); // Hidden NEVER coerced to 0!

      // Duplicate competitor -> 409
      const dupRes = await request(app)
        .post('/api/v1/intelligence/competitors')
        .set('Authorization', `Bearer ${token}`)
        .set('X-CSRF-Token', csrf)
        .send({ identifier: '@competitortech' });
      expect(dupRes.status).toBe(409);

      // Trigger public sync -> 202, then run it and verify <= 3 quota units & zero search.list
      const syncStart = await request(app)
        .post(`/api/v1/intelligence/competitors/${comp.id}/sync`)
        .set('Authorization', `Bearer ${token}`)
        .set('X-CSRF-Token', csrf);
      expect(syncStart.status).toBe(202);
      const syncRunId = syncStart.body.data.syncRun.id as string;

      const completedRun = await service.executeCompetitorSync('ws_p4', comp.id, syncRunId);
      expect(completedRun.status).toBe('COMPLETED');
      expect(completedRun.quotaUnitsUsed).toBeLessThanOrEqual(3);
      expect(apiCalls).not.toContain('search.list');

      // Public-only comparison -> contains ZERO private fields (no revenue/CTR/retention)
      const cmpRes = await request(app)
        .get('/api/v1/intelligence/competitors/compare')
        .set('Authorization', `Bearer ${token}`);
      expect(cmpRes.status).toBe(200);
      expect(cmpRes.body.data.publicMetricsOnlyNotice).toMatch(/public/i);
      expect(cmpRes.body.data.competitors).toHaveLength(1);
      expect(cmpRes.body.data.competitors[0].subscriberCount).toBeNull();
      expect(cmpRes.body.data.competitors[0]).not.toHaveProperty('estimatedRevenueUsd');
      expect(cmpRes.body.data.competitors[0]).not.toHaveProperty('retention');
      expect(cmpRes.body.data.competitors[0]).not.toHaveProperty('ctr');

      // AI public pattern insights
      const insightsRes = await request(app)
        .post(`/api/v1/intelligence/competitors/${comp.id}/insights`)
        .set('Authorization', `Bearer ${token}`)
        .set('X-CSRF-Token', csrf)
        .send({ locale: 'en' });
      expect(insightsRes.status).toBe(200);
      expect(insightsRes.body.data.groundedVideoCount).toBe(2);
      expect(insightsRes.body.data.disclaimer).toMatch(/public/i);

      // PATCH pause status
      const patchRes = await request(app)
        .patch(`/api/v1/intelligence/competitors/${comp.id}`)
        .set('Authorization', `Bearer ${token}`)
        .set('X-CSRF-Token', csrf)
        .send({ status: 'PAUSED', notes: 'Monitoring weekly' });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.competitor.status).toBe('PAUSED');

      // DELETE competitor -> 204
      const delRes = await request(app)
        .delete(`/api/v1/intelligence/competitors/${comp.id}`)
        .set('Authorization', `Bearer ${token}`)
        .set('X-CSRF-Token', csrf);
      expect(delRes.status).toBe(204);
    } finally {
      if (prevKey === undefined) delete process.env.YOUTUBE_DATA_API_KEY;
      else process.env.YOUTUBE_DATA_API_KEY = prevKey;
    }
  });
});
