-- ==============================================================================
-- NDS Creator Studio — Phase 3: AI Content Engine & Content Intelligence
-- Additive, backward-compatible migration. Preserves all Phase 1 & Phase 2 data.
-- ==============================================================================

-- CreateEnum
CREATE TYPE "ContentDraftType" AS ENUM ('SCRIPT', 'HOOK', 'TITLE_ANALYSIS', 'THUMBNAIL_ANALYSIS', 'SEO_PACKAGE');

-- CreateEnum
CREATE TYPE "ContentDraftStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'APPROVED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "AiGenerationRunStatus" AS ENUM ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED');

-- AlterTable (additive nullable column on existing AiUsageLog)
ALTER TABLE "AiUsageLog" ADD COLUMN "estimatedCostUsd" DOUBLE PRECISION;

-- CreateTable: ContentDraft
CREATE TABLE "ContentDraft" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "type" "ContentDraftType" NOT NULL,
    "title" TEXT NOT NULL,
    "language" "LocaleCode" NOT NULL DEFAULT 'en',
    "status" "ContentDraftStatus" NOT NULL DEFAULT 'DRAFT',
    "contentJson" JSONB NOT NULL,
    "channelId" TEXT,
    "videoId" TEXT,
    "currentVersionNumber" INTEGER NOT NULL DEFAULT 1,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContentDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable: ContentDraftVersion
CREATE TABLE "ContentDraftVersion" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "contentJson" JSONB NOT NULL,
    "changeSummary" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "generationRunId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContentDraftVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable: AiGenerationRun
CREATE TABLE "AiGenerationRun" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "createdByUserId" TEXT,
    "draftId" TEXT,
    "usageLogId" TEXT,
    "taskType" "AiTaskTypeEnum" NOT NULL,
    "generationType" TEXT NOT NULL,
    "providerType" "AiProviderType" NOT NULL,
    "model" TEXT NOT NULL,
    "language" "LocaleCode" NOT NULL DEFAULT 'en',
    "status" "AiGenerationRunStatus" NOT NULL DEFAULT 'COMPLETED',
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "totalTokens" INTEGER,
    "estimatedCostUsd" DOUBLE PRECISION,
    "safeSummary" TEXT,
    "errorCategory" TEXT,
    "errorMessageSafe" TEXT,
    "queueJobId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "AiGenerationRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ContentDraft_workspaceId_updatedAt_idx" ON "ContentDraft"("workspaceId", "updatedAt" DESC);
CREATE INDEX "ContentDraft_workspaceId_type_status_idx" ON "ContentDraft"("workspaceId", "type", "status");
CREATE INDEX "ContentDraft_workspaceId_language_idx" ON "ContentDraft"("workspaceId", "language");

CREATE UNIQUE INDEX "ContentDraftVersion_draftId_versionNumber_key" ON "ContentDraftVersion"("draftId", "versionNumber");
CREATE INDEX "ContentDraftVersion_workspaceId_draftId_versionNumber_idx" ON "ContentDraftVersion"("workspaceId", "draftId", "versionNumber" DESC);

CREATE INDEX "AiGenerationRun_workspaceId_createdAt_idx" ON "AiGenerationRun"("workspaceId", "createdAt" DESC);
CREATE INDEX "AiGenerationRun_workspaceId_generationType_status_idx" ON "AiGenerationRun"("workspaceId", "generationType", "status");
CREATE INDEX "AiGenerationRun_workspaceId_providerType_idx" ON "AiGenerationRun"("workspaceId", "providerType");
CREATE INDEX "AiGenerationRun_draftId_idx" ON "AiGenerationRun"("draftId");

-- AddForeignKey
ALTER TABLE "ContentDraft" ADD CONSTRAINT "ContentDraft_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentDraft" ADD CONSTRAINT "ContentDraft_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ContentDraft" ADD CONSTRAINT "ContentDraft_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "YouTubeChannel"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ContentDraft" ADD CONSTRAINT "ContentDraft_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "YouTubeVideo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ContentDraftVersion" ADD CONSTRAINT "ContentDraftVersion_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentDraftVersion" ADD CONSTRAINT "ContentDraftVersion_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "ContentDraft"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentDraftVersion" ADD CONSTRAINT "ContentDraftVersion_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AiGenerationRun" ADD CONSTRAINT "AiGenerationRun_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AiGenerationRun" ADD CONSTRAINT "AiGenerationRun_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AiGenerationRun" ADD CONSTRAINT "AiGenerationRun_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "ContentDraft"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AiGenerationRun" ADD CONSTRAINT "AiGenerationRun_usageLogId_fkey" FOREIGN KEY ("usageLogId") REFERENCES "AiUsageLog"("id") ON DELETE SET NULL ON UPDATE CASCADE;
