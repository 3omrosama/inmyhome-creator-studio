import crypto from 'node:crypto';
import type { AiOrchestrator } from '../ai/orchestrator.ts';
import { auditRepository, type AuditRepository } from '../repositories/audit.repository.ts';
import {
  chaptersRepository,
  formatChaptersPlainText,
  type ChaptersRepository,
} from '../repositories/chapters.repository.ts';
import { mediaRepository, type MediaRepository } from '../repositories/media.repository.ts';
import { youtubeRepository, type YouTubeRepository } from '../repositories/youtube.repository.ts';
import type {
  AiProviderId,
  ChapterDraftStatusDto,
  ChapterValidationIssueDto,
  ChapterValidationResultDto,
  Locale,
  TranscriptSourceTypeDto,
  VideoChapterDraftDto,
  VideoTranscriptDto,
} from '../types.ts';
import {
  formatSecondsToTimestamp,
  getSpeechToTextProviderStatus,
  parseTranscriptInput,
  type SttProviderStatus,
} from '../media/transcript.ts';
import { getToolkitRoot, toolkitAvailable } from '../toolkit/toolkit.paths.ts';
import { validateToolkitRunRequest } from '../toolkit/toolkit.registry.ts';
import { runToolkitTool } from '../toolkit/toolkit.runner.ts';

export class ChaptersServiceError extends Error {
  readonly code: string;
  readonly httpStatus: number;
  readonly details?: Record<string, unknown>;

  constructor(code: string, message: string, httpStatus = 400, details?: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.httpStatus = httpStatus;
    this.details = details;
  }
}

export interface ChaptersActorContext {
  workspaceId: string;
  userId: string;
  userEmail: string;
  ipAddress: string;
}

export interface ResolvedVideoTarget {
  targetId: string;
  youtubeVideoId: string | null;
  mediaAssetId: string | null;
  title: string;
  durationSec: number | null;
}

export interface ChapterItemInput {
  startSec: number;
  title: string;
  description?: string | null;
  confidence?: number | null;
  sourceRef?: string | null;
}

/**
 * Deterministic YouTube Chapter Compliance Validator.
 * Enforces official YouTube chapter rules:
 *  - First chapter must start at 00:00 (0 seconds)
 *  - Minimum of 3 chapters
 *  - Timestamps strictly ascending
 *  - Each chapter at least 10 seconds long
 *  - No chapter timestamp exceeds known video duration
 *  - Non-empty titles (<= 100 chars)
 */
