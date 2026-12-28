export type YouTubeErrorCategory =
  | 'config_missing'
  | 'oauth_invalid_state'
  | 'oauth_denied'
  | 'oauth_exchange_failed'
  | 'token_revoked'
  | 'token_refresh_failed'
  | 'quota_exceeded'
  | 'rate_limited'
  | 'unauthorized_scope'
  | 'comments_disabled'
  | 'not_found'
  | 'bad_request'
  | 'upstream_transient'
  | 'network_error'
  | 'unknown';

export class YouTubeBaseError extends Error {
  readonly code: string;
  readonly category: YouTubeErrorCategory;
  readonly httpStatus: number;
  readonly retryable: boolean;

  constructor(params: {
    message: string;
    code: string;
    category: YouTubeErrorCategory;
    httpStatus?: number;
    retryable?: boolean;
  }) {
    super(params.message);
    this.name = new.target.name;
    this.code = params.code;
    this.category = params.category;
    this.httpStatus = params.httpStatus ?? 500;
    this.retryable = params.retryable ?? false;
  }
}

export class YouTubeConfigError extends YouTubeBaseError {
  constructor(message = 'YouTube OAuth credentials are not configured on the server.') {
    super({
      message,
      code: 'YOUTUBE_OAUTH_NOT_CONFIGURED',
      category: 'config_missing',
      httpStatus: 503,
      retryable: false,
    });
  }
}

export class YouTubeOAuthError extends YouTubeBaseError {
  constructor(
    code: string,
    message: string,
    category: YouTubeErrorCategory = 'oauth_exchange_failed',
    httpStatus = 400,
  ) {
    super({ message, code, category, httpStatus, retryable: false });
  }
}

export class YouTubeTokenRevokedError extends YouTubeBaseError {
  readonly accountId: string;

  constructor(accountId: string, message = 'YouTube authorization was revoked or expired. Reconnect the channel.') {
    super({
      message,
      code: 'YOUTUBE_TOKEN_REVOKED',
      category: 'token_revoked',
      httpStatus: 401,
      retryable: false,
    });
    this.accountId = accountId;
  }
}

export class YouTubeQuotaExhaustedError extends YouTubeBaseError {
  readonly remainingUnits: number;
  readonly requiredUnits: number;
  readonly resetAtIso: string;

  constructor(params: {
    remainingUnits: number;
    requiredUnits: number;
    resetAtIso: string;
    message?: string;
  }) {
    super({
      message:
        params.message ??
        'YouTube API daily quota threshold reached. Operation deferred until next Pacific Time quota reset.',
      code: 'YOUTUBE_QUOTA_EXCEEDED',
      category: 'quota_exceeded',
      httpStatus: 429,
      retryable: false, // Defer rather than hot-retry
    });
    this.remainingUnits = params.remainingUnits;
    this.requiredUnits = params.requiredUnits;
    this.resetAtIso = params.resetAtIso;
  }
}

export class YouTubeRateLimitError extends YouTubeBaseError {
  readonly retryAfterSeconds?: number;

