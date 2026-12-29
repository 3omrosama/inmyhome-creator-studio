import { Phase4DataAvailability, YouTubeChannelConnectionStatus } from '@prisma/client';
import { aiOrchestrator, type AiOrchestrator } from '../ai/orchestrator.ts';
import { parseJsonFromAiOutput } from '../ai/validation.ts';
import {
  analyticsRepository,
  type AnalyticsRepository,
  type StoredRetentionPointRecord,
  type StoredRetentionReportRecord,
} from '../repositories/analytics.repository.ts';
import { auditRepository, type AuditRepository } from '../repositories/audit.repository.ts';
import {
  contentDraftRepository,
  type ContentDraftRepository,
} from '../repositories/content-draft.repository.ts';
import {
  youtubeRepository,
  type YouTubeChannelDto,
  type YouTubeRepository,
  type YouTubeVideoDto,
} from '../repositories/youtube.repository.ts';
import type {
  AiProviderId,
  Locale,
  Phase4AvailabilityStatusDto,
  RetentionToolkitAnalysisDto,
  VideoRetentionInsightsDto,
  VideoRetentionPointDto,
  VideoRetentionReportDto,
} from '../types.ts';
import { analyzeRetentionCsv } from '../toolkit/toolkit.retention.ts';
import type { runToolkitTool } from '../toolkit/toolkit.runner.ts';
import {
  youtubeAnalyticsApiClient,
  type YouTubeAnalyticsApiClient,
} from '../youtube/analytics-api.client.ts';
import {
  toSafeYouTubeErrorInfo,
  YouTubeApiError,
  YouTubeTokenRevokedError,
} from '../youtube/errors.ts';
import { AnalyticsInputError, computeDataFreshness } from './analytics.service.ts';

