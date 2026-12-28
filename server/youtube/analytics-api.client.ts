import { YouTubeMetricAvailability } from '@prisma/client';
import type { MetricAvailabilityMap } from '../repositories/youtube.repository.ts';
import { YOUTUBE_API_BASES, YOUTUBE_MONETARY_SCOPE } from './config.ts';
import {
  classifyGoogleApiError,
  YouTubeApiError,
  YouTubeTokenRevokedError,
} from './errors.ts';
import { youtubeOAuthService, type YouTubeOAuthService } from './oauth.service.ts';
import {
  executeWithRetry,
  youtubeQuotaService,
  type RetryOptions,
  type YouTubeQuotaService,
} from './quota.service.ts';
import type { YouTubeApiRequestContext } from './data-api.client.ts';

interface AnalyticsApiResponse {
  columnHeaders?: Array<{
    name: string;
    columnType?: string;
    dataType?: string;
  }>;
  rows?: Array<Array<string | number | null>>;
}

export interface ParsedChannelDailyMetricRow {
  metricDate: string;
  views: bigint | null;
  estimatedMinutesWatched: bigint | null;
  averageViewDurationSec: number | null;
  averageViewPercentage: number | null;
  subscribersGained: number | null;
  subscribersLost: number | null;
  estimatedRevenueUsd: number | null;
  revenueAvailability: YouTubeMetricAvailability;
  currencyCode: string | null;
  metricAvailability: MetricAvailabilityMap;
}

export interface ParsedVideoMetricRow {
  youtubeVideoId: string;
  views: bigint | null;
  estimatedMinutesWatched: bigint | null;
  averageViewDurationSec: number | null;
  averageViewPercentage: number | null;
  subscribersGained: number | null;
  subscribersLost: number | null;
  estimatedRevenueUsd: number | null;
  revenueAvailability: YouTubeMetricAvailability;
  metricAvailability: MetricAvailabilityMap;
}

export interface YouTubeAnalyticsApiClientDeps {
  oauthService?: YouTubeOAuthService;
  quotaService?: YouTubeQuotaService;
  fetchFn?: typeof fetch;
  retryOptions?: RetryOptions;
}

const CORE_ANALYTICS_METRICS = [
  'views',
  'estimatedMinutesWatched',
  'averageViewDuration',
  'averageViewPercentage',
  'subscribersGained',
  'subscribersLost',
] as const;

function extractGoogleErrorReason(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const err = (payload as { error?: { errors?: Array<{ reason?: string }>; status?: string } }).error;
  return err?.errors?.[0]?.reason || err?.status || undefined;
}

function parseNumericCell(
  row: Array<string | number | null>,
  index: number | undefined,
): { value: number | null; availability: YouTubeMetricAvailability } {
  if (index === undefined || index < 0 || index >= row.length) {
    return { value: null, availability: YouTubeMetricAvailability.UNAVAILABLE };
  }
  const raw = row[index];
  if (raw === null || raw === undefined || raw === '') {
    return { value: null, availability: YouTubeMetricAvailability.UNAVAILABLE };
  }
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num)) {
    return { value: null, availability: YouTubeMetricAvailability.UNAVAILABLE };
  }
  return { value: num, availability: YouTubeMetricAvailability.AVAILABLE };
}

function toBigIntOrNull(n: number | null): bigint | null {
  return n === null ? null : BigInt(Math.round(n));
}

function toIntOrNull(n: number | null): number | null {
  return n === null ? null : Math.round(n);
}

/**
 * Dedicated YouTube Analytics API v2 client (`youtubeanalytics.googleapis.com/v2/reports`).
 * Kept strictly separate from YouTube Data API v3.
 * Preserves explicit metric availability (`AVAILABLE`, `UNAVAILABLE`, `UNAUTHORIZED`)
 * and never fabricates zero values for unavailable or unauthorized metrics.
 */
export class YouTubeAnalyticsApiClient {
  private readonly oauthService: YouTubeOAuthService;
  private readonly quotaService: YouTubeQuotaService;
  private readonly fetchFn: typeof fetch;
  private readonly retryOptions: RetryOptions;

  constructor(deps: YouTubeAnalyticsApiClientDeps = {}) {
    this.oauthService = deps.oauthService ?? youtubeOAuthService;
    this.quotaService = deps.quotaService ?? youtubeQuotaService;
    this.fetchFn = deps.fetchFn ?? fetch;
    this.retryOptions = deps.retryOptions ?? {};
  }

