import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Info, RefreshCw, Youtube } from 'lucide-react';
import { AnalyticsChart } from '../components/AnalyticsChart';
import { TRANSLATIONS } from '../i18n/translations';
import { apiRequest, ApiError } from '../lib/api';
import type {
  Locale,
  MetricSummaryValue,
  ModuleId,
  YouTubeAnalyticsReport,
  YouTubeChannelItem,
} from '../types/studio';

interface ChannelAnalyticsViewProps {
  locale: Locale;
  initialChannelId?: string;
  onNavigate: (moduleId: ModuleId) => void;
}

type DatePreset = '7d' | '28d' | '90d' | 'custom';

function computeDateRange(days: number): { startDate: string; endDate: string } {
  const now = new Date();
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
  const start = new Date(end.getTime() - (days - 1) * 86_400_000);
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  };
}

function formatDurationSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

export const ChannelAnalyticsView: React.FC<ChannelAnalyticsViewProps> = ({
  locale,
  initialChannelId,
  onNavigate,
}) => {
  const t = TRANSLATIONS[locale];
  const an = t.analytics;

  const [channels, setChannels] = useState<YouTubeChannelItem[]>([]);
  const [selectedChannelId, setSelectedChannelId] = useState(initialChannelId || '');
  const [preset, setPreset] = useState<DatePreset>('28d');
  const initialRange = computeDateRange(28);
  const [startDate, setStartDate] = useState(initialRange.startDate);
  const [endDate, setEndDate] = useState(initialRange.endDate);

  const [report, setReport] = useState<YouTubeAnalyticsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const fmtNum = (n: number) =>
    new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : 'en-US').format(n);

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

  const loadAnalytics = useCallback(async () => {
    if (!selectedChannelId) {
      setReport(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ startDate, endDate });
      const res = await apiRequest<YouTubeAnalyticsReport>(
        `/api/v1/youtube/channels/${encodeURIComponent(selectedChannelId)}/analytics?${params.toString()}`,
      );
      setReport(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load channel analytics.');
    } finally {
      setLoading(false);
    }
  }, [selectedChannelId, startDate, endDate]);

  useEffect(() => {
    void loadChannels();
  }, [loadChannels]);

  useEffect(() => {
    if (selectedChannelId) {
      void loadAnalytics();
    } else if (channels.length === 0) {
      setLoading(false);
    }
  }, [selectedChannelId, loadAnalytics, channels.length]);

  const applyPreset = (p: DatePreset) => {
    setPreset(p);
    if (p === '7d') {
      const r = computeDateRange(7);
      setStartDate(r.startDate);
      setEndDate(r.endDate);
    } else if (p === '28d') {
      const r = computeDateRange(28);
      setStartDate(r.startDate);
      setEndDate(r.endDate);
    } else if (p === '90d') {
      const r = computeDateRange(90);
      setStartDate(r.startDate);
      setEndDate(r.endDate);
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
          startDate,
          endDate,
        },
      });
      setToast('Analytics sync job queued.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to queue analytics sync.');
    } finally {
      setSyncing(false);
    }
  };

  const renderMetricDisplay = (
    item: MetricSummaryValue,
    formatter: (v: number) => string,
  ): { text: string; muted: boolean; badge?: string } => {
    if (item.availability === 'UNAUTHORIZED') {
      return { text: an.metricUnauthorized, muted: true, badge: 'UNAUTHORIZED' };
    }
    if (item.availability === 'UNAVAILABLE' || item.value === null) {
      return { text: an.metricUnavailable, muted: true, badge: 'UNAVAILABLE' };
    }
    return { text: formatter(item.value), muted: false };
  };

  const selectedChannel = channels.find((c) => c.id === selectedChannelId) ?? null;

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
            onClick={() => void loadAnalytics()}
            disabled={loading || !selectedChannelId}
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
          {/* Controls Strip */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {an.selectChannel}:
              </label>
              <select
                value={selectedChannelId}
                onChange={(e) => setSelectedChannelId(e.target.value)}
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
                  { id: 'custom', label: an.customRange },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => applyPreset(item.id)}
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
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="px-2.5 py-1 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
                  />
                  <span className="text-xs text-slate-400">→</span>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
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

          {report && (
            <>
              {/* 6 Honest KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
                {(
                  [
                    {
                      label: an.kpiViews,
                      display: renderMetricDisplay(report.summary.views, fmtNum),
                    },
                    {
                      label: an.kpiWatchTimeMin,
                      display: renderMetricDisplay(report.summary.estimatedMinutesWatched, fmtNum),
                    },
                    {
                      label: an.kpiAvgViewDuration,
                      display: renderMetricDisplay(
                        report.summary.averageViewDurationSec,
                        formatDurationSec,
                      ),
                    },
                    {
                      label: an.kpiAvgViewPct,
                      display: renderMetricDisplay(
                        report.summary.averageViewPercentage,
                        (v) => `${v.toFixed(1)}%`,
                      ),
                    },
                    {
                      label: an.kpiNetSubscribers,
                      display: renderMetricDisplay(
                        report.summary.netSubscribers,
                        (v) => `${v > 0 ? '+' : ''}${fmtNum(v)}`,
                      ),
                    },
                    {
                      label: an.kpiEstimatedRevenue,
                      display: renderMetricDisplay(
                        report.summary.estimatedRevenueUsd,
                        (v) => `$${v.toFixed(2)}`,
                      ),
                      hint:
                        report.summary.estimatedRevenueUsd.availability === 'UNAUTHORIZED'
                          ? an.metricUnauthorizedHint
                          : undefined,
                    },
                  ] as Array<{
                    label: string;
                    display: { text: string; muted: boolean; badge?: string };
                    hint?: string;
                  }>
                ).map((kpi) => (
                  <div
                    key={kpi.label}
                    className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4"
                  >
                    <div className="text-xs text-slate-500 dark:text-slate-400">{kpi.label}</div>
                    <div
                      className={`mt-2 text-lg font-semibold font-mono tabular-nums ${
                        kpi.display.muted
                          ? 'text-slate-400 dark:text-slate-500 text-sm'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {kpi.display.text}
                    </div>
                    {kpi.hint && (
                      <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                        {kpi.hint}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Honest Data Note */}
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Info className="w-3.5 h-3.5 shrink-0" />
                <span>{an.dataHonestyNote}</span>
              </div>

              {report.daily.length === 0 ? (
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
                    data={report.daily.map((d) => ({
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
                    data={report.daily.map((d) => ({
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
                      data={report.daily.map((d) => ({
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

              {/* Video-Level Performance Table */}
              <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {an.videoPerformanceTitle}
                  </h2>
                </div>
                {report.videoPerformance.length === 0 ? (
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
                          <th className="py-2.5 px-4 font-medium text-end">{an.colAvgDuration}</th>
                          <th className="py-2.5 px-4 font-medium text-end">{an.colAvgPct}</th>
                          <th className="py-2.5 px-4 font-medium text-end">{an.colSubsDelta}</th>
                          <th className="py-2.5 px-4 font-medium text-end">{an.colRevenue}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {report.videoPerformance.map((vp) => (
                          <tr key={vp.videoId}>
                            <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 max-w-xs truncate">
                              {vp.title}
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums text-end">
                              {vp.views !== null ? fmtNum(vp.views) : an.metricUnavailable}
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
                              {vp.subscribersGained !== null && vp.subscribersLost !== null
                                ? `+${vp.subscribersGained} / -${vp.subscribersLost}`
                                : an.metricUnavailable}
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums text-end">
                              {vp.revenueAvailability === 'UNAUTHORIZED'
                                ? an.metricUnauthorized
                                : vp.estimatedRevenueUsd !== null
                                  ? `$${vp.estimatedRevenueUsd.toFixed(2)}`
                                  : an.metricUnavailable}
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
        </>
      )}
    </div>
  );
};
