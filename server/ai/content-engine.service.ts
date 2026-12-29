import { auditRepository, type AuditRepository } from '../repositories/audit.repository.ts';
import {
  contentDraftRepository,
  type ContentDraftRepository,
} from '../repositories/content-draft.repository.ts';
import {
  youtubeRepository,
  type YouTubeRepository,
} from '../repositories/youtube.repository.ts';
import type {
  AiGenerationRunDto,
  AiProviderId,
  AiTaskType,
  ContentDraftDto,
  ContentDraftVersionDto,
  GeneratedScriptDto,
  HookEvaluationDto,
  HookImprovementDto,
  HookToolkitScoringDto,
  Locale,
  SeoPackageDto,
  ThumbnailAnalysisResultDto,
  TitleAnalysisResultDto,
} from '../types.ts';
import { scoreHooksWithToolkit } from '../toolkit/toolkit.hookscore.ts';
import type { runToolkitTool } from '../toolkit/toolkit.runner.ts';
import { AiGatewayError, classifyProviderError, sanitizeAiErrorMessage } from './errors.ts';
import type { ValidatedThumbnailImage } from './image-security.ts';
import { aiOrchestrator, type AiOrchestrator } from './orchestrator.ts';
import {
  buildHookEvaluatePrompt,
  buildHookImprovePrompt,
  buildScriptGeneratePrompt,
  buildScriptRegeneratePrompt,
  buildSeoGeneratePrompt,
  buildThumbnailAnalysisPrompt,
  buildTitleAnalysisPrompt,
  type OptionalYouTubeContext,
} from './prompts.ts';
import {
  parseGeneratedScript,
  parseHookEvaluation,
  parseHookImprovement,
  parseSeoPackage,
  parseThumbnailAnalysis,
  parseTitleAnalysis,
  type HookEvaluateInput,
  type HookImproveInput,
  type ScriptGenerateInput,
  type ScriptRegenerateInput,
  type SeoGenerateInput,
  type TitleAnalyzeInput,
} from './validation.ts';

export interface ExecutionActorContext {
  workspaceId: string;
  userId: string;
  userEmail: string;
  ipAddress: string;
}

export interface ContentEngineDeps {
  orchestrator?: AiOrchestrator;
  draftRepo?: ContentDraftRepository;
  youtubeRepo?: YouTubeRepository;
  auditRepo?: AuditRepository;
  toolkitRunner?: typeof runToolkitTool;
  toolkitRoot?: string;
  isToolkitAvailable?: (root?: string) => boolean;
}

export interface AiExecutionEnvelope<T> {
  result: T;
  run: AiGenerationRunDto;
  providerId: AiProviderId;
  model: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number | null;
    latencyMs: number;
  };
  draft?: ContentDraftDto;
  version?: ContentDraftVersionDto;
}

export class AiContentEngineService {
  private readonly orchestrator: AiOrchestrator;
  private readonly draftRepo: ContentDraftRepository;
  private readonly youtubeRepo: YouTubeRepository;
  private readonly auditRepo: AuditRepository;
  private readonly toolkitRunner?: typeof runToolkitTool;
  private readonly toolkitRoot?: string;
  private readonly isToolkitAvailable?: (root?: string) => boolean;

  constructor(deps: ContentEngineDeps = {}) {
    this.orchestrator = deps.orchestrator ?? aiOrchestrator;
    this.draftRepo = deps.draftRepo ?? contentDraftRepository;
    this.youtubeRepo = deps.youtubeRepo ?? youtubeRepository;
    this.auditRepo = deps.auditRepo ?? auditRepository;
    this.toolkitRunner = deps.toolkitRunner;
    this.toolkitRoot = deps.toolkitRoot;
    this.isToolkitAvailable = deps.isToolkitAvailable;
  }

