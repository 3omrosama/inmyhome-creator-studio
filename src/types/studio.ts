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
  | 'ai-history'
  | 'draft-library'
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
  estimatedCostUsd?: number | null;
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

// ============================================================================
// Phase 2: YouTube Integration & Data Foundation Types
// ============================================================================

export type YouTubeAccountStatus = 'ACTIVE' | 'EXPIRED' | 'REVOKED' | 'DISCONNECTED' | 'ERROR';
export type YouTubeChannelConnectionStatus =
  | 'CONNECTED'
  | 'DISCONNECTED'
  | 'REVOKED'
  | 'TOKEN_EXPIRED'
  | 'ERROR';
export type YouTubeAvailabilityStatus = 'AVAILABLE' | 'UNAVAILABLE' | 'DELETED';
export type YouTubeMetricAvailability = 'AVAILABLE' | 'UNAVAILABLE' | 'UNAUTHORIZED';
export type YouTubeSyncType =
  | 'CHANNEL_SYNC'
  | 'VIDEO_SYNC'
  | 'ANALYTICS_SYNC'
  | 'COMMENTS_SYNC';
export type YouTubeSyncMode = 'INITIAL' | 'INCREMENTAL' | 'MANUAL';
export type YouTubeSyncJobStatus =
  | 'QUEUED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'FAILED'
  | 'DEFERRED_QUOTA'
  | 'CANCELLED';

export interface YouTubeConfigInfo {
  configured: boolean;
  clientIdPresent: boolean;
  clientSecretPresent: boolean;
  redirectUriPresent: boolean;
  redirectUri: string | null;
  monetaryScopeEnabled: boolean;
  scopes: string[];
  dailyQuotaLimit: number;
  readOnlyMode: boolean;
}

export interface YouTubeChannelItem {
  id: string;
  workspaceId: string;
  accountId: string;
  accountEmail: string;
  accountStatus: YouTubeAccountStatus;
  tokenExpiresAt: string | null;
  grantedScopes: string[];
  youtubeChannelId: string;
  title: string;
  description: string | null;
  handle: string | null;
  customUrl: string | null;
  thumbnailUrl: string | null;
  publishedAt: string | null;
  country: string | null;
  uploadsPlaylistId: string | null;
  subscriberCount: number;
  subscriberCountExact: string;
  hiddenSubscriberCount: boolean;
  videoCount: number;
  viewCount: number;
  viewCountExact: string;
  connectionStatus: YouTubeChannelConnectionStatus;
  connectedAt: string;
  disconnectedAt: string | null;
  lastSyncedAt: string | null;
  lastSuccessfulSyncAt: string | null;
  lastSyncErrorCode: string | null;
  analyticsSyncedAt: string | null;
  commentsSyncedAt: string | null;
  syncedVideosCount?: number;
  updatedAt: string;
}

export interface YouTubeVideoItem {
  id: string;
  workspaceId: string;
  channelId: string;
  youtubeVideoId: string;
  title: string;
  description: string;
  thumbnailUrl: string | null;
  publishedAt: string | null;
  durationIso: string | null;
  durationSec: number | null;
  categoryId: string | null;
  tags: string[];
  privacyStatus: string | null;
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
  availabilityStatus: YouTubeAvailabilityStatus;
  lastSyncedAt: string;
  updatedAt: string;
}

export interface MetricSummaryValue {
  value: number | null;
  availability: YouTubeMetricAvailability;
}

export interface YouTubeAnalyticsDailyItem {
  id: string;
  channelId: string;
  metricDate: string;
  views: number | null;
  estimatedMinutesWatched: number | null;
  averageViewDurationSec: number | null;
  averageViewPercentage: number | null;
  subscribersGained: number | null;
  subscribersLost: number | null;
  estimatedRevenueUsd: number | null;
  revenueAvailability: YouTubeMetricAvailability;
  currencyCode: string | null;
  metricAvailability: {
    views: YouTubeMetricAvailability;
    estimatedMinutesWatched: YouTubeMetricAvailability;
    averageViewDurationSec: YouTubeMetricAvailability;
    averageViewPercentage: YouTubeMetricAvailability;
    subscribersGained: YouTubeMetricAvailability;
    subscribersLost: YouTubeMetricAvailability;
    estimatedRevenueUsd: YouTubeMetricAvailability;
  };
  syncedAt: string;
}

