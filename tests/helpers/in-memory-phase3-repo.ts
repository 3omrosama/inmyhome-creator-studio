import crypto from 'node:crypto';
import type {
  AiGenerationRequest,
  AiGenerationResponse,
  AiHealthResult,
  AiProviderAdapter,
} from '../../server/ai/interface.ts';
import type { AiRepository } from '../../server/repositories/ai.repository.ts';
import type { AppendAuditInput, AuditRepository } from '../../server/repositories/audit.repository.ts';
import type {
  AuthRepository,
  PersistedSession,
  PersistedUser,
} from '../../server/repositories/auth.repository.ts';
import type { ContentDraftRepository } from '../../server/repositories/content-draft.repository.ts';
import type { WorkspaceRepository } from '../../server/repositories/workspace.repository.ts';
import type {
  AiGenerationRunDto,
  AiGenerationRunStatusDto,
  AiProviderId,
  AiProviderState,
  AiTaskRoute,
  AiTaskType,
  AiUsageRecord,
  AiUsageSummaryDto,
  AuditLogRecord,
  ContentDraftDto,
  ContentDraftStatusDto,
  ContentDraftTypeDto,
  ContentDraftVersionDto,
  Locale,
  WorkspaceSettings,
} from '../../server/types.ts';

export const SAMPLE_SCRIPT_JSON = {
  suggestedTitle: 'How to Build Self-Hosted Creator Workflows in 2026',
  mainHook:
    'Most YouTube creators pay for five SaaS tools that still cannot talk to each other. In the next eight minutes, we will replace all five with one self-hosted stack.',
  introduction:
    'Today we will walk through the exact architecture, AI routing, and draft versioning system you can run on a single VPS.',
  mainSections: [
    {
      id: 'sec_1',
      heading: 'Why Creators Outgrow Disconnected Tools',
      body: 'When your scripts live in one app and your analytics live in another, every upload feels like starting from scratch.',
      talkingPoints: [
        'Context fragmentation slows down weekly publishing',
        'Local drafts keep version history safe',
      ],
      transition: 'Now let us see how structured prompts eliminate repetitive rewriting.',
    },
    {
      id: 'sec_2',
      heading: 'Structuring AI Prompts Around Channel Context',
      body: 'Instead of generic templates, feed your AI engine your actual topic, audience, and recent video titles.',
      talkingPoints: [
        'Separate system instructions from untrusted input',
        'Keep outputs structured for easy iteration',
      ],
      transition: 'With the structure locked in, here is how to close the episode.',
    },
  ],
  supportingTalkingPoints: [
    'Self-hosting keeps API keys server-side',
    'Version history prevents accidental overwrites',
  ],
  transitions: [
    'Now let us see how structured prompts eliminate repetitive rewriting.',
    'With the structure locked in, here is how to close the episode.',
  ],
  callToAction:
    'Download the checklist in the description and let me know which workflow step eats most of your week.',
  closing:
    'In the next episode, we will connect thumbnail analysis directly into your pre-publish review.',
};

export const SAMPLE_HOOK_EVAL_JSON = {
  overallScore: 84,
  explanation:
    'Strong problem framing with a clear time-bound promise, though the opening sentence can be tightened for immediate curiosity.',
  criteria: [
    { criterion: 'clarity', score: 88, note: 'The core promise is immediately understandable.' },
    { criterion: 'curiosity', score: 80, note: 'Mentions replacing five tools, creating moderate intrigue.' },
    { criterion: 'relevance', score: 90, note: 'Directly aligns with creator productivity pain points.' },
    { criterion: 'specificity', score: 82, note: 'Uses concrete numbers (five tools, eight minutes).' },
    { criterion: 'emotional_engagement', score: 78, note: 'Speaks to tool fatigue without sounding hyperbolic.' },
    { criterion: 'audience_alignment', score: 86, note: 'Matches solo YouTube creator vocabulary.' },
    { criterion: 'opening_strength', score: 82, note: 'Starts cleanly without throat-clearing.' },
    { criterion: 'promise_alignment', score: 86, note: 'Promise is realistic and verifiable in the video.' },
  ],
  strengths: ['Concrete numbers anchor credibility', 'Zero filler greeting at the start'],
  weaknesses: ['Second clause is slightly long to deliver in one breath'],
  improvementSuggestions: ['Lead with the monthly cost or time wasted before revealing the solution'],
  alternativeHooks: [
    'I deleted five paid creator subscriptions last week—and my upload workflow got twice as fast.',
    'You do not need five apps to script and optimize a YouTube video—just one self-hosted studio.',
  ],
  disclaimer: 'AI heuristic evaluation only — not a real YouTube retention or CTR measurement.',
};

