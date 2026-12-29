import crypto from 'node:crypto';
import type { PublishingPackageStatusDto } from '../types.ts';

export class PublishingLifecycleError extends Error {
  readonly code: string;
  readonly httpStatus: number;
  readonly details?: Record<string, unknown>;

  constructor(code: string, message: string, httpStatus = 409, details?: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.httpStatus = httpStatus;
    this.details = details;
  }
}

/**
 * Explicit internal state machine transitions for PublishingPackage.
 * Note: There is intentionally NO `PUBLISHED_EXTERNAL` state in Phase 6,
 * and `EXTERNAL_PUBLISHING_DISABLED` has NO outbound transition that executes publishing.
 */
export const ALLOWED_PACKAGE_TRANSITIONS: Readonly<
  Record<PublishingPackageStatusDto, ReadonlySet<PublishingPackageStatusDto>>
> = {
  DRAFT: new Set<PublishingPackageStatusDto>(['IN_REVIEW', 'CANCELLED', 'ARCHIVED']),
  IN_REVIEW: new Set<PublishingPackageStatusDto>([
    'DRAFT',
    'CHANGES_REQUESTED',
    'APPROVED',
    'CANCELLED',
  ]),
  CHANGES_REQUESTED: new Set<PublishingPackageStatusDto>(['DRAFT', 'IN_REVIEW', 'CANCELLED', 'ARCHIVED']),
  APPROVED: new Set<PublishingPackageStatusDto>([
    'DRAFT',
    'IN_REVIEW',
    'CHANGES_REQUESTED',
    'SCHEDULED',
    'READY_TO_PUBLISH',
    'CANCELLED',
    'ARCHIVED',
  ]),
  SCHEDULED: new Set<PublishingPackageStatusDto>([
    'DRAFT',
    'IN_REVIEW',
    'CHANGES_REQUESTED',
    'APPROVED',
    'READY_TO_PUBLISH',
    'CANCELLED',
    'ARCHIVED',
  ]),
  READY_TO_PUBLISH: new Set<PublishingPackageStatusDto>([
    'DRAFT',
    'IN_REVIEW',
    'CHANGES_REQUESTED',
    'APPROVED',
    'SCHEDULED',
    'EXTERNAL_PUBLISHING_DISABLED',
    'CANCELLED',
    'ARCHIVED',
  ]),
  EXTERNAL_PUBLISHING_DISABLED: new Set<PublishingPackageStatusDto>([
    'DRAFT',
    'READY_TO_PUBLISH',
    'ARCHIVED',
  ]),
  CANCELLED: new Set<PublishingPackageStatusDto>(['DRAFT', 'ARCHIVED']),
  ARCHIVED: new Set<PublishingPackageStatusDto>(['DRAFT']),
};

export function canTransitionPackageStatus(
  from: PublishingPackageStatusDto,
  to: PublishingPackageStatusDto,
): boolean {
  if (from === to) return true;
  const allowed = ALLOWED_PACKAGE_TRANSITIONS[from];
  return Boolean(allowed && allowed.has(to));
}

export function assertValidPackageTransition(
  from: PublishingPackageStatusDto,
  to: PublishingPackageStatusDto,
  reason?: string,
): void {
  if (!canTransitionPackageStatus(from, to)) {
    throw new PublishingLifecycleError(
      'INVALID_STATE_TRANSITION',
      `Cannot transition publishing package from "${from}" to "${to}".${reason ? ` ${reason}` : ''}`,
      409,
      { from, to },
    );
  }
}

/**
 * Substantive fields directly affect published metadata, media, structure, or target destination.
 * Editing ANY substantive field increments version and invalidates prior approvals,
 * active internal schedules, and prior preflight readiness evaluations.
 */
export const SUBSTANTIVE_PACKAGE_FIELDS = [
  'contentType',
  'title',
  'description',
  'tags',
  'visibility',
  'categoryId',
  'language',
  'targetChannelId',
  'sourceYouTubeVideoId',
  'draftId',
  'draftVersionRef',
  'scriptDraftId',
  'scriptDraftVersionRef',
  'videoAssetId',
  'thumbnailAssetId',
  'chapterDraftId',
  'chapterDraftVersionRef',
  'shortsCandidateId',
  'shortsCandidateVersion',
  'includeChapters',
] as const;

