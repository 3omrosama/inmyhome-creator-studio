import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  Copy,
  Download,
  FileJson,
  FileText,
  History,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Undo2,
  XCircle,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { apiRequest } from '../lib/api';
import type {
  ContentDraftItem,
  Locale,
  MediaAsset,
  ModuleId,
  PublishingApprovalDecision,
  PublishingContentType,
  PublishingExportFormat,
  PublishingExportResult,
  PublishingPackage,
  PublishingPackageStatus,
  PublishingPackageVersion,
  PublishingPreflightRun,
  PublishingVisibility,
  YouTubeChannelItem,
} from '../types/studio';

interface PublishingWorkspaceViewProps {
  locale: Locale;
  initialPackageId?: string | null;
  initialOpenPreflight?: boolean;
  onNavigate?: (moduleId: ModuleId, arg?: { packageId?: string }) => void;
}

const COMMON_TIMEZONES = [
  'UTC',
  'Africa/Cairo',
  'Asia/Riyadh',
  'Asia/Dubai',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'America/Los_Angeles',
];

export function PublishingWorkspaceView({
  locale,
  initialPackageId,
  initialOpenPreflight,
  onNavigate,
}: PublishingWorkspaceViewProps) {
  const t = TRANSLATIONS[locale].phase6;
  const tw = t.workspace;

  const [packages, setPackages] = useState<PublishingPackage[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialPackageId ?? null);
  const [selectedPkg, setSelectedPkg] = useState<PublishingPackage | null>(null);
  const [activeTab, setActiveTab] = useState<'details' | 'preflight' | 'history' | 'approvals'>(
    initialOpenPreflight ? 'preflight' : 'details',
  );

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [runningPreflight, setRunningPreflight] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [channels, setChannels] = useState<YouTubeChannelItem[]>([]);
  const [drafts, setDrafts] = useState<ContentDraftItem[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);

  const [preflightLatest, setPreflightLatest] = useState<PublishingPreflightRun | null>(null);
  const [preflightHistory, setPreflightHistory] = useState<PublishingPreflightRun[]>([]);
  const [versions, setVersions] = useState<PublishingPackageVersion[]>([]);
  const [approvals, setApprovals] = useState<PublishingApprovalDecision[]>([]);

  const [exportModal, setExportModal] = useState<PublishingExportResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [isCreating, setIsCreating] = useState(false);

  // Editable form state
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formTags, setFormTags] = useState('');
  const [formContentType, setFormContentType] = useState<PublishingContentType>('VIDEO');
  const [formVisibility, setFormVisibility] = useState<PublishingVisibility>('PRIVATE');
  const [formLanguage, setFormLanguage] = useState<Locale>(locale);
  const [formTimezone, setFormTimezone] = useState('UTC');
  const [formChannelId, setFormChannelId] = useState('');
  const [formVideoAssetId, setFormVideoAssetId] = useState('');
  const [formThumbnailAssetId, setFormThumbnailAssetId] = useState('');
  const [formDraftId, setFormDraftId] = useState('');
  const [formScriptDraftId, setFormScriptDraftId] = useState('');
  const [formIncludeChapters, setFormIncludeChapters] = useState(false);
  const [formNotes, setFormNotes] = useState('');

  const hydrateFormFromPkg = useCallback((pkg: PublishingPackage) => {
    setFormTitle(pkg.title);
    setFormDescription(pkg.description);
    setFormTags(pkg.tags.join(', '));
    setFormContentType(pkg.contentType);
    setFormVisibility(pkg.visibility);
    setFormLanguage(pkg.language === 'ar' ? 'ar' : 'en');
    setFormTimezone(pkg.timezone || 'UTC');
    setFormChannelId(pkg.targetChannelId ?? '');
    setFormVideoAssetId(pkg.videoAssetId ?? '');
    setFormThumbnailAssetId(pkg.thumbnailAssetId ?? '');
    setFormDraftId(pkg.draftId ?? '');
    setFormScriptDraftId(pkg.scriptDraftId ?? '');
    setFormIncludeChapters(pkg.includeChapters);
    setFormNotes(pkg.internalNotes ?? '');
  }, []);

  const resetCreateForm = useCallback(() => {
    setIsCreating(true);
    setSelectedId(null);
    setSelectedPkg(null);
    setFormTitle('');
    setFormDescription('');
    setFormTags('');
    setFormContentType('VIDEO');
    setFormVisibility('PRIVATE');
    setFormLanguage(locale);
    setFormTimezone('UTC');
    setFormChannelId('');
    setFormVideoAssetId('');
    setFormThumbnailAssetId('');
    setFormDraftId('');
    setFormScriptDraftId('');
    setFormIncludeChapters(false);
    setFormNotes('');
    setActiveTab('details');
  }, [locale]);

  const loadWorkspaceSources = useCallback(async () => {
    const [chRes, drRes, mdRes] = await Promise.allSettled([
      apiRequest<{ channels: YouTubeChannelItem[] }>('/api/v1/youtube/channels'),
      apiRequest<{ items: ContentDraftItem[] }>('/api/v1/content/drafts?limit=50'),
      apiRequest<{ items: MediaAsset[] }>('/api/v1/media/assets?limit=50'),
    ]);
    if (chRes.status === 'fulfilled') setChannels(chRes.value.channels ?? []);
    if (drRes.status === 'fulfilled') setDrafts(drRes.value.items ?? []);
    if (mdRes.status === 'fulfilled') setMediaAssets(mdRes.value.items ?? []);
  }, []);

  const loadPackages = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('q', search.trim());
      if (statusFilter) params.set('status', statusFilter);
      if (typeFilter) params.set('contentType', typeFilter);
      const res = await apiRequest<{ items: PublishingPackage[]; total: number }>(
        `/api/v1/publishing/packages?${params.toString()}`,
      );
      setPackages(res.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load publishing packages.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, typeFilter]);

  const loadPackageDetail = useCallback(
    async (pkgId: string) => {
      setError(null);
      try {
        const [pkgRes, pfLatestRes, pfHistRes, verRes, appRes] = await Promise.all([
          apiRequest<{ package: PublishingPackage }>(`/api/v1/publishing/packages/${pkgId}`),
          apiRequest<{ run: PublishingPreflightRun | null }>(
            `/api/v1/publishing/packages/${pkgId}/preflight`,
          ),
          apiRequest<{ runs: PublishingPreflightRun[] }>(
            `/api/v1/publishing/packages/${pkgId}/preflight/history`,
          ),
          apiRequest<{ versions: PublishingPackageVersion[] }>(
            `/api/v1/publishing/packages/${pkgId}/history`,
          ),
          apiRequest<{ approvals: PublishingApprovalDecision[] }>(
            `/api/v1/publishing/packages/${pkgId}/approvals`,
          ),
        ]);
        setIsCreating(false);
        setSelectedPkg(pkgRes.package);
        hydrateFormFromPkg(pkgRes.package);
        setPreflightLatest(pfLatestRes.run);
        setPreflightHistory(pfHistRes.runs ?? []);
        setVersions(verRes.versions ?? []);
        setApprovals(appRes.approvals ?? []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load package details.');
      }
    },
    [hydrateFormFromPkg],
  );

  useEffect(() => {
    void loadWorkspaceSources();
  }, [loadWorkspaceSources]);

  useEffect(() => {
    void loadPackages();
  }, [loadPackages]);

  useEffect(() => {
    if (selectedId) {
      void loadPackageDetail(selectedId);
    }
  }, [selectedId, loadPackageDetail]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setFeedback(null);
    const payload = {
      contentType: formContentType,
      title: formTitle.trim(),
      description: formDescription,
      tags: formTags
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      visibility: formVisibility,
      language: formLanguage,
      timezone: formTimezone,
      targetChannelId: formChannelId || null,
      videoAssetId: formVideoAssetId || null,
      thumbnailAssetId: formThumbnailAssetId || null,
      draftId: formDraftId || null,
      scriptDraftId: formScriptDraftId || null,
      includeChapters: formIncludeChapters,
      internalNotes: formNotes.trim() || null,
    };

    try {
      if (isCreating || !selectedPkg) {
        const res = await apiRequest<{ package: PublishingPackage }>('/api/v1/publishing/packages', {
          method: 'POST',
          body: payload,
        });
        setIsCreating(false);
        setSelectedId(res.package.id);
        setSelectedPkg(res.package);
        setFeedback(`${res.package.title} (v${res.package.version})`);
        await loadPackages();
      } else {
        const res = await apiRequest<{ package: PublishingPackage }>(
          `/api/v1/publishing/packages/${selectedPkg.id}`,
          {
            method: 'PUT',
            body: { ...payload, expectedVersion: selectedPkg.version },
          },
        );
        setSelectedPkg(res.package);
        hydrateFormFromPkg(res.package);
        await Promise.all([loadPackages(), loadPackageDetail(res.package.id)]);
        setFeedback(`v${res.package.version}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save package.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitReview = async () => {
    if (!selectedPkg) return;
    setError(null);
    try {
      const res = await apiRequest<{ package: PublishingPackage }>(
        `/api/v1/publishing/packages/${selectedPkg.id}/submit-review`,
        { method: 'POST', body: {} },
      );
      setSelectedPkg(res.package);
      await Promise.all([loadPackages(), loadPackageDetail(res.package.id)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit for review.');
    }
  };

  const handleWithdrawReview = async () => {
    if (!selectedPkg) return;
    setError(null);
    try {
      const res = await apiRequest<{ package: PublishingPackage }>(
        `/api/v1/publishing/packages/${selectedPkg.id}/withdraw-review`,
        { method: 'POST', body: {} },
      );
      setSelectedPkg(res.package);
      await Promise.all([loadPackages(), loadPackageDetail(res.package.id)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to withdraw review.');
    }
  };

  const handleDelete = async () => {
    if (!selectedPkg || !window.confirm(tw.deleteConfirm)) return;
    setError(null);
    try {
      await apiRequest(`/api/v1/publishing/packages/${selectedPkg.id}`, { method: 'DELETE' });
      setSelectedPkg(null);
      setSelectedId(null);
      await loadPackages();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete package.');
    }
  };

  const handleRunPreflight = async () => {
    if (!selectedPkg) return;
    setRunningPreflight(true);
    setError(null);
    try {
      const res = await apiRequest<{ run: PublishingPreflightRun; pkg: PublishingPackage }>(
        `/api/v1/publishing/packages/${selectedPkg.id}/preflight`,
        { method: 'POST' },
      );
      setPreflightLatest(res.run);
      setSelectedPkg(res.pkg);
      setActiveTab('preflight');
      await Promise.all([loadPackages(), loadPackageDetail(selectedPkg.id)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run preflight.');
    } finally {
      setRunningPreflight(false);
    }
  };

  const handleExport = async (format: PublishingExportFormat) => {
    if (!selectedPkg) return;
    setError(null);
    try {
      const res = await apiRequest<PublishingExportResult>(
        `/api/v1/publishing/packages/${selectedPkg.id}/export?format=${format}`,
      );
      setExportModal(res);
      setCopied(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export package.');
    }
  };

  const handleDownloadExport = () => {
    if (!exportModal) return;
    const blob = new Blob([exportModal.content], { type: exportModal.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = exportModal.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyExport = async () => {
    if (!exportModal) return;
    await navigator.clipboard.writeText(exportModal.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const statusBadgeClass = (status: PublishingPackageStatus) => {
    switch (status) {
      case 'APPROVED':
      case 'READY_TO_PUBLISH':
        return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
      case 'SCHEDULED':
        return 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30';
      case 'IN_REVIEW':
        return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
      case 'CHANGES_REQUESTED':
      case 'CANCELLED':
        return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30';
      default:
        return 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30';
    }
  };

  const checkBadgeClass = (status: string) => {
    switch (status) {
      case 'VALID':
        return 'text-emerald-600 dark:text-emerald-400';
      case 'INVALID':
        return 'text-rose-600 dark:text-rose-400';
      case 'WARNING':
        return 'text-amber-600 dark:text-amber-400';
      default:
        return 'text-slate-500 dark:text-slate-400';
    }
  };

  return (
    <div className="space-y-6">
      {/* Hard Disabled External Publishing Notice */}
      <div className="flex items-start gap-3 p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200">
        <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
        <div className="text-sm space-y-0.5">
          <div className="font-semibold">{t.disabledBannerTitle}</div>
          <p className="text-xs opacity-90">{t.disabledBannerBody}</p>
        </div>
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{tw.heading}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">{tw.subheading}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onNavigate && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('approval-management')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                {tw.openApprovals}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('content-calendar')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <CalendarDays className="w-3.5 h-3.5" />
                {tw.openCalendar}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={resetCreateForm}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {tw.createPackageBtn}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 text-sm rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}
      {feedback && (
        <div className="p-3 text-sm rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left List */}
        <div className="lg:col-span-4 space-y-3">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tw.searchPlaceholder}
                className="w-full ps-9 pe-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              >
                <option value="">{tw.allStatuses}</option>
                {Object.entries(t.statusLabels).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              >
                <option value="">{tw.allTypes}</option>
                <option value="VIDEO">Video</option>
                <option value="SHORT">Short</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            {loading ? (
              <div className="p-6 text-center text-xs text-slate-500">...</div>
            ) : packages.length === 0 ? (
              <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center space-y-2">
                <p className="text-sm font-medium">{tw.noPackagesTitle}</p>
                <p className="text-xs text-slate-500">{tw.noPackagesBody}</p>
              </div>
            ) : (
              packages.map((pkg) => (
                <button
                  key={pkg.id}
                  type="button"
                  onClick={() => setSelectedId(pkg.id)}
                  className={`w-full text-start p-3.5 rounded-xl border transition cursor-pointer ${
                    selectedId === pkg.id && !isCreating
                      ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-500'
                      : 'bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-medium line-clamp-1">{pkg.title}</span>
                    <span className="text-[11px] font-mono text-slate-500 shrink-0">
                      v{pkg.version}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-2">
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded border ${statusBadgeClass(pkg.status)}`}
                    >
                      {t.statusLabels[pkg.status]}
                    </span>
                    <span className="text-[11px] text-slate-500">{pkg.contentType}</span>
                    {pkg.isApprovalStale && (
                      <span className="text-[11px] text-amber-600 dark:text-amber-400">
                        <AlertTriangle className="w-3 h-3 inline me-0.5" />
                        Stale
                      </span>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Right Workspace Panel */}
        <div className="lg:col-span-8">
          {!isCreating && !selectedPkg ? (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">
              {tw.noSelection}
            </div>
          ) : (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
              {/* Top Action Bar */}
              {!isCreating && selectedPkg && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-lg font-semibold">{selectedPkg.title}</h2>
                        <span className="text-xs font-mono text-slate-500">
                          v{selectedPkg.version}
                        </span>
                        <span
                          className={`text-xs px-2 py-0.5 rounded border ${statusBadgeClass(selectedPkg.status)}`}
                        >
                          {t.statusLabels[selectedPkg.status]}
                        </span>
                      </div>
                      {selectedPkg.references?.targetChannel && (
                        <p className="text-xs text-slate-500 mt-0.5">
                          {selectedPkg.references.targetChannel.title}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {(selectedPkg.status === 'DRAFT' ||
                        selectedPkg.status === 'CHANGES_REQUESTED') && (
                        <button
                          type="button"
                          onClick={() => void handleSubmitReview()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-lg cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {tw.submitReviewBtn}
                        </button>
                      )}
                      {selectedPkg.status === 'IN_REVIEW' && (
                        <button
                          type="button"
                          onClick={() => void handleWithdrawReview()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
                        >
                          <Undo2 className="w-3.5 h-3.5" />
                          {tw.withdrawReviewBtn}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleRunPreflight()}
                        disabled={runningPreflight}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-50 cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        {runningPreflight ? tw.runningPreflight : tw.runPreflightBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-rose-600 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                        aria-label={tw.deleteBtn}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Stale warnings */}
                  {selectedPkg.isApprovalStale && (
                    <div className="p-3 text-xs rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      {tw.staleApprovalBanner}
                    </div>
                  )}

                  {/* Safe Export & Disabled Publish Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleExport('json')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <FileJson className="w-3.5 h-3.5" />
                        {tw.exportJson}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExport('markdown')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        {tw.exportMarkdown}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExport('text')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {tw.exportText}
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500 cursor-not-allowed"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      {tw.externalPublishingDisabledBtn}
                    </button>
                  </div>

                  {/* Tabs */}
                  <div className="flex flex-wrap gap-1 border-b border-slate-200 dark:border-slate-800">
                    {(['details', 'preflight', 'history', 'approvals'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setActiveTab(tab)}
                        className={`px-3 py-2 text-xs font-medium border-b-2 transition cursor-pointer ${
                          activeTab === tab
                            ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                            : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                        }`}
                      >
                        {tab === 'details'
                          ? tw.tabDetails
                          : tab === 'preflight'
                            ? tw.tabPreflight
                            : tab === 'history'
                              ? tw.tabHistory
                              : tw.tabApprovals}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Tab Content */}
              {(isCreating || activeTab === 'details') && (
                <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium mb-1">{tw.fieldTitle}</label>
                      <input
                        type="text"
                        required
                        maxLength={120}
                        value={formTitle}
                        onChange={(e) => setFormTitle(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium mb-1">{tw.fieldDescription}</label>
                      <textarea
                        rows={4}
                        value={formDescription}
                        onChange={(e) => setFormDescription(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">{tw.fieldTags}</label>
                      <input
                        type="text"
                        value={formTags}
                        onChange={(e) => setFormTags(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">{tw.fieldContentType}</label>
                      <select
                        value={formContentType}
                        onChange={(e) => setFormContentType(e.target.value as PublishingContentType)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        <option value="VIDEO">Video</option>
                        <option value="SHORT">Short (9:16, ≤180s)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">{tw.fieldVisibility}</label>
                      <select
                        value={formVisibility}
                        onChange={(e) => setFormVisibility(e.target.value as PublishingVisibility)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        <option value="PRIVATE">Private</option>
                        <option value="UNLISTED">Unlisted</option>
                        <option value="PUBLIC">Public</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">{tw.fieldTimezone}</label>
                      <select
                        value={formTimezone}
                        onChange={(e) => setFormTimezone(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        {COMMON_TIMEZONES.map((tz) => (
                          <option key={tz} value={tz}>
                            {tz}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">{tw.fieldChannel}</label>
                      <select
                        value={formChannelId}
                        onChange={(e) => setFormChannelId(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        <option value="">—</option>
                        {channels.map((ch) => (
                          <option key={ch.id} value={ch.id}>
                            {ch.title}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">{tw.fieldVideoAsset}</label>
                      <select
                        value={formVideoAssetId}
                        onChange={(e) => setFormVideoAssetId(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        <option value="">—</option>
                        {mediaAssets.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.title} ({m.mimeType})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">{tw.fieldDraft}</label>
                      <select
                        value={formDraftId}
                        onChange={(e) => setFormDraftId(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        <option value="">—</option>
                        {drafts.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.title} (v{d.currentVersionNumber})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">{tw.fieldScriptDraft}</label>
                      <select
                        value={formScriptDraftId}
                        onChange={(e) => setFormScriptDraftId(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        <option value="">—</option>
                        {drafts
                          .filter((d) => d.type === 'SCRIPT')
                          .map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.title} (v{d.currentVersionNumber})
                            </option>
                          ))}
                      </select>
                    </div>
                    <div className="md:col-span-2 flex items-center gap-2">
                      <input
                        id="includeChapters"
                        type="checkbox"
                        checked={formIncludeChapters}
                        onChange={(e) => setFormIncludeChapters(e.target.checked)}
                      />
                      <label htmlFor="includeChapters" className="text-xs">
                        {tw.fieldIncludeChapters}
                      </label>
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium mb-1">{tw.fieldNotes}</label>
                      <textarea
                        rows={2}
                        value={formNotes}
                        onChange={(e) => setFormNotes(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50 cursor-pointer"
                    >
                      {saving ? tw.saving : tw.saveBtn}
                    </button>
                  </div>
                </form>
              )}

              {!isCreating && activeTab === 'preflight' && (
                <div className="space-y-4">
                  {preflightLatest?.isStale && (
                    <div className="p-3 text-xs rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200 flex items-center gap-2">
                      <RefreshCw className="w-4 h-4 shrink-0" />
                      {tw.stalePreflightBanner}
                    </div>
                  )}
                  {!preflightLatest ? (
                    <p className="text-sm text-slate-500 text-center py-6">
                      {tw.runPreflightBtn}
                    </p>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <div>
                          <div className="text-sm font-semibold">
                            {t.readinessLabels[preflightLatest.overallStatus]} (v
                            {preflightLatest.packageVersion})
                          </div>
                          <p className="text-xs text-slate-500">{preflightLatest.summaryMessage}</p>
                        </div>
                        <div className="text-xs font-mono text-slate-500">
                          {new Date(preflightLatest.checkedAt).toLocaleString()}
                        </div>
                      </div>
                      <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                        {preflightLatest.checks.map((c) => (
                          <div key={c.checkId} className="p-3 flex items-start justify-between gap-3">
                            <div className="space-y-0.5">
                              <div className="text-xs font-medium flex items-center gap-1.5">
                                {c.status === 'VALID' ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                                ) : c.status === 'INVALID' ? (
                                  <XCircle className="w-3.5 h-3.5 text-rose-500" />
                                ) : (
                                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                                )}
                                {c.label}
                              </div>
                              <p className="text-xs text-slate-500">{c.explanation}</p>
                            </div>
                            <span className={`text-[11px] font-medium shrink-0 ${checkBadgeClass(c.status)}`}>
                              {t.checkStatusLabels[c.status]}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {preflightHistory.length > 1 && (
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                      <h3 className="text-xs font-semibold text-slate-500">Preflight History</h3>
                      {preflightHistory.map((run) => (
                        <div
                          key={run.id}
                          className="text-xs flex items-center justify-between py-1.5 px-2 rounded bg-slate-50 dark:bg-slate-900"
                        >
                          <span>
                            v{run.packageVersion} — {t.readinessLabels[run.overallStatus]}
                            {run.isStale ? ' (stale)' : ''}
                          </span>
                          <span className="text-slate-500 font-mono">
                            {new Date(run.checkedAt).toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {!isCreating && activeTab === 'history' && (
                <div className="space-y-2">
                  {versions.map((v) => (
                    <div
                      key={v.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-0.5">
                        <div className="text-xs font-semibold flex items-center gap-1.5">
                          <History className="w-3.5 h-3.5 text-slate-400" />v{v.version}
                          {v.isSubstantiveChange && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">
                              Substantive
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">{v.changeSummary}</p>
                      </div>
                      <span className="text-[11px] font-mono text-slate-500 shrink-0">
                        {new Date(v.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {!isCreating && activeTab === 'approvals' && (
                <div className="space-y-2">
                  {approvals.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4 text-center">—</p>
                  ) : (
                    approvals.map((a) => (
                      <div
                        key={a.id}
                        className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold">
                            {t.decisionLabels[a.decision]} (v{a.packageVersion})
                          </span>
                          <span className="font-mono text-slate-500">
                            {new Date(a.decidedAt).toLocaleString()}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500">{a.actorEmail}</div>
                        {a.comment && <p className="text-xs">{a.comment}</p>}
                        {a.invalidationReason && (
                          <p className="text-xs text-amber-600 dark:text-amber-400">
                            {a.invalidationReason}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Safe Export Modal */}
      {exportModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl max-w-2xl w-full p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold">
                {tw.exportModalTitle} — {exportModal.filename}
              </h3>
              <button
                type="button"
                onClick={() => setExportModal(null)}
                className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <pre className="max-h-96 overflow-auto p-3 text-xs rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 whitespace-pre-wrap">
              {exportModal.content}
            </pre>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleCopyExport()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                {copied ? 'Copied' : tw.copyContent}
              </button>
              <button
                type="button"
                onClick={handleDownloadExport}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {tw.downloadFile}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
