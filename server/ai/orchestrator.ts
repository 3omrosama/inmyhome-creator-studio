import { aiRepository, type AiRepository } from '../repositories/ai.repository.ts';
import {
  workspaceRepository,
  type WorkspaceRepository,
} from '../repositories/workspace.repository.ts';
import type { AiProviderId, AiTaskType, Locale } from '../types.ts';
import {
  AnthropicPlannedAdapter,
  CustomOpenAiCompatPlannedAdapter,
} from './adapters/extensible.ts';
import { GeminiProviderAdapter } from './adapters/gemini.ts';
import { OpenAiProviderAdapter } from './adapters/openai.ts';
import {
  AiConfigurationError,
  AiUnsupportedCapabilityError,
  classifyProviderError,
  estimateAiCostUsd,
  sanitizeAiErrorMessage,
} from './errors.ts';
import type {
  AiGenerationResponse,
  AiHealthResult,
  AiImageInput,
  AiProviderAdapter,
} from './interface.ts';

export interface StructuredGatewayExecutionResult {
  response: AiGenerationResponse;
  usageLogId: string;
  estimatedCostUsd: number | null;
}

export class AiOrchestrator {
  private readonly adapters: Map<AiProviderId, AiProviderAdapter>;
  private readonly aiRepo: AiRepository;
  private readonly workspaceRepo: WorkspaceRepository;

  constructor(deps?: {
    aiRepo?: AiRepository;
    workspaceRepo?: WorkspaceRepository;
    adapters?: AiProviderAdapter[];
  }) {
    this.aiRepo = deps?.aiRepo ?? aiRepository;
    this.workspaceRepo = deps?.workspaceRepo ?? workspaceRepository;
    const list: AiProviderAdapter[] = deps?.adapters ?? [
      new GeminiProviderAdapter(),
      new OpenAiProviderAdapter(),
      new AnthropicPlannedAdapter(),
      new CustomOpenAiCompatPlannedAdapter(),
    ];
    this.adapters = new Map(list.map((adapter) => [adapter.providerId, adapter]));
  }

  getAdapter(providerId: AiProviderId): AiProviderAdapter | undefined {
    return this.adapters.get(providerId);
  }

  async listProviders(workspaceId?: string) {
    const wsId = workspaceId ?? (await this.workspaceRepo.ensurePrimaryWorkspace()).workspaceId;
    const states = await this.aiRepo.listProviderStates(wsId);

    return Array.from(this.adapters.values()).map((adapter) => {
      const state = states[adapter.providerId];
      return {
        providerId: adapter.providerId,
        displayName: adapter.displayName,
        envVarName: adapter.envVarName,
        implementationStatus: adapter.implementationStatus,
        configuredInEnv: adapter.isConfigured(),
        enabled: state?.enabled ?? false,
        defaultModel: state?.defaultModel ?? adapter.supportedModels[0]?.id ?? '',
        supportedModels: adapter.supportedModels,
        capabilities: adapter.capabilities,
        lastHealthCheckAt: state?.lastHealthCheckAt ?? null,
        lastHealthStatus: state?.lastHealthStatus ?? 'untested',
        lastHealthLatencyMs: state?.lastHealthLatencyMs ?? null,
        lastHealthMessage: state?.lastHealthMessage ?? null,
      };
    });
  }

  async testProvider(workspaceId: string, providerId: AiProviderId): Promise<AiHealthResult> {
    const adapter = this.adapters.get(providerId);
    if (!adapter) {
      throw new AiConfigurationError(`Unknown AI provider: ${providerId}`);
    }
    const state = await this.aiRepo.getProviderState(workspaceId, providerId);
    const model = state?.defaultModel || adapter.supportedModels[0]?.id || '';
    const result = await adapter.healthCheck(model);

    await this.aiRepo.recordProviderHealth(workspaceId, providerId, {
      ok: result.ok,
      latencyMs: result.latencyMs,
      message: result.message,
    });

    await this.aiRepo.appendUsageLog(workspaceId, {
      providerId,
      model: result.model,
      taskType: 'connection_test',
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      estimatedCostUsd: null,
      latencyMs: result.latencyMs,
      status: result.ok ? 'success' : 'error',
      errorMessage: result.ok ? undefined : sanitizeAiErrorMessage(result.message),
    });

    return result;
  }

