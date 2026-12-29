import { auditRepository, type AuditRepository } from '../repositories/audit.repository.ts';
import {
  publishingRepository,
  type ListPackagesFilter,
  type PublishingRepository,
} from '../repositories/publishing.repository.ts';
import type {
  PublishingApprovalDecisionDto,
  PublishingCalendarResponseDto,
  PublishingContentTypeDto,
  PublishingExportFormatDto,
  PublishingExportResultDto,
  PublishingPackageDto,
  PublishingPackageStatusDto,
  PublishingPackageVersionDto,
  PublishingPreflightRunDto,
  PublishingScheduleDto,
  PublishingScheduleHistoryDto,
  PublishingScheduleStatusDto,
  PublishingVisibilityDto,
  UserRole,
} from '../types.ts';
import { buildPublishingPackageExport } from './export.ts';
import {
  assertExternalPublishingDisabled,
  EXTERNAL_PUBLISHING_DISABLED_CODE,
  ExternalPublishingDisabledError,
  INTERNAL_SCHEDULE_ONLY_NOTICE,
} from './guard.ts';
import {
  assertValidPackageTransition,
  computePackageContentDigest,
  detectPackageChanges,
  isApprovalCurrentlyValid,
  PublishingLifecycleError,
} from './lifecycle.ts';
import { assertPublishingPermission, PublishingPermissionError } from './permissions.ts';
import { validateIanaTimezone, validatePublishingPackage } from './validation.ts';

export class PublishingServiceError extends Error {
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

export interface PublishingActorContext {
  workspaceId: string;
  userId: string;
  userEmail: string;
  userRole: UserRole;
  ipAddress: string;
}

export interface CreatePackageInput {
  contentType?: PublishingContentTypeDto;
  title: string;
  description?: string;
  tags?: string[];
  visibility?: PublishingVisibilityDto;
  categoryId?: string | null;
  language?: string;
  intendedPublishAt?: string | null;
  timezone?: string;
  targetChannelId?: string | null;
  sourceYouTubeVideoId?: string | null;
  draftId?: string | null;
  scriptDraftId?: string | null;
  videoAssetId?: string | null;
  thumbnailAssetId?: string | null;
  chapterDraftId?: string | null;
  shortsCandidateId?: string | null;
  includeChapters?: boolean;
  internalNotes?: string | null;
}

export interface UpdatePackageInput {
  expectedVersion: number;
  contentType?: PublishingContentTypeDto;
  title?: string;
  description?: string;
  tags?: string[];
  visibility?: PublishingVisibilityDto;
  categoryId?: string | null;
  language?: string;
  intendedPublishAt?: string | null;
  timezone?: string;
  targetChannelId?: string | null;
  sourceYouTubeVideoId?: string | null;
  draftId?: string | null;
  scriptDraftId?: string | null;
  videoAssetId?: string | null;
  thumbnailAssetId?: string | null;
  chapterDraftId?: string | null;
  shortsCandidateId?: string | null;
  includeChapters?: boolean;
  internalNotes?: string | null;
  changeSummary?: string;
}

function normalizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = String(item ?? '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean.slice(0, 100));
  }
  return out;
}

function parseOptionalIsoDate(raw: string | null | undefined, fieldName: string): Date | null {
  if (!raw) return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new PublishingServiceError('INVALID_TIMESTAMP', `${fieldName} must be a valid ISO-8601 timestamp.`, 400);
  }
  return parsed;
}

function buildSnapshot(pkg: {
  contentType: string;
  title: string;
  description: string;
  tags: string[];
  visibility: string;
  categoryId: string | null;
  language: string;
  intendedPublishAt: string | null;
  timezone: string;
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
  internalNotes: string | null;
}): Record<string, unknown> {
  return { ...pkg };
}

function schedulesOverlap(
  a: { scheduledAtUtc: string; durationMinutes: number; targetChannelId: string | null },
  b: { scheduledAtUtc: string; durationMinutes: number; targetChannelId: string | null },
): boolean {
  // Only flag conflicts for the same channel (or both unassigned).
  if (a.targetChannelId !== b.targetChannelId) return false;
  const aStart = new Date(a.scheduledAtUtc).getTime();
  const aEnd = aStart + Math.max(15, a.durationMinutes) * 60_000;
  const bStart = new Date(b.scheduledAtUtc).getTime();
  const bEnd = bStart + Math.max(15, b.durationMinutes) * 60_000;
  return aStart < bEnd && bStart < aEnd;
}

export interface PublishingServiceDeps {
  repo?: PublishingRepository;
  auditRepo?: AuditRepository;
}

export class PublishingService {
  private readonly repo: PublishingRepository;
  private readonly auditRepo: AuditRepository;

  constructor(deps: PublishingServiceDeps = {}) {
    this.repo = deps.repo ?? publishingRepository;
    this.auditRepo = deps.auditRepo ?? auditRepository;
  }

  private async audit(
    actor: PublishingActorContext,
    action: string,
    resourceType: string,
    resourceId: string,
    outcome: 'success' | 'denied' | 'error',
    details: Record<string, string | number | boolean | null>,
  ): Promise<void> {
    await this.auditRepo.append({
      workspaceId: actor.workspaceId,
      actorUserId: actor.userId,
      actorEmail: actor.userEmail,
      action,
      resourceType,
      resourceId,
      ipAddress: actor.ipAddress,
      outcome,
      details,
    });
  }

  private async requirePackage(workspaceId: string, packageId: string): Promise<PublishingPackageDto> {
    const pkg = await this.repo.getPackageById(workspaceId, packageId);
    if (!pkg) {
      throw new PublishingServiceError('PACKAGE_NOT_FOUND', 'Publishing package was not found in this workspace.', 404);
    }
    return pkg;
  }

  // ============================================================================
  // Package CRUD & Versioning
  // ============================================================================

