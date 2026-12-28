import {
  AiGenerationRunStatus,
  AiProviderType,
  AiTaskTypeEnum,
  ContentDraftStatus,
  ContentDraftType,
  Prisma,
  type PrismaClient,
} from '@prisma/client';
import { prisma as defaultPrisma } from '../db/prisma.ts';
import type {
  AiGenerationRunDto,
  AiGenerationRunStatusDto,
  AiProviderId,
  AiTaskType,
  ContentDraftDto,
  ContentDraftStatusDto,
  ContentDraftTypeDto,
  ContentDraftVersionDto,
  Locale,
} from '../types.ts';
import {
  fromPrismaTaskType,
  PRISMA_TO_PROVIDER_ID,
  PROVIDER_ID_TO_PRISMA,
  toPrismaTaskType,
} from './mappers.ts';

function asRecord(val: unknown): Record<string, unknown> {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return {};
}

function asLocale(val: string): Locale {
  return val === 'ar' ? 'ar' : 'en';
}

export class ContentDraftRepository {
  private readonly db: PrismaClient;

  constructor(db: PrismaClient = defaultPrisma) {
    this.db = db;
  }

  // ============================================================================
  // Content Drafts & Immutable Versions
  // ============================================================================

  async createDraft(input: {
    workspaceId: string;
    createdByUserId: string;
    type: ContentDraftTypeDto;
    title: string;
    language: Locale;
    status?: ContentDraftStatusDto;
    content: Record<string, unknown>;
    channelId?: string | null;
    videoId?: string | null;
    changeSummary?: string | null;
    generationRunId?: string | null;
  }): Promise<{ draft: ContentDraftDto; initialVersion: ContentDraftVersionDto }> {
    const result = await this.db.$transaction(async (tx) => {
      const draft = await tx.contentDraft.create({
        data: {
          workspaceId: input.workspaceId,
          createdByUserId: input.createdByUserId,
          type: input.type as ContentDraftType,
          title: input.title.trim().slice(0, 240),
          language: input.language,
          status: (input.status ?? 'DRAFT') as ContentDraftStatus,
          contentJson: input.content as Prisma.InputJsonValue,
          channelId: input.channelId ?? null,
          videoId: input.videoId ?? null,
          currentVersionNumber: 1,
        },
      });

      const version = await tx.contentDraftVersion.create({
        data: {
          workspaceId: input.workspaceId,
          draftId: draft.id,
          versionNumber: 1,
          title: draft.title,
          contentJson: input.content as Prisma.InputJsonValue,
          changeSummary: input.changeSummary?.slice(0, 240) ?? 'Initial version',
          createdByUserId: input.createdByUserId,
          generationRunId: input.generationRunId ?? null,
        },
      });

      if (input.generationRunId) {
        await tx.aiGenerationRun.updateMany({
          where: { id: input.generationRunId, workspaceId: input.workspaceId },
          data: { draftId: draft.id },
        });
      }

      return { draft, version };
    });

    return {
      draft: this.mapDraft(result.draft),
      initialVersion: this.mapVersion(result.version),
    };
  }

  async listDrafts(params: {
    workspaceId: string;
    type?: ContentDraftTypeDto;
    status?: ContentDraftStatusDto;
    language?: Locale;
    search?: string;
    includeArchived?: boolean;
    limit?: number;
    offset?: number;
  }): Promise<{ drafts: ContentDraftDto[]; total: number }> {
    const limit = Math.min(Math.max(params.limit ?? 30, 1), 100);
    const offset = Math.max(params.offset ?? 0, 0);

    const where: Prisma.ContentDraftWhereInput = {
      workspaceId: params.workspaceId,
    };
    if (params.type) {
      where.type = params.type as ContentDraftType;
    }
    if (params.status) {
      where.status = params.status as ContentDraftStatus;
    } else if (!params.includeArchived) {
      where.status = { not: ContentDraftStatus.ARCHIVED };
    }
    if (params.language) {
      where.language = params.language;
    }
    if (params.search && params.search.trim().length > 0) {
      where.title = { contains: params.search.trim(), mode: 'insensitive' };
    }

    const [rows, total] = await Promise.all([
      this.db.contentDraft.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      this.db.contentDraft.count({ where }),
    ]);

    return {
      drafts: rows.map((r) => this.mapDraft(r)),
      total,
    };
  }

