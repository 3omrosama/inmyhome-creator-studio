import {
  YouTubeChannelConnectionStatus,
  YouTubeSyncJobStatus,
  YouTubeSyncMode,
  YouTubeSyncType,
} from '@prisma/client';
import { UnrecoverableError, Worker, type Job } from 'bullmq';
import { getRuntimeConfig } from '../config/env.ts';
import {
  attachSafeRedisErrorHandler,
  getBullMqConnectionOptions,
  getQueue,
  QUEUE_NAMES,
} from '../redis/client.ts';
import { auditRepository, type AuditRepository } from '../repositories/audit.repository.ts';
import {
  youtubeRepository,
  type YouTubeRepository,
  type YouTubeSyncJobDto,
} from '../repositories/youtube.repository.ts';
import { YOUTUBE_SYNC_PRIORITIES } from './config.ts';
import {
  toSafeYouTubeErrorInfo,
  YouTubeOAuthError,
  YouTubeQuotaExhaustedError,
  YouTubeTokenRevokedError,
} from './errors.ts';
import { youtubeQuotaService, type YouTubeQuotaService } from './quota.service.ts';
import { youtubeSyncService, type YouTubeSyncService } from './sync.service.ts';

/**
 * Strictly credential-free BullMQ job payload.
 * Never store OAuth access tokens, refresh tokens, client secrets, or user cookies in Redis/BullMQ.
 */
export interface YouTubeSyncJobPayload {
  syncJobId: string;
  workspaceId: string;
  channelId: string;
  accountId: string;
  syncType: YouTubeSyncType;
  mode: YouTubeSyncMode;
  options?: {
    startDate?: string;
    endDate?: string;
    videoId?: string;
    maxPages?: number;
    maxVideos?: number;
  };
}

export interface QueueDispatcher {
  add(
    name: string,
    data: YouTubeSyncJobPayload,
    opts?: { jobId?: string; priority?: number; attempts?: number },
  ): Promise<{ id?: string | number }>;
}

export interface YouTubeSyncOrchestratorDeps {
  youtubeRepo?: YouTubeRepository;
  syncService?: YouTubeSyncService;
  quotaService?: YouTubeQuotaService;
  auditRepo?: AuditRepository;
  queueProvider?: () => QueueDispatcher | null;
  runInlineWhenQueueUnavailable?: boolean;
}

const SYNC_TYPE_PRIORITY_MAP: Record<YouTubeSyncType, number> = {
  [YouTubeSyncType.TOKEN_REFRESH]: YOUTUBE_SYNC_PRIORITIES.TOKEN_REFRESH,
  [YouTubeSyncType.CHANNEL_SYNC]: YOUTUBE_SYNC_PRIORITIES.CHANNEL_SYNC,
  [YouTubeSyncType.VIDEO_SYNC]: YOUTUBE_SYNC_PRIORITIES.VIDEO_SYNC,
  [YouTubeSyncType.ANALYTICS_SYNC]: YOUTUBE_SYNC_PRIORITIES.ANALYTICS_SYNC,
  [YouTubeSyncType.COMMENTS_SYNC]: YOUTUBE_SYNC_PRIORITIES.COMMENTS_SYNC,
  [YouTubeSyncType.RETENTION_SYNC]: YOUTUBE_SYNC_PRIORITIES.RETENTION_SYNC,
  [YouTubeSyncType.COMPETITOR_SYNC]: YOUTUBE_SYNC_PRIORITIES.COMPETITOR_SYNC,
};

export function buildSyncDedupeKey(
  workspaceId: string,
  channelId: string,
  syncType: YouTubeSyncType,
): string {
  return `${workspaceId}:${channelId}:${syncType}`;
}

export class YouTubeSyncOrchestrator {
  private readonly youtubeRepo: YouTubeRepository;
  private readonly syncService: YouTubeSyncService;
  private readonly quotaService: YouTubeQuotaService;
  private readonly auditRepo: AuditRepository;
  private readonly queueProvider: () => QueueDispatcher | null;
  private readonly runInlineWhenQueueUnavailable: boolean;