  async createPackage(actor: PublishingActorContext, input: CreatePackageInput): Promise<PublishingPackageDto> {
    assertPublishingPermission(actor.userRole, 'package:create');

    const title = String(input.title ?? '').trim();
    if (!title) {
      throw new PublishingServiceError('INVALID_TITLE', 'Publishing package title is required.', 400);
    }
    const timezone = input.timezone?.trim() || 'UTC';
    if (!validateIanaTimezone(timezone)) {
      throw new PublishingServiceError('INVALID_TIMEZONE', `Invalid IANA timezone "${timezone}".`, 400);
    }

    const contentType: PublishingContentTypeDto = input.contentType === 'SHORT' ? 'SHORT' : 'VIDEO';
    const visibility: PublishingVisibilityDto =
      input.visibility === 'PUBLIC' || input.visibility === 'UNLISTED' || input.visibility === 'PRIVATE'
        ? input.visibility
        : 'PRIVATE';
    const tags = normalizeTags(input.tags);
    const description = String(input.description ?? '');
    const intendedPublishAtDate = parseOptionalIsoDate(input.intendedPublishAt, 'intendedPublishAt');
    const language = (input.language?.trim() || 'en').toLowerCase().slice(0, 10);

    // Resolve referenced records so we never silently invent or link cross-workspace IDs
    const refs = await this.repo.resolveReferences(actor.workspaceId, {
      targetChannelId: input.targetChannelId ?? null,
      sourceYouTubeVideoId: input.sourceYouTubeVideoId ?? null,
      draftId: input.draftId ?? null,
      scriptDraftId: input.scriptDraftId ?? null,
      videoAssetId: input.videoAssetId ?? null,
      thumbnailAssetId: input.thumbnailAssetId ?? null,
      chapterDraftId: input.chapterDraftId ?? null,
      shortsCandidateId: input.shortsCandidateId ?? null,
    });

    const missingRefs: string[] = [];
    if (input.targetChannelId && !refs.summary.targetChannel) missingRefs.push('targetChannelId');
    if (input.sourceYouTubeVideoId && !refs.summary.sourceYouTubeVideo) missingRefs.push('sourceYouTubeVideoId');
    if (input.draftId && !refs.summary.draft) missingRefs.push('draftId');
    if (input.scriptDraftId && !refs.summary.scriptDraft) missingRefs.push('scriptDraftId');
    if (input.videoAssetId && !refs.summary.videoAsset) missingRefs.push('videoAssetId');
    if (input.thumbnailAssetId && !refs.summary.thumbnailAsset) missingRefs.push('thumbnailAssetId');
    if (input.chapterDraftId && !refs.summary.chapterDraft) missingRefs.push('chapterDraftId');
    if (input.shortsCandidateId && !refs.summary.shortsCandidate) missingRefs.push('shortsCandidateId');

    if (missingRefs.length > 0) {
      throw new PublishingServiceError(
        'REFERENCE_NOT_FOUND',
        `One or more linked resources were not found in this workspace: ${missingRefs.join(', ')}.`,
        404,
        { missingRefs },
      );
    }

    const digestPayload = {
      contentType,
      title,
      description,
      tags,
      visibility,
      categoryId: input.categoryId ? String(input.categoryId).trim() : null,
      language,
      targetChannelId: input.targetChannelId ?? null,
      sourceYouTubeVideoId: input.sourceYouTubeVideoId ?? null,
      draftId: input.draftId ?? null,
      draftVersionRef: refs.summary.draft?.currentVersionNumber ?? null,
      scriptDraftId: input.scriptDraftId ?? null,
      scriptDraftVersionRef: refs.summary.scriptDraft?.currentVersionNumber ?? null,
      videoAssetId: input.videoAssetId ?? null,
      thumbnailAssetId: input.thumbnailAssetId ?? null,
      chapterDraftId: input.chapterDraftId ?? null,
      chapterDraftVersionRef: refs.summary.chapterDraft?.version ?? null,
      shortsCandidateId: input.shortsCandidateId ?? null,
      shortsCandidateVersion: refs.summary.shortsCandidate?.version ?? null,
      includeChapters: Boolean(input.includeChapters || input.chapterDraftId),
    };

    const contentDigest = computePackageContentDigest(digestPayload);
    const snapshotJson = buildSnapshot({
      ...digestPayload,
      intendedPublishAt: intendedPublishAtDate ? intendedPublishAtDate.toISOString() : null,
      timezone,
      internalNotes: input.internalNotes ? String(input.internalNotes).trim() : null,
    });

    const created = await this.repo.createPackage({
      workspaceId: actor.workspaceId,
      ...digestPayload,
      intendedPublishAt: intendedPublishAtDate,
      timezone,
      contentDigest,
      internalNotes: input.internalNotes ? String(input.internalNotes).trim() : null,
      createdByUserId: actor.userId,
      snapshotJson,
    });

    await this.audit(actor, 'publishing.package_created', 'publishing_package', created.id, 'success', {
      version: created.version,
      contentType: created.contentType,
      hasChannel: Boolean(created.targetChannelId),
      hasVideoAsset: Boolean(created.videoAssetId),
    });

    return (await this.repo.getPackageById(actor.workspaceId, created.id)) ?? created;
  }

  async listPackages(
    actor: PublishingActorContext,
    filter: Omit<ListPackagesFilter, 'workspaceId'>,
  ): Promise<{ items: PublishingPackageDto[]; total: number }> {
    assertPublishingPermission(actor.userRole, 'package:read');
    return this.repo.listPackages({ workspaceId: actor.workspaceId, ...filter });
  }

  async getPackage(actor: PublishingActorContext, packageId: string): Promise<PublishingPackageDto> {
    assertPublishingPermission(actor.userRole, 'package:read');
    return this.requirePackage(actor.workspaceId, packageId);
  }