export class RetentionConflictError extends Error {
  readonly code: string;
  readonly httpStatus = 409;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export interface RetentionCurveStats {
  pointCount: number;
  introRetentionRatio: number | null;
  medianWatchRatio: number | null;
  endRetentionRatio: number | null;
  steepestDropRatio: number | null;
  steepestDropDelta: number | null;
  notableDrops: Array<{
    fromElapsedPct: number;
    toElapsedPct: number;
    fromWatchPct: number;
    toWatchPct: number;
    deltaPct: number;
    estimatedSec: number | null;
  }>;
}

/**
 * Deterministic curve summary derived strictly from real YouTube retention points.
 * Never invents missing points or timestamps.
 */
export function computeRetentionCurveStats(
  points: StoredRetentionPointRecord[],
  durationSec: number | null,
): RetentionCurveStats {
  const valid = points
    .filter((p) => p.audienceWatchRatio !== null && Number.isFinite(p.audienceWatchRatio))
    .sort((a, b) => a.elapsedVideoTimeRatio - b.elapsedVideoTimeRatio);

  if (valid.length === 0) {
    return {
      pointCount: points.length,
      introRetentionRatio: null,
      medianWatchRatio: null,
      endRetentionRatio: null,
      steepestDropRatio: null,
      steepestDropDelta: null,
      notableDrops: [],
    };
  }

  // Intro benchmark: point closest to 10% elapsed (or ~30s if video duration known and >= 60s)
  const targetIntroRatio =
    durationSec && durationSec >= 60 ? Math.min(0.25, Math.max(0.05, 30 / durationSec)) : 0.1;
  let introPt = valid[0];
  let bestDist = Math.abs(introPt.elapsedVideoTimeRatio - targetIntroRatio);
  for (const pt of valid) {
    const dist = Math.abs(pt.elapsedVideoTimeRatio - targetIntroRatio);
    if (dist < bestDist) {
      bestDist = dist;
      introPt = pt;
    }
  }

  const ratios = valid.map((p) => p.audienceWatchRatio as number).sort((a, b) => a - b);
  const mid = Math.floor(ratios.length / 2);
  const medianWatchRatio =
    ratios.length % 2 === 1 ? ratios[mid] : Number(((ratios[mid - 1] + ratios[mid]) / 2).toFixed(4));

  const endRetentionRatio = valid[valid.length - 1].audienceWatchRatio as number;

  let steepestDropRatio: number | null = null;
  let steepestDropDelta: number | null = null;
  const drops: RetentionCurveStats['notableDrops'] = [];

  for (let i = 1; i < valid.length; i += 1) {
    const prev = valid[i - 1];
    const curr = valid[i];
    const delta = Number(((curr.audienceWatchRatio as number) - (prev.audienceWatchRatio as number)).toFixed(4));
    if (delta < 0) {
      if (steepestDropDelta === null || delta < steepestDropDelta) {
        steepestDropDelta = delta;
        steepestDropRatio = curr.elapsedVideoTimeRatio;
      }
      if (delta <= -0.05) {
        drops.push({
          fromElapsedPct: Number((prev.elapsedVideoTimeRatio * 100).toFixed(1)),
          toElapsedPct: Number((curr.elapsedVideoTimeRatio * 100).toFixed(1)),
          fromWatchPct: Number(((prev.audienceWatchRatio as number) * 100).toFixed(1)),
          toWatchPct: Number(((curr.audienceWatchRatio as number) * 100).toFixed(1)),
          deltaPct: Number((delta * 100).toFixed(1)),
          estimatedSec:
            durationSec && durationSec > 0
              ? Math.round(curr.elapsedVideoTimeRatio * durationSec)
              : null,
        });
      }
    }
  }

  drops.sort((a, b) => a.deltaPct - b.deltaPct);

  return {
    pointCount: points.length,
    introRetentionRatio: introPt.audienceWatchRatio,
    medianWatchRatio,
    endRetentionRatio,
    steepestDropRatio,
    steepestDropDelta,
    notableDrops: drops.slice(0, 5),
  };
}

function toPctOrNull(ratio: number | null): number | null {
  if (ratio === null || !Number.isFinite(ratio)) return null;
  return Number((ratio * 100).toFixed(1));
}

function mapPointDto(
  pt: StoredRetentionPointRecord,
  durationSec: number | null,
): VideoRetentionPointDto {
  return {
    elapsedVideoTimeRatio: pt.elapsedVideoTimeRatio,
    elapsedPercent: Number((pt.elapsedVideoTimeRatio * 100).toFixed(1)),
    estimatedElapsedSec:
      durationSec && durationSec > 0 ? Math.round(pt.elapsedVideoTimeRatio * durationSec) : null,
    audienceWatchRatio: pt.audienceWatchRatio,
    audienceWatchPct: toPctOrNull(pt.audienceWatchRatio),
    relativeRetentionPerformance: pt.relativeRetentionPerformance,
  };
}

function describeAvailabilityReason(
  status: Phase4AvailabilityStatusDto,
  channelStatus: string,
  errorMessageSafe: string | null,
): string {
  switch (status) {
    case 'AVAILABLE':
      return 'Official YouTube Analytics API v2 organic audience retention curve loaded.';
    case 'NOT_CONNECTED':
      return `Channel connection status is ${channelStatus}. Reconnect the channel via Google OAuth to fetch official audience retention.`;
    case 'NOT_AUTHORIZED':
      return 'OAuth token lacks yt-analytics.readonly scope or YouTube denied analytics access for this channel.';
    case 'NOT_SUPPORTED':
      return 'Audience retention is only available for owned workspace YouTube channels and is never available for competitor channels.';
    case 'PENDING':
      return 'Retention sync is pending execution.';
    case 'FAILED':
      return errorMessageSafe || 'YouTube Analytics API v2 retention request failed.';
    case 'NO_DATA':
    default:
      return 'No audience retention points have been returned by YouTube Analytics yet (videos with low traffic or newly published videos may have no curve available).';
  }
}

export interface AudienceRetentionServiceDeps {
  youtubeRepo?: YouTubeRepository;
  analyticsRepo?: AnalyticsRepository;
  analyticsApi?: YouTubeAnalyticsApiClient;
  orchestrator?: AiOrchestrator;
  draftRepo?: ContentDraftRepository;
  auditRepo?: AuditRepository;
  retentionAnalyzer?: typeof analyzeRetentionCsv;
  toolkitRoot?: string;
  isToolkitAvailable?: (root?: string) => boolean;
  toolkitRunner?: typeof runToolkitTool;
  nowFn?: () => Date;
}

export class AudienceRetentionService {
  private readonly youtubeRepo: YouTubeRepository;
  private readonly analyticsRepo: AnalyticsRepository;
  private readonly analyticsApi: YouTubeAnalyticsApiClient;
  private readonly orchestrator: AiOrchestrator;
  private readonly draftRepo: ContentDraftRepository;
  private readonly auditRepo: AuditRepository;
  private readonly retentionAnalyzer: typeof analyzeRetentionCsv;
  private readonly toolkitRoot?: string;
  private readonly isToolkitAvailable?: (root?: string) => boolean;
  private readonly toolkitRunner?: typeof runToolkitTool;
  private readonly nowFn: () => Date;