  /**
   * Scores generated hook lines with the vendored `yt-script` hookscore tool.
   * Never throws and never logs hook text; logs only tool execution metadata.
   */
  private async attachHookToolkitScoring(
    actor: ExecutionActorContext,
    hooks: string[],
  ): Promise<HookToolkitScoringDto> {
    const scoring = await scoreHooksWithToolkit(hooks, {
      root: this.toolkitRoot,
      runner: this.toolkitRunner,
      isAvailable: this.isToolkitAvailable,
    });

    try {
      await this.auditRepo.append({
        workspaceId: actor.workspaceId,
        actorUserId: actor.userId,
        actorEmail: actor.userEmail,
        action: 'ai.hook_toolkit_scored',
        resourceType: 'toolkit_tool',
        resourceId: 'yt-script',
        ipAddress: actor.ipAddress,
        outcome: scoring.scored ? 'success' : 'error',
        details: {
          toolId: 'yt-script',
          scored: scoring.scored,
          exitCode: scoring.exitCode,
          hookCount: hooks.filter((h) => h.trim().length > 0).length,
        },
      });
    } catch {
      // Audit write failure must never fail hook generation/scoring
    }

    return scoring;
  }

  /**
   * Loads optional local YouTube channel/video metadata strictly scoped to the active workspace.
   * Never triggers external YouTube API calls; degrades gracefully if no channels are connected.
   */
  private async loadOptionalYouTubeContext(
    workspaceId: string,
    channelId?: string,
    videoId?: string,
  ): Promise<OptionalYouTubeContext | undefined> {
    if (!channelId && !videoId) return undefined;

    const ctx: OptionalYouTubeContext = {};
    try {
      if (channelId) {
        const channel = await this.youtubeRepo.getChannelById(workspaceId, channelId);
        if (channel) {
          ctx.channelTitle = channel.title;
          ctx.channelDescription = channel.description;
          ctx.channelCountry = channel.country;
          const recent = await this.youtubeRepo.listRecentAvailableVideosForChannel(
            workspaceId,
            channel.id,
            6,
          );
          ctx.recentVideoTitles = recent.map((v) => v.title);
        }
      }
      if (videoId) {
        const video = await this.youtubeRepo.getVideoById(workspaceId, videoId);
        if (video) {
          ctx.selectedVideoTitle = video.title;
          ctx.selectedVideoDescription = video.description?.slice(0, 600);
          ctx.selectedVideoTags = video.tags;
        }
      }
    } catch {
      // Optional context lookup must never block AI generation if YouTube tables are empty
    }

    return Object.keys(ctx).length > 0 ? ctx : undefined;
  }

  private async runTrackedTask<T>(params: {
    actor: ExecutionActorContext;
    taskType: AiTaskType;
    generationType: string;
    language: Locale;
    systemInstruction: string;
    prompt: string;
    safeSummary: string;
    draftId?: string | null;
    overrideProviderId?: AiProviderId;
    overrideModel?: string;
    image?: { mimeType: 'image/png' | 'image/jpeg' | 'image/webp'; base64: string };
    parse: (rawText: string) => T;
  }): Promise<AiExecutionEnvelope<T>> {
    const started = Date.now();
    const initialProvider: AiProviderId = params.overrideProviderId ?? 'gemini';
    const initialModel = params.overrideModel ?? 'routed';

    const run = await this.draftRepo.createRun({
      workspaceId: params.actor.workspaceId,
      createdByUserId: params.actor.userId,
      draftId: params.draftId ?? null,
      taskType: params.taskType,
      generationType: params.generationType,
      providerId: initialProvider,
      model: initialModel,
      language: params.language,
      status: 'PROCESSING',
      safeSummary: params.safeSummary,
    });

    try {
      const execution = await this.orchestrator.executeStructuredTask({
        workspaceId: params.actor.workspaceId,
        taskType: params.taskType,
        systemInstruction: params.systemInstruction,
        prompt: params.prompt,
        locale: params.language,
        responseFormat: 'json',
        image: params.image
          ? { mimeType: params.image.mimeType, dataBase64: params.image.base64 }
          : undefined,
        overrideProviderId: params.overrideProviderId,
        overrideModel: params.overrideModel,
      });

      const parsed = params.parse(execution.response.text);
      const durationMs = Date.now() - started;

      const completedRun =
        (await this.draftRepo.completeRun(params.actor.workspaceId, run.id, {
          usageLogId: execution.usageLogId,
          draftId: params.draftId ?? null,
          providerId: execution.response.providerId,
          model: execution.response.model,
          durationMs,
          inputTokens: execution.response.usage.inputTokens,
          outputTokens: execution.response.usage.outputTokens,
          totalTokens: execution.response.usage.totalTokens,
          estimatedCostUsd: execution.estimatedCostUsd,
          safeSummary: params.safeSummary,
        })) ?? run;

      await this.auditRepo.append({
        workspaceId: params.actor.workspaceId,
        actorUserId: params.actor.userId,
        actorEmail: params.actor.userEmail,
        action: `ai.${params.generationType}`,
        resourceType: 'ai_generation_run',
        resourceId: completedRun.id,
        ipAddress: params.actor.ipAddress,
        outcome: 'success',
        details: {
          taskType: params.taskType,
          providerId: execution.response.providerId,
          model: execution.response.model,
          language: params.language,
          totalTokens: execution.response.usage.totalTokens,
          latencyMs: execution.response.latencyMs,
        },
      });

      return {
        result: parsed,
        run: completedRun,
        providerId: execution.response.providerId,
        model: execution.response.model,
        usage: {
          inputTokens: execution.response.usage.inputTokens,
          outputTokens: execution.response.usage.outputTokens,
          totalTokens: execution.response.usage.totalTokens,
          estimatedCostUsd: execution.estimatedCostUsd,
          latencyMs: execution.response.latencyMs,
        },
      };
    } catch (error) {
      const classified =
        error instanceof AiGatewayError
          ? error
          : classifyProviderError(error, 'AI Provider');
      const durationMs = Date.now() - started;

      await this.draftRepo.failRun(params.actor.workspaceId, run.id, {
        durationMs,
        errorCategory: classified.category,
        errorMessageSafe: sanitizeAiErrorMessage(classified.message),
      });

      await this.auditRepo.append({
        workspaceId: params.actor.workspaceId,
        actorUserId: params.actor.userId,
        actorEmail: params.actor.userEmail,
        action: `ai.${params.generationType}`,
        resourceType: 'ai_generation_run',
        resourceId: run.id,
        ipAddress: params.actor.ipAddress,
        outcome: 'error',
        details: {
          taskType: params.taskType,
          errorCategory: classified.category,
          errorCode: classified.code,
          language: params.language,
        },
      });

      throw classified;
    }
  }

