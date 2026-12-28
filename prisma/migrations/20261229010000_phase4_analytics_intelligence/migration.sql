-- ==============================================================================
-- Phase 4: Advanced Analytics & Intelligence Engine (Purely Additive Migration)
-- Preserves all Phase 1, Phase 2, and Phase 3 tables, constraints, and data.
-- ==============================================================================

-- Extend existing YouTubeSyncType enum additively
ALTER TYPE "YouTubeSyncType" ADD VALUE IF NOT EXISTS 'RETENTION_SYNC';
ALTER TYPE "YouTubeSyncType" ADD VALUE IF NOT EXISTS 'COMPETITOR_SYNC';

-- Create Phase 4 enums
CREATE TYPE "Phase4DataAvailability" AS ENUM (
  'AVAILABLE',
  'NO_DATA',
  'NOT_CONNECTED',
  'NOT_AUTHORIZED',
  'NOT_SUPPORTED',
  'PENDING',
  'FAILED'
);

CREATE TYPE "CommentSentiment" AS ENUM (
  'POSITIVE',
  'NEUTRAL',
  'NEGATIVE',
  'MIXED',
  'UNKNOWN'
);

CREATE TYPE "SpamRiskLevel" AS ENUM (
  'LOW',
  'MEDIUM',
  'HIGH',
  'UNKNOWN'
);

CREATE TYPE "CommentAnalysisJobStatus" AS ENUM (
  'QUEUED',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
  'PARTIAL'
);

CREATE TYPE "CompetitorTrackingStatus" AS ENUM (
  'ACTIVE',
  'PAUSED',
  'SYNC_ERROR',
  'NOT_FOUND'
);

-- Module B: Audience Retention Reports & Points
CREATE TABLE "YouTubeVideoRetentionReport" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "videoId" TEXT NOT NULL,
  "audienceType" TEXT NOT NULL DEFAULT 'ORGANIC',
  "availabilityStatus" "Phase4DataAvailability" NOT NULL DEFAULT 'NO_DATA',
  "startDate" DATE,
  "endDate" DATE,
  "pointCount" INTEGER NOT NULL DEFAULT 0,
  "introRetentionRatio" DOUBLE PRECISION,
  "medianWatchRatio" DOUBLE PRECISION,
  "endRetentionRatio" DOUBLE PRECISION,
  "steepestDropRatio" DOUBLE PRECISION,
  "steepestDropDelta" DOUBLE PRECISION,
  "lastErrorCode" TEXT,
  "lastErrorMessageSafe" TEXT,
  "syncedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "YouTubeVideoRetentionReport_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "YouTubeVideoRetentionPoint" (
  "id" TEXT NOT NULL,
  "reportId" TEXT NOT NULL,
  "elapsedVideoTimeRatio" DOUBLE PRECISION NOT NULL,
  "audienceWatchRatio" DOUBLE PRECISION,
  "relativeRetentionPerformance" DOUBLE PRECISION,

  CONSTRAINT "YouTubeVideoRetentionPoint_pkey" PRIMARY KEY ("id")
);

-- Module C: Comments Intelligence
CREATE TABLE "YouTubeCommentAnalysis" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "videoId" TEXT NOT NULL,
  "commentId" TEXT NOT NULL,
  "analysisVersion" INTEGER NOT NULL DEFAULT 1,
  "sentiment" "CommentSentiment" NOT NULL DEFAULT 'UNKNOWN',
  "sentimentConfidence" DOUBLE PRECISION,
  "detectedLanguage" TEXT,
  "isQuestion" BOOLEAN NOT NULL DEFAULT false,
  "questionText" TEXT,
  "contentOpportunity" TEXT,
  "spamRisk" "SpamRiskLevel" NOT NULL DEFAULT 'UNKNOWN',
  "spamReason" TEXT,
  "keyTopics" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "summary" TEXT,
  "generationRunId" TEXT,
  "analyzedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "YouTubeCommentAnalysis_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CommentTopicCluster" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "normalizedKey" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "summary" TEXT,
  "sampleQuestion" TEXT,
  "commentCount" INTEGER NOT NULL DEFAULT 0,
  "positiveCount" INTEGER NOT NULL DEFAULT 0,
  "neutralCount" INTEGER NOT NULL DEFAULT 0,
  "negativeCount" INTEGER NOT NULL DEFAULT 0,
  "mixedCount" INTEGER NOT NULL DEFAULT 0,
  "firstObservedAt" TIMESTAMP(3),
  "lastObservedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "CommentTopicCluster_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CommentTopicAssignment" (
  "id" TEXT NOT NULL,
  "clusterId" TEXT NOT NULL,
  "analysisId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "CommentTopicAssignment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CommentAnalysisJob" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "videoId" TEXT,
  "dedupeKey" TEXT NOT NULL,
  "status" "CommentAnalysisJobStatus" NOT NULL DEFAULT 'QUEUED',
  "analysisVersion" INTEGER NOT NULL DEFAULT 1,
  "forceReanalyze" BOOLEAN NOT NULL DEFAULT false,
  "totalComments" INTEGER NOT NULL DEFAULT 0,
  "processedComments" INTEGER NOT NULL DEFAULT 0,
  "failedComments" INTEGER NOT NULL DEFAULT 0,
  "queueJobId" TEXT,
  "errorCode" TEXT,
  "errorMessageSafe" TEXT,
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "CommentAnalysisJob_pkey" PRIMARY KEY ("id")
);

