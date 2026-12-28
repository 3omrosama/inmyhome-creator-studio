import {
  Prisma,
  QuotaBucket,
  YouTubeAccountStatus,
  YouTubeAvailabilityStatus,
  YouTubeChannelConnectionStatus,
  YouTubeMetricAvailability,
  YouTubeSyncJobStatus,
  YouTubeSyncMode,
  YouTubeSyncType,
  type PrismaClient,
} from '@prisma/client';
import { prisma as defaultPrisma } from '../db/prisma.ts';
import { toDateOnlyUtc } from '../youtube/config.ts';

/**
 * Converts Prisma BigInt values into JSON-safe numbers (or null) without throwing TypeError.
 */
export function toSafeJsonNumber(value: bigint | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'bigint') {
    if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
      return Number.MAX_SAFE_INTEGER;
    }
    if (value < BigInt(Number.MIN_SAFE_INTEGER)) {
      return Number.MIN_SAFE_INTEGER;
    }
    return Number(value);
  }
  return value;
}

export function toSafeJsonCountString(value: bigint | number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return String(value);
}

export interface SafeYouTubeAccountDto {
  id: string;
  workspaceId: string;
  googleSubjectId: string;
  email: string;
  scopes: string[];
  status: YouTubeAccountStatus;
  hasAccessToken: boolean;
  hasRefreshToken: boolean;
  tokenExpiresAt: string | null;
  tokenRefreshedAt: string | null;
  connectedAt: string;
  disconnectedAt: string | null;
  lastVerifiedAt: string | null;
  lastErrorCode: string | null;
  lastErrorCategory: string | null;
  updatedAt: string;
}

export interface InternalYouTubeAccountVaultRecord {
  id: string;
  workspaceId: string;
  googleSubjectId: string;
  email: string;
  accessTokenEnc: string | null;
  refreshTokenEnc: string | null;
  encryptionIv: string | null;
  encryptionAuthTag: string | null;
  refreshTokenIv: string | null;
  refreshTokenAuthTag: string | null;
  encryptionKeyVersion: number;
  tokenExpiresAt: Date | null;
  tokenRefreshedAt: Date | null;
  scopes: string[];
  status: YouTubeAccountStatus;
}

export interface YouTubeChannelDto {
  id: string;
  workspaceId: string;
  accountId: string;
  accountEmail: string;
  accountStatus: YouTubeAccountStatus;
  tokenExpiresAt: string | null;
  grantedScopes: string[];
  youtubeChannelId: string;
  title: string;
  description: string | null;
  handle: string | null;
  customUrl: string | null;
  thumbnailUrl: string | null;
  publishedAt: string | null;
  country: string | null;
  uploadsPlaylistId: string | null;
  subscriberCount: number;
  subscriberCountExact: string;
  hiddenSubscriberCount: boolean;
  videoCount: number;
  viewCount: number;
  viewCountExact: string;
  connectionStatus: YouTubeChannelConnectionStatus;
  connectedAt: string;
  disconnectedAt: string | null;
  lastSyncedAt: string | null;
  lastSuccessfulSyncAt: string | null;
  lastSyncErrorCode: string | null;
  analyticsSyncedAt: string | null;
  commentsSyncedAt: string | null;
  syncedVideosCount?: number;
  updatedAt: string;
}

export interface YouTubeVideoDto {
  id: string;
  workspaceId: string;
  channelId: string;
  youtubeVideoId: string;
  title: string;
  description: string;
  thumbnailUrl: string | null;
  publishedAt: string | null;
  durationIso: string | null;
  durationSec: number | null;
  categoryId: string | null;
  tags: string[];
  privacyStatus: string | null;
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
  availabilityStatus: YouTubeAvailabilityStatus;
  lastSyncedAt: string;
  updatedAt: string;
}

export interface MetricAvailabilityMap {
  views: YouTubeMetricAvailability;
  estimatedMinutesWatched: YouTubeMetricAvailability;
  averageViewDurationSec: YouTubeMetricAvailability;
  averageViewPercentage: YouTubeMetricAvailability;
  subscribersGained: YouTubeMetricAvailability;
  subscribersLost: YouTubeMetricAvailability;
  estimatedRevenueUsd: YouTubeMetricAvailability;
}

export interface YouTubeAnalyticsDailyDto {
  id: string;
  channelId: string;
  metricDate: string;
  views: number | null;
  estimatedMinutesWatched: number | null;
  averageViewDurationSec: number | null;
  averageViewPercentage: number | null;
  subscribersGained: number | null;
  subscribersLost: number | null;
  estimatedRevenueUsd: number | null;
  revenueAvailability: YouTubeMetricAvailability;
  currencyCode: string | null;
  metricAvailability: MetricAvailabilityMap;
  syncedAt: string;
}

export interface YouTubeVideoAnalyticsRowDto {
  videoId: string;
  youtubeVideoId: string;
  title: string;
  thumbnailUrl: string | null;
  publishedAt: string | null;
  views: number | null;
  estimatedMinutesWatched: number | null;
  averageViewDurationSec: number | null;
  averageViewPercentage: number | null;
  subscribersGained: number | null;
  subscribersLost: number | null;
  estimatedRevenueUsd: number | null;
  revenueAvailability: YouTubeMetricAvailability;
}

export interface YouTubeCommentDto {
  id: string;
  workspaceId: string;
  channelId: string;
  videoId: string;
  youtubeVideoId: string;
  videoTitle: string;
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
  publishedAt: string | null;
  updatedAtRemote: string | null;
  availabilityStatus: YouTubeAvailabilityStatus;
  lastSyncedAt: string;
  replies?: YouTubeCommentDto[];
}

export interface YouTubeSyncJobDto {
  id: string;
  workspaceId: string;
  channelId: string | null;
  channelTitle: string | null;
  accountId: string | null;
  queueName: string;
  bullmqJobId: string | null;
  syncType: YouTubeSyncType;
  mode: YouTubeSyncMode;
  priority: number;
  status: YouTubeSyncJobStatus;
  attemptCount: number;
  maxAttempts: number;
  itemsProcessed: number;
  quotaUnitsUsed: number;
  errorCategory: string | null;
  errorCode: string | null;
  errorMessageSafe: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface QuotaLedgerEntryDto {
  id: string;
  channelId: string | null;
  quotaDate: string;
  bucket: QuotaBucket;
  endpoint: string;
  operationName: string;
  unitsConsumed: number;
  status: string;
  httpStatus: number | null;
  errorReason: string | null;
  createdAt: string;
}

function formatDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function normalizeAvailabilityMap(raw: unknown, revenueFallback: YouTubeMetricAvailability): MetricAvailabilityMap {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const valid = (v: unknown, fb: YouTubeMetricAvailability): YouTubeMetricAvailability =>
    v === YouTubeMetricAvailability.AVAILABLE ||
    v === YouTubeMetricAvailability.UNAVAILABLE ||
    v === YouTubeMetricAvailability.UNAUTHORIZED
      ? v
      : fb;

  return {
    views: valid(rec.views, YouTubeMetricAvailability.UNAVAILABLE),
    estimatedMinutesWatched: valid(rec.estimatedMinutesWatched, YouTubeMetricAvailability.UNAVAILABLE),
    averageViewDurationSec: valid(rec.averageViewDurationSec, YouTubeMetricAvailability.UNAVAILABLE),
    averageViewPercentage: valid(rec.averageViewPercentage, YouTubeMetricAvailability.UNAVAILABLE),
    subscribersGained: valid(rec.subscribersGained, YouTubeMetricAvailability.UNAVAILABLE),
    subscribersLost: valid(rec.subscribersLost, YouTubeMetricAvailability.UNAVAILABLE),
    estimatedRevenueUsd: valid(rec.estimatedRevenueUsd, revenueFallback),
  };
}

export class YouTubeRepository {
  private readonly db: PrismaClient;