  async generateScript(
    actor: ExecutionActorContext,
    input: ScriptGenerateInput,
  ): Promise<AiExecutionEnvelope<GeneratedScriptDto>> {
    const context = await this.loadOptionalYouTubeContext(
      actor.workspaceId,
      input.channelId,
      input.videoId,
    );
    const built = buildScriptGeneratePrompt({
      topic: input.topic,
      targetAudience: input.targetAudience,
      language: input.language,
      tone: input.tone,
      expectedDuration: input.expectedDuration,
      format: input.format,
      keyPoints: input.keyPoints,
      ctaGoal: input.ctaGoal,
      context,
    });

    const envelope = await this.runTrackedTask<GeneratedScriptDto>({
      actor,
      taskType: 'script_writing',
      generationType: 'script_generate',
      language: input.language,
      systemInstruction: built.systemInstruction,
      prompt: built.prompt,
      safeSummary: `Script (${input.format}, ${input.language}): ${input.topic.slice(0, 120)}`,
      overrideProviderId: input.providerId,
      overrideModel: input.model,
      parse: (raw) =>
        parseGeneratedScript(raw, {
          format: input.format,
          tone: input.tone,
          language: input.language,
          expectedDuration: input.expectedDuration,
        }),
    });

    if (input.saveAsDraft) {
      const saved = await this.draftRepo.createDraft({
        workspaceId: actor.workspaceId,
        createdByUserId: actor.userId,
        type: 'SCRIPT',
        title: envelope.result.suggestedTitle || input.topic,
        language: envelope.result.language,
        content: envelope.result as unknown as Record<string, unknown>,
        channelId: input.channelId ?? null,
        videoId: input.videoId ?? null,
        changeSummary: 'Generated via AI Script Writer',
        generationRunId: envelope.run.id,
      });
      envelope.draft = saved.draft;
      envelope.version = saved.initialVersion;
      envelope.run.draftId = saved.draft.id;
      envelope.run.draftTitle = saved.draft.title;
    }

    return envelope;
  }

