import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  CopyPlus,
  ExternalLink,
  FolderKanban,
  GitCompare,
  RefreshCw,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import type { TranslationDictionary } from '../i18n/translations';
import { apiRequest } from '../lib/api';
import type {
  ContentDraftItem,
  ContentDraftStatus,
  ContentDraftType,
  ContentDraftVersionItem,
  Locale,
  ModuleId,
} from '../types/studio';

interface DraftLibraryViewProps {
  t: TranslationDictionary;
  locale: Locale;
  initialDraftId?: string | null;
  onNavigate: (moduleId: ModuleId, options?: { draftId?: string }) => void;
}

const DRAFT_TYPES: ContentDraftType[] = [
  'SCRIPT',
  'HOOK',
  'TITLE_ANALYSIS',
  'THUMBNAIL_ANALYSIS',
  'SEO_PACKAGE',
];
const DRAFT_STATUSES: ContentDraftStatus[] = ['DRAFT', 'IN_REVIEW', 'APPROVED', 'ARCHIVED'];

export const DraftLibraryView: React.FC<DraftLibraryViewProps> = ({
  t,
  initialDraftId,
  onNavigate,
}) => {
  const dl = t.aiContent.draftLibrary;
  const [drafts, setDrafts] = useState<ContentDraftItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [langFilter, setLangFilter] = useState<string>('');
  const [includeArchived, setIncludeArchived] = useState(false);

  const [selectedDraft, setSelectedDraft] = useState<ContentDraftItem | null>(null);
  const [versions, setVersions] = useState<ContentDraftVersionItem[]>([]);
  const [editTitle, setEditTitle] = useState('');
  const [editStatus, setEditStatus] = useState<ContentDraftStatus>('DRAFT');
  const [editContentJson, setEditContentJson] = useState('');
  const [changeSummary, setChangeSummary] = useState('');

  const [compareLeft, setCompareLeft] = useState<number | null>(null);
  const [compareRight, setCompareRight] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ContentDraftItem | null>(null);
  const [busy, setBusy] = useState(false);

  const loadDrafts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (typeFilter) qs.set('type', typeFilter);
      if (statusFilter) qs.set('status', statusFilter);
      if (langFilter) qs.set('language', langFilter);
      if (includeArchived || statusFilter === 'ARCHIVED') qs.set('includeArchived', 'true');
      const res = await apiRequest<{ drafts: ContentDraftItem[]; total: number }>(
        `/api/v1/content/drafts?${qs.toString()}`,
      );
      setDrafts(res.drafts ?? []);
      setTotal(res.total ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load drafts.');
    } finally {
      setLoading(false);
    }
  }, [search, typeFilter, statusFilter, langFilter, includeArchived]);

  const openDraft = useCallback(async (draftId: string) => {
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{
        draft: ContentDraftItem;
        versions: ContentDraftVersionItem[];
      }>(`/api/v1/content/drafts/${encodeURIComponent(draftId)}`);
      setSelectedDraft(res.draft);
      setVersions(res.versions ?? []);
      setEditTitle(res.draft.title);
      setEditStatus(res.draft.status);
      setEditContentJson(JSON.stringify(res.draft.content, null, 2));
      setChangeSummary('');
      if (res.versions.length >= 2) {
        setCompareLeft(res.versions[1].versionNumber);
        setCompareRight(res.versions[0].versionNumber);
      } else if (res.versions.length === 1) {
        setCompareLeft(res.versions[0].versionNumber);
        setCompareRight(res.versions[0].versionNumber);
      } else {
        setCompareLeft(null);
        setCompareRight(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load draft details.');
    }
  }, []);

  useEffect(() => {
    void loadDrafts();
  }, [loadDrafts]);

  useEffect(() => {
    if (initialDraftId) {
      void openDraft(initialDraftId);
    }
  }, [initialDraftId, openDraft]);

  const handleSaveMetadata = async () => {
    if (!selectedDraft) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      let parsedContent: Record<string, unknown>;
      try {
        parsedContent = JSON.parse(editContentJson);
      } catch {
        setError('Draft JSON content is not valid JSON.');
        setBusy(false);
        return;
      }
      const res = await apiRequest<{ draft: ContentDraftItem }>(
        `/api/v1/content/drafts/${encodeURIComponent(selectedDraft.id)}`,
        {
          method: 'PATCH',
          body: {
            title: editTitle,
            status: editStatus,
            content: parsedContent,
            expectedVersion: selectedDraft.currentVersionNumber,
          },
        },
      );
      setSelectedDraft(res.draft);
      setNotice(t.common.saved);
      void loadDrafts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update draft.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateVersion = async () => {
    if (!selectedDraft) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      let parsedContent: Record<string, unknown>;
      try {
        parsedContent = JSON.parse(editContentJson);
      } catch {
        setError('Draft JSON content is not valid JSON.');
        setBusy(false);
        return;
      }
      const res = await apiRequest<{
        draft: ContentDraftItem;
        version: ContentDraftVersionItem;
      }>(`/api/v1/content/drafts/${encodeURIComponent(selectedDraft.id)}/versions`, {
        method: 'POST',
        body: {
          title: editTitle,
          content: parsedContent,
          changeSummary: changeSummary.trim() || undefined,
          expectedVersion: selectedDraft.currentVersionNumber,
        },
      });
      setSelectedDraft(res.draft);
      setVersions((prev) => [res.version, ...prev]);
      setChangeSummary('');
      setNotice(`${t.aiContent.savedVersionNotice} (v${res.version.versionNumber})`);
      void loadDrafts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create draft version.');
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicate = async (draft: ContentDraftItem) => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ draft: ContentDraftItem }>('/api/v1/content/drafts', {
        method: 'POST',
        body: { duplicateFromId: draft.id },
      });
      setNotice(`Created copy: ${res.draft.title}`);
      void loadDrafts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to duplicate draft.');
    } finally {
      setBusy(false);
    }
  };

  const handleArchive = async (draft: ContentDraftItem) => {
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/content/drafts/${encodeURIComponent(draft.id)}`, {
        method: 'PATCH',
        body: { status: 'ARCHIVED' },
      });
      if (selectedDraft?.id === draft.id) {
        setSelectedDraft(null);
      }
      void loadDrafts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to archive draft.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/content/drafts/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      });
      if (selectedDraft?.id === deleteTarget.id) {
        setSelectedDraft(null);
      }
      setDeleteTarget(null);
      void loadDrafts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete draft.');
    } finally {
      setBusy(false);
    }
  };

  const leftVer = versions.find((v) => v.versionNumber === compareLeft);
  const rightVer = versions.find((v) => v.versionNumber === compareRight);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">{dl.heading}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{dl.subheading}</p>
        </div>
        <button
          type="button"
          onClick={() => void loadDrafts()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{t.common.refresh}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-center">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute top-2.5 start-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={dl.searchPlaceholder}
            className="w-full ps-9 pe-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100"
        >
          <option value="">{dl.allTypes}</option>
          {DRAFT_TYPES.map((tp) => (
            <option key={tp} value={tp}>
              {dl.typeLabels[tp] ?? tp}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100"
        >
          <option value="">{dl.allStatuses}</option>
          {DRAFT_STATUSES.map((st) => (
            <option key={st} value={st}>
              {dl.statusLabels[st] ?? st}
            </option>
          ))}
        </select>
        <select
          value={langFilter}
          onChange={(e) => setLangFilter(e.target.value)}
          className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100"
        >
          <option value="">{dl.allLanguages}</option>
          <option value="en">{t.aiContent.englishLabel}</option>
          <option value="ar">{t.aiContent.arabicLabel}</option>
        </select>
        <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
            className="rounded border-slate-300 dark:border-slate-700"
          />
          <span>
            {dl.showArchived} ({total})
          </span>
        </label>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Drafts List */}
        <div className="xl:col-span-5 space-y-2.5">
          {!loading && drafts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900/40 p-8 text-center">
              <FolderKanban className="w-8 h-8 text-slate-400 mx-auto mb-2.5" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                {dl.noDraftsTitle}
              </p>
              <p className="text-xs text-slate-500 mt-1">{dl.noDraftsBody}</p>
            </div>
          ) : (
            drafts.map((draft) => {
              const active = selectedDraft?.id === draft.id;
              return (
                <div
                  key={draft.id}
                  onClick={() => void openDraft(draft.id)}
                  className={`cursor-pointer rounded-xl border p-4 transition-colors ${
                    active
                      ? 'border-blue-500 bg-blue-500/5 dark:bg-blue-500/10'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {draft.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-medium text-blue-600 dark:text-blue-400">
                          {dl.typeLabels[draft.type] ?? draft.type}
                        </span>
                        <span>·</span>
                        <span>{dl.statusLabels[draft.status] ?? draft.status}</span>
                        <span>·</span>
                        <span className="uppercase font-mono">{draft.language}</span>
                        <span>·</span>
                        <span className="font-mono">v{draft.currentVersionNumber}</span>
                      </div>
                    </div>
                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => handleDuplicate(draft)}
                        title={dl.duplicate}
                        className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                      >
                        <CopyPlus className="w-3.5 h-3.5" />
                      </button>
                      {draft.status !== 'ARCHIVED' && (
                        <button
                          type="button"
                          onClick={() => handleArchive(draft)}
                          title={dl.archive}
                          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(draft)}
                        title={dl.deleteBtn}
                        className="p-1.5 rounded hover:bg-rose-500/10 text-slate-500 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Selected Draft Inspector & Version Comparison */}
        <div className="xl:col-span-7">
          {selectedDraft ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <span className="text-[11px] font-semibold uppercase text-blue-600 dark:text-blue-400">
                    {dl.typeLabels[selectedDraft.type]} · v{selectedDraft.currentVersionNumber}
                  </span>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {t.aiContent.internalApprovalNote}
                  </p>
                </div>
                {selectedDraft.type === 'SCRIPT' && (
                  <button
                    type="button"
                    onClick={() => onNavigate('script-writer', { draftId: selectedDraft.id })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400 text-xs font-medium"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{t.modules['script-writer'].title}</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Title
                  </label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Status
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as ContentDraftStatus)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {DRAFT_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {dl.statusLabels[st] ?? st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <textarea
                  rows={10}
                  dir="ltr"
                  value={editContentJson}
                  onChange={(e) => setEditContentJson(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={changeSummary}
                  onChange={(e) => setChangeSummary(e.target.value)}
                  placeholder={dl.changeSummaryPlaceholder}
                  className="flex-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveMetadata}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{dl.saveChanges}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCreateVersion}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{dl.saveAsNewVersion}</span>
                </button>
              </div>

              {/* Immutable Versions & Side-by-Side Comparison */}
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase text-slate-500 flex items-center gap-1.5">
                    <GitCompare className="w-3.5 h-3.5" />
                    <span>
                      {dl.versionsTitle} ({versions.length})
                    </span>
                  </h4>
                  {versions.length >= 2 && (
                    <div className="flex items-center gap-2 text-xs">
                      <select
                        value={compareLeft ?? ''}
                        onChange={(e) => setCompareLeft(Number(e.target.value))}
                        className="px-2 py-1 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs"
                      >
                        {versions.map((v) => (
                          <option key={v.id} value={v.versionNumber}>
                            v{v.versionNumber}
                          </option>
                        ))}
                      </select>
                      <span className="text-slate-400">vs</span>
                      <select
                        value={compareRight ?? ''}
                        onChange={(e) => setCompareRight(Number(e.target.value))}
                        className="px-2 py-1 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs"
                      >
                        {versions.map((v) => (
                          <option key={v.id} value={v.versionNumber}>
                            v{v.versionNumber}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {leftVer && rightVer && versions.length >= 2 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3">
                      <p className="text-[11px] font-mono text-slate-500 mb-1">
                        v{leftVer.versionNumber} — {leftVer.changeSummary || leftVer.title}
                      </p>
                      <pre
                        dir="ltr"
                        className="text-[11px] font-mono text-slate-700 dark:text-slate-300 overflow-x-auto max-h-48 whitespace-pre-wrap"
                      >
                        {JSON.stringify(leftVer.content, null, 2)}
                      </pre>
                    </div>
                    <div className="rounded-lg border border-blue-500/30 bg-blue-500/5 p-3">
                      <p className="text-[11px] font-mono text-blue-600 dark:text-blue-400 mb-1">
                        v{rightVer.versionNumber} — {rightVer.changeSummary || rightVer.title}
                      </p>
                      <pre
                        dir="ltr"
                        className="text-[11px] font-mono text-slate-700 dark:text-slate-300 overflow-x-auto max-h-48 whitespace-pre-wrap"
                      >
                        {JSON.stringify(rightVer.content, null, 2)}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900/40 p-10 text-center text-xs text-slate-500">
              {dl.openInEditor}
            </div>
          )}
        </div>
      </div>

      {/* Explicit Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {dl.deleteConfirmTitle}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {dl.deleteConfirmBody}
            </p>
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-950 rounded-lg px-3 py-2">
              {deleteTarget.title}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {t.youtube.cancel}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmDelete}
                className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium"
              >
                {dl.confirmDelete}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
