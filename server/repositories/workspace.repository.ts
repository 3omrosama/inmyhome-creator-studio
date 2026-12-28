import { AiProviderType, LocaleCode, ThemePreference, type PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../db/prisma.ts';
import { cacheDelete, cacheGetJson, cacheSetJson } from '../redis/client.ts';
import type { Locale, ThemeMode, WorkspaceSettings } from '../types.ts';
import { ALL_AI_TASKS, toPrismaTaskType } from './mappers.ts';

const PRIMARY_WORKSPACE_SLUG = 'primary';
const WORKSPACE_SETTINGS_CACHE_KEY = 'workspace:primary:settings';

const DEFAULT_PROVIDER_SEEDS: Array<{
  providerType: AiProviderType;
  displayName: string;
  enabled: boolean;
  defaultModel: string;
}> = [
  {
    providerType: AiProviderType.GEMINI,
    displayName: 'Google Gemini',
    enabled: true,
    defaultModel: 'gemini-helium',
  },
  {
    providerType: AiProviderType.OPENAI,
    displayName: 'OpenAI',
    enabled: true,
    defaultModel: 'gpt-4o-mini',
  },
  {
    providerType: AiProviderType.ANTHROPIC,
    displayName: 'Anthropic Claude',
    enabled: false,
    defaultModel: 'claude-3-5-sonnet-latest',
  },
  {
    providerType: AiProviderType.CUSTOM_OPENAI_COMPAT,
    displayName: 'Custom OpenAI-Compatible',
    enabled: false,
    defaultModel: 'custom-model',
  },
];

function mapWorkspaceToSettings(ws: {
  id: string;
  name: string;
  defaultLocale: LocaleCode;
  defaultTheme: ThemePreference;
  timezone: string;
  youtubeQuotaHardStopPct: number;
  requireExplicitPublishApproval: boolean;
  invalidateApprovalOnEdit: boolean;
  updatedAt: Date;
}): WorkspaceSettings {
  return {
    workspaceId: ws.id,
    workspaceName: ws.name,
    defaultLocale: ws.defaultLocale as Locale,
    defaultTheme: ws.defaultTheme as ThemeMode,
    timezone: ws.timezone,
    youtubeQuotaHardStopPct: ws.youtubeQuotaHardStopPct,
    requireExplicitPublishApproval: ws.requireExplicitPublishApproval,
    invalidateApprovalOnEdit: ws.invalidateApprovalOnEdit,
    updatedAt: ws.updatedAt.toISOString(),
  };
}

export class WorkspaceRepository {
  private readonly db: PrismaClient;

  constructor(db: PrismaClient = defaultPrisma) {
    this.db = db;
  }

  /**
   * Idempotently ensures the primary workspace plus default AI providers and task routes exist in PostgreSQL.
   */
  async ensurePrimaryWorkspace(): Promise<WorkspaceSettings> {
    const workspace = await this.db.workspace.upsert({
      where: { slug: PRIMARY_WORKSPACE_SLUG },
      update: {},
      create: {
        slug: PRIMARY_WORKSPACE_SLUG,
        name: 'NDS Creator Studio',
        defaultLocale: LocaleCode.en,
        defaultTheme: ThemePreference.dark,
        timezone: 'UTC',
        youtubeQuotaHardStopPct: 85,
        requireExplicitPublishApproval: true,
        invalidateApprovalOnEdit: true,
      },
    });

    await Promise.all(
      DEFAULT_PROVIDER_SEEDS.map((seed) =>
        this.db.aiProviderConfig.upsert({
          where: {
            workspaceId_providerType: {
              workspaceId: workspace.id,
              providerType: seed.providerType,
            },
          },
          update: {},
          create: {
            workspaceId: workspace.id,
            providerType: seed.providerType,
            displayName: seed.displayName,
            enabled: seed.enabled,
            defaultModel: seed.defaultModel,
          },
        }),
      ),
    );

    await Promise.all(
      ALL_AI_TASKS.map((task) =>
        this.db.aiTaskRoute.upsert({
          where: {
            workspaceId_taskType: {
              workspaceId: workspace.id,
              taskType: toPrismaTaskType(task),
            },
          },
          update: {},
          create: {
            workspaceId: workspace.id,
            taskType: toPrismaTaskType(task),
            providerType: AiProviderType.GEMINI,
            model:
              task === 'script_writing' || task === 'title_thumbnail_analysis'
                ? 'gemini-4-neon'
                : 'gemini-helium',
          },
        }),
      ),
    );

    return mapWorkspaceToSettings(workspace);
  }

  async getPrimarySettings(): Promise<WorkspaceSettings> {
    const cached = await cacheGetJson<WorkspaceSettings>(WORKSPACE_SETTINGS_CACHE_KEY);
    if (cached) {
      return cached;
    }

    const existing = await this.db.workspace.findUnique({
      where: { slug: PRIMARY_WORKSPACE_SLUG },
    });

    const settings = existing ? mapWorkspaceToSettings(existing) : await this.ensurePrimaryWorkspace();
    await cacheSetJson(WORKSPACE_SETTINGS_CACHE_KEY, settings, 60);
    return settings;
  }

  async updatePrimarySettings(input: {
    workspaceName?: string;
    defaultLocale?: Locale;
    defaultTheme?: ThemeMode;
    timezone?: string;
    youtubeQuotaHardStopPct?: number;
  }): Promise<WorkspaceSettings> {
    const current = await this.ensurePrimaryWorkspace();

    const updated = await this.db.workspace.update({
      where: { id: current.workspaceId },
      data: {
        ...(input.workspaceName !== undefined ? { name: input.workspaceName } : {}),
        ...(input.defaultLocale !== undefined
          ? { defaultLocale: input.defaultLocale as LocaleCode }
          : {}),
        ...(input.defaultTheme !== undefined
          ? { defaultTheme: input.defaultTheme as ThemePreference }
          : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(input.youtubeQuotaHardStopPct !== undefined
          ? { youtubeQuotaHardStopPct: input.youtubeQuotaHardStopPct }
          : {}),
        // Critical governance invariants remain enforced true
        requireExplicitPublishApproval: true,
        invalidateApprovalOnEdit: true,
      },
    });

    const mapped = mapWorkspaceToSettings(updated);
    await cacheDelete(WORKSPACE_SETTINGS_CACHE_KEY);
    return mapped;
  }
}

export const workspaceRepository = new WorkspaceRepository();
