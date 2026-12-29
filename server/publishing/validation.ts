import { validateYouTubeChapters } from '../chapters/chapters.service.ts';
import type {
  ChapterDraftStatusDto,
  MediaAssetStatusDto,
  PublishingCheckStatusDto,
  PublishingContentTypeDto,
  PublishingPreflightCheckDto,
  PublishingReadinessStatusDto,
  ShortsCandidateStatusDto,
} from '../types.ts';
import { EXTERNAL_PUBLISHING_DISABLED_CODE } from './guard.ts';
import { isApprovalCurrentlyValid } from './lifecycle.ts';

/**
 * Documented YouTube Data API v3 metadata constraints used by Phase 6 preflight.
 * Source: https://developers.google.com/youtube/v3/docs/videos#resource
 */
export const YOUTUBE_TITLE_MAX_CHARS = 100;
export const YOUTUBE_DESCRIPTION_MAX_BYTES = 5000;
export const YOUTUBE_TAGS_MAX_TOTAL_CHARS = 500;
export const YOUTUBE_SHORTS_MAX_DURATION_SEC = 180;
export const SUPPORTED_THUMBNAIL_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
]);

export interface ValidationTargetPackage {
  id: string;
  contentType: PublishingContentTypeDto;
  version: number;
  title: string;
  description: string;
  tags: string[];
  visibility: string;
  targetChannelId: string | null;
  sourceYouTubeVideoId: string | null;
  videoAssetId: string | null;
  thumbnailAssetId: string | null;
  chapterDraftId: string | null;
  shortsCandidateId: string | null;
  includeChapters: boolean;
  contentDigest: string;
  approvedVersion: number | null;
  approvedDigest: string | null;
  approvalInvalidatedAt: Date | string | null;
}

export interface ValidationResolvedReferences {
  targetChannel: {
    id: string;
    youtubeChannelId: string;
    title: string;
    connectionStatus: string;
  } | null;
  videoAsset: {
    id: string;
    title: string;
    status: MediaAssetStatusDto;
    mimeType: string;
    durationSec: number | null;
    width: number | null;
    height: number | null;
    aspectRatio: string | null;
    hasPendingOrFailedJobs?: boolean;
  } | null;
  thumbnailAsset: {
    id: string;
    title: string;
    status: MediaAssetStatusDto;
    mimeType: string;
    sizeBytes?: number;
  } | null;
  chapterDraft: {
    id: string;
    title: string;
    status: ChapterDraftStatusDto;
    version: number;
    youtubeVideoId: string | null;
    videoDurationSec: number | null;
    items: Array<{ startSec: number; title: string }>;
  } | null;
  shortsCandidate: {
    id: string;
    title: string;
    status: ShortsCandidateStatusDto;
    durationSec: number;
    aspectRatio: string;
    outputAssetId: string | null;
  } | null;
}

