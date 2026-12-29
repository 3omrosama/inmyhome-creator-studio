import crypto from 'node:crypto';
import { formatChaptersPlainText } from '../../server/repositories/chapters.repository.ts';
import type {
  CreatePackageRecordInput,
  ListPackagesFilter,
  PublishingRepository,
  ResolvedPackageReferencesBundle,
  UpdatePackageRecordInput,
} from '../../server/repositories/publishing.repository.ts';
import { EXTERNAL_PUBLISHING_DISABLED_CODE } from '../../server/publishing/guard.ts';
import { isApprovalCurrentlyValid } from '../../server/publishing/lifecycle.ts';
import { formatTimestampInTimezone } from '../../server/publishing/validation.ts';
import type {
  ChapterDraftStatusDto,
  ContentDraftStatusDto,
  ContentDraftTypeDto,
  MediaAssetStatusDto,
  PublishingApprovalDecisionDto,
  PublishingApprovalDecisionTypeDto,
  PublishingPackageDto,
  PublishingPackageStatusDto,
  PublishingPackageVersionDto,
  PublishingPreflightCheckDto,
  PublishingPreflightRunDto,
  PublishingReadinessStatusDto,
  PublishingScheduleDto,
  PublishingScheduleHistoryDto,
  PublishingScheduleStatusDto,
  ShortsCandidateStatusDto,
  UserRole,
} from '../../server/types.ts';

export interface InMemoryPhase6SeedRefs {
  channels: Map<string, { id: string; workspaceId: string; youtubeChannelId: string; title: string; connectionStatus: string }>;
  videos: Map<string, { id: string; workspaceId: string; youtubeVideoId: string; title: string }>;
  drafts: Map<string, { id: string; workspaceId: string; title: string; type: ContentDraftTypeDto; status: ContentDraftStatusDto; currentVersionNumber: number }>;
  mediaAssets: Map<
    string,
    {
      id: string;
      workspaceId: string;
      title: string;
      status: MediaAssetStatusDto;
      mimeType: string;
      durationSec: number | null;
      width: number | null;
      height: number | null;
      aspectRatio: string | null;
      hasPendingOrFailedJobs?: boolean;
    }
  >;
  chapterDrafts: Map<
    string,
    {
      id: string;
      workspaceId: string;
      title: string;
      status: ChapterDraftStatusDto;
      version: number;
      youtubeVideoId: string | null;
      videoDurationSec: number | null;
      items: Array<{ startSec: number; title: string }>;
    }
  >;
  shortsCandidates: Map<
    string,
    {
      id: string;
      workspaceId: string;
      title: string;
      status: ShortsCandidateStatusDto;
      durationSec: number;
      aspectRatio: string;
      version: number;
      outputAssetId: string | null;
    }
  >;
}

