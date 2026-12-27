import type {
  AiGenerationRequest,
  AiGenerationResponse,
  AiHealthResult,
  AiProviderAdapter,
} from '../interface.ts';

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
  error?: { message?: string };
}

export class OpenAiProviderAdapter implements AiProviderAdapter {
  readonly providerId = 'openai' as const;
  readonly displayName = 'OpenAI';
  readonly envVarName = 'OPENAI_API_KEY';
  readonly implementationStatus = 'implemented' as const;
  readonly supportedModels = [
    { id: 'gpt-4o-mini', label: 'GPT-4o Mini (Fast & Cost-Efficient)', tier: 'fast' as const },
    { id: 'gpt-4o', label: 'GPT-4o (Balanced Multimodal)', tier: 'balanced' as const },
    { id: 'o3-mini', label: 'o3-mini (Reasoning)', tier: 'reasoning' as const },
  ];
  readonly capabilities = {
    streaming: true,
    structuredJson: true,
    visionMultimodal: true,
    audioInput: false,
  };

  isConfigured(): boolean {
    const val = process.env.OPENAI_API_KEY?.trim();
    return Boolean(val && val.length > 10);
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

    try {
      const targetModel = model || 'gpt-4o-mini';
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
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
      const data = (await resp.json()) as OpenAiChatResponse;
      const latencyMs = Date.now() - started;

      if (!resp.ok) {
        return {
          ok: false,
          providerId: this.providerId,
          model: targetModel,
          latencyMs,
          message: data.error?.message || `OpenAI returned HTTP ${resp.status}.`,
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
        message: error instanceof Error ? error.message : 'OpenAI connection check failed.',
      };
    }
  }

  async generate(req: AiGenerationRequest, model: string): Promise<AiGenerationResponse> {
    if (!this.isConfigured()) {
      throw new Error('OPENAI_API_KEY is not configured in server environment variables.');
    }
    const started = Date.now();
    const targetModel = model || 'gpt-4o-mini';

    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.OPENAI_API_KEY!.trim()}`,
      },
      body: JSON.stringify({
        model: targetModel,
        messages: [
          { role: 'system', content: req.systemInstruction },
          { role: 'user', content: req.prompt },
        ],
      }),
    });

    const data = (await resp.json()) as OpenAiChatResponse;
    const latencyMs = Date.now() - started;

    if (!resp.ok) {
      throw new Error(data.error?.message || `OpenAI API failed with HTTP ${resp.status}.`);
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
  }
}
