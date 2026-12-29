import { useCallback, useEffect, useState } from 'react';
import { AuthGate } from './components/AuthGate';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import {
  extractNestedIdFromPath,
  getPathForModule,
  resolveAnalyticsSubViewFromPath,
  resolveModuleFromPath,
  resolvePhase5TargetFromPath,
  resolvePhase6TargetFromPath,
  resolveStudioProjectIdFromPath,
  type AnalyticsSubView,
} from './config/routes';
import { TRANSLATIONS } from './i18n/translations';
import { apiRequest, setSessionToken } from './lib/api';
import type {
  AuthStatusResponse,
  Locale,
  ModuleId,
  SessionUser,
  ThemeMode,
  WorkspaceSettings,
} from './types/studio';
import { AiHistoryView } from './views/AiHistoryView';
import { AiProviderSettingsView } from './views/AiProviderSettingsView';
import { ApplicationSettingsView } from './views/ApplicationSettingsView';
import { AudienceRetentionView } from './views/AudienceRetentionView';
import { ChannelAnalyticsView } from './views/ChannelAnalyticsView';
import { ChaptersGeneratorView } from './views/ChaptersGeneratorView';
import { CommentsView } from './views/CommentsView';
import { CompetitorIntelligenceView } from './views/CompetitorIntelligenceView';
import { DashboardView } from './views/DashboardView';
import { DraftLibraryView } from './views/DraftLibraryView';
import { HookLabView } from './views/HookLabView';
import { PlannedModuleView } from './views/PlannedModuleView';
import { ScriptWriterView } from './views/ScriptWriterView';
import { SeoStudioView } from './views/SeoStudioView';
import { ShortsDiscoveryView } from './views/ShortsDiscoveryView';
import { TitleThumbnailLabView } from './views/TitleThumbnailLabView';
import { VideoProcessingView } from './views/VideoProcessingView';
import { YouTubeWorkspaceView } from './views/YouTubeWorkspaceView';
import { PublishingWorkspaceView } from './views/PublishingWorkspaceView';
import { ApprovalCenterView } from './views/ApprovalCenterView';
import { PublishingCalendarView } from './views/PublishingCalendarView';
import { ContentStudioView } from './views/ContentStudioView';
import { ToolkitView } from './views/ToolkitView';

const UI_THEME_PREF_KEY = 'nds_ui_theme';
const UI_LOCALE_PREF_KEY = 'nds_ui_locale';

function readInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(UI_THEME_PREF_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage restriction
  }
  return 'dark';
}

function readInitialLocale(): Locale {
  try {
    const saved = window.localStorage.getItem(UI_LOCALE_PREF_KEY);
    if (saved === 'ar' || saved === 'en') return saved;
  } catch {
    // Ignore storage restriction
  }
  return 'en';
}

function readInitialModule(): ModuleId {
  try {
    return resolveModuleFromPath(window.location.pathname);
  } catch {
    return 'dashboard';
  }
}

function readInitialDraftId(): string | null {
  try {
    return (
      extractNestedIdFromPath(window.location.pathname, '/content/drafts') ||
      extractNestedIdFromPath(window.location.pathname, '/ai/script-writer')
    );
  } catch {
    return null;
  }
}

function readInitialAnalyticsState(): { subView: AnalyticsSubView; videoId: string | null } {
  try {
    return resolveAnalyticsSubViewFromPath(window.location.pathname);
  } catch {
    return { subView: 'overview', videoId: null };
  }
}

function readInitialRetentionVideoId(): string | null {
  try {
    return extractNestedIdFromPath(window.location.pathname, '/analytics/retention');
  } catch {
    return null;
  }
}