  async regenerateScript(
    actor: ExecutionActorContext,
    draftId: string,
    input: ScriptRegenerateInput,
  ): Promise<AiExecutionEnvelope<GeneratedScriptDto>> {
    const existingDraft = await this.draftRepo.getDraftById(actor.workspaceId, draftId);
    if (!existingDraft || existingDraft.type !== 'SCRIPT') {
      throw new AiGatewayError({
        message: 'Script draft was not found in this workspace.',
        status: 404,
        code: 'DRAFT_NOT_FOUND',
        category: 'invalid_input',
      });
    }

    const baseScript = input.existingScript ?? existingDraft.content;
    const targetLanguage: Locale = input.targetLanguage ?? existingDraft.language;
    const context = await this.loadOptionalYouTubeContext(
      actor.workspaceId,
      existingDraft.channelId ?? undefined,
      existingDraft.videoId ?? undefined,
    );

    const built = buildScriptRegeneratePrompt({
      existingScript: baseScript,
      operation: input.operation,
      sectionId: input.sectionId,
      targetTone: input.targetTone,
      targetLanguage,
      instructions: input.instructions,
      context,
    });

    const envelope = await this.runTrackedTask<GeneratedScriptDto>({
      actor,
      taskType: 'script_writing',
      generationType: 'script_regenerate',
      language: targetLanguage,
      systemInstruction: built.systemInstruction,
      prompt: built.prompt,
      safeSummary: `Script ${input.operation} (${targetLanguage}): ${existingDraft.title.slice(0, 100)}`,
      draftId: existingDraft.id,
      overrideProviderId: input.providerId,
      overrideModel: input.model,
      parse: (raw) =>
        parseGeneratedScript(raw, {
          format: String(baseScript.format || 'educational'),
          tone: input.targetTone || String(baseScript.tone || 'conversational'),
          language: targetLanguage,
          expectedDuration: String(baseScript.expectedDuration || 'medium_8_12m'),
        }),
    });

    if (input.saveNewVersion) {
      const versionRes = await this.draftRepo.createVersion({
        workspaceId: actor.workspaceId,
        draftId: existingDraft.id,
        createdByUserId: actor.userId,
        title: envelope.result.suggestedTitle || existingDraft.title,
        content: envelope.result as unknown as Record<string, unknown>,
        changeSummary: `AI ${input.operation}${input.sectionId ? ` (${input.sectionId})` : ''}`,
        generationRunId: envelope.run.id,
      });
      if (versionRes.status === 'ok') {
        envelope.draft = versionRes.draft;
        envelope.version = versionRes.version;
      }
    }

    return envelope;
  }

  async evaluateHook(
    actor: ExecutionActorContext,
    input: HookEvaluateInput,
  ): Promise<AiExecutionEnvelope<HookEvaluationDto>> {
    const context = await this.loadOptionalYouTubeContext(
      actor.workspaceId,
      input.channelId,
      input.videoId,
    );
    const built = buildHookEvaluatePrompt({
      hookText: input.hookText,
      videoTopic: input.videoTopic,
      targetAudience: input.targetAudience,
      language: input.language,
      videoStyle: input.videoStyle,
      context,
    });

    const envelope = await this.runTrackedTask<HookEvaluationDto>({
      actor,
      taskType: 'hook_generation_scoring',
      generationType: 'hook_evaluate',
      language: input.language,
      systemInstruction: built.systemInstruction,
      prompt: built.prompt,
      safeSummary: `Hook evaluation (${input.language}): ${input.videoTopic.slice(0, 120)}`,
      overrideProviderId: input.providerId,
      overrideModel: input.model,
      parse: (raw) => parseHookEvaluation(raw, input.hookText, input.language),
    });

    const toolkitScoring = await this.attachHookToolkitScoring(actor, [
      input.hookText,
      ...envelope.result.alternativeHooks,
    ]);

    return {
      ...envelope,
      result: {
        ...envelope.result,
        toolkitScoring,
      },
    };
  }

  async improveHook(
    actor: ExecutionActorContext,
    input: HookImproveInput,
  ): Promise<AiExecutionEnvelope<HookImprovementDto>> {
    const context = await this.loadOptionalYouTubeContext(
      actor.workspaceId,
      input.channelId,
      input.videoId,
    );
    const built = buildHookImprovePrompt({
      hookText: input.hookText,
      videoTopic: input.videoTopic,
      targetAudience: input.targetAudience,
      language: input.language,
      style: input.style,
      goal: input.goal,
      context,
    });

    const envelope = await this.runTrackedTask<HookImprovementDto>({
      actor,
      taskType: 'hook_generation_scoring',
      generationType: 'hook_improve',
      language: input.language,
      systemInstruction: built.systemInstruction,
      prompt: built.prompt,
      safeSummary: `Hook improvement (${input.language}): ${input.videoTopic.slice(0, 120)}`,
      overrideProviderId: input.providerId,
      overrideModel: input.model,
      parse: (raw) => parseHookImprovement(raw, input.hookText, input.language),
    });

    const toolkitScoring = await this.attachHookToolkitScoring(actor, [
      envelope.result.improvedHook,
      ...envelope.result.alternativeHooks,
    ]);

    return {
      ...envelope,
      result: {
        ...envelope.result,
        toolkitScoring,
      },
    };
  }