  constructor(db: PrismaClient = defaultPrisma) {
    this.db = db;
  }

  // ============================================================================
  // Accounts & Token Vault (Never expose ciphertexts in DTOs)
  // ============================================================================

  async upsertAccountTokens(input: {
    workspaceId: string;
    googleSubjectId: string;
    email: string;
    accessTokenEnc: string;
    encryptionIv: string;
    encryptionAuthTag: string;
    refreshTokenEnc: string | null;
    refreshTokenIv: string | null;
    refreshTokenAuthTag: string | null;
    encryptionKeyVersion: number;
    tokenExpiresAt: Date;
    scopes: string[];
  }): Promise<SafeYouTubeAccountDto> {
    const now = new Date();
    const existing = await this.db.youTubeAccount.findUnique({
      where: {
        workspaceId_googleSubjectId: {
          workspaceId: input.workspaceId,
          googleSubjectId: input.googleSubjectId,
        },
      },
    });

    const record = existing
      ? await this.db.youTubeAccount.update({
          where: { id: existing.id },
          data: {
            email: input.email.toLowerCase(),
            accessTokenEnc: input.accessTokenEnc,
            encryptionIv: input.encryptionIv,
            encryptionAuthTag: input.encryptionAuthTag,
            ...(input.refreshTokenEnc
              ? {
                  refreshTokenEnc: input.refreshTokenEnc,
                  refreshTokenIv: input.refreshTokenIv,
                  refreshTokenAuthTag: input.refreshTokenAuthTag,
                }
              : {}),
            encryptionKeyVersion: input.encryptionKeyVersion,
            tokenExpiresAt: input.tokenExpiresAt,
            tokenRefreshedAt: now,
            scopes: input.scopes,
            status: YouTubeAccountStatus.ACTIVE,
            disconnectedAt: null,
            lastVerifiedAt: now,
            lastErrorCode: null,
            lastErrorCategory: null,
          },
        })
      : await this.db.youTubeAccount.create({
          data: {
            workspaceId: input.workspaceId,
            googleSubjectId: input.googleSubjectId,
            email: input.email.toLowerCase(),
            accessTokenEnc: input.accessTokenEnc,
            encryptionIv: input.encryptionIv,
            encryptionAuthTag: input.encryptionAuthTag,
            refreshTokenEnc: input.refreshTokenEnc,
            refreshTokenIv: input.refreshTokenIv,
            refreshTokenAuthTag: input.refreshTokenAuthTag,
            encryptionKeyVersion: input.encryptionKeyVersion,
            tokenExpiresAt: input.tokenExpiresAt,
            tokenRefreshedAt: now,
            scopes: input.scopes,
            status: YouTubeAccountStatus.ACTIVE,
            connectedAt: now,
            lastVerifiedAt: now,
          },
        });

    return this.mapAccountToSafeDto(record);
  }

  async getAccountVaultById(
    workspaceId: string,
    accountId: string,
  ): Promise<InternalYouTubeAccountVaultRecord | null> {
    const rec = await this.db.youTubeAccount.findFirst({
      where: { id: accountId, workspaceId },
    });
    if (!rec) return null;
    return {
      id: rec.id,
      workspaceId: rec.workspaceId,
      googleSubjectId: rec.googleSubjectId,
      email: rec.email,
      accessTokenEnc: rec.accessTokenEnc,
      refreshTokenEnc: rec.refreshTokenEnc,
      encryptionIv: rec.encryptionIv,
      encryptionAuthTag: rec.encryptionAuthTag,
      refreshTokenIv: rec.refreshTokenIv,
      refreshTokenAuthTag: rec.refreshTokenAuthTag,
      encryptionKeyVersion: rec.encryptionKeyVersion,
      tokenExpiresAt: rec.tokenExpiresAt,
      tokenRefreshedAt: rec.tokenRefreshedAt,
      scopes: rec.scopes,
      status: rec.status,
    };
  }

  async updateRefreshedAccountTokens(input: {
    workspaceId: string;
    accountId: string;
    accessTokenEnc: string;
    encryptionIv: string;
    encryptionAuthTag: string;
    refreshTokenEnc?: string | null;
    refreshTokenIv?: string | null;
    refreshTokenAuthTag?: string | null;
    encryptionKeyVersion: number;
    tokenExpiresAt: Date;
    scopes?: string[];
  }): Promise<void> {
    const now = new Date();
    await this.db.youTubeAccount.updateMany({
      where: { id: input.accountId, workspaceId: input.workspaceId },
      data: {
        accessTokenEnc: input.accessTokenEnc,
        encryptionIv: input.encryptionIv,
        encryptionAuthTag: input.encryptionAuthTag,
        ...(input.refreshTokenEnc && input.refreshTokenIv && input.refreshTokenAuthTag
          ? {
              refreshTokenEnc: input.refreshTokenEnc,
              refreshTokenIv: input.refreshTokenIv,
              refreshTokenAuthTag: input.refreshTokenAuthTag,
            }
          : {}),
        encryptionKeyVersion: input.encryptionKeyVersion,
        tokenExpiresAt: input.tokenExpiresAt,
        tokenRefreshedAt: now,
        lastVerifiedAt: now,
        status: YouTubeAccountStatus.ACTIVE,
        lastErrorCode: null,
        lastErrorCategory: null,
        ...(input.scopes ? { scopes: input.scopes } : {}),
      },
    });
  }

