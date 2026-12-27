export type Locale = 'en' | 'ar';
export type ThemeMode = 'dark' | 'light';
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

export type ModuleId =
  | 'dashboard'
  | 'youtube-accounts'
  | 'ai-content-studio'
  | 'script-writer'
  | 'hook-generator'
  | 'title-thumbnail'
  | 'seo-assistant'
  | 'channel-analytics'
  | 'audience-retention'
  | 'competitor-intelligence'
  | 'content-calendar'
  | 'comments-intelligence'
  | 'video-processing'
  | 'shorts-discovery'
  | 'chapters-generator'
  | 'publishing-workflow'
  | 'approval-management'
  | 'ai-provider-settings'
  | 'application-settings';

export type DomainId =
  | 'overview'
  | 'channels'
  | 'ai-creation'
  | 'intelligence'
  | 'production'
  | 'governance'
  | 'system';

export interface SessionUser {
  sub: string;
  email: string;
  displayName: string;
  role: string;
  workspaceId: string;
}

export interface AuthStatusResponse {
  bootstrapRequired: boolean;
  authMode: 'env_passcode' | 'local_admin_password';
  adminEmailHint: string | null;
}

export interface AiModelDescriptor {
  id: string;
  label: string;
  tier: 'fast' | 'reasoning' | 'balanced';
}

export interface AiProviderInfo {
  providerId: AiProviderId;
  displayName: string;
  envVarName: string;
  implementationStatus: 'implemented' | 'planned';
  configuredInEnv: boolean;
  enabled: boolean;
  defaultModel: string;
  supportedModels: AiModelDescriptor[];
  capabilities: {
    streaming: boolean;
    structuredJson: boolean;
    visionMultimodal: boolean;
    audioInput: boolean;
  };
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

export interface SystemOverviewData {
  phase: {
    currentPhase: number;
    totalPhases: number;
    implementedModulesCount: number;
    totalModulesCount: number;
  };
  security: {
    encryptionAlgorithm: string;
    encryptionMasterKeyExternal: boolean;
    secretsInBrowserStorage: boolean;
    requireExplicitPublishApproval: boolean;
    invalidateApprovalOnEdit: boolean;
  };
  ai: {
    registeredProviders: number;
    activeConfiguredProviders: number;
    totalVerifiedCalls: number;
    providers: Array<{
      providerId: AiProviderId;
      displayName: string;
      configuredInEnv: boolean;
      enabled: boolean;
      implementationStatus: 'implemented' | 'planned';
      lastHealthStatus: 'healthy' | 'error' | 'untested';
      lastHealthLatencyMs: number | null;
    }>;
  };
  youtube: {
    connectedAccounts: number;
    connectedChannels: number;
    oauthConfigured: boolean;
    oauthClientIdPresent: boolean;
    oauthClientSecretPresent: boolean;
    redirectUriPresent: boolean;
    complianceAuditRequiredForPublicUpload: boolean;
    phaseScheduled: number;
  };
  audit: {
    totalEvents: number;
    recentEvents: AuditLogRecord[];
  };
  settings: WorkspaceSettings;
}