export interface YouTubeVideoAnalyticsItem {
  videoId: string;
  youtubeVideoId: string;
  title: string;
  thumbnailUrl: string | null;
  publishedAt: string | null;
  views: number | null;
  estimatedMinutesWatched: number | null;
  averageViewDurationSec: number | null;
  averageViewPercentage: number | null;
  subscribersGained: number | null;
  subscribersLost: number | null;
  estimatedRevenueUsd: number | null;
  revenueAvailability: YouTubeMetricAvailability;
}

export interface YouTubeAnalyticsReport {
  channelId: string;
  startDate: string;
  endDate: string;
  daily: YouTubeAnalyticsDailyItem[];
  summary: {
    daysWithData: number;
    views: MetricSummaryValue;
    estimatedMinutesWatched: MetricSummaryValue;
    averageViewDurationSec: MetricSummaryValue;
    averageViewPercentage: MetricSummaryValue;
    subscribersGained: MetricSummaryValue;
    subscribersLost: MetricSummaryValue;
    netSubscribers: MetricSummaryValue;
    estimatedRevenueUsd: MetricSummaryValue;
  };
  videoPerformance: YouTubeVideoAnalyticsItem[];
}

export interface YouTubeCommentItem {
  id: string;
  workspaceId: string;
  channelId: string;
  videoId: string;
  youtubeVideoId: string;
  videoTitle: string;
  youtubeCommentId: string;
  youtubeThreadId: string | null;
  parentYoutubeCommentId: string | null;
  isReply: boolean;
  textDisplay: string;
  textOriginal: string | null;
  authorDisplayName: string | null;
  authorChannelId: string | null;
  authorProfileImageUrl: string | null;
  likeCount: number;
  totalReplyCount: number;
  publishedAt: string | null;
  updatedAtRemote: string | null;
  availabilityStatus: YouTubeAvailabilityStatus;
  lastSyncedAt: string;
  replies?: YouTubeCommentItem[];
}

