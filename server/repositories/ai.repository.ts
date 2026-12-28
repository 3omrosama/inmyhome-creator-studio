import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../db/prisma.ts';
import type {
  AiProviderId,
  AiProviderState,
  AiTaskRoute,
  AiTaskType,
  AiUsageRecord,
} from '../types.ts';
import {
  fromPrismaTaskType,
  PRISMA_TO_PROVIDER_ID,
  PROVIDER_ID_TO_PRISMA,
  toPrismaTaskType,
} from './mappers.ts';

export class AiRepository {
  private readonly db: PrismaClient;

  constructor(db: PrismaClient = defaultPrisma) {
    this.db = db;
  }

  async listProviderStates(workspaceId: string): Promise<Record<AiProviderId, AiProviderState>> {
    const rows = await this.db.aiProviderConfig.findMany({
      where: { workspaceId },
    });

    const map = {} as Record<AiProviderId, AiProviderState>;
    for (const row of rows) {
      const providerId = PRISMA_TO_PROVIDER_ID[row.providerType];
      map[providerId] = {
        providerId,
        enabled: row.enabled,
        defaultModel: row.defaultModel,
        lastHealthCheckAt: row.lastHealthCheckAt ? row.lastHealthCheckAt.toISOString() : null,
        lastHealthStatus:
          row.lastHealthStatus === 'healthy' || row.lastHealthStatus === 'error'
            ? row.lastHealthStatus
            : 'untested',
        lastHealthLatencyMs: row.lastHealthLatencyMs ?? null,
        lastHealthMessage: row.lastHealthMessage ?? null,
      };
    }
    return map;
  }

  async getProviderState(
    workspaceId: string,
    providerId: AiProviderId,
  ): Promise<AiProviderState | null> {
    const row = await this.db.aiProviderConfig.findUnique({
      where: {
        workspaceId_providerType: {
          workspaceId,
          providerType: PROVIDER_ID_TO_PRISMA[providerId],
        },
      },
    });
    if (!row) return null;
    return {
      providerId,
      enabled: row.enabled,
      defaultModel: row.defaultModel,
      lastHealthCheckAt: row.lastHealthCheckAt ? row.lastHealthCheckAt.toISOString() : null,
      lastHealthStatus:
        row.lastHealthStatus === 'healthy' || row.lastHealthStatus === 'error'
          ? row.lastHealthStatus
          : 'untested',
      lastHealthLatencyMs: row.lastHealthLatencyMs ?? null,
      lastHealthMessage: row.lastHealthMessage ?? null,
    };
  }

  async updateProviderConfig(
    workspaceId: string,
    providerId: AiProviderId,
    updates: { enabled?: boolean; defaultModel?: string },
  ): Promise<void> {
    await this.db.aiProviderConfig.update({
      where: {
        workspaceId_providerType: {
          workspaceId,
          providerType: PROVIDER_ID_TO_PRISMA[providerId],
        },
      },
      data: {
        ...(updates.enabled !== undefined ? { enabled: updates.enabled } : {}),
        ...(updates.defaultModel !== undefined ? { defaultModel: updates.defaultModel } : {}),
      },
    });
  }

  async recordProviderHealth(
    workspaceId: string,
    providerId: AiProviderId,
    health: { ok: boolean; latencyMs: number; message: string },
  ): Promise<void> {
    await this.db.aiProviderConfig.update({
      where: {
        workspaceId_providerType: {
          workspaceId,
          providerType: PROVIDER_ID_TO_PRISMA[providerId],
        },
      },
      data: {
        lastHealthCheckAt: new Date(),
        lastHealthStatus: health.ok ? 'healthy' : 'error',
        lastHealthLatencyMs: health.latencyMs,
        lastHealthMessage: health.message.slice(0, 500),
      },
    });
  }

