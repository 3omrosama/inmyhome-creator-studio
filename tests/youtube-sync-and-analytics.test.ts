import {
  YouTubeAvailabilityStatus,
  YouTubeMetricAvailability,
  YouTubeSyncMode,
} from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { encryptSecret } from '../server/crypto.ts';
import { resetLocalYouTubeRedisFallbacks } from '../server/redis/client.ts';
import { YouTubeAnalyticsApiClient } from '../server/youtube/analytics-api.client.ts';
import { YOUTUBE_MONETARY_SCOPE } from '../server/youtube/config.ts';
import { YouTubeDataApiClient } from '../server/youtube/data-api.client.ts';
import { YouTubeOAuthService } from '../server/youtube/oauth.service.ts';
import { YouTubeQuotaService } from '../server/youtube/quota.service.ts';
import { YouTubeSyncService } from '../server/youtube/sync.service.ts';
import { createInMemoryYouTubeHarness } from './helpers/in-memory-youtube-repo.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function seedConnectedChannel(
  harness: ReturnType<typeof createInMemoryYouTubeHarness>,
  scopes: string[],
) {
  const encA = encryptSecret('ya29.valid-test-token');
  const encR = encryptSecret('1//valid-refresh-token');
  const acct = await harness.youtubeRepo.upsertAccountTokens({
    workspaceId: 'ws_1',
    googleSubjectId: 'sub-sync-1',
    email: 'creator@nds.local',
    accessTokenEnc: encA.ciphertext,
    encryptionIv: encA.iv,
    encryptionAuthTag: encA.authTag,
    refreshTokenEnc: encR.ciphertext,
    refreshTokenIv: encR.iv,
    refreshTokenAuthTag: encR.authTag,
    encryptionKeyVersion: encA.keyVersion,
    tokenExpiresAt: new Date(Date.now() + 3600_000),
    scopes,
  });

  const channel = await harness.youtubeRepo.upsertChannel({
    workspaceId: 'ws_1',
    accountId: acct.id,
    youtubeChannelId: 'UC_SYNC_001',
    title: 'NDS Engineering',
    uploadsPlaylistId: 'UU_SYNC_001',
    subscriberCount: 50000n,
    videoCount: 10,
    viewCount: 1200000n,
  });

  return { accountId: acct.id, channelId: channel.id };
}

