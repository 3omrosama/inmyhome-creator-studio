import {
  ContentStudioJobStatus,
  ContentStudioOrigin,
  ContentStudioSectionType,
  ContentStudioSourceType,
  ContentStudioStatus,
  Prisma,
  type PrismaClient,
} from '@prisma/client';
import { prisma as defaultPrisma } from '../db/prisma.ts';
import type {
  ContentStudioBriefDto,
  ContentStudioGenerationJobDto,
  ContentStudioJobStatusDto,
  ContentStudioJobStepDto,
  ContentStudioOriginDto,
  ContentStudioOutlineItemDto,
  ContentStudioProjectDto,
  ContentStudioSectionDto,
  ContentStudioSectionTypeDto,
  ContentStudioSourceRefDto,
  ContentStudioSourceTypeDto,
  ContentStudioStatusDto,
  ContentStudioTaskTypeDto,
  ContentStudioVariantDto,
  Locale,
} from '../types.ts';

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

function asLocale(val: string): Locale {
  return val === 'ar' ? 'ar' : 'en';
}

export interface ListStudioProjectsFilter {
  status?: ContentStudioStatusDto;
  language?: Locale;
  contentFormat?: string;
  search?: string;
  includeArchived?: boolean;
  limit?: number;
  offset?: number;
}

export interface VerifiedStudioLinks {
  channelTitle?: string | null;
  videoTitle?: string | null;
  draftTitle?: string | null;
  chapterDraftTitle?: string | null;
  shortsCandidateTitle?: string | null;
  mediaAssetTitle?: string | null;
  missing: string[];
}

export class ContentStudioRepository {
  private readonly db: PrismaClient;

  constructor(db: PrismaClient = defaultPrisma) {
    this.db = db;
  }

  async verifyLinks(
    workspaceId: string,
    links: {
      linkedChannelId?: string | null;
      linkedVideoId?: string | null;
      linkedDraftId?: string | null;
      linkedChapterDraftId?: string | null;
      linkedShortsCandidateId?: string | null;
      linkedMediaAssetId?: string | null;
    },
  ): Promise<VerifiedStudioLinks> {
    const missing: string[] = [];
    const [ch, vid, draft, chDraft, sc, asset] = await Promise.all([
      links.linkedChannelId
        ? this.db.youTubeChannel.findFirst({ where: { id: links.linkedChannelId, workspaceId }, select: { title: true } })
        : null,
      links.linkedVideoId
        ? this.db.youTubeVideo.findFirst({ where: { id: links.linkedVideoId, workspaceId }, select: { title: true } })
        : null,
      links.linkedDraftId
        ? this.db.contentDraft.findFirst({ where: { id: links.linkedDraftId, workspaceId }, select: { title: true } })
        : null,
      links.linkedChapterDraftId
        ? this.db.videoChapterDraft.findFirst({ where: { id: links.linkedChapterDraftId, workspaceId }, select: { title: true } })
        : null,
      links.linkedShortsCandidateId
        ? this.db.shortsCandidate.findFirst({ where: { id: links.linkedShortsCandidateId, workspaceId }, select: { title: true } })
        : null,
      links.linkedMediaAssetId
        ? this.db.mediaAsset.findFirst({ where: { id: links.linkedMediaAssetId, workspaceId }, select: { title: true } })
        : null,
    ]);

    if (links.linkedChannelId && !ch) missing.push('linkedChannelId');
    if (links.linkedVideoId && !vid) missing.push('linkedVideoId');
    if (links.linkedDraftId && !draft) missing.push('linkedDraftId');
    if (links.linkedChapterDraftId && !chDraft) missing.push('linkedChapterDraftId');
    if (links.linkedShortsCandidateId && !sc) missing.push('linkedShortsCandidateId');
    if (links.linkedMediaAssetId && !asset) missing.push('linkedMediaAssetId');

    return {
      channelTitle: ch?.title ?? null,
      videoTitle: vid?.title ?? null,
      draftTitle: draft?.title ?? null,
      chapterDraftTitle: chDraft?.title ?? null,
      shortsCandidateTitle: sc?.title ?? null,
      mediaAssetTitle: asset?.title ?? null,
      missing,
    };
  }

