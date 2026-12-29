import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  History,
  MessageSquareWarning,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { apiRequest } from '../lib/api';
import type { Locale, PublishingApprovalDecision, PublishingPackage } from '../types/studio';

interface ApprovalCenterViewProps {
  locale: Locale;
  initialPackageId?: string | null;
}

export function ApprovalCenterView({ locale, initialPackageId }: ApprovalCenterViewProps) {
  const t = TRANSLATIONS[locale].phase6;
  const ta = t.approvals;

  const [tab, setTab] = useState<'pending' | 'history'>('pending');
  const [pending, setPending] = useState<PublishingPackage[]>([]);
  const [history, setHistory] = useState<PublishingApprovalDecision[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialPackageId ?? null);
  const [selectedPkg, setSelectedPkg] = useState<PublishingPackage | null>(null);
  const [comment, setComment] = useState('');
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [pendingRes, histRes] = await Promise.all([
        apiRequest<{ items: PublishingPackage[] }>('/api/v1/publishing/approvals/pending'),
        apiRequest<{ history: PublishingApprovalDecision[] }>(
          '/api/v1/publishing/approvals/history',
        ),
      ]);
      setPending(pendingRes.items ?? []);
      setHistory(histRes.history ?? []);
      if (!selectedId && (pendingRes.items ?? []).length > 0) {
        setSelectedId(pendingRes.items[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load approvals.');
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  const loadSelected = useCallback(async (pkgId: string) => {
    try {
      const res = await apiRequest<{ package: PublishingPackage }>(
        `/api/v1/publishing/packages/${pkgId}`,
      );
      setSelectedPkg(res.package);
    } catch {
      setSelectedPkg(null);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (selectedId) void loadSelected(selectedId);
  }, [selectedId, loadSelected]);

  const handleApprove = async () => {
    if (!selectedPkg) return;
    setActing(true);
    setError(null);
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/publishing/packages/${selectedPkg.id}/approve`, {
        method: 'POST',
        body: { comment: comment.trim() || undefined, expectedVersion: selectedPkg.version },
      });
      setComment('');
      setFeedback(`${t.decisionLabels.APPROVED} — v${selectedPkg.version}`);
      setSelectedId(null);
      setSelectedPkg(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed.');
    } finally {
      setActing(false);
    }
  };

  const handleRequestChanges = async () => {
    if (!selectedPkg) return;
    setActing(true);
    setError(null);
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/publishing/packages/${selectedPkg.id}/request-changes`, {
        method: 'POST',
        body: { comment: comment.trim() },
      });
      setComment('');
      setFeedback(`${t.decisionLabels.CHANGES_REQUESTED} — v${selectedPkg.version}`);
      setSelectedId(null);
      setSelectedPkg(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request changes failed.');
    } finally {
      setActing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200">
        <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
        <div className="text-sm space-y-0.5">
          <div className="font-semibold">{t.disabledBannerTitle}</div>
          <p className="text-xs opacity-90">{ta.versionBoundNote}</p>
        </div>
      </div>

      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{ta.heading}</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">{ta.subheading}</p>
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

      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setTab('pending')}
          className={`px-4 py-2 text-xs font-medium border-b-2 cursor-pointer ${
            tab === 'pending'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400'
              : 'border-transparent text-slate-500'
          }`}
        >
          {ta.pendingTab} ({pending.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`px-4 py-2 text-xs font-medium border-b-2 cursor-pointer ${
            tab === 'history'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400'
              : 'border-transparent text-slate-500'
          }`}
        >
          <History className="w-3.5 h-3.5 inline me-1" />
          {ta.historyTab}
        </button>
      </div>

      {tab === 'pending' ? (
        loading ? (
          <div className="p-8 text-center text-sm text-slate-500">...</div>
        ) : pending.length === 0 ? (
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-500" />
            <p className="text-sm font-semibold">{ta.noPendingTitle}</p>
            <p className="text-xs text-slate-500">{ta.noPendingBody}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 space-y-2">
              {pending.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`w-full text-start p-3.5 rounded-xl border cursor-pointer ${
                    selectedId === item.id
                      ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-500'
                      : 'bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium line-clamp-1">{item.title}</span>
                    <span className="text-xs font-mono text-slate-500">v{item.version}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {item.contentType} • {item.visibility}
                  </div>
                </button>
              ))}
            </div>
            <div className="lg:col-span-8">
              {selectedPkg && (
                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-lg font-semibold">
                      {selectedPkg.title}{' '}
                      <span className="text-xs font-mono text-slate-500">v{selectedPkg.version}</span>
                    </h2>
                    <p className="text-xs text-slate-500 whitespace-pre-wrap">
                      {selectedPkg.description || '—'}
                    </p>
                  </div>

                  {selectedPkg.isApprovalStale && (
                    <div className="p-3 text-xs rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      {ta.staleWarning}
                    </div>
                  )}

                  <div className="space-y-2">
                    <label className="block text-xs font-medium">{ta.commentLabel}</label>
                    <textarea
                      rows={3}
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder={ta.commentPlaceholder}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={acting}
                      onClick={() => void handleApprove()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {ta.approveBtn}
                    </button>
                    <button
                      type="button"
                      disabled={acting || !comment.trim()}
                      onClick={() => void handleRequestChanges()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg disabled:opacity-50 cursor-pointer"
                    >
                      <MessageSquareWarning className="w-4 h-4" />
                      {ta.requestChangesBtn}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )
      ) : (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="text-start p-3 font-medium">{ta.colDecision}</th>
                <th className="text-start p-3 font-medium">{ta.colVersion}</th>
                <th className="text-start p-3 font-medium">{ta.colActor}</th>
                <th className="text-start p-3 font-medium">{ta.colComment}</th>
                <th className="text-start p-3 font-medium">{ta.colDate}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {history.map((h) => (
                <tr key={h.id}>
                  <td className="p-3 font-medium">
                    {h.decision === 'APPROVED' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 inline me-1" />
                    ) : h.decision === 'CHANGES_REQUESTED' || h.decision === 'CANCELLED' ? (
                      <XCircle className="w-3.5 h-3.5 text-rose-500 inline me-1" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500 inline me-1" />
                    )}
                    {t.decisionLabels[h.decision]}
                  </td>
                  <td className="p-3 font-mono">v{h.packageVersion}</td>
                  <td className="p-3">{h.actorEmail}</td>
                  <td className="p-3 max-w-xs">{h.comment || h.invalidationReason || '—'}</td>
                  <td className="p-3 font-mono whitespace-nowrap">
                    {new Date(h.decidedAt).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
