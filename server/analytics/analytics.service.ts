import { YouTubeChannelConnectionStatus, YouTubeMetricAvailability } from '@prisma/client';
import {
  analyticsRepository,
  type AnalyticsRepository,
  type VideoDailyMetricRow,
} from '../repositories/analytics.repository.ts';
import {
  youtubeRepository,
  type YouTubeAnalyticsDailyDto,
  type YouTubeChannelDto,
  type YouTubeRepository,
} from '../repositories/youtube.repository.ts';
import type {
  AnalyticsDatePresetDto,
  AnalyticsMetricCardDto,
  AnalyticsTimeseriesDto,
  AnalyticsTimeseriesPointDto,
  ChannelAnalyticsOverviewDto,
  DataFreshnessDto,
  Phase4AvailabilityStatusDto,
  VideoAnalyticsDetailDto,
  VideoAnalyticsListItemDto,
} from '../types.ts';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const FRESHNESS_STALE_MS = 24 * 60 * 60 * 1000;

export interface ResolvedDateWindow {
  preset: AnalyticsDatePresetDto;
  startDate: string;
  endDate: string;
  daysInRange: number;
  previousStartDate: string;
  previousEndDate: string;
}

export class AnalyticsInputError extends Error {
  readonly code: string;
  readonly httpStatus: number;