function readInitialCompetitorId(): string | null {
  try {
    return extractNestedIdFromPath(window.location.pathname, '/intelligence/competitors');
  } catch {
    return null;
  }
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [locale, setLocale] = useState<Locale>(readInitialLocale);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [workspaceName, setWorkspaceName] = useState('NDS Creator Studio');
  const [activeModule, setActiveModule] = useState<ModuleId>(readInitialModule);
  const [focusedChannelId, setFocusedChannelId] = useState<string | undefined>(undefined);
  const [focusedDraftId, setFocusedDraftId] = useState<string | null>(readInitialDraftId);
  const initialAnalytics = readInitialAnalyticsState();
  const initialPhase5 = resolvePhase5TargetFromPath(
    typeof window !== 'undefined' ? window.location.pathname : '/',
  );
  const [analyticsSubView, setAnalyticsSubView] = useState<AnalyticsSubView>(
    initialAnalytics.subView,
  );
  const [focusedVideoId, setFocusedVideoId] = useState<string | null>(
    initialAnalytics.videoId ??
      readInitialRetentionVideoId() ??
      initialPhase5.chaptersVideoId ??
      initialPhase5.shortsVideoId,
  );
  const [focusedMediaAssetId, setFocusedMediaAssetId] = useState<string | null>(
    initialPhase5.mediaAssetId,
  );
  const [focusedMediaTab, setFocusedMediaTab] = useState<'library' | 'jobs'>(
    initialPhase5.mediaTab,
  );
  const [focusedCompetitorId, setFocusedCompetitorId] = useState<string | null>(
    readInitialCompetitorId,
  );
  const initialPhase6 = resolvePhase6TargetFromPath(
    typeof window !== 'undefined' ? window.location.pathname : '/',
  );
  const [focusedPackageId, setFocusedPackageId] = useState<string | null>(
    initialPhase6.packageId,
  );
  const [focusedOpenPreflight, setFocusedOpenPreflight] = useState<boolean>(
    initialPhase6.openPreflight,
  );
  const [focusedStudioProjectId, setFocusedStudioProjectId] = useState<string | null>(() => {
    try {
      return resolveStudioProjectIdFromPath(window.location.pathname);
    } catch {
      return null;
    }
  });
  const [oauthFeedback, setOauthFeedback] = useState<{
    status: 'connected' | 'error';
    channels?: number;
    reason?: string;
  } | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);

  // Inspect OAuth callback redirect parameters once on mount and clean URL
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const moduleParam = params.get('module');
      const oauthParam = params.get('oauth');
      if (moduleParam === 'youtube-accounts') {
        setActiveModule('youtube-accounts');
      }
      if (oauthParam === 'connected' || oauthParam === 'error') {
        const chRaw = params.get('channels');
        setOauthFeedback({
          status: oauthParam,
          channels: chRaw !== null && /^\d+$/.test(chRaw) ? Number(chRaw) : undefined,
          reason: params.get('reason') || undefined,
        });
        const cleanTarget =
          moduleParam === 'youtube-accounts'
            ? getPathForModule('youtube-accounts')
            : window.location.pathname;
        window.history.replaceState({}, '', cleanTarget);
      }
    } catch {
      // Ignore URL parsing errors
    }
  }, []);

  // Synchronize SPA navigation with browser Back / Forward buttons
  useEffect(() => {
    const handlePopState = () => {
      try {
        setActiveModule(resolveModuleFromPath(window.location.pathname));
        setFocusedDraftId(readInitialDraftId());
        const nextAn = readInitialAnalyticsState();
        const nextP5 = resolvePhase5TargetFromPath(window.location.pathname);
        setAnalyticsSubView(nextAn.subView);
        setFocusedVideoId(
          nextAn.videoId ??
            readInitialRetentionVideoId() ??
            nextP5.chaptersVideoId ??
            nextP5.shortsVideoId,
        );
        setFocusedMediaAssetId(nextP5.mediaAssetId);
        setFocusedMediaTab(nextP5.mediaTab);
        setFocusedCompetitorId(readInitialCompetitorId());
        const nextP6 = resolvePhase6TargetFromPath(window.location.pathname);
        setFocusedPackageId(nextP6.packageId);
        setFocusedOpenPreflight(nextP6.openPreflight);
        setFocusedStudioProjectId(resolveStudioProjectIdFromPath(window.location.pathname));
      } catch {
        // Ignore history navigation errors
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Sync HTML attributes for Tailwind v4 dark mode and full RTL/LTR direction
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(UI_THEME_PREF_KEY, theme);
    } catch {
      // Ignore storage restriction
    }
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = locale;
    root.dir = locale === 'ar' ? 'rtl' : 'ltr';
    try {
      window.localStorage.setItem(UI_LOCALE_PREF_KEY, locale);
    } catch {
      // Ignore storage restriction
    }
  }, [locale]);

  const fetchAuthStatus = useCallback(async () => {
    setBootError(null);
    try {
      const status = await apiRequest<AuthStatusResponse>('/api/v1/auth/status', {
        skipAuth: true,
      });
      setAuthStatus(status);
      // Attempt silent cookie-backed session restoration (survives refreshes & server restarts)
      try {
        const me = await apiRequest<{ user: SessionUser }>('/api/v1/auth/me');
        setUser(me.user);
      } catch {
        setUser(null);
      }
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'Unable to reach NDS Creator Studio API.');
    }
  }, []);

  useEffect(() => {
    void fetchAuthStatus();
  }, [fetchAuthStatus]);

  const handleAuthenticated = (token: string, authedUser: SessionUser, csrfToken?: string) => {
    setSessionToken(token, csrfToken);
    setUser(authedUser);
  };

  const handleSignOut = async () => {
    try {
      await apiRequest('/api/v1/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless of network state
    } finally {
      setSessionToken(null);
      setUser(null);
      void fetchAuthStatus();
    }
  };

  const handleSettingsSaved = (saved: WorkspaceSettings) => {
    setWorkspaceName(saved.workspaceName);
  };

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  const toggleLocale = () => setLocale((prev) => (prev === 'en' ? 'ar' : 'en'));

  if (bootError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[#F8FAFC] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC]">
        <div className="max-w-md w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h1 className="text-lg font-semibold">NDS Creator Studio</h1>
          <p className="text-sm text-red-600 dark:text-red-400">{bootError}</p>
          <button
            type="button"
            onClick={() => void fetchAuthStatus()}
            className="px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  if (!authStatus) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1120] text-sm text-slate-500 dark:text-slate-400">
        Initializing NDS Creator Studio...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGate
        authStatus={authStatus}
        locale={locale}
        theme={theme}
        onToggleLocale={toggleLocale}
        onToggleTheme={toggleTheme}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const handleNavigate = (
    moduleId: ModuleId,
    arg?:
      | string
      | {
          channelId?: string;
          draftId?: string;
          videoId?: string;
          assetId?: string;
          competitorId?: string;
          packageId?: string;
          studioProjectId?: string;
          analyticsSubView?: AnalyticsSubView;
        },
  ) => {
    let nextDraftId: string | null = null;
    let nextVideoId: string | null = null;
    let nextAssetId: string | null = null;
    let nextCompetitorId: string | null = null;
    let nextPackageId: string | null = null;
    let nextStudioProjectId: string | null = null;
    let nextAnalyticsSubView: AnalyticsSubView = 'overview';

    if (typeof arg === 'string') {
      if (arg) setFocusedChannelId(arg);
    } else if (arg) {
      if (arg.channelId) setFocusedChannelId(arg.channelId);
      if (arg.draftId) nextDraftId = arg.draftId;
      if (arg.videoId) nextVideoId = arg.videoId;
      if (arg.assetId) nextAssetId = arg.assetId;
      if (arg.competitorId) nextCompetitorId = arg.competitorId;
      if (arg.packageId) nextPackageId = arg.packageId;
      if (arg.studioProjectId) nextStudioProjectId = arg.studioProjectId;
      if (arg.analyticsSubView) nextAnalyticsSubView = arg.analyticsSubView;
    }

    setFocusedDraftId(nextDraftId);
    setFocusedVideoId(nextVideoId);
    setFocusedMediaAssetId(nextAssetId);
    setFocusedCompetitorId(nextCompetitorId);
    setFocusedPackageId(nextPackageId);
    setFocusedStudioProjectId(nextStudioProjectId);
    setFocusedOpenPreflight(false);
    setAnalyticsSubView(nextAnalyticsSubView);
    setActiveModule(moduleId);

    try {
      const basePath = getPathForModule(moduleId);
      let targetPath = basePath;
      if (nextDraftId && (moduleId === 'draft-library' || moduleId === 'script-writer')) {
        targetPath = `${basePath}/${encodeURIComponent(nextDraftId)}`;
      } else if (moduleId === 'channel-analytics') {
        if (nextAnalyticsSubView === 'video-detail' && nextVideoId) {
          targetPath = `/analytics/videos/${encodeURIComponent(nextVideoId)}`;
        } else if (nextAnalyticsSubView === 'videos') {
          targetPath = '/analytics/videos';
        } else {
          targetPath = '/analytics/overview';
        }
      } else if (moduleId === 'audience-retention' && nextVideoId) {
        targetPath = `/analytics/retention/${encodeURIComponent(nextVideoId)}`;
      } else if (moduleId === 'competitor-intelligence' && nextCompetitorId) {
        targetPath = `/intelligence/competitors/${encodeURIComponent(nextCompetitorId)}`;
      } else if (moduleId === 'video-processing' && nextAssetId) {
        targetPath = `/media/assets/${encodeURIComponent(nextAssetId)}`;
      } else if (moduleId === 'chapters-generator' && nextVideoId) {
        targetPath = `/studio/chapters/${encodeURIComponent(nextVideoId)}`;
      } else if (moduleId === 'shorts-discovery' && nextVideoId) {
        targetPath = `/studio/shorts/${encodeURIComponent(nextVideoId)}`;
      } else if (moduleId === 'publishing-workflow' && nextPackageId) {
        targetPath = `/publishing/packages/${encodeURIComponent(nextPackageId)}`;
      } else if (moduleId === 'approval-management' && nextPackageId) {
        targetPath = `/publishing/approvals/${encodeURIComponent(nextPackageId)}`;
      } else if (moduleId === 'ai-content-studio' && nextStudioProjectId) {
        targetPath = `/studio/content/${encodeURIComponent(nextStudioProjectId)}`;
      }
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
    } catch {
      // Ignore History API restriction
    }
  };

  const t = TRANSLATIONS[locale];

  const renderActiveModule = () => {
    switch (activeModule) {
      case 'dashboard':
        return <DashboardView locale={locale} onNavigate={handleNavigate} />;
      case 'youtube-accounts':
        return (
          <YouTubeWorkspaceView
            locale={locale}
            oauthFeedback={oauthFeedback}
            onDismissOAuthFeedback={() => setOauthFeedback(null)}
            onNavigate={handleNavigate}
          />
        );
      case 'ai-content-studio':
        return (
          <ContentStudioView
            locale={locale}
            initialProjectId={focusedStudioProjectId}
            onNavigate={handleNavigate}
          />
        );
      case 'script-writer':
        return (
          <ScriptWriterView
            t={t}
            locale={locale}
            initialDraftId={focusedDraftId}
            onNavigate={handleNavigate}
          />
        );
      case 'hook-generator':
        return <HookLabView t={t} locale={locale} onNavigate={handleNavigate} />;
      case 'title-thumbnail':
        return <TitleThumbnailLabView t={t} locale={locale} onNavigate={handleNavigate} />;
      case 'seo-assistant':
        return <SeoStudioView t={t} locale={locale} onNavigate={handleNavigate} />;
      case 'draft-library':
        return (
          <DraftLibraryView
            t={t}
            locale={locale}
            initialDraftId={focusedDraftId}
            onNavigate={handleNavigate}
          />
        );
      case 'ai-history':
        return <AiHistoryView t={t} locale={locale} onNavigate={handleNavigate} />;
      case 'channel-analytics':
        return (
          <ChannelAnalyticsView
            locale={locale}
            initialChannelId={focusedChannelId}
            initialSubView={analyticsSubView}
            initialVideoId={focusedVideoId}
            onNavigate={handleNavigate}
          />
        );
      case 'audience-retention':
        return (
          <AudienceRetentionView
            locale={locale}
            initialChannelId={focusedChannelId}
            initialVideoId={focusedVideoId}
            onNavigate={handleNavigate}
          />
        );
      case 'comments-intelligence':
        return (
          <CommentsView
            locale={locale}
            initialChannelId={focusedChannelId}
            onNavigate={handleNavigate}
          />
        );
      case 'competitor-intelligence':
        return (
          <CompetitorIntelligenceView
            locale={locale}
            initialCompetitorId={focusedCompetitorId}
            onNavigate={handleNavigate}
          />
        );
      case 'video-processing':
        return (
          <VideoProcessingView
            locale={locale}
            initialAssetId={focusedMediaAssetId}
            initialTab={focusedMediaTab}
            onNavigate={handleNavigate}
          />
        );
      case 'chapters-generator':
        return (
          <ChaptersGeneratorView
            locale={locale}
            initialVideoId={focusedVideoId}
          />
        );
      case 'shorts-discovery':
        return (
          <ShortsDiscoveryView
            locale={locale}
            initialVideoId={focusedVideoId}
          />
        );
      case 'publishing-workflow':
        return (
          <PublishingWorkspaceView
            locale={locale}
            initialPackageId={focusedPackageId}
            initialOpenPreflight={focusedOpenPreflight}
            onNavigate={handleNavigate}
          />
        );
      case 'approval-management':
        return (
          <ApprovalCenterView
            locale={locale}
            initialPackageId={focusedPackageId}
          />
        );
      case 'content-calendar':
        return <PublishingCalendarView locale={locale} />;
      case 'ai-provider-settings':
        return <AiProviderSettingsView locale={locale} />;
      case 'application-settings':
        return (
          <ApplicationSettingsView locale={locale} onSettingsSaved={handleSettingsSaved} />
        );
      case 'toolkit':
        return <ToolkitView locale={locale} onNavigate={handleNavigate} />;
      default:
        return (
          <PlannedModuleView
            moduleId={activeModule}
            locale={locale}
            onNavigate={handleNavigate}
          />
        );
    }
  };

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC]">
      <Sidebar
        activeModule={activeModule}
        locale={locale}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileNavOpen}
        workspaceName={workspaceName}
        onSelectModule={(id) => handleNavigate(id)}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeModule={activeModule}
          locale={locale}
          theme={theme}
          user={user}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onToggleLocale={toggleLocale}
          onToggleTheme={toggleTheme}
          onSignOut={() => void handleSignOut()}
        />

        <main className="flex-1 overflow-y-auto p-5 lg:p-8">
          <div className="max-w-[1360px] mx-auto">{renderActiveModule()}</div>
        </main>
      </div>
    </div>
  );
}
