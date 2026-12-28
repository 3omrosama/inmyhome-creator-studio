import crypto from 'node:crypto';
import type {
  ChaptersRepository,
} from '../../server/repositories/chapters.repository.ts';
import { formatChaptersPlainText } from '../../server/repositories/chapters.repository.ts';
import type {
  CreateMediaAssetInput,
  CreateProcessingJobInput,
  InternalMediaAssetRecord,
  MediaRepository,
  UpdateMediaAssetInput,
  UpdateProcessingJobInput,
} from '../../server/repositories/media.repository.ts';
import type { ShortsRepository } from '../../server/repositories/shorts.repository.ts';
import type {
  ChapterDraftStatusDto,
  ChapterValidationResultDto,
  MediaAssetDto,
  MediaProcessingJobDto,
  ShortsCandidateDto,
  ShortsCandidateStatusDto,
  ShortsCropModeDto,
  ShortsDiscoveryJobDto,
  ShortsMeasuredSignalsDto,
  ShortsRenderJobDto,
  ShortsScoreBreakdownDto,
  TranscriptSourceTypeDto,
  VideoChapterDraftDto,
  VideoTranscriptDto,
} from '../../server/types.ts';
import { formatSecondsToTimestamp } from '../../server/media/transcript.ts';

export function createInMemoryMediaRepository(): MediaRepository {
  const assets = new Map<string, InternalMediaAssetRecord>();
  const jobs = new Map<string, MediaProcessingJobDto & { dedupeKey?: string | null }>();

  const recomputeCounts = (rec: InternalMediaAssetRecord): MediaAssetDto => {
    const derivativesCount = [...assets.values()].filter(
      (a) => a.dto.parentAssetId === rec.dto.id && a.dto.workspaceId === rec.dto.workspaceId,
    ).length;
    const jobsCount = [...jobs.values()].filter(
      (j) => j.mediaAssetId === rec.dto.id && j.workspaceId === rec.dto.workspaceId,
    ).length;
    return {
      ...rec.dto,
      derivativesCount,
      jobsCount,
    };
  };

  return {
    async createAsset(input: CreateMediaAssetInput): Promise<InternalMediaAssetRecord> {
      const id = `asset_${crypto.randomUUID().slice(0, 12)}`;
      const now = new Date().toISOString();
      const sizeNum = Number(input.sizeBytes);
      const dto: MediaAssetDto = {
        id,
        workspaceId: input.workspaceId,
        youtubeVideoId: input.youtubeVideoId ?? null,
        parentAssetId: input.parentAssetId ?? null,
        title: input.title,
        originalFileName: input.originalFileName ?? null,
        assetKind: input.assetKind,
        profileCode: input.profileCode ?? null,
        status: input.status,
        mimeType: input.mimeType,
        sha256Checksum: input.sha256Checksum,
        sizeBytes: sizeNum,
        sizeBytesExact: input.sizeBytes.toString(),
        metadata: {
          durationSec: input.durationSec ?? null,
          width: input.width ?? null,
          height: input.height ?? null,
          aspectRatio: input.aspectRatio ?? null,
          frameRate: input.frameRate ?? null,
          videoCodec: input.videoCodec ?? null,
          audioCodec: input.audioCodec ?? null,
          containerFormat: input.containerFormat ?? null,
          hasAudioStream: input.hasAudioStream ?? false,
          hasVideoStream: input.hasVideoStream ?? false,
          compatibilityStatus: input.compatibilityStatus ?? null,
          compatibilityNotes: input.compatibilityNotes ?? null,
          probedAt: input.probedAt ? input.probedAt.toISOString() : null,
        },
        derivativesCount: 0,
        jobsCount: 0,
        streamUrl: `/api/v1/media/assets/${id}/stream`,
        createdAt: now,
        updatedAt: now,
      };
      const record: InternalMediaAssetRecord = { dto, storageKey: input.storageKey };
      assets.set(id, record);
      return { dto: recomputeCounts(record), storageKey: record.storageKey };
    },

    async updateAsset(
      workspaceId: string,
      assetId: string,
      updates: UpdateMediaAssetInput,
    ): Promise<InternalMediaAssetRecord | null> {
      const existing = assets.get(assetId);
      if (!existing || existing.dto.workspaceId !== workspaceId) return null;
      const now = new Date().toISOString();
      const nextDto: MediaAssetDto = {
        ...existing.dto,
        title: updates.title ?? existing.dto.title,
        youtubeVideoId:
          updates.youtubeVideoId !== undefined ? updates.youtubeVideoId : existing.dto.youtubeVideoId,
        status: updates.status ?? existing.dto.status,
        metadata: {
          durationSec:
            updates.durationSec !== undefined ? updates.durationSec : existing.dto.metadata.durationSec,
          width: updates.width !== undefined ? updates.width : existing.dto.metadata.width,
          height: updates.height !== undefined ? updates.height : existing.dto.metadata.height,
          aspectRatio:
            updates.aspectRatio !== undefined ? updates.aspectRatio : existing.dto.metadata.aspectRatio,
          frameRate:
            updates.frameRate !== undefined ? updates.frameRate : existing.dto.metadata.frameRate,
          videoCodec:
            updates.videoCodec !== undefined ? updates.videoCodec : existing.dto.metadata.videoCodec,
          audioCodec:
            updates.audioCodec !== undefined ? updates.audioCodec : existing.dto.metadata.audioCodec,
          containerFormat:
            updates.containerFormat !== undefined
              ? updates.containerFormat
              : existing.dto.metadata.containerFormat,
          hasAudioStream:
            updates.hasAudioStream !== undefined
              ? updates.hasAudioStream
              : existing.dto.metadata.hasAudioStream,
          hasVideoStream:
            updates.hasVideoStream !== undefined
              ? updates.hasVideoStream
              : existing.dto.metadata.hasVideoStream,
          compatibilityStatus:
            updates.compatibilityStatus !== undefined
              ? updates.compatibilityStatus
              : existing.dto.metadata.compatibilityStatus,
          compatibilityNotes:
            updates.compatibilityNotes !== undefined
              ? updates.compatibilityNotes
              : existing.dto.metadata.compatibilityNotes,
          probedAt:
            updates.probedAt !== undefined
              ? updates.probedAt
                ? updates.probedAt.toISOString()
                : null
              : existing.dto.metadata.probedAt,
        },
        updatedAt: now,
      };
      const updated = { dto: nextDto, storageKey: existing.storageKey };
      assets.set(assetId, updated);
      return { dto: recomputeCounts(updated), storageKey: updated.storageKey };
    },

    async getAssetWithStorageKey(workspaceId: string, assetId: string) {
      const rec = assets.get(assetId);
      if (!rec || rec.dto.workspaceId !== workspaceId) return null;
      return { dto: recomputeCounts(rec), storageKey: rec.storageKey };
    },

    async getAssetById(workspaceId: string, assetId: string) {
      const rec = assets.get(assetId);
      if (!rec || rec.dto.workspaceId !== workspaceId) return null;
      return recomputeCounts(rec);
    },

    async findSourceAssetForYouTubeVideo(workspaceId: string, youtubeVideoId: string) {
      const match = [...assets.values()].find(
        (a) =>
          a.dto.workspaceId === workspaceId &&
          a.dto.youtubeVideoId === youtubeVideoId &&
          a.dto.assetKind === 'SOURCE',
      );
      return match ? { dto: recomputeCounts(match), storageKey: match.storageKey } : null;
    },

    async listAssets(params: {
      workspaceId: string;
      assetKind?: string;
      youtubeVideoId?: string;
      parentAssetId?: string | null;
      search?: string;
      limit?: number;
      offset?: number;
    }) {
      let rows = [...assets.values()].filter((a) => a.dto.workspaceId === params.workspaceId);
      if (params.assetKind) rows = rows.filter((a) => a.dto.assetKind === params.assetKind);
      if (params.youtubeVideoId) {
        rows = rows.filter((a) => a.dto.youtubeVideoId === params.youtubeVideoId);
      }
      if (params.parentAssetId !== undefined) {
        rows = rows.filter((a) => a.dto.parentAssetId === params.parentAssetId);
      }
      if (params.search) {
        const q = params.search.toLowerCase();
        rows = rows.filter(
          (a) =>
            a.dto.title.toLowerCase().includes(q) ||
            (a.dto.originalFileName ?? '').toLowerCase().includes(q),
        );
      }
      const total = rows.length;
      const sliced = rows.slice(params.offset ?? 0, (params.offset ?? 0) + (params.limit ?? 50));
      return { items: sliced.map(recomputeCounts), total };
    },

    async listDerivatives(workspaceId: string, parentAssetId: string) {
      return [...assets.values()]
        .filter((a) => a.dto.workspaceId === workspaceId && a.dto.parentAssetId === parentAssetId)
        .map(recomputeCounts);
    },

    async countActiveJobsForAsset(workspaceId: string, assetId: string) {
      return [...jobs.values()].filter(
        (j) =>
          j.workspaceId === workspaceId &&
          j.mediaAssetId === assetId &&
          (j.status === 'QUEUED' || j.status === 'PROCESSING'),
      ).length;
    },

    async deleteAsset(workspaceId: string, assetId: string) {
      const rec = assets.get(assetId);
      if (!rec || rec.dto.workspaceId !== workspaceId) return { deleted: false };
      assets.delete(assetId);
      return { deleted: true, storageKey: rec.storageKey };
    },

    async createProcessingJob(input: CreateProcessingJobInput): Promise<MediaProcessingJobDto> {
      const id = `mjob_${crypto.randomUUID().slice(0, 12)}`;
      const now = new Date().toISOString();
      const job: MediaProcessingJobDto & { dedupeKey?: string | null } = {
        id,
        workspaceId: input.workspaceId,
        mediaAssetId: input.mediaAssetId,
        outputAssetId: null,
        queueName: input.queueName,
        bullmqJobId: null,
        jobType: input.jobType,
        profileCode: input.profileCode ?? null,
        status: 'QUEUED',
        attemptCount: 0,
        maxAttempts: input.maxAttempts ?? 3,
        progressPct: 0,
        inputParams: input.inputParams ?? null,
        errorCode: null,
        errorMessageSafe: null,
        startedAt: null,
        completedAt: null,
        cancelledAt: null,
        createdAt: now,
        updatedAt: now,
        dedupeKey: input.dedupeKey ?? null,
      };
      jobs.set(id, job);
      return { ...job };
    },

    async findActiveJobByDedupeKey(workspaceId: string, dedupeKey: string) {
      const found = [...jobs.values()].find(
        (j) =>
          j.workspaceId === workspaceId &&
          j.dedupeKey === dedupeKey &&
          (j.status === 'QUEUED' || j.status === 'PROCESSING'),
      );
      return found ? { ...found } : null;
    },

    async getProcessingJobById(workspaceId: string, jobId: string) {
      const found = jobs.get(jobId);
      if (!found || found.workspaceId !== workspaceId) return null;
      return { ...found };
    },

    async listProcessingJobs(params: {
      workspaceId: string;
      mediaAssetId?: string;
      status?: string;
      limit?: number;
      offset?: number;
    }) {
      let rows = [...jobs.values()].filter((j) => j.workspaceId === params.workspaceId);
      if (params.mediaAssetId) rows = rows.filter((j) => j.mediaAssetId === params.mediaAssetId);
      if (params.status) rows = rows.filter((j) => j.status === params.status);
      const total = rows.length;
      const sliced = rows.slice(params.offset ?? 0, (params.offset ?? 0) + (params.limit ?? 50));
      return { items: sliced.map((j) => ({ ...j })), total };
    },

    async updateProcessingJob(
      workspaceId: string,
      jobId: string,
      updates: UpdateProcessingJobInput,
    ) {
      const existing = jobs.get(jobId);
      if (!existing || existing.workspaceId !== workspaceId) return null;
      const updated = {
        ...existing,
        ...(updates.outputAssetId !== undefined ? { outputAssetId: updates.outputAssetId } : {}),
        ...(updates.bullmqJobId !== undefined ? { bullmqJobId: updates.bullmqJobId } : {}),
        ...(updates.status !== undefined ? { status: updates.status } : {}),
        ...(updates.attemptCount !== undefined ? { attemptCount: updates.attemptCount } : {}),
        ...(updates.progressPct !== undefined ? { progressPct: updates.progressPct } : {}),
        ...(updates.errorCode !== undefined ? { errorCode: updates.errorCode } : {}),
        ...(updates.errorMessageSafe !== undefined
          ? { errorMessageSafe: updates.errorMessageSafe }
          : {}),
        ...(updates.startedAt !== undefined
          ? { startedAt: updates.startedAt ? updates.startedAt.toISOString() : null }
          : {}),
        ...(updates.completedAt !== undefined
          ? { completedAt: updates.completedAt ? updates.completedAt.toISOString() : null }
          : {}),
        ...(updates.cancelledAt !== undefined
          ? { cancelledAt: updates.cancelledAt ? updates.cancelledAt.toISOString() : null }
          : {}),
        updatedAt: new Date().toISOString(),
      };
      jobs.set(jobId, updated);
      return { ...updated };
    },
  } as unknown as MediaRepository;
}

