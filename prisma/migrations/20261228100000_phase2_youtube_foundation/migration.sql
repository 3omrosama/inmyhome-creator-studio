-- ==============================================================================
-- NDS Creator Studio — Phase 2: YouTube Integration & Data Foundation
-- Strictly additive, non-destructive PostgreSQL migration.
-- Preserves all Phase 1 tables, data, sessions, AI configs, and AuditLog trigger.
-- ==============================================================================

-- Extend existing YouTubeAccountStatus enum
ALTER TYPE "YouTubeAccountStatus" ADD VALUE IF NOT EXISTS 'DISCONNECTED';

-- Create Phase 2 Enums
CREATE TYPE "YouTubeChannelConnectionStatus" AS ENUM (
    'CONNECTED',
    'DISCONNECTED',
    'TOKEN_EXPIRED',
    'REVOKED',
    'SYNC_ERROR'
);

CREATE TYPE "YouTubeAvailabilityStatus" AS ENUM (
    'AVAILABLE',
    'UNAVAILABLE',
    'DELETED',
    'PRIVATE_OR_RESTRICTED'
);

CREATE TYPE "YouTubeMetricAvailability" AS ENUM (
    'AVAILABLE',
    'UNAVAILABLE',
    'UNAUTHORIZED'
);

CREATE TYPE "YouTubeSyncType" AS ENUM (
    'CHANNEL_SYNC',
    'VIDEO_SYNC',
    'ANALYTICS_SYNC',
    'COMMENTS_SYNC',
    'TOKEN_REFRESH'
);

CREATE TYPE "YouTubeSyncMode" AS ENUM (
    'INITIAL',
    'INCREMENTAL',
    'MANUAL'
);

CREATE TYPE "YouTubeSyncJobStatus" AS ENUM (
    'QUEUED',
    'PROCESSING',
    'COMPLETED',
    'FAILED',
    'CANCELLED',
    'DEFERRED_QUOTA'
);

-- Extend YouTubeAccount: independent IV/AuthTag for refresh token + nullable token columns for safe wipe on disconnect
ALTER TABLE "YouTubeAccount"
    ALTER COLUMN "accessTokenEnc" DROP NOT NULL,
    ALTER COLUMN "refreshTokenEnc" DROP NOT NULL,
    ALTER COLUMN "encryptionIv" DROP NOT NULL,
    ALTER COLUMN "encryptionAuthTag" DROP NOT NULL,
    ALTER COLUMN "tokenExpiresAt" DROP NOT NULL,
    ADD COLUMN "refreshTokenIv" TEXT,
    ADD COLUMN "refreshTokenAuthTag" TEXT,
    ADD COLUMN "tokenRefreshedAt" TIMESTAMP(3),
    ADD COLUMN "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ADD COLUMN "disconnectedAt" TIMESTAMP(3),
    ADD COLUMN "lastErrorCode" TEXT,
    ADD COLUMN "lastErrorCategory" TEXT;

-- Extend YouTubeChannel: metadata, uploads playlist ID, sync checkpoints, and connection lifecycle
ALTER TABLE "YouTubeChannel"
    ADD COLUMN "description" TEXT,
    ADD COLUMN "customUrl" TEXT,
    ADD COLUMN "publishedAt" TIMESTAMP(3),
    ADD COLUMN "country" TEXT,
    ADD COLUMN "uploadsPlaylistId" TEXT,
    ADD COLUMN "hiddenSubscriberCount" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "connectionStatus" "YouTubeChannelConnectionStatus" NOT NULL DEFAULT 'CONNECTED',
    ADD COLUMN "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ADD COLUMN "disconnectedAt" TIMESTAMP(3),
    ADD COLUMN "lastSuccessfulSyncAt" TIMESTAMP(3),
    ADD COLUMN "lastSyncErrorCode" TEXT,
    ADD COLUMN "etag" TEXT,
    ADD COLUMN "videoSyncCursor" TEXT,
    ADD COLUMN "lastVideoPublishedAt" TIMESTAMP(3),
    ADD COLUMN "analyticsSyncedAt" TIMESTAMP(3),
    ADD COLUMN "commentsSyncedAt" TIMESTAMP(3);

CREATE INDEX "YouTubeChannel_workspaceId_connectionStatus_idx"
    ON "YouTubeChannel"("workspaceId", "connectionStatus");