export interface YouTubeSyncJobItem {
  id: string;
  workspaceId: string;
  channelId: string | null;
  channelTitle: string | null;
  accountId: string | null;
  queueName: string;
  bullmqJobId: string | null;
  syncType: YouTubeSyncType;
  mode: YouTubeSyncMode;
  priority: number;
  status: YouTubeSyncJobStatus;
  attemptCount: number;
  maxAttempts: number;
  itemsProcessed: number;
  quotaUnitsUsed: number;
  errorCategory: string | null;
  errorCode: string | null;
  errorMessageSafe: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface YouTubeQuotaReport {
  quotaDatePacific: string;
  nextResetAtIso: string;
  dailyLimit: number;
  hardStopPct: number;
  effectiveCap: number;
  usedUnits: number;
  remainingUnits: number;
  remainingBeforeHardStop: number;
  hardStopReached: boolean;
  byOperation: Array<{
    operationName: string;
    calls: number;
    units: number;
  }>;
  recentFailures: Array<{
    id: string;
    channelId: string | null;
    quotaDate: string;
    bucket: string;
    endpoint: string;
    operationName: string;
    unitsConsumed: number;
    status: string;
    httpStatus: number | null;
    errorReason: string | null;
    createdAt: string;
  }>;
}

// ============================================================================
// Phase 3: AI Content Engine & Content Draft Library Types
// ============================================================================

export type ContentDraftType =
  | 'SCRIPT'
  | 'HOOK'
  | 'TITLE_ANALYSIS'
  | 'THUMBNAIL_ANALYSIS'
  | 'SEO_PACKAGE';

export type ContentDraftStatus = 'DRAFT' | 'IN_REVIEW' | 'APPROVED' | 'ARCHIVED';
export type AiGenerationRunStatus = 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export interface ScriptSection {
  id: string;
  heading: string;
  body: string;
  talkingPoints: string[];
  transition: string;
}

export interface GeneratedScript {
  suggestedTitle: string;
  mainHook: string;
  introduction: string;
  mainSections: ScriptSection[];
  supportingTalkingPoints: string[];
  transitions: string[];
  callToAction: string;
  closing: string;
  format: string;
  tone: string;
  language: Locale;
  expectedDuration: string;
}

export interface HookCriterionScore {
  criterion:
    | 'clarity'
    | 'curiosity'
    | 'relevance'
    | 'specificity'
    | 'emotional_engagement'
    | 'audience_alignment'
    | 'opening_strength'
    | 'promise_alignment';
  score: number;
  note: string;
}

export interface HookEvaluation {
  hookText: string;
  overallScore: number;
  criteria: HookCriterionScore[];
  strengths: string[];
  weaknesses: string[];
  explanation: string;
  improvementSuggestions: string[];
  alternativeHooks: string[];
  disclaimer: string;
}

export interface HookImprovement {
  originalHook: string;
  improvedHook: string;
  rationale: string;
  alternativeHooks: string[];
  disclaimer: string;
}

export interface TitleCriterionScore {
  criterion:
    | 'clarity'
    | 'relevance'
    | 'curiosity'
    | 'specificity'
    | 'readability'
    | 'audience_alignment'
    | 'promise_accuracy'
    | 'clickbait_risk';
  score: number;
  note: string;
}

export interface TitleCandidateAnalysis {
  title: string;
  overallScore: number;
  criteria: TitleCriterionScore[];
  explanation: string;
  strengths: string[];
  weaknesses: string[];
  suggestedImprovements: string[];
}

export interface TitleAnalysisResult {
  candidates: TitleCandidateAnalysis[];
  recommendedTitle: string;
  alternativeTitles: string[];
  disclaimer: string;
}

export interface ThumbnailCriterion {
  criterion:
    | 'visual_clarity'
    | 'subject_visibility'
    | 'contrast'
    | 'composition'
    | 'text_readability'
    | 'visual_hierarchy'
    | 'title_relevance'
    | 'topic_consistency';
  score: number;
  observation: string;
}

export interface ThumbnailAnalysisResult {
  overallScore: number;
  criteria: ThumbnailCriterion[];
  explanation: string;
  strengths: string[];
  weaknesses: string[];
  actionableSuggestions: string[];
  titleThumbnailAlignment?: string;
  disclaimer: string;
}

export interface SeoPackage {
  recommendedTitle: string;
  alternativeTitles: string[];
  description: string;
  primaryKeywords: string[];
  secondaryKeywords: string[];
  suggestedTags: string[];
  hashtags: string[];
  descriptionStructure: string[];
  audienceSearchIntents: string[];
  disclaimer: string;
}

export interface ContentDraftItem {
  id: string;
  workspaceId: string;
  createdByUserId: string;
  type: ContentDraftType;
  title: string;
  language: Locale;
  status: ContentDraftStatus;
  content: Record<string, unknown>;
  channelId: string | null;
  videoId: string | null;
  currentVersionNumber: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContentDraftVersionItem {
  id: string;
  draftId: string;
  versionNumber: number;
  title: string;
  content: Record<string, unknown>;
  changeSummary: string | null;
  createdByUserId: string;
  generationRunId: string | null;
  createdAt: string;
}

export interface AiGenerationRunItem {
  id: string;
  workspaceId: string;
  createdByUserId: string | null;
  draftId: string | null;
  draftTitle: string | null;
  usageLogId: string | null;
  taskType: AiTaskType;
  generationType: string;
  providerId: AiProviderId;
  model: string;
  language: Locale;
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
  createdAt: string;
  completedAt: string | null;
}

export interface AiUsageSummary {
  totalCalls: number;
  successCalls: number;
  failedCalls: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  totalEstimatedCostUsd: number | null;
  byProvider: Array<{
    providerId: AiProviderId;
    calls: number;
    totalTokens: number;
    estimatedCostUsd: number | null;
  }>;
  byTask: Array<{
    taskType: string;
    calls: number;
    totalTokens: number;
    estimatedCostUsd: number | null;
  }>;
  recentLogs: AiUsageRecord[];
}

export interface AiExecutionEnvelope<T> {
  result: T;
  run: AiGenerationRunItem;
  providerId: AiProviderId;
  model: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number | null;
    latencyMs: number;
  };
  draft?: ContentDraftItem;
  version?: ContentDraftVersionItem;
}


