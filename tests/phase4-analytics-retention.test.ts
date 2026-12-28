import {
  Phase4DataAvailability,
  YouTubeChannelConnectionStatus,
  YouTubeMetricAvailability,
} from '@prisma/client';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { AiOrchestrator } from '../server/ai/orchestrator.ts';
import {
  AnalyticsInputError,
  ChannelAnalyticsService,
  resolveAnalyticsDateWindow,
} from '../server/analytics/analytics.service.ts';
import {
  AudienceRetentionService,
  computeRetentionCurveStats,
} from '../server/analytics/retention.service.ts';
import { createApiApp } from '../server/app.ts';
import type {
  AnalyticsRepository,
  StoredRetentionReportRecord,
  VideoDailyMetricRow,
} from '../server/repositories/analytics.repository.ts';
import type {
  YouTubeAnalyticsDailyDto,
  YouTubeChannelDto,
  YouTubeRepository,
  YouTubeVideoDto,
} from '../server/repositories/youtube.repository.ts';
import { YouTubeApiError } from '../server/youtube/errors.ts';
import {
  createInMemoryAiRepository,
  createInMemoryContentDraftRepository,
  createInMemoryCoreAuthHarness,
  createMockAiAdapter,
} from './helpers/in-memory-phase3-repo.ts';