  constructor(deps: AudienceRetentionServiceDeps = {}) {
    this.youtubeRepo = deps.youtubeRepo ?? youtubeRepository;
    this.analyticsRepo = deps.analyticsRepo ?? analyticsRepository;
    this.analyticsApi = deps.analyticsApi ?? youtubeAnalyticsApiClient;
    this.orchestrator = deps.orchestrator ?? aiOrchestrator;
    this.draftRepo = deps.draftRepo ?? contentDraftRepository;
    this.auditRepo = deps.auditRepo ?? auditRepository;
    this.retentionAnalyzer = deps.retentionAnalyzer ?? analyzeRetentionCsv;
    this.toolkitRoot = deps.toolkitRoot;
    this.isToolkitAvailable = deps.isToolkitAvailable;
    this.toolkitRunner = deps.toolkitRunner;
    this.nowFn = deps.nowFn ?? (() => new Date());
  }

  private async resolveOwnedVideo(
    workspaceId: string,
    videoId: string,
  ): Promise<{ video: YouTubeVideoDto; channel: YouTubeChannelDto }> {
    const video = await this.youtubeRepo.getVideoById(workspaceId, videoId);
    if (!video) {
      throw new AnalyticsInputError(
        'VIDEO_NOT_FOUND',
        'Owned YouTube video was not found in this workspace. Competitor videos do not support private audience retention.',
        404,
      );
    }
    const channel = await this.youtubeRepo.getChannelById(workspaceId, video.channelId);
    if (!channel) {
      throw new AnalyticsInputError(
        'CHANNEL_NOT_FOUND',
        'Parent YouTube channel was not found in this workspace.',
        404,
      );
    }
    return { video, channel };
  }

  private formatReportDto(
    video: YouTubeVideoDto,
    channel: YouTubeChannelDto,
    stored: StoredRetentionReportRecord | null,
  ): VideoRetentionReportDto {
    const now = this.nowFn();
    const availabilityStatus: Phase4AvailabilityStatusDto = stored
      ? stored.availabilityStatus
      : channel.connectionStatus === YouTubeChannelConnectionStatus.CONNECTED
        ? 'NO_DATA'
        : 'NOT_CONNECTED';

    const points = stored ? stored.points.map((p) => mapPointDto(p, video.durationSec)) : [];
    const steepestRatio = stored?.steepestDropRatio ?? null;

    return {
      video: {
        id: video.id,
        youtubeVideoId: video.youtubeVideoId,
        channelId: channel.id,
        channelTitle: channel.title,
        title: video.title,
        thumbnailUrl: video.thumbnailUrl,
        publishedAt: video.publishedAt,
        durationSec: video.durationSec,
      },
      audienceType: stored?.audienceType ?? 'ORGANIC',
      availabilityStatus,
      availabilityReason: describeAvailabilityReason(
        availabilityStatus,
        channel.connectionStatus,
        stored?.lastErrorMessageSafe ?? null,
      ),
      startDate: stored?.startDate ?? null,
      endDate: stored?.endDate ?? null,
      syncedAt: stored?.syncedAt ?? null,
      freshness: computeDataFreshness(stored?.syncedAt ?? null, now),
      summary: {
        pointCount: points.length,
        introRetentionPct: toPctOrNull(stored?.introRetentionRatio ?? null),
        medianWatchPct: toPctOrNull(stored?.medianWatchRatio ?? null),
        endRetentionPct: toPctOrNull(stored?.endRetentionRatio ?? null),
        steepestDropElapsedPct: toPctOrNull(steepestRatio),
        steepestDropEstimatedSec:
          steepestRatio !== null && video.durationSec && video.durationSec > 0
            ? Math.round(steepestRatio * video.durationSec)
            : null,
        steepestDropDeltaPct: toPctOrNull(stored?.steepestDropDelta ?? null),
      },
      points,
      toolkitAnalysis: stored?.toolkitAnalysisJson ?? null,
      lastErrorCode: stored?.lastErrorCode ?? null,
      lastErrorMessageSafe: stored?.lastErrorMessageSafe ?? null,
    };
  }

