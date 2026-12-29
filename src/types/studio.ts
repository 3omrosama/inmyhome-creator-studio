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
  | 'application-settings'
  | 'toolkit';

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

export interface HookToolkitScore {
  hook: string;
  score: number;
  rank: number;
  formula: string | null;
  isTopPick: boolean;
}

export interface HookToolkitScoring {
  scored: boolean;
  reason?: string;
  scores: HookToolkitScore[];
  ranking: number[];
  topPickHook: string | null;
  exitCode: number | null;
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
  toolkitScoring?: HookToolkitScoring;
}

export interface HookImprovement {
  originalHook: string;
  improvedHook: string;
  rationale: string;
  alternativeHooks: string[];
  disclaimer: string;
  toolkitScoring?: HookToolkitScoring;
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

export interface TitleLintIssue {
  key: string;
  message: string;
}

export interface TitleCandidateLint {
  score: number;
  chars: number;
  issues: TitleLintIssue[];
  good: string[];
}

export interface TitleLintResult extends TitleCandidateLint {
  title: string;
}

export interface TitleLintSummary extends TitleCandidateLint {
  ranked: TitleLintResult[];
}

export interface TitleToolkitLintMeta {
  available: boolean;
  reason?: string;
  ranked: TitleLintResult[];
}

export interface TitleCandidateAnalysis {
  title: string;
  overallScore: number;
  criteria: TitleCriterionScore[];
  explanation: string;
  strengths: string[];
  weaknesses: string[];
  suggestedImprovements: string[];
  lint?: TitleCandidateLint;
}

export interface TitleAnalysisResult {
  candidates: TitleCandidateAnalysis[];
  recommendedTitle: string;
  alternativeTitles: string[];
  disclaimer: string;
  toolkitLint?: TitleToolkitLintMeta;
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

// ============================================================================
// Phase 4: Advanced Analytics & Intelligence Engine Types
// ============================================================================

export type Phase4AvailabilityStatus =
  | 'AVAILABLE'
  | 'NO_DATA'
  | 'NOT_CONNECTED'
  | 'NOT_AUTHORIZED'
  | 'NOT_SUPPORTED'
  | 'PENDING'
  | 'FAILED';

export type DataFreshness = 'fresh' | 'stale' | 'never_synced';
export type AnalyticsDatePreset = '7d' | '28d' | '90d' | '365d' | 'custom';

export interface AnalyticsMetricCard {
  key: string;
  value: number | null;
  unit: 'count' | 'minutes' | 'seconds' | 'percent' | 'usd';
  aggregation: 'sum' | 'average' | 'net';
  availability: Phase4AvailabilityStatus;
  previousValue: number | null;
  previousAvailability: Phase4AvailabilityStatus;
  deltaAbsolute: number | null;
  deltaPct: number | null;
  comparisonNote?: string;
}

export interface VideoAnalyticsListItem {
  videoId: string;
  youtubeVideoId: string;
  channelId: string;
  title: string;
  thumbnailUrl: string | null;
  publishedAt: string | null;
  durationSec: number | null;
  privacyStatus: string | null;
  availabilityStatus: string;
  rangeViews: number | null;
  lifetimeViews: number | null;
  estimatedMinutesWatched: number | null;
  averageViewDurationSec: number | null;
  averageViewPercentage: number | null;
  subscribersGained: number | null;
  subscribersLost: number | null;
  netSubscribers: number | null;
  estimatedRevenueUsd: number | null;
  revenueAvailability: Phase4AvailabilityStatus;
  hasRetentionReport: boolean;
}

export interface ChannelAnalyticsOverview {
  channel: {
    id: string;
    youtubeChannelId: string;
    title: string;
    handle: string | null;
    thumbnailUrl: string | null;
    connectionStatus: string;
    analyticsSyncedAt: string | null;
  } | null;
  availability: Phase4AvailabilityStatus;
  freshness: DataFreshness;
  lastSyncedAt: string | null;
  range: {
    preset: AnalyticsDatePreset;
    startDate: string;
    endDate: string;
    daysInRange: number;
    previousStartDate: string;
    previousEndDate: string;
  };
  daysWithData: number;
  previousDaysWithData: number;
  metrics: {
    views: AnalyticsMetricCard;
    estimatedMinutesWatched: AnalyticsMetricCard;
    averageViewDurationSec: AnalyticsMetricCard;
    averageViewPercentage: AnalyticsMetricCard;
    subscribersGained: AnalyticsMetricCard;
    subscribersLost: AnalyticsMetricCard;
    netSubscribers: AnalyticsMetricCard;
    estimatedRevenueUsd: AnalyticsMetricCard;
  };
  topVideos: VideoAnalyticsListItem[];
  honestyNote: string;
}

export interface AnalyticsTimeseriesPoint {
  metricDate: string;
  views: number | null;
  estimatedMinutesWatched: number | null;
  averageViewDurationSec: number | null;
  averageViewPercentage: number | null;
  subscribersGained: number | null;
  subscribersLost: number | null;
  netSubscribers: number | null;
  estimatedRevenueUsd: number | null;
  revenueAvailability: Phase4AvailabilityStatus;
}

export interface AnalyticsTimeseries {
  channelId: string | null;
  availability: Phase4AvailabilityStatus;
  freshness: DataFreshness;
  lastSyncedAt: string | null;
  startDate: string;
  endDate: string;
  points: AnalyticsTimeseriesPoint[];
}

export interface VideoAnalyticsDetail {
  video: {
    id: string;
    youtubeVideoId: string;
    channelId: string;
    channelTitle: string;
    title: string;
    description: string;
    thumbnailUrl: string | null;
    publishedAt: string | null;
    durationIso: string | null;
    durationSec: number | null;
    privacyStatus: string | null;
    lifetimeViews: number | null;
    lifetimeLikes: number | null;
    lifetimeComments: number | null;
    availabilityStatus: string;
    lastSyncedAt: string;
  };
  availability: Phase4AvailabilityStatus;
  freshness: DataFreshness;
  lastSyncedAt: string | null;
  range: {
    startDate: string;
    endDate: string;
  };
  summary: {
    daysWithData: number;
    views: AnalyticsMetricCard;
    estimatedMinutesWatched: AnalyticsMetricCard;
    averageViewDurationSec: AnalyticsMetricCard;
    averageViewPercentage: AnalyticsMetricCard;
    subscribersGained: AnalyticsMetricCard;
    subscribersLost: AnalyticsMetricCard;
    netSubscribers: AnalyticsMetricCard;
    estimatedRevenueUsd: AnalyticsMetricCard;
  };
  daily: AnalyticsTimeseriesPoint[];
  retentionAvailability: Phase4AvailabilityStatus;
}

export interface VideoRetentionPoint {
  elapsedVideoTimeRatio: number;
  elapsedPercent: number;
  estimatedElapsedSec: number | null;
  audienceWatchRatio: number | null;
  audienceWatchPct: number | null;
  relativeRetentionPerformance: number | null;
}

export interface RetentionCliff {
  from: number;
  to: number;
  lost: number;
  atSeconds: number | null;
}

export interface RetentionToolkitPoint {
  position: number;
  watchPct: number;
}

export interface RetentionToolkitAnalysis {
  hookLeak: number | null;
  cliffs: RetentionCliff[];
  slide: number | null;
  points: RetentionToolkitPoint[];
  durationSec?: number | null;
  analyzedAt?: string;
}

export interface VideoRetentionReport {
  video: {
    id: string;
    youtubeVideoId: string;
    channelId: string;
    channelTitle: string;
    title: string;
    thumbnailUrl: string | null;
    publishedAt: string | null;
    durationSec: number | null;
  };
  audienceType: string;
  availabilityStatus: Phase4AvailabilityStatus;
  availabilityReason: string;
  startDate: string | null;
  endDate: string | null;
  syncedAt: string | null;
  freshness: DataFreshness;
  summary: {
    pointCount: number;
    introRetentionPct: number | null;
    medianWatchPct: number | null;
    endRetentionPct: number | null;
    steepestDropElapsedPct: number | null;
    steepestDropEstimatedSec: number | null;
    steepestDropDeltaPct: number | null;
  };
  points: VideoRetentionPoint[];
  toolkitAnalysis?: RetentionToolkitAnalysis | null;
  lastErrorCode: string | null;
  lastErrorMessageSafe: string | null;
}

export interface VideoRetentionInsights {
  videoId: string;
  generatedAt: string;
  providerId: AiProviderId;
  model: string;
  runId: string;
  observedData: {
    pointCount: number;
    durationSec: number | null;
    introRetentionPct: number | null;
    medianWatchPct: number | null;
    endRetentionPct: number | null;
    steepestDropElapsedPct: number | null;
    steepestDropEstimatedSec: number | null;
    steepestDropDeltaPct: number | null;
    notableDrops: Array<{
      fromElapsedPct: number;
      toElapsedPct: number;
      fromWatchPct: number;
      toWatchPct: number;
      deltaPct: number;
      estimatedSec: number | null;
    }>;
  };
  aiInterpretation: {
    headline: string;
    pacingDiagnosis: string;
    dropOffHypotheses: string[];
    strengthsObserved: string[];
  };
  suggestedActions: Array<{
    priority: 'high' | 'medium' | 'low';
    area: string;
    action: string;
    rationale: string;
  }>;
  disclaimer: string;
}

export type CommentSentiment = 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE' | 'MIXED' | 'UNKNOWN';
export type SpamRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN';
export type CommentAnalysisJobStatus = 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'PARTIAL';

export interface CommentAnalysisRecord {
  id: string;
  commentId: string;
  youtubeCommentId: string;
  videoId: string;
  youtubeVideoId: string;
  videoTitle: string;
  authorDisplayName: string | null;
  textDisplay: string;
  likeCount: number;
  publishedAt: string | null;
  analysisVersion: number;
  sentiment: CommentSentiment;
  sentimentConfidence: number | null;
  detectedLanguage: string | null;
  isQuestion: boolean;
  questionText: string | null;
  contentOpportunity: string | null;
  spamRisk: SpamRiskLevel;
  spamReason: string | null;
  keyTopics: string[];
  summary: string | null;
  analyzedAt: string;
}

export interface CommentTopicCluster {
  id: string;
  normalizedKey: string;
  label: string;
  summary: string | null;
  sampleQuestion: string | null;
  commentCount: number;
  positiveCount: number;
  neutralCount: number;
  negativeCount: number;
  mixedCount: number;
  firstObservedAt: string | null;
  lastObservedAt: string | null;
  sampleComments: Array<{
    commentId: string;
    videoTitle: string;
    textSnippet: string;
    sentiment: CommentSentiment;
    publishedAt: string | null;
  }>;
}

export interface CommentAnalysisJob {
  id: string;
  workspaceId: string;
  channelId: string;
  videoId: string | null;
  status: CommentAnalysisJobStatus;
  analysisVersion: number;
  forceReanalyze: boolean;
  totalComments: number;
  processedComments: number;
  failedComments: number;
  queueJobId: string | null;
  errorCode: string | null;
  errorMessageSafe: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CommentsIntelligenceSummary {
  channelId: string | null;
  videoId: string | null;
  availability: Phase4AvailabilityStatus;
  readOnly: true;
  totalSyncedComments: number;
  analyzedComments: number;
  unanalyzedComments: number;
  sentimentBreakdown: {
    positive: number;
    neutral: number;
    negative: number;
    mixed: number;
    unknown: number;
  };
  questionCount: number;
  topicClusterCount: number;
  spamRiskBreakdown: {
    low: number;
    medium: number;
    high: number;
    unknown: number;
  };
  languageBreakdown: Array<{ language: string; count: number }>;
  latestJob: CommentAnalysisJob | null;
  lastAnalyzedAt: string | null;
}

export type CompetitorTrackingStatus = 'ACTIVE' | 'PAUSED' | 'SYNC_ERROR' | 'NOT_FOUND';

export interface CompetitorChannel {
  id: string;
  workspaceId: string;
  youtubeChannelId: string;
  handle: string | null;
  canonicalUrl: string;
  title: string;
  description: string | null;
  thumbnailUrl: string | null;
  country: string | null;
  publishedAt: string | null;
  uploadsPlaylistId: string | null;
  subscriberCount: number | null;
  subscriberCountExact: string | null;
  hiddenSubscriberCount: boolean;
  viewCount: number | null;
  viewCountExact: string | null;
  videoCount: number | null;
  notes: string | null;
  tags: string[];
  status: CompetitorTrackingStatus;
  availabilityStatus: Phase4AvailabilityStatus;
  lastSyncedAt: string | null;
  lastSyncErrorCode: string | null;
  lastSyncErrorMessageSafe: string | null;
  trackedVideosCount: number;
  snapshotsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CompetitorSnapshot {
  id: string;
  competitorId: string;
  snapshotDate: string;
  subscriberCount: number | null;
  hiddenSubscriberCount: boolean;
  viewCount: number | null;
  videoCount: number | null;
  recentAvgViews: number | null;
  recentAvgLikes: number | null;
  recentAvgComments: number | null;
  uploadsLast30d: number | null;
  capturedAt: string;
}

export interface CompetitorVideo {
  id: string;
  competitorId: string;
  youtubeVideoId: string;
  title: string;
  description: string;
  thumbnailUrl: string | null;
  publishedAt: string | null;
  durationIso: string | null;
  durationSec: number | null;
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
  tags: string[];
  categoryId: string | null;
  lastSyncedAt: string;
}

export interface CompetitorSyncRun {
  id: string;
  competitorId: string;
  status: string;
  queueJobId: string | null;
  itemsProcessed: number;
  quotaUnitsUsed: number;
  errorCode: string | null;
  errorMessageSafe: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface CompetitorComparisonRow {
  entityType: 'OWN_CHANNEL' | 'COMPETITOR';
  id: string;
  youtubeChannelId: string;
  title: string;
  handle: string | null;
  thumbnailUrl: string | null;
  subscriberCount: number | null;
  hiddenSubscriberCount: boolean;
  viewCount: number | null;
  videoCount: number | null;
  recentVideoSampleSize: number;
  uploadsLast30d: number | null;
  recentAvgViews: number | null;
  recentAvgLikes: number | null;
  recentAvgComments: number | null;
  lastSyncedAt: string | null;
}

export interface CompetitorComparison {
  publicMetricsOnlyNotice: string;
  ownChannel: CompetitorComparisonRow | null;
  competitors: CompetitorComparisonRow[];
}

export interface CompetitorAiInsights {
  competitorId: string;
  generatedAt: string;
  providerId: AiProviderId;
  model: string;
  runId: string;
  groundedVideoCount: number;
  observedPublicMetrics: {
    subscriberCount: number | null;
    hiddenSubscriberCount: boolean;
    videoCount: number | null;
    uploadsLast30d: number | null;
    recentAvgViews: number | null;
  };
  titlePatterns: string[];
  recurringTopics: string[];
  cadenceAssessment: string;
  strategicTakeaways: string[];
  disclaimer: string;
}

export interface SwipeVideoInput {
  channel: string;
  title: string;
  views: number;
  url?: string;
  duration?: number;
}

export interface SwipeOutlier {
  channel: string;
  title: string;
  views: number;
  median: number;
  multiple: number;
  formula: string | null;
  url: string | null;
}

export interface SwipeSkippedChannel {
  channel: string;
  count: number;
}

export interface SwipeAnalysisResult {
  outliers: SwipeOutlier[];
  skippedThinChannels: SwipeSkippedChannel[];
  minMultiple: number;
  videoCount: number;
  analyzedAt: string;
}

// ==============================================================================
// Phase 5 — Video Processing, Chapters Generator & Shorts Discovery Types
// ==============================================================================

export type MediaAssetStatus =
  | 'UPLOADING'
  | 'UPLOADED'
  | 'QUEUED'
  | 'PROBING'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED';
export type MediaAssetKind = 'SOURCE' | 'DERIVATIVE' | 'THUMBNAIL' | 'AUDIO' | 'SUBTITLE';
export type MediaProcessingProfileCode =
  | 'ORIGINAL'
  | 'WEB_1080P'
  | 'WEB_720P'
  | 'SHORTS_VERTICAL'
  | 'AUDIO_ONLY'
  | 'THUMBNAIL_FRAME';
export type ProcessingJobStatus = 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
export type TranscriptSourceType = 'USER_UPLOADED' | 'LOCAL_MEDIA_GENERATED' | 'YOUTUBE_IMPORTED';
export type ChapterDraftStatus = 'DRAFT' | 'APPROVED' | 'NEEDS_REAPPROVAL' | 'ARCHIVED';
export type ShortsCandidateStatus =
  | 'DISCOVERED'
  | 'APPROVED'
  | 'REJECTED'
  | 'RENDERING'
  | 'RENDERED'
  | 'FAILED';
export type ShortsCropMode = 'CENTER' | 'CUSTOM_OFFSET' | 'BLUR_BACKGROUND';

export interface MediaAssetMetadata {
  durationSec: number | null;
  width: number | null;
  height: number | null;
  aspectRatio: string | null;
  frameRate: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  containerFormat: string | null;
  hasAudioStream: boolean;
  hasVideoStream: boolean;
  compatibilityStatus: string | null;
  compatibilityNotes: string | null;
  probedAt: string | null;
}

export interface MediaAsset {
  id: string;
  workspaceId: string;
  youtubeVideoId: string | null;
  parentAssetId: string | null;
  title: string;
  originalFileName: string | null;
  assetKind: MediaAssetKind;
  profileCode: MediaProcessingProfileCode | null;
  status: MediaAssetStatus;
  mimeType: string;
  sha256Checksum: string;
  sizeBytes: number;
  sizeBytesExact: string;
  metadata: MediaAssetMetadata;
  derivativesCount: number;
  jobsCount: number;
  streamUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface DeadAirCut {
  start: number;
  end: number;
  seconds: number;
}

export interface MediaDeadAirAnalysis {
  assetId: string;
  transcriptId: string;
  floor: number;
  cuts: DeadAirCut[];
  removedSeconds: number;
  percentShorter: number;
  totalSeconds: number;
  analyzedAt: string;
}

export interface MediaProcessingProfile {
  code: MediaProcessingProfileCode;
  label: string;
  description: string;
  targetOutputKind: MediaAssetKind;
  outputExtension: string;
  outputMimeType: string;
  requiresVideoStream: boolean;
  requiresAudioStream: boolean;
  targetResolution: string | null;
  targetAspectRatio: string | null;
}

export interface FfmpegRuntimeInfo {
  ffmpegAvailable: boolean;
  ffprobeAvailable: boolean;
  ffmpegVersion: string | null;
  ffprobeVersion: string | null;
}

export interface MediaProcessingJob {
  id: string;
  workspaceId: string | null;
  mediaAssetId: string;
  outputAssetId: string | null;
  queueName: string;
  bullmqJobId: string | null;
  jobType: string;
  profileCode: MediaProcessingProfileCode | null;
  status: ProcessingJobStatus;
  attemptCount: number;
  maxAttempts: number;
  progressPct: number;
  inputParams: Record<string, unknown> | null;
  errorCode: string | null;
  errorMessageSafe: string | null;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TranscriptSegment {
  id: string;
  position: number;
  startSec: number;
  endSec: number;
  text: string;
  speaker: string | null;
}

export interface VideoTranscript {
  id: string;
  workspaceId: string;
  youtubeVideoId: string | null;
  mediaAssetId: string | null;
  sourceType: TranscriptSourceType;
  language: string;
  durationSec: number | null;
  segmentCount: number;
  fullText: string;
  segments: TranscriptSegment[];
  createdAt: string;
  updatedAt: string;
}

export interface VideoChapterItem {
  id?: string;
  position: number;
  startSec: number;
  timestampFormatted: string;
  title: string;
  description: string | null;
  confidence: number | null;
  sourceRef: string | null;
}

export interface ChapterValidationIssue {
  code: string;
  severity: 'error' | 'warning';
  message: string;
  chapterIndex?: number;
}

export interface ChapterValidationResult {
  valid: boolean;
  issues: ChapterValidationIssue[];
  rulesChecked: {
    startsAtZero: boolean;
    minimumCountMet: boolean;
    strictlyIncreasing: boolean;
    minimumDurationMet: boolean;
    withinVideoDuration: boolean;
  };
}

export interface VideoChapterDraft {
  id: string;
  workspaceId: string;
  youtubeVideoId: string | null;
  mediaAssetId: string | null;
  transcriptId: string | null;
  title: string;
  language: string;
  version: number;
  status: ChapterDraftStatus;
  videoDurationSec: number | null;
  contentDigest: string;
  approvedAt: string | null;
  approvedByUserId: string | null;
  approvedDigest: string | null;
  invalidationReason: string | null;
  validation: ChapterValidationResult;
  aiGenerationRunId: string | null;
  items: VideoChapterItem[];
  formattedText: string;
  createdAt: string;
  updatedAt: string;
}

export interface ShortsMeasuredSignals {
  durationSec: number;
  transcriptWordCount: number;
  wordsPerMinute: number | null;
  hasLocalSourceMedia: boolean;
  retentionDataAvailable: boolean;
  retentionAvgWatchPct: number | null;
  retentionPeakWatchPct: number | null;
  overlapsChapterBoundary: boolean;
}

export interface ShortsScoreBreakdown {
  methodology: string;
  measuredWeightNote: string;
  aiAssessmentScore: number | null;
  hookStrength: number | null;
  standaloneClarity: number | null;
  pacingFit: number | null;
  insufficientDataReason: string | null;
}

export interface ShortsRenderJob {
  id: string;
  workspaceId: string;
  candidateId: string;
  processingJobId: string | null;
  outputAssetId: string | null;
  profileCode: MediaProcessingProfileCode;
  cropMode: ShortsCropMode;
  cropOffsetX: number;
  burnSubtitles: boolean;
  status: ProcessingJobStatus;
  progressPct: number;
  errorCode: string | null;
  errorMessageSafe: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ShortsCandidate {
  id: string;
  workspaceId: string;
  discoveryJobId: string | null;
  youtubeVideoId: string | null;
  sourceAssetId: string | null;
  outputAssetId: string | null;
  startSec: number;
  endSec: number;
  durationSec: number;
  startFormatted: string;
  endFormatted: string;
  title: string;
  explanation: string;
  transcriptExcerpt: string;
  discoveryReasons: string[];
  measuredSignals: ShortsMeasuredSignals;
  aiScore: number | null;
  scoreBreakdown: ShortsScoreBreakdown;
  aspectRatio: string;
  cropMode: ShortsCropMode;
  cropOffsetX: number;
  burnSubtitles: boolean;
  status: ShortsCandidateStatus;
  version: number;
  approvedAt: string | null;
  approvedByUserId: string | null;
  outputStreamUrl: string | null;
  latestRenderJob: ShortsRenderJob | null;
  createdAt: string;
  updatedAt: string;
}

// ==============================================================================
// Phase 6 — Publishing Workflow, Approval Management, Calendar & Preflight
// ==============================================================================

export type PublishingContentType = 'VIDEO' | 'SHORT';
export type PublishingPackageStatus =
  | 'DRAFT'
  | 'IN_REVIEW'
  | 'CHANGES_REQUESTED'
  | 'APPROVED'
  | 'SCHEDULED'
  | 'READY_TO_PUBLISH'
  | 'EXTERNAL_PUBLISHING_DISABLED'
  | 'CANCELLED'
  | 'ARCHIVED';
export type PublishingVisibility = 'PUBLIC' | 'UNLISTED' | 'PRIVATE';
export type PublishingApprovalDecisionType =
  | 'SUBMITTED'
  | 'APPROVED'
  | 'CHANGES_REQUESTED'
  | 'WITHDRAWN'
  | 'CANCELLED'
  | 'INVALIDATED';
export type PublishingScheduleStatus = 'SCHEDULED' | 'CANCELLED' | 'INVALIDATED' | 'RESCHEDULED';
export type PublishingReadinessStatus =
  | 'READY'
  | 'BLOCKED'
  | 'NEEDS_REVIEW'
  | 'WARNING'
  | 'UNAVAILABLE';
export type PublishingCheckStatus =
  | 'VALID'
  | 'INVALID'
  | 'WARNING'
  | 'UNAVAILABLE'
  | 'NOT_APPLICABLE';

export interface PublishingPackageReferencesSummary {
  targetChannel: { id: string; youtubeChannelId: string; title: string; connectionStatus: string } | null;
  sourceYouTubeVideo: { id: string; youtubeVideoId: string; title: string } | null;
  draft: { id: string; title: string; type: ContentDraftType; status: ContentDraftStatus; currentVersionNumber: number } | null;
  scriptDraft: { id: string; title: string; status: ContentDraftStatus; currentVersionNumber: number } | null;
  videoAsset: { id: string; title: string; status: MediaAssetStatus; mimeType: string; durationSec: number | null; aspectRatio: string | null } | null;
  thumbnailAsset: { id: string; title: string; status: MediaAssetStatus; mimeType: string; width: number | null; height: number | null } | null;
  chapterDraft: { id: string; title: string; status: ChapterDraftStatus; version: number; itemCount: number } | null;
  shortsCandidate: { id: string; title: string; status: ShortsCandidateStatus; durationSec: number; aspectRatio: string; version: number } | null;
}

export interface PublishingSchedule {
  id: string;
  workspaceId: string;
  packageId: string;
  packageTitle?: string;
  packageStatus?: PublishingPackageStatus;
  packageContentType?: PublishingContentType;
  packageVersion: number;
  targetChannelId: string | null;
  targetChannelTitle?: string | null;
  scheduledAtUtc: string;
  scheduledAtLocal: string;
  timezone: string;
  durationMinutes: number;
  status: PublishingScheduleStatus;
  notes: string | null;
  invalidationReason: string | null;
  cancelledAt: string | null;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublishingScheduleHistory {
  id: string;
  scheduleId: string;
  packageId: string;
  eventType: string;
  previousScheduledAtUtc: string | null;
  newScheduledAtUtc: string | null;
  previousTimezone: string | null;
  newTimezone: string | null;
  previousStatus: PublishingScheduleStatus | null;
  newStatus: PublishingScheduleStatus;
  reason: string | null;
  actorUserId: string;
  createdAt: string;
}

export interface PublishingPackage {
  id: string;
  workspaceId: string;
  contentType: PublishingContentType;
  status: PublishingPackageStatus;
  version: number;
  title: string;
  description: string;
  tags: string[];
  visibility: PublishingVisibility;
  categoryId: string | null;
  language: string;
  intendedPublishAt: string | null;
  timezone: string;
  targetChannelId: string | null;
  sourceYouTubeVideoId: string | null;
  draftId: string | null;
  draftVersionRef: number | null;
  scriptDraftId: string | null;
  scriptDraftVersionRef: number | null;
  videoAssetId: string | null;
  thumbnailAssetId: string | null;
  chapterDraftId: string | null;
  chapterDraftVersionRef: number | null;
  shortsCandidateId: string | null;
  shortsCandidateVersion: number | null;
  includeChapters: boolean;
  contentDigest: string;
  approvedVersion: number | null;
  approvedDigest: string | null;
  hasValidApproval: boolean;
  isApprovalStale: boolean;
  approvalInvalidatedAt: string | null;
  approvalInvalidationNote: string | null;
  latestReadinessStatus: PublishingReadinessStatus | null;
  latestReadinessVersion: number | null;
  isReadinessStale: boolean;
  externalPublishingState: 'EXTERNAL_PUBLISHING_DISABLED';
  internalNotes: string | null;
  createdByUserId: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  references?: PublishingPackageReferencesSummary;
  activeSchedule?: PublishingSchedule | null;
}

export interface PublishingPackageVersion {
  id: string;
  packageId: string;
  version: number;
  contentDigest: string;
  snapshot: Record<string, unknown>;
  changedFields: string[];
  isSubstantiveChange: boolean;
  changeSummary: string | null;
  createdByUserId: string;
  createdAt: string;
}

export interface PublishingApprovalDecision {
  id: string;
  packageId: string;
  packageTitle?: string;
  packageVersion: number;
  contentDigest: string;
  decision: PublishingApprovalDecisionType;
  actorUserId: string;
  actorEmail: string;
  actorRole: string;
  comment: string | null;
  isCurrent: boolean;
  invalidatedAt: string | null;
  invalidationReason: string | null;
  decidedAt: string;
}

export interface PublishingPreflightCheck {
  id?: string;
  checkId: string;
  category: 'metadata' | 'media' | 'chapters' | 'shorts' | 'channel' | 'approval' | 'safety';
  status: PublishingCheckStatus;
  blocking: boolean;
  label: string;
  explanation: string;
  sourceRef: string | null;
  constraintSource: string | null;
  checkedAt: string;
}

export interface PublishingPreflightRun {
  id: string;
  workspaceId: string;
  packageId: string;
  packageVersion: number;
  contentDigest: string;
  overallStatus: PublishingReadinessStatus;
  isStale: boolean;
  blockingCount: number;
  warningCount: number;
  unavailableCount: number;
  validCount: number;
  summaryMessage: string;
  triggeredByUserId: string;
  checkedAt: string;
  checks: PublishingPreflightCheck[];
}

export interface PublishingCalendarResponse {
  view: 'month' | 'week' | 'agenda';
  timezone: string;
  rangeStartUtc: string;
  rangeEndUtc: string;
  externalPublishingNotice: string;
  externalPublishingState: 'EXTERNAL_PUBLISHING_DISABLED';
  schedules: PublishingSchedule[];
  unscheduledApprovedPackages: PublishingPackage[];
  draftPackages: PublishingPackage[];
  conflicts: Array<{
    scheduleIdA: string;
    scheduleIdB: string;
    reason: string;
    scheduledAtUtc: string;
  }>;
}

export type PublishingExportFormat = 'json' | 'markdown' | 'text';

export interface PublishingExportResult {
  packageId: string;
  packageVersion: number;
  format: PublishingExportFormat;
  filename: string;
  mimeType: string;
  exportedAt: string;
  content: string;
  externalPublishingState: 'EXTERNAL_PUBLISHING_DISABLED';
}

// ==============================================================================
// Phase 7 — AI Content Studio (Unified Creation Workspace)
// ==============================================================================

export type ContentStudioStatus =
  | 'IDEA'
  | 'BRIEF_READY'
  | 'GENERATING'
  | 'DRAFT_READY'
  | 'REFINING'
  | 'CONTENT_REVIEW'
  | 'SAVED'
  | 'READY_FOR_PUBLISHING'
  | 'ARCHIVED';

export type ContentStudioSectionType =
  | 'BRIEF_ANALYSIS'
  | 'OUTLINE'
  | 'SCRIPT'
  | 'HOOKS'
  | 'TITLES'
  | 'THUMBNAIL_CONCEPTS'
  | 'SEO';

export type ContentStudioTaskType =
  | 'brief_analysis'
  | 'outline'
  | 'script'
  | 'hooks'
  | 'titles'
  | 'thumbnail_concepts'
  | 'seo';

export type ContentStudioOrigin = 'AI_GENERATED' | 'USER_EDITED' | 'USER_SELECTED' | 'IMPORTED';

export type ContentStudioSourceType =
  | 'TOPIC'
  | 'CONCEPT'
  | 'SCRIPT_DRAFT'
  | 'DRAFT_ITEM'
  | 'COMMENT_INSIGHT'
  | 'ANALYTICS_INSIGHT'
  | 'RETENTION_INSIGHT'
  | 'SHORTS_CANDIDATE'
  | 'CHAPTER_DRAFT'
  | 'TRANSCRIPT';

export type ContentStudioJobStatus =
  | 'QUEUED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'PARTIAL'
  | 'FAILED'
  | 'CANCELLED';

export interface ContentStudioBrief {
  contentIdea: string;
  workingTitle: string;
  mainTopic: string;
  intendedAudience: string;
  audienceLevel: 'beginner' | 'intermediate' | 'advanced' | 'all';
  primaryObjective: string;
  desiredOutcome: string;
  keyMessage: string;
  contentFormat: string;
  estimatedDuration: string;
  tone: string;
  language: Locale;
  primaryKeywords: string[];
  secondaryKeywords: string[];
  supportingPoints: string[];
  excludedTopics: string[];
  referenceNotes: string;
  userInstructions: string;
}

export interface ContentStudioOutlineItem {
  id: string;
  kind: 'intro' | 'section' | 'transition' | 'conclusion' | 'cta';
  heading: string;
  summary: string;
  supportingPoints: string[];
  estimatedSeconds?: number | null;
}

export interface ContentStudioThumbnailConcept {
  id: string;
  conceptTitle: string;
  overlayText: string;
  visualDirection: string;
  composition: string;
  contrastNote: string;
  alignmentNote: string;
}

export interface ContentStudioSourceRef {
  id: string;
  workspaceId: string;
  projectId: string;
  sourceType: ContentStudioSourceType;
  refId: string | null;
  label: string;
  snapshotJson: Record<string, unknown> | null;
  createdAt: string;
}

export interface ContentStudioVariant {
  id: string;
  workspaceId: string;
  projectId: string;
  sectionId: string;
  sectionType: ContentStudioSectionType;
  variantNumber: number;
  origin: ContentStudioOrigin;
  label: string | null;
  contentJson: Record<string, unknown>;
  generationRunId: string | null;
  providerId: string | null;
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  estimatedCostUsd: number | null;
  changeSummary: string | null;
  createdByUserId: string | null;
  createdAt: string;
}

export interface ContentStudioSection {
  id: string;
  workspaceId: string;
  projectId: string;
  sectionType: ContentStudioSectionType;
  version: number;
  origin: ContentStudioOrigin;
  contentJson: Record<string, unknown>;
  selectedVariantId: string | null;
  lastEditedByUserId: string | null;
  variantCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ContentStudioJobStep {
  taskType: ContentStudioTaskType;
  status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'SKIPPED' | 'CANCELLED';
  startedAt: string | null;
  completedAt: string | null;
  variantId: string | null;
  providerId: string | null;
  model: string | null;
  errorCategory: string | null;
  errorMessageSafe: string | null;
}

export interface ContentStudioGenerationJob {
  id: string;
  workspaceId: string;
  projectId: string;
  requestedByUserId: string;
  jobKind: string;
  taskTypes: ContentStudioTaskType[];
  status: ContentStudioJobStatus;
  progressPct: number;
  currentTask: ContentStudioTaskType | null;
  steps: ContentStudioJobStep[];
  queueJobId: string | null;
  errorCategory: string | null;
  errorMessageSafe: string | null;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContentStudioProject {
  id: string;
  workspaceId: string;
  title: string;
  status: ContentStudioStatus;
  version: number;
  language: Locale;
  contentFormat: string;
  contentDigest: string;
  brief: ContentStudioBrief;
  outline: ContentStudioOutlineItem[] | null;
  linkedChannelId: string | null;
  linkedVideoId: string | null;
  linkedDraftId: string | null;
  linkedDraftVersion: number | null;
  linkedPublishingPackageId: string | null;
  linkedChapterDraftId: string | null;
  linkedShortsCandidateId: string | null;
  linkedMediaAssetId: string | null;
  createdByUserId: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  sectionCount?: number;
  sourceCount?: number;
}

export interface ContentStudioAssembly {
  projectId: string;
  projectVersion: number;
  title: string;
  language: Locale;
  contentFormat: string;
  status: ContentStudioStatus;
  selectedTitle: string | null;
  selectedHook: string | null;
  script: Record<string, unknown> | null;
  description: string | null;
  tags: string[];
  hashtags: string[];
  thumbnailConcept: ContentStudioThumbnailConcept | null;
  outline: ContentStudioOutlineItem[] | null;
  chapterDraftId: string | null;
  shortsCandidateId: string | null;
  mediaAssetId: string | null;
  linkedChannelId: string | null;
  linkedDraftId: string | null;
  linkedDraftVersion: number | null;
  linkedPublishingPackageId: string | null;
  sources: ContentStudioSourceRef[];
  sectionStatuses: Array<{
    sectionType: ContentStudioSectionType;
    present: boolean;
    origin: ContentStudioOrigin | null;
    version: number | null;
  }>;
  externalPublishingState: 'EXTERNAL_PUBLISHING_DISABLED';
}

export interface ContentStudioUsageSummary {
  projectId: string;
  totalRuns: number;
  runsWithTokenData: number;
  totalInputTokens: number | null;
  totalOutputTokens: number | null;
  totalTokens: number | null;
  estimatedCostUsd: number | null;
  byTask: Array<{
    sectionType: ContentStudioSectionType;
    variantCount: number;
    totalTokens: number | null;
    estimatedCostUsd: number | null;
    providers: string[];
    models: string[];
  }>;
  costNotice: string;
}

