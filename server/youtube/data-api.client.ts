import {
  getNextPacificQuotaResetIso,
  YOUTUBE_API_BASES,
  type YouTubeQuotaOperation,
} from './config.ts';
import {
  classifyGoogleApiError,
  YouTubeBaseError,
  YouTubeQuotaExhaustedError,
  YouTubeTokenRevokedError,
} from './errors.ts';
import { youtubeOAuthService, type YouTubeOAuthService } from './oauth.service.ts';
import {
  executeWithRetry,
  youtubeQuotaService,
  type RetryOptions,
  type YouTubeQuotaService,
} from './quota.service.ts';

export interface YouTubeApiRequestContext {
  workspaceId: string;
  accountId?: string | null;
  channelId?: string | null;
  publicApiKey?: string | null;
}

export interface YouTubeChannelApiItem {
  id: string;
  etag?: string;
  snippet?: {
    title?: string;
    description?: string;
    customUrl?: string;
    publishedAt?: string;
    country?: string;
    thumbnails?: {
      high?: { url?: string };
      medium?: { url?: string };
      default?: { url?: string };
    };
  };
  contentDetails?: {
    relatedPlaylists?: {
      uploads?: string;
    };
  };
  statistics?: {
    subscriberCount?: string;
    hiddenSubscriberCount?: boolean;
    videoCount?: string;
    viewCount?: string;
  };
}

export interface YouTubePlaylistItemApi {
  id?: string;
  snippet?: {
    title?: string;
    description?: string;
    publishedAt?: string;
    resourceId?: {
      kind?: string;
      videoId?: string;
    };
  };
  contentDetails?: {
    videoId?: string;
    videoPublishedAt?: string;
  };
}

export interface YouTubeVideoApiItem {
  id: string;
  etag?: string;
  snippet?: {
    title?: string;
    description?: string;
    publishedAt?: string;
    categoryId?: string;
    tags?: string[];
    thumbnails?: {
      maxres?: { url?: string };
      standard?: { url?: string };
      high?: { url?: string };
      medium?: { url?: string };
      default?: { url?: string };
    };
  };
  contentDetails?: {
    duration?: string;
  };
  statistics?: {
    viewCount?: string;
    likeCount?: string;
    commentCount?: string;
  };
  status?: {
    privacyStatus?: string;
    uploadStatus?: string;
  };
}

export interface YouTubeCommentSnippetApi {
  textDisplay?: string;
  textOriginal?: string;
  authorDisplayName?: string;
  authorChannelId?: { value?: string };
  authorProfileImageUrl?: string;
  likeCount?: number;
  publishedAt?: string;
  updatedAt?: string;
  parentId?: string;
}

export interface YouTubeCommentApiItem {
  id: string;
  snippet?: YouTubeCommentSnippetApi;
}

export interface YouTubeCommentThreadApiItem {
  id: string;
  snippet?: {
    videoId?: string;
    totalReplyCount?: number;
    topLevelComment?: YouTubeCommentApiItem;
  };
  replies?: {
    comments?: YouTubeCommentApiItem[];
  };
}

export interface YouTubeDataApiClientDeps {
  oauthService?: YouTubeOAuthService;
  quotaService?: YouTubeQuotaService;
  fetchFn?: typeof fetch;
  retryOptions?: RetryOptions;
  nowFn?: () => Date;
}

function extractGoogleErrorReason(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const err = (payload as { error?: { errors?: Array<{ reason?: string }>; status?: string } }).error;
  const firstReason = err?.errors?.[0]?.reason;
  if (typeof firstReason === 'string' && firstReason.trim().length > 0) {
    return firstReason.trim();
  }
  if (typeof err?.status === 'string' && err.status.trim().length > 0) {
    return err.status.trim();
  }
  return undefined;
}

function parseRetryAfterHeader(res: Response): number | undefined {
  const raw = res.headers?.get?.('retry-after');
  if (!raw) return undefined;
  const sec = Number(raw);
  return Number.isFinite(sec) && sec > 0 ? Math.min(sec, 60) : undefined;
}

/**
 * Strictly read-only YouTube Data API v3 client.
 * Enforces centralized pre-execution quota guards, Pacific Time ledger tracking,
 * automatic OAuth token refresh on 401, and exponential backoff on rate limits / 5xx.
 */
export class YouTubeDataApiClient {
  private readonly oauthService: YouTubeOAuthService;
  private readonly quotaService: YouTubeQuotaService;
  private readonly fetchFn: typeof fetch;
  private readonly retryOptions: RetryOptions;
  private readonly nowFn: () => Date;

  constructor(deps: YouTubeDataApiClientDeps = {}) {
    this.oauthService = deps.oauthService ?? youtubeOAuthService;
    this.quotaService = deps.quotaService ?? youtubeQuotaService;
    this.fetchFn = deps.fetchFn ?? fetch;
    this.retryOptions = deps.retryOptions ?? {};
    this.nowFn = deps.nowFn ?? (() => new Date());
  }