  constructor(code: string, message: string, httpStatus = 400) {
    super(message);
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parseDateUtc(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function resolveAnalyticsDateWindow(
  input: {
    preset?: string;
    startDate?: string;
    endDate?: string;
  },
  now: Date = new Date(),
): ResolvedDateWindow {
  const yesterdayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1),
  );

  let preset: AnalyticsDatePresetDto = '28d';
  let start: Date;
  let end: Date;

  if (input.startDate || input.endDate) {
    if (
      !input.startDate ||
      !input.endDate ||
      !DATE_RE.test(input.startDate) ||
      !DATE_RE.test(input.endDate)
    ) {
      throw new AnalyticsInputError(
        'INVALID_DATE_RANGE',
        'Both startDate and endDate must be valid YYYY-MM-DD dates.',
        400,
      );
    }
    start = parseDateUtc(input.startDate);
    end = parseDateUtc(input.endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
      throw new AnalyticsInputError(
        'INVALID_DATE_RANGE',
        'startDate must be earlier than or equal to endDate.',
        400,
      );
    }
    const spanDays = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
    if (spanDays > 730) {
      throw new AnalyticsInputError(
        'DATE_RANGE_TOO_LARGE',
        'Analytics date range cannot exceed 730 days.',
        400,
      );
    }
    preset =
      input.preset === '7d' ||
      input.preset === '28d' ||
      input.preset === '90d' ||
      input.preset === '365d'
        ? input.preset
        : 'custom';
  } else {
    const presetDays: Record<'7d' | '28d' | '90d' | '365d', number> = {
      '7d': 7,
      '28d': 28,
      '90d': 90,
      '365d': 365,
    };
    const key =
      input.preset === '7d' ||
      input.preset === '28d' ||
      input.preset === '90d' ||
      input.preset === '365d'
        ? input.preset
        : '28d';
    preset = key;
    end = yesterdayUtc;
    start = new Date(end.getTime() - (presetDays[key] - 1) * 86_400_000);
  }

  const daysInRange = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  const previousEnd = new Date(start.getTime() - 86_400_000);
  const previousStart = new Date(previousEnd.getTime() - (daysInRange - 1) * 86_400_000);

  return {
    preset,
    startDate: formatUtcDate(start),
    endDate: formatUtcDate(end),
    daysInRange,
    previousStartDate: formatUtcDate(previousStart),
    previousEndDate: formatUtcDate(previousEnd),
  };
}

export function computeDataFreshness(
  lastSyncedAt: string | null,
  now: Date = new Date(),
): DataFreshnessDto {
  if (!lastSyncedAt) return 'never_synced';
  const ts = new Date(lastSyncedAt).getTime();
  if (Number.isNaN(ts)) return 'never_synced';
  return now.getTime() - ts <= FRESHNESS_STALE_MS ? 'fresh' : 'stale';
}

export function mapYouTubeMetricAvailability(
  avail: YouTubeMetricAvailability,
): Phase4AvailabilityStatusDto {
  if (avail === YouTubeMetricAvailability.AVAILABLE) return 'AVAILABLE';
  if (avail === YouTubeMetricAvailability.UNAUTHORIZED) return 'NOT_AUTHORIZED';
  return 'NO_DATA';
}

/**
 * Safely computes period-over-period absolute and percentage deltas.
 * Strictly avoids division by zero, NaN, Infinity, or substituting missing baselines with zero.
 */
export function buildMetricCard(params: {
  key: string;
  unit: AnalyticsMetricCardDto['unit'];
  aggregation: AnalyticsMetricCardDto['aggregation'];
  current: { value: number | null; availability: Phase4AvailabilityStatusDto };
  previous: { value: number | null; availability: Phase4AvailabilityStatusDto };
  decimals?: number;
}): AnalyticsMetricCardDto {
  const decimals = params.decimals ?? 0;
  const round = (n: number) => (decimals > 0 ? Number(n.toFixed(decimals)) : Math.round(n));

  let deltaAbsolute: number | null = null;
  let deltaPct: number | null = null;
  let comparisonNote: string | undefined;

  if (
    params.current.availability === 'AVAILABLE' &&
    params.current.value !== null &&
    params.previous.availability === 'AVAILABLE' &&
    params.previous.value !== null
  ) {
    deltaAbsolute = round(params.current.value - params.previous.value);
    if (params.previous.value === 0) {
      deltaPct = null;
      comparisonNote =
        params.current.value === 0
          ? 'Both current and prior periods recorded 0.'
          : 'Prior period baseline is 0; percentage change is undefined.';
    } else {
      deltaPct = Number(
        (((params.current.value - params.previous.value) / Math.abs(params.previous.value)) * 100).toFixed(1),
      );
    }
  } else if (params.current.availability === 'AVAILABLE') {
    comparisonNote = 'No baseline data available for the prior period.';
  }

  return {
    key: params.key,
    value: params.current.value,
    unit: params.unit,
    aggregation: params.aggregation,
    availability: params.current.availability,
    previousValue: params.previous.value,
    previousAvailability: params.previous.availability,
    deltaAbsolute,
    deltaPct,
    ...(comparisonNote ? { comparisonNote } : {}),
  };
}

type DailyRowLike = Pick<
  YouTubeAnalyticsDailyDto | VideoDailyMetricRow,
  | 'metricDate'
  | 'views'
  | 'estimatedMinutesWatched'
  | 'averageViewDurationSec'
  | 'averageViewPercentage'
  | 'subscribersGained'
  | 'subscribersLost'
  | 'estimatedRevenueUsd'
  | 'revenueAvailability'
  | 'metricAvailability'
>;

function aggregateSum(
  rows: DailyRowLike[],
  pickValue: (r: DailyRowLike) => number | null,
  pickAvail: (r: DailyRowLike) => YouTubeMetricAvailability,
  decimals = 0,
): { value: number | null; availability: Phase4AvailabilityStatusDto } {
  let hasAvailable = false;
  let hasUnauthorized = false;
  let sum = 0;

  for (const r of rows) {
    const avail = pickAvail(r);
    const val = pickValue(r);
    if (avail === YouTubeMetricAvailability.AVAILABLE && val !== null) {
      hasAvailable = true;
      sum += val;
    } else if (avail === YouTubeMetricAvailability.UNAUTHORIZED) {
      hasUnauthorized = true;
    }
  }

  if (hasAvailable) {
    return {
      value: decimals > 0 ? Number(sum.toFixed(decimals)) : Math.round(sum),
      availability: 'AVAILABLE',
    };
  }
  return {
    value: null,
    availability: hasUnauthorized ? 'NOT_AUTHORIZED' : 'NO_DATA',
  };
}

function aggregateAverage(
  rows: DailyRowLike[],
  pickValue: (r: DailyRowLike) => number | null,
  pickAvail: (r: DailyRowLike) => YouTubeMetricAvailability,
): { value: number | null; availability: Phase4AvailabilityStatusDto } {
  let count = 0;
  let sum = 0;
  let hasUnauthorized = false;

  for (const r of rows) {
    const avail = pickAvail(r);
    const val = pickValue(r);
    if (avail === YouTubeMetricAvailability.AVAILABLE && val !== null) {
      count += 1;
      sum += val;
    } else if (avail === YouTubeMetricAvailability.UNAUTHORIZED) {
      hasUnauthorized = true;
    }
  }

  if (count > 0) {
    return {
      value: Number((sum / count).toFixed(2)),
      availability: 'AVAILABLE',
    };
  }
  return {
    value: null,
    availability: hasUnauthorized ? 'NOT_AUTHORIZED' : 'NO_DATA',
  };
}

function aggregateDailyWindow(rows: DailyRowLike[]) {
  const views = aggregateSum(rows, (r) => r.views, (r) => r.metricAvailability.views);
  const estimatedMinutesWatched = aggregateSum(
    rows,
    (r) => r.estimatedMinutesWatched,
    (r) => r.metricAvailability.estimatedMinutesWatched,
  );
  const averageViewDurationSec = aggregateAverage(
    rows,
    (r) => r.averageViewDurationSec,
    (r) => r.metricAvailability.averageViewDurationSec,
  );
  const averageViewPercentage = aggregateAverage(
    rows,
    (r) => r.averageViewPercentage,
    (r) => r.metricAvailability.averageViewPercentage,
  );
  const subscribersGained = aggregateSum(
    rows,
    (r) => r.subscribersGained,
    (r) => r.metricAvailability.subscribersGained,
  );
  const subscribersLost = aggregateSum(
    rows,
    (r) => r.subscribersLost,
    (r) => r.metricAvailability.subscribersLost,
  );
  const netSubscribers: { value: number | null; availability: Phase4AvailabilityStatusDto } =
    subscribersGained.availability === 'AVAILABLE' &&
    subscribersLost.availability === 'AVAILABLE' &&
    subscribersGained.value !== null &&
    subscribersLost.value !== null
      ? {
          value: subscribersGained.value - subscribersLost.value,
          availability: 'AVAILABLE',
        }
      : {
          value: null,
          availability:
            subscribersGained.availability === 'NOT_AUTHORIZED' ||
            subscribersLost.availability === 'NOT_AUTHORIZED'
              ? 'NOT_AUTHORIZED'
              : 'NO_DATA',
        };
  const estimatedRevenueUsd = aggregateSum(
    rows,
    (r) => r.estimatedRevenueUsd,
    (r) => r.revenueAvailability,
    2,
  );

  return {
    views,
    estimatedMinutesWatched,
    averageViewDurationSec,
    averageViewPercentage,
    subscribersGained,
    subscribersLost,
    netSubscribers,
    estimatedRevenueUsd,
  };
}

function mapDailyToTimeseries(rows: DailyRowLike[]): AnalyticsTimeseriesPointDto[] {
  return rows.map((r) => ({
    metricDate: r.metricDate,
    views: r.views,
    estimatedMinutesWatched: r.estimatedMinutesWatched,
    averageViewDurationSec: r.averageViewDurationSec,
    averageViewPercentage: r.averageViewPercentage,
    subscribersGained: r.subscribersGained,
    subscribersLost: r.subscribersLost,
    netSubscribers:
      r.subscribersGained !== null && r.subscribersLost !== null
        ? r.subscribersGained - r.subscribersLost
        : null,
    estimatedRevenueUsd: r.estimatedRevenueUsd,
    revenueAvailability: mapYouTubeMetricAvailability(r.revenueAvailability),
  }));
}

export interface ChannelAnalyticsServiceDeps {
  youtubeRepo?: YouTubeRepository;
  analyticsRepo?: AnalyticsRepository;
  nowFn?: () => Date;
}

export class ChannelAnalyticsService {
  private readonly youtubeRepo: YouTubeRepository;
  private readonly analyticsRepo: AnalyticsRepository;
  private readonly nowFn: () => Date;

