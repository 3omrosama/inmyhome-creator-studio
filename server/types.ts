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
  estimatedCostUsd: number | null;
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
  previousHash: string;
  entryHash: string;
  createdAt: string;
}

// ============================================================================
// Phase 3: AI Content Engine & Content Draft Library Types
// ============================================================================

export type ContentDraftTypeDto =
  | 'SCRIPT'
  | 'HOOK'
  | 'TITLE_ANALYSIS'
  | 'THUMBNAIL_ANALYSIS'
  | 'SEO_PACKAGE';

export type ContentDraftStatusDto = 'DRAFT' | 'IN_REVIEW' | 'APPROVED' | 'ARCHIVED';

export type AiGenerationRunStatusDto = 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export type AiGenerationTypeDto =
  | 'script_generate'
  | 'script_regenerate'
  | 'hook_evaluate'
  | 'hook_improve'
  | 'title_analyze'
  | 'thumbnail_analyze'
  | 'seo_generate';

export interface ScriptSectionDto {
  id: string;
  heading: string;
  body: string;
  talkingPoints: string[];
  transition: string;
}

export interface GeneratedScriptDto {
  suggestedTitle: string;
  mainHook: string;
  introduction: string;
  mainSections: ScriptSectionDto[];
  supportingTalkingPoints: string[];
  transitions: string[];
  callToAction: string;
  closing: string;
  format: string;
  tone: string;
  language: Locale;
  expectedDuration: string;
}

