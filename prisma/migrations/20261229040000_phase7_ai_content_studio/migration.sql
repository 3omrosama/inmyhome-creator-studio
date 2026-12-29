-- Phase 7: AI Content Studio (Module 3)
-- Strictly additive migration. Does not modify or drop any Phase 1-6 table, column, or index.

-- CreateEnum
CREATE TYPE "ContentStudioStatus" AS ENUM (
  'IDEA',
  'BRIEF_READY',
  'GENERATING',
  'DRAFT_READY',
  'REFINING',
  'CONTENT_REVIEW',
  'SAVED',
  'READY_FOR_PUBLISHING',
  'ARCHIVED'
);

-- CreateEnum
CREATE TYPE "ContentStudioSectionType" AS ENUM (
  'BRIEF_ANALYSIS',
  'OUTLINE',
  'SCRIPT',
  'HOOKS',
  'TITLES',
  'THUMBNAIL_CONCEPTS',
  'SEO'
);

-- CreateEnum
CREATE TYPE "ContentStudioOrigin" AS ENUM (
  'AI_GENERATED',
  'USER_EDITED',
  'USER_SELECTED',
  'IMPORTED'
);

-- CreateEnum
CREATE TYPE "ContentStudioSourceType" AS ENUM (
  'TOPIC',
  'CONCEPT',
  'SCRIPT_DRAFT',
  'DRAFT_ITEM',
  'COMMENT_INSIGHT',
  'ANALYTICS_INSIGHT',
  'RETENTION_INSIGHT',
  'SHORTS_CANDIDATE',
  'CHAPTER_DRAFT',
  'TRANSCRIPT'
);

-- CreateEnum
CREATE TYPE "ContentStudioJobStatus" AS ENUM (
  'QUEUED',
  'PROCESSING',
  'COMPLETED',
  'PARTIAL',
  'FAILED',
  'CANCELLED'
);

-- CreateTable
CREATE TABLE "ContentStudioProject" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "status" "ContentStudioStatus" NOT NULL DEFAULT 'IDEA',
  "version" INTEGER NOT NULL DEFAULT 1,
  "language" "LocaleCode" NOT NULL DEFAULT 'en',
  "contentFormat" TEXT NOT NULL DEFAULT 'educational',
  "contentDigest" TEXT NOT NULL,
  "briefJson" JSONB NOT NULL,
  "outlineJson" JSONB,
  "linkedChannelId" TEXT,
  "linkedVideoId" TEXT,
  "linkedDraftId" TEXT,
  "linkedDraftVersion" INTEGER,
  "linkedPublishingPackageId" TEXT,
  "linkedChapterDraftId" TEXT,
  "linkedShortsCandidateId" TEXT,
  "linkedMediaAssetId" TEXT,
  "createdByUserId" TEXT NOT NULL,
  "archivedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "ContentStudioProject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentStudioSection" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "sectionType" "ContentStudioSectionType" NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "origin" "ContentStudioOrigin" NOT NULL DEFAULT 'AI_GENERATED',
  "contentJson" JSONB NOT NULL,
  "selectedVariantId" TEXT,
  "lastEditedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "ContentStudioSection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentStudioVariant" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "sectionId" TEXT NOT NULL,
  "sectionType" "ContentStudioSectionType" NOT NULL,
  "variantNumber" INTEGER NOT NULL,
  "origin" "ContentStudioOrigin" NOT NULL DEFAULT 'AI_GENERATED',
  "label" TEXT,
  "contentJson" JSONB NOT NULL,
  "generationRunId" TEXT,
  "providerId" TEXT,
  "model" TEXT,
  "inputTokens" INTEGER,
  "outputTokens" INTEGER,
  "totalTokens" INTEGER,
  "estimatedCostUsd" DOUBLE PRECISION,
  "changeSummary" TEXT,
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ContentStudioVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentStudioSourceRef" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "sourceType" "ContentStudioSourceType" NOT NULL,
  "refId" TEXT,
  "label" TEXT NOT NULL,
  "snapshotJson" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ContentStudioSourceRef_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentStudioGenerationJob" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "requestedByUserId" TEXT NOT NULL,
  "jobKind" TEXT NOT NULL,
  "taskTypes" TEXT[],
  "dedupeKey" TEXT,
  "status" "ContentStudioJobStatus" NOT NULL DEFAULT 'QUEUED',
  "progressPct" INTEGER NOT NULL DEFAULT 0,
  "currentTask" TEXT,
  "stepsJson" JSONB NOT NULL,
  "queueJobId" TEXT,
  "errorCategory" TEXT,
  "errorMessageSafe" TEXT,
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "cancelledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "ContentStudioGenerationJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ContentStudioProject_workspaceId_status_updatedAt_idx" ON "ContentStudioProject"("workspaceId", "status", "updatedAt" DESC);
CREATE INDEX "ContentStudioProject_workspaceId_language_updatedAt_idx" ON "ContentStudioProject"("workspaceId", "language", "updatedAt" DESC);
CREATE INDEX "ContentStudioProject_workspaceId_linkedChannelId_idx" ON "ContentStudioProject"("workspaceId", "linkedChannelId");
CREATE INDEX "ContentStudioProject_workspaceId_linkedPublishingPackageId_idx" ON "ContentStudioProject"("workspaceId", "linkedPublishingPackageId");

