import type {
  Prisma,
  PublishingApprovalDecision,
  PublishingApprovalDecisionType,
  PublishingCheckStatus,
  PublishingContentType,
  PublishingPackage,
  PublishingPackageStatus,
  PublishingPackageVersion,
  PublishingPreflightCheck,
  PublishingPreflightRun,
  PublishingReadinessStatus,
  PublishingSchedule,
  PublishingScheduleHistory,
  PublishingScheduleStatus,
  PublishingVisibility,
  WorkspaceRole,
} from '@prisma/client';
import { prisma } from '../db/prisma.ts';
import { formatChaptersPlainText } from './chapters.repository.ts';
import { EXTERNAL_PUBLISHING_DISABLED_CODE } from '../publishing/guard.ts';
import { isApprovalCurrentlyValid } from '../publishing/lifecycle.ts';
import { formatTimestampInTimezone } from '../publishing/validation.ts';
import type { ValidationResolvedReferences } from '../publishing/validation.ts';
import type {
  ChapterDraftStatusDto,
  ContentDraftStatusDto,
  ContentDraftTypeDto,
  MediaAssetStatusDto,
  PublishingApprovalDecisionDto,
  PublishingApprovalDecisionTypeDto,
  PublishingCheckStatusDto,
  PublishingContentTypeDto,
  PublishingPackageDto,
  PublishingPackageReferencesSummaryDto,
  PublishingPackageStatusDto,
  PublishingPackageVersionDto,
  PublishingPreflightCheckDto,
  PublishingPreflightRunDto,
  PublishingReadinessStatusDto,
  PublishingScheduleDto,
  PublishingScheduleHistoryDto,
  PublishingScheduleStatusDto,
  PublishingVisibilityDto,
  ShortsCandidateStatusDto,
  UserRole,
} from '../types.ts';

export interface CreatePackageRecordInput {
  workspaceId: string;
  contentType: PublishingContentTypeDto;
  title: string;
  description: string;
  tags: string[];
  visibility: PublishingVisibilityDto;
  categoryId: string | null;
  language: string;
  intendedPublishAt: Date | null;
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
  contentDigest: string;
  internalNotes: string | null;
  createdByUserId: string;
  snapshotJson: Record<string, unknown>;
}

export interface UpdatePackageRecordInput {
  workspaceId: string;
  packageId: string;
  expectedVersion: number;
  data: {
    contentType?: PublishingContentTypeDto;
    status?: PublishingPackageStatusDto;
    version: number;
    title?: string;
    description?: string;
    tags?: string[];
    visibility?: PublishingVisibilityDto;
    categoryId?: string | null;
    language?: string;
    intendedPublishAt?: Date | null;
    timezone?: string;
    targetChannelId?: string | null;
    sourceYouTubeVideoId?: string | null;
    draftId?: string | null;
    draftVersionRef?: number | null;
    scriptDraftId?: string | null;
    scriptDraftVersionRef?: number | null;
    videoAssetId?: string | null;
    thumbnailAssetId?: string | null;
    chapterDraftId?: string | null;
    chapterDraftVersionRef?: number | null;
    shortsCandidateId?: string | null;
    shortsCandidateVersion?: number | null;
    includeChapters?: boolean;
    contentDigest: string;
    approvedVersion?: number | null;
    approvedDigest?: string | null;
    approvalInvalidatedAt?: Date | null;
    approvalInvalidationNote?: string | null;
    latestReadinessStatus?: PublishingReadinessStatusDto | null;
    latestReadinessVersion?: number | null;
    internalNotes?: string | null;
    archivedAt?: Date | null;
  };
  versionRecord: {
    version: number;
    contentDigest: string;
    snapshotJson: Record<string, unknown>;
    changedFields: string[];
    isSubstantiveChange: boolean;
    changeSummary: string | null;
    createdByUserId: string;
  };
}

export interface ListPackagesFilter {
  workspaceId: string;
  status?: PublishingPackageStatusDto;
  contentType?: PublishingContentTypeDto;
  targetChannelId?: string;
  search?: string;
  includeArchived?: boolean;
  limit?: number;
  offset?: number;
}

export interface ResolvedPackageReferencesBundle {
  summary: PublishingPackageReferencesSummaryDto;
  validationRefs: ValidationResolvedReferences;
  chaptersFormattedText: string | null;
}

export type PublishingPackageWithRefs = PublishingPackage;

