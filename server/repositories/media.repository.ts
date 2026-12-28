import type {
  JobStatus,
  MediaAsset as PrismaMediaAsset,
  MediaAssetKind,
  MediaAssetStatus,
  MediaProcessingProfileCode,
  Prisma,
  ProcessingJob as PrismaProcessingJob,
} from '@prisma/client';
import { prisma } from '../db/prisma.ts';
import type {
  MediaAssetDto,
  MediaAssetKindDto,
  MediaAssetStatusDto,
  MediaProcessingJobDto,
  MediaProcessingProfileCodeDto,
  ProcessingJobStatusDto,
} from '../types.ts';

export type MediaAssetRowWithCounts = PrismaMediaAsset & {
  _count?: {
    derivatives?: number;
    jobs?: number;
  };
};

export interface InternalMediaAssetRecord {
  dto: MediaAssetDto;
  storageKey: string;
}

export function mapMediaAssetToDto(row: MediaAssetRowWithCounts): MediaAssetDto {
  const sizeBigInt = typeof row.sizeBytes === 'bigint' ? row.sizeBytes : BigInt(row.sizeBytes ?? 0);
  const safeSizeNum =
    sizeBigInt <= BigInt(Number.MAX_SAFE_INTEGER)
      ? Number(sizeBigInt)
      : Number.MAX_SAFE_INTEGER;

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    youtubeVideoId: row.youtubeVideoId ?? null,
    parentAssetId: row.parentAssetId ?? null,
    title: row.title,
    originalFileName: row.originalFileName ?? null,
    assetKind: row.assetKind as MediaAssetKindDto,
    profileCode: (row.profileCode as MediaProcessingProfileCodeDto | null) ?? null,
    status: row.status as MediaAssetStatusDto,
    mimeType: row.mimeType,
    sha256Checksum: row.sha256Checksum,
    sizeBytes: safeSizeNum,
    sizeBytesExact: sizeBigInt.toString(),
    metadata: {
      durationSec: row.durationSec ?? null,
      width: row.width ?? null,
      height: row.height ?? null,
      aspectRatio: row.aspectRatio ?? null,
      frameRate: row.frameRate ?? null,
      videoCodec: row.videoCodec ?? null,
      audioCodec: row.audioCodec ?? null,
      containerFormat: row.containerFormat ?? null,
      hasAudioStream: Boolean(row.hasAudioStream),
      hasVideoStream: Boolean(row.hasVideoStream),
      compatibilityStatus: row.compatibilityStatus ?? null,
      compatibilityNotes: row.compatibilityNotes ?? null,
      probedAt: row.probedAt ? row.probedAt.toISOString() : null,
    },
    derivativesCount: row._count?.derivatives ?? 0,
    jobsCount: row._count?.jobs ?? 0,
    streamUrl: `/api/v1/media/assets/${row.id}/stream`,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapProcessingJobToDto(row: PrismaProcessingJob): MediaProcessingJobDto {
  const rawParams =
    row.inputParamsJson && typeof row.inputParamsJson === 'object' && !Array.isArray(row.inputParamsJson)
      ? (row.inputParamsJson as Record<string, unknown>)
      : null;

  return {
    id: row.id,
    workspaceId: row.workspaceId ?? null,
    mediaAssetId: row.mediaAssetId,
    outputAssetId: row.outputAssetId ?? null,
    queueName: row.queueName,
    bullmqJobId: row.bullmqJobId ?? null,
    jobType: row.jobType,
    profileCode: (row.profileCode as MediaProcessingProfileCodeDto | null) ?? null,
    status: row.status as ProcessingJobStatusDto,
    attemptCount: row.attemptCount,
    maxAttempts: row.maxAttempts,
    progressPct: row.progressPct,
    inputParams: rawParams,
    errorCode: row.errorCode ?? null,
    errorMessageSafe: row.errorMessage ?? null,
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export interface CreateMediaAssetInput {
  workspaceId: string;
  youtubeVideoId?: string | null;
  parentAssetId?: string | null;
  title: string;
  originalFileName?: string | null;
  assetKind: MediaAssetKindDto;
  profileCode?: MediaProcessingProfileCodeDto | null;
  status: MediaAssetStatusDto;
  storageKey: string;
  mimeType: string;
  sha256Checksum: string;
  sizeBytes: bigint;
  durationSec?: number | null;
  width?: number | null;
  height?: number | null;
  aspectRatio?: string | null;
  frameRate?: number | null;
  videoCodec?: string | null;
  audioCodec?: string | null;
  containerFormat?: string | null;
  hasAudioStream?: boolean;
  hasVideoStream?: boolean;
  compatibilityStatus?: string | null;
  compatibilityNotes?: string | null;
  metadataJson?: Record<string, unknown> | null;
  probedAt?: Date | null;
}

export interface UpdateMediaAssetInput {
  title?: string;
  youtubeVideoId?: string | null;
  status?: MediaAssetStatusDto;
  durationSec?: number | null;
  width?: number | null;
  height?: number | null;
  aspectRatio?: string | null;
  frameRate?: number | null;
  videoCodec?: string | null;
  audioCodec?: string | null;
  containerFormat?: string | null;
  hasAudioStream?: boolean;
  hasVideoStream?: boolean;
  compatibilityStatus?: string | null;
  compatibilityNotes?: string | null;
  metadataJson?: Record<string, unknown> | null;
  probedAt?: Date | null;
}

export interface CreateProcessingJobInput {
  workspaceId: string;
  mediaAssetId: string;
  queueName: string;
  dedupeKey?: string | null;
  jobType: string;
  profileCode?: MediaProcessingProfileCodeDto | null;
  maxAttempts?: number;
  inputParams?: Record<string, unknown> | null;
}

export interface UpdateProcessingJobInput {
  outputAssetId?: string | null;
  bullmqJobId?: string | null;
  status?: ProcessingJobStatusDto;
  attemptCount?: number;
  progressPct?: number;
  errorCode?: string | null;
  errorMessageSafe?: string | null;
  startedAt?: Date | null;
  completedAt?: Date | null;
  cancelledAt?: Date | null;
}

export class MediaRepository {
  async createAsset(input: CreateMediaAssetInput): Promise<InternalMediaAssetRecord> {
    const row = await prisma.mediaAsset.create({
      data: {
        workspaceId: input.workspaceId,
        youtubeVideoId: input.youtubeVideoId ?? null,
        parentAssetId: input.parentAssetId ?? null,
        title: input.title,
        originalFileName: input.originalFileName ?? null,
        assetKind: input.assetKind as MediaAssetKind,
        profileCode: (input.profileCode as MediaProcessingProfileCode | null) ?? null,
        status: input.status as MediaAssetStatus,
        storageKey: input.storageKey,
        mimeType: input.mimeType,
        sha256Checksum: input.sha256Checksum,
        sizeBytes: input.sizeBytes,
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
        metadataJson: (input.metadataJson as Prisma.InputJsonValue | undefined) ?? undefined,
        probedAt: input.probedAt ?? null,
      },
      include: {
        _count: {
          select: { derivatives: true, jobs: true },
        },
      },
    });

    return {
      dto: mapMediaAssetToDto(row),
      storageKey: row.storageKey,
    };
  }

  async updateAsset(
    workspaceId: string,
    assetId: string,
    updates: UpdateMediaAssetInput,
  ): Promise<InternalMediaAssetRecord | null> {
    const existing = await prisma.mediaAsset.findFirst({
      where: { id: assetId, workspaceId },
    });
    if (!existing) return null;

    const row = await prisma.mediaAsset.update({
      where: { id: assetId },
      data: {
        ...(updates.title !== undefined ? { title: updates.title } : {}),
        ...(updates.youtubeVideoId !== undefined ? { youtubeVideoId: updates.youtubeVideoId } : {}),
        ...(updates.status !== undefined ? { status: updates.status as MediaAssetStatus } : {}),
        ...(updates.durationSec !== undefined ? { durationSec: updates.durationSec } : {}),
        ...(updates.width !== undefined ? { width: updates.width } : {}),
        ...(updates.height !== undefined ? { height: updates.height } : {}),
        ...(updates.aspectRatio !== undefined ? { aspectRatio: updates.aspectRatio } : {}),
        ...(updates.frameRate !== undefined ? { frameRate: updates.frameRate } : {}),
        ...(updates.videoCodec !== undefined ? { videoCodec: updates.videoCodec } : {}),
        ...(updates.audioCodec !== undefined ? { audioCodec: updates.audioCodec } : {}),
        ...(updates.containerFormat !== undefined ? { containerFormat: updates.containerFormat } : {}),
        ...(updates.hasAudioStream !== undefined ? { hasAudioStream: updates.hasAudioStream } : {}),
        ...(updates.hasVideoStream !== undefined ? { hasVideoStream: updates.hasVideoStream } : {}),
        ...(updates.compatibilityStatus !== undefined
          ? { compatibilityStatus: updates.compatibilityStatus }
          : {}),
        ...(updates.compatibilityNotes !== undefined
          ? { compatibilityNotes: updates.compatibilityNotes }
          : {}),
        ...(updates.metadataJson !== undefined
          ? { metadataJson: updates.metadataJson as Prisma.InputJsonValue }
          : {}),
        ...(updates.probedAt !== undefined ? { probedAt: updates.probedAt } : {}),
      },
      include: {
        _count: {
          select: { derivatives: true, jobs: true },
        },
      },
    });

    return {
      dto: mapMediaAssetToDto(row),
      storageKey: row.storageKey,
    };
  }

  async getAssetWithStorageKey(
    workspaceId: string,
    assetId: string,
  ): Promise<InternalMediaAssetRecord | null> {
    const row = await prisma.mediaAsset.findFirst({
      where: { id: assetId, workspaceId },
      include: {
        _count: {
          select: { derivatives: true, jobs: true },
        },
      },
    });
    if (!row) return null;
    return {
      dto: mapMediaAssetToDto(row),
      storageKey: row.storageKey,
    };
  }

  async getAssetById(workspaceId: string, assetId: string): Promise<MediaAssetDto | null> {
    const rec = await this.getAssetWithStorageKey(workspaceId, assetId);
    return rec ? rec.dto : null;
  }

  async findSourceAssetForYouTubeVideo(
    workspaceId: string,
    youtubeVideoId: string,
  ): Promise<InternalMediaAssetRecord | null> {
    const row = await prisma.mediaAsset.findFirst({
      where: {
        workspaceId,
        youtubeVideoId,
        assetKind: 'SOURCE',
        status: { in: ['COMPLETED', 'UPLOADED'] },
      },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: { derivatives: true, jobs: true },
        },
      },
    });
    if (!row) return null;
    return {
      dto: mapMediaAssetToDto(row),
      storageKey: row.storageKey,
    };
  }

  async listAssets(params: {
    workspaceId: string;
    assetKind?: MediaAssetKindDto;
    status?: MediaAssetStatusDto;
    youtubeVideoId?: string;
    search?: string;
    includeDerivatives?: boolean;
    limit?: number;
    offset?: number;
  }): Promise<{ items: MediaAssetDto[]; total: number }> {
    const limit = Math.min(Math.max(1, params.limit ?? 25), 100);
    const offset = Math.max(0, params.offset ?? 0);

    const where: Prisma.MediaAssetWhereInput = {
      workspaceId: params.workspaceId,
      ...(params.assetKind
        ? { assetKind: params.assetKind as MediaAssetKind }
        : params.includeDerivatives
          ? {}
          : { assetKind: 'SOURCE' }),
      ...(params.status ? { status: params.status as MediaAssetStatus } : {}),
      ...(params.youtubeVideoId ? { youtubeVideoId: params.youtubeVideoId } : {}),
      ...(params.search?.trim()
        ? {
            OR: [
              { title: { contains: params.search.trim(), mode: 'insensitive' } },
              { originalFileName: { contains: params.search.trim(), mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.mediaAsset.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
        include: {
          _count: {
            select: { derivatives: true, jobs: true },
          },
        },
      }),
      prisma.mediaAsset.count({ where }),
    ]);

    return {
      items: rows.map(mapMediaAssetToDto),
      total,
    };
  }

  async listDerivatives(workspaceId: string, parentAssetId: string): Promise<MediaAssetDto[]> {
    const rows = await prisma.mediaAsset.findMany({
      where: { workspaceId, parentAssetId },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: { derivatives: true, jobs: true },
        },
      },
    });
    return rows.map(mapMediaAssetToDto);
  }

  async countActiveJobsForAsset(workspaceId: string, assetId: string): Promise<number> {
    return prisma.processingJob.count({
      where: {
        workspaceId,
        mediaAssetId: assetId,
        status: { in: ['QUEUED', 'PROCESSING'] },
      },
    });
  }

  async deleteAsset(workspaceId: string, assetId: string): Promise<{ deleted: boolean; storageKey?: string }> {
    const existing = await prisma.mediaAsset.findFirst({
      where: { id: assetId, workspaceId },
    });
    if (!existing) return { deleted: false };

    await prisma.mediaAsset.delete({
      where: { id: assetId },
    });
    return { deleted: true, storageKey: existing.storageKey };
  }

  async createProcessingJob(input: CreateProcessingJobInput): Promise<MediaProcessingJobDto> {
    const row = await prisma.processingJob.create({
      data: {
        workspaceId: input.workspaceId,
        mediaAssetId: input.mediaAssetId,
        queueName: input.queueName,
        dedupeKey: input.dedupeKey ?? null,
        jobType: input.jobType,
        profileCode: (input.profileCode as MediaProcessingProfileCode | null) ?? null,
        status: 'QUEUED',
        maxAttempts: input.maxAttempts ?? 3,
        progressPct: 0,
        inputParamsJson: (input.inputParams as Prisma.InputJsonValue | undefined) ?? undefined,
      },
    });
    return mapProcessingJobToDto(row);
  }

  async findActiveJobByDedupeKey(
    workspaceId: string,
    dedupeKey: string,
  ): Promise<MediaProcessingJobDto | null> {
    const row = await prisma.processingJob.findFirst({
      where: {
        workspaceId,
        dedupeKey,
        status: { in: ['QUEUED', 'PROCESSING'] },
      },
      orderBy: { createdAt: 'desc' },
    });
    return row ? mapProcessingJobToDto(row) : null;
  }

  async getProcessingJobById(
    workspaceId: string,
    jobId: string,
  ): Promise<MediaProcessingJobDto | null> {
    const row = await prisma.processingJob.findFirst({
      where: { id: jobId, workspaceId },
    });
    return row ? mapProcessingJobToDto(row) : null;
  }

  async listProcessingJobs(params: {
    workspaceId: string;
    mediaAssetId?: string;
    status?: ProcessingJobStatusDto;
    limit?: number;
    offset?: number;
  }): Promise<{ items: MediaProcessingJobDto[]; total: number }> {
    const limit = Math.min(Math.max(1, params.limit ?? 30), 100);
    const offset = Math.max(0, params.offset ?? 0);
    const where: Prisma.ProcessingJobWhereInput = {
      workspaceId: params.workspaceId,
      ...(params.mediaAssetId ? { mediaAssetId: params.mediaAssetId } : {}),
      ...(params.status ? { status: params.status as JobStatus } : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.processingJob.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      prisma.processingJob.count({ where }),
    ]);

    return {
      items: rows.map(mapProcessingJobToDto),
      total,
    };
  }

  async updateProcessingJob(
    workspaceId: string,
    jobId: string,
    updates: UpdateProcessingJobInput,
  ): Promise<MediaProcessingJobDto | null> {
    const existing = await prisma.processingJob.findFirst({
      where: { id: jobId, workspaceId },
    });
    if (!existing) return null;

    const row = await prisma.processingJob.update({
      where: { id: jobId },
      data: {
        ...(updates.outputAssetId !== undefined ? { outputAssetId: updates.outputAssetId } : {}),
        ...(updates.bullmqJobId !== undefined ? { bullmqJobId: updates.bullmqJobId } : {}),
        ...(updates.status !== undefined ? { status: updates.status as JobStatus } : {}),
        ...(updates.attemptCount !== undefined ? { attemptCount: updates.attemptCount } : {}),
        ...(updates.progressPct !== undefined ? { progressPct: updates.progressPct } : {}),
        ...(updates.errorCode !== undefined ? { errorCode: updates.errorCode } : {}),
        ...(updates.errorMessageSafe !== undefined ? { errorMessage: updates.errorMessageSafe } : {}),
        ...(updates.startedAt !== undefined ? { startedAt: updates.startedAt } : {}),
        ...(updates.completedAt !== undefined ? { completedAt: updates.completedAt } : {}),
        ...(updates.cancelledAt !== undefined ? { cancelledAt: updates.cancelledAt } : {}),
      },
    });
    return mapProcessingJobToDto(row);
  }
}

export const mediaRepository = new MediaRepository();