  private async queryReports(params: {
    ctx: YouTubeApiRequestContext;
    youtubeChannelId: string;
    startDate: string;
    endDate: string;
    dimensions: string;
    metrics: string[];
    sort?: string;
    maxResults?: number;
  }): Promise<{ payload: AnalyticsApiResponse; grantedScopes: string[] }> {
    let lastScopes: string[] = [];

    const payload = await executeWithRetry<AnalyticsApiResponse>(async () => {
      const url = new URL(`${YOUTUBE_API_BASES.ANALYTICS_V2}/reports`);
      url.searchParams.set('ids', `channel==${params.youtubeChannelId}`);
      url.searchParams.set('startDate', params.startDate);
      url.searchParams.set('endDate', params.endDate);
      url.searchParams.set('dimensions', params.dimensions);
      url.searchParams.set('metrics', params.metrics.join(','));
      if (params.sort) url.searchParams.set('sort', params.sort);
      if (params.maxResults) url.searchParams.set('maxResults', String(params.maxResults));

      const executeHttp = async (forceRefresh: boolean): Promise<Response> => {
        const tokenInfo = await this.oauthService.getValidAccessToken(
          params.ctx.workspaceId,
          params.ctx.accountId,
          { forceRefresh },
        );
        lastScopes = tokenInfo.grantedScopes;
        return this.fetchFn(url.toString(), {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${tokenInfo.accessToken}`,
            Accept: 'application/json',
          },
        });
      };

      let res = await executeHttp(false);
      if (res.status === 401) {
        res = await executeHttp(true);
      }

      if (res.ok) {
        await this.quotaService.recordCall({
          workspaceId: params.ctx.workspaceId,
          channelId: params.ctx.channelId ?? null,
          operation: 'analytics.reports.query',
          status: 'SUCCEEDED',
          httpStatus: res.status,
        });
        return (await res.json()) as AnalyticsApiResponse;
      }

      const errBody = await res.json().catch(() => null);
      const googleReason = extractGoogleErrorReason(errBody);
      const classified = classifyGoogleApiError({
        httpStatus: res.status,
        googleReason,
        contextLabel: 'YouTube Analytics API v2',
      });

      await this.quotaService.recordCall({
        workspaceId: params.ctx.workspaceId,
        channelId: params.ctx.channelId ?? null,
        operation: 'analytics.reports.query',
        status: classified.category === 'rate_limited' ? 'RATE_LIMITED' : 'FAILED',
        httpStatus: res.status,
        errorReason: googleReason ?? classified.code,
      });

      if (res.status === 401) {
        throw new YouTubeTokenRevokedError(params.ctx.accountId);
      }

      throw classified;
    }, this.retryOptions);

    return { payload, grantedScopes: lastScopes };
  }

  private async queryWithMonetaryFallback(params: {
    ctx: YouTubeApiRequestContext;
    youtubeChannelId: string;
    startDate: string;
    endDate: string;
    dimensions: string;
    sort?: string;
    maxResults?: number;
    includeMonetary?: boolean;
  }): Promise<{
    payload: AnalyticsApiResponse;
    revenueDefaultAvailability: YouTubeMetricAvailability;
  }> {
    // Check currently granted OAuth scopes before requesting monetary metrics
    const { grantedScopes } = await this.oauthService.getValidAccessToken(
      params.ctx.workspaceId,
      params.ctx.accountId,
    );
    const hasMonetaryScope =
      Boolean(params.includeMonetary) && grantedScopes.includes(YOUTUBE_MONETARY_SCOPE);

    if (!hasMonetaryScope) {
      const { payload } = await this.queryReports({
        ctx: params.ctx,
        youtubeChannelId: params.youtubeChannelId,
        startDate: params.startDate,
        endDate: params.endDate,
        dimensions: params.dimensions,
        metrics: [...CORE_ANALYTICS_METRICS],
        sort: params.sort,
        maxResults: params.maxResults,
      });
      return {
        payload,
        revenueDefaultAvailability: YouTubeMetricAvailability.UNAUTHORIZED,
      };
    }

    try {
      const { payload } = await this.queryReports({
        ctx: params.ctx,
        youtubeChannelId: params.youtubeChannelId,
        startDate: params.startDate,
        endDate: params.endDate,
        dimensions: params.dimensions,
        metrics: [...CORE_ANALYTICS_METRICS, 'estimatedRevenue'],
        sort: params.sort,
        maxResults: params.maxResults,
      });
      return {
        payload,
        revenueDefaultAvailability: YouTubeMetricAvailability.UNAVAILABLE,
      };
    } catch (error) {
      // If YouTube denies monetary access (e.g., channel not monetized or scope rejected),
      // retry cleanly without estimatedRevenue and mark revenue explicitly UNAUTHORIZED.
      if (
        error instanceof YouTubeApiError &&
        (error.category === 'unauthorized_scope' || error.httpStatus === 403)
      ) {
        const { payload } = await this.queryReports({
          ctx: params.ctx,
          youtubeChannelId: params.youtubeChannelId,
          startDate: params.startDate,
          endDate: params.endDate,
          dimensions: params.dimensions,
          metrics: [...CORE_ANALYTICS_METRICS],
          sort: params.sort,
          maxResults: params.maxResults,
        });
        return {
          payload,
          revenueDefaultAvailability: YouTubeMetricAvailability.UNAUTHORIZED,
        };
      }
      throw error;
    }
  }

  private buildHeaderIndex(headers: AnalyticsApiResponse['columnHeaders']): Map<string, number> {
    const map = new Map<string, number>();
    (headers ?? []).forEach((h, idx) => {
      if (h && typeof h.name === 'string') {
        map.set(h.name, idx);
      }
    });
    return map;
  }

  private parseRowMetrics(
    row: Array<string | number | null>,
    headerIdx: Map<string, number>,
    revenueDefaultAvailability: YouTubeMetricAvailability,
  ) {
    const views = parseNumericCell(row, headerIdx.get('views'));
    const minutes = parseNumericCell(row, headerIdx.get('estimatedMinutesWatched'));
    const avgDur = parseNumericCell(row, headerIdx.get('averageViewDuration'));
    const avgPct = parseNumericCell(row, headerIdx.get('averageViewPercentage'));
    const subsGained = parseNumericCell(row, headerIdx.get('subscribersGained'));
    const subsLost = parseNumericCell(row, headerIdx.get('subscribersLost'));

    const revIdx = headerIdx.get('estimatedRevenue');
    let revValue: number | null = null;
    let revAvailability: YouTubeMetricAvailability = revenueDefaultAvailability;
    if (revIdx !== undefined) {
      const parsedRev = parseNumericCell(row, revIdx);
      revValue = parsedRev.value;
      revAvailability = parsedRev.availability;
    }

    const metricAvailability: MetricAvailabilityMap = {
      views: views.availability,
      estimatedMinutesWatched: minutes.availability,
      averageViewDurationSec: avgDur.availability,
      averageViewPercentage: avgPct.availability,
      subscribersGained: subsGained.availability,
      subscribersLost: subsLost.availability,
      estimatedRevenueUsd: revAvailability,
    };

    return {
      views: toBigIntOrNull(views.value),
      estimatedMinutesWatched: toBigIntOrNull(minutes.value),
      averageViewDurationSec: avgDur.value !== null ? Number(avgDur.value.toFixed(2)) : null,
      averageViewPercentage: avgPct.value !== null ? Number(avgPct.value.toFixed(2)) : null,
      subscribersGained: toIntOrNull(subsGained.value),
      subscribersLost: toIntOrNull(subsLost.value),
      estimatedRevenueUsd: revValue !== null ? Number(revValue.toFixed(4)) : null,
      revenueAvailability: revAvailability,
      metricAvailability,
    };
  }

  async fetchDailyChannelReport(
    ctx: YouTubeApiRequestContext,
    params: {
      youtubeChannelId: string;
      startDate: string;
      endDate: string;
      includeMonetary?: boolean;
    },
  ): Promise<ParsedChannelDailyMetricRow[]> {
    const { payload, revenueDefaultAvailability } = await this.queryWithMonetaryFallback({
      ctx,
      youtubeChannelId: params.youtubeChannelId,
      startDate: params.startDate,
      endDate: params.endDate,
      dimensions: 'day',
      sort: 'day',
      includeMonetary: params.includeMonetary,
    });

    const headerIdx = this.buildHeaderIndex(payload.columnHeaders);
    const dayIdx = headerIdx.get('day');
    if (dayIdx === undefined) {
      return [];
    }

    const parsed: ParsedChannelDailyMetricRow[] = [];
    for (const row of payload.rows ?? []) {
      const rawDay = row[dayIdx];
      if (typeof rawDay !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(rawDay)) {
        continue;
      }
      const metrics = this.parseRowMetrics(row, headerIdx, revenueDefaultAvailability);
      parsed.push({
        metricDate: rawDay,
        ...metrics,
        currencyCode: metrics.estimatedRevenueUsd !== null ? 'USD' : null,
      });
    }

    return parsed;
  }

  async fetchVideoPerformanceReport(
    ctx: YouTubeApiRequestContext,
    params: {
      youtubeChannelId: string;
      startDate: string;
      endDate: string;
      includeMonetary?: boolean;
      maxResults?: number;
    },
  ): Promise<ParsedVideoMetricRow[]> {
    const { payload, revenueDefaultAvailability } = await this.queryWithMonetaryFallback({
      ctx,
      youtubeChannelId: params.youtubeChannelId,
      startDate: params.startDate,
      endDate: params.endDate,
      dimensions: 'video',
      sort: '-views',
      maxResults: Math.min(Math.max(params.maxResults ?? 50, 1), 200),
      includeMonetary: params.includeMonetary,
    });

    const headerIdx = this.buildHeaderIndex(payload.columnHeaders);
    const videoIdx = headerIdx.get('video');
    if (videoIdx === undefined) {
      return [];
    }

    const parsed: ParsedVideoMetricRow[] = [];
    for (const row of payload.rows ?? []) {
      const rawVideoId = row[videoIdx];
      if (typeof rawVideoId !== 'string' || rawVideoId.trim().length === 0) {
        continue;
      }
      const metrics = this.parseRowMetrics(row, headerIdx, revenueDefaultAvailability);
      parsed.push({
        youtubeVideoId: rawVideoId.trim(),
        ...metrics,
      });
    }

    return parsed;
  }
}

export const youtubeAnalyticsApiClient = new YouTubeAnalyticsApiClient();
