import crypto from 'node:crypto';
import {
  QuotaBucket,
  YouTubeAccountStatus,
  YouTubeAvailabilityStatus,
  YouTubeChannelConnectionStatus,
  YouTubeMetricAvailability,
  YouTubeSyncJobStatus,
  YouTubeSyncMode,
  YouTubeSyncType,
} from '@prisma/client';
import type { AppendAuditInput, AuditRepository } from '../../server/repositories/audit.repository.ts';
import type { WorkspaceRepository } from '../../server/repositories/workspace.repository.ts';
import {
  toSafeJsonNumber,
  type InternalYouTubeAccountVaultRecord,
  type MetricAvailabilityMap,
  type QuotaLedgerEntryDto,
  type SafeYouTubeAccountDto,
  type YouTubeAnalyticsDailyDto,
  type YouTubeChannelDto,
  type YouTubeCommentDto,
  type YouTubeRepository,
  type YouTubeSyncJobDto,
  type YouTubeVideoAnalyticsRowDto,
  type YouTubeVideoDto,
} from '../../server/repositories/youtube.repository.ts';
import type { AuditLogRecord, WorkspaceSettings } from '../../server/types.ts';

export interface StoredAccountRow extends InternalYouTubeAccountVaultRecord {
  connectedAt: Date;
  disconnectedAt: Date | null;
  lastVerifiedAt: Date | null;
  lastErrorCode: string | null;
  lastErrorCategory: string | null;
  updatedAt: Date;
}

export interface StoredChannelRow {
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
  etag: string | null;
  videoSyncCursor: string | null;
  lastVideoPublishedAt: Date | null;
  analyticsSyncedAt: Date | null;
  commentsSyncedAt: Date | null;
  updatedAt: Date;
}

export interface StoredVideoRow {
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
  etag: string | null;
  lastSyncedAt: Date;
  updatedAt: Date;
}

export interface StoredAnalyticsDailyRow {
  id: string;
  workspaceId: string;
  channelId: string;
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
  syncedAt: Date;
}

export interface StoredVideoAnalyticsRow {
  id: string;
  workspaceId: string;
  channelId: string;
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
  syncedAt: Date;
}

export interface StoredCommentRow {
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
}