  constructor(deps: ChannelAnalyticsServiceDeps = {}) {
    this.youtubeRepo = deps.youtubeRepo ?? youtubeRepository;
    this.analyticsRepo = deps.analyticsRepo ?? analyticsRepository;
    this.nowFn = deps.nowFn ?? (() => new Date());
  }

  private async resolveChannel(
    workspaceId: string,
    requestedChannelId?: string,
  ): Promise<YouTubeChannelDto | null> {
    if (requestedChannelId) {
      const ch = await this.youtubeRepo.getChannelById(workspaceId, requestedChannelId);
      if (!ch) {
        throw new AnalyticsInputError(
          'CHANNEL_NOT_FOUND',
          'YouTube channel was not found in this workspace.',
          404,
        );
      }
      return ch;
    }
    const channels = await this.youtubeRepo.listChannels(workspaceId);
    return (
      channels.find((c) => c.connectionStatus === YouTubeChannelConnectionStatus.CONNECTED) ??
      channels[0] ??
      null
    );
  }

  async getOverview(params: {
    workspaceId: string;
    channelId?: string;
    preset?: string;
    startDate?: string;
    endDate?: string;
  }): Promise<ChannelAnalyticsOverviewDto> {
    const now = this.nowFn();
    const window = resolveAnalyticsDateWindow(
      { preset: params.preset, startDate: params.startDate, endDate: params.endDate },
      now,
    );
    const channel = await this.resolveChannel(params.workspaceId, params.channelId);

    const emptyMetric = (
      key: string,
      unit: AnalyticsMetricCardDto['unit'],
      aggregation: AnalyticsMetricCardDto['aggregation'],
      availability: Phase4AvailabilityStatusDto,
    ): AnalyticsMetricCardDto => ({
      key,
      value: null,
      unit,
      aggregation,
      availability,
      previousValue: null,
      previousAvailability: availability,
      deltaAbsolute: null,
      deltaPct: null,
    });

    if (!channel) {
      return {
        channel: null,
        availability: 'NOT_CONNECTED',
        freshness: 'never_synced',
        lastSyncedAt: null,
        range: window,
        daysWithData: 0,
        previousDaysWithData: 0,
        metrics: {
          views: emptyMetric('views', 'count', 'sum', 'NOT_CONNECTED'),
          estimatedMinutesWatched: emptyMetric(
            'estimatedMinutesWatched',
            'minutes',
            'sum',
            'NOT_CONNECTED',
          ),
          averageViewDurationSec: emptyMetric(
            'averageViewDurationSec',
            'seconds',
            'average',
            'NOT_CONNECTED',
          ),
          averageViewPercentage: emptyMetric(
            'averageViewPercentage',
            'percent',
            'average',
            'NOT_CONNECTED',
          ),
          subscribersGained: emptyMetric('subscribersGained', 'count', 'sum', 'NOT_CONNECTED'),
          subscribersLost: emptyMetric('subscribersLost', 'count', 'sum', 'NOT_CONNECTED'),
          netSubscribers: emptyMetric('netSubscribers', 'count', 'net', 'NOT_CONNECTED'),
          estimatedRevenueUsd: emptyMetric('estimatedRevenueUsd', 'usd', 'sum', 'NOT_CONNECTED'),
        },
        topVideos: [],
        honestyNote:
          'Connect a YouTube channel via Google OAuth and run an Analytics sync to populate real YouTube Analytics API v2 metrics.',
      };
    }

    const [currentRows, previousRows, videoList] = await Promise.all([
      this.analyticsRepo.getChannelDailyRows({
        workspaceId: params.workspaceId,
        channelId: channel.id,
        startDate: window.startDate,
        endDate: window.endDate,
      }),
      this.analyticsRepo.getChannelDailyRows({
        workspaceId: params.workspaceId,
        channelId: channel.id,
        startDate: window.previousStartDate,
        endDate: window.previousEndDate,
      }),
      this.analyticsRepo.listVideoAnalyticsRows({
        workspaceId: params.workspaceId,
        channelId: channel.id,
        startDate: window.startDate,
        endDate: window.endDate,
        sort: 'views',
        order: 'desc',
        limit: 5,
        offset: 0,
      }),
    ]);

    const currentAgg = aggregateDailyWindow(currentRows);
    const previousAgg = aggregateDailyWindow(previousRows);
    const availability: Phase4AvailabilityStatusDto =
      currentRows.length > 0
        ? 'AVAILABLE'
        : channel.connectionStatus === YouTubeChannelConnectionStatus.CONNECTED
          ? 'NO_DATA'
          : 'NOT_CONNECTED';

    return {
      channel: {
        id: channel.id,
        youtubeChannelId: channel.youtubeChannelId,
        title: channel.title,
        handle: channel.handle,
        thumbnailUrl: channel.thumbnailUrl,
        connectionStatus: channel.connectionStatus,
        analyticsSyncedAt: channel.analyticsSyncedAt,
      },
      availability,
      freshness: computeDataFreshness(channel.analyticsSyncedAt, now),
      lastSyncedAt: channel.analyticsSyncedAt,
      range: window,
      daysWithData: currentRows.length,
      previousDaysWithData: previousRows.length,
      metrics: {
        views: buildMetricCard({
          key: 'views',
          unit: 'count',
          aggregation: 'sum',
          current: currentAgg.views,
          previous: previousAgg.views,
        }),
        estimatedMinutesWatched: buildMetricCard({
          key: 'estimatedMinutesWatched',
          unit: 'minutes',
          aggregation: 'sum',
          current: currentAgg.estimatedMinutesWatched,
          previous: previousAgg.estimatedMinutesWatched,
        }),
        averageViewDurationSec: buildMetricCard({
          key: 'averageViewDurationSec',
          unit: 'seconds',
          aggregation: 'average',
          current: currentAgg.averageViewDurationSec,
          previous: previousAgg.averageViewDurationSec,
          decimals: 2,
        }),
        averageViewPercentage: buildMetricCard({
          key: 'averageViewPercentage',
          unit: 'percent',
          aggregation: 'average',
          current: currentAgg.averageViewPercentage,
          previous: previousAgg.averageViewPercentage,
          decimals: 2,
        }),
        subscribersGained: buildMetricCard({
          key: 'subscribersGained',
          unit: 'count',
          aggregation: 'sum',
          current: currentAgg.subscribersGained,
          previous: previousAgg.subscribersGained,
        }),
        subscribersLost: buildMetricCard({
          key: 'subscribersLost',
          unit: 'count',
          aggregation: 'sum',
          current: currentAgg.subscribersLost,
          previous: previousAgg.subscribersLost,
        }),
        netSubscribers: buildMetricCard({
          key: 'netSubscribers',
          unit: 'count',
          aggregation: 'net',
          current: currentAgg.netSubscribers,
          previous: previousAgg.netSubscribers,
        }),
        estimatedRevenueUsd: buildMetricCard({
          key: 'estimatedRevenueUsd',
          unit: 'usd',
          aggregation: 'sum',
          current: currentAgg.estimatedRevenueUsd,
          previous: previousAgg.estimatedRevenueUsd,
          decimals: 2,
        }),
      },
      topVideos: videoList.items.map((v) => ({
        videoId: v.videoId,
        youtubeVideoId: v.youtubeVideoId,
        channelId: v.channelId,
        title: v.title,
        thumbnailUrl: v.thumbnailUrl,
        publishedAt: v.publishedAt,
        durationSec: v.durationSec,
        privacyStatus: v.privacyStatus,
        availabilityStatus: v.availabilityStatus,
        rangeViews: v.rangeViews,
        lifetimeViews: v.lifetimeViews,
        estimatedMinutesWatched: v.estimatedMinutesWatched,
        averageViewDurationSec: v.averageViewDurationSec,
        averageViewPercentage: v.averageViewPercentage,
        subscribersGained: v.subscribersGained,
        subscribersLost: v.subscribersLost,
        netSubscribers:
          v.subscribersGained !== null && v.subscribersLost !== null
            ? v.subscribersGained - v.subscribersLost
            : null,
        estimatedRevenueUsd: v.estimatedRevenueUsd,
        revenueAvailability: mapYouTubeMetricAvailability(v.revenueAvailability),
        hasRetentionReport: v.hasRetentionReport,
      })),
      honestyNote:
        'Metrics are sourced strictly from stored YouTube Analytics API v2 daily snapshots. Unavailable or unauthorized values are never replaced with zeros.',
    };
  }

