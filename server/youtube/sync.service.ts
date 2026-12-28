import {
  YouTubeAvailabilityStatus,
  YouTubeChannelConnectionStatus,
  YouTubeSyncMode,
} from '@prisma/client';
import { getRuntimeConfig } from '../config/env.ts';
import {
  youtubeRepository,
  type YouTubeChannelDto,
  type YouTubeRepository,
} from '../repositories/youtube.repository.ts';
import {
  youtubeAnalyticsApiClient,
  type YouTubeAnalyticsApiClient,
} from './analytics-api.client.ts';
import { parseIso8601DurationToSeconds } from './config.ts';
import {
  youtubeDataApiClient,
  type YouTubeApiRequestContext,
  type YouTubeDataApiClient,
  type YouTubeVideoApiItem,
} from './data-api.client.ts';
import { YouTubeApiError, YouTubeOAuthError } from './errors.ts';

export interface SyncExecutionResult {
  itemsProcessed: number;
  quotaUnitsUsed: number;
  checkpoint?: Record<string, unknown>;
}

export interface YouTubeSyncServiceDeps {
  youtubeRepo?: YouTubeRepository;
  dataApi?: YouTubeDataApiClient;
  analyticsApi?: YouTubeAnalyticsApiClient;
  nowFn?: () => Date;
}

function parseBigIntOrNull(raw: string | undefined): bigint | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (/^\d+$/.test(raw.trim())) {
    return BigInt(raw.trim());
  }
  return null;
}

function parseBigIntOrZero(raw: string | undefined): bigint {
  return parseBigIntOrNull(raw) ?? 0n;
}

function parseIntOrZero(raw: string | number | undefined): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : 0;
}

function pickBestVideoThumbnail(item: YouTubeVideoApiItem): string | null {
  const t = item.snippet?.thumbnails;
  return (
    t?.maxres?.url ||
    t?.standard?.url ||
    t?.high?.url ||
    t?.medium?.url ||
    t?.default?.url ||
    null
  );
}

function formatUtcDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function getDefaultAnalyticsRange(now: Date = new Date()): {
  startDate: string;
  endDate: string;
} {
  // YouTube Analytics typically trails by ~1–2 days; end at yesterday UTC and span 28 days
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
  const start = new Date(end.getTime() - 27 * 86_400_000);
  return {
    startDate: formatUtcDateOnly(start),
    endDate: formatUtcDateOnly(end),
  };
}

/**
 * Orchestrates workspace-scoped YouTube channel, video, analytics, and read-only comment syncs.
 * Uses uploadsPlaylistId + playlistItems.list + batched videos.list (50 IDs/call) for minimal quota cost.
 */
export class YouTubeSyncService {
  private readonly youtubeRepo: YouTubeRepository;
  private readonly dataApi: YouTubeDataApiClient;
  private readonly analyticsApi: YouTubeAnalyticsApiClient;
  private readonly nowFn: () => Date;

  constructor(deps: YouTubeSyncServiceDeps = {}) {
    this.youtubeRepo = deps.youtubeRepo ?? youtubeRepository;
    this.dataApi = deps.dataApi ?? youtubeDataApiClient;
    this.analyticsApi = deps.analyticsApi ?? youtubeAnalyticsApiClient;
    this.nowFn = deps.nowFn ?? (() => new Date());
  }

  private async requireConnectedChannel(
    workspaceId: string,
    channelId: string,
  ): Promise<{ channel: YouTubeChannelDto; ctx: YouTubeApiRequestContext }> {
    const channel = await this.youtubeRepo.getChannelById(workspaceId, channelId);
    if (!channel) {
      throw new YouTubeOAuthError(
        'CHANNEL_NOT_FOUND',
        'YouTube channel was not found in this workspace.',
        'not_found',
        404,
      );
    }
    if (channel.connectionStatus !== YouTubeChannelConnectionStatus.CONNECTED) {
      throw new YouTubeOAuthError(
        'CHANNEL_NOT_CONNECTED',
        `Channel is currently ${channel.connectionStatus}. Reconnect before syncing.`,
        'token_revoked',
        409,
      );
    }
    return {
      channel,
      ctx: {
        workspaceId,
        accountId: channel.accountId,
        channelId: channel.id,
      },
    };
  }