  async updatePackage(
    actor: PublishingActorContext,
    packageId: string,
    input: UpdatePackageInput,
  ): Promise<PublishingPackageDto> {
    assertPublishingPermission(actor.userRole, 'package:edit');

    if (typeof input.expectedVersion !== 'number' || !Number.isInteger(input.expectedVersion) || input.expectedVersion < 1) {
      throw new PublishingServiceError(
        'EXPECTED_VERSION_REQUIRED',
        'A valid integer expectedVersion is required for optimistic concurrency control.',
        400,
      );
    }

    const existing = await this.requirePackage(actor.workspaceId, packageId);
    if (existing.version !== input.expectedVersion) {
      throw new PublishingServiceError(
        'PACKAGE_VERSION_CONFLICT',
        `Publishing package was modified concurrently (expected v${input.expectedVersion}, current v${existing.version}). Reload before saving.`,
        409,
        { expectedVersion: input.expectedVersion, currentVersion: existing.version },
      );
    }

    const nextTimezone = input.timezone !== undefined ? input.timezone.trim() || 'UTC' : existing.timezone;
    if (!validateIanaTimezone(nextTimezone)) {
      throw new PublishingServiceError('INVALID_TIMEZONE', `Invalid IANA timezone "${nextTimezone}".`, 400);
    }

    const nextIntendedDate =
      input.intendedPublishAt !== undefined
        ? parseOptionalIsoDate(input.intendedPublishAt, 'intendedPublishAt')
        : existing.intendedPublishAt
          ? new Date(existing.intendedPublishAt)
          : null;

    const nextRefsInput = {
      targetChannelId:
        input.targetChannelId !== undefined ? input.targetChannelId : existing.targetChannelId,
      sourceYouTubeVideoId:
        input.sourceYouTubeVideoId !== undefined
          ? input.sourceYouTubeVideoId
          : existing.sourceYouTubeVideoId,
      draftId: input.draftId !== undefined ? input.draftId : existing.draftId,
      scriptDraftId: input.scriptDraftId !== undefined ? input.scriptDraftId : existing.scriptDraftId,
      videoAssetId: input.videoAssetId !== undefined ? input.videoAssetId : existing.videoAssetId,
      thumbnailAssetId:
        input.thumbnailAssetId !== undefined ? input.thumbnailAssetId : existing.thumbnailAssetId,
      chapterDraftId: input.chapterDraftId !== undefined ? input.chapterDraftId : existing.chapterDraftId,
      shortsCandidateId:
        input.shortsCandidateId !== undefined ? input.shortsCandidateId : existing.shortsCandidateId,
    };

    const resolvedRefs = await this.repo.resolveReferences(actor.workspaceId, nextRefsInput);
    const missingRefs: string[] = [];
    if (nextRefsInput.targetChannelId && !resolvedRefs.summary.targetChannel) missingRefs.push('targetChannelId');
    if (nextRefsInput.sourceYouTubeVideoId && !resolvedRefs.summary.sourceYouTubeVideo) missingRefs.push('sourceYouTubeVideoId');
    if (nextRefsInput.draftId && !resolvedRefs.summary.draft) missingRefs.push('draftId');
    if (nextRefsInput.scriptDraftId && !resolvedRefs.summary.scriptDraft) missingRefs.push('scriptDraftId');
    if (nextRefsInput.videoAssetId && !resolvedRefs.summary.videoAsset) missingRefs.push('videoAssetId');
    if (nextRefsInput.thumbnailAssetId && !resolvedRefs.summary.thumbnailAsset) missingRefs.push('thumbnailAssetId');
    if (nextRefsInput.chapterDraftId && !resolvedRefs.summary.chapterDraft) missingRefs.push('chapterDraftId');
    if (nextRefsInput.shortsCandidateId && !resolvedRefs.summary.shortsCandidate) missingRefs.push('shortsCandidateId');

    if (missingRefs.length > 0) {
      throw new PublishingServiceError(
        'REFERENCE_NOT_FOUND',
        `Linked resources not found in workspace: ${missingRefs.join(', ')}.`,
        404,
        { missingRefs },
      );
    }

    const nextPayload = {
      contentType: input.contentType ?? existing.contentType,
      title: input.title !== undefined ? String(input.title).trim() : existing.title,
      description: input.description !== undefined ? String(input.description) : existing.description,
      tags: input.tags !== undefined ? normalizeTags(input.tags) : existing.tags,
      visibility: input.visibility ?? existing.visibility,
      categoryId: input.categoryId !== undefined ? (input.categoryId ? String(input.categoryId).trim() : null) : existing.categoryId,
      language: input.language !== undefined ? input.language.trim().toLowerCase().slice(0, 10) : existing.language,
      targetChannelId: nextRefsInput.targetChannelId,
      sourceYouTubeVideoId: nextRefsInput.sourceYouTubeVideoId,
      draftId: nextRefsInput.draftId,
      draftVersionRef: resolvedRefs.summary.draft?.currentVersionNumber ?? null,
      scriptDraftId: nextRefsInput.scriptDraftId,
      scriptDraftVersionRef: resolvedRefs.summary.scriptDraft?.currentVersionNumber ?? null,
      videoAssetId: nextRefsInput.videoAssetId,
      thumbnailAssetId: nextRefsInput.thumbnailAssetId,
      chapterDraftId: nextRefsInput.chapterDraftId,
      chapterDraftVersionRef: resolvedRefs.summary.chapterDraft?.version ?? null,
      shortsCandidateId: nextRefsInput.shortsCandidateId,
      shortsCandidateVersion: resolvedRefs.summary.shortsCandidate?.version ?? null,
      includeChapters:
        input.includeChapters !== undefined ? Boolean(input.includeChapters) : existing.includeChapters,
      intendedPublishAt: nextIntendedDate ? nextIntendedDate.toISOString() : null,
      timezone: nextTimezone,
      internalNotes:
        input.internalNotes !== undefined
          ? input.internalNotes
            ? String(input.internalNotes).trim()
            : null
          : existing.internalNotes,
    };

    if (!nextPayload.title) {
      throw new PublishingServiceError('INVALID_TITLE', 'Publishing package title cannot be empty.', 400);
    }

    const prevPayload = {
      contentType: existing.contentType,
      title: existing.title,
      description: existing.description,
      tags: existing.tags,
      visibility: existing.visibility,
      categoryId: existing.categoryId,
      language: existing.language,
      targetChannelId: existing.targetChannelId,
      sourceYouTubeVideoId: existing.sourceYouTubeVideoId,
      draftId: existing.draftId,
      draftVersionRef: existing.draftVersionRef,
      scriptDraftId: existing.scriptDraftId,
      scriptDraftVersionRef: existing.scriptDraftVersionRef,
      videoAssetId: existing.videoAssetId,
      thumbnailAssetId: existing.thumbnailAssetId,
      chapterDraftId: existing.chapterDraftId,
      chapterDraftVersionRef: existing.chapterDraftVersionRef,
      shortsCandidateId: existing.shortsCandidateId,
      shortsCandidateVersion: existing.shortsCandidateVersion,
      includeChapters: existing.includeChapters,
      intendedPublishAt: existing.intendedPublishAt,
      timezone: existing.timezone,
      internalNotes: existing.internalNotes,
    };

    const diff = detectPackageChanges(prevPayload, nextPayload);
    const nextDigest = computePackageContentDigest(nextPayload);
    const nextVersion = existing.version + 1;

    const shouldInvalidate =
      diff.isSubstantiveChange &&
      (existing.hasValidApproval ||
        existing.status === 'APPROVED' ||
        existing.status === 'SCHEDULED' ||
        existing.status === 'READY_TO_PUBLISH' ||
        existing.status === 'IN_REVIEW' ||
        existing.latestReadinessStatus !== null);

    let nextStatus: PublishingPackageStatusDto = existing.status;
    if (diff.isSubstantiveChange) {
      if (
        existing.status === 'APPROVED' ||
        existing.status === 'SCHEDULED' ||
        existing.status === 'READY_TO_PUBLISH' ||
        existing.status === 'IN_REVIEW'
      ) {
        nextStatus = 'DRAFT';
      }
    }

    const invalidationReason = shouldInvalidate
      ? `Substantive fields changed in v${nextVersion}: ${diff.substantiveFields.join(', ')}. Renewed review and preflight are required.`
      : null;

    const updateRes = await this.repo.updatePackageWithOptimisticLock({
      workspaceId: actor.workspaceId,
      packageId,
      expectedVersion: input.expectedVersion,
      data: {
        ...nextPayload,
        intendedPublishAt: nextIntendedDate,
        status: nextStatus,
        version: nextVersion,
        contentDigest: nextDigest,
        ...(diff.isSubstantiveChange
          ? {
              approvedVersion: null,
              approvedDigest: null,
              approvalInvalidatedAt: existing.approvedVersion ? new Date() : existing.approvalInvalidatedAt ? new Date(existing.approvalInvalidatedAt) : null,
              approvalInvalidationNote: existing.approvedVersion ? invalidationReason : existing.approvalInvalidationNote,
              latestReadinessStatus: null,
              latestReadinessVersion: null,
            }
          : {}),
      },
      versionRecord: {
        version: nextVersion,
        contentDigest: nextDigest,
        snapshotJson: buildSnapshot(nextPayload),
        changedFields: diff.changedFields,
        isSubstantiveChange: diff.isSubstantiveChange,
        changeSummary:
          input.changeSummary?.trim() ||
          (diff.isSubstantiveChange
            ? `Updated substantive fields: ${diff.substantiveFields.join(', ')}`
            : `Updated non-substantive fields: ${diff.changedFields.join(', ') || 'none'}`),
        createdByUserId: actor.userId,
      },
    });

    if (!updateRes.ok) {
      if (updateRes.reason === 'version_conflict') {
        throw new PublishingServiceError(
          'PACKAGE_VERSION_CONFLICT',
          'Publishing package was modified concurrently. Reload before saving.',
          409,
        );
      }
      throw new PublishingServiceError('PACKAGE_NOT_FOUND', 'Publishing package not found.', 404);
    }

    if (diff.isSubstantiveChange) {
      const [invalidatedApprovals, invalidatedSchedules, staleRuns] = await Promise.all([
        this.repo.invalidateActiveApprovalsForPackage(
          actor.workspaceId,
          packageId,
          invalidationReason ?? `Invalidated by edit to v${nextVersion}`,
        ),
        this.repo.invalidateActiveSchedulesForPackage(
          actor.workspaceId,
          packageId,
          invalidationReason ?? `Schedule invalidated due to substantive edit to v${nextVersion}`,
          actor.userId,
        ),
        this.repo.markPreflightRunsStaleForPackage(actor.workspaceId, packageId),
      ]);

      if (invalidatedApprovals > 0) {
        await this.repo.createApprovalDecision({
          workspaceId: actor.workspaceId,
          packageId,
          packageVersion: nextVersion,
          contentDigest: nextDigest,
          decision: 'INVALIDATED',
          actorUserId: actor.userId,
          actorEmail: actor.userEmail,
          actorRole: actor.userRole,
          comment: invalidationReason,
          isCurrent: false,
        });
      }

      await this.audit(
        actor,
        invalidatedApprovals > 0 ? 'publishing.approval_invalidated_by_edit' : 'publishing.package_updated',
        'publishing_package',
        packageId,
        'success',
        {
          version: nextVersion,
          substantiveChange: true,
          invalidatedApprovals,
          invalidatedSchedules,
          stalePreflightRuns: staleRuns,
          changedFields: diff.changedFields.join(','),
        },
      );
    } else {
      await this.audit(actor, 'publishing.package_updated', 'publishing_package', packageId, 'success', {
        version: nextVersion,
        substantiveChange: false,
        changedFields: diff.changedFields.join(','),
      });
    }

    return (await this.repo.getPackageById(actor.workspaceId, packageId)) ?? updateRes.pkg;
  }