CREATE UNIQUE INDEX "ContentStudioSection_projectId_sectionType_key" ON "ContentStudioSection"("projectId", "sectionType");
CREATE INDEX "ContentStudioSection_workspaceId_projectId_idx" ON "ContentStudioSection"("workspaceId", "projectId");

CREATE UNIQUE INDEX "ContentStudioVariant_sectionId_variantNumber_key" ON "ContentStudioVariant"("sectionId", "variantNumber");
CREATE INDEX "ContentStudioVariant_workspaceId_projectId_createdAt_idx" ON "ContentStudioVariant"("workspaceId", "projectId", "createdAt" DESC);
CREATE INDEX "ContentStudioVariant_sectionId_createdAt_idx" ON "ContentStudioVariant"("sectionId", "createdAt" DESC);

CREATE INDEX "ContentStudioSourceRef_workspaceId_projectId_idx" ON "ContentStudioSourceRef"("workspaceId", "projectId");
CREATE INDEX "ContentStudioSourceRef_projectId_sourceType_idx" ON "ContentStudioSourceRef"("projectId", "sourceType");

CREATE INDEX "ContentStudioGenerationJob_workspaceId_projectId_createdAt_idx" ON "ContentStudioGenerationJob"("workspaceId", "projectId", "createdAt" DESC);
CREATE INDEX "ContentStudioGenerationJob_dedupeKey_status_idx" ON "ContentStudioGenerationJob"("dedupeKey", "status");

-- AddForeignKey
ALTER TABLE "ContentStudioProject" ADD CONSTRAINT "ContentStudioProject_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentStudioProject" ADD CONSTRAINT "ContentStudioProject_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ContentStudioProject" ADD CONSTRAINT "ContentStudioProject_linkedChannelId_fkey" FOREIGN KEY ("linkedChannelId") REFERENCES "YouTubeChannel"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ContentStudioProject" ADD CONSTRAINT "ContentStudioProject_linkedVideoId_fkey" FOREIGN KEY ("linkedVideoId") REFERENCES "YouTubeVideo"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ContentStudioProject" ADD CONSTRAINT "ContentStudioProject_linkedDraftId_fkey" FOREIGN KEY ("linkedDraftId") REFERENCES "ContentDraft"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ContentStudioProject" ADD CONSTRAINT "ContentStudioProject_linkedPublishingPackageId_fkey" FOREIGN KEY ("linkedPublishingPackageId") REFERENCES "PublishingPackage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ContentStudioProject" ADD CONSTRAINT "ContentStudioProject_linkedChapterDraftId_fkey" FOREIGN KEY ("linkedChapterDraftId") REFERENCES "VideoChapterDraft"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ContentStudioProject" ADD CONSTRAINT "ContentStudioProject_linkedShortsCandidateId_fkey" FOREIGN KEY ("linkedShortsCandidateId") REFERENCES "ShortsCandidate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ContentStudioProject" ADD CONSTRAINT "ContentStudioProject_linkedMediaAssetId_fkey" FOREIGN KEY ("linkedMediaAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ContentStudioSection" ADD CONSTRAINT "ContentStudioSection_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentStudioSection" ADD CONSTRAINT "ContentStudioSection_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ContentStudioProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentStudioSection" ADD CONSTRAINT "ContentStudioSection_lastEditedByUserId_fkey" FOREIGN KEY ("lastEditedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ContentStudioVariant" ADD CONSTRAINT "ContentStudioVariant_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentStudioVariant" ADD CONSTRAINT "ContentStudioVariant_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ContentStudioProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentStudioVariant" ADD CONSTRAINT "ContentStudioVariant_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "ContentStudioSection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentStudioVariant" ADD CONSTRAINT "ContentStudioVariant_generationRunId_fkey" FOREIGN KEY ("generationRunId") REFERENCES "AiGenerationRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ContentStudioSourceRef" ADD CONSTRAINT "ContentStudioSourceRef_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentStudioSourceRef" ADD CONSTRAINT "ContentStudioSourceRef_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ContentStudioProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ContentStudioGenerationJob" ADD CONSTRAINT "ContentStudioGenerationJob_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentStudioGenerationJob" ADD CONSTRAINT "ContentStudioGenerationJob_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ContentStudioProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentStudioGenerationJob" ADD CONSTRAINT "ContentStudioGenerationJob_requestedByUserId_fkey" FOREIGN KEY ("requestedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