  /**
   * Returns stored retention report for an owned video, or refreshes it from the official
   * YouTube Analytics API v2 when `refresh=true` and the parent channel is connected.
   */
  async getVideoRetention(params: {
    workspaceId: string;
    videoId: string;
    refresh?: boolean;
  }): Promise<VideoRetentionReportDto> {
    const { video, channel } = await this.resolveOwnedVideo(params.workspaceId, params.videoId);

    if (!params.refresh) {
      const existing = await this.analyticsRepo.getRetentionReport(params.workspaceId, video.id);
      return this.formatReportDto(video, channel, existing);
    }

    if (channel.connectionStatus !== YouTubeChannelConnectionStatus.CONNECTED) {
      const saved = await this.analyticsRepo.upsertRetentionReport({
        workspaceId: params.workspaceId,
        channelId: channel.id,
        videoId: video.id,
        availabilityStatus: Phase4DataAvailability.NOT_CONNECTED,
        lastErrorCode: 'CHANNEL_NOT_CONNECTED',
        lastErrorMessageSafe: `Channel is currently ${channel.connectionStatus}.`,
      });
      return this.formatReportDto(video, channel, saved);
    }

    const now = this.nowFn();
    const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
    const endDate = yesterday.toISOString().slice(0, 10);
    const publishedDate = video.publishedAt
      ? video.publishedAt.slice(0, 10)
      : new Date(yesterday.getTime() - 90 * 86_400_000).toISOString().slice(0, 10);
    const startDate = publishedDate <= endDate ? publishedDate : endDate;

    try {
      const rawPoints = await this.analyticsApi.fetchVideoRetentionReport(
        {
          workspaceId: params.workspaceId,
          accountId: channel.accountId,
          channelId: channel.id,
        },
        {
          youtubeChannelId: channel.youtubeChannelId,
          youtubeVideoId: video.youtubeVideoId,
          startDate,
          endDate,
          audienceType: 'ORGANIC',
        },
      );

      const stats = computeRetentionCurveStats(rawPoints, video.durationSec);
      const status =
        rawPoints.length > 0 ? Phase4DataAvailability.AVAILABLE : Phase4DataAvailability.NO_DATA;

      const saved = await this.analyticsRepo.upsertRetentionReport({
        workspaceId: params.workspaceId,
        channelId: channel.id,
        videoId: video.id,
        audienceType: 'ORGANIC',
        availabilityStatus: status,
        startDate,
        endDate,
        introRetentionRatio: stats.introRetentionRatio,
        medianWatchRatio: stats.medianWatchRatio,
        endRetentionRatio: stats.endRetentionRatio,
        steepestDropRatio: stats.steepestDropRatio,
        steepestDropDelta: stats.steepestDropDelta,
        lastErrorCode: null,
        lastErrorMessageSafe: null,
        points: rawPoints,
      });

      return this.formatReportDto(video, channel, saved);
    } catch (error) {
      const safe = toSafeYouTubeErrorInfo(error);
      const mappedAvailability =
        error instanceof YouTubeTokenRevokedError
          ? Phase4DataAvailability.NOT_CONNECTED
          : error instanceof YouTubeApiError &&
              (error.category === 'unauthorized_scope' || error.httpStatus === 403)
            ? Phase4DataAvailability.NOT_AUTHORIZED
            : Phase4DataAvailability.FAILED;

      const saved = await this.analyticsRepo.upsertRetentionReport({
        workspaceId: params.workspaceId,
        channelId: channel.id,
        videoId: video.id,
        audienceType: 'ORGANIC',
        availabilityStatus: mappedAvailability,
        startDate,
        endDate,
        lastErrorCode: safe.code,
        lastErrorMessageSafe: safe.safeMessage,
      });
      return this.formatReportDto(video, channel, saved);
    }
  }

