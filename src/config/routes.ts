import type { ModuleId } from '../types/studio';

export const MODULE_PATHS: Record<ModuleId, string> = {
  dashboard: '/',
  'youtube-accounts': '/youtube',
  'ai-content-studio': '/studio/content',
  'script-writer': '/ai/script-writer',
  'hook-generator': '/ai/hook-lab',
  'title-thumbnail': '/ai/title-thumbnail',
  'seo-assistant': '/ai/seo-studio',
  'ai-history': '/ai/history',
  'draft-library': '/content/drafts',
  'channel-analytics': '/analytics/overview',
  'audience-retention': '/analytics/retention',
  'competitor-intelligence': '/intelligence/competitors',
  'content-calendar': '/production/calendar',
  'comments-intelligence': '/intelligence/comments',
  'video-processing': '/production/video-processing',
  'shorts-discovery': '/production/shorts',
  'chapters-generator': '/production/chapters',
  'publishing-workflow': '/governance/publishing',
  'approval-management': '/governance/approvals',
  'ai-provider-settings': '/settings/ai',
  'application-settings': '/settings/app',
  toolkit: '/toolkit',
};

const PATH_TO_MODULE = new Map<string, ModuleId>(
  (Object.entries(MODULE_PATHS) as Array<[ModuleId, string]>).map(([mod, path]) => [path, mod]),
);

// Aliases for clean backwards compatibility and intuitive deep links
const EXTRA_ALIASES: Record<string, ModuleId> = {
  '/dashboard': 'dashboard',
  '/youtube/channels': 'youtube-accounts',
  '/youtube/accounts': 'youtube-accounts',
  '/ai/scripts': 'script-writer',
  '/ai/hooks': 'hook-generator',
  '/ai/seo': 'seo-assistant',
  '/drafts': 'draft-library',
  '/analytics': 'channel-analytics',
  '/analytics/videos': 'channel-analytics',
  '/comments': 'comments-intelligence',
  '/settings': 'application-settings',
  // Phase 5 aliases
  '/media': 'video-processing',
  '/media/processing': 'video-processing',
  '/studio/chapters': 'chapters-generator',
  '/studio/shorts': 'shorts-discovery',
  // Phase 6 aliases
  '/publishing': 'publishing-workflow',
  '/publishing/packages': 'publishing-workflow',
  '/publishing/approvals': 'approval-management',
  '/publishing/calendar': 'content-calendar',
  '/publishing/preflight': 'publishing-workflow',
  // Phase 7 aliases
  '/ai/studio': 'ai-content-studio',
  '/studio': 'ai-content-studio',
};

export function normalizePathname(pathname: string): string {
  const clean = pathname.split('?')[0].split('#')[0].trim();
  if (!clean || clean === '/') return '/';
  return clean.replace(/\/+$/, '') || '/';
}

export function getPathForModule(moduleId: ModuleId): string {
  return MODULE_PATHS[moduleId] ?? '/';
}