export interface StoredSyncJobRow {
  id: string;
  workspaceId: string;
  channelId: string | null;
  accountId: string | null;
  queueName: string;
  bullmqJobId: string | null;
  dedupeKey: string | null;
  syncType: YouTubeSyncType;
  mode: YouTubeSyncMode;
  priority: number;
  status: YouTubeSyncJobStatus;
  attemptCount: number;
  maxAttempts: number;
  checkpointJson: unknown;
  itemsProcessed: number;
  quotaUnitsUsed: number;
  errorCategory: string | null;
  errorCode: string | null;
  errorMessageSafe: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredQuotaRow {
  id: string;
  workspaceId: string;
  channelId: string | null;
  quotaDate: string;
  bucket: QuotaBucket;
  endpoint: string;
  operationName: string;
  unitsConsumed: number;
  status: string;
  httpStatus: number | null;
  errorReason: string | null;
  createdAt: Date;
}

export function createInMemoryYouTubeHarness(hardStopPct = 85) {
  const accounts = new Map<string, StoredAccountRow>();
  const channels = new Map<string, StoredChannelRow>();
  const videos = new Map<string, StoredVideoRow>();
  const dailyAnalytics = new Map<string, StoredAnalyticsDailyRow>();
  const videoAnalytics = new Map<string, StoredVideoAnalyticsRow>();
  const comments = new Map<string, StoredCommentRow>();
  const syncJobs = new Map<string, StoredSyncJobRow>();
  const quotaLedger: StoredQuotaRow[] = [];
  const auditEvents: AuditLogRecord[] = [];

  const workspaceSettings: WorkspaceSettings = {
    workspaceId: 'ws_1',
    workspaceName: 'NDS Creator Studio',
    defaultLocale: 'en',
    defaultTheme: 'dark',
    timezone: 'UTC',
    youtubeQuotaHardStopPct: hardStopPct,
    requireExplicitPublishApproval: true,
    invalidateApprovalOnEdit: true,
    updatedAt: new Date().toISOString(),
  };

  const mapAccount = (r: StoredAccountRow): SafeYouTubeAccountDto => ({
    id: r.id,
    workspaceId: r.workspaceId,
    googleSubjectId: r.googleSubjectId,
    email: r.email,
    scopes: [...r.scopes],
    status: r.status,
    hasAccessToken: Boolean(r.accessTokenEnc),
    hasRefreshToken: Boolean(r.refreshTokenEnc),
    tokenExpiresAt: r.tokenExpiresAt ? r.tokenExpiresAt.toISOString() : null,
    tokenRefreshedAt: r.tokenRefreshedAt ? r.tokenRefreshedAt.toISOString() : null,
    connectedAt: r.connectedAt.toISOString(),
    disconnectedAt: r.disconnectedAt ? r.disconnectedAt.toISOString() : null,
    lastVerifiedAt: r.lastVerifiedAt ? r.lastVerifiedAt.toISOString() : null,
    lastErrorCode: r.lastErrorCode,
    lastErrorCategory: r.lastErrorCategory,
    updatedAt: r.updatedAt.toISOString(),
  });

  const mapChannel = (r: StoredChannelRow): YouTubeChannelDto => {
    const acct = accounts.get(r.accountId);
    const syncedVideosCount = Array.from(videos.values()).filter(
      (v) => v.channelId === r.id,
    ).length;
    return {
      id: r.id,
      workspaceId: r.workspaceId,
      accountId: r.accountId,
      accountEmail: acct?.email ?? 'unknown@example.com',
      accountStatus: acct?.status ?? YouTubeAccountStatus.ACTIVE,
      tokenExpiresAt: acct?.tokenExpiresAt ? acct.tokenExpiresAt.toISOString() : null,
      grantedScopes: acct ? [...acct.scopes] : [],
      youtubeChannelId: r.youtubeChannelId,
      title: r.title,
      description: r.description,
      handle: r.handle,
      customUrl: r.customUrl,
      thumbnailUrl: r.thumbnailUrl,
      publishedAt: r.publishedAt ? r.publishedAt.toISOString() : null,
      country: r.country,
      uploadsPlaylistId: r.uploadsPlaylistId,
      subscriberCount: toSafeJsonNumber(r.subscriberCount) ?? 0,
      subscriberCountExact: r.subscriberCount.toString(),
      hiddenSubscriberCount: r.hiddenSubscriberCount,
      videoCount: r.videoCount,
      viewCount: toSafeJsonNumber(r.viewCount) ?? 0,
      viewCountExact: r.viewCount.toString(),
      connectionStatus: r.connectionStatus,
      connectedAt: r.connectedAt.toISOString(),
      disconnectedAt: r.disconnectedAt ? r.disconnectedAt.toISOString() : null,
      lastSyncedAt: r.lastSyncedAt ? r.lastSyncedAt.toISOString() : null,
      lastSuccessfulSyncAt: r.lastSuccessfulSyncAt ? r.lastSuccessfulSyncAt.toISOString() : null,
      lastSyncErrorCode: r.lastSyncErrorCode,
      analyticsSyncedAt: r.analyticsSyncedAt ? r.analyticsSyncedAt.toISOString() : null,
      commentsSyncedAt: r.commentsSyncedAt ? r.commentsSyncedAt.toISOString() : null,
      syncedVideosCount,
      updatedAt: r.updatedAt.toISOString(),
    };
  };

  const mapVideo = (r: StoredVideoRow): YouTubeVideoDto => ({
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
    tags: [...r.tags],
    privacyStatus: r.privacyStatus,
    viewCount: toSafeJsonNumber(r.viewCount),
    likeCount: toSafeJsonNumber(r.likeCount),
    commentCount: toSafeJsonNumber(r.commentCount),
    availabilityStatus: r.availabilityStatus,
    lastSyncedAt: r.lastSyncedAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  });

  const mapSyncJob = (r: StoredSyncJobRow): YouTubeSyncJobDto => ({
    id: r.id,
    workspaceId: r.workspaceId,
    channelId: r.channelId,
    channelTitle: r.channelId ? (channels.get(r.channelId)?.title ?? null) : null,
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
  });

  const youtubeRepo = {
    upsertAccountTokens: async (input: Parameters<YouTubeRepository['upsertAccountTokens']>[0]) => {
      const existing = Array.from(accounts.values()).find(
        (a) => a.workspaceId === input.workspaceId && a.googleSubjectId === input.googleSubjectId,
      );
      const now = new Date();
      if (existing) {
        existing.email = input.email.toLowerCase();
        existing.accessTokenEnc = input.accessTokenEnc;
        existing.encryptionIv = input.encryptionIv;
        existing.encryptionAuthTag = input.encryptionAuthTag;
        if (input.refreshTokenEnc) {
          existing.refreshTokenEnc = input.refreshTokenEnc;
          existing.refreshTokenIv = input.refreshTokenIv;
          existing.refreshTokenAuthTag = input.refreshTokenAuthTag;
        }
        existing.encryptionKeyVersion = input.encryptionKeyVersion;
        existing.tokenExpiresAt = input.tokenExpiresAt;
        existing.tokenRefreshedAt = now;
        existing.scopes = [...input.scopes];
        existing.status = YouTubeAccountStatus.ACTIVE;
        existing.disconnectedAt = null;
        existing.lastVerifiedAt = now;
        existing.lastErrorCode = null;
        existing.lastErrorCategory = null;
        existing.updatedAt = now;
        return mapAccount(existing);
      }
      const id = `yta_${crypto.randomUUID().slice(0, 8)}`;
      const created: StoredAccountRow = {
        id,
        workspaceId: input.workspaceId,
        googleSubjectId: input.googleSubjectId,
        email: input.email.toLowerCase(),
        accessTokenEnc: input.accessTokenEnc,
        refreshTokenEnc: input.refreshTokenEnc,
        encryptionIv: input.encryptionIv,
        encryptionAuthTag: input.encryptionAuthTag,
        refreshTokenIv: input.refreshTokenIv,
        refreshTokenAuthTag: input.refreshTokenAuthTag,
        encryptionKeyVersion: input.encryptionKeyVersion,
        tokenExpiresAt: input.tokenExpiresAt,
        tokenRefreshedAt: now,
        scopes: [...input.scopes],
        status: YouTubeAccountStatus.ACTIVE,
        connectedAt: now,
        disconnectedAt: null,
        lastVerifiedAt: now,
        lastErrorCode: null,
        lastErrorCategory: null,
        updatedAt: now,
      };
      accounts.set(id, created);
      return mapAccount(created);
    },

    getAccountVaultById: async (workspaceId: string, accountId: string) => {
      const a = accounts.get(accountId);
      if (!a || a.workspaceId !== workspaceId) return null;
      return { ...a, scopes: [...a.scopes] };
    },

    updateRefreshedAccountTokens: async (
      input: Parameters<YouTubeRepository['updateRefreshedAccountTokens']>[0],
    ) => {
      const a = accounts.get(input.accountId);
      if (!a || a.workspaceId !== input.workspaceId) return;
      a.accessTokenEnc = input.accessTokenEnc;
      a.encryptionIv = input.encryptionIv;
      a.encryptionAuthTag = input.encryptionAuthTag;
      if (input.refreshTokenEnc && input.refreshTokenIv && input.refreshTokenAuthTag) {
        a.refreshTokenEnc = input.refreshTokenEnc;
        a.refreshTokenIv = input.refreshTokenIv;
        a.refreshTokenAuthTag = input.refreshTokenAuthTag;
      }
      a.encryptionKeyVersion = input.encryptionKeyVersion;
      a.tokenExpiresAt = input.tokenExpiresAt;
      a.tokenRefreshedAt = new Date();
      a.lastVerifiedAt = new Date();
      a.status = YouTubeAccountStatus.ACTIVE;
      a.lastErrorCode = null;
      a.lastErrorCategory = null;
      if (input.scopes) a.scopes = [...input.scopes];
      a.updatedAt = new Date();
    },

    markAccountRevokedOrDisconnected: async (
      input: Parameters<YouTubeRepository['markAccountRevokedOrDisconnected']>[0],
    ) => {
      const now = new Date();
      const a = accounts.get(input.accountId);
      if (a && a.workspaceId === input.workspaceId) {
        a.status = input.accountStatus;
        if (input.wipeTokens) {
          a.accessTokenEnc = null;
          a.refreshTokenEnc = null;
          a.encryptionIv = null;
          a.encryptionAuthTag = null;
          a.refreshTokenIv = null;
          a.refreshTokenAuthTag = null;
          a.tokenExpiresAt = null;
        } else {
          a.accessTokenEnc = null;
          a.encryptionIv = null;
          a.encryptionAuthTag = null;
        }
        a.disconnectedAt = now;
        a.lastErrorCode = input.errorCode ?? null;
        a.lastErrorCategory = input.errorCategory ?? null;
        a.updatedAt = now;
      }
      for (const ch of channels.values()) {
        if (ch.accountId === input.accountId && ch.workspaceId === input.workspaceId) {
          ch.connectionStatus = input.channelStatus;
          if (input.channelStatus === YouTubeChannelConnectionStatus.DISCONNECTED) {
            ch.disconnectedAt = now;
          }
          ch.lastSyncErrorCode = input.errorCode ?? null;
          ch.updatedAt = now;
        }
      }
    },

    countConnectedSummary: async (workspaceId: string) => ({
      connectedAccounts: Array.from(accounts.values()).filter(
        (a) => a.workspaceId === workspaceId && a.status === YouTubeAccountStatus.ACTIVE,
      ).length,
      connectedChannels: Array.from(channels.values()).filter(
        (c) =>
          c.workspaceId === workspaceId &&
          c.connectionStatus === YouTubeChannelConnectionStatus.CONNECTED,
      ).length,
    }),

    upsertChannel: async (input: Parameters<YouTubeRepository['upsertChannel']>[0]) => {
      const now = new Date();
      const existing = Array.from(channels.values()).find(
        (c) => c.workspaceId === input.workspaceId && c.youtubeChannelId === input.youtubeChannelId,
      );
      if (existing) {
        existing.accountId = input.accountId;
        existing.title = input.title;
        existing.description = input.description ?? null;
        existing.handle = input.handle ?? null;
        existing.customUrl = input.customUrl ?? null;
        existing.thumbnailUrl = input.thumbnailUrl ?? null;
        existing.publishedAt = input.publishedAt ?? null;
        existing.country = input.country ?? null;
        if (input.uploadsPlaylistId !== undefined) existing.uploadsPlaylistId = input.uploadsPlaylistId;
        existing.subscriberCount = input.subscriberCount;
        existing.hiddenSubscriberCount = input.hiddenSubscriberCount ?? false;
        existing.videoCount = input.videoCount;
        existing.viewCount = input.viewCount;
        existing.connectionStatus = YouTubeChannelConnectionStatus.CONNECTED;
        existing.disconnectedAt = null;
        existing.lastSyncErrorCode = null;
        if (input.etag !== undefined) existing.etag = input.etag;
        if (input.markSynced) {
          existing.lastSyncedAt = now;
          existing.lastSuccessfulSyncAt = now;
        }
        existing.updatedAt = now;
        return mapChannel(existing);
      }
      const id = `ytc_${crypto.randomUUID().slice(0, 8)}`;
      const created: StoredChannelRow = {
        id,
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
        disconnectedAt: null,
        lastSyncedAt: input.markSynced ? now : null,
        lastSuccessfulSyncAt: input.markSynced ? now : null,
        lastSyncErrorCode: null,
        etag: input.etag ?? null,
        videoSyncCursor: null,
        lastVideoPublishedAt: null,
        analyticsSyncedAt: null,
        commentsSyncedAt: null,
        updatedAt: now,
      };
      channels.set(id, created);
      return mapChannel(created);
    },

    listChannels: async (workspaceId: string) =>
      Array.from(channels.values())
        .filter((c) => c.workspaceId === workspaceId)
        .map(mapChannel),

    getChannelById: async (workspaceId: string, channelId: string) => {
      const c = channels.get(channelId);
      if (!c || c.workspaceId !== workspaceId) return null;
      return mapChannel(c);
    },

    updateChannelSyncCheckpoints: async (
      workspaceId: string,
      channelId: string,
      data: Parameters<YouTubeRepository['updateChannelSyncCheckpoints']>[2],
    ) => {
      const c = channels.get(channelId);
      if (!c || c.workspaceId !== workspaceId) return;
      Object.assign(c, data, { updatedAt: new Date() });
    },

    upsertVideos: async (
      workspaceId: string,
      channelId: string,
      list: Parameters<YouTubeRepository['upsertVideos']>[2],
    ) => {
      const now = new Date();
      for (const v of list) {
        const existing = Array.from(videos.values()).find(
          (row) => row.workspaceId === workspaceId && row.youtubeVideoId === v.youtubeVideoId,
        );
        if (existing) {
          Object.assign(existing, {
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
            updatedAt: now,
          });
        } else {
          const id = `ytv_${crypto.randomUUID().slice(0, 8)}`;
          videos.set(id, {
            id,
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
            updatedAt: now,
          });
        }
      }
      return list.length;
    },

    markMissingVideosUnavailable: async (
      workspaceId: string,
      channelId: string,
      youtubeVideoIds: string[],
      status: YouTubeAvailabilityStatus = YouTubeAvailabilityStatus.UNAVAILABLE,
    ) => {
      let count = 0;
      for (const v of videos.values()) {
        if (
          v.workspaceId === workspaceId &&
          v.channelId === channelId &&
          youtubeVideoIds.includes(v.youtubeVideoId)
        ) {
          v.availabilityStatus = status;
          v.lastSyncedAt = new Date();
          count += 1;
        }
      }
      return count;
    },

    listVideos: async (params: Parameters<YouTubeRepository['listVideos']>[0]) => {
      let list = Array.from(videos.values()).filter(
        (v) => v.workspaceId === params.workspaceId && v.channelId === params.channelId,
      );
      if (params.privacyStatus && params.privacyStatus !== 'all') {
        list = list.filter((v) => v.privacyStatus === params.privacyStatus);
      }
      if (params.availabilityStatus && params.availabilityStatus !== 'all') {
        list = list.filter((v) => v.availabilityStatus === params.availabilityStatus);
      }
      if (params.search && params.search.trim()) {
        const q = params.search.trim().toLowerCase();
        list = list.filter(
          (v) =>
            v.title.toLowerCase().includes(q) ||
            v.description.toLowerCase().includes(q) ||
            v.youtubeVideoId.toLowerCase().includes(q),
        );
      }
      list.sort((a, b) => {
        if (params.sort === 'views') return Number((b.viewCount ?? 0n) - (a.viewCount ?? 0n));
        if (params.sort === 'likes') return Number((b.likeCount ?? 0n) - (a.likeCount ?? 0n));
        return (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0);
      });
      const total = list.length;
      const offset = params.offset ?? 0;
      const limit = params.limit ?? 25;
      return {
        videos: list.slice(offset, offset + limit).map(mapVideo),
        total,
      };
    },

    getVideoById: async (workspaceId: string, videoId: string) => {
      const v = videos.get(videoId);
      if (!v || v.workspaceId !== workspaceId) return null;
      return mapVideo(v);
    },

    listRecentAvailableVideosForChannel: async (
      workspaceId: string,
      channelId: string,
      limit = 25,
    ) =>
      Array.from(videos.values())
        .filter(
          (v) =>
            v.workspaceId === workspaceId &&
            v.channelId === channelId &&
            v.availabilityStatus === YouTubeAvailabilityStatus.AVAILABLE,
        )
        .sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0))
        .slice(0, limit)
        .map((v) => ({ id: v.id, youtubeVideoId: v.youtubeVideoId, title: v.title })),

