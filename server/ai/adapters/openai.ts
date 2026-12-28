import {
  AiConfigurationError,
  AiProviderUnavailableError,
  AiRateLimitError,
  AiTimeoutError,
  AiUnsupportedCapabilityError,
  classifyProviderError,
  sanitizeAiErrorMessage,
} from '../errors.ts';
import type {
  AiGenerationRequest,
  AiGenerationResponse,
  AiHealthResult,
  AiProviderAdapter,
} from '../interface.ts';

const DEFAULT_TIMEOUT_MS = 45_000;

interface OpenAiChatResponse {
  choices?: Array<{
    message?: { content?: string | null };
    finish_reason?: string;
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
  error?: { message?: string; type?: string; code?: string };
}

export class OpenAiProviderAdapter implements AiProviderAdapter {
  readonly providerId = 'openai' as const;
  readonly displayName = 'OpenAI';
  readonly envVarName = 'OPENAI_API_KEY';
  readonly implementationStatus = 'implemented' as const;
  readonly supportedModels = [
    {
      id: 'gpt-4o-mini',
      label: 'GPT-4o Mini (Fast & Cost-Efficient)',
      tier: 'fast' as const,
      supportsVision: true,
    },
    {
      id: 'gpt-4o',
      label: 'GPT-4o (Balanced Multimodal)',
      tier: 'balanced' as const,
      supportsVision: true,
    },
    {
      id: 'o3-mini',
      label: 'o3-mini (Reasoning)',
      tier: 'reasoning' as const,
      supportsVision: false,
    },
  ];
  readonly capabilities = {
    streaming: true,
    structuredJson: true,
    visionMultimodal: true,
    audioInput: false,
  };

  isConfigured(): boolean {
    const val = process.env.OPENAI_API_KEY?.trim();
    return Boolean(val && val.length > 10 && val !== 'MY_OPENAI_API_KEY');
  }

  supportsVisionForModel(model: string): boolean {
    const descriptor = this.supportedModels.find((m) => m.id === model);
    if (!descriptor) return false;
    return Boolean(descriptor.supportsVision);
  }

  async healthCheck(model: string): Promise<AiHealthResult> {
    const started = Date.now();
    if (!this.isConfigured()) {
      return {
        ok: false,
        providerId: this.providerId,
        model,
        latencyMs: 0,
        message: 'OPENAI_API_KEY is not configured in server environment variables.',
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const targetModel = model || 'gpt-4o-mini';
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.OPENAI_API_KEY!.trim()}`,
        },
        body: JSON.stringify({
          model: targetModel,
          messages: [{ role: 'user', content: 'Reply with OK.' }],
          max_tokens: 8,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as OpenAiChatResponse;
      const latencyMs = Date.now() - started;

      if (!resp.ok) {
        return {
          ok: false,
          providerId: this.providerId,
          model: targetModel,
          latencyMs,
          message: sanitizeAiErrorMessage(
            data.error?.message || `OpenAI returned HTTP ${resp.status}.`,
          ),
        };
      }

      return {
        ok: true,
        providerId: this.providerId,
        model: targetModel,
        latencyMs,
        message: `Verified via OpenAI API (${targetModel}).`,
      };
    } catch (error) {
      return {
        ok: false,
        providerId: this.providerId,
        model,
        latencyMs: Date.now() - started,
        message: sanitizeAiErrorMessage(
          error instanceof Error ? error.message : 'OpenAI connection check failed.',
        ),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async generate(req: AiGenerationRequest, model: string): Promise<AiGenerationResponse> {
    if (!this.isConfigured()) {
      throw new AiConfigurationError(
        'OPENAI_API_KEY is not configured in server environment variables.',
      );
    }
    const targetModel = model || 'gpt-4o-mini';
    if (req.image && !this.supportsVisionForModel(targetModel)) {
      throw new AiUnsupportedCapabilityError(
        `OpenAI model "${targetModel}" does not support image analysis. Select a vision-capable model such as gpt-4o or gpt-4o-mini.`,
      );
    }

    const started = Date.now();
    const timeoutMs = req.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const userContent = req.image
      ? [
          { type: 'text', text: req.prompt },
          {
            type: 'image_url',
            image_url: {
              url: `data:${req.image.mimeType};base64,${req.image.dataBase64}`,
            },
          },
        ]
      : req.prompt;

    const payload: Record<string, unknown> = {
      model: targetModel,
      messages: [
        { role: 'system', content: req.systemInstruction },
        { role: 'user', content: userContent },
      ],
    };

    if (req.responseFormat === 'json') {
      payload.response_format = { type: 'json_object' };
    }

    try {
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.OPENAI_API_KEY!.trim()}`,
        },
        body: JSON.stringify(payload),
      });

      const data = (await resp.json().catch(() => ({}))) as OpenAiChatResponse;
      const latencyMs = Date.now() - started;

      if (!resp.ok) {
        const retryHeader = resp.headers.get('retry-after');
        const retrySec = retryHeader && /^\d+$/.test(retryHeader) ? Number(retryHeader) : 30;
        if (resp.status === 429) {
          throw new AiRateLimitError(
            'OpenAI rate limit reached. Please wait a moment and try again.',
            retrySec,
          );
        }
        if (resp.status === 401 || resp.status === 403) {
          throw new AiConfigurationError(
            'OpenAI authentication failed. Verify OPENAI_API_KEY on the server.',
          );
        }
        throw new AiProviderUnavailableError(
          sanitizeAiErrorMessage(
            data.error?.message || `OpenAI API failed with HTTP ${resp.status}.`,
          ),
        );
      }

      const text = data.choices?.[0]?.message?.content?.trim() ?? '';
      const inputTokens = data.usage?.prompt_tokens ?? 0;
      const outputTokens = data.usage?.completion_tokens ?? 0;
      const totalTokens = data.usage?.total_tokens ?? inputTokens + outputTokens;

      return {
        providerId: this.providerId,
        model: targetModel,
        text,
        usage: { inputTokens, outputTokens, totalTokens },
        latencyMs,
        finishReason: text ? 'stop' : 'error',
      };
    } catch (error) {
      if ((error as { name?: string })?.name === 'AbortError') {
        throw new AiTimeoutError(`OpenAI request timed out after ${Math.round(timeoutMs / 1000)}s.`);
      }
      throw classifyProviderError(error, this.displayName);
    } finally {
      clearTimeout(timer);
    }
  }
}
