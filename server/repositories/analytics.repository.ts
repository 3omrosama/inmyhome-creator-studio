import {
  Phase4DataAvailability,
  Prisma,
  YouTubeMetricAvailability,
  type PrismaClient,
} from '@prisma/client';
import { prisma as defaultPrisma } from '../db/prisma.ts';
import type {
  Phase4AvailabilityStatusDto,
  RetentionToolkitAnalysisDto,
} from '../types.ts';
import { toDateOnlyUtc } from '../youtube/config.ts';
import {
  toSafeJsonNumber,
  type MetricAvailabilityMap,
  type YouTubeAnalyticsDailyDto,
} from './youtube.repository.ts';

export interface VideoAnalyticsAggregateRow {
  videoId: string;
  youtubeVideoId: string;
  channelId: string;
  title: string;
  thumbnailUrl: string | null;
  publishedAt: string | null;
  durationSec: number | null;
  privacyStatus: string | null;
  availabilityStatus: string;
  lifetimeViews: number | null;
  rangeViews: number | null;
  estimatedMinutesWatched: number | null;
  averageViewDurationSec: number | null;
  averageViewPercentage: number | null;
  subscribersGained: number | null;
  subscribersLost: number | null;
  estimatedRevenueUsd: number | null;
  revenueAvailability: YouTubeMetricAvailability;
  hasRetentionReport: boolean;
}

export interface VideoDailyMetricRow {
  metricDate: string;
  views: number | null;
  estimatedMinutesWatched: number | null;
  averageViewDurationSec: number | null;
  averageViewPercentage: number | null;
  subscribersGained: number | null;
  subscribersLost: number | null;
  estimatedRevenueUsd: number | null;
  revenueAvailability: YouTubeMetricAvailability;
  metricAvailability: MetricAvailabilityMap;
  syncedAt: string;
}

export interface StoredRetentionPointRecord {
  elapsedVideoTimeRatio: number;
  audienceWatchRatio: number | null;
  relativeRetentionPerformance: number | null;
}

export interface StoredRetentionReportRecord {
  id: string;
  workspaceId: string;
  channelId: string;
  videoId: string;
  audienceType: string;
  availabilityStatus: Phase4AvailabilityStatusDto;
  startDate: string | null;
  endDate: string | null;
  pointCount: number;
  introRetentionRatio: number | null;
  medianWatchRatio: number | null;
  endRetentionRatio: number | null;
  steepestDropRatio: number | null;
  steepestDropDelta: number | null;
  toolkitAnalysisJson?: RetentionToolkitAnalysisDto | null;
  lastErrorCode: string | null;
  lastErrorMessageSafe: string | null;
  syncedAt: string | null;
  points: StoredRetentionPointRecord[];
}

function formatDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function normalizeAvailabilityMap(
  raw: unknown,
  revenueFallback: YouTubeMetricAvailability,
): MetricAvailabilityMap {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const valid = (v: unknown, fb: YouTubeMetricAvailability): YouTubeMetricAvailability =>
    v === YouTubeMetricAvailability.AVAILABLE ||
    v === YouTubeMetricAvailability.UNAVAILABLE ||
    v === YouTubeMetricAvailability.UNAUTHORIZED
      ? v
      : fb;

  return {
    views: valid(rec.views, YouTubeMetricAvailability.UNAVAILABLE),
    estimatedMinutesWatched: valid(
      rec.estimatedMinutesWatched,
      YouTubeMetricAvailability.UNAVAILABLE,
    ),
    averageViewDurationSec: valid(
      rec.averageViewDurationSec,
      YouTubeMetricAvailability.UNAVAILABLE,
    ),
    averageViewPercentage: valid(
      rec.averageViewPercentage,
      YouTubeMetricAvailability.UNAVAILABLE,
    ),
    subscribersGained: valid(rec.subscribersGained, YouTubeMetricAvailability.UNAVAILABLE),
    subscribersLost: valid(rec.subscribersLost, YouTubeMetricAvailability.UNAVAILABLE),
    estimatedRevenueUsd: valid(rec.estimatedRevenueUsd, revenueFallback),
  };
}

export class AnalyticsRepository {
  private readonly db: PrismaClient;

  constructor(db: PrismaClient = defaultPrisma) {
    this.db = db;
  }

