import {
  aiContentEngineService,
  type AiContentEngineService,
} from '../ai/content-engine.service.ts';
import { AiGatewayError, classifyProviderError, sanitizeAiErrorMessage } from '../ai/errors.ts';
import { aiOrchestrator, type AiOrchestrator } from '../ai/orchestrator.ts';
import { EXTERNAL_PUBLISHING_DISABLED_CODE } from '../publishing/guard.ts';
import { publishingService, type PublishingService } from '../publishing/publishing.service.ts';
import { auditRepository, type AuditRepository } from '../repositories/audit.repository.ts';
import {
  lintTitlePackage,
  mergeTitleLintIntoSection,
  ToolkitTitleLintError,
} from '../toolkit/toolkit.title.ts';
import type { runToolkitTool } from '../toolkit/toolkit.runner.ts';
import {
  contentDraftRepository,
  type ContentDraftRepository,
} from '../repositories/content-draft.repository.ts';
import {
  contentStudioRepository,
  type ContentStudioRepository,
  type ListStudioProjectsFilter,
} from '../repositories/content-studio.repository.ts';
import type {
  AiProviderId,
  ContentDraftDto,
  ContentStudioAssemblyDto,
  ContentStudioBriefDto,
  ContentStudioGenerationJobDto,
  ContentStudioJobStepDto,
  ContentStudioOutlineItemDto,
  ContentStudioProjectDto,
  ContentStudioSectionDto,
  ContentStudioSectionTypeDto,
  ContentStudioSourceRefDto,
  ContentStudioSourceTypeDto,
  ContentStudioStatusDto,
  ContentStudioTaskTypeDto,
  ContentStudioThumbnailConceptDto,
  ContentStudioUsageSummaryDto,
  ContentStudioVariantDto,
  Locale,
  PublishingPackageDto,
  UserRole,
} from '../types.ts';
import {
  assertStudioPermission,
  assertValidStudioTransition,
  computeStudioProjectDigest,
  ContentStudioLifecycleError,
  isValidTaskType,
  SECTION_TO_TASK_TYPE,
  shouldAutoApplyGeneratedVariant,
  STUDIO_PIPELINE_ORDER,
  TASK_TO_SECTION_TYPE,
} from './lifecycle.ts';
import {
  buildBriefAnalysisPrompt,
  buildOutlineGeneratePrompt,
  buildThumbnailConceptsPrompt,
} from './prompts.ts';
import {
  normalizeBriefInput,
  parseBriefAnalysisOutput,
  parseOutlineOutput,
  parseThumbnailConceptsOutput,
  validateOutlineItems,
  validateStudioBrief,
  type BriefValidationIssue,
} from './validation.ts';

export interface StudioActorContext {
  workspaceId: string;
  userId: string;
  userEmail: string;
  userRole: UserRole;
  ipAddress: string;
}

export class ContentStudioServiceError extends Error {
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

export interface ContentStudioServiceDeps {
  repo?: ContentStudioRepository;
  orchestrator?: AiOrchestrator;
  contentEngine?: AiContentEngineService;
  draftRepo?: ContentDraftRepository;
  publishingSvc?: PublishingService;
  auditRepo?: AuditRepository;
  titleLinter?: typeof lintTitlePackage;
  toolkitRoot?: string;
  isToolkitAvailable?: (root?: string) => boolean;
  toolkitRunner?: typeof runToolkitTool;
}

export interface CreateStudioProjectInput {
  title?: string;
  language?: Locale;
  contentFormat?: string;
  brief?: Partial<ContentStudioBriefDto>;
  contentIdea?: string;
  mainTopic?: string;
  linkedChannelId?: string | null;
  linkedVideoId?: string | null;
  linkedDraftId?: string | null;
  linkedChapterDraftId?: string | null;
  linkedShortsCandidateId?: string | null;
  linkedMediaAssetId?: string | null;
  sources?: Array<{
    sourceType: ContentStudioSourceTypeDto;
    refId?: string | null;
    label: string;
    snapshotJson?: Record<string, unknown> | null;
  }>;
}

export interface UpdateStudioProjectInput {
  expectedVersion: number;
  title?: string;
  status?: ContentStudioStatusDto;
  language?: Locale;
  contentFormat?: string;
  brief?: Partial<ContentStudioBriefDto>;
  outline?: ContentStudioOutlineItemDto[] | null;
  linkedChannelId?: string | null;
  linkedVideoId?: string | null;
  linkedDraftId?: string | null;
  linkedChapterDraftId?: string | null;
  linkedShortsCandidateId?: string | null;
  linkedMediaAssetId?: string | null;
}

function asStringArray(val: unknown): string[] {
  return Array.isArray(val) ? val.filter((x): x is string => typeof x === 'string') : [];
}

export class ContentStudioService {
  private readonly repo: ContentStudioRepository;
  private readonly orchestrator: AiOrchestrator;
  private readonly contentEngine: AiContentEngineService;
  private readonly draftRepo: ContentDraftRepository;
  private readonly publishingSvc: PublishingService;
  private readonly auditRepo: AuditRepository;
  private readonly titleLinter: typeof lintTitlePackage;
  private readonly toolkitRoot?: string;
  private readonly isToolkitAvailable?: (root?: string) => boolean;
  private readonly toolkitRunner?: typeof runToolkitTool;

  constructor(deps: ContentStudioServiceDeps = {}) {
    this.repo = deps.repo ?? contentStudioRepository;
    this.orchestrator = deps.orchestrator ?? aiOrchestrator;
    this.contentEngine = deps.contentEngine ?? aiContentEngineService;
    this.draftRepo = deps.draftRepo ?? contentDraftRepository;
    this.publishingSvc = deps.publishingSvc ?? publishingService;
    this.auditRepo = deps.auditRepo ?? auditRepository;
    this.titleLinter = deps.titleLinter ?? lintTitlePackage;
    this.toolkitRoot = deps.toolkitRoot;
    this.isToolkitAvailable = deps.isToolkitAvailable;
    this.toolkitRunner = deps.toolkitRunner;
  }

