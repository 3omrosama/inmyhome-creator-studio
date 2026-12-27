import type { AiProviderId, AiTaskType, Locale } from '../types.ts';

export interface AiModelDescriptor {
  id: string;
  label: string;
  tier: 'fast' | 'reasoning' | 'balanced';
  note?: string;
}

export interface AiProviderCapabilities {
  streaming: boolean;
  structuredJson: boolean;
  visionMultimodal: boolean;
  audioInput: boolean;
}

export interface AiGenerationRequest {
  taskType: AiTaskType;
  model?: string;
  systemInstruction: string;
  prompt: string;
  locale: Locale;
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
  healthCheck(model: string): Promise<AiHealthResult>;
  generate(req: AiGenerationRequest, model: string): Promise<AiGenerationResponse>;
}
