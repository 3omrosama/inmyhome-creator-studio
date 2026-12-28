import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Clock,
  Info,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Youtube,
} from 'lucide-react';
import { RetentionCurveChart } from '../components/RetentionCurveChart';
import { TRANSLATIONS } from '../i18n/translations';
import { apiRequest, ApiError } from '../lib/api';
import type {
  Locale,
  ModuleId,
  VideoRetentionInsights,
  VideoRetentionReport,
  YouTubeChannelItem,
  YouTubeVideoItem,
} from '../types/studio';

interface AudienceRetentionViewProps {
  locale: Locale;
  initialChannelId?: string;
  initialVideoId?: string | null;
  onNavigate: (moduleId: ModuleId) => void;
}

function formatSeconds(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const AudienceRetentionView: React.FC<AudienceRetentionViewProps> = ({
  locale,
  initialChannelId,
  initialVideoId = null,
  onNavigate,
}) => {
  const t = TRANSLATIONS[locale];
  const p4 = t.phase4;
  const rt = p4.retention;

  const [channels, setChannels] = useState<YouTubeChannelItem[]>([]);
  const [selectedChannelId, setSelectedChannelId] = useState(initialChannelId || '');
  const [videos, setVideos] = useState<YouTubeVideoItem[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState(initialVideoId || '');

  const [report, setReport] = useState<VideoRetentionReport | null>(null);
  const [insights, setInsights] = useState<VideoRetentionInsights | null>(null);

  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [generatingInsights, setGeneratingInsights] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      setError(err instanceof ApiError ? err.message : 'Failed to load connected channels.');
    }
  }, [initialChannelId]);

  const loadVideos = useCallback(async () => {
    if (!selectedChannelId) {
      setVideos([]);
      setSelectedVideoId('');
      setLoading(false);
      return;
    }
    try {
      const res = await apiRequest<{ videos: YouTubeVideoItem[] }>(
        `/api/v1/youtube/channels/${encodeURIComponent(selectedChannelId)}/videos?limit=50`,
      );
      setVideos(res.videos);
      setSelectedVideoId((prev) => {
        if (prev && res.videos.some((v) => v.id === prev)) return prev;
        if (initialVideoId && res.videos.some((v) => v.id === initialVideoId)) {
          return initialVideoId;
        }
        return res.videos[0]?.id ?? '';
      });
    } catch {
      setVideos([]);
    }
  }, [selectedChannelId, initialVideoId]);

  const loadRetention = useCallback(
    async (refresh = false) => {
      if (!selectedVideoId) {
        setReport(null);
        setLoading(false);
        return;
      }
      if (refresh) setSyncing(true);
      else setLoading(true);
      setError(null);
      try {
        const query = refresh ? '?refresh=true' : '';
        const res = await apiRequest<VideoRetentionReport>(
          `/api/v1/analytics/retention/${encodeURIComponent(selectedVideoId)}${query}`,
        );
        setReport(res);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Failed to load retention report.');
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [selectedVideoId],
  );

  useEffect(() => {
    void loadChannels();
  }, [loadChannels]);

  useEffect(() => {
    void loadVideos();
  }, [loadVideos]);

  useEffect(() => {
    setInsights(null);
    if (selectedVideoId) {
      void loadRetention(false);
    } else if (channels.length === 0) {
      setLoading(false);
    }
  }, [selectedVideoId, loadRetention, channels.length]);

  const handleGenerateInsights = async () => {
    if (!selectedVideoId || !report || report.availabilityStatus !== 'AVAILABLE') return;
    setGeneratingInsights(true);
    setError(null);
    try {
      const res = await apiRequest<VideoRetentionInsights>(
        `/api/v1/analytics/retention/${encodeURIComponent(selectedVideoId)}/insights`,
        {
          method: 'POST',
          body: { locale },
        },
      );
      setInsights(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to generate AI retention insights.');
    } finally {
      setGeneratingInsights(false);
    }
  };

  const isAvailable = report?.availabilityStatus === 'AVAILABLE' && report.points.length > 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {rt.heading}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{rt.subheading}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadRetention(false)}
            disabled={loading || !selectedVideoId}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.common.refresh}</span>
          </button>

          {selectedVideoId && (
            <button
              type="button"
              onClick={() => void loadRetention(true)}
              disabled={syncing}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white cursor-pointer"
            >
              <Activity className={`w-3.5 h-3.5 ${syncing ? 'animate-pulse' : ''}`} />
              <span>{syncing ? rt.syncing : rt.syncRetentionBtn}</span>
            </button>
          )}
        </div>
      </div>

      {/* Owner-Only Scope Notice */}
      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] flex items-start gap-3 text-xs text-slate-600 dark:text-slate-300">
        <ShieldCheck className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0 mt-0.5" />
        <span>{rt.ownerOnlyNotice}</span>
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
          {/* Channel & Video Selectors */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {rt.selectChannel}:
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

            <div className="flex items-center gap-2 flex-1 min-w-[240px]">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {rt.selectVideo}:
              </label>
              <select
                value={selectedVideoId}
                onChange={(e) => setSelectedVideoId(e.target.value)}
                disabled={videos.length === 0}
                className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
              >
                {videos.length === 0 ? (
                  <option value="">{rt.noVideosAvailable}</option>
                ) : (
                  videos.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.title}
                    </option>
                  ))
                )}
              </select>
            </div>

            {report && (
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Clock className="w-3.5 h-3.5" />
                <span className="font-mono">
                  {p4.availabilityLabels[report.availabilityStatus] ?? report.availabilityStatus}
                </span>
              </div>
            )}
          </div>

          {error && (
            <div className="px-4 py-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {report && (
            <>
              {/* Explicit Availability State Banner when NOT AVAILABLE */}
              {!isAvailable && (
                <div className="bg-white dark:bg-[#111827] border border-amber-300 dark:border-amber-800/70 rounded-xl p-5 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {rt.emptyCurveTitle}
                      </h2>
                      <span className="px-2 py-0.5 text-[11px] font-mono rounded bg-amber-500/10 text-amber-700 dark:text-amber-300">
                        {p4.availabilityLabels[report.availabilityStatus] ?? report.availabilityStatus}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {report.availabilityReason}
                    </p>
                    {report.lastErrorMessageSafe && (
                      <p className="text-xs font-mono text-rose-600 dark:text-rose-400">
                        {report.lastErrorCode}: {report.lastErrorMessageSafe}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Retention Summary KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                {[
                  {
                    label: rt.introRetention,
                    value:
                      report.summary.introRetentionPct !== null
                        ? `${report.summary.introRetentionPct.toFixed(1)}%`
                        : t.analytics.metricUnavailable,
                    muted: report.summary.introRetentionPct === null,
                  },
                  {
                    label: rt.medianWatch,
                    value:
                      report.summary.medianWatchPct !== null
                        ? `${report.summary.medianWatchPct.toFixed(1)}%`
                        : t.analytics.metricUnavailable,
                    muted: report.summary.medianWatchPct === null,
                  },
                  {
                    label: rt.endRetention,
                    value:
                      report.summary.endRetentionPct !== null
                        ? `${report.summary.endRetentionPct.toFixed(1)}%`
                        : t.analytics.metricUnavailable,
                    muted: report.summary.endRetentionPct === null,
                  },
                  {
                    label: rt.steepestDrop,
                    value:
                      report.summary.steepestDropDeltaPct !== null &&
                      report.summary.steepestDropElapsedPct !== null
                        ? `${report.summary.steepestDropDeltaPct.toFixed(1)}% @ ${report.summary.steepestDropElapsedPct.toFixed(0)}%${
                            report.summary.steepestDropEstimatedSec !== null
                              ? ` (${formatSeconds(report.summary.steepestDropEstimatedSec)})`
                              : ''
                          }`
                        : t.analytics.metricUnavailable,
                    muted: report.summary.steepestDropDeltaPct === null,
                  },
                  {
                    label: rt.pointsCount,
                    value: String(report.summary.pointCount),
                    muted: report.summary.pointCount === 0,
                  },
                ].map((card) => (
                  <div
                    key={card.label}
                    className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4"
                  >
                    <div className="text-xs text-slate-500 dark:text-slate-400">{card.label}</div>
                    <div
                      className={`mt-2 font-semibold font-mono tabular-nums ${
                        card.muted
                          ? 'text-sm text-slate-400 dark:text-slate-500'
                          : 'text-lg text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {card.value}
                    </div>
                  </div>
                ))}
              </div>

              {/* Retention Curve Chart */}
              <RetentionCurveChart
                title={rt.curveTitle}
                points={report.points}
                watchRatioLabel={rt.audienceWatchLabel}
                relativeLabel={rt.relativePerfLabel}
                elapsedAxisLabel={rt.elapsedAxisLabel}
                emptyLabel={report.availabilityReason}
              />

              {/* Optional AI Retention Insights Panel */}
              <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#2563EB]" />
                      <span>{rt.aiInterpretationTitle}</span>
                    </h2>
                    {!isAvailable && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {rt.insightsUnavailableHint}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleGenerateInsights()}
                    disabled={!isAvailable || generatingInsights}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-45 text-white cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{generatingInsights ? rt.generatingInsights : rt.generateInsightsBtn}</span>
                  </button>
                </div>

                {insights && (
                  <div className="space-y-5 pt-2 border-t border-slate-200 dark:border-slate-800">
                    {/* 1. Observed Ground-Truth Data */}
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-4 space-y-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {rt.observedDataTitle}
                      </h3>
                      <div className="flex flex-wrap gap-4 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        <span>Points: {insights.observedData.pointCount}</span>
                        <span>
                          Intro:{' '}
                          {insights.observedData.introRetentionPct !== null
                            ? `${insights.observedData.introRetentionPct.toFixed(1)}%`
                            : '—'}
                        </span>
                        <span>
                          Median:{' '}
                          {insights.observedData.medianWatchPct !== null
                            ? `${insights.observedData.medianWatchPct.toFixed(1)}%`
                            : '—'}
                        </span>
                        <span>
                          End:{' '}
                          {insights.observedData.endRetentionPct !== null
                            ? `${insights.observedData.endRetentionPct.toFixed(1)}%`
                            : '—'}
                        </span>
                      </div>
                      {insights.observedData.notableDrops.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {insights.observedData.notableDrops.map((d, idx) => (
                            <span
                              key={idx}
                              className="text-[11px] font-mono px-2 py-0.5 rounded bg-rose-500/10 text-rose-700 dark:text-rose-300"
                            >
                              {d.fromElapsedPct.toFixed(0)}%→{d.toElapsedPct.toFixed(0)}% (
                              {d.deltaPct.toFixed(1)}%)
                              {d.estimatedSec !== null ? ` ~${formatSeconds(d.estimatedSec)}` : ''}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* 2. AI Diagnostic Interpretation */}
                    <div className="rounded-lg border border-blue-200 dark:border-blue-900/50 bg-blue-50/40 dark:bg-blue-950/20 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#2563EB] dark:text-[#60A5FA]">
                          {rt.aiInterpretationTitle}
                        </h3>
                        <span className="text-[11px] font-mono text-slate-500">
                          {insights.providerId} / {insights.model}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {insights.aiInterpretation.headline}
                      </p>
                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        {insights.aiInterpretation.pacingDiagnosis}
                      </p>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                        <div className="space-y-1.5">
                          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                            {rt.dropOffHypotheses}
                          </div>
                          <ul className="list-disc ps-4 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                            {insights.aiInterpretation.dropOffHypotheses.map((item, idx) => (
                              <li key={idx}>{item}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="space-y-1.5">
                          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                            {rt.strengthsObserved}
                          </div>
                          <ul className="list-disc ps-4 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                            {insights.aiInterpretation.strengthsObserved.map((item, idx) => (
                              <li key={idx}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>

                    {/* 3. Suggested Actions */}
                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {rt.suggestedActionsTitle}
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {insights.suggestedActions.map((act, idx) => (
                          <div
                            key={idx}
                            className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                {act.area}
                              </span>
                              <span
                                className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded ${
                                  act.priority === 'high'
                                    ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                                    : act.priority === 'medium'
                                      ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                      : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {act.priority}
                              </span>
                            </div>
                            <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                              {act.action}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {act.rationale}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{insights.disclaimer}</span>
                    </div>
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