-- Module D: Competitor Intelligence (Public Data Only)
CREATE TABLE "CompetitorChannel" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "youtubeChannelId" TEXT NOT NULL,
  "handle" TEXT,
  "canonicalUrl" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "thumbnailUrl" TEXT,
  "country" TEXT,
  "publishedAt" TIMESTAMP(3),
  "uploadsPlaylistId" TEXT,
  "subscriberCount" BIGINT,
  "hiddenSubscriberCount" BOOLEAN NOT NULL DEFAULT false,
  "viewCount" BIGINT,
  "videoCount" INTEGER,
  "notes" TEXT,
  "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "status" "CompetitorTrackingStatus" NOT NULL DEFAULT 'ACTIVE',
  "availabilityStatus" "Phase4DataAvailability" NOT NULL DEFAULT 'PENDING',
  "lastSyncedAt" TIMESTAMP(3),
  "lastSyncErrorCode" TEXT,
  "lastSyncErrorMessageSafe" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "CompetitorChannel_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CompetitorSnapshot" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "competitorId" TEXT NOT NULL,
  "snapshotDate" DATE NOT NULL,
  "subscriberCount" BIGINT,
  "hiddenSubscriberCount" BOOLEAN NOT NULL DEFAULT false,
  "viewCount" BIGINT,
  "videoCount" INTEGER,
  "recentAvgViews" DOUBLE PRECISION,
  "recentAvgLikes" DOUBLE PRECISION,
  "recentAvgComments" DOUBLE PRECISION,
  "uploadsLast30d" INTEGER,
  "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "CompetitorSnapshot_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CompetitorVideo" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "competitorId" TEXT NOT NULL,
  "youtubeVideoId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "thumbnailUrl" TEXT,
  "publishedAt" TIMESTAMP(3),
  "durationIso" TEXT,
  "durationSec" INTEGER,
  "viewCount" BIGINT,
  "likeCount" BIGINT,
  "commentCount" BIGINT,
  "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "categoryId" TEXT,
  "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "CompetitorVideo_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CompetitorSyncRun" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "competitorId" TEXT NOT NULL,
  "status" "YouTubeSyncJobStatus" NOT NULL DEFAULT 'QUEUED',
  "queueJobId" TEXT,
  "itemsProcessed" INTEGER NOT NULL DEFAULT 0,
  "quotaUnitsUsed" INTEGER NOT NULL DEFAULT 0,
  "errorCode" TEXT,
  "errorMessageSafe" TEXT,
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "CompetitorSyncRun_pkey" PRIMARY KEY ("id")
);

-- Indexes & Unique Constraints
CREATE UNIQUE INDEX "YouTubeVideoRetentionReport_workspaceId_videoId_audienceType_key" ON "YouTubeVideoRetentionReport"("workspaceId", "videoId", "audienceType");
CREATE INDEX "YouTubeVideoRetentionReport_workspaceId_channelId_idx" ON "YouTubeVideoRetentionReport"("workspaceId", "channelId");

CREATE UNIQUE INDEX "YouTubeVideoRetentionPoint_reportId_elapsedVideoTimeRatio_key" ON "YouTubeVideoRetentionPoint"("reportId", "elapsedVideoTimeRatio");
CREATE INDEX "YouTubeVideoRetentionPoint_reportId_elapsedVideoTimeRatio_idx" ON "YouTubeVideoRetentionPoint"("reportId", "elapsedVideoTimeRatio");

CREATE UNIQUE INDEX "YouTubeCommentAnalysis_commentId_key" ON "YouTubeCommentAnalysis"("commentId");
CREATE INDEX "YouTubeCommentAnalysis_workspaceId_channelId_sentiment_idx" ON "YouTubeCommentAnalysis"("workspaceId", "channelId", "sentiment");
CREATE INDEX "YouTubeCommentAnalysis_workspaceId_channelId_isQuestion_idx" ON "YouTubeCommentAnalysis"("workspaceId", "channelId", "isQuestion");
CREATE INDEX "YouTubeCommentAnalysis_workspaceId_channelId_spamRisk_idx" ON "YouTubeCommentAnalysis"("workspaceId", "channelId", "spamRisk");
CREATE INDEX "YouTubeCommentAnalysis_workspaceId_videoId_idx" ON "YouTubeCommentAnalysis"("workspaceId", "videoId");