  async deletePackage(actor: PublishingActorContext, packageId: string): Promise<void> {
    assertPublishingPermission(actor.userRole, 'package:delete');
    await this.requirePackage(actor.workspaceId, packageId);
    const deleted = await this.repo.deletePackage(actor.workspaceId, packageId);
    if (!deleted) {
      throw new PublishingServiceError('PACKAGE_NOT_FOUND', 'Publishing package not found.', 404);
    }
    await this.audit(actor, 'publishing.package_deleted', 'publishing_package', packageId, 'success', {});
  }

  async getPackageHistory(
    actor: PublishingActorContext,
    packageId: string,
  ): Promise<PublishingPackageVersionDto[]> {
    assertPublishingPermission(actor.userRole, 'package:read');
    await this.requirePackage(actor.workspaceId, packageId);
    return this.repo.listPackageVersions(actor.workspaceId, packageId);
  }

  // ============================================================================
  // Approval Management (Explicit, Immutable, Version-Bound)
  // ============================================================================

  async submitForReview(
    actor: PublishingActorContext,
    packageId: string,
    comment?: string,
  ): Promise<PublishingPackageDto> {
    assertPublishingPermission(actor.userRole, 'package:submit_review');
    const pkg = await this.requirePackage(actor.workspaceId, packageId);
    assertValidPackageTransition(pkg.status, 'IN_REVIEW', 'Only draft or revised packages can be submitted for review.');

    await this.repo.transitionPackageStatus({
      workspaceId: actor.workspaceId,
      packageId,
      nextStatus: 'IN_REVIEW',
    });

    await this.repo.createApprovalDecision({
      workspaceId: actor.workspaceId,
      packageId,
      packageVersion: pkg.version,
      contentDigest: pkg.contentDigest,
      decision: 'SUBMITTED',
      actorUserId: actor.userId,
      actorEmail: actor.userEmail,
      actorRole: actor.userRole,
      comment: comment?.trim() || null,
      isCurrent: false,
    });

    await this.audit(actor, 'publishing.review_submitted', 'publishing_package', packageId, 'success', {
      version: pkg.version,
    });
    return this.requirePackage(actor.workspaceId, packageId);
  }

  async approvePackage(
    actor: PublishingActorContext,
    packageId: string,
    input: { comment?: string; expectedVersion?: number } = {},
  ): Promise<PublishingPackageDto> {
    assertPublishingPermission(actor.userRole, 'approval:approve');
    const pkg = await this.requirePackage(actor.workspaceId, packageId);

    if (input.expectedVersion !== undefined && input.expectedVersion !== pkg.version) {
      throw new PublishingServiceError(
        'PACKAGE_VERSION_CONFLICT',
        `Cannot approve stale version v${input.expectedVersion}; current version is v${pkg.version}.`,
        409,
        { expectedVersion: input.expectedVersion, currentVersion: pkg.version },
      );
    }

    assertValidPackageTransition(pkg.status, 'APPROVED', 'Package must be submitted for review before approval.');

    const now = new Date();
    await this.repo.createApprovalDecision({
      workspaceId: actor.workspaceId,
      packageId,
      packageVersion: pkg.version,
      contentDigest: pkg.contentDigest,
      decision: 'APPROVED',
      actorUserId: actor.userId,
      actorEmail: actor.userEmail,
      actorRole: actor.userRole,
      comment: input.comment?.trim() || null,
      isCurrent: true,
      clearPreviousCurrent: true,
    });

    await this.repo.transitionPackageStatus({
      workspaceId: actor.workspaceId,
      packageId,
      nextStatus: 'APPROVED',
      approvedVersion: pkg.version,
      approvedDigest: pkg.contentDigest,
      approvalInvalidatedAt: null,
      approvalInvalidationNote: null,
    });

    await this.audit(actor, 'publishing.package_approved', 'publishing_package', packageId, 'success', {
      version: pkg.version,
      approvedAt: now.toISOString(),
      approverRole: actor.userRole,
    });
    return this.requirePackage(actor.workspaceId, packageId);
  }