export const SAMPLE_HOOK_IMPROVE_JSON = {
  improvedHook:
    'I deleted five paid creator subscriptions last week—and my upload workflow got twice as fast.',
  rationale: 'Opens with an immediate personal action and an unexpected outcome.',
  alternativeHooks: [
    'You do not need five subscriptions to script, optimize, and ship a YouTube video—just one self-hosted studio.',
    'Why are creators still copy-pasting scripts across five paid tabs in 2026?',
  ],
  disclaimer: 'AI-generated creative variations — not backed by live YouTube audience testing.',
};

export const SAMPLE_TITLE_ANALYSIS_JSON = {
  candidates: [
    {
      title: 'How I Replaced 5 Creator Subscriptions With One Self-Hosted Studio',
      overallScore: 87,
      explanation: 'Balances concrete specificity with low clickbait risk.',
      criteria: [
        { criterion: 'clarity', score: 90, note: 'Crystal clear value proposition.' },
        { criterion: 'relevance', score: 89, note: 'Matches core topic tightly.' },
        { criterion: 'curiosity', score: 85, note: 'Invites viewers to see what the single studio is.' },
        { criterion: 'specificity', score: 88, note: 'Concrete count of 5 subscriptions.' },
        { criterion: 'readability', score: 84, note: 'Slightly over 60 chars but still scannable.' },
        { criterion: 'audience_alignment', score: 88, note: 'Appeals directly to creators.' },
        { criterion: 'promise_accuracy', score: 86, note: 'Accurate to the tutorial.' },
        { criterion: 'clickbait_risk', score: 88, note: 'Low clickbait risk, grounded claim.' },
      ],
      strengths: ['Specific numbers', 'Clear contrast between 5 tools and 1 studio'],
      weaknesses: ['May truncate the final word on narrow mobile screens'],
      suggestedImprovements: ['Test a sub-58-character variant for mobile feeds'],
    },
  ],
  recommendedTitle: 'How I Replaced 5 Creator Subscriptions With One Self-Hosted Studio',
  alternativeTitles: [
    '1 Self-Hosted Studio That Replaced 5 YouTube Tools',
    'Stop Paying for 5 YouTube Apps: Build Your Own Studio',
  ],
  disclaimer: 'Heuristic editorial analysis — not a real YouTube CTR prediction or live A/B test.',
};

export const SAMPLE_THUMBNAIL_ANALYSIS_JSON = {
  overallScore: 81,
  explanation:
    'Clean subject framing with strong foreground contrast; reducing text density will boost mobile legibility.',
  criteria: [
    { criterion: 'visual_clarity', score: 84, observation: 'Main focal area is immediately discernible.' },
    { criterion: 'subject_visibility', score: 82, observation: 'Subject stands out clearly from background.' },
    { criterion: 'contrast', score: 85, observation: 'High tonal separation around key elements.' },
    { criterion: 'composition', score: 80, observation: 'Balanced rule-of-thirds placement.' },
    { criterion: 'text_readability', score: 74, observation: 'Keep overlay to 3 short words max for mobile.' },
    { criterion: 'visual_hierarchy', score: 82, observation: 'Eye moves cleanly from subject to headline.' },
    { criterion: 'title_relevance', score: 84, observation: 'Reinforces the video title without repeating it verbatim.' },
    { criterion: 'topic_consistency', score: 80, observation: 'Matches technical creator studio niche.' },
  ],
  strengths: ['Strong contrast between foreground and dark backdrop'],
  weaknesses: ['Bottom-right corner may sit behind YouTube duration badge'],
  actionableSuggestions: [
    'Shift secondary badge to top-left corner',
    'Increase headline font weight by 15%',
  ],
  titleThumbnailAlignment:
    'Visual contrast complements the 5-to-1 simplification angle in the title.',
  disclaimer: 'Vision-assisted editorial critique — not a real YouTube CTR prediction or impression test.',
};

