import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AiProviderId,
  AiProviderState,
  AiTaskRoute,
  AiTaskType,
  AiUsageRecord,
  AuditLogRecord,
  PersistedStore,
  WorkspaceSettings,
} from './types.ts';

const DATA_ROOT = path.resolve(process.cwd(), '.nds-data');
const STORE_PATH = path.resolve(DATA_ROOT, 'store.json');

if (!STORE_PATH.startsWith(DATA_ROOT + path.sep)) {
  throw new Error('Resolved store path escapes confined data root.');
}

const DEFAULT_WORKSPACE_ID = 'ws_primary_default';

const ALL_TASKS: AiTaskType[] = [
  'content_ideation',
  'script_writing',
  'hook_generation_scoring',
  'title_thumbnail_analysis',
  'seo_optimization',
  'comment_intelligence',
  'chapters_generation',
  'shorts_discovery',
];

function createDefaultStore(): PersistedStore {
  const now = new Date().toISOString();

  const providers: Record<AiProviderId, AiProviderState> = {
    gemini: {
      providerId: 'gemini',
      enabled: true,
      defaultModel: 'gemini-helium',
      lastHealthCheckAt: null,
      lastHealthStatus: 'untested',
      lastHealthLatencyMs: null,
      lastHealthMessage: null,
    },
    openai: {
      providerId: 'openai',
      enabled: true,
      defaultModel: 'gpt-4o-mini',
      lastHealthCheckAt: null,
      lastHealthStatus: 'untested',
      lastHealthLatencyMs: null,
      lastHealthMessage: null,
    },
    anthropic: {
      providerId: 'anthropic',
      enabled: false,
      defaultModel: 'claude-3-5-sonnet-latest',
      lastHealthCheckAt: null,
      lastHealthStatus: 'untested',
      lastHealthLatencyMs: null,
      lastHealthMessage: null,
    },
    custom_openai_compat: {
      providerId: 'custom_openai_compat',
      enabled: false,
      defaultModel: 'custom-model',
      lastHealthCheckAt: null,
      lastHealthStatus: 'untested',
      lastHealthLatencyMs: null,
      lastHealthMessage: null,
    },
  };

  const routes = {} as Record<AiTaskType, AiTaskRoute>;
  for (const task of ALL_TASKS) {
    routes[task] = {
      taskType: task,
      providerId: 'gemini',
      model: task === 'script_writing' || task === 'title_thumbnail_analysis'
        ? 'gemini-4-neon'
        : 'gemini-helium',
      updatedAt: now,
    };
  }

  const settings: WorkspaceSettings = {
    workspaceId: DEFAULT_WORKSPACE_ID,
    workspaceName: 'NDS Creator Studio',
    defaultLocale: 'en',
    defaultTheme: 'dark',
    timezone: 'UTC',
    youtubeQuotaHardStopPct: 85,
    requireExplicitPublishApproval: true,
    invalidateApprovalOnEdit: true,
    updatedAt: now,
  };

  return {
    schemaVersion: 1,
    admin: null,
    settings,
    providers,
    routes,
    aiUsage: [],
    auditLogs: [],
  };
}

let cachedStore: PersistedStore | null = null;

function persistStore(store: PersistedStore): void {
  fs.mkdirSync(DATA_ROOT, { recursive: true, mode: 0o700 });
  const tempPath = `${STORE_PATH}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(store, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tempPath, STORE_PATH);
}

export function getStore(): PersistedStore {
  if (cachedStore) {
    return cachedStore;
  }
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedStore>;
      const defaults = createDefaultStore();
      cachedStore = {
        schemaVersion: 1,
        admin: parsed.admin ?? defaults.admin,
        settings: { ...defaults.settings, ...(parsed.settings ?? {}) },
        providers: { ...defaults.providers, ...(parsed.providers ?? {}) },
        routes: { ...defaults.routes, ...(parsed.routes ?? {}) },
        aiUsage: Array.isArray(parsed.aiUsage) ? parsed.aiUsage : [],
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      };
      return cachedStore;
    }
  } catch (err) {
    console.error('Failed to load store.json, initializing fresh defaults:', err);
  }
  cachedStore = createDefaultStore();
  persistStore(cachedStore);
  return cachedStore;
}

export function mutateStore<T>(mutator: (store: PersistedStore) => T): T {
  const store = getStore();
  const result = mutator(store);
  persistStore(store);
  return result;
}

export function appendAuditLog(entry: Omit<AuditLogRecord, 'id' | 'workspaceId' | 'createdAt'>): AuditLogRecord {
  return mutateStore((store) => {
    const record: AuditLogRecord = {
      id: `aud_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      workspaceId: store.settings.workspaceId,
      createdAt: new Date().toISOString(),
      ...entry,
    };
    store.auditLogs.unshift(record);
    if (store.auditLogs.length > 500) {
      store.auditLogs = store.auditLogs.slice(0, 500);
    }
    return record;
  });
}

export function appendAiUsage(entry: Omit<AiUsageRecord, 'id' | 'createdAt'>): AiUsageRecord {
  return mutateStore((store) => {
    const record: AiUsageRecord = {
      id: `aiu_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      createdAt: new Date().toISOString(),
      ...entry,
    };
    store.aiUsage.unshift(record);
    if (store.aiUsage.length > 250) {
      store.aiUsage = store.aiUsage.slice(0, 250);
    }
    return record;
  });
}
