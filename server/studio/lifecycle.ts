import crypto from 'node:crypto';
import type {
  ContentStudioBriefDto,
  ContentStudioOriginDto,
  ContentStudioOutlineItemDto,
  ContentStudioSectionTypeDto,
  ContentStudioStatusDto,
  ContentStudioTaskTypeDto,
  UserRole,
} from '../types.ts';

export class ContentStudioLifecycleError extends Error {
  readonly code: string;
  readonly httpStatus: number;
  readonly details?: Record<string, unknown>;

  constructor(code: string, message: string, httpStatus = 409, details?: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.httpStatus = httpStatus;
    this.details = details;
  }
}

export const STUDIO_PIPELINE_ORDER: readonly ContentStudioTaskTypeDto[] = [
  'brief_analysis',
  'outline',
  'script',
  'hooks',
  'titles',
  'thumbnail_concepts',
  'seo',
] as const;

export const TASK_TO_SECTION_TYPE: Readonly<Record<ContentStudioTaskTypeDto, ContentStudioSectionTypeDto>> = {
  brief_analysis: 'BRIEF_ANALYSIS',
  outline: 'OUTLINE',
  script: 'SCRIPT',
  hooks: 'HOOKS',
  titles: 'TITLES',
  thumbnail_concepts: 'THUMBNAIL_CONCEPTS',
  seo: 'SEO',
};

export const SECTION_TO_TASK_TYPE: Readonly<Record<ContentStudioSectionTypeDto, ContentStudioTaskTypeDto>> = {
  BRIEF_ANALYSIS: 'brief_analysis',
  OUTLINE: 'outline',
  SCRIPT: 'script',
  HOOKS: 'hooks',
  TITLES: 'titles',
  THUMBNAIL_CONCEPTS: 'thumbnail_concepts',
  SEO: 'seo',
};

export const ALLOWED_STUDIO_TRANSITIONS: Readonly<
  Record<ContentStudioStatusDto, ReadonlySet<ContentStudioStatusDto>>
> = {
  IDEA: new Set<ContentStudioStatusDto>(['BRIEF_READY', 'GENERATING', 'DRAFT_READY', 'ARCHIVED']),
  BRIEF_READY: new Set<ContentStudioStatusDto>(['IDEA', 'GENERATING', 'DRAFT_READY', 'REFINING', 'ARCHIVED']),
  GENERATING: new Set<ContentStudioStatusDto>(['BRIEF_READY', 'DRAFT_READY', 'REFINING', 'ARCHIVED']),
  DRAFT_READY: new Set<ContentStudioStatusDto>([
    'BRIEF_READY',
    'GENERATING',
    'REFINING',
    'CONTENT_REVIEW',
    'SAVED',
    'READY_FOR_PUBLISHING',
    'ARCHIVED',
  ]),
  REFINING: new Set<ContentStudioStatusDto>([
    'GENERATING',
    'DRAFT_READY',
    'CONTENT_REVIEW',
    'SAVED',
    'READY_FOR_PUBLISHING',
    'ARCHIVED',
  ]),
  CONTENT_REVIEW: new Set<ContentStudioStatusDto>([
    'REFINING',
    'DRAFT_READY',
    'SAVED',
    'READY_FOR_PUBLISHING',
    'ARCHIVED',
  ]),
  SAVED: new Set<ContentStudioStatusDto>([
    'GENERATING',
    'REFINING',
    'CONTENT_REVIEW',
    'READY_FOR_PUBLISHING',
    'ARCHIVED',
  ]),
  READY_FOR_PUBLISHING: new Set<ContentStudioStatusDto>([
    'REFINING',
    'CONTENT_REVIEW',
    'SAVED',
    'ARCHIVED',
  ]),
  ARCHIVED: new Set<ContentStudioStatusDto>(['IDEA', 'BRIEF_READY', 'DRAFT_READY']),
};