  /**
   * Analyzes an uploaded YouTube Studio audience-retention CSV using the vendored
   * `yt-retention` script (`skills/yt-retention/retention.py`). When `videoId` is supplied,
   * persists `{ hookLeak, cliffs, slide, points, durationSec, analyzedAt }` additively
   * alongside any existing YouTube API retention curve without modifying existing fields.
   */
  async analyzeStudioRetentionCsv(params: {
    workspaceId: string;
    userId: string;
    userEmail: string;
    ipAddress: string;
    videoId?: string;
    csv: string;
    duration?: number;
  }): Promise<RetentionToolkitAnalysisDto & { videoId: string | null; persisted: boolean }> {
    let owned: { video: YouTubeVideoDto; channel: YouTubeChannelDto } | null = null;
    if (params.videoId) {
      owned = await this.resolveOwnedVideo(params.workspaceId, params.videoId);
    }

    const effectiveDuration =
      params.duration !== undefined
        ? params.duration
        : owned?.video.durationSec && owned.video.durationSec >= 1 && owned.video.durationSec <= 86400
          ? Math.round(owned.video.durationSec)
          : undefined;

    const parsed = await this.retentionAnalyzer(
      { csv: params.csv, duration: effectiveDuration },
      {
        root: this.toolkitRoot,
        isAvailable: this.isToolkitAvailable,
        runner: this.toolkitRunner,
      },
    );

    const analyzedAt = this.nowFn().toISOString();
    const analysis: RetentionToolkitAnalysisDto = {
      ...parsed,
      durationSec: effectiveDuration ?? null,
      analyzedAt,
    };

    if (owned) {
      const existing = await this.analyticsRepo.getRetentionReport(
        params.workspaceId,
        owned.video.id,
      );
      await this.analyticsRepo.upsertRetentionReport({
        workspaceId: params.workspaceId,
        channelId: owned.channel.id,
        videoId: owned.video.id,
        audienceType: existing?.audienceType ?? 'ORGANIC',
        availabilityStatus:
          (existing?.availabilityStatus as Phase4DataAvailability | undefined) ??
          Phase4DataAvailability.NO_DATA,
        startDate: existing?.startDate ?? null,
        endDate: existing?.endDate ?? null,
        introRetentionRatio: existing?.introRetentionRatio ?? null,
        medianWatchRatio: existing?.medianWatchRatio ?? null,
        endRetentionRatio: existing?.endRetentionRatio ?? null,
        steepestDropRatio: existing?.steepestDropRatio ?? null,
        steepestDropDelta: existing?.steepestDropDelta ?? null,
        lastErrorCode: existing?.lastErrorCode ?? null,
        lastErrorMessageSafe: existing?.lastErrorMessageSafe ?? null,
        toolkitAnalysisJson: analysis,
      });
    }

    // Metadata only — never log raw CSV contents.
    await this.auditRepo
      .append({
        workspaceId: params.workspaceId,
        actorUserId: params.userId,
        actorEmail: params.userEmail,
        action: 'analytics.retention_toolkit_analyzed',
        resourceType: owned ? 'youtube_video' : 'toolkit_tool',
        resourceId: owned ? owned.video.id : 'yt-retention',
        ipAddress: params.ipAddress,
        outcome: 'success',
        details: {
          toolId: 'yt-retention',
          persisted: Boolean(owned),
          durationSec: effectiveDuration ?? null,
          pointCount: analysis.points.length,
          cliffCount: analysis.cliffs.length,
        },
      })
      .catch(() => {});

    return {
      ...analysis,
      videoId: owned ? owned.video.id : null,
      persisted: Boolean(owned),
    };
  }

