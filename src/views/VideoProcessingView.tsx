import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Film,
  ListOrdered,
  Play,
  RefreshCw,
  RotateCcw,
  Scissors,
  Search,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { apiRequest, ApiError, uploadFileWithProgress } from '../lib/api';
import type {
  FfmpegRuntimeInfo,
  Locale,
  MediaAsset,
  MediaDeadAirAnalysis,
  MediaProcessingJob,
  MediaProcessingProfile,
  MediaProcessingProfileCode,
  ModuleId,
} from '../types/studio';

interface SyncedVideoOption {
  id: string;
  title: string;
  youtubeVideoId: string;
}

interface VideoProcessingViewProps {
  locale: Locale;
  initialAssetId?: string | null;
  initialTab?: 'library' | 'jobs';
  onNavigate: (
    moduleId: ModuleId,
    arg?: { videoId?: string; assetId?: string },
  ) => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function formatDuration(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec)) return '—';
  const total = Math.max(0, Math.floor(sec));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatCutTimestamp(sec: number): string {
  if (!Number.isFinite(sec)) return '00:00.0';
  const clamped = Math.max(0, sec);
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  const sStr = s.toFixed(1).padStart(4, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sStr}` : `${String(m).padStart(2, '0')}:${sStr}`;
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case 'COMPLETED':
      return 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20';
    case 'PROCESSING':
    case 'PROBING':
    case 'QUEUED':
      return 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20';
    case 'FAILED':
      return 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20';
    case 'CANCELLED':
      return 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20';
    default:
      return 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20';
  }
}

export function VideoProcessingView({
  locale,
  initialAssetId = null,
  initialTab = 'library',
  onNavigate,
}: VideoProcessingViewProps) {
  const t = TRANSLATIONS[locale];
  const m = t.phase5.media;

  const [tab, setTab] = useState<'library' | 'jobs'>(initialTab);
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [jobs, setJobs] = useState<MediaProcessingJob[]>([]);
  const [profiles, setProfiles] = useState<MediaProcessingProfile[]>([]);
  const [runtime, setRuntime] = useState<FfmpegRuntimeInfo | null>(null);
  const [ytVideos, setYtVideos] = useState<SyncedVideoOption[]>([]);

  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(initialAssetId);
  const [selectedDetail, setSelectedDetail] = useState<{
    asset: MediaAsset;
    derivatives: MediaAsset[];
    recentJobs: MediaProcessingJob[];
  } | null>(null);

  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Upload form state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [linkedYoutubeVideoId, setLinkedYoutubeVideoId] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  // Profile run state
  const [runningProfile, setRunningProfile] = useState<MediaProcessingProfileCode | null>(null);

  // Dead air / cut list (yt-edit) state
  const [deadAirFloor, setDeadAirFloor] = useState('0.6');
  const [deadAirRunning, setDeadAirRunning] = useState(false);
  const [deadAirResult, setDeadAirResult] = useState<MediaDeadAirAnalysis | null>(null);
  const [deadAirError, setDeadAirError] = useState<string | null>(null);
  const [deadAirUnavailable, setDeadAirUnavailable] = useState(false);

  const loadWorkspaceData = useCallback(async () => {
    setError(null);
    try {
      const [assetsRes, jobsRes, profilesRes] = await Promise.all([
        apiRequest<{ items: MediaAsset[]; total: number }>(
          `/api/v1/media/assets?limit=50${search.trim() ? `&search=${encodeURIComponent(search.trim())}` : ''}`,
        ),
        apiRequest<{ items: MediaProcessingJob[]; total: number }>('/api/v1/media/jobs?limit=40'),
        apiRequest<{ profiles: MediaProcessingProfile[]; runtime: FfmpegRuntimeInfo }>(
          '/api/v1/media/profiles',
        ),
      ]);
      setAssets(assetsRes.items);
      setJobs(jobsRes.items);
      setProfiles(profilesRes.profiles);
      setRuntime(profilesRes.runtime);

      if (!selectedAssetId && assetsRes.items.length > 0) {
        setSelectedAssetId(assetsRes.items[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load media library.');
    } finally {
      setLoading(false);
    }
  }, [search, selectedAssetId]);

  const loadAssetDetail = useCallback(async (assetId: string) => {
    try {
      const detail = await apiRequest<{
        asset: MediaAsset;
        derivatives: MediaAsset[];
        recentJobs: MediaProcessingJob[];
      }>(`/api/v1/media/assets/${encodeURIComponent(assetId)}`);
      setSelectedDetail(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load asset details.');
    }
  }, []);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  useEffect(() => {
    // Best-effort load synced YouTube videos for optional linking
    apiRequest<{ items?: Array<{ id: string; title: string; youtubeVideoId: string }> }>(
      '/api/v1/youtube/videos?limit=50',
    )
      .then((res) => {
        if (Array.isArray(res?.items)) {
          setYtVideos(res.items);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setDeadAirResult(null);
    setDeadAirError(null);
    setDeadAirUnavailable(false);
    if (selectedAssetId) {
      void loadAssetDetail(selectedAssetId);
    } else {
      setSelectedDetail(null);
    }
  }, [selectedAssetId, loadAssetDetail]);

  // Poll automatically while any job is QUEUED or PROCESSING
  useEffect(() => {
    const hasActiveJobs = jobs.some((j) => j.status === 'QUEUED' || j.status === 'PROCESSING');
    if (!hasActiveJobs) return;
    const timer = setInterval(() => {
      void loadWorkspaceData();
      if (selectedAssetId) void loadAssetDetail(selectedAssetId);
    }, 3000);
    return () => clearInterval(timer);
  }, [jobs, loadWorkspaceData, loadAssetDetail, selectedAssetId]);

  const handleUpload = async () => {
    if (!selectedFile) return;
    setUploading(true);
    setUploadProgress(0);
    setError(null);
    setFeedback(null);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      if (uploadTitle.trim()) formData.append('title', uploadTitle.trim());
      if (linkedYoutubeVideoId) formData.append('youtubeVideoId', linkedYoutubeVideoId);

      const res = await uploadFileWithProgress<{
        asset: MediaAsset;
        probeJob: MediaProcessingJob | null;
      }>('/api/v1/media/assets', formData, (pct) => setUploadProgress(pct));

      setSelectedFile(null);
      setUploadTitle('');
      setLinkedYoutubeVideoId('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      setSelectedAssetId(res.asset.id);
      setFeedback(`Uploaded "${res.asset.title}" (${formatBytes(res.asset.sizeBytes)}).`);
      await loadWorkspaceData();
      await loadAssetDetail(res.asset.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Media upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleRunProfile = async (assetId: string, profileCode: MediaProcessingProfileCode) => {
    setRunningProfile(profileCode);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ job: MediaProcessingJob; queuedInBullMq: boolean }>(
        `/api/v1/media/assets/${encodeURIComponent(assetId)}/process`,
        {
          method: 'POST',
          body: { profileCode },
        },
      );
      setFeedback(`Enqueued ${profileCode} processing job (${res.job.id.slice(0, 8)}).`);
      await loadWorkspaceData();
      await loadAssetDetail(assetId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to enqueue processing job.');
    } finally {
      setRunningProfile(null);
    }
  };

  const handleRunDeadAir = async (assetId: string) => {
    setDeadAirRunning(true);
    setDeadAirError(null);
    setDeadAirUnavailable(false);
    const parsedFloor = deadAirFloor.trim() === '' ? undefined : Number(deadAirFloor);
    try {
      const res = await apiRequest<MediaDeadAirAnalysis>(
        `/api/v1/media/assets/${encodeURIComponent(assetId)}/deadair`,
        {
          method: 'POST',
          body: {
            ...(parsedFloor !== undefined && Number.isFinite(parsedFloor)
              ? { floor: parsedFloor }
              : {}),
          },
        },
      );
      setDeadAirResult(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 503 && err.code === 'TOOLKIT_NOT_INSTALLED') {
        setDeadAirUnavailable(true);
      } else if (err instanceof ApiError && err.status === 400 && err.code === 'TRANSCRIPT_REQUIRED') {
        setDeadAirError(m.deadAirNoTranscript);
      } else {
        setDeadAirError(err instanceof ApiError ? err.message : 'Failed to analyze dead air.');
      }
    } finally {
      setDeadAirRunning(false);
    }
  };

  const handleRetryJob = async (jobId: string) => {
    setError(null);
    try {
      await apiRequest(`/api/v1/media/jobs/${encodeURIComponent(jobId)}/retry`, {
        method: 'POST',
      });
      await loadWorkspaceData();
      if (selectedAssetId) await loadAssetDetail(selectedAssetId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to retry job.');
    }
  };

  const handleCancelJob = async (jobId: string) => {
    setError(null);
    try {
      await apiRequest(`/api/v1/media/jobs/${encodeURIComponent(jobId)}/cancel`, {
        method: 'POST',
      });
      await loadWorkspaceData();
      if (selectedAssetId) await loadAssetDetail(selectedAssetId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel job.');
    }
  };

  const handleDeleteAsset = async (assetId: string) => {
    setError(null);
    try {
      await apiRequest(`/api/v1/media/assets/${encodeURIComponent(assetId)}`, {
        method: 'DELETE',
      });
      if (selectedAssetId === assetId) {
        setSelectedAssetId(null);
        setSelectedDetail(null);
      }
      await loadWorkspaceData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete media asset.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{m.heading}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{m.subheading}</p>
        </div>
        <div className="flex items-center gap-2">
          {runtime && (
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border ${
                runtime.ffmpegAvailable && runtime.ffprobeAvailable
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                  : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
              }`}
            >
              {runtime.ffmpegAvailable && runtime.ffprobeAvailable ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5" />
              )}
              {runtime.ffmpegAvailable && runtime.ffprobeAvailable
                ? m.runtimeAvailable
                : m.runtimeUnavailable}
            </span>
          )}
          <button
            type="button"
            onClick={() => void loadWorkspaceData()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {t.common.refresh}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setTab('library')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            tab === 'library'
              ? 'border-[#2563EB] text-[#2563EB] dark:text-blue-400'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          {m.tabLibrary} ({assets.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('jobs')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            tab === 'jobs'
              ? 'border-[#2563EB] text-[#2563EB] dark:text-blue-400'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          {m.tabJobs} ({jobs.length})
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-500/10 border border-red-500/20 text-sm text-red-600 dark:text-red-400 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-sm text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {tab === 'library' ? (
        <div className="space-y-6">
          {/* Upload Panel */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <Upload className="w-4 h-4 text-[#2563EB]" />
                  {m.uploadTitle}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {m.uploadDropHint}
                </p>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 hidden md:inline">
                {m.uploadFormatsHint}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Media File
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/mp4,video/quicktime,video/webm,video/x-matroska,audio/mpeg,audio/wav,audio/mp4,.mp4,.mov,.webm,.mkv,.mp3,.wav,.m4a"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                  className="block w-full text-xs text-slate-600 dark:text-slate-300 file:me-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-slate-100 dark:file:bg-slate-800 file:text-slate-700 dark:file:text-slate-200 hover:file:bg-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  {m.assetTitleLabel}
                </label>
                <input
                  type="text"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder={m.assetTitlePlaceholder}
                  className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  {m.linkVideoLabel}
                </label>
                <select
                  value={linkedYoutubeVideoId}
                  onChange={(e) => setLinkedYoutubeVideoId(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A]"
                >
                  <option value="">{m.noLinkedVideo}</option>
                  {ytVideos.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.title}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={!selectedFile || uploading}
                onClick={() => void handleUpload()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-lg cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                {uploading ? `${m.uploading} (${uploadProgress}%)` : m.uploadBtn}
              </button>
            </div>

            {uploading && (
              <div className="w-full bg-slate-200 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-[#2563EB] h-2 transition-all duration-200"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            )}
          </div>

          {/* Library Split Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Asset List */}
            <div className="lg:col-span-5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute start-3 top-2.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={m.searchPlaceholder}
                  className="w-full ps-9 pe-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent"
                />
              </div>

              {loading ? (
                <div className="py-12 text-center text-sm text-slate-500">{t.common.loading}</div>
              ) : assets.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <Film className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="text-sm font-medium">{m.noAssetsTitle}</p>
                  <p className="text-xs text-slate-500 max-w-xs mx-auto">{m.noAssetsBody}</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[580px] overflow-y-auto">
                  {assets.map((asset) => {
                    const active = asset.id === selectedAssetId;
                    return (
                      <button
                        key={asset.id}
                        type="button"
                        onClick={() => setSelectedAssetId(asset.id)}
                        className={`w-full text-start p-3 transition-colors rounded-lg cursor-pointer ${
                          active
                            ? 'bg-blue-500/10 border border-blue-500/20'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-medium truncate">{asset.title}</p>
                            <p className="text-xs text-slate-500 truncate mt-0.5">
                              {asset.originalFileName || asset.mimeType}
                            </p>
                          </div>
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 rounded border shrink-0 ${statusBadgeClass(asset.status)}`}
                          >
                            {asset.status}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 text-xs text-slate-500 mt-2 tabular-nums">
                          <span>{formatDuration(asset.metadata.durationSec)}</span>
                          <span>
                            {asset.metadata.width && asset.metadata.height
                              ? `${asset.metadata.width}x${asset.metadata.height}`
                              : asset.mimeType}
                          </span>
                          <span>{formatBytes(asset.sizeBytes)}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Selected Asset Detail & Processing Actions */}
            <div className="lg:col-span-7 space-y-5">
              {!selectedDetail ? (
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">
                  {m.noAssetsBody}
                </div>
              ) : (
                <>
                  {/* Preview & Quick Navigation */}
                  <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold truncate">
                          {selectedDetail.asset.title}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          SHA-256: <code className="font-mono">{selectedDetail.asset.sha256Checksum.slice(0, 16)}…</code>
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate('chapters-generator', { videoId: selectedDetail.asset.id })
                          }
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <ListOrdered className="w-3.5 h-3.5" />
                          {m.openChapters}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate('shorts-discovery', { videoId: selectedDetail.asset.id })
                          }
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Scissors className="w-3.5 h-3.5" />
                          {m.openShorts}
                        </button>
                        <a
                          href={`${selectedDetail.asset.streamUrl}?download=1`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {m.downloadFile}
                        </a>
                        <button
                          type="button"
                          onClick={() => void handleDeleteAsset(selectedDetail.asset.id)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 border border-red-500/20 rounded-lg hover:bg-red-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {m.deleteAsset}
                        </button>
                      </div>
                    </div>

                    {/* Authenticated Media Player */}
                    <div className="rounded-lg overflow-hidden bg-slate-950 border border-slate-800">
                      {selectedDetail.asset.mimeType.startsWith('audio/') ? (
                        <div className="p-6">
                          <audio controls className="w-full" src={selectedDetail.asset.streamUrl} />
                        </div>
                      ) : (
                        <video
                          key={selectedDetail.asset.id}
                          controls
                          preload="metadata"
                          className="w-full max-h-[320px] bg-black"
                          src={selectedDetail.asset.streamUrl}
                        />
                      )}
                    </div>

                    {/* FFprobe Metadata Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1">
                      <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
                        <p className="text-[11px] text-slate-500">{m.duration}</p>
                        <p className="text-sm font-semibold tabular-nums mt-0.5">
                          {formatDuration(selectedDetail.asset.metadata.durationSec)}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
                        <p className="text-[11px] text-slate-500">{m.resolution}</p>
                        <p className="text-sm font-semibold tabular-nums mt-0.5">
                          {selectedDetail.asset.metadata.width && selectedDetail.asset.metadata.height
                            ? `${selectedDetail.asset.metadata.width}×${selectedDetail.asset.metadata.height}`
                            : '—'}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
                        <p className="text-[11px] text-slate-500">{m.codecs}</p>
                        <p className="text-sm font-semibold mt-0.5 truncate">
                          {[selectedDetail.asset.metadata.videoCodec, selectedDetail.asset.metadata.audioCodec]
                            .filter(Boolean)
                            .join(' / ') || '—'}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
                        <p className="text-[11px] text-slate-500">{m.fileSize}</p>
                        <p className="text-sm font-semibold tabular-nums mt-0.5">
                          {formatBytes(selectedDetail.asset.sizeBytes)}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
                        <p className="text-[11px] text-slate-500">{m.compatibility}</p>
                        <p className="text-xs font-semibold mt-0.5 truncate">
                          {selectedDetail.asset.metadata.compatibilityStatus || 'PENDING'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Reusable Processing Profiles */}
                  <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                    <div>
                      <h3 className="text-sm font-semibold">{m.profilesTitle}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">{m.sourcePreservedNote}</p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {profiles
                        .filter((p) => p.code !== 'ORIGINAL')
                        .map((profile) => {
                          const compatible =
                            (!profile.requiresVideoStream || selectedDetail.asset.metadata.hasVideoStream) &&
                            (!profile.requiresAudioStream || selectedDetail.asset.metadata.hasAudioStream);
                          return (
                            <div
                              key={profile.code}
                              className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-2"
                            >
                              <div>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold">{profile.label}</span>
                                  <span className="text-[11px] font-mono text-slate-500">
                                    {profile.outputExtension}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-500 mt-1">{profile.description}</p>
                              </div>
                              <button
                                type="button"
                                disabled={!compatible || runningProfile === profile.code}
                                onClick={() =>
                                  void handleRunProfile(selectedDetail.asset.id, profile.code)
                                }
                                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 rounded-md cursor-pointer"
                              >
                                <Play className="w-3 h-3" />
                                {runningProfile === profile.code ? m.runningJob : m.runProfileBtn}
                              </button>
                            </div>
                          );
                        })}
                    </div>
                  </div>

                  {/* Dead Air / Cut List (yt-edit / deadair.py) */}
                  <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold flex items-center gap-2">
                          <Scissors className="w-4 h-4 text-[#2563EB]" />
                          <span>{m.deadAirTitle}</span>
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">{m.deadAirHint}</p>
                      </div>

                      <div className="flex items-end gap-2 shrink-0">
                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                            {m.deadAirFloorLabel}
                          </label>
                          <input
                            type="number"
                            step="0.05"
                            min="0.05"
                            max="30"
                            dir="ltr"
                            value={deadAirFloor}
                            onChange={(e) => setDeadAirFloor(e.target.value)}
                            className="w-24 px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] font-mono tabular-nums"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={deadAirRunning}
                          onClick={() => void handleRunDeadAir(selectedDetail.asset.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-md cursor-pointer"
                        >
                          <Scissors className={`w-3.5 h-3.5 ${deadAirRunning ? 'animate-pulse' : ''}`} />
                          <span>{deadAirRunning ? m.deadAirRunning : m.deadAirRunBtn}</span>
                        </button>
                      </div>
                    </div>

                    {deadAirUnavailable && (
                      <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-semibold">{m.deadAirUnavailableTitle}</div>
                          <p className="mt-0.5">{m.deadAirUnavailableHint}</p>
                        </div>
                      </div>
                    )}

                    {deadAirError && (
                      <div className="px-3.5 py-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                        {deadAirError}
                      </div>
                    )}

                    {deadAirResult && (
                      <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
                          <span>
                            {m.deadAirSummaryCuts}:{' '}
                            <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                              <bdi dir="ltr">{deadAirResult.cuts.length}</bdi>
                            </strong>
                          </span>
                          <span>
                            {m.deadAirSummaryRemoved}:{' '}
                            <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                              <bdi dir="ltr">
                                {deadAirResult.removedSeconds.toFixed(2)}{m.deadAirSecondsUnit}
                              </bdi>
                            </strong>
                          </span>
                          <span>
                            {m.deadAirSummaryShorter}:{' '}
                            <strong className="font-mono tabular-nums text-[#2563EB] dark:text-[#60A5FA]">
                              <bdi dir="ltr">{deadAirResult.percentShorter.toFixed(1)}%</bdi>
                            </strong>
                          </span>
                        </div>

                        {deadAirResult.cuts.length === 0 ? (
                          <p className="text-xs text-slate-500">{m.deadAirNoCuts}</p>
                        ) : (
                          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                            <table className="w-full text-start text-xs">
                              <thead className="bg-slate-50 dark:bg-slate-900/70 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                                <tr>
                                  <th className="py-2 px-3 text-start font-medium">#</th>
                                  <th className="py-2 px-3 text-start font-medium">{m.deadAirColStart}</th>
                                  <th className="py-2 px-3 text-start font-medium">{m.deadAirColEnd}</th>
                                  <th className="py-2 px-3 text-end font-medium">{m.deadAirColDuration}</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                                {deadAirResult.cuts.map((cut, idx) => (
                                  <tr key={`${cut.start}-${cut.end}-${idx}`}>
                                    <td className="py-2 px-3 font-mono text-slate-400 tabular-nums">
                                      <bdi dir="ltr">{idx + 1}</bdi>
                                    </td>
                                    <td className="py-2 px-3 font-mono tabular-nums">
                                      <bdi dir="ltr">{formatCutTimestamp(cut.start)}</bdi>
                                    </td>
                                    <td className="py-2 px-3 font-mono tabular-nums">
                                      <bdi dir="ltr">{formatCutTimestamp(cut.end)}</bdi>
                                    </td>
                                    <td className="py-2 px-3 font-mono tabular-nums text-end font-medium text-amber-700 dark:text-amber-300">
                                      <bdi dir="ltr">
                                        {cut.seconds.toFixed(2)}{m.deadAirSecondsUnit}
                                      </bdi>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Generated Derivatives */}
                  <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                    <h3 className="text-sm font-semibold">
                      {m.derivativesTitle} ({selectedDetail.derivatives.length})
                    </h3>
                    {selectedDetail.derivatives.length === 0 ? (
                      <p className="text-xs text-slate-500">{m.noDerivatives}</p>
                    ) : (
                      <div className="space-y-2">
                        {selectedDetail.derivatives.map((deriv) => (
                          <div
                            key={deriv.id}
                            className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">{deriv.title}</p>
                              <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                                {deriv.profileCode} • {formatBytes(deriv.sizeBytes)} •{' '}
                                {deriv.metadata.width && deriv.metadata.height
                                  ? `${deriv.metadata.width}×${deriv.metadata.height}`
                                  : deriv.mimeType}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <a
                                href={deriv.streamUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                Preview
                              </a>
                              <a
                                href={`${deriv.streamUrl}?download=1`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-md"
                              >
                                <Download className="w-3 h-3" />
                                {m.downloadFile}
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Jobs Monitor Tab */
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {jobs.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">{m.noJobs}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-start">
                <thead className="bg-slate-50 dark:bg-slate-900/70 text-xs uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3 text-start">Job</th>
                    <th className="px-4 py-3 text-start">Profile</th>
                    <th className="px-4 py-3 text-start">Status</th>
                    <th className="px-4 py-3 text-start">Progress</th>
                    <th className="px-4 py-3 text-start">Details</th>
                    <th className="px-4 py-3 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {jobs.map((job) => (
                    <tr key={job.id}>
                      <td className="px-4 py-3 font-mono text-xs">{job.id.slice(0, 10)}…</td>
                      <td className="px-4 py-3 text-xs font-medium">
                        {job.profileCode || job.jobType}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded border ${statusBadgeClass(job.status)}`}
                        >
                          {job.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-xs">
                        <div className="flex items-center gap-2">
                          <div className="w-20 bg-slate-200 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
                            <div
                              className="bg-[#2563EB] h-1.5"
                              style={{ width: `${job.progressPct}%` }}
                            />
                          </div>
                          <span>{job.progressPct}%</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 max-w-xs truncate">
                        {job.errorMessageSafe || (job.outputAssetId ? `Output: ${job.outputAssetId.slice(0, 8)}…` : '—')}
                      </td>
                      <td className="px-4 py-3 text-end">
                        <div className="inline-flex items-center gap-2">
                          {(job.status === 'QUEUED' || job.status === 'PROCESSING') && (
                            <button
                              type="button"
                              onClick={() => void handleCancelJob(job.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs text-amber-600 dark:text-amber-400 border border-amber-500/20 rounded hover:bg-amber-500/10 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              {m.cancelJob}
                            </button>
                          )}
                          {(job.status === 'FAILED' || job.status === 'CANCELLED') && (
                            <button
                              type="button"
                              onClick={() => void handleRetryJob(job.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs text-blue-600 dark:text-blue-400 border border-blue-500/20 rounded hover:bg-blue-500/10 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              {m.retryJob}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
