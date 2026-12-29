import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type { Request } from 'express';
import { getRuntimeConfig } from '../config/env.ts';
import { QUEUE_NAMES } from '../redis/client.ts';
import { auditRepository, type AuditRepository } from '../repositories/audit.repository.ts';
import { chaptersRepository, type ChaptersRepository } from '../repositories/chapters.repository.ts';
import {
  mediaRepository,
  type InternalMediaAssetRecord,
  type MediaRepository,
} from '../repositories/media.repository.ts';
import { youtubeRepository, type YouTubeRepository } from '../repositories/youtube.repository.ts';
import { analyzeDeadAir } from '../toolkit/toolkit.deadair.ts';
import { runToolkitTool } from '../toolkit/toolkit.runner.ts';
import type {
  MediaAssetDto,
  MediaAssetKindDto,
  MediaAssetMetadataDto,
  MediaAssetStatusDto,
  MediaDeadAirAnalysisDto,
  MediaProcessingJobDto,
  MediaProcessingProfileCodeDto,
  MediaProcessingProfileDto,
  ProcessingJobStatusDto,
  ShortsCropModeDto,
  VideoTranscriptDto,
} from '../types.ts';
import {
  cancelActiveFfmpegProcess,
  checkFfmpegRuntime,
  FfmpegExecutionError,
  getMediaProfileByCode,
  MEDIA_PROCESSING_PROFILES,
  probeMediaFile,
  runFfmpegProfile,
  validateProfileCompatibility,
  type FfmpegRuntimeStatus,
  type ProbedMediaMetadata,
} from './ffmpeg.ts';
import {
  buildWorkspaceStorageKey,
  commitTempFileToStorage,
  createTempFilePath,
  ingestMediaUploadFromRequest,
  MediaStorageError,
  resolveConfinedStoragePath,
  safeUnlink,
  sanitizeDisplayFilename,
} from './storage.ts';

export class MediaServiceError extends Error {
  readonly code: string;
  readonly httpStatus: number;

