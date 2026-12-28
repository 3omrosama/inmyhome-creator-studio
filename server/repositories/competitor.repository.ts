import {
  CompetitorTrackingStatus,
  Phase4DataAvailability,
  YouTubeSyncJobStatus,
  type PrismaClient,
} from '@prisma/client';
import { prisma as defaultPrisma } from '../db/prisma.ts';
import type {
  CompetitorChannelDto,
  CompetitorSnapshotDto,
  CompetitorSyncRunDto,
  CompetitorTrackingStatusDto,
  CompetitorVideoDto,
  Phase4AvailabilityStatusDto,
} from '../types.ts';
import { toDateOnlyUtc } from '../youtube/config.ts';
import { toSafeJsonCountString, toSafeJsonNumber } from './youtube.repository.ts';

function formatDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export class CompetitorRepository {
  private readonly db: PrismaClient;

  constructor(db: PrismaClient = defaultPrisma) {
    this.db = db;
  }

  private mapChannelDto(rec: {
    id: string;
    workspaceId: string;
    youtubeChannelId: string;
    handle: string | null;
    canonicalUrl: string;
    title: string;
    description: string | null;
    thumbnailUrl: string | null;
    country: string | null;
    publishedAt: Date | null;
    uploadsPlaylistId: string | null;
    subscriberCount: bigint | null;
    hiddenSubscriberCount: boolean;
    viewCount: bigint | null;
    videoCount: number | null;
    notes: string | null;
    tags: string[];
    status: CompetitorTrackingStatus;
    availabilityStatus: Phase4DataAvailability;
    lastSyncedAt: Date | null;
    lastSyncErrorCode: string | null;
    lastSyncErrorMessageSafe: string | null;
    createdAt: Date;
    updatedAt: Date;
    _count?: { videos: number; snapshots: number };
  }): CompetitorChannelDto {
    const hidden = rec.hiddenSubscriberCount;
    return {
      id: rec.id,
      workspaceId: rec.workspaceId,
      youtubeChannelId: rec.youtubeChannelId,
      handle: rec.handle,
      canonicalUrl: rec.canonicalUrl,
      title: rec.title,
      description: rec.description,
      thumbnailUrl: rec.thumbnailUrl,
      country: rec.country,
      publishedAt: rec.publishedAt ? rec.publishedAt.toISOString() : null,
      uploadsPlaylistId: rec.uploadsPlaylistId,
      subscriberCount: hidden ? null : toSafeJsonNumber(rec.subscriberCount),
      subscriberCountExact: hidden ? null : toSafeJsonCountString(rec.subscriberCount),
      hiddenSubscriberCount: hidden,
      viewCount: toSafeJsonNumber(rec.viewCount),
      viewCountExact: toSafeJsonCountString(rec.viewCount),
      videoCount: rec.videoCount,
      notes: rec.notes,
      tags: rec.tags,
      status: rec.status as CompetitorTrackingStatusDto,
      availabilityStatus: rec.availabilityStatus as Phase4AvailabilityStatusDto,
      lastSyncedAt: rec.lastSyncedAt ? rec.lastSyncedAt.toISOString() : null,
      lastSyncErrorCode: rec.lastSyncErrorCode,
      lastSyncErrorMessageSafe: rec.lastSyncErrorMessageSafe,
      trackedVideosCount: rec._count?.videos ?? 0,
      snapshotsCount: rec._count?.snapshots ?? 0,
      createdAt: rec.createdAt.toISOString(),
      updatedAt: rec.updatedAt.toISOString(),
    };
  }

  async listCompetitors(workspaceId: string): Promise<CompetitorChannelDto[]> {
    const rows = await this.db.competitorChannel.findMany({
      where: { workspaceId },
      include: { _count: { select: { videos: true, snapshots: true } } },
      orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
    });
    return rows.map((r) => this.mapChannelDto(r));
  }

  async getCompetitorById(
    workspaceId: string,
    competitorId: string,
  ): Promise<CompetitorChannelDto | null> {
    const row = await this.db.competitorChannel.findFirst({
      where: { id: competitorId, workspaceId },
      include: { _count: { select: { videos: true, snapshots: true } } },
    });
    return row ? this.mapChannelDto(row) : null;
  }

  async findByYouTubeChannelId(
    workspaceId: string,
    youtubeChannelId: string,
  ): Promise<CompetitorChannelDto | null> {
    const row = await this.db.competitorChannel.findUnique({
      where: { workspaceId_youtubeChannelId: { workspaceId, youtubeChannelId } },
      include: { _count: { select: { videos: true, snapshots: true } } },
    });
    return row ? this.mapChannelDto(row) : null;
  }

  async findByHandle(
    workspaceId: string,
    handle: string,
  ): Promise<CompetitorChannelDto | null> {
    const row = await this.db.competitorChannel.findFirst({
      where: {
        workspaceId,
        handle: { equals: handle, mode: 'insensitive' },
      },
      include: { _count: { select: { videos: true, snapshots: true } } },
    });
    return row ? this.mapChannelDto(row) : null;
  }

  async createCompetitor(input: {
    workspaceId: string;
    youtubeChannelId: string;
    handle: string | null;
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
    availabilityStatus?: Phase4DataAvailability;
    lastSyncedAt?: Date | null;
  }): Promise<CompetitorChannelDto> {
    const hidden = Boolean(input.hiddenSubscriberCount);
    const row = await this.db.competitorChannel.create({
      data: {
        workspaceId: input.workspaceId,
        youtubeChannelId: input.youtubeChannelId,
        handle: input.handle,
        canonicalUrl: input.canonicalUrl,
        title: input.title,
        description: input.description ?? null,
        thumbnailUrl: input.thumbnailUrl ?? null,
        country: input.country ?? null,
        publishedAt: input.publishedAt ?? null,
        uploadsPlaylistId: input.uploadsPlaylistId ?? null,
        subscriberCount: hidden ? null : input.subscriberCount ?? null,
        hiddenSubscriberCount: hidden,
        viewCount: input.viewCount ?? null,
        videoCount: input.videoCount ?? null,
        notes: input.notes ?? null,
        tags: input.tags ?? [],
        status: CompetitorTrackingStatus.ACTIVE,
        availabilityStatus: input.availabilityStatus ?? Phase4DataAvailability.PENDING,
        lastSyncedAt: input.lastSyncedAt ?? null,
      },
      include: { _count: { select: { videos: true, snapshots: true } } },
    });
    return this.mapChannelDto(row);
  }

  async updateCompetitorMetadata(
    workspaceId: string,
    competitorId: string,
    updates: {
      notes?: string | null;
      tags?: string[];
      status?: CompetitorTrackingStatus;
    },
  ): Promise<CompetitorChannelDto | null> {
    const existing = await this.db.competitorChannel.findFirst({
      where: { id: competitorId, workspaceId },
    });
    if (!existing) return null;

    const updated = await this.db.competitorChannel.update({
      where: { id: existing.id },
      data: updates,
      include: { _count: { select: { videos: true, snapshots: true } } },
    });
    return this.mapChannelDto(updated);
  }

  async updateCompetitorSyncedState(
    workspaceId: string,
    competitorId: string,
    data: {
      youtubeChannelId?: string;
      handle?: string | null;
      canonicalUrl?: string;
      title?: string;
      description?: string | null;
      thumbnailUrl?: string | null;
      country?: string | null;
      publishedAt?: Date | null;
      uploadsPlaylistId?: string | null;
      subscriberCount?: bigint | null;
      hiddenSubscriberCount?: boolean;
      viewCount?: bigint | null;
      videoCount?: number | null;
      status?: CompetitorTrackingStatus;
      availabilityStatus?: Phase4DataAvailability;
      lastSyncedAt?: Date | null;
      lastSyncErrorCode?: string | null;
      lastSyncErrorMessageSafe?: string | null;
    },
  ): Promise<CompetitorChannelDto | null> {
    const existing = await this.db.competitorChannel.findFirst({
      where: { id: competitorId, workspaceId },
    });
    if (!existing) return null;

    const updated = await this.db.competitorChannel.update({
      where: { id: existing.id },
      data: {
        ...data,
        ...(data.hiddenSubscriberCount ? { subscriberCount: null } : {}),
      },
      include: { _count: { select: { videos: true, snapshots: true } } },
    });
    return this.mapChannelDto(updated);
  }

  async deleteCompetitor(workspaceId: string, competitorId: string): Promise<boolean> {
    const res = await this.db.competitorChannel.deleteMany({
      where: { id: competitorId, workspaceId },
    });
    return res.count > 0;
  }

  async upsertSnapshot(input: {
    workspaceId: string;
    competitorId: string;
    snapshotDate: string;
    subscriberCount: bigint | null;
    hiddenSubscriberCount: boolean;
    viewCount: bigint | null;
    videoCount: number | null;
    recentAvgViews: number | null;
    recentAvgLikes: number | null;
    recentAvgComments: number | null;
    uploadsLast30d: number | null;
  }): Promise<CompetitorSnapshotDto> {
    const dateOnly = toDateOnlyUtc(input.snapshotDate);
    const hidden = input.hiddenSubscriberCount;
    const row = await this.db.competitorSnapshot.upsert({
      where: {
        competitorId_snapshotDate: {
          competitorId: input.competitorId,
          snapshotDate: dateOnly,
        },
      },
      update: {
        subscriberCount: hidden ? null : input.subscriberCount,
        hiddenSubscriberCount: hidden,
        viewCount: input.viewCount,
        videoCount: input.videoCount,
        recentAvgViews: input.recentAvgViews,
        recentAvgLikes: input.recentAvgLikes,
        recentAvgComments: input.recentAvgComments,
        uploadsLast30d: input.uploadsLast30d,
        capturedAt: new Date(),
      },
      create: {
        workspaceId: input.workspaceId,
        competitorId: input.competitorId,
        snapshotDate: dateOnly,
        subscriberCount: hidden ? null : input.subscriberCount,
        hiddenSubscriberCount: hidden,
        viewCount: input.viewCount,
        videoCount: input.videoCount,
        recentAvgViews: input.recentAvgViews,
        recentAvgLikes: input.recentAvgLikes,
        recentAvgComments: input.recentAvgComments,
        uploadsLast30d: input.uploadsLast30d,
      },
    });
    return {
      id: row.id,
      competitorId: row.competitorId,
      snapshotDate: formatDateOnly(row.snapshotDate),
      subscriberCount: row.hiddenSubscriberCount ? null : toSafeJsonNumber(row.subscriberCount),
      hiddenSubscriberCount: row.hiddenSubscriberCount,
      viewCount: toSafeJsonNumber(row.viewCount),
      videoCount: row.videoCount,
      recentAvgViews: row.recentAvgViews,
      recentAvgLikes: row.recentAvgLikes,
      recentAvgComments: row.recentAvgComments,
      uploadsLast30d: row.uploadsLast30d,
      capturedAt: row.capturedAt.toISOString(),
    };
  }

  async listSnapshots(
    workspaceId: string,
    competitorId: string,
    limit = 60,
  ): Promise<CompetitorSnapshotDto[]> {
    const rows = await this.db.competitorSnapshot.findMany({
      where: { workspaceId, competitorId },
      orderBy: { snapshotDate: 'asc' },
      take: limit,
    });
    return rows.map((row) => ({
      id: row.id,
      competitorId: row.competitorId,
      snapshotDate: formatDateOnly(row.snapshotDate),
      subscriberCount: row.hiddenSubscriberCount ? null : toSafeJsonNumber(row.subscriberCount),
      hiddenSubscriberCount: row.hiddenSubscriberCount,
      viewCount: toSafeJsonNumber(row.viewCount),
      videoCount: row.videoCount,
      recentAvgViews: row.recentAvgViews,
      recentAvgLikes: row.recentAvgLikes,
      recentAvgComments: row.recentAvgComments,
      uploadsLast30d: row.uploadsLast30d,
      capturedAt: row.capturedAt.toISOString(),
    }));
  }

  async upsertCompetitorVideos(
    workspaceId: string,
    competitorId: string,
    videos: Array<{
      youtubeVideoId: string;
      title: string;
      description: string;
      thumbnailUrl: string | null;
      publishedAt: Date | null;
      durationIso: string | null;
      durationSec: number | null;
      viewCount: bigint | null;
      likeCount: bigint | null;
      commentCount: bigint | null;
      tags: string[];
      categoryId: string | null;
    }>,
  ): Promise<number> {
    if (videos.length === 0) return 0;
    const now = new Date();
    let count = 0;

    for (const v of videos) {
      await this.db.competitorVideo.upsert({
        where: {
          competitorId_youtubeVideoId: {
            competitorId,
            youtubeVideoId: v.youtubeVideoId,
          },
        },
        update: {
          title: v.title,
          description: v.description,
          thumbnailUrl: v.thumbnailUrl,
          publishedAt: v.publishedAt,
          durationIso: v.durationIso,
          durationSec: v.durationSec,
          viewCount: v.viewCount,
          likeCount: v.likeCount,
          commentCount: v.commentCount,
          tags: v.tags,
          categoryId: v.categoryId,
          lastSyncedAt: now,
        },
        create: {
          workspaceId,
          competitorId,
          youtubeVideoId: v.youtubeVideoId,
          title: v.title,
          description: v.description,
          thumbnailUrl: v.thumbnailUrl,
          publishedAt: v.publishedAt,
          durationIso: v.durationIso,
          durationSec: v.durationSec,
          viewCount: v.viewCount,
          likeCount: v.likeCount,
          commentCount: v.commentCount,
          tags: v.tags,
          categoryId: v.categoryId,
          lastSyncedAt: now,
        },
      });
      count += 1;
    }
    return count;
  }

  async listCompetitorVideos(params: {
    workspaceId: string;
    competitorId: string;
    sort?: 'publishedAt' | 'views' | 'likes';
    limit?: number;
    offset?: number;
  }): Promise<{ videos: CompetitorVideoDto[]; total: number }> {
    const limit = Math.min(Math.max(params.limit ?? 25, 1), 100);
    const offset = Math.max(params.offset ?? 0, 0);
    const where = {
      workspaceId: params.workspaceId,
      competitorId: params.competitorId,
    };

    const orderBy =
      params.sort === 'views'
        ? { viewCount: 'desc' as const }
        : params.sort === 'likes'
          ? { likeCount: 'desc' as const }
          : { publishedAt: 'desc' as const };

    const [rows, total] = await Promise.all([
      this.db.competitorVideo.findMany({ where, orderBy, take: limit, skip: offset }),
      this.db.competitorVideo.count({ where }),
    ]);

    return {
      videos: rows.map((r) => ({
        id: r.id,
        competitorId: r.competitorId,
        youtubeVideoId: r.youtubeVideoId,
        title: r.title,
        description: r.description,
        thumbnailUrl: r.thumbnailUrl,
        publishedAt: r.publishedAt ? r.publishedAt.toISOString() : null,
        durationIso: r.durationIso,
        durationSec: r.durationSec,
        viewCount: toSafeJsonNumber(r.viewCount),
        likeCount: toSafeJsonNumber(r.likeCount),
        commentCount: toSafeJsonNumber(r.commentCount),
        tags: r.tags,
        categoryId: r.categoryId,
        lastSyncedAt: r.lastSyncedAt.toISOString(),
      })),
      total,
    };
  }

  async findActiveSyncRun(
    workspaceId: string,
    competitorId: string,
  ): Promise<CompetitorSyncRunDto | null> {
    const row = await this.db.competitorSyncRun.findFirst({
      where: {
        workspaceId,
        competitorId,
        status: { in: [YouTubeSyncJobStatus.QUEUED, YouTubeSyncJobStatus.PROCESSING] },
      },
      orderBy: { createdAt: 'desc' },
    });
    return row ? this.mapSyncRunDto(row) : null;
  }

  async createSyncRun(workspaceId: string, competitorId: string): Promise<CompetitorSyncRunDto> {
    const row = await this.db.competitorSyncRun.create({
      data: {
        workspaceId,
        competitorId,
        status: YouTubeSyncJobStatus.QUEUED,
      },
    });
    return this.mapSyncRunDto(row);
  }

  async updateSyncRun(
    runId: string,
    data: Partial<{
      status: YouTubeSyncJobStatus;
      queueJobId: string | null;
      itemsProcessed: number;
      quotaUnitsUsed: number;
      errorCode: string | null;
      errorMessageSafe: string | null;
      startedAt: Date | null;
      completedAt: Date | null;
    }>,
  ): Promise<CompetitorSyncRunDto> {
    const row = await this.db.competitorSyncRun.update({
      where: { id: runId },
      data,
    });
    return this.mapSyncRunDto(row);
  }

  async listSyncRuns(
    workspaceId: string,
    competitorId: string,
    limit = 10,
  ): Promise<CompetitorSyncRunDto[]> {
    const rows = await this.db.competitorSyncRun.findMany({
      where: { workspaceId, competitorId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.map((r) => this.mapSyncRunDto(r));
  }

  private mapSyncRunDto(row: {
    id: string;
    competitorId: string;
    status: YouTubeSyncJobStatus;
    queueJobId: string | null;
    itemsProcessed: number;
    quotaUnitsUsed: number;
    errorCode: string | null;
    errorMessageSafe: string | null;
    startedAt: Date | null;
    completedAt: Date | null;
    createdAt: Date;
  }): CompetitorSyncRunDto {
    return {
      id: row.id,
      competitorId: row.competitorId,
      status: row.status,
      queueJobId: row.queueJobId,
      itemsProcessed: row.itemsProcessed,
      quotaUnitsUsed: row.quotaUnitsUsed,
      errorCode: row.errorCode,
      errorMessageSafe: row.errorMessageSafe,
      startedAt: row.startedAt ? row.startedAt.toISOString() : null,
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };
  }
}

export const competitorRepository = new CompetitorRepository();
