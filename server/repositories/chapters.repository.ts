import type {
  ChapterDraftStatus,
  Prisma,
  TranscriptSourceType,
  VideoChapterDraft,
  VideoChapterItem,
  VideoTranscript,
  TranscriptSegment,
} from '@prisma/client';
import { prisma } from '../db/prisma.ts';
import type {
  ChapterDraftStatusDto,
  ChapterValidationResultDto,
  TranscriptSourceTypeDto,
  VideoChapterDraftDto,
  VideoChapterItemDto,
  VideoTranscriptDto,
} from '../types.ts';
import { formatSecondsToTimestamp, type NormalizedTranscriptSegment } from '../media/transcript.ts';

type TranscriptWithSegments = VideoTranscript & {
  segments: TranscriptSegment[];
};

type ChapterDraftWithItems = VideoChapterDraft & {
  items: VideoChapterItem[];
};

export function mapTranscriptToDto(row: TranscriptWithSegments): VideoTranscriptDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    youtubeVideoId: row.youtubeVideoId ?? null,
    mediaAssetId: row.mediaAssetId ?? null,
    sourceType: row.sourceType as TranscriptSourceTypeDto,
    language: row.language,
    durationSec: row.durationSec ?? null,
    segmentCount: row.segmentCount,
    fullText: row.fullText,
    segments: row.segments
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((s) => ({
        id: s.id,
        position: s.position,
        startSec: s.startSec,
        endSec: s.endSec,
        text: s.text,
        speaker: s.speaker ?? null,
      })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function formatChaptersPlainText(items: Array<{ startSec: number; title: string }>): string {
  return items
    .slice()
    .sort((a, b) => a.startSec - b.startSec)
    .map((item) => `${formatSecondsToTimestamp(item.startSec)} ${item.title.trim()}`)
    .join('\n');
}

export function mapChapterDraftToDto(
  row: ChapterDraftWithItems,
  defaultValidation?: ChapterValidationResultDto,
): VideoChapterDraftDto {
  const sortedItems: VideoChapterItemDto[] = row.items
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((item) => ({
      id: item.id,
      position: item.position,
      startSec: item.startSec,
      timestampFormatted: formatSecondsToTimestamp(item.startSec),
      title: item.title,
      description: item.description ?? null,
      confidence: item.confidence ?? null,
      sourceRef: item.sourceRef ?? null,
    }));

  const storedValidation =
    row.validationJson && typeof row.validationJson === 'object' && !Array.isArray(row.validationJson)
      ? (row.validationJson as unknown as ChapterValidationResultDto)
      : defaultValidation ?? {
          valid: false,
          issues: [],
          rulesChecked: {
            startsAtZero: false,
            minimumCountMet: false,
            strictlyIncreasing: false,
            minimumDurationMet: false,
            withinVideoDuration: true,
          },
        };

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    youtubeVideoId: row.youtubeVideoId ?? null,
    mediaAssetId: row.mediaAssetId ?? null,
    transcriptId: row.transcriptId ?? null,
    title: row.title,
    language: row.language,
    version: row.version,
    status: row.status as ChapterDraftStatusDto,
    videoDurationSec: row.videoDurationSec ?? null,
    contentDigest: row.contentDigest,
    approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
    approvedByUserId: row.approvedByUserId ?? null,
    approvedDigest: row.approvedDigest ?? null,
    invalidationReason: row.invalidationReason ?? null,
    validation: storedValidation,
    aiGenerationRunId: row.aiGenerationRunId ?? null,
    items: sortedItems,
    formattedText: formatChaptersPlainText(sortedItems),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export class ChaptersRepository {
  async createTranscript(input: {
    workspaceId: string;
    youtubeVideoId?: string | null;
    mediaAssetId?: string | null;
    sourceType: TranscriptSourceTypeDto;
    language: string;
    fullText: string;
    durationSec: number | null;
    createdByUserId?: string | null;
    segments: NormalizedTranscriptSegment[];
  }): Promise<VideoTranscriptDto> {
    const row = await prisma.videoTranscript.create({
      data: {
        workspaceId: input.workspaceId,
        youtubeVideoId: input.youtubeVideoId ?? null,
        mediaAssetId: input.mediaAssetId ?? null,
        sourceType: input.sourceType as TranscriptSourceType,
        language: input.language,
        fullText: input.fullText,
        durationSec: input.durationSec,
        segmentCount: input.segments.length,
        createdByUserId: input.createdByUserId ?? null,
        segments: {
          create: input.segments.map((s, idx) => ({
            position: idx,
            startSec: s.startSec,
            endSec: s.endSec,
            text: s.text,
            speaker: s.speaker,
          })),
        },
      },
      include: {
        segments: {
          orderBy: { position: 'asc' },
        },
      },
    });
    return mapTranscriptToDto(row);
  }

  async getLatestTranscriptForTarget(
    workspaceId: string,
    target: { youtubeVideoId?: string | null; mediaAssetId?: string | null },
  ): Promise<VideoTranscriptDto | null> {
    const orClauses: Prisma.VideoTranscriptWhereInput[] = [];
    if (target.youtubeVideoId) orClauses.push({ youtubeVideoId: target.youtubeVideoId });
    if (target.mediaAssetId) orClauses.push({ mediaAssetId: target.mediaAssetId });
    if (orClauses.length === 0) return null;

    const row = await prisma.videoTranscript.findFirst({
      where: {
        workspaceId,
        OR: orClauses,
      },
      orderBy: { createdAt: 'desc' },
      include: {
        segments: {
          orderBy: { position: 'asc' },
        },
      },
    });
    return row ? mapTranscriptToDto(row) : null;
  }

  async getTranscriptById(workspaceId: string, transcriptId: string): Promise<VideoTranscriptDto | null> {
    const row = await prisma.videoTranscript.findFirst({
      where: { id: transcriptId, workspaceId },
      include: {
        segments: {
          orderBy: { position: 'asc' },
        },
      },
    });
    return row ? mapTranscriptToDto(row) : null;
  }

  async createChapterDraft(input: {
    workspaceId: string;
    youtubeVideoId?: string | null;
    mediaAssetId?: string | null;
    transcriptId?: string | null;
    title: string;
    language: string;
    videoDurationSec: number | null;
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
    const row = await prisma.videoChapterDraft.create({
      data: {
        workspaceId: input.workspaceId,
        youtubeVideoId: input.youtubeVideoId ?? null,
        mediaAssetId: input.mediaAssetId ?? null,
        transcriptId: input.transcriptId ?? null,
        title: input.title,
        language: input.language,
        version: 1,
        status: 'DRAFT',
        videoDurationSec: input.videoDurationSec,
        contentDigest: input.contentDigest,
        validationJson: input.validation as unknown as Prisma.InputJsonValue,
        aiGenerationRunId: input.aiGenerationRunId ?? null,
        createdByUserId: input.createdByUserId ?? null,
        items: {
          create: input.items.map((item, idx) => ({
            position: idx,
            startSec: Math.max(0, Math.floor(item.startSec)),
            title: item.title.trim().slice(0, 100),
            description: item.description ? item.description.trim().slice(0, 400) : null,
            confidence: typeof item.confidence === 'number' ? item.confidence : null,
            sourceRef: item.sourceRef ?? null,
          })),
        },
      },
      include: {
        items: {
          orderBy: { position: 'asc' },
        },
      },
    });

    return mapChapterDraftToDto(row, input.validation);
  }

  async getChapterDraftById(
    workspaceId: string,
    draftId: string,
  ): Promise<VideoChapterDraftDto | null> {
    const row = await prisma.videoChapterDraft.findFirst({
      where: { id: draftId, workspaceId },
      include: {
        items: {
          orderBy: { position: 'asc' },
        },
      },
    });
    return row ? mapChapterDraftToDto(row) : null;
  }

  async listChapterDraftsForTarget(
    workspaceId: string,
    target: { youtubeVideoId?: string | null; mediaAssetId?: string | null },
    limit = 20,
  ): Promise<VideoChapterDraftDto[]> {
    const orClauses: Prisma.VideoChapterDraftWhereInput[] = [];
    if (target.youtubeVideoId) orClauses.push({ youtubeVideoId: target.youtubeVideoId });
    if (target.mediaAssetId) orClauses.push({ mediaAssetId: target.mediaAssetId });
    if (orClauses.length === 0) return [];

    const rows = await prisma.videoChapterDraft.findMany({
      where: {
        workspaceId,
        OR: orClauses,
      },
      orderBy: { updatedAt: 'desc' },
      take: Math.min(Math.max(1, limit), 50),
      include: {
        items: {
          orderBy: { position: 'asc' },
        },
      },
    });
    return rows.map((r) => mapChapterDraftToDto(r));
  }

  async updateChapterDraft(input: {
    workspaceId: string;
    draftId: string;
    expectedVersion?: number;
    title?: string;
    status: ChapterDraftStatusDto;
    contentDigest: string;
    invalidationReason?: string | null;
    validation: ChapterValidationResultDto;
    items: Array<{
      startSec: number;
      title: string;
      description?: string | null;
      confidence?: number | null;
      sourceRef?: string | null;
    }>;
  }): Promise<{ ok: true; draft: VideoChapterDraftDto } | { ok: false; reason: 'not_found' | 'version_conflict' }> {
    const existing = await prisma.videoChapterDraft.findFirst({
      where: { id: input.draftId, workspaceId: input.workspaceId },
    });
    if (!existing) {
      return { ok: false, reason: 'not_found' };
    }
    if (typeof input.expectedVersion === 'number' && existing.version !== input.expectedVersion) {
      return { ok: false, reason: 'version_conflict' };
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.videoChapterItem.deleteMany({
        where: { draftId: input.draftId },
      });

      return tx.videoChapterDraft.update({
        where: { id: input.draftId },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          version: existing.version + 1,
          status: input.status as ChapterDraftStatus,
          contentDigest: input.contentDigest,
          invalidationReason: input.invalidationReason ?? null,
          validationJson: input.validation as unknown as Prisma.InputJsonValue,
          items: {
            create: input.items.map((item, idx) => ({
              position: idx,
              startSec: Math.max(0, Math.floor(item.startSec)),
              title: item.title.trim().slice(0, 100),
              description: item.description ? item.description.trim().slice(0, 400) : null,
              confidence: typeof item.confidence === 'number' ? item.confidence : null,
              sourceRef: item.sourceRef ?? null,
            })),
          },
        },
        include: {
          items: {
            orderBy: { position: 'asc' },
          },
        },
      });
    });

    return { ok: true, draft: mapChapterDraftToDto(updated, input.validation) };
  }

  async approveChapterDraft(input: {
    workspaceId: string;
    draftId: string;
    approvedByUserId: string;
    approvedDigest: string;
    validation: ChapterValidationResultDto;
  }): Promise<VideoChapterDraftDto | null> {
    const existing = await prisma.videoChapterDraft.findFirst({
      where: { id: input.draftId, workspaceId: input.workspaceId },
    });
    if (!existing) return null;

    const updated = await prisma.videoChapterDraft.update({
      where: { id: input.draftId },
      data: {
        status: 'APPROVED',
        approvedAt: new Date(),
        approvedByUserId: input.approvedByUserId,
        approvedDigest: input.approvedDigest,
        invalidationReason: null,
        validationJson: input.validation as unknown as Prisma.InputJsonValue,
      },
      include: {
        items: {
          orderBy: { position: 'asc' },
        },
      },
    });
    return mapChapterDraftToDto(updated, input.validation);
  }
}

export const chaptersRepository = new ChaptersRepository();