export const NON_SUBSTANTIVE_PACKAGE_FIELDS = [
  'internalNotes',
  'intendedPublishAt',
  'timezone',
] as const;

export type PackageDigestPayload = {
  contentType: string;
  title: string;
  description: string;
  tags: string[];
  visibility: string;
  categoryId: string | null;
  language: string;
  targetChannelId: string | null;
  sourceYouTubeVideoId: string | null;
  draftId: string | null;
  draftVersionRef: number | null;
  scriptDraftId: string | null;
  scriptDraftVersionRef: number | null;
  videoAssetId: string | null;
  thumbnailAssetId: string | null;
  chapterDraftId: string | null;
  chapterDraftVersionRef: number | null;
  shortsCandidateId: string | null;
  shortsCandidateVersion: number | null;
  includeChapters: boolean;
  intendedPublishAt?: string | null;
  timezone?: string;
  internalNotes?: string | null;
};

function normalizeTagList(tags: string[] | undefined | null): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const tag of tags) {
    const clean = String(tag ?? '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(clean);
  }
  return normalized;
}

export function computePackageContentDigest(payload: PackageDigestPayload): string {
  const canonical = {
    contentType: String(payload.contentType ?? 'VIDEO'),
    title: String(payload.title ?? '').trim(),
    description: String(payload.description ?? '').trim(),
    tags: normalizeTagList(payload.tags),
    visibility: String(payload.visibility ?? 'PRIVATE'),
    categoryId: payload.categoryId ? String(payload.categoryId).trim() : null,
    language: String(payload.language ?? 'en').trim().toLowerCase(),
    targetChannelId: payload.targetChannelId ?? null,
    sourceYouTubeVideoId: payload.sourceYouTubeVideoId ?? null,
    draftId: payload.draftId ?? null,
    draftVersionRef: payload.draftVersionRef ?? null,
    scriptDraftId: payload.scriptDraftId ?? null,
    scriptDraftVersionRef: payload.scriptDraftVersionRef ?? null,
    videoAssetId: payload.videoAssetId ?? null,
    thumbnailAssetId: payload.thumbnailAssetId ?? null,
    chapterDraftId: payload.chapterDraftId ?? null,
    chapterDraftVersionRef: payload.chapterDraftVersionRef ?? null,
    shortsCandidateId: payload.shortsCandidateId ?? null,
    shortsCandidateVersion: payload.shortsCandidateVersion ?? null,
    includeChapters: Boolean(payload.includeChapters),
  };
  return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

export function detectPackageChanges(
  previous: PackageDigestPayload,
  next: PackageDigestPayload,
): {
  changedFields: string[];
  substantiveFields: string[];
  isSubstantiveChange: boolean;
  hasAnyChange: boolean;
} {
  const changedFields: string[] = [];
  const substantiveFields: string[] = [];

  const prevTags = JSON.stringify(normalizeTagList(previous.tags));
  const nextTags = JSON.stringify(normalizeTagList(next.tags));

  for (const field of SUBSTANTIVE_PACKAGE_FIELDS) {
    let changed = false;
    if (field === 'tags') {
      changed = prevTags !== nextTags;
    } else if (field === 'title' || field === 'description') {
      changed = String(previous[field] ?? '').trim() !== String(next[field] ?? '').trim();
    } else {
      changed = (previous[field] ?? null) !== (next[field] ?? null);
    }
    if (changed) {
      changedFields.push(field);
      substantiveFields.push(field);
    }
  }

  for (const field of NON_SUBSTANTIVE_PACKAGE_FIELDS) {
    const prevVal = previous[field] ?? null;
    const nextVal = next[field] ?? null;
    if (prevVal !== nextVal) {
      changedFields.push(field);
    }
  }

  return {
    changedFields,
    substantiveFields,
    isSubstantiveChange: substantiveFields.length > 0,
    hasAnyChange: changedFields.length > 0,
  };
}

export function isApprovalCurrentlyValid(pkg: {
  approvedVersion: number | null;
  approvedDigest: string | null;
  version: number;
  contentDigest: string;
  approvalInvalidatedAt: Date | string | null;
}): boolean {
  if (!pkg.approvedVersion || !pkg.approvedDigest) return false;
  if (pkg.approvalInvalidatedAt) return false;
  return pkg.approvedVersion === pkg.version && pkg.approvedDigest === pkg.contentDigest;
}
