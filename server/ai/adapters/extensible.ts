import type {
  AiGenerationRequest,
  AiGenerationResponse,
  AiHealthResult,
  AiProviderAdapter,
} from '../interface.ts';

function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export class AnthropicPlannedAdapter implements AiProviderAdapter {
  readonly providerId = 'anthropic' as const;
  readonly displayName = 'Anthropic Claude';
  readonly envVarName = 'ANTHROPIC_API_KEY';
  readonly implementationStatus = 'planned' as const;
  readonly supportedModels = [
    { id: 'claude-3-5-sonnet-latest', label: 'Claude 3.5 Sonnet (Planned)', tier: 'balanced' as const },
  ];
  readonly capabilities = {
    streaming: true,
    structuredJson: true,
    visionMultimodal: true,
    audioInput: false,
  };

  isConfigured(): boolean {
    return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
  }

  async healthCheck(model: string): Promise<AiHealthResult> {
    return {
      ok: false,
      providerId: this.providerId,
      model,
      latencyMs: 0,
      message: 'Anthropic adapter is registered in the provider interface and scheduled for a future phase.',
    };
  }

  async generate(_req: AiGenerationRequest, _model: string): Promise<AiGenerationResponse> {
    throw new Error('Anthropic adapter is planned for a future phase and is not enabled yet.');
  }
}

export class CustomOpenAiCompatPlannedAdapter implements AiProviderAdapter {
  readonly providerId = 'custom_openai_compat' as const;
  readonly displayName = 'Custom OpenAI-Compatible';
  readonly envVarName = 'CUSTOM_AI_BASE_URL + CUSTOM_AI_API_KEY';
  readonly implementationStatus = 'planned' as const;
  readonly supportedModels = [
    { id: 'custom-model', label: 'External Compatible Endpoint (Planned)', tier: 'balanced' as const },
  ];
  readonly capabilities = {
    streaming: true,
    structuredJson: true,
    visionMultimodal: false,
    audioInput: false,
  };

  isConfigured(): boolean {
    const url = process.env.CUSTOM_AI_BASE_URL?.trim();
    const key = process.env.CUSTOM_AI_API_KEY?.trim();
    return Boolean(url && key && isSafeExternalUrl(url));
  }

  async healthCheck(model: string): Promise<AiHealthResult> {
    return {
      ok: false,
      providerId: this.providerId,
      model,
      latencyMs: 0,
      message: 'Custom OpenAI-compatible adapter is defined in the registry and scheduled for a future phase.',
    };
  }

  async generate(_req: AiGenerationRequest, _model: string): Promise<AiGenerationResponse> {
    throw new Error('Custom OpenAI-compatible adapter is planned for a future phase.');
  }
}
