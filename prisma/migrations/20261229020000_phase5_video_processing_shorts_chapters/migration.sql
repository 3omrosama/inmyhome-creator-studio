-- ==============================================================================
-- NDS Creator Studio — Phase 5: Video Processing, Shorts Discovery & Chapters
-- Purely additive PostgreSQL migration. Preserves all Phase 1–4 tables & data.
-- ==============================================================================

-- 1. Phase 5 Enums
CREATE TYPE "MediaAssetStatus" AS ENUM (
  'UPLOADING',
  'UPLOADED',
  'QUEUED',
  'PROBING',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
  'CANCELLED'
);

CREATE TYPE "MediaAssetKind" AS ENUM (
  'SOURCE',
  'DERIVATIVE',
  'THUMBNAIL',
  'AUDIO',
  'SUBTITLE'
);

CREATE TYPE "MediaProcessingProfileCode" AS ENUM (
  'ORIGINAL',
  'WEB_1080P',
  'WEB_720P',
  'SHORTS_VERTICAL',
  'AUDIO_ONLY',
  'THUMBNAIL_FRAME'
);

CREATE TYPE "TranscriptSourceType" AS ENUM (
  'USER_UPLOADED',
  'LOCAL_MEDIA_GENERATED',
  'YOUTUBE_IMPORTED'
);

CREATE TYPE "ChapterDraftStatus" AS ENUM (
  'DRAFT',
  'APPROVED',
  'NEEDS_REAPPROVAL',
  'ARCHIVED'
);

CREATE TYPE "ShortsCandidateStatus" AS ENUM (
  'DISCOVERED',
  'APPROVED',
  'REJECTED',
  'RENDERING',
  'RENDERED',
  'FAILED'
);

CREATE TYPE "ShortsCropMode" AS ENUM (
  'CENTER',
  'CUSTOM_OFFSET',
  'BLUR_BACKGROUND'
);