  constructor(deps: YouTubeSyncOrchestratorDeps = {}) {
    this.youtubeRepo = deps.youtubeRepo ?? youtubeRepository;
    this.syncService = deps.syncService ?? youtubeSyncService;
    this.quotaService = deps.quotaService ?? youtubeQuotaService;
    this.auditRepo = deps.auditRepo ?? auditRepository;
    this.queueProvider =
      deps.queueProvider ??
      (() => getQueue(QUEUE_NAMES.YOUTUBE_SYNC) as unknown as QueueDispatcher | null);
    this.runInlineWhenQueueUnavailable = deps.runInlineWhenQueueUnavailable ?? false;
  }

  /**
   * Enqueues a workspace-scoped YouTube sync job with deterministic deduplication.
   * If an identical (workspaceId, channelId, syncType) job is already QUEUED or PROCESSING,
   * returns the existing job without creating duplicates.
   */
  async enqueueSyncJob(params: {
    workspaceId: string;
    channelId: string;
    syncType: YouTubeSyncType;
    mode?: YouTubeSyncMode;
    options?: YouTubeSyncJobPayload['options'];
    actorUserId?: string | null;
    actorEmail?: string;
    ipAddress?: string;
  }): Promise<{ job: YouTubeSyncJobDto; deduplicated: boolean; dispatchedToQueue: boolean }> {
    const channel = await this.youtubeRepo.getChannelById(params.workspaceId, params.channelId);
    if (!channel) {
      throw new YouTubeOAuthError(
        'CHANNEL_NOT_FOUND',
        'YouTube channel was not found in this workspace.',
        'not_found',
        404,
      );
    }

    if (channel.connectionStatus !== YouTubeChannelConnectionStatus.CONNECTED) {
      throw new YouTubeOAuthError(
        'CHANNEL_NOT_CONNECTED',
        `Channel is currently ${channel.connectionStatus}. Reconnect before running sync.`,
        'token_revoked',
        409,
      );
    }

    const mode = params.mode ?? YouTubeSyncMode.INCREMENTAL;
    const dedupeKey = buildSyncDedupeKey(params.workspaceId, params.channelId, params.syncType);

    // 1. Deduplication check for active jobs
    const existing = await this.youtubeRepo.findActiveSyncJobByDedupeKey(
      params.workspaceId,
      dedupeKey,
    );
    if (existing) {
      return {
        job: existing,
        deduplicated: true,
        dispatchedToQueue: Boolean(existing.bullmqJobId),
      };
    }

    // 2. Pre-check Data API daily quota hard stop for Data API sync types
    if (params.syncType !== YouTubeSyncType.ANALYTICS_SYNC) {
      const quotaReport = await this.quotaService.getDailyReport(params.workspaceId);
      if (quotaReport.hardStopReached) {
        throw new YouTubeQuotaExhaustedError({
          remainingUnits: quotaReport.remainingBeforeHardStop,
          requiredUnits: 1,
          resetAtIso: quotaReport.nextResetAtIso,
        });
      }
    }

    const priority = SYNC_TYPE_PRIORITY_MAP[params.syncType] ?? 5;
    const jobRecord = await this.youtubeRepo.createSyncJob({
      workspaceId: params.workspaceId,
      channelId: channel.id,
      accountId: channel.accountId,
      queueName: QUEUE_NAMES.YOUTUBE_SYNC,
      dedupeKey,
      syncType: params.syncType,
      mode,
      priority,
      maxAttempts: 5,
    });

    const payload: YouTubeSyncJobPayload = {
      syncJobId: jobRecord.id,
      workspaceId: params.workspaceId,
      channelId: channel.id,
      accountId: channel.accountId,
      syncType: params.syncType,
      mode,
      options: params.options,
    };

    let dispatchedToQueue = false;
    const queue = this.queueProvider();
    if (queue) {
      try {
        const bullJob = await queue.add(params.syncType, payload, {
          jobId: jobRecord.id,
          priority,
          attempts: 5,
        });
        const bullId = bullJob.id ? String(bullJob.id) : jobRecord.id;
        await this.youtubeRepo.updateSyncJob(jobRecord.id, { bullmqJobId: bullId });
        jobRecord.bullmqJobId = bullId;
        dispatchedToQueue = true;
      } catch {
        // Queue push failed; record stays persisted so operator can retry when Redis recovers
        await this.youtubeRepo.updateSyncJob(jobRecord.id, {
          status: YouTubeSyncJobStatus.FAILED,
          errorCategory: 'network_error',
          errorCode: 'QUEUE_DISPATCH_FAILED',
          errorMessageSafe: 'Failed to enqueue background sync job to Redis/BullMQ.',
          completedAt: new Date(),
        });
        jobRecord.status = YouTubeSyncJobStatus.FAILED;
      }
    } else if (this.runInlineWhenQueueUnavailable) {
      void this.processSyncJobPayload(payload, 1, false).catch(() => {});
    }

    if (params.actorEmail) {
      await this.auditRepo.append({
        workspaceId: params.workspaceId,
        actorUserId: params.actorUserId ?? null,
        actorEmail: params.actorEmail,
        action: 'youtube.sync_triggered',
        resourceType: 'youtube_sync_job',
        resourceId: jobRecord.id,
        ipAddress: params.ipAddress ?? 'internal',
        outcome: 'success',
        details: {
          channelId: channel.id,
          syncType: params.syncType,
          mode,
          dispatchedToQueue,
        },
      });
    }

    return {
      job: jobRecord,
      deduplicated: false,
      dispatchedToQueue,
    };
  }

