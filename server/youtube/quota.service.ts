import { getRuntimeConfig } from '../config/env.ts';
import { workspaceRepository, type WorkspaceRepository } from '../repositories/workspace.repository.ts';
import {
  youtubeRepository,
  type QuotaLedgerEntryDto,
  type YouTubeRepository,
} from '../repositories/youtube.repository.ts';
import {
  getNextPacificQuotaResetIso,
  getPacificQuotaDateString,
  YOUTUBE_OPERATION_COSTS,
  type YouTubeQuotaOperation,
} from './config.ts';
import {
  YouTubeBaseError,
  YouTubeQuotaExhaustedError,
  YouTubeRateLimitError,
} from './errors.ts';

export interface YouTubeQuotaReportDto {
  quotaDatePacific: string;
  nextResetAtIso: string;
  dailyLimit: number;
  hardStopPct: number;
  effectiveCap: number;
  usedUnits: number;
  remainingUnits: number;
  remainingBeforeHardStop: number;
  hardStopReached: boolean;
  byOperation: Array<{
    operationName: string;
    calls: number;
    units: number;
  }>;
  recentFailures: QuotaLedgerEntryDto[];
}

export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
  randomFn?: () => number;
}

export interface QuotaServiceDeps {
  youtubeRepo?: YouTubeRepository;
  workspaceRepo?: WorkspaceRepository;
  nowFn?: () => Date;
  dailyLimitOverride?: number;
}

export function computeBackoffDelayMs(
  attempt: number,
  baseDelayMs = 1000,
  maxDelayMs = 30_000,
  randomFn: () => number = Math.random,
): number {
  const exp = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, Math.max(0, attempt - 1)));
  // Full jitter in range [50% .. 100%] of exponential window
  const jitterFactor = 0.5 + Math.min(1, Math.max(0, randomFn())) * 0.5;
  return Math.max(100, Math.round(exp * jitterFactor));
}

export async function executeWithRetry<T>(
  fn: (attempt: number) => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const maxAttempts = Math.min(Math.max(options.maxAttempts ?? 4, 1), 6);
  const baseDelayMs = options.baseDelayMs ?? 1000;
  const maxDelayMs = options.maxDelayMs ?? 30_000;
  const sleepFn =
    options.sleepFn ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const randomFn = options.randomFn ?? Math.random;

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn(attempt);
    } catch (error) {
      lastError = error;
      const isRetryable =
        error instanceof YouTubeBaseError
          ? error.retryable
          : true;

      if (!isRetryable || attempt >= maxAttempts) {
        throw error;
      }

      let delayMs = computeBackoffDelayMs(attempt, baseDelayMs, maxDelayMs, randomFn);
      if (error instanceof YouTubeRateLimitError && error.retryAfterSeconds) {
        delayMs = Math.min(maxDelayMs, Math.max(delayMs, error.retryAfterSeconds * 1000));
      }
      await sleepFn(delayMs);
    }
  }

  throw lastError;
}

export class YouTubeQuotaService {
  private readonly youtubeRepo: YouTubeRepository;
  private readonly workspaceRepo: WorkspaceRepository;
  private readonly nowFn: () => Date;
  private readonly dailyLimitOverride?: number;

  constructor(deps: QuotaServiceDeps = {}) {
    this.youtubeRepo = deps.youtubeRepo ?? youtubeRepository;
    this.workspaceRepo = deps.workspaceRepo ?? workspaceRepository;
    this.nowFn = deps.nowFn ?? (() => new Date());
    this.dailyLimitOverride = deps.dailyLimitOverride;
  }

  private getDailyLimit(): number {
    return this.dailyLimitOverride ?? getRuntimeConfig().youtubeDailyQuotaLimit;
  }