  async getDraftById(workspaceId: string, draftId: string): Promise<ContentDraftDto | null> {
    const row = await this.db.contentDraft.findFirst({
      where: { id: draftId, workspaceId },
    });
    return row ? this.mapDraft(row) : null;
  }

  async updateDraft(input: {
    workspaceId: string;
    draftId: string;
    title?: string;
    language?: Locale;
    status?: ContentDraftStatusDto;
    content?: Record<string, unknown>;
    channelId?: string | null;
    videoId?: string | null;
    expectedVersion?: number;
  }): Promise<{ status: 'ok'; draft: ContentDraftDto } | { status: 'not_found' } | { status: 'conflict' }> {
    const existing = await this.db.contentDraft.findFirst({
      where: { id: input.draftId, workspaceId: input.workspaceId },
    });
    if (!existing) {
      return { status: 'not_found' };
    }
    if (
      input.expectedVersion !== undefined &&
      existing.currentVersionNumber !== input.expectedVersion
    ) {
      return { status: 'conflict' };
    }

    const now = new Date();
    const nextStatus = input.status as ContentDraftStatus | undefined;

    const updated = await this.db.contentDraft.update({
      where: { id: existing.id },
      data: {
        ...(input.title !== undefined ? { title: input.title.trim().slice(0, 240) } : {}),
        ...(input.language !== undefined ? { language: input.language } : {}),
        ...(nextStatus !== undefined
          ? {
              status: nextStatus,
              archivedAt: nextStatus === ContentDraftStatus.ARCHIVED ? now : null,
            }
          : {}),
        ...(input.content !== undefined
          ? { contentJson: input.content as Prisma.InputJsonValue }
          : {}),
        ...(input.channelId !== undefined ? { channelId: input.channelId } : {}),
        ...(input.videoId !== undefined ? { videoId: input.videoId } : {}),
      },
    });

    return { status: 'ok', draft: this.mapDraft(updated) };
  }

  async createVersion(input: {
    workspaceId: string;
    draftId: string;
    createdByUserId: string;
    title?: string;
    content: Record<string, unknown>;
    changeSummary?: string | null;
    generationRunId?: string | null;
    expectedVersion?: number;
  }): Promise<
    | { status: 'ok'; draft: ContentDraftDto; version: ContentDraftVersionDto }
    | { status: 'not_found' }
    | { status: 'conflict' }
  > {
    return this.db.$transaction(async (tx) => {
      const existing = await tx.contentDraft.findFirst({
        where: { id: input.draftId, workspaceId: input.workspaceId },
      });
      if (!existing) {
        return { status: 'not_found' as const };
      }
      if (
        input.expectedVersion !== undefined &&
        existing.currentVersionNumber !== input.expectedVersion
      ) {
        return { status: 'conflict' as const };
      }

      const nextVersionNumber = existing.currentVersionNumber + 1;
      const nextTitle = (input.title ?? existing.title).trim().slice(0, 240);

      const updatedDraft = await tx.contentDraft.update({
        where: { id: existing.id },
        data: {
          title: nextTitle,
          contentJson: input.content as Prisma.InputJsonValue,
          currentVersionNumber: nextVersionNumber,
        },
      });

      const version = await tx.contentDraftVersion.create({
        data: {
          workspaceId: input.workspaceId,
          draftId: existing.id,
          versionNumber: nextVersionNumber,
          title: nextTitle,
          contentJson: input.content as Prisma.InputJsonValue,
          changeSummary: input.changeSummary?.slice(0, 240) ?? `Version ${nextVersionNumber}`,
          createdByUserId: input.createdByUserId,
          generationRunId: input.generationRunId ?? null,
        },
      });

      if (input.generationRunId) {
        await tx.aiGenerationRun.updateMany({
          where: { id: input.generationRunId, workspaceId: input.workspaceId },
          data: { draftId: existing.id },
        });
      }

      return {
        status: 'ok' as const,
        draft: this.mapDraft(updatedDraft),
        version: this.mapVersion(version),
      };
    });
  }

  async listVersions(workspaceId: string, draftId: string): Promise<ContentDraftVersionDto[] | null> {
    const draft = await this.db.contentDraft.findFirst({
      where: { id: draftId, workspaceId },
      select: { id: true },
    });
    if (!draft) return null;

    const rows = await this.db.contentDraftVersion.findMany({
      where: { draftId: draft.id },
      orderBy: { versionNumber: 'desc' },
    });
    return rows.map((r) => this.mapVersion(r));
  }

