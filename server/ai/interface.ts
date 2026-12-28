import type { AiProviderId, AiTaskType, Locale } from '../types.ts';

export interface AiModelDescriptor {
  id: string;
  label: string;
  tier: 'fast' | 'reasoning' | 'balanced';
  note?: string;
  supportsVision?: boolean;
}

export interface AiProviderCapabilities {
  streaming: boolean;
  structuredJson: boolean;
  visionMultimodal: boolean;
  audioInput: boolean;
}

export interface AiImageInput {
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  dataBase64: string;
}

export interface AiGenerationRequest {
  taskType: AiTaskType;
  model?: string;
  systemInstruction: string;
  prompt: string;
  locale: Locale;
  responseFormat?: 'text' | 'json';
  jsonSchema?: Record<string, unknown>;
  image?: AiImageInput;
  timeoutMs?: number;
}

export interface AiGenerationResponse {
  providerId: AiProviderId;
  model: string;
  text: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
  latencyMs: number;
  finishReason: 'stop' | 'length' | 'error';
}

export interface AiHealthResult {
  ok: boolean;
  providerId: AiProviderId;
  model: string;
  latencyMs: number;
  message: string;
}

export interface AiProviderAdapter {
  readonly providerId: AiProviderId;
  readonly displayName: string;
  readonly envVarName: string;
  readonly implementationStatus: 'implemented' | 'planned';
  readonly supportedModels: AiModelDescriptor[];
  readonly capabilities: AiProviderCapabilities;
  isConfigured(): boolean;
  supportsVisionForModel?(model: string): boolean;
  healthCheck(model: string): Promise<AiHealthResult>;
  generate(req: AiGenerationRequest, model: string): Promise<AiGenerationResponse>;
}
