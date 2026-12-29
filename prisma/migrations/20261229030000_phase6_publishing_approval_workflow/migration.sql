-- ==============================================================================
-- Phase 6: Publishing Workflow & Approval Management (Strictly Additive)
-- Zero destructive operations. Leaves Phase 1-5 tables and legacy placeholders
-- (PublishRequest, ApprovalRecord, PublishExecution) completely untouched.
-- ==============================================================================

-- CreateEnum
CREATE TYPE "PublishingContentType" AS ENUM ('VIDEO', 'SHORT');

-- CreateEnum
CREATE TYPE "PublishingPackageStatus" AS ENUM (
  'DRAFT',
  'IN_REVIEW',
  'CHANGES_REQUESTED',
  'APPROVED',
  'SCHEDULED',
  'READY_TO_PUBLISH',
  'EXTERNAL_PUBLISHING_DISABLED',
  'CANCELLED',
  'ARCHIVED'
);

-- CreateEnum
CREATE TYPE "PublishingVisibility" AS ENUM ('PUBLIC', 'UNLISTED', 'PRIVATE');

-- CreateEnum
CREATE TYPE "PublishingApprovalDecisionType" AS ENUM (
  'SUBMITTED',
  'APPROVED',
  'CHANGES_REQUESTED',
  'WITHDRAWN',
  'CANCELLED',
  'INVALIDATED'
);

-- CreateEnum
CREATE TYPE "PublishingScheduleStatus" AS ENUM (
  'SCHEDULED',
  'CANCELLED',
  'INVALIDATED',
  'RESCHEDULED'
);

-- CreateEnum
CREATE TYPE "PublishingReadinessStatus" AS ENUM (
  'READY',
  'BLOCKED',
  'NEEDS_REVIEW',
  'WARNING',
  'UNAVAILABLE'
);

-- CreateEnum
CREATE TYPE "PublishingCheckStatus" AS ENUM (
  'VALID',
  'INVALID',
  'WARNING',
  'UNAVAILABLE',
  'NOT_APPLICABLE'
);