  async getChannelDailyRows(params: {
    workspaceId: string;
    channelId: string;
    startDate: string;
    endDate: string;
  }): Promise<YouTubeAnalyticsDailyDto[]> {
    const rows = await this.db.youTubeAnalyticsDaily.findMany({
      where: {
        workspaceId: params.workspaceId,
        channelId: params.channelId,
        metricDate: {
          gte: toDateOnlyUtc(params.startDate),
          lte: toDateOnlyUtc(params.endDate),
        },
      },
      orderBy: { metricDate: 'asc' },
    });

    return rows.map((r) => ({
      id: r.id,
      channelId: r.channelId,
      metricDate: formatDateOnly(r.metricDate),
      views: toSafeJsonNumber(r.views),
      estimatedMinutesWatched: toSafeJsonNumber(r.estimatedMinutesWatched),
      averageViewDurationSec: r.averageViewDurationSec,
      averageViewPercentage: r.averageViewPercentage,
      subscribersGained: r.subscribersGained,
      subscribersLost: r.subscribersLost,
      estimatedRevenueUsd: r.estimatedRevenueUsd,
      revenueAvailability: r.revenueAvailability,
      currencyCode: r.currencyCode,
      metricAvailability: normalizeAvailabilityMap(r.metricAvailabilityJson, r.revenueAvailability),
      syncedAt: r.syncedAt.toISOString(),
    }));
  }

  async listVideoAnalyticsRows(params: {
    workspaceId: string;
    channelId: string;
    startDate: string;
    endDate: string;
    search?: string;
    sort?: 'views' | 'watchTime' | 'avgViewPercentage' | 'avgViewDuration' | 'subscribers' | 'publishedAt';
    order?: 'asc' | 'desc';
    limit?: number;
    offset?: number;
  }): Promise<{ items: VideoAnalyticsAggregateRow[]; total: number }> {
    const limit = Math.min(Math.max(params.limit ?? 25, 1), 100);
    const offset = Math.max(params.offset ?? 0, 0);

    const search = params.search?.trim() || '';
    const videos = await this.db.youTubeVideo.findMany({
      where: {
        workspaceId: params.workspaceId,
        channelId: params.channelId,
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: 'insensitive' } },
                { youtubeVideoId: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        analyticsDaily: {
          where: {
            metricDate: {
              gte: toDateOnlyUtc(params.startDate),
              lte: toDateOnlyUtc(params.endDate),
            },
          },
        },
        retentionReports: {
          where: {
            availabilityStatus: Phase4DataAvailability.AVAILABLE,
          },
          select: { id: true },
          take: 1,
        },
      },
    });

    const aggregated: VideoAnalyticsAggregateRow[] = videos.map((v) => {
      let rangeViews: number | null = null;
      let minutes: number | null = null;
      let durSum = 0;
      let durCount = 0;
      let pctSum = 0;
      let pctCount = 0;
      let subsGained: number | null = null;
      let subsLost: number | null = null;
      let rev: number | null = null;
      let revAvail: YouTubeMetricAvailability = YouTubeMetricAvailability.UNAVAILABLE;

      for (const d of v.analyticsDaily) {
        const dv = toSafeJsonNumber(d.views);
        if (dv !== null) rangeViews = (rangeViews ?? 0) + dv;
        const dm = toSafeJsonNumber(d.estimatedMinutesWatched);
        if (dm !== null) minutes = (minutes ?? 0) + dm;
        if (d.averageViewDurationSec !== null) {
          durSum += d.averageViewDurationSec;
          durCount += 1;
        }
        if (d.averageViewPercentage !== null) {
          pctSum += d.averageViewPercentage;
          pctCount += 1;
        }
        if (d.subscribersGained !== null) subsGained = (subsGained ?? 0) + d.subscribersGained;
        if (d.subscribersLost !== null) subsLost = (subsLost ?? 0) + d.subscribersLost;
        if (d.estimatedRevenueUsd !== null) {
          rev = Number(((rev ?? 0) + d.estimatedRevenueUsd).toFixed(4));
          revAvail = YouTubeMetricAvailability.AVAILABLE;
        } else if (
          revAvail !== YouTubeMetricAvailability.AVAILABLE &&
          d.revenueAvailability === YouTubeMetricAvailability.UNAUTHORIZED
        ) {
          revAvail = YouTubeMetricAvailability.UNAUTHORIZED;
        }
      }

      return {
        videoId: v.id,
        youtubeVideoId: v.youtubeVideoId,
        channelId: v.channelId,
        title: v.title,
        thumbnailUrl: v.thumbnailUrl,
        publishedAt: v.publishedAt ? v.publishedAt.toISOString() : null,
        durationSec: v.durationSec,
        privacyStatus: v.privacyStatus,
        availabilityStatus: v.availabilityStatus,
        lifetimeViews: toSafeJsonNumber(v.viewCount),
        rangeViews,
        estimatedMinutesWatched: minutes,
        averageViewDurationSec: durCount > 0 ? Number((durSum / durCount).toFixed(2)) : null,
        averageViewPercentage: pctCount > 0 ? Number((pctSum / pctCount).toFixed(2)) : null,
        subscribersGained: subsGained,
        subscribersLost: subsLost,
        estimatedRevenueUsd: rev,
        revenueAvailability: revAvail,
        hasRetentionReport: v.retentionReports.length > 0,
      };
    });