export const SAMPLE_SEO_JSON = {
  recommendedTitle: 'Self-Hosted YouTube Creator Studio: Full Architecture & AI Workflow',
  alternativeTitles: [
    'Build Your Own YouTube Creator Studio With PostgreSQL & AI',
    'How to Self-Host Your YouTube Script & SEO Workflow',
  ],
  description:
    'Learn how to design and run a self-hosted YouTube Creator Studio for scripting, hook testing, title critique, and SEO preparation.\n\nIn this guide we cover multi-provider AI routing, immutable draft versioning, and channel-aware content workflows without leaking API keys.',
  primaryKeywords: ['self-hosted youtube studio', 'youtube ai workflow', 'creator content engine'],
  secondaryKeywords: ['youtube script writer ai', 'youtube seo package', 'draft versioning'],
  suggestedTags: [
    'youtube creator studio',
    'self hosted ai',
    'youtube script writer',
    'youtube seo',
    'creator workflow',
  ],
  hashtags: ['#YouTubeCreator', '#SelfHosted', '#ContentWorkflow'],
  descriptionStructure: ['Opening value hook', 'Key workflow milestones', 'Creator community CTA'],
  audienceSearchIntents: ['How to self-host YouTube creator tools', 'AI script writing workflow'],
  disclaimer:
    'AI editorial SEO suggestions only — not backed by live YouTube search volume, keyword difficulty, or Google Trends data.',
};

export interface MockAdapterOptions {
  providerId: AiProviderId;
  configured?: boolean;
  supportsVision?: boolean;
  defaultModel?: string;
  onGenerate?: (
    req: AiGenerationRequest,
    model: string,
  ) => Promise<AiGenerationResponse> | AiGenerationResponse;
}

