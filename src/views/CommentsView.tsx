import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  HelpCircle,
  Layers,
  Lock,
  MessageSquareText,
  RefreshCw,
  Search,
  Sparkles,
  ThumbsUp,
  X,
  Youtube,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { apiRequest, ApiError } from '../lib/api';
import type {
  CommentAnalysisJob,
  CommentAnalysisRecord,
  CommentSentiment,
  CommentsIntelligenceSummary,
  CommentTopicCluster,
  Locale,
  ModuleId,
  SpamRiskLevel,
  YouTubeChannelItem,
  YouTubeCommentItem,
  YouTubeVideoItem,
} from '../types/studio';

interface CommentsViewProps {
  locale: Locale;
  initialChannelId?: string;
  onNavigate: (moduleId: ModuleId) => void;
}

type CommentsTab = 'overview' | 'topics' | 'questions' | 'explorer';

function sentimentBadgeClass(sentiment: CommentSentiment): string {
  switch (sentiment) {
    case 'POSITIVE':
      return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
    case 'NEGATIVE':
      return 'bg-rose-500/10 text-rose-700 dark:text-rose-300';
    case 'MIXED':
      return 'bg-amber-500/10 text-amber-700 dark:text-amber-300';
    case 'NEUTRAL':
      return 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300';
    default:
      return 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400';
  }
}

function spamBadgeClass(spam: SpamRiskLevel): string {
  switch (spam) {
    case 'HIGH':
      return 'bg-rose-500/10 text-rose-700 dark:text-rose-300';
    case 'MEDIUM':
      return 'bg-amber-500/10 text-amber-700 dark:text-amber-300';
    case 'LOW':
      return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
    default:
      return 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400';
  }
}

/**
 * Strictly read-only Comments Intelligence & Explorer workspace (Module 12 — Phase 4).
 * Zero comment posting, reply, editing, deletion, hiding, or moderation controls exist.
 */