  async syncChannel(params: {
    workspaceId: string;
    channelId: string;
    syncJobId?: string;
  }): Promise<SyncExecutionResult> {
    const { channel, ctx } = await this.requireConnectedChannel(params.workspaceId, params.channelId);
    const { channel: apiChannel, quotaUnitsUsed } = await this.dataApi.fetchChannelById(
      ctx,
      channel.youtubeChannelId,
    );

    if (!apiChannel) {
      throw new YouTubeApiError({
        message: 'YouTube channel could not be found via Data API.',
        code: 'YOUTUBE_CHANNEL_NOT_FOUND',
        category: 'not_found',
        httpStatus: 404,
        retryable: false,
      });
    }

    const thumb =
      apiChannel.snippet?.thumbnails?.high?.url ||
      apiChannel.snippet?.thumbnails?.medium?.url ||
      apiChannel.snippet?.thumbnails?.default?.url ||
      channel.thumbnailUrl;
    const customUrl = apiChannel.snippet?.customUrl ?? channel.customUrl;

    await this.youtubeRepo.upsertChannel({
      workspaceId: params.workspaceId,
      accountId: channel.accountId,
      youtubeChannelId: apiChannel.id,
      title: apiChannel.snippet?.title || channel.title,
      description: apiChannel.snippet?.description ?? channel.description,
      handle: customUrl,
      customUrl,
      thumbnailUrl: thumb,
      publishedAt: apiChannel.snippet?.publishedAt
        ? new Date(apiChannel.snippet.publishedAt)
        : channel.publishedAt
          ? new Date(channel.publishedAt)
          : null,
      country: apiChannel.snippet?.country ?? channel.country,
      uploadsPlaylistId:
        apiChannel.contentDetails?.relatedPlaylists?.uploads ?? channel.uploadsPlaylistId,
      subscriberCount: parseBigIntOrZero(apiChannel.statistics?.subscriberCount),
      hiddenSubscriberCount: Boolean(apiChannel.statistics?.hiddenSubscriberCount),
      videoCount: parseIntOrZero(apiChannel.statistics?.videoCount),
      viewCount: parseBigIntOrZero(apiChannel.statistics?.viewCount),
      etag: apiChannel.etag ?? null,
      markSynced: true,
    });

    return {
      itemsProcessed: 1,
      quotaUnitsUsed,
      checkpoint: { youtubeChannelId: apiChannel.id },
    };
  }