export function createMockAiAdapter(opts: MockAdapterOptions): AiProviderAdapter {
  const defaultModel =
    opts.defaultModel ?? (opts.providerId === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini');
  const supportsVision = opts.supportsVision ?? true;
  const configured = opts.configured ?? true;

  return {
    providerId: opts.providerId,
    displayName: opts.providerId === 'gemini' ? 'Google Gemini' : 'OpenAI',
    envVarName: opts.providerId === 'gemini' ? 'GEMINI_API_KEY' : 'OPENAI_API_KEY',
    implementationStatus: 'implemented',
    supportedModels: [
      {
        id: defaultModel,
        label: defaultModel,
        tier: 'balanced',
        supportsVision,
      },
      {
        id: `${opts.providerId}-text-only`,
        label: `${opts.providerId}-text-only`,
        tier: 'fast',
        supportsVision: false,
      },
    ],
    capabilities: {
      streaming: true,
      structuredJson: true,
      visionMultimodal: supportsVision,
      audioInput: false,
    },
    isConfigured: () => configured,
    supportsVisionForModel: (model: string) => {
      if (!supportsVision) return false;
      return !model.includes('text-only');
    },
    healthCheck: async (model: string): Promise<AiHealthResult> => ({
      ok: configured,
      providerId: opts.providerId,
      model,
      latencyMs: 12,
      message: configured ? 'Healthy mock provider' : 'API key missing',
    }),
    generate: async (req: AiGenerationRequest, model: string): Promise<AiGenerationResponse> => {
      if (opts.onGenerate) {
        return opts.onGenerate(req, model);
      }
      return {
        providerId: opts.providerId,
        model,
        text: JSON.stringify(SAMPLE_SCRIPT_JSON),
        usage: {
          inputTokens: 120,
          outputTokens: 280,
          totalTokens: 400,
        },
        latencyMs: 25,
        finishReason: 'stop',
      };
    },
  };
}

export function createInMemoryAiRepository(workspaceId = 'ws_test_primary') {
  const providerStates = new Map<string, Record<AiProviderId, AiProviderState>>();
  const taskRoutes = new Map<string, AiTaskRoute[]>();
  const usageLogs: Array<AiUsageRecord & { workspaceId: string }> = [];

  const ensureWs = (wsId: string) => {
    if (!providerStates.has(wsId)) {
      providerStates.set(wsId, {
        gemini: {
          providerId: 'gemini',
          enabled: true,
          defaultModel: 'gemini-2.5-flash',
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
          defaultModel: 'claude-3-7-sonnet',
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
      });
    }
    if (!taskRoutes.has(wsId)) {
      const defaults: AiTaskType[] = [
        'content_ideation',
        'script_writing',
        'hook_generation_scoring',
        'title_thumbnail_analysis',
        'seo_optimization',
        'comment_intelligence',
        'chapters_generation',
        'shorts_discovery',
      ];
      taskRoutes.set(
        wsId,
        defaults.map((taskType) => ({
          taskType,
          providerId: 'gemini',
          model: 'gemini-2.5-flash',
          updatedAt: new Date().toISOString(),
        })),
      );
    }
  };
  ensureWs(workspaceId);

  const repo = {
    listProviderStates: async (wsId: string) => {
      ensureWs(wsId);
      return { ...providerStates.get(wsId)! };
    },
    getProviderState: async (wsId: string, providerId: AiProviderId) => {
      ensureWs(wsId);
      return providerStates.get(wsId)![providerId] ?? null;
    },
    updateProviderConfig: async (
      wsId: string,
      providerId: AiProviderId,
      updates: { enabled?: boolean; defaultModel?: string },
    ) => {
      ensureWs(wsId);
      const state = providerStates.get(wsId)![providerId];
      if (state) {
        if (updates.enabled !== undefined) state.enabled = updates.enabled;
        if (updates.defaultModel !== undefined) state.defaultModel = updates.defaultModel;
      }
    },
    recordProviderHealth: async (
      wsId: string,
      providerId: AiProviderId,
      health: { ok: boolean; latencyMs: number; message: string },
    ) => {
      ensureWs(wsId);
      const state = providerStates.get(wsId)![providerId];
      if (state) {
        state.lastHealthCheckAt = new Date().toISOString();
        state.lastHealthStatus = health.ok ? 'healthy' : 'error';
        state.lastHealthLatencyMs = health.latencyMs;
        state.lastHealthMessage = health.message;
      }
    },
    listTaskRoutes: async (wsId: string) => {
      ensureWs(wsId);
      return [...taskRoutes.get(wsId)!];
    },
    getTaskRoute: async (wsId: string, taskType: AiTaskType) => {
      ensureWs(wsId);
      return taskRoutes.get(wsId)!.find((r) => r.taskType === taskType) ?? null;
    },
    upsertTaskRoute: async (wsId: string, route: Omit<AiTaskRoute, 'updatedAt'>) => {
      ensureWs(wsId);
      const list = taskRoutes.get(wsId)!;
      const updated: AiTaskRoute = { ...route, updatedAt: new Date().toISOString() };
      const idx = list.findIndex((r) => r.taskType === route.taskType);
      if (idx >= 0) list[idx] = updated;
      else list.push(updated);
      return updated;
    },
    appendUsageLog: async (
      wsId: string,
      entry: Omit<AiUsageRecord, 'id' | 'createdAt'>,
    ): Promise<AiUsageRecord> => {
      const rec: AiUsageRecord & { workspaceId: string } = {
        id: `usage_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId: wsId,
        providerId: entry.providerId,
        model: entry.model,
        taskType: entry.taskType,
        inputTokens: entry.inputTokens,
        outputTokens: entry.outputTokens,
        totalTokens: entry.totalTokens,
        estimatedCostUsd: entry.estimatedCostUsd ?? null,
        latencyMs: entry.latencyMs,
        status: entry.status,
        errorMessage: entry.errorMessage,
        createdAt: new Date().toISOString(),
      };
      usageLogs.unshift(rec);
      return { ...rec };
    },
    listUsageLogs: async (
      wsId: string,
      limit = 50,
      filters?: { providerId?: AiProviderId; taskType?: string; startDate?: Date; endDate?: Date },
    ): Promise<AiUsageRecord[]> => {
      return usageLogs
        .filter((l) => {
          if (l.workspaceId !== wsId) return false;
          if (filters?.providerId && l.providerId !== filters.providerId) return false;
          if (filters?.taskType && l.taskType !== filters.taskType) return false;
          if (filters?.startDate && new Date(l.createdAt) < filters.startDate) return false;
          if (filters?.endDate && new Date(l.createdAt) > filters.endDate) return false;
          return true;
        })
        .slice(0, limit);
    },
    getUsageSummary: async (
      wsId: string,
      filters?: { providerId?: AiProviderId; startDate?: Date; endDate?: Date },
    ): Promise<AiUsageSummaryDto> => {
      const rows = await repo.listUsageLogs(wsId, 200, filters);
      let successCalls = 0;
      let failedCalls = 0;
      let totalInputTokens = 0;
      let totalOutputTokens = 0;
      let totalTokens = 0;
      let totalCost = 0;
      let hasCost = false;
      const byProviderMap = new Map<
        AiProviderId,
        { calls: number; totalTokens: number; cost: number; hasCost: boolean }
      >();
      const byTaskMap = new Map<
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
        const pe = byProviderMap.get(r.providerId) ?? {
          calls: 0,
          totalTokens: 0,
          cost: 0,
          hasCost: false,
        };
        pe.calls += 1;
        pe.totalTokens += r.totalTokens;
        if (typeof r.estimatedCostUsd === 'number') {
          pe.cost += r.estimatedCostUsd;
          pe.hasCost = true;
        }
        byProviderMap.set(r.providerId, pe);

        const te = byTaskMap.get(r.taskType) ?? {
          calls: 0,
          totalTokens: 0,
          cost: 0,
          hasCost: false,
        };
        te.calls += 1;
        te.totalTokens += r.totalTokens;
        if (typeof r.estimatedCostUsd === 'number') {
          te.cost += r.estimatedCostUsd;
          te.hasCost = true;
        }
        byTaskMap.set(r.taskType, te);
      }

      return {
        totalCalls: rows.length,
        successCalls,
        failedCalls,
        totalInputTokens,
        totalOutputTokens,
        totalTokens,
        totalEstimatedCostUsd: hasCost ? Number(totalCost.toFixed(6)) : null,
        byProvider: Array.from(byProviderMap.entries()).map(([providerId, v]) => ({
          providerId,
          calls: v.calls,
          totalTokens: v.totalTokens,
          estimatedCostUsd: v.hasCost ? Number(v.cost.toFixed(6)) : null,
        })),
        byTask: Array.from(byTaskMap.entries()).map(([taskType, v]) => ({
          taskType,
          calls: v.calls,
          totalTokens: v.totalTokens,
          estimatedCostUsd: v.hasCost ? Number(v.cost.toFixed(6)) : null,
        })),
        recentLogs: rows.slice(0, 50),
      };
    },
    countUsageLogs: async (wsId: string) =>
      usageLogs.filter((l) => l.workspaceId === wsId).length,
  };

  return {
    repo: repo as unknown as AiRepository,
    usageLogs,
    providerStates,
    taskRoutes,
  };
}

export function createInMemoryContentDraftRepository() {
  const drafts = new Map<string, ContentDraftDto>();
  const versions = new Map<string, ContentDraftVersionDto[]>();
  const runs = new Map<string, AiGenerationRunDto>();

  const repo = {
    createDraft: async (input: {
      workspaceId: string;
      createdByUserId: string;
      type: ContentDraftTypeDto;
      title: string;
      language: Locale;
      status?: ContentDraftStatusDto;
      content: Record<string, unknown>;
      channelId?: string | null;
      videoId?: string | null;
      changeSummary?: string | null;
      generationRunId?: string | null;
    }) => {
      const now = new Date().toISOString();
      const draft: ContentDraftDto = {
        id: `draft_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId: input.workspaceId,
        createdByUserId: input.createdByUserId,
        channelId: input.channelId ?? null,
        videoId: input.videoId ?? null,
        type: input.type,
        title: input.title.trim().slice(0, 240),
        language: input.language,
        status: input.status ?? 'DRAFT',
        content: structuredClone(input.content),
        currentVersionNumber: 1,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      drafts.set(draft.id, draft);

      const initialVersion: ContentDraftVersionDto = {
        id: `ver_${crypto.randomUUID().slice(0, 8)}`,
        draftId: draft.id,
        versionNumber: 1,
        title: draft.title,
        content: structuredClone(input.content),
        changeSummary: input.changeSummary?.slice(0, 240) ?? 'Initial version',
        createdByUserId: input.createdByUserId,
        generationRunId: input.generationRunId ?? null,
        createdAt: now,
      };
      versions.set(draft.id, [initialVersion]);

      if (input.generationRunId) {
        const r = runs.get(input.generationRunId);
        if (r && r.workspaceId === input.workspaceId) {
          r.draftId = draft.id;
          r.draftTitle = draft.title;
        }
      }

      return { draft: structuredClone(draft), initialVersion: structuredClone(initialVersion) };
    },

    listDrafts: async (params: {
      workspaceId: string;
      type?: ContentDraftTypeDto;
      status?: ContentDraftStatusDto;
      language?: Locale;
      search?: string;
      includeArchived?: boolean;
      limit?: number;
      offset?: number;
    }) => {
      const limit = Math.min(Math.max(params.limit ?? 30, 1), 100);
      const offset = Math.max(params.offset ?? 0, 0);
      const filtered = Array.from(drafts.values())
        .filter((d) => {
          if (d.workspaceId !== params.workspaceId) return false;
          if (params.type && d.type !== params.type) return false;
          if (params.status) {
            if (d.status !== params.status) return false;
          } else if (!params.includeArchived && d.status === 'ARCHIVED') {
            return false;
          }
          if (params.language && d.language !== params.language) return false;
          if (params.search && !d.title.toLowerCase().includes(params.search.toLowerCase())) {
            return false;
          }
          return true;
        })
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

      return {
        drafts: filtered.slice(offset, offset + limit).map((d) => structuredClone(d)),
        total: filtered.length,
      };
    },

    getDraftById: async (workspaceId: string, draftId: string) => {
      const d = drafts.get(draftId);
      if (!d || d.workspaceId !== workspaceId) return null;
      return structuredClone(d);
    },

    updateDraft: async (input: {
      workspaceId: string;
      draftId: string;
      title?: string;
      language?: Locale;
      status?: ContentDraftStatusDto;
      content?: Record<string, unknown>;
      channelId?: string | null;
      videoId?: string | null;
      expectedVersion?: number;
    }) => {
      const d = drafts.get(input.draftId);
      if (!d || d.workspaceId !== input.workspaceId) {
        return { status: 'not_found' as const };
      }
      if (
        input.expectedVersion !== undefined &&
        d.currentVersionNumber !== input.expectedVersion
      ) {
        return { status: 'conflict' as const };
      }
      if (input.title !== undefined) d.title = input.title.trim().slice(0, 240);
      if (input.language !== undefined) d.language = input.language;
      if (input.status !== undefined) {
        d.status = input.status;
        d.archivedAt = input.status === 'ARCHIVED' ? new Date().toISOString() : null;
      }
      if (input.content !== undefined) d.content = structuredClone(input.content);
      if (input.channelId !== undefined) d.channelId = input.channelId;
      if (input.videoId !== undefined) d.videoId = input.videoId;
      d.updatedAt = new Date().toISOString();
      return { status: 'ok' as const, draft: structuredClone(d) };
    },

    createVersion: async (input: {
      workspaceId: string;
      draftId: string;
      createdByUserId: string;
      title?: string;
      content: Record<string, unknown>;
      changeSummary?: string | null;
      generationRunId?: string | null;
      expectedVersion?: number;
    }) => {
      const d = drafts.get(input.draftId);
      if (!d || d.workspaceId !== input.workspaceId) {
        return { status: 'not_found' as const };
      }
      if (
        input.expectedVersion !== undefined &&
        d.currentVersionNumber !== input.expectedVersion
      ) {
        return { status: 'conflict' as const };
      }
      const nextVersionNumber = d.currentVersionNumber + 1;
      const nextTitle = (input.title ?? d.title).trim().slice(0, 240);
      const now = new Date().toISOString();
      d.title = nextTitle;
      d.content = structuredClone(input.content);
      d.currentVersionNumber = nextVersionNumber;
      d.updatedAt = now;

      const ver: ContentDraftVersionDto = {
        id: `ver_${crypto.randomUUID().slice(0, 8)}`,
        draftId: d.id,
        versionNumber: nextVersionNumber,
        title: nextTitle,
        content: structuredClone(input.content),
        changeSummary: input.changeSummary?.slice(0, 240) ?? `Version ${nextVersionNumber}`,
        createdByUserId: input.createdByUserId,
        generationRunId: input.generationRunId ?? null,
        createdAt: now,
      };
      const existingList = versions.get(d.id) ?? [];
      existingList.unshift(ver);
      versions.set(d.id, existingList);

      if (input.generationRunId) {
        const r = runs.get(input.generationRunId);
        if (r && r.workspaceId === input.workspaceId) {
          r.draftId = d.id;
          r.draftTitle = d.title;
        }
      }

      return { status: 'ok' as const, draft: structuredClone(d), version: structuredClone(ver) };
    },

    listVersions: async (workspaceId: string, draftId: string) => {
      const d = drafts.get(draftId);
      if (!d || d.workspaceId !== workspaceId) return null;
      return (versions.get(draftId) ?? []).map((v) => structuredClone(v));
    },

    deleteDraft: async (workspaceId: string, draftId: string) => {
      const d = drafts.get(draftId);
      if (!d || d.workspaceId !== workspaceId) return false;
      drafts.delete(draftId);
      versions.delete(draftId);
      return true;
    },

    countDrafts: async (workspaceId: string) =>
      Array.from(drafts.values()).filter(
        (d) => d.workspaceId === workspaceId && d.status !== 'ARCHIVED',
      ).length,

    createRun: async (input: {
      workspaceId: string;
      createdByUserId?: string | null;
      draftId?: string | null;
      taskType: AiTaskType;
      generationType: string;
      providerId: AiProviderId;
      model: string;
      language: Locale;
      status?: AiGenerationRunStatusDto;
      safeSummary?: string | null;
      queueJobId?: string | null;
    }) => {
      const now = new Date().toISOString();
      const draft = input.draftId ? drafts.get(input.draftId) : undefined;
      const run: AiGenerationRunDto = {
        id: `run_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId: input.workspaceId,
        createdByUserId: input.createdByUserId ?? null,
        draftId: input.draftId ?? null,
        draftTitle: draft?.title ?? null,
        usageLogId: null,
        taskType: input.taskType,
        generationType: input.generationType,
        providerId: input.providerId,
        model: input.model,
        language: input.language,
        status: input.status ?? 'PROCESSING',
        durationMs: 0,
        inputTokens: null,
        outputTokens: null,
        totalTokens: null,
        estimatedCostUsd: null,
        safeSummary: input.safeSummary ? input.safeSummary.slice(0, 320) : null,
        errorCategory: null,
        errorMessageSafe: null,
        queueJobId: input.queueJobId ?? null,
        createdAt: now,
        completedAt: null,
      };
      runs.set(run.id, run);
      return structuredClone(run);
    },

    completeRun: async (
      workspaceId: string,
      runId: string,
      data: {
        usageLogId?: string | null;
        draftId?: string | null;
        providerId?: AiProviderId;
        model?: string;
        durationMs: number;
        inputTokens?: number | null;
        outputTokens?: number | null;
        totalTokens?: number | null;
        estimatedCostUsd?: number | null;
        safeSummary?: string | null;
      },
    ) => {
      const run = runs.get(runId);
      if (!run || run.workspaceId !== workspaceId) return null;
      const now = new Date().toISOString();
      run.status = 'COMPLETED';
      if (data.usageLogId !== undefined) run.usageLogId = data.usageLogId;
      if (data.draftId !== undefined) {
        run.draftId = data.draftId;
        run.draftTitle = data.draftId ? (drafts.get(data.draftId)?.title ?? null) : null;
      }
      if (data.providerId !== undefined) run.providerId = data.providerId;
      if (data.model !== undefined) run.model = data.model;
      run.durationMs = data.durationMs;
      if (data.inputTokens !== undefined) run.inputTokens = data.inputTokens;
      if (data.outputTokens !== undefined) run.outputTokens = data.outputTokens;
      if (data.totalTokens !== undefined) run.totalTokens = data.totalTokens;
      if (data.estimatedCostUsd !== undefined) run.estimatedCostUsd = data.estimatedCostUsd;
      if (data.safeSummary !== undefined) run.safeSummary = data.safeSummary;
      run.completedAt = now;
      return structuredClone(run);
    },

    failRun: async (
      workspaceId: string,
      runId: string,
      data: {
        durationMs: number;
        errorCategory: string;
        errorMessageSafe: string;
      },
    ) => {
      const run = runs.get(runId);
      if (!run || run.workspaceId !== workspaceId) return null;
      const now = new Date().toISOString();
      run.status = 'FAILED';
      run.durationMs = data.durationMs;
      run.errorCategory = data.errorCategory.slice(0, 80);
      run.errorMessageSafe = data.errorMessageSafe.slice(0, 320);
      run.completedAt = now;
      return structuredClone(run);
    },

    listRuns: async (params: {
      workspaceId: string;
      generationType?: string;
      providerId?: AiProviderId;
      status?: AiGenerationRunStatusDto;
      startDate?: Date;
      endDate?: Date;
      limit?: number;
      offset?: number;
    }) => {
      const limit = Math.min(Math.max(params.limit ?? 30, 1), 100);
      const offset = Math.max(params.offset ?? 0, 0);
      const filtered = Array.from(runs.values())
        .filter((r) => {
          if (r.workspaceId !== params.workspaceId) return false;
          if (params.generationType && r.generationType !== params.generationType) return false;
          if (params.providerId && r.providerId !== params.providerId) return false;
          if (params.status && r.status !== params.status) return false;
          if (params.startDate && new Date(r.createdAt) < params.startDate) return false;
          if (params.endDate && new Date(r.createdAt) > params.endDate) return false;
          return true;
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      return {
        runs: filtered.slice(offset, offset + limit).map((r) => structuredClone(r)),
        total: filtered.length,
      };
    },

    getRunById: async (workspaceId: string, runId: string) => {
      const r = runs.get(runId);
      if (!r || r.workspaceId !== workspaceId) return null;
      return structuredClone(r);
    },
  };

  return {
    repo: repo as unknown as ContentDraftRepository,
    drafts,
    versions,
    runs,
  };
}

export function createInMemoryCoreAuthHarness(workspaceId = 'ws_test_primary') {
  const workspace: WorkspaceSettings = {
    workspaceId,
    workspaceName: 'NDS Creator Studio',
    defaultLocale: 'en',
    defaultTheme: 'dark',
    timezone: 'UTC',
    youtubeQuotaHardStopPct: 85,
    requireExplicitPublishApproval: true,
    invalidateApprovalOnEdit: true,
    updatedAt: new Date().toISOString(),
  };

  let adminUser: PersistedUser | null = null;
  const sessions = new Map<string, PersistedSession>();
  const auditLogs: AuditLogRecord[] = [];

  const workspaceRepo = {
    ensurePrimaryWorkspace: async () => ({ ...workspace }),
    getPrimarySettings: async () => ({ ...workspace }),
    updatePrimarySettings: async (input: Partial<WorkspaceSettings>) => {
      Object.assign(workspace, input, { updatedAt: new Date().toISOString() });
      return { ...workspace };
    },
  } as unknown as WorkspaceRepository;

  const authRepo = {
    findPrimaryAdmin: async () => (adminUser ? { ...adminUser } : null),
    createOwnerAdmin: async (input: {
      workspaceId: string;
      email: string;
      displayName: string;
      passwordHash: string;
    }) => {
      if (adminUser) throw new Error('ADMIN_ALREADY_EXISTS');
      adminUser = {
        id: 'usr_owner_1',
        email: input.email.toLowerCase(),
        displayName: input.displayName,
        passwordHash: input.passwordHash,
        role: 'OWNER',
        workspaceId: input.workspaceId,
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
      };
      return { ...adminUser };
    },
    touchUserLastLogin: async () => {
      if (adminUser) adminUser.lastLoginAt = new Date().toISOString();
    },
    createSession: async (input: {
      userId: string;
      workspaceId: string;
      tokenHash: string;
      csrfTokenHash: string;
      ipAddress: string;
      userAgent: string;
      expiresAt: Date;
    }) => {
      const sess: PersistedSession = {
        id: `sess_${crypto.randomUUID().slice(0, 8)}`,
        userId: input.userId,
        workspaceId: input.workspaceId,
        tokenHash: input.tokenHash,
        csrfTokenHash: input.csrfTokenHash,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        expiresAt: input.expiresAt,
        revokedAt: null,
        revokedReason: null,
        lastSeenAt: new Date(),
        createdAt: new Date(),
        email: adminUser!.email,
        displayName: adminUser!.displayName,
        role: adminUser!.role,
      };
      sessions.set(input.tokenHash, sess);
      return sess;
    },
    findActiveSessionByTokenHash: async (tokenHash: string) => {
      const s = sessions.get(tokenHash);
      if (!s || s.revokedAt || s.expiresAt.getTime() < Date.now()) return null;
      return { ...s };
    },
    touchSession: async () => undefined,
    revokeSessionById: async (sessionId: string) => {
      for (const s of sessions.values()) {
        if (s.id === sessionId) s.revokedAt = new Date();
      }
    },
    revokeAllUserSessions: async (userId: string) => {
      for (const s of sessions.values()) {
        if (s.userId === userId) s.revokedAt = new Date();
      }
    },
  } as unknown as AuthRepository;

  const auditRepo = {
    append: async (input: AppendAuditInput): Promise<AuditLogRecord> => {
      const rec: AuditLogRecord = {
        id: `audit_${crypto.randomUUID().slice(0, 8)}`,
        workspaceId: input.workspaceId,
        actorId: input.actorUserId ?? 'system',
        actorEmail: input.actorEmail,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId ?? '',
        outcome: input.outcome,
        ipAddress: input.ipAddress,
        details: Object.fromEntries(
          Object.entries(input.details ?? {}).map(([k, v]) => [
            k,
            typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' || v === null
              ? v
              : String(v),
          ]),
        ),
        previousHash: 'genesis',
        entryHash: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
      };
      auditLogs.unshift(rec);
      return rec;
    },
    list: async (opts?: { limit?: number }) => ({
      logs: auditLogs.slice(0, opts?.limit ?? 20),
      total: auditLogs.length,
    }),
    listRecent: async () => auditLogs.slice(0, 20),
    countByWorkspace: async () => auditLogs.length,
    getChainForVerification: async () => [],
  } as unknown as AuditRepository;

  return { workspaceRepo, authRepo, auditRepo, auditLogs };
}