function mapScheduleRow(
  row: PublishingSchedule & {
    package?: { title: string; status: PublishingPackageStatus; contentType: PublishingContentType } | null;
    targetChannel?: { title: string } | null;
  },
): PublishingScheduleDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    packageId: row.packageId,
    packageTitle: row.package?.title,
    packageStatus: row.package?.status as PublishingPackageStatusDto | undefined,
    packageContentType: row.package?.contentType as PublishingContentTypeDto | undefined,
    packageVersion: row.packageVersion,
    targetChannelId: row.targetChannelId ?? null,
    targetChannelTitle: row.targetChannel?.title ?? null,
    scheduledAtUtc: row.scheduledAtUtc.toISOString(),
    scheduledAtLocal: formatTimestampInTimezone(row.scheduledAtUtc, row.timezone),
    timezone: row.timezone,
    durationMinutes: row.durationMinutes,
    status: row.status as PublishingScheduleStatusDto,
    notes: row.notes ?? null,
    invalidationReason: row.invalidationReason ?? null,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapScheduleHistoryRow(row: PublishingScheduleHistory): PublishingScheduleHistoryDto {
  return {
    id: row.id,
    scheduleId: row.scheduleId,
    packageId: row.packageId,
    eventType: row.eventType,
    previousScheduledAtUtc: row.previousScheduledAtUtc ? row.previousScheduledAtUtc.toISOString() : null,
    newScheduledAtUtc: row.newScheduledAtUtc ? row.newScheduledAtUtc.toISOString() : null,
    previousTimezone: row.previousTimezone ?? null,
    newTimezone: row.newTimezone ?? null,
    previousStatus: (row.previousStatus as PublishingScheduleStatusDto) ?? null,
    newStatus: row.newStatus as PublishingScheduleStatusDto,
    reason: row.reason ?? null,
    actorUserId: row.actorUserId,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapPackageRow(
  row: PublishingPackage,
  references?: PublishingPackageReferencesSummaryDto,
  activeSchedule?: PublishingScheduleDto | null,
): PublishingPackageDto {
  const validApproval = isApprovalCurrentlyValid({
    approvedVersion: row.approvedVersion,
    approvedDigest: row.approvedDigest,
    version: row.version,
    contentDigest: row.contentDigest,
    approvalInvalidatedAt: row.approvalInvalidatedAt,
  });
  const staleApproval = Boolean(
    (row.approvedVersion && row.approvedVersion !== row.version) ||
      (row.approvedDigest && row.approvedDigest !== row.contentDigest) ||
      row.approvalInvalidatedAt,
  );
  const isReadinessStale = Boolean(
    row.latestReadinessStatus &&
      row.latestReadinessVersion !== null &&
      row.latestReadinessVersion !== row.version,
  );

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    contentType: row.contentType as PublishingContentTypeDto,
    status: row.status as PublishingPackageStatusDto,
    version: row.version,
    title: row.title,
    description: row.description,
    tags: Array.isArray(row.tags) ? row.tags : [],
    visibility: row.visibility as PublishingVisibilityDto,
    categoryId: row.categoryId ?? null,
    language: row.language,
    intendedPublishAt: row.intendedPublishAt ? row.intendedPublishAt.toISOString() : null,
    timezone: row.timezone,
    targetChannelId: row.targetChannelId ?? null,
    sourceYouTubeVideoId: row.sourceYouTubeVideoId ?? null,
    draftId: row.draftId ?? null,
    draftVersionRef: row.draftVersionRef ?? null,
    scriptDraftId: row.scriptDraftId ?? null,
    scriptDraftVersionRef: row.scriptDraftVersionRef ?? null,
    videoAssetId: row.videoAssetId ?? null,
    thumbnailAssetId: row.thumbnailAssetId ?? null,
    chapterDraftId: row.chapterDraftId ?? null,
    chapterDraftVersionRef: row.chapterDraftVersionRef ?? null,
    shortsCandidateId: row.shortsCandidateId ?? null,
    shortsCandidateVersion: row.shortsCandidateVersion ?? null,
    includeChapters: row.includeChapters,
    contentDigest: row.contentDigest,
    approvedVersion: row.approvedVersion ?? null,
    approvedDigest: row.approvedDigest ?? null,
    hasValidApproval: validApproval,
    isApprovalStale: !validApproval && staleApproval,
    approvalInvalidatedAt: row.approvalInvalidatedAt ? row.approvalInvalidatedAt.toISOString() : null,
    approvalInvalidationNote: row.approvalInvalidationNote ?? null,
    latestReadinessStatus: (row.latestReadinessStatus as PublishingReadinessStatusDto) ?? null,
    latestReadinessVersion: row.latestReadinessVersion ?? null,
    isReadinessStale,
    externalPublishingState: EXTERNAL_PUBLISHING_DISABLED_CODE,
    internalNotes: row.internalNotes ?? null,
    createdByUserId: row.createdByUserId,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    ...(references ? { references } : {}),
    ...(activeSchedule !== undefined ? { activeSchedule } : {}),
  };
}

function mapVersionRow(row: PublishingPackageVersion): PublishingPackageVersionDto {
  return {
    id: row.id,
    packageId: row.packageId,
    version: row.version,
    contentDigest: row.contentDigest,
    snapshot:
      row.snapshotJson && typeof row.snapshotJson === 'object'
        ? (row.snapshotJson as Record<string, unknown>)
        : {},
    changedFields: Array.isArray(row.changedFields) ? row.changedFields : [],
    isSubstantiveChange: row.isSubstantiveChange,
    changeSummary: row.changeSummary ?? null,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapApprovalRow(
  row: PublishingApprovalDecision & { package?: { title: string } | null },
): PublishingApprovalDecisionDto {
  return {
    id: row.id,
    packageId: row.packageId,
    packageTitle: row.package?.title,
    packageVersion: row.packageVersion,
    contentDigest: row.contentDigest,
    decision: row.decision as PublishingApprovalDecisionTypeDto,
    actorUserId: row.actorUserId,
    actorEmail: row.actorEmail,
    actorRole: row.actorRole as UserRole,
    comment: row.comment ?? null,
    isCurrent: row.isCurrent,
    invalidatedAt: row.invalidatedAt ? row.invalidatedAt.toISOString() : null,
    invalidationReason: row.invalidationReason ?? null,
    decidedAt: row.decidedAt.toISOString(),
  };
}

function mapPreflightRow(
  row: PublishingPreflightRun & { checks: PublishingPreflightCheck[] },
): PublishingPreflightRunDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    packageId: row.packageId,
    packageVersion: row.packageVersion,
    contentDigest: row.contentDigest,
    overallStatus: row.overallStatus as PublishingReadinessStatusDto,
    isStale: row.isStale,
    blockingCount: row.blockingCount,
    warningCount: row.warningCount,
    unavailableCount: row.unavailableCount,
    validCount: row.validCount,
    summaryMessage: row.summaryMessage,
    triggeredByUserId: row.triggeredByUserId,
    checkedAt: row.checkedAt.toISOString(),
    checks: row.checks.map((c) => ({
      id: c.id,
      checkId: c.checkId,
      category: c.category as PublishingPreflightCheckDto['category'],
      status: c.status as PublishingCheckStatusDto,
      blocking: c.blocking,
      label: c.label,
      explanation: c.explanation,
      sourceRef: c.sourceRef ?? null,
      constraintSource: c.constraintSource ?? null,
      checkedAt: c.checkedAt.toISOString(),
    })),
  };
}

export class PublishingRepository {
  async resolveReferences(
    workspaceId: string,
    refs: {
      targetChannelId: string | null;
      sourceYouTubeVideoId: string | null;
      draftId: string | null;
      scriptDraftId: string | null;
      videoAssetId: string | null;
      thumbnailAssetId: string | null;
      chapterDraftId: string | null;
      shortsCandidateId: string | null;
    },
  ): Promise<ResolvedPackageReferencesBundle> {
    const [
      targetChannel,
      sourceYouTubeVideo,
      draft,
      scriptDraft,
      videoAsset,
      thumbnailAsset,
      chapterDraft,
      shortsCandidate,
      pendingOrFailedJobsCount,
    ] = await Promise.all([
      refs.targetChannelId
        ? prisma.youTubeChannel.findFirst({
            where: { id: refs.targetChannelId, workspaceId },
            select: { id: true, youtubeChannelId: true, title: true, connectionStatus: true },
          })
        : null,
      refs.sourceYouTubeVideoId
        ? prisma.youTubeVideo.findFirst({
            where: { id: refs.sourceYouTubeVideoId, workspaceId },
            select: { id: true, youtubeVideoId: true, title: true },
          })
        : null,
      refs.draftId
        ? prisma.contentDraft.findFirst({
            where: { id: refs.draftId, workspaceId },
            select: { id: true, title: true, type: true, status: true, currentVersionNumber: true },
          })
        : null,
      refs.scriptDraftId
        ? prisma.contentDraft.findFirst({
            where: { id: refs.scriptDraftId, workspaceId },
            select: { id: true, title: true, status: true, currentVersionNumber: true },
          })
        : null,
      refs.videoAssetId
        ? prisma.mediaAsset.findFirst({
            where: { id: refs.videoAssetId, workspaceId },
            select: {
              id: true,
              title: true,
              status: true,
              mimeType: true,
              durationSec: true,
              width: true,
              height: true,
              aspectRatio: true,
            },
          })
        : null,
      refs.thumbnailAssetId
        ? prisma.mediaAsset.findFirst({
            where: { id: refs.thumbnailAssetId, workspaceId },
            select: {
              id: true,
              title: true,
              status: true,
              mimeType: true,
              width: true,
              height: true,
              sizeBytes: true,
            },
          })
        : null,
      refs.chapterDraftId
        ? prisma.videoChapterDraft.findFirst({
            where: { id: refs.chapterDraftId, workspaceId },
            include: { items: { orderBy: { position: 'asc' } } },
          })
        : null,
      refs.shortsCandidateId
        ? prisma.shortsCandidate.findFirst({
            where: { id: refs.shortsCandidateId, workspaceId },
            select: {
              id: true,
              title: true,
              status: true,
              durationSec: true,
              aspectRatio: true,
              version: true,
              outputAssetId: true,
            },
          })
        : null,
      refs.videoAssetId
        ? prisma.processingJob.count({
            where: {
              workspaceId,
              mediaAssetId: refs.videoAssetId,
              status: { in: ['QUEUED', 'PROCESSING', 'FAILED'] },
            },
          })
        : 0,
    ]);

    const summary: PublishingPackageReferencesSummaryDto = {
      targetChannel: targetChannel
        ? {
            id: targetChannel.id,
            youtubeChannelId: targetChannel.youtubeChannelId,
            title: targetChannel.title,
            connectionStatus: targetChannel.connectionStatus,
          }
        : null,
      sourceYouTubeVideo: sourceYouTubeVideo ?? null,
      draft: draft
        ? {
            id: draft.id,
            title: draft.title,
            type: draft.type as ContentDraftTypeDto,
            status: draft.status as ContentDraftStatusDto,
            currentVersionNumber: draft.currentVersionNumber,
          }
        : null,
      scriptDraft: scriptDraft
        ? {
            id: scriptDraft.id,
            title: scriptDraft.title,
            status: scriptDraft.status as ContentDraftStatusDto,
            currentVersionNumber: scriptDraft.currentVersionNumber,
          }
        : null,
      videoAsset: videoAsset
        ? {
            id: videoAsset.id,
            title: videoAsset.title,
            status: videoAsset.status as MediaAssetStatusDto,
            mimeType: videoAsset.mimeType,
            durationSec: videoAsset.durationSec ?? null,
            aspectRatio: videoAsset.aspectRatio ?? null,
          }
        : null,
      thumbnailAsset: thumbnailAsset
        ? {
            id: thumbnailAsset.id,
            title: thumbnailAsset.title,
            status: thumbnailAsset.status as MediaAssetStatusDto,
            mimeType: thumbnailAsset.mimeType,
            width: thumbnailAsset.width ?? null,
            height: thumbnailAsset.height ?? null,
          }
        : null,
      chapterDraft: chapterDraft
        ? {
            id: chapterDraft.id,
            title: chapterDraft.title,
            status: chapterDraft.status as ChapterDraftStatusDto,
            version: chapterDraft.version,
            itemCount: chapterDraft.items.length,
          }
        : null,
      shortsCandidate: shortsCandidate
        ? {
            id: shortsCandidate.id,
            title: shortsCandidate.title,
            status: shortsCandidate.status as ShortsCandidateStatusDto,
            durationSec: shortsCandidate.durationSec,
            aspectRatio: shortsCandidate.aspectRatio,
            version: shortsCandidate.version,
          }
        : null,
    };

    const validationRefs: ValidationResolvedReferences = {
      targetChannel: summary.targetChannel,
      videoAsset: videoAsset
        ? {
            id: videoAsset.id,
            title: videoAsset.title,
            status: videoAsset.status as MediaAssetStatusDto,
            mimeType: videoAsset.mimeType,
            durationSec: videoAsset.durationSec ?? null,
            width: videoAsset.width ?? null,
            height: videoAsset.height ?? null,
            aspectRatio: videoAsset.aspectRatio ?? null,
            hasPendingOrFailedJobs: pendingOrFailedJobsCount > 0,
          }
        : null,
      thumbnailAsset: thumbnailAsset
        ? {
            id: thumbnailAsset.id,
            title: thumbnailAsset.title,
            status: thumbnailAsset.status as MediaAssetStatusDto,
            mimeType: thumbnailAsset.mimeType,
            sizeBytes: Number(thumbnailAsset.sizeBytes),
          }
        : null,
      chapterDraft: chapterDraft
        ? {
            id: chapterDraft.id,
            title: chapterDraft.title,
            status: chapterDraft.status as ChapterDraftStatusDto,
            version: chapterDraft.version,
            youtubeVideoId: chapterDraft.youtubeVideoId ?? null,
            videoDurationSec: chapterDraft.videoDurationSec ?? null,
            items: chapterDraft.items.map((item) => ({ startSec: item.startSec, title: item.title })),
          }
        : null,
      shortsCandidate: shortsCandidate
        ? {
            id: shortsCandidate.id,
            title: shortsCandidate.title,
            status: shortsCandidate.status as ShortsCandidateStatusDto,
            durationSec: shortsCandidate.durationSec,
            aspectRatio: shortsCandidate.aspectRatio,
            outputAssetId: shortsCandidate.outputAssetId ?? null,
          }
        : null,
    };

    const chaptersFormattedText = chapterDraft
      ? formatChaptersPlainText(chapterDraft.items)
      : null;

    return { summary, validationRefs, chaptersFormattedText };
  }

  async createPackage(input: CreatePackageRecordInput): Promise<PublishingPackageDto> {
    const created = await prisma.$transaction(async (tx) => {
      const pkg = await tx.publishingPackage.create({
        data: {
          workspaceId: input.workspaceId,
          contentType: input.contentType as PublishingContentType,
          status: 'DRAFT',
          version: 1,
          title: input.title,
          description: input.description,
          tags: input.tags,
          visibility: input.visibility as PublishingVisibility,
          categoryId: input.categoryId,
          language: input.language,
          intendedPublishAt: input.intendedPublishAt,
          timezone: input.timezone,
          targetChannelId: input.targetChannelId,
          sourceYouTubeVideoId: input.sourceYouTubeVideoId,
          draftId: input.draftId,
          draftVersionRef: input.draftVersionRef,
          scriptDraftId: input.scriptDraftId,
          scriptDraftVersionRef: input.scriptDraftVersionRef,
          videoAssetId: input.videoAssetId,
          thumbnailAssetId: input.thumbnailAssetId,
          chapterDraftId: input.chapterDraftId,
          chapterDraftVersionRef: input.chapterDraftVersionRef,
          shortsCandidateId: input.shortsCandidateId,
          shortsCandidateVersion: input.shortsCandidateVersion,
          includeChapters: input.includeChapters,
          contentDigest: input.contentDigest,
          externalPublishingState: EXTERNAL_PUBLISHING_DISABLED_CODE,
          internalNotes: input.internalNotes,
          createdByUserId: input.createdByUserId,
        },
      });

      await tx.publishingPackageVersion.create({
        data: {
          workspaceId: input.workspaceId,
          packageId: pkg.id,
          version: 1,
          contentDigest: input.contentDigest,
          snapshotJson: input.snapshotJson as Prisma.InputJsonValue,
          changedFields: ['created'],
          isSubstantiveChange: true,
          changeSummary: 'Initial publishing package created.',
          createdByUserId: input.createdByUserId,
        },
      });

      return pkg;
    });

    return mapPackageRow(created);
  }

  async getPackageById(workspaceId: string, packageId: string): Promise<PublishingPackageDto | null> {
    const row = await prisma.publishingPackage.findFirst({
      where: { id: packageId, workspaceId },
    });
    if (!row) return null;

    const [refs, activeScheduleRow] = await Promise.all([
      this.resolveReferences(workspaceId, {
        targetChannelId: row.targetChannelId,
        sourceYouTubeVideoId: row.sourceYouTubeVideoId,
        draftId: row.draftId,
        scriptDraftId: row.scriptDraftId,
        videoAssetId: row.videoAssetId,
        thumbnailAssetId: row.thumbnailAssetId,
        chapterDraftId: row.chapterDraftId,
        shortsCandidateId: row.shortsCandidateId,
      }),
      prisma.publishingSchedule.findFirst({
        where: { workspaceId, packageId: row.id, status: 'SCHEDULED' },
        orderBy: { createdAt: 'desc' },
        include: {
          package: { select: { title: true, status: true, contentType: true } },
          targetChannel: { select: { title: true } },
        },
      }),
    ]);

    return mapPackageRow(row, refs.summary, activeScheduleRow ? mapScheduleRow(activeScheduleRow) : null);
  }

  async listPackages(filter: ListPackagesFilter): Promise<{ items: PublishingPackageDto[]; total: number }> {
    const where: Prisma.PublishingPackageWhereInput = {
      workspaceId: filter.workspaceId,
      ...(filter.status ? { status: filter.status as PublishingPackageStatus } : {}),
      ...(filter.contentType ? { contentType: filter.contentType as PublishingContentType } : {}),
      ...(filter.targetChannelId ? { targetChannelId: filter.targetChannelId } : {}),
      ...(!filter.includeArchived && !filter.status ? { status: { not: 'ARCHIVED' } } : {}),
      ...(filter.search
        ? {
            OR: [
              { title: { contains: filter.search, mode: 'insensitive' } },
              { description: { contains: filter.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const limit = Math.min(Math.max(1, filter.limit ?? 50), 100);
    const offset = Math.max(0, filter.offset ?? 0);

    const [rows, total] = await Promise.all([
      prisma.publishingPackage.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      prisma.publishingPackage.count({ where }),
    ]);

    return { items: rows.map((r) => mapPackageRow(r)), total };
  }

  async updatePackageWithOptimisticLock(
    input: UpdatePackageRecordInput,
  ): Promise<{ ok: true; pkg: PublishingPackageDto } | { ok: false; reason: 'not_found' | 'version_conflict' }> {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.publishingPackage.findFirst({
        where: { id: input.packageId, workspaceId: input.workspaceId },
      });
      if (!existing) return { ok: false, reason: 'not_found' };
      if (existing.version !== input.expectedVersion) {
        return { ok: false, reason: 'version_conflict' };
      }

      const result = await tx.publishingPackage.updateMany({
        where: {
          id: input.packageId,
          workspaceId: input.workspaceId,
          version: input.expectedVersion,
        },
        data: {
          ...(input.data.contentType !== undefined
            ? { contentType: input.data.contentType as PublishingContentType }
            : {}),
          ...(input.data.status !== undefined
            ? { status: input.data.status as PublishingPackageStatus }
            : {}),
          version: input.data.version,
          ...(input.data.title !== undefined ? { title: input.data.title } : {}),
          ...(input.data.description !== undefined ? { description: input.data.description } : {}),
          ...(input.data.tags !== undefined ? { tags: input.data.tags } : {}),
          ...(input.data.visibility !== undefined
            ? { visibility: input.data.visibility as PublishingVisibility }
            : {}),
          ...(input.data.categoryId !== undefined ? { categoryId: input.data.categoryId } : {}),
          ...(input.data.language !== undefined ? { language: input.data.language } : {}),
          ...(input.data.intendedPublishAt !== undefined
            ? { intendedPublishAt: input.data.intendedPublishAt }
            : {}),
          ...(input.data.timezone !== undefined ? { timezone: input.data.timezone } : {}),
          ...(input.data.targetChannelId !== undefined
            ? { targetChannelId: input.data.targetChannelId }
            : {}),
          ...(input.data.sourceYouTubeVideoId !== undefined
            ? { sourceYouTubeVideoId: input.data.sourceYouTubeVideoId }
            : {}),
          ...(input.data.draftId !== undefined ? { draftId: input.data.draftId } : {}),
          ...(input.data.draftVersionRef !== undefined
            ? { draftVersionRef: input.data.draftVersionRef }
            : {}),
          ...(input.data.scriptDraftId !== undefined ? { scriptDraftId: input.data.scriptDraftId } : {}),
          ...(input.data.scriptDraftVersionRef !== undefined
            ? { scriptDraftVersionRef: input.data.scriptDraftVersionRef }
            : {}),
          ...(input.data.videoAssetId !== undefined ? { videoAssetId: input.data.videoAssetId } : {}),
          ...(input.data.thumbnailAssetId !== undefined
            ? { thumbnailAssetId: input.data.thumbnailAssetId }
            : {}),
          ...(input.data.chapterDraftId !== undefined ? { chapterDraftId: input.data.chapterDraftId } : {}),
          ...(input.data.chapterDraftVersionRef !== undefined
            ? { chapterDraftVersionRef: input.data.chapterDraftVersionRef }
            : {}),
          ...(input.data.shortsCandidateId !== undefined
            ? { shortsCandidateId: input.data.shortsCandidateId }
            : {}),
          ...(input.data.shortsCandidateVersion !== undefined
            ? { shortsCandidateVersion: input.data.shortsCandidateVersion }
            : {}),
          ...(input.data.includeChapters !== undefined
            ? { includeChapters: input.data.includeChapters }
            : {}),
          contentDigest: input.data.contentDigest,
          ...(input.data.approvedVersion !== undefined
            ? { approvedVersion: input.data.approvedVersion }
            : {}),
          ...(input.data.approvedDigest !== undefined ? { approvedDigest: input.data.approvedDigest } : {}),
          ...(input.data.approvalInvalidatedAt !== undefined
            ? { approvalInvalidatedAt: input.data.approvalInvalidatedAt }
            : {}),
          ...(input.data.approvalInvalidationNote !== undefined
            ? { approvalInvalidationNote: input.data.approvalInvalidationNote }
            : {}),
          ...(input.data.latestReadinessStatus !== undefined
            ? { latestReadinessStatus: input.data.latestReadinessStatus as PublishingReadinessStatus | null }
            : {}),
          ...(input.data.latestReadinessVersion !== undefined
            ? { latestReadinessVersion: input.data.latestReadinessVersion }
            : {}),
          ...(input.data.internalNotes !== undefined ? { internalNotes: input.data.internalNotes } : {}),
          ...(input.data.archivedAt !== undefined ? { archivedAt: input.data.archivedAt } : {}),
        },
      });

      if (result.count === 0) {
        return { ok: false, reason: 'version_conflict' };
      }

      await tx.publishingPackageVersion.create({
        data: {
          workspaceId: input.workspaceId,
          packageId: input.packageId,
          version: input.versionRecord.version,
          contentDigest: input.versionRecord.contentDigest,
          snapshotJson: input.versionRecord.snapshotJson as Prisma.InputJsonValue,
          changedFields: input.versionRecord.changedFields,
          isSubstantiveChange: input.versionRecord.isSubstantiveChange,
          changeSummary: input.versionRecord.changeSummary,
          createdByUserId: input.versionRecord.createdByUserId,
        },
      });

      const updated = await tx.publishingPackage.findUniqueOrThrow({ where: { id: input.packageId } });
      return { ok: true, pkg: mapPackageRow(updated) };
    });
  }

  async transitionPackageStatus(input: {
    workspaceId: string;
    packageId: string;
    nextStatus: PublishingPackageStatusDto;
    approvedVersion?: number | null;
    approvedDigest?: string | null;
    approvalInvalidatedAt?: Date | null;
    approvalInvalidationNote?: string | null;
    latestReadinessStatus?: PublishingReadinessStatusDto | null;
    latestReadinessVersion?: number | null;
    archivedAt?: Date | null;
  }): Promise<PublishingPackageDto | null> {
    const existing = await prisma.publishingPackage.findFirst({
      where: { id: input.packageId, workspaceId: input.workspaceId },
    });
    if (!existing) return null;

    const updated = await prisma.publishingPackage.update({
      where: { id: existing.id },
      data: {
        status: input.nextStatus as PublishingPackageStatus,
        ...(input.approvedVersion !== undefined ? { approvedVersion: input.approvedVersion } : {}),
        ...(input.approvedDigest !== undefined ? { approvedDigest: input.approvedDigest } : {}),
        ...(input.approvalInvalidatedAt !== undefined
          ? { approvalInvalidatedAt: input.approvalInvalidatedAt }
          : {}),
        ...(input.approvalInvalidationNote !== undefined
          ? { approvalInvalidationNote: input.approvalInvalidationNote }
          : {}),
        ...(input.latestReadinessStatus !== undefined
          ? { latestReadinessStatus: input.latestReadinessStatus as PublishingReadinessStatus | null }
          : {}),
        ...(input.latestReadinessVersion !== undefined
          ? { latestReadinessVersion: input.latestReadinessVersion }
          : {}),
        ...(input.archivedAt !== undefined ? { archivedAt: input.archivedAt } : {}),
      },
    });
    return mapPackageRow(updated);
  }

  async deletePackage(workspaceId: string, packageId: string): Promise<boolean> {
    const result = await prisma.publishingPackage.deleteMany({
      where: { id: packageId, workspaceId },
    });
    return result.count > 0;
  }

  async listPackageVersions(
    workspaceId: string,
    packageId: string,
  ): Promise<PublishingPackageVersionDto[]> {
    const rows = await prisma.publishingPackageVersion.findMany({
      where: { workspaceId, packageId },
      orderBy: { version: 'desc' },
    });
    return rows.map(mapVersionRow);
  }

  async createApprovalDecision(input: {
    workspaceId: string;
    packageId: string;
    packageVersion: number;
    contentDigest: string;
    decision: PublishingApprovalDecisionTypeDto;
    actorUserId: string;
    actorEmail: string;
    actorRole: UserRole;
    comment: string | null;
    isCurrent: boolean;
    clearPreviousCurrent?: boolean;
  }): Promise<PublishingApprovalDecisionDto> {
    const created = await prisma.$transaction(async (tx) => {
      if (input.clearPreviousCurrent) {
        await tx.publishingApprovalDecision.updateMany({
          where: { workspaceId: input.workspaceId, packageId: input.packageId, isCurrent: true },
          data: { isCurrent: false },
        });
      }
      return tx.publishingApprovalDecision.create({
        data: {
          workspaceId: input.workspaceId,
          packageId: input.packageId,
          packageVersion: input.packageVersion,
          contentDigest: input.contentDigest,
          decision: input.decision as PublishingApprovalDecisionType,
          actorUserId: input.actorUserId,
          actorEmail: input.actorEmail,
          actorRole: input.actorRole as WorkspaceRole,
          comment: input.comment,
          isCurrent: input.isCurrent,
        },
        include: { package: { select: { title: true } } },
      });
    });
    return mapApprovalRow(created);
  }

  async invalidateActiveApprovalsForPackage(
    workspaceId: string,
    packageId: string,
    reason: string,
  ): Promise<number> {
    const now = new Date();
    const res = await prisma.publishingApprovalDecision.updateMany({
      where: {
        workspaceId,
        packageId,
        decision: 'APPROVED',
        isCurrent: true,
        invalidatedAt: null,
      },
      data: {
        isCurrent: false,
        invalidatedAt: now,
        invalidationReason: reason,
      },
    });
    return res.count;
  }

  async listApprovalsForPackage(
    workspaceId: string,
    packageId: string,
  ): Promise<PublishingApprovalDecisionDto[]> {
    const rows = await prisma.publishingApprovalDecision.findMany({
      where: { workspaceId, packageId },
      orderBy: { decidedAt: 'desc' },
      include: { package: { select: { title: true } } },
    });
    return rows.map(mapApprovalRow);
  }

  async listPendingApprovalPackages(workspaceId: string): Promise<PublishingPackageDto[]> {
    const rows = await prisma.publishingPackage.findMany({
      where: { workspaceId, status: 'IN_REVIEW' },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((r) => mapPackageRow(r));
  }

  async listApprovalHistory(
    workspaceId: string,
    limit = 100,
  ): Promise<PublishingApprovalDecisionDto[]> {
    const rows = await prisma.publishingApprovalDecision.findMany({
      where: { workspaceId },
      orderBy: { decidedAt: 'desc' },
      take: Math.min(Math.max(1, limit), 200),
      include: { package: { select: { title: true } } },
    });
    return rows.map(mapApprovalRow);
  }

  async createSchedule(input: {
    workspaceId: string;
    packageId: string;
    packageVersion: number;
    targetChannelId: string | null;
    scheduledAtUtc: Date;
    timezone: string;
    durationMinutes: number;
    notes: string | null;
    actorUserId: string;
  }): Promise<PublishingScheduleDto> {
    const created = await prisma.$transaction(async (tx) => {
      const schedule = await tx.publishingSchedule.create({
        data: {
          workspaceId: input.workspaceId,
          packageId: input.packageId,
          packageVersion: input.packageVersion,
          targetChannelId: input.targetChannelId,
          scheduledAtUtc: input.scheduledAtUtc,
          timezone: input.timezone,
          durationMinutes: input.durationMinutes,
          status: 'SCHEDULED',
          notes: input.notes,
          createdByUserId: input.actorUserId,
        },
        include: {
          package: { select: { title: true, status: true, contentType: true } },
          targetChannel: { select: { title: true } },
        },
      });
      await tx.publishingScheduleHistory.create({
        data: {
          workspaceId: input.workspaceId,
          scheduleId: schedule.id,
          packageId: input.packageId,
          eventType: 'SCHEDULE_CREATED',
          newScheduledAtUtc: input.scheduledAtUtc,
          newTimezone: input.timezone,
          newStatus: 'SCHEDULED',
          reason: input.notes,
          actorUserId: input.actorUserId,
        },
      });
      return schedule;
    });
    return mapScheduleRow(created);
  }

  async getScheduleById(
    workspaceId: string,
    scheduleId: string,
  ): Promise<{ schedule: PublishingScheduleDto; history: PublishingScheduleHistoryDto[] } | null> {
    const row = await prisma.publishingSchedule.findFirst({
      where: { id: scheduleId, workspaceId },
      include: {
        package: { select: { title: true, status: true, contentType: true } },
        targetChannel: { select: { title: true } },
        history: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!row) return null;
    return {
      schedule: mapScheduleRow(row),
      history: row.history.map(mapScheduleHistoryRow),
    };
  }

  async listSchedules(filter: {
    workspaceId: string;
    status?: PublishingScheduleStatusDto;
    targetChannelId?: string;
    fromUtc?: Date;
    toUtc?: Date;
  }): Promise<PublishingScheduleDto[]> {
    const rows = await prisma.publishingSchedule.findMany({
      where: {
        workspaceId: filter.workspaceId,
        ...(filter.status ? { status: filter.status as PublishingScheduleStatus } : {}),
        ...(filter.targetChannelId ? { targetChannelId: filter.targetChannelId } : {}),
        ...(filter.fromUtc || filter.toUtc
          ? {
              scheduledAtUtc: {
                ...(filter.fromUtc ? { gte: filter.fromUtc } : {}),
                ...(filter.toUtc ? { lte: filter.toUtc } : {}),
              },
            }
          : {}),
      },
      orderBy: { scheduledAtUtc: 'asc' },
      include: {
        package: { select: { title: true, status: true, contentType: true } },
        targetChannel: { select: { title: true } },
      },
    });
    return rows.map(mapScheduleRow);
  }

  async updateSchedule(input: {
    workspaceId: string;
    scheduleId: string;
    scheduledAtUtc?: Date;
    timezone?: string;
    durationMinutes?: number;
    notes?: string | null;
    status?: PublishingScheduleStatusDto;
    eventType: string;
    reason: string | null;
    actorUserId: string;
  }): Promise<PublishingScheduleDto | null> {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.publishingSchedule.findFirst({
        where: { id: input.scheduleId, workspaceId: input.workspaceId },
      });
      if (!existing) return null;

      const nextStatus = (input.status ?? existing.status) as PublishingScheduleStatus;
      const nextScheduledAt = input.scheduledAtUtc ?? existing.scheduledAtUtc;
      const nextTimezone = input.timezone ?? existing.timezone;

      const updated = await tx.publishingSchedule.update({
        where: { id: existing.id },
        data: {
          scheduledAtUtc: nextScheduledAt,
          timezone: nextTimezone,
          durationMinutes: input.durationMinutes ?? existing.durationMinutes,
          notes: input.notes !== undefined ? input.notes : existing.notes,
          status: nextStatus,
          ...(nextStatus === 'CANCELLED' ? { cancelledAt: new Date() } : {}),
          ...(nextStatus === 'INVALIDATED' ? { invalidationReason: input.reason } : {}),
        },
        include: {
          package: { select: { title: true, status: true, contentType: true } },
          targetChannel: { select: { title: true } },
        },
      });

      await tx.publishingScheduleHistory.create({
        data: {
          workspaceId: input.workspaceId,
          scheduleId: existing.id,
          packageId: existing.packageId,
          eventType: input.eventType,
          previousScheduledAtUtc: existing.scheduledAtUtc,
          newScheduledAtUtc: nextScheduledAt,
          previousTimezone: existing.timezone,
          newTimezone: nextTimezone,
          previousStatus: existing.status,
          newStatus: nextStatus,
          reason: input.reason,
          actorUserId: input.actorUserId,
        },
      });

      return mapScheduleRow(updated);
    });
  }

  async invalidateActiveSchedulesForPackage(
    workspaceId: string,
    packageId: string,
    reason: string,
    actorUserId: string,
  ): Promise<number> {
    const active = await prisma.publishingSchedule.findMany({
      where: { workspaceId, packageId, status: 'SCHEDULED' },
    });
    for (const s of active) {
      await this.updateSchedule({
        workspaceId,
        scheduleId: s.id,
        status: 'INVALIDATED',
        eventType: 'SCHEDULE_INVALIDATED',
        reason,
        actorUserId,
      });
    }
    return active.length;
  }

  async createPreflightRun(input: {
    workspaceId: string;
    packageId: string;
    packageVersion: number;
    contentDigest: string;
    overallStatus: PublishingReadinessStatusDto;
    blockingCount: number;
    warningCount: number;
    unavailableCount: number;
    validCount: number;
    summaryMessage: string;
    triggeredByUserId: string;
    checks: PublishingPreflightCheckDto[];
  }): Promise<PublishingPreflightRunDto> {
    const created = await prisma.$transaction(async (tx) => {
      const run = await tx.publishingPreflightRun.create({
        data: {
          workspaceId: input.workspaceId,
          packageId: input.packageId,
          packageVersion: input.packageVersion,
          contentDigest: input.contentDigest,
          overallStatus: input.overallStatus as PublishingReadinessStatus,
          isStale: false,
          blockingCount: input.blockingCount,
          warningCount: input.warningCount,
          unavailableCount: input.unavailableCount,
          validCount: input.validCount,
          summaryMessage: input.summaryMessage,
          triggeredByUserId: input.triggeredByUserId,
          checks: {
            create: input.checks.map((c) => ({
              checkId: c.checkId,
              category: c.category,
              status: c.status as PublishingCheckStatus,
              blocking: c.blocking,
              label: c.label,
              explanation: c.explanation,
              sourceRef: c.sourceRef,
              constraintSource: c.constraintSource,
              checkedAt: new Date(c.checkedAt),
            })),
          },
        },
        include: { checks: true },
      });

      await tx.publishingPackage.update({
        where: { id: input.packageId },
        data: {
          latestReadinessStatus: input.overallStatus as PublishingReadinessStatus,
          latestReadinessVersion: input.packageVersion,
        },
      });

      return run;
    });

    return mapPreflightRow(created);
  }

  async markPreflightRunsStaleForPackage(workspaceId: string, packageId: string): Promise<number> {
    const res = await prisma.publishingPreflightRun.updateMany({
      where: { workspaceId, packageId, isStale: false },
      data: { isStale: true },
    });
    return res.count;
  }

  async getLatestPreflightRun(
    workspaceId: string,
    packageId: string,
  ): Promise<PublishingPreflightRunDto | null> {
    const row = await prisma.publishingPreflightRun.findFirst({
      where: { workspaceId, packageId },
      orderBy: { checkedAt: 'desc' },
      include: { checks: true },
    });
    return row ? mapPreflightRow(row) : null;
  }

  async listPreflightRuns(
    workspaceId: string,
    packageId: string,
  ): Promise<PublishingPreflightRunDto[]> {
    const rows = await prisma.publishingPreflightRun.findMany({
      where: { workspaceId, packageId },
      orderBy: { checkedAt: 'desc' },
      take: 30,
      include: { checks: true },
    });
    return rows.map(mapPreflightRow);
  }
}

export const publishingRepository = new PublishingRepository();