  /**
   * Retries a FAILED or DEFERRED_QUOTA job safely within workspace boundaries.
   */
  async retrySyncJob(params: {
    workspaceId: string;
    jobId: string;
    actorUserId: string;
    actorEmail: string;
    ipAddress: string;
  }): Promise<{ job: YouTubeSyncJobDto; deduplicated: boolean; dispatchedToQueue: boolean }> {
    const previous = await this.youtubeRepo.getSyncJobById(params.workspaceId, params.jobId);
    if (!previous || !previous.channelId) {
      throw new YouTubeOAuthError(
        'SYNC_JOB_NOT_FOUND',
        'Sync job was not found in this workspace.',
        'not_found',
        404,
      );
    }

    if (
      previous.status !== YouTubeSyncJobStatus.FAILED &&
      previous.status !== YouTubeSyncJobStatus.DEFERRED_QUOTA
    ) {
      throw new YouTubeOAuthError(
        'SYNC_JOB_NOT_RETRYABLE',
        `Sync job in status ${previous.status} cannot be retried.`,
        'bad_request',
        409,
      );
    }

    return this.enqueueSyncJob({
      workspaceId: params.workspaceId,
      channelId: previous.channelId,
      syncType: previous.syncType,
      mode: previous.mode,
      actorUserId: params.actorUserId,
      actorEmail: params.actorEmail,
      ipAddress: params.ipAddress,
    });
  }