  /**
   * Synchronizes videos via uploadsPlaylistId -> playlistItems.list (1 unit/page) + batched videos.list (50 IDs = 1 unit).
   * Supports INITIAL full paginated scan and INCREMENTAL scan stopping after previously synced watermark.
   * Marks missing/deleted playlist entries cleanly as DELETED or UNAVAILABLE.
   */
  async syncVideos(params: {
    workspaceId: string;
    channelId: string;
    mode: YouTubeSyncMode;
    maxPages?: number;
    startPageToken?: string | null;
    syncJobId?: string;
  }): Promise<SyncExecutionResult> {
    let { channel, ctx } = await this.requireConnectedChannel(params.workspaceId, params.channelId);
    let totalQuotaUnits = 0;

    // Ensure uploadsPlaylistId is populated before scanning videos
    if (!channel.uploadsPlaylistId) {
      const chRes = await this.syncChannel({
        workspaceId: params.workspaceId,
        channelId: params.channelId,
      });
      totalQuotaUnits += chRes.quotaUnitsUsed;
      const refreshed = await this.youtubeRepo.getChannelById(params.workspaceId, params.channelId);
      if (!refreshed?.uploadsPlaylistId) {
        return { itemsProcessed: 0, quotaUnitsUsed: totalQuotaUnits };
      }
      channel = refreshed;
    }

    // Determine incremental watermark from the most recently published synced video (24h overlap for stat refreshes)
    let incrementalCutoffMs: number | null = null;
    if (params.mode === YouTubeSyncMode.INCREMENTAL) {
      const latest = await this.youtubeRepo.listVideos({
        workspaceId: params.workspaceId,
        channelId: params.channelId,
        sort: 'publishedAt',
        limit: 1,
        offset: 0,
      });
      const latestPublished = latest.videos[0]?.publishedAt;
      if (latestPublished) {
        incrementalCutoffMs = new Date(latestPublished).getTime() - 24 * 3600 * 1000;
      }
    }

    const maxPages = Math.min(Math.max(params.maxPages ?? 20, 1), 100);
    let pageToken: string | undefined = params.startPageToken || undefined;
    let pagesProcessed = 0;
    let itemsProcessed = 0;
    let newestPublishedAt: Date | null = null;
    let reachedIncrementalCutoff = false;

    while (pagesProcessed < maxPages) {
      const page = await this.dataApi.fetchPlaylistItemsPage(
        ctx,
        channel.uploadsPlaylistId!,
        pageToken,
        50,
      );
      totalQuotaUnits += page.quotaUnitsUsed;
      pagesProcessed += 1;

      const candidateIds: string[] = [];
      const playlistTitleMap = new Map<string, string>();
      const playlistPublishedMap = new Map<string, Date | null>();

      for (const item of page.items) {
        const videoId = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
        if (!videoId) continue;

        const pubIso = item.contentDetails?.videoPublishedAt || item.snippet?.publishedAt;
        const pubDate = pubIso ? new Date(pubIso) : null;
        if (pubDate && (!newestPublishedAt || pubDate.getTime() > newestPublishedAt.getTime())) {
          newestPublishedAt = pubDate;
        }

        if (
          incrementalCutoffMs !== null &&
          pubDate &&
          pubDate.getTime() < incrementalCutoffMs
        ) {
          reachedIncrementalCutoff = true;
        }

        candidateIds.push(videoId);
        playlistTitleMap.set(videoId, item.snippet?.title || '');
        playlistPublishedMap.set(videoId, pubDate);
      }

      if (candidateIds.length > 0) {
        const batch = await this.dataApi.fetchVideosBatch(ctx, candidateIds);
        totalQuotaUnits += batch.quotaUnitsUsed;

        const returnedMap = new Map<string, YouTubeVideoApiItem>();
        for (const v of batch.items) {
          returnedMap.set(v.id, v);
        }

        const upserts: Array<{
          youtubeVideoId: string;
          title: string;
          description: string;
          thumbnailUrl: string | null;
          publishedAt: Date | null;
          durationIso: string | null;
          durationSec: number | null;
          categoryId: string | null;
          tags: string[];
          privacyStatus: string | null;
          viewCount: bigint | null;
          likeCount: bigint | null;
          commentCount: bigint | null;
          availabilityStatus: YouTubeAvailabilityStatus;
          etag: string | null;
        }> = [];
        const missingIds: string[] = [];

        for (const ytId of candidateIds) {
          const apiVideo = returnedMap.get(ytId);
          if (!apiVideo) {
            missingIds.push(ytId);
            const plTitle = (playlistTitleMap.get(ytId) || '').toLowerCase();
            const status =
              plTitle === 'deleted video'
                ? YouTubeAvailabilityStatus.DELETED
                : YouTubeAvailabilityStatus.UNAVAILABLE;
            upserts.push({
              youtubeVideoId: ytId,
              title: playlistTitleMap.get(ytId) || 'Unavailable Video',
              description: '',
              thumbnailUrl: null,
              publishedAt: playlistPublishedMap.get(ytId) ?? null,
              durationIso: null,
              durationSec: null,
              categoryId: null,
              tags: [],
              privacyStatus: null,
              viewCount: null,
              likeCount: null,
              commentCount: null,
              availabilityStatus: status,
              etag: null,
            });
            continue;
          }

          const durationIso = apiVideo.contentDetails?.duration ?? null;
          upserts.push({
            youtubeVideoId: apiVideo.id,
            title: apiVideo.snippet?.title || 'Untitled Video',
            description: apiVideo.snippet?.description || '',
            thumbnailUrl: pickBestVideoThumbnail(apiVideo),
            publishedAt: apiVideo.snippet?.publishedAt
              ? new Date(apiVideo.snippet.publishedAt)
              : playlistPublishedMap.get(ytId) ?? null,
            durationIso,
            durationSec: parseIso8601DurationToSeconds(durationIso),
            categoryId: apiVideo.snippet?.categoryId ?? null,
            tags: Array.isArray(apiVideo.snippet?.tags) ? apiVideo.snippet.tags.slice(0, 50) : [],
            privacyStatus: apiVideo.status?.privacyStatus ?? null,
            viewCount: parseBigIntOrNull(apiVideo.statistics?.viewCount),
            likeCount: parseBigIntOrNull(apiVideo.statistics?.likeCount),
            commentCount: parseBigIntOrNull(apiVideo.statistics?.commentCount),
            availabilityStatus:
              apiVideo.status?.uploadStatus === 'deleted'
                ? YouTubeAvailabilityStatus.DELETED
                : YouTubeAvailabilityStatus.AVAILABLE,
            etag: apiVideo.etag ?? null,
          });
        }

        itemsProcessed += await this.youtubeRepo.upsertVideos(
          params.workspaceId,
          params.channelId,
          upserts,
        );

        if (missingIds.length > 0) {
          await this.youtubeRepo.markMissingVideosUnavailable(
            params.workspaceId,
            params.channelId,
            missingIds,
            YouTubeAvailabilityStatus.UNAVAILABLE,
          );
        }
      }

      if (params.syncJobId) {
        await this.youtubeRepo.updateSyncJob(params.syncJobId, {
          itemsProcessed,
          quotaUnitsUsed: totalQuotaUnits,
          checkpointJson: {
            pagesProcessed,
            nextPageToken: page.nextPageToken,
            reachedIncrementalCutoff,
          },
        });
      }

      if (!page.nextPageToken || reachedIncrementalCutoff) {
        pageToken = undefined;
        break;
      }
      pageToken = page.nextPageToken;
    }

    const now = this.nowFn();
    await this.youtubeRepo.updateChannelSyncCheckpoints(params.workspaceId, params.channelId, {
      videoSyncCursor: pageToken ?? null,
      ...(newestPublishedAt ? { lastVideoPublishedAt: newestPublishedAt } : {}),
      lastSyncedAt: now,
      lastSuccessfulSyncAt: now,
      lastSyncErrorCode: null,
    });

    return {
      itemsProcessed,
      quotaUnitsUsed: totalQuotaUnits,
      checkpoint: {
        pagesProcessed,
        nextPageToken: pageToken ?? null,
        reachedIncrementalCutoff,
      },
    };
  }

