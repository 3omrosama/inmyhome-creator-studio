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
}

export interface HookImprovementDto {
  originalHook: string;
  improvedHook: string;
  rationale: string;
  alternativeHooks: string[];
  disclaimer: string;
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

export interface TitleCandidateAnalysisDto {
  title: string;
  overallScore: number;
  criteria: TitleCriterionScoreDto[];
  explanation: string;
  strengths: string[];
  weaknesses: string[];
  suggestedImprovements: string[];
}

export interface TitleAnalysisResultDto {
  candidates: TitleCandidateAnalysisDto[];
  recommendedTitle: string;
  alternativeTitles: string[];
  disclaimer: string;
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

