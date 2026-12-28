import type { AiProviderId } from '../types.ts';

export type AiErrorCategory =
  | 'configuration_missing'
  | 'provider_disabled'
  | 'provider_unavailable'
  | 'provider_rate_limited'
  | 'provider_timeout'
  | 'unsupported_capability'
  | 'malformed_output'
  | 'invalid_input'
  | 'media_too_large'
  | 'unsupported_media_type'
  | 'unknown';

export class AiGatewayError extends Error {
  readonly status: number;
  readonly code: string;
  readonly category: AiErrorCategory;
  readonly retryAfterSeconds?: number;

  constructor(params: {
    message: string;
    status: number;
    code: string;
    category: AiErrorCategory;
    retryAfterSeconds?: number;
  }) {
    super(params.message);
    this.name = 'AiGatewayError';
    this.status = params.status;
    this.code = params.code;
    this.category = params.category;
    this.retryAfterSeconds = params.retryAfterSeconds;
  }
}

export class AiConfigurationError extends AiGatewayError {
  constructor(message: string) {
    super({
      message,
      status: 503,
      code: 'AI_PROVIDER_NOT_CONFIGURED',
      category: 'configuration_missing',
    });
    this.name = 'AiConfigurationError';
  }
}

export class AiProviderUnavailableError extends AiGatewayError {
  constructor(message = 'AI provider is temporarily unavailable. Please try again shortly.') {
    super({
      message,
      status: 503,
      code: 'AI_PROVIDER_UNAVAILABLE',
      category: 'provider_unavailable',
    });
    this.name = 'AiProviderUnavailableError';
  }
}

export class AiRateLimitError extends AiGatewayError {
  constructor(
    message = 'AI provider rate limit reached. Please wait a moment and try again.',
    retryAfterSeconds = 30,
  ) {
    super({
      message,
      status: 429,
      code: 'AI_RATE_LIMITED',
      category: 'provider_rate_limited',
      retryAfterSeconds,
    });
    this.name = 'AiRateLimitError';
  }
}

export class AiTimeoutError extends AiGatewayError {
  constructor(message = 'AI provider request timed out before completing generation.') {
    super({
      message,
      status: 503,
      code: 'AI_PROVIDER_TIMEOUT',
      category: 'provider_timeout',
    });
    this.name = 'AiTimeoutError';
  }
}

export class AiUnsupportedCapabilityError extends AiGatewayError {
  constructor(
    message = 'The selected AI provider or model does not support this capability (such as image analysis).',
    status = 503,
  ) {
    super({
      message,
      status,
      code: 'AI_CAPABILITY_UNSUPPORTED',
      category: 'unsupported_capability',
    });
    this.name = 'AiUnsupportedCapabilityError';
  }
}

export class AiMalformedOutputError extends AiGatewayError {
  constructor(
    message = 'AI provider returned an invalid or incomplete structured response. Please retry.',
  ) {
    super({
      message,
      status: 502,
      code: 'AI_MALFORMED_OUTPUT',
      category: 'malformed_output',
    });
    this.name = 'AiMalformedOutputError';
  }
}

/**
 * Strips potential API keys, bearer tokens, or internal stack noise from error messages
 * before persisting to PostgreSQL or returning to clients.
 */
export function sanitizeAiErrorMessage(raw: string): string {
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(/sk-[A-Za-z0-9_-]{10,}/g, '[REDACTED_KEY]')
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED_KEY]')
    .replace(/ya29\.[0-9A-Za-z._-]+/g, '[REDACTED_TOKEN]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 320);
}

/**
 * Normalizes arbitrary upstream SDK/HTTP errors into safe, typed AiGatewayError instances.
 */
export function classifyProviderError(error: unknown, providerDisplayName: string): AiGatewayError {
  if (error instanceof AiGatewayError) {
    return error;
  }

  const record = (error && typeof error === 'object' ? error : {}) as {
    name?: string;
    message?: string;
    status?: number;
    statusCode?: number;
    code?: string | number;
  };
  const status = typeof record.status === 'number'
    ? record.status
    : typeof record.statusCode === 'number'
      ? record.statusCode
      : undefined;
  const rawMessage = typeof record.message === 'string' ? record.message : '';
  const lower = rawMessage.toLowerCase();

  if (
    record.name === 'AbortError' ||
    record.code === 'ETIMEDOUT' ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('aborted')
  ) {
    return new AiTimeoutError(`${providerDisplayName} timed out while generating a response.`);
  }

  if (
    status === 429 ||
    lower.includes('429') ||
    lower.includes('rate limit') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota')
  ) {
    return new AiRateLimitError(`${providerDisplayName} rate limit reached. Please retry shortly.`);
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('invalid api key') ||
    lower.includes('incorrect api key') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthorized')
  ) {
    return new AiConfigurationError(
      `${providerDisplayName} authentication failed. Verify the server-side API key configuration.`,
    );
  }

  if (status && status >= 500) {
    return new AiProviderUnavailableError(
      `${providerDisplayName} is temporarily unavailable (HTTP ${status}).`,
    );
  }

  return new AiProviderUnavailableError(
    `${providerDisplayName} request failed: ${sanitizeAiErrorMessage(rawMessage || 'upstream error')}`,
  );
}

/**
 * Best-effort USD cost estimate based on published indicative per-1M token pricing.
 * Returns null when token counts are zero or model pricing is unknown.
 */
const INDICATIVE_PRICE_PER_1M: Record<string, { input: number; output: number }> = {
  'gemini-2.5-flash': { input: 0.15, output: 0.6 },
  'gemini-2.5-flash-lite': { input: 0.08, output: 0.3 },
  'gemini-2.5-pro': { input: 1.25, output: 5.0 },
  'gemini-helium': { input: 0.15, output: 0.6 },
  'gemini-3.5-flash-lite': { input: 0.08, output: 0.3 },
  'gemini-4-neon': { input: 1.25, output: 5.0 },
  'gpt-4o-mini': { input: 0.15, output: 0.6 },
  'gpt-4o': { input: 2.5, output: 10.0 },
  'o3-mini': { input: 1.1, output: 4.4 },
};

export function estimateAiCostUsd(
  _providerId: AiProviderId,
  model: string,
  inputTokens: number,
  outputTokens: number,
): number | null {
  if (inputTokens <= 0 && outputTokens <= 0) {
    return null;
  }
  const pricing = INDICATIVE_PRICE_PER_1M[model];
  if (!pricing) {
    return null;
  }
  const usd = (inputTokens / 1_000_000) * pricing.input + (outputTokens / 1_000_000) * pricing.output;
  return Number(usd.toFixed(6));
}
