import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  ExternalLink,
  Film,
  Gauge,
  Link2,
  MessageSquareText,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Unlink,
  X,
  Youtube,
} from 'lucide-react';
import { BidiCounter } from '../components/BidiCounter';
import { TRANSLATIONS } from '../i18n/translations';
import { apiRequest, ApiError } from '../lib/api';
import type {
  Locale,
  ModuleId,
  YouTubeChannelItem,
  YouTubeConfigInfo,
  YouTubeQuotaReport,
  YouTubeSyncJobItem,
  YouTubeSyncMode,
  YouTubeSyncType,
  YouTubeVideoItem,
} from '../types/studio';

type HubTab = 'channels' | 'videos' | 'sync' | 'quota';

interface YouTubeWorkspaceViewProps {
  locale: Locale;
  oauthFeedback?: { status: 'connected' | 'error'; channels?: number; reason?: string } | null;
  onDismissOAuthFeedback?: () => void;
  onNavigate: (moduleId: ModuleId, channelId?: string) => void;
}

function formatDuration(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec)) return '—';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const YouTubeWorkspaceView: React.FC<YouTubeWorkspaceViewProps> = ({
  locale,
  oauthFeedback,
  onDismissOAuthFeedback,
  onNavigate,
}) => {
  const t = TRANSLATIONS[locale];
  const yt = t.youtube;

  const [activeTab, setActiveTab] = useState<HubTab>('channels');
  const [config, setConfig] = useState<YouTubeConfigInfo | null>(null);
  const [channels, setChannels] = useState<YouTubeChannelItem[]>([]);
  const [selectedChannelId, setSelectedChannelId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Videos state
  const [videos, setVideos] = useState<YouTubeVideoItem[]>([]);
  const [videosTotal, setVideosTotal] = useState(0);
  const [videosLoading, setVideosLoading] = useState(false);
  const [videoSearch, setVideoSearch] = useState('');
  const [videoPrivacy, setVideoPrivacy] = useState('all');
  const [videoAvailability, setVideoAvailability] = useState('all');
  const [videoSort, setVideoSort] = useState<'publishedAt' | 'views' | 'likes'>('publishedAt');
  const [activeVideo, setActiveVideo] = useState<YouTubeVideoItem | null>(null);

  // Sync state
  const [syncJobs, setSyncJobs] = useState<YouTubeSyncJobItem[]>([]);
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncType, setSyncType] = useState<YouTubeSyncType>('VIDEO_SYNC');
  const [syncMode, setSyncMode] = useState<YouTubeSyncMode>('INCREMENTAL');
  const [triggeringSync, setTriggeringSync] = useState(false);

  // Quota state
  const [quota, setQuota] = useState<YouTubeQuotaReport | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(false);

  // Disconnect confirmation modal
  const [disconnectTarget, setDisconnectTarget] = useState<YouTubeChannelItem | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);

  const fmtNum = (n: number | null) =>
    n === null ? '—' : new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : 'en-US').format(n);

  const fmtTime = (iso: string | null) => {
    if (!iso) return yt.neverSynced;
    try {
      return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  const loadCore = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cfgRes, chRes] = await Promise.all([
        apiRequest<YouTubeConfigInfo>('/api/v1/youtube/config'),
        apiRequest<{ channels: YouTubeChannelItem[] }>('/api/v1/youtube/channels'),
      ]);
      setConfig(cfgRes);
      setChannels(chRes.channels);
      setSelectedChannelId((prev) => {
        if (prev && chRes.channels.some((c) => c.id === prev)) return prev;
        return chRes.channels[0]?.id ?? '';
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load YouTube workspace.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadVideos = useCallback(async () => {
    if (!selectedChannelId) {
      setVideos([]);
      setVideosTotal(0);
      return;
    }
    setVideosLoading(true);
    try {
      const params = new URLSearchParams({
        sort: videoSort,
        limit: '50',
      });
      if (videoSearch.trim()) params.set('search', videoSearch.trim());
      if (videoPrivacy !== 'all') params.set('privacyStatus', videoPrivacy);
      if (videoAvailability !== 'all') params.set('availabilityStatus', videoAvailability);

      const res = await apiRequest<{ videos: YouTubeVideoItem[]; total: number }>(
        `/api/v1/youtube/channels/${encodeURIComponent(selectedChannelId)}/videos?${params.toString()}`,
      );
      setVideos(res.videos);
      setVideosTotal(res.total);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load videos.');
    } finally {
      setVideosLoading(false);
    }
  }, [selectedChannelId, videoSearch, videoPrivacy, videoAvailability, videoSort]);

  const loadSyncJobs = useCallback(async () => {
    setSyncLoading(true);
    try {
      const res = await apiRequest<{ jobs: YouTubeSyncJobItem[] }>(
        '/api/v1/youtube/sync/jobs?limit=50',
      );
      setSyncJobs(res.jobs);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load sync jobs.');
    } finally {
      setSyncLoading(false);
    }
  }, []);

  const loadQuota = useCallback(async () => {
    setQuotaLoading(true);
    try {
      const res = await apiRequest<{ quota: YouTubeQuotaReport }>('/api/v1/youtube/quota');
      setQuota(res.quota);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load quota report.');
    } finally {
      setQuotaLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCore();
  }, [loadCore]);

  useEffect(() => {
    if (activeTab === 'videos') void loadVideos();
    if (activeTab === 'sync') void loadSyncJobs();
    if (activeTab === 'quota') void loadQuota();
  }, [activeTab, loadVideos, loadSyncJobs, loadQuota]);

  const handleStartOAuth = async () => {
    setConnecting(true);
    setError(null);
    try {
      const res = await apiRequest<{ authorizationUrl: string }>('/api/v1/youtube/oauth/start', {
        method: 'POST',
        body: {},
      });
      window.location.assign(res.authorizationUrl);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to start Google OAuth flow.');
      setConnecting(false);
    }
  };

  const triggerSync = async (
    channelId: string,
    type: YouTubeSyncType,
    mode: YouTubeSyncMode = 'INCREMENTAL',
  ) => {
    setTriggeringSync(true);
    setError(null);
    setToast(null);
    try {
      const res = await apiRequest<{ job: YouTubeSyncJobItem; deduplicated: boolean }>(
        '/api/v1/youtube/sync/trigger',
        {
          method: 'POST',
          body: { channelId, syncType: type, mode },
        },
      );
      setToast(
        res.deduplicated
          ? `${type} already queued or running (${res.job.status}).`
          : `${type} queued (${res.job.status}).`,
      );
      if (activeTab === 'sync') {
        void loadSyncJobs();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to queue sync job.');
    } finally {
      setTriggeringSync(false);
    }
  };

  const handleRetryJob = async (jobId: string) => {
    setError(null);
    setToast(null);
    try {
      await apiRequest(`/api/v1/youtube/sync/jobs/${encodeURIComponent(jobId)}/retry`, {
        method: 'POST',
      });
      setToast('Retry sync job queued.');
      void loadSyncJobs();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to retry sync job.');
    }
  };

  const handleDisconnectConfirm = async () => {
    if (!disconnectTarget) return;
    setDisconnecting(true);
    setError(null);
    try {
      await apiRequest(
        `/api/v1/youtube/channels/${encodeURIComponent(disconnectTarget.id)}/disconnect`,
        { method: 'POST' },
      );
      setDisconnectTarget(null);
      setToast(`${disconnectTarget.title} disconnected and encrypted tokens wiped.`);
      await loadCore();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to disconnect channel.');
    } finally {
      setDisconnecting(false);
    }
  };

  const selectedChannel = channels.find((c) => c.id === selectedChannelId) ?? null;

  const statusBadge = (status: YouTubeChannelItem['connectionStatus']) => {
    if (status === 'CONNECTED') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5" />
          {yt.connectedBadge}
        </span>
      );
    }
    if (status === 'DISCONNECTED') {
      return <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{yt.disconnectedBadge}</span>;
    }
    if (status === 'TOKEN_EXPIRED') {
      return <span className="text-xs font-medium text-amber-600 dark:text-amber-400">{yt.expiredBadge}</span>;
    }
    return <span className="text-xs font-medium text-red-600 dark:text-red-400">{yt.revokedBadge}</span>;
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {yt.heading}
            </h1>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
              {yt.readOnlyBadge}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{yt.subheading}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              void loadCore();
              if (activeTab === 'videos') void loadVideos();
              if (activeTab === 'sync') void loadSyncJobs();
              if (activeTab === 'quota') void loadQuota();
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.common.refresh}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleStartOAuth()}
            disabled={connecting || !config?.configured}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 disabled:cursor-not-allowed text-white cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>{connecting ? yt.connecting : yt.connectBtn}</span>
          </button>
        </div>
      </div>

      {/* OAuth Callback Feedback Banner */}
      {oauthFeedback && (
        <div
          className={`p-4 rounded-xl border flex items-start justify-between gap-3 text-sm ${
            oauthFeedback.status === 'connected'
              ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
              : 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-200'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {oauthFeedback.status === 'connected' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <div>
              {oauthFeedback.status === 'connected'
                ? `${yt.oauthConnectedBanner}${oauthFeedback.channels !== undefined ? ` (${oauthFeedback.channels})` : ''}`
                : `${yt.oauthErrorBanner}${oauthFeedback.reason ? ` (${oauthFeedback.reason})` : ''}`}
            </div>
          </div>
          {onDismissOAuthFeedback && (
            <button
              type="button"
              onClick={onDismissOAuthFeedback}
              className="p-1 hover:opacity-75 cursor-pointer"
              aria-label={yt.close}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* OAuth Not Configured Notice */}
      {config && !config.configured && (
        <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 flex items-start gap-3">
          <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs leading-relaxed text-amber-900 dark:text-amber-200 space-y-1">
            <div className="font-semibold">{yt.oauthNotConfiguredTitle}</div>
            <p>{yt.oauthNotConfiguredBody}</p>
            <div className="pt-2 grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {(
                [
                  { key: 'YOUTUBE_CLIENT_ID', present: config.clientIdPresent },
                  { key: 'YOUTUBE_CLIENT_SECRET', present: config.clientSecretPresent },
                  { key: 'YOUTUBE_REDIRECT_URI', present: config.redirectUriPresent },
                ] as const
              ).map((item) => (
                <div
                  key={item.key}
                  className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-1.5 rounded-lg bg-amber-100/70 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-900/60"
                >
                  <span dir="ltr" className="font-mono break-all">
                    {item.key}
                  </span>
                  <span className="font-medium shrink-0">
                    {item.present ? t.common.configured : t.common.notConfigured}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="px-4 py-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {toast && (
        <div className="px-4 py-3 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-sm text-emerald-700 dark:text-emerald-300">
          {toast}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="border-b border-slate-200 dark:border-slate-800 flex items-center gap-1 overflow-x-auto">
        {(
          [
            { id: 'channels', label: yt.tabConnections, icon: Youtube },
            { id: 'videos', label: yt.tabVideos, icon: Film },
            { id: 'sync', label: yt.tabSync, icon: Clock },
            { id: 'quota', label: yt.tabQuota, icon: Gauge },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'border-[#2563EB] text-[#2563EB] dark:text-[#60A5FA]'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: CHANNELS */}
      {activeTab === 'channels' && (
        <div className="space-y-6">
          {channels.length === 0 ? (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
              <Youtube className="w-8 h-8 mx-auto text-slate-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {yt.noChannelsTitle}
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
                {yt.noChannelsBody}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
              <div className="xl:col-span-2 space-y-4">
                {channels.map((ch) => {
                  const isSelected = ch.id === selectedChannelId;
                  const isConnected = ch.connectionStatus === 'CONNECTED';
                  return (
                    <div
                      key={ch.id}
                      onClick={() => setSelectedChannelId(ch.id)}
                      className={`bg-white dark:bg-[#111827] border rounded-xl p-5 transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-[#2563EB] dark:border-[#3B82F6]'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div className="flex items-start gap-3.5 min-w-0">
                          {ch.thumbnailUrl ? (
                            <img
                              src={ch.thumbnailUrl}
                              alt={ch.title}
                              className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                              <Youtube className="w-5 h-5 text-slate-400" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {ch.title}
                              </h3>
                              {statusBadge(ch.connectionStatus)}
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                              {ch.handle || ch.youtubeChannelId} · {ch.accountEmail}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigate('channel-analytics', ch.id);
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <BarChart3 className="w-3.5 h-3.5" />
                            <span>{yt.openAnalytics}</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigate('comments-intelligence', ch.id);
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <MessageSquareText className="w-3.5 h-3.5" />
                            <span>{yt.openComments}</span>
                          </button>
                        </div>
                      </div>

                      <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        <div>
                          <div className="text-slate-500 dark:text-slate-400">{yt.subscribers}</div>
                          <div className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                            {ch.hiddenSubscriberCount ? yt.hiddenSubscribers : fmtNum(ch.subscriberCount)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500 dark:text-slate-400">{yt.views}</div>
                          <div className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                            {fmtNum(ch.viewCount)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500 dark:text-slate-400">{yt.videosCount}</div>
                          <div className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                            {fmtNum(ch.videoCount)}
                            {ch.syncedVideosCount !== undefined && (
                              <span className="text-slate-400 font-normal"> ({fmtNum(ch.syncedVideosCount)})</span>
                            )}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500 dark:text-slate-400">{yt.lastSync}</div>
                          <div className="mt-1 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {fmtTime(ch.lastSuccessfulSyncAt)}
                          </div>
                        </div>
                      </div>

                      {isConnected && (
                        <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={triggeringSync}
                              onClick={(e) => {
                                e.stopPropagation();
                                void triggerSync(ch.id, 'CHANNEL_SYNC', 'INCREMENTAL');
                              }}
                              className="px-2.5 py-1.5 text-xs font-medium rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                            >
                              {yt.syncChannel}
                            </button>
                            <button
                              type="button"
                              disabled={triggeringSync}
                              onClick={(e) => {
                                e.stopPropagation();
                                void triggerSync(ch.id, 'VIDEO_SYNC', 'INCREMENTAL');
                              }}
                              className="px-2.5 py-1.5 text-xs font-medium rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                            >
                              {yt.syncVideosIncremental}
                            </button>
                            <button
                              type="button"
                              disabled={triggeringSync}
                              onClick={(e) => {
                                e.stopPropagation();
                                void triggerSync(ch.id, 'ANALYTICS_SYNC', 'INCREMENTAL');
                              }}
                              className="px-2.5 py-1.5 text-xs font-medium rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                            >
                              {yt.syncAnalytics}
                            </button>
                            <button
                              type="button"
                              disabled={triggeringSync}
                              onClick={(e) => {
                                e.stopPropagation();
                                void triggerSync(ch.id, 'COMMENTS_SYNC', 'INCREMENTAL');
                              }}
                              className="px-2.5 py-1.5 text-xs font-medium rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                            >
                              {yt.syncComments}
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDisconnectTarget(ch);
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                          >
                            <Unlink className="w-3.5 h-3.5" />
                            <span>{yt.disconnectBtn}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Channel Detail Sidebar */}
              {selectedChannel && (
                <aside className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 h-fit">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {yt.channelDetails}
                  </h2>
                  {selectedChannel.description && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-4">
                      {selectedChannel.description}
                    </p>
                  )}
                  <dl className="space-y-3 text-xs border-t border-slate-200 dark:border-slate-800 pt-3">
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">{yt.accountEmail}</dt>
                      <dd className="mt-0.5 font-mono text-slate-900 dark:text-slate-100 break-all">
                        {selectedChannel.accountEmail}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">YouTube Channel ID</dt>
                      <dd className="mt-0.5 font-mono text-slate-900 dark:text-slate-100">
                        {selectedChannel.youtubeChannelId}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">{yt.uploadsPlaylist}</dt>
                      <dd className="mt-0.5 font-mono text-slate-900 dark:text-slate-100">
                        {selectedChannel.uploadsPlaylistId || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">{yt.grantedScopes}</dt>
                      <dd className="mt-1 space-y-1">
                        {selectedChannel.grantedScopes.map((scope) => (
                          <div
                            key={scope}
                            className="font-mono text-[11px] text-slate-600 dark:text-slate-400 break-all"
                          >
                            {scope}
                          </div>
                        ))}
                      </dd>
                    </div>
                  </dl>
                </aside>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: VIDEOS */}
      {activeTab === 'videos' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center gap-3">
            {channels.length > 0 && (
              <select
                value={selectedChannelId}
                onChange={(e) => setSelectedChannelId(e.target.value)}
                className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
              >
                {channels.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.title}
                  </option>
                ))}
              </select>
            )}

            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={videoSearch}
                onChange={(e) => setVideoSearch(e.target.value)}
                placeholder={yt.searchVideosPlaceholder}
                className="w-full ps-9 pe-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
              />
            </div>

            <select
              value={videoPrivacy}
              onChange={(e) => setVideoPrivacy(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
            >
              <option value="all">{yt.allPrivacy}</option>
              <option value="public">Public</option>
              <option value="unlisted">Unlisted</option>
              <option value="private">Private</option>
            </select>

            <select
              value={videoAvailability}
              onChange={(e) => setVideoAvailability(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
            >
              <option value="all">{yt.allAvailability}</option>
              <option value="AVAILABLE">{yt.availabilityStatuses.AVAILABLE ?? 'Available'}</option>
              <option value="UNAVAILABLE">{yt.availabilityStatuses.UNAVAILABLE ?? 'Unavailable'}</option>
              <option value="DELETED">{yt.availabilityStatuses.DELETED ?? 'Deleted'}</option>
            </select>

            <select
              value={videoSort}
              onChange={(e) => setVideoSort(e.target.value as 'publishedAt' | 'views' | 'likes')}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
            >
              <option value="publishedAt">{yt.sortNewest}</option>
              <option value="views">{yt.sortViews}</option>
              <option value="likes">{yt.sortLikes}</option>
            </select>
          </div>

          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {videosLoading ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                {t.common.loading}
              </div>
            ) : videos.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                {channels.length === 0 ? yt.noChannelsForVideos : yt.noVideosYet}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-3 px-4 font-medium text-start">
                        {yt.tabVideos} ({fmtNum(videosTotal)})
                      </th>
                      <th className="py-3 px-4 font-medium text-start">{yt.publishedAt}</th>
                      <th className="py-3 px-4 font-medium text-start">{yt.duration}</th>
                      <th className="py-3 px-4 font-medium text-end">{yt.views}</th>
                      <th className="py-3 px-4 font-medium text-end">Likes</th>
                      <th className="py-3 px-4 font-medium text-end">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {videos.map((v) => (
                      <tr
                        key={v.id}
                        onClick={() => setActiveVideo(v)}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3 min-w-[240px]">
                            {v.thumbnailUrl ? (
                              <img
                                src={v.thumbnailUrl}
                                alt={v.title}
                                className="w-16 h-9 rounded object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                              />
                            ) : (
                              <div className="w-16 h-9 rounded bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                                <Film className="w-4 h-4 text-slate-400" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-medium text-slate-900 dark:text-slate-100 line-clamp-1">
                                {v.title}
                              </div>
                              <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                {v.youtubeVideoId} {v.privacyStatus ? `· ${v.privacyStatus}` : ''}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {v.publishedAt ? v.publishedAt.slice(0, 10) : '—'}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {formatDuration(v.durationSec)}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-end text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {fmtNum(v.viewCount)}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-end text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {fmtNum(v.likeCount)}
                        </td>
                        <td className="py-3 px-4 text-end whitespace-nowrap">
                          <span
                            className={`text-[11px] font-medium ${
                              v.availabilityStatus === 'AVAILABLE'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {yt.availabilityStatuses[v.availabilityStatus] ?? v.availabilityStatus}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SYNC CENTER */}
      {activeTab === 'sync' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {yt.triggerSyncTitle}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {yt.syncCenterSubtitle}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  {yt.selectChannel}
                </label>
                <select
                  value={selectedChannelId}
                  onChange={(e) => setSelectedChannelId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
                >
                  {channels.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.title} ({yt.connectionStatuses[ch.connectionStatus] ?? ch.connectionStatus})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  {yt.selectSyncType}
                </label>
                <select
                  value={syncType}
                  onChange={(e) => setSyncType(e.target.value as YouTubeSyncType)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
                >
                  <option value="CHANNEL_SYNC">{yt.syncTypes.CHANNEL_SYNC ?? 'Channel Metadata'}</option>
                  <option value="VIDEO_SYNC">{yt.syncTypes.VIDEO_SYNC ?? 'Videos Library'}</option>
                  <option value="ANALYTICS_SYNC">{yt.syncTypes.ANALYTICS_SYNC ?? 'Channel Analytics'}</option>
                  <option value="COMMENTS_SYNC">{yt.syncTypes.COMMENTS_SYNC ?? 'Comments'}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  {yt.selectSyncMode}
                </label>
                <select
                  value={syncMode}
                  onChange={(e) => setSyncMode(e.target.value as YouTubeSyncMode)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
                >
                  <option value="INCREMENTAL">{yt.syncModes.INCREMENTAL ?? 'Incremental'}</option>
                  <option value="INITIAL">{yt.syncModes.INITIAL ?? 'Full Initial'}</option>
                  <option value="MANUAL">{yt.syncModes.MANUAL ?? 'Manual'}</option>
                </select>
              </div>

              <button
                type="button"
                disabled={triggeringSync || !selectedChannelId}
                onClick={() => void triggerSync(selectedChannelId, syncType, syncMode)}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white cursor-pointer"
              >
                {yt.runSyncBtn}
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {yt.syncCenterTitle}
              </h3>
              {syncLoading && (
                <span className="text-xs text-slate-500 dark:text-slate-400">{t.common.loading}</span>
              )}
            </div>

            {syncJobs.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                {yt.noSyncJobs}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-2.5 px-4 font-medium text-start">{yt.colJobType}</th>
                      <th className="py-2.5 px-4 font-medium text-start">{yt.colChannel}</th>
                      <th className="py-2.5 px-4 font-medium text-start">{yt.colMode}</th>
                      <th className="py-2.5 px-4 font-medium text-start">{yt.colJobStatus}</th>
                      <th className="py-2.5 px-4 font-medium text-end">{yt.colProcessed}</th>
                      <th className="py-2.5 px-4 font-medium text-end">{yt.colQuotaUsed}</th>
                      <th className="py-2.5 px-4 font-medium text-end">{yt.colUpdated}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {syncJobs.map((job) => (
                      <tr key={job.id}>
                        <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {yt.syncTypes[job.syncType] ?? job.syncType}
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                          {job.channelTitle || job.channelId || '—'}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                          {yt.syncModes[job.mode] ?? job.mode}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-medium ${
                                job.status === 'COMPLETED'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : job.status === 'FAILED'
                                    ? 'text-red-600 dark:text-red-400'
                                    : job.status === 'DEFERRED_QUOTA'
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-[#2563EB] dark:text-[#60A5FA]'
                              }`}
                            >
                              {yt.syncStatuses[job.status] ?? job.status}
                            </span>
                            {(job.status === 'FAILED' || job.status === 'DEFERRED_QUOTA') && (
                              <button
                                type="button"
                                onClick={() => void handleRetryJob(job.id)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>{yt.retryJob}</span>
                              </button>
                            )}
                          </div>
                          {job.errorMessageSafe && (
                            <div className="mt-1 text-[11px] text-red-600 dark:text-red-400 max-w-md">
                              {job.errorMessageSafe}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-end text-slate-700 dark:text-slate-300">
                          {fmtNum(job.itemsProcessed)}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-end text-slate-700 dark:text-slate-300">
                          {fmtNum(job.quotaUnitsUsed)}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-end text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {fmtTime(job.updatedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: QUOTA MONITOR */}
      {activeTab === 'quota' && (
        <div className="space-y-6">
          {quotaLoading && !quota ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              {t.common.loading}
            </div>
          ) : quota ? (
            <>
              {quota.hardStopReached && (
                <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{yt.quotaHardStopAlert}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {(() => {
                  const consumedPct = Math.min(
                    100,
                    Math.round((quota.usedUnits / Math.max(quota.dailyLimit, 1)) * 100),
                  );
                  return (
                    <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                      <div className="text-xs text-slate-500 dark:text-slate-400">{yt.quotaUsedToday}</div>
                      <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        <BidiCounter
                          current={fmtNum(quota.usedUnits)}
                          total={fmtNum(quota.dailyLimit)}
                          separator=" / "
                        />
                      </div>
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        <bdi dir="ltr" className="font-mono tabular-nums">
                          {consumedPct}%
                        </bdi>{' '}
                        {yt.quotaConsumedPctLabel}
                      </div>
                      <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full ${quota.hardStopReached ? 'bg-amber-500' : 'bg-[#2563EB]'}`}
                          style={{
                            width: `${consumedPct}%`,
                          }}
                        />
                      </div>
                    </div>
                  );
                })()}

                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">{yt.quotaHardStopCap}</div>
                  <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {fmtNum(quota.effectiveCap)}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    <bdi dir="ltr" className="font-mono tabular-nums">
                      {quota.hardStopPct}%
                    </bdi>{' '}
                    {yt.quotaCapOfPoolLabel}
                  </div>
                  <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-mono tabular-nums font-medium">
                      {fmtNum(quota.remainingBeforeHardStop)}
                    </span>{' '}
                    {yt.quotaUnitsLeftBeforeStop}
                  </div>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">{yt.quotaDatePacific}</div>
                  <div className="mt-2 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {quota.quotaDatePacific}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    America/Los_Angeles
                  </div>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">{yt.quotaNextReset}</div>
                  <div className="mt-2 text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {quota.nextResetAtIso.replace('T', ' ').slice(0, 19)}Z
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {yt.quotaByOperation}
                  </h3>
                  {quota.byOperation.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {yt.noQuotaUsageToday}
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                      {quota.byOperation.map((op) => (
                        <div
                          key={op.operationName}
                          className="py-2.5 flex items-center justify-between gap-4"
                        >
                          <span className="font-mono text-slate-900 dark:text-slate-100">
                            {op.operationName}
                          </span>
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {fmtNum(op.calls)} calls · {fmtNum(op.units)} units
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {yt.quotaRecentFailures}
                  </h3>
                  {quota.recentFailures.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t.common.noDataYet}
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                      {quota.recentFailures.map((f) => (
                        <div key={f.id} className="py-2.5 flex items-center justify-between gap-3">
                          <div>
                            <div className="font-mono text-slate-900 dark:text-slate-100">
                              {f.operationName} · {f.status}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {f.errorReason || `HTTP ${f.httpStatus ?? '—'}`}
                            </div>
                          </div>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {fmtTime(f.createdAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* Video Detail Modal */}
      {activeVideo && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {activeVideo.title}
                </h2>
                <div className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400">
                  {activeVideo.youtubeVideoId} · {activeVideo.privacyStatus || '—'} ·{' '}
                  {yt.availabilityStatuses[activeVideo.availabilityStatus] ??
                    activeVideo.availabilityStatus}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveVideo(null)}
                className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                aria-label={yt.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {activeVideo.thumbnailUrl && (
              <img
                src={activeVideo.thumbnailUrl}
                alt={activeVideo.title}
                className="w-full max-h-64 object-cover rounded-lg border border-slate-200 dark:border-slate-800"
              />
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs border-y border-slate-200 dark:border-slate-800 py-3">
              <div>
                <div className="text-slate-500 dark:text-slate-400">{yt.views}</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {fmtNum(activeVideo.viewCount)}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Likes</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {fmtNum(activeVideo.likeCount)}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">{yt.openComments}</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {fmtNum(activeVideo.commentCount)}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">{yt.duration}</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatDuration(activeVideo.durationSec)}
                </div>
              </div>
            </div>

            {activeVideo.description && (
              <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto">
                {activeVideo.description}
              </p>
            )}

            <div className="flex items-center justify-between pt-2">
              <a
                href={`https://www.youtube.com/watch?v=${encodeURIComponent(activeVideo.youtubeVideoId)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>YouTube</span>
              </a>
              <button
                type="button"
                onClick={() => setActiveVideo(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {yt.close}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Disconnect Confirmation Modal */}
      {disconnectTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {yt.disconnectConfirmTitle}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {yt.disconnectConfirmBody}
            </p>
            <div className="text-xs font-mono text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 px-3 py-2 rounded-lg">
              {disconnectTarget.title} ({disconnectTarget.youtubeChannelId})
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDisconnectTarget(null)}
                disabled={disconnecting}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {yt.cancel}
              </button>
              <button
                type="button"
                onClick={() => void handleDisconnectConfirm()}
                disabled={disconnecting}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-red-600 hover:bg-red-700 text-white disabled:opacity-50 cursor-pointer"
              >
                {yt.confirmDisconnect}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