  /**
   * Soft-revokes or disconnects an account: wipes encrypted tokens in PostgreSQL
   * and updates statuses on account + linked channels without deleting historical data.
   */
  async markAccountRevokedOrDisconnected(input: {
    workspaceId: string;
    accountId: string;
    accountStatus: YouTubeAccountStatus;
    channelStatus: YouTubeChannelConnectionStatus;
    wipeTokens: boolean;
    errorCode?: string | null;
    errorCategory?: string | null;
  }): Promise<void> {
    const now = new Date();
    await this.db.$transaction(async (tx) => {
      await tx.youTubeAccount.updateMany({
        where: { id: input.accountId, workspaceId: input.workspaceId },
        data: {
          status: input.accountStatus,
          ...(input.wipeTokens
            ? {
                accessTokenEnc: null,
                refreshTokenEnc: null,
                encryptionIv: null,
                encryptionAuthTag: null,
                refreshTokenIv: null,
                refreshTokenAuthTag: null,
                tokenExpiresAt: null,
              }
            : {
                accessTokenEnc: null,
                encryptionIv: null,
                encryptionAuthTag: null,
              }),
          disconnectedAt:
            input.accountStatus === YouTubeAccountStatus.DISCONNECTED ||
            input.accountStatus === YouTubeAccountStatus.REVOKED
              ? now
              : undefined,
          lastErrorCode: input.errorCode ?? null,
          lastErrorCategory: input.errorCategory ?? null,
        },
      });

      await tx.youTubeChannel.updateMany({
        where: { accountId: input.accountId, workspaceId: input.workspaceId },
        data: {
          connectionStatus: input.channelStatus,
          ...(input.channelStatus === YouTubeChannelConnectionStatus.DISCONNECTED
            ? { disconnectedAt: now }
            : {}),
          lastSyncErrorCode: input.errorCode ?? null,
        },
      });
    });
  }

  async countConnectedSummary(workspaceId: string): Promise<{
    connectedAccounts: number;
    connectedChannels: number;
  }> {
    const [connectedAccounts, connectedChannels] = await Promise.all([
      this.db.youTubeAccount.count({
        where: { workspaceId, status: YouTubeAccountStatus.ACTIVE },
      }),
      this.db.youTubeChannel.count({
        where: { workspaceId, connectionStatus: YouTubeChannelConnectionStatus.CONNECTED },
      }),
    ]);
    return { connectedAccounts, connectedChannels };
  }

  private mapAccountToSafeDto(rec: {
    id: string;
    workspaceId: string;
    googleSubjectId: string;
    email: string;
    scopes: string[];
    status: YouTubeAccountStatus;
    accessTokenEnc: string | null;
    refreshTokenEnc: string | null;
    tokenExpiresAt: Date | null;
    tokenRefreshedAt: Date | null;
    connectedAt: Date;
    disconnectedAt: Date | null;
    lastVerifiedAt: Date | null;
    lastErrorCode: string | null;
    lastErrorCategory: string | null;
    updatedAt: Date;
  }): SafeYouTubeAccountDto {
    return {
      id: rec.id,
      workspaceId: rec.workspaceId,
      googleSubjectId: rec.googleSubjectId,
      email: rec.email,
      scopes: rec.scopes,
      status: rec.status,
      hasAccessToken: Boolean(rec.accessTokenEnc),
      hasRefreshToken: Boolean(rec.refreshTokenEnc),
      tokenExpiresAt: rec.tokenExpiresAt ? rec.tokenExpiresAt.toISOString() : null,
      tokenRefreshedAt: rec.tokenRefreshedAt ? rec.tokenRefreshedAt.toISOString() : null,
      connectedAt: rec.connectedAt.toISOString(),
      disconnectedAt: rec.disconnectedAt ? rec.disconnectedAt.toISOString() : null,
      lastVerifiedAt: rec.lastVerifiedAt ? rec.lastVerifiedAt.toISOString() : null,
      lastErrorCode: rec.lastErrorCode,
      lastErrorCategory: rec.lastErrorCategory,
      updatedAt: rec.updatedAt.toISOString(),
    };
  }

  // ============================================================================
  // Channels
  // ============================================================================

  async upsertChannel(input: {
    workspaceId: string;
    accountId: string;
    youtubeChannelId: string;
    title: string;
    description?: string | null;
    handle?: string | null;
    customUrl?: string | null;
    thumbnailUrl?: string | null;
    publishedAt?: Date | null;
    country?: string | null;
    uploadsPlaylistId?: string | null;
    subscriberCount: bigint;
    hiddenSubscriberCount?: boolean;
    videoCount: number;
    viewCount: bigint;
    etag?: string | null;
    markSynced?: boolean;
  }): Promise<YouTubeChannelDto> {
    const now = new Date();
    const record = await this.db.youTubeChannel.upsert({
      where: {
        workspaceId_youtubeChannelId: {
          workspaceId: input.workspaceId,
          youtubeChannelId: input.youtubeChannelId,
        },
      },
      update: {
        accountId: input.accountId,
        title: input.title,
        description: input.description ?? null,
        handle: input.handle ?? null,
        customUrl: input.customUrl ?? null,
        thumbnailUrl: input.thumbnailUrl ?? null,
        publishedAt: input.publishedAt ?? null,
        country: input.country ?? null,
        uploadsPlaylistId: input.uploadsPlaylistId ?? undefined,
        subscriberCount: input.subscriberCount,
        hiddenSubscriberCount: input.hiddenSubscriberCount ?? false,
        videoCount: input.videoCount,
        viewCount: input.viewCount,
        connectionStatus: YouTubeChannelConnectionStatus.CONNECTED,
        disconnectedAt: null,
        lastSyncErrorCode: null,
        etag: input.etag ?? undefined,
        ...(input.markSynced ? { lastSyncedAt: now, lastSuccessfulSyncAt: now } : {}),
      },
      create: {
        workspaceId: input.workspaceId,
        accountId: input.accountId,
        youtubeChannelId: input.youtubeChannelId,
        title: input.title,
        description: input.description ?? null,
        handle: input.handle ?? null,
        customUrl: input.customUrl ?? null,
        thumbnailUrl: input.thumbnailUrl ?? null,
        publishedAt: input.publishedAt ?? null,
        country: input.country ?? null,
        uploadsPlaylistId: input.uploadsPlaylistId ?? null,
        subscriberCount: input.subscriberCount,
        hiddenSubscriberCount: input.hiddenSubscriberCount ?? false,
        videoCount: input.videoCount,
        viewCount: input.viewCount,
        connectionStatus: YouTubeChannelConnectionStatus.CONNECTED,
        connectedAt: now,
        etag: input.etag ?? null,
        ...(input.markSynced ? { lastSyncedAt: now, lastSuccessfulSyncAt: now } : {}),
      },
      include: {
        account: true,
        _count: { select: { videos: true } },
      },
    });

    return this.mapChannelToDto(record);
  }

  async listChannels(workspaceId: string): Promise<YouTubeChannelDto[]> {
    const rows = await this.db.youTubeChannel.findMany({
      where: { workspaceId },
      include: {
        account: true,
        _count: { select: { videos: true } },
      },
      orderBy: [{ connectionStatus: 'asc' }, { connectedAt: 'desc' }],
    });
    return rows.map((r) => this.mapChannelToDto(r));
  }

  async getChannelById(workspaceId: string, channelId: string): Promise<YouTubeChannelDto | null> {
    const row = await this.db.youTubeChannel.findFirst({
      where: { id: channelId, workspaceId },
      include: {
        account: true,
        _count: { select: { videos: true } },
      },
    });
    return row ? this.mapChannelToDto(row) : null;
  }