  async deleteDraft(workspaceId: string, draftId: string): Promise<boolean> {
    const res = await this.db.contentDraft.deleteMany({
      where: { id: draftId, workspaceId },
    });
    return res.count > 0;
  }

  async countDrafts(workspaceId: string): Promise<number> {
    return this.db.contentDraft.count({
      where: { workspaceId, status: { not: ContentDraftStatus.ARCHIVED } },
    });
  }

  // ============================================================================
  // AI Generation Runs (History)
  // ============================================================================

  async createRun(input: {
    workspaceId: string;
    createdByUserId?: string | null;
    draftId?: string | null;
    taskType: AiTaskType;
    generationType: string;
    providerId: AiProviderId;
    model: string;
    language: Locale;
    status?: AiGenerationRunStatusDto;
    safeSummary?: string | null;
    queueJobId?: string | null;
  }): Promise<AiGenerationRunDto> {
    const row = await this.db.aiGenerationRun.create({
      data: {
        workspaceId: input.workspaceId,
        createdByUserId: input.createdByUserId ?? null,
        draftId: input.draftId ?? null,
        taskType: toPrismaTaskType(input.taskType),
        generationType: input.generationType,
        providerType: PROVIDER_ID_TO_PRISMA[input.providerId],
        model: input.model,
        language: input.language,
        status: (input.status ?? 'PROCESSING') as AiGenerationRunStatus,
        safeSummary: input.safeSummary ? input.safeSummary.slice(0, 320) : null,
        queueJobId: input.queueJobId ?? null,
      },
      include: { draft: { select: { title: true } } },
    });
    return this.mapRun(row);
  }

  async completeRun(
    workspaceId: string,
    runId: string,
    data: {
      usageLogId?: string | null;
      draftId?: string | null;
      providerId?: AiProviderId;
      model?: string;
      durationMs: number;
      inputTokens?: number | null;
      outputTokens?: number | null;
      totalTokens?: number | null;
      estimatedCostUsd?: number | null;
      safeSummary?: string | null;
    },
  ): Promise<AiGenerationRunDto | null> {
    const existing = await this.db.aiGenerationRun.findFirst({
      where: { id: runId, workspaceId },
    });
    if (!existing) return null;

    const updated = await this.db.aiGenerationRun.update({
      where: { id: existing.id },
      data: {
        status: AiGenerationRunStatus.COMPLETED,
        usageLogId: data.usageLogId ?? existing.usageLogId,
        draftId: data.draftId !== undefined ? data.draftId : existing.draftId,
        ...(data.providerId ? { providerType: PROVIDER_ID_TO_PRISMA[data.providerId] } : {}),
        ...(data.model ? { model: data.model } : {}),
        durationMs: Math.max(0, Math.round(data.durationMs)),
        inputTokens: data.inputTokens ?? null,
        outputTokens: data.outputTokens ?? null,
        totalTokens: data.totalTokens ?? null,
        estimatedCostUsd: data.estimatedCostUsd ?? null,
        safeSummary: data.safeSummary ? data.safeSummary.slice(0, 320) : existing.safeSummary,
        errorCategory: null,
        errorMessageSafe: null,
        completedAt: new Date(),
      },
      include: { draft: { select: { title: true } } },
    });
    return this.mapRun(updated);
  }

  async failRun(
    workspaceId: string,
    runId: string,
    data: {
      durationMs: number;
      errorCategory: string;
      errorMessageSafe: string;
    },
  ): Promise<AiGenerationRunDto | null> {
    const existing = await this.db.aiGenerationRun.findFirst({
      where: { id: runId, workspaceId },
    });
    if (!existing) return null;

    const updated = await this.db.aiGenerationRun.update({
      where: { id: existing.id },
      data: {
        status: AiGenerationRunStatus.FAILED,
        durationMs: Math.max(0, Math.round(data.durationMs)),
        errorCategory: data.errorCategory.slice(0, 80),
        errorMessageSafe: data.errorMessageSafe.slice(0, 320),
        completedAt: new Date(),
      },
      include: { draft: { select: { title: true } } },
    });
    return this.mapRun(updated);
  }