  async listTaskRoutes(workspaceId: string): Promise<AiTaskRoute[]> {
    const rows = await this.db.aiTaskRoute.findMany({
      where: { workspaceId },
      orderBy: { taskType: 'asc' },
    });
    return rows.map((row) => ({
      taskType: fromPrismaTaskType(row.taskType),
      providerId: PRISMA_TO_PROVIDER_ID[row.providerType],
      model: row.model,
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  async getTaskRoute(workspaceId: string, taskType: AiTaskType): Promise<AiTaskRoute | null> {
    const row = await this.db.aiTaskRoute.findUnique({
      where: {
        workspaceId_taskType: {
          workspaceId,
          taskType: toPrismaTaskType(taskType),
        },
      },
    });
    if (!row) return null;
    return {
      taskType: fromPrismaTaskType(row.taskType),
      providerId: PRISMA_TO_PROVIDER_ID[row.providerType],
      model: row.model,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async upsertTaskRoute(
    workspaceId: string,
    taskType: AiTaskType,
    providerId: AiProviderId,
    model: string,
  ): Promise<AiTaskRoute> {
    const row = await this.db.aiTaskRoute.upsert({
      where: {
        workspaceId_taskType: {
          workspaceId,
          taskType: toPrismaTaskType(taskType),
        },
      },
      update: {
        providerType: PROVIDER_ID_TO_PRISMA[providerId],
        model,
      },
      create: {
        workspaceId,
        taskType: toPrismaTaskType(taskType),
        providerType: PROVIDER_ID_TO_PRISMA[providerId],
        model,
      },
    });
    return {
      taskType: fromPrismaTaskType(row.taskType),
      providerId: PRISMA_TO_PROVIDER_ID[row.providerType],
      model: row.model,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async appendUsageLog(
    workspaceId: string,
    entry: Omit<AiUsageRecord, 'id' | 'createdAt' | 'estimatedCostUsd'> & {
      estimatedCostUsd?: number | null;
    },
  ): Promise<AiUsageRecord> {
    const row = await this.db.aiUsageLog.create({
      data: {
        workspaceId,
        providerType: PROVIDER_ID_TO_PRISMA[entry.providerId],
        model: entry.model,
        taskType: entry.taskType,
        inputTokens: entry.inputTokens,
        outputTokens: entry.outputTokens,
        totalTokens: entry.totalTokens,
        estimatedCostUsd: entry.estimatedCostUsd ?? null,
        latencyMs: entry.latencyMs,
        status: entry.status,
        errorMessage: entry.errorMessage ? entry.errorMessage.slice(0, 500) : null,
      },
    });

    return {
      id: row.id,
      providerId: PRISMA_TO_PROVIDER_ID[row.providerType],
      model: row.model,
      taskType: row.taskType as AiUsageRecord['taskType'],
      inputTokens: row.inputTokens,
      outputTokens: row.outputTokens,
      totalTokens: row.totalTokens,
      estimatedCostUsd: row.estimatedCostUsd ?? null,
      latencyMs: row.latencyMs,
      status: row.status === 'success' ? 'success' : 'error',
      errorMessage: row.errorMessage ?? undefined,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async listUsageLogs(
    workspaceId: string,
    limit = 50,
    filters?: {
      providerId?: AiProviderId;
      taskType?: string;
      status?: 'success' | 'error';
      startDate?: Date;
      endDate?: Date;
    },
  ): Promise<AiUsageRecord[]> {
    const rows = await this.db.aiUsageLog.findMany({
      where: {
        workspaceId,
        ...(filters?.providerId
          ? { providerType: PROVIDER_ID_TO_PRISMA[filters.providerId] }
          : {}),
        ...(filters?.taskType ? { taskType: filters.taskType } : {}),
        ...(filters?.status ? { status: filters.status } : {}),
        ...(filters?.startDate || filters?.endDate
          ? {
              createdAt: {
                ...(filters.startDate ? { gte: filters.startDate } : {}),
                ...(filters.endDate ? { lte: filters.endDate } : {}),
              },
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(200, Math.max(1, limit)),
    });
    return rows.map((row) => ({
      id: row.id,
      providerId: PRISMA_TO_PROVIDER_ID[row.providerType],
      model: row.model,
      taskType: row.taskType as AiUsageRecord['taskType'],
      inputTokens: row.inputTokens,
      outputTokens: row.outputTokens,
      totalTokens: row.totalTokens,
      estimatedCostUsd: row.estimatedCostUsd ?? null,
      latencyMs: row.latencyMs,
      status: row.status === 'success' ? 'success' : 'error',
      errorMessage: row.errorMessage ?? undefined,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async getUsageSummary(
    workspaceId: string,
    filters?: {
      providerId?: AiProviderId;
      startDate?: Date;
      endDate?: Date;
    },
  ): Promise<import('../types.ts').AiUsageSummaryDto> {
    const rows = await this.listUsageLogs(workspaceId, 200, filters);
    let successCalls = 0;
    let failedCalls = 0;
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let totalTokens = 0;
    let totalCost = 0;
    let hasCost = false;

    const providerMap = new Map<
      AiProviderId,
      { calls: number; totalTokens: number; cost: number; hasCost: boolean }
    >();
    const taskMap = new Map<
      string,
      { calls: number; totalTokens: number; cost: number; hasCost: boolean }
    >();

    for (const r of rows) {
      if (r.status === 'success') successCalls += 1;
      else failedCalls += 1;
      totalInputTokens += r.inputTokens;
      totalOutputTokens += r.outputTokens;
      totalTokens += r.totalTokens;
      if (typeof r.estimatedCostUsd === 'number') {
        totalCost += r.estimatedCostUsd;
        hasCost = true;
      }

      const pEntry = providerMap.get(r.providerId) ?? {
        calls: 0,
        totalTokens: 0,
        cost: 0,
        hasCost: false,
      };
      pEntry.calls += 1;
      pEntry.totalTokens += r.totalTokens;
      if (typeof r.estimatedCostUsd === 'number') {
        pEntry.cost += r.estimatedCostUsd;
        pEntry.hasCost = true;
      }
      providerMap.set(r.providerId, pEntry);

      const tEntry = taskMap.get(r.taskType) ?? {
        calls: 0,
        totalTokens: 0,
        cost: 0,
        hasCost: false,
      };
      tEntry.calls += 1;
      tEntry.totalTokens += r.totalTokens;
      if (typeof r.estimatedCostUsd === 'number') {
        tEntry.cost += r.estimatedCostUsd;
        tEntry.hasCost = true;
      }
      taskMap.set(r.taskType, tEntry);
    }

    return {
      totalCalls: rows.length,
      successCalls,
      failedCalls,
      totalInputTokens,
      totalOutputTokens,
      totalTokens,
      totalEstimatedCostUsd: hasCost ? Number(totalCost.toFixed(6)) : null,
      byProvider: Array.from(providerMap.entries()).map(([providerId, v]) => ({
        providerId,
        calls: v.calls,
        totalTokens: v.totalTokens,
        estimatedCostUsd: v.hasCost ? Number(v.cost.toFixed(6)) : null,
      })),
      byTask: Array.from(taskMap.entries()).map(([taskType, v]) => ({
        taskType,
        calls: v.calls,
        totalTokens: v.totalTokens,
        estimatedCostUsd: v.hasCost ? Number(v.cost.toFixed(6)) : null,
      })),
      recentLogs: rows.slice(0, 50),
    };
  }

  async countUsageLogs(workspaceId: string): Promise<number> {
    return this.db.aiUsageLog.count({ where: { workspaceId } });
  }
}

export const aiRepository = new AiRepository();
