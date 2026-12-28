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
    entry: Omit<AiUsageRecord, 'id' | 'createdAt'>,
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
      latencyMs: row.latencyMs,
      status: row.status === 'success' ? 'success' : 'error',
      errorMessage: row.errorMessage ?? undefined,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async listUsageLogs(workspaceId: string, limit = 50): Promise<AiUsageRecord[]> {
    const rows = await this.db.aiUsageLog.findMany({
      where: { workspaceId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.map((row) => ({
      id: row.id,
      providerId: PRISMA_TO_PROVIDER_ID[row.providerType],
      model: row.model,
      taskType: row.taskType as AiUsageRecord['taskType'],
      inputTokens: row.inputTokens,
      outputTokens: row.outputTokens,
      totalTokens: row.totalTokens,
      latencyMs: row.latencyMs,
      status: row.status === 'success' ? 'success' : 'error',
      errorMessage: row.errorMessage ?? undefined,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async countUsageLogs(workspaceId: string): Promise<number> {
    return this.db.aiUsageLog.count({ where: { workspaceId } });
  }
}

export const aiRepository = new AiRepository();
