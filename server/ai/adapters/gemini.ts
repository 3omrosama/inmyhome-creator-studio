import { GoogleGenAI } from '@google/genai';
import {
  AiConfigurationError,
  AiTimeoutError,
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

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new AiConfigurationError(
      'GEMINI_API_KEY is not configured in server environment variables.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new AiTimeoutError(`${label} timed out after ${Math.round(timeoutMs / 1000)}s.`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export class GeminiProviderAdapter implements AiProviderAdapter {
  readonly providerId = 'gemini' as const;
  readonly displayName = 'Google Gemini';
  readonly envVarName = 'GEMINI_API_KEY';
  readonly implementationStatus = 'implemented' as const;
  readonly supportedModels = [
    {
      id: 'gemini-helium',
      label: 'Gemini Helium (Fast & Structured)',
      tier: 'fast' as const,
      supportsVision: true,
    },
    {
      id: 'gemini-3.5-flash-lite',
      label: 'Gemini 3.5 Flash Lite',
      tier: 'fast' as const,
      supportsVision: true,
    },
    {
      id: 'gemini-4-neon',
      label: 'Gemini 4 Neon (Deep Synthesis)',
      tier: 'reasoning' as const,
      supportsVision: true,
    },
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

  supportsVisionForModel(model: string): boolean {
    const descriptor = this.supportedModels.find((m) => m.id === model);
    return descriptor ? Boolean(descriptor.supportsVision) : true;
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
      const interaction = await withTimeout(
        ai.interactions.create({
          model: targetModel,
          input: 'Respond with the single word OK.',
          store: false,
        }),
        20_000,
        this.displayName,
      );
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
        message: sanitizeAiErrorMessage(
          error instanceof Error ? error.message : 'Gemini connection check failed.',
        ),
      };
    }
  }

  async generate(req: AiGenerationRequest, model: string): Promise<AiGenerationResponse> {
    const started = Date.now();
    const ai = createGeminiClient();
    const targetModel = model || 'gemini-helium';
    const timeoutMs = req.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    const inputPayload = req.image
      ? [
          {
            type: 'image' as const,
            mime_type: req.image.mimeType,
            data: req.image.dataBase64,
          },
          {
            type: 'text' as const,
            text: req.prompt,
          },
        ]
      : req.prompt;

    const createPayload: Record<string, unknown> = {
      model: targetModel,
      input: inputPayload,
      system_instruction: req.systemInstruction,
      store: false,
    };

    if (req.responseFormat === 'json') {
      createPayload.response_format = req.jsonSchema
        ? {
            type: 'text',
            mime_type: 'application/json',
            schema: req.jsonSchema,
          }
        : {
            type: 'text',
            mime_type: 'application/json',
          };
    }

    try {
      const interaction = await withTimeout(
        ai.interactions.create(
          createPayload as unknown as Parameters<typeof ai.interactions.create>[0],
        ),
        timeoutMs,
        this.displayName,
      );

      const latencyMs = Date.now() - started;
      const text = (interaction as { output_text?: string }).output_text?.trim() ?? '';
      const usageRaw = (
        interaction as unknown as {
          usage?: {
            total_input_tokens?: number;
            total_output_tokens?: number;
            total_tokens?: number;
          };
        }
      ).usage;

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
    } catch (error) {
      throw classifyProviderError(error, this.displayName);
    }
  }
}
