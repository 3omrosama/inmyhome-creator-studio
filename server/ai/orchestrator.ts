import { appendAiUsage, getStore, mutateStore } from '../store.ts';
import type { AiProviderId, AiTaskType, Locale } from '../types.ts';
import {
  AnthropicPlannedAdapter,
  CustomOpenAiCompatPlannedAdapter,
} from './adapters/extensible.ts';
import { GeminiProviderAdapter } from './adapters/gemini.ts';
import { OpenAiProviderAdapter } from './adapters/openai.ts';
import type { AiGenerationResponse, AiHealthResult, AiProviderAdapter } from './interface.ts';

class AiOrchestrator {
  private readonly adapters: Map<AiProviderId, AiProviderAdapter>;

  constructor() {
    const list: AiProviderAdapter[] = [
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

  listProviders() {
    const store = getStore();
    return Array.from(this.adapters.values()).map((adapter) => {
      const state = store.providers[adapter.providerId];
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

  async testProvider(providerId: AiProviderId): Promise<AiHealthResult> {
    const adapter = this.adapters.get(providerId);
    if (!adapter) {
      throw new Error(`Unknown AI provider: ${providerId}`);
    }
    const state = getStore().providers[providerId];
    const model = state?.defaultModel || adapter.supportedModels[0]?.id || '';
    const result = await adapter.healthCheck(model);
    const now = new Date().toISOString();

    mutateStore((s) => {
      const target = s.providers[providerId];
      if (target) {
        target.lastHealthCheckAt = now;
        target.lastHealthStatus = result.ok ? 'healthy' : 'error';
        target.lastHealthLatencyMs = result.latencyMs;
        target.lastHealthMessage = result.message;
      }
    });

    appendAiUsage({
      providerId,
      model: result.model,
      taskType: 'connection_test',
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      latencyMs: result.latencyMs,
      status: result.ok ? 'success' : 'error',
      errorMessage: result.ok ? undefined : result.message,
    });

    return result;
  }

  async executeRoutedPrompt(params: {
    taskType: AiTaskType;
    prompt: string;
    locale: Locale;
    overrideProviderId?: AiProviderId;
    overrideModel?: string;
  }): Promise<AiGenerationResponse> {
    const store = getStore();
    const route = store.routes[params.taskType];
    const providerId = params.overrideProviderId ?? route?.providerId ?? 'gemini';
    const adapter = this.adapters.get(providerId);

    if (!adapter) {
      throw new Error(`AI provider "${providerId}" is not registered.`);
    }
    if (adapter.implementationStatus !== 'implemented') {
      throw new Error(`AI provider "${adapter.displayName}" is planned and not active yet.`);
    }
    const providerState = store.providers[providerId];
    if (!providerState?.enabled) {
      throw new Error(`AI provider "${adapter.displayName}" is currently disabled in AI Provider Settings.`);
    }
    if (!adapter.isConfigured()) {
      throw new Error(`${adapter.envVarName} is not configured in the server environment.`);
    }

    const model = params.overrideModel || route?.model || providerState.defaultModel;
    const systemInstruction =
      params.locale === 'ar'
        ? 'أنت مساعد تحرير وإنتاج محتوى يوتيوب احترافي داخل منصة NDS Creator Studio. أجب بالعربية الفصحى الواضحة والمختصرة والعملية بدون حشو.'
        : 'You are a concise, practical YouTube creator strategist inside NDS Creator Studio. Provide structured, actionable output in clear English.';

    try {
      const result = await adapter.generate(
        {
          taskType: params.taskType,
          model,
          systemInstruction,
          prompt: params.prompt,
          locale: params.locale,
        },
        model,
      );

      appendAiUsage({
        providerId,
        model: result.model,
        taskType: params.taskType,
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        totalTokens: result.usage.totalTokens,
        latencyMs: result.latencyMs,
        status: 'success',
      });

      return result;
    } catch (error) {
      appendAiUsage({
        providerId,
        model,
        taskType: params.taskType,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        latencyMs: 0,
        status: 'error',
        errorMessage: error instanceof Error ? error.message : 'Generation failed.',
      });
      throw error;
    }
  }
}

export const aiOrchestrator = new AiOrchestrator();