  async analyzeTitles(
    actor: ExecutionActorContext,
    input: TitleAnalyzeInput,
  ): Promise<AiExecutionEnvelope<TitleAnalysisResultDto>> {
    const context = await this.loadOptionalYouTubeContext(
      actor.workspaceId,
      input.channelId,
      input.videoId,
    );
    const built = buildTitleAnalysisPrompt({
      titles: input.titles,
      videoTopic: input.videoTopic,
      targetAudience: input.targetAudience,
      language: input.language,
      context,
    });

    return this.runTrackedTask<TitleAnalysisResultDto>({
      actor,
      taskType: 'title_thumbnail_analysis',
      generationType: 'title_analyze',
      language: input.language,
      systemInstruction: built.systemInstruction,
      prompt: built.prompt,
      safeSummary: `Title analysis (${input.titles.length} candidates, ${input.language}): ${input.videoTopic.slice(0, 100)}`,
      overrideProviderId: input.providerId,
      overrideModel: input.model,
      parse: (raw) => parseTitleAnalysis(raw, input.titles, input.language),
    });
  }

  async analyzeThumbnail(
    actor: ExecutionActorContext,
    params: {
      image: ValidatedThumbnailImage;
      videoTopic: string;
      videoTitle?: string;
      targetAudience?: string;
      language: Locale;
      channelId?: string;
      videoId?: string;
      providerId?: AiProviderId;
      model?: string;
    },
  ): Promise<AiExecutionEnvelope<ThumbnailAnalysisResultDto>> {
    const context = await this.loadOptionalYouTubeContext(
      actor.workspaceId,
      params.channelId,
      params.videoId,
    );
    const built = buildThumbnailAnalysisPrompt({
      videoTitle: params.videoTitle,
      videoTopic: params.videoTopic,
      targetAudience: params.targetAudience,
      language: params.language,
      context,
    });

    return this.runTrackedTask<ThumbnailAnalysisResultDto>({
      actor,
      taskType: 'title_thumbnail_analysis',
      generationType: 'thumbnail_analyze',
      language: params.language,
      systemInstruction: built.systemInstruction,
      prompt: built.prompt,
      safeSummary: `Thumbnail analysis (${params.image.mimeType}, ${Math.round(params.image.sizeBytes / 1024)}KB): ${params.videoTopic.slice(0, 100)}`,
      overrideProviderId: params.providerId,
      overrideModel: params.model,
      image: {
        mimeType: params.image.mimeType,
        base64: params.image.base64,
      },
      parse: (raw) => parseThumbnailAnalysis(raw, params.language),
    });
  }

  async generateSeo(
    actor: ExecutionActorContext,
    input: SeoGenerateInput,
  ): Promise<AiExecutionEnvelope<SeoPackageDto>> {
    const context = await this.loadOptionalYouTubeContext(
      actor.workspaceId,
      input.channelId,
      input.videoId,
    );
    const built = buildSeoGeneratePrompt({
      videoTopic: input.videoTopic,
      workingTitle: input.workingTitle,
      scriptSummary: input.scriptSummary,
      targetAudience: input.targetAudience,
      language: input.language,
      mode: input.mode,
      existingDescription: input.existingDescription,
      context,
    });

    return this.runTrackedTask<SeoPackageDto>({
      actor,
      taskType: 'seo_optimization',
      generationType: 'seo_generate',
      language: input.language,
      systemInstruction: built.systemInstruction,
      prompt: built.prompt,
      safeSummary: `SEO package (${input.mode}, ${input.language}): ${input.videoTopic.slice(0, 110)}`,
      overrideProviderId: input.providerId,
      overrideModel: input.model,
      parse: (raw) => parseSeoPackage(raw, input.language),
    });
  }
}

export const aiContentEngineService = new AiContentEngineService();