  /**
   * Synchronizes daily channel-level and video-level analytics via YouTube Analytics API v2.
   * Uses idempotent upserts keyed on (channelId, metricDate) and (videoId, metricDate)
   * so historical re-syncs cleanly update records without duplicating dates.
   */
  async syncAnalytics(params: {
    workspaceId: string;
    channelId: string;
    startDate?: string;
    endDate?: string;
    includeMonetary?: boolean;
    syncJobId?: string;
  }): Promise<SyncExecutionResult> {
    const { channel, ctx } = await this.requireConnectedChannel(params.workspaceId, params.channelId);
    const defaultRange = getDefaultAnalyticsRange(this.nowFn());
    const startDate = params.startDate || defaultRange.startDate;
    const endDate = params.endDate || defaultRange.endDate;
    const includeMonetary =
      params.includeMonetary !== undefined
        ? params.includeMonetary
        : getRuntimeConfig().youtubeEnableMonetaryScope;

    const dailyRows = await this.analyticsApi.fetchDailyChannelReport(ctx, {
      youtubeChannelId: channel.youtubeChannelId,
      startDate,
      endDate,
      includeMonetary,
    });

    const dailyUpserted = await this.youtubeRepo.upsertChannelAnalyticsDaily(
      params.workspaceId,
      params.channelId,
      dailyRows,
    );

    const videoMetrics = await this.analyticsApi.fetchVideoPerformanceReport(ctx, {
      youtubeChannelId: channel.youtubeChannelId,
      startDate,
      endDate,
      includeMonetary,
      maxResults: 50,
    });

    let videoRowsUpserted = 0;
    if (videoMetrics.length > 0) {
      const idMap = await this.youtubeRepo.getVideoIdMapByYouTubeIds(
        params.workspaceId,
        params.channelId,
        videoMetrics.map((v) => v.youtubeVideoId),
      );

      const toUpsert = videoMetrics
        .filter((v) => idMap.has(v.youtubeVideoId))
        .map((v) => ({
          videoId: idMap.get(v.youtubeVideoId)!,
          metricDate: endDate,
          views: v.views,
          estimatedMinutesWatched: v.estimatedMinutesWatched,
          averageViewDurationSec: v.averageViewDurationSec,
          averageViewPercentage: v.averageViewPercentage,
          subscribersGained: v.subscribersGained,
          subscribersLost: v.subscribersLost,
          estimatedRevenueUsd: v.estimatedRevenueUsd,
          revenueAvailability: v.revenueAvailability,
          metricAvailability: v.metricAvailability,
        }));

      videoRowsUpserted = await this.youtubeRepo.upsertVideoAnalyticsDaily(
        params.workspaceId,
        params.channelId,
        toUpsert,
      );
    }

    const now = this.nowFn();
    await this.youtubeRepo.updateChannelSyncCheckpoints(params.workspaceId, params.channelId, {
      analyticsSyncedAt: now,
      lastSyncedAt: now,
      lastSuccessfulSyncAt: now,
      lastSyncErrorCode: null,
    });

    const itemsProcessed = dailyUpserted + videoRowsUpserted;
    if (params.syncJobId) {
      await this.youtubeRepo.updateSyncJob(params.syncJobId, {
        itemsProcessed,
        quotaUnitsUsed: 0,
        checkpointJson: { startDate, endDate, dailyUpserted, videoRowsUpserted },
      });
    }

    return {
      itemsProcessed,
      quotaUnitsUsed: 0, // Analytics API v2 uses its own separate query pool
      checkpoint: { startDate, endDate, dailyUpserted, videoRowsUpserted },
    };
  }

