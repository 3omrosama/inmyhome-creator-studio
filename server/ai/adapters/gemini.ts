import { GoogleGenAI } from '@google/genai';
import type {
  AiGenerationRequest,
  AiGenerationResponse,
  AiHealthResult,
  AiProviderAdapter,
} from '../interface.ts';

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server environment variables.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export class GeminiProviderAdapter implements AiProviderAdapter {
  readonly providerId = 'gemini' as const;
  readonly displayName = 'Google Gemini';
  readonly envVarName = 'GEMINI_API_KEY';
  readonly implementationStatus = 'implemented' as const;
  readonly supportedModels = [
    { id: 'gemini-helium', label: 'Gemini Helium (Fast & Structured)', tier: 'fast' as const },
    { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite', tier: 'fast' as const },
    { id: 'gemini-4-neon', label: 'Gemini 4 Neon (Deep Synthesis)', tier: 'reasoning' as const },
  ];
  readonly capabilities = {
    streaming: true,
    structuredJson: true,
    visionMultimodal: true,
    audioInput: true,
  };

  isConfigured(): boolean {
    const val = process.env.GEMINI_API_KEY?.trim();
    return Boolean(val && val !== 'MY_GEMINI_API_KEY');
  }

  async healthCheck(model: string): Promise<AiHealthResult> {
    const started = Date.now();
    if (!this.isConfigured()) {
      return {
        ok: false,
        providerId: this.providerId,
        model,
        latencyMs: 0,
        message: 'GEMINI_API_KEY is not configured in server environment variables.',
      };
    }

    try {
      const ai = createGeminiClient();
      const targetModel = model || 'gemini-helium';
      const interaction = await ai.interactions.create({
        model: targetModel,
        input: 'Respond with the single word OK.',
        store: false,
      });
      const latencyMs = Date.now() - started;
      const reply = interaction.output_text?.trim() || '';
      if (!reply) {
        return {
          ok: false,
          providerId: this.providerId,
          model: targetModel,
          latencyMs,
          message: 'Provider returned an empty response.',
        };
      }
      return {
        ok: true,
        providerId: this.providerId,
        model: targetModel,
        latencyMs,
        message: `Verified via Gemini Interactions API (${targetModel}).`,
      };
    } catch (error) {
      return {
        ok: false,
        providerId: this.providerId,
        model,
        latencyMs: Date.now() - started,
        message: error instanceof Error ? error.message : 'Gemini connection check failed.',
      };
    }
  }

  async generate(req: AiGenerationRequest, model: string): Promise<AiGenerationResponse> {
    const started = Date.now();
    const ai = createGeminiClient();
    const targetModel = model || 'gemini-helium';

    const interaction = await ai.interactions.create({
      model: targetModel,
      input: req.prompt,
      system_instruction: req.systemInstruction,
      store: false,
    });

    const latencyMs = Date.now() - started;
    const text = interaction.output_text?.trim() ?? '';
    const usageRaw = (interaction as unknown as {
      usage?: {
        total_input_tokens?: number;
        total_output_tokens?: number;
        total_tokens?: number;
      };
    }).usage;

    const inputTokens = usageRaw?.total_input_tokens ?? 0;
    const outputTokens = usageRaw?.total_output_tokens ?? 0;
    const totalTokens = usageRaw?.total_tokens ?? inputTokens + outputTokens;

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