  async updateChannelSyncCheckpoints(
    workspaceId: string,
    channelId: string,
    data: {
      videoSyncCursor?: string | null;
      lastVideoPublishedAt?: Date | null;
      analyticsSyncedAt?: Date | null;
      commentsSyncedAt?: Date | null;
      lastSyncedAt?: Date;
      lastSuccessfulSyncAt?: Date;
      lastSyncErrorCode?: string | null;
      connectionStatus?: YouTubeChannelConnectionStatus;
    },
  ): Promise<void> {
    await this.db.youTubeChannel.updateMany({
      where: { id: channelId, workspaceId },
      data,
    });
  }

  private mapChannelToDto(rec: {
    id: string;
    workspaceId: string;
    accountId: string;
    youtubeChannelId: string;
    title: string;
    description: string | null;
    handle: string | null;
    customUrl: string | null;
    thumbnailUrl: string | null;
    publishedAt: Date | null;
    country: string | null;
    uploadsPlaylistId: string | null;
    subscriberCount: bigint;
    hiddenSubscriberCount: boolean;
    videoCount: number;
    viewCount: bigint;
    connectionStatus: YouTubeChannelConnectionStatus;
    connectedAt: Date;
    disconnectedAt: Date | null;
    lastSyncedAt: Date | null;
    lastSuccessfulSyncAt: Date | null;
    lastSyncErrorCode: string | null;
    analyticsSyncedAt: Date | null;
    commentsSyncedAt: Date | null;
    updatedAt: Date;
    account: {
      email: string;
      status: YouTubeAccountStatus;
      tokenExpiresAt: Date | null;
      scopes: string[];
    };
    _count?: { videos: number };
  }): YouTubeChannelDto {
    return {
      id: rec.id,
      workspaceId: rec.workspaceId,
      accountId: rec.accountId,
      accountEmail: rec.account.email,
      accountStatus: rec.account.status,
      tokenExpiresAt: rec.account.tokenExpiresAt ? rec.account.tokenExpiresAt.toISOString() : null,
      grantedScopes: rec.account.scopes,
      youtubeChannelId: rec.youtubeChannelId,
      title: rec.title,
      description: rec.description,
      handle: rec.handle,
      customUrl: rec.customUrl,
      thumbnailUrl: rec.thumbnailUrl,
      publishedAt: rec.publishedAt ? rec.publishedAt.toISOString() : null,
      country: rec.country,
      uploadsPlaylistId: rec.uploadsPlaylistId,
      subscriberCount: toSafeJsonNumber(rec.subscriberCount) ?? 0,
      subscriberCountExact: rec.subscriberCount.toString(),
      hiddenSubscriberCount: rec.hiddenSubscriberCount,
      videoCount: rec.videoCount,
      viewCount: toSafeJsonNumber(rec.viewCount) ?? 0,
      viewCountExact: rec.viewCount.toString(),
      connectionStatus: rec.connectionStatus,
      connectedAt: rec.connectedAt.toISOString(),
      disconnectedAt: rec.disconnectedAt ? rec.disconnectedAt.toISOString() : null,
      lastSyncedAt: rec.lastSyncedAt ? rec.lastSyncedAt.toISOString() : null,
      lastSuccessfulSyncAt: rec.lastSuccessfulSyncAt
        ? rec.lastSuccessfulSyncAt.toISOString()
        : null,
      lastSyncErrorCode: rec.lastSyncErrorCode,
      analyticsSyncedAt: rec.analyticsSyncedAt ? rec.analyticsSyncedAt.toISOString() : null,
      commentsSyncedAt: rec.commentsSyncedAt ? rec.commentsSyncedAt.toISOString() : null,
      syncedVideosCount: rec._count?.videos,
      updatedAt: rec.updatedAt.toISOString(),
    };
  }

  // ============================================================================
  // Videos
  // ============================================================================

  async upsertVideos(
    workspaceId: string,
    channelId: string,
    videos: Array<{
      youtubeVideoId: string;
      title: string;
      description: string;
      thumbnailUrl?: string | null;
      publishedAt?: Date | null;
      durationIso?: string | null;
      durationSec?: number | null;
      categoryId?: string | null;
      tags?: string[];
      privacyStatus?: string | null;
      viewCount?: bigint | null;
      likeCount?: bigint | null;
      commentCount?: bigint | null;
      availabilityStatus: YouTubeAvailabilityStatus;
      etag?: string | null;
    }>,
  ): Promise<number> {
    if (videos.length === 0) return 0;
    const now = new Date();
    let count = 0;

    for (const v of videos) {
      await this.db.youTubeVideo.upsert({
        where: {
          workspaceId_youtubeVideoId: {
            workspaceId,
            youtubeVideoId: v.youtubeVideoId,
          },
        },
        update: {
          channelId,
          title: v.title,
          description: v.description,
          thumbnailUrl: v.thumbnailUrl ?? null,
          publishedAt: v.publishedAt ?? null,
          durationIso: v.durationIso ?? null,
          durationSec: v.durationSec ?? null,
          categoryId: v.categoryId ?? null,
          tags: v.tags ?? [],
          privacyStatus: v.privacyStatus ?? null,
          viewCount: v.viewCount ?? null,
          likeCount: v.likeCount ?? null,
          commentCount: v.commentCount ?? null,
          availabilityStatus: v.availabilityStatus,
          etag: v.etag ?? null,
          lastSyncedAt: now,
        },
        create: {
          workspaceId,
          channelId,
          youtubeVideoId: v.youtubeVideoId,
          title: v.title,
          description: v.description,
          thumbnailUrl: v.thumbnailUrl ?? null,
          publishedAt: v.publishedAt ?? null,
          durationIso: v.durationIso ?? null,
          durationSec: v.durationSec ?? null,
          categoryId: v.categoryId ?? null,
          tags: v.tags ?? [],
          privacyStatus: v.privacyStatus ?? null,
          viewCount: v.viewCount ?? null,
          likeCount: v.likeCount ?? null,
          commentCount: v.commentCount ?? null,
          availabilityStatus: v.availabilityStatus,
          etag: v.etag ?? null,
          lastSyncedAt: now,
        },
      });
      count += 1;
    }

    return count;
  }

  async markMissingVideosUnavailable(
    workspaceId: string,
    channelId: string,
    youtubeVideoIds: string[],
    status: YouTubeAvailabilityStatus = YouTubeAvailabilityStatus.UNAVAILABLE,
  ): Promise<number> {
    if (youtubeVideoIds.length === 0) return 0;
    const res = await this.db.youTubeVideo.updateMany({
      where: {
        workspaceId,
        channelId,
        youtubeVideoId: { in: youtubeVideoIds },
      },
      data: {
        availabilityStatus: status,
        lastSyncedAt: new Date(),
      },
    });
    return res.count;
  }