  async getDailyReport(workspaceId: string): Promise<YouTubeQuotaReportDto> {
    const now = this.nowFn();
    const quotaDatePacific = getPacificQuotaDateString(now);
    const nextResetAtIso = getNextPacificQuotaResetIso(now);
    const dailyLimit = this.getDailyLimit();
    const settings = await this.workspaceRepo.getPrimarySettings();
    const hardStopPct = settings.youtubeQuotaHardStopPct;
    const effectiveCap = Math.floor((dailyLimit * hardStopPct) / 100);

    const usage = await this.youtubeRepo.getDailyQuotaUsage(workspaceId, quotaDatePacific);
    const remainingUnits = Math.max(0, dailyLimit - usage.totalUnits);
    const remainingBeforeHardStop = Math.max(0, effectiveCap - usage.totalUnits);

    return {
      quotaDatePacific,
      nextResetAtIso,
      dailyLimit,
      hardStopPct,
      effectiveCap,
      usedUnits: usage.totalUnits,
      remainingUnits,
      remainingBeforeHardStop,
      hardStopReached: usage.totalUnits >= effectiveCap,
      byOperation: usage.byOperation,
      recentFailures: usage.recentFailures,
    };
  }

  /**
   * Pre-execution quota check against Workspace.youtubeQuotaHardStopPct and Pacific Time daily cap.
   * Throws YouTubeQuotaExhaustedError before making any external HTTP call if budget is insufficient.
   */
  async assertCanConsume(
    workspaceId: string,
    operation: YouTubeQuotaOperation,
    channelId?: string | null,
    multiplier = 1,
  ): Promise<{ quotaDatePacific: string; units: number }> {
    const spec = YOUTUBE_OPERATION_COSTS[operation];
    const now = this.nowFn();
    const quotaDatePacific = getPacificQuotaDateString(now);
    const units = spec.units * Math.max(1, multiplier);

    if (!spec.countsAgainstDataApiPool || units === 0) {
      return { quotaDatePacific, units: 0 };
    }

    const report = await this.getDailyReport(workspaceId);
    if (report.usedUnits + units > report.effectiveCap) {
      await this.youtubeRepo.recordQuotaUsage({
        workspaceId,
        channelId: channelId ?? null,
        quotaDate: quotaDatePacific,
        bucket: spec.bucket,
        endpoint: spec.endpoint,
        operationName: spec.operation,
        unitsConsumed: 0,
        status: 'QUOTA_BLOCKED',
        httpStatus: 429,
        errorReason: `hard_stop_cap_${report.hardStopPct}pct`,
      });

      throw new YouTubeQuotaExhaustedError({
        remainingUnits: report.remainingBeforeHardStop,
        requiredUnits: units,
        resetAtIso: report.nextResetAtIso,
      });
    }

    return { quotaDatePacific, units };
  }

  /**
   * Records actual API call quota usage in the persistent daily ledger.
   * Note: per Google's documentation, failed Data API requests still consume at least 1 unit.
   */
  async recordCall(params: {
    workspaceId: string;
    channelId?: string | null;
    operation: YouTubeQuotaOperation;
    status: 'SUCCEEDED' | 'QUOTA_EXCEEDED' | 'RATE_LIMITED' | 'FAILED';
    httpStatus?: number | null;
    errorReason?: string | null;
  }): Promise<number> {
    const spec = YOUTUBE_OPERATION_COSTS[params.operation];
    const quotaDatePacific = getPacificQuotaDateString(this.nowFn());
    const unitsConsumed = spec.countsAgainstDataApiPool ? spec.units : 0;

    await this.youtubeRepo.recordQuotaUsage({
      workspaceId: params.workspaceId,
      channelId: params.channelId ?? null,
      quotaDate: quotaDatePacific,
      bucket: spec.bucket,
      endpoint: spec.endpoint,
      operationName: spec.operation,
      unitsConsumed,
      status: params.status,
      httpStatus: params.httpStatus ?? null,
      errorReason: params.errorReason ?? null,
    });

    return unitsConsumed;
  }
}

export const youtubeQuotaService = new YouTubeQuotaService();