  private async audit(
    actor: StudioActorContext,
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

  private async requireProject(
    workspaceId: string,
    projectId: string,
  ): Promise<ContentStudioProjectDto> {
    const project = await this.repo.getProjectById(workspaceId, projectId);
    if (!project) {
      throw new ContentStudioServiceError(
        'STUDIO_PROJECT_NOT_FOUND',
        'AI Content Studio project was not found in this workspace.',
        404,
      );
    }
    return project;
  }

  // ============================================================================
  // Projects CRUD & Sources
  // ============================================================================

  async createProject(
    actor: StudioActorContext,
    input: CreateStudioProjectInput,
  ): Promise<ContentStudioProjectDto> {
    assertStudioPermission(actor.userRole, 'studio:write');

    const language: Locale = input.language === 'ar' ? 'ar' : 'en';
    const rawBrief: Record<string, unknown> = {
      ...(input.brief ?? {}),
      ...(input.contentIdea !== undefined ? { contentIdea: input.contentIdea } : {}),
      ...(input.mainTopic !== undefined ? { mainTopic: input.mainTopic } : {}),
      language: input.brief?.language ?? language,
      contentFormat: input.contentFormat ?? input.brief?.contentFormat ?? 'educational',
    };

    const brief = normalizeBriefInput(rawBrief, language);
    const title =
      input.title?.trim() ||
      brief.workingTitle ||
      brief.mainTopic ||
      brief.contentIdea.slice(0, 80) ||
      (language === 'ar' ? 'مشروع محتوى جديد' : 'Untitled Content Project');

    const linkCheck = await this.repo.verifyLinks(actor.workspaceId, {
      linkedChannelId: input.linkedChannelId ?? null,
      linkedVideoId: input.linkedVideoId ?? null,
      linkedDraftId: input.linkedDraftId ?? null,
      linkedChapterDraftId: input.linkedChapterDraftId ?? null,
      linkedShortsCandidateId: input.linkedShortsCandidateId ?? null,
      linkedMediaAssetId: input.linkedMediaAssetId ?? null,
    });
    if (linkCheck.missing.length > 0) {
      throw new ContentStudioServiceError(
        'INVALID_REFERENCE',
        `Referenced workspace records were not found: ${linkCheck.missing.join(', ')}.`,
        404,
        { missing: linkCheck.missing },
      );
    }

    const digest = computeStudioProjectDigest({
      title,
      language: brief.language,
      contentFormat: brief.contentFormat,
      brief,
      outline: null,
      linkedChannelId: input.linkedChannelId ?? null,
      linkedVideoId: input.linkedVideoId ?? null,
      linkedChapterDraftId: input.linkedChapterDraftId ?? null,
      linkedShortsCandidateId: input.linkedShortsCandidateId ?? null,
      linkedMediaAssetId: input.linkedMediaAssetId ?? null,
    });

    const initialStatus: ContentStudioStatusDto =
      brief.mainTopic || brief.contentIdea.length >= 3 ? 'BRIEF_READY' : 'IDEA';

    const created = await this.repo.createProject({
      workspaceId: actor.workspaceId,
      createdByUserId: actor.userId,
      title,
      status: initialStatus,
      language: brief.language,
      contentFormat: brief.contentFormat,
      contentDigest: digest,
      brief,
      outline: null,
      linkedChannelId: input.linkedChannelId ?? null,
      linkedVideoId: input.linkedVideoId ?? null,
      linkedDraftId: input.linkedDraftId ?? null,
      linkedDraftVersion: null,
      linkedChapterDraftId: input.linkedChapterDraftId ?? null,
      linkedShortsCandidateId: input.linkedShortsCandidateId ?? null,
      linkedMediaAssetId: input.linkedMediaAssetId ?? null,
      sources: input.sources,
    });

    await this.audit(actor, 'studio.project_created', 'content_studio_project', created.id, 'success', {
      language: created.language,
      status: created.status,
      sourceCount: input.sources?.length ?? 0,
    });

    return created;
  }

  async listProjects(
    actor: StudioActorContext,
    filter: ListStudioProjectsFilter = {},
  ): Promise<{ projects: ContentStudioProjectDto[]; total: number }> {
    assertStudioPermission(actor.userRole, 'studio:read');
    return this.repo.listProjects(actor.workspaceId, filter);
  }

  async getProject(
    actor: StudioActorContext,
    projectId: string,
  ): Promise<{
    project: ContentStudioProjectDto;
    sections: ContentStudioSectionDto[];
    sources: ContentStudioSourceRefDto[];
    jobs: ContentStudioGenerationJobDto[];
  }> {
    assertStudioPermission(actor.userRole, 'studio:read');
    const project = await this.requireProject(actor.workspaceId, projectId);
    const [sections, sources, jobs] = await Promise.all([
      this.repo.listSections(actor.workspaceId, projectId),
      this.repo.listSources(actor.workspaceId, projectId),
      this.repo.listJobsForProject(actor.workspaceId, projectId),
    ]);
    return { project, sections, sources, jobs };
  }

  async updateProject(
    actor: StudioActorContext,
    projectId: string,
    input: UpdateStudioProjectInput,
  ): Promise<ContentStudioProjectDto> {
    assertStudioPermission(actor.userRole, 'studio:write');
    if (typeof input.expectedVersion !== 'number' || !Number.isInteger(input.expectedVersion)) {
      throw new ContentStudioServiceError(
        'EXPECTED_VERSION_REQUIRED',
        'expectedVersion integer is required for optimistic locking.',
        400,
      );
    }

    const existing = await this.requireProject(actor.workspaceId, projectId);
    if (existing.version !== input.expectedVersion) {
      throw new ContentStudioServiceError(
        'VERSION_CONFLICT',
        `Project was modified by another request (expected v${input.expectedVersion}, current v${existing.version}).`,
        409,
        { expectedVersion: input.expectedVersion, currentVersion: existing.version },
      );
    }

    const nextStatus = input.status ?? existing.status;
    if (input.status) {
      assertValidStudioTransition(existing.status, input.status);
    }

    const mergedBrief = input.brief
      ? normalizeBriefInput({ ...existing.brief, ...input.brief }, input.language ?? existing.language)
      : existing.brief;
    const nextTitle = input.title?.trim() || existing.title;
    const nextLanguage = input.language ?? mergedBrief.language ?? existing.language;
    const nextFormat = input.contentFormat ?? mergedBrief.contentFormat ?? existing.contentFormat;
    const nextOutline = input.outline !== undefined ? input.outline : existing.outline;

    const nextLinks = {
      linkedChannelId: input.linkedChannelId !== undefined ? input.linkedChannelId : existing.linkedChannelId,
      linkedVideoId: input.linkedVideoId !== undefined ? input.linkedVideoId : existing.linkedVideoId,
      linkedDraftId: input.linkedDraftId !== undefined ? input.linkedDraftId : existing.linkedDraftId,
      linkedChapterDraftId:
        input.linkedChapterDraftId !== undefined ? input.linkedChapterDraftId : existing.linkedChapterDraftId,
      linkedShortsCandidateId:
        input.linkedShortsCandidateId !== undefined
          ? input.linkedShortsCandidateId
          : existing.linkedShortsCandidateId,
      linkedMediaAssetId:
        input.linkedMediaAssetId !== undefined ? input.linkedMediaAssetId : existing.linkedMediaAssetId,
    };

    const linkCheck = await this.repo.verifyLinks(actor.workspaceId, nextLinks);
    if (linkCheck.missing.length > 0) {
      throw new ContentStudioServiceError(
        'INVALID_REFERENCE',
        `Referenced workspace records were not found: ${linkCheck.missing.join(', ')}.`,
        404,
      );
    }

    const digest = computeStudioProjectDigest({
      title: nextTitle,
      language: nextLanguage,
      contentFormat: nextFormat,
      brief: mergedBrief,
      outline: nextOutline,
      linkedChannelId: nextLinks.linkedChannelId,
      linkedVideoId: nextLinks.linkedVideoId,
      linkedChapterDraftId: nextLinks.linkedChapterDraftId,
      linkedShortsCandidateId: nextLinks.linkedShortsCandidateId,
      linkedMediaAssetId: nextLinks.linkedMediaAssetId,
    });

    const res = await this.repo.updateProjectWithOptimisticLock(
      actor.workspaceId,
      projectId,
      input.expectedVersion,
      {
        title: nextTitle,
        status: nextStatus,
        language: nextLanguage,
        contentFormat: nextFormat,
        contentDigest: digest,
        brief: mergedBrief,
        outline: nextOutline,
        ...nextLinks,
        archivedAt: nextStatus === 'ARCHIVED' ? new Date() : existing.archivedAt ? null : undefined,
      },
    );

    if (res.status === 'conflict') {
      throw new ContentStudioServiceError(
        'VERSION_CONFLICT',
        'Project update conflicted with a concurrent write.',
        409,
      );
    }
    if (res.status === 'not_found') {
      throw new ContentStudioServiceError('STUDIO_PROJECT_NOT_FOUND', 'Project not found.', 404);
    }

    await this.audit(actor, 'studio.project_updated', 'content_studio_project', projectId, 'success', {
      version: res.project.version,
      status: res.project.status,
    });

    return res.project;
  }

  async deleteProject(actor: StudioActorContext, projectId: string): Promise<void> {
    assertStudioPermission(actor.userRole, 'studio:delete');
    const deleted = await this.repo.deleteProject(actor.workspaceId, projectId);
    if (!deleted) {
      throw new ContentStudioServiceError('STUDIO_PROJECT_NOT_FOUND', 'Project not found.', 404);
    }
    await this.audit(actor, 'studio.project_deleted', 'content_studio_project', projectId, 'success', {});
  }

  async getProjectHistory(
    actor: StudioActorContext,
    projectId: string,
  ): Promise<{
    project: ContentStudioProjectDto;
    variants: ContentStudioVariantDto[];
    jobs: ContentStudioGenerationJobDto[];
  }> {
    assertStudioPermission(actor.userRole, 'studio:read');
    const project = await this.requireProject(actor.workspaceId, projectId);
    const [variants, jobs] = await Promise.all([
      this.repo.listVariants(actor.workspaceId, projectId),
      this.repo.listJobsForProject(actor.workspaceId, projectId),
    ]);
    return { project, variants, jobs };
  }

  async getProjectSources(
    actor: StudioActorContext,
    projectId: string,
  ): Promise<ContentStudioSourceRefDto[]> {
    assertStudioPermission(actor.userRole, 'studio:read');
    await this.requireProject(actor.workspaceId, projectId);
    return this.repo.listSources(actor.workspaceId, projectId);
  }

  // ============================================================================
  // Brief & Outline
  // ============================================================================

  async validateBrief(
    actor: StudioActorContext,
    projectId: string,
    rawBrief: unknown,
  ): Promise<{ valid: boolean; brief?: ContentStudioBriefDto; issues: BriefValidationIssue[] }> {
    assertStudioPermission(actor.userRole, 'studio:read');
    const project = await this.requireProject(actor.workspaceId, projectId);
    const res = validateStudioBrief(rawBrief ?? project.brief, project.language);
    return { valid: res.ok, brief: res.value, issues: res.issues };
  }

  async updateBrief(
    actor: StudioActorContext,
    projectId: string,
    input: { expectedVersion: number; brief: unknown; title?: string },
  ): Promise<ContentStudioProjectDto> {
    assertStudioPermission(actor.userRole, 'studio:write');
    const project = await this.requireProject(actor.workspaceId, projectId);
    const validated = validateStudioBrief(input.brief, project.language);
    if (!validated.ok || !validated.value) {
      throw new ContentStudioServiceError(
        'INVALID_BRIEF',
        validated.issues.map((i) => i.message).join(' '),
        422,
        { issues: validated.issues },
      );
    }

    const nextStatus: ContentStudioStatusDto =
      project.status === 'IDEA' ? 'BRIEF_READY' : project.status;

    return this.updateProject(actor, projectId, {
      expectedVersion: input.expectedVersion,
      title: input.title ?? (validated.value.workingTitle || project.title),
      language: validated.value.language,
      contentFormat: validated.value.contentFormat,
      brief: validated.value,
      status: nextStatus,
    });
  }

  async getOutline(
    actor: StudioActorContext,
    projectId: string,
  ): Promise<{ outline: ContentStudioOutlineItemDto[] | null; section: ContentStudioSectionDto | null }> {
    assertStudioPermission(actor.userRole, 'studio:read');
    const project = await this.requireProject(actor.workspaceId, projectId);
    const section = await this.repo.getSectionByType(actor.workspaceId, projectId, 'OUTLINE');
    return { outline: project.outline, section };
  }

  async updateOutline(
    actor: StudioActorContext,
    projectId: string,
    input: { expectedVersion: number; outline: unknown },
  ): Promise<ContentStudioProjectDto> {
    assertStudioPermission(actor.userRole, 'studio:write');
    const validated = validateOutlineItems(input.outline);
    if (!validated.ok || !validated.value) {
      throw new ContentStudioServiceError(
        'INVALID_OUTLINE',
        validated.issues.map((i) => i.message).join(' '),
        422,
        { issues: validated.issues },
      );
    }

    const existingSection = await this.repo.getSectionByType(actor.workspaceId, projectId, 'OUTLINE');
    if (existingSection) {
      await this.repo.updateSectionContent(
        actor.workspaceId,
        projectId,
        existingSection.id,
        existingSection.version,
        {
          contentJson: { items: validated.value },
          origin: 'USER_EDITED',
          userId: actor.userId,
          changeSummary: 'Outline edited and reordered by user',
        },
      );
    } else {
      await this.repo.createOrAppendVariant({
        workspaceId: actor.workspaceId,
        projectId,
        sectionType: 'OUTLINE',
        origin: 'USER_EDITED',
        contentJson: { items: validated.value },
        changeSummary: 'Outline created by user',
        createdByUserId: actor.userId,
        promoteIfNew: true,
      });
    }

    return this.updateProject(actor, projectId, {
      expectedVersion: input.expectedVersion,
      outline: validated.value,
    });
  }

  // ============================================================================
  // AI Generation Orchestration (Reuses AiOrchestrator & AiContentEngineService)
  // ============================================================================

  async runGenerationJob(
    actor: StudioActorContext,
    projectId: string,
    options: {
      taskTypes?: ContentStudioTaskTypeDto[];
      overrideProviderId?: AiProviderId;
      overrideModel?: string;
      forceRegenerate?: boolean;
    } = {},
  ): Promise<ContentStudioGenerationJobDto> {
    assertStudioPermission(actor.userRole, 'studio:generate');
    const project = await this.requireProject(actor.workspaceId, projectId);
    const briefCheck = validateStudioBrief(project.brief, project.language);
    if (!briefCheck.ok || !briefCheck.value) {
      throw new ContentStudioServiceError(
        'INVALID_BRIEF',
        `Complete the content brief before generating: ${briefCheck.issues.map((i) => i.message).join(' ')}`,
        422,
        { issues: briefCheck.issues },
      );
    }

    const requestedTasks: ContentStudioTaskTypeDto[] =
      options.taskTypes && options.taskTypes.length > 0
        ? options.taskTypes.filter((t): t is ContentStudioTaskTypeDto => isValidTaskType(t))
        : [...STUDIO_PIPELINE_ORDER];

    if (requestedTasks.length === 0) {
      throw new ContentStudioServiceError('INVALID_TASK_TYPE', 'No valid generation tasks requested.', 400);
    }

    const dedupeKey = `studio:${projectId}:${requestedTasks.join(',')}`;
    const existingActive = await this.repo.findActiveJobByDedupeKey(actor.workspaceId, dedupeKey);
    if (existingActive) {
      return existingActive;
    }

    const steps: ContentStudioJobStepDto[] = requestedTasks.map((taskType) => ({
      taskType,
      status: 'PENDING',
      startedAt: null,
      completedAt: null,
      variantId: null,
      providerId: null,
      model: null,
      errorCategory: null,
      errorMessageSafe: null,
    }));

    const job = await this.repo.createJob({
      workspaceId: actor.workspaceId,
      projectId,
      requestedByUserId: actor.userId,
      jobKind: requestedTasks.length === STUDIO_PIPELINE_ORDER.length ? 'FULL_PIPELINE' : 'SINGLE_OR_SUBSET',
      taskTypes: requestedTasks,
      dedupeKey,
      steps,
    });

    await this.audit(actor, 'studio.generation_started', 'content_studio_job', job.id, 'success', {
      projectId,
      taskCount: requestedTasks.length,
    });

    // Execute synchronously inside bounded service call so partial results & failures are accurately persisted
    return this.executeJob(actor, project, briefCheck.value, job, options);
  }

  private async executeJob(
    actor: StudioActorContext,
    project: ContentStudioProjectDto,
    brief: ContentStudioBriefDto,
    job: ContentStudioGenerationJobDto,
    options: {
      overrideProviderId?: AiProviderId;
      overrideModel?: string;
    },
  ): Promise<ContentStudioGenerationJobDto> {
    const sources = await this.repo.listSources(actor.workspaceId, project.id);
    const steps = [...job.steps];
    const startedAt = new Date();
    let completedCount = 0;
    let failedCount = 0;
    let lastErrorCategory: string | null = null;
    let lastErrorMessage: string | null = null;

    await this.repo.updateJob(actor.workspaceId, job.id, {
      status: 'PROCESSING',
      startedAt,
      progressPct: 0,
      steps,
    });

    for (let i = 0; i < steps.length; i += 1) {
      const freshJob = await this.repo.getJobById(actor.workspaceId, job.id);
      if (freshJob?.status === 'CANCELLED') {
        steps[i].status = 'CANCELLED';
        continue;
      }

      const step = steps[i];
      step.status = 'RUNNING';
      step.startedAt = new Date().toISOString();
      await this.repo.updateJob(actor.workspaceId, job.id, {
        currentTask: step.taskType,
        progressPct: Math.round((i / steps.length) * 100),
        steps,
      });

      try {
        const outcome = await this.executeSingleTask(actor, project, brief, sources, step.taskType, options);
        step.status = 'COMPLETED';
        step.completedAt = new Date().toISOString();
        step.variantId = outcome.variant.id;
        step.providerId = outcome.variant.providerId;
        step.model = outcome.variant.model;
        completedCount += 1;
      } catch (error) {
        const classified =
          error instanceof AiGatewayError
            ? error
            : classifyProviderError(error, 'AI Provider');
        step.status = 'FAILED';
        step.completedAt = new Date().toISOString();
        step.errorCategory = classified.category;
        step.errorMessageSafe = sanitizeAiErrorMessage(classified.message);
        lastErrorCategory = classified.category;
        lastErrorMessage = step.errorMessageSafe;
        failedCount += 1;
      }
    }

    const finalJobCheck = await this.repo.getJobById(actor.workspaceId, job.id);
    const finalStatus =
      finalJobCheck?.status === 'CANCELLED'
        ? 'CANCELLED'
        : completedCount === steps.length
          ? 'COMPLETED'
          : completedCount > 0 && failedCount > 0
            ? 'PARTIAL'
            : 'FAILED';

    const finished = await this.repo.updateJob(actor.workspaceId, job.id, {
      status: finalStatus,
      currentTask: null,
      progressPct: 100,
      steps,
      completedAt: new Date(),
      errorCategory: lastErrorCategory,
      errorMessageSafe: lastErrorMessage,
    });

    if (completedCount > 0 && (project.status === 'IDEA' || project.status === 'BRIEF_READY')) {
      const freshProject = await this.repo.getProjectById(actor.workspaceId, project.id);
      if (freshProject) {
        await this.repo.updateProjectWithOptimisticLock(
          actor.workspaceId,
          project.id,
          freshProject.version,
          { status: 'DRAFT_READY' },
        );
      }
    }

    await this.audit(
      actor,
      'studio.generation_finished',
      'content_studio_job',
      job.id,
      finalStatus === 'FAILED' ? 'error' : 'success',
      {
        projectId: project.id,
        status: finalStatus,
        completedCount,
        failedCount,
      },
    );

    return finished ?? job;
  }

  private async executeSingleTask(
    actor: StudioActorContext,
    project: ContentStudioProjectDto,
    brief: ContentStudioBriefDto,
    sources: ContentStudioSourceRefDto[],
    taskType: ContentStudioTaskTypeDto,
    options: { overrideProviderId?: AiProviderId; overrideModel?: string },
  ): Promise<{ section: ContentStudioSectionDto; variant: ContentStudioVariantDto }> {
    const sectionType = TASK_TO_SECTION_TYPE[taskType];
    const existingSection = await this.repo.getSectionByType(actor.workspaceId, project.id, sectionType);
    // Strict no-silent-overwrite policy: only promote automatically if section does not exist yet.
    const promoteIfNew = shouldAutoApplyGeneratedVariant(existingSection);
    const effectiveTopic = brief.mainTopic || brief.contentIdea || project.title;
    const effectiveAudience = brief.intendedAudience || 'YouTube viewers';

    const engineActor = {
      workspaceId: actor.workspaceId,
      userId: actor.userId,
      userEmail: actor.userEmail,
      ipAddress: actor.ipAddress,
    };

    if (taskType === 'brief_analysis') {
      const built = buildBriefAnalysisPrompt(brief, sources, brief.language);
      const exec = await this.orchestrator.executeStructuredTask({
        workspaceId: actor.workspaceId,
        taskType: 'content_ideation',
        systemInstruction: built.systemInstruction,
        prompt: built.prompt,
        locale: brief.language,
        responseFormat: 'json',
        overrideProviderId: options.overrideProviderId,
        overrideModel: options.overrideModel,
      });
      const parsed = parseBriefAnalysisOutput(exec.response.text, brief.language);
      return this.repo.createOrAppendVariant({
        workspaceId: actor.workspaceId,
        projectId: project.id,
        sectionType,
        origin: 'AI_GENERATED',
        contentJson: parsed as unknown as Record<string, unknown>,
        providerId: exec.response.providerId,
        model: exec.response.model,
        inputTokens: exec.response.usage.inputTokens,
        outputTokens: exec.response.usage.outputTokens,
        totalTokens: exec.response.usage.totalTokens,
        estimatedCostUsd: exec.estimatedCostUsd,
        changeSummary: 'Brief analysis generated via AI Gateway',
        createdByUserId: actor.userId,
        promoteIfNew,
      });
    }

    if (taskType === 'outline') {
      const analysisSection = await this.repo.getSectionByType(actor.workspaceId, project.id, 'BRIEF_ANALYSIS');
      const analysisHint = analysisSection ? String(analysisSection.contentJson.mainAngle ?? '') : undefined;
      const built = buildOutlineGeneratePrompt(brief, sources, brief.language, analysisHint);
      const exec = await this.orchestrator.executeStructuredTask({
        workspaceId: actor.workspaceId,
        taskType: 'content_ideation',
        systemInstruction: built.systemInstruction,
        prompt: built.prompt,
        locale: brief.language,
        responseFormat: 'json',
        overrideProviderId: options.overrideProviderId,
        overrideModel: options.overrideModel,
      });
      const items = parseOutlineOutput(exec.response.text);
      const saved = await this.repo.createOrAppendVariant({
        workspaceId: actor.workspaceId,
        projectId: project.id,
        sectionType,
        origin: 'AI_GENERATED',
        contentJson: { items },
        providerId: exec.response.providerId,
        model: exec.response.model,
        inputTokens: exec.response.usage.inputTokens,
        outputTokens: exec.response.usage.outputTokens,
        totalTokens: exec.response.usage.totalTokens,
        estimatedCostUsd: exec.estimatedCostUsd,
        changeSummary: 'Outline generated via AI Gateway',
        createdByUserId: actor.userId,
        promoteIfNew,
      });
      if (saved.autoPromoted) {
        const fresh = await this.repo.getProjectById(actor.workspaceId, project.id);
        if (fresh) {
          await this.repo.updateProjectWithOptimisticLock(actor.workspaceId, project.id, fresh.version, {
            outline: items,
          });
        }
      }
      return saved;
    }

    if (taskType === 'script') {
      const envelope = await this.contentEngine.generateScript(engineActor, {
        topic: effectiveTopic,
        targetAudience: effectiveAudience,
        language: brief.language,
        tone: brief.tone,
        expectedDuration: brief.estimatedDuration,
        format: brief.contentFormat,
        keyPoints: brief.supportingPoints,
        ctaGoal: brief.desiredOutcome || undefined,
        channelId: project.linkedChannelId ?? undefined,
        videoId: project.linkedVideoId ?? undefined,
        providerId: options.overrideProviderId,
        model: options.overrideModel,
        saveAsDraft: false,
      });
      return this.repo.createOrAppendVariant({
        workspaceId: actor.workspaceId,
        projectId: project.id,
        sectionType,
        origin: 'AI_GENERATED',
        contentJson: envelope.result as unknown as Record<string, unknown>,
        generationRunId: envelope.run.id,
        providerId: envelope.providerId,
        model: envelope.model,
        inputTokens: envelope.usage.inputTokens,
        outputTokens: envelope.usage.outputTokens,
        totalTokens: envelope.usage.totalTokens,
        estimatedCostUsd: envelope.usage.estimatedCostUsd,
        changeSummary: 'Script generated via Script Writer service',
        createdByUserId: actor.userId,
        promoteIfNew,
      });
    }

    if (taskType === 'hooks') {
      const scriptSec = await this.repo.getSectionByType(actor.workspaceId, project.id, 'SCRIPT');
      const baseHook =
        (typeof scriptSec?.contentJson.mainHook === 'string' && scriptSec.contentJson.mainHook) ||
        brief.keyMessage ||
        effectiveTopic;
      const envelope = await this.contentEngine.improveHook(engineActor, {
        hookText: baseHook.slice(0, 800),
        videoTopic: effectiveTopic,
        targetAudience: effectiveAudience,
        language: brief.language,
        style: 'curiosity_gap',
        goal: brief.primaryObjective || undefined,
        channelId: project.linkedChannelId ?? undefined,
        videoId: project.linkedVideoId ?? undefined,
        providerId: options.overrideProviderId,
        model: options.overrideModel,
      });
      return this.repo.createOrAppendVariant({
        workspaceId: actor.workspaceId,
        projectId: project.id,
        sectionType,
        origin: 'AI_GENERATED',
        contentJson: envelope.result as unknown as Record<string, unknown>,
        generationRunId: envelope.run.id,
        providerId: envelope.providerId,
        model: envelope.model,
        inputTokens: envelope.usage.inputTokens,
        outputTokens: envelope.usage.outputTokens,
        totalTokens: envelope.usage.totalTokens,
        estimatedCostUsd: envelope.usage.estimatedCostUsd,
        changeSummary: 'Hooks generated via Hook Lab service',
        createdByUserId: actor.userId,
        promoteIfNew,
      });
    }

    if (taskType === 'titles') {
      const candidates = [
        brief.workingTitle || project.title,
        effectiveTopic,
      ].filter((t, idx, arr) => t.trim().length > 0 && arr.indexOf(t) === idx);
      const envelope = await this.contentEngine.analyzeTitles(engineActor, {
        titles: candidates.length > 0 ? candidates : [project.title],
        videoTopic: effectiveTopic,
        targetAudience: effectiveAudience,
        language: brief.language,
        channelId: project.linkedChannelId ?? undefined,
        videoId: project.linkedVideoId ?? undefined,
        providerId: options.overrideProviderId,
        model: options.overrideModel,
      });

      const titlesToLint = [
        brief.workingTitle || project.title,
        ...(Array.isArray(envelope.result.candidates)
          ? envelope.result.candidates.map((c) => c.title)
          : []),
        ...(Array.isArray(envelope.result.alternativeTitles)
          ? envelope.result.alternativeTitles
          : []),
      ].filter((t, idx, arr) => typeof t === 'string' && t.trim().length > 0 && arr.indexOf(t) === idx);

      let mergedResult = envelope.result;
      try {
        const lintSummary = await this.titleLinter(
          { titles: titlesToLint.length > 0 ? titlesToLint : [project.title] },
          {
            root: this.toolkitRoot,
            isAvailable: this.isToolkitAvailable,
            runner: this.toolkitRunner,
          },
        );
        mergedResult = mergeTitleLintIntoSection(envelope.result, lintSummary);
        await this.audit(actor, 'studio.titles_toolkit_linted', 'toolkit_tool', 'yt-package', 'success', {
          projectId: project.id,
          toolId: 'yt-package',
          titleCount: titlesToLint.length,
          topScore: lintSummary.score,
        }).catch(() => {});
      } catch (lintErr) {
        const reason =
          lintErr instanceof ToolkitTitleLintError
            ? lintErr.message
            : 'Title linter is unavailable.';
        mergedResult = {
          ...envelope.result,
          toolkitLint: {
            available: false,
            reason,
            ranked: [],
          },
        };
        await this.audit(actor, 'studio.titles_toolkit_linted', 'toolkit_tool', 'yt-package', 'error', {
          projectId: project.id,
          toolId: 'yt-package',
          titleCount: titlesToLint.length,
          errorCode: lintErr instanceof ToolkitTitleLintError ? lintErr.code : 'TOOLKIT_TITLE_LINT_ERROR',
        }).catch(() => {});
      }

      return this.repo.createOrAppendVariant({
        workspaceId: actor.workspaceId,
        projectId: project.id,
        sectionType,
        origin: 'AI_GENERATED',
        contentJson: mergedResult as unknown as Record<string, unknown>,
        generationRunId: envelope.run.id,
        providerId: envelope.providerId,
        model: envelope.model,
        inputTokens: envelope.usage.inputTokens,
        outputTokens: envelope.usage.outputTokens,
        totalTokens: envelope.usage.totalTokens,
        estimatedCostUsd: envelope.usage.estimatedCostUsd,
        changeSummary: 'Title variants analyzed via Title & Thumbnail Lab service',
        createdByUserId: actor.userId,
        promoteIfNew,
      });
    }

    if (taskType === 'thumbnail_concepts') {
      const titleSec = await this.repo.getSectionByType(actor.workspaceId, project.id, 'TITLES');
      const selectedTitle =
        typeof titleSec?.contentJson.recommendedTitle === 'string'
          ? titleSec.contentJson.recommendedTitle
          : brief.workingTitle || project.title;
      const built = buildThumbnailConceptsPrompt(brief, selectedTitle, project.outline, brief.language);
      const exec = await this.orchestrator.executeStructuredTask({
        workspaceId: actor.workspaceId,
        taskType: 'title_thumbnail_analysis',
        systemInstruction: built.systemInstruction,
        prompt: built.prompt,
        locale: brief.language,
        responseFormat: 'json',
        overrideProviderId: options.overrideProviderId,
        overrideModel: options.overrideModel,
      });
      const parsed = parseThumbnailConceptsOutput(exec.response.text, brief.language);
      return this.repo.createOrAppendVariant({
        workspaceId: actor.workspaceId,
        projectId: project.id,
        sectionType,
        origin: 'AI_GENERATED',
        contentJson: parsed as unknown as Record<string, unknown>,
        providerId: exec.response.providerId,
        model: exec.response.model,
        inputTokens: exec.response.usage.inputTokens,
        outputTokens: exec.response.usage.outputTokens,
        totalTokens: exec.response.usage.totalTokens,
        estimatedCostUsd: exec.estimatedCostUsd,
        changeSummary: 'Thumbnail concepts generated via AI Gateway',
        createdByUserId: actor.userId,
        promoteIfNew,
      });
    }

    // SEO generation (reuses AiContentEngineService.generateSeo)
    const scriptSec = await this.repo.getSectionByType(actor.workspaceId, project.id, 'SCRIPT');
    const titleSec = await this.repo.getSectionByType(actor.workspaceId, project.id, 'TITLES');
    const envelope = await this.contentEngine.generateSeo(engineActor, {
      videoTopic: effectiveTopic,
      workingTitle:
        (typeof titleSec?.contentJson.recommendedTitle === 'string'
          ? titleSec.contentJson.recommendedTitle
          : brief.workingTitle || project.title) || undefined,
      scriptSummary:
        typeof scriptSec?.contentJson.introduction === 'string'
          ? scriptSec.contentJson.introduction.slice(0, 1000)
          : brief.keyMessage || undefined,
      targetAudience: effectiveAudience,
      language: brief.language,
      mode: 'full',
      channelId: project.linkedChannelId ?? undefined,
      videoId: project.linkedVideoId ?? undefined,
      providerId: options.overrideProviderId,
      model: options.overrideModel,
    });
    return this.repo.createOrAppendVariant({
      workspaceId: actor.workspaceId,
      projectId: project.id,
      sectionType,
      origin: 'AI_GENERATED',
      contentJson: envelope.result as unknown as Record<string, unknown>,
      generationRunId: envelope.run.id,
      providerId: envelope.providerId,
      model: envelope.model,
      inputTokens: envelope.usage.inputTokens,
      outputTokens: envelope.usage.outputTokens,
      totalTokens: envelope.usage.totalTokens,
      estimatedCostUsd: envelope.usage.estimatedCostUsd,
      changeSummary: 'SEO metadata generated via SEO Studio service',
      createdByUserId: actor.userId,
      promoteIfNew,
    });
  }

  async listJobs(
    actor: StudioActorContext,
    projectId: string,
  ): Promise<ContentStudioGenerationJobDto[]> {
    assertStudioPermission(actor.userRole, 'studio:read');
    await this.requireProject(actor.workspaceId, projectId);
    return this.repo.listJobsForProject(actor.workspaceId, projectId);
  }

  async getJob(actor: StudioActorContext, jobId: string): Promise<ContentStudioGenerationJobDto> {
    assertStudioPermission(actor.userRole, 'studio:read');
    const job = await this.repo.getJobById(actor.workspaceId, jobId);
    if (!job) {
      throw new ContentStudioServiceError('STUDIO_JOB_NOT_FOUND', 'Generation job not found.', 404);
    }
    return job;
  }

  async retryJob(
    actor: StudioActorContext,
    jobId: string,
  ): Promise<ContentStudioGenerationJobDto> {
    assertStudioPermission(actor.userRole, 'studio:generate');
    const existing = await this.getJob(actor, jobId);
    const failedTasks = existing.steps
      .filter((s) => s.status === 'FAILED' || s.status === 'CANCELLED' || s.status === 'PENDING')
      .map((s) => s.taskType);
    const tasksToRetry = failedTasks.length > 0 ? failedTasks : existing.taskTypes;
    return this.runGenerationJob(actor, existing.projectId, {
      taskTypes: tasksToRetry,
      forceRegenerate: true,
    });
  }

  async cancelJob(
    actor: StudioActorContext,
    jobId: string,
  ): Promise<ContentStudioGenerationJobDto> {
    assertStudioPermission(actor.userRole, 'studio:generate');
    const existing = await this.getJob(actor, jobId);
    if (existing.status === 'COMPLETED' || existing.status === 'CANCELLED') {
      return existing;
    }
    const updated = await this.repo.updateJob(actor.workspaceId, jobId, {
      status: 'CANCELLED',
      cancelledAt: new Date(),
      currentTask: null,
    });
    await this.audit(actor, 'studio.job_cancelled', 'content_studio_job', jobId, 'success', {
      projectId: existing.projectId,
    });
    return updated ?? existing;
  }

  // ============================================================================
  // Sections & Variants
  // ============================================================================

  async listSections(
    actor: StudioActorContext,
    projectId: string,
  ): Promise<ContentStudioSectionDto[]> {
    assertStudioPermission(actor.userRole, 'studio:read');
    await this.requireProject(actor.workspaceId, projectId);
    return this.repo.listSections(actor.workspaceId, projectId);
  }

  async getSection(
    actor: StudioActorContext,
    projectId: string,
    sectionId: string,
  ): Promise<ContentStudioSectionDto> {
    assertStudioPermission(actor.userRole, 'studio:read');
    const sec = await this.repo.getSectionById(actor.workspaceId, projectId, sectionId);
    if (!sec) {
      throw new ContentStudioServiceError('STUDIO_SECTION_NOT_FOUND', 'Section not found.', 404);
    }
    return sec;
  }

  async updateSection(
    actor: StudioActorContext,
    projectId: string,
    sectionId: string,
    input: { expectedVersion: number; contentJson: Record<string, unknown>; changeSummary?: string },
  ): Promise<{ section: ContentStudioSectionDto; variant: ContentStudioVariantDto }> {
    assertStudioPermission(actor.userRole, 'studio:write');
    if (typeof input.expectedVersion !== 'number' || !Number.isInteger(input.expectedVersion)) {
      throw new ContentStudioServiceError('EXPECTED_VERSION_REQUIRED', 'expectedVersion is required.', 400);
    }
    if (!input.contentJson || typeof input.contentJson !== 'object' || Array.isArray(input.contentJson)) {
      throw new ContentStudioServiceError('INVALID_SECTION_CONTENT', 'contentJson must be an object.', 400);
    }

    const res = await this.repo.updateSectionContent(
      actor.workspaceId,
      projectId,
      sectionId,
      input.expectedVersion,
      {
        contentJson: input.contentJson,
        origin: 'USER_EDITED',
        userId: actor.userId,
        changeSummary: input.changeSummary,
      },
    );
    if (res.status === 'not_found') {
      throw new ContentStudioServiceError('STUDIO_SECTION_NOT_FOUND', 'Section not found.', 404);
    }
    if (res.status === 'conflict') {
      throw new ContentStudioServiceError(
        'VERSION_CONFLICT',
        'Section was updated concurrently. Reload before saving.',
        409,
      );
    }

    await this.audit(actor, 'studio.section_edited', 'content_studio_section', sectionId, 'success', {
      projectId,
      version: res.section.version,
    });

    return { section: res.section, variant: res.variant };
  }

  async listSectionVariants(
    actor: StudioActorContext,
    projectId: string,
    sectionId: string,
  ): Promise<ContentStudioVariantDto[]> {
    assertStudioPermission(actor.userRole, 'studio:read');
    await this.getSection(actor, projectId, sectionId);
    return this.repo.listVariants(actor.workspaceId, projectId, sectionId);
  }

  async selectSectionVariant(
    actor: StudioActorContext,
    projectId: string,
    sectionId: string,
    variantId: string,
  ): Promise<ContentStudioSectionDto> {
    assertStudioPermission(actor.userRole, 'studio:write');
    await this.getSection(actor, projectId, sectionId);
    const updated = await this.repo.selectVariant(
      actor.workspaceId,
      projectId,
      sectionId,
      variantId,
      actor.userId,
    );
    if (!updated) {
      throw new ContentStudioServiceError('STUDIO_VARIANT_NOT_FOUND', 'Variant not found.', 404);
    }
    await this.audit(actor, 'studio.variant_selected', 'content_studio_section', sectionId, 'success', {
      projectId,
      variantId,
      version: updated.version,
    });
    return updated;
  }

  async regenerateSection(
    actor: StudioActorContext,
    projectId: string,
    sectionId: string,
    options: { overrideProviderId?: AiProviderId; overrideModel?: string } = {},
  ): Promise<ContentStudioGenerationJobDto> {
    assertStudioPermission(actor.userRole, 'studio:generate');
    const sec = await this.getSection(actor, projectId, sectionId);
    const taskType = SECTION_TO_TASK_TYPE[sec.sectionType];
    return this.runGenerationJob(actor, projectId, {
      taskTypes: [taskType],
      overrideProviderId: options.overrideProviderId,
      overrideModel: options.overrideModel,
      forceRegenerate: true,
    });
  }

  // ============================================================================
  // Assembly, Draft Library Save, Publishing Handoff & Usage Summary
  // ============================================================================

  async buildAssembly(
    actor: StudioActorContext,
    projectId: string,
  ): Promise<ContentStudioAssemblyDto> {
    assertStudioPermission(actor.userRole, 'studio:read');
    const [project, sections, sources] = await Promise.all([
      this.requireProject(actor.workspaceId, projectId),
      this.repo.listSections(actor.workspaceId, projectId),
      this.repo.listSources(actor.workspaceId, projectId),
    ]);

    const byType = new Map<ContentStudioSectionTypeDto, ContentStudioSectionDto>();
    for (const s of sections) byType.set(s.sectionType, s);

    const titlesSec = byType.get('TITLES');
    const hooksSec = byType.get('HOOKS');
    const scriptSec = byType.get('SCRIPT');
    const seoSec = byType.get('SEO');
    const thumbSec = byType.get('THUMBNAIL_CONCEPTS');

    const selectedTitle =
      (typeof titlesSec?.contentJson.selectedTitle === 'string' && titlesSec.contentJson.selectedTitle) ||
      (typeof titlesSec?.contentJson.recommendedTitle === 'string' && titlesSec.contentJson.recommendedTitle) ||
      (typeof seoSec?.contentJson.recommendedTitle === 'string' && seoSec.contentJson.recommendedTitle) ||
      project.brief.workingTitle ||
      project.title;

    const selectedHook =
      (typeof hooksSec?.contentJson.selectedHook === 'string' && hooksSec.contentJson.selectedHook) ||
      (typeof hooksSec?.contentJson.improvedHook === 'string' && hooksSec.contentJson.improvedHook) ||
      (typeof scriptSec?.contentJson.mainHook === 'string' && scriptSec.contentJson.mainHook) ||
      null;

    const description =
      typeof seoSec?.contentJson.description === 'string' ? seoSec.contentJson.description : null;
    const tags = asStringArray(seoSec?.contentJson.suggestedTags);
    const hashtags = asStringArray(seoSec?.contentJson.hashtags);

    let thumbnailConcept: ContentStudioThumbnailConceptDto | null = null;
    if (thumbSec && Array.isArray(thumbSec.contentJson.concepts)) {
      const concepts = thumbSec.contentJson.concepts as ContentStudioThumbnailConceptDto[];
      const recId = typeof thumbSec.contentJson.recommendedConceptId === 'string'
        ? thumbSec.contentJson.recommendedConceptId
        : null;
      thumbnailConcept = concepts.find((c) => c.id === recId) ?? concepts[0] ?? null;
    }

    const sectionOrder: ContentStudioSectionTypeDto[] = [
      'BRIEF_ANALYSIS',
      'OUTLINE',
      'SCRIPT',
      'HOOKS',
      'TITLES',
      'THUMBNAIL_CONCEPTS',
      'SEO',
    ];

    return {
      projectId: project.id,
      projectVersion: project.version,
      title: project.title,
      language: project.language,
      contentFormat: project.contentFormat,
      status: project.status,
      selectedTitle,
      selectedHook,
      script: scriptSec?.contentJson ?? null,
      description,
      tags,
      hashtags,
      thumbnailConcept,
      outline: project.outline,
      chapterDraftId: project.linkedChapterDraftId,
      shortsCandidateId: project.linkedShortsCandidateId,
      mediaAssetId: project.linkedMediaAssetId,
      linkedChannelId: project.linkedChannelId,
      linkedDraftId: project.linkedDraftId,
      linkedDraftVersion: project.linkedDraftVersion,
      linkedPublishingPackageId: project.linkedPublishingPackageId,
      sources,
      sectionStatuses: sectionOrder.map((st) => {
        const sec = byType.get(st);
        return {
          sectionType: st,
          present: Boolean(sec),
          origin: sec?.origin ?? null,
          version: sec?.version ?? null,
        };
      }),
      externalPublishingState: EXTERNAL_PUBLISHING_DISABLED_CODE,
    };
  }

  async validateAssembly(
    actor: StudioActorContext,
    projectId: string,
  ): Promise<{ ready: boolean; issues: Array<{ code: string; message: string; blocking: boolean }> }> {
    const assembly = await this.buildAssembly(actor, projectId);
    const issues: Array<{ code: string; message: string; blocking: boolean }> = [];

    if (!assembly.selectedTitle || assembly.selectedTitle.trim().length < 3) {
      issues.push({ code: 'TITLE_MISSING', message: 'A working or selected title is required.', blocking: true });
    }
    if (!assembly.script) {
      issues.push({ code: 'SCRIPT_MISSING', message: 'No script section has been created yet.', blocking: true });
    }
    if (!assembly.description) {
      issues.push({ code: 'DESCRIPTION_MISSING', message: 'SEO description is missing (non-blocking warning).', blocking: false });
    }
    if (!assembly.selectedHook) {
      issues.push({ code: 'HOOK_MISSING', message: 'No hook variant is selected (non-blocking warning).', blocking: false });
    }
    if (!assembly.mediaAssetId) {
      issues.push({ code: 'MEDIA_NOT_LINKED', message: 'No local video media asset is linked yet.', blocking: false });
    }

    return {
      ready: !issues.some((i) => i.blocking),
      issues,
    };
  }

  async saveToDraftLibrary(
    actor: StudioActorContext,
    projectId: string,
    input: { expectedDraftVersion?: number; changeSummary?: string } = {},
  ): Promise<{ draft: ContentDraftDto; created: boolean; versionNumber: number }> {
    assertStudioPermission(actor.userRole, 'studio:write');
    const project = await this.requireProject(actor.workspaceId, projectId);
    const assembly = await this.buildAssembly(actor, projectId);

    const payloadContent: Record<string, unknown> = {
      studioProjectId: project.id,
      studioProjectVersion: project.version,
      brief: project.brief,
      outline: project.outline,
      assembly: {
        selectedTitle: assembly.selectedTitle,
        selectedHook: assembly.selectedHook,
        script: assembly.script,
        description: assembly.description,
        tags: assembly.tags,
        hashtags: assembly.hashtags,
        thumbnailConcept: assembly.thumbnailConcept,
      },
    };

    if (project.linkedDraftId) {
      const existingDraft = await this.draftRepo.getDraftById(actor.workspaceId, project.linkedDraftId);
      if (existingDraft) {
        const expected = input.expectedDraftVersion ?? project.linkedDraftVersion ?? existingDraft.currentVersionNumber;
        if (existingDraft.currentVersionNumber !== expected) {
          throw new ContentStudioServiceError(
            'DRAFT_VERSION_CONFLICT',
            `Linked draft was modified externally (expected v${expected}, current v${existingDraft.currentVersionNumber}).`,
            409,
          );
        }
        const versionRes = await this.draftRepo.createVersion({
          workspaceId: actor.workspaceId,
          draftId: existingDraft.id,
          createdByUserId: actor.userId,
          title: assembly.selectedTitle || project.title,
          content: payloadContent,
          changeSummary: input.changeSummary?.trim() || `Saved from AI Content Studio (v${project.version})`,
          expectedVersion: expected,
        });
        if (versionRes.status !== 'ok') {
          throw new ContentStudioServiceError(
            'DRAFT_VERSION_CONFLICT',
            'Draft version conflict while saving from AI Content Studio.',
            409,
          );
        }
        await this.repo.updateProjectWithOptimisticLock(actor.workspaceId, project.id, project.version, {
          status: project.status === 'READY_FOR_PUBLISHING' ? 'READY_FOR_PUBLISHING' : 'SAVED',
          linkedDraftVersion: versionRes.draft.currentVersionNumber,
        });
        await this.audit(actor, 'studio.draft_updated', 'content_draft', versionRes.draft.id, 'success', {
          projectId,
          versionNumber: versionRes.draft.currentVersionNumber,
        });
        return { draft: versionRes.draft, created: false, versionNumber: versionRes.draft.currentVersionNumber };
      }
    }

    const saved = await this.draftRepo.createDraft({
      workspaceId: actor.workspaceId,
      createdByUserId: actor.userId,
      type: 'SCRIPT',
      title: assembly.selectedTitle || project.title,
      language: project.language,
      content: payloadContent,
      channelId: project.linkedChannelId,
      videoId: project.linkedVideoId,
      changeSummary: input.changeSummary?.trim() || 'Initial save from AI Content Studio',
    });

    await this.repo.updateProjectWithOptimisticLock(actor.workspaceId, project.id, project.version, {
      status: 'SAVED',
      linkedDraftId: saved.draft.id,
      linkedDraftVersion: saved.draft.currentVersionNumber,
    });

    await this.audit(actor, 'studio.draft_created', 'content_draft', saved.draft.id, 'success', {
      projectId,
      versionNumber: saved.draft.currentVersionNumber,
    });

    return { draft: saved.draft, created: true, versionNumber: saved.draft.currentVersionNumber };
  }

  /**
   * Reuses Phase 6 PublishingService.createPackage — NEVER creates a parallel publishing workflow.
   * External YouTube publishing remains hard-disabled (EXTERNAL_PUBLISHING_DISABLED).
   */
  async preparePublishingPackage(
    actor: StudioActorContext,
    projectId: string,
  ): Promise<{ package: PublishingPackageDto; externalPublishingState: 'EXTERNAL_PUBLISHING_DISABLED' }> {
    assertStudioPermission(actor.userRole, 'studio:prepare_publishing');
    const project = await this.requireProject(actor.workspaceId, projectId);
    const assembly = await this.buildAssembly(actor, projectId);

    const pkg = await this.publishingSvc.createPackage(
      {
        workspaceId: actor.workspaceId,
        userId: actor.userId,
        userEmail: actor.userEmail,
        userRole: actor.userRole,
        ipAddress: actor.ipAddress,
      },
      {
        contentType: project.contentFormat === 'short' ? 'SHORT' : 'VIDEO',
        title: assembly.selectedTitle || project.title,
        description: assembly.description ?? '',
        tags: assembly.tags,
        visibility: 'PRIVATE',
        language: project.language,
        targetChannelId: project.linkedChannelId,
        sourceYouTubeVideoId: project.linkedVideoId,
        draftId: project.linkedDraftId,
        scriptDraftId: project.linkedDraftId,
        videoAssetId: project.linkedMediaAssetId,
        chapterDraftId: project.linkedChapterDraftId,
        shortsCandidateId: project.linkedShortsCandidateId,
        includeChapters: Boolean(project.linkedChapterDraftId),
        internalNotes: `Prepared from AI Content Studio project ${project.id} (v${project.version}).`,
      },
    );

    const freshProject = await this.repo.getProjectById(actor.workspaceId, project.id);
    if (freshProject) {
      await this.repo.updateProjectWithOptimisticLock(actor.workspaceId, project.id, freshProject.version, {
        status: 'READY_FOR_PUBLISHING',
        linkedPublishingPackageId: pkg.id,
      });
    }

    await this.audit(actor, 'studio.publishing_prepared', 'publishing_package', pkg.id, 'success', {
      projectId,
      packageVersion: pkg.version,
    });

    return {
      package: pkg,
      externalPublishingState: EXTERNAL_PUBLISHING_DISABLED_CODE,
    };
  }

  async getProjectUsage(
    actor: StudioActorContext,
    projectId: string,
  ): Promise<ContentStudioUsageSummaryDto> {
    assertStudioPermission(actor.userRole, 'studio:read');
    await this.requireProject(actor.workspaceId, projectId);
    const variants = await this.repo.listVariants(actor.workspaceId, projectId);

    const aiVariants = variants.filter((v) => v.origin === 'AI_GENERATED' || v.providerId || v.totalTokens !== null);
    let runsWithTokenData = 0;
    let inputSum = 0;
    let outputSum = 0;
    let totalSum = 0;
    let hasCost = false;
    let costSum = 0;

    const bucketMap = new Map<
      ContentStudioSectionTypeDto,
      {
        variantCount: number;
        hasTokens: boolean;
        totalTokens: number;
        hasCost: boolean;
        costUsd: number;
        providers: Set<string>;
        models: Set<string>;
      }
    >();

    for (const v of aiVariants) {
      let b = bucketMap.get(v.sectionType);
      if (!b) {
        b = {
          variantCount: 0,
          hasTokens: false,
          totalTokens: 0,
          hasCost: false,
          costUsd: 0,
          providers: new Set(),
          models: new Set(),
        };
        bucketMap.set(v.sectionType, b);
      }
      b.variantCount += 1;
      if (v.providerId) b.providers.add(v.providerId);
      if (v.model) b.models.add(v.model);
      if (typeof v.totalTokens === 'number') {
        runsWithTokenData += 1;
        b.hasTokens = true;
        b.totalTokens += v.totalTokens;
        totalSum += v.totalTokens;
        inputSum += v.inputTokens ?? 0;
        outputSum += v.outputTokens ?? 0;
      }
      if (typeof v.estimatedCostUsd === 'number') {
        hasCost = true;
        costSum += v.estimatedCostUsd;
        b.hasCost = true;
        b.costUsd += v.estimatedCostUsd;
      }
    }

    return {
      projectId,
      totalRuns: aiVariants.length,
      runsWithTokenData,
      totalInputTokens: runsWithTokenData > 0 ? inputSum : null,
      totalOutputTokens: runsWithTokenData > 0 ? outputSum : null,
      totalTokens: runsWithTokenData > 0 ? totalSum : null,
      estimatedCostUsd: hasCost ? Number(costSum.toFixed(6)) : null,
      byTask: Array.from(bucketMap.entries()).map(([sectionType, b]) => ({
        sectionType,
        variantCount: b.variantCount,
        totalTokens: b.hasTokens ? b.totalTokens : null,
        estimatedCostUsd: b.hasCost ? Number(b.costUsd.toFixed(6)) : null,
        providers: Array.from(b.providers),
        models: Array.from(b.models),
      })),
      costNotice:
        'Estimated costs are calculated locally from published model rates when token usage is returned by the provider; they are not billed provider invoice amounts.',
    };
  }
}

export const contentStudioService = new ContentStudioService();