  async getTimeseries(params: {
    workspaceId: string;
    channelId?: string;
    preset?: string;
    startDate?: string;
    endDate?: string;
  }): Promise<AnalyticsTimeseriesDto> {
    const now = this.nowFn();
    const window = resolveAnalyticsDateWindow(
      { preset: params.preset, startDate: params.startDate, endDate: params.endDate },
      now,
    );
    const channel = await this.resolveChannel(params.workspaceId, params.channelId);
    if (!channel) {
      return {
        channelId: null,
        availability: 'NOT_CONNECTED',
        freshness: 'never_synced',
        lastSyncedAt: null,
        startDate: window.startDate,
        endDate: window.endDate,
        points: [],
      };
    }

    const daily = await this.analyticsRepo.getChannelDailyRows({
      workspaceId: params.workspaceId,
      channelId: channel.id,
      startDate: window.startDate,
      endDate: window.endDate,
    });

    return {
      channelId: channel.id,
      availability: daily.length > 0 ? 'AVAILABLE' : 'NO_DATA',
      freshness: computeDataFreshness(channel.analyticsSyncedAt, now),
      lastSyncedAt: channel.analyticsSyncedAt,
      startDate: window.startDate,
      endDate: window.endDate,
      points: mapDailyToTimeseries(daily),
    };
  }

