/**
 * Hard application-level publishing execution guard for Phase 6.
 *
 * External YouTube publishing (video uploads, metadata updates, thumbnail uploads,
 * playlist mutations, and YouTube scheduled publishing) is STRICTLY DISABLED in Phase 6.
 *
 * This guard cannot be bypassed by frontend manipulation, direct API requests,
 * status mutations, schedule timestamp changes, or background queue retries.
 */

export const EXTERNAL_PUBLISHING_DISABLED_CODE = 'EXTERNAL_PUBLISHING_DISABLED' as const;

export const EXTERNAL_PUBLISHING_DISABLED_MESSAGE =
  'External YouTube publishing is disabled in this phase. No upload or remote YouTube API mutation was attempted.';

export const INTERNAL_SCHEDULE_ONLY_NOTICE =
  'Internal schedule only — no external YouTube upload will occur.';

export class ExternalPublishingDisabledError extends Error {
  readonly code = EXTERNAL_PUBLISHING_DISABLED_CODE;
  readonly httpStatus = 403;
  readonly externalPublishingState = EXTERNAL_PUBLISHING_DISABLED_CODE;
  readonly networkCallAttempted = false;

  constructor(context?: string) {
    super(
      context
        ? `${EXTERNAL_PUBLISHING_DISABLED_MESSAGE} (Blocked action: ${context})`
        : EXTERNAL_PUBLISHING_DISABLED_MESSAGE,
    );
  }
}

export function assertExternalPublishingDisabled(context?: string): never {
  throw new ExternalPublishingDisabledError(context);
}

export function isExternalPublishingEnabled(): false {
  return false;
}