export interface HookCriterionScoreDto {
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

export interface HookToolkitScoreDto {
  hook: string;
  score: number;
  rank: number;
  formula: string | null;
  isTopPick: boolean;
}

export interface HookToolkitScoringDto {
  scored: boolean;
  reason?: string;
  scores: HookToolkitScoreDto[];
  ranking: number[];
  topPickHook: string | null;
  exitCode: number | null;
}

export interface HookEvaluationDto {
  hookText: string;
  overallScore: number;
  criteria: HookCriterionScoreDto[];
  strengths: string[];
  weaknesses: string[];
  explanation: string;
  improvementSuggestions: string[];
  alternativeHooks: string[];
  disclaimer: string;
  toolkitScoring?: HookToolkitScoringDto;
}

export interface HookImprovementDto {
  originalHook: string;
  improvedHook: string;
  rationale: string;
  alternativeHooks: string[];
  disclaimer: string;
  toolkitScoring?: HookToolkitScoringDto;
}

export interface TitleCriterionScoreDto {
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

export interface TitleLintIssueDto {
  key: string;
  message: string;
}

export interface TitleCandidateLintDto {
  score: number;
  chars: number;
  issues: TitleLintIssueDto[];
  good: string[];
}

export interface TitleLintResultDto extends TitleCandidateLintDto {
  title: string;
}

export interface TitleToolkitLintMetaDto {
  available: boolean;
  reason?: string;
  ranked: TitleLintResultDto[];
}

export interface TitleCandidateAnalysisDto {
  title: string;
  overallScore: number;
  criteria: TitleCriterionScoreDto[];
  explanation: string;
  strengths: string[];
  weaknesses: string[];
  suggestedImprovements: string[];
  lint?: TitleCandidateLintDto;
}

export interface TitleAnalysisResultDto {
  candidates: TitleCandidateAnalysisDto[];
  recommendedTitle: string;
  alternativeTitles: string[];
  disclaimer: string;
  toolkitLint?: TitleToolkitLintMetaDto;
}

export interface ThumbnailCriterionDto {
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

export interface ThumbnailAnalysisResultDto {
  overallScore: number;
  criteria: ThumbnailCriterionDto[];
  explanation: string;
  strengths: string[];
  weaknesses: string[];
  actionableSuggestions: string[];
  titleThumbnailAlignment?: string;
  disclaimer: string;
}

export interface SeoPackageDto {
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

export interface ContentDraftDto {
  id: string;
  workspaceId: string;
  createdByUserId: string;
  type: ContentDraftTypeDto;
  title: string;
  language: Locale;
  status: ContentDraftStatusDto;
  content: Record<string, unknown>;
  channelId: string | null;
  videoId: string | null;
  currentVersionNumber: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContentDraftVersionDto {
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

export interface AiGenerationRunDto {
  id: string;
  workspaceId: string;
  createdByUserId: string | null;
  draftId: string | null;
  draftTitle: string | null;
  usageLogId: string | null;
  taskType: AiTaskType;
  generationType: AiGenerationTypeDto | string;
  providerId: AiProviderId;
  model: string;
  language: Locale;
  status: AiGenerationRunStatusDto;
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

export interface AiUsageSummaryDto {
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

// ============================================================================
// Phase 4: Advanced Analytics & Intelligence Engine DTOs
// ============================================================================

export type Phase4AvailabilityStatusDto =
  | 'AVAILABLE'
  | 'NO_DATA'
  | 'NOT_CONNECTED'
  | 'NOT_AUTHORIZED'
  | 'NOT_SUPPORTED'
  | 'PENDING'
  | 'FAILED';

export type DataFreshnessDto = 'fresh' | 'stale' | 'never_synced';

export type AnalyticsDatePresetDto = '7d' | '28d' | '90d' | '365d' | 'custom';

export interface AnalyticsMetricCardDto {
  key: string;
  value: number | null;
  unit: 'count' | 'minutes' | 'seconds' | 'percent' | 'usd';
  aggregation: 'sum' | 'average' | 'net';
  availability: Phase4AvailabilityStatusDto;
  previousValue: number | null;
  previousAvailability: Phase4AvailabilityStatusDto;
  deltaAbsolute: number | null;
  deltaPct: number | null;
  comparisonNote?: string;
}

export interface ChannelAnalyticsOverviewDto {
  channel: {
    id: string;
    youtubeChannelId: string;
    title: string;
    handle: string | null;
    thumbnailUrl: string | null;
    connectionStatus: string;
    analyticsSyncedAt: string | null;
  } | null;
  availability: Phase4AvailabilityStatusDto;
  freshness: DataFreshnessDto;
  lastSyncedAt: string | null;
  range: {
    preset: AnalyticsDatePresetDto;
    startDate: string;
    endDate: string;
    daysInRange: number;
    previousStartDate: string;
    previousEndDate: string;
  };
  daysWithData: number;
  previousDaysWithData: number;
  metrics: {
    views: AnalyticsMetricCardDto;
    estimatedMinutesWatched: AnalyticsMetricCardDto;
    averageViewDurationSec: AnalyticsMetricCardDto;
    averageViewPercentage: AnalyticsMetricCardDto;
    subscribersGained: AnalyticsMetricCardDto;
    subscribersLost: AnalyticsMetricCardDto;
    netSubscribers: AnalyticsMetricCardDto;
    estimatedRevenueUsd: AnalyticsMetricCardDto;
  };
  topVideos: VideoAnalyticsListItemDto[];
  honestyNote: string;
}

export interface AnalyticsTimeseriesPointDto {
  metricDate: string;
  views: number | null;
  estimatedMinutesWatched: number | null;
  averageViewDurationSec: number | null;
  averageViewPercentage: number | null;
  subscribersGained: number | null;
  subscribersLost: number | null;
  netSubscribers: number | null;
  estimatedRevenueUsd: number | null;
  revenueAvailability: Phase4AvailabilityStatusDto;
}

export interface AnalyticsTimeseriesDto {
  channelId: string | null;
  availability: Phase4AvailabilityStatusDto;
  freshness: DataFreshnessDto;
  lastSyncedAt: string | null;
  startDate: string;
  endDate: string;
  points: AnalyticsTimeseriesPointDto[];
}

export interface VideoAnalyticsListItemDto {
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
  revenueAvailability: Phase4AvailabilityStatusDto;
  hasRetentionReport: boolean;
}

export interface VideoAnalyticsDetailDto {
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
  availability: Phase4AvailabilityStatusDto;
  freshness: DataFreshnessDto;
  lastSyncedAt: string | null;
  range: {
    startDate: string;
    endDate: string;
  };
  summary: {
    daysWithData: number;
    views: AnalyticsMetricCardDto;
    estimatedMinutesWatched: AnalyticsMetricCardDto;
    averageViewDurationSec: AnalyticsMetricCardDto;
    averageViewPercentage: AnalyticsMetricCardDto;
    subscribersGained: AnalyticsMetricCardDto;
    subscribersLost: AnalyticsMetricCardDto;
    netSubscribers: AnalyticsMetricCardDto;
    estimatedRevenueUsd: AnalyticsMetricCardDto;
  };
  daily: AnalyticsTimeseriesPointDto[];
  retentionAvailability: Phase4AvailabilityStatusDto;
}

export interface VideoRetentionPointDto {
  elapsedVideoTimeRatio: number;
  elapsedPercent: number;
  estimatedElapsedSec: number | null;
  audienceWatchRatio: number | null;
  audienceWatchPct: number | null;
  relativeRetentionPerformance: number | null;
}

export interface RetentionCliffDto {
  from: number;
  to: number;
  lost: number;
  atSeconds: number | null;
}

export interface RetentionToolkitPointDto {
  position: number;
  watchPct: number;
}

export interface RetentionToolkitAnalysisDto {
  hookLeak: number | null;
  cliffs: RetentionCliffDto[];
  slide: number | null;
  points: RetentionToolkitPointDto[];
  durationSec?: number | null;
  analyzedAt?: string;
}

export interface VideoRetentionReportDto {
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
  availabilityStatus: Phase4AvailabilityStatusDto;
  availabilityReason: string;
  startDate: string | null;
  endDate: string | null;
  syncedAt: string | null;
  freshness: DataFreshnessDto;
  summary: {
    pointCount: number;
    introRetentionPct: number | null;
    medianWatchPct: number | null;
    endRetentionPct: number | null;
    steepestDropElapsedPct: number | null;
    steepestDropEstimatedSec: number | null;
    steepestDropDeltaPct: number | null;
  };
  points: VideoRetentionPointDto[];
  toolkitAnalysis?: RetentionToolkitAnalysisDto | null;
  lastErrorCode: string | null;
  lastErrorMessageSafe: string | null;
}

export interface VideoRetentionInsightsDto {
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

export type CommentSentimentDto = 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE' | 'MIXED' | 'UNKNOWN';
export type SpamRiskLevelDto = 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN';
export type CommentAnalysisJobStatusDto =
  | 'QUEUED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'FAILED'
  | 'PARTIAL';

export interface CommentAnalysisRecordDto {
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
  sentiment: CommentSentimentDto;
  sentimentConfidence: number | null;
  detectedLanguage: string | null;
  isQuestion: boolean;
  questionText: string | null;
  contentOpportunity: string | null;
  spamRisk: SpamRiskLevelDto;
  spamReason: string | null;
  keyTopics: string[];
  summary: string | null;
  analyzedAt: string;
}

export interface CommentTopicClusterDto {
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
    sentiment: CommentSentimentDto;
    publishedAt: string | null;
  }>;
}

export interface CommentAnalysisJobDto {
  id: string;
  workspaceId: string;
  channelId: string;
  videoId: string | null;
  status: CommentAnalysisJobStatusDto;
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

export interface CommentsIntelligenceSummaryDto {
  channelId: string | null;
  videoId: string | null;
  availability: Phase4AvailabilityStatusDto;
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
  latestJob: CommentAnalysisJobDto | null;
  lastAnalyzedAt: string | null;
}

export type CompetitorTrackingStatusDto = 'ACTIVE' | 'PAUSED' | 'SYNC_ERROR' | 'NOT_FOUND';

export interface CompetitorChannelDto {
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
  status: CompetitorTrackingStatusDto;
  availabilityStatus: Phase4AvailabilityStatusDto;
  lastSyncedAt: string | null;
  lastSyncErrorCode: string | null;
  lastSyncErrorMessageSafe: string | null;
  trackedVideosCount: number;
  snapshotsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CompetitorSnapshotDto {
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

export interface CompetitorVideoDto {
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

export interface CompetitorSyncRunDto {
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

export interface CompetitorComparisonRowDto {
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

export interface CompetitorComparisonDto {
  publicMetricsOnlyNotice: string;
  ownChannel: CompetitorComparisonRowDto | null;
  competitors: CompetitorComparisonRowDto[];
}

export interface CompetitorAiInsightsDto {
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

export interface SwipeVideoInputDto {
  channel: string;
  title: string;
  views: number;
  url?: string;
  duration?: number;
}

export interface SwipeOutlierDto {
  channel: string;
  title: string;
  views: number;
  median: number;
  multiple: number;
  formula: string | null;
  url: string | null;
}

export interface SwipeSkippedChannelDto {
  channel: string;
  count: number;
}

export interface SwipeAnalysisResultDto {
  outliers: SwipeOutlierDto[];
  skippedThinChannels: SwipeSkippedChannelDto[];
  minMultiple: number;
  videoCount: number;
  analyzedAt: string;
}

// ==============================================================================
// Phase 5 — Video Processing, Chapters Generator & Shorts Discovery DTOs
// ==============================================================================

export type MediaAssetStatusDto =
  | 'UPLOADING'
  | 'UPLOADED'
  | 'QUEUED'
  | 'PROBING'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED';

export type MediaAssetKindDto = 'SOURCE' | 'DERIVATIVE' | 'THUMBNAIL' | 'AUDIO' | 'SUBTITLE';

export type MediaProcessingProfileCodeDto =
  | 'ORIGINAL'
  | 'WEB_1080P'
  | 'WEB_720P'
  | 'SHORTS_VERTICAL'
  | 'AUDIO_ONLY'
  | 'THUMBNAIL_FRAME';

export type ProcessingJobStatusDto = 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';

export interface MediaAssetMetadataDto {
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

export interface MediaAssetDto {
  id: string;
  workspaceId: string;
  youtubeVideoId: string | null;
  parentAssetId: string | null;
  title: string;
  originalFileName: string | null;
  assetKind: MediaAssetKindDto;
  profileCode: MediaProcessingProfileCodeDto | null;
  status: MediaAssetStatusDto;
  mimeType: string;
  sha256Checksum: string;
  sizeBytes: number;
  sizeBytesExact: string;
  metadata: MediaAssetMetadataDto;
  derivativesCount: number;
  jobsCount: number;
  streamUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface DeadAirCutDto {
  start: number;
  end: number;
  seconds: number;
}

export interface MediaDeadAirAnalysisDto {
  assetId: string;
  transcriptId: string;
  floor: number;
  cuts: DeadAirCutDto[];
  removedSeconds: number;
  percentShorter: number;
  totalSeconds: number;
  analyzedAt: string;
}

export interface MediaProcessingProfileDto {
  code: MediaProcessingProfileCodeDto;
  label: string;
  description: string;
  targetOutputKind: MediaAssetKindDto;
  outputExtension: string;
  outputMimeType: string;
  requiresVideoStream: boolean;
  requiresAudioStream: boolean;
  targetResolution: string | null;
  targetAspectRatio: string | null;
}

export interface MediaProcessingJobDto {
  id: string;
  workspaceId: string | null;
  mediaAssetId: string;
  outputAssetId: string | null;
  queueName: string;
  bullmqJobId: string | null;
  jobType: string;
  profileCode: MediaProcessingProfileCodeDto | null;
  status: ProcessingJobStatusDto;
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

export type TranscriptSourceTypeDto =
  | 'USER_UPLOADED'
  | 'LOCAL_MEDIA_GENERATED'
  | 'YOUTUBE_IMPORTED';

export interface TranscriptSegmentDto {
  id: string;
  position: number;
  startSec: number;
  endSec: number;
  text: string;
  speaker: string | null;
}

export interface VideoTranscriptDto {
  id: string;
  workspaceId: string;
  youtubeVideoId: string | null;
  mediaAssetId: string | null;
  sourceType: TranscriptSourceTypeDto;
  language: string;
  durationSec: number | null;
  segmentCount: number;
  fullText: string;
  segments: TranscriptSegmentDto[];
  createdAt: string;
  updatedAt: string;
}

export type ChapterDraftStatusDto = 'DRAFT' | 'APPROVED' | 'NEEDS_REAPPROVAL' | 'ARCHIVED';

export interface VideoChapterItemDto {
  id?: string;
  position: number;
  startSec: number;
  timestampFormatted: string;
  title: string;
  description: string | null;
  confidence: number | null;
  sourceRef: string | null;
}

export interface ChapterValidationIssueDto {
  code: string;
  severity: 'error' | 'warning';
  message: string;
  chapterIndex?: number;
}

export interface ChapterValidationResultDto {
  valid: boolean;
  issues: ChapterValidationIssueDto[];
  rulesChecked: {
    startsAtZero: boolean;
    minimumCountMet: boolean;
    strictlyIncreasing: boolean;
    minimumDurationMet: boolean;
    withinVideoDuration: boolean;
  };
}

export interface VideoChapterDraftDto {
  id: string;
  workspaceId: string;
  youtubeVideoId: string | null;
  mediaAssetId: string | null;
  transcriptId: string | null;
  title: string;
  language: string;
  version: number;
  status: ChapterDraftStatusDto;
  videoDurationSec: number | null;
  contentDigest: string;
  approvedAt: string | null;
  approvedByUserId: string | null;
  approvedDigest: string | null;
  invalidationReason: string | null;
  validation: ChapterValidationResultDto;
  aiGenerationRunId: string | null;
  items: VideoChapterItemDto[];
  formattedText: string;
  createdAt: string;
  updatedAt: string;
}

export type ShortsCandidateStatusDto =
  | 'DISCOVERED'
  | 'APPROVED'
  | 'REJECTED'
  | 'RENDERING'
  | 'RENDERED'
  | 'FAILED';

export type ShortsCropModeDto = 'CENTER' | 'CUSTOM_OFFSET' | 'BLUR_BACKGROUND';

export interface ShortsMeasuredSignalsDto {
  durationSec: number;
  transcriptWordCount: number;
  wordsPerMinute: number | null;
  hasLocalSourceMedia: boolean;
  retentionDataAvailable: boolean;
  retentionAvgWatchPct: number | null;
  retentionPeakWatchPct: number | null;
  overlapsChapterBoundary: boolean;
}

export interface ShortsScoreBreakdownDto {
  methodology: string;
  measuredWeightNote: string;
  aiAssessmentScore: number | null;
  hookStrength: number | null;
  standaloneClarity: number | null;
  pacingFit: number | null;
  insufficientDataReason: string | null;
}

export interface ShortsDiscoveryJobDto {
  id: string;
  workspaceId: string;
  youtubeVideoId: string | null;
  mediaAssetId: string | null;
  transcriptId: string | null;
  status: ProcessingJobStatusDto;
  candidateCount: number;
  signalsUsed: {
    hasTranscript: boolean;
    hasLocalMedia: boolean;
    hasChapters: boolean;
    hasRetentionData: boolean;
    hasVideoAnalytics: boolean;
  };
  aiGenerationRunId: string | null;
  errorCode: string | null;
  errorMessageSafe: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ShortsRenderJobDto {
  id: string;
  workspaceId: string;
  candidateId: string;
  processingJobId: string | null;
  outputAssetId: string | null;
  profileCode: MediaProcessingProfileCodeDto;
  cropMode: ShortsCropModeDto;
  cropOffsetX: number;
  burnSubtitles: boolean;
  status: ProcessingJobStatusDto;
  progressPct: number;
  errorCode: string | null;
  errorMessageSafe: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ShortsCandidateDto {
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
  measuredSignals: ShortsMeasuredSignalsDto;
  aiScore: number | null;
  scoreBreakdown: ShortsScoreBreakdownDto;
  aspectRatio: string;
  cropMode: ShortsCropModeDto;
  cropOffsetX: number;
  burnSubtitles: boolean;
  status: ShortsCandidateStatusDto;
  version: number;
  approvedAt: string | null;
  approvedByUserId: string | null;
  outputStreamUrl: string | null;
  latestRenderJob: ShortsRenderJobDto | null;
  createdAt: string;
  updatedAt: string;
}

// ==============================================================================
// Phase 6 — Publishing Workflow & Approval Management DTOs
// ==============================================================================

export type PublishingContentTypeDto = 'VIDEO' | 'SHORT';

export type PublishingPackageStatusDto =
  | 'DRAFT'
  | 'IN_REVIEW'
  | 'CHANGES_REQUESTED'
  | 'APPROVED'
  | 'SCHEDULED'
  | 'READY_TO_PUBLISH'
  | 'EXTERNAL_PUBLISHING_DISABLED'
  | 'CANCELLED'
  | 'ARCHIVED';

export type PublishingVisibilityDto = 'PUBLIC' | 'UNLISTED' | 'PRIVATE';

export type PublishingApprovalDecisionTypeDto =
  | 'SUBMITTED'
  | 'APPROVED'
  | 'CHANGES_REQUESTED'
  | 'WITHDRAWN'
  | 'CANCELLED'
  | 'INVALIDATED';

export type PublishingScheduleStatusDto =
  | 'SCHEDULED'
  | 'CANCELLED'
  | 'INVALIDATED'
  | 'RESCHEDULED';

export type PublishingReadinessStatusDto =
  | 'READY'
  | 'BLOCKED'
  | 'NEEDS_REVIEW'
  | 'WARNING'
  | 'UNAVAILABLE';

export type PublishingCheckStatusDto =
  | 'VALID'
  | 'INVALID'
  | 'WARNING'
  | 'UNAVAILABLE'
  | 'NOT_APPLICABLE';

export interface PublishingPackageReferencesSummaryDto {
  targetChannel: { id: string; youtubeChannelId: string; title: string; connectionStatus: string } | null;
  sourceYouTubeVideo: { id: string; youtubeVideoId: string; title: string } | null;
  draft: { id: string; title: string; type: ContentDraftTypeDto; status: ContentDraftStatusDto; currentVersionNumber: number } | null;
  scriptDraft: { id: string; title: string; status: ContentDraftStatusDto; currentVersionNumber: number } | null;
  videoAsset: { id: string; title: string; status: MediaAssetStatusDto; mimeType: string; durationSec: number | null; aspectRatio: string | null } | null;
  thumbnailAsset: { id: string; title: string; status: MediaAssetStatusDto; mimeType: string; width: number | null; height: number | null } | null;
  chapterDraft: { id: string; title: string; status: ChapterDraftStatusDto; version: number; itemCount: number } | null;
  shortsCandidate: { id: string; title: string; status: ShortsCandidateStatusDto; durationSec: number; aspectRatio: string; version: number } | null;
}

export interface PublishingPackageDto {
  id: string;
  workspaceId: string;
  contentType: PublishingContentTypeDto;
  status: PublishingPackageStatusDto;
  version: number;
  title: string;
  description: string;
  tags: string[];
  visibility: PublishingVisibilityDto;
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
  latestReadinessStatus: PublishingReadinessStatusDto | null;
  latestReadinessVersion: number | null;
  isReadinessStale: boolean;
  externalPublishingState: 'EXTERNAL_PUBLISHING_DISABLED';
  internalNotes: string | null;
  createdByUserId: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  references?: PublishingPackageReferencesSummaryDto;
  activeSchedule?: PublishingScheduleDto | null;
}

export interface PublishingPackageVersionDto {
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

export interface PublishingApprovalDecisionDto {
  id: string;
  packageId: string;
  packageTitle?: string;
  packageVersion: number;
  contentDigest: string;
  decision: PublishingApprovalDecisionTypeDto;
  actorUserId: string;
  actorEmail: string;
  actorRole: UserRole;
  comment: string | null;
  isCurrent: boolean;
  invalidatedAt: string | null;
  invalidationReason: string | null;
  decidedAt: string;
}

export interface PublishingScheduleDto {
  id: string;
  workspaceId: string;
  packageId: string;
  packageTitle?: string;
  packageStatus?: PublishingPackageStatusDto;
  packageContentType?: PublishingContentTypeDto;
  packageVersion: number;
  targetChannelId: string | null;
  targetChannelTitle?: string | null;
  scheduledAtUtc: string;
  scheduledAtLocal: string;
  timezone: string;
  durationMinutes: number;
  status: PublishingScheduleStatusDto;
  notes: string | null;
  invalidationReason: string | null;
  cancelledAt: string | null;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublishingScheduleHistoryDto {
  id: string;
  scheduleId: string;
  packageId: string;
  eventType: string;
  previousScheduledAtUtc: string | null;
  newScheduledAtUtc: string | null;
  previousTimezone: string | null;
  newTimezone: string | null;
  previousStatus: PublishingScheduleStatusDto | null;
  newStatus: PublishingScheduleStatusDto;
  reason: string | null;
  actorUserId: string;
  createdAt: string;
}

export interface PublishingPreflightCheckDto {
  id?: string;
  checkId: string;
  category: 'metadata' | 'media' | 'chapters' | 'shorts' | 'channel' | 'approval' | 'safety';
  status: PublishingCheckStatusDto;
  blocking: boolean;
  label: string;
  explanation: string;
  sourceRef: string | null;
  constraintSource: string | null;
  checkedAt: string;
}

export interface PublishingPreflightRunDto {
  id: string;
  workspaceId: string;
  packageId: string;
  packageVersion: number;
  contentDigest: string;
  overallStatus: PublishingReadinessStatusDto;
  isStale: boolean;
  blockingCount: number;
  warningCount: number;
  unavailableCount: number;
  validCount: number;
  summaryMessage: string;
  triggeredByUserId: string;
  checkedAt: string;
  checks: PublishingPreflightCheckDto[];
}

export interface PublishingCalendarResponseDto {
  view: 'month' | 'week' | 'agenda';
  timezone: string;
  rangeStartUtc: string;
  rangeEndUtc: string;
  externalPublishingNotice: string;
  externalPublishingState: 'EXTERNAL_PUBLISHING_DISABLED';
  schedules: PublishingScheduleDto[];
  unscheduledApprovedPackages: PublishingPackageDto[];
  draftPackages: PublishingPackageDto[];
  conflicts: Array<{
    scheduleIdA: string;
    scheduleIdB: string;
    reason: string;
    scheduledAtUtc: string;
  }>;
}

export type PublishingExportFormatDto = 'json' | 'markdown' | 'text';

export interface PublishingExportResultDto {
  packageId: string;
  packageVersion: number;
  format: PublishingExportFormatDto;
  filename: string;
  mimeType: string;
  exportedAt: string;
  content: string;
  externalPublishingState: 'EXTERNAL_PUBLISHING_DISABLED';
}

// ============================================================================
// Phase 7: AI Content Studio (Module 3) Types
// ============================================================================

export type ContentStudioStatusDto =
  | 'IDEA'
  | 'BRIEF_READY'
  | 'GENERATING'
  | 'DRAFT_READY'
  | 'REFINING'
  | 'CONTENT_REVIEW'
  | 'SAVED'
  | 'READY_FOR_PUBLISHING'
  | 'ARCHIVED';

export type ContentStudioSectionTypeDto =
  | 'BRIEF_ANALYSIS'
  | 'OUTLINE'
  | 'SCRIPT'
  | 'HOOKS'
  | 'TITLES'
  | 'THUMBNAIL_CONCEPTS'
  | 'SEO';

export type ContentStudioOriginDto =
  | 'AI_GENERATED'
  | 'USER_EDITED'
  | 'USER_SELECTED'
  | 'IMPORTED';

export type ContentStudioSourceTypeDto =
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

export type ContentStudioJobStatusDto =
  | 'QUEUED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'PARTIAL'
  | 'FAILED'
  | 'CANCELLED';

export type ContentStudioTaskTypeDto =
  | 'brief_analysis'
  | 'outline'
  | 'script'
  | 'hooks'
  | 'titles'
  | 'thumbnail_concepts'
  | 'seo';

export interface ContentStudioBriefDto {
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

export interface ContentStudioOutlineItemDto {
  id: string;
  kind: 'intro' | 'section' | 'transition' | 'conclusion' | 'cta';
  heading: string;
  summary: string;
  supportingPoints: string[];
  estimatedSeconds?: number | null;
}

export interface ContentStudioBriefAnalysisDto {
  mainAngle: string;
  audienceIntent: string;
  keyQuestions: string[];
  narrativeStructure: string;
  talkingPoints: string[];
  informationGaps: string[];
  recommendedFormat: string;
  sourceBackedInsights: string[];
  aiSuggestions: string[];
  disclaimer: string;
}

export interface ContentStudioThumbnailConceptDto {
  id: string;
  conceptTitle: string;
  overlayText: string;
  visualDirection: string;
  composition: string;
  contrastNote: string;
  alignmentNote: string;
}

export interface ContentStudioThumbnailConceptsDto {
  concepts: ContentStudioThumbnailConceptDto[];
  recommendedConceptId: string;
  disclaimer: string;
}

export interface ContentStudioSourceRefDto {
  id: string;
  workspaceId: string;
  projectId: string;
  sourceType: ContentStudioSourceTypeDto;
  refId: string | null;
  label: string;
  snapshotJson: Record<string, unknown> | null;
  createdAt: string;
}

export interface ContentStudioVariantDto {
  id: string;
  workspaceId: string;
  projectId: string;
  sectionId: string;
  sectionType: ContentStudioSectionTypeDto;
  variantNumber: number;
  origin: ContentStudioOriginDto;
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

export interface ContentStudioSectionDto {
  id: string;
  workspaceId: string;
  projectId: string;
  sectionType: ContentStudioSectionTypeDto;
  version: number;
  origin: ContentStudioOriginDto;
  contentJson: Record<string, unknown>;
  selectedVariantId: string | null;
  lastEditedByUserId: string | null;
  variantCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ContentStudioJobStepDto {
  taskType: ContentStudioTaskTypeDto;
  status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'SKIPPED' | 'CANCELLED';
  startedAt: string | null;
  completedAt: string | null;
  variantId: string | null;
  providerId: string | null;
  model: string | null;
  errorCategory: string | null;
  errorMessageSafe: string | null;
}

export interface ContentStudioGenerationJobDto {
  id: string;
  workspaceId: string;
  projectId: string;
  requestedByUserId: string;
  jobKind: string;
  taskTypes: ContentStudioTaskTypeDto[];
  status: ContentStudioJobStatusDto;
  progressPct: number;
  currentTask: ContentStudioTaskTypeDto | null;
  steps: ContentStudioJobStepDto[];
  queueJobId: string | null;
  errorCategory: string | null;
  errorMessageSafe: string | null;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContentStudioProjectDto {
  id: string;
  workspaceId: string;
  title: string;
  status: ContentStudioStatusDto;
  version: number;
  language: Locale;
  contentFormat: string;
  contentDigest: string;
  brief: ContentStudioBriefDto;
  outline: ContentStudioOutlineItemDto[] | null;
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

export interface ContentStudioAssemblyDto {
  projectId: string;
  projectVersion: number;
  title: string;
  language: Locale;
  contentFormat: string;
  status: ContentStudioStatusDto;
  selectedTitle: string | null;
  selectedHook: string | null;
  script: Record<string, unknown> | null;
  description: string | null;
  tags: string[];
  hashtags: string[];
  thumbnailConcept: ContentStudioThumbnailConceptDto | null;
  outline: ContentStudioOutlineItemDto[] | null;
  chapterDraftId: string | null;
  shortsCandidateId: string | null;
  mediaAssetId: string | null;
  linkedChannelId: string | null;
  linkedDraftId: string | null;
  linkedDraftVersion: number | null;
  linkedPublishingPackageId: string | null;
  sources: ContentStudioSourceRefDto[];
  sectionStatuses: Array<{
    sectionType: ContentStudioSectionTypeDto;
    present: boolean;
    origin: ContentStudioOriginDto | null;
    version: number | null;
  }>;
  externalPublishingState: 'EXTERNAL_PUBLISHING_DISABLED';
}

export interface ContentStudioUsageSummaryDto {
  projectId: string;
  totalRuns: number;
  runsWithTokenData: number;
  totalInputTokens: number | null;
  totalOutputTokens: number | null;
  totalTokens: number | null;
  estimatedCostUsd: number | null;
  byTask: Array<{
    sectionType: ContentStudioSectionTypeDto;
    variantCount: number;
    totalTokens: number | null;
    estimatedCostUsd: number | null;
    providers: string[];
    models: string[];
  }>;
  costNotice: string;
}