  private async resolveProviderAndModel(params: {
    workspaceId: string;
    taskType: AiTaskType;
    overrideProviderId?: AiProviderId;
    overrideModel?: string;
    requireVision?: boolean;
  }): Promise<{
    providerId: AiProviderId;
    adapter: AiProviderAdapter;
    model: string;
  }> {
    const route = await this.aiRepo.getTaskRoute(params.workspaceId, params.taskType);
    const requestedProviderId = params.overrideProviderId ?? route?.providerId ?? 'gemini';

    const tryResolve = async (
      providerId: AiProviderId,
      modelHint?: string,
    ): Promise<{
      ok: true;
      providerId: AiProviderId;
      adapter: AiProviderAdapter;
      model: string;
    } | { ok: false; error: Error }> => {
      const adapter = this.adapters.get(providerId);
      if (!adapter) {
        return {
          ok: false,
          error: new AiConfigurationError(`AI provider "${providerId}" is not registered.`),
        };
      }
      if (adapter.implementationStatus !== 'implemented') {
        return {
          ok: false,
          error: new AiConfigurationError(
            `AI provider "${adapter.displayName}" is planned and not active yet.`,
          ),
        };
      }
      const providerState = await this.aiRepo.getProviderState(params.workspaceId, providerId);
      if (!providerState?.enabled) {
        return {
          ok: false,
          error: new AiConfigurationError(
            `AI provider "${adapter.displayName}" is currently disabled in AI Provider Settings.`,
          ),
        };
      }
      if (!adapter.isConfigured()) {
        return {
          ok: false,
          error: new AiConfigurationError(
            `${adapter.envVarName} is not configured in the server environment.`,
          ),
        };
      }

      const resolvedModel =
        modelHint && adapter.supportedModels.some((m) => m.id === modelHint)
          ? modelHint
          : providerState.defaultModel || adapter.supportedModels[0]?.id || '';

      if (params.requireVision) {
        const visionCapable =
          adapter.capabilities.visionMultimodal &&
          (adapter.supportsVisionForModel ? adapter.supportsVisionForModel(resolvedModel) : true);
        if (!visionCapable) {
          return {
            ok: false,
            error: new AiUnsupportedCapabilityError(
              `The active provider/model (${adapter.displayName} / ${resolvedModel}) does not support image analysis. Configure a vision-capable model (e.g. Gemini or GPT-4o / GPT-4o Mini).`,
            ),
          };
        }
      }

      return { ok: true, providerId, adapter, model: resolvedModel };
    };

    const primaryModelHint =
      params.overrideModel ||
      (route && route.providerId === requestedProviderId ? route.model : undefined);

    const primary = await tryResolve(requestedProviderId, primaryModelHint);
    if (primary.ok) {
      return primary;
    }

    // Safe fallback: only if the caller did NOT explicitly pin an override provider,
    // check if another enabled & env-configured implemented provider supports the request.
    if (!params.overrideProviderId) {
      for (const candidate of this.adapters.values()) {
        if (candidate.providerId === requestedProviderId) continue;
        if (candidate.implementationStatus !== 'implemented') continue;
        const fallback = await tryResolve(candidate.providerId);
        if (fallback.ok) {
          return fallback;
        }
      }
    }

    throw primary.error;
  }

  /**
   * Central Phase 3 Gateway entry point for structured and multimodal creator tasks.
   * Always routes through configured providers, records single authoritative AiUsageLog,
   * and returns typed safe errors on failure (never fabricates fake output).
   */
  async executeStructuredTask(params: {
    workspaceId: string;
    taskType: AiTaskType;
    systemInstruction: string;
    prompt: string;
    locale: Locale;
    responseFormat?: 'text' | 'json';
    jsonSchema?: Record<string, unknown>;
    image?: AiImageInput;
    overrideProviderId?: AiProviderId;
    overrideModel?: string;
    timeoutMs?: number;
  }): Promise<StructuredGatewayExecutionResult> {
    const resolved = await this.resolveProviderAndModel({
      workspaceId: params.workspaceId,
      taskType: params.taskType,
      overrideProviderId: params.overrideProviderId,
      overrideModel: params.overrideModel,
      requireVision: Boolean(params.image),
    });

    const started = Date.now();
    try {
      const response = await resolved.adapter.generate(
        {
          taskType: params.taskType,
          model: resolved.model,
          systemInstruction: params.systemInstruction,
          prompt: params.prompt,
          locale: params.locale,
          responseFormat: params.responseFormat,
          jsonSchema: params.jsonSchema,
          image: params.image,
          timeoutMs: params.timeoutMs,
        },
        resolved.model,
      );

      const estimatedCostUsd = estimateAiCostUsd(
        resolved.providerId,
        response.model,
        response.usage.inputTokens,
        response.usage.outputTokens,
      );

      const usageRecord = await this.aiRepo.appendUsageLog(params.workspaceId, {
        providerId: resolved.providerId,
        model: response.model,
        taskType: params.taskType,
        inputTokens: response.usage.inputTokens,
        outputTokens: response.usage.outputTokens,
        totalTokens: response.usage.totalTokens,
        estimatedCostUsd,
        latencyMs: response.latencyMs,
        status: 'success',
      });

      return {
        response,
        usageLogId: usageRecord.id,
        estimatedCostUsd,
      };
    } catch (error) {
      const classified = classifyProviderError(error, resolved.adapter.displayName);
      await this.aiRepo.appendUsageLog(params.workspaceId, {
        providerId: resolved.providerId,
        model: resolved.model,
        taskType: params.taskType,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: null,
        latencyMs: Date.now() - started,
        status: 'error',
        errorMessage: sanitizeAiErrorMessage(classified.message),
      });
      throw classified;
    }
  }

  /**
   * Preserved Phase 1 gateway verifier entry point.
   */
  async executeRoutedPrompt(params: {
    workspaceId: string;
    taskType: AiTaskType;
    prompt: string;
    locale: Locale;
    overrideProviderId?: AiProviderId;
    overrideModel?: string;
  }): Promise<AiGenerationResponse> {
    const systemInstruction =
      params.locale === 'ar'
        ? 'أنت مساعد تحرير وإنتاج محتوى يوتيوب احترافي داخل منصة NDS Creator Studio. أجب بالعربية الفصحى الواضحة والمختصرة والعملية بدون حشو.'
        : 'You are a concise, practical YouTube creator strategist inside NDS Creator Studio. Provide structured, actionable output in clear English.';

    const { response } = await this.executeStructuredTask({
      workspaceId: params.workspaceId,
      taskType: params.taskType,
      systemInstruction,
      prompt: params.prompt,
      locale: params.locale,
      responseFormat: 'text',
      overrideProviderId: params.overrideProviderId,
      overrideModel: params.overrideModel,
    });
    return response;
  }
}

export const aiOrchestrator = new AiOrchestrator();