    getVideoIdMapByYouTubeIds: async (
      workspaceId: string,
      channelId: string,
      youtubeVideoIds: string[],
    ) => {
      const m = new Map<string, string>();
      for (const v of videos.values()) {
        if (
          v.workspaceId === workspaceId &&
          v.channelId === channelId &&
          youtubeVideoIds.includes(v.youtubeVideoId)
        ) {
          m.set(v.youtubeVideoId, v.id);
        }
      }
      return m;
    },

    upsertChannelAnalyticsDaily: async (
      workspaceId: string,
      channelId: string,
      rows: Parameters<YouTubeRepository['upsertChannelAnalyticsDaily']>[2],
    ) => {
      for (const r of rows) {
        const key = `${channelId}:${r.metricDate}`;
        const existing = dailyAnalytics.get(key);
        dailyAnalytics.set(key, {
          id: existing?.id ?? `yad_${crypto.randomUUID().slice(0, 8)}`,
          workspaceId,
          channelId,
          metricDate: r.metricDate,
          views: r.views,
          estimatedMinutesWatched: r.estimatedMinutesWatched,
          averageViewDurationSec: r.averageViewDurationSec,
          averageViewPercentage: r.averageViewPercentage,
          subscribersGained: r.subscribersGained,
          subscribersLost: r.subscribersLost,
          estimatedRevenueUsd: r.estimatedRevenueUsd,
          revenueAvailability: r.revenueAvailability,
          currencyCode: r.currencyCode ?? null,
          metricAvailability: r.metricAvailability,
          syncedAt: new Date(),
        });
      }
      return rows.length;
    },