export const CommentsView: React.FC<CommentsViewProps> = ({
  locale,
  initialChannelId,
  onNavigate,
}) => {
  const t = TRANSLATIONS[locale];
  const cm = t.comments;
  const ci = t.phase4.commentsIntel;

  const [activeTab, setActiveTab] = useState<CommentsTab>('overview');
  const [channels, setChannels] = useState<YouTubeChannelItem[]>([]);
  const [selectedChannelId, setSelectedChannelId] = useState(initialChannelId || '');
  const [videos, setVideos] = useState<YouTubeVideoItem[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState('all');

  // Intelligence state
  const [summary, setSummary] = useState<CommentsIntelligenceSummary | null>(null);
  const [sentimentFilter, setSentimentFilter] = useState<CommentSentiment | 'ALL'>('ALL');
  const [spamFilter, setSpamFilter] = useState<SpamRiskLevel | 'ALL'>('ALL');
  const [analyzedItems, setAnalyzedItems] = useState<CommentAnalysisRecord[]>([]);
  const [analyzedTotal, setAnalyzedTotal] = useState(0);
  const [topics, setTopics] = useState<CommentTopicCluster[]>([]);
  const [questions, setQuestions] = useState<CommentAnalysisRecord[]>([]);
  const [activeJob, setActiveJob] = useState<CommentAnalysisJob | null>(null);

  // Source comment inspector modal
  const [inspectedComment, setInspectedComment] = useState<{
    comment: {
      id: string;
      youtubeCommentId: string;
      videoId: string;
      youtubeVideoId: string;
      videoTitle: string;
      authorDisplayName: string | null;
      textDisplay: string;
      likeCount: number;
      publishedAt: string | null;
    };
    analysis: CommentAnalysisRecord | null;
  } | null>(null);

  // Raw explorer state
  const [search, setSearch] = useState('');
  const [rawComments, setRawComments] = useState<YouTubeCommentItem[]>([]);
  const [rawTotal, setRawTotal] = useState(0);
  const [expandedThreads, setExpandedThreads] = useState<Record<string, boolean>>({});

  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const fmtTime = (iso: string | null) => {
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
      setError(err instanceof ApiError ? err.message : 'Failed to load channels.');
    }
  }, [initialChannelId]);

  const loadChannelVideos = useCallback(async () => {
    if (!selectedChannelId) {
      setVideos([]);
      return;
    }
    try {
      const res = await apiRequest<{ videos: YouTubeVideoItem[] }>(
        `/api/v1/youtube/channels/${encodeURIComponent(selectedChannelId)}/videos?limit=50`,
      );
      setVideos(res.videos);
    } catch {
      setVideos([]);
    }
  }, [selectedChannelId]);

  const loadIntelligenceData = useCallback(async () => {
    if (!selectedChannelId) {
      setSummary(null);
      setAnalyzedItems([]);
      setTopics([]);
      setQuestions([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const base = new URLSearchParams({ channelId: selectedChannelId });
      if (selectedVideoId !== 'all') base.set('videoId', selectedVideoId);

      const sentimentParams = new URLSearchParams(base);
      sentimentParams.set('limit', '40');
      if (sentimentFilter !== 'ALL') sentimentParams.set('sentiment', sentimentFilter);
      if (spamFilter !== 'ALL') sentimentParams.set('spamRisk', spamFilter);

      const [sumRes, sentRes, topicRes, qRes] = await Promise.all([
        apiRequest<CommentsIntelligenceSummary>(
          `/api/v1/intelligence/comments/summary?${base.toString()}`,
        ),
        apiRequest<{ items: CommentAnalysisRecord[]; total: number }>(
          `/api/v1/intelligence/comments/sentiment?${sentimentParams.toString()}`,
        ),
        apiRequest<{ topics: CommentTopicCluster[] }>(
          `/api/v1/intelligence/comments/topics?${base.toString()}&limit=30`,
        ),
        apiRequest<{ items: CommentAnalysisRecord[] }>(
          `/api/v1/intelligence/comments/questions?${base.toString()}&limit=40`,
        ),
      ]);

      setSummary(sumRes);
      setActiveJob(sumRes.latestJob);
      setAnalyzedItems(sentRes.items);
      setAnalyzedTotal(sentRes.total);
      setTopics(topicRes.topics);
      setQuestions(qRes.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load comments intelligence.');
    } finally {
      setLoading(false);
    }
  }, [selectedChannelId, selectedVideoId, sentimentFilter, spamFilter]);

  const loadRawComments = useCallback(async () => {
    if (!selectedChannelId) {
      setRawComments([]);
      setRawTotal(0);
      return;
    }
    try {
      const params = new URLSearchParams({ limit: '50' });
      if (selectedVideoId !== 'all') params.set('videoId', selectedVideoId);
      if (search.trim()) params.set('search', search.trim());

      const res = await apiRequest<{ comments: YouTubeCommentItem[]; total: number }>(
        `/api/v1/youtube/channels/${encodeURIComponent(selectedChannelId)}/comments?${params.toString()}`,
      );
      setRawComments(res.comments);
      setRawTotal(res.total);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load comments.');
    }
  }, [selectedChannelId, selectedVideoId, search]);

  useEffect(() => {
    void loadChannels();
  }, [loadChannels]);

  useEffect(() => {
    setSelectedVideoId('all');
    void loadChannelVideos();
  }, [selectedChannelId, loadChannelVideos]);

  useEffect(() => {
    if (selectedChannelId) {
      void loadIntelligenceData();
      if (activeTab === 'explorer') {
        void loadRawComments();
      }
    } else if (channels.length === 0) {
      setLoading(false);
    }
  }, [selectedChannelId, activeTab, loadIntelligenceData, loadRawComments, channels.length]);

  // Poll active analysis job when QUEUED or PROCESSING
  useEffect(() => {
    if (!activeJob || (activeJob.status !== 'QUEUED' && activeJob.status !== 'PROCESSING')) {
      return;
    }
    const timer = window.setInterval(async () => {
      try {
        const res = await apiRequest<{ job: CommentAnalysisJob }>(
          `/api/v1/intelligence/comments/jobs/${encodeURIComponent(activeJob.id)}`,
        );
        setActiveJob(res.job);
        if (res.job.status !== 'QUEUED' && res.job.status !== 'PROCESSING') {
          void loadIntelligenceData();
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [activeJob, loadIntelligenceData]);

  const handleSyncComments = async () => {
    if (!selectedChannelId) return;
    setSyncing(true);
    setError(null);
    setToast(null);
    try {
      await apiRequest('/api/v1/youtube/sync/trigger', {
        method: 'POST',
        body: {
          channelId: selectedChannelId,
          syncType: 'COMMENTS_SYNC',
          mode: 'INCREMENTAL',
          ...(selectedVideoId !== 'all' ? { videoId: selectedVideoId } : {}),
        },
      });
      setToast('Read-only comments sync job queued.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to trigger comments sync.');
    } finally {
      setSyncing(false);
    }
  };

  const handleStartAnalysis = async (forceReanalyze = false) => {
    if (!selectedChannelId) return;
    setAnalyzing(true);
    setError(null);
    setToast(null);
    try {
      const res = await apiRequest<{ job: CommentAnalysisJob }>(
        '/api/v1/intelligence/comments/analyze',
        {
          method: 'POST',
          body: {
            channelId: selectedChannelId,
            ...(selectedVideoId !== 'all' ? { videoId: selectedVideoId } : {}),
            language: locale,
            forceReanalyze,
          },
        },
      );
      setActiveJob(res.job);
      setToast('Read-only AI comments analysis started.');
      void loadIntelligenceData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to start comments analysis.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleInspectSource = async (commentId: string) => {
    try {
      const res = await apiRequest<{
        comment: {
          id: string;
          youtubeCommentId: string;
          videoId: string;
          youtubeVideoId: string;
          videoTitle: string;
          authorDisplayName: string | null;
          textDisplay: string;
          likeCount: number;
          publishedAt: string | null;
          analysis?: CommentAnalysisRecord | null;
        };
        analysis?: CommentAnalysisRecord | null;
      }>(`/api/v1/intelligence/comments/${encodeURIComponent(commentId)}`);
      setInspectedComment({
        comment: res.comment,
        analysis: res.analysis ?? res.comment.analysis ?? null,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load source comment.');
    }
  };

  const selectedChannel = channels.find((c) => c.id === selectedChannelId) ?? null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {ci.heading}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{ci.subheading}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              void loadIntelligenceData();
              if (activeTab === 'explorer') void loadRawComments();
            }}
            disabled={loading || !selectedChannelId}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.common.refresh}</span>
          </button>

          {selectedChannel?.connectionStatus === 'CONNECTED' && (
            <button
              type="button"
              onClick={() => void handleSyncComments()}
              disabled={syncing}
              className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <MessageSquareText className="w-3.5 h-3.5" />
              <span>{ci.syncCommentsBtn}</span>
            </button>
          )}

          {selectedChannelId && (
            <button
              type="button"
              onClick={() => void handleStartAnalysis(false)}
              disabled={analyzing || (summary?.totalSyncedComments ?? 0) === 0}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-45 text-white cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{analyzing ? ci.analyzing : ci.analyzeBtn}</span>
            </button>
          )}
        </div>
      </div>

      {/* Explicit Read-Only Lock Banner */}
      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] flex items-start gap-3 text-xs text-slate-600 dark:text-slate-300">
        <Lock className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {ci.readOnlyBannerTitle}:
          </span>{' '}
          <span>{ci.readOnlyBannerBody}</span>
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
          {/* Scope Selector + Tabs */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedChannelId}
                onChange={(e) => setSelectedChannelId(e.target.value)}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
              >
                {channels.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.title}
                  </option>
                ))}
              </select>

              <select
                value={selectedVideoId}
                onChange={(e) => setSelectedVideoId(e.target.value)}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 max-w-xs"
              >
                <option value="all">{cm.allVideos}</option>
                {videos.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'overview', label: ci.tabOverview },
                  { id: 'topics', label: ci.tabTopics },
                  { id: 'questions', label: ci.tabQuestions },
                  { id: 'explorer', label: ci.tabExplorer },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {activeJob && (
            <div className="px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {ci.jobStatusBanner}:
                </span>
                <span className="px-2 py-0.5 rounded font-mono bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]">
                  {activeJob.status}
                </span>
                <span className="font-mono tabular-nums text-slate-500">
                  {activeJob.processedComments} / {activeJob.totalComments}
                </span>
              </div>
              {activeJob.errorMessageSafe && (
                <span className="text-rose-600 dark:text-rose-400 font-mono">
                  {activeJob.errorMessageSafe}
                </span>
              )}
            </div>
          )}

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

          {/* KPI Strip */}
          {summary && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: ci.totalSynced, value: summary.totalSyncedComments },
                { label: ci.analyzedCount, value: summary.analyzedComments },
                { label: ci.questionsCount, value: summary.questionCount },
                { label: ci.topicClustersCount, value: summary.topicClusterCount },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4"
                >
                  <div className="text-xs text-slate-500 dark:text-slate-400">{kpi.label}</div>
                  <div className="mt-2 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {kpi.value}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ================= TAB 1: OVERVIEW & SENTIMENT ================= */}
          {activeTab === 'overview' && summary && (
            <div className="space-y-6">
              {summary.analyzedComments === 0 ? (
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
                  <Sparkles className="w-7 h-7 mx-auto text-slate-400" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {ci.noAnalyzedYetTitle}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    {ci.noAnalyzedYetBody}
                  </p>
                </div>
              ) : (
                <>
                  {/* Sentiment + Advisory Spam + Languages Cards */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                    <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {ci.sentimentTitle}
                      </h3>
                      {(
                        [
                          { key: 'POSITIVE', count: summary.sentimentBreakdown.positive, bar: 'bg-emerald-500' },
                          { key: 'NEUTRAL', count: summary.sentimentBreakdown.neutral, bar: 'bg-slate-400' },
                          { key: 'MIXED', count: summary.sentimentBreakdown.mixed, bar: 'bg-amber-500' },
                          { key: 'NEGATIVE', count: summary.sentimentBreakdown.negative, bar: 'bg-rose-500' },
                        ] as const
                      ).map((row) => {
                        const pct =
                          summary.analyzedComments > 0
                            ? Math.round((row.count / summary.analyzedComments) * 100)
                            : 0;
                        return (
                          <div key={row.key} className="space-y-1 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="text-slate-700 dark:text-slate-300">
                                {ci.sentimentLabels[row.key]}
                              </span>
                              <span className="font-mono tabular-nums text-slate-500">
                                {row.count} ({pct}%)
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div className={`h-full ${row.bar}`} style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-500" />
                        <span>{ci.spamRiskTitle}</span>
                      </h3>
                      <div className="space-y-2 text-xs">
                        {(
                          [
                            { key: 'HIGH', count: summary.spamRiskBreakdown.high },
                            { key: 'MEDIUM', count: summary.spamRiskBreakdown.medium },
                            { key: 'LOW', count: summary.spamRiskBreakdown.low },
                          ] as const
                        ).map((row) => (
                          <div key={row.key} className="flex items-center justify-between">
                            <span className={`px-2 py-0.5 rounded font-medium ${spamBadgeClass(row.key)}`}>
                              {ci.spamLabels[row.key]}
                            </span>
                            <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {row.count}
                            </span>
                          </div>
                        ))}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                        {ci.spamAdvisoryNote}
                      </p>
                    </div>

                    <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {ci.languageDistTitle}
                      </h3>
                      <div className="space-y-1.5 text-xs">
                        {summary.languageBreakdown.slice(0, 6).map((lang) => (
                          <div key={lang.language} className="flex items-center justify-between">
                            <span className="font-mono uppercase text-slate-700 dark:text-slate-300">
                              {lang.language}
                            </span>
                            <span className="font-mono tabular-nums text-slate-500">
                              {lang.count}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Filterable Analyzed Comments List */}
                  <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={sentimentFilter}
                          onChange={(e) =>
                            setSentimentFilter(e.target.value as CommentSentiment | 'ALL')
                          }
                          className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
                        >
                          <option value="ALL">{ci.allSentiments}</option>
                          {(['POSITIVE', 'NEUTRAL', 'NEGATIVE', 'MIXED', 'UNKNOWN'] as const).map(
                            (s) => (
                              <option key={s} value={s}>
                                {ci.sentimentLabels[s]}
                              </option>
                            ),
                          )}
                        </select>

                        <select
                          value={spamFilter}
                          onChange={(e) => setSpamFilter(e.target.value as SpamRiskLevel | 'ALL')}
                          className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
                        >
                          <option value="ALL">{ci.allSpamRisks}</option>
                          {(['LOW', 'MEDIUM', 'HIGH'] as const).map((sp) => (
                            <option key={sp} value={sp}>
                              {ci.spamLabels[sp]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-xs font-mono text-slate-500">{analyzedTotal} items</span>
                        <button
                          type="button"
                          onClick={() => void handleStartAnalysis(true)}
                          disabled={analyzing}
                          className="text-xs font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                        >
                          {ci.reanalyzeBtn}
                        </button>
                      </div>
                    </div>

                    <div className="divide-y divide-slate-200 dark:divide-slate-800">
                      {analyzedItems.map((rec) => (
                        <div key={rec.id} className="p-4 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`px-2 py-0.5 rounded font-medium ${sentimentBadgeClass(rec.sentiment)}`}>
                                {ci.sentimentLabels[rec.sentiment] ?? rec.sentiment}
                              </span>
                              <span className={`px-2 py-0.5 rounded font-medium ${spamBadgeClass(rec.spamRisk)}`}>
                                {ci.spamLabels[rec.spamRisk] ?? rec.spamRisk}
                              </span>
                              {rec.isQuestion && (
                                <span className="px-2 py-0.5 rounded bg-blue-500/10 text-[#2563EB] dark:text-[#60A5FA] font-medium">
                                  Question
                                </span>
                              )}
                              <span className="text-slate-500 font-mono">
                                {rec.videoTitle.slice(0, 60)}
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() => void handleInspectSource(rec.commentId)}
                              className="text-[#2563EB] dark:text-[#60A5FA] hover:underline font-medium cursor-pointer"
                            >
                              {ci.inspectSource}
                            </button>
                          </div>

                          <p className="text-sm text-slate-800 dark:text-slate-200">
                            {rec.textDisplay}
                          </p>

                          {rec.summary && (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {rec.summary}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                </>
              )}
            </div>
          )}

          {/* ================= TAB 2: TOPIC CLUSTERS ================= */}
          {activeTab === 'topics' && (
            <div className="space-y-4">
              {topics.length === 0 ? (
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
                  <Layers className="w-7 h-7 mx-auto text-slate-400" />
                  <p className="text-xs text-slate-500 dark:text-slate-400">{ci.noTopicsYet}</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {topics.map((cluster) => (
                    <article
                      key={cluster.id}
                      className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {cluster.label}
                          </h3>
                          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                            {ci.firstLastObserved}:{' '}
                            {cluster.firstObservedAt ? cluster.firstObservedAt.slice(0, 10) : '—'} →{' '}
                            {cluster.lastObservedAt ? cluster.lastObservedAt.slice(0, 10) : '—'}
                          </div>
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA] text-xs font-mono font-semibold">
                          {cluster.commentCount}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-2 text-[11px] font-mono">
                        <span className="text-emerald-600 dark:text-emerald-400">
                          +{cluster.positiveCount}
                        </span>
                        <span className="text-slate-500">~{cluster.neutralCount}</span>
                        <span className="text-amber-600 dark:text-amber-400">
                          ±{cluster.mixedCount}
                        </span>
                        <span className="text-rose-600 dark:text-rose-400">
                          -{cluster.negativeCount}
                        </span>
                      </div>

                      {cluster.sampleQuestion && (
                        <div className="text-xs bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 rounded-lg p-2.5 text-slate-700 dark:text-slate-300">
                          <span className="font-semibold">Q:</span> {cluster.sampleQuestion}
                        </div>
                      )}

                      {cluster.sampleComments.length > 0 && (
                        <div className="space-y-1.5 pt-1">
                          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                            {ci.sampleComments}
                          </div>
                          {cluster.sampleComments.map((sc) => (
                            <div
                              key={sc.commentId}
                              className="flex items-start justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800/80 pt-1.5"
                            >
                              <span className="line-clamp-2">{sc.textSnippet}</span>
                              <button
                                type="button"
                                onClick={() => void handleInspectSource(sc.commentId)}
                                className="text-[#2563EB] dark:text-[#60A5FA] hover:underline shrink-0 cursor-pointer"
                              >
                                {ci.inspectSource}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================= TAB 3: QUESTIONS & CONTENT OPPORTUNITIES ================= */}
          {activeTab === 'questions' && (
            <div className="space-y-3">
              {questions.length === 0 ? (
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
                  <HelpCircle className="w-7 h-7 mx-auto text-slate-400" />
                  <p className="text-xs text-slate-500 dark:text-slate-400">{ci.noQuestionsYet}</p>
                </div>
              ) : (
                questions.map((q) => (
                  <article
                    key={q.id}
                    className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {q.questionText || q.textDisplay}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {q.videoTitle} · {fmtTime(q.publishedAt)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleInspectSource(q.commentId)}
                        className="text-xs font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline shrink-0 cursor-pointer"
                      >
                        {ci.inspectSource}
                      </button>
                    </div>

                    {q.contentOpportunity && (
                      <div className="rounded-lg bg-blue-50/60 dark:bg-blue-950/25 border border-blue-200 dark:border-blue-900/50 p-3 text-xs text-slate-800 dark:text-slate-200">
                        <span className="font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                          {ci.contentOpportunity}:
                        </span>{' '}
                        {q.contentOpportunity}
                      </div>
                    )}
                  </article>
                ))
              )}
            </div>
          )}

          {/* ================= TAB 4: RAW COMMENTS EXPLORER (PRESERVED PHASE 2) ================= */}
          {activeTab === 'explorer' && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={cm.searchPlaceholder}
                    className="w-full ps-9 pe-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
                  />
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {rawTotal} threads
                </span>
              </div>

              {rawComments.length === 0 ? (
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
                  <MessageSquareText className="w-7 h-7 mx-auto text-slate-400" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {cm.noCommentsTitle}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    {cm.noCommentsBody}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {rawComments.map((comment) => {
                    const replies = comment.replies ?? [];
                    const isExpanded = Boolean(expandedThreads[comment.id]);
                    return (
                      <article
                        key={comment.id}
                        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {comment.authorDisplayName || 'YouTube Viewer'}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {fmtTime(comment.publishedAt)}
                            </div>
                          </div>
                          <a
                            href={`https://www.youtube.com/watch?v=${encodeURIComponent(comment.youtubeVideoId)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline shrink-0 max-w-[220px] truncate"
                          >
                            <span className="truncate">{comment.videoTitle}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        </div>

                        <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                          {comment.textDisplay}
                        </p>

                        <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <ThumbsUp className="w-3.5 h-3.5" />
                            {comment.likeCount} {cm.likes}
                          </span>
                          {replies.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedThreads((prev) => ({
                                  ...prev,
                                  [comment.id]: !prev[comment.id],
                                }))
                              }
                              className="inline-flex items-center gap-1 font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                            >
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {isExpanded ? cm.hideReplies : cm.showReplies} ({replies.length})
                              </span>
                            </button>
                          )}
                        </div>

                        {isExpanded && replies.length > 0 && (
                          <div className="ms-6 ps-4 border-s-2 border-slate-200 dark:border-slate-800 space-y-3 pt-2">
                            {replies.map((reply) => (
                              <div key={reply.id} className="space-y-1">
                                <div className="flex items-center gap-2 text-xs">
                                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                                    {reply.authorDisplayName || 'YouTube Viewer'}
                                  </span>
                                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                    {fmtTime(reply.publishedAt)}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                                  {reply.textDisplay}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Source Comment Traceability Modal */}
      {inspectedComment && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl max-w-xl w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {ci.sourceModalTitle}
              </h2>
              <button
                type="button"
                onClick={() => setInspectedComment(null)}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-500">
                <span>{inspectedComment.comment.authorDisplayName || 'YouTube Viewer'}</span>
                <span className="font-mono">{fmtTime(inspectedComment.comment.publishedAt)}</span>
              </div>
              <p className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                {inspectedComment.comment.textDisplay}
              </p>
              <a
                href={`https://www.youtube.com/watch?v=${encodeURIComponent(inspectedComment.comment.youtubeVideoId)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#60A5FA] hover:underline"
              >
                <span>{inspectedComment.comment.videoTitle}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            {inspectedComment.analysis && (
              <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2 text-xs">
                <div className="flex flex-wrap gap-2">
                  <span
                    className={`px-2 py-0.5 rounded font-medium ${sentimentBadgeClass(inspectedComment.analysis.sentiment)}`}
                  >
                    {ci.sentimentLabels[inspectedComment.analysis.sentiment]}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded font-medium ${spamBadgeClass(inspectedComment.analysis.spamRisk)}`}
                  >
                    {ci.spamLabels[inspectedComment.analysis.spamRisk]}
                  </span>
                  {inspectedComment.analysis.detectedLanguage && (
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono uppercase">
                      {inspectedComment.analysis.detectedLanguage}
                    </span>
                  )}
                </div>
                {inspectedComment.analysis.summary && (
                  <p className="text-slate-700 dark:text-slate-300">
                    {inspectedComment.analysis.summary}
                  </p>
                )}
                {inspectedComment.analysis.contentOpportunity && (
                  <p className="text-[#2563EB] dark:text-[#60A5FA]">
                    <strong>{ci.contentOpportunity}:</strong>{' '}
                    {inspectedComment.analysis.contentOpportunity}
                  </p>
                )}
                {inspectedComment.analysis.spamReason && (
                  <p className="text-amber-600 dark:text-amber-400">
                    {inspectedComment.analysis.spamReason}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
