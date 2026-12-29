import crypto from 'node:crypto';
import type {
  ContentStudioRepository,
  ListStudioProjectsFilter,
  VerifiedStudioLinks,
} from '../../server/repositories/content-studio.repository.ts';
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
} from '../../server/types.ts';

function id(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function createInMemoryContentStudioRepository() {
  const projects = new Map<string, ContentStudioProjectDto>();
  const sources = new Map<string, ContentStudioSourceRefDto>();
  const sections = new Map<string, ContentStudioSectionDto>();
  const variants = new Map<string, ContentStudioVariantDto>();
  const jobs = new Map<string, ContentStudioGenerationJobDto & { dedupeKey: string | null }>();

  const nowIso = () => new Date().toISOString();

  function refreshProjectCounts(projectId: string) {
    const p = projects.get(projectId);
    if (!p) return;
    p.sectionCount = Array.from(sections.values()).filter((s) => s.projectId === projectId).length;
    p.sourceCount = Array.from(sources.values()).filter((s) => s.projectId === projectId).length;
  }

  function refreshSectionCounts(sectionId: string) {
    const s = sections.get(sectionId);
    if (!s) return;
    s.variantCount = Array.from(variants.values()).filter((v) => v.sectionId === sectionId).length;
  }

  const repo = {
    async verifyLinks(
      _workspaceId: string,
      _links: Record<string, string | null | undefined>,
    ): Promise<VerifiedStudioLinks> {
      return {
        channelTitle: null,
        videoTitle: null,
        draftTitle: null,
        chapterDraftTitle: null,
        shortsCandidateTitle: null,
        mediaAssetTitle: null,
        missing: [],
      };
    },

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
      const pid = id('stp');
      const ts = nowIso();
      const project: ContentStudioProjectDto = {
        id: pid,
        workspaceId: input.workspaceId,
        createdByUserId: input.createdByUserId,
        title: input.title,
        status: input.status,
        language: input.language,
        contentFormat: input.contentFormat,
        version: 1,
        contentDigest: input.contentDigest,
        brief: structuredClone(input.brief),
        outline: input.outline ? structuredClone(input.outline) : null,
        linkedChannelId: input.linkedChannelId,
        linkedVideoId: input.linkedVideoId,
        linkedDraftId: input.linkedDraftId,
        linkedDraftVersion: input.linkedDraftVersion,
        linkedChapterDraftId: input.linkedChapterDraftId,
        linkedShortsCandidateId: input.linkedShortsCandidateId,
        linkedMediaAssetId: input.linkedMediaAssetId,
        linkedPublishingPackageId: null,
        sectionCount: 0,
        sourceCount: 0,
        archivedAt: null,
        createdAt: ts,
        updatedAt: ts,
      };
      projects.set(pid, project);
      if (input.sources) {
        for (const s of input.sources) {
          const sid = id('stsrc');
          sources.set(sid, {
            id: sid,
            workspaceId: input.workspaceId,
            projectId: pid,
            sourceType: s.sourceType,
            refId: s.refId ?? null,
            label: s.label,
            snapshotJson: s.snapshotJson ?? null,
            createdAt: ts,
          });
        }
      }
      refreshProjectCounts(pid);
      return structuredClone(project);
    },

    async listProjects(
      workspaceId: string,
      filter: ListStudioProjectsFilter = {},
    ): Promise<{ projects: ContentStudioProjectDto[]; total: number }> {
      let rows = Array.from(projects.values()).filter((p) => p.workspaceId === workspaceId);
      if (filter.status) {
        rows = rows.filter((p) => p.status === filter.status);
      } else if (!filter.includeArchived) {
        rows = rows.filter((p) => p.status !== 'ARCHIVED');
      }
      if (filter.language) rows = rows.filter((p) => p.language === filter.language);
      if (filter.search?.trim()) {
        const q = filter.search.trim().toLowerCase();
        rows = rows.filter((p) => p.title.toLowerCase().includes(q));
      }
      rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      const total = rows.length;
      const offset = filter.offset ?? 0;
      const limit = filter.limit ?? 30;
      return {
        projects: rows.slice(offset, offset + limit).map((r) => structuredClone(r)),
        total,
      };
    },

    async getProjectById(
      workspaceId: string,
      projectId: string,
    ): Promise<ContentStudioProjectDto | null> {
      const p = projects.get(projectId);
      if (!p || p.workspaceId !== workspaceId) return null;
      refreshProjectCounts(projectId);
      return structuredClone(p);
    },

    async updateProjectWithOptimisticLock(
      workspaceId: string,
      projectId: string,
      expectedVersion: number,
      updates: Record<string, unknown>,
    ) {
      const p = projects.get(projectId);
      if (!p || p.workspaceId !== workspaceId) return { status: 'not_found' as const };
      if (p.version !== expectedVersion) return { status: 'conflict' as const };

      if (typeof updates.title === 'string') p.title = updates.title;
      if (typeof updates.status === 'string') p.status = updates.status as ContentStudioStatusDto;
      if (updates.language === 'en' || updates.language === 'ar') p.language = updates.language;
      if (typeof updates.contentFormat === 'string') p.contentFormat = updates.contentFormat;
      if (typeof updates.contentDigest === 'string') p.contentDigest = updates.contentDigest;
      if (updates.brief) p.brief = structuredClone(updates.brief as ContentStudioBriefDto);
      if (updates.outline !== undefined) {
        p.outline = updates.outline ? structuredClone(updates.outline as ContentStudioOutlineItemDto[]) : null;
      }
      for (const k of [
        'linkedChannelId',
        'linkedVideoId',
        'linkedDraftId',
        'linkedDraftVersion',
        'linkedPublishingPackageId',
        'linkedChapterDraftId',
        'linkedShortsCandidateId',
        'linkedMediaAssetId',
      ] as const) {
        if (updates[k] !== undefined) {
          (p as unknown as Record<string, unknown>)[k] = updates[k];
        }
      }
      if (updates.archivedAt !== undefined) {
        p.archivedAt = updates.archivedAt instanceof Date ? updates.archivedAt.toISOString() : null;
      }
      p.version += 1;
      p.updatedAt = nowIso();
      return { status: 'ok' as const, project: structuredClone(p) };
    },

    async deleteProject(workspaceId: string, projectId: string): Promise<boolean> {
      const p = projects.get(projectId);
      if (!p || p.workspaceId !== workspaceId) return false;
      projects.delete(projectId);
      for (const [k, s] of sources) if (s.projectId === projectId) sources.delete(k);
      for (const [k, s] of sections) if (s.projectId === projectId) sections.delete(k);
      for (const [k, v] of variants) if (v.projectId === projectId) variants.delete(k);
      for (const [k, j] of jobs) if (j.projectId === projectId) jobs.delete(k);
      return true;
    },

    async listSources(workspaceId: string, projectId: string): Promise<ContentStudioSourceRefDto[]> {
      const p = projects.get(projectId);
      if (!p || p.workspaceId !== workspaceId) return [];
      return Array.from(sources.values())
        .filter((s) => s.projectId === projectId)
        .map((s) => structuredClone(s));
    },

    async listSections(workspaceId: string, projectId: string): Promise<ContentStudioSectionDto[]> {
      const p = projects.get(projectId);
      if (!p || p.workspaceId !== workspaceId) return [];
      return Array.from(sections.values())
        .filter((s) => s.projectId === projectId)
        .map((s) => structuredClone(s));
    },

    async getSectionById(
      workspaceId: string,
      projectId: string,
      sectionId: string,
    ): Promise<ContentStudioSectionDto | null> {
      const p = projects.get(projectId);
      const s = sections.get(sectionId);
      if (!p || p.workspaceId !== workspaceId || !s || s.projectId !== projectId) return null;
      return structuredClone(s);
    },

    async getSectionByType(
      workspaceId: string,
      projectId: string,
      sectionType: ContentStudioSectionTypeDto,
    ): Promise<ContentStudioSectionDto | null> {
      const p = projects.get(projectId);
      if (!p || p.workspaceId !== workspaceId) return null;
      const found = Array.from(sections.values()).find(
        (s) => s.projectId === projectId && s.sectionType === sectionType,
      );
      return found ? structuredClone(found) : null;
    },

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
    }) {
      const ts = nowIso();
      const foundSection = Array.from(sections.values()).find(
        (s) => s.projectId === input.projectId && s.sectionType === input.sectionType,
      );
      const isNew = !foundSection;
      const section: ContentStudioSectionDto = foundSection ?? {
        id: id('stsec'),
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        sectionType: input.sectionType,
        version: 1,
        origin: input.origin,
        contentJson: structuredClone(input.contentJson),
        selectedVariantId: null,
        lastEditedByUserId: input.createdByUserId ?? null,
        variantCount: 0,
        createdAt: ts,
        updatedAt: ts,
      };
      if (isNew) {
        sections.set(section.id, section);
      }

      const existingVars = Array.from(variants.values()).filter((v) => v.sectionId === section.id);
      const nextNum = existingVars.reduce((m, v) => Math.max(m, v.variantNumber), 0) + 1;
      const vid = id('stvar');
      const variant: ContentStudioVariantDto = {
        id: vid,
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        sectionId: section.id,
        sectionType: input.sectionType,
        variantNumber: nextNum,
        origin: input.origin,
        label: input.label ?? `Variant ${nextNum}`,
        contentJson: structuredClone(input.contentJson),
        generationRunId: input.generationRunId ?? null,
        providerId: input.providerId ?? null,
        model: input.model ?? null,
        inputTokens: input.inputTokens ?? null,
        outputTokens: input.outputTokens ?? null,
        totalTokens: input.totalTokens ?? null,
        estimatedCostUsd: input.estimatedCostUsd ?? null,
        changeSummary: input.changeSummary ?? null,
        createdByUserId: input.createdByUserId ?? null,
        createdAt: ts,
      };
      variants.set(vid, variant);

      const autoPromoted = Boolean(isNew && (input.promoteIfNew ?? true));
      if (autoPromoted) {
        section.selectedVariantId = vid;
      }
      refreshSectionCounts(section.id);
      refreshProjectCounts(input.projectId);
      return {
        section: structuredClone(section),
        variant: structuredClone(variant),
        autoPromoted,
      };
    },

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
    ) {
      const p = projects.get(projectId);
      const s = sections.get(sectionId);
      if (!p || p.workspaceId !== workspaceId || !s || s.projectId !== projectId) {
        return { status: 'not_found' as const };
      }
      if (s.version !== expectedVersion) return { status: 'conflict' as const };
      const ts = nowIso();
      const existingVars = Array.from(variants.values()).filter((v) => v.sectionId === s.id);
      const vid = id('stvar');
      const variant: ContentStudioVariantDto = {
        id: vid,
        workspaceId,
        projectId,
        sectionId: s.id,
        sectionType: s.sectionType,
        variantNumber: existingVars.reduce((m, v) => Math.max(m, v.variantNumber), 0) + 1,
        origin: input.origin,
        label: `Edit v${s.version + 1}`,
        contentJson: structuredClone(input.contentJson),
        generationRunId: null,
        providerId: null,
        model: null,
        inputTokens: null,
        outputTokens: null,
        totalTokens: null,
        estimatedCostUsd: null,
        changeSummary: input.changeSummary ?? 'Manual user edit',
        createdByUserId: input.userId,
        createdAt: ts,
      };
      variants.set(vid, variant);
      s.version += 1;
      s.origin = input.origin;
      s.contentJson = structuredClone(input.contentJson);
      s.selectedVariantId = vid;
      s.lastEditedByUserId = input.userId;
      s.updatedAt = ts;
      refreshSectionCounts(s.id);
      return {
        status: 'ok' as const,
        section: structuredClone(s),
        variant: structuredClone(variant),
      };
    },

    async selectVariant(
      workspaceId: string,
      projectId: string,
      sectionId: string,
      variantId: string,
      userId: string,
    ): Promise<ContentStudioSectionDto | null> {
      const p = projects.get(projectId);
      const s = sections.get(sectionId);
      const v = variants.get(variantId);
      if (!p || p.workspaceId !== workspaceId || !s || s.projectId !== projectId || !v || v.sectionId !== sectionId) {
        return null;
      }
      s.version += 1;
      s.origin = 'USER_SELECTED';
      s.contentJson = structuredClone(v.contentJson);
      s.selectedVariantId = v.id;
      s.lastEditedByUserId = userId;
      s.updatedAt = nowIso();
      return structuredClone(s);
    },

    async listVariants(
      workspaceId: string,
      projectId: string,
      sectionId?: string,
    ): Promise<ContentStudioVariantDto[]> {
      const p = projects.get(projectId);
      if (!p || p.workspaceId !== workspaceId) return [];
      return Array.from(variants.values())
        .filter((v) => v.projectId === projectId && (!sectionId || v.sectionId === sectionId))
        .sort((a, b) => b.variantNumber - a.variantNumber)
        .map((v) => structuredClone(v));
    },

    async findActiveJobByDedupeKey(
      workspaceId: string,
      dedupeKey: string,
    ): Promise<ContentStudioGenerationJobDto | null> {
      const found = Array.from(jobs.values()).find(
        (j) =>
          j.workspaceId === workspaceId &&
          j.dedupeKey === dedupeKey &&
          (j.status === 'QUEUED' || j.status === 'PROCESSING'),
      );
      if (!found) return null;
      const { dedupeKey: _, ...dto } = found;
      return structuredClone(dto);
    },

    async createJob(input: {
      workspaceId: string;
      projectId: string;
      requestedByUserId: string;
      jobKind: string;
      taskTypes: ContentStudioTaskTypeDto[];
      dedupeKey?: string | null;
      steps: ContentStudioJobStepDto[];
    }): Promise<ContentStudioGenerationJobDto> {
      const jid = id('stjob');
      const ts = nowIso();
      const job = {
        id: jid,
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        requestedByUserId: input.requestedByUserId,
        queueJobId: null,
        jobKind: input.jobKind,
        taskTypes: [...input.taskTypes],
        dedupeKey: input.dedupeKey ?? null,
        status: 'QUEUED' as ContentStudioJobStatusDto,
        currentTask: null,
        progressPct: 0,
        steps: structuredClone(input.steps),
        errorCategory: null,
        errorMessageSafe: null,
        startedAt: null,
        completedAt: null,
        cancelledAt: null,
        createdAt: ts,
        updatedAt: ts,
      };
      jobs.set(jid, job);
      const { dedupeKey: _, ...dto } = job;
      return structuredClone(dto);
    },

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
      const job = jobs.get(jobId);
      if (!job || job.workspaceId !== workspaceId) return null;
      if (updates.status !== undefined) job.status = updates.status;
      if (updates.progressPct !== undefined) job.progressPct = updates.progressPct;
      if (updates.currentTask !== undefined) job.currentTask = updates.currentTask;
      if (updates.steps !== undefined) job.steps = structuredClone(updates.steps);
      if (updates.queueJobId !== undefined) job.queueJobId = updates.queueJobId;
      if (updates.errorCategory !== undefined) job.errorCategory = updates.errorCategory;
      if (updates.errorMessageSafe !== undefined) job.errorMessageSafe = updates.errorMessageSafe;
      if (updates.startedAt !== undefined) job.startedAt = updates.startedAt?.toISOString() ?? null;
      if (updates.completedAt !== undefined) job.completedAt = updates.completedAt?.toISOString() ?? null;
      if (updates.cancelledAt !== undefined) job.cancelledAt = updates.cancelledAt?.toISOString() ?? null;
      job.updatedAt = nowIso();
      const { dedupeKey: _, ...dto } = job;
      return structuredClone(dto);
    },

    async listJobsForProject(
      workspaceId: string,
      projectId: string,
    ): Promise<ContentStudioGenerationJobDto[]> {
      return Array.from(jobs.values())
        .filter((j) => j.workspaceId === workspaceId && j.projectId === projectId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(({ dedupeKey: _, ...dto }) => structuredClone(dto));
    },

    async getJobById(
      workspaceId: string,
      jobId: string,
    ): Promise<ContentStudioGenerationJobDto | null> {
      const job = jobs.get(jobId);
      if (!job || job.workspaceId !== workspaceId) return null;
      const { dedupeKey: _, ...dto } = job;
      return structuredClone(dto);
    },
  };

  return {
    repo: repo as unknown as ContentStudioRepository,
    projects,
    sections,
    variants,
    jobs,
  };
}
