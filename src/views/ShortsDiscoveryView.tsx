import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Film,
  Info,
  Scissors,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { apiRequest } from '../lib/api';
import type {
  Locale,
  MediaAsset,
  ShortsCandidate,
  ShortsCropMode,
  ShortsRenderJob,
} from '../types/studio';

interface TargetOption {
  id: string;
  label: string;
}

interface ShortsDiscoveryViewProps {
  locale: Locale;
  initialVideoId?: string | null;
}

export function ShortsDiscoveryView({
  locale,
  initialVideoId = null,
}: ShortsDiscoveryViewProps) {
  const t = TRANSLATIONS[locale];
  const s = t.phase5.shorts;

  const [targets, setTargets] = useState<TargetOption[]>([]);
  const [selectedTargetId, setSelectedTargetId] = useState<string>(initialVideoId ?? '');
  const [candidates, setCandidates] = useState<ShortsCandidate[]>([]);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(null);

  // Editable candidate state
  const [editTitle, setEditTitle] = useState('');
  const [editStartSec, setEditStartSec] = useState(0);
  const [editEndSec, setEditEndSec] = useState(30);
  const [editCropMode, setEditCropMode] = useState<ShortsCropMode>('CENTER');
  const [editCropOffsetX, setEditCropOffsetX] = useState(0);
  const [editBurnSubtitles, setEditBurnSubtitles] = useState(false);

  const [discovering, setDiscovering] = useState(false);
  const [saving, setSaving] = useState(false);
  const [approving, setApproving] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const selectedCandidate =
    candidates.find((c) => c.id === selectedCandidateId) ?? candidates[0] ?? null;

  useEffect(() => {
    Promise.all([
      apiRequest<{ items: MediaAsset[] }>('/api/v1/media/assets?limit=50').catch(() => ({
        items: [],
      })),
      apiRequest<{ items?: Array<{ id: string; title: string }> }>(
        '/api/v1/youtube/videos?limit=50',
      ).catch(() => ({ items: [] })),
    ]).then(([mediaRes, ytRes]) => {
      const list: TargetOption[] = [
        ...mediaRes.items.map((a) => ({ id: a.id, label: `[Media] ${a.title}` })),
        ...(ytRes.items ?? []).map((v) => ({ id: v.id, label: `[YouTube] ${v.title}` })),
      ];
      setTargets(list);
      if (!selectedTargetId && list.length > 0) {
        setSelectedTargetId(list[0].id);
      }
    });
  }, [selectedTargetId]);

  const loadCandidates = useCallback(async (videoId: string) => {
    if (!videoId) return;
    setError(null);
    try {
      const res = await apiRequest<{ items: ShortsCandidate[] }>(
        `/api/v1/videos/${encodeURIComponent(videoId)}/shorts/candidates`,
      );
      setCandidates(res.items);
      if (res.items.length > 0) {
        setSelectedCandidateId((prev) =>
          prev && res.items.some((c) => c.id === prev) ? prev : res.items[0].id,
        );
      } else {
        setSelectedCandidateId(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Shorts candidates.');
    }
  }, []);

  useEffect(() => {
    if (selectedTargetId) {
      void loadCandidates(selectedTargetId);
    }
  }, [selectedTargetId, loadCandidates]);

  useEffect(() => {
    if (!selectedCandidate) return;
    setEditTitle(selectedCandidate.title);
    setEditStartSec(selectedCandidate.startSec);
    setEditEndSec(selectedCandidate.endSec);
    setEditCropMode(selectedCandidate.cropMode);
    setEditCropOffsetX(selectedCandidate.cropOffsetX);
    setEditBurnSubtitles(selectedCandidate.burnSubtitles);
  }, [selectedCandidate?.id, selectedCandidate?.version]);

  // Poll while any candidate is RENDERING
  useEffect(() => {
    const anyRendering = candidates.some((c) => c.status === 'RENDERING');
    if (!anyRendering || !selectedTargetId) return;
    const timer = setInterval(() => {
      void loadCandidates(selectedTargetId);
    }, 3000);
    return () => clearInterval(timer);
  }, [candidates, selectedTargetId, loadCandidates]);

  const handleDiscover = async () => {
    if (!selectedTargetId) return;
    setDiscovering(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ candidates: ShortsCandidate[] }>(
        `/api/v1/videos/${encodeURIComponent(selectedTargetId)}/shorts/discover`,
        {
          method: 'POST',
          body: { locale },
        },
      );
      setFeedback(`Discovered ${res.candidates.length} grounded Shorts candidates.`);
      await loadCandidates(selectedTargetId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Shorts discovery failed.');
    } finally {
      setDiscovering(false);
    }
  };

  const handleSaveEdits = async () => {
    if (!selectedCandidate) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      await apiRequest<{ candidate: ShortsCandidate }>(
        `/api/v1/shorts/candidates/${encodeURIComponent(selectedCandidate.id)}`,
        {
          method: 'PUT',
          body: {
            expectedVersion: selectedCandidate.version,
            title: editTitle,
            startSec: Number(editStartSec),
            endSec: Number(editEndSec),
            cropMode: editCropMode,
            cropOffsetX: Number(editCropOffsetX),
            burnSubtitles: editBurnSubtitles,
          },
        },
      );
      setFeedback('Candidate edits saved.');
      if (selectedTargetId) await loadCandidates(selectedTargetId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update candidate.');
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async () => {
    if (!selectedCandidate) return;
    setApproving(true);
    setError(null);
    setFeedback(null);
    try {
      await apiRequest(
        `/api/v1/shorts/candidates/${encodeURIComponent(selectedCandidate.id)}/approve`,
        { method: 'POST' },
      );
      setFeedback('Shorts candidate approved for vertical rendering.');
      if (selectedTargetId) await loadCandidates(selectedTargetId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve candidate.');
    } finally {
      setApproving(false);
    }
  };

  const handleRender = async () => {
    if (!selectedCandidate) return;
    setRendering(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ renderJob: ShortsRenderJob }>(
        `/api/v1/shorts/candidates/${encodeURIComponent(selectedCandidate.id)}/render`,
        {
          method: 'POST',
          body: {
            cropMode: editCropMode,
            cropOffsetX: Number(editCropOffsetX),
            burnSubtitles: editBurnSubtitles,
          },
        },
      );
      setFeedback(`Vertical 9:16 render enqueued (${res.renderJob.id.slice(0, 8)}).`);
      if (selectedTargetId) await loadCandidates(selectedTargetId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start vertical render.');
    } finally {
      setRendering(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{s.heading}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{s.subheading}</p>
      </div>

      {/* Target Picker + Discover */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-end gap-3 justify-between">
        <div className="flex-1 max-w-xl">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
            {s.selectTargetLabel}
          </label>
          <select
            value={selectedTargetId}
            onChange={(e) => setSelectedTargetId(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A]"
          >
            {targets.length === 0 ? (
              <option value="">—</option>
            ) : (
              targets.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))
            )}
          </select>
        </div>

        <button
          type="button"
          disabled={!selectedTargetId || discovering}
          onClick={() => void handleDiscover()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-45 rounded-lg cursor-pointer"
        >
          <Sparkles className="w-4 h-4" />
          {discovering ? s.discovering : s.discoverBtn}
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

      {candidates.length === 0 ? (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-2">
          <Scissors className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold">{s.noCandidatesTitle}</p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">{s.noCandidatesBody}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Candidate List */}
          <div className="lg:col-span-5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2 max-h-[680px] overflow-y-auto">
            {candidates.map((cand) => {
              const active = cand.id === selectedCandidate?.id;
              return (
                <button
                  key={cand.id}
                  type="button"
                  onClick={() => setSelectedCandidateId(cand.id)}
                  className={`w-full text-start p-3 rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'border-blue-500/40 bg-blue-500/10'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold line-clamp-2">{cand.title}</p>
                    <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 shrink-0">
                      {cand.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500 mt-2 tabular-nums">
                    <span>
                      {cand.startFormatted} – {cand.endFormatted} ({Math.round(cand.durationSec)}s)
                    </span>
                    {cand.aiScore !== null && (
                      <span className="font-semibold text-blue-600 dark:text-blue-400">
                        AI {cand.aiScore}/100
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Candidate Inspector & Vertical Renderer */}
          {selectedCandidate && (
            <div className="lg:col-span-7 space-y-5">
              {/* Signals Separation Panel: Measured vs AI */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                    {s.measuredSignalsTitle}
                  </h3>
                  <div className="space-y-1.5 text-xs tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Duration</span>
                      <span className="font-medium">{selectedCandidate.measuredSignals.durationSec}s</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Transcript Words</span>
                      <span className="font-medium">
                        {selectedCandidate.measuredSignals.transcriptWordCount} (
                        {selectedCandidate.measuredSignals.wordsPerMinute ?? '—'} WPM)
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">YouTube Retention</span>
                      <span className="font-medium">
                        {selectedCandidate.measuredSignals.retentionDataAvailable &&
                        selectedCandidate.measuredSignals.retentionAvgWatchPct !== null
                          ? `${selectedCandidate.measuredSignals.retentionAvgWatchPct}% avg`
                          : 'Unavailable'}
                      </span>
                    </div>
                    <p
                      className={`text-[11px] pt-1 ${
                        selectedCandidate.measuredSignals.hasLocalSourceMedia
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {selectedCandidate.measuredSignals.hasLocalSourceMedia
                        ? s.localMediaReady
                        : s.localMediaMissing}
                    </p>
                  </div>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                    {s.aiAssessmentTitle}
                  </h3>
                  <div className="space-y-1.5 text-xs tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-slate-500">AI Editorial Score</span>
                      <span className="font-semibold">
                        {selectedCandidate.scoreBreakdown.aiAssessmentScore ?? '—'} / 100
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Hook Strength</span>
                      <span>{selectedCandidate.scoreBreakdown.hookStrength ?? '—'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Standalone Clarity</span>
                      <span>{selectedCandidate.scoreBreakdown.standaloneClarity ?? '—'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Pacing Fit</span>
                      <span>{selectedCandidate.scoreBreakdown.pacingFit ?? '—'}</span>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500 pt-1">
                    {selectedCandidate.scoreBreakdown.measuredWeightNote}
                  </p>
                </div>
              </div>

              {/* Editor & Framing Controls */}
              <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Short Title
                  </label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      {s.startSecLabel}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      value={editStartSec}
                      onChange={(e) => setEditStartSec(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      {s.endSecLabel}
                    </label>
                    <input
                      type="number"
                      min={1}
                      step={0.5}
                      value={editEndSec}
                      onChange={(e) => setEditEndSec(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      {s.cropModeLabel}
                    </label>
                    <select
                      value={editCropMode}
                      onChange={(e) => setEditCropMode(e.target.value as ShortsCropMode)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A]"
                    >
                      <option value="CENTER">{s.cropCenter}</option>
                      <option value="CUSTOM_OFFSET">{s.cropCustomOffset}</option>
                      <option value="BLUR_BACKGROUND">{s.cropBlurBg}</option>
                    </select>
                  </div>
                </div>

                {editCropMode === 'CUSTOM_OFFSET' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      {s.cropOffsetLabel}: <span className="font-mono">{editCropOffsetX}</span>
                    </label>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.1}
                      value={editCropOffsetX}
                      onChange={(e) => setEditCropOffsetX(Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                )}

                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editBurnSubtitles}
                    onChange={(e) => setEditBurnSubtitles(e.target.checked)}
                  />
                  {s.burnSubtitlesLabel}
                </label>

                {/* Grounding Excerpt & Reasons */}
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                  <p className="font-semibold text-slate-700 dark:text-slate-200">
                    {s.excerptTitle}
                  </p>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {selectedCandidate.transcriptExcerpt || selectedCandidate.explanation}
                  </p>
                  {selectedCandidate.discoveryReasons.length > 0 && (
                    <ul className="list-disc ps-5 text-slate-500 space-y-0.5">
                      {selectedCandidate.discoveryReasons.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Action Row */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveEdits()}
                    className="px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {s.saveCandidateBtn}
                  </button>
                  <button
                    type="button"
                    disabled={approving}
                    onClick={() => void handleApprove()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {s.approveCandidateBtn}
                  </button>
                  <button
                    type="button"
                    disabled={
                      rendering ||
                      selectedCandidate.status === 'RENDERING' ||
                      !selectedCandidate.measuredSignals.hasLocalSourceMedia
                    }
                    onClick={() => void handleRender()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 rounded-lg cursor-pointer"
                  >
                    <Film className="w-3.5 h-3.5" />
                    {rendering || selectedCandidate.status === 'RENDERING'
                      ? s.rendering
                      : s.renderVerticalBtn}
                  </button>
                </div>

                <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 shrink-0" />
                  {s.noAutoPublishNote}
                </p>
              </div>

              {/* Rendered 9:16 Output Preview */}
              {selectedCandidate.outputStreamUrl && (
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold">{s.previewRenderedTitle}</h3>
                    <a
                      href={`${selectedCandidate.outputStreamUrl}?download=1`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {s.downloadShortBtn}
                    </a>
                  </div>
                  <div className="flex justify-center bg-black rounded-lg p-3">
                    <video
                      key={selectedCandidate.outputAssetId}
                      controls
                      preload="metadata"
                      className="max-h-[420px] rounded aspect-[9/16]"
                      src={selectedCandidate.outputStreamUrl}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