export function validateYouTubeChapters(
  items: ChapterItemInput[],
  videoDurationSec: number | null,
): ChapterValidationResultDto {
  const issues: ChapterValidationIssueDto[] = [];

  if (!Array.isArray(items) || items.length === 0) {
    issues.push({
      code: 'CHAPTERS_EMPTY',
      severity: 'error',
      message: 'At least 3 chapters are required for YouTube chapter markers.',
    });
    return {
      valid: false,
      issues,
      rulesChecked: {
        startsAtZero: false,
        minimumCountMet: false,
        strictlyIncreasing: false,
        minimumDurationMet: false,
        withinVideoDuration: true,
      },
    };
  }

  const minimumCountMet = items.length >= 3;
  if (!minimumCountMet) {
    issues.push({
      code: 'MINIMUM_CHAPTER_COUNT',
      severity: 'error',
      message: `YouTube requires at least 3 chapters (currently ${items.length}).`,
    });
  }

  const firstStart = Math.floor(Number(items[0].startSec));
  const startsAtZero = Number.isFinite(firstStart) && firstStart === 0;
  if (!startsAtZero) {
    issues.push({
      code: 'MUST_START_AT_ZERO',
      severity: 'error',
      message: `First chapter must start at 00:00 (currently ${formatSecondsToTimestamp(firstStart)}).`,
      chapterIndex: 0,
    });
  }

  let strictlyIncreasing = true;
  let minimumDurationMet = true;
  let withinVideoDuration = true;

  for (let i = 0; i < items.length; i += 1) {
    const current = items[i];
    const startSec = Number(current.startSec);
    const cleanTitle = String(current.title ?? '').trim();

    if (!Number.isFinite(startSec) || startSec < 0) {
      strictlyIncreasing = false;
      issues.push({
        code: 'INVALID_TIMESTAMP',
        severity: 'error',
        message: `Chapter ${i + 1} has an invalid negative or non-numeric timestamp.`,
        chapterIndex: i,
      });
    }

    if (!cleanTitle) {
      issues.push({
        code: 'EMPTY_CHAPTER_TITLE',
        severity: 'error',
        message: `Chapter ${i + 1} requires a non-empty title.`,
        chapterIndex: i,
      });
    } else if (cleanTitle.length > 100) {
      issues.push({
        code: 'CHAPTER_TITLE_TOO_LONG',
        severity: 'error',
        message: `Chapter ${i + 1} title exceeds 100 characters.`,
        chapterIndex: i,
      });
    }

    if (i > 0) {
      const prevStart = Number(items[i - 1].startSec);
      if (startSec <= prevStart) {
        strictlyIncreasing = false;
        issues.push({
          code: 'NON_ASCENDING_TIMESTAMP',
          severity: 'error',
          message: `Chapter ${i + 1} (${formatSecondsToTimestamp(startSec)}) must be strictly after Chapter ${i} (${formatSecondsToTimestamp(prevStart)}).`,
          chapterIndex: i,
        });
      } else if (startSec - prevStart < 10) {
        minimumDurationMet = false;
        issues.push({
          code: 'CHAPTER_TOO_SHORT',
          severity: 'error',
          message: `Chapter ${i} duration is ${Math.floor(startSec - prevStart)}s; YouTube requires at least 10 seconds per chapter.`,
          chapterIndex: i - 1,
        });
      }
    }

    if (videoDurationSec !== null && Number.isFinite(videoDurationSec) && videoDurationSec > 0) {
      if (startSec >= videoDurationSec) {
        withinVideoDuration = false;
        issues.push({
          code: 'TIMESTAMP_EXCEEDS_DURATION',
          severity: 'error',
          message: `Chapter ${i + 1} (${formatSecondsToTimestamp(startSec)}) exceeds video duration (${formatSecondsToTimestamp(videoDurationSec)}).`,
          chapterIndex: i,
        });
      } else if (i === items.length - 1 && videoDurationSec - startSec < 10) {
        minimumDurationMet = false;
        issues.push({
          code: 'FINAL_CHAPTER_TOO_SHORT',
          severity: 'error',
          message: `Final chapter has only ${Math.floor(videoDurationSec - startSec)}s remaining before video end (minimum 10s required).`,
          chapterIndex: i,
        });
      }
    }
  }

  const hasError = issues.some((issue) => issue.severity === 'error');
  return {
    valid: !hasError,
    issues,
    rulesChecked: {
      startsAtZero,
      minimumCountMet,
      strictlyIncreasing,
      minimumDurationMet,
      withinVideoDuration,
    },
  };
}

