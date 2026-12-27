export type Locale = 'en' | 'ar';
export type ThemeMode = 'dark' | 'light';
export type UserRole = 'OWNER' | 'ADMIN' | 'EDITOR' | 'APPROVER' | 'VIEWER';

export type AiProviderId = 'gemini' | 'openai' | 'anthropic' | 'custom_openai_compat';

export type AiTaskType =
  | 'content_ideation'
  | 'script_writing'
  | 'hook_generation_scoring'
  | 'title_thumbnail_analysis'
  | 'seo_optimization'
  | 'comment_intelligence'
  | 'chapters_generation'
  | 'shorts_discovery';

export interface AdminUserRecord {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  passwordHash: string;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface WorkspaceSettings {
  workspaceId: string;
  workspaceName: string;
  defaultLocale: Locale;
  defaultTheme: ThemeMode;
  timezone: string;
  youtubeQuotaHardStopPct: number;
  requireExplicitPublishApproval: boolean;
  invalidateApprovalOnEdit: boolean;
  updatedAt: string;
}

export interface AiProviderState {
  providerId: AiProviderId;
  enabled: boolean;
  defaultModel: string;
  lastHealthCheckAt: string | null;
  lastHealthStatus: 'healthy' | 'error' | 'untested';
  lastHealthLatencyMs: number | null;
  lastHealthMessage: string | null;
}

export interface AiTaskRoute {
  taskType: AiTaskType;
  providerId: AiProviderId;
  model: string;
  updatedAt: string;
}

export interface AiUsageRecord {
  id: string;
  providerId: AiProviderId;
  model: string;
  taskType: AiTaskType | 'connection_test';
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  latencyMs: number;
  status: 'success' | 'error';
  errorMessage?: string;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  workspaceId: string;
  actorId: string;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId: string;
  ipAddress: string;
  outcome: 'success' | 'denied' | 'error';
  details: Record<string, string | number | boolean | null>;
  createdAt: string;
}

export interface PersistedStore {
  schemaVersion: number;
  admin: AdminUserRecord | null;
  settings: WorkspaceSettings;
  providers: Record<AiProviderId, AiProviderState>;
  routes: Record<AiTaskType, AiTaskRoute>;
  aiUsage: AiUsageRecord[];
  auditLogs: AuditLogRecord[];
}
