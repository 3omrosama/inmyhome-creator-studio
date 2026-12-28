import { Worker, type Job } from 'bullmq';
import {
  attachSafeRedisErrorHandler,
  getBullMqConnectionOptions,
  getQueue,
  QUEUE_NAMES,
} from '../redis/client.ts';
import {
  contentDraftRepository,
  type ContentDraftRepository,
} from '../repositories/content-draft.repository.ts';
import { aiContentEngineService, type AiContentEngineService } from './content-engine.service.ts';
import { classifyProviderError, sanitizeAiErrorMessage } from './errors.ts';
import type { ScriptGenerateInput, SeoGenerateInput } from './validation.ts';

/**
 * Strictly credential-free BullMQ job payload for long-running AI generation jobs.
 * Never store provider API keys, session tokens, or raw secrets in Redis/BullMQ.
 */
export interface AiBatchJobPayload {
  runId?: string;
  workspaceId: string;
  userId: string;
  userEmail: string;
  jobKind: 'script_generate' | 'seo_generate';
  input: ScriptGenerateInput | SeoGenerateInput;
}

let activeAiWorker: Worker<AiBatchJobPayload> | null = null;

export async function enqueueAiBatchJob(
  payload: AiBatchJobPayload,
): Promise<{ queued: boolean; jobId: string | null }> {
  const queue = getQueue(QUEUE_NAMES.AI_BATCH);
  if (!queue) {
    return { queued: false, jobId: null };
  }
  const job = await queue.add(payload.jobKind, payload, {
    attempts: 2,
    backoff: { type: 'exponential', delay: 2000 },
  });
  return { queued: true, jobId: job.id ? String(job.id) : null };
}

export async function processAiBatchJobPayload(
  payload: AiBatchJobPayload,
  deps?: {
    service?: AiContentEngineService;
    draftRepo?: ContentDraftRepository;
  },
): Promise<{ runId: string }> {
  const service = deps?.service ?? aiContentEngineService;
  const draftRepo = deps?.draftRepo ?? contentDraftRepository;
  const actor = {
    workspaceId: payload.workspaceId,
    userId: payload.userId,
    userEmail: payload.userEmail,
    ipAddress: 'worker:ai-batch',
  };

  try {
    if (payload.jobKind === 'script_generate') {
      const res = await service.generateScript(actor, payload.input as ScriptGenerateInput);
      return { runId: res.run.id };
    }
    const res = await service.generateSeo(actor, payload.input as SeoGenerateInput);
    return { runId: res.run.id };
  } catch (error) {
    if (payload.runId) {
      const classified = classifyProviderError(error, 'AI Provider');
      await draftRepo
        .failRun(payload.workspaceId, payload.runId, {
          durationMs: 0,
          errorCategory: classified.category,
          errorMessageSafe: sanitizeAiErrorMessage(classified.message),
        })
        .catch(() => {});
    }
    throw error;
  }
}

export function startAiBatchWorker(
  service: AiContentEngineService = aiContentEngineService,
  draftRepo: ContentDraftRepository = contentDraftRepository,
): Worker<AiBatchJobPayload> | null {
  if (activeAiWorker) return activeAiWorker;

  const connection = getBullMqConnectionOptions();
  if (!connection) return null;

  const worker = new Worker<AiBatchJobPayload>(
    QUEUE_NAMES.AI_BATCH,
    async (job: Job<AiBatchJobPayload>) => {
      return processAiBatchJobPayload(job.data, { service, draftRepo });
    },
    {
      connection,
      concurrency: 2,
    },
  );

  attachSafeRedisErrorHandler(worker, { suppressInTest: true });
  activeAiWorker = worker;
  return worker;
}

export async function stopAiBatchWorker(): Promise<void> {
  if (!activeAiWorker) return;
  const w = activeAiWorker;
  activeAiWorker = null;
  await w.close().catch(() => {});
}