  async requestChanges(
    actor: PublishingActorContext,
    packageId: string,
    comment: string,
  ): Promise<PublishingPackageDto> {
    assertPublishingPermission(actor.userRole, 'approval:request_changes');
    const cleanComment = String(comment ?? '').trim();
    if (!cleanComment) {
      throw new PublishingServiceError(
        'COMMENT_REQUIRED',
        'Reviewer feedback comment is required when requesting changes.',
        400,
      );
    }

    const pkg = await this.requirePackage(actor.workspaceId, packageId);
    assertValidPackageTransition(pkg.status, 'CHANGES_REQUESTED');

    await this.repo.invalidateActiveApprovalsForPackage(
      actor.workspaceId,
      packageId,
      `Changes requested: ${cleanComment}`,
    );
    await this.repo.invalidateActiveSchedulesForPackage(
      actor.workspaceId,
      packageId,
      `Schedule invalidated because changes were requested.`,
      actor.userId,
    );

    await this.repo.createApprovalDecision({
      workspaceId: actor.workspaceId,
      packageId,
      packageVersion: pkg.version,
      contentDigest: pkg.contentDigest,
      decision: 'CHANGES_REQUESTED',
      actorUserId: actor.userId,
      actorEmail: actor.userEmail,
      actorRole: actor.userRole,
      comment: cleanComment,
      isCurrent: false,
      clearPreviousCurrent: true,
    });

    await this.repo.transitionPackageStatus({
      workspaceId: actor.workspaceId,
      packageId,
      nextStatus: 'CHANGES_REQUESTED',
      approvedVersion: null,
      approvedDigest: null,
      approvalInvalidatedAt: new Date(),
      approvalInvalidationNote: cleanComment,
    });

    await this.audit(actor, 'publishing.changes_requested', 'publishing_package', packageId, 'success', {
      version: pkg.version,
    });
    return this.requirePackage(actor.workspaceId, packageId);
  }

  async withdrawReview(
    actor: PublishingActorContext,
    packageId: string,
    comment?: string,
  ): Promise<PublishingPackageDto> {
    assertPublishingPermission(actor.userRole, 'package:withdraw_review');
    const pkg = await this.requirePackage(actor.workspaceId, packageId);
    if (pkg.status !== 'IN_REVIEW') {
      throw new PublishingLifecycleError(
        'INVALID_STATE_TRANSITION',
        `Cannot withdraw review when package status is "${pkg.status}".`,
        409,
      );
    }

    await this.repo.createApprovalDecision({
      workspaceId: actor.workspaceId,
      packageId,
      packageVersion: pkg.version,
      contentDigest: pkg.contentDigest,
      decision: 'WITHDRAWN',
      actorUserId: actor.userId,
      actorEmail: actor.userEmail,
      actorRole: actor.userRole,
      comment: comment?.trim() || null,
      isCurrent: false,
    });

    await this.repo.transitionPackageStatus({
      workspaceId: actor.workspaceId,
      packageId,
      nextStatus: 'DRAFT',
    });

    await this.audit(actor, 'publishing.review_withdrawn', 'publishing_package', packageId, 'success', {
      version: pkg.version,
    });
    return this.requirePackage(actor.workspaceId, packageId);
  }

  async cancelApproval(
    actor: PublishingActorContext,
    packageId: string,
    comment?: string,
  ): Promise<PublishingPackageDto> {
    assertPublishingPermission(actor.userRole, 'approval:cancel');
    const pkg = await this.requirePackage(actor.workspaceId, packageId);
    if (!pkg.hasValidApproval && pkg.status !== 'APPROVED' && pkg.status !== 'SCHEDULED' && pkg.status !== 'READY_TO_PUBLISH') {
      throw new PublishingLifecycleError(
        'NO_ACTIVE_APPROVAL',
        'This publishing package does not have an active approval to cancel.',
        409,
      );
    }

    const reason = comment?.trim() || 'Approval explicitly cancelled.';
    await this.repo.invalidateActiveApprovalsForPackage(actor.workspaceId, packageId, reason);
    await this.repo.invalidateActiveSchedulesForPackage(actor.workspaceId, packageId, reason, actor.userId);

    await this.repo.createApprovalDecision({
      workspaceId: actor.workspaceId,
      packageId,
      packageVersion: pkg.version,
      contentDigest: pkg.contentDigest,
      decision: 'CANCELLED',
      actorUserId: actor.userId,
      actorEmail: actor.userEmail,
      actorRole: actor.userRole,
      comment: reason,
      isCurrent: false,
      clearPreviousCurrent: true,
    });

    await this.repo.transitionPackageStatus({
      workspaceId: actor.workspaceId,
      packageId,
      nextStatus: 'DRAFT',
      approvedVersion: null,
      approvedDigest: null,
      approvalInvalidatedAt: new Date(),
      approvalInvalidationNote: reason,
    });

    await this.audit(actor, 'publishing.approval_cancelled', 'publishing_package', packageId, 'success', {
      version: pkg.version,
    });
    return this.requirePackage(actor.workspaceId, packageId);
  }

  async getPackageApprovals(
    actor: PublishingActorContext,
    packageId: string,
  ): Promise<PublishingApprovalDecisionDto[]> {
    assertPublishingPermission(actor.userRole, 'package:read');
    await this.requirePackage(actor.workspaceId, packageId);
    return this.repo.listApprovalsForPackage(actor.workspaceId, packageId);
  }

  async listPendingApprovals(actor: PublishingActorContext): Promise<PublishingPackageDto[]> {
    assertPublishingPermission(actor.userRole, 'package:read');
    return this.repo.listPendingApprovalPackages(actor.workspaceId);
  }

  async listApprovalHistory(actor: PublishingActorContext): Promise<PublishingApprovalDecisionDto[]> {
    assertPublishingPermission(actor.userRole, 'package:read');
    return this.repo.listApprovalHistory(actor.workspaceId);
  }

  // ============================================================================
  // Internal Scheduling & Calendar
  // ============================================================================