  /**
   * Generates optional AI retention insights grounded strictly in persisted retention data.
   * Returns 409 Conflict whenever official retention data is unavailable so AI never hallucinates curves.
   */
  async generateRetentionInsights(params: {
    workspaceId: string;
    userId: string;
    userEmail: string;
    ipAddress: string;
    videoId: string;
    locale: Locale;
    overrideProviderId?: AiProviderId;
    overrideModel?: string;
  }): Promise<VideoRetentionInsightsDto> {
    const { video, channel } = await this.resolveOwnedVideo(params.workspaceId, params.videoId);
    const stored = await this.analyticsRepo.getRetentionReport(params.workspaceId, video.id);

    if (!stored || stored.availabilityStatus !== 'AVAILABLE' || stored.points.length === 0) {
      throw new RetentionConflictError(
        'RETENTION_DATA_UNAVAILABLE',
        'Audience retention data is unavailable for this video. Sync official YouTube Analytics retention data before generating AI insights.',
      );
    }

    const stats = computeRetentionCurveStats(stored.points, video.durationSec);
    const observedData: VideoRetentionInsightsDto['observedData'] = {
      pointCount: stats.pointCount,
      durationSec: video.durationSec,
      introRetentionPct: toPctOrNull(stats.introRetentionRatio),
      medianWatchPct: toPctOrNull(stats.medianWatchRatio),
      endRetentionPct: toPctOrNull(stats.endRetentionRatio),
      steepestDropElapsedPct: toPctOrNull(stats.steepestDropRatio),
      steepestDropEstimatedSec:
        stats.steepestDropRatio !== null && video.durationSec && video.durationSec > 0
          ? Math.round(stats.steepestDropRatio * video.durationSec)
          : null,
      steepestDropDeltaPct: toPctOrNull(stats.steepestDropDelta),
      notableDrops: stats.notableDrops,
    };

    // Sample up to 20 evenly spaced curve points to keep token usage lean and grounded
    const step = Math.max(1, Math.floor(stored.points.length / 20));
    const sampledCurve = stored.points
      .filter((_, idx) => idx % step === 0 || idx === stored.points.length - 1)
      .map((p) => ({
        elapsedPct: Number((p.elapsedVideoTimeRatio * 100).toFixed(1)),
        watchPct: toPctOrNull(p.audienceWatchRatio),
        relativePerf: p.relativeRetentionPerformance,
      }));

    const systemInstruction =
      params.locale === 'ar'
        ? 'أنت محلل احتفاظ بالجمهور لـ YouTube داخل NDS Creator Studio. أرجع JSON صالحاً فقط بدون أي نص خارج JSON. التزم تماماً بالأرقام المرصودة ولا تختلق أي أرقام أو طوابع زمنية غير موجودة.'
        : 'You are a YouTube Audience Retention analyst inside NDS Creator Studio. Return ONLY valid JSON. Ground every observation strictly in the provided curve data; never fabricate timestamps, watch ratios, or metrics.';

    const prompt = [
      `Analyze the following official YouTube Analytics organic audience retention curve for video "${video.title.slice(0, 140)}".`,
      `Channel: "${channel.title.slice(0, 100)}"`,
      `Video Duration Seconds: ${video.durationSec ?? 'unknown'}`,
      `Observed Summary: ${JSON.stringify(observedData)}`,
      `Sampled Curve Points: ${JSON.stringify(sampledCurve)}`,
      `Respond in ${params.locale === 'ar' ? 'Arabic' : 'English'} with exact JSON keys:`,
      `{"headline":"string","pacingDiagnosis":"string","dropOffHypotheses":["string"],"strengthsObserved":["string"],"suggestedActions":[{"priority":"high|medium|low","area":"string","action":"string","rationale":"string"}]}`,
    ].join('\n');

    const started = Date.now();
    const exec = await this.orchestrator.executeStructuredTask({
      workspaceId: params.workspaceId,
      taskType: 'content_ideation',
      systemInstruction,
      prompt,
      locale: params.locale,
      responseFormat: 'json',
      overrideProviderId: params.overrideProviderId,
      overrideModel: params.overrideModel,
    });

    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = parseJsonFromAiOutput(exec.response.text);
    } catch {
      parsed = null;
    }