export function createInMemoryPublishingRepository() {
  const packages = new Map<string, PublishingPackageDto>();
  const versions = new Map<string, PublishingPackageVersionDto[]>();
  const approvals: PublishingApprovalDecisionDto[] = [];
  const schedules = new Map<string, PublishingScheduleDto>();
  const scheduleHistory = new Map<string, PublishingScheduleHistoryDto[]>();
  const preflightRuns: PublishingPreflightRunDto[] = [];

  const seed: InMemoryPhase6SeedRefs = {
    channels: new Map(),
    videos: new Map(),
    drafts: new Map(),
    mediaAssets: new Map(),
    chapterDrafts: new Map(),
    shortsCandidates: new Map(),
  };

  function recomputeFlags(pkg: PublishingPackageDto): PublishingPackageDto {
    const validApproval = isApprovalCurrentlyValid({
      approvedVersion: pkg.approvedVersion,
      approvedDigest: pkg.approvedDigest,
      version: pkg.version,
      contentDigest: pkg.contentDigest,
      approvalInvalidatedAt: pkg.approvalInvalidatedAt,
    });
    const staleApproval = Boolean(
      (pkg.approvedVersion && pkg.approvedVersion !== pkg.version) ||
        (pkg.approvedDigest && pkg.approvedDigest !== pkg.contentDigest) ||
        pkg.approvalInvalidatedAt,
    );
    const isReadinessStale = Boolean(
      pkg.latestReadinessStatus &&
        pkg.latestReadinessVersion !== null &&
        pkg.latestReadinessVersion !== pkg.version,
    );
    return {
      ...pkg,
      hasValidApproval: validApproval,
      isApprovalStale: !validApproval && staleApproval,
      isReadinessStale,
    };
  }

  async function resolveReferences(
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
    const ch = refs.targetChannelId ? seed.channels.get(refs.targetChannelId) : null;
    const targetChannel = ch && ch.workspaceId === workspaceId ? ch : null;
    const vd = refs.sourceYouTubeVideoId ? seed.videos.get(refs.sourceYouTubeVideoId) : null;
    const sourceYouTubeVideo = vd && vd.workspaceId === workspaceId ? vd : null;
    const dr = refs.draftId ? seed.drafts.get(refs.draftId) : null;
    const draft = dr && dr.workspaceId === workspaceId ? dr : null;
    const sdr = refs.scriptDraftId ? seed.drafts.get(refs.scriptDraftId) : null;
    const scriptDraft = sdr && sdr.workspaceId === workspaceId ? sdr : null;
    const va = refs.videoAssetId ? seed.mediaAssets.get(refs.videoAssetId) : null;
    const videoAsset = va && va.workspaceId === workspaceId ? va : null;
    const ta = refs.thumbnailAssetId ? seed.mediaAssets.get(refs.thumbnailAssetId) : null;
    const thumbnailAsset = ta && ta.workspaceId === workspaceId ? ta : null;
    const cd = refs.chapterDraftId ? seed.chapterDrafts.get(refs.chapterDraftId) : null;
    const chapterDraft = cd && cd.workspaceId === workspaceId ? cd : null;
    const sc = refs.shortsCandidateId ? seed.shortsCandidates.get(refs.shortsCandidateId) : null;
    const shortsCandidate = sc && sc.workspaceId === workspaceId ? sc : null;

    return {
      summary: {
        targetChannel: targetChannel
          ? {
              id: targetChannel.id,
              youtubeChannelId: targetChannel.youtubeChannelId,
              title: targetChannel.title,
              connectionStatus: targetChannel.connectionStatus,
            }
          : null,
        sourceYouTubeVideo: sourceYouTubeVideo
          ? {
              id: sourceYouTubeVideo.id,
              youtubeVideoId: sourceYouTubeVideo.youtubeVideoId,
              title: sourceYouTubeVideo.title,
            }
          : null,
        draft: draft
          ? {
              id: draft.id,
              title: draft.title,
              type: draft.type,
              status: draft.status,
              currentVersionNumber: draft.currentVersionNumber,
            }
          : null,
        scriptDraft: scriptDraft
          ? {
              id: scriptDraft.id,
              title: scriptDraft.title,
              status: scriptDraft.status,
              currentVersionNumber: scriptDraft.currentVersionNumber,
            }
          : null,
        videoAsset: videoAsset
          ? {
              id: videoAsset.id,
              title: videoAsset.title,
              status: videoAsset.status,
              mimeType: videoAsset.mimeType,
              durationSec: videoAsset.durationSec,
              aspectRatio: videoAsset.aspectRatio,
            }
          : null,
        thumbnailAsset: thumbnailAsset
          ? {
              id: thumbnailAsset.id,
              title: thumbnailAsset.title,
              status: thumbnailAsset.status,
              mimeType: thumbnailAsset.mimeType,
              width: thumbnailAsset.width,
              height: thumbnailAsset.height,
            }
          : null,
        chapterDraft: chapterDraft
          ? {
              id: chapterDraft.id,
              title: chapterDraft.title,
              status: chapterDraft.status,
              version: chapterDraft.version,
              itemCount: chapterDraft.items.length,
            }
          : null,
        shortsCandidate: shortsCandidate
          ? {
              id: shortsCandidate.id,
              title: shortsCandidate.title,
              status: shortsCandidate.status,
              durationSec: shortsCandidate.durationSec,
              aspectRatio: shortsCandidate.aspectRatio,
              version: shortsCandidate.version,
            }
          : null,
      },
      validationRefs: {
        targetChannel: targetChannel
          ? {
              id: targetChannel.id,
              youtubeChannelId: targetChannel.youtubeChannelId,
              title: targetChannel.title,
              connectionStatus: targetChannel.connectionStatus,
            }
          : null,
        videoAsset,
        thumbnailAsset: thumbnailAsset
          ? {
              id: thumbnailAsset.id,
              title: thumbnailAsset.title,
              status: thumbnailAsset.status,
              mimeType: thumbnailAsset.mimeType,
            }
          : null,
        chapterDraft,
        shortsCandidate,
      },
      chaptersFormattedText: chapterDraft ? formatChaptersPlainText(chapterDraft.items) : null,
    };
  }

  const repo = {
    resolveReferences,
    async createPackage(input: CreatePackageRecordInput): Promise<PublishingPackageDto> {
      const now = new Date().toISOString();
      const id = crypto.randomUUID();
      const pkg: PublishingPackageDto = {
        id,
        workspaceId: input.workspaceId,
        contentType: input.contentType,
        status: 'DRAFT',
        version: 1,
        title: input.title,
        description: input.description,
        tags: [...input.tags],
        visibility: input.visibility,
        categoryId: input.categoryId,
        language: input.language,
        intendedPublishAt: input.intendedPublishAt ? input.intendedPublishAt.toISOString() : null,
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
        approvedVersion: null,
        approvedDigest: null,
        hasValidApproval: false,
        isApprovalStale: false,
        approvalInvalidatedAt: null,
        approvalInvalidationNote: null,
        latestReadinessStatus: null,
        latestReadinessVersion: null,
        isReadinessStale: false,
        externalPublishingState: EXTERNAL_PUBLISHING_DISABLED_CODE,
        internalNotes: input.internalNotes,
        createdByUserId: input.createdByUserId,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      packages.set(id, pkg);
      versions.set(id, [
        {
          id: crypto.randomUUID(),
          packageId: id,
          version: 1,
          contentDigest: input.contentDigest,
          snapshot: input.snapshotJson,
          changedFields: ['created'],
          isSubstantiveChange: true,
          changeSummary: 'Initial publishing package created.',
          createdByUserId: input.createdByUserId,
          createdAt: now,
        },
      ]);
      return pkg;
    },
    async getPackageById(workspaceId: string, packageId: string): Promise<PublishingPackageDto | null> {
      const found = packages.get(packageId);
      if (!found || found.workspaceId !== workspaceId) return null;
      const refs = await resolveReferences(workspaceId, found);
      const activeSchedule =
        Array.from(schedules.values())
          .filter((s) => s.workspaceId === workspaceId && s.packageId === packageId && s.status === 'SCHEDULED')
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
      return recomputeFlags({ ...found, references: refs.summary, activeSchedule });
    },
    async listPackages(filter: ListPackagesFilter): Promise<{ items: PublishingPackageDto[]; total: number }> {
      let list = Array.from(packages.values()).filter((p) => p.workspaceId === filter.workspaceId);
      if (filter.status) list = list.filter((p) => p.status === filter.status);
      else if (!filter.includeArchived) list = list.filter((p) => p.status !== 'ARCHIVED');
      if (filter.contentType) list = list.filter((p) => p.contentType === filter.contentType);
      if (filter.targetChannelId) list = list.filter((p) => p.targetChannelId === filter.targetChannelId);
      if (filter.search) {
        const q = filter.search.toLowerCase();
        list = list.filter((p) => p.title.toLowerCase().includes(q) || p.description.toLowerCase().includes(q));
      }
      list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return { items: list.map(recomputeFlags), total: list.length };
    },
    async updatePackageWithOptimisticLock(input: UpdatePackageRecordInput) {
      const existing = packages.get(input.packageId);
      if (!existing || existing.workspaceId !== input.workspaceId) {
        return { ok: false as const, reason: 'not_found' as const };
      }
      if (existing.version !== input.expectedVersion) {
        return { ok: false as const, reason: 'version_conflict' as const };
      }
      const next: PublishingPackageDto = recomputeFlags({
        ...existing,
        ...(input.data.contentType !== undefined ? { contentType: input.data.contentType } : {}),
        ...(input.data.status !== undefined ? { status: input.data.status } : {}),
        version: input.data.version,
        ...(input.data.title !== undefined ? { title: input.data.title } : {}),
        ...(input.data.description !== undefined ? { description: input.data.description } : {}),
        ...(input.data.tags !== undefined ? { tags: [...input.data.tags] } : {}),
        ...(input.data.visibility !== undefined ? { visibility: input.data.visibility } : {}),
        ...(input.data.categoryId !== undefined ? { categoryId: input.data.categoryId } : {}),
        ...(input.data.language !== undefined ? { language: input.data.language } : {}),
        ...(input.data.intendedPublishAt !== undefined
          ? { intendedPublishAt: input.data.intendedPublishAt ? input.data.intendedPublishAt.toISOString() : null }
          : {}),
        ...(input.data.timezone !== undefined ? { timezone: input.data.timezone } : {}),
        ...(input.data.targetChannelId !== undefined ? { targetChannelId: input.data.targetChannelId } : {}),
        ...(input.data.sourceYouTubeVideoId !== undefined
          ? { sourceYouTubeVideoId: input.data.sourceYouTubeVideoId }
          : {}),
        ...(input.data.draftId !== undefined ? { draftId: input.data.draftId } : {}),
        ...(input.data.draftVersionRef !== undefined ? { draftVersionRef: input.data.draftVersionRef } : {}),
        ...(input.data.scriptDraftId !== undefined ? { scriptDraftId: input.data.scriptDraftId } : {}),
        ...(input.data.scriptDraftVersionRef !== undefined
          ? { scriptDraftVersionRef: input.data.scriptDraftVersionRef }
          : {}),
        ...(input.data.videoAssetId !== undefined ? { videoAssetId: input.data.videoAssetId } : {}),
        ...(input.data.thumbnailAssetId !== undefined ? { thumbnailAssetId: input.data.thumbnailAssetId } : {}),
        ...(input.data.chapterDraftId !== undefined ? { chapterDraftId: input.data.chapterDraftId } : {}),
        ...(input.data.chapterDraftVersionRef !== undefined
          ? { chapterDraftVersionRef: input.data.chapterDraftVersionRef }
          : {}),
        ...(input.data.shortsCandidateId !== undefined ? { shortsCandidateId: input.data.shortsCandidateId } : {}),
        ...(input.data.shortsCandidateVersion !== undefined
          ? { shortsCandidateVersion: input.data.shortsCandidateVersion }
          : {}),
        ...(input.data.includeChapters !== undefined ? { includeChapters: input.data.includeChapters } : {}),
        contentDigest: input.data.contentDigest,
        ...(input.data.approvedVersion !== undefined ? { approvedVersion: input.data.approvedVersion } : {}),
        ...(input.data.approvedDigest !== undefined ? { approvedDigest: input.data.approvedDigest } : {}),
        ...(input.data.approvalInvalidatedAt !== undefined
          ? {
              approvalInvalidatedAt: input.data.approvalInvalidatedAt
                ? input.data.approvalInvalidatedAt.toISOString()
                : null,
            }
          : {}),
        ...(input.data.approvalInvalidationNote !== undefined
          ? { approvalInvalidationNote: input.data.approvalInvalidationNote }
          : {}),
        ...(input.data.latestReadinessStatus !== undefined
          ? { latestReadinessStatus: input.data.latestReadinessStatus }
          : {}),
        ...(input.data.latestReadinessVersion !== undefined
          ? { latestReadinessVersion: input.data.latestReadinessVersion }
          : {}),
        ...(input.data.internalNotes !== undefined ? { internalNotes: input.data.internalNotes } : {}),
        updatedAt: new Date().toISOString(),
      });
      packages.set(input.packageId, next);
      const list = versions.get(input.packageId) ?? [];
      list.unshift({
        id: crypto.randomUUID(),
        packageId: input.packageId,
        version: input.versionRecord.version,
        contentDigest: input.versionRecord.contentDigest,
        snapshot: input.versionRecord.snapshotJson,
        changedFields: input.versionRecord.changedFields,
        isSubstantiveChange: input.versionRecord.isSubstantiveChange,
        changeSummary: input.versionRecord.changeSummary,
        createdByUserId: input.versionRecord.createdByUserId,
        createdAt: new Date().toISOString(),
      });
      versions.set(input.packageId, list);
      return { ok: true as const, pkg: next };
    },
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
    }) {
      const existing = packages.get(input.packageId);
      if (!existing || existing.workspaceId !== input.workspaceId) return null;
      const updated = recomputeFlags({
        ...existing,
        status: input.nextStatus,
        ...(input.approvedVersion !== undefined ? { approvedVersion: input.approvedVersion } : {}),
        ...(input.approvedDigest !== undefined ? { approvedDigest: input.approvedDigest } : {}),
        ...(input.approvalInvalidatedAt !== undefined
          ? {
              approvalInvalidatedAt: input.approvalInvalidatedAt
                ? input.approvalInvalidatedAt.toISOString()
                : null,
            }
          : {}),
        ...(input.approvalInvalidationNote !== undefined
          ? { approvalInvalidationNote: input.approvalInvalidationNote }
          : {}),
        ...(input.latestReadinessStatus !== undefined
          ? { latestReadinessStatus: input.latestReadinessStatus }
          : {}),
        ...(input.latestReadinessVersion !== undefined
          ? { latestReadinessVersion: input.latestReadinessVersion }
          : {}),
        updatedAt: new Date().toISOString(),
      });
      packages.set(existing.id, updated);
      return updated;
    },
    async deletePackage(workspaceId: string, packageId: string) {
      const existing = packages.get(packageId);
      if (!existing || existing.workspaceId !== workspaceId) return false;
      packages.delete(packageId);
      return true;
    },
    async listPackageVersions(workspaceId: string, packageId: string) {
      const pkg = packages.get(packageId);
      if (!pkg || pkg.workspaceId !== workspaceId) return [];
      return versions.get(packageId) ?? [];
    },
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
    }) {
      if (input.clearPreviousCurrent) {
        for (const a of approvals) {
          if (a.packageId === input.packageId && a.isCurrent) a.isCurrent = false;
        }
      }
      const pkg = packages.get(input.packageId);
      const record: PublishingApprovalDecisionDto = {
        id: crypto.randomUUID(),
        packageId: input.packageId,
        packageTitle: pkg?.title,
        packageVersion: input.packageVersion,
        contentDigest: input.contentDigest,
        decision: input.decision,
        actorUserId: input.actorUserId,
        actorEmail: input.actorEmail,
        actorRole: input.actorRole,
        comment: input.comment,
        isCurrent: input.isCurrent,
        invalidatedAt: null,
        invalidationReason: null,
        decidedAt: new Date().toISOString(),
      };
      approvals.unshift(record);
      return record;
    },
    async invalidateActiveApprovalsForPackage(workspaceId: string, packageId: string, reason: string) {
      const pkg = packages.get(packageId);
      if (!pkg || pkg.workspaceId !== workspaceId) return 0;
      let count = 0;
      for (const a of approvals) {
        if (a.packageId === packageId && a.decision === 'APPROVED' && a.isCurrent && !a.invalidatedAt) {
          a.isCurrent = false;
          a.invalidatedAt = new Date().toISOString();
          a.invalidationReason = reason;
          count += 1;
        }
      }
      return count;
    },
    async listApprovalsForPackage(workspaceId: string, packageId: string) {
      const pkg = packages.get(packageId);
      if (!pkg || pkg.workspaceId !== workspaceId) return [];
      return approvals.filter((a) => a.packageId === packageId);
    },
    async listPendingApprovalPackages(workspaceId: string) {
      return Array.from(packages.values())
        .filter((p) => p.workspaceId === workspaceId && p.status === 'IN_REVIEW')
        .map(recomputeFlags);
    },
    async listApprovalHistory(workspaceId: string) {
      return approvals.filter((a) => packages.get(a.packageId)?.workspaceId === workspaceId);
    },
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
    }) {
      const now = new Date().toISOString();
      const id = crypto.randomUUID();
      const pkg = packages.get(input.packageId);
      const ch = input.targetChannelId ? seed.channels.get(input.targetChannelId) : null;
      const sched: PublishingScheduleDto = {
        id,
        workspaceId: input.workspaceId,
        packageId: input.packageId,
        packageTitle: pkg?.title,
        packageStatus: pkg?.status,
        packageContentType: pkg?.contentType,
        packageVersion: input.packageVersion,
        targetChannelId: input.targetChannelId,
        targetChannelTitle: ch?.title ?? null,
        scheduledAtUtc: input.scheduledAtUtc.toISOString(),
        scheduledAtLocal: formatTimestampInTimezone(input.scheduledAtUtc, input.timezone),
        timezone: input.timezone,
        durationMinutes: input.durationMinutes,
        status: 'SCHEDULED',
        notes: input.notes,
        invalidationReason: null,
        cancelledAt: null,
        createdByUserId: input.actorUserId,
        createdAt: now,
        updatedAt: now,
      };
      schedules.set(id, sched);
      scheduleHistory.set(id, [
        {
          id: crypto.randomUUID(),
          scheduleId: id,
          packageId: input.packageId,
          eventType: 'SCHEDULE_CREATED',
          previousScheduledAtUtc: null,
          newScheduledAtUtc: sched.scheduledAtUtc,
          previousTimezone: null,
          newTimezone: sched.timezone,
          previousStatus: null,
          newStatus: 'SCHEDULED',
          reason: input.notes,
          actorUserId: input.actorUserId,
          createdAt: now,
        },
      ]);
      return sched;
    },
    async getScheduleById(workspaceId: string, scheduleId: string) {
      const found = schedules.get(scheduleId);
      if (!found || found.workspaceId !== workspaceId) return null;
      return { schedule: found, history: scheduleHistory.get(scheduleId) ?? [] };
    },
    async listSchedules(filter: {
      workspaceId: string;
      status?: PublishingScheduleStatusDto;
      targetChannelId?: string;
      fromUtc?: Date;
      toUtc?: Date;
    }) {
      return Array.from(schedules.values()).filter((s) => {
        if (s.workspaceId !== filter.workspaceId) return false;
        if (filter.status && s.status !== filter.status) return false;
        if (filter.targetChannelId && s.targetChannelId !== filter.targetChannelId) return false;
        const ts = new Date(s.scheduledAtUtc).getTime();
        if (filter.fromUtc && ts < filter.fromUtc.getTime()) return false;
        if (filter.toUtc && ts > filter.toUtc.getTime()) return false;
        return true;
      });
    },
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
    }) {
      const existing = schedules.get(input.scheduleId);
      if (!existing || existing.workspaceId !== input.workspaceId) return null;
      const nextDate = input.scheduledAtUtc ?? new Date(existing.scheduledAtUtc);
      const nextTz = input.timezone ?? existing.timezone;
      const nextStatus = input.status ?? existing.status;
      const updated: PublishingScheduleDto = {
        ...existing,
        scheduledAtUtc: nextDate.toISOString(),
        scheduledAtLocal: formatTimestampInTimezone(nextDate, nextTz),
        timezone: nextTz,
        durationMinutes: input.durationMinutes ?? existing.durationMinutes,
        notes: input.notes !== undefined ? input.notes : existing.notes,
        status: nextStatus,
        ...(nextStatus === 'CANCELLED' ? { cancelledAt: new Date().toISOString() } : {}),
        ...(nextStatus === 'INVALIDATED' ? { invalidationReason: input.reason } : {}),
        updatedAt: new Date().toISOString(),
      };
      schedules.set(existing.id, updated);
      const hist = scheduleHistory.get(existing.id) ?? [];
      hist.unshift({
        id: crypto.randomUUID(),
        scheduleId: existing.id,
        packageId: existing.packageId,
        eventType: input.eventType,
        previousScheduledAtUtc: existing.scheduledAtUtc,
        newScheduledAtUtc: updated.scheduledAtUtc,
        previousTimezone: existing.timezone,
        newTimezone: updated.timezone,
        previousStatus: existing.status,
        newStatus: nextStatus,
        reason: input.reason,
        actorUserId: input.actorUserId,
        createdAt: new Date().toISOString(),
      });
      scheduleHistory.set(existing.id, hist);
      return updated;
    },
    async invalidateActiveSchedulesForPackage(
      workspaceId: string,
      packageId: string,
      reason: string,
      actorUserId: string,
    ) {
      let count = 0;
      for (const s of schedules.values()) {
        if (s.workspaceId === workspaceId && s.packageId === packageId && s.status === 'SCHEDULED') {
          await repo.updateSchedule({
            workspaceId,
            scheduleId: s.id,
            status: 'INVALIDATED',
            eventType: 'SCHEDULE_INVALIDATED',
            reason,
            actorUserId,
          });
          count += 1;
        }
      }
      return count;
    },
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
    }) {
      const run: PublishingPreflightRunDto = {
        id: crypto.randomUUID(),
        workspaceId: input.workspaceId,
        packageId: input.packageId,
        packageVersion: input.packageVersion,
        contentDigest: input.contentDigest,
        overallStatus: input.overallStatus,
        isStale: false,
        blockingCount: input.blockingCount,
        warningCount: input.warningCount,
        unavailableCount: input.unavailableCount,
        validCount: input.validCount,
        summaryMessage: input.summaryMessage,
        triggeredByUserId: input.triggeredByUserId,
        checkedAt: new Date().toISOString(),
        checks: input.checks,
      };
      preflightRuns.unshift(run);
      const pkg = packages.get(input.packageId);
      if (pkg) {
        pkg.latestReadinessStatus = input.overallStatus;
        pkg.latestReadinessVersion = input.packageVersion;
      }
      return run;
    },
    async markPreflightRunsStaleForPackage(workspaceId: string, packageId: string) {
      let count = 0;
      for (const r of preflightRuns) {
        if (r.workspaceId === workspaceId && r.packageId === packageId && !r.isStale) {
          r.isStale = true;
          count += 1;
        }
      }
      return count;
    },
    async getLatestPreflightRun(workspaceId: string, packageId: string) {
      return preflightRuns.find((r) => r.workspaceId === workspaceId && r.packageId === packageId) ?? null;
    },
    async listPreflightRuns(workspaceId: string, packageId: string) {
      return preflightRuns.filter((r) => r.workspaceId === workspaceId && r.packageId === packageId);
    },
  } as unknown as PublishingRepository;

  return { repo, seed, packages, approvals, schedules, preflightRuns };
}