export function validateIanaTimezone(timezone: string): boolean {
  if (!timezone || typeof timezone !== 'string') return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

export function formatTimestampInTimezone(date: Date, timezone: string): string {
  const safeTz = validateIanaTimezone(timezone) ? timezone : 'UTC';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
    .format(date)
    .replace(', ', ' ');
}

export function computeYouTubeTagsTotalLength(tags: string[]): number {
  let total = 0;
  for (let i = 0; i < tags.length; i += 1) {
    const t = String(tags[i] ?? '').trim();
    if (!t) continue;
    // Per YouTube Data API v3 documentation: tags containing spaces count +2 quotes,
    // and commas separate tags.
    const quotedLen = /\s/.test(t) ? t.length + 2 : t.length;
    total += quotedLen + (i > 0 ? 1 : 0);
  }
  return total;
}

export function validatePublishingPackage(
  pkg: ValidationTargetPackage,
  refs: ValidationResolvedReferences,
  now = new Date(),
): {
  overallStatus: PublishingReadinessStatusDto;
  checks: PublishingPreflightCheckDto[];
  blockingCount: number;
  warningCount: number;
  unavailableCount: number;
  validCount: number;
  summaryMessage: string;
} {
  const checkedAt = now.toISOString();
  const checks: PublishingPreflightCheckDto[] = [];

  const pushCheck = (
    checkId: string,
    category: PublishingPreflightCheckDto['category'],
    status: PublishingCheckStatusDto,
    blocking: boolean,
    label: string,
    explanation: string,
    sourceRef: string | null = null,
    constraintSource: string | null = null,
  ) => {
    checks.push({
      checkId,
      category,
      status,
      blocking,
      label,
      explanation,
      sourceRef,
      constraintSource,
      checkedAt,
    });
  };

  // 1. Title check
  const trimmedTitle = String(pkg.title ?? '').trim();
  if (!trimmedTitle) {
    pushCheck(
      'metadata_title',
      'metadata',
      'INVALID',
      true,
      'Video Title',
      'A non-empty title is required.',
      `package:${pkg.id}`,
      `YouTube Data API v3 snippet.title (1–${YOUTUBE_TITLE_MAX_CHARS} chars)`,
    );
  } else if (trimmedTitle.length > YOUTUBE_TITLE_MAX_CHARS) {
    pushCheck(
      'metadata_title',
      'metadata',
      'INVALID',
      true,
      'Video Title',
      `Title length (${trimmedTitle.length} chars) exceeds the ${YOUTUBE_TITLE_MAX_CHARS}-character YouTube limit.`,
      `package:${pkg.id}`,
      `YouTube Data API v3 snippet.title (max ${YOUTUBE_TITLE_MAX_CHARS} chars)`,
    );
  } else {
    pushCheck(
      'metadata_title',
      'metadata',
      'VALID',
      true,
      'Video Title',
      `Title is present (${trimmedTitle.length}/${YOUTUBE_TITLE_MAX_CHARS} chars).`,
      `package:${pkg.id}`,
      `YouTube Data API v3 snippet.title (max ${YOUTUBE_TITLE_MAX_CHARS} chars)`,
    );
  }

  // 2. Description UTF-8 byte length check
  const descBytes = Buffer.byteLength(String(pkg.description ?? ''), 'utf8');
  if (descBytes > YOUTUBE_DESCRIPTION_MAX_BYTES) {
    pushCheck(
      'metadata_description',
      'metadata',
      'INVALID',
      true,
      'Description Length',
      `Description size (${descBytes} UTF-8 bytes) exceeds YouTube limit of ${YOUTUBE_DESCRIPTION_MAX_BYTES} bytes.`,
      `package:${pkg.id}`,
      `YouTube Data API v3 snippet.description (max ${YOUTUBE_DESCRIPTION_MAX_BYTES} bytes)`,
    );
  } else if (descBytes === 0) {
    pushCheck(
      'metadata_description',
      'metadata',
      'WARNING',
      false,
      'Description Length',
      'Description is empty. Adding a grounded description is recommended before handoff.',
      `package:${pkg.id}`,
      `YouTube Data API v3 snippet.description (max ${YOUTUBE_DESCRIPTION_MAX_BYTES} bytes)`,
    );
  } else {
    pushCheck(
      'metadata_description',
      'metadata',
      'VALID',
      true,
      'Description Length',
      `Description is valid (${descBytes}/${YOUTUBE_DESCRIPTION_MAX_BYTES} UTF-8 bytes).`,
      `package:${pkg.id}`,
      `YouTube Data API v3 snippet.description (max ${YOUTUBE_DESCRIPTION_MAX_BYTES} bytes)`,
    );
  }

  // 3. Tags total length check
  const tagsTotal = computeYouTubeTagsTotalLength(pkg.tags);
  if (tagsTotal > YOUTUBE_TAGS_MAX_TOTAL_CHARS) {
    pushCheck(
      'metadata_tags',
      'metadata',
      'INVALID',
      true,
      'Tags Constraints',
      `Total tags length (${tagsTotal} chars including commas/quotes) exceeds ${YOUTUBE_TAGS_MAX_TOTAL_CHARS}-character YouTube limit.`,
      `package:${pkg.id}`,
      `YouTube Data API v3 snippet.tags (max ${YOUTUBE_TAGS_MAX_TOTAL_CHARS} chars combined)`,
    );
  } else {
    pushCheck(
      'metadata_tags',
      'metadata',
      'VALID',
      false,
      'Tags Constraints',
      pkg.tags.length === 0
        ? 'No tags configured (optional).'
        : `${pkg.tags.length} tag(s) within limit (${tagsTotal}/${YOUTUBE_TAGS_MAX_TOTAL_CHARS} chars).`,
      `package:${pkg.id}`,
      `YouTube Data API v3 snippet.tags (max ${YOUTUBE_TAGS_MAX_TOTAL_CHARS} chars combined)`,
    );
  }

  // 4. Thumbnail check
  if (!pkg.thumbnailAssetId) {
    pushCheck(
      'media_thumbnail',
      'media',
      pkg.contentType === 'SHORT' ? 'NOT_APPLICABLE' : 'WARNING',
      false,
      'Thumbnail Asset',
      pkg.contentType === 'SHORT'
        ? 'Custom thumbnail is optional for Shorts packages.'
        : 'No thumbnail asset attached. Attach a JPEG or PNG thumbnail before final handoff.',
      null,
      'YouTube custom thumbnail guidelines (JPEG/PNG)',
    );
  } else if (!refs.thumbnailAsset) {
    pushCheck(
      'media_thumbnail',
      'media',
      'INVALID',
      true,
      'Thumbnail Asset',
      'Referenced thumbnail asset could not be found in this workspace.',
      `media:${pkg.thumbnailAssetId}`,
      'Workspace media reference integrity',
    );
  } else if (!SUPPORTED_THUMBNAIL_MIME_TYPES.has(refs.thumbnailAsset.mimeType.toLowerCase())) {
    pushCheck(
      'media_thumbnail',
      'media',
      'INVALID',
      true,
      'Thumbnail Asset',
      `Unsupported thumbnail media type "${refs.thumbnailAsset.mimeType}". Use JPEG or PNG.`,
      `media:${refs.thumbnailAsset.id}`,
      'YouTube thumbnails.set supported formats (JPEG/PNG)',
    );
  } else if (refs.thumbnailAsset.status !== 'COMPLETED' && refs.thumbnailAsset.status !== 'UPLOADED') {
    pushCheck(
      'media_thumbnail',
      'media',
      'INVALID',
      true,
      'Thumbnail Asset',
      `Thumbnail asset status is "${refs.thumbnailAsset.status}" and is not ready.`,
      `media:${refs.thumbnailAsset.id}`,
      'Phase 5 MediaAsset readiness',
    );
  } else {
    pushCheck(
      'media_thumbnail',
      'media',
      'VALID',
      true,
      'Thumbnail Asset',
      `Thumbnail "${refs.thumbnailAsset.title}" (${refs.thumbnailAsset.mimeType}) is ready.`,
      `media:${refs.thumbnailAsset.id}`,
      'YouTube thumbnails.set supported formats (JPEG/PNG)',
    );
  }

  // 5. Video asset availability & derivative processing status
  if (!pkg.videoAssetId) {
    pushCheck(
      'media_video_asset',
      'media',
      'UNAVAILABLE',
      true,
      'Video Media Asset',
      'No local video asset is linked to this publishing package yet.',
      null,
      'Phase 5 MediaAsset requirement',
    );
    pushCheck(
      'media_processing_status',
      'media',
      'UNAVAILABLE',
      false,
      'Derivative Processing Status',
      'Processing status cannot be evaluated until a video media asset is linked.',
      null,
      'Phase 5 ProcessingJob status',
    );
  } else if (!refs.videoAsset) {
    pushCheck(
      'media_video_asset',
      'media',
      'INVALID',
      true,
      'Video Media Asset',
      'Referenced video media asset was not found in this workspace.',
      `media:${pkg.videoAssetId}`,
      'Workspace media reference integrity',
    );
    pushCheck(
      'media_processing_status',
      'media',
      'UNAVAILABLE',
      true,
      'Derivative Processing Status',
      'Referenced media asset is missing; derivative completion cannot be confirmed.',
      `media:${pkg.videoAssetId}`,
      'Phase 5 ProcessingJob status',
    );
  } else if (refs.videoAsset.status === 'FAILED' || refs.videoAsset.status === 'CANCELLED') {
    pushCheck(
      'media_video_asset',
      'media',
      'INVALID',
      true,
      'Video Media Asset',
      `Video media asset "${refs.videoAsset.title}" is in terminal status "${refs.videoAsset.status}".`,
      `media:${refs.videoAsset.id}`,
      'Phase 5 MediaAsset readiness',
    );
    pushCheck(
      'media_processing_status',
      'media',
      'INVALID',
      true,
      'Derivative Processing Status',
      'Latest media processing failed or was cancelled.',
      `media:${refs.videoAsset.id}`,
      'Phase 5 ProcessingJob status',
    );
  } else if (refs.videoAsset.status !== 'COMPLETED' && refs.videoAsset.status !== 'UPLOADED') {
    pushCheck(
      'media_video_asset',
      'media',
      'INVALID',
      true,
      'Video Media Asset',
      `Video media asset "${refs.videoAsset.title}" is still "${refs.videoAsset.status}".`,
      `media:${refs.videoAsset.id}`,
      'Phase 5 MediaAsset readiness',
    );
    pushCheck(
      'media_processing_status',
      'media',
      'INVALID',
      true,
      'Derivative Processing Status',
      'Wait for background media processing jobs to complete before readiness.',
      `media:${refs.videoAsset.id}`,
      'Phase 5 ProcessingJob status',
    );
  } else {
    pushCheck(
      'media_video_asset',
      'media',
      'VALID',
      true,
      'Video Media Asset',
      `Video asset "${refs.videoAsset.title}" (${refs.videoAsset.mimeType}) is available.`,
      `media:${refs.videoAsset.id}`,
      'Phase 5 MediaAsset readiness',
    );
    pushCheck(
      'media_processing_status',
      'media',
      refs.videoAsset.hasPendingOrFailedJobs ? 'WARNING' : 'VALID',
      false,
      'Derivative Processing Status',
      refs.videoAsset.hasPendingOrFailedJobs
        ? 'Source asset is available, but one or more derivative jobs are pending or failed.'
        : 'All linked media processing checks are clean.',
      `media:${refs.videoAsset.id}`,
      'Phase 5 ProcessingJob status',
    );
  }

  // 6. Chapters validity (reuses Phase 5 deterministic validator)
  if (!pkg.includeChapters && !pkg.chapterDraftId) {
    pushCheck(
      'chapters_validity',
      'chapters',
      'NOT_APPLICABLE',
      false,
      'Chapters Compliance',
      'Chapters are not included in this publishing package.',
      null,
      'YouTube Chapter Marker Rules',
    );
  } else if (!pkg.chapterDraftId || !refs.chapterDraft) {
    pushCheck(
      'chapters_validity',
      'chapters',
      'INVALID',
      true,
      'Chapters Compliance',
      'Chapters were enabled on this package, but no valid chapter draft is linked.',
      pkg.chapterDraftId ? `chapterDraft:${pkg.chapterDraftId}` : null,
      'YouTube Chapter Marker Rules',
    );
  } else {
    const duration = refs.videoAsset?.durationSec ?? refs.chapterDraft.videoDurationSec;
    const chapterValidation = validateYouTubeChapters(refs.chapterDraft.items, duration);
    if (!chapterValidation.valid) {
      pushCheck(
        'chapters_validity',
        'chapters',
        'INVALID',
        true,
        'Chapters Compliance',
        `Chapter draft "${refs.chapterDraft.title}" failed validation: ${chapterValidation.issues
          .map((i) => i.message)
          .join(' ')}`,
        `chapterDraft:${refs.chapterDraft.id}`,
        'YouTube Chapter Marker Rules (00:00 start, >=3 chapters, >=10s spacing)',
      );
    } else if (refs.chapterDraft.status !== 'APPROVED') {
      pushCheck(
        'chapters_validity',
        'chapters',
        'WARNING',
        false,
        'Chapters Compliance',
        `Chapters pass format rules but draft status is "${refs.chapterDraft.status}" rather than APPROVED.`,
        `chapterDraft:${refs.chapterDraft.id}`,
        'Phase 5 ChapterDraft approval workflow',
      );
    } else {
      pushCheck(
        'chapters_validity',
        'chapters',
        'VALID',
        true,
        'Chapters Compliance',
        `Chapter draft "${refs.chapterDraft.title}" (${refs.chapterDraft.items.length} chapters) is valid and approved.`,
        `chapterDraft:${refs.chapterDraft.id}`,
        'YouTube Chapter Marker Rules (00:00 start, >=3 chapters, >=10s spacing)',
      );
    }
  }

  // 7. Shorts constraints (duration & aspect ratio)
  if (pkg.contentType !== 'SHORT') {
    pushCheck(
      'shorts_constraints',
      'shorts',
      'NOT_APPLICABLE',
      false,
      'Shorts Format Constraints',
      'Standard video package — Shorts duration and 9:16 constraints do not apply.',
      null,
      'YouTube Shorts format specification',
    );
  } else {
    const candidate = refs.shortsCandidate;
    const asset = refs.videoAsset;
    const durationSec = asset?.durationSec ?? candidate?.durationSec ?? null;
    const aspectRatio = asset?.aspectRatio ?? candidate?.aspectRatio ?? null;
    const isVertical =
      (asset?.width && asset?.height ? asset.height > asset.width : false) ||
      aspectRatio === '9:16';

    if (durationSec === null) {
      pushCheck(
        'shorts_constraints',
        'shorts',
        'UNAVAILABLE',
        true,
        'Shorts Format Constraints',
        'Duration and aspect ratio cannot be verified without a probed media asset or Shorts candidate.',
        candidate ? `shorts:${candidate.id}` : null,
        `YouTube Shorts specification (vertical 9:16, <=${YOUTUBE_SHORTS_MAX_DURATION_SEC}s)`,
      );
    } else if (durationSec > YOUTUBE_SHORTS_MAX_DURATION_SEC) {
      pushCheck(
        'shorts_constraints',
        'shorts',
        'INVALID',
        true,
        'Shorts Format Constraints',
        `Duration (${Math.round(durationSec)}s) exceeds the ${YOUTUBE_SHORTS_MAX_DURATION_SEC}s YouTube Shorts limit.`,
        candidate ? `shorts:${candidate.id}` : `media:${asset?.id}`,
        `YouTube Shorts specification (max ${YOUTUBE_SHORTS_MAX_DURATION_SEC}s)`,
      );
    } else if (!isVertical) {
      pushCheck(
        'shorts_constraints',
        'shorts',
        'INVALID',
        true,
        'Shorts Format Constraints',
        `Aspect ratio (${aspectRatio ?? 'unknown'}) is not vertical (9:16 required for Shorts).`,
        candidate ? `shorts:${candidate.id}` : `media:${asset?.id}`,
        'YouTube Shorts specification (vertical 9:16)',
      );
    } else {
      pushCheck(
        'shorts_constraints',
        'shorts',
        'VALID',
        true,
        'Shorts Format Constraints',
        `Shorts constraints satisfied (${Math.round(durationSec)}s, ${aspectRatio ?? 'vertical'}).`,
        candidate ? `shorts:${candidate.id}` : `media:${asset?.id}`,
        `YouTube Shorts specification (vertical 9:16, <=${YOUTUBE_SHORTS_MAX_DURATION_SEC}s)`,
      );
    }
  }

  // 8. Target channel association
  if (!pkg.targetChannelId) {
    pushCheck(
      'target_channel',
      'channel',
      'WARNING',
      false,
      'Target Channel Reference',
      'No target channel is assigned. Internal planning is allowed, but select a channel reference before external handoff.',
      null,
      'Phase 2 YouTubeChannel association',
    );
  } else if (!refs.targetChannel) {
    pushCheck(
      'target_channel',
      'channel',
      'INVALID',
      true,
      'Target Channel Reference',
      'Referenced target channel was not found in this workspace.',
      `channel:${pkg.targetChannelId}`,
      'Workspace channel integrity',
    );
  } else if (refs.targetChannel.connectionStatus !== 'CONNECTED') {
    pushCheck(
      'target_channel',
      'channel',
      'WARNING',
      false,
      'Target Channel Reference',
      `Channel "${refs.targetChannel.title}" is currently "${refs.targetChannel.connectionStatus}".`,
      `channel:${refs.targetChannel.id}`,
      'Phase 2 YouTubeChannel connection status',
    );
  } else {
    pushCheck(
      'target_channel',
      'channel',
      'VALID',
      false,
      'Target Channel Reference',
      `Linked to local channel reference "${refs.targetChannel.title}".`,
      `channel:${refs.targetChannel.id}`,
      'Phase 2 YouTubeChannel reference (read-only)',
    );
  }

  // 9. Content consistency
  const consistencyIssues: string[] = [];
  if (pkg.contentType === 'VIDEO' && pkg.shortsCandidateId) {
    consistencyIssues.push('Standard VIDEO package links a Shorts candidate.');
  }
  if (
    refs.chapterDraft?.youtubeVideoId &&
    pkg.sourceYouTubeVideoId &&
    refs.chapterDraft.youtubeVideoId !== pkg.sourceYouTubeVideoId
  ) {
    consistencyIssues.push('Chapter draft references a different source YouTube video.');
  }
  pushCheck(
    'content_consistency',
    'metadata',
    consistencyIssues.length > 0 ? 'WARNING' : 'VALID',
    false,
    'Content Reference Consistency',
    consistencyIssues.length > 0
      ? consistencyIssues.join(' ')
      : 'All linked content references are consistent with the package type.',
    `package:${pkg.id}`,
    'Internal reference integrity',
  );

  // 10. Approval status & version match
  const approvalValid = isApprovalCurrentlyValid(pkg);
  if (!approvalValid) {
    const stale = Boolean(pkg.approvedVersion && pkg.approvedVersion !== pkg.version);
    pushCheck(
      'approval_status',
      'approval',
      'INVALID',
      true,
      'Version-Bound Approval',
      stale
        ? `Approval from v${pkg.approvedVersion} is stale because the package is now v${pkg.version}. Explicit re-approval is required.`
        : 'No valid approval exists for the current package version and content digest.',
      `package:${pkg.id}@v${pkg.version}`,
      'Phase 6 strict approval policy',
    );
  } else {
    pushCheck(
      'approval_status',
      'approval',
      'VALID',
      true,
      'Version-Bound Approval',
      `Explicit approval is valid for current version v${pkg.version}.`,
      `package:${pkg.id}@v${pkg.version}`,
      'Phase 6 strict approval policy',
    );
  }

  // 11. External publishing execution guard check (always explicit)
  pushCheck(
    'external_publishing_guard',
    'safety',
    'VALID',
    false,
    'External Publishing Guard',
    `External YouTube publishing is hard-disabled (${EXTERNAL_PUBLISHING_DISABLED_CODE}). Local export and internal scheduling only.`,
    `guard:${EXTERNAL_PUBLISHING_DISABLED_CODE}`,
    'Phase 6 safety boundary',
  );

  const blockingInvalid = checks.some((c) => c.blocking && c.status === 'INVALID');
  const blockingUnavailable = checks.some((c) => c.blocking && c.status === 'UNAVAILABLE');
  const approvalCheck = checks.find((c) => c.checkId === 'approval_status');
  const nonApprovalBlockingInvalid = checks.some(
    (c) => c.checkId !== 'approval_status' && c.blocking && c.status === 'INVALID',
  );
  const hasWarnings = checks.some((c) => c.status === 'WARNING');

  let overallStatus: PublishingReadinessStatusDto;
  let summaryMessage: string;

  if (nonApprovalBlockingInvalid) {
    overallStatus = 'BLOCKED';
    summaryMessage = 'Package has blocking validation errors that must be resolved.';
  } else if (blockingUnavailable) {
    overallStatus = 'UNAVAILABLE';
    summaryMessage = 'One or more required source references or media checks are unavailable.';
  } else if (approvalCheck?.status === 'INVALID' || blockingInvalid) {
    overallStatus = 'NEEDS_REVIEW';
    summaryMessage = 'Technical metadata checks pass, but explicit approval for the current version is required.';
  } else if (hasWarnings) {
    overallStatus = 'WARNING';
    summaryMessage = 'Package is valid with non-blocking warnings. External publishing remains disabled.';
  } else {
    overallStatus = 'READY';
    summaryMessage = 'All internal preflight checks passed. Ready for local export/handoff (external publishing disabled).';
  }

  return {
    overallStatus,
    checks,
    blockingCount: checks.filter((c) => c.blocking && (c.status === 'INVALID' || c.status === 'UNAVAILABLE')).length,
    warningCount: checks.filter((c) => c.status === 'WARNING').length,
    unavailableCount: checks.filter((c) => c.status === 'UNAVAILABLE').length,
    validCount: checks.filter((c) => c.status === 'VALID').length,
    summaryMessage,
  };
}
