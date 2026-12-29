import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Clapperboard,
  ExternalLink,
  Flame,
  Globe,
  Info,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AnalyticsChart } from '../components/AnalyticsChart';
import { TRANSLATIONS } from '../i18n/translations';
import { apiRequest, ApiError } from '../lib/api';
import type {
  CompetitorAiInsights,
  CompetitorChannel,
  CompetitorComparison,
  CompetitorSnapshot,
  CompetitorSyncRun,
  CompetitorVideo,
  Locale,
  ModuleId,
  SwipeAnalysisResult,
  YouTubeChannelItem,
} from '../types/studio';

interface CompetitorIntelligenceViewProps {
  locale: Locale;
  initialCompetitorId?: string | null;
  onNavigate: (
    moduleId: ModuleId,
    arg?: string | { channelId?: string; competitorId?: string },
  ) => void;
}

type CompetitorTab = 'watchlist' | 'comparison' | 'swipe';

function getSafeExternalUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export const CompetitorIntelligenceView: React.FC<CompetitorIntelligenceViewProps> = ({
  locale,
  initialCompetitorId = null,
  onNavigate,
}) => {
  const t = TRANSLATIONS[locale];
  const cp = t.phase4.competitors;

  const [activeTab, setActiveTab] = useState<CompetitorTab>('watchlist');
  const [selectedCompetitorId, setSelectedCompetitorId] = useState<string | null>(
    initialCompetitorId,
  );

  const [competitors, setCompetitors] = useState<CompetitorChannel[]>([]);
  const [ownChannels, setOwnChannels] = useState<YouTubeChannelItem[]>([]);
  const [compareOwnChannelId, setCompareOwnChannelId] = useState('');
  const [comparison, setComparison] = useState<CompetitorComparison | null>(null);

  // Detail view state
  const [detail, setDetail] = useState<{
    competitor: CompetitorChannel;
    snapshots: CompetitorSnapshot[];
    syncRuns: CompetitorSyncRun[];
  } | null>(null);
  const [detailVideos, setDetailVideos] = useState<CompetitorVideo[]>([]);
  const [detailInsights, setDetailInsights] = useState<CompetitorAiInsights | null>(null);

  // Add Competitor form modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [identifierInput, setIdentifierInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [adding, setAdding] = useState(false);

  // Delete confirmation modal
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<CompetitorChannel | null>(null);

  // Swipe (yt-viral) analyzer state
  const [swipeJsonText, setSwipeJsonText] = useState('');
  const [swipeMin, setSwipeMin] = useState('1.5');
  const [swipeRunning, setSwipeRunning] = useState(false);
  const [swipeResult, setSwipeResult] = useState<SwipeAnalysisResult | null>(null);
  const [swipeError, setSwipeError] = useState<string | null>(null);
  const [swipeUnavailable, setSwipeUnavailable] = useState(false);

  const [loading, setLoading] = useState(true);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [generatingInsights, setGeneratingInsights] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    setSelectedCompetitorId(initialCompetitorId);
  }, [initialCompetitorId]);

  const fmtNum = (n: number | null) =>
    n === null ? cp.unavailableMetric : new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : 'en-US').format(n);

  const fmtSubs = (count: number | null, hidden: boolean) =>
    hidden ? cp.hiddenSubscribers : fmtNum(count);

  const loadCompetitors = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [compRes, chRes] = await Promise.all([
        apiRequest<{ competitors: CompetitorChannel[] }>('/api/v1/intelligence/competitors'),
        apiRequest<{ channels: YouTubeChannelItem[] }>('/api/v1/youtube/channels').catch(() => ({
          channels: [],
        })),
      ]);
      setCompetitors(compRes.competitors);
      setOwnChannels(chRes.channels);
      setCompareOwnChannelId((prev) => prev || chRes.channels[0]?.id || '');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load tracked competitors.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadComparison = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (compareOwnChannelId) params.set('ownChannelId', compareOwnChannelId);
      const res = await apiRequest<CompetitorComparison>(
        `/api/v1/intelligence/competitors/compare?${params.toString()}`,
      );
      setComparison(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load public comparison.');
    } finally {
      setLoading(false);
    }
  }, [compareOwnChannelId]);

  const loadCompetitorDetail = useCallback(async (id: string) => {
    setLoading(true);
    setError(null);
    try {
      const [detRes, vidRes] = await Promise.all([
        apiRequest<{
          competitor: CompetitorChannel;
          snapshots: CompetitorSnapshot[];
          syncRuns: CompetitorSyncRun[];
        }>(`/api/v1/intelligence/competitors/${encodeURIComponent(id)}`),
        apiRequest<{ videos: CompetitorVideo[] }>(
          `/api/v1/intelligence/competitors/${encodeURIComponent(id)}/videos?limit=30`,
        ),
      ]);
      setDetail(detRes);
      setDetailVideos(vidRes.videos);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load competitor details.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCompetitors();
  }, [loadCompetitors]);

  useEffect(() => {
    if (selectedCompetitorId) {
      setDetailInsights(null);
      void loadCompetitorDetail(selectedCompetitorId);
    } else if (activeTab === 'comparison') {
      void loadComparison();
    }
  }, [selectedCompetitorId, activeTab, loadCompetitorDetail, loadComparison]);

  const handleOpenDetail = (id: string) => {
    setSelectedCompetitorId(id);
    onNavigate('competitor-intelligence', { competitorId: id });
  };

  const handleBackToList = () => {
    setSelectedCompetitorId(null);
    setDetail(null);
    setDetailInsights(null);
    onNavigate('competitor-intelligence');
  };

  const handleAddCompetitor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifierInput.trim()) return;
    setAdding(true);
    setError(null);
    setToast(null);
    try {
      const tags = tagsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await apiRequest<{ competitor: CompetitorChannel }>(
        '/api/v1/intelligence/competitors',
        {
          method: 'POST',
          body: {
            identifier: identifierInput.trim(),
            notes: notesInput.trim() || undefined,
            tags,
          },
        },
      );
      setShowAddModal(false);
      setIdentifierInput('');
      setNotesInput('');
      setTagsInput('');
      setToast(`Added competitor: ${res.competitor.title}`);
      void loadCompetitors();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to add competitor.');
    } finally {
      setAdding(false);
    }
  };

  const handleSyncCompetitor = async (id: string) => {
    setSyncingId(id);
    setError(null);
    setToast(null);
    try {
      await apiRequest(`/api/v1/intelligence/competitors/${encodeURIComponent(id)}/sync`, {
        method: 'POST',
      });
      setToast('Competitor public metadata synced.');
      void loadCompetitors();
      if (selectedCompetitorId === id) {
        void loadCompetitorDetail(id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to sync competitor.');
    } finally {
      setSyncingId(null);
    }
  };

  const handleTogglePause = async (comp: CompetitorChannel) => {
    const nextStatus = comp.status === 'PAUSED' ? 'ACTIVE' : 'PAUSED';
    setError(null);
    try {
      await apiRequest(`/api/v1/intelligence/competitors/${encodeURIComponent(comp.id)}`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      void loadCompetitors();
      if (selectedCompetitorId === comp.id) {
        void loadCompetitorDetail(comp.id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update competitor status.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteTarget) return;
    const targetId = confirmDeleteTarget.id;
    setConfirmDeleteTarget(null);
    setError(null);
    try {
      await apiRequest(`/api/v1/intelligence/competitors/${encodeURIComponent(targetId)}`, {
        method: 'DELETE',
      });
      setToast('Competitor removed from watchlist.');
      if (selectedCompetitorId === targetId) {
        handleBackToList();
      }
      void loadCompetitors();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete competitor.');
    }
  };

  const handleGenerateInsights = async () => {
    if (!selectedCompetitorId) return;
    setGeneratingInsights(true);
    setError(null);
    try {
      const res = await apiRequest<CompetitorAiInsights>(
        `/api/v1/intelligence/competitors/${encodeURIComponent(selectedCompetitorId)}/insights`,
        {
          method: 'POST',
          body: { locale },
        },
      );
      setDetailInsights(res);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to generate AI public pattern insights.',
      );
    } finally {
      setGeneratingInsights(false);
    }
  };

  const handleImportSwipeFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setSwipeJsonText(text);
      setSwipeError(null);
      setSwipeUnavailable(false);
    } catch {
      setSwipeError(cp.swipeInvalidJson);
    } finally {
      e.target.value = '';
    }
  };

  const handleRunSwipe = async () => {
    setSwipeError(null);
    setSwipeUnavailable(false);
    let parsedVideos: unknown;
    try {
      parsedVideos = JSON.parse(swipeJsonText);
    } catch {
      setSwipeError(cp.swipeInvalidJson);
      return;
    }
    if (!Array.isArray(parsedVideos)) {
      setSwipeError(cp.swipeInvalidJson);
      return;
    }

    const numericMin = swipeMin.trim() === '' ? undefined : Number(swipeMin);
    setSwipeRunning(true);
    try {
      const res = await apiRequest<SwipeAnalysisResult>(
        '/api/v1/intelligence/competitor/swipe-toolkit',
        {
          method: 'POST',
          body: {
            videos: parsedVideos,
            ...(numericMin !== undefined && Number.isFinite(numericMin) ? { min: numericMin } : {}),
          },
        },
      );
      setSwipeResult(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 503 && err.code === 'TOOLKIT_NOT_INSTALLED') {
        setSwipeUnavailable(true);
      } else {
        setSwipeError(err instanceof ApiError ? err.message : 'Failed to rank outlier videos.');
      }
    } finally {
      setSwipeRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {cp.heading}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{cp.subheading}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (selectedCompetitorId) void loadCompetitorDetail(selectedCompetitorId);
              else if (activeTab === 'comparison') void loadComparison();
              else void loadCompetitors();
            }}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.common.refresh}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{cp.addCompetitorBtn}</span>
          </button>
        </div>
      </div>

      {/* Explicit Public-Data-Only Notice */}
      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] flex items-start gap-3 text-xs text-slate-600 dark:text-slate-300">
        <Globe className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {cp.publicOnlyBannerTitle}:
          </span>{' '}
          <span>{cp.publicOnlyBannerBody}</span>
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

      {/* ================= COMPETITOR DETAIL SUB-VIEW ================= */}
      {selectedCompetitorId && detail ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleBackToList}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{cp.backToWatchlist}</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSyncCompetitor(detail.competitor.id)}
                disabled={syncingId === detail.competitor.id}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${syncingId === detail.competitor.id ? 'animate-spin' : ''}`}
                />
                <span>{syncingId === detail.competitor.id ? cp.syncing : cp.syncNow}</span>
              </button>
              <a
                href={detail.competitor.canonicalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>YouTube</span>
              </a>
            </div>
          </div>

          {/* Public Profile Card */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                {detail.competitor.thumbnailUrl ? (
                  <img
                    src={detail.competitor.thumbnailUrl}
                    alt={detail.competitor.title}
                    className="w-12 h-12 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center font-semibold text-slate-500">
                    {detail.competitor.title.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div>
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {detail.competitor.title}
                  </h2>
                  <div className="text-xs font-mono text-slate-500">
                    {detail.competitor.handle || detail.competitor.youtubeChannelId}
                  </div>
                </div>
              </div>

              <span className="px-2.5 py-1 rounded text-xs font-mono bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                {cp.statusLabels[detail.competitor.status] ?? detail.competitor.status}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-xs text-slate-500">{cp.colSubscribers}</div>
                <div className="mt-1 text-base font-semibold font-mono tabular-nums">
                  {fmtSubs(
                    detail.competitor.subscriberCount,
                    detail.competitor.hiddenSubscriberCount,
                  )}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{cp.colTotalViews}</div>
                <div className="mt-1 text-base font-semibold font-mono tabular-nums">
                  {fmtNum(detail.competitor.viewCount)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{cp.colVideos}</div>
                <div className="mt-1 text-base font-semibold font-mono tabular-nums">
                  {fmtNum(detail.competitor.videoCount)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{cp.recentVideosTitle}</div>
                <div className="mt-1 text-base font-semibold font-mono tabular-nums">
                  {detail.competitor.trackedVideosCount}
                </div>
              </div>
            </div>
          </div>

          {/* Historical Snapshot Trend Chart */}
          <AnalyticsChart
            title={cp.snapshotHistoryTitle}
            data={[...detail.snapshots]
              .reverse()
              .map((s) => ({
                label: s.snapshotDate,
                value: s.viewCount,
              }))}
            variant="area"
            color="#2563EB"
            emptyLabel={cp.noSnapshotsYet}
            formatValue={(v) => fmtNum(v)}
          />

          {/* Optional AI Public Pattern Insights */}
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#2563EB]" />
                <span>{cp.insightsTitle}</span>
              </h3>
              <button
                type="button"
                onClick={() => void handleGenerateInsights()}
                disabled={generatingInsights || detailVideos.length === 0}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-45 text-white cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{generatingInsights ? cp.generatingInsights : cp.generateInsightsBtn}</span>
              </button>
            </div>

            {detailInsights && (
              <div className="space-y-4 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                  <strong>{cp.cadenceAssessment}:</strong> {detailInsights.cadenceAssessment}
                </p>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {cp.titlePatterns}
                    </div>
                    <ul className="list-disc ps-4 space-y-1 text-slate-600 dark:text-slate-300">
                      {detailInsights.titlePatterns.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-1.5">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {cp.recurringTopics}
                    </div>
                    <ul className="list-disc ps-4 space-y-1 text-slate-600 dark:text-slate-300">
                      {detailInsights.recurringTopics.map((topic, i) => (
                        <li key={i}>{topic}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-1.5">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {cp.strategicTakeaways}
                    </div>
                    <ul className="list-disc ps-4 space-y-1 text-slate-600 dark:text-slate-300">
                      {detailInsights.strategicTakeaways.map((tk, i) => (
                        <li key={i}>{tk}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="flex items-start gap-2 text-[11px] text-slate-500">
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{detailInsights.disclaimer}</span>
                </div>
              </div>
            )}
          </section>

          {/* Recent Public Videos Table */}
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {cp.recentVideosTitle}
              </h3>
            </div>
            {detailVideos.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">{cp.noTrackedVideos}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th className="py-2.5 px-4 text-start font-medium">{t.analytics.colVideo}</th>
                      <th className="py-2.5 px-4 text-end font-medium">{t.youtube.publishedAt}</th>
                      <th className="py-2.5 px-4 text-end font-medium">{t.analytics.colViews}</th>
                      <th className="py-2.5 px-4 text-end font-medium">{cp.colAvgLikes}</th>
                      <th className="py-2.5 px-4 text-end font-medium">{cp.colAvgComments}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {detailVideos.map((v) => (
                      <tr key={v.id}>
                        <td className="py-3 px-4 max-w-sm truncate">
                          <a
                            href={`https://www.youtube.com/watch?v=${encodeURIComponent(v.youtubeVideoId)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-slate-900 dark:text-slate-100 hover:text-[#2563EB]"
                          >
                            {v.title}
                          </a>
                        </td>
                        <td className="py-3 px-4 font-mono text-end text-slate-500">
                          {v.publishedAt ? v.publishedAt.slice(0, 10) : '—'}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-end">
                          {fmtNum(v.viewCount)}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-end">
                          {fmtNum(v.likeCount)}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-end">
                          {fmtNum(v.commentCount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : (
        <>
          {/* Watchlist / Comparison / Swipe Tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <button
              type="button"
              onClick={() => setActiveTab('watchlist')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                activeTab === 'watchlist'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {cp.tabWatchlist} ({competitors.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('comparison')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                activeTab === 'comparison'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {cp.tabComparison}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('swipe')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                activeTab === 'swipe'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              <span>{cp.tabSwipe}</span>
            </button>
          </div>

          {/* ================= TAB 1: WATCHLIST ================= */}
          {activeTab === 'watchlist' && (
            <>
              {competitors.length === 0 ? (
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
                  <Clapperboard className="w-8 h-8 mx-auto text-slate-400" />
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {cp.noCompetitorsTitle}
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    {cp.noCompetitorsBody}
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowAddModal(true)}
                    className="px-4 py-2 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer"
                  >
                    {cp.addCompetitorBtn}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {competitors.map((comp) => (
                    <article
                      key={comp.id}
                      className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {comp.thumbnailUrl ? (
                            <img
                              src={comp.thumbnailUrl}
                              alt={comp.title}
                              className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xs font-semibold text-slate-500 shrink-0">
                              {comp.title.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {comp.title}
                            </h3>
                            <div className="text-[11px] font-mono text-slate-500 truncate">
                              {comp.handle || comp.youtubeChannelId}
                            </div>
                          </div>
                        </div>

                        <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                          {cp.statusLabels[comp.status] ?? comp.status}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-3 text-xs">
                        <div>
                          <div className="text-slate-500">{cp.colSubscribers}</div>
                          <div className="font-mono font-semibold mt-0.5">
                            {fmtSubs(comp.subscriberCount, comp.hiddenSubscriberCount)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">{cp.colTotalViews}</div>
                          <div className="font-mono font-semibold mt-0.5">
                            {fmtNum(comp.viewCount)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">{cp.colVideos}</div>
                          <div className="font-mono font-semibold mt-0.5">
                            {fmtNum(comp.videoCount)}
                          </div>
                        </div>
                      </div>

                      {comp.lastSyncErrorMessageSafe && (
                        <div className="text-[11px] font-mono text-rose-600 dark:text-rose-400">
                          {comp.lastSyncErrorCode}: {comp.lastSyncErrorMessageSafe}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
                        <button
                          type="button"
                          onClick={() => handleOpenDetail(comp.id)}
                          className="font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                        >
                          {cp.inspectDetail} →
                        </button>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleSyncCompetitor(comp.id)}
                            disabled={syncingId === comp.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${syncingId === comp.id ? 'animate-spin' : ''}`}
                            />
                            <span>{cp.syncNow}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleTogglePause(comp)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                            title={comp.status === 'PAUSED' ? cp.resumeBtn : cp.pauseBtn}
                          >
                            {comp.status === 'PAUSED' ? (
                              <Play className="w-3 h-3" />
                            ) : (
                              <Pause className="w-3 h-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTarget(comp)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                            title={cp.deleteBtn}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}

          {/* ================= TAB 2: PUBLIC COMPARISON ================= */}
          {activeTab === 'comparison' && comparison && (
            <div className="space-y-4">
              {ownChannels.length > 0 && (
                <div className="flex items-center gap-2 text-xs">
                  <label className="text-slate-500">{cp.compareOwnChannel}:</label>
                  <select
                    value={compareOwnChannelId}
                    onChange={(e) => setCompareOwnChannelId(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
                  >
                    {ownChannels.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs">
                    <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <tr>
                        <th className="py-2.5 px-4 text-start font-medium">{cp.colChannel}</th>
                        <th className="py-2.5 px-4 text-end font-medium">{cp.colSubscribers}</th>
                        <th className="py-2.5 px-4 text-end font-medium">{cp.colTotalViews}</th>
                        <th className="py-2.5 px-4 text-end font-medium">{cp.colVideos}</th>
                        <th className="py-2.5 px-4 text-end font-medium">{cp.colUploads30d}</th>
                        <th className="py-2.5 px-4 text-end font-medium">{cp.colAvgViews}</th>
                        <th className="py-2.5 px-4 text-end font-medium">{cp.colAvgLikes}</th>
                        <th className="py-2.5 px-4 text-end font-medium">{cp.colAvgComments}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {[
                        ...(comparison.ownChannel ? [comparison.ownChannel] : []),
                        ...comparison.competitors,
                      ].map((row) => (
                        <tr
                          key={`${row.entityType}-${row.id}`}
                          className={
                            row.entityType === 'OWN_CHANNEL'
                              ? 'bg-blue-50/40 dark:bg-blue-950/20'
                              : ''
                          }
                        >
                          <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                            <div className="flex items-center gap-2">
                              <span>{row.title}</span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                                  row.entityType === 'OWN_CHANNEL'
                                    ? 'bg-[#2563EB]/15 text-[#2563EB] dark:text-[#60A5FA]'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                                }`}
                              >
                                {row.entityType === 'OWN_CHANNEL'
                                  ? cp.compareOwnBadge
                                  : cp.compareCompBadge}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-end">
                            {fmtSubs(row.subscriberCount, row.hiddenSubscriberCount)}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-end">
                            {fmtNum(row.viewCount)}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-end">
                            {fmtNum(row.videoCount)}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-end">
                            {fmtNum(row.uploadsLast30d)}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-end">
                            {fmtNum(row.recentAvgViews)}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-end">
                            {fmtNum(row.recentAvgLikes)}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-end">
                            {fmtNum(row.recentAvgComments)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {comparison.publicMetricsOnlyNotice}
              </p>
            </div>
          )}

          {/* ================= TAB 3: VIRAL OUTLIERS (SWIPE / YT-VIRAL) ================= */}
          {activeTab === 'swipe' && (
            <div className="space-y-4">
              <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <Flame className="w-4 h-4 text-[#2563EB]" />
                      <span>{cp.swipePanelTitle}</span>
                    </h2>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      {cp.swipePanelHint}
                    </p>
                  </div>

                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{cp.swipeImportBtn}</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={(e) => void handleImportSwipeFile(e)}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="space-y-1.5 text-xs">
                  <label className="font-medium text-slate-700 dark:text-slate-300">
                    {cp.swipeJsonLabel}
                  </label>
                  <textarea
                    rows={7}
                    dir="ltr"
                    value={swipeJsonText}
                    onChange={(e) => setSwipeJsonText(e.target.value)}
                    placeholder={cp.swipeJsonPlaceholder}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 font-mono text-xs leading-relaxed"
                  />
                </div>

                <div className="flex flex-wrap items-end justify-between gap-3 text-xs">
                  <div className="space-y-1">
                    <label className="block font-medium text-slate-700 dark:text-slate-300">
                      {cp.swipeMinLabel}
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      max="1000"
                      dir="ltr"
                      value={swipeMin}
                      onChange={(e) => setSwipeMin(e.target.value)}
                      className="w-28 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 font-mono tabular-nums"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleRunSwipe()}
                    disabled={swipeRunning || !swipeJsonText.trim()}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white cursor-pointer"
                  >
                    <Flame className={`w-3.5 h-3.5 ${swipeRunning ? 'animate-pulse' : ''}`} />
                    <span>{swipeRunning ? cp.swipeAnalyzing : cp.swipeAnalyzeBtn}</span>
                  </button>
                </div>

                {swipeUnavailable && (
                  <div className="p-3.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">{cp.swipeToolkitUnavailableTitle}</div>
                      <p className="mt-0.5">{cp.swipeToolkitUnavailableHint}</p>
                    </div>
                  </div>
                )}

                {swipeError && (
                  <div className="px-3.5 py-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                    {swipeError}
                  </div>
                )}
              </section>

              {swipeResult && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
                    <span>
                      {cp.swipeSummaryVideos}:{' '}
                      <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        <bdi dir="ltr">{fmtNum(swipeResult.videoCount)}</bdi>
                      </strong>
                    </span>
                    <span>
                      {cp.swipeSummaryOutliers}:{' '}
                      <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        <bdi dir="ltr">{fmtNum(swipeResult.outliers.length)}</bdi>
                      </strong>
                    </span>
                    <span>
                      {cp.swipeMinLabel}:{' '}
                      <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        <bdi dir="ltr">{swipeResult.minMultiple}×</bdi>
                      </strong>
                    </span>
                  </div>

                  <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {cp.swipeOutliersTitle}
                      </h3>
                    </div>

                    {swipeResult.outliers.length === 0 ? (
                      <div className="p-6 text-xs text-slate-500">{cp.swipeNoOutliers}</div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-start text-xs">
                          <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                            <tr>
                              <th className="py-2.5 px-4 text-start font-medium">
                                {cp.swipeColTitle}
                              </th>
                              <th className="py-2.5 px-4 text-start font-medium">
                                {cp.swipeColChannel}
                              </th>
                              <th className="py-2.5 px-4 text-end font-medium">
                                {cp.swipeColMultiple}
                              </th>
                              <th className="py-2.5 px-4 text-end font-medium">
                                {cp.swipeColViewsVsMedian}
                              </th>
                              <th className="py-2.5 px-4 text-start font-medium">
                                {cp.swipeColFormula}
                              </th>
                              <th className="py-2.5 px-4 text-end font-medium">
                                {cp.swipeColLink}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {swipeResult.outliers.map((item, idx) => {
                              const safeUrl = getSafeExternalUrl(item.url);
                              return (
                                <tr key={`${item.channel}-${item.title}-${idx}`}>
                                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 max-w-xs">
                                    {item.title}
                                  </td>
                                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                                    {item.channel}
                                  </td>
                                  <td className="py-3 px-4 text-end font-mono tabular-nums font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                                    <bdi dir="ltr">{item.multiple.toFixed(2)}×</bdi>
                                  </td>
                                  <td className="py-3 px-4 text-end font-mono tabular-nums text-slate-700 dark:text-slate-200">
                                    <bdi dir="ltr">
                                      {fmtNum(item.views)} / {fmtNum(item.median)}
                                    </bdi>
                                  </td>
                                  <td className="py-3 px-4">
                                    {item.formula ? (
                                      <span className="inline-block px-2 py-0.5 rounded text-[11px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                                        {item.formula}
                                      </span>
                                    ) : (
                                      <span className="text-slate-400">—</span>
                                    )}
                                  </td>
                                  <td className="py-3 px-4 text-end">
                                    {safeUrl ? (
                                      <a
                                        href={safeUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#60A5FA] hover:underline"
                                      >
                                        <span>{cp.swipeOpenVideo}</span>
                                        <ExternalLink className="w-3 h-3" />
                                      </a>
                                    ) : (
                                      <span className="text-slate-400">—</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>

                  {swipeResult.skippedThinChannels.length > 0 && (
                    <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/20 text-xs space-y-1.5">
                      <div className="font-semibold text-amber-900 dark:text-amber-200">
                        {cp.swipeSkippedTitle}
                      </div>
                      <p className="text-amber-800 dark:text-amber-300">{cp.swipeSkippedHint}</p>
                      <div className="flex flex-wrap gap-2 pt-1">
                        {swipeResult.skippedThinChannels.map((ch) => (
                          <span
                            key={ch.channel}
                            className="px-2.5 py-1 rounded-md border border-amber-200 dark:border-amber-800 bg-white dark:bg-[#0B1120] text-amber-900 dark:text-amber-200"
                          >
                            {ch.channel}{' '}
                            <bdi dir="ltr" className="font-mono text-amber-700 dark:text-amber-400">
                              ({ch.count} {cp.swipeVideosUnit})
                            </bdi>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Add Competitor Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {cp.addCompetitorBtn}
              </h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleAddCompetitor(e)} className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="font-medium text-slate-700 dark:text-slate-300">
                  {cp.identifierLabel}
                </label>
                <input
                  type="text"
                  required
                  value={identifierInput}
                  onChange={(e) => setIdentifierInput(e.target.value)}
                  placeholder={cp.identifierPlaceholder}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 font-mono"
                />
                <p className="text-[11px] text-slate-500">{cp.identifierHint}</p>
              </div>

              <div className="space-y-1.5">
                <label className="font-medium text-slate-700 dark:text-slate-300">
                  {cp.tagsLabel}
                </label>
                <input
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder={cp.tagsPlaceholder}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-medium text-slate-700 dark:text-slate-300">
                  {cp.notesLabel}
                </label>
                <textarea
                  rows={2}
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  {t.youtube.cancel}
                </button>
                <button
                  type="submit"
                  disabled={adding || !identifierInput.trim()}
                  className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white font-medium cursor-pointer"
                >
                  {adding ? cp.adding : cp.addSubmitBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {cp.deleteConfirmTitle}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {cp.deleteConfirmBody} ({confirmDeleteTarget.title})
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteTarget(null)}
                className="px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
              >
                {t.youtube.cancel}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
              >
                {cp.confirmDelete}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
