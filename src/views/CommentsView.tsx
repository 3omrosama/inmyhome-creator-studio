import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Lock,
  MessageSquareText,
  RefreshCw,
  Search,
  ThumbsUp,
  Youtube,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { apiRequest, ApiError } from '../lib/api';
import type {
  Locale,
  ModuleId,
  YouTubeChannelItem,
  YouTubeCommentItem,
  YouTubeVideoItem,
} from '../types/studio';

interface CommentsViewProps {
  locale: Locale;
  initialChannelId?: string;
  onNavigate: (moduleId: ModuleId) => void;
}

/**
 * Strictly read-only Comments Explorer (Module 12 — Phase 2 Foundation).
 * No reply submission, comment creation, editing, deletion, or moderation actions exist.
 */
export const CommentsView: React.FC<CommentsViewProps> = ({
  locale,
  initialChannelId,
  onNavigate,
}) => {
  const t = TRANSLATIONS[locale];
  const cm = t.comments;

  const [channels, setChannels] = useState<YouTubeChannelItem[]>([]);
  const [selectedChannelId, setSelectedChannelId] = useState(initialChannelId || '');
  const [videos, setVideos] = useState<YouTubeVideoItem[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState('all');
  const [search, setSearch] = useState('');

  const [comments, setComments] = useState<YouTubeCommentItem[]>([]);
  const [total, setTotal] = useState(0);
  const [expandedThreads, setExpandedThreads] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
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

  const loadComments = useCallback(async () => {
    if (!selectedChannelId) {
      setComments([]);
      setTotal(0);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: '50' });
      if (selectedVideoId !== 'all') params.set('videoId', selectedVideoId);
      if (search.trim()) params.set('search', search.trim());

      const res = await apiRequest<{ comments: YouTubeCommentItem[]; total: number }>(
        `/api/v1/youtube/channels/${encodeURIComponent(selectedChannelId)}/comments?${params.toString()}`,
      );
      setComments(res.comments);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load comments.');
    } finally {
      setLoading(false);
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
      void loadComments();
    } else if (channels.length === 0) {
      setLoading(false);
    }
  }, [selectedChannelId, loadComments, channels.length]);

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

  const toggleThread = (commentId: string) => {
    setExpandedThreads((prev) => ({ ...prev, [commentId]: !prev[commentId] }));
  };

  const selectedChannel = channels.find((c) => c.id === selectedChannelId) ?? null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {cm.heading}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{cm.subheading}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadComments()}
            disabled={loading || !selectedChannelId}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.common.refresh}</span>
          </button>

          {selectedChannel?.connectionStatus === 'CONNECTED' && (
            <button
              type="button"
              onClick={() => void handleSyncComments()}
              disabled={syncing}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white cursor-pointer"
            >
              <MessageSquareText className="w-3.5 h-3.5" />
              <span>{cm.syncCommentsNow}</span>
            </button>
          )}
        </div>
      </div>

      {/* Explicit Read-Only Banner */}
      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] flex items-start gap-3 text-xs text-slate-600 dark:text-slate-300">
        <Lock className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {cm.readOnlyNoticeTitle}:
          </span>{' '}
          <span>{cm.readOnlyNoticeBody}</span>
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
          {/* Filters */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center gap-3">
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

            <select
              value={selectedVideoId}
              onChange={(e) => setSelectedVideoId(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 max-w-xs"
            >
              <option value="all">{cm.allVideos}</option>
              {videos.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.title}
                </option>
              ))}
            </select>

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
              {total} threads
            </span>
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

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              {t.common.loading}
            </div>
          ) : comments.length === 0 ? (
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
              {comments.map((comment) => {
                const replies = comment.replies ?? [];
                const isExpanded = Boolean(expandedThreads[comment.id]);
                return (
                  <article
                    key={comment.id}
                    className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {comment.authorProfileImageUrl ? (
                          <img
                            src={comment.authorProfileImageUrl}
                            alt={comment.authorDisplayName || 'Viewer'}
                            className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xs font-semibold text-slate-500 shrink-0">
                            {(comment.authorDisplayName || '?').slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {comment.authorDisplayName || 'YouTube Viewer'}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {fmtTime(comment.publishedAt)}
                          </div>
                        </div>
                      </div>

                      <a
                        href={`https://www.youtube.com/watch?v=${encodeURIComponent(comment.youtubeVideoId)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline shrink-0 max-w-[220px] truncate"
                        title={comment.videoTitle}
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
                          onClick={() => toggleThread(comment.id)}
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
                            <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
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
        </>
      )}
    </div>
  );
};