  /**
   * Executes a single YouTubeSyncJob payload (called by BullMQ Worker or directly in unit tests).
   */
  async processSyncJobPayload(
    payload: YouTubeSyncJobPayload,
    attemptNumber = 1,
    isBullMqContext = true,
  ): Promise<{ itemsProcessed: number; quotaUnitsUsed: number }> {
    await this.youtubeRepo.updateSyncJob(payload.syncJobId, {
      status: YouTubeSyncJobStatus.PROCESSING,
      attemptCount: attemptNumber,
      startedAt: new Date(),
      errorCategory: null,
      errorCode: null,
      errorMessageSafe: null,
    });

    try {
      let result: { itemsProcessed: number; quotaUnitsUsed: number; checkpoint?: Record<string, unknown> };

      switch (payload.syncType) {
        case YouTubeSyncType.CHANNEL_SYNC:
          result = await this.syncService.syncChannel({
            workspaceId: payload.workspaceId,
            channelId: payload.channelId,
            syncJobId: payload.syncJobId,
          });
          break;
        case YouTubeSyncType.VIDEO_SYNC:
          result = await this.syncService.syncVideos({
            workspaceId: payload.workspaceId,
            channelId: payload.channelId,
            mode: payload.mode,
            maxPages: payload.options?.maxPages,
            syncJobId: payload.syncJobId,
          });
          break;
        case YouTubeSyncType.ANALYTICS_SYNC:
          result = await this.syncService.syncAnalytics({
            workspaceId: payload.workspaceId,
            channelId: payload.channelId,
            startDate: payload.options?.startDate,
            endDate: payload.options?.endDate,
            syncJobId: payload.syncJobId,
          });
          break;
        case YouTubeSyncType.COMMENTS_SYNC:
          result = await this.syncService.syncComments({
            workspaceId: payload.workspaceId,
            channelId: payload.channelId,
            videoId: payload.options?.videoId,
            maxVideos: payload.options?.maxVideos,
            syncJobId: payload.syncJobId,
          });
          break;
        default:
          throw new YouTubeOAuthError(
            'UNSUPPORTED_SYNC_TYPE',
            `Unsupported YouTube sync type: ${String(payload.syncType)}`,
            'bad_request',
            400,
          );
      }

      await this.youtubeRepo.updateSyncJob(payload.syncJobId, {
        status: YouTubeSyncJobStatus.COMPLETED,
        itemsProcessed: result.itemsProcessed,
        quotaUnitsUsed: result.quotaUnitsUsed,
        completedAt: new Date(),
      });

      return {
        itemsProcessed: result.itemsProcessed,
        quotaUnitsUsed: result.quotaUnitsUsed,
      };
    } catch (error) {
      const safe = toSafeYouTubeErrorInfo(error);

      if (error instanceof YouTubeQuotaExhaustedError) {
        await this.youtubeRepo.updateSyncJob(payload.syncJobId, {
          status: YouTubeSyncJobStatus.DEFERRED_QUOTA,
          errorCategory: safe.category,
          errorCode: safe.code,
          errorMessageSafe: `${safe.safeMessage} Next reset: ${error.resetAtIso}`,
          completedAt: new Date(),
        });
        if (isBullMqContext) {
          throw new UnrecoverableError(safe.code);
        }
        throw error;
      }

      if (error instanceof YouTubeTokenRevokedError || !safe.retryable) {
        await this.youtubeRepo.updateSyncJob(payload.syncJobId, {
          status: YouTubeSyncJobStatus.FAILED,
          errorCategory: safe.category,
          errorCode: safe.code,
          errorMessageSafe: safe.safeMessage,
          completedAt: new Date(),
        });
        await this.youtubeRepo.updateChannelSyncCheckpoints(payload.workspaceId, payload.channelId, {
          lastSyncErrorCode: safe.code,
        });
        if (isBullMqContext) {
          throw new UnrecoverableError(safe.code);
        }
        throw error;
      }

      // Retryable error: mark FAILED only if max attempts reached, else let BullMQ retry with backoff
      const isFinalAttempt = attemptNumber >= 5;
      await this.youtubeRepo.updateSyncJob(payload.syncJobId, {
        status: isFinalAttempt ? YouTubeSyncJobStatus.FAILED : YouTubeSyncJobStatus.QUEUED,
        errorCategory: safe.category,
        errorCode: safe.code,
        errorMessageSafe: safe.safeMessage,
        ...(isFinalAttempt ? { completedAt: new Date() } : {}),
      });
      throw error;
    }
  }
}

export const youtubeSyncOrchestrator = new YouTubeSyncOrchestrator();

let activeWorker: Worker<YouTubeSyncJobPayload> | null = null;

/**
 * Starts the BullMQ Worker for `youtube-sync` when Redis is configured and workers are enabled.
 * Uses safe, credential-free Redis error handlers and configurable concurrency.
 */
export function startYouTubeSyncWorker(
  orchestrator: YouTubeSyncOrchestrator = youtubeSyncOrchestrator,
): Worker<YouTubeSyncJobPayload> | null {
  if (activeWorker) {
    return activeWorker;
  }

  const cfg = getRuntimeConfig();
  if (!cfg.youtubeWorkersEnabled) {
    return null;
  }

  const connection = getBullMqConnectionOptions();
  if (!connection) {
    return null;
  }

  const worker = new Worker<YouTubeSyncJobPayload>(
    QUEUE_NAMES.YOUTUBE_SYNC,
    async (job: Job<YouTubeSyncJobPayload>) => {
      const attempt = (job.attemptsMade ?? 0) + 1;
      return orchestrator.processSyncJobPayload(job.data, attempt, true);
    },
    {
      connection,
      concurrency: cfg.youtubeWorkerConcurrency,
    },
  );

  attachSafeRedisErrorHandler(worker, { suppressInTest: true });
  activeWorker = worker;
  return worker;
}

export async function stopYouTubeSyncWorker(): Promise<void> {
  if (!activeWorker) return;
  const worker = activeWorker;
  activeWorker = null;
  await worker.close().catch(() => {});
}