  /**
   * Read-only comment & reply synchronization.
   * Paginates commentThreads.list and fetches additional replies via comments.list when needed.
   * Gracefully handles disabled comments (403 commentsDisabled) and unavailable videos (404).
   * Strictly read-only: no reply, posting, editing, deletion, or moderation operations exist.
   */
  async syncComments(params: {
    workspaceId: string;
    channelId: string;
    videoId?: string;
    maxVideos?: number;
    maxPagesPerVideo?: number;
    syncJobId?: string;
  }): Promise<SyncExecutionResult> {
    const { ctx } = await this.requireConnectedChannel(params.workspaceId, params.channelId);

    let targets: Array<{ id: string; youtubeVideoId: string; title: string }> = [];
    if (params.videoId) {
      const video = await this.youtubeRepo.getVideoById(params.workspaceId, params.videoId);
      if (!video || video.channelId !== params.channelId) {
        throw new YouTubeOAuthError(
          'VIDEO_NOT_FOUND',
          'Target video was not found in this channel.',
          'not_found',
          404,
        );
      }
      targets = [{ id: video.id, youtubeVideoId: video.youtubeVideoId, title: video.title }];
    } else {
      targets = await this.youtubeRepo.listRecentAvailableVideosForChannel(
        params.workspaceId,
        params.channelId,
        Math.min(Math.max(params.maxVideos ?? 10, 1), 30),
      );
    }

    const maxPagesPerVideo = Math.min(Math.max(params.maxPagesPerVideo ?? 3, 1), 20);
    let totalQuotaUnits = 0;
    let totalCommentsProcessed = 0;
    let videosWithDisabledComments = 0;

    for (const target of targets) {
      let pageToken: string | undefined;
      let pageCount = 0;

      while (pageCount < maxPagesPerVideo) {
        try {
          const page = await this.dataApi.fetchCommentThreadsPage(
            ctx,
            target.youtubeVideoId,
            pageToken,
            50,
          );
          totalQuotaUnits += page.quotaUnitsUsed;
          pageCount += 1;

          const records: Array<{
            youtubeCommentId: string;
            youtubeThreadId: string | null;
            parentYoutubeCommentId: string | null;
            isReply: boolean;
            textDisplay: string;
            textOriginal: string | null;
            authorDisplayName: string | null;
            authorChannelId: string | null;
            authorProfileImageUrl: string | null;
            likeCount: number;
            totalReplyCount: number;
            publishedAt: Date | null;
            updatedAtRemote: Date | null;
            availabilityStatus: YouTubeAvailabilityStatus;
          }> = [];

          for (const thread of page.items) {
            const top = thread.snippet?.topLevelComment;
            if (!top?.id) continue;

            const totalReplyCount = parseIntOrZero(thread.snippet?.totalReplyCount);
            records.push({
              youtubeCommentId: top.id,
              youtubeThreadId: thread.id,
              parentYoutubeCommentId: null,
              isReply: false,
              textDisplay: top.snippet?.textDisplay || top.snippet?.textOriginal || '',
              textOriginal: top.snippet?.textOriginal ?? null,
              authorDisplayName: top.snippet?.authorDisplayName ?? null,
              authorChannelId: top.snippet?.authorChannelId?.value ?? null,
              authorProfileImageUrl: top.snippet?.authorProfileImageUrl ?? null,
              likeCount: parseIntOrZero(top.snippet?.likeCount),
              totalReplyCount,
              publishedAt: top.snippet?.publishedAt ? new Date(top.snippet.publishedAt) : null,
              updatedAtRemote: top.snippet?.updatedAt ? new Date(top.snippet.updatedAt) : null,
              availabilityStatus: YouTubeAvailabilityStatus.AVAILABLE,
            });

            const inlineReplies = thread.replies?.comments ?? [];
            for (const reply of inlineReplies) {
              if (!reply.id) continue;
              records.push({
                youtubeCommentId: reply.id,
                youtubeThreadId: thread.id,
                parentYoutubeCommentId: top.id,
                isReply: true,
                textDisplay: reply.snippet?.textDisplay || reply.snippet?.textOriginal || '',
                textOriginal: reply.snippet?.textOriginal ?? null,
                authorDisplayName: reply.snippet?.authorDisplayName ?? null,
                authorChannelId: reply.snippet?.authorChannelId?.value ?? null,
                authorProfileImageUrl: reply.snippet?.authorProfileImageUrl ?? null,
                likeCount: parseIntOrZero(reply.snippet?.likeCount),
                totalReplyCount: 0,
                publishedAt: reply.snippet?.publishedAt ? new Date(reply.snippet.publishedAt) : null,
                updatedAtRemote: reply.snippet?.updatedAt ? new Date(reply.snippet.updatedAt) : null,
                availabilityStatus: YouTubeAvailabilityStatus.AVAILABLE,
              });
            }

            // If thread has more replies than returned inline, paginate comments.list (read-only)
            if (totalReplyCount > inlineReplies.length) {
              let replyPageToken: string | undefined;
              let replyPages = 0;
              while (replyPages < 3) {
                const replyPage = await this.dataApi.fetchCommentRepliesPage(
                  ctx,
                  top.id,
                  replyPageToken,
                  50,
                );
                totalQuotaUnits += replyPage.quotaUnitsUsed;
                replyPages += 1;

                for (const reply of replyPage.items) {
                  if (!reply.id) continue;
                  records.push({
                    youtubeCommentId: reply.id,
                    youtubeThreadId: thread.id,
                    parentYoutubeCommentId: top.id,
                    isReply: true,
                    textDisplay: reply.snippet?.textDisplay || reply.snippet?.textOriginal || '',
                    textOriginal: reply.snippet?.textOriginal ?? null,
                    authorDisplayName: reply.snippet?.authorDisplayName ?? null,
                    authorChannelId: reply.snippet?.authorChannelId?.value ?? null,
                    authorProfileImageUrl: reply.snippet?.authorProfileImageUrl ?? null,
                    likeCount: parseIntOrZero(reply.snippet?.likeCount),
                    totalReplyCount: 0,
                    publishedAt: reply.snippet?.publishedAt ? new Date(reply.snippet.publishedAt) : null,
                    updatedAtRemote: reply.snippet?.updatedAt
                      ? new Date(reply.snippet.updatedAt)
                      : null,
                    availabilityStatus: YouTubeAvailabilityStatus.AVAILABLE,
                  });
                }

                if (!replyPage.nextPageToken) break;
                replyPageToken = replyPage.nextPageToken;
              }
            }
          }

          if (records.length > 0) {
            // Deduplicate by youtubeCommentId in case inline replies overlap with comments.list
            const uniqueRecords = Array.from(
              new Map(records.map((r) => [r.youtubeCommentId, r])).values(),
            );
            totalCommentsProcessed += await this.youtubeRepo.upsertComments(
              params.workspaceId,
              params.channelId,
              target.id,
              uniqueRecords,
            );
          }

          if (!page.nextPageToken) break;
          pageToken = page.nextPageToken;
        } catch (error) {
          if (
            error instanceof YouTubeApiError &&
            (error.category === 'comments_disabled' || error.category === 'not_found')
          ) {
            videosWithDisabledComments += 1;
            break;
          }
          throw error;
        }
      }

      if (params.syncJobId) {
        await this.youtubeRepo.updateSyncJob(params.syncJobId, {
          itemsProcessed: totalCommentsProcessed,
          quotaUnitsUsed: totalQuotaUnits,
          checkpointJson: {
            lastVideoId: target.id,
            videosWithDisabledComments,
          },
        });
      }
    }

    const now = this.nowFn();
    await this.youtubeRepo.updateChannelSyncCheckpoints(params.workspaceId, params.channelId, {
      commentsSyncedAt: now,
      lastSyncedAt: now,
      lastSuccessfulSyncAt: now,
      lastSyncErrorCode: null,
    });

    return {
      itemsProcessed: totalCommentsProcessed,
      quotaUnitsUsed: totalQuotaUnits,
      checkpoint: {
        videosScanned: targets.length,
        videosWithDisabledComments,
      },
    };
  }
}

export const youtubeSyncService = new YouTubeSyncService();