  async createProject(input: {
    workspaceId: string;
    createdByUserId: string;
    title: string;
    status: ContentStudioStatusDto;
    language: Locale;
    contentFormat: string;
    contentDigest: string;
    brief: ContentStudioBriefDto;
    outline: ContentStudioOutlineItemDto[] | null;
    linkedChannelId: string | null;
    linkedVideoId: string | null;
    linkedDraftId: string | null;
    linkedDraftVersion: number | null;
    linkedChapterDraftId: string | null;
    linkedShortsCandidateId: string | null;
    linkedMediaAssetId: string | null;
    sources?: Array<{
      sourceType: ContentStudioSourceTypeDto;
      refId?: string | null;
      label: string;
      snapshotJson?: Record<string, unknown> | null;
    }>;
  }): Promise<ContentStudioProjectDto> {
    const created = await this.db.contentStudioProject.create({
      data: {
        workspaceId: input.workspaceId,
        createdByUserId: input.createdByUserId,
        title: input.title.trim().slice(0, 200),
        status: input.status as ContentStudioStatus,
        version: 1,
        language: input.language,
        contentFormat: input.contentFormat,
        contentDigest: input.contentDigest,
        briefJson: input.brief as unknown as Prisma.InputJsonValue,
        outlineJson: input.outline
          ? (input.outline as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        linkedChannelId: input.linkedChannelId,
        linkedVideoId: input.linkedVideoId,
        linkedDraftId: input.linkedDraftId,
        linkedDraftVersion: input.linkedDraftVersion,
        linkedChapterDraftId: input.linkedChapterDraftId,
        linkedShortsCandidateId: input.linkedShortsCandidateId,
        linkedMediaAssetId: input.linkedMediaAssetId,
        sources:
          input.sources && input.sources.length > 0
            ? {
                create: input.sources.map((s) => ({
                  workspaceId: input.workspaceId,
                  sourceType: s.sourceType as ContentStudioSourceType,
                  refId: s.refId ?? null,
                  label: s.label.slice(0, 200),
                  snapshotJson: s.snapshotJson
                    ? (s.snapshotJson as Prisma.InputJsonValue)
                    : Prisma.JsonNull,
                })),
              }
            : undefined,
      },
      include: { _count: { select: { sections: true, sources: true } } },
    });
    return this.mapProject(created);
  }

  async listProjects(
    workspaceId: string,
    filter: ListStudioProjectsFilter = {},
  ): Promise<{ projects: ContentStudioProjectDto[]; total: number }> {
    const limit = Math.min(Math.max(filter.limit ?? 30, 1), 100);
    const offset = Math.max(filter.offset ?? 0, 0);

    const where: Prisma.ContentStudioProjectWhereInput = { workspaceId };
    if (filter.status) {
      where.status = filter.status as ContentStudioStatus;
    } else if (!filter.includeArchived) {
      where.status = { not: ContentStudioStatus.ARCHIVED };
    }
    if (filter.language) where.language = filter.language;
    if (filter.contentFormat) where.contentFormat = filter.contentFormat;
    if (filter.search?.trim()) {
      where.title = { contains: filter.search.trim(), mode: 'insensitive' };
    }

    const [rows, total] = await Promise.all([
      this.db.contentStudioProject.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        take: limit,
        skip: offset,
        include: { _count: { select: { sections: true, sources: true } } },
      }),
      this.db.contentStudioProject.count({ where }),
    ]);
    return { projects: rows.map((r) => this.mapProject(r)), total };
  }

  async getProjectById(
    workspaceId: string,
    projectId: string,
  ): Promise<ContentStudioProjectDto | null> {
    const row = await this.db.contentStudioProject.findFirst({
      where: { id: projectId, workspaceId },
      include: { _count: { select: { sections: true, sources: true } } },
    });
    return row ? this.mapProject(row) : null;
  }

  async updateProjectWithOptimisticLock(
    workspaceId: string,
    projectId: string,
    expectedVersion: number,
    updates: {
      title?: string;
      status?: ContentStudioStatusDto;
      language?: Locale;
      contentFormat?: string;
      contentDigest?: string;
      brief?: ContentStudioBriefDto;
      outline?: ContentStudioOutlineItemDto[] | null;
      linkedChannelId?: string | null;
      linkedVideoId?: string | null;
      linkedDraftId?: string | null;
      linkedDraftVersion?: number | null;
      linkedPublishingPackageId?: string | null;
      linkedChapterDraftId?: string | null;
      linkedShortsCandidateId?: string | null;
      linkedMediaAssetId?: string | null;
      archivedAt?: Date | null;
    },
  ): Promise<{ status: 'ok'; project: ContentStudioProjectDto } | { status: 'conflict' } | { status: 'not_found' }> {
    const existing = await this.db.contentStudioProject.findFirst({
      where: { id: projectId, workspaceId },
      select: { id: true, version: true },
    });
    if (!existing) return { status: 'not_found' };
    if (existing.version !== expectedVersion) return { status: 'conflict' };

    const data: Prisma.ContentStudioProjectUncheckedUpdateManyInput = {
      version: { increment: 1 },
    };
    if (updates.title !== undefined) data.title = updates.title.trim().slice(0, 200);
    if (updates.status !== undefined) data.status = updates.status as ContentStudioStatus;
    if (updates.language !== undefined) data.language = updates.language;
    if (updates.contentFormat !== undefined) data.contentFormat = updates.contentFormat;
    if (updates.contentDigest !== undefined) data.contentDigest = updates.contentDigest;
    if (updates.brief !== undefined) data.briefJson = updates.brief as unknown as Prisma.InputJsonValue;
    if (updates.outline !== undefined) {
      data.outlineJson = updates.outline
        ? (updates.outline as unknown as Prisma.InputJsonValue)
        : Prisma.JsonNull;
    }
    if (updates.linkedChannelId !== undefined) data.linkedChannelId = updates.linkedChannelId;
    if (updates.linkedVideoId !== undefined) data.linkedVideoId = updates.linkedVideoId;
    if (updates.linkedDraftId !== undefined) data.linkedDraftId = updates.linkedDraftId;
    if (updates.linkedDraftVersion !== undefined) data.linkedDraftVersion = updates.linkedDraftVersion;
    if (updates.linkedPublishingPackageId !== undefined) {
      data.linkedPublishingPackageId = updates.linkedPublishingPackageId;
    }
    if (updates.linkedChapterDraftId !== undefined) data.linkedChapterDraftId = updates.linkedChapterDraftId;
    if (updates.linkedShortsCandidateId !== undefined) {
      data.linkedShortsCandidateId = updates.linkedShortsCandidateId;
    }
    if (updates.linkedMediaAssetId !== undefined) data.linkedMediaAssetId = updates.linkedMediaAssetId;
    if (updates.archivedAt !== undefined) data.archivedAt = updates.archivedAt;

    const updated = await this.db.contentStudioProject.updateMany({
      where: { id: projectId, workspaceId, version: expectedVersion },
      data,
    });
    if (updated.count === 0) return { status: 'conflict' };

    const fresh = await this.getProjectById(workspaceId, projectId);
    if (!fresh) return { status: 'not_found' };
    return { status: 'ok', project: fresh };
  }

  async deleteProject(workspaceId: string, projectId: string): Promise<boolean> {
    const res = await this.db.contentStudioProject.deleteMany({
      where: { id: projectId, workspaceId },
    });
    return res.count > 0;
  }

  // --------------------------------------------------------------------------
  // Sources (read-only snapshot links to real workspace entities)
  // --------------------------------------------------------------------------
  async listSources(workspaceId: string, projectId: string): Promise<ContentStudioSourceRefDto[]> {
    const rows = await this.db.contentStudioSourceRef.findMany({
      where: { workspaceId, projectId },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((r) => this.mapSource(r));
  }

  async addSourceRef(input: {
    workspaceId: string;
    projectId: string;
    sourceType: ContentStudioSourceTypeDto;
    refId?: string | null;
    label: string;
    snapshotJson?: Record<string, unknown> | null;
  }): Promise<ContentStudioSourceRefDto> {
    const created = await this.db.contentStudioSourceRef.create({
      data: {
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        sourceType: input.sourceType as ContentStudioSourceType,
        refId: input.refId ?? null,
        label: input.label.slice(0, 200),
        snapshotJson: input.snapshotJson
          ? (input.snapshotJson as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      },
    });
    return this.mapSource(created);
  }

  // --------------------------------------------------------------------------
  // Sections & Immutable Variants
  // --------------------------------------------------------------------------
  async listSections(workspaceId: string, projectId: string): Promise<ContentStudioSectionDto[]> {
    const rows = await this.db.contentStudioSection.findMany({
      where: { workspaceId, projectId },
      orderBy: { createdAt: 'asc' },
      include: { _count: { select: { variants: true } } },
    });
    return rows.map((r) => this.mapSection(r));
  }

  async getSectionById(
    workspaceId: string,
    projectId: string,
    sectionId: string,
  ): Promise<ContentStudioSectionDto | null> {
    const row = await this.db.contentStudioSection.findFirst({
      where: { id: sectionId, workspaceId, projectId },
      include: { _count: { select: { variants: true } } },
    });
    return row ? this.mapSection(row) : null;
  }

  async getSectionByType(
    workspaceId: string,
    projectId: string,
    sectionType: ContentStudioSectionTypeDto,
  ): Promise<ContentStudioSectionDto | null> {
    const row = await this.db.contentStudioSection.findFirst({
      where: {
        workspaceId,
        projectId,
        sectionType: sectionType as ContentStudioSectionType,
      },
      include: { _count: { select: { variants: true } } },
    });
    return row ? this.mapSection(row) : null;
  }

  async createOrAppendVariant(input: {
    workspaceId: string;
    projectId: string;
    sectionType: ContentStudioSectionTypeDto;
    origin: ContentStudioOriginDto;
    contentJson: Record<string, unknown>;
    label?: string | null;
    generationRunId?: string | null;
    providerId?: string | null;
    model?: string | null;
    inputTokens?: number | null;
    outputTokens?: number | null;
    totalTokens?: number | null;
    estimatedCostUsd?: number | null;
    changeSummary?: string | null;
    createdByUserId?: string | null;
    promoteIfNew?: boolean;
  }): Promise<{ section: ContentStudioSectionDto; variant: ContentStudioVariantDto; autoPromoted: boolean }> {
    const result = await this.db.$transaction(async (tx) => {
      let section = await tx.contentStudioSection.findFirst({
        where: {
          workspaceId: input.workspaceId,
          projectId: input.projectId,
          sectionType: input.sectionType as ContentStudioSectionType,
        },
      });
      const isNew = !section;
      if (!section) {
        section = await tx.contentStudioSection.create({
          data: {
            workspaceId: input.workspaceId,
            projectId: input.projectId,
            sectionType: input.sectionType as ContentStudioSectionType,
            version: 1,
            origin: input.origin as ContentStudioOrigin,
            contentJson: input.contentJson as Prisma.InputJsonValue,
            lastEditedByUserId: input.createdByUserId ?? null,
          },
        });
      }

      const lastVariant = await tx.contentStudioVariant.findFirst({
        where: { sectionId: section.id },
        orderBy: { variantNumber: 'desc' },
        select: { variantNumber: true },
      });
      const nextNum = (lastVariant?.variantNumber ?? 0) + 1;

      const variant = await tx.contentStudioVariant.create({
        data: {
          workspaceId: input.workspaceId,
          projectId: input.projectId,
          sectionId: section.id,
          sectionType: input.sectionType as ContentStudioSectionType,
          variantNumber: nextNum,
          origin: input.origin as ContentStudioOrigin,
          label: input.label?.slice(0, 140) ?? `Variant ${nextNum}`,
          contentJson: input.contentJson as Prisma.InputJsonValue,
          generationRunId: input.generationRunId ?? null,
          providerId: input.providerId ?? null,
          model: input.model ?? null,
          inputTokens: input.inputTokens ?? null,
          outputTokens: input.outputTokens ?? null,
          totalTokens: input.totalTokens ?? null,
          estimatedCostUsd: input.estimatedCostUsd ?? null,
          changeSummary: input.changeSummary?.slice(0, 240) ?? null,
          createdByUserId: input.createdByUserId ?? null,
        },
      });

      const autoPromoted = Boolean(isNew && (input.promoteIfNew ?? true));
      if (autoPromoted) {
        section = await tx.contentStudioSection.update({
          where: { id: section.id },
          data: { selectedVariantId: variant.id },
        });
      }

      const variantCount = await tx.contentStudioVariant.count({ where: { sectionId: section.id } });
      return { section: { ...section, _count: { variants: variantCount } }, variant, autoPromoted };
    });

    return {
      section: this.mapSection(result.section),
      variant: this.mapVariant(result.variant),
      autoPromoted: result.autoPromoted,
    };
  }

  async updateSectionContent(
    workspaceId: string,
    projectId: string,
    sectionId: string,
    expectedVersion: number,
    input: {
      contentJson: Record<string, unknown>;
      origin: ContentStudioOriginDto;
      userId: string;
      changeSummary?: string;
    },
  ): Promise<{ status: 'ok'; section: ContentStudioSectionDto; variant: ContentStudioVariantDto } | { status: 'conflict' } | { status: 'not_found' }> {
    const existing = await this.db.contentStudioSection.findFirst({
      where: { id: sectionId, workspaceId, projectId },
    });
    if (!existing) return { status: 'not_found' };
    if (existing.version !== expectedVersion) return { status: 'conflict' };

    const result = await this.db.$transaction(async (tx) => {
      const lastVariant = await tx.contentStudioVariant.findFirst({
        where: { sectionId },
        orderBy: { variantNumber: 'desc' },
        select: { variantNumber: true },
      });
      const variant = await tx.contentStudioVariant.create({
        data: {
          workspaceId,
          projectId,
          sectionId,
          sectionType: existing.sectionType,
          variantNumber: (lastVariant?.variantNumber ?? 0) + 1,
          origin: input.origin as ContentStudioOrigin,
          label: `Edit v${existing.version + 1}`,
          contentJson: input.contentJson as Prisma.InputJsonValue,
          changeSummary: input.changeSummary?.slice(0, 240) ?? 'Manual user edit',
          createdByUserId: input.userId,
        },
      });
      const upd = await tx.contentStudioSection.updateMany({
        where: { id: sectionId, workspaceId, version: expectedVersion },
        data: {
          version: { increment: 1 },
          origin: input.origin as ContentStudioOrigin,
          contentJson: input.contentJson as Prisma.InputJsonValue,
          selectedVariantId: variant.id,
          lastEditedByUserId: input.userId,
        },
      });
      if (upd.count === 0) return null;
      const fresh = await tx.contentStudioSection.findFirst({
        where: { id: sectionId },
        include: { _count: { select: { variants: true } } },
      });
      return fresh ? { section: fresh, variant } : null;
    });

    if (!result) return { status: 'conflict' };
    return {
      status: 'ok',
      section: this.mapSection(result.section),
      variant: this.mapVariant(result.variant),
    };
  }

  async selectVariant(
    workspaceId: string,
    projectId: string,
    sectionId: string,
    variantId: string,
    userId: string,
  ): Promise<ContentStudioSectionDto | null> {
    const variant = await this.db.contentStudioVariant.findFirst({
      where: { id: variantId, sectionId, projectId, workspaceId },
    });
    if (!variant) return null;

    const updated = await this.db.contentStudioSection.update({
      where: { id: sectionId },
      data: {
        version: { increment: 1 },
        origin: ContentStudioOrigin.USER_SELECTED,
        contentJson: variant.contentJson as Prisma.InputJsonValue,
        selectedVariantId: variant.id,
        lastEditedByUserId: userId,
      },
      include: { _count: { select: { variants: true } } },
    });
    return this.mapSection(updated);
  }

  async listVariants(
    workspaceId: string,
    projectId: string,
    sectionId?: string,
  ): Promise<ContentStudioVariantDto[]> {
    const rows = await this.db.contentStudioVariant.findMany({
      where: {
        workspaceId,
        projectId,
        ...(sectionId ? { sectionId } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => this.mapVariant(r));
  }

  // --------------------------------------------------------------------------
  // Generation Jobs (Idempotency & Progress Tracking)
  // --------------------------------------------------------------------------
  async findActiveJobByDedupeKey(
    workspaceId: string,
    dedupeKey: string,
  ): Promise<ContentStudioGenerationJobDto | null> {
    const row = await this.db.contentStudioGenerationJob.findFirst({
      where: {
        workspaceId,
        dedupeKey,
        status: { in: [ContentStudioJobStatus.QUEUED, ContentStudioJobStatus.PROCESSING] },
      },
    });
    return row ? this.mapJob(row) : null;
  }

  async createJob(input: {
    workspaceId: string;
    projectId: string;
    requestedByUserId: string;
    jobKind: string;
    taskTypes: ContentStudioTaskTypeDto[];
    dedupeKey?: string | null;
    steps: ContentStudioJobStepDto[];
  }): Promise<ContentStudioGenerationJobDto> {
    const created = await this.db.contentStudioGenerationJob.create({
      data: {
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        requestedByUserId: input.requestedByUserId,
        jobKind: input.jobKind,
        taskTypes: input.taskTypes,
        dedupeKey: input.dedupeKey ?? null,
        status: ContentStudioJobStatus.QUEUED,
        progressPct: 0,
        stepsJson: input.steps as unknown as Prisma.InputJsonValue,
      },
    });
    return this.mapJob(created);
  }

  async updateJob(
    workspaceId: string,
    jobId: string,
    updates: {
      status?: ContentStudioJobStatusDto;
      progressPct?: number;
      currentTask?: ContentStudioTaskTypeDto | null;
      steps?: ContentStudioJobStepDto[];
      queueJobId?: string | null;
      errorCategory?: string | null;
      errorMessageSafe?: string | null;
      startedAt?: Date | null;
      completedAt?: Date | null;
      cancelledAt?: Date | null;
    },
  ): Promise<ContentStudioGenerationJobDto | null> {
    const existing = await this.db.contentStudioGenerationJob.findFirst({
      where: { id: jobId, workspaceId },
      select: { id: true },
    });
    if (!existing) return null;

    const data: Prisma.ContentStudioGenerationJobUpdateInput = {};
    if (updates.status !== undefined) data.status = updates.status as ContentStudioJobStatus;
    if (updates.progressPct !== undefined) data.progressPct = updates.progressPct;
    if (updates.currentTask !== undefined) data.currentTask = updates.currentTask;
    if (updates.steps !== undefined) data.stepsJson = updates.steps as unknown as Prisma.InputJsonValue;
    if (updates.queueJobId !== undefined) data.queueJobId = updates.queueJobId;
    if (updates.errorCategory !== undefined) data.errorCategory = updates.errorCategory;
    if (updates.errorMessageSafe !== undefined) data.errorMessageSafe = updates.errorMessageSafe;
    if (updates.startedAt !== undefined) data.startedAt = updates.startedAt;
    if (updates.completedAt !== undefined) data.completedAt = updates.completedAt;
    if (updates.cancelledAt !== undefined) data.cancelledAt = updates.cancelledAt;

    const updated = await this.db.contentStudioGenerationJob.update({
      where: { id: jobId },
      data,
    });
    return this.mapJob(updated);
  }

  async listJobsForProject(
    workspaceId: string,
    projectId: string,
  ): Promise<ContentStudioGenerationJobDto[]> {
    const rows = await this.db.contentStudioGenerationJob.findMany({
      where: { workspaceId, projectId },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });
    return rows.map((r) => this.mapJob(r));
  }

  async getJobById(
    workspaceId: string,
    jobId: string,
  ): Promise<ContentStudioGenerationJobDto | null> {
    const row = await this.db.contentStudioGenerationJob.findFirst({
      where: { id: jobId, workspaceId },
    });
    return row ? this.mapJob(row) : null;
  }

  // --------------------------------------------------------------------------
  // Mappers
  // --------------------------------------------------------------------------
  private mapProject(row: {
    id: string;
    workspaceId: string;
    title: string;
    status: ContentStudioStatus;
    version: number;
    language: string;
    contentFormat: string;
    contentDigest: string;
    briefJson: Prisma.JsonValue;
    outlineJson: Prisma.JsonValue | null;
    linkedChannelId: string | null;
    linkedVideoId: string | null;
    linkedDraftId: string | null;
    linkedDraftVersion: number | null;
    linkedPublishingPackageId: string | null;
    linkedChapterDraftId: string | null;
    linkedShortsCandidateId: string | null;
    linkedMediaAssetId: string | null;
    createdByUserId: string;
    archivedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    _count?: { sections?: number; sources?: number };
  }): ContentStudioProjectDto {
    return {
      id: row.id,
      workspaceId: row.workspaceId,
      title: row.title,
      status: row.status as ContentStudioStatusDto,
      version: row.version,
      language: asLocale(row.language),
      contentFormat: row.contentFormat,
      contentDigest: row.contentDigest,
      brief: asRecord(row.briefJson) as unknown as ContentStudioBriefDto,
      outline: Array.isArray(row.outlineJson)
        ? (row.outlineJson as unknown as ContentStudioOutlineItemDto[])
        : null,
      linkedChannelId: row.linkedChannelId,
      linkedVideoId: row.linkedVideoId,
      linkedDraftId: row.linkedDraftId,
      linkedDraftVersion: row.linkedDraftVersion,
      linkedPublishingPackageId: row.linkedPublishingPackageId,
      linkedChapterDraftId: row.linkedChapterDraftId,
      linkedShortsCandidateId: row.linkedShortsCandidateId,
      linkedMediaAssetId: row.linkedMediaAssetId,
      createdByUserId: row.createdByUserId,
      archivedAt: row.archivedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      sectionCount: row._count?.sections,
      sourceCount: row._count?.sources,
    };
  }

  private mapSection(row: {
    id: string;
    workspaceId: string;
    projectId: string;
    sectionType: ContentStudioSectionType;
    version: number;
    origin: ContentStudioOrigin;
    contentJson: Prisma.JsonValue;
    selectedVariantId: string | null;
    lastEditedByUserId: string | null;
    createdAt: Date;
    updatedAt: Date;
    _count?: { variants?: number };
  }): ContentStudioSectionDto {
    return {
      id: row.id,
      workspaceId: row.workspaceId,
      projectId: row.projectId,
      sectionType: row.sectionType as ContentStudioSectionTypeDto,
      version: row.version,
      origin: row.origin as ContentStudioOriginDto,
      contentJson: asRecord(row.contentJson),
      selectedVariantId: row.selectedVariantId,
      lastEditedByUserId: row.lastEditedByUserId,
      variantCount: row._count?.variants,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private mapVariant(row: {
    id: string;
    workspaceId: string;
    projectId: string;
    sectionId: string;
    sectionType: ContentStudioSectionType;
    variantNumber: number;
    origin: ContentStudioOrigin;
    label: string | null;
    contentJson: Prisma.JsonValue;
    generationRunId: string | null;
    providerId: string | null;
    model: string | null;
    inputTokens: number | null;
    outputTokens: number | null;
    totalTokens: number | null;
    estimatedCostUsd: number | null;
    changeSummary: string | null;
    createdByUserId: string | null;
    createdAt: Date;
  }): ContentStudioVariantDto {
    return {
      id: row.id,
      workspaceId: row.workspaceId,
      projectId: row.projectId,
      sectionId: row.sectionId,
      sectionType: row.sectionType as ContentStudioSectionTypeDto,
      variantNumber: row.variantNumber,
      origin: row.origin as ContentStudioOriginDto,
      label: row.label,
      contentJson: asRecord(row.contentJson),
      generationRunId: row.generationRunId,
      providerId: row.providerId,
      model: row.model,
      inputTokens: row.inputTokens,
      outputTokens: row.outputTokens,
      totalTokens: row.totalTokens,
      estimatedCostUsd: row.estimatedCostUsd,
      changeSummary: row.changeSummary,
      createdByUserId: row.createdByUserId,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private mapSource(row: {
    id: string;
    workspaceId: string;
    projectId: string;
    sourceType: ContentStudioSourceType;
    refId: string | null;
    label: string;
    snapshotJson: Prisma.JsonValue | null;
    createdAt: Date;
  }): ContentStudioSourceRefDto {
    return {
      id: row.id,
      workspaceId: row.workspaceId,
      projectId: row.projectId,
      sourceType: row.sourceType as ContentStudioSourceTypeDto,
      refId: row.refId,
      label: row.label,
      snapshotJson: row.snapshotJson ? asRecord(row.snapshotJson) : null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private mapJob(row: {
    id: string;
    workspaceId: string;
    projectId: string;
    requestedByUserId: string;
    jobKind: string;
    taskTypes: string[];
    status: ContentStudioJobStatus;
    progressPct: number;
    currentTask: string | null;
    stepsJson: Prisma.JsonValue;
    queueJobId: string | null;
    errorCategory: string | null;
    errorMessageSafe: string | null;
    startedAt: Date | null;
    completedAt: Date | null;
    cancelledAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }): ContentStudioGenerationJobDto {
    return {
      id: row.id,
      workspaceId: row.workspaceId,
      projectId: row.projectId,
      requestedByUserId: row.requestedByUserId,
      jobKind: row.jobKind,
      taskTypes: row.taskTypes as ContentStudioTaskTypeDto[],
      status: row.status as ContentStudioJobStatusDto,
      progressPct: row.progressPct,
      currentTask: (row.currentTask as ContentStudioTaskTypeDto | null) ?? null,
      steps: Array.isArray(row.stepsJson)
        ? (row.stepsJson as unknown as ContentStudioJobStepDto[])
        : [],
      queueJobId: row.queueJobId,
      errorCategory: row.errorCategory,
      errorMessageSafe: row.errorMessageSafe,
      startedAt: row.startedAt?.toISOString() ?? null,
      completedAt: row.completedAt?.toISOString() ?? null,
      cancelledAt: row.cancelledAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}

export const contentStudioRepository = new ContentStudioRepository();