-- CreateTable
CREATE TABLE "PublishingPackage" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "contentType" "PublishingContentType" NOT NULL DEFAULT 'VIDEO',
  "status" "PublishingPackageStatus" NOT NULL DEFAULT 'DRAFT',
  "version" INTEGER NOT NULL DEFAULT 1,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "visibility" "PublishingVisibility" NOT NULL DEFAULT 'PRIVATE',
  "categoryId" TEXT,
  "language" TEXT NOT NULL DEFAULT 'en',
  "intendedPublishAt" TIMESTAMP(3),
  "timezone" TEXT NOT NULL DEFAULT 'UTC',
  "targetChannelId" TEXT,
  "sourceYouTubeVideoId" TEXT,
  "draftId" TEXT,
  "draftVersionRef" INTEGER,
  "scriptDraftId" TEXT,
  "scriptDraftVersionRef" INTEGER,
  "videoAssetId" TEXT,
  "thumbnailAssetId" TEXT,
  "chapterDraftId" TEXT,
  "chapterDraftVersionRef" INTEGER,
  "shortsCandidateId" TEXT,
  "shortsCandidateVersion" INTEGER,
  "includeChapters" BOOLEAN NOT NULL DEFAULT false,
  "contentDigest" TEXT NOT NULL,
  "approvedVersion" INTEGER,
  "approvedDigest" TEXT,
  "approvalInvalidatedAt" TIMESTAMP(3),
  "approvalInvalidationNote" TEXT,
  "latestReadinessStatus" "PublishingReadinessStatus",
  "latestReadinessVersion" INTEGER,
  "externalPublishingState" TEXT NOT NULL DEFAULT 'EXTERNAL_PUBLISHING_DISABLED',
  "internalNotes" TEXT,
  "createdByUserId" TEXT NOT NULL,
  "archivedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "PublishingPackage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublishingPackageVersion" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "packageId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "contentDigest" TEXT NOT NULL,
  "snapshotJson" JSONB NOT NULL,
  "changedFields" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "isSubstantiveChange" BOOLEAN NOT NULL DEFAULT true,
  "changeSummary" TEXT,
  "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "PublishingPackageVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublishingApprovalDecision" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "packageId" TEXT NOT NULL,
  "packageVersion" INTEGER NOT NULL,
  "contentDigest" TEXT NOT NULL,
  "decision" "PublishingApprovalDecisionType" NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "actorEmail" TEXT NOT NULL,
  "actorRole" "WorkspaceRole" NOT NULL,
  "comment" TEXT,
  "isCurrent" BOOLEAN NOT NULL DEFAULT false,
  "invalidatedAt" TIMESTAMP(3),
  "invalidationReason" TEXT,
  "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "PublishingApprovalDecision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublishingSchedule" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "packageId" TEXT NOT NULL,
  "packageVersion" INTEGER NOT NULL,
  "targetChannelId" TEXT,
  "scheduledAtUtc" TIMESTAMP(3) NOT NULL,
  "timezone" TEXT NOT NULL DEFAULT 'UTC',
  "durationMinutes" INTEGER NOT NULL DEFAULT 30,
  "status" "PublishingScheduleStatus" NOT NULL DEFAULT 'SCHEDULED',
  "notes" TEXT,
  "invalidationReason" TEXT,
  "cancelledAt" TIMESTAMP(3),
  "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "PublishingSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublishingScheduleHistory" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "scheduleId" TEXT NOT NULL,
  "packageId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "previousScheduledAtUtc" TIMESTAMP(3),
  "newScheduledAtUtc" TIMESTAMP(3),
  "previousTimezone" TEXT,
  "newTimezone" TEXT,
  "previousStatus" "PublishingScheduleStatus",
  "newStatus" "PublishingScheduleStatus" NOT NULL,
  "reason" TEXT,
  "actorUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "PublishingScheduleHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublishingPreflightRun" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "packageId" TEXT NOT NULL,
  "packageVersion" INTEGER NOT NULL,
  "contentDigest" TEXT NOT NULL,
  "overallStatus" "PublishingReadinessStatus" NOT NULL,
  "isStale" BOOLEAN NOT NULL DEFAULT false,
  "blockingCount" INTEGER NOT NULL DEFAULT 0,
  "warningCount" INTEGER NOT NULL DEFAULT 0,
  "unavailableCount" INTEGER NOT NULL DEFAULT 0,
  "validCount" INTEGER NOT NULL DEFAULT 0,
  "summaryMessage" TEXT NOT NULL,
  "triggeredByUserId" TEXT NOT NULL,
  "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "PublishingPreflightRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublishingPreflightCheck" (
  "id" TEXT NOT NULL,
  "runId" TEXT NOT NULL,
  "checkId" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "status" "PublishingCheckStatus" NOT NULL,
  "blocking" BOOLEAN NOT NULL DEFAULT false,
  "label" TEXT NOT NULL,
  "explanation" TEXT NOT NULL,
  "sourceRef" TEXT,
  "constraintSource" TEXT,
  "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "PublishingPreflightCheck_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PublishingPackage_workspaceId_status_updatedAt_idx" ON "PublishingPackage"("workspaceId", "status", "updatedAt" DESC);
CREATE INDEX "PublishingPackage_workspaceId_targetChannelId_idx" ON "PublishingPackage"("workspaceId", "targetChannelId");
CREATE INDEX "PublishingPackage_workspaceId_contentType_idx" ON "PublishingPackage"("workspaceId", "contentType");
CREATE INDEX "PublishingPackage_workspaceId_intendedPublishAt_idx" ON "PublishingPackage"("workspaceId", "intendedPublishAt");

CREATE UNIQUE INDEX "PublishingPackageVersion_packageId_version_key" ON "PublishingPackageVersion"("packageId", "version");
CREATE INDEX "PublishingPackageVersion_workspaceId_packageId_version_idx" ON "PublishingPackageVersion"("workspaceId", "packageId", "version" DESC);

CREATE INDEX "PublishingApprovalDecision_workspaceId_packageId_decidedAt_idx" ON "PublishingApprovalDecision"("workspaceId", "packageId", "decidedAt" DESC);
CREATE INDEX "PublishingApprovalDecision_workspaceId_decision_isCurrent_idx" ON "PublishingApprovalDecision"("workspaceId", "decision", "isCurrent");

CREATE INDEX "PublishingSchedule_workspaceId_status_scheduledAtUtc_idx" ON "PublishingSchedule"("workspaceId", "status", "scheduledAtUtc");
CREATE INDEX "PublishingSchedule_workspaceId_packageId_createdAt_idx" ON "PublishingSchedule"("workspaceId", "packageId", "createdAt" DESC);
CREATE INDEX "PublishingSchedule_workspaceId_targetChannelId_scheduledAt_idx" ON "PublishingSchedule"("workspaceId", "targetChannelId", "scheduledAtUtc");