  async createSchedule(
    actor: PublishingActorContext,
    packageId: string,
    input: {
      scheduledAt: string;
      timezone?: string;
      durationMinutes?: number;
      notes?: string | null;
      allowConflict?: boolean;
    },
  ): Promise<{ schedule: PublishingScheduleDto; conflicts: PublishingScheduleDto[]; notice: string }> {
    assertPublishingPermission(actor.userRole, 'schedule:manage');
    const pkg = await this.requirePackage(actor.workspaceId, packageId);

    if (!isApprovalCurrentlyValid(pkg)) {
      throw new PublishingServiceError(
        'APPROVAL_REQUIRED_FOR_SCHEDULE',
        'Only packages with a valid approval for their current version can be scheduled internally.',
        409,
      );
    }

    const scheduledAtUtc = parseOptionalIsoDate(input.scheduledAt, 'scheduledAt');
    if (!scheduledAtUtc) {
      throw new PublishingServiceError('INVALID_TIMESTAMP', 'scheduledAt is required.', 400);
    }
    if (scheduledAtUtc.getTime() < Date.now() - 60_000) {
      throw new PublishingServiceError(
        'SCHEDULE_IN_PAST',
        'Cannot schedule a publishing package in the past.',
        400,
      );
    }

    const timezone = input.timezone?.trim() || pkg.timezone || 'UTC';
    if (!validateIanaTimezone(timezone)) {
      throw new PublishingServiceError('INVALID_TIMEZONE', `Invalid IANA timezone "${timezone}".`, 400);
    }
    const durationMinutes = Math.min(Math.max(15, Number(input.durationMinutes) || 30), 240);

    const existingActive = await this.repo.listSchedules({
      workspaceId: actor.workspaceId,
      status: 'SCHEDULED',
    });
    const candidate = {
      scheduledAtUtc: scheduledAtUtc.toISOString(),
      durationMinutes,
      targetChannelId: pkg.targetChannelId,
    };
    const conflicts = existingActive.filter((s) => s.packageId !== pkg.id && schedulesOverlap(candidate, s));

    if (conflicts.length > 0 && !input.allowConflict) {
      throw new PublishingServiceError(
        'SCHEDULE_CONFLICT',
        `Conflicts with ${conflicts.length} existing internal schedule(s) in the same time slot.`,
        409,
        { conflictingScheduleIds: conflicts.map((c) => c.id) },
      );
    }

    // Cancel any previous active schedule for the same package before creating the new slot
    const prevForPkg = existingActive.filter((s) => s.packageId === pkg.id);
    for (const prev of prevForPkg) {
      await this.repo.updateSchedule({
        workspaceId: actor.workspaceId,
        scheduleId: prev.id,
        status: 'RESCHEDULED',
        eventType: 'SCHEDULE_REPLACED',
        reason: 'Replaced by new internal schedule slot.',
        actorUserId: actor.userId,
      });
    }

    const schedule = await this.repo.createSchedule({
      workspaceId: actor.workspaceId,
      packageId,
      packageVersion: pkg.version,
      targetChannelId: pkg.targetChannelId,
      scheduledAtUtc,
      timezone,
      durationMinutes,
      notes: input.notes ? String(input.notes).trim() : null,
      actorUserId: actor.userId,
    });

    if (pkg.status === 'APPROVED') {
      await this.repo.transitionPackageStatus({
        workspaceId: actor.workspaceId,
        packageId,
        nextStatus: 'SCHEDULED',
      });
    }

    await this.audit(actor, 'publishing.schedule_created', 'publishing_schedule', schedule.id, 'success', {
      packageId,
      packageVersion: pkg.version,
      scheduledAtUtc: schedule.scheduledAtUtc,
      timezone: schedule.timezone,
      internalOnly: true,
    });

    return { schedule, conflicts, notice: INTERNAL_SCHEDULE_ONLY_NOTICE };
  }

  async listSchedules(
    actor: PublishingActorContext,
    filter: {
      status?: PublishingScheduleStatusDto;
      targetChannelId?: string;
      from?: string;
      to?: string;
    },
  ): Promise<PublishingScheduleDto[]> {
    assertPublishingPermission(actor.userRole, 'calendar:read');
    return this.repo.listSchedules({
      workspaceId: actor.workspaceId,
      status: filter.status,
      targetChannelId: filter.targetChannelId,
      fromUtc: filter.from ? parseOptionalIsoDate(filter.from, 'from') ?? undefined : undefined,
      toUtc: filter.to ? parseOptionalIsoDate(filter.to, 'to') ?? undefined : undefined,
    });
  }

  async getSchedule(
    actor: PublishingActorContext,
    scheduleId: string,
  ): Promise<{ schedule: PublishingScheduleDto; history: PublishingScheduleHistoryDto[] }> {
    assertPublishingPermission(actor.userRole, 'calendar:read');
    const found = await this.repo.getScheduleById(actor.workspaceId, scheduleId);
    if (!found) {
      throw new PublishingServiceError('SCHEDULE_NOT_FOUND', 'Schedule record not found.', 404);
    }
    return found;
  }

  async updateSchedule(
    actor: PublishingActorContext,
    scheduleId: string,
    input: {
      scheduledAt?: string;
      timezone?: string;
      durationMinutes?: number;
      notes?: string | null;
      reason?: string;
    },
  ): Promise<PublishingScheduleDto> {
    assertPublishingPermission(actor.userRole, 'schedule:manage');
    const existing = await this.repo.getScheduleById(actor.workspaceId, scheduleId);
    if (!existing) {
      throw new PublishingServiceError('SCHEDULE_NOT_FOUND', 'Schedule record not found.', 404);
    }

    const nextTimezone = input.timezone?.trim() || existing.schedule.timezone;
    if (!validateIanaTimezone(nextTimezone)) {
      throw new PublishingServiceError('INVALID_TIMEZONE', `Invalid IANA timezone "${nextTimezone}".`, 400);
    }

    const nextDate = input.scheduledAt
      ? parseOptionalIsoDate(input.scheduledAt, 'scheduledAt') ?? undefined
      : undefined;
    if (nextDate && nextDate.getTime() < Date.now() - 60_000) {
      throw new PublishingServiceError('SCHEDULE_IN_PAST', 'Cannot move schedule into the past.', 400);
    }

    const updated = await this.repo.updateSchedule({
      workspaceId: actor.workspaceId,
      scheduleId,
      scheduledAtUtc: nextDate,
      timezone: nextTimezone,
      durationMinutes: input.durationMinutes,
      notes: input.notes,
      eventType: 'SCHEDULE_UPDATED',
      reason: input.reason?.trim() || null,
      actorUserId: actor.userId,
    });
    if (!updated) {
      throw new PublishingServiceError('SCHEDULE_NOT_FOUND', 'Schedule record not found.', 404);
    }

    await this.audit(actor, 'publishing.schedule_updated', 'publishing_schedule', scheduleId, 'success', {
      scheduledAtUtc: updated.scheduledAtUtc,
      timezone: updated.timezone,
    });
    return updated;
  }