    const headline =
      typeof parsed?.headline === 'string' && parsed.headline.trim()
        ? parsed.headline.trim()
        : 'Audience retention pacing analysis';
    const pacingDiagnosis =
      typeof parsed?.pacingDiagnosis === 'string' && parsed.pacingDiagnosis.trim()
        ? parsed.pacingDiagnosis.trim()
        : exec.response.text.slice(0, 500);

    const dropOffHypotheses = Array.isArray(parsed?.dropOffHypotheses)
      ? parsed.dropOffHypotheses.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 5)
      : [];
    const strengthsObserved = Array.isArray(parsed?.strengthsObserved)
      ? parsed.strengthsObserved.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 5)
      : [];

    const rawActions = Array.isArray(parsed?.suggestedActions) ? parsed.suggestedActions : [];
    const suggestedActions: VideoRetentionInsightsDto['suggestedActions'] = [];
    for (const item of rawActions) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const priority: 'high' | 'medium' | 'low' =
        rec.priority === 'high' || rec.priority === 'medium' || rec.priority === 'low'
          ? rec.priority
          : 'medium';
      const area = typeof rec.area === 'string' && rec.area.trim() ? rec.area.trim() : 'Pacing';
      const action = typeof rec.action === 'string' ? rec.action.trim() : '';
      const rationale = typeof rec.rationale === 'string' ? rec.rationale.trim() : '';
      if (!action) continue;
      suggestedActions.push({ priority, area, action, rationale });
      if (suggestedActions.length >= 5) break;
    }

    const runCreated = await this.draftRepo.createRun({
      workspaceId: params.workspaceId,
      createdByUserId: params.userId,
      taskType: 'content_ideation',
      generationType: 'retention_insights',
      providerId: exec.response.providerId,
      model: exec.response.model,
      language: params.locale,
      status: 'PROCESSING',
      safeSummary: `Retention insights for video ${video.youtubeVideoId}`,
    });
    const run =
      (await this.draftRepo.completeRun(params.workspaceId, runCreated.id, {
        usageLogId: exec.usageLogId,
        durationMs: Date.now() - started,
        inputTokens: exec.response.usage.inputTokens,
        outputTokens: exec.response.usage.outputTokens,
        totalTokens: exec.response.usage.totalTokens,
        estimatedCostUsd: exec.estimatedCostUsd,
        safeSummary: `Retention insights for video ${video.youtubeVideoId}`,
      })) ?? runCreated;

    await this.auditRepo.append({
      workspaceId: params.workspaceId,
      actorUserId: params.userId,
      actorEmail: params.userEmail,
      action: 'analytics.retention_insights_generated',
      resourceType: 'youtube_video',
      resourceId: video.id,
      ipAddress: params.ipAddress,
      outcome: 'success',
      details: {
        providerId: exec.response.providerId,
        model: exec.response.model,
        pointCount: stats.pointCount,
      },
    });

    return {
      videoId: video.id,
      generatedAt: this.nowFn().toISOString(),
      providerId: exec.response.providerId,
      model: exec.response.model,
      runId: run.id,
      observedData,
      aiInterpretation: {
        headline,
        pacingDiagnosis,
        dropOffHypotheses,
        strengthsObserved,
      },
      suggestedActions,
      disclaimer:
        params.locale === 'ar'
          ? 'البيانات المرصودة مستخرجة مباشرة من YouTube Analytics API v2، بينما التفسير والتوصيات استنتاجات إرشادية مولدة بالذكاء الاصطناعي.'
          : 'Observed data is computed directly from YouTube Analytics API v2 retention points; interpretations and suggested actions are advisory AI inferences.',
    };
  }
}

export const audienceRetentionService = new AudienceRetentionService();