-- 2. Additive Extensions to MediaAsset
ALTER TABLE "MediaAsset"
  ADD COLUMN "youtubeVideoId" TEXT,
  ADD COLUMN "parentAssetId" TEXT,
  ADD COLUMN "title" TEXT NOT NULL DEFAULT 'Untitled Media',
  ADD COLUMN "originalFileName" TEXT,
  ADD COLUMN "assetKind" "MediaAssetKind" NOT NULL DEFAULT 'SOURCE',
  ADD COLUMN "profileCode" "MediaProcessingProfileCode",
  ADD COLUMN "status" "MediaAssetStatus" NOT NULL DEFAULT 'UPLOADED',
  ADD COLUMN "aspectRatio" TEXT,
  ADD COLUMN "frameRate" DOUBLE PRECISION,
  ADD COLUMN "videoCodec" TEXT,
  ADD COLUMN "audioCodec" TEXT,
  ADD COLUMN "containerFormat" TEXT,
  ADD COLUMN "hasAudioStream" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "hasVideoStream" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "compatibilityStatus" TEXT,
  ADD COLUMN "compatibilityNotes" TEXT,
  ADD COLUMN "metadataJson" JSONB,
  ADD COLUMN "probedAt" TIMESTAMP(3),
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "MediaAsset"
  ADD CONSTRAINT "MediaAsset_youtubeVideoId_fkey"
    FOREIGN KEY ("youtubeVideoId") REFERENCES "YouTubeVideo"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "MediaAsset_parentAssetId_fkey"
    FOREIGN KEY ("parentAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "MediaAsset_workspaceId_createdAt_idx" ON "MediaAsset"("workspaceId", "createdAt" DESC);
CREATE INDEX "MediaAsset_workspaceId_parentAssetId_idx" ON "MediaAsset"("workspaceId", "parentAssetId");
CREATE INDEX "MediaAsset_workspaceId_youtubeVideoId_idx" ON "MediaAsset"("workspaceId", "youtubeVideoId");
CREATE INDEX "MediaAsset_workspaceId_assetKind_status_idx" ON "MediaAsset"("workspaceId", "assetKind", "status");

-- 3. Additive Extensions to ProcessingJob
ALTER TABLE "ProcessingJob"
  ADD COLUMN "workspaceId" TEXT,
  ADD COLUMN "outputAssetId" TEXT,
  ADD COLUMN "dedupeKey" TEXT,
  ADD COLUMN "profileCode" "MediaProcessingProfileCode",
  ADD COLUMN "inputParamsJson" JSONB,
  ADD COLUMN "startedAt" TIMESTAMP(3),
  ADD COLUMN "completedAt" TIMESTAMP(3),
  ADD COLUMN "cancelledAt" TIMESTAMP(3);

ALTER TABLE "ProcessingJob"
  ADD CONSTRAINT "ProcessingJob_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ProcessingJob_outputAssetId_fkey"
    FOREIGN KEY ("outputAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "ProcessingJob_workspaceId_createdAt_idx" ON "ProcessingJob"("workspaceId", "createdAt" DESC);
CREATE INDEX "ProcessingJob_mediaAssetId_createdAt_idx" ON "ProcessingJob"("mediaAssetId", "createdAt" DESC);
CREATE INDEX "ProcessingJob_dedupeKey_status_idx" ON "ProcessingJob"("dedupeKey", "status");

-- 4. VideoTranscript & TranscriptSegment
CREATE TABLE "VideoTranscript" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "youtubeVideoId" TEXT,
  "mediaAssetId" TEXT,
  "sourceType" "TranscriptSourceType" NOT NULL DEFAULT 'USER_UPLOADED',
  "language" TEXT NOT NULL DEFAULT 'en',
  "fullText" TEXT NOT NULL,
  "durationSec" DOUBLE PRECISION,
  "segmentCount" INTEGER NOT NULL DEFAULT 0,
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "VideoTranscript_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "VideoTranscript_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "VideoTranscript_youtubeVideoId_fkey"
    FOREIGN KEY ("youtubeVideoId") REFERENCES "YouTubeVideo"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "VideoTranscript_mediaAssetId_fkey"
    FOREIGN KEY ("mediaAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "VideoTranscript_workspaceId_youtubeVideoId_createdAt_idx"
  ON "VideoTranscript"("workspaceId", "youtubeVideoId", "createdAt" DESC);
CREATE INDEX "VideoTranscript_workspaceId_mediaAssetId_createdAt_idx"
  ON "VideoTranscript"("workspaceId", "mediaAssetId", "createdAt" DESC);

CREATE TABLE "TranscriptSegment" (
  "id" TEXT NOT NULL,
  "transcriptId" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "startSec" DOUBLE PRECISION NOT NULL,
  "endSec" DOUBLE PRECISION NOT NULL,
  "text" TEXT NOT NULL,
  "speaker" TEXT,

  CONSTRAINT "TranscriptSegment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TranscriptSegment_transcriptId_fkey"
    FOREIGN KEY ("transcriptId") REFERENCES "VideoTranscript"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "TranscriptSegment_transcriptId_position_key" ON "TranscriptSegment"("transcriptId", "position");
CREATE INDEX "TranscriptSegment_transcriptId_startSec_idx" ON "TranscriptSegment"("transcriptId", "startSec");

-- 5. VideoChapterDraft & VideoChapterItem
CREATE TABLE "VideoChapterDraft" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "youtubeVideoId" TEXT,
  "mediaAssetId" TEXT,
  "transcriptId" TEXT,
  "title" TEXT NOT NULL DEFAULT 'Chapters Draft',
  "language" TEXT NOT NULL DEFAULT 'en',
  "version" INTEGER NOT NULL DEFAULT 1,
  "status" "ChapterDraftStatus" NOT NULL DEFAULT 'DRAFT',
  "videoDurationSec" DOUBLE PRECISION,
  "contentDigest" TEXT NOT NULL,
  "approvedAt" TIMESTAMP(3),
  "approvedByUserId" TEXT,
  "approvedDigest" TEXT,
  "invalidationReason" TEXT,
  "validationJson" JSONB,
  "aiGenerationRunId" TEXT,
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "VideoChapterDraft_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "VideoChapterDraft_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "VideoChapterDraft_youtubeVideoId_fkey"
    FOREIGN KEY ("youtubeVideoId") REFERENCES "YouTubeVideo"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "VideoChapterDraft_mediaAssetId_fkey"
    FOREIGN KEY ("mediaAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "VideoChapterDraft_transcriptId_fkey"
    FOREIGN KEY ("transcriptId") REFERENCES "VideoTranscript"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "VideoChapterDraft_workspaceId_youtubeVideoId_updatedAt_idx"
  ON "VideoChapterDraft"("workspaceId", "youtubeVideoId", "updatedAt" DESC);
CREATE INDEX "VideoChapterDraft_workspaceId_mediaAssetId_updatedAt_idx"
  ON "VideoChapterDraft"("workspaceId", "mediaAssetId", "updatedAt" DESC);
CREATE INDEX "VideoChapterDraft_workspaceId_status_idx"
  ON "VideoChapterDraft"("workspaceId", "status");

CREATE TABLE "VideoChapterItem" (
  "id" TEXT NOT NULL,
  "draftId" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "startSec" INTEGER NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "confidence" DOUBLE PRECISION,
  "sourceRef" TEXT,

  CONSTRAINT "VideoChapterItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "VideoChapterItem_draftId_fkey"
    FOREIGN KEY ("draftId") REFERENCES "VideoChapterDraft"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "VideoChapterItem_draftId_position_key" ON "VideoChapterItem"("draftId", "position");
CREATE INDEX "VideoChapterItem_draftId_startSec_idx" ON "VideoChapterItem"("draftId", "startSec");

-- 6. ShortsDiscoveryJob, ShortsCandidate & ShortsRenderJob
CREATE TABLE "ShortsDiscoveryJob" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "youtubeVideoId" TEXT,
  "mediaAssetId" TEXT,
  "transcriptId" TEXT,
  "dedupeKey" TEXT,
  "status" "JobStatus" NOT NULL DEFAULT 'QUEUED',
  "candidateCount" INTEGER NOT NULL DEFAULT 0,
  "signalsUsedJson" JSONB,
  "aiGenerationRunId" TEXT,
  "errorCode" TEXT,
  "errorMessageSafe" TEXT,
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "ShortsDiscoveryJob_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ShortsDiscoveryJob_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ShortsDiscoveryJob_youtubeVideoId_fkey"
    FOREIGN KEY ("youtubeVideoId") REFERENCES "YouTubeVideo"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "ShortsDiscoveryJob_mediaAssetId_fkey"
    FOREIGN KEY ("mediaAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "ShortsDiscoveryJob_transcriptId_fkey"
    FOREIGN KEY ("transcriptId") REFERENCES "VideoTranscript"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "ShortsDiscoveryJob_workspaceId_youtubeVideoId_createdAt_idx"
  ON "ShortsDiscoveryJob"("workspaceId", "youtubeVideoId", "createdAt" DESC);
CREATE INDEX "ShortsDiscoveryJob_workspaceId_mediaAssetId_createdAt_idx"
  ON "ShortsDiscoveryJob"("workspaceId", "mediaAssetId", "createdAt" DESC);
CREATE INDEX "ShortsDiscoveryJob_dedupeKey_status_idx"
  ON "ShortsDiscoveryJob"("dedupeKey", "status");

CREATE TABLE "ShortsCandidate" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "discoveryJobId" TEXT,
  "youtubeVideoId" TEXT,
  "sourceAssetId" TEXT,
  "outputAssetId" TEXT,
  "startSec" DOUBLE PRECISION NOT NULL,
  "endSec" DOUBLE PRECISION NOT NULL,
  "durationSec" DOUBLE PRECISION NOT NULL,
  "title" TEXT NOT NULL,
  "explanation" TEXT NOT NULL DEFAULT '',
  "transcriptExcerpt" TEXT NOT NULL DEFAULT '',
  "discoveryReasonsJson" JSONB,
  "measuredSignalsJson" JSONB,
  "aiScore" DOUBLE PRECISION,
  "scoreBreakdownJson" JSONB,
  "aspectRatio" TEXT NOT NULL DEFAULT '9:16',
  "cropMode" "ShortsCropMode" NOT NULL DEFAULT 'CENTER',
  "cropOffsetX" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "burnSubtitles" BOOLEAN NOT NULL DEFAULT false,
  "status" "ShortsCandidateStatus" NOT NULL DEFAULT 'DISCOVERED',
  "version" INTEGER NOT NULL DEFAULT 1,
  "approvedAt" TIMESTAMP(3),
  "approvedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "ShortsCandidate_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ShortsCandidate_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ShortsCandidate_discoveryJobId_fkey"
    FOREIGN KEY ("discoveryJobId") REFERENCES "ShortsDiscoveryJob"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "ShortsCandidate_youtubeVideoId_fkey"
    FOREIGN KEY ("youtubeVideoId") REFERENCES "YouTubeVideo"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "ShortsCandidate_sourceAssetId_fkey"
    FOREIGN KEY ("sourceAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "ShortsCandidate_outputAssetId_fkey"
    FOREIGN KEY ("outputAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "ShortsCandidate_workspaceId_youtubeVideoId_createdAt_idx"
  ON "ShortsCandidate"("workspaceId", "youtubeVideoId", "createdAt" DESC);
CREATE INDEX "ShortsCandidate_workspaceId_sourceAssetId_createdAt_idx"
  ON "ShortsCandidate"("workspaceId", "sourceAssetId", "createdAt" DESC);
CREATE INDEX "ShortsCandidate_workspaceId_status_idx"
  ON "ShortsCandidate"("workspaceId", "status");

CREATE TABLE "ShortsRenderJob" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "candidateId" TEXT NOT NULL,
  "processingJobId" TEXT,
  "outputAssetId" TEXT,
  "profileCode" "MediaProcessingProfileCode" NOT NULL DEFAULT 'SHORTS_VERTICAL',
  "cropMode" "ShortsCropMode" NOT NULL DEFAULT 'CENTER',
  "cropOffsetX" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "burnSubtitles" BOOLEAN NOT NULL DEFAULT false,
  "status" "JobStatus" NOT NULL DEFAULT 'QUEUED',
  "progressPct" INTEGER NOT NULL DEFAULT 0,
  "errorCode" TEXT,
  "errorMessageSafe" TEXT,
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "ShortsRenderJob_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ShortsRenderJob_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ShortsRenderJob_candidateId_fkey"
    FOREIGN KEY ("candidateId") REFERENCES "ShortsCandidate"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ShortsRenderJob_processingJobId_fkey"
    FOREIGN KEY ("processingJobId") REFERENCES "ProcessingJob"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "ShortsRenderJob_outputAssetId_fkey"
    FOREIGN KEY ("outputAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "ShortsRenderJob_workspaceId_candidateId_createdAt_idx"
  ON "ShortsRenderJob"("workspaceId", "candidateId", "createdAt" DESC);
CREATE INDEX "ShortsRenderJob_candidateId_status_idx"
  ON "ShortsRenderJob"("candidateId", "status");