export function resolveModuleFromPath(pathname: string): ModuleId {
  const normalized = normalizePathname(pathname);
  const exact = PATH_TO_MODULE.get(normalized);
  if (exact) return exact;

  const alias = EXTRA_ALIASES[normalized];
  if (alias) return alias;

  // Nested Phase 3 routes
  if (normalized.startsWith('/content/drafts/')) {
    return 'draft-library';
  }
  if (normalized.startsWith('/ai/script-writer/')) {
    return 'script-writer';
  }
  if (normalized.startsWith('/ai/history/')) {
    return 'ai-history';
  }

  // Nested Phase 4 routes
  if (normalized.startsWith('/analytics/videos/')) {
    return 'channel-analytics';
  }
  if (normalized.startsWith('/analytics/retention/')) {
    return 'audience-retention';
  }
  if (normalized.startsWith('/intelligence/competitors/')) {
    return 'competitor-intelligence';
  }

  // Nested Phase 5 routes
  if (
    normalized.startsWith('/media/assets/') ||
    normalized.startsWith('/production/video-processing/')
  ) {
    return 'video-processing';
  }
  if (
    normalized.startsWith('/studio/chapters/') ||
    normalized.startsWith('/production/chapters/')
  ) {
    return 'chapters-generator';
  }
  if (
    normalized.startsWith('/studio/shorts/') ||
    normalized.startsWith('/production/shorts/')
  ) {
    return 'shorts-discovery';
  }

  // Nested Phase 6 routes
  if (
    normalized.startsWith('/publishing/packages/') ||
    normalized.startsWith('/publishing/preflight/') ||
    normalized.startsWith('/governance/publishing/')
  ) {
    return 'publishing-workflow';
  }
  if (
    normalized.startsWith('/publishing/approvals/') ||
    normalized.startsWith('/governance/approvals/')
  ) {
    return 'approval-management';
  }

  // Nested Phase 7 routes
  if (
    normalized.startsWith('/studio/content/') ||
    normalized.startsWith('/ai/studio/')
  ) {
    return 'ai-content-studio';
  }

  return 'dashboard';
}

export function extractNestedIdFromPath(pathname: string, prefix: string): string | null {
  const normalized = normalizePathname(pathname);
  if (!normalized.startsWith(`${prefix}/`)) return null;
  const rest = normalized.slice(prefix.length + 1);
  if (!rest || rest.includes('/')) return null;
  return decodeURIComponent(rest);
}

export type AnalyticsSubView = 'overview' | 'videos' | 'video-detail';

export function resolveAnalyticsSubViewFromPath(pathname: string): {
  subView: AnalyticsSubView;
  videoId: string | null;
} {
  const normalized = normalizePathname(pathname);
  const videoId = extractNestedIdFromPath(normalized, '/analytics/videos');
  if (videoId) {
    return { subView: 'video-detail', videoId };
  }
  if (normalized === '/analytics/videos') {
    return { subView: 'videos', videoId: null };
  }
  return { subView: 'overview', videoId: null };
}

export function resolvePhase5TargetFromPath(pathname: string): {
  mediaAssetId: string | null;
  mediaTab: 'library' | 'jobs';
  chaptersVideoId: string | null;
  shortsVideoId: string | null;
} {
  const normalized = normalizePathname(pathname);
  const mediaAssetId =
    extractNestedIdFromPath(normalized, '/media/assets') ||
    extractNestedIdFromPath(normalized, '/production/video-processing');
  const mediaTab: 'library' | 'jobs' =
    normalized === '/media/processing' ? 'jobs' : 'library';
  const chaptersVideoId =
    extractNestedIdFromPath(normalized, '/studio/chapters') ||
    extractNestedIdFromPath(normalized, '/production/chapters');
  const shortsVideoId =
    extractNestedIdFromPath(normalized, '/studio/shorts') ||
    extractNestedIdFromPath(normalized, '/production/shorts');
  return { mediaAssetId, mediaTab, chaptersVideoId, shortsVideoId };
}

export function resolvePhase6TargetFromPath(pathname: string): {
  packageId: string | null;
  openPreflight: boolean;
} {
  const normalized = normalizePathname(pathname);
  const preflightPackageId = extractNestedIdFromPath(normalized, '/publishing/preflight');
  if (preflightPackageId) {
    return { packageId: preflightPackageId, openPreflight: true };
  }
  const packageId =
    extractNestedIdFromPath(normalized, '/publishing/packages') ||
    extractNestedIdFromPath(normalized, '/governance/publishing') ||
    extractNestedIdFromPath(normalized, '/publishing/approvals') ||
    extractNestedIdFromPath(normalized, '/governance/approvals');
  return { packageId, openPreflight: false };
}

export function resolveStudioProjectIdFromPath(pathname: string): string | null {
  const normalized = normalizePathname(pathname);
  return (
    extractNestedIdFromPath(normalized, '/studio/content') ||
    extractNestedIdFromPath(normalized, '/ai/studio')
  );
}