  constructor(code: string, message: string, httpStatus = 400) {
    super(message);
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export interface MediaActorContext {
  workspaceId: string;
  userId: string;
  userEmail: string;
  ipAddress: string;
}

export interface MediaQueueDispatcher {
  enqueueMediaProcessingJob(payload: {
    jobId: string;
    workspaceId: string;
    mediaAssetId: string;
    jobType: 'MEDIA_PROBE' | 'MEDIA_TRANSCODE';
    profileCode?: MediaProcessingProfileCodeDto | null;
  }): Promise<{ queued: boolean; bullmqJobId: string | null }>;
}

export interface MediaServiceDeps {
  mediaRepo?: MediaRepository;
  youtubeRepo?: YouTubeRepository;
  chaptersRepo?: ChaptersRepository;
  auditRepo?: AuditRepository;
  queueDispatcher?: MediaQueueDispatcher;
  storageRoot?: string;
  probeFile?: typeof probeMediaFile;
  runFfmpeg?: typeof runFfmpegProfile;
  checkFfmpeg?: typeof checkFfmpegRuntime;
  deadAirAnalyzer?: typeof analyzeDeadAir;
  toolkitRoot?: string;
  isToolkitAvailable?: (root?: string) => boolean;
  toolkitRunner?: typeof runToolkitTool;
}

export class MediaService {
  private readonly mediaRepo: MediaRepository;
  private readonly youtubeRepo: YouTubeRepository;
  private readonly chaptersRepo: ChaptersRepository;
  private readonly auditRepo: AuditRepository;
  private readonly queueDispatcher?: MediaQueueDispatcher;
  private readonly storageRoot?: string;
  private readonly probeFile: typeof probeMediaFile;
  private readonly runFfmpeg: typeof runFfmpegProfile;
  private readonly checkFfmpeg: typeof checkFfmpegRuntime;
  private readonly deadAirAnalyzer: typeof analyzeDeadAir;
  private readonly toolkitRoot?: string;
  private readonly isToolkitAvailable?: (root?: string) => boolean;
  private readonly toolkitRunner?: typeof runToolkitTool;

  constructor(deps: MediaServiceDeps = {}) {
    this.mediaRepo = deps.mediaRepo ?? mediaRepository;
    this.youtubeRepo = deps.youtubeRepo ?? youtubeRepository;
    this.chaptersRepo = deps.chaptersRepo ?? chaptersRepository;
    this.auditRepo = deps.auditRepo ?? auditRepository;
    this.queueDispatcher = deps.queueDispatcher;
    this.storageRoot = deps.storageRoot;
    this.probeFile = deps.probeFile ?? probeMediaFile;
    this.runFfmpeg = deps.runFfmpeg ?? runFfmpegProfile;
    this.checkFfmpeg = deps.checkFfmpeg ?? checkFfmpegRuntime;
    this.deadAirAnalyzer = deps.deadAirAnalyzer ?? analyzeDeadAir;
    this.toolkitRoot = deps.toolkitRoot;
    this.isToolkitAvailable = deps.isToolkitAvailable;
    this.toolkitRunner = deps.toolkitRunner;
  }

  async listProfiles(): Promise<{
    profiles: MediaProcessingProfileDto[];
    runtime: FfmpegRuntimeStatus;
  }> {
    const runtime = await this.checkFfmpeg();
    return {
      profiles: MEDIA_PROCESSING_PROFILES,
      runtime,
    };
  }

  async uploadAsset(
    actor: MediaActorContext,
    req: Request,
  ): Promise<{ asset: MediaAssetDto; probeJob: MediaProcessingJobDto | null }> {
    const ingested = await ingestMediaUploadFromRequest(req, {
      storageRoot: this.storageRoot,
    });

    let committedAbsPath: string | null = null;
    try {
      const youtubeVideoIdRaw = ingested.fields.youtubeVideoId?.trim() || null;
      let resolvedYoutubeVideoId: string | null = null;
      if (youtubeVideoIdRaw) {
        const video = await this.youtubeRepo.getVideoById(actor.workspaceId, youtubeVideoIdRaw);
        if (!video) {
          throw new MediaServiceError(
            'YOUTUBE_VIDEO_NOT_FOUND',
            'Linked YouTube video was not found in this workspace.',
            404,
          );
        }
        resolvedYoutubeVideoId = video.id;
      }

      const rawTitle = ingested.fields.title?.trim();
      const title =
        rawTitle && rawTitle.length >= 1
          ? rawTitle.slice(0, 160)
          : path.parse(ingested.originalFileName).name.slice(0, 160) || 'Uploaded Media';

      const storageKey = buildWorkspaceStorageKey(
        actor.workspaceId,
        'sources',
        ingested.detectedFormat.extension,
      );

      const committed = await commitTempFileToStorage(
        ingested.tempFilePath,
        storageKey,
        this.storageRoot,
      );
      committedAbsPath = committed.absPath;

      // Attempt immediate FFprobe inspection if available locally; if ffprobe binary is only in worker-media container,
      // save asset as UPLOADED and enqueue MEDIA_PROBE job for the worker-media service.
      let probed: ProbedMediaMetadata | null = null;
      let needsAsyncProbe = false;
      try {
        probed = await this.probeFile(committed.absPath);
      } catch (err) {
        if (err instanceof FfmpegExecutionError && err.code === 'FFPROBE_UNAVAILABLE') {
          needsAsyncProbe = true;
        } else if (err instanceof FfmpegExecutionError && err.code === 'FFPROBE_INVALID_MEDIA') {
          await safeUnlink(committedAbsPath);
          committedAbsPath = null;
          throw new MediaServiceError(
            'INVALID_MEDIA_FILE',
            'Uploaded file failed media container verification (corrupted or unsupported stream).',
            415,
          );
        } else {
          needsAsyncProbe = true;
        }
      }

      const created = await this.mediaRepo.createAsset({
        workspaceId: actor.workspaceId,
        youtubeVideoId: resolvedYoutubeVideoId,
        title,
        originalFileName: sanitizeDisplayFilename(ingested.originalFileName),
        assetKind: 'SOURCE',
        profileCode: 'ORIGINAL',
        status: probed ? 'COMPLETED' : 'UPLOADED',
        storageKey,
        mimeType: ingested.detectedFormat.mimeType,
        sha256Checksum: committed.sha256Checksum,
        sizeBytes: committed.sizeBytes,
        durationSec: probed?.durationSec ?? null,
        width: probed?.width ?? null,
        height: probed?.height ?? null,
        aspectRatio: probed?.aspectRatio ?? null,
        frameRate: probed?.frameRate ?? null,
        videoCodec: probed?.videoCodec ?? null,
        audioCodec: probed?.audioCodec ?? null,
        containerFormat: probed?.containerFormat ?? ingested.detectedFormat.containerHint,
        hasAudioStream: probed?.hasAudioStream ?? ingested.detectedFormat.category === 'audio',
        hasVideoStream: probed?.hasVideoStream ?? ingested.detectedFormat.category === 'video',
        compatibilityStatus: probed?.compatibilityStatus ?? 'PENDING_PROBE',
        compatibilityNotes:
          probed?.compatibilityNotes ??
          'Source file saved. Waiting for media worker FFprobe metadata extraction.',
        metadataJson: probed?.rawSummary ?? null,
        probedAt: probed ? new Date() : null,
      });

      let probeJob: MediaProcessingJobDto | null = null;
      if (needsAsyncProbe) {
        probeJob = await this.mediaRepo.createProcessingJob({
          workspaceId: actor.workspaceId,
          mediaAssetId: created.dto.id,
          queueName: QUEUE_NAMES.VIDEO_MEDIA,
          dedupeKey: `probe:${actor.workspaceId}:${created.dto.id}`,
          jobType: 'MEDIA_PROBE',
          profileCode: 'ORIGINAL',
          maxAttempts: 3,
          inputParams: { reason: 'post_upload_probe' },
        });
        if (this.queueDispatcher) {
          const dispatched = await this.queueDispatcher
            .enqueueMediaProcessingJob({
              jobId: probeJob.id,
              workspaceId: actor.workspaceId,
              mediaAssetId: created.dto.id,
              jobType: 'MEDIA_PROBE',
              profileCode: 'ORIGINAL',
            })
            .catch(() => ({ queued: false, bullmqJobId: null }));
          if (dispatched.bullmqJobId) {
            probeJob =
              (await this.mediaRepo.updateProcessingJob(actor.workspaceId, probeJob.id, {
                bullmqJobId: dispatched.bullmqJobId,
              })) ?? probeJob;
          }
        }
      }

      await this.auditRepo.append({
        workspaceId: actor.workspaceId,
        actorUserId: actor.userId,
        actorEmail: actor.userEmail,
        action: 'media.asset_uploaded',
        resourceType: 'media_asset',
        resourceId: created.dto.id,
        ipAddress: actor.ipAddress,
        outcome: 'success',
        details: {
          mimeType: created.dto.mimeType,
          sizeBytes: created.dto.sizeBytes,
          probedImmediately: Boolean(probed),
          youtubeVideoId: resolvedYoutubeVideoId,
        },
      });

      return { asset: created.dto, probeJob };
    } catch (err) {
      await safeUnlink(ingested.tempFilePath);
      if (committedAbsPath) {
        await safeUnlink(committedAbsPath);
      }
      throw err;
    }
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
    return this.mediaRepo.listAssets(params);
  }

  async getAssetDetail(
    workspaceId: string,
    assetId: string,
  ): Promise<{
    asset: MediaAssetDto;
    derivatives: MediaAssetDto[];
    recentJobs: MediaProcessingJobDto[];
  }> {
    const asset = await this.mediaRepo.getAssetById(workspaceId, assetId);
    if (!asset) {
      throw new MediaServiceError('MEDIA_ASSET_NOT_FOUND', 'Media asset not found.', 404);
    }
    const [derivatives, jobs] = await Promise.all([
      this.mediaRepo.listDerivatives(workspaceId, assetId),
      this.mediaRepo.listProcessingJobs({ workspaceId, mediaAssetId: assetId, limit: 20 }),
    ]);
    return {
      asset,
      derivatives,
      recentJobs: jobs.items,
    };
  }

  async getAssetMetadata(
    workspaceId: string,
    assetId: string,
  ): Promise<{ assetId: string; status: MediaAssetStatusDto; metadata: MediaAssetMetadataDto }> {
    const asset = await this.mediaRepo.getAssetById(workspaceId, assetId);
    if (!asset) {
      throw new MediaServiceError('MEDIA_ASSET_NOT_FOUND', 'Media asset not found.', 404);
    }
    return {
      assetId: asset.id,
      status: asset.status,
      metadata: asset.metadata,
    };
  }

  async listDerivatives(workspaceId: string, assetId: string): Promise<MediaAssetDto[]> {
    const asset = await this.mediaRepo.getAssetById(workspaceId, assetId);
    if (!asset) {
      throw new MediaServiceError('MEDIA_ASSET_NOT_FOUND', 'Media asset not found.', 404);
    }
    return this.mediaRepo.listDerivatives(workspaceId, assetId);
  }

  async deleteAsset(actor: MediaActorContext, assetId: string): Promise<void> {
    const existing = await this.mediaRepo.getAssetWithStorageKey(actor.workspaceId, assetId);
    if (!existing) {
      throw new MediaServiceError('MEDIA_ASSET_NOT_FOUND', 'Media asset not found.', 404);
    }

    const activeJobs = await this.mediaRepo.countActiveJobsForAsset(actor.workspaceId, assetId);
    if (activeJobs > 0) {
      throw new MediaServiceError(
        'ASSET_HAS_ACTIVE_JOBS',
        'Cannot delete media asset while processing jobs are queued or running. Cancel active jobs first.',
        409,
      );
    }

    const absPath = resolveConfinedStoragePath(existing.storageKey, this.storageRoot);
    await this.mediaRepo.deleteAsset(actor.workspaceId, assetId);
    await safeUnlink(absPath);

    await this.auditRepo.append({
      workspaceId: actor.workspaceId,
      actorUserId: actor.userId,
      actorEmail: actor.userEmail,
      action: 'media.asset_deleted',
      resourceType: 'media_asset',
      resourceId: assetId,
      ipAddress: actor.ipAddress,
      outcome: 'success',
      details: {
        assetKind: existing.dto.assetKind,
        title: existing.dto.title,
      },
    });
  }

  async getAssetStreamInfo(
    workspaceId: string,
    assetId: string,
  ): Promise<{
    asset: MediaAssetDto;
    absPath: string;
    sizeBytes: number;
    mimeType: string;
    downloadFileName: string;
  }> {
    const rec = await this.mediaRepo.getAssetWithStorageKey(workspaceId, assetId);
    if (!rec) {
      throw new MediaServiceError('MEDIA_ASSET_NOT_FOUND', 'Media asset not found.', 404);
    }
    const absPath = resolveConfinedStoragePath(rec.storageKey, this.storageRoot);
    let stat;
    try {
      stat = await fsp.stat(absPath);
    } catch {
      throw new MediaServiceError(
        'MEDIA_FILE_MISSING',
        'Stored media file is missing on disk. Verify persistent media volume mount.',
        404,
      );
    }

    const ext = path.extname(rec.storageKey) || '.bin';
    const base = sanitizeDisplayFilename(rec.dto.originalFileName || rec.dto.title);
    const downloadFileName = base.toLowerCase().endsWith(ext.toLowerCase()) ? base : `${base}${ext}`;

    return {
      asset: rec.dto,
      absPath,
      sizeBytes: stat.size,
      mimeType: rec.dto.mimeType,
      downloadFileName,
    };
  }

  async enqueueProcessingJob(
    actor: MediaActorContext,
    input: {
      assetId: string;
      profileCode: MediaProcessingProfileCodeDto;
      startSec?: number;
      endSec?: number;
      thumbnailTimestampSec?: number;
      cropMode?: ShortsCropModeDto;
      cropOffsetX?: number;
      executeInlineIfNoQueue?: boolean;
    },
  ): Promise<{ job: MediaProcessingJobDto; queuedInBullMq: boolean }> {
    const profile = getMediaProfileByCode(input.profileCode);
    if (!profile) {
      throw new MediaServiceError('INVALID_PROFILE', 'Unsupported media processing profile.', 400);
    }

    const assetRec = await this.mediaRepo.getAssetWithStorageKey(actor.workspaceId, input.assetId);
    if (!assetRec) {
      throw new MediaServiceError('MEDIA_ASSET_NOT_FOUND', 'Media asset not found.', 404);
    }

    // Validate stream compatibility when asset metadata has already been probed
    if (assetRec.dto.metadata.probedAt) {
      const compat = validateProfileCompatibility(profile, {
        hasVideoStream: assetRec.dto.metadata.hasVideoStream,
        hasAudioStream: assetRec.dto.metadata.hasAudioStream,
      });
      if (!compat.compatible) {
        throw new MediaServiceError(
          'PROFILE_INCOMPATIBLE',
          compat.reason ?? 'Processing profile is incompatible with source media streams.',
          422,
        );
      }
    }

    // Validate optional clip bounds
    if (input.startSec !== undefined || input.endSec !== undefined) {
      const start = Number(input.startSec);
      const end = Number(input.endSec);
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) {
        throw new MediaServiceError(
          'INVALID_CLIP_RANGE',
          'Clip startSec and endSec must satisfy 0 <= startSec < endSec.',
          400,
        );
      }
      if (assetRec.dto.metadata.durationSec && end > assetRec.dto.metadata.durationSec + 0.5) {
        throw new MediaServiceError(
          'CLIP_EXCEEDS_DURATION',
          `Clip end time (${end}s) exceeds source duration (${assetRec.dto.metadata.durationSec}s).`,
          422,
        );
      }
    }

    const inputParams: Record<string, unknown> = {
      profileCode: profile.code,
      ...(input.startSec !== undefined ? { startSec: Number(input.startSec) } : {}),
      ...(input.endSec !== undefined ? { endSec: Number(input.endSec) } : {}),
      ...(input.thumbnailTimestampSec !== undefined
        ? { thumbnailTimestampSec: Number(input.thumbnailTimestampSec) }
        : {}),
      ...(input.cropMode ? { cropMode: input.cropMode } : {}),
      ...(input.cropOffsetX !== undefined ? { cropOffsetX: Number(input.cropOffsetX) } : {}),
    };

    const paramHash = crypto
      .createHash('sha256')
      .update(JSON.stringify(inputParams))
      .digest('hex')
      .slice(0, 16);
    const dedupeKey = `proc:${actor.workspaceId}:${input.assetId}:${profile.code}:${paramHash}`;

    const duplicate = await this.mediaRepo.findActiveJobByDedupeKey(actor.workspaceId, dedupeKey);
    if (duplicate) {
      throw new MediaServiceError(
        'PROCESSING_JOB_ALREADY_ACTIVE',
        `An active ${profile.code} processing job (${duplicate.id}) is already queued or running for this asset.`,
        409,
      );
    }

    const jobType = profile.code === 'ORIGINAL' ? 'MEDIA_PROBE' : 'MEDIA_TRANSCODE';
    let job = await this.mediaRepo.createProcessingJob({
      workspaceId: actor.workspaceId,
      mediaAssetId: input.assetId,
      queueName: QUEUE_NAMES.VIDEO_MEDIA,
      dedupeKey,
      jobType,
      profileCode: profile.code,
      maxAttempts: 3,
      inputParams,
    });

    let queuedInBullMq = false;
    if (this.queueDispatcher) {
      const dispatched = await this.queueDispatcher
        .enqueueMediaProcessingJob({
          jobId: job.id,
          workspaceId: actor.workspaceId,
          mediaAssetId: input.assetId,
          jobType,
          profileCode: profile.code,
        })
        .catch(() => ({ queued: false, bullmqJobId: null }));
      queuedInBullMq = dispatched.queued;
      if (dispatched.bullmqJobId) {
        job =
          (await this.mediaRepo.updateProcessingJob(actor.workspaceId, job.id, {
            bullmqJobId: dispatched.bullmqJobId,
          })) ?? job;
      }
    }

    await this.auditRepo.append({
      workspaceId: actor.workspaceId,
      actorUserId: actor.userId,
      actorEmail: actor.userEmail,
      action: 'media.processing_job_enqueued',
      resourceType: 'processing_job',
      resourceId: job.id,
      ipAddress: actor.ipAddress,
      outcome: 'success',
      details: {
        mediaAssetId: input.assetId,
        profileCode: profile.code,
        queuedInBullMq,
      },
    });

    // Optional local non-production inline execution when Redis/worker-media is not configured
    const cfg = getRuntimeConfig();
    if (!queuedInBullMq && (input.executeInlineIfNoQueue ?? (!cfg.isProduction && cfg.mediaWorkersEnabled))) {
      void this.executeProcessingJob(actor.workspaceId, job.id).catch(() => {});
    }

    return { job, queuedInBullMq };
  }

  /**
   * Executes a queued `ProcessingJob` safely using FFprobe/FFmpeg.
   * Preserves original source media untouched and creates a linked derivative MediaAsset.
   */
  async executeProcessingJob(
    workspaceId: string,
    jobId: string,
  ): Promise<{ job: MediaProcessingJobDto; outputAsset: MediaAssetDto | null }> {
    const job = await this.mediaRepo.getProcessingJobById(workspaceId, jobId);
    if (!job) {
      throw new MediaServiceError('PROCESSING_JOB_NOT_FOUND', 'Processing job not found.', 404);
    }
    if (job.status === 'CANCELLED') {
      return { job, outputAsset: null };
    }

    const sourceRec: InternalMediaAssetRecord | null = await this.mediaRepo.getAssetWithStorageKey(
      workspaceId,
      job.mediaAssetId,
    );
    if (!sourceRec) {
      const failed = await this.mediaRepo.updateProcessingJob(workspaceId, jobId, {
        status: 'FAILED',
        errorCode: 'SOURCE_ASSET_MISSING',
        errorMessageSafe: 'Source media asset no longer exists.',
        completedAt: new Date(),
      });
      return { job: failed ?? job, outputAsset: null };
    }

    const currentAttempt = job.attemptCount + 1;
    await this.mediaRepo.updateProcessingJob(workspaceId, jobId, {
      status: 'PROCESSING',
      attemptCount: currentAttempt,
      progressPct: 5,
      startedAt: job.startedAt ? new Date(job.startedAt) : new Date(),
      errorCode: null,
      errorMessageSafe: null,
    });

    const sourceAbsPath = resolveConfinedStoragePath(sourceRec.storageKey, this.storageRoot);
    let tempOutputPath: string | null = null;

    try {
      // Ensure source metadata is probed before processing
      let probedSource: ProbedMediaMetadata | null = null;
      if (!sourceRec.dto.metadata.probedAt || job.jobType === 'MEDIA_PROBE' || job.profileCode === 'ORIGINAL') {
        probedSource = await this.probeFile(sourceAbsPath);
        await this.mediaRepo.updateAsset(workspaceId, sourceRec.dto.id, {
          status: 'COMPLETED',
          durationSec: probedSource.durationSec,
          width: probedSource.width,
          height: probedSource.height,
          aspectRatio: probedSource.aspectRatio,
          frameRate: probedSource.frameRate,
          videoCodec: probedSource.videoCodec,
          audioCodec: probedSource.audioCodec,
          containerFormat: probedSource.containerFormat,
          hasAudioStream: probedSource.hasAudioStream,
          hasVideoStream: probedSource.hasVideoStream,
          compatibilityStatus: probedSource.compatibilityStatus,
          compatibilityNotes: probedSource.compatibilityNotes,
          metadataJson: probedSource.rawSummary,
          probedAt: new Date(),
        });
      }

      if (job.jobType === 'MEDIA_PROBE' || job.profileCode === 'ORIGINAL') {
        const doneJob = await this.mediaRepo.updateProcessingJob(workspaceId, jobId, {
          status: 'COMPLETED',
          progressPct: 100,
          outputAssetId: sourceRec.dto.id,
          completedAt: new Date(),
        });
        const refreshed = await this.mediaRepo.getAssetById(workspaceId, sourceRec.dto.id);
        return { job: doneJob ?? job, outputAsset: refreshed };
      }

      const profile = getMediaProfileByCode(job.profileCode ?? '');
      if (!profile) {
        throw new MediaServiceError('INVALID_PROFILE', 'Unsupported processing profile.', 400);
      }

      const hasVideo = probedSource?.hasVideoStream ?? sourceRec.dto.metadata.hasVideoStream;
      const hasAudio = probedSource?.hasAudioStream ?? sourceRec.dto.metadata.hasAudioStream;
      const sourceDuration = probedSource?.durationSec ?? sourceRec.dto.metadata.durationSec;

      const compat = validateProfileCompatibility(profile, {
        hasVideoStream: hasVideo,
        hasAudioStream: hasAudio,
      });
      if (!compat.compatible) {
        throw new MediaServiceError(
          'PROFILE_INCOMPATIBLE',
          compat.reason ?? 'Source asset streams are incompatible with selected profile.',
          422,
        );
      }

      tempOutputPath = await createTempFilePath(profile.outputExtension, this.storageRoot);
      const params = job.inputParams ?? {};
      let lastSavedPct = 5;

      await this.runFfmpeg({
        jobId,
        inputPath: sourceAbsPath,
        outputPath: tempOutputPath,
        profileCode: profile.code,
        sourceDurationSec: sourceDuration,
        hasAudioStream: hasAudio,
        startSec: typeof params.startSec === 'number' ? params.startSec : undefined,
        endSec: typeof params.endSec === 'number' ? params.endSec : undefined,
        thumbnailTimestampSec:
          typeof params.thumbnailTimestampSec === 'number' ? params.thumbnailTimestampSec : undefined,
        cropMode: typeof params.cropMode === 'string' ? (params.cropMode as ShortsCropModeDto) : undefined,
        cropOffsetX: typeof params.cropOffsetX === 'number' ? params.cropOffsetX : undefined,
        subtitleSrtPath: typeof params.subtitleSrtPath === 'string' ? params.subtitleSrtPath : null,
        onProgress: (pct) => {
          if (pct - lastSavedPct >= 10 || pct >= 99) {
            lastSavedPct = pct;
            void this.mediaRepo
              .updateProcessingJob(workspaceId, jobId, { progressPct: Math.min(95, pct) })
              .catch(() => {});
          }
        },
      });

      // Check if cancelled while finishing
      const latestCheck = await this.mediaRepo.getProcessingJobById(workspaceId, jobId);
      if (latestCheck?.status === 'CANCELLED') {
        await safeUnlink(tempOutputPath);
        return { job: latestCheck, outputAsset: null };
      }

      const bucket =
        profile.targetOutputKind === 'THUMBNAIL'
          ? 'thumbnails'
          : profile.targetOutputKind === 'AUDIO'
            ? 'audio'
            : 'derivatives';
      const outputStorageKey = buildWorkspaceStorageKey(workspaceId, bucket, profile.outputExtension);

      const committed = await commitTempFileToStorage(tempOutputPath, outputStorageKey, this.storageRoot);
      tempOutputPath = null;

      let outMeta: ProbedMediaMetadata | null = null;
      if (profile.targetOutputKind !== 'THUMBNAIL') {
        outMeta = await this.probeFile(committed.absPath).catch(() => null);
      }

      const derivativeTitle = `${sourceRec.dto.title} (${profile.code})`;
      const createdOutput = await this.mediaRepo.createAsset({
        workspaceId,
        youtubeVideoId: sourceRec.dto.youtubeVideoId,
        parentAssetId: sourceRec.dto.id,
        title: derivativeTitle.slice(0, 160),
        originalFileName: `${path.parse(sourceRec.dto.originalFileName || 'media').name}_${profile.code.toLowerCase()}${profile.outputExtension}`,
        assetKind: profile.targetOutputKind,
        profileCode: profile.code,
        status: 'COMPLETED',
        storageKey: outputStorageKey,
        mimeType: profile.outputMimeType,
        sha256Checksum: committed.sha256Checksum,
        sizeBytes: committed.sizeBytes,
        durationSec: outMeta?.durationSec ?? null,
        width: outMeta?.width ?? null,
        height: outMeta?.height ?? null,
        aspectRatio: outMeta?.aspectRatio ?? profile.targetAspectRatio,
        frameRate: outMeta?.frameRate ?? null,
        videoCodec: outMeta?.videoCodec ?? null,
        audioCodec: outMeta?.audioCodec ?? null,
        containerFormat: outMeta?.containerFormat ?? profile.outputExtension.replace('.', ''),
        hasAudioStream: outMeta?.hasAudioStream ?? profile.requiresAudioStream,
        hasVideoStream: outMeta?.hasVideoStream ?? profile.requiresVideoStream,
        compatibilityStatus: outMeta?.compatibilityStatus ?? 'COMPATIBLE',
        compatibilityNotes: `Generated derivative (${profile.label}). Original source preserved.`,
        metadataJson: outMeta?.rawSummary ?? { profileCode: profile.code },
        probedAt: new Date(),
      });

      const completedJob = await this.mediaRepo.updateProcessingJob(workspaceId, jobId, {
        status: 'COMPLETED',
        progressPct: 100,
        outputAssetId: createdOutput.dto.id,
        completedAt: new Date(),
      });

      return {
        job: completedJob ?? job,
        outputAsset: createdOutput.dto,
      };
    } catch (err) {
      if (tempOutputPath) {
        await safeUnlink(tempOutputPath);
      }

      const isCancelled = err instanceof FfmpegExecutionError && err.code === 'FFMPEG_CANCELLED';
      const errorCode =
        err instanceof FfmpegExecutionError || err instanceof MediaServiceError || err instanceof MediaStorageError
          ? err.code
          : 'MEDIA_PROCESSING_ERROR';
      const safeMsg =
        err instanceof FfmpegExecutionError || err instanceof MediaServiceError || err instanceof MediaStorageError
          ? err.message
          : 'Media processing job failed unexpectedly.';

      // Guard against an older cancelled attempt clobbering a newer retry
      const latestBeforeErrorUpdate = await this.mediaRepo.getProcessingJobById(workspaceId, jobId);
      if (latestBeforeErrorUpdate && latestBeforeErrorUpdate.attemptCount > currentAttempt) {
        return { job: latestBeforeErrorUpdate, outputAsset: null };
      }

      const updated = await this.mediaRepo.updateProcessingJob(workspaceId, jobId, {
        status: isCancelled ? 'CANCELLED' : 'FAILED',
        errorCode,
        errorMessageSafe: safeMsg.slice(0, 400),
        completedAt: isCancelled ? null : new Date(),
        cancelledAt: isCancelled ? new Date() : null,
      });

      return {
        job: updated ?? job,
        outputAsset: null,
      };
    }
  }

  async listJobs(params: {
    workspaceId: string;
    mediaAssetId?: string;
    status?: ProcessingJobStatusDto;
    limit?: number;
    offset?: number;
  }): Promise<{ items: MediaProcessingJobDto[]; total: number }> {
    return this.mediaRepo.listProcessingJobs(params);
  }

  async getJob(workspaceId: string, jobId: string): Promise<MediaProcessingJobDto> {
    const job = await this.mediaRepo.getProcessingJobById(workspaceId, jobId);
    if (!job) {
      throw new MediaServiceError('PROCESSING_JOB_NOT_FOUND', 'Processing job not found.', 404);
    }
    return job;
  }

  async retryJob(
    actor: MediaActorContext,
    jobId: string,
  ): Promise<{ job: MediaProcessingJobDto; queuedInBullMq: boolean }> {
    const existing = await this.mediaRepo.getProcessingJobById(actor.workspaceId, jobId);
    if (!existing) {
      throw new MediaServiceError('PROCESSING_JOB_NOT_FOUND', 'Processing job not found.', 404);
    }
    if (existing.status !== 'FAILED' && existing.status !== 'CANCELLED') {
      throw new MediaServiceError(
        'JOB_NOT_RETRYABLE',
        `Only FAILED or CANCELLED jobs can be retried (current status: ${existing.status}).`,
        409,
      );
    }

    let updated = await this.mediaRepo.updateProcessingJob(actor.workspaceId, jobId, {
      status: 'QUEUED',
      progressPct: 0,
      errorCode: null,
      errorMessageSafe: null,
      startedAt: null,
      completedAt: null,
      cancelledAt: null,
    });
    if (!updated) {
      throw new MediaServiceError('PROCESSING_JOB_NOT_FOUND', 'Processing job not found.', 404);
    }

    let queuedInBullMq = false;
    if (this.queueDispatcher) {
      const dispatched = await this.queueDispatcher
        .enqueueMediaProcessingJob({
          jobId: updated.id,
          workspaceId: actor.workspaceId,
          mediaAssetId: updated.mediaAssetId,
          jobType: updated.jobType === 'MEDIA_PROBE' ? 'MEDIA_PROBE' : 'MEDIA_TRANSCODE',
          profileCode: updated.profileCode,
        })
        .catch(() => ({ queued: false, bullmqJobId: null }));
      queuedInBullMq = dispatched.queued;
      if (dispatched.bullmqJobId) {
        updated =
          (await this.mediaRepo.updateProcessingJob(actor.workspaceId, updated.id, {
            bullmqJobId: dispatched.bullmqJobId,
          })) ?? updated;
      }
    }

    await this.auditRepo.append({
      workspaceId: actor.workspaceId,
      actorUserId: actor.userId,
      actorEmail: actor.userEmail,
      action: 'media.processing_job_retried',
      resourceType: 'processing_job',
      resourceId: updated.id,
      ipAddress: actor.ipAddress,
      outcome: 'success',
      details: { profileCode: updated.profileCode, queuedInBullMq },
    });

    const cfg = getRuntimeConfig();
    if (!queuedInBullMq && !cfg.isProduction && cfg.mediaWorkersEnabled) {
      void this.executeProcessingJob(actor.workspaceId, updated.id).catch(() => {});
    }

    return { job: updated, queuedInBullMq };
  }

  async cancelJob(actor: MediaActorContext, jobId: string): Promise<MediaProcessingJobDto> {
    const existing = await this.mediaRepo.getProcessingJobById(actor.workspaceId, jobId);
    if (!existing) {
      throw new MediaServiceError('PROCESSING_JOB_NOT_FOUND', 'Processing job not found.', 404);
    }
    if (existing.status !== 'QUEUED' && existing.status !== 'PROCESSING') {
      throw new MediaServiceError(
        'JOB_NOT_CANCELLABLE',
        `Cannot cancel job in ${existing.status} state.`,
        409,
      );
    }

    cancelActiveFfmpegProcess(jobId);

    const updated = await this.mediaRepo.updateProcessingJob(actor.workspaceId, jobId, {
      status: 'CANCELLED',
      errorCode: 'CANCELLED_BY_USER',
      errorMessageSafe: 'Job cancelled by operator.',
      cancelledAt: new Date(),
    });

    await this.auditRepo.append({
      workspaceId: actor.workspaceId,
      actorUserId: actor.userId,
      actorEmail: actor.userEmail,
      action: 'media.processing_job_cancelled',
      resourceType: 'processing_job',
      resourceId: jobId,
      ipAddress: actor.ipAddress,
      outcome: 'success',
      details: { previousStatus: existing.status },
    });

    return updated ?? existing;
  }

  /**
   * Analyzes an asset's saved transcript for pauses / dead air by delegating to the
   * vendored `yt-edit` script (`skills/yt-edit/deadair.py`). Pure analysis: never
   * touches the media file and never logs transcript contents.
   */
  async analyzeAssetDeadAir(
    actor: MediaActorContext,
    assetId: string,
    options: { floor?: number } = {},
  ): Promise<MediaDeadAirAnalysisDto> {
    const asset = await this.mediaRepo.getAssetById(actor.workspaceId, assetId);
    if (!asset) {
      throw new MediaServiceError('MEDIA_ASSET_NOT_FOUND', 'Media asset not found.', 404);
    }

    const transcript = await this.chaptersRepo.getLatestTranscriptForTarget(actor.workspaceId, {
      mediaAssetId: asset.id,
      youtubeVideoId: asset.youtubeVideoId,
    });
    if (!transcript || transcript.segments.length === 0) {
      throw new MediaServiceError(
        'TRANSCRIPT_REQUIRED',
        'No saved transcript was found for this media asset. Save an SRT, WebVTT, or timestamped transcript in Chapters Generator first.',
        400,
      );
    }

    const srt = serializeSegmentsToSrt(transcript.segments);
    const result = await this.deadAirAnalyzer(
      { transcript: srt, format: 'srt', floor: options.floor },
      {
        root: this.toolkitRoot,
        isAvailable: this.isToolkitAvailable,
        runner: this.toolkitRunner,
      },
    );

    const analyzedAt = new Date().toISOString();

    // Metadata only — never log transcript text.
    await this.auditRepo
      .append({
        workspaceId: actor.workspaceId,
        actorUserId: actor.userId,
        actorEmail: actor.userEmail,
        action: 'media.asset_deadair_analyzed',
        resourceType: 'media_asset',
        resourceId: asset.id,
        ipAddress: actor.ipAddress,
        outcome: 'success',
        details: {
          toolId: 'yt-edit',
          transcriptId: transcript.id,
          floor: result.floor,
          cutCount: result.cuts.length,
          removedSeconds: result.removedSeconds,
          percentShorter: result.percentShorter,
          totalSeconds: result.totalSeconds,
        },
      })
      .catch(() => {});

    return {
      assetId: asset.id,
      transcriptId: transcript.id,
      floor: result.floor,
      cuts: result.cuts,
      removedSeconds: result.removedSeconds,
      percentShorter: result.percentShorter,
      totalSeconds: result.totalSeconds,
      analyzedAt,
    };
  }
}

function formatSrtTimestamp(totalSec: number): string {
  const safe = Math.max(0, Number.isFinite(totalSec) ? totalSec : 0);
  const wholeMs = Math.round(safe * 1000);
  const h = Math.floor(wholeMs / 3_600_000);
  const m = Math.floor((wholeMs % 3_600_000) / 60_000);
  const s = Math.floor((wholeMs % 60_000) / 1000);
  const ms = wholeMs % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function serializeSegmentsToSrt(segments: VideoTranscriptDto['segments']): string {
  return segments
    .map((seg, idx) => {
      const start = Math.max(0, Number(seg.startSec) || 0);
      const nextStart =
        idx < segments.length - 1
          ? Math.max(start + 1, Number(segments[idx + 1].startSec) || 0)
          : start + 5;
      const end =
        typeof seg.endSec === 'number' && Number.isFinite(seg.endSec) && seg.endSec > start
          ? seg.endSec
          : nextStart;
      const text = String(seg.text ?? '').trim() || '...';
      return `${idx + 1}\n${formatSrtTimestamp(start)} --> ${formatSrtTimestamp(end)}\n${text}`;
    })
    .join('\n\n');
}

export const mediaService = new MediaService();