export function computeChapterContentDigest(items: ChapterItemInput[]): string {
  const canonical = items
    .map((item, idx) => ({
      position: idx,
      startSec: Math.max(0, Math.floor(Number(item.startSec) || 0)),
      title: String(item.title ?? '').trim(),
    }));
  return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

export interface ChaptersServiceDeps {
  chaptersRepo?: ChaptersRepository;
  mediaRepo?: MediaRepository;
  youtubeRepo?: YouTubeRepository;
  /** @deprecated Retained for constructor compatibility; chapter generation now delegates to yt-chapters toolkit. */
  orchestrator?: AiOrchestrator;
  auditRepo?: AuditRepository;
  toolkitRunner?: typeof runToolkitTool;
  toolkitRoot?: string;
  isToolkitAvailable?: (root?: string) => boolean;
}

export class ChaptersService {
  private readonly chaptersRepo: ChaptersRepository;
  private readonly mediaRepo: MediaRepository;
  private readonly youtubeRepo: YouTubeRepository;
  private readonly auditRepo: AuditRepository;
  private readonly toolkitRunner: typeof runToolkitTool;
  private readonly toolkitRoot?: string;
  private readonly isToolkitAvailable: (root?: string) => boolean;

  constructor(deps: ChaptersServiceDeps = {}) {
    this.chaptersRepo = deps.chaptersRepo ?? chaptersRepository;
    this.mediaRepo = deps.mediaRepo ?? mediaRepository;
    this.youtubeRepo = deps.youtubeRepo ?? youtubeRepository;
    this.auditRepo = deps.auditRepo ?? auditRepository;
    this.toolkitRunner = deps.toolkitRunner ?? runToolkitTool;
    this.toolkitRoot = deps.toolkitRoot;
    this.isToolkitAvailable = deps.isToolkitAvailable ?? toolkitAvailable;
  }

  /**
   * Resolves a target video identifier to either a workspace YouTubeVideo or a local MediaAsset
   * (or both when linked). Always enforces workspace scoping.
   */
  async resolveTarget(workspaceId: string, videoId: string): Promise<ResolvedVideoTarget> {
    const ytVideo = await this.youtubeRepo.getVideoById(workspaceId, videoId).catch(() => null);
    if (ytVideo) {
      const linkedAsset = await this.mediaRepo
        .findSourceAssetForYouTubeVideo(workspaceId, ytVideo.id)
        .catch(() => null);
      return {
        targetId: ytVideo.id,
        youtubeVideoId: ytVideo.id,
        mediaAssetId: linkedAsset?.dto.id ?? null,
        title: ytVideo.title,
        durationSec: ytVideo.durationSec ?? linkedAsset?.dto.metadata.durationSec ?? null,
      };
    }

    const mediaAsset = await this.mediaRepo.getAssetById(workspaceId, videoId).catch(() => null);
    if (mediaAsset) {
      return {
        targetId: mediaAsset.id,
        youtubeVideoId: mediaAsset.youtubeVideoId,
        mediaAssetId: mediaAsset.id,
        title: mediaAsset.title,
        durationSec: mediaAsset.metadata.durationSec,
      };
    }

    throw new ChaptersServiceError(
      'VIDEO_TARGET_NOT_FOUND',
      'Video or media asset was not found in this workspace.',
      404,
    );
  }

  async getTranscript(
    workspaceId: string,
    videoId: string,
  ): Promise<{
    target: ResolvedVideoTarget;
    transcript: VideoTranscriptDto | null;
    sttProvider: SttProviderStatus;
  }> {
    const target = await this.resolveTarget(workspaceId, videoId);
    const transcript = await this.chaptersRepo.getLatestTranscriptForTarget(workspaceId, {
      youtubeVideoId: target.youtubeVideoId,
      mediaAssetId: target.mediaAssetId,
    });
    return {
      target,
      transcript,
      sttProvider: getSpeechToTextProviderStatus(),
    };
  }

  async saveTranscript(
    actor: ChaptersActorContext,
    videoId: string,
    input: {
      rawText?: string;
      format?: 'auto' | 'srt' | 'vtt' | 'lines' | 'json';
      segments?: Array<{ startSec: number; endSec?: number; text: string; speaker?: string | null }>;
      language?: string;
      sourceType?: TranscriptSourceTypeDto;
      requestAutomaticStt?: boolean;
    },
  ): Promise<VideoTranscriptDto> {
    const target = await this.resolveTarget(actor.workspaceId, videoId);

    if (input.requestAutomaticStt) {
      const stt = getSpeechToTextProviderStatus();
      if (!stt.available) {
        throw new ChaptersServiceError('STT_PROVIDER_NOT_CONFIGURED', stt.reason, 422);
      }
    }

    const parsed = parseTranscriptInput({
      rawText: input.rawText,
      format: input.format,
      segments: input.segments,
      sourceType: input.sourceType,
    });

    const language =
      typeof input.language === 'string' && /^[a-z]{2,5}(-[A-Z]{2})?$/i.test(input.language.trim())
        ? input.language.trim().toLowerCase()
        : 'en';

    const saved = await this.chaptersRepo.createTranscript({
      workspaceId: actor.workspaceId,
      youtubeVideoId: target.youtubeVideoId,
      mediaAssetId: target.mediaAssetId,
      sourceType: input.sourceType ?? 'USER_UPLOADED',
      language,
      fullText: parsed.fullText,
      durationSec: target.durationSec ?? parsed.durationSec,
      createdByUserId: actor.userId,
      segments: parsed.segments,
    });

    await this.auditRepo.append({
      workspaceId: actor.workspaceId,
      actorUserId: actor.userId,
      actorEmail: actor.userEmail,
      action: 'chapters.transcript_saved',
      resourceType: 'video_transcript',
      resourceId: saved.id,
      ipAddress: actor.ipAddress,
      outcome: 'success',
      details: {
        targetId: target.targetId,
        sourceType: saved.sourceType,
        segmentCount: saved.segmentCount,
        format: parsed.detectedFormat,
      },
    });

    return saved;
  }

  async generateChapters(
    actor: ChaptersActorContext,
    videoId: string,
    options: {
      locale?: Locale;
      maxChapters?: number;
      draftTitle?: string;
      overrideProviderId?: AiProviderId;
      overrideModel?: string;
    } = {},
  ): Promise<{ draft: VideoChapterDraftDto; transcript: VideoTranscriptDto }> {
    const target = await this.resolveTarget(actor.workspaceId, videoId);
    const transcript = await this.chaptersRepo.getLatestTranscriptForTarget(actor.workspaceId, {
      youtubeVideoId: target.youtubeVideoId,
      mediaAssetId: target.mediaAssetId,
    });

    if (!transcript || transcript.segments.length === 0) {
      throw new ChaptersServiceError(
        'TRANSCRIPT_REQUIRED',
        'A timestamped transcript is required to generate grounded video chapters. Upload an SRT, WebVTT, or timestamped transcript first.',
        422,
      );
    }

    const effectiveDurationSec = target.durationSec ?? transcript.durationSec;
    const locale: Locale = options.locale === 'ar' ? 'ar' : 'en';
    const maxChapters = Math.min(Math.max(3, options.maxChapters ?? 10), 25);

    const resolvedRoot = this.toolkitRoot ?? getToolkitRoot();
    if (!this.isToolkitAvailable(resolvedRoot)) {
      throw new ChaptersServiceError(
        'TOOLKIT_NOT_INSTALLED',
        'The vendored youtube-agent-skill toolkit is not installed on this server; chapter generation requires skills/yt-chapters/chapters.py.',
        503,
      );
    }

    const srtText = segmentsToSrt(transcript.segments);
    const runValidation = validateToolkitRunRequest({
      toolId: 'yt-chapters',
      text: srtText,
      filename: 'transcript.srt',
      flags: {
        target: maxChapters,
        json: true,
      },
    });
    if (!runValidation.ok) {
      throw new ChaptersServiceError(runValidation.code, runValidation.message, 400);
    }

    const toolResult = await this.toolkitRunner(runValidation.value, { root: resolvedRoot });
    if (toolResult.timedOut) {
      throw new ChaptersServiceError(
        'TOOLKIT_TIMEOUT',
        'Chapter generation timed out while running the yt-chapters toolkit script.',
        504,
      );
    }
    if (toolResult.exitCode !== 0) {
      throw new ChaptersServiceError(
        'TOOLKIT_EXECUTION_ERROR',
        toolResult.stderr.trim() || 'The yt-chapters toolkit script exited with an error.',
        502,
      );
    }
    if (toolResult.json === null || toolResult.json === undefined) {
      throw new ChaptersServiceError(
        'TOOLKIT_INVALID_OUTPUT',
        'The yt-chapters toolkit script did not return valid JSON output.',
        502,
      );
    }

    const parsedItems = mapToolkitChaptersJson(toolResult.json, effectiveDurationSec);
    const validation = validateYouTubeChapters(parsedItems, effectiveDurationSec);
    const contentDigest = computeChapterContentDigest(parsedItems);

    const draft = await this.chaptersRepo.createChapterDraft({
      workspaceId: actor.workspaceId,
      youtubeVideoId: target.youtubeVideoId,
      mediaAssetId: target.mediaAssetId,
      transcriptId: transcript.id,
      title: options.draftTitle?.trim().slice(0, 140) || `${target.title} — Chapters`,
      language: locale,
      videoDurationSec: effectiveDurationSec,
      contentDigest,
      validation,
      aiGenerationRunId: null,
      createdByUserId: actor.userId,
      items: parsedItems,
    });

    await this.auditRepo.append({
      workspaceId: actor.workspaceId,
      actorUserId: actor.userId,
      actorEmail: actor.userEmail,
      action: 'chapters.draft_generated',
      resourceType: 'video_chapter_draft',
      resourceId: draft.id,
      ipAddress: actor.ipAddress,
      outcome: 'success',
      details: {
        targetId: target.targetId,
        chapterCount: draft.items.length,
        valid: validation.valid,
        source: 'toolkit',
        toolId: 'yt-chapters',
      },
    });

    return { draft, transcript };
  }

  async getLatestChapters(
    workspaceId: string,
    videoId: string,
  ): Promise<{
    target: ResolvedVideoTarget;
    latestDraft: VideoChapterDraftDto | null;
    transcript: VideoTranscriptDto | null;
  }> {
    const target = await this.resolveTarget(workspaceId, videoId);
    const [drafts, transcript] = await Promise.all([
      this.chaptersRepo.listChapterDraftsForTarget(
        workspaceId,
        { youtubeVideoId: target.youtubeVideoId, mediaAssetId: target.mediaAssetId },
        1,
      ),
      this.chaptersRepo.getLatestTranscriptForTarget(workspaceId, {
        youtubeVideoId: target.youtubeVideoId,
        mediaAssetId: target.mediaAssetId,
      }),
    ]);

    return {
      target,
      latestDraft: drafts[0] ?? null,
      transcript,
    };
  }

  async listDrafts(
    workspaceId: string,
    videoId: string,
  ): Promise<{ target: ResolvedVideoTarget; items: VideoChapterDraftDto[] }> {
    const target = await this.resolveTarget(workspaceId, videoId);
    const items = await this.chaptersRepo.listChapterDraftsForTarget(
      workspaceId,
      { youtubeVideoId: target.youtubeVideoId, mediaAssetId: target.mediaAssetId },
      25,
    );
    return { target, items };
  }

  async getDraft(workspaceId: string, draftId: string): Promise<VideoChapterDraftDto> {
    const draft = await this.chaptersRepo.getChapterDraftById(workspaceId, draftId);
    if (!draft) {
      throw new ChaptersServiceError('CHAPTER_DRAFT_NOT_FOUND', 'Chapter draft not found.', 404);
    }
    return draft;
  }

  async updateDraft(
    actor: ChaptersActorContext,
    draftId: string,
    input: {
      title?: string;
      expectedVersion?: number;
      items: ChapterItemInput[];
    },
  ): Promise<VideoChapterDraftDto> {
    const existing = await this.chaptersRepo.getChapterDraftById(actor.workspaceId, draftId);
    if (!existing) {
      throw new ChaptersServiceError('CHAPTER_DRAFT_NOT_FOUND', 'Chapter draft not found.', 404);
    }

    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw new ChaptersServiceError('INVALID_CHAPTERS', 'At least one chapter item is required.', 400);
    }

    const normalizedItems: ChapterItemInput[] = input.items.map((item) => ({
      startSec: Math.max(0, Math.floor(Number(item.startSec) || 0)),
      title: String(item.title ?? '').trim().slice(0, 100),
      description: item.description ? String(item.description).trim().slice(0, 400) : null,
      confidence: typeof item.confidence === 'number' ? item.confidence : null,
      sourceRef: item.sourceRef ?? 'manual_edit',
    }));

    const validation = validateYouTubeChapters(normalizedItems, existing.videoDurationSec);
    const contentDigest = computeChapterContentDigest(normalizedItems);

    // Critical approval invalidation rule: editing an APPROVED draft invalidates approval
    const wasApproved = existing.status === 'APPROVED';
    const contentChanged = contentDigest !== existing.contentDigest;
    const nextStatus: ChapterDraftStatusDto =
      wasApproved && contentChanged
        ? 'NEEDS_REAPPROVAL'
        : wasApproved
          ? 'APPROVED'
          : existing.status === 'NEEDS_REAPPROVAL'
            ? 'NEEDS_REAPPROVAL'
            : 'DRAFT';

    const invalidationReason =
      wasApproved && contentChanged
        ? 'Chapter timestamps or titles were modified after approval; explicit re-approval is required.'
        : existing.invalidationReason;

    const result = await this.chaptersRepo.updateChapterDraft({
      workspaceId: actor.workspaceId,
      draftId,
      expectedVersion: input.expectedVersion,
      title: input.title?.trim().slice(0, 140),
      status: nextStatus,
      contentDigest,
      invalidationReason,
      validation,
      items: normalizedItems,
    });

    if (!result.ok) {
      if (result.reason === 'version_conflict') {
        throw new ChaptersServiceError(
          'DRAFT_VERSION_CONFLICT',
          'Chapter draft was modified concurrently. Reload the latest version and re-apply changes.',
          409,
        );
      }
      throw new ChaptersServiceError('CHAPTER_DRAFT_NOT_FOUND', 'Chapter draft not found.', 404);
    }

    await this.auditRepo.append({
      workspaceId: actor.workspaceId,
      actorUserId: actor.userId,
      actorEmail: actor.userEmail,
      action:
        wasApproved && contentChanged ? 'chapters.approval_invalidated' : 'chapters.draft_updated',
      resourceType: 'video_chapter_draft',
      resourceId: draftId,
      ipAddress: actor.ipAddress,
      outcome: 'success',
      details: {
        version: result.draft.version,
        status: result.draft.status,
        valid: validation.valid,
        chapterCount: result.draft.items.length,
      },
    });

    return result.draft;
  }

  async validateDraft(
    workspaceId: string,
    draftId: string,
  ): Promise<{ draftId: string; validation: ChapterValidationResultDto; formattedText: string }> {
    const draft = await this.chaptersRepo.getChapterDraftById(workspaceId, draftId);
    if (!draft) {
      throw new ChaptersServiceError('CHAPTER_DRAFT_NOT_FOUND', 'Chapter draft not found.', 404);
    }
    const validation = validateYouTubeChapters(draft.items, draft.videoDurationSec);
    return {
      draftId: draft.id,
      validation,
      formattedText: formatChaptersPlainText(draft.items),
    };
  }

  async approveDraft(
    actor: ChaptersActorContext,
    draftId: string,
  ): Promise<VideoChapterDraftDto> {
    const draft = await this.chaptersRepo.getChapterDraftById(actor.workspaceId, draftId);
    if (!draft) {
      throw new ChaptersServiceError('CHAPTER_DRAFT_NOT_FOUND', 'Chapter draft not found.', 404);
    }

    const validation = validateYouTubeChapters(draft.items, draft.videoDurationSec);
    if (!validation.valid) {
      throw new ChaptersServiceError(
        'CHAPTERS_VALIDATION_FAILED',
        'Cannot approve chapter draft while YouTube chapter validation rules fail.',
        422,
        { validation },
      );
    }

    const approved = await this.chaptersRepo.approveChapterDraft({
      workspaceId: actor.workspaceId,
      draftId,
      approvedByUserId: actor.userId,
      approvedDigest: draft.contentDigest,
      validation,
    });
    if (!approved) {
      throw new ChaptersServiceError('CHAPTER_DRAFT_NOT_FOUND', 'Chapter draft not found.', 404);
    }

    await this.auditRepo.append({
      workspaceId: actor.workspaceId,
      actorUserId: actor.userId,
      actorEmail: actor.userEmail,
      action: 'chapters.draft_approved',
      resourceType: 'video_chapter_draft',
      resourceId: draftId,
      ipAddress: actor.ipAddress,
      outcome: 'success',
      details: {
        version: approved.version,
        contentDigest: approved.contentDigest,
        chapterCount: approved.items.length,
      },
    });

    return approved;
  }

  async exportDraft(
    workspaceId: string,
    draftId: string,
  ): Promise<{
    draftId: string;
    title: string;
    status: ChapterDraftStatusDto;
    valid: boolean;
    plainText: string;
    youtubeDescriptionBlock: string;
    items: VideoChapterDraftDto['items'];
  }> {
    const draft = await this.chaptersRepo.getChapterDraftById(workspaceId, draftId);
    if (!draft) {
      throw new ChaptersServiceError('CHAPTER_DRAFT_NOT_FOUND', 'Chapter draft not found.', 404);
    }
    const validation = validateYouTubeChapters(draft.items, draft.videoDurationSec);
    const plainText = formatChaptersPlainText(draft.items);
    return {
      draftId: draft.id,
      title: draft.title,
      status: draft.status,
      valid: validation.valid,
      plainText,
      youtubeDescriptionBlock: plainText,
      items: draft.items,
    };
  }
}