  async cancelSchedule(
    actor: PublishingActorContext,
    scheduleId: string,
    reason?: string,
  ): Promise<PublishingScheduleDto> {
    assertPublishingPermission(actor.userRole, 'schedule:manage');
    const found = await this.repo.getScheduleById(actor.workspaceId, scheduleId);
    if (!found) {
      throw new PublishingServiceError('SCHEDULE_NOT_FOUND', 'Schedule record not found.', 404);
    }

    const cancelled = await this.repo.updateSchedule({
      workspaceId: actor.workspaceId,
      scheduleId,
      status: 'CANCELLED',
      eventType: 'SCHEDULE_CANCELLED',
      reason: reason?.trim() || 'Schedule cancelled manually.',
      actorUserId: actor.userId,
    });
    if (!cancelled) {
      throw new PublishingServiceError('SCHEDULE_NOT_FOUND', 'Schedule record not found.', 404);
    }

    const pkg = await this.repo.getPackageById(actor.workspaceId, found.schedule.packageId);
    if (pkg && pkg.status === 'SCHEDULED' && pkg.hasValidApproval) {
      await this.repo.transitionPackageStatus({
        workspaceId: actor.workspaceId,
        packageId: pkg.id,
        nextStatus: 'APPROVED',
      });
    }

    await this.audit(actor, 'publishing.schedule_cancelled', 'publishing_schedule', scheduleId, 'success', {
      packageId: found.schedule.packageId,
    });
    return cancelled;
  }

  async reschedule(
    actor: PublishingActorContext,
    scheduleId: string,
    input: { scheduledAt: string; timezone?: string; durationMinutes?: number; reason?: string; allowConflict?: boolean },
  ): Promise<{ schedule: PublishingScheduleDto; notice: string }> {
    assertPublishingPermission(actor.userRole, 'schedule:manage');
    const found = await this.repo.getScheduleById(actor.workspaceId, scheduleId);
    if (!found) {
      throw new PublishingServiceError('SCHEDULE_NOT_FOUND', 'Schedule record not found.', 404);
    }

    const nextDate = parseOptionalIsoDate(input.scheduledAt, 'scheduledAt');
    if (!nextDate) {
      throw new PublishingServiceError('INVALID_TIMESTAMP', 'scheduledAt is required.', 400);
    }
    if (nextDate.getTime() < Date.now() - 60_000) {
      throw new PublishingServiceError('SCHEDULE_IN_PAST', 'Cannot reschedule into the past.', 400);
    }

    const nextTimezone = input.timezone?.trim() || found.schedule.timezone;
    if (!validateIanaTimezone(nextTimezone)) {
      throw new PublishingServiceError('INVALID_TIMEZONE', `Invalid IANA timezone "${nextTimezone}".`, 400);
    }
    const durationMinutes = Math.min(Math.max(15, Number(input.durationMinutes) || found.schedule.durationMinutes), 240);

    const active = await this.repo.listSchedules({ workspaceId: actor.workspaceId, status: 'SCHEDULED' });
    const conflicts = active.filter(
      (s) =>
        s.id !== scheduleId &&
        schedulesOverlap(
          { scheduledAtUtc: nextDate.toISOString(), durationMinutes, targetChannelId: found.schedule.targetChannelId },
          s,
        ),
    );
    if (conflicts.length > 0 && !input.allowConflict) {
      throw new PublishingServiceError(
        'SCHEDULE_CONFLICT',
        `Reschedule conflicts with ${conflicts.length} existing schedule(s).`,
        409,
        { conflictingScheduleIds: conflicts.map((c) => c.id) },
      );
    }

    const updated = await this.repo.updateSchedule({
      workspaceId: actor.workspaceId,
      scheduleId,
      scheduledAtUtc: nextDate,
      timezone: nextTimezone,
      durationMinutes,
      status: 'SCHEDULED',
      eventType: 'SCHEDULE_RESCHEDULED',
      reason: input.reason?.trim() || 'Rescheduled manually.',
      actorUserId: actor.userId,
    });
    if (!updated) {
      throw new PublishingServiceError('SCHEDULE_NOT_FOUND', 'Schedule record not found.', 404);
    }

    await this.audit(actor, 'publishing.schedule_rescheduled', 'publishing_schedule', scheduleId, 'success', {
      scheduledAtUtc: updated.scheduledAtUtc,
      timezone: updated.timezone,
    });
    return { schedule: updated, notice: INTERNAL_SCHEDULE_ONLY_NOTICE };
  }

  async getCalendar(
    actor: PublishingActorContext,
    input: { view?: string; from?: string; to?: string; timezone?: string; targetChannelId?: string },
  ): Promise<PublishingCalendarResponseDto> {
    assertPublishingPermission(actor.userRole, 'calendar:read');
    const view: 'month' | 'week' | 'agenda' =
      input.view === 'week' || input.view === 'agenda' ? input.view : 'month';
    const timezone = input.timezone && validateIanaTimezone(input.timezone) ? input.timezone : 'UTC';
    const now = new Date();
    const rangeStart = input.from ? parseOptionalIsoDate(input.from, 'from') ?? now : new Date(now.getTime() - 7 * 86_400_000);
    const defaultSpanDays = view === 'week' ? 7 : view === 'agenda' ? 60 : 35;
    const rangeEnd = input.to
      ? parseOptionalIsoDate(input.to, 'to') ?? new Date(rangeStart.getTime() + defaultSpanDays * 86_400_000)
      : new Date(rangeStart.getTime() + defaultSpanDays * 86_400_000);

    const [schedules, allPackages] = await Promise.all([
      this.repo.listSchedules({
        workspaceId: actor.workspaceId,
        targetChannelId: input.targetChannelId,
        fromUtc: rangeStart,
        toUtc: rangeEnd,
      }),
      this.repo.listPackages({
        workspaceId: actor.workspaceId,
        targetChannelId: input.targetChannelId,
        limit: 100,
      }),
    ]);

    const activeSchedules = schedules.filter((s) => s.status === 'SCHEDULED');
    const scheduledPkgIds = new Set(activeSchedules.map((s) => s.packageId));

    const conflicts: PublishingCalendarResponseDto['conflicts'] = [];
    for (let i = 0; i < activeSchedules.length; i += 1) {
      for (let j = i + 1; j < activeSchedules.length; j += 1) {
        if (schedulesOverlap(activeSchedules[i], activeSchedules[j])) {
          conflicts.push({
            scheduleIdA: activeSchedules[i].id,
            scheduleIdB: activeSchedules[j].id,
            scheduledAtUtc: activeSchedules[i].scheduledAtUtc,
            reason: 'Overlapping internal schedule slots for the same target channel.',
          });
        }
      }
    }

    return {
      view,
      timezone,
      rangeStartUtc: rangeStart.toISOString(),
      rangeEndUtc: rangeEnd.toISOString(),
      externalPublishingNotice: INTERNAL_SCHEDULE_ONLY_NOTICE,
      externalPublishingState: EXTERNAL_PUBLISHING_DISABLED_CODE,
      schedules,
      unscheduledApprovedPackages: allPackages.items.filter(
        (p) => p.hasValidApproval && !scheduledPkgIds.has(p.id),
      ),
      draftPackages: allPackages.items.filter(
        (p) => p.status === 'DRAFT' || p.status === 'CHANGES_REQUESTED' || p.status === 'IN_REVIEW',
      ),
      conflicts,
    };
  }

