import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Clock,
  ExternalLink,
  Info,
  RefreshCw,
  Search,
  Youtube,
} from 'lucide-react';
import { AnalyticsChart } from '../components/AnalyticsChart';
import type { AnalyticsSubView } from '../config/routes';
import { TRANSLATIONS } from '../i18n/translations';
import { apiRequest, ApiError } from '../lib/api';
import type {
  AnalyticsDatePreset,
  AnalyticsMetricCard,
  AnalyticsTimeseries,
  ChannelAnalyticsOverview,
  Locale,
  ModuleId,
  VideoAnalyticsDetail,
  VideoAnalyticsListItem,
  YouTubeChannelItem,
} from '../types/studio';

interface ChannelAnalyticsViewProps {
  locale: Locale;
  initialChannelId?: string;
  initialSubView?: AnalyticsSubView;
  initialVideoId?: string | null;
  onNavigate: (
    moduleId: ModuleId,
    arg?:
      | string
      | {
          channelId?: string;
          draftId?: string;
          videoId?: string;
          competitorId?: string;
          analyticsSubView?: AnalyticsSubView;
        },
  ) => void;
}

function formatDurationSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

function defaultCustomDates(): { startDate: string; endDate: string } {
  const now = new Date();
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
  const start = new Date(end.getTime() - 27 * 86_400_000);
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  };
}