function makeChannel(overrides: Partial<YouTubeChannelDto> = {}): YouTubeChannelDto {
  const now = new Date().toISOString();
  return {
    id: 'ch_1',
    workspaceId: 'ws_p4',
    accountId: 'acc_1',
    accountEmail: 'creator@example.com',
    accountStatus: 'ACTIVE',
    tokenExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
    grantedScopes: ['https://www.googleapis.com/auth/yt-analytics.readonly'],
    youtubeChannelId: 'UC1234567890123456789012',
    title: 'NDS Main Channel',
    description: 'Channel description',
    handle: '@ndsmain',
    customUrl: '@ndsmain',
    thumbnailUrl: null,
    publishedAt: '2024-01-01T00:00:00.000Z',
    country: 'US',
    uploadsPlaylistId: 'UU1234567890123456789012',
    subscriberCount: 15000,
    subscriberCountExact: '15000',
    hiddenSubscriberCount: false,
    videoCount: 42,
    viewCount: 500000,
    viewCountExact: '500000',
    connectionStatus: YouTubeChannelConnectionStatus.CONNECTED,
    connectedAt: now,
    disconnectedAt: null,
    lastSyncedAt: now,
    lastSuccessfulSyncAt: now,
    lastSyncErrorCode: null,
    analyticsSyncedAt: now,
    commentsSyncedAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeVideo(overrides: Partial<YouTubeVideoDto> = {}): YouTubeVideoDto {
  const now = new Date().toISOString();
  return {
    id: 'vid_1',
    workspaceId: 'ws_p4',
    channelId: 'ch_1',
    youtubeVideoId: 'dQw4w9WgXcQ',
    title: 'Docker Self-Hosting Architecture',
    description: 'Deep dive into production Docker.',
    thumbnailUrl: null,
    publishedAt: '2026-10-01T00:00:00.000Z',
    durationIso: 'PT10M0S',
    durationSec: 600,
    categoryId: '28',
    tags: ['docker'],
    privacyStatus: 'public',
    viewCount: 12000,
    likeCount: 840,
    commentCount: 55,
    availabilityStatus: 'AVAILABLE',
    lastSyncedAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function createMockYouTubeRepo(
  channels: YouTubeChannelDto[] = [],
  videos: YouTubeVideoDto[] = [],
): YouTubeRepository {
  return {
    async listChannels(workspaceId: string) {
      return channels.filter((c) => c.workspaceId === workspaceId);
    },
    async getChannelById(workspaceId: string, channelId: string) {
      return channels.find((c) => c.workspaceId === workspaceId && c.id === channelId) ?? null;
    },
    async getVideoById(workspaceId: string, videoId: string) {
      return videos.find((v) => v.workspaceId === workspaceId && v.id === videoId) ?? null;
    },
    async listVideos(params: { workspaceId: string; channelId?: string }) {
      const filtered = videos.filter(
        (v) =>
          v.workspaceId === params.workspaceId &&
          (!params.channelId || v.channelId === params.channelId),
      );
      return { videos: filtered, total: filtered.length };
    },
    async countConnectedEntities(workspaceId: string) {
      const connected = channels.filter(
        (c) =>
          c.workspaceId === workspaceId &&
          c.connectionStatus === YouTubeChannelConnectionStatus.CONNECTED,
      );
      return { connectedAccounts: connected.length, connectedChannels: connected.length };
    },
  } as unknown as YouTubeRepository;
}

function makeDailyRow(
  metricDate: string,
  views: number | null,
  watchMin: number | null,
  subsGained: number | null,
  subsLost: number | null,
  revenue: number | null = null,
  revenueAvailability: YouTubeMetricAvailability = YouTubeMetricAvailability.UNAUTHORIZED,
): YouTubeAnalyticsDailyDto {
  return {
    id: `day_${metricDate}`,
    channelId: 'ch_1',
    metricDate,
    views,
    estimatedMinutesWatched: watchMin,
    averageViewDurationSec: views !== null ? 240 : null,
    averageViewPercentage: views !== null ? 48.5 : null,
    subscribersGained: subsGained,
    subscribersLost: subsLost,
    estimatedRevenueUsd: revenue,
    revenueAvailability,
    currencyCode: revenue !== null ? 'USD' : null,
    metricAvailability: {
      views: views !== null ? YouTubeMetricAvailability.AVAILABLE : YouTubeMetricAvailability.UNAVAILABLE,
      estimatedMinutesWatched:
        watchMin !== null ? YouTubeMetricAvailability.AVAILABLE : YouTubeMetricAvailability.UNAVAILABLE,
      averageViewDurationSec:
        views !== null ? YouTubeMetricAvailability.AVAILABLE : YouTubeMetricAvailability.UNAVAILABLE,
      averageViewPercentage:
        views !== null ? YouTubeMetricAvailability.AVAILABLE : YouTubeMetricAvailability.UNAVAILABLE,
      subscribersGained:
        subsGained !== null ? YouTubeMetricAvailability.AVAILABLE : YouTubeMetricAvailability.UNAVAILABLE,
      subscribersLost:
        subsLost !== null ? YouTubeMetricAvailability.AVAILABLE : YouTubeMetricAvailability.UNAVAILABLE,
      estimatedRevenueUsd: revenueAvailability,
    },
    syncedAt: new Date().toISOString(),
  };
}

function createInMemoryAnalyticsRepo(seed?: {
  channelDaily?: YouTubeAnalyticsDailyDto[];
  videoDaily?: VideoDailyMetricRow[];
  retentionReports?: Map<string, StoredRetentionReportRecord>;
}) {
  const channelDaily = seed?.channelDaily ?? [];
  const videoDaily = seed?.videoDaily ?? [];
  const retentionReports = seed?.retentionReports ?? new Map<string, StoredRetentionReportRecord>();

  const repo = {
    async getChannelDailyRows(params: {
      workspaceId: string;
      channelId: string;
      startDate: string;
      endDate: string;
    }) {
      return channelDaily.filter(
        (d) =>
          d.channelId === params.channelId &&
          d.metricDate >= params.startDate &&
          d.metricDate <= params.endDate,
      );
    },
    async listVideoAnalyticsRows() {
      return {
        items: [
          {
            videoId: 'vid_1',
            youtubeVideoId: 'dQw4w9WgXcQ',
            channelId: 'ch_1',
            title: 'Docker Self-Hosting Architecture',
            thumbnailUrl: null,
            publishedAt: '2026-10-01T00:00:00.000Z',
            durationSec: 600,
            privacyStatus: 'public',
            availabilityStatus: 'AVAILABLE',
            rangeViews: 2500,
            lifetimeViews: 12000,
            estimatedMinutesWatched: 8000,
            averageViewDurationSec: 250,
            averageViewPercentage: 51.2,
            subscribersGained: 40,
            subscribersLost: 5,
            estimatedRevenueUsd: null,
            revenueAvailability: YouTubeMetricAvailability.UNAUTHORIZED,
            hasRetentionReport: retentionReports.has('vid_1:ORGANIC'),
          },
        ],
        total: 1,
      };
    },
    async getVideoDailyRows(params: {
      workspaceId: string;
      videoId: string;
      startDate: string;
      endDate: string;
    }) {
      return videoDaily.filter(
        (d) => d.metricDate >= params.startDate && d.metricDate <= params.endDate,
      );
    },
    async getRetentionReport(_ws: string, videoId: string, audienceType = 'ORGANIC') {
      return retentionReports.get(`${videoId}:${audienceType}`) ?? null;
    },
    async upsertRetentionReport(input: {
      workspaceId: string;
      channelId: string;
      videoId: string;
      audienceType?: string;
      availabilityStatus: Phase4DataAvailability;
      startDate?: string | null;
      endDate?: string | null;
      introRetentionRatio?: number | null;
      medianWatchRatio?: number | null;
      endRetentionRatio?: number | null;
      steepestDropRatio?: number | null;
      steepestDropDelta?: number | null;
      lastErrorCode?: string | null;
      lastErrorMessageSafe?: string | null;
      points?: Array<{
        elapsedVideoTimeRatio: number;
        audienceWatchRatio: number | null;
        relativeRetentionPerformance: number | null;
      }>;
    }) {
      const audienceType = input.audienceType ?? 'ORGANIC';
      const pts = (input.points ?? []).map((p) => ({ ...p }));
      const rec: StoredRetentionReportRecord = {
        id: `ret_${input.videoId}`,
        workspaceId: input.workspaceId,
        channelId: input.channelId,
        videoId: input.videoId,
        audienceType,
        availabilityStatus: input.availabilityStatus,
        startDate: input.startDate ?? null,
        endDate: input.endDate ?? null,
        pointCount: pts.length,
        introRetentionRatio: input.introRetentionRatio ?? null,
        medianWatchRatio: input.medianWatchRatio ?? null,
        endRetentionRatio: input.endRetentionRatio ?? null,
        steepestDropRatio: input.steepestDropRatio ?? null,
        steepestDropDelta: input.steepestDropDelta ?? null,
        syncedAt: new Date().toISOString(),
        lastErrorCode: input.lastErrorCode ?? null,
        lastErrorMessageSafe: input.lastErrorMessageSafe ?? null,
        points: pts,
      };
      retentionReports.set(`${input.videoId}:${audienceType}`, rec);
      return rec;
    },
  } as unknown as AnalyticsRepository;

  return { repo, retentionReports };
}

describe('Phase 4 — Module A (Channel Analytics) & Module B (Audience Retention)', () => {
  it('resolves date presets accurately and rejects invalid or overly wide custom ranges', () => {
    const r7 = resolveAnalyticsDateWindow({ preset: '7d' });
    expect(r7.daysInRange).toBe(7);
    expect(r7.preset).toBe('7d');

    const r365 = resolveAnalyticsDateWindow({ preset: '365d' });
    expect(r365.daysInRange).toBe(365);

    const custom = resolveAnalyticsDateWindow({
      preset: 'custom',
      startDate: '2026-11-01',
      endDate: '2026-11-10',
    });
    expect(custom.daysInRange).toBe(10);
    expect(custom.previousStartDate).toBe('2026-10-22');
    expect(custom.previousEndDate).toBe('2026-10-31');

    expect(() =>
      resolveAnalyticsDateWindow({
        preset: 'custom',
        startDate: '2026-11-15',
        endDate: '2026-11-01',
      }),
    ).toThrow(AnalyticsInputError);

    expect(() =>
      resolveAnalyticsDateWindow({
        preset: 'custom',
        startDate: '2024-01-01',
        endDate: '2026-11-01',
      }),
    ).toThrow(AnalyticsInputError);
  });

  it('computes honest period-over-period deltas with zero-baseline safety and preserves UNAUTHORIZED revenue', async () => {
    const ytRepo = createMockYouTubeRepo([makeChannel()], [makeVideo()]);

    const { repo } = createInMemoryAnalyticsRepo({
      channelDaily: [
        // Previous period: zero views (verifies no division-by-zero!)
        makeDailyRow('2026-10-29', 0, 0, 0, 0),
        makeDailyRow('2026-10-30', 0, 0, 0, 0),
        // Current period: non-zero views, unauthorized revenue
        makeDailyRow('2026-11-01', 1000, 3500, 20, 4),
        makeDailyRow('2026-11-02', 500, 1500, 10, 2),
      ],
    });

    const service = new ChannelAnalyticsService({
      youtubeRepo: ytRepo,
      analyticsRepo: repo,
    });

    const overview = await service.getOverview({
      workspaceId: 'ws_p4',
      channelId: 'ch_1',
      preset: 'custom',
      startDate: '2026-11-01',
      endDate: '2026-11-03',
    });

    expect(overview.availability).toBe('AVAILABLE');
    expect(overview.metrics.views.value).toBe(1500);
    expect(overview.metrics.views.previousValue).toBe(0);
    expect(overview.metrics.views.deltaAbsolute).toBe(1500);
    // Zero baseline MUST produce null deltaPct (never Infinity or NaN)
    expect(overview.metrics.views.deltaPct).toBeNull();
    expect(overview.metrics.views.comparisonNote).toMatch(/baseline is 0/i);

    expect(overview.metrics.netSubscribers.value).toBe(24);
    expect(overview.metrics.estimatedRevenueUsd.value).toBeNull();
    expect(overview.metrics.estimatedRevenueUsd.availability).toBe('NOT_AUTHORIZED');
  });

  it('returns NOT_CONNECTED honestly when workspace has no YouTube channel', async () => {
    const ytRepo = createMockYouTubeRepo([], []);
    const { repo } = createInMemoryAnalyticsRepo();
    const service = new ChannelAnalyticsService({
      youtubeRepo: ytRepo,
      analyticsRepo: repo,
    });

    const overview = await service.getOverview({ workspaceId: 'ws_empty', preset: '28d' });
    expect(overview.availability).toBe('NOT_CONNECTED');
    expect(overview.channel).toBeNull();
    expect(overview.metrics.views.value).toBeNull();
    expect(overview.metrics.views.availability).toBe('NOT_CONNECTED');
  });

  it('computes retention curve summary & drops accurately and rejects AI insights (409) when unavailable', async () => {
    const ytRepo = createMockYouTubeRepo([makeChannel()], [makeVideo()]);

    const samplePoints = [
      { elapsedVideoTimeRatio: 0.01, audienceWatchRatio: 0.95, relativeRetentionPerformance: 0.72 },
      { elapsedVideoTimeRatio: 0.05, audienceWatchRatio: 0.78, relativeRetentionPerformance: 0.68 },
      { elapsedVideoTimeRatio: 0.2, audienceWatchRatio: 0.52, relativeRetentionPerformance: 0.45 },
      { elapsedVideoTimeRatio: 0.5, audienceWatchRatio: 0.44, relativeRetentionPerformance: 0.5 },
      { elapsedVideoTimeRatio: 1.0, audienceWatchRatio: 0.28, relativeRetentionPerformance: 0.55 },
    ];

    const stats = computeRetentionCurveStats(samplePoints, 600);
    expect(stats.introRetentionRatio).toBeCloseTo(0.78, 2);
    expect(stats.steepestDropDelta).toBeCloseTo(-0.26, 2);
    expect(stats.steepestDropRatio).toBeCloseTo(0.2, 2);
    expect(stats.notableDrops.length).toBeGreaterThan(0);

    const { repo } = createInMemoryAnalyticsRepo();
    const core = createInMemoryCoreAuthHarness('ws_p4');
    const aiStore = createInMemoryAiRepository('ws_p4');
    const draftStore = createInMemoryContentDraftRepository();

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
              headline: 'Notable drop between 5% and 20% elapsed',
              pacingDiagnosis: 'Early intro holds well, followed by a 26-point drop around 2:00.',
              dropOffHypotheses: ['Transition after setup may run too long'],
              strengthsObserved: ['Strong 78% intro retention'],
              suggestedActions: [
                {
                  priority: 'high',
                  area: 'Intro Transition',
                  action: 'Tighten the 0:30–2:00 setup segment',
                  rationale: 'Steepest observed drop occurred at 20% elapsed (~2:00).',
                },
              ],
            }),
            usage: { inputTokens: 120, outputTokens: 180, totalTokens: 300 },
            latencyMs: 25,
            finishReason: 'stop',
          }),
        }),
      ],
    });

    const mockAnalyticsApi = {
      fetchVideoRetentionReport: async () => samplePoints,
    } as never;

    const retentionService = new AudienceRetentionService({
      youtubeRepo: ytRepo,
      analyticsRepo: repo,
      analyticsApi: mockAnalyticsApi,
      orchestrator,
      draftRepo: draftStore.repo,
      auditRepo: core.auditRepo,
    });

    // 1. Before syncing retention, insights MUST reject with 409
    await expect(
      retentionService.generateRetentionInsights({
        workspaceId: 'ws_p4',
        videoId: 'vid_1',
        userId: 'u_1',
        userEmail: 'admin@nds.local',
        ipAddress: '127.0.0.1',
        locale: 'en',
      }),
    ).rejects.toMatchObject({ httpStatus: 409, code: 'RETENTION_DATA_UNAVAILABLE' });

    // 2. Refresh retention from official YouTube Analytics v2 client
    const report = await retentionService.getVideoRetention({
      workspaceId: 'ws_p4',
      videoId: 'vid_1',
      refresh: true,
    });
    expect(report.availabilityStatus).toBe('AVAILABLE');
    expect(report.points).toHaveLength(5);

    // 3. Now AI insights succeed and separate observedData from aiInterpretation
    const insights = await retentionService.generateRetentionInsights({
      workspaceId: 'ws_p4',
      videoId: 'vid_1',
      userId: 'u_1',
      userEmail: 'admin@nds.local',
      ipAddress: '127.0.0.1',
      locale: 'en',
    });
    expect(insights.observedData.pointCount).toBe(5);
    expect(insights.aiInterpretation.headline).toContain('Notable drop');
    expect(insights.suggestedActions).toHaveLength(1);
    expect(insights.disclaimer).toMatch(/advisory/i);
  });

  it('persists NOT_AUTHORIZED cleanly when YouTube Analytics API returns 403', async () => {
    const ytRepo = createMockYouTubeRepo([makeChannel()], [makeVideo()]);
    const { repo } = createInMemoryAnalyticsRepo();
    const retentionService = new AudienceRetentionService({
      youtubeRepo: ytRepo,
      analyticsRepo: repo,
      analyticsApi: {
        fetchVideoRetentionReport: async () => {
          throw new YouTubeApiError({
            message: 'Forbidden',
            code: 'YOUTUBE_FORBIDDEN',
            category: 'unauthorized_scope',
            httpStatus: 403,
            retryable: false,
          });
        },
      } as never,
    });

    const report = await retentionService.getVideoRetention({
      workspaceId: 'ws_p4',
      videoId: 'vid_1',
      refresh: true,
    });
    expect(report.availabilityStatus).toBe('NOT_AUTHORIZED');
    expect(report.points).toHaveLength(0);
  });

  it('enforces authentication and serves Analytics & Retention endpoints over HTTP', async () => {
    const core = createInMemoryCoreAuthHarness('ws_p4');
    const ytRepo = createMockYouTubeRepo([makeChannel()], [makeVideo()]);

    const { repo } = createInMemoryAnalyticsRepo({
      channelDaily: [makeDailyRow('2026-11-01', 420, 1200, 8, 1)],
    });

    const analyticsService = new ChannelAnalyticsService({
      youtubeRepo: ytRepo,
      analyticsRepo: repo,
    });
    const retentionService = new AudienceRetentionService({
      youtubeRepo: ytRepo,
      analyticsRepo: repo,
    });

    const app = createApiApp({
      authRepo: core.authRepo,
      workspaceRepo: core.workspaceRepo,
      auditRepo: core.auditRepo,
      youtubeRepo: ytRepo,
      analyticsService,
      retentionService,
    });

    // Unauthenticated request -> 401
    const unauth = await request(app).get('/api/v1/analytics/overview');
    expect(unauth.status).toBe(401);

    // Bootstrap & login
    const boot = await request(app).post('/api/v1/auth/bootstrap').send({
      email: 'admin@nds.local',
      displayName: 'Admin',
      password: 'StrongPassword!123',
    });
    expect(boot.status).toBe(201);
    const token = boot.body.data.token as string;

    const ovRes = await request(app)
      .get('/api/v1/analytics/overview?preset=custom&startDate=2026-11-01&endDate=2026-11-02')
      .set('Authorization', `Bearer ${token}`);
    expect(ovRes.status).toBe(200);
    expect(ovRes.body.data.metrics.views.value).toBe(420);

    const videosRes = await request(app)
      .get('/api/v1/analytics/videos?sortBy=views')
      .set('Authorization', `Bearer ${token}`);
    expect(videosRes.status).toBe(200);
    expect(videosRes.body.data.videos).toHaveLength(1);

    const retRes = await request(app)
      .get('/api/v1/analytics/retention/vid_1')
      .set('Authorization', `Bearer ${token}`);
    expect(retRes.status).toBe(200);
    expect(retRes.body.data.availabilityStatus).toBe('NO_DATA');

    // Cross-workspace / unknown video ID -> 404
    const missing = await request(app)
      .get('/api/v1/analytics/retention/vid_other_workspace')
      .set('Authorization', `Bearer ${token}`);
    expect(missing.status).toBe(404);
  });
});
