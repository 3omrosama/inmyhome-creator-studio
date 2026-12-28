import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCopy,
  FileText,
  Info,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { apiRequest } from '../lib/api';
import type {
  Locale,
  MediaAsset,
  VideoChapterDraft,
  VideoChapterItem,
  VideoTranscript,
} from '../types/studio';

interface TargetOption {
  id: string;
  label: string;
  kind: 'media' | 'youtube';
}

interface ChaptersGeneratorViewProps {
  locale: Locale;
  initialVideoId?: string | null;
}

function formatSec(sec: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function ChaptersGeneratorView({
  locale,
  initialVideoId = null,
}: ChaptersGeneratorViewProps) {
  const t = TRANSLATIONS[locale];
  const c = t.phase5.chapters;

  const [targets, setTargets] = useState<TargetOption[]>([]);
  const [selectedTargetId, setSelectedTargetId] = useState<string>(initialVideoId ?? '');

  const [transcript, setTranscript] = useState<VideoTranscript | null>(null);
  const [sttStatus, setSttStatus] = useState<{ available: boolean; reason: string } | null>(null);
  const [rawTranscriptText, setRawTranscriptText] = useState('');

  const [drafts, setDrafts] = useState<VideoChapterDraft[]>([]);
  const [activeDraft, setActiveDraft] = useState<VideoChapterDraft | null>(null);
  const [editableItems, setEditableItems] = useState<VideoChapterItem[]>([]);

  const [savingTranscript, setSavingTranscript] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [approving, setApproving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Load target options (local MediaAssets + synced YouTube videos)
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
        ...mediaRes.items.map((a) => ({
          id: a.id,
          label: `[Media] ${a.title}`,
          kind: 'media' as const,
        })),
        ...(ytRes.items ?? []).map((v) => ({
          id: v.id,
          label: `[YouTube] ${v.title}`,
          kind: 'youtube' as const,
        })),
      ];
      setTargets(list);
      if (!selectedTargetId && list.length > 0) {
        setSelectedTargetId(list[0].id);
      }
    });
  }, [selectedTargetId]);

  const loadTargetData = useCallback(async (videoId: string) => {
    if (!videoId) return;
    setError(null);
    try {
      const [trRes, draftsRes] = await Promise.all([
        apiRequest<{
          transcript: VideoTranscript | null;
          sttProvider: { available: boolean; reason: string };
        }>(`/api/v1/videos/${encodeURIComponent(videoId)}/transcript`),
        apiRequest<{ items: VideoChapterDraft[] }>(
          `/api/v1/videos/${encodeURIComponent(videoId)}/chapters/drafts`,
        ),
      ]);
      setTranscript(trRes.transcript);
      setSttStatus(trRes.sttProvider);
      setDrafts(draftsRes.items);
      const latest = draftsRes.items[0] ?? null;
      setActiveDraft(latest);
      setEditableItems(latest ? latest.items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load transcript and chapters.');
    }
  }, []);

  useEffect(() => {
    if (selectedTargetId) {
      void loadTargetData(selectedTargetId);
    }
  }, [selectedTargetId, loadTargetData]);

  const handleLoadTranscriptFile = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    setRawTranscriptText(text);
  };

  const handleSaveTranscript = async () => {
    if (!selectedTargetId || !rawTranscriptText.trim()) return;
    setSavingTranscript(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ transcript: VideoTranscript }>(
        `/api/v1/videos/${encodeURIComponent(selectedTargetId)}/transcript`,
        {
          method: 'POST',
          body: { rawText: rawTranscriptText, language: locale },
        },
      );
      setTranscript(res.transcript);
      setFeedback(`Saved transcript (${res.transcript.segmentCount} segments).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save transcript.');
    } finally {
      setSavingTranscript(false);
    }
  };

  const handleGenerateChapters = async () => {
    if (!selectedTargetId) return;
    setGenerating(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ draft: VideoChapterDraft }>(
        `/api/v1/videos/${encodeURIComponent(selectedTargetId)}/chapters/generate`,
        {
          method: 'POST',
          body: { locale },
        },
      );
      setActiveDraft(res.draft);
      setEditableItems(res.draft.items);
      setFeedback(`Generated ${res.draft.items.length} chapters.`);
      await loadTargetData(selectedTargetId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate chapters.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!selectedTargetId || !activeDraft) return;
    setSavingDraft(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ draft: VideoChapterDraft }>(
        `/api/v1/videos/${encodeURIComponent(selectedTargetId)}/chapters/drafts/${encodeURIComponent(activeDraft.id)}`,
        {
          method: 'PUT',
          body: {
            expectedVersion: activeDraft.version,
            items: editableItems.map((it) => ({
              startSec: Number(it.startSec) || 0,
              title: it.title,
              description: it.description,
            })),
          },
        },
      );
      setActiveDraft(res.draft);
      setEditableItems(res.draft.items);
      setFeedback(`Saved draft version v${res.draft.version}.`);
      await loadTargetData(selectedTargetId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save chapter draft.');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleApproveDraft = async () => {
    if (!selectedTargetId || !activeDraft) return;
    setApproving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ draft: VideoChapterDraft }>(
        `/api/v1/videos/${encodeURIComponent(selectedTargetId)}/chapters/drafts/${encodeURIComponent(activeDraft.id)}/approve`,
        { method: 'POST' },
      );
      setActiveDraft(res.draft);
      setFeedback('Chapter draft approved for export.');
      await loadTargetData(selectedTargetId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed validation.');
    } finally {
      setApproving(false);
    }
  };

  const handleCopyExport = async () => {
    if (!activeDraft) return;
    const text = editableItems
      .slice()
      .sort((a, b) => a.startSec - b.startSec)
      .map((it) => `${formatSec(it.startSec)} ${it.title.trim()}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Clipboard copy was blocked by the browser.');
    }
  };

  const addChapterRow = () => {
    const lastSec =
      editableItems.length > 0 ? editableItems[editableItems.length - 1].startSec + 30 : 0;
    setEditableItems((prev) => [
      ...prev,
      {
        position: prev.length,
        startSec: lastSec,
        timestampFormatted: formatSec(lastSec),
        title: '',
        description: null,
        confidence: null,
        sourceRef: 'manual_edit',
      },
    ]);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{c.heading}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{c.subheading}</p>
      </div>

      {/* Target Picker */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-end gap-3 justify-between">
        <div className="flex-1 max-w-xl">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
            {c.selectTargetLabel}
          </label>
          <select
            value={selectedTargetId}
            onChange={(e) => setSelectedTargetId(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A]"
          >
            {targets.length === 0 ? (
              <option value="">{c.noTargetsHint}</option>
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
          disabled={!selectedTargetId || !transcript || generating}
          onClick={() => void handleGenerateChapters()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-45 rounded-lg cursor-pointer"
        >
          <Sparkles className="w-4 h-4" />
          {generating ? c.generating : c.generateBtn}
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Transcript Upload & Status */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#2563EB]" />
                {c.transcriptTitle}
              </h2>
              {transcript && (
                <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 tabular-nums">
                  {transcript.segmentCount} segments
                </span>
              )}
            </div>

            {sttStatus && !sttStatus.available && (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 flex items-start gap-2">
                <Info className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-slate-700 dark:text-slate-200">
                    {c.sttUnavailableTitle}
                  </p>
                  <p className="mt-0.5">{sttStatus.reason}</p>
                </div>
              </div>
            )}

            <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              {c.uploadTranscriptFile}
              <input
                type="file"
                accept=".srt,.vtt,.txt"
                className="hidden"
                onChange={(e) => void handleLoadTranscriptFile(e.target.files?.[0] ?? null)}
              />
            </label>

            <textarea
              rows={8}
              value={rawTranscriptText}
              onChange={(e) => setRawTranscriptText(e.target.value)}
              placeholder={c.transcriptPlaceholder}
              className="w-full p-3 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent"
            />

            <button
              type="button"
              disabled={!selectedTargetId || !rawTranscriptText.trim() || savingTranscript}
              onClick={() => void handleSaveTranscript()}
              className="w-full py-2 text-xs font-medium text-white bg-slate-900 dark:bg-slate-100 dark:text-slate-900 hover:opacity-90 disabled:opacity-40 rounded-lg cursor-pointer"
            >
              {savingTranscript ? c.savingTranscript : c.saveTranscriptBtn}
            </button>
          </div>

          {/* Saved Draft History */}
          {drafts.length > 0 && (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {c.draftHistoryTitle}
              </h3>
              <div className="space-y-1.5">
                {drafts.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      setActiveDraft(d);
                      setEditableItems(d.items);
                    }}
                    className={`w-full text-start p-2.5 rounded-lg border text-xs flex items-center justify-between cursor-pointer ${
                      activeDraft?.id === d.id
                        ? 'border-blue-500/40 bg-blue-500/10'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <span className="font-medium truncate">
                      {d.title} (v{d.version})
                    </span>
                    <span className="font-mono text-[11px]">{d.status}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Interactive Chapter Editor & Validation */}
        <div className="lg:col-span-7 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">{c.editorTitle}</h2>
              {activeDraft && (
                <p className="text-xs text-slate-500 mt-0.5">
                  v{activeDraft.version} • Status:{' '}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {activeDraft.status}
                  </span>
                </p>
              )}
            </div>
            {activeDraft && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={addChapterRow}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {c.addChapter}
                </button>
                <button
                  type="button"
                  disabled={savingDraft}
                  onClick={() => void handleSaveDraft()}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-slate-100 dark:text-slate-900 rounded-lg cursor-pointer"
                >
                  {c.saveDraftBtn}
                </button>
                <button
                  type="button"
                  disabled={approving || !activeDraft.validation.valid}
                  onClick={() => void handleApproveDraft()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 rounded-lg cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {c.approveBtn}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyExport()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                >
                  <ClipboardCopy className="w-3.5 h-3.5" />
                  {copied ? c.copiedExport : c.exportCopyBtn}
                </button>
              </div>
            )}
          </div>

          {!activeDraft ? (
            <div className="py-16 text-center text-sm text-slate-500">{c.noDraftYet}</div>
          ) : (
            <>
              {activeDraft.status === 'NEEDS_REAPPROVAL' && (
                <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{c.reapprovalWarning}</span>
                </div>
              )}

              {/* Validation Banner */}
              <div
                className={`p-3 rounded-lg border text-xs space-y-1.5 ${
                  activeDraft.validation.valid
                    ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                    : 'bg-red-500/10 border-red-500/20 text-red-700 dark:text-red-300'
                }`}
              >
                <p className="font-semibold">
                  {activeDraft.validation.valid ? c.validationPassed : c.validationFailed}
                </p>
                {activeDraft.validation.issues.length > 0 && (
                  <ul className="list-disc ps-5 space-y-0.5">
                    {activeDraft.validation.issues.map((iss, idx) => (
                      <li key={idx}>{iss.message}</li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Editable Rows */}
              <div className="space-y-2">
                {editableItems.map((item, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-center p-2 rounded-lg border border-slate-200 dark:border-slate-800"
                  >
                    <div className="col-span-3 sm:col-span-2">
                      <input
                        type="number"
                        min={0}
                        value={item.startSec}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setEditableItems((prev) =>
                            prev.map((row, rIdx) =>
                              rIdx === idx
                                ? { ...row, startSec: val, timestampFormatted: formatSec(val) }
                                : row,
                            ),
                          );
                        }}
                        className="w-full px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-transparent tabular-nums"
                      />
                      <span className="text-[10px] font-mono text-slate-400">
                        {formatSec(item.startSec)}
                      </span>
                    </div>
                    <div className="col-span-7 sm:col-span-9">
                      <input
                        type="text"
                        value={item.title}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditableItems((prev) =>
                            prev.map((row, rIdx) => (rIdx === idx ? { ...row, title: val } : row)),
                          );
                        }}
                        placeholder={c.colTitle}
                        className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-transparent"
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-1 text-end">
                      <button
                        type="button"
                        onClick={() =>
                          setEditableItems((prev) => prev.filter((_, rIdx) => rIdx !== idx))
                        }
                        className="p-1.5 text-slate-400 hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Plain-text YouTube Preview */}
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  YouTube Description Export Preview
                </p>
                <pre className="text-xs font-mono whitespace-pre-wrap text-slate-700 dark:text-slate-200">
                  {editableItems
                    .slice()
                    .sort((a, b) => a.startSec - b.startSec)
                    .map((it) => `${formatSec(it.startSec)} ${it.title.trim()}`)
                    .join('\n')}
                </pre>
                <p className="text-[11px] text-slate-500 pt-1">{c.approvalNote}</p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
