import type {
  JobStatus,
  MediaProcessingProfileCode,
  Prisma,
  ShortsCandidate as PrismaShortsCandidate,
  ShortsCandidateStatus,
  ShortsCropMode,
  ShortsDiscoveryJob as PrismaShortsDiscoveryJob,
  ShortsRenderJob as PrismaShortsRenderJob,
} from '@prisma/client';
import { prisma } from '../db/prisma.ts';
import { formatSecondsToTimestamp } from '../media/transcript.ts';
import type {
  MediaProcessingProfileCodeDto,
  ProcessingJobStatusDto,
  ShortsCandidateDto,
  ShortsCandidateStatusDto,
  ShortsCropModeDto,
  ShortsDiscoveryJobDto,
  ShortsMeasuredSignalsDto,
  ShortsRenderJobDto,
  ShortsScoreBreakdownDto,
} from '../types.ts';

type CandidateRowWithRenders = PrismaShortsCandidate & {
  renderJobs?: PrismaShortsRenderJob[];
};

export function mapShortsRenderJobToDto(row: PrismaShortsRenderJob): ShortsRenderJobDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    candidateId: row.candidateId,
    processingJobId: row.processingJobId ?? null,
    outputAssetId: row.outputAssetId ?? null,
    profileCode: row.profileCode as MediaProcessingProfileCodeDto,
    cropMode: row.cropMode as ShortsCropModeDto,
    cropOffsetX: row.cropOffsetX,
    burnSubtitles: row.burnSubtitles,
    status: row.status as ProcessingJobStatusDto,
    progressPct: row.progressPct,
    errorCode: row.errorCode ?? null,
    errorMessageSafe: row.errorMessageSafe ?? null,
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapShortsDiscoveryJobToDto(row: PrismaShortsDiscoveryJob): ShortsDiscoveryJobDto {
  const sig =
    row.signalsUsedJson && typeof row.signalsUsedJson === 'object' && !Array.isArray(row.signalsUsedJson)
      ? (row.signalsUsedJson as Record<string, unknown>)
      : {};

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    youtubeVideoId: row.youtubeVideoId ?? null,
    mediaAssetId: row.mediaAssetId ?? null,
    transcriptId: row.transcriptId ?? null,
    status: row.status as ProcessingJobStatusDto,
    candidateCount: row.candidateCount,
    signalsUsed: {
      hasTranscript: Boolean(sig.hasTranscript),
      hasLocalMedia: Boolean(sig.hasLocalMedia),
      hasChapters: Boolean(sig.hasChapters),
      hasRetentionData: Boolean(sig.hasRetentionData),
      hasVideoAnalytics: Boolean(sig.hasVideoAnalytics),
    },
    aiGenerationRunId: row.aiGenerationRunId ?? null,
    errorCode: row.errorCode ?? null,
    errorMessageSafe: row.errorMessageSafe ?? null,
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapShortsCandidateToDto(row: CandidateRowWithRenders): ShortsCandidateDto {
  const reasons = Array.isArray(row.discoveryReasonsJson)
    ? row.discoveryReasonsJson.map((r) => String(r))
    : [];

  const measured: ShortsMeasuredSignalsDto =
    row.measuredSignalsJson &&
    typeof row.measuredSignalsJson === 'object' &&
    !Array.isArray(row.measuredSignalsJson)
      ? (row.measuredSignalsJson as unknown as ShortsMeasuredSignalsDto)
      : {
          durationSec: row.durationSec,
          transcriptWordCount: 0,
          wordsPerMinute: null,
          hasLocalSourceMedia: Boolean(row.sourceAssetId),
          retentionDataAvailable: false,
          retentionAvgWatchPct: null,
          retentionPeakWatchPct: null,
          overlapsChapterBoundary: false,
        };

  const breakdown: ShortsScoreBreakdownDto =
    row.scoreBreakdownJson &&
    typeof row.scoreBreakdownJson === 'object' &&
    !Array.isArray(row.scoreBreakdownJson)
      ? (row.scoreBreakdownJson as unknown as ShortsScoreBreakdownDto)
      : {
          methodology: 'Separated measured video/transcript signals and AI editorial assessment.',
          measuredWeightNote: 'Measured signals are never fabricated or merged with unavailable metrics.',
          aiAssessmentScore: row.aiScore ?? null,
          hookStrength: null,
          standaloneClarity: null,
          pacingFit: null,
          insufficientDataReason: null,
        };

  const latestRender =
    row.renderJobs && row.renderJobs.length > 0
      ? mapShortsRenderJobToDto(
          row.renderJobs
            .slice()
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0],
        )
      : null;

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    discoveryJobId: row.discoveryJobId ?? null,
    youtubeVideoId: row.youtubeVideoId ?? null,
    sourceAssetId: row.sourceAssetId ?? null,
    outputAssetId: row.outputAssetId ?? null,
    startSec: row.startSec,
    endSec: row.endSec,
    durationSec: row.durationSec,
    startFormatted: formatSecondsToTimestamp(row.startSec),
    endFormatted: formatSecondsToTimestamp(row.endSec),
    title: row.title,
    explanation: row.explanation,
    transcriptExcerpt: row.transcriptExcerpt,
    discoveryReasons: reasons,
    measuredSignals: measured,
    aiScore: row.aiScore ?? null,
    scoreBreakdown: breakdown,
    aspectRatio: row.aspectRatio,
    cropMode: row.cropMode as ShortsCropModeDto,
    cropOffsetX: row.cropOffsetX,
    burnSubtitles: row.burnSubtitles,
    status: row.status as ShortsCandidateStatusDto,
    version: row.version,
    approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
    approvedByUserId: row.approvedByUserId ?? null,
    outputStreamUrl: row.outputAssetId ? `/api/v1/media/assets/${row.outputAssetId}/stream` : null,
    latestRenderJob: latestRender,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export class ShortsRepository {
  async findActiveDiscoveryJobByDedupeKey(
    workspaceId: string,
    dedupeKey: string,
  ): Promise<ShortsDiscoveryJobDto | null> {
    const row = await prisma.shortsDiscoveryJob.findFirst({
      where: {
        workspaceId,
        dedupeKey,
        status: { in: ['QUEUED', 'PROCESSING'] },
      },
      orderBy: { createdAt: 'desc' },
    });
    return row ? mapShortsDiscoveryJobToDto(row) : null;
  }

  async createDiscoveryJob(input: {
    workspaceId: string;
    youtubeVideoId?: string | null;
    mediaAssetId?: string | null;
    transcriptId?: string | null;
    dedupeKey: string;
    signalsUsed: ShortsDiscoveryJobDto['signalsUsed'];
  }): Promise<ShortsDiscoveryJobDto> {
    const row = await prisma.shortsDiscoveryJob.create({
      data: {
        workspaceId: input.workspaceId,
        youtubeVideoId: input.youtubeVideoId ?? null,
        mediaAssetId: input.mediaAssetId ?? null,
        transcriptId: input.transcriptId ?? null,
        dedupeKey: input.dedupeKey,
        status: 'PROCESSING',
        signalsUsedJson: input.signalsUsed as unknown as Prisma.InputJsonValue,
        startedAt: new Date(),
      },
    });
    return mapShortsDiscoveryJobToDto(row);
  }

  async updateDiscoveryJob(
    workspaceId: string,
    jobId: string,
    updates: {
      status?: ProcessingJobStatusDto;
      candidateCount?: number;
      aiGenerationRunId?: string | null;
      errorCode?: string | null;
      errorMessageSafe?: string | null;
      completedAt?: Date | null;
    },
  ): Promise<ShortsDiscoveryJobDto | null> {
    const existing = await prisma.shortsDiscoveryJob.findFirst({
      where: { id: jobId, workspaceId },
    });
    if (!existing) return null;

    const row = await prisma.shortsDiscoveryJob.update({
      where: { id: jobId },
      data: {
        ...(updates.status !== undefined ? { status: updates.status as JobStatus } : {}),
        ...(updates.candidateCount !== undefined ? { candidateCount: updates.candidateCount } : {}),
        ...(updates.aiGenerationRunId !== undefined ? { aiGenerationRunId: updates.aiGenerationRunId } : {}),
        ...(updates.errorCode !== undefined ? { errorCode: updates.errorCode } : {}),
        ...(updates.errorMessageSafe !== undefined ? { errorMessageSafe: updates.errorMessageSafe } : {}),
        ...(updates.completedAt !== undefined ? { completedAt: updates.completedAt } : {}),
      },
    });
    return mapShortsDiscoveryJobToDto(row);
  }

  async createCandidates(
    items: Array<{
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
    for (const item of items) {
      const row = await prisma.shortsCandidate.create({
        data: {
          workspaceId: item.workspaceId,
          discoveryJobId: item.discoveryJobId,
          youtubeVideoId: item.youtubeVideoId ?? null,
          sourceAssetId: item.sourceAssetId ?? null,
          startSec: item.startSec,
          endSec: item.endSec,
          durationSec: item.durationSec,
          title: item.title,
          explanation: item.explanation,
          transcriptExcerpt: item.transcriptExcerpt,
          discoveryReasonsJson: item.discoveryReasons as unknown as Prisma.InputJsonValue,
          measuredSignalsJson: item.measuredSignals as unknown as Prisma.InputJsonValue,
          aiScore: item.aiScore,
          scoreBreakdownJson: item.scoreBreakdown as unknown as Prisma.InputJsonValue,
          aspectRatio: '9:16',
          cropMode: 'CENTER',
          cropOffsetX: 0,
          burnSubtitles: false,
          status: 'DISCOVERED',
          version: 1,
        },
        include: { renderJobs: true },
      });
      created.push(mapShortsCandidateToDto(row));
    }
    return created;
  }

  async listCandidatesForTarget(
    workspaceId: string,
    target: { youtubeVideoId?: string | null; mediaAssetId?: string | null },
    limit = 40,
  ): Promise<ShortsCandidateDto[]> {
    const orClauses: Prisma.ShortsCandidateWhereInput[] = [];
    if (target.youtubeVideoId) orClauses.push({ youtubeVideoId: target.youtubeVideoId });
    if (target.mediaAssetId) orClauses.push({ sourceAssetId: target.mediaAssetId });
    if (orClauses.length === 0) return [];

    const rows = await prisma.shortsCandidate.findMany({
      where: {
        workspaceId,
        OR: orClauses,
      },
      orderBy: [{ createdAt: 'desc' }],
      take: Math.min(Math.max(1, limit), 100),
      include: { renderJobs: true },
    });
    return rows.map(mapShortsCandidateToDto);
  }

  async getCandidateById(workspaceId: string, candidateId: string): Promise<ShortsCandidateDto | null> {
    const row = await prisma.shortsCandidate.findFirst({
      where: { id: candidateId, workspaceId },
      include: { renderJobs: true },
    });
    return row ? mapShortsCandidateToDto(row) : null;
  }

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
  }): Promise<{ ok: true; candidate: ShortsCandidateDto } | { ok: false; reason: 'not_found' | 'version_conflict' }> {
    const existing = await prisma.shortsCandidate.findFirst({
      where: { id: input.candidateId, workspaceId: input.workspaceId },
    });
    if (!existing) return { ok: false, reason: 'not_found' };
    if (typeof input.expectedVersion === 'number' && existing.version !== input.expectedVersion) {
      return { ok: false, reason: 'version_conflict' };
    }

    const row = await prisma.shortsCandidate.update({
      where: { id: input.candidateId },
      data: {
        ...(input.startSec !== undefined ? { startSec: input.startSec } : {}),
        ...(input.endSec !== undefined ? { endSec: input.endSec } : {}),
        ...(input.durationSec !== undefined ? { durationSec: input.durationSec } : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.explanation !== undefined ? { explanation: input.explanation } : {}),
        ...(input.transcriptExcerpt !== undefined ? { transcriptExcerpt: input.transcriptExcerpt } : {}),
        ...(input.measuredSignals !== undefined
          ? { measuredSignalsJson: input.measuredSignals as unknown as Prisma.InputJsonValue }
          : {}),
        ...(input.cropMode !== undefined ? { cropMode: input.cropMode as ShortsCropMode } : {}),
        ...(input.cropOffsetX !== undefined ? { cropOffsetX: input.cropOffsetX } : {}),
        ...(input.burnSubtitles !== undefined ? { burnSubtitles: input.burnSubtitles } : {}),
        ...(input.status !== undefined ? { status: input.status as ShortsCandidateStatus } : {}),
        ...(input.outputAssetId !== undefined ? { outputAssetId: input.outputAssetId } : {}),
        ...(input.approvedAt !== undefined ? { approvedAt: input.approvedAt } : {}),
        ...(input.approvedByUserId !== undefined ? { approvedByUserId: input.approvedByUserId } : {}),
        version: existing.version + 1,
      },
      include: { renderJobs: true },
    });

    return { ok: true, candidate: mapShortsCandidateToDto(row) };
  }

  async findActiveRenderJobForCandidate(
    workspaceId: string,
    candidateId: string,
  ): Promise<ShortsRenderJobDto | null> {
    const row = await prisma.shortsRenderJob.findFirst({
      where: {
        workspaceId,
        candidateId,
        status: { in: ['QUEUED', 'PROCESSING'] },
      },
      orderBy: { createdAt: 'desc' },
    });
    return row ? mapShortsRenderJobToDto(row) : null;
  }

  async createRenderJob(input: {
    workspaceId: string;
    candidateId: string;
    processingJobId?: string | null;
    profileCode?: MediaProcessingProfileCodeDto;
    cropMode: ShortsCropModeDto;
    cropOffsetX: number;
    burnSubtitles: boolean;
  }): Promise<ShortsRenderJobDto> {
    const row = await prisma.shortsRenderJob.create({
      data: {
        workspaceId: input.workspaceId,
        candidateId: input.candidateId,
        processingJobId: input.processingJobId ?? null,
        profileCode: (input.profileCode ?? 'SHORTS_VERTICAL') as MediaProcessingProfileCode,
        cropMode: input.cropMode as ShortsCropMode,
        cropOffsetX: input.cropOffsetX,
        burnSubtitles: input.burnSubtitles,
        status: 'QUEUED',
        progressPct: 0,
      },
    });
    return mapShortsRenderJobToDto(row);
  }

  async getRenderJobById(
    workspaceId: string,
    candidateId: string,
    renderJobId: string,
  ): Promise<ShortsRenderJobDto | null> {
    const row = await prisma.shortsRenderJob.findFirst({
      where: { id: renderJobId, candidateId, workspaceId },
    });
    return row ? mapShortsRenderJobToDto(row) : null;
  }

  async updateRenderJob(
    workspaceId: string,
    renderJobId: string,
    updates: {
      processingJobId?: string | null;
      outputAssetId?: string | null;
      status?: ProcessingJobStatusDto;
      progressPct?: number;
      errorCode?: string | null;
      errorMessageSafe?: string | null;
      startedAt?: Date | null;
      completedAt?: Date | null;
    },
  ): Promise<ShortsRenderJobDto | null> {
    const existing = await prisma.shortsRenderJob.findFirst({
      where: { id: renderJobId, workspaceId },
    });
    if (!existing) return null;

    const row = await prisma.shortsRenderJob.update({
      where: { id: renderJobId },
      data: {
        ...(updates.processingJobId !== undefined ? { processingJobId: updates.processingJobId } : {}),
        ...(updates.outputAssetId !== undefined ? { outputAssetId: updates.outputAssetId } : {}),
        ...(updates.status !== undefined ? { status: updates.status as JobStatus } : {}),
        ...(updates.progressPct !== undefined ? { progressPct: updates.progressPct } : {}),
        ...(updates.errorCode !== undefined ? { errorCode: updates.errorCode } : {}),
        ...(updates.errorMessageSafe !== undefined ? { errorMessageSafe: updates.errorMessageSafe } : {}),
        ...(updates.startedAt !== undefined ? { startedAt: updates.startedAt } : {}),
        ...(updates.completedAt !== undefined ? { completedAt: updates.completedAt } : {}),
      },
    });
    return mapShortsRenderJobToDto(row);
  }
}

export const shortsRepository = new ShortsRepository();