function formatSrtTime(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000) % 1000;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function segmentsToSrt(segments: VideoTranscriptDto['segments']): string {
  return segments
    .map((seg, idx) => {
      const start = Math.max(0, Number(seg.startSec) || 0);
      const nextStart =
        idx < segments.length - 1 ? Math.max(start + 1, Number(segments[idx + 1].startSec) || 0) : start + 5;
      const end =
        typeof seg.endSec === 'number' && Number.isFinite(seg.endSec) && seg.endSec > start
          ? seg.endSec
          : nextStart;
      const text = String(seg.text ?? '').trim() || '...';
      return `${idx + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${text}`;
    })
    .join('\n\n');
}

function parseTimestampToSeconds(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, Math.floor(value));
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
      return Math.max(0, Math.floor(Number(trimmed)));
    }
    const parts = trimmed.split(':').map((p) => Number(p));
    if (parts.length === 2 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
      return Math.floor(parts[0] * 60 + parts[1]);
    }
    if (parts.length === 3 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
      return Math.floor(parts[0] * 3600 + parts[1] * 60 + parts[2]);
    }
  }
  return null;
}

/**
 * Maps JSON returned by `skills/yt-chapters/chapters.py --json` into the
 * service's ChapterItemInput array shape.
 */
export function mapToolkitChaptersJson(
  payload: unknown,
  videoDurationSec: number | null,
): ChapterItemInput[] {
  const rawList = Array.isArray(payload)
    ? payload
    : payload &&
        typeof payload === 'object' &&
        Array.isArray((payload as { chapters?: unknown[] }).chapters)
      ? (payload as { chapters: unknown[] }).chapters
      : [];

  const items: ChapterItemInput[] = [];
  for (let i = 0; i < rawList.length; i += 1) {
    const entry = rawList[i];
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;

    const startSec =
      parseTimestampToSeconds(
        rec.startSec ?? rec.start_sec ?? rec.start ?? rec.timestampSec ?? rec.t ?? rec.seconds ?? rec.timestamp,
      );
    if (startSec === null) continue;
    if (videoDurationSec && startSec >= videoDurationSec) continue;

    const rawTitle =
      rec.title ??
      rec.label ??
      rec.heading ??
      rec.topic ??
      rec.text ??
      (Array.isArray(rec.keywords) ? rec.keywords.filter((k) => typeof k === 'string').join(' / ') : '');
    const title = String(rawTitle ?? '').trim().slice(0, 100);
    if (!title) continue;

    const rawDescription = rec.description ?? rec.summary;
    items.push({
      startSec,
      title,
      description:
        typeof rawDescription === 'string' && rawDescription.trim()
          ? rawDescription.trim().slice(0, 400)
          : null,
      confidence:
        typeof rec.confidence === 'number' && Number.isFinite(rec.confidence)
          ? Math.max(0, Math.min(1, Number(rec.confidence)))
          : typeof rec.score === 'number' && Number.isFinite(rec.score)
            ? Math.max(0, Math.min(1, Number(rec.score)))
            : null,
      sourceRef: 'yt_chapters_toolkit',
    });
  }

  if (items.length === 0) {
    throw new ChaptersServiceError(
      'TOOLKIT_EMPTY_CHAPTERS_OUTPUT',
      'The yt-chapters toolkit script did not return any valid chapter markers.',
      502,
    );
  }

  items.sort((a, b) => a.startSec - b.startSec);
  const deduped: ChapterItemInput[] = [];
  for (const item of items) {
    if (deduped.length === 0 || item.startSec > deduped[deduped.length - 1].startSec) {
      deduped.push(item);
    }
  }
  return deduped;
}

export const chaptersService = new ChaptersService();