  // ============================================================================
  // Preflight Readiness & Validation
  // ============================================================================

  async runPreflight(
    actor: PublishingActorContext,
    packageId: string,
  ): Promise<{ run: PublishingPreflightRunDto; pkg: PublishingPackageDto }> {
    assertPublishingPermission(actor.userRole, 'preflight:run');
    const pkg = await this.requirePackage(actor.workspaceId, packageId);
    const refs = await this.repo.resolveReferences(actor.workspaceId, {
      targetChannelId: pkg.targetChannelId,
      sourceYouTubeVideoId: pkg.sourceYouTubeVideoId,
      draftId: pkg.draftId,
      scriptDraftId: pkg.scriptDraftId,
      videoAssetId: pkg.videoAssetId,
      thumbnailAssetId: pkg.thumbnailAssetId,
      chapterDraftId: pkg.chapterDraftId,
      shortsCandidateId: pkg.shortsCandidateId,
    });

    const evaluated = validatePublishingPackage(
      {
        id: pkg.id,
        contentType: pkg.contentType,
        version: pkg.version,
        title: pkg.title,
        description: pkg.description,
        tags: pkg.tags,
        visibility: pkg.visibility,
        targetChannelId: pkg.targetChannelId,
        sourceYouTubeVideoId: pkg.sourceYouTubeVideoId,
        videoAssetId: pkg.videoAssetId,
        thumbnailAssetId: pkg.thumbnailAssetId,
        chapterDraftId: pkg.chapterDraftId,
        shortsCandidateId: pkg.shortsCandidateId,
        includeChapters: pkg.includeChapters,
        contentDigest: pkg.contentDigest,
        approvedVersion: pkg.approvedVersion,
        approvedDigest: pkg.approvedDigest,
        approvalInvalidatedAt: pkg.approvalInvalidatedAt,
      },
      refs.validationRefs,
    );

    const run = await this.repo.createPreflightRun({
      workspaceId: actor.workspaceId,
      packageId: pkg.id,
      packageVersion: pkg.version,
      contentDigest: pkg.contentDigest,
      overallStatus: evaluated.overallStatus,
      blockingCount: evaluated.blockingCount,
      warningCount: evaluated.warningCount,
      unavailableCount: evaluated.unavailableCount,
      validCount: evaluated.validCount,
      summaryMessage: evaluated.summaryMessage,
      triggeredByUserId: actor.userId,
      checks: evaluated.checks,
    });

    if (
      evaluated.overallStatus === 'READY' &&
      (pkg.status === 'APPROVED' || pkg.status === 'SCHEDULED')
    ) {
      await this.repo.transitionPackageStatus({
        workspaceId: actor.workspaceId,
        packageId: pkg.id,
        nextStatus: 'READY_TO_PUBLISH',
      });
    }

    await this.audit(actor, 'publishing.preflight_executed', 'publishing_package', packageId, 'success', {
      runId: run.id,
      packageVersion: pkg.version,
      overallStatus: run.overallStatus,
      blockingCount: run.blockingCount,
    });

    const refreshed = await this.requirePackage(actor.workspaceId, packageId);
    return { run, pkg: refreshed };
  }

  async getLatestPreflight(
    actor: PublishingActorContext,
    packageId: string,
  ): Promise<PublishingPreflightRunDto | null> {
    assertPublishingPermission(actor.userRole, 'package:read');
    await this.requirePackage(actor.workspaceId, packageId);
    return this.repo.getLatestPreflightRun(actor.workspaceId, packageId);
  }

  async getPreflightHistory(
    actor: PublishingActorContext,
    packageId: string,
  ): Promise<PublishingPreflightRunDto[]> {
    assertPublishingPermission(actor.userRole, 'package:read');
    await this.requirePackage(actor.workspaceId, packageId);
    return this.repo.listPreflightRuns(actor.workspaceId, packageId);
  }

  // ============================================================================
  // Safe Local Export & Handoff
  // ============================================================================

  async exportPackage(
    actor: PublishingActorContext,
    packageId: string,
    format: PublishingExportFormatDto = 'json',
  ): Promise<PublishingExportResultDto> {
    assertPublishingPermission(actor.userRole, 'package:export');
    const pkg = await this.requirePackage(actor.workspaceId, packageId);
    const [latestPreflight, refs] = await Promise.all([
      this.repo.getLatestPreflightRun(actor.workspaceId, packageId),
      this.repo.resolveReferences(actor.workspaceId, {
        targetChannelId: pkg.targetChannelId,
        sourceYouTubeVideoId: pkg.sourceYouTubeVideoId,
        draftId: pkg.draftId,
        scriptDraftId: pkg.scriptDraftId,
        videoAssetId: pkg.videoAssetId,
        thumbnailAssetId: pkg.thumbnailAssetId,
        chapterDraftId: pkg.chapterDraftId,
        shortsCandidateId: pkg.shortsCandidateId,
      }),
    ]);

    const result = buildPublishingPackageExport({
      pkg,
      format,
      latestPreflight,
      activeSchedule: pkg.activeSchedule ?? null,
      chaptersFormattedText: refs.chaptersFormattedText,
    });

    await this.audit(actor, 'publishing.package_exported', 'publishing_package', packageId, 'success', {
      format,
      version: pkg.version,
    });
    return result;
  }

  // ============================================================================
  // Hard Non-Bypassable External Publishing Execution Guard
  // ============================================================================

  async attemptExternalPublish(
    actor: PublishingActorContext,
    packageId: string,
  ): Promise<never> {
    await this.audit(
      actor,
      'publishing.external_publish_blocked',
      'publishing_package',
      packageId,
      'denied',
      {
        reason: EXTERNAL_PUBLISHING_DISABLED_CODE,
        networkCallAttempted: false,
        queueJobEnqueued: false,
      },
    );
    assertExternalPublishingDisabled(`package:${packageId}`);
  }
}

export const publishingService = new PublishingService();
export { ExternalPublishingDisabledError, PublishingLifecycleError, PublishingPermissionError };