  private async requestJson<T>(params: {
    ctx: YouTubeApiRequestContext;
    operation: YouTubeQuotaOperation;
    path: string;
    query: Record<string, string | undefined>;
  }): Promise<{ data: T; quotaUnitsUsed: number }> {
    let totalQuotaUnitsUsed = 0;

    const data = await executeWithRetry<T>(async () => {
      // 1. Pre-execution quota hard-stop guard (throws before any HTTP call)
      await this.quotaService.assertCanConsume(
        params.ctx.workspaceId,
        params.operation,
        params.ctx.channelId ?? null,
      );

      const url = new URL(`${YOUTUBE_API_BASES.DATA_V3}${params.path}`);
      for (const [k, v] of Object.entries(params.query)) {
        if (v !== undefined && v !== '') {
          url.searchParams.set(k, v);
        }
      }

      const executeHttp = async (forceRefresh: boolean): Promise<Response> => {
        if (params.ctx.accountId) {
          const { accessToken } = await this.oauthService.getValidAccessToken(
            params.ctx.workspaceId,
            params.ctx.accountId,
            { forceRefresh },
          );
          return this.fetchFn(url.toString(), {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              Accept: 'application/json',
            },
          });
        }
        const apiKey = params.ctx.publicApiKey?.trim() || process.env.YOUTUBE_DATA_API_KEY?.trim();
        if (!apiKey) {
          throw new YouTubeBaseError({
            message:
              'No connected YouTube OAuth account or YOUTUBE_DATA_API_KEY is available to query the official YouTube Data API v3.',
            code: 'YOUTUBE_PUBLIC_API_UNAVAILABLE',
            category: 'config_missing',
            httpStatus: 503,
            retryable: false,
          });
        }
        const keyUrl = new URL(url.toString());
        keyUrl.searchParams.set('key', apiKey);
        return this.fetchFn(keyUrl.toString(), {
          method: 'GET',
          headers: {
            Accept: 'application/json',
          },
        });
      };

      let res = await executeHttp(false);

      // Single forced token refresh retry on 401 before failing (OAuth mode only)
      if (res.status === 401 && params.ctx.accountId) {
        const units = await this.quotaService.recordCall({
          workspaceId: params.ctx.workspaceId,
          channelId: params.ctx.channelId ?? null,
          operation: params.operation,
          status: 'FAILED',
          httpStatus: 401,
          errorReason: 'unauthorized_refresh_retry',
        });
        totalQuotaUnitsUsed += units;

        await this.quotaService.assertCanConsume(
          params.ctx.workspaceId,
          params.operation,
          params.ctx.channelId ?? null,
        );
        res = await executeHttp(true);
      }

      if (res.ok) {
        const units = await this.quotaService.recordCall({
          workspaceId: params.ctx.workspaceId,
          channelId: params.ctx.channelId ?? null,
          operation: params.operation,
          status: 'SUCCEEDED',
          httpStatus: res.status,
        });
        totalQuotaUnitsUsed += units;
        return (await res.json()) as T;
      }

      const errPayload = await res.json().catch(() => null);
      const googleReason = extractGoogleErrorReason(errPayload);
      const classified = classifyGoogleApiError({
        httpStatus: res.status,
        googleReason,
        contextLabel: `YouTube Data API (${params.operation})`,
      });

      const ledgerStatus =
        classified instanceof YouTubeQuotaExhaustedError
          ? 'QUOTA_EXCEEDED'
          : classified.category === 'rate_limited'
            ? 'RATE_LIMITED'
            : 'FAILED';

      const units = await this.quotaService.recordCall({
        workspaceId: params.ctx.workspaceId,
        channelId: params.ctx.channelId ?? null,
        operation: params.operation,
        status: ledgerStatus,
        httpStatus: res.status,
        errorReason: googleReason ?? classified.code,
      });
      totalQuotaUnitsUsed += units;

      if (classified instanceof YouTubeQuotaExhaustedError) {
        throw new YouTubeQuotaExhaustedError({
          remainingUnits: 0,
          requiredUnits: 1,
          resetAtIso: getNextPacificQuotaResetIso(this.nowFn()),
          message: classified.message,
        });
      }

      if (res.status === 401 && params.ctx.accountId) {
        throw new YouTubeTokenRevokedError(params.ctx.accountId);
      }

      if (classified.category === 'rate_limited') {
        const retryAfterSec = parseRetryAfterHeader(res);
        if (retryAfterSec !== undefined) {
          throw new YouTubeBaseError({
            message: classified.message,
            code: classified.code,
            category: 'rate_limited',
            httpStatus: 429,
            retryable: true,
          });
        }
      }

      throw classified;
    }, this.retryOptions);