export function createInMemoryChaptersRepository(): ChaptersRepository {
  const transcripts = new Map<string, VideoTranscriptDto>();
  const drafts = new Map<string, VideoChapterDraftDto>();

  return {
    async createTranscript(input: {
      workspaceId: string;
      youtubeVideoId?: string | null;
      mediaAssetId?: string | null;
      sourceType: TranscriptSourceTypeDto;
      language: string;
      fullText: string;
      durationSec?: number | null;
      createdByUserId?: string | null;
      segments: Array<{
        position: number;
        startSec: number;
        endSec: number;
        text: string;
        speaker?: string | null;
      }>;
    }): Promise<VideoTranscriptDto> {
      const id = `tr_${crypto.randomUUID().slice(0, 12)}`;
      const now = new Date().toISOString();
      const dto: VideoTranscriptDto = {
        id,
        workspaceId: input.workspaceId,
        youtubeVideoId: input.youtubeVideoId ?? null,
        mediaAssetId: input.mediaAssetId ?? null,
        sourceType: input.sourceType,
        language: input.language,
        fullText: input.fullText,
        durationSec: input.durationSec ?? null,
        segmentCount: input.segments.length,
        segments: input.segments.map((s) => ({
          id: `seg_${crypto.randomUUID().slice(0, 8)}`,
          position: s.position,
          startSec: s.startSec,
          endSec: s.endSec,
          text: s.text,
          speaker: s.speaker ?? null,
        })),
        createdAt: now,
        updatedAt: now,
      };
      transcripts.set(id, dto);
      return dto;
    },

    async getLatestTranscriptForTarget(
      workspaceId: string,
      target: { youtubeVideoId?: string | null; mediaAssetId?: string | null },
    ): Promise<VideoTranscriptDto | null> {
      const matches = [...transcripts.values()].filter(
        (t) =>
          t.workspaceId === workspaceId &&
          ((target.youtubeVideoId && t.youtubeVideoId === target.youtubeVideoId) ||
            (target.mediaAssetId && t.mediaAssetId === target.mediaAssetId)),
      );
      return matches.length > 0 ? matches[matches.length - 1] : null;
    },

    async getTranscriptById(workspaceId: string, transcriptId: string) {
      const t = transcripts.get(transcriptId);
      return t && t.workspaceId === workspaceId ? t : null;
    },

    async createChapterDraft(input: {
      workspaceId: string;
      youtubeVideoId?: string | null;
      mediaAssetId?: string | null;
      transcriptId?: string | null;
      title: string;
      language: string;
      videoDurationSec?: number | null;
      contentDigest: string;
      validation: ChapterValidationResultDto;
      aiGenerationRunId?: string | null;
      createdByUserId?: string | null;
      items: Array<{
        startSec: number;
        title: string;
        description?: string | null;
        confidence?: number | null;
        sourceRef?: string | null;
      }>;
    }): Promise<VideoChapterDraftDto> {
      const id = `chd_${crypto.randomUUID().slice(0, 12)}`;
      const now = new Date().toISOString();
      const mappedItems = input.items.map((it, idx) => ({
        id: `chi_${crypto.randomUUID().slice(0, 8)}`,
        position: idx,
        startSec: Math.max(0, Math.floor(it.startSec)),
        timestampFormatted: formatSecondsToTimestamp(it.startSec),
        title: it.title,
        description: it.description ?? null,
        confidence: it.confidence ?? null,
        sourceRef: it.sourceRef ?? null,
      }));
      const dto: VideoChapterDraftDto = {
        id,
        workspaceId: input.workspaceId,
        youtubeVideoId: input.youtubeVideoId ?? null,
        mediaAssetId: input.mediaAssetId ?? null,
        transcriptId: input.transcriptId ?? null,
        title: input.title,
        language: input.language,
        status: 'DRAFT',
        version: 1,
        videoDurationSec: input.videoDurationSec ?? null,
        contentDigest: input.contentDigest,
        approvedDigest: null,
        approvedAt: null,
        approvedByUserId: null,
        invalidationReason: null,
        validation: input.validation,
        formattedText: formatChaptersPlainText(mappedItems),
        aiGenerationRunId: input.aiGenerationRunId ?? null,
        items: mappedItems,
        createdAt: now,
        updatedAt: now,
      };
      drafts.set(id, dto);
      return dto;
    },

    async getChapterDraftById(workspaceId: string, draftId: string) {
      const d = drafts.get(draftId);
      return d && d.workspaceId === workspaceId ? d : null;
    },

    async listChapterDraftsForTarget(
      workspaceId: string,
      target: { youtubeVideoId?: string | null; mediaAssetId?: string | null },
      limit = 20,
    ) {
      return [...drafts.values()]
        .filter(
          (d) =>
            d.workspaceId === workspaceId &&
            ((target.youtubeVideoId && d.youtubeVideoId === target.youtubeVideoId) ||
              (target.mediaAssetId && d.mediaAssetId === target.mediaAssetId)),
        )
        .reverse()
        .slice(0, limit);
    },

    async updateChapterDraft(input: {
      workspaceId: string;
      draftId: string;
      expectedVersion?: number;
      title?: string;
      status: ChapterDraftStatusDto;
      contentDigest: string;
      invalidationReason: string | null;
      validation: ChapterValidationResultDto;
      items: Array<{
        startSec: number;
        title: string;
        description?: string | null;
        confidence?: number | null;
        sourceRef?: string | null;
      }>;
    }) {
      const existing = drafts.get(input.draftId);
      if (!existing || existing.workspaceId !== input.workspaceId) {
        return { ok: false as const, reason: 'not_found' as const };
      }
      if (input.expectedVersion !== undefined && existing.version !== input.expectedVersion) {
        return { ok: false as const, reason: 'version_conflict' as const };
      }
      const mappedItems = input.items.map((it, idx) => ({
        id: `chi_${crypto.randomUUID().slice(0, 8)}`,
        position: idx,
        startSec: Math.max(0, Math.floor(it.startSec)),
        timestampFormatted: formatSecondsToTimestamp(it.startSec),
        title: it.title,
        description: it.description ?? null,
        confidence: it.confidence ?? null,
        sourceRef: it.sourceRef ?? null,
      }));
      const updated: VideoChapterDraftDto = {
        ...existing,
        title: input.title ?? existing.title,
        status: input.status,
        version: existing.version + 1,
        contentDigest: input.contentDigest,
        invalidationReason: input.invalidationReason,
        validation: input.validation,
        formattedText: formatChaptersPlainText(mappedItems),
        items: mappedItems,
        updatedAt: new Date().toISOString(),
      };
      drafts.set(input.draftId, updated);
      return { ok: true as const, draft: updated };
    },

    async approveChapterDraft(input: {
      workspaceId: string;
      draftId: string;
      approvedByUserId: string;
      approvedDigest: string;
      validation: ChapterValidationResultDto;
    }) {
      const existing = drafts.get(input.draftId);
      if (!existing || existing.workspaceId !== input.workspaceId) return null;
      const updated: VideoChapterDraftDto = {
        ...existing,
        status: 'APPROVED',
        approvedDigest: input.approvedDigest,
        approvedAt: new Date().toISOString(),
        approvedByUserId: input.approvedByUserId,
        invalidationReason: null,
        validation: input.validation,
        updatedAt: new Date().toISOString(),
      };
      drafts.set(input.draftId, updated);
      return updated;
    },
  } as unknown as ChaptersRepository;
}

