import { Worker, type Job } from 'bullmq';
import { getRuntimeConfig } from '../config/env.ts';
import {
  attachSafeRedisErrorHandler,
  cacheGetJson,
  cacheSetJson,
  getBullMqConnectionOptions,
  getQueue,
  QUEUE_NAMES,
} from '../redis/client.ts';
import type { MediaProcessingProfileCodeDto } from '../types.ts';
import { checkFfmpegRuntime } from './ffmpeg.ts';
import { mediaService, type MediaService } from './media.service.ts';
import { shortsService, type ShortsService } from '../shorts/shorts.service.ts';

export const MEDIA_WORKER_HEARTBEAT_KEY = 'worker:video-media:heartbeat';

export interface MediaWorkerHeartbeat {
  alive: boolean;
  pid: number;
  concurrency: number;
  ffmpegAvailable: boolean;
  ffprobeAvailable: boolean;
  ffmpegVersion: string | null;
  updatedAt: string;
}

/**
 * Credential-free BullMQ job payloads processed by the dedicated `video-media` worker.
 */
export type VideoMediaJobPayload =
  | {
      kind: 'media_process';
      jobId: string;
      workspaceId: string;
      mediaAssetId: string;
      jobType: 'MEDIA_PROBE' | 'MEDIA_TRANSCODE';
      profileCode?: MediaProcessingProfileCodeDto | null;
    }
  | {
      kind: 'shorts_render';
      renderJobId: string;
      processingJobId: string;
      candidateId: string;
      workspaceId: string;
    };

let activeMediaWorker: Worker<VideoMediaJobPayload> | null = null;
let heartbeatTimer: NodeJS.Timeout | null = null;

export async function enqueueVideoMediaJob(
  payload: VideoMediaJobPayload,
): Promise<{ queued: boolean; bullmqJobId: string | null }> {
  const queue = getQueue(QUEUE_NAMES.VIDEO_MEDIA);
  if (!queue) {
    return { queued: false, bullmqJobId: null };
  }
  const job = await queue.add(payload.kind, payload, {
    attempts: 2,
    backoff: { type: 'exponential', delay: 3000 },
    removeOnComplete: { count: 200 },
    removeOnFail: { count: 500 },
  });
  return { queued: true, bullmqJobId: job.id ? String(job.id) : null };
}

export async function processVideoMediaJobPayload(
  payload: VideoMediaJobPayload,
  deps?: { mediaSvc?: MediaService; shortsSvc?: ShortsService },
): Promise<{ ok: boolean; outputAssetId: string | null }> {
  if (payload.kind === 'shorts_render') {
    const shortsSvc = deps?.shortsSvc ?? shortsService;
    const res = await shortsSvc.executeShortsRenderJob(
      payload.workspaceId,
      payload.candidateId,
      payload.renderJobId,
    );
    return {
      ok: res.renderJob.status === 'COMPLETED',
      outputAssetId: res.outputAsset?.id ?? null,
    };
  }

  const mediaSvc = deps?.mediaSvc ?? mediaService;
  const res = await mediaSvc.executeProcessingJob(payload.workspaceId, payload.jobId);
  return {
    ok: res.job.status === 'COMPLETED',
    outputAssetId: res.outputAsset?.id ?? null,
  };
}

export async function publishMediaWorkerHeartbeat(concurrency: number): Promise<MediaWorkerHeartbeat> {
  const runtime = await checkFfmpegRuntime();
  const payload: MediaWorkerHeartbeat = {
    alive: true,
    pid: process.pid,
    concurrency,
    ffmpegAvailable: runtime.ffmpegAvailable,
    ffprobeAvailable: runtime.ffprobeAvailable,
    ffmpegVersion: runtime.ffmpegVersion,
    updatedAt: new Date().toISOString(),
  };
  await cacheSetJson(MEDIA_WORKER_HEARTBEAT_KEY, payload, 45).catch(() => {});
  return payload;
}

export async function readMediaWorkerHeartbeat(): Promise<MediaWorkerHeartbeat | null> {
  return cacheGetJson<MediaWorkerHeartbeat>(MEDIA_WORKER_HEARTBEAT_KEY);
}

export function startVideoMediaWorker(deps?: {
  mediaSvc?: MediaService;
  shortsSvc?: ShortsService;
}): Worker<VideoMediaJobPayload> | null {
  if (activeMediaWorker) return activeMediaWorker;

  const connection = getBullMqConnectionOptions();
  if (!connection) return null;

  const cfg = getRuntimeConfig();
  const concurrency = Math.max(1, Math.min(8, cfg.ffmpegConcurrency));

  const worker = new Worker<VideoMediaJobPayload>(
    QUEUE_NAMES.VIDEO_MEDIA,
    async (job: Job<VideoMediaJobPayload>) => {
      return processVideoMediaJobPayload(job.data, deps);
    },
    {
      connection,
      concurrency,
      lockDuration: Math.max(60_000, cfg.ffmpegJobTimeoutMs),
    },
  );

  attachSafeRedisErrorHandler(worker, { suppressInTest: true });
  activeMediaWorker = worker;

  // Publish initial heartbeat and keep refreshing every 15s while worker is running
  void publishMediaWorkerHeartbeat(concurrency);
  heartbeatTimer = setInterval(() => {
    void publishMediaWorkerHeartbeat(concurrency);
  }, 15_000);
  heartbeatTimer.unref();

  return worker;
}

export async function stopVideoMediaWorker(): Promise<void> {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  if (!activeMediaWorker) return;
  const w = activeMediaWorker;
  activeMediaWorker = null;
  await w.close().catch(() => {});
}