CREATE UNIQUE INDEX "CommentTopicCluster_workspaceId_channelId_normalizedKey_key" ON "CommentTopicCluster"("workspaceId", "channelId", "normalizedKey");
CREATE INDEX "CommentTopicCluster_workspaceId_channelId_commentCount_idx" ON "CommentTopicCluster"("workspaceId", "channelId", "commentCount" DESC);

CREATE UNIQUE INDEX "CommentTopicAssignment_clusterId_analysisId_key" ON "CommentTopicAssignment"("clusterId", "analysisId");
CREATE INDEX "CommentTopicAssignment_analysisId_idx" ON "CommentTopicAssignment"("analysisId");

CREATE INDEX "CommentAnalysisJob_workspaceId_channelId_createdAt_idx" ON "CommentAnalysisJob"("workspaceId", "channelId", "createdAt" DESC);
CREATE INDEX "CommentAnalysisJob_dedupeKey_status_idx" ON "CommentAnalysisJob"("dedupeKey", "status");

CREATE UNIQUE INDEX "CompetitorChannel_workspaceId_youtubeChannelId_key" ON "CompetitorChannel"("workspaceId", "youtubeChannelId");
CREATE INDEX "CompetitorChannel_workspaceId_status_idx" ON "CompetitorChannel"("workspaceId", "status");

CREATE UNIQUE INDEX "CompetitorSnapshot_competitorId_snapshotDate_key" ON "CompetitorSnapshot"("competitorId", "snapshotDate");
CREATE INDEX "CompetitorSnapshot_workspaceId_competitorId_snapshotDate_idx" ON "CompetitorSnapshot"("workspaceId", "competitorId", "snapshotDate" DESC);

CREATE UNIQUE INDEX "CompetitorVideo_competitorId_youtubeVideoId_key" ON "CompetitorVideo"("competitorId", "youtubeVideoId");
CREATE INDEX "CompetitorVideo_workspaceId_competitorId_publishedAt_idx" ON "CompetitorVideo"("workspaceId", "competitorId", "publishedAt" DESC);

CREATE INDEX "CompetitorSyncRun_workspaceId_competitorId_createdAt_idx" ON "CompetitorSyncRun"("workspaceId", "competitorId", "createdAt" DESC);
CREATE INDEX "CompetitorSyncRun_competitorId_status_idx" ON "CompetitorSyncRun"("competitorId", "status");

-- Foreign Keys
ALTER TABLE "YouTubeVideoRetentionReport" ADD CONSTRAINT "YouTubeVideoRetentionReport_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "YouTubeVideoRetentionReport" ADD CONSTRAINT "YouTubeVideoRetentionReport_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "YouTubeChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "YouTubeVideoRetentionReport" ADD CONSTRAINT "YouTubeVideoRetentionReport_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "YouTubeVideo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "YouTubeVideoRetentionPoint" ADD CONSTRAINT "YouTubeVideoRetentionPoint_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "YouTubeVideoRetentionReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "YouTubeCommentAnalysis" ADD CONSTRAINT "YouTubeCommentAnalysis_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "YouTubeCommentAnalysis" ADD CONSTRAINT "YouTubeCommentAnalysis_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "YouTubeChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "YouTubeCommentAnalysis" ADD CONSTRAINT "YouTubeCommentAnalysis_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "YouTubeVideo"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "YouTubeCommentAnalysis" ADD CONSTRAINT "YouTubeCommentAnalysis_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "YouTubeComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CommentTopicCluster" ADD CONSTRAINT "CommentTopicCluster_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CommentTopicCluster" ADD CONSTRAINT "CommentTopicCluster_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "YouTubeChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CommentTopicAssignment" ADD CONSTRAINT "CommentTopicAssignment_clusterId_fkey" FOREIGN KEY ("clusterId") REFERENCES "CommentTopicCluster"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CommentTopicAssignment" ADD CONSTRAINT "CommentTopicAssignment_analysisId_fkey" FOREIGN KEY ("analysisId") REFERENCES "YouTubeCommentAnalysis"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CommentAnalysisJob" ADD CONSTRAINT "CommentAnalysisJob_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CommentAnalysisJob" ADD CONSTRAINT "CommentAnalysisJob_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "YouTubeChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CompetitorChannel" ADD CONSTRAINT "CompetitorChannel_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CompetitorSnapshot" ADD CONSTRAINT "CompetitorSnapshot_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CompetitorSnapshot" ADD CONSTRAINT "CompetitorSnapshot_competitorId_fkey" FOREIGN KEY ("competitorId") REFERENCES "CompetitorChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CompetitorVideo" ADD CONSTRAINT "CompetitorVideo_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CompetitorVideo" ADD CONSTRAINT "CompetitorVideo_competitorId_fkey" FOREIGN KEY ("competitorId") REFERENCES "CompetitorChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CompetitorSyncRun" ADD CONSTRAINT "CompetitorSyncRun_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CompetitorSyncRun" ADD CONSTRAINT "CompetitorSyncRun_competitorId_fkey" FOREIGN KEY ("competitorId") REFERENCES "CompetitorChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