  async listVideos(params: {
    workspaceId: string;
    channelId?: string;
    preset?: string;
    startDate?: string;
    endDate?: string;
    search?: string;
    sort?: 'views' | 'watchTime' | 'avgViewPercentage' | 'avgViewDuration' | 'subscribers' | 'publishedAt';
    order?: 'asc' | 'desc';
    limit?: number;
    offset?: number;
  }): Promise<{
    channelId: string | null;
    availability: Phase4AvailabilityStatusDto;
    startDate: string;
    endDate: string;
    videos: VideoAnalyticsListItemDto[];
    total: number;
  }> {
    const window = resolveAnalyticsDateWindow(
      { preset: params.preset, startDate: params.startDate, endDate: params.endDate },
      this.nowFn(),
    );
    const channel = await this.resolveChannel(params.workspaceId, params.channelId);
    if (!channel) {
      return {
        channelId: null,
        availability: 'NOT_CONNECTED',
        startDate: window.startDate,
        endDate: window.endDate,
        videos: [],
        total: 0,
      };
    }

    const res = await this.analyticsRepo.listVideoAnalyticsRows({
      workspaceId: params.workspaceId,
      channelId: channel.id,
      startDate: window.startDate,
      endDate: window.endDate,
      search: params.search,
      sort: params.sort,
      order: params.order,
      limit: params.limit,
      offset: params.offset,
    });

    const videos: VideoAnalyticsListItemDto[] = res.items.map((v) => ({
      videoId: v.videoId,
      youtubeVideoId: v.youtubeVideoId,
      channelId: v.channelId,
      title: v.title,
      thumbnailUrl: v.thumbnailUrl,
      publishedAt: v.publishedAt,
      durationSec: v.durationSec,
      privacyStatus: v.privacyStatus,
      availabilityStatus: v.availabilityStatus,
      rangeViews: v.rangeViews,
      lifetimeViews: v.lifetimeViews,
      estimatedMinutesWatched: v.estimatedMinutesWatched,
      averageViewDurationSec: v.averageViewDurationSec,
      averageViewPercentage: v.averageViewPercentage,
      subscribersGained: v.subscribersGained,
      subscribersLost: v.subscribersLost,
      netSubscribers:
        v.subscribersGained !== null && v.subscribersLost !== null
          ? v.subscribersGained - v.subscribersLost
          : null,
      estimatedRevenueUsd: v.estimatedRevenueUsd,
      revenueAvailability: mapYouTubeMetricAvailability(v.revenueAvailability),
      hasRetentionReport: v.hasRetentionReport,
    }));

    return {
      channelId: channel.id,
      availability: videos.length > 0 ? 'AVAILABLE' : 'NO_DATA',
      startDate: window.startDate,
      endDate: window.endDate,
      videos,
      total: res.total,
    };
  }