export function canTransitionStudioStatus(
  from: ContentStudioStatusDto,
  to: ContentStudioStatusDto,
): boolean {
  if (from === to) return true;
  return Boolean(ALLOWED_STUDIO_TRANSITIONS[from]?.has(to));
}

export function assertValidStudioTransition(
  from: ContentStudioStatusDto,
  to: ContentStudioStatusDto,
): void {
  if (!canTransitionStudioStatus(from, to)) {
    throw new ContentStudioLifecycleError(
      'INVALID_STATE_TRANSITION',
      `Cannot transition content studio project from "${from}" to "${to}".`,
      409,
      { from, to },
    );
  }
}

export function isValidTaskType(raw: string): raw is ContentStudioTaskTypeDto {
  return (STUDIO_PIPELINE_ORDER as readonly string[]).includes(raw);
}

/**
 * Computes a deterministic SHA-256 content digest across title, brief, outline, and link references.
 */
export function computeStudioProjectDigest(input: {
  title: string;
  language: string;
  contentFormat: string;
  brief: ContentStudioBriefDto;
  outline: ContentStudioOutlineItemDto[] | null;
  linkedChannelId: string | null;
  linkedVideoId: string | null;
  linkedChapterDraftId: string | null;
  linkedShortsCandidateId: string | null;
  linkedMediaAssetId: string | null;
}): string {
  const canonical = {
    title: input.title.trim(),
    language: input.language,
    contentFormat: input.contentFormat,
    brief: input.brief,
    outline: input.outline ?? null,
    linkedChannelId: input.linkedChannelId,
    linkedVideoId: input.linkedVideoId,
    linkedChapterDraftId: input.linkedChapterDraftId,
    linkedShortsCandidateId: input.linkedShortsCandidateId,
    linkedMediaAssetId: input.linkedMediaAssetId,
  };
  return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

/**
 * No-silent-overwrite policy:
 * Regenerated AI variants must NEVER silently replace USER_EDITED or USER_SELECTED sections.
 * When a section is empty/absent, the first AI generation initializes it; otherwise it creates a variant
 * candidate for explicit user comparison and selection.
 */
export function shouldAutoApplyGeneratedVariant(existing: {
  origin: ContentStudioOriginDto;
} | null): boolean {
  if (!existing) return true;
  return false;
}

export type StudioPermission =
  | 'studio:read'
  | 'studio:write'
  | 'studio:generate'
  | 'studio:delete'
  | 'studio:prepare_publishing';

const STUDIO_ROLE_PERMISSIONS: Readonly<Record<UserRole, ReadonlySet<StudioPermission>>> = {
  OWNER: new Set<StudioPermission>([
    'studio:read',
    'studio:write',
    'studio:generate',
    'studio:delete',
    'studio:prepare_publishing',
  ]),
  ADMIN: new Set<StudioPermission>([
    'studio:read',
    'studio:write',
    'studio:generate',
    'studio:delete',
    'studio:prepare_publishing',
  ]),
  EDITOR: new Set<StudioPermission>([
    'studio:read',
    'studio:write',
    'studio:generate',
    'studio:prepare_publishing',
  ]),
  APPROVER: new Set<StudioPermission>(['studio:read']),
  VIEWER: new Set<StudioPermission>(['studio:read']),
};

export function assertStudioPermission(
  role: string | null | undefined,
  permission: StudioPermission,
): asserts role is UserRole {
  const allowed =
    role &&
    Object.prototype.hasOwnProperty.call(STUDIO_ROLE_PERMISSIONS, role) &&
    STUDIO_ROLE_PERMISSIONS[role as UserRole].has(permission);
  if (!allowed) {
    throw new ContentStudioLifecycleError(
      'INSUFFICIENT_PERMISSION',
      `Role "${role ?? 'UNKNOWN'}" is not permitted to perform "${permission}".`,
      403,
      { permission },
    );
  }
}