CREATE INDEX "PublishingScheduleHistory_workspaceId_scheduleId_createdAt_idx" ON "PublishingScheduleHistory"("workspaceId", "scheduleId", "createdAt" DESC);
CREATE INDEX "PublishingScheduleHistory_workspaceId_packageId_createdAt_idx" ON "PublishingScheduleHistory"("workspaceId", "packageId", "createdAt" DESC);

CREATE INDEX "PublishingPreflightRun_workspaceId_packageId_checkedAt_idx" ON "PublishingPreflightRun"("workspaceId", "packageId", "checkedAt" DESC);
CREATE INDEX "PublishingPreflightRun_workspaceId_packageId_isStale_idx" ON "PublishingPreflightRun"("workspaceId", "packageId", "isStale");

CREATE INDEX "PublishingPreflightCheck_runId_checkId_idx" ON "PublishingPreflightCheck"("runId", "checkId");

-- AddForeignKey
ALTER TABLE "PublishingPackage" ADD CONSTRAINT "PublishingPackage_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PublishingPackage" ADD CONSTRAINT "PublishingPackage_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PublishingPackage" ADD CONSTRAINT "PublishingPackage_targetChannelId_fkey" FOREIGN KEY ("targetChannelId") REFERENCES "YouTubeChannel"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PublishingPackage" ADD CONSTRAINT "PublishingPackage_sourceYouTubeVideoId_fkey" FOREIGN KEY ("sourceYouTubeVideoId") REFERENCES "YouTubeVideo"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PublishingPackage" ADD CONSTRAINT "PublishingPackage_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "ContentDraft"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PublishingPackage" ADD CONSTRAINT "PublishingPackage_scriptDraftId_fkey" FOREIGN KEY ("scriptDraftId") REFERENCES "ContentDraft"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PublishingPackage" ADD CONSTRAINT "PublishingPackage_videoAssetId_fkey" FOREIGN KEY ("videoAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PublishingPackage" ADD CONSTRAINT "PublishingPackage_thumbnailAssetId_fkey" FOREIGN KEY ("thumbnailAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PublishingPackage" ADD CONSTRAINT "PublishingPackage_chapterDraftId_fkey" FOREIGN KEY ("chapterDraftId") REFERENCES "VideoChapterDraft"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PublishingPackage" ADD CONSTRAINT "PublishingPackage_shortsCandidateId_fkey" FOREIGN KEY ("shortsCandidateId") REFERENCES "ShortsCandidate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PublishingPackageVersion" ADD CONSTRAINT "PublishingPackageVersion_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PublishingPackageVersion" ADD CONSTRAINT "PublishingPackageVersion_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "PublishingPackage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PublishingPackageVersion" ADD CONSTRAINT "PublishingPackageVersion_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PublishingApprovalDecision" ADD CONSTRAINT "PublishingApprovalDecision_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PublishingApprovalDecision" ADD CONSTRAINT "PublishingApprovalDecision_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "PublishingPackage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PublishingApprovalDecision" ADD CONSTRAINT "PublishingApprovalDecision_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PublishingSchedule" ADD CONSTRAINT "PublishingSchedule_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PublishingSchedule" ADD CONSTRAINT "PublishingSchedule_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "PublishingPackage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PublishingSchedule" ADD CONSTRAINT "PublishingSchedule_targetChannelId_fkey" FOREIGN KEY ("targetChannelId") REFERENCES "YouTubeChannel"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PublishingSchedule" ADD CONSTRAINT "PublishingSchedule_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PublishingScheduleHistory" ADD CONSTRAINT "PublishingScheduleHistory_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PublishingScheduleHistory" ADD CONSTRAINT "PublishingScheduleHistory_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "PublishingSchedule"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PublishingScheduleHistory" ADD CONSTRAINT "PublishingScheduleHistory_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PublishingPreflightRun" ADD CONSTRAINT "PublishingPreflightRun_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PublishingPreflightRun" ADD CONSTRAINT "PublishingPreflightRun_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "PublishingPackage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PublishingPreflightRun" ADD CONSTRAINT "PublishingPreflightRun_triggeredByUserId_fkey" FOREIGN KEY ("triggeredByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PublishingPreflightCheck" ADD CONSTRAINT "PublishingPreflightCheck_runId_fkey" FOREIGN KEY ("runId") REFERENCES "PublishingPreflightRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