    const sort = params.sort ?? 'views';
    const dir = params.order === 'asc' ? 1 : -1;

    aggregated.sort((a, b) => {
      const pick = (row: VideoAnalyticsAggregateRow): number => {
        switch (sort) {
          case 'watchTime':
            return row.estimatedMinutesWatched ?? -1;
          case 'avgViewPercentage':
            return row.averageViewPercentage ?? -1;
          case 'avgViewDuration':
            return row.averageViewDurationSec ?? -1;
          case 'subscribers':
            return row.subscribersGained !== null && row.subscribersLost !== null
              ? row.subscribersGained - row.subscribersLost
              : -999_999;
          case 'publishedAt':
            return row.publishedAt ? new Date(row.publishedAt).getTime() : -1;
          case 'views':
          default:
            return row.rangeViews ?? row.lifetimeViews ?? -1;
        }
      };
      return (pick(a) - pick(b)) * dir;
    });

    return {
      items: aggregated.slice(offset, offset + limit),
      total: aggregated.length,
    };
  }

  async getVideoDailyRows(params: {
    workspaceId: string;
    videoId: string;
    startDate: string;
    endDate: string;
  }): Promise<VideoDailyMetricRow[]> {
    const rows = await this.db.youTubeVideoAnalyticsDaily.findMany({
      where: {
        workspaceId: params.workspaceId,
        videoId: params.videoId,
        metricDate: {
          gte: toDateOnlyUtc(params.startDate),
          lte: toDateOnlyUtc(params.endDate),
        },
      },
      orderBy: { metricDate: 'asc' },
    });

    return rows.map((r) => ({
      metricDate: formatDateOnly(r.metricDate),
      views: toSafeJsonNumber(r.views),
      estimatedMinutesWatched: toSafeJsonNumber(r.estimatedMinutesWatched),
      averageViewDurationSec: r.averageViewDurationSec,
      averageViewPercentage: r.averageViewPercentage,
      subscribersGained: r.subscribersGained,
      subscribersLost: r.subscribersLost,
      estimatedRevenueUsd: r.estimatedRevenueUsd,
      revenueAvailability: r.revenueAvailability,
      metricAvailability: normalizeAvailabilityMap(r.metricAvailabilityJson, r.revenueAvailability),
      syncedAt: r.syncedAt.toISOString(),
    }));
  }

  // ============================================================================
  // Module B: Audience Retention Persistence
  // ============================================================================

  async getRetentionReport(
    workspaceId: string,
    videoId: string,
    audienceType = 'ORGANIC',
  ): Promise<StoredRetentionReportRecord | null> {
    const report = await this.db.youTubeVideoRetentionReport.findUnique({
      where: {
        workspaceId_videoId_audienceType: {
          workspaceId,
          videoId,
          audienceType,
        },
      },
      include: {
        points: {
          orderBy: { elapsedVideoTimeRatio: 'asc' },
        },
      },
    });
    if (!report) return null;

    return {
      id: report.id,
      workspaceId: report.workspaceId,
      channelId: report.channelId,
      videoId: report.videoId,
      audienceType: report.audienceType,
      availabilityStatus: report.availabilityStatus as Phase4AvailabilityStatusDto,
      startDate: report.startDate ? formatDateOnly(report.startDate) : null,
      endDate: report.endDate ? formatDateOnly(report.endDate) : null,
      pointCount: report.pointCount,
      introRetentionRatio: report.introRetentionRatio,
      medianWatchRatio: report.medianWatchRatio,
      endRetentionRatio: report.endRetentionRatio,
      steepestDropRatio: report.steepestDropRatio,
      steepestDropDelta: report.steepestDropDelta,
      toolkitAnalysisJson:
        report.toolkitAnalysisJson && typeof report.toolkitAnalysisJson === 'object'
          ? (report.toolkitAnalysisJson as unknown as RetentionToolkitAnalysisDto)
          : null,
      lastErrorCode: report.lastErrorCode,
      lastErrorMessageSafe: report.lastErrorMessageSafe,
      syncedAt: report.syncedAt ? report.syncedAt.toISOString() : null,
      points: report.points.map((p) => ({
        elapsedVideoTimeRatio: p.elapsedVideoTimeRatio,
        audienceWatchRatio: p.audienceWatchRatio,
        relativeRetentionPerformance: p.relativeRetentionPerformance,
      })),
    };
  }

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
    toolkitAnalysisJson?: RetentionToolkitAnalysisDto | null;
    lastErrorCode?: string | null;
    lastErrorMessageSafe?: string | null;
    points?: StoredRetentionPointRecord[];
  }): Promise<StoredRetentionReportRecord> {
    const audienceType = input.audienceType ?? 'ORGANIC';
    const now = new Date();
    const points = input.points ?? [];
    const toolkitJsonField =
      input.toolkitAnalysisJson === undefined
        ? undefined
        : input.toolkitAnalysisJson === null
          ? Prisma.DbNull
          : (input.toolkitAnalysisJson as unknown as Prisma.InputJsonValue);

    const saved = await this.db.$transaction(async (tx) => {
      const report = await tx.youTubeVideoRetentionReport.upsert({
        where: {
          workspaceId_videoId_audienceType: {
            workspaceId: input.workspaceId,
            videoId: input.videoId,
            audienceType,
          },
        },
        update: {
          channelId: input.channelId,
          availabilityStatus: input.availabilityStatus,
          startDate: input.startDate ? toDateOnlyUtc(input.startDate) : null,
          endDate: input.endDate ? toDateOnlyUtc(input.endDate) : null,
          ...(input.points !== undefined ? { pointCount: points.length } : {}),
          introRetentionRatio: input.introRetentionRatio ?? null,
          medianWatchRatio: input.medianWatchRatio ?? null,
          endRetentionRatio: input.endRetentionRatio ?? null,
          steepestDropRatio: input.steepestDropRatio ?? null,
          steepestDropDelta: input.steepestDropDelta ?? null,
          ...(toolkitJsonField !== undefined ? { toolkitAnalysisJson: toolkitJsonField } : {}),
          lastErrorCode: input.lastErrorCode ?? null,
          lastErrorMessageSafe: input.lastErrorMessageSafe ?? null,
          syncedAt: now,
        },
        create: {
          workspaceId: input.workspaceId,
          channelId: input.channelId,
          videoId: input.videoId,
          audienceType,
          availabilityStatus: input.availabilityStatus,
          startDate: input.startDate ? toDateOnlyUtc(input.startDate) : null,
          endDate: input.endDate ? toDateOnlyUtc(input.endDate) : null,
          pointCount: points.length,
          introRetentionRatio: input.introRetentionRatio ?? null,
          medianWatchRatio: input.medianWatchRatio ?? null,
          endRetentionRatio: input.endRetentionRatio ?? null,
          steepestDropRatio: input.steepestDropRatio ?? null,
          steepestDropDelta: input.steepestDropDelta ?? null,
          ...(toolkitJsonField !== undefined ? { toolkitAnalysisJson: toolkitJsonField } : {}),
          lastErrorCode: input.lastErrorCode ?? null,
          lastErrorMessageSafe: input.lastErrorMessageSafe ?? null,
          syncedAt: now,
        },
      });

      if (input.points !== undefined) {
        await tx.youTubeVideoRetentionPoint.deleteMany({ where: { reportId: report.id } });
        if (points.length > 0) {
          await tx.youTubeVideoRetentionPoint.createMany({
            data: points.map((p) => ({
              reportId: report.id,
              elapsedVideoTimeRatio: p.elapsedVideoTimeRatio,
              audienceWatchRatio: p.audienceWatchRatio,
              relativeRetentionPerformance: p.relativeRetentionPerformance,
            })),
          });
        }
      }

      return tx.youTubeVideoRetentionReport.findUniqueOrThrow({
        where: { id: report.id },
        include: { points: { orderBy: { elapsedVideoTimeRatio: 'asc' } } },
      });
    });

    return {
      id: saved.id,
      workspaceId: saved.workspaceId,
      channelId: saved.channelId,
      videoId: saved.videoId,
      audienceType: saved.audienceType,
      availabilityStatus: saved.availabilityStatus as Phase4AvailabilityStatusDto,
      startDate: saved.startDate ? formatDateOnly(saved.startDate) : null,
      endDate: saved.endDate ? formatDateOnly(saved.endDate) : null,
      pointCount: saved.pointCount,
      introRetentionRatio: saved.introRetentionRatio,
      medianWatchRatio: saved.medianWatchRatio,
      endRetentionRatio: saved.endRetentionRatio,
      steepestDropRatio: saved.steepestDropRatio,
      steepestDropDelta: saved.steepestDropDelta,
      toolkitAnalysisJson:
        saved.toolkitAnalysisJson && typeof saved.toolkitAnalysisJson === 'object'
          ? (saved.toolkitAnalysisJson as unknown as RetentionToolkitAnalysisDto)
          : null,
      lastErrorCode: saved.lastErrorCode,
      lastErrorMessageSafe: saved.lastErrorMessageSafe,
      syncedAt: saved.syncedAt ? saved.syncedAt.toISOString() : null,
      points: saved.points.map((p) => ({
        elapsedVideoTimeRatio: p.elapsedVideoTimeRatio,
        audienceWatchRatio: p.audienceWatchRatio,
        relativeRetentionPerformance: p.relativeRetentionPerformance,
      })),
    };
  }
}

export const analyticsRepository = new AnalyticsRepository();