describe('Phase 2 Modules B–E: Video Sync, Analytics API v2 Honesty & Read-Only Comments', () => {
  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    process.env.ENCRYPTION_MASTER_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    process.env.YOUTUBE_CLIENT_ID = 'cid';
    process.env.YOUTUBE_CLIENT_SECRET = 'csec';
    process.env.YOUTUBE_REDIRECT_URI = 'http://localhost:3000/api/v1/youtube/oauth/callback';
    resetLocalYouTubeRedisFallbacks();
  });

  it('syncs paginated videos via uploadsPlaylistId + batched videos.list, marks deleted/unavailable videos, and stops early on incremental sync', async () => {
    const harness = createInMemoryYouTubeHarness();
    const { channelId } = await seedConnectedChannel(harness, [
      'https://www.googleapis.com/auth/youtube.readonly',
      'https://www.googleapis.com/auth/yt-analytics.readonly',
    ]);

    const playlistCalls: string[] = [];
    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/playlistItems')) {
        const pageToken = url.searchParams.get('pageToken') || 'PAGE_1';
        playlistCalls.push(pageToken);
        if (pageToken === 'PAGE_1') {
          return jsonResponse({
            nextPageToken: 'PAGE_2',
            items: [
              {
                snippet: { title: 'Video One', publishedAt: '2026-12-20T12:00:00Z' },
                contentDetails: { videoId: 'vid_1', videoPublishedAt: '2026-12-20T12:00:00Z' },
              },
              {
                snippet: { title: 'Deleted video', publishedAt: '2026-12-19T12:00:00Z' },
                contentDetails: { videoId: 'vid_deleted', videoPublishedAt: '2026-12-19T12:00:00Z' },
              },
            ],
          });
        }
        return jsonResponse({
          items: [
            {
              snippet: { title: 'Older Video Two', publishedAt: '2026-12-01T12:00:00Z' },
              contentDetails: { videoId: 'vid_2', videoPublishedAt: '2026-12-01T12:00:00Z' },
            },
          ],
        });
      }

      if (url.pathname.endsWith('/videos')) {
        const ids = (url.searchParams.get('id') || '').split(',');
        const items = [];
        if (ids.includes('vid_1')) {
          items.push({
            id: 'vid_1',
            snippet: {
              title: 'Video One Full Title',
              description: 'Desc 1',
              publishedAt: '2026-12-20T12:00:00Z',
              tags: ['docker', 'youtube'],
            },
            contentDetails: { duration: 'PT12M34S' },
            statistics: { viewCount: '15000', likeCount: '820', commentCount: '45' },
            status: { privacyStatus: 'public' },
          });
        }
        if (ids.includes('vid_2')) {
          items.push({
            id: 'vid_2',
            snippet: {
              title: 'Older Video Two',
              description: 'Desc 2',
              publishedAt: '2026-12-01T12:00:00Z',
            },
            contentDetails: { duration: 'PT45S' },
            statistics: { viewCount: '0', likeCount: '0', commentCount: '0' },
            status: { privacyStatus: 'unlisted' },
          });
        }
        // vid_deleted intentionally omitted by YouTube videos.list
        return jsonResponse({ items });
      }
      return jsonResponse({}, 404);
    });

    const oauth = new YouTubeOAuthService({
      youtubeRepo: harness.youtubeRepo,
      auditRepo: harness.auditRepo,
      fetchFn: mockFetch,
    });
    const quota = new YouTubeQuotaService({
      youtubeRepo: harness.youtubeRepo,
      workspaceRepo: harness.workspaceRepo,
    });
    const dataApi = new YouTubeDataApiClient({
      oauthService: oauth,
      quotaService: quota,
      fetchFn: mockFetch,
      retryOptions: { sleepFn: async () => {} },
    });
    const analyticsApi = new YouTubeAnalyticsApiClient({
      oauthService: oauth,
      quotaService: quota,
      fetchFn: mockFetch,
    });
    const syncService = new YouTubeSyncService({
      youtubeRepo: harness.youtubeRepo,
      dataApi,
      analyticsApi,
    });

    // 1. INITIAL full paginated sync fetches both pages (2 playlistItems + 2 videos.list = 4 units)
    const initialRes = await syncService.syncVideos({
      workspaceId: 'ws_1',
      channelId,
      mode: YouTubeSyncMode.INITIAL,
    });

    expect(initialRes.itemsProcessed).toBe(3);
    expect(initialRes.quotaUnitsUsed).toBe(4);
    expect(playlistCalls).toEqual(['PAGE_1', 'PAGE_2']);

    const stored = await harness.youtubeRepo.listVideos({ workspaceId: 'ws_1', channelId });
    expect(stored.total).toBe(3);
    const v1 = stored.videos.find((v) => v.youtubeVideoId === 'vid_1')!;
    expect(v1.durationSec).toBe(754);
    expect(v1.viewCount).toBe(15000);
    expect(v1.availabilityStatus).toBe(YouTubeAvailabilityStatus.AVAILABLE);

    const vMissing = stored.videos.find((v) => v.youtubeVideoId === 'vid_deleted')!;
    expect(vMissing.availabilityStatus).toBe(YouTubeAvailabilityStatus.UNAVAILABLE);

    // 2. INCREMENTAL sync sees an item older than cutoff on PAGE_1 (or stops before scanning deep history)
    playlistCalls.length = 0;
    const incMockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/playlistItems')) {
        playlistCalls.push(url.searchParams.get('pageToken') || 'PAGE_1');
        return jsonResponse({
          nextPageToken: 'PAGE_SHOULD_NOT_FETCH',
          items: [
            {
              snippet: { title: 'Very Old Video', publishedAt: '2026-12-10T12:00:00Z' },
              contentDetails: { videoId: 'vid_old', videoPublishedAt: '2026-12-10T12:00:00Z' },
            },
          ],
        });
      }
      return jsonResponse({ items: [] });
    });

    const incSync = new YouTubeSyncService({
      youtubeRepo: harness.youtubeRepo,
      dataApi: new YouTubeDataApiClient({
        oauthService: oauth,
        quotaService: quota,
        fetchFn: incMockFetch,
      }),
      analyticsApi,
    });

    await incSync.syncVideos({
      workspaceId: 'ws_1',
      channelId,
      mode: YouTubeSyncMode.INCREMENTAL,
    });

    // Must stop after PAGE_1 without chasing PAGE_SHOULD_NOT_FETCH
    expect(playlistCalls).toEqual(['PAGE_1']);
  });

  it('syncs Analytics API v2 daily & video metrics without duplicates and strictly distinguishes 0 vs UNAVAILABLE vs UNAUTHORIZED', async () => {
    const harness = createInMemoryYouTubeHarness();
    // Grant monetary scope so client attempts monetary query, then simulate 403 rejection -> fallback with UNAUTHORIZED!
    const { channelId } = await seedConnectedChannel(harness, [
      'https://www.googleapis.com/auth/youtube.readonly',
      'https://www.googleapis.com/auth/yt-analytics.readonly',
      YOUTUBE_MONETARY_SCOPE,
    ]);

    await harness.youtubeRepo.upsertVideos('ws_1', channelId, [
      {
        youtubeVideoId: 'vid_ana_1',
        title: 'Analytics Video',
        description: '',
        availabilityStatus: YouTubeAvailabilityStatus.AVAILABLE,
      },
    ]);

    let runVersion = 1;
    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (!url.hostname.includes('youtubeanalytics.googleapis.com')) {
        return jsonResponse({}, 404);
      }

      const metricsParam = url.searchParams.get('metrics') || '';
      if (metricsParam.includes('estimatedRevenue')) {
        // Simulate non-monetized channel returning 403 forbidden for monetary metric
        return jsonResponse(
          { error: { errors: [{ reason: 'forbidden' }] } },
          403,
        );
      }

      const dimensions = url.searchParams.get('dimensions');
      if (dimensions === 'day') {
        return jsonResponse({
          columnHeaders: [
            { name: 'day' },
            { name: 'views' },
            { name: 'estimatedMinutesWatched' },
            { name: 'averageViewDuration' },
            { name: 'averageViewPercentage' },
            { name: 'subscribersGained' },
            { name: 'subscribersLost' },
          ],
          rows: [
            // Day 1: genuine zero views (0 must remain 0 & AVAILABLE), null averageViewPercentage (must be null & UNAVAILABLE)
            ['2026-12-20', 0, 0, 0, null, 0, 0],
            // Day 2: updated values on historical re-sync
            ['2026-12-21', runVersion === 1 ? 450 : 480, 1200, 160, 48.5, 12, 2],
          ],
        });
      }

      if (dimensions === 'video') {
        return jsonResponse({
          columnHeaders: [
            { name: 'video' },
            { name: 'views' },
            { name: 'estimatedMinutesWatched' },
            { name: 'averageViewDuration' },
            { name: 'averageViewPercentage' },
            { name: 'subscribersGained' },
            { name: 'subscribersLost' },
          ],
          rows: [['vid_ana_1', 450, 1200, 160, 48.5, 12, 2]],
        });
      }

      return jsonResponse({}, 404);
    });

    const oauth = new YouTubeOAuthService({
      youtubeRepo: harness.youtubeRepo,
      auditRepo: harness.auditRepo,
      fetchFn: mockFetch,
    });
    const quota = new YouTubeQuotaService({
      youtubeRepo: harness.youtubeRepo,
      workspaceRepo: harness.workspaceRepo,
    });
    const syncService = new YouTubeSyncService({
      youtubeRepo: harness.youtubeRepo,
      dataApi: new YouTubeDataApiClient({ oauthService: oauth, quotaService: quota, fetchFn: mockFetch }),
      analyticsApi: new YouTubeAnalyticsApiClient({
        oauthService: oauth,
        quotaService: quota,
        fetchFn: mockFetch,
        retryOptions: { sleepFn: async () => {} },
      }),
    });

    await syncService.syncAnalytics({
      workspaceId: 'ws_1',
      channelId,
      startDate: '2026-12-20',
      endDate: '2026-12-21',
      includeMonetary: true,
    });

    // Historical re-sync of same dates must upsert cleanly with ZERO duplicate rows
    runVersion = 2;
    await syncService.syncAnalytics({
      workspaceId: 'ws_1',
      channelId,
      startDate: '2026-12-20',
      endDate: '2026-12-21',
      includeMonetary: true,
    });

    const report = await harness.youtubeRepo.getChannelAnalyticsReport({
      workspaceId: 'ws_1',
      channelId,
      startDate: '2026-12-20',
      endDate: '2026-12-21',
    });

    expect(report.daily).toHaveLength(2);
    // Day 1: real zero vs UNAVAILABLE vs UNAUTHORIZED
    const day1 = report.daily[0];
    expect(day1.metricDate).toBe('2026-12-20');
    expect(day1.views).toBe(0);
    expect(day1.metricAvailability.views).toBe(YouTubeMetricAvailability.AVAILABLE);
    expect(day1.averageViewPercentage).toBeNull();
    expect(day1.metricAvailability.averageViewPercentage).toBe(YouTubeMetricAvailability.UNAVAILABLE);
    expect(day1.estimatedRevenueUsd).toBeNull();
    expect(day1.revenueAvailability).toBe(YouTubeMetricAvailability.UNAUTHORIZED);

    // Day 2: updated by historical re-sync without duplicating
    const day2 = report.daily[1];
    expect(day2.views).toBe(480);

    // Video performance recorded & revenue marked UNAUTHORIZED (not 0)
    expect(report.videoPerformance).toHaveLength(1);
    expect(report.videoPerformance[0].views).toBe(450);
    expect(report.videoPerformance[0].estimatedRevenueUsd).toBeNull();
    expect(report.videoPerformance[0].revenueAvailability).toBe(YouTubeMetricAvailability.UNAUTHORIZED);
  });

  it('syncs read-only comment threads + paginated replies and gracefully skips commentsDisabled videos', async () => {
    const harness = createInMemoryYouTubeHarness();
    const { channelId } = await seedConnectedChannel(harness, [
      'https://www.googleapis.com/auth/youtube.readonly',
    ]);

    await harness.youtubeRepo.upsertVideos('ws_1', channelId, [
      {
        youtubeVideoId: 'vid_comments_ok',
        title: 'Open Discussion Video',
        description: '',
        publishedAt: new Date('2026-12-22T00:00:00Z'),
        availabilityStatus: YouTubeAvailabilityStatus.AVAILABLE,
      },
      {
        youtubeVideoId: 'vid_comments_off',
        title: 'Comments Disabled Video',
        description: '',
        publishedAt: new Date('2026-12-21T00:00:00Z'),
        availabilityStatus: YouTubeAvailabilityStatus.AVAILABLE,
      },
    ]);

    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/commentThreads')) {
        const vid = url.searchParams.get('videoId');
        if (vid === 'vid_comments_off') {
          return jsonResponse(
            { error: { errors: [{ reason: 'commentsDisabled' }] } },
            403,
          );
        }
        return jsonResponse({
          items: [
            {
              id: 'thread_1',
              snippet: {
                videoId: 'vid_comments_ok',
                totalReplyCount: 2,
                topLevelComment: {
                  id: 'c_top_1',
                  snippet: {
                    textDisplay: 'Great Docker tutorial!',
                    authorDisplayName: 'Omar',
                    likeCount: 14,
                    publishedAt: '2026-12-22T10:00:00Z',
                  },
                },
              },
              replies: {
                comments: [
                  {
                    id: 'c_reply_1',
                    snippet: {
                      textDisplay: 'Thank you!',
                      authorDisplayName: 'Channel Owner',
                      likeCount: 3,
                      publishedAt: '2026-12-22T11:00:00Z',
                    },
                  },
                ],
              },
            },
          ],
        });
      }
      if (url.pathname.endsWith('/comments')) {
        return jsonResponse({
          items: [
            {
              id: 'c_reply_1',
              snippet: {
                textDisplay: 'Thank you!',
                authorDisplayName: 'Channel Owner',
                likeCount: 3,
                publishedAt: '2026-12-22T11:00:00Z',
              },
            },
            {
              id: 'c_reply_2',
              snippet: {
                textDisplay: 'Will you cover Phase 3 next?',
                authorDisplayName: 'Sara',
                likeCount: 5,
                publishedAt: '2026-12-22T12:00:00Z',
              },
            },
          ],
        });
      }
      return jsonResponse({}, 404);
    });

    const oauth = new YouTubeOAuthService({
      youtubeRepo: harness.youtubeRepo,
      auditRepo: harness.auditRepo,
      fetchFn: mockFetch,
    });
    const quota = new YouTubeQuotaService({
      youtubeRepo: harness.youtubeRepo,
      workspaceRepo: harness.workspaceRepo,
    });
    const syncService = new YouTubeSyncService({
      youtubeRepo: harness.youtubeRepo,
      dataApi: new YouTubeDataApiClient({
        oauthService: oauth,
        quotaService: quota,
        fetchFn: mockFetch,
        retryOptions: { sleepFn: async () => {} },
      }),
      analyticsApi: new YouTubeAnalyticsApiClient({
        oauthService: oauth,
        quotaService: quota,
        fetchFn: mockFetch,
      }),
    });

    const res = await syncService.syncComments({
      workspaceId: 'ws_1',
      channelId,
    });

    // 1 top-level + 2 deduplicated replies = 3 comments, commentsDisabled video skipped cleanly!
    expect(res.itemsProcessed).toBe(3);
    expect(res.checkpoint?.videosWithDisabledComments).toBe(1);

    const listed = await harness.youtubeRepo.listCommentsWithReplies({
      workspaceId: 'ws_1',
      channelId,
    });
    expect(listed.total).toBe(1);
    expect(listed.comments[0].replies).toHaveLength(2);
  });
});