  async getVideoDetail(params: {
    workspaceId: string;
    videoId: string;
    preset?: string;
    startDate?: string;
    endDate?: string;
  }): Promise<VideoAnalyticsDetailDto> {
    const now = this.nowFn();
    const window = resolveAnalyticsDateWindow(
      { preset: params.preset, startDate: params.startDate, endDate: params.endDate },
      now,
    );

    const video = await this.youtubeRepo.getVideoById(params.workspaceId, params.videoId);
    if (!video) {
      throw new AnalyticsInputError(
        'VIDEO_NOT_FOUND',
        'Video was not found in this workspace.',
        404,
      );
    }

    const channel = await this.youtubeRepo.getChannelById(params.workspaceId, video.channelId);
    if (!channel) {
      throw new AnalyticsInputError(
        'CHANNEL_NOT_FOUND',
        'Parent YouTube channel was not found in this workspace.',
        404,
      );
    }

    const [currentRows, previousRows, retention] = await Promise.all([
      this.analyticsRepo.getVideoDailyRows({
        workspaceId: params.workspaceId,
        videoId: video.id,
        startDate: window.startDate,
        endDate: window.endDate,
      }),
      this.analyticsRepo.getVideoDailyRows({
        workspaceId: params.workspaceId,
        videoId: video.id,
        startDate: window.previousStartDate,
        endDate: window.previousEndDate,
      }),
      this.analyticsRepo.getRetentionReport(params.workspaceId, video.id),
    ]);

    const currentAgg = aggregateDailyWindow(currentRows);
    const previousAgg = aggregateDailyWindow(previousRows);
    const lastSyncedAt =
      currentRows.length > 0
        ? currentRows[currentRows.length - 1].syncedAt
        : channel.analyticsSyncedAt;

    return {
      video: {
        id: video.id,
        youtubeVideoId: video.youtubeVideoId,
        channelId: video.channelId,
        channelTitle: channel.title,
        title: video.title,
        description: video.description,
        thumbnailUrl: video.thumbnailUrl,
        publishedAt: video.publishedAt,
        durationIso: video.durationIso,
        durationSec: video.durationSec,
        privacyStatus: video.privacyStatus,
        lifetimeViews: video.viewCount,
        lifetimeLikes: video.likeCount,
        lifetimeComments: video.commentCount,
        availabilityStatus: video.availabilityStatus,
        lastSyncedAt: video.lastSyncedAt,
      },
      availability: currentRows.length > 0 ? 'AVAILABLE' : 'NO_DATA',
      freshness: computeDataFreshness(lastSyncedAt, now),
      lastSyncedAt,
      range: {
        startDate: window.startDate,
        endDate: window.endDate,
      },
      summary: {
        daysWithData: currentRows.length,
        views: buildMetricCard({
          key: 'views',
          unit: 'count',
          aggregation: 'sum',
          current: currentAgg.views,
          previous: previousAgg.views,
        }),
        estimatedMinutesWatched: buildMetricCard({
          key: 'estimatedMinutesWatched',
          unit: 'minutes',
          aggregation: 'sum',
          current: currentAgg.estimatedMinutesWatched,
          previous: previousAgg.estimatedMinutesWatched,
        }),
        averageViewDurationSec: buildMetricCard({
          key: 'averageViewDurationSec',
          unit: 'seconds',
          aggregation: 'average',
          current: currentAgg.averageViewDurationSec,
          previous: previousAgg.averageViewDurationSec,
          decimals: 2,
        }),
        averageViewPercentage: buildMetricCard({
          key: 'averageViewPercentage',
          unit: 'percent',
          aggregation: 'average',
          current: currentAgg.averageViewPercentage,
          previous: previousAgg.averageViewPercentage,
          decimals: 2,
        }),
        subscribersGained: buildMetricCard({
          key: 'subscribersGained',
          unit: 'count',
          aggregation: 'sum',
          current: currentAgg.subscribersGained,
          previous: previousAgg.subscribersGained,
        }),
        subscribersLost: buildMetricCard({
          key: 'subscribersLost',
          unit: 'count',
          aggregation: 'sum',
          current: currentAgg.subscribersLost,
          previous: previousAgg.subscribersLost,
        }),
        netSubscribers: buildMetricCard({
          key: 'netSubscribers',
          unit: 'count',
          aggregation: 'net',
          current: currentAgg.netSubscribers,
          previous: previousAgg.netSubscribers,
        }),
        estimatedRevenueUsd: buildMetricCard({
          key: 'estimatedRevenueUsd',
          unit: 'usd',
          aggregation: 'sum',
          current: currentAgg.estimatedRevenueUsd,
          previous: previousAgg.estimatedRevenueUsd,
          decimals: 2,
        }),
      },
      daily: mapDailyToTimeseries(currentRows),
      retentionAvailability: retention
        ? retention.availabilityStatus
        : channel.connectionStatus === YouTubeChannelConnectionStatus.CONNECTED
          ? 'NO_DATA'
          : 'NOT_CONNECTED',
    };
  }
}

export const channelAnalyticsService = new ChannelAnalyticsService();