  constructor(message = 'YouTube API rate limit exceeded. Retrying with backoff.', retryAfterSeconds?: number) {
    super({
      message,
      code: 'YOUTUBE_RATE_LIMITED',
      category: 'rate_limited',
      httpStatus: 429,
      retryable: true,
    });
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class YouTubeApiError extends YouTubeBaseError {
  readonly googleReason?: string;

  constructor(params: {
    message: string;
    code: string;
    category: YouTubeErrorCategory;
    httpStatus: number;
    retryable: boolean;
    googleReason?: string;
  }) {
    super(params);
    this.googleReason = params.googleReason;
  }
}

/**
 * Classifies Google/YouTube API error payloads into typed, retry-aware, credential-free errors.
 */
export function classifyGoogleApiError(params: {
  httpStatus: number;
  googleReason?: string;
  googleErrorCode?: string;
  contextLabel?: string;
}): YouTubeBaseError {
  const reason = (params.googleReason || '').trim();
  const reasonLower = reason.toLowerCase();
  const label = params.contextLabel || 'YouTube API request';

  if (
    reasonLower === 'quotaexceeded' ||
    reasonLower === 'dailylimitexceeded' ||
    reasonLower === 'dailylimitexceededunreg'
  ) {
    return new YouTubeQuotaExhaustedError({
      remainingUnits: 0,
      requiredUnits: 1,
      resetAtIso: new Date(Date.now() + 3600_000).toISOString(),
      message: `${label} rejected by YouTube due to daily quota exhaustion.`,
    });
  }

  if (
    params.httpStatus === 429 ||
    reasonLower === 'ratelimitexceeded' ||
    reasonLower === 'userratelimitexceeded' ||
    reasonLower === 'sharingratelimitexceeded'
  ) {
    return new YouTubeRateLimitError(`${label} hit YouTube rate limits.`);
  }

  if (reasonLower === 'commentsdisabled') {
    return new YouTubeApiError({
      message: 'Comments are disabled on this video.',
      code: 'YOUTUBE_COMMENTS_DISABLED',
      category: 'comments_disabled',
      httpStatus: 403,
      retryable: false,
      googleReason: reason,
    });
  }

  if (
    params.httpStatus === 403 &&
    (reasonLower === 'forbidden' ||
      reasonLower === 'insufficientpermissions' ||
      reasonLower === 'accessnotconfigured')
  ) {
    return new YouTubeApiError({
      message: `${label} is not authorized for the current OAuth scope or API configuration.`,
      code: 'YOUTUBE_UNAUTHORIZED_SCOPE',
      category: 'unauthorized_scope',
      httpStatus: 403,
      retryable: false,
      googleReason: reason,
    });
  }

  if (params.httpStatus === 404 || reasonLower === 'notfound' || reasonLower === 'videonotfound' || reasonLower === 'playlistnotfound') {
    return new YouTubeApiError({
      message: `${label} target resource was not found or is no longer available.`,
      code: 'YOUTUBE_NOT_FOUND',
      category: 'not_found',
      httpStatus: 404,
      retryable: false,
      googleReason: reason,
    });
  }

  if (params.httpStatus === 401) {
    return new YouTubeApiError({
      message: 'YouTube access token rejected by upstream API.',
      code: 'YOUTUBE_UNAUTHORIZED',
      category: 'token_revoked',
      httpStatus: 401,
      retryable: false,
      googleReason: reason,
    });
  }

  if (params.httpStatus >= 500 && params.httpStatus <= 599) {
    return new YouTubeApiError({
      message: `${label} encountered a temporary YouTube service error (HTTP ${params.httpStatus}).`,
      code: 'YOUTUBE_UPSTREAM_TRANSIENT',
      category: 'upstream_transient',
      httpStatus: params.httpStatus,
      retryable: true,
      googleReason: reason,
    });
  }

  if (params.httpStatus >= 400 && params.httpStatus < 500) {
    return new YouTubeApiError({
      message: `${label} failed with HTTP ${params.httpStatus}.`,
      code: 'YOUTUBE_BAD_REQUEST',
      category: 'bad_request',
      httpStatus: params.httpStatus,
      retryable: false,
      googleReason: reason,
    });
  }

  return new YouTubeApiError({
    message: `${label} failed due to an unexpected upstream response.`,
    code: 'YOUTUBE_UNKNOWN_ERROR',
    category: 'unknown',
    httpStatus: params.httpStatus || 502,
    retryable: false,
    googleReason: reason,
  });
}

/**
 * Extracts a safe, credential-free diagnostic summary for database/UI storage and logs.
 * Never returns raw tokens, Authorization headers, client secrets, or raw stack traces.
 */
export function toSafeYouTubeErrorInfo(error: unknown): {
  category: YouTubeErrorCategory;
  code: string;
  safeMessage: string;
  retryable: boolean;
} {
  if (error instanceof YouTubeBaseError) {
    return {
      category: error.category,
      code: error.code,
      safeMessage: error.message,
      retryable: error.retryable,
    };
  }

  return {
    category: 'network_error',
    code: 'YOUTUBE_INTERNAL_ERROR',
    safeMessage: 'YouTube integration operation failed due to an internal or network error.',
    retryable: true,
  };
}