export function createInMemoryShortsRepository(): ShortsRepository {
  const discoveryJobs = new Map<string, ShortsDiscoveryJobDto & { dedupeKey?: string | null }>();
  const candidates = new Map<string, ShortsCandidateDto>();
  const renderJobs = new Map<string, ShortsRenderJobDto>();

  return {
    async findActiveDiscoveryJobByDedupeKey(workspaceId: string, dedupeKey: string) {
      return (
        [...discoveryJobs.values()].find(
          (j) =>
            j.workspaceId === workspaceId &&
            j.dedupeKey === dedupeKey &&
            (j.status === 'QUEUED' || j.status === 'PROCESSING'),
        ) ?? null
      );
    },

    async createDiscoveryJob(input: {
      workspaceId: string;
      youtubeVideoId?: string | null;
      mediaAssetId?: string | null;
      transcriptId?: string | null;
      dedupeKey?: string | null;
      signalsUsed: ShortsDiscoveryJobDto['signalsUsed'];
    }): Promise<ShortsDiscoveryJobDto> {
      const id = `sdj_${crypto.randomUUID().slice(0, 12)}`;
      const now = new Date().toISOString();
      const dto: ShortsDiscoveryJobDto & { dedupeKey?: string | null } = {
        id,
        workspaceId: input.workspaceId,
        youtubeVideoId: input.youtubeVideoId ?? null,
        mediaAssetId: input.mediaAssetId ?? null,
        transcriptId: input.transcriptId ?? null,
        status: 'PROCESSING',
        signalsUsed: input.signalsUsed,
        candidateCount: 0,
        aiGenerationRunId: null,
        errorCode: null,
        errorMessageSafe: null,
        startedAt: now,
        completedAt: null,
        createdAt: now,
        updatedAt: now,
        dedupeKey: input.dedupeKey ?? null,
      };
      discoveryJobs.set(id, dto);
      return { ...dto };
    },

    async updateDiscoveryJob(
      workspaceId: string,
      jobId: string,
      updates: {
        status?: 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
        candidateCount?: number;
        aiGenerationRunId?: string | null;
        errorCode?: string | null;
        errorMessageSafe?: string | null;
        completedAt?: Date | null;
      },
    ) {
      const existing = discoveryJobs.get(jobId);
      if (!existing || existing.workspaceId !== workspaceId) return null;
      const updated = {
        ...existing,
        ...(updates.status !== undefined ? { status: updates.status } : {}),
        ...(updates.candidateCount !== undefined ? { candidateCount: updates.candidateCount } : {}),
        ...(updates.aiGenerationRunId !== undefined
          ? { aiGenerationRunId: updates.aiGenerationRunId }
          : {}),
        ...(updates.errorCode !== undefined ? { errorCode: updates.errorCode } : {}),
        ...(updates.errorMessageSafe !== undefined
          ? { errorMessageSafe: updates.errorMessageSafe }
          : {}),
        ...(updates.completedAt !== undefined
          ? { completedAt: updates.completedAt ? updates.completedAt.toISOString() : null }
          : {}),
      };
      discoveryJobs.set(jobId, updated);
      return { ...updated };
    },

    async createCandidates(
      inputs: Array<{
        workspaceId: string;
        discoveryJobId: string;
        youtubeVideoId?: string | null;
        sourceAssetId?: string | null;
        startSec: number;
        endSec: number;
        durationSec: number;
        title: string;
        explanation: string;
        transcriptExcerpt: string;
        discoveryReasons: string[];
        measuredSignals: ShortsMeasuredSignalsDto;
        aiScore: number | null;
        scoreBreakdown: ShortsScoreBreakdownDto;
      }>,
    ): Promise<ShortsCandidateDto[]> {
      const created: ShortsCandidateDto[] = [];
      const now = new Date().toISOString();
      for (const item of inputs) {
        const id = `shc_${crypto.randomUUID().slice(0, 12)}`;
        const dto: ShortsCandidateDto = {
          id,
          workspaceId: item.workspaceId,
          discoveryJobId: item.discoveryJobId,
          youtubeVideoId: item.youtubeVideoId ?? null,
          sourceAssetId: item.sourceAssetId ?? null,
          outputAssetId: null,
          status: 'DISCOVERED',
          version: 1,
          startSec: item.startSec,
          endSec: item.endSec,
          durationSec: item.durationSec,
          startFormatted: formatSecondsToTimestamp(item.startSec),
          endFormatted: formatSecondsToTimestamp(item.endSec),
          aspectRatio: '9:16',
          outputStreamUrl: null,
          title: item.title,
          explanation: item.explanation,
          transcriptExcerpt: item.transcriptExcerpt,
          discoveryReasons: item.discoveryReasons,
          measuredSignals: item.measuredSignals,
          aiScore: item.aiScore,
          scoreBreakdown: item.scoreBreakdown,
          cropMode: 'CENTER',
          cropOffsetX: 0,
          burnSubtitles: false,
          approvedAt: null,
          approvedByUserId: null,
          latestRenderJob: null,
          createdAt: now,
          updatedAt: now,
        };
        candidates.set(id, dto);
        created.push(dto);
      }
      return created;
    },

    async listCandidatesForTarget(
      workspaceId: string,
      target: { youtubeVideoId?: string | null; mediaAssetId?: string | null },
    ) {
      return [...candidates.values()].filter(
        (c) =>
          c.workspaceId === workspaceId &&
          ((target.youtubeVideoId && c.youtubeVideoId === target.youtubeVideoId) ||
            (target.mediaAssetId && c.sourceAssetId === target.mediaAssetId)),
      );
    },

    async getCandidateById(workspaceId: string, candidateId: string) {
      const c = candidates.get(candidateId);
      if (!c || c.workspaceId !== workspaceId) return null;
      const latestRender =
        [...renderJobs.values()]
          .filter((r) => r.candidateId === candidateId && r.workspaceId === workspaceId)
          .pop() ?? null;
      return { ...c, latestRenderJob: latestRender };
    },

    async updateCandidate(input: {
      workspaceId: string;
      candidateId: string;
      expectedVersion?: number;
      startSec?: number;
      endSec?: number;
      durationSec?: number;
      title?: string;
      explanation?: string;
      transcriptExcerpt?: string;
      measuredSignals?: ShortsMeasuredSignalsDto;
      cropMode?: ShortsCropModeDto;
      cropOffsetX?: number;
      burnSubtitles?: boolean;
      status?: ShortsCandidateStatusDto;
      outputAssetId?: string | null;
      approvedAt?: Date | null;
      approvedByUserId?: string | null;
    }) {
      const existing = candidates.get(input.candidateId);
      if (!existing || existing.workspaceId !== input.workspaceId) {
        return { ok: false as const, reason: 'not_found' as const };
      }
      if (input.expectedVersion !== undefined && existing.version !== input.expectedVersion) {
        return { ok: false as const, reason: 'version_conflict' as const };
      }
      const updated: ShortsCandidateDto = {
        ...existing,
        version: existing.version + 1,
        ...(input.startSec !== undefined
          ? { startSec: input.startSec, startFormatted: formatSecondsToTimestamp(input.startSec) }
          : {}),
        ...(input.endSec !== undefined
          ? { endSec: input.endSec, endFormatted: formatSecondsToTimestamp(input.endSec) }
          : {}),
        ...(input.durationSec !== undefined ? { durationSec: input.durationSec } : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.explanation !== undefined ? { explanation: input.explanation } : {}),
        ...(input.transcriptExcerpt !== undefined
          ? { transcriptExcerpt: input.transcriptExcerpt }
          : {}),
        ...(input.measuredSignals !== undefined ? { measuredSignals: input.measuredSignals } : {}),
        ...(input.cropMode !== undefined ? { cropMode: input.cropMode } : {}),
        ...(input.cropOffsetX !== undefined ? { cropOffsetX: input.cropOffsetX } : {}),
        ...(input.burnSubtitles !== undefined ? { burnSubtitles: input.burnSubtitles } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.outputAssetId !== undefined
          ? {
              outputAssetId: input.outputAssetId,
              outputStreamUrl: input.outputAssetId
                ? `/api/v1/media/assets/${input.outputAssetId}/stream`
                : null,
            }
          : {}),
        ...(input.approvedAt !== undefined
          ? { approvedAt: input.approvedAt ? input.approvedAt.toISOString() : null }
          : {}),
        ...(input.approvedByUserId !== undefined
          ? { approvedByUserId: input.approvedByUserId }
          : {}),
        updatedAt: new Date().toISOString(),
      };
      candidates.set(input.candidateId, updated);
      return { ok: true as const, candidate: updated };
    },

    async findActiveRenderJobForCandidate(workspaceId: string, candidateId: string) {
      return (
        [...renderJobs.values()].find(
          (r) =>
            r.workspaceId === workspaceId &&
            r.candidateId === candidateId &&
            (r.status === 'QUEUED' || r.status === 'PROCESSING'),
        ) ?? null
      );
    },

    async createRenderJob(input: {
      workspaceId: string;
      candidateId: string;
      processingJobId?: string | null;
      profileCode: 'SHORTS_VERTICAL';
      cropMode: ShortsCropModeDto;
      cropOffsetX: number;
      burnSubtitles: boolean;
    }): Promise<ShortsRenderJobDto> {
      const id = `srj_${crypto.randomUUID().slice(0, 12)}`;
      const now = new Date().toISOString();
      const dto: ShortsRenderJobDto = {
        id,
        workspaceId: input.workspaceId,
        candidateId: input.candidateId,
        processingJobId: input.processingJobId ?? null,
        outputAssetId: null,
        status: 'QUEUED',
        profileCode: input.profileCode,
        cropMode: input.cropMode,
        cropOffsetX: input.cropOffsetX,
        burnSubtitles: input.burnSubtitles,
        progressPct: 0,
        errorCode: null,
        errorMessageSafe: null,
        startedAt: null,
        completedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      renderJobs.set(id, dto);
      return dto;
    },

    async getRenderJobById(workspaceId: string, candidateId: string, jobId: string) {
      const r = renderJobs.get(jobId);
      if (!r || r.workspaceId !== workspaceId || r.candidateId !== candidateId) return null;
      return { ...r };
    },

    async updateRenderJob(
      workspaceId: string,
      jobId: string,
      updates: {
        status?: 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
        progressPct?: number;
        outputAssetId?: string | null;
        errorCode?: string | null;
        errorMessageSafe?: string | null;
        startedAt?: Date | null;
        completedAt?: Date | null;
      },
    ) {
      const existing = renderJobs.get(jobId);
      if (!existing || existing.workspaceId !== workspaceId) return null;
      const updated: ShortsRenderJobDto = {
        ...existing,
        ...(updates.status !== undefined ? { status: updates.status } : {}),
        ...(updates.progressPct !== undefined ? { progressPct: updates.progressPct } : {}),
        ...(updates.outputAssetId !== undefined ? { outputAssetId: updates.outputAssetId } : {}),
        ...(updates.errorCode !== undefined ? { errorCode: updates.errorCode } : {}),
        ...(updates.errorMessageSafe !== undefined
          ? { errorMessageSafe: updates.errorMessageSafe }
          : {}),
        ...(updates.startedAt !== undefined
          ? { startedAt: updates.startedAt ? updates.startedAt.toISOString() : null }
          : {}),
        ...(updates.completedAt !== undefined
          ? { completedAt: updates.completedAt ? updates.completedAt.toISOString() : null }
          : {}),
        updatedAt: new Date().toISOString(),
      };
      renderJobs.set(jobId, updated);
      return updated;
    },
  } as unknown as ShortsRepository;
}