    upsertVideoAnalyticsDaily: async (
      workspaceId: string,
      channelId: string,
      rows: Parameters<YouTubeRepository['upsertVideoAnalyticsDaily']>[2],
    ) => {
      for (const r of rows) {
        const key = `${r.videoId}:${r.metricDate}`;
        const existing = videoAnalytics.get(key);
        videoAnalytics.set(key, {
          id: existing?.id ?? `yva_${crypto.randomUUID().slice(0, 8)}`,
          workspaceId,
          channelId,
          videoId: r.videoId,
          metricDate: r.metricDate,
          views: r.views,
          estimatedMinutesWatched: r.estimatedMinutesWatched,
          averageViewDurationSec: r.averageViewDurationSec,
          averageViewPercentage: r.averageViewPercentage,
          subscribersGained: r.subscribersGained,
          subscribersLost: r.subscribersLost,
          estimatedRevenueUsd: r.estimatedRevenueUsd,
          revenueAvailability: r.revenueAvailability,
          metricAvailability: r.metricAvailability,
          syncedAt: new Date(),
        });
      }
      return rows.length;
    },

    getChannelAnalyticsReport: async (params: {
      workspaceId: string;
      channelId: string;
      startDate: string;
      endDate: string;
    }) => {
      const daily: YouTubeAnalyticsDailyDto[] = Array.from(dailyAnalytics.values())
        .filter(
          (r) =>
            r.workspaceId === params.workspaceId &&
            r.channelId === params.channelId &&
            r.metricDate >= params.startDate &&
            r.metricDate <= params.endDate,
        )
        .sort((a, b) => a.metricDate.localeCompare(b.metricDate))
        .map((r) => ({
          id: r.id,
          channelId: r.channelId,
          metricDate: r.metricDate,
          views: toSafeJsonNumber(r.views),
          estimatedMinutesWatched: toSafeJsonNumber(r.estimatedMinutesWatched),
          averageViewDurationSec: r.averageViewDurationSec,
          averageViewPercentage: r.averageViewPercentage,
          subscribersGained: r.subscribersGained,
          subscribersLost: r.subscribersLost,
          estimatedRevenueUsd: r.estimatedRevenueUsd,
          revenueAvailability: r.revenueAvailability,
          currencyCode: r.currencyCode,
          metricAvailability: r.metricAvailability,
          syncedAt: r.syncedAt.toISOString(),
        }));

      const videoPerformance: YouTubeVideoAnalyticsRowDto[] = Array.from(videoAnalytics.values())
        .filter(
          (r) =>
            r.workspaceId === params.workspaceId &&
            r.channelId === params.channelId &&
            r.metricDate >= params.startDate &&
            r.metricDate <= params.endDate,
        )
        .map((r) => {
          const vid = videos.get(r.videoId);
          return {
            videoId: r.videoId,
            youtubeVideoId: vid?.youtubeVideoId ?? '',
            title: vid?.title ?? 'Unknown',
            thumbnailUrl: vid?.thumbnailUrl ?? null,
            publishedAt: vid?.publishedAt ? vid.publishedAt.toISOString() : null,
            views: toSafeJsonNumber(r.views),
            estimatedMinutesWatched: toSafeJsonNumber(r.estimatedMinutesWatched),
            averageViewDurationSec: r.averageViewDurationSec,
            averageViewPercentage: r.averageViewPercentage,
            subscribersGained: r.subscribersGained,
            subscribersLost: r.subscribersLost,
            estimatedRevenueUsd: r.estimatedRevenueUsd,
            revenueAvailability: r.revenueAvailability,
          };
        });

      return { daily, videoPerformance };
    },