  async listVideos(params: {
    workspaceId: string;
    channelId: string;
    search?: string;
    privacyStatus?: string;
    availabilityStatus?: string;
    sort?: 'publishedAt' | 'views' | 'likes';
    limit?: number;
    offset?: number;
  }): Promise<{ videos: YouTubeVideoDto[]; total: number }> {
    const limit = Math.min(Math.max(params.limit ?? 25, 1), 100);
    const offset = Math.max(params.offset ?? 0, 0);

    const where: Prisma.YouTubeVideoWhereInput = {
      workspaceId: params.workspaceId,
      channelId: params.channelId,
    };

    if (params.privacyStatus && params.privacyStatus !== 'all') {
      where.privacyStatus = params.privacyStatus;
    }
    if (
      params.availabilityStatus &&
      params.availabilityStatus !== 'all' &&
      Object.values(YouTubeAvailabilityStatus).includes(
        params.availabilityStatus as YouTubeAvailabilityStatus,
      )
    ) {
      where.availabilityStatus = params.availabilityStatus as YouTubeAvailabilityStatus;
    }
    if (params.search && params.search.trim().length > 0) {
      const q = params.search.trim();
      where.OR = [
        { title: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
        { youtubeVideoId: { contains: q, mode: 'insensitive' } },
      ];
    }

    const orderBy: Prisma.YouTubeVideoOrderByWithRelationInput =
      params.sort === 'views'
        ? { viewCount: 'desc' }
        : params.sort === 'likes'
          ? { likeCount: 'desc' }
          : { publishedAt: 'desc' };

    const [rows, total] = await Promise.all([
      this.db.youTubeVideo.findMany({
        where,
        orderBy,
        take: limit,
        skip: offset,
      }),
      this.db.youTubeVideo.count({ where }),
    ]);

    return {
      videos: rows.map((r) => this.mapVideoToDto(r)),
      total,
    };
  }

  async getVideoById(workspaceId: string, videoId: string): Promise<YouTubeVideoDto | null> {
    const row = await this.db.youTubeVideo.findFirst({
      where: { id: videoId, workspaceId },
    });
    return row ? this.mapVideoToDto(row) : null;
  }

  async listRecentAvailableVideosForChannel(
    workspaceId: string,
    channelId: string,
    limit = 25,
  ): Promise<Array<{ id: string; youtubeVideoId: string; title: string }>> {
    return this.db.youTubeVideo.findMany({
      where: {
        workspaceId,
        channelId,
        availabilityStatus: YouTubeAvailabilityStatus.AVAILABLE,
      },
      select: { id: true, youtubeVideoId: true, title: true },
      orderBy: { publishedAt: 'desc' },
      take: limit,
    });
  }

  async getVideoIdMapByYouTubeIds(
    workspaceId: string,
    channelId: string,
    youtubeVideoIds: string[],
  ): Promise<Map<string, string>> {
    if (youtubeVideoIds.length === 0) return new Map();
    const rows = await this.db.youTubeVideo.findMany({
      where: {
        workspaceId,
        channelId,
        youtubeVideoId: { in: youtubeVideoIds },
      },
      select: { id: true, youtubeVideoId: true },
    });
    return new Map(rows.map((r) => [r.youtubeVideoId, r.id]));
  }

  private mapVideoToDto(r: {
    id: string;
    workspaceId: string;
    channelId: string;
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
    lastSyncedAt: Date;
    updatedAt: Date;
  }): YouTubeVideoDto {
    return {
      id: r.id,
      workspaceId: r.workspaceId,
      channelId: r.channelId,
      youtubeVideoId: r.youtubeVideoId,
      title: r.title,
      description: r.description,
      thumbnailUrl: r.thumbnailUrl,
      publishedAt: r.publishedAt ? r.publishedAt.toISOString() : null,
      durationIso: r.durationIso,
      durationSec: r.durationSec,
      categoryId: r.categoryId,
      tags: r.tags,
      privacyStatus: r.privacyStatus,
      viewCount: toSafeJsonNumber(r.viewCount),
      likeCount: toSafeJsonNumber(r.likeCount),
      commentCount: toSafeJsonNumber(r.commentCount),
      availabilityStatus: r.availabilityStatus,
      lastSyncedAt: r.lastSyncedAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  // ============================================================================
  // Analytics (Channel Daily + Video-Level)
  // ============================================================================

  async upsertChannelAnalyticsDaily(
    workspaceId: string,
    channelId: string,
    rows: Array<{
      metricDate: string;
      views: bigint | null;
      estimatedMinutesWatched: bigint | null;
      averageViewDurationSec: number | null;
      averageViewPercentage: number | null;
      subscribersGained: number | null;
      subscribersLost: number | null;
      estimatedRevenueUsd: number | null;
      revenueAvailability: YouTubeMetricAvailability;
      currencyCode?: string | null;
      metricAvailability: MetricAvailabilityMap;
    }>,
  ): Promise<number> {
    const now = new Date();
    let count = 0;

    for (const row of rows) {
      const dateOnly = toDateOnlyUtc(row.metricDate);
      await this.db.youTubeAnalyticsDaily.upsert({
        where: {
          channelId_metricDate: {
            channelId,
            metricDate: dateOnly,
          },
        },
        update: {
          views: row.views,
          estimatedMinutesWatched: row.estimatedMinutesWatched,
          averageViewDurationSec: row.averageViewDurationSec,
          averageViewPercentage: row.averageViewPercentage,
          subscribersGained: row.subscribersGained,
          subscribersLost: row.subscribersLost,
          estimatedRevenueUsd: row.estimatedRevenueUsd,
          revenueAvailability: row.revenueAvailability,
          currencyCode: row.currencyCode ?? null,
          metricAvailabilityJson: row.metricAvailability as unknown as Prisma.InputJsonValue,
          syncedAt: now,
        },
        create: {
          workspaceId,
          channelId,
          metricDate: dateOnly,
          views: row.views,
          estimatedMinutesWatched: row.estimatedMinutesWatched,
          averageViewDurationSec: row.averageViewDurationSec,
          averageViewPercentage: row.averageViewPercentage,
          subscribersGained: row.subscribersGained,
          subscribersLost: row.subscribersLost,
          estimatedRevenueUsd: row.estimatedRevenueUsd,
          revenueAvailability: row.revenueAvailability,
          currencyCode: row.currencyCode ?? null,
          metricAvailabilityJson: row.metricAvailability as unknown as Prisma.InputJsonValue,
          syncedAt: now,
        },
      });
      count += 1;
    }

    return count;
  }

  async upsertVideoAnalyticsDaily(
    workspaceId: string,
    channelId: string,
    rows: Array<{
      videoId: string;
      metricDate: string;
      views: bigint | null;
      estimatedMinutesWatched: bigint | null;
      averageViewDurationSec: number | null;
      averageViewPercentage: number | null;
      subscribersGained: number | null;
      subscribersLost: number | null;
      estimatedRevenueUsd: number | null;
      revenueAvailability: YouTubeMetricAvailability;
      metricAvailability: MetricAvailabilityMap;
    }>,
  ): Promise<number> {
    const now = new Date();
    let count = 0;

    for (const row of rows) {
      const dateOnly = toDateOnlyUtc(row.metricDate);
      await this.db.youTubeVideoAnalyticsDaily.upsert({
        where: {
          videoId_metricDate: {
            videoId: row.videoId,
            metricDate: dateOnly,
          },
        },
        update: {
          views: row.views,
          estimatedMinutesWatched: row.estimatedMinutesWatched,
          averageViewDurationSec: row.averageViewDurationSec,
          averageViewPercentage: row.averageViewPercentage,
          subscribersGained: row.subscribersGained,
          subscribersLost: row.subscribersLost,
          estimatedRevenueUsd: row.estimatedRevenueUsd,
          revenueAvailability: row.revenueAvailability,
          metricAvailabilityJson: row.metricAvailability as unknown as Prisma.InputJsonValue,
          syncedAt: now,
        },
        create: {
          workspaceId,
          channelId,
          videoId: row.videoId,
          metricDate: dateOnly,
          views: row.views,
          estimatedMinutesWatched: row.estimatedMinutesWatched,
          averageViewDurationSec: row.averageViewDurationSec,
          averageViewPercentage: row.averageViewPercentage,
          subscribersGained: row.subscribersGained,
          subscribersLost: row.subscribersLost,
          estimatedRevenueUsd: row.estimatedRevenueUsd,
          revenueAvailability: row.revenueAvailability,
          metricAvailabilityJson: row.metricAvailability as unknown as Prisma.InputJsonValue,
          syncedAt: now,
        },
      });
      count += 1;
    }

    return count;
  }

  async getChannelAnalyticsReport(params: {
    workspaceId: string;
    channelId: string;
    startDate: string;
    endDate: string;
  }): Promise<{
    daily: YouTubeAnalyticsDailyDto[];
    videoPerformance: YouTubeVideoAnalyticsRowDto[];
  }> {
    const start = toDateOnlyUtc(params.startDate);
    const end = toDateOnlyUtc(params.endDate);

    const [dailyRows, videoRows] = await Promise.all([
      this.db.youTubeAnalyticsDaily.findMany({
        where: {
          workspaceId: params.workspaceId,
          channelId: params.channelId,
          metricDate: { gte: start, lte: end },
        },
        orderBy: { metricDate: 'asc' },
      }),
      this.db.youTubeVideoAnalyticsDaily.findMany({
        where: {
          workspaceId: params.workspaceId,
          channelId: params.channelId,
          metricDate: { gte: start, lte: end },
        },
        include: {
          video: {
            select: {
              id: true,
              youtubeVideoId: true,
              title: true,
              thumbnailUrl: true,
              publishedAt: true,
            },
          },
        },
        orderBy: [{ views: 'desc' }, { metricDate: 'desc' }],
        take: 200,
      }),
    ]);

    const daily: YouTubeAnalyticsDailyDto[] = dailyRows.map((r) => ({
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

    // Aggregate per video across the selected date range without substituting unavailable values with zero
    const byVideo = new Map<
      string,
      {
        video: (typeof videoRows)[number]['video'];
        views: number | null;
        minutes: number | null;
        avgDurSum: number;
        avgDurCount: number;
        avgPctSum: number;
        avgPctCount: number;
        subsGained: number | null;
        subsLost: number | null;
        revenue: number | null;
        revenueAvailability: YouTubeMetricAvailability;
      }
    >();

    for (const r of videoRows) {
      let agg = byVideo.get(r.videoId);
      if (!agg) {
        agg = {
          video: r.video,
          views: null,
          minutes: null,
          avgDurSum: 0,
          avgDurCount: 0,
          avgPctSum: 0,
          avgPctCount: 0,
          subsGained: null,
          subsLost: null,
          revenue: null,
          revenueAvailability: r.revenueAvailability,
        };
        byVideo.set(r.videoId, agg);
      }
      const v = toSafeJsonNumber(r.views);
      if (v !== null) agg.views = (agg.views ?? 0) + v;
      const m = toSafeJsonNumber(r.estimatedMinutesWatched);
      if (m !== null) agg.minutes = (agg.minutes ?? 0) + m;
      if (r.averageViewDurationSec !== null) {
        agg.avgDurSum += r.averageViewDurationSec;
        agg.avgDurCount += 1;
      }
      if (r.averageViewPercentage !== null) {
        agg.avgPctSum += r.averageViewPercentage;
        agg.avgPctCount += 1;
      }
      if (r.subscribersGained !== null) agg.subsGained = (agg.subsGained ?? 0) + r.subscribersGained;
      if (r.subscribersLost !== null) agg.subsLost = (agg.subsLost ?? 0) + r.subscribersLost;
      if (r.estimatedRevenueUsd !== null) {
        agg.revenue = Number(((agg.revenue ?? 0) + r.estimatedRevenueUsd).toFixed(4));
        agg.revenueAvailability = YouTubeMetricAvailability.AVAILABLE;
      } else if (
        agg.revenueAvailability !== YouTubeMetricAvailability.AVAILABLE &&
        r.revenueAvailability === YouTubeMetricAvailability.UNAUTHORIZED
      ) {
        agg.revenueAvailability = YouTubeMetricAvailability.UNAUTHORIZED;
      }
    }

    const videoPerformance: YouTubeVideoAnalyticsRowDto[] = Array.from(byVideo.values())
      .map((agg) => ({
        videoId: agg.video.id,
        youtubeVideoId: agg.video.youtubeVideoId,
        title: agg.video.title,
        thumbnailUrl: agg.video.thumbnailUrl,
        publishedAt: agg.video.publishedAt ? agg.video.publishedAt.toISOString() : null,
        views: agg.views,
        estimatedMinutesWatched: agg.minutes,
        averageViewDurationSec:
          agg.avgDurCount > 0 ? Number((agg.avgDurSum / agg.avgDurCount).toFixed(1)) : null,
        averageViewPercentage:
          agg.avgPctCount > 0 ? Number((agg.avgPctSum / agg.avgPctCount).toFixed(1)) : null,
        subscribersGained: agg.subsGained,
        subscribersLost: agg.subsLost,
        estimatedRevenueUsd: agg.revenue,
        revenueAvailability: agg.revenueAvailability,
      }))
      .sort((a, b) => (b.views ?? -1) - (a.views ?? -1))
      .slice(0, 50);

    return { daily, videoPerformance };
  }

  // ============================================================================
  // Read-Only Comments & Replies
  // ============================================================================

  async upsertComments(
    workspaceId: string,
    channelId: string,
    videoId: string,
    comments: Array<{
      youtubeCommentId: string;
      youtubeThreadId?: string | null;
      parentYoutubeCommentId?: string | null;
      isReply: boolean;
      textDisplay: string;
      textOriginal?: string | null;
      authorDisplayName?: string | null;
      authorChannelId?: string | null;
      authorProfileImageUrl?: string | null;
      likeCount: number;
      totalReplyCount: number;
      publishedAt?: Date | null;
      updatedAtRemote?: Date | null;
      availabilityStatus: YouTubeAvailabilityStatus;
    }>,
  ): Promise<number> {
    if (comments.length === 0) return 0;
    const now = new Date();
    let count = 0;

    for (const c of comments) {
      await this.db.youTubeComment.upsert({
        where: {
          workspaceId_youtubeCommentId: {
            workspaceId,
            youtubeCommentId: c.youtubeCommentId,
          },
        },
        update: {
          channelId,
          videoId,
          youtubeThreadId: c.youtubeThreadId ?? null,
          parentYoutubeCommentId: c.parentYoutubeCommentId ?? null,
          isReply: c.isReply,
          textDisplay: c.textDisplay,
          textOriginal: c.textOriginal ?? null,
          authorDisplayName: c.authorDisplayName ?? null,
          authorChannelId: c.authorChannelId ?? null,
          authorProfileImageUrl: c.authorProfileImageUrl ?? null,
          likeCount: c.likeCount,
          totalReplyCount: c.totalReplyCount,
          publishedAt: c.publishedAt ?? null,
          updatedAtRemote: c.updatedAtRemote ?? null,
          availabilityStatus: c.availabilityStatus,
          lastSyncedAt: now,
        },
        create: {
          workspaceId,
          channelId,
          videoId,
          youtubeCommentId: c.youtubeCommentId,
          youtubeThreadId: c.youtubeThreadId ?? null,
          parentYoutubeCommentId: c.parentYoutubeCommentId ?? null,
          isReply: c.isReply,
          textDisplay: c.textDisplay,
          textOriginal: c.textOriginal ?? null,
          authorDisplayName: c.authorDisplayName ?? null,
          authorChannelId: c.authorChannelId ?? null,
          authorProfileImageUrl: c.authorProfileImageUrl ?? null,
          likeCount: c.likeCount,
          totalReplyCount: c.totalReplyCount,
          publishedAt: c.publishedAt ?? null,
          updatedAtRemote: c.updatedAtRemote ?? null,
          availabilityStatus: c.availabilityStatus,
          lastSyncedAt: now,
        },
      });
      count += 1;
    }

    return count;
  }

  async listCommentsWithReplies(params: {
    workspaceId: string;
    channelId: string;
    videoId?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ comments: YouTubeCommentDto[]; total: number }> {
    const limit = Math.min(Math.max(params.limit ?? 25, 1), 100);
    const offset = Math.max(params.offset ?? 0, 0);

    const where: Prisma.YouTubeCommentWhereInput = {
      workspaceId: params.workspaceId,
      channelId: params.channelId,
      isReply: false,
    };

    if (params.videoId && params.videoId !== 'all') {
      where.videoId = params.videoId;
    }
    if (params.search && params.search.trim().length > 0) {
      const q = params.search.trim();
      where.OR = [
        { textDisplay: { contains: q, mode: 'insensitive' } },
        { authorDisplayName: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [topLevel, total] = await Promise.all([
      this.db.youTubeComment.findMany({
        where,
        include: {
          video: { select: { youtubeVideoId: true, title: true } },
        },
        orderBy: { publishedAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      this.db.youTubeComment.count({ where }),
    ]);

    const parentIds = topLevel.map((c) => c.youtubeCommentId);
    const replyRows =
      parentIds.length > 0
        ? await this.db.youTubeComment.findMany({
            where: {
              workspaceId: params.workspaceId,
              channelId: params.channelId,
              isReply: true,
              parentYoutubeCommentId: { in: parentIds },
            },
            include: {
              video: { select: { youtubeVideoId: true, title: true } },
            },
            orderBy: { publishedAt: 'asc' },
          })
        : [];

    const repliesByParent = new Map<string, YouTubeCommentDto[]>();
    for (const r of replyRows) {
      if (!r.parentYoutubeCommentId) continue;
      const list = repliesByParent.get(r.parentYoutubeCommentId) ?? [];
      list.push(this.mapCommentToDto(r));
      repliesByParent.set(r.parentYoutubeCommentId, list);
    }

    return {
      comments: topLevel.map((c) => ({
        ...this.mapCommentToDto(c),
        replies: repliesByParent.get(c.youtubeCommentId) ?? [],
      })),
      total,
    };
  }

  private mapCommentToDto(c: {
    id: string;
    workspaceId: string;
    channelId: string;
    videoId: string;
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
    lastSyncedAt: Date;
    video: { youtubeVideoId: string; title: string };
  }): YouTubeCommentDto {
    return {
      id: c.id,
      workspaceId: c.workspaceId,
      channelId: c.channelId,
      videoId: c.videoId,
      youtubeVideoId: c.video.youtubeVideoId,
      videoTitle: c.video.title,
      youtubeCommentId: c.youtubeCommentId,
      youtubeThreadId: c.youtubeThreadId,
      parentYoutubeCommentId: c.parentYoutubeCommentId,
      isReply: c.isReply,
      textDisplay: c.textDisplay,
      textOriginal: c.textOriginal,
      authorDisplayName: c.authorDisplayName,
      authorChannelId: c.authorChannelId,
      authorProfileImageUrl: c.authorProfileImageUrl,
      likeCount: c.likeCount,
      totalReplyCount: c.totalReplyCount,
      publishedAt: c.publishedAt ? c.publishedAt.toISOString() : null,
      updatedAtRemote: c.updatedAtRemote ? c.updatedAtRemote.toISOString() : null,
      availabilityStatus: c.availabilityStatus,
      lastSyncedAt: c.lastSyncedAt.toISOString(),
    };
  }

  // ============================================================================
  // Quota Ledger
  // ============================================================================

  async recordQuotaUsage(input: {
    workspaceId: string;
    channelId?: string | null;
    quotaDate: string;
    bucket: QuotaBucket;
    endpoint: string;
    operationName: string;
    unitsConsumed: number;
    status: string;
    httpStatus?: number | null;
    errorReason?: string | null;
  }): Promise<void> {
    await this.db.youTubeQuotaLedger.create({
      data: {
        workspaceId: input.workspaceId,
        channelId: input.channelId ?? null,
        quotaDate: toDateOnlyUtc(input.quotaDate),
        bucket: input.bucket,
        endpoint: input.endpoint,
        operationName: input.operationName,
        unitsConsumed: input.unitsConsumed,
        status: input.status,
        httpStatus: input.httpStatus ?? null,
        errorReason: input.errorReason ?? null,
      },
    });
  }

  async getDailyQuotaUsage(
    workspaceId: string,
    quotaDate: string,
  ): Promise<{
    totalUnits: number;
    byOperation: Array<{ operationName: string; calls: number; units: number }>;
    recentFailures: QuotaLedgerEntryDto[];
  }> {
    const dateOnly = toDateOnlyUtc(quotaDate);
    const rows = await this.db.youTubeQuotaLedger.findMany({
      where: {
        workspaceId,
        quotaDate: dateOnly,
      },
      orderBy: { createdAt: 'desc' },
    });

    let totalUnits = 0;
    const opMap = new Map<string, { operationName: string; calls: number; units: number }>();
    const recentFailures: QuotaLedgerEntryDto[] = [];

    for (const r of rows) {
      totalUnits += r.unitsConsumed;
      const existing = opMap.get(r.operationName) ?? {
        operationName: r.operationName,
        calls: 0,
        units: 0,
      };
      existing.calls += 1;
      existing.units += r.unitsConsumed;
      opMap.set(r.operationName, existing);

      if (r.status !== 'SUCCEEDED' && recentFailures.length < 20) {
        recentFailures.push({
          id: r.id,
          channelId: r.channelId,
          quotaDate: formatDateOnly(r.quotaDate),
          bucket: r.bucket,
          endpoint: r.endpoint,
          operationName: r.operationName,
          unitsConsumed: r.unitsConsumed,
          status: r.status,
          httpStatus: r.httpStatus,
          errorReason: r.errorReason,
          createdAt: r.createdAt.toISOString(),
        });
      }
    }

    return {
      totalUnits,
      byOperation: Array.from(opMap.values()).sort((a, b) => b.units - a.units),
      recentFailures,
    };
  }

  // ============================================================================
  // Dedicated YouTubeSyncJob Persistence
  // ============================================================================

  async findActiveSyncJobByDedupeKey(
    workspaceId: string,
    dedupeKey: string,
  ): Promise<YouTubeSyncJobDto | null> {
    const row = await this.db.youTubeSyncJob.findFirst({
      where: {
        workspaceId,
        dedupeKey,
        status: { in: [YouTubeSyncJobStatus.QUEUED, YouTubeSyncJobStatus.PROCESSING] },
      },
      include: { channel: { select: { title: true } } },
    });
    return row ? this.mapSyncJobToDto(row) : null;
  }

  async createSyncJob(input: {
    workspaceId: string;
    channelId?: string | null;
    accountId?: string | null;
    queueName: string;
    bullmqJobId?: string | null;
    dedupeKey?: string | null;
    syncType: YouTubeSyncType;
    mode: YouTubeSyncMode;
    priority: number;
    maxAttempts?: number;
  }): Promise<YouTubeSyncJobDto> {
    const row = await this.db.youTubeSyncJob.create({
      data: {
        workspaceId: input.workspaceId,
        channelId: input.channelId ?? null,
        accountId: input.accountId ?? null,
        queueName: input.queueName,
        bullmqJobId: input.bullmqJobId ?? null,
        dedupeKey: input.dedupeKey ?? null,
        syncType: input.syncType,
        mode: input.mode,
        priority: input.priority,
        maxAttempts: input.maxAttempts ?? 5,
        status: YouTubeSyncJobStatus.QUEUED,
      },
      include: { channel: { select: { title: true } } },
    });
    return this.mapSyncJobToDto(row);
  }

  async updateSyncJob(
    jobId: string,
    data: {
      bullmqJobId?: string | null;
      status?: YouTubeSyncJobStatus;
      attemptCount?: number;
      checkpointJson?: Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput;
      itemsProcessed?: number;
      quotaUnitsUsed?: number;
      errorCategory?: string | null;
      errorCode?: string | null;
      errorMessageSafe?: string | null;
      startedAt?: Date | null;
      completedAt?: Date | null;
    },
  ): Promise<void> {
    await this.db.youTubeSyncJob.update({
      where: { id: jobId },
      data,
    });
  }

  async getSyncJobById(workspaceId: string, jobId: string): Promise<YouTubeSyncJobDto | null> {
    const row = await this.db.youTubeSyncJob.findFirst({
      where: { id: jobId, workspaceId },
      include: { channel: { select: { title: true } } },
    });
    return row ? this.mapSyncJobToDto(row) : null;
  }

  async listSyncJobs(params: {
    workspaceId: string;
    channelId?: string;
    status?: string;
    syncType?: string;
    limit?: number;
  }): Promise<YouTubeSyncJobDto[]> {
    const where: Prisma.YouTubeSyncJobWhereInput = {
      workspaceId: params.workspaceId,
    };
    if (params.channelId && params.channelId !== 'all') {
      where.channelId = params.channelId;
    }
    if (
      params.status &&
      params.status !== 'all' &&
      Object.values(YouTubeSyncJobStatus).includes(params.status as YouTubeSyncJobStatus)
    ) {
      where.status = params.status as YouTubeSyncJobStatus;
    }
    if (
      params.syncType &&
      params.syncType !== 'all' &&
      Object.values(YouTubeSyncType).includes(params.syncType as YouTubeSyncType)
    ) {
      where.syncType = params.syncType as YouTubeSyncType;
    }

    const rows = await this.db.youTubeSyncJob.findMany({
      where,
      include: { channel: { select: { title: true } } },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(params.limit ?? 50, 1), 100),
    });
    return rows.map((r) => this.mapSyncJobToDto(r));
  }

  async cancelActiveJobsForChannel(workspaceId: string, channelId: string): Promise<number> {
    const res = await this.db.youTubeSyncJob.updateMany({
      where: {
        workspaceId,
        channelId,
        status: { in: [YouTubeSyncJobStatus.QUEUED, YouTubeSyncJobStatus.DEFERRED_QUOTA] },
      },
      data: {
        status: YouTubeSyncJobStatus.CANCELLED,
        completedAt: new Date(),
        errorCode: 'CHANNEL_DISCONNECTED',
        errorMessageSafe: 'Cancelled because channel was disconnected.',
      },
    });
    return res.count;
  }

  private mapSyncJobToDto(r: {
    id: string;
    workspaceId: string;
    channelId: string | null;
    accountId: string | null;
    queueName: string;
    bullmqJobId: string | null;
    syncType: YouTubeSyncType;
    mode: YouTubeSyncMode;
    priority: number;
    status: YouTubeSyncJobStatus;
    attemptCount: number;
    maxAttempts: number;
    itemsProcessed: number;
    quotaUnitsUsed: number;
    errorCategory: string | null;
    errorCode: string | null;
    errorMessageSafe: string | null;
    startedAt: Date | null;
    completedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    channel?: { title: string } | null;
  }): YouTubeSyncJobDto {
    return {
      id: r.id,
      workspaceId: r.workspaceId,
      channelId: r.channelId,
      channelTitle: r.channel?.title ?? null,
      accountId: r.accountId,
      queueName: r.queueName,
      bullmqJobId: r.bullmqJobId,
      syncType: r.syncType,
      mode: r.mode,
      priority: r.priority,
      status: r.status,
      attemptCount: r.attemptCount,
      maxAttempts: r.maxAttempts,
      itemsProcessed: r.itemsProcessed,
      quotaUnitsUsed: r.quotaUnitsUsed,
      errorCategory: r.errorCategory,
      errorCode: r.errorCode,
      errorMessageSafe: r.errorMessageSafe,
      startedAt: r.startedAt ? r.startedAt.toISOString() : null,
      completedAt: r.completedAt ? r.completedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }
}

export const youtubeRepository = new YouTubeRepository();