-- Extend YouTubeQuotaLedger: operation breakdown and error telemetry
ALTER TABLE "YouTubeQuotaLedger"
    ADD COLUMN "channelId" TEXT,
    ADD COLUMN "operationName" TEXT NOT NULL DEFAULT 'legacy',
    ADD COLUMN "status" TEXT NOT NULL DEFAULT 'SUCCEEDED',
    ADD COLUMN "httpStatus" INTEGER,
    ADD COLUMN "errorReason" TEXT;

CREATE INDEX "YouTubeQuotaLedger_workspaceId_quotaDate_operationName_idx"
    ON "YouTubeQuotaLedger"("workspaceId", "quotaDate", "operationName");

-- Create YouTubeVideo
CREATE TABLE "YouTubeVideo" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "youtubeVideoId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "thumbnailUrl" TEXT,
    "publishedAt" TIMESTAMP(3),
    "durationIso" TEXT,
    "durationSec" INTEGER,
    "categoryId" TEXT,
    "tags" TEXT[],
    "privacyStatus" TEXT,
    "viewCount" BIGINT,
    "likeCount" BIGINT,
    "commentCount" BIGINT,
    "availabilityStatus" "YouTubeAvailabilityStatus" NOT NULL DEFAULT 'AVAILABLE',
    "etag" TEXT,
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "YouTubeVideo_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "YouTubeVideo_workspaceId_youtubeVideoId_key"
    ON "YouTubeVideo"("workspaceId", "youtubeVideoId");

CREATE INDEX "YouTubeVideo_workspaceId_channelId_publishedAt_idx"
    ON "YouTubeVideo"("workspaceId", "channelId", "publishedAt" DESC);

CREATE INDEX "YouTubeVideo_channelId_availabilityStatus_idx"
    ON "YouTubeVideo"("channelId", "availabilityStatus");

ALTER TABLE "YouTubeVideo"
    ADD CONSTRAINT "YouTubeVideo_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "YouTubeVideo"
    ADD CONSTRAINT "YouTubeVideo_channelId_fkey"
    FOREIGN KEY ("channelId") REFERENCES "YouTubeChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Create YouTubeAnalyticsDaily
CREATE TABLE "YouTubeAnalyticsDaily" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "metricDate" DATE NOT NULL,
    "views" BIGINT,
    "estimatedMinutesWatched" BIGINT,
    "averageViewDurationSec" DOUBLE PRECISION,
    "averageViewPercentage" DOUBLE PRECISION,
    "subscribersGained" INTEGER,
    "subscribersLost" INTEGER,
    "estimatedRevenueUsd" DOUBLE PRECISION,
    "revenueAvailability" "YouTubeMetricAvailability" NOT NULL DEFAULT 'UNAVAILABLE',
    "currencyCode" TEXT,
    "metricAvailabilityJson" JSONB NOT NULL,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "YouTubeAnalyticsDaily_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "YouTubeAnalyticsDaily_channelId_metricDate_key"
    ON "YouTubeAnalyticsDaily"("channelId", "metricDate");

CREATE INDEX "YouTubeAnalyticsDaily_workspaceId_channelId_metricDate_idx"
    ON "YouTubeAnalyticsDaily"("workspaceId", "channelId", "metricDate");

ALTER TABLE "YouTubeAnalyticsDaily"
    ADD CONSTRAINT "YouTubeAnalyticsDaily_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "YouTubeAnalyticsDaily"
    ADD CONSTRAINT "YouTubeAnalyticsDaily_channelId_fkey"
    FOREIGN KEY ("channelId") REFERENCES "YouTubeChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Create YouTubeVideoAnalyticsDaily
CREATE TABLE "YouTubeVideoAnalyticsDaily" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "metricDate" DATE NOT NULL,
    "views" BIGINT,
    "estimatedMinutesWatched" BIGINT,
    "averageViewDurationSec" DOUBLE PRECISION,
    "averageViewPercentage" DOUBLE PRECISION,
    "subscribersGained" INTEGER,
    "subscribersLost" INTEGER,
    "estimatedRevenueUsd" DOUBLE PRECISION,
    "revenueAvailability" "YouTubeMetricAvailability" NOT NULL DEFAULT 'UNAVAILABLE',
    "metricAvailabilityJson" JSONB NOT NULL,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "YouTubeVideoAnalyticsDaily_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "YouTubeVideoAnalyticsDaily_videoId_metricDate_key"
    ON "YouTubeVideoAnalyticsDaily"("videoId", "metricDate");

CREATE INDEX "YouTubeVideoAnalyticsDaily_workspaceId_channelId_metricDate_idx"
    ON "YouTubeVideoAnalyticsDaily"("workspaceId", "channelId", "metricDate");