    upsertComments: async (
      workspaceId: string,
      channelId: string,
      videoId: string,
      list: Parameters<YouTubeRepository['upsertComments']>[3],
    ) => {
      const now = new Date();
      for (const c of list) {
        const existing = Array.from(comments.values()).find(
          (row) => row.workspaceId === workspaceId && row.youtubeCommentId === c.youtubeCommentId,
        );
        if (existing) {
          Object.assign(existing, { ...c, channelId, videoId, lastSyncedAt: now });
        } else {
          const id = `ytcm_${crypto.randomUUID().slice(0, 8)}`;
          comments.set(id, {
            id,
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
          });
        }
      }
      return list.length;
    },

    listCommentsWithReplies: async (params: {
      workspaceId: string;
      channelId: string;
      videoId?: string;
      search?: string;
      limit?: number;
      offset?: number;
    }) => {
      const all = Array.from(comments.values()).filter(
        (c) => c.workspaceId === params.workspaceId && c.channelId === params.channelId,
      );
      let top = all.filter((c) => !c.isReply);
      if (params.videoId && params.videoId !== 'all') {
        top = top.filter((c) => c.videoId === params.videoId);
      }
      if (params.search && params.search.trim()) {
        const q = params.search.trim().toLowerCase();
        top = top.filter(
          (c) =>
            c.textDisplay.toLowerCase().includes(q) ||
            (c.authorDisplayName || '').toLowerCase().includes(q),
        );
      }
      const mapC = (c: StoredCommentRow): YouTubeCommentDto => {
        const v = videos.get(c.videoId);
        return {
          id: c.id,
          workspaceId: c.workspaceId,
          channelId: c.channelId,
          videoId: c.videoId,
          youtubeVideoId: v?.youtubeVideoId ?? '',
          videoTitle: v?.title ?? '',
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
      };
      return {
        total: top.length,
        comments: top.map((t) => ({
          ...mapC(t),
          replies: all
            .filter((r) => r.isReply && r.parentYoutubeCommentId === t.youtubeCommentId)
            .map(mapC),
        })),
      };
    },

    recordQuotaUsage: async (input: Parameters<YouTubeRepository['recordQuotaUsage']>[0]) => {
      quotaLedger.push({
        id: `q_${quotaLedger.length + 1}`,
        workspaceId: input.workspaceId,
        channelId: input.channelId ?? null,
        quotaDate: input.quotaDate,
        bucket: input.bucket,
        endpoint: input.endpoint,
        operationName: input.operationName,
        unitsConsumed: input.unitsConsumed,
        status: input.status,
        httpStatus: input.httpStatus ?? null,
        errorReason: input.errorReason ?? null,
        createdAt: new Date(),
      });
    },

    getDailyQuotaUsage: async (workspaceId: string, quotaDate: string) => {
      const rows = quotaLedger.filter(
        (r) => r.workspaceId === workspaceId && r.quotaDate === quotaDate,
      );
      let totalUnits = 0;
      const opMap = new Map<string, { operationName: string; calls: number; units: number }>();
      const recentFailures: QuotaLedgerEntryDto[] = [];
      for (const r of rows) {
        totalUnits += r.unitsConsumed;
        const entry = opMap.get(r.operationName) ?? {
          operationName: r.operationName,
          calls: 0,
          units: 0,
        };
        entry.calls += 1;
        entry.units += r.unitsConsumed;
        opMap.set(r.operationName, entry);
        if (r.status !== 'SUCCEEDED') {
          recentFailures.push({
            id: r.id,
            channelId: r.channelId,
            quotaDate: r.quotaDate,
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
        byOperation: Array.from(opMap.values()),
        recentFailures,
      };
    },

    findActiveSyncJobByDedupeKey: async (workspaceId: string, dedupeKey: string) => {
      const row = Array.from(syncJobs.values()).find(
        (j) =>
          j.workspaceId === workspaceId &&
          j.dedupeKey === dedupeKey &&
          (j.status === YouTubeSyncJobStatus.QUEUED ||
            j.status === YouTubeSyncJobStatus.PROCESSING),
      );
      return row ? mapSyncJob(row) : null;
    },

    createSyncJob: async (input: Parameters<YouTubeRepository['createSyncJob']>[0]) => {
      const now = new Date();
      const id = `ysj_${crypto.randomUUID().slice(0, 8)}`;
      const row: StoredSyncJobRow = {
        id,
        workspaceId: input.workspaceId,
        channelId: input.channelId ?? null,
        accountId: input.accountId ?? null,
        queueName: input.queueName,
        bullmqJobId: input.bullmqJobId ?? null,
        dedupeKey: input.dedupeKey ?? null,
        syncType: input.syncType,
        mode: input.mode,
        priority: input.priority,
        status: YouTubeSyncJobStatus.QUEUED,
        attemptCount: 0,
        maxAttempts: input.maxAttempts ?? 5,
        checkpointJson: null,
        itemsProcessed: 0,
        quotaUnitsUsed: 0,
        errorCategory: null,
        errorCode: null,
        errorMessageSafe: null,
        startedAt: null,
        completedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      syncJobs.set(id, row);
      return mapSyncJob(row);
    },

    updateSyncJob: async (
      jobId: string,
      data: Parameters<YouTubeRepository['updateSyncJob']>[1],
    ) => {
      const row = syncJobs.get(jobId);
      if (!row) return;
      Object.assign(row, data, { updatedAt: new Date() });
    },

    getSyncJobById: async (workspaceId: string, jobId: string) => {
      const row = syncJobs.get(jobId);
      if (!row || row.workspaceId !== workspaceId) return null;
      return mapSyncJob(row);
    },

    listSyncJobs: async (params: { workspaceId: string; channelId?: string }) =>
      Array.from(syncJobs.values())
        .filter(
          (j) =>
            j.workspaceId === params.workspaceId &&
            (!params.channelId || params.channelId === 'all' || j.channelId === params.channelId),
        )
        .map(mapSyncJob),

    cancelActiveJobsForChannel: async (workspaceId: string, channelId: string) => {
      let count = 0;
      for (const j of syncJobs.values()) {
        if (
          j.workspaceId === workspaceId &&
          j.channelId === channelId &&
          (j.status === YouTubeSyncJobStatus.QUEUED ||
            j.status === YouTubeSyncJobStatus.DEFERRED_QUOTA)
        ) {
          j.status = YouTubeSyncJobStatus.CANCELLED;
          j.completedAt = new Date();
          count += 1;
        }
      }
      return count;
    },
  } as unknown as YouTubeRepository;

  const auditRepo = {
    append: async (input: AppendAuditInput) => {
      const rec: AuditLogRecord = {
        id: `aud_${auditEvents.length + 1}`,
        workspaceId: input.workspaceId,
        actorId: input.actorUserId ?? 'system',
        actorEmail: input.actorEmail,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        ipAddress: input.ipAddress,
        outcome: input.outcome,
        details: (input.details ?? {}) as AuditLogRecord['details'],
        previousHash: '0'.repeat(64),
        entryHash: '1'.repeat(64),
        createdAt: new Date().toISOString(),
      };
      auditEvents.push(rec);
      return rec;
    },
    list: async (params?: { workspaceId?: string; limit?: number }) => {
      const filtered = params?.workspaceId
        ? auditEvents.filter((e) => e.workspaceId === params.workspaceId)
        : auditEvents;
      const reversed = [...filtered].reverse();
      return {
        logs: params?.limit ? reversed.slice(0, params.limit) : reversed,
        total: filtered.length,
      };
    },
  } as unknown as AuditRepository;

  const workspaceRepo = {
    getPrimarySettings: async () => ({ ...workspaceSettings }),
    ensurePrimaryWorkspace: async () => ({
      id: workspaceSettings.workspaceId,
      slug: 'primary',
      name: workspaceSettings.workspaceName,
      defaultLanguage: workspaceSettings.defaultLocale,
      defaultTheme: workspaceSettings.defaultTheme,
      timezone: workspaceSettings.timezone,
      publishingApprovalRequired: workspaceSettings.requireExplicitPublishApproval,
      youtubeDailyQuotaLimit: 10000,
      youtubeQuotaHardStopPct: workspaceSettings.youtubeQuotaHardStopPct,
    }),
  } as unknown as WorkspaceRepository;

  return {
    youtubeRepo,
    auditRepo,
    workspaceRepo,
    stores: {
      accounts,
      channels,
      videos,
      dailyAnalytics,
      videoAnalytics,
      comments,
      syncJobs,
      quotaLedger,
      auditEvents,
      workspaceSettings,
    },
  };
}