    return { data, quotaUnitsUsed: totalQuotaUnitsUsed };
  }

  async fetchChannelById(
    ctx: YouTubeApiRequestContext,
    youtubeChannelId: string,
  ): Promise<{ channel: YouTubeChannelApiItem | null; quotaUnitsUsed: number }> {
    const { data, quotaUnitsUsed } = await this.requestJson<{ items?: YouTubeChannelApiItem[] }>({
      ctx,
      operation: 'channels.list',
      path: '/channels',
      query: {
        part: 'snippet,contentDetails,statistics',
        id: youtubeChannelId,
      },
    });
    return {
      channel: data.items?.[0] ?? null,
      quotaUnitsUsed,
    };
  }

  /**
   * Resolves a public YouTube channel by `@handle` using official `channels.list?forHandle=...` (1 quota unit).
   * Avoids `search.list` (100 units) entirely.
   */
  async fetchChannelByHandle(
    ctx: YouTubeApiRequestContext,
    handle: string,
  ): Promise<{ channel: YouTubeChannelApiItem | null; quotaUnitsUsed: number }> {
    const normalized = handle.startsWith('@') ? handle : `@${handle}`;
    const { data, quotaUnitsUsed } = await this.requestJson<{ items?: YouTubeChannelApiItem[] }>({
      ctx,
      operation: 'channels.list',
      path: '/channels',
      query: {
        part: 'snippet,contentDetails,statistics',
        forHandle: normalized,
      },
    });
    return {
      channel: data.items?.[0] ?? null,
      quotaUnitsUsed,
    };
  }

  async fetchPlaylistItemsPage(
    ctx: YouTubeApiRequestContext,
    playlistId: string,
    pageToken?: string,
    maxResults = 50,
  ): Promise<{
    items: YouTubePlaylistItemApi[];
    nextPageToken: string | null;
    quotaUnitsUsed: number;
  }> {
    const safeMax = Math.min(Math.max(maxResults, 1), 50);
    const { data, quotaUnitsUsed } = await this.requestJson<{
      items?: YouTubePlaylistItemApi[];
      nextPageToken?: string;
    }>({
      ctx,
      operation: 'playlistItems.list',
      path: '/playlistItems',
      query: {
        part: 'snippet,contentDetails',
        playlistId,
        maxResults: String(safeMax),
        pageToken,
      },
    });
    return {
      items: data.items ?? [],
      nextPageToken: data.nextPageToken ?? null,
      quotaUnitsUsed,
    };
  }

  async fetchVideosBatch(
    ctx: YouTubeApiRequestContext,
    youtubeVideoIds: string[],
  ): Promise<{ items: YouTubeVideoApiItem[]; quotaUnitsUsed: number }> {
    const deduped = Array.from(new Set(youtubeVideoIds.filter((id) => id.trim().length > 0))).slice(
      0,
      50,
    );
    if (deduped.length === 0) {
      return { items: [], quotaUnitsUsed: 0 };
    }
    const { data, quotaUnitsUsed } = await this.requestJson<{ items?: YouTubeVideoApiItem[] }>({
      ctx,
      operation: 'videos.list',
      path: '/videos',
      query: {
        part: 'snippet,contentDetails,statistics,status',
        id: deduped.join(','),
        maxResults: String(deduped.length),
      },
    });
    return {
      items: data.items ?? [],
      quotaUnitsUsed,
    };
  }

  async fetchCommentThreadsPage(
    ctx: YouTubeApiRequestContext,
    youtubeVideoId: string,
    pageToken?: string,
    maxResults = 50,
  ): Promise<{
    items: YouTubeCommentThreadApiItem[];
    nextPageToken: string | null;
    quotaUnitsUsed: number;
  }> {
    const safeMax = Math.min(Math.max(maxResults, 1), 100);
    const { data, quotaUnitsUsed } = await this.requestJson<{
      items?: YouTubeCommentThreadApiItem[];
      nextPageToken?: string;
    }>({
      ctx,
      operation: 'commentThreads.list',
      path: '/commentThreads',
      query: {
        part: 'snippet,replies',
        videoId: youtubeVideoId,
        order: 'time',
        textFormat: 'plainText',
        maxResults: String(safeMax),
        pageToken,
      },
    });
    return {
      items: data.items ?? [],
      nextPageToken: data.nextPageToken ?? null,
      quotaUnitsUsed,
    };
  }

  async fetchCommentRepliesPage(
    ctx: YouTubeApiRequestContext,
    parentCommentId: string,
    pageToken?: string,
    maxResults = 50,
  ): Promise<{
    items: YouTubeCommentApiItem[];
    nextPageToken: string | null;
    quotaUnitsUsed: number;
  }> {
    const safeMax = Math.min(Math.max(maxResults, 1), 100);
    const { data, quotaUnitsUsed } = await this.requestJson<{
      items?: YouTubeCommentApiItem[];
      nextPageToken?: string;
    }>({
      ctx,
      operation: 'comments.list',
      path: '/comments',
      query: {
        part: 'snippet',
        parentId: parentCommentId,
        textFormat: 'plainText',
        maxResults: String(safeMax),
        pageToken,
      },
    });
    return {
      items: data.items ?? [],
      nextPageToken: data.nextPageToken ?? null,
      quotaUnitsUsed,
    };
  }
}

export const youtubeDataApiClient = new YouTubeDataApiClient();