ALTER TABLE "YouTubeVideoAnalyticsDaily"
    ADD CONSTRAINT "YouTubeVideoAnalyticsDaily_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "YouTubeVideoAnalyticsDaily"
    ADD CONSTRAINT "YouTubeVideoAnalyticsDaily_channelId_fkey"
    FOREIGN KEY ("channelId") REFERENCES "YouTubeChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "YouTubeVideoAnalyticsDaily"
    ADD CONSTRAINT "YouTubeVideoAnalyticsDaily_videoId_fkey"
    FOREIGN KEY ("videoId") REFERENCES "YouTubeVideo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Create YouTubeComment (Read-only synchronized comments & replies)
CREATE TABLE "YouTubeComment" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "youtubeCommentId" TEXT NOT NULL,
    "youtubeThreadId" TEXT,
    "parentYoutubeCommentId" TEXT,
    "isReply" BOOLEAN NOT NULL DEFAULT false,
    "textDisplay" TEXT NOT NULL,
    "textOriginal" TEXT,
    "authorDisplayName" TEXT,
    "authorChannelId" TEXT,
    "authorProfileImageUrl" TEXT,
    "likeCount" INTEGER NOT NULL DEFAULT 0,
    "totalReplyCount" INTEGER NOT NULL DEFAULT 0,
    "publishedAt" TIMESTAMP(3),
    "updatedAtRemote" TIMESTAMP(3),
    "availabilityStatus" "YouTubeAvailabilityStatus" NOT NULL DEFAULT 'AVAILABLE',
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "YouTubeComment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "YouTubeComment_workspaceId_youtubeCommentId_key"
    ON "YouTubeComment"("workspaceId", "youtubeCommentId");

CREATE INDEX "YouTubeComment_workspaceId_channelId_publishedAt_idx"
    ON "YouTubeComment"("workspaceId", "channelId", "publishedAt" DESC);

CREATE INDEX "YouTubeComment_videoId_parentYoutubeCommentId_idx"
    ON "YouTubeComment"("videoId", "parentYoutubeCommentId");

ALTER TABLE "YouTubeComment"
    ADD CONSTRAINT "YouTubeComment_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "YouTubeComment"
    ADD CONSTRAINT "YouTubeComment_channelId_fkey"
    FOREIGN KEY ("channelId") REFERENCES "YouTubeChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "YouTubeComment"
    ADD CONSTRAINT "YouTubeComment_videoId_fkey"
    FOREIGN KEY ("videoId") REFERENCES "YouTubeVideo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Create YouTubeSyncJob (Dedicated Phase 2 sync job tracking; ProcessingJob remains untouched for Phase 5)
CREATE TABLE "YouTubeSyncJob" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "channelId" TEXT,
    "accountId" TEXT,
    "queueName" TEXT NOT NULL,
    "bullmqJobId" TEXT,
    "dedupeKey" TEXT,
    "syncType" "YouTubeSyncType" NOT NULL,
    "mode" "YouTubeSyncMode" NOT NULL DEFAULT 'MANUAL',
    "priority" INTEGER NOT NULL DEFAULT 5,
    "status" "YouTubeSyncJobStatus" NOT NULL DEFAULT 'QUEUED',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "checkpointJson" JSONB,
    "itemsProcessed" INTEGER NOT NULL DEFAULT 0,
    "quotaUnitsUsed" INTEGER NOT NULL DEFAULT 0,
    "errorCategory" TEXT,
    "errorCode" TEXT,
    "errorMessageSafe" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "YouTubeSyncJob_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "YouTubeSyncJob_workspaceId_createdAt_idx"
    ON "YouTubeSyncJob"("workspaceId", "createdAt" DESC);

CREATE INDEX "YouTubeSyncJob_channelId_syncType_status_idx"
    ON "YouTubeSyncJob"("channelId", "syncType", "status");

CREATE INDEX "YouTubeSyncJob_dedupeKey_status_idx"
    ON "YouTubeSyncJob"("dedupeKey", "status");

ALTER TABLE "YouTubeSyncJob"
    ADD CONSTRAINT "YouTubeSyncJob_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "YouTubeSyncJob"
    ADD CONSTRAINT "YouTubeSyncJob_channelId_fkey"
    FOREIGN KEY ("channelId") REFERENCES "YouTubeChannel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "YouTubeSyncJob"
    ADD CONSTRAINT "YouTubeSyncJob_accountId_fkey"
    FOREIGN KEY ("accountId") REFERENCES "YouTubeAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