  async listRuns(params: {
    workspaceId: string;
    generationType?: string;
    providerId?: AiProviderId;
    status?: AiGenerationRunStatusDto;
    startDate?: Date;
    endDate?: Date;
    limit?: number;
    offset?: number;
  }): Promise<{ runs: AiGenerationRunDto[]; total: number }> {
    const limit = Math.min(Math.max(params.limit ?? 30, 1), 100);
    const offset = Math.max(params.offset ?? 0, 0);

    const where: Prisma.AiGenerationRunWhereInput = {
      workspaceId: params.workspaceId,
    };
    if (params.generationType) {
      where.generationType = params.generationType;
    }
    if (params.providerId) {
      where.providerType = PROVIDER_ID_TO_PRISMA[params.providerId];
    }
    if (params.status) {
      where.status = params.status as AiGenerationRunStatus;
    }
    if (params.startDate || params.endDate) {
      where.createdAt = {
        ...(params.startDate ? { gte: params.startDate } : {}),
        ...(params.endDate ? { lte: params.endDate } : {}),
      };
    }

    const [rows, total] = await Promise.all([
      this.db.aiGenerationRun.findMany({
        where,
        include: { draft: { select: { title: true } } },
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      this.db.aiGenerationRun.count({ where }),
    ]);

    return {
      runs: rows.map((r) => this.mapRun(r)),
      total,
    };
  }

  async getRunById(workspaceId: string, runId: string): Promise<AiGenerationRunDto | null> {
    const row = await this.db.aiGenerationRun.findFirst({
      where: { id: runId, workspaceId },
      include: { draft: { select: { title: true } } },
    });
    return row ? this.mapRun(row) : null;
  }

  private mapDraft(row: {
    id: string;
    workspaceId: string;
    createdByUserId: string;
    type: ContentDraftType;
    title: string;
    language: string;
    status: ContentDraftStatus;
    contentJson: Prisma.JsonValue;
    channelId: string | null;
    videoId: string | null;
    currentVersionNumber: number;
    archivedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }): ContentDraftDto {
    return {
      id: row.id,
      workspaceId: row.workspaceId,
      createdByUserId: row.createdByUserId,
      type: row.type as ContentDraftTypeDto,
      title: row.title,
      language: asLocale(row.language),
      status: row.status as ContentDraftStatusDto,
      content: asRecord(row.contentJson),
      channelId: row.channelId,
      videoId: row.videoId,
      currentVersionNumber: row.currentVersionNumber,
      archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private mapVersion(row: {
    id: string;
    draftId: string;
    versionNumber: number;
    title: string;
    contentJson: Prisma.JsonValue;
    changeSummary: string | null;
    createdByUserId: string;
    generationRunId: string | null;
    createdAt: Date;
  }): ContentDraftVersionDto {
    return {
      id: row.id,
      draftId: row.draftId,
      versionNumber: row.versionNumber,
      title: row.title,
      content: asRecord(row.contentJson),
      changeSummary: row.changeSummary,
      createdByUserId: row.createdByUserId,
      generationRunId: row.generationRunId,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private mapRun(row: {
    id: string;
    workspaceId: string;
    createdByUserId: string | null;
    draftId: string | null;
    usageLogId: string | null;
    taskType: AiTaskTypeEnum;
    generationType: string;
    providerType: AiProviderType;
    model: string;
    language: string;
    status: AiGenerationRunStatus;
    durationMs: number;
    inputTokens: number | null;
    outputTokens: number | null;
    totalTokens: number | null;
    estimatedCostUsd: number | null;
    safeSummary: string | null;
    errorCategory: string | null;
    errorMessageSafe: string | null;
    queueJobId: string | null;
    createdAt: Date;
    completedAt: Date | null;
    draft?: { title: string } | null;
  }): AiGenerationRunDto {
    return {
      id: row.id,
      workspaceId: row.workspaceId,
      createdByUserId: row.createdByUserId,
      draftId: row.draftId,
      draftTitle: row.draft?.title ?? null,
      usageLogId: row.usageLogId,
      taskType: fromPrismaTaskType(row.taskType),
      generationType: row.generationType,
      providerId: PRISMA_TO_PROVIDER_ID[row.providerType],
      model: row.model,
      language: asLocale(row.language),
      status: row.status as AiGenerationRunStatusDto,
      durationMs: row.durationMs,
      inputTokens: row.inputTokens,
      outputTokens: row.outputTokens,
      totalTokens: row.totalTokens,
      estimatedCostUsd: row.estimatedCostUsd ?? null,
      safeSummary: row.safeSummary,
      errorCategory: row.errorCategory,
      errorMessageSafe: row.errorMessageSafe,
      queueJobId: row.queueJobId,
      createdAt: row.createdAt.toISOString(),
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    };
  }
}

export const contentDraftRepository = new ContentDraftRepository();