export const ChannelAnalyticsView: React.FC<ChannelAnalyticsViewProps> = ({
  locale,
  initialChannelId,
  initialSubView = 'overview',
  initialVideoId = null,
  onNavigate,
}) => {
  const t = TRANSLATIONS[locale];
  const an = t.analytics;
  const p4 = t.phase4;

  const [subView, setSubView] = useState<AnalyticsSubView>(initialSubView);
  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(initialVideoId);
  const [channels, setChannels] = useState<YouTubeChannelItem[]>([]);
  const [selectedChannelId, setSelectedChannelId] = useState(initialChannelId || '');
  const [preset, setPreset] = useState<AnalyticsDatePreset>('28d');
  const defaults = defaultCustomDates();
  const [customStart, setCustomStart] = useState(defaults.startDate);
  const [customEnd, setCustomEnd] = useState(defaults.endDate);

  const [overview, setOverview] = useState<ChannelAnalyticsOverview | null>(null);
  const [timeseries, setTimeseries] = useState<AnalyticsTimeseries | null>(null);
  const [videosList, setVideosList] = useState<VideoAnalyticsListItem[]>([]);
  const [videosTotal, setVideosTotal] = useState(0);
  const [videoSearch, setVideoSearch] = useState('');
  const [videoSortBy, setVideoSortBy] = useState('views');
  const [videoOffset, setVideoOffset] = useState(0);
  const [videoDetail, setVideoDetail] = useState<VideoAnalyticsDetail | null>(null);

  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    setSubView(initialSubView);
    if (initialVideoId) setSelectedVideoId(initialVideoId);
  }, [initialSubView, initialVideoId]);

  const fmtNum = (n: number) =>
    new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : 'en-US').format(n);

  const fmtDate = (iso: string | null) => {
    if (!iso) return '—';
    try {
      return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  const buildRangeParams = useCallback(() => {
    const params = new URLSearchParams();
    if (selectedChannelId) params.set('channelId', selectedChannelId);
    params.set('preset', preset);
    if (preset === 'custom') {
      params.set('startDate', customStart);
      params.set('endDate', customEnd);
    }
    return params;
  }, [selectedChannelId, preset, customStart, customEnd]);

  const loadChannels = useCallback(async () => {
    try {
      const res = await apiRequest<{ channels: YouTubeChannelItem[] }>('/api/v1/youtube/channels');
      setChannels(res.channels);
      setSelectedChannelId((prev) => {
        if (prev && res.channels.some((c) => c.id === prev)) return prev;
        if (initialChannelId && res.channels.some((c) => c.id === initialChannelId)) {
          return initialChannelId;
        }
        return res.channels[0]?.id ?? '';
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load YouTube channels.');
    }
  }, [initialChannelId]);

  const loadOverviewAndSeries = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = buildRangeParams();
      const [ov, ts] = await Promise.all([
        apiRequest<ChannelAnalyticsOverview>(`/api/v1/analytics/overview?${params.toString()}`),
        apiRequest<AnalyticsTimeseries>(`/api/v1/analytics/timeseries?${params.toString()}`),
      ]);
      setOverview(ov);
      setTimeseries(ts);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load channel analytics.');
    } finally {
      setLoading(false);
    }
  }, [buildRangeParams]);

  const loadVideosAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = buildRangeParams();
      params.set('sort', videoSortBy);
      params.set('order', 'desc');
      params.set('limit', '25');
      params.set('offset', String(videoOffset));
      if (videoSearch.trim()) params.set('search', videoSearch.trim());

      const res = await apiRequest<{
        videos: VideoAnalyticsListItem[];
        total: number;
      }>(`/api/v1/analytics/videos?${params.toString()}`);
      setVideosList(res.videos);
      setVideosTotal(res.total);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load video analytics.');
    } finally {
      setLoading(false);
    }
  }, [buildRangeParams, videoSortBy, videoOffset, videoSearch]);

  const loadVideoDetail = useCallback(async () => {
    if (!selectedVideoId) {
      setVideoDetail(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const params = buildRangeParams();
      params.delete('channelId');
      const detail = await apiRequest<VideoAnalyticsDetail>(
        `/api/v1/analytics/videos/${encodeURIComponent(selectedVideoId)}?${params.toString()}`,
      );
      setVideoDetail(detail);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load video analytics detail.');
    } finally {
      setLoading(false);
    }
  }, [selectedVideoId, buildRangeParams]);

  useEffect(() => {
    void loadChannels();
  }, [loadChannels]);

  useEffect(() => {
    if (subView === 'overview') {
      void loadOverviewAndSeries();
    } else if (subView === 'videos') {
      void loadVideosAnalytics();
    } else if (subView === 'video-detail') {
      void loadVideoDetail();
    }
  }, [subView, loadOverviewAndSeries, loadVideosAnalytics, loadVideoDetail]);

  const switchSubView = (next: AnalyticsSubView, videoId?: string) => {
    setSubView(next);
    if (next === 'video-detail' && videoId) {
      setSelectedVideoId(videoId);
      onNavigate('channel-analytics', {
        channelId: selectedChannelId || undefined,
        videoId,
        analyticsSubView: 'video-detail',
      });
    } else {
      setSelectedVideoId(null);
      onNavigate('channel-analytics', {
        channelId: selectedChannelId || undefined,
        analyticsSubView: next,
      });
    }
  };

  const handleTriggerAnalyticsSync = async () => {
    if (!selectedChannelId) return;
    setSyncing(true);
    setError(null);
    setToast(null);
    try {
      await apiRequest('/api/v1/youtube/sync/trigger', {
        method: 'POST',
        body: {
          channelId: selectedChannelId,
          syncType: 'ANALYTICS_SYNC',
          mode: 'MANUAL',
          ...(preset === 'custom' ? { startDate: customStart, endDate: customEnd } : {}),
        },
      });
      setToast('Analytics sync job queued.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to queue analytics sync.');
    } finally {
      setSyncing(false);
    }
  };

  const formatMetricCardValue = (card: AnalyticsMetricCard): { text: string; muted: boolean } => {
    if (card.availability === 'NOT_AUTHORIZED') {
      return { text: an.metricUnauthorized, muted: true };
    }
    if (card.availability !== 'AVAILABLE' || card.value === null) {
      return {
        text: p4.availabilityLabels[card.availability] ?? an.metricUnavailable,
        muted: true,
      };
    }
    switch (card.unit) {
      case 'seconds':
        return { text: formatDurationSec(card.value), muted: false };
      case 'percent':
        return { text: `${card.value.toFixed(1)}%`, muted: false };
      case 'usd':
        return { text: `$${card.value.toFixed(2)}`, muted: false };
      case 'count':
        return {
          text:
            card.aggregation === 'net'
              ? `${card.value > 0 ? '+' : ''}${fmtNum(card.value)}`
              : fmtNum(card.value),
          muted: false,
        };
      default:
        return { text: fmtNum(card.value), muted: false };
    }
  };

  const renderMetricCard = (label: string, card: AnalyticsMetricCard, hint?: string) => {
    const display = formatMetricCardValue(card);
    const hasPct = card.deltaPct !== null && Number.isFinite(card.deltaPct);
    const isUp = hasPct && (card.deltaPct ?? 0) > 0;
    const isDown = hasPct && (card.deltaPct ?? 0) < 0;

    return (
      <div
        key={label}
        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-2"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{label}</span>
          {card.availability !== 'AVAILABLE' && (
            <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
              {p4.availabilityLabels[card.availability] ?? card.availability}
            </span>
          )}
        </div>

        <div
          className={`text-lg font-semibold font-mono tabular-nums ${
            display.muted
              ? 'text-slate-400 dark:text-slate-500 text-sm'
              : 'text-slate-900 dark:text-slate-100'
          }`}
        >
          {display.text}
        </div>

        <div className="text-[11px] font-mono tabular-nums">
          {hasPct ? (
            <span
              className={`inline-flex items-center gap-0.5 ${
                isUp
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : isDown
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {isUp && <ArrowUpRight className="w-3 h-3" />}
              {isDown && <ArrowDownRight className="w-3 h-3" />}
              {card.deltaPct! > 0 ? '+' : ''}
              {card.deltaPct!.toFixed(1)}% {p4.analytics.previousPeriod}
            </span>
          ) : (
            <span className="text-slate-400 dark:text-slate-500">
              {card.comparisonNote ? p4.analytics.noBaseline : '—'}
            </span>
          )}
        </div>

        {hint && (
          <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">{hint}</div>
        )}
      </div>
    );
  };

  const selectedChannel = channels.find((c) => c.id === selectedChannelId) ?? null;
  const activeFreshness =
    subView === 'video-detail' ? videoDetail?.freshness : overview?.freshness;
  const activeLastSynced =
    subView === 'video-detail' ? videoDetail?.lastSyncedAt : overview?.lastSyncedAt;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {an.heading}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{an.subheading}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (subView === 'overview') void loadOverviewAndSeries();
              else if (subView === 'videos') void loadVideosAnalytics();
              else void loadVideoDetail();
            }}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.common.refresh}</span>
          </button>

          {selectedChannel?.connectionStatus === 'CONNECTED' && (
            <button
              type="button"
              onClick={() => void handleTriggerAnalyticsSync()}
              disabled={syncing}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white cursor-pointer"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>{an.syncAnalyticsNow}</span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-view Tabs + Freshness Indicator */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => switchSubView('overview')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
              subView === 'overview'
                ? 'bg-[#2563EB] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {p4.analytics.tabOverview}
          </button>
          <button
            type="button"
            onClick={() => switchSubView('videos')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
              subView === 'videos' || subView === 'video-detail'
                ? 'bg-[#2563EB] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {p4.analytics.tabVideos}
          </button>
          <button
            type="button"
            onClick={() =>
              onNavigate('audience-retention', { channelId: selectedChannelId || undefined })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Activity className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>{p4.retention.heading}</span>
          </button>
        </div>

        {activeFreshness && (
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Clock className="w-3.5 h-3.5" />
            <span>
              {p4.analytics.lastSynced}: <strong className="font-mono">{fmtDate(activeLastSynced ?? null)}</strong>
            </span>
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                activeFreshness === 'fresh'
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : activeFreshness === 'stale'
                    ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              {p4.freshnessLabels[activeFreshness] ?? activeFreshness}
            </span>
          </div>
        )}
      </div>

      {channels.length === 0 ? (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <Youtube className="w-8 h-8 mx-auto text-slate-400" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.youtube.noChannelsTitle}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {t.youtube.noChannelsBody}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('youtube-accounts')}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer"
          >
            {t.youtube.openYouTubeHub}
          </button>
        </div>
      ) : (
        <>
          {/* Channel + Date Range Controls Strip */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {an.selectChannel}:
              </label>
              <select
                value={selectedChannelId}
                onChange={(e) => {
                  setSelectedChannelId(e.target.value);
                  setVideoOffset(0);
                }}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
              >
                {channels.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.title} ({ch.connectionStatus})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: '7d', label: an.range7d },
                  { id: '28d', label: an.range28d },
                  { id: '90d', label: an.range90d },
                  { id: '365d', label: p4.analytics.range365d },
                  { id: 'custom', label: an.customRange },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setPreset(item.id);
                    setVideoOffset(0);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                    preset === item.id
                      ? 'border-[#2563EB] bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {item.label}
                </button>
              ))}

              {preset === 'custom' && (
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="px-2.5 py-1 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
                  />
                  <span className="text-xs text-slate-400">→</span>
                  <input
                    type="date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="px-2.5 py-1 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}
            </div>
          </div>

          {error && (
            <div className="px-4 py-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {toast && (
            <div className="px-4 py-3 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-sm text-emerald-700 dark:text-emerald-300">
              {toast}
            </div>
          )}

          {/* ===================== SUB-VIEW 1: OVERVIEW ===================== */}
          {subView === 'overview' && overview && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
                {renderMetricCard(an.kpiViews, overview.metrics.views)}
                {renderMetricCard(an.kpiWatchTimeMin, overview.metrics.estimatedMinutesWatched)}
                {renderMetricCard(an.kpiAvgViewDuration, overview.metrics.averageViewDurationSec)}
                {renderMetricCard(an.kpiAvgViewPct, overview.metrics.averageViewPercentage)}
                {renderMetricCard(an.kpiNetSubscribers, overview.metrics.netSubscribers)}
                {renderMetricCard(
                  an.kpiEstimatedRevenue,
                  overview.metrics.estimatedRevenueUsd,
                  overview.metrics.estimatedRevenueUsd.availability === 'NOT_AUTHORIZED'
                    ? an.metricUnauthorizedHint
                    : undefined,
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-2">
                  <Info className="w-3.5 h-3.5 shrink-0" />
                  <span>{an.dataHonestyNote}</span>
                </span>
                <span className="font-mono tabular-nums">
                  {overview.range.startDate} → {overview.range.endDate} ({overview.daysWithData}{' '}
                  {p4.analytics.daysWithData})
                </span>
              </div>

              {!timeseries || timeseries.points.length === 0 ? (
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
                  <BarChart3 className="w-7 h-7 mx-auto text-slate-400" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {an.noAnalyticsTitle}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    {an.noAnalyticsBody}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <AnalyticsChart
                    title={an.chartViewsTitle}
                    data={timeseries.points.map((d) => ({
                      label: d.metricDate,
                      value: d.views,
                    }))}
                    variant="area"
                    color="#2563EB"
                    emptyLabel={an.metricUnavailable}
                    formatValue={fmtNum}
                  />

                  <AnalyticsChart
                    title={an.chartWatchTimeTitle}
                    data={timeseries.points.map((d) => ({
                      label: d.metricDate,
                      value: d.estimatedMinutesWatched,
                    }))}
                    variant="area"
                    color="#10B981"
                    emptyLabel={an.metricUnavailable}
                    formatValue={fmtNum}
                  />

                  <div className="lg:col-span-2">
                    <AnalyticsChart
                      title={an.chartSubscribersTitle}
                      data={timeseries.points.map((d) => ({
                        label: d.metricDate,
                        value: d.subscribersGained,
                        secondaryValue: d.subscribersLost,
                      }))}
                      variant="dual-bar"
                      color="#10B981"
                      secondaryColor="#EF4444"
                      primaryLabel="+ Gained"
                      secondaryLabel="- Lost"
                      emptyLabel={an.metricUnavailable}
                      formatValue={fmtNum}
                    />
                  </div>
                </div>
              )}

              {/* Top Videos Preview */}
              <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {an.videoPerformanceTitle}
                  </h2>
                  <button
                    type="button"
                    onClick={() => switchSubView('videos')}
                    className="text-xs font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                  >
                    {p4.analytics.tabVideos} →
                  </button>
                </div>
                {overview.topVideos.length === 0 ? (
                  <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
                    {an.noVideoAnalytics}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-xs">
                      <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="py-2.5 px-4 font-medium text-start">{an.colVideo}</th>
                          <th className="py-2.5 px-4 font-medium text-end">{an.colViews}</th>
                          <th className="py-2.5 px-4 font-medium text-end">{an.colWatchMin}</th>
                          <th className="py-2.5 px-4 font-medium text-end">{an.colAvgPct}</th>
                          <th className="py-2.5 px-4 font-medium text-end">{an.colSubsDelta}</th>
                          <th className="py-2.5 px-4 font-medium text-end" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {overview.topVideos.map((vp) => (
                          <tr key={vp.videoId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                            <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 max-w-xs truncate">
                              {vp.title}
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums text-end">
                              {vp.rangeViews !== null ? fmtNum(vp.rangeViews) : an.metricUnavailable}
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums text-end">
                              {vp.estimatedMinutesWatched !== null
                                ? fmtNum(vp.estimatedMinutesWatched)
                                : an.metricUnavailable}
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums text-end">
                              {vp.averageViewPercentage !== null
                                ? `${vp.averageViewPercentage.toFixed(1)}%`
                                : an.metricUnavailable}
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums text-end">
                              {vp.netSubscribers !== null
                                ? `${vp.netSubscribers > 0 ? '+' : ''}${fmtNum(vp.netSubscribers)}`
                                : an.metricUnavailable}
                            </td>
                            <td className="py-3 px-4 text-end">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => switchSubView('video-detail', vp.videoId)}
                                  className="text-[#2563EB] dark:text-[#60A5FA] hover:underline font-medium cursor-pointer"
                                >
                                  {p4.analytics.inspectVideo}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onNavigate('audience-retention', {
                                      channelId: vp.channelId,
                                      videoId: vp.videoId,
                                    })
                                  }
                                  className="text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                                >
                                  {p4.retention.heading}
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}

          {/* ===================== SUB-VIEW 2: VIDEO ANALYTICS TABLE ===================== */}
          {subView === 'videos' && (
            <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={videoSearch}
                    onChange={(e) => {
                      setVideoSearch(e.target.value);
                      setVideoOffset(0);
                    }}
                    placeholder={p4.analytics.searchVideosPlaceholder}
                    className="w-full ps-9 pe-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={videoSortBy}
                    onChange={(e) => {
                      setVideoSortBy(e.target.value);
                      setVideoOffset(0);
                    }}
                    className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
                  >
                    <option value="views">{p4.analytics.sortViews}</option>
                    <option value="watchTime">{p4.analytics.sortWatchTime}</option>
                    <option value="avgViewPercentage">{p4.analytics.sortAvgPct}</option>
                    <option value="avgViewDuration">{p4.analytics.sortAvgDur}</option>
                    <option value="subscribers">{p4.analytics.sortSubscribers}</option>
                    <option value="publishedAt">{p4.analytics.sortPublished}</option>
                  </select>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {videosTotal} videos
                  </span>
                </div>
              </div>

              {videosList.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  {an.noVideoAnalytics}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs">
                    <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="py-2.5 px-4 font-medium text-start">{an.colVideo}</th>
                        <th className="py-2.5 px-4 font-medium text-end">{an.colViews}</th>
                        <th className="py-2.5 px-4 font-medium text-end">{an.colWatchMin}</th>
                        <th className="py-2.5 px-4 font-medium text-end">{an.colAvgDuration}</th>
                        <th className="py-2.5 px-4 font-medium text-end">{an.colAvgPct}</th>
                        <th className="py-2.5 px-4 font-medium text-end">{an.colSubsDelta}</th>
                        <th className="py-2.5 px-4 font-medium text-end">{an.colRevenue}</th>
                        <th className="py-2.5 px-4 font-medium text-end" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {videosList.map((vp) => (
                        <tr key={vp.videoId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                          <td className="py-3 px-4 max-w-xs">
                            <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                              {vp.title}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {vp.publishedAt ? vp.publishedAt.slice(0, 10) : '—'}
                              {vp.durationSec !== null ? ` · ${formatDurationSec(vp.durationSec)}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-end">
                            {vp.rangeViews !== null ? fmtNum(vp.rangeViews) : an.metricUnavailable}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-end">
                            {vp.estimatedMinutesWatched !== null
                              ? fmtNum(vp.estimatedMinutesWatched)
                              : an.metricUnavailable}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-end">
                            {vp.averageViewDurationSec !== null
                              ? formatDurationSec(vp.averageViewDurationSec)
                              : an.metricUnavailable}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-end">
                            {vp.averageViewPercentage !== null
                              ? `${vp.averageViewPercentage.toFixed(1)}%`
                              : an.metricUnavailable}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-end">
                            {vp.netSubscribers !== null
                              ? `${vp.netSubscribers > 0 ? '+' : ''}${fmtNum(vp.netSubscribers)}`
                              : an.metricUnavailable}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-end">
                            {vp.revenueAvailability === 'NOT_AUTHORIZED'
                              ? an.metricUnauthorized
                              : vp.estimatedRevenueUsd !== null
                                ? `$${vp.estimatedRevenueUsd.toFixed(2)}`
                                : an.metricUnavailable}
                          </td>
                          <td className="py-3 px-4 text-end">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => switchSubView('video-detail', vp.videoId)}
                                className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[#2563EB] dark:text-[#60A5FA] hover:bg-slate-50 dark:hover:bg-slate-800 font-medium cursor-pointer"
                              >
                                {p4.analytics.inspectVideo}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onNavigate('audience-retention', {
                                    channelId: vp.channelId,
                                    videoId: vp.videoId,
                                  })
                                }
                                className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Activity className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {videosTotal > 25 && (
                <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                  <span className="font-mono text-slate-500">
                    {videoOffset + 1}–{Math.min(videoOffset + 25, videosTotal)} / {videosTotal}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={videoOffset === 0}
                      onClick={() => setVideoOffset((o) => Math.max(0, o - 25))}
                      className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={videoOffset + 25 >= videosTotal}
                      onClick={() => setVideoOffset((o) => o + 25)}
                      className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* ===================== SUB-VIEW 3: VIDEO DETAIL DRILLDOWN ===================== */}
          {subView === 'video-detail' && videoDetail && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => switchSubView('videos')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{p4.analytics.backToVideos}</span>
                </button>

                <div className="flex items-center gap-2">
                  <a
                    href={`https://www.youtube.com/watch?v=${encodeURIComponent(videoDetail.video.youtubeVideoId)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>YouTube</span>
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate('audience-retention', {
                        channelId: videoDetail.video.channelId,
                        videoId: videoDetail.video.id,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer"
                  >
                    <Activity className="w-3.5 h-3.5" />
                    <span>{p4.analytics.viewRetention}</span>
                  </button>
                </div>
              </div>

              {/* Video Metadata Card */}
              <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row gap-4">
                {videoDetail.video.thumbnailUrl && (
                  <img
                    src={videoDetail.video.thumbnailUrl}
                    alt={videoDetail.video.title}
                    className="w-44 h-24 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                )}
                <div className="flex-1 min-w-0 space-y-2">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {videoDetail.video.title}
                  </h2>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400 font-mono">
                    <span>{videoDetail.video.channelTitle}</span>
                    <span>
                      {videoDetail.video.publishedAt ? videoDetail.video.publishedAt.slice(0, 10) : '—'}
                    </span>
                    {videoDetail.video.durationSec !== null && (
                      <span>{formatDurationSec(videoDetail.video.durationSec)}</span>
                    )}
                    <span>
                      {p4.analytics.lifetimeViews}:{' '}
                      {videoDetail.video.lifetimeViews !== null
                        ? fmtNum(videoDetail.video.lifetimeViews)
                        : an.metricUnavailable}
                    </span>
                    <span>
                      {p4.analytics.lifetimeLikes}:{' '}
                      {videoDetail.video.lifetimeLikes !== null
                        ? fmtNum(videoDetail.video.lifetimeLikes)
                        : an.metricUnavailable}
                    </span>
                    <span>
                      {p4.analytics.lifetimeComments}:{' '}
                      {videoDetail.video.lifetimeComments !== null
                        ? fmtNum(videoDetail.video.lifetimeComments)
                        : an.metricUnavailable}
                    </span>
                  </div>
                </div>
              </div>

              {/* Range Summary KPIs */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {p4.analytics.rangeSummaryTitle} ({videoDetail.range.startDate} →{' '}
                  {videoDetail.range.endDate})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
                  {renderMetricCard(an.kpiViews, videoDetail.summary.views)}
                  {renderMetricCard(an.kpiWatchTimeMin, videoDetail.summary.estimatedMinutesWatched)}
                  {renderMetricCard(
                    an.kpiAvgViewDuration,
                    videoDetail.summary.averageViewDurationSec,
                  )}
                  {renderMetricCard(an.kpiAvgViewPct, videoDetail.summary.averageViewPercentage)}
                  {renderMetricCard(an.kpiNetSubscribers, videoDetail.summary.netSubscribers)}
                  {renderMetricCard(an.kpiEstimatedRevenue, videoDetail.summary.estimatedRevenueUsd)}
                </div>
              </div>

              {/* Video Daily Trends */}
              {videoDetail.daily.length > 0 && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <AnalyticsChart
                    title={an.chartViewsTitle}
                    data={videoDetail.daily.map((d) => ({ label: d.metricDate, value: d.views }))}
                    variant="area"
                    color="#2563EB"
                    emptyLabel={an.metricUnavailable}
                    formatValue={fmtNum}
                  />
                  <AnalyticsChart
                    title={an.chartWatchTimeTitle}
                    data={videoDetail.daily.map((d) => ({
                      label: d.metricDate,
                      value: d.estimatedMinutesWatched,
                    }))}
                    variant="area"
                    color="#10B981"
                    emptyLabel={an.metricUnavailable}
                    formatValue={fmtNum}
                  />
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
