import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink, History, RefreshCw, X } from 'lucide-react';
import type { TranslationDictionary } from '../i18n/translations';
import { apiRequest } from '../lib/api';
import type {
  AiGenerationRunItem,
  AiUsageSummary,
  Locale,
  ModuleId,
} from '../types/studio';

interface AiHistoryViewProps {
  t: TranslationDictionary;
  locale: Locale;
  onNavigate: (moduleId: ModuleId, options?: { draftId?: string }) => void;
}

const GEN_TYPES = [
  'script_generate',
  'script_regenerate',
  'hook_evaluate',
  'hook_improve',
  'title_analyze',
  'thumbnail_analyze',
  'seo_generate',
];

export const AiHistoryView: React.FC<AiHistoryViewProps> = ({ t, locale, onNavigate }) => {
  const ah = t.aiContent.aiHistory;
  const [tab, setTab] = useState<'runs' | 'usage'>('runs');
  const [runs, setRuns] = useState<AiGenerationRunItem[]>([]);
  const [usage, setUsage] = useState<AiUsageSummary | null>(null);
  const [selectedRun, setSelectedRun] = useState<AiGenerationRunItem | null>(null);

  const [typeFilter, setTypeFilter] = useState('');
  const [providerFilter, setProviderFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (typeFilter) qs.set('generationType', typeFilter);
      if (providerFilter) qs.set('providerId', providerFilter);
      if (statusFilter) qs.set('status', statusFilter);

      const [runsRes, usageRes] = await Promise.all([
        apiRequest<{ runs: AiGenerationRunItem[]; total: number }>(
          `/api/v1/ai/history?${qs.toString()}`,
        ),
        apiRequest<AiUsageSummary>('/api/v1/ai/usage'),
      ]);
      setRuns(runsRes.runs ?? []);
      setUsage(usageRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load AI history.');
    } finally {
      setLoading(false);
    }
  }, [typeFilter, providerFilter, statusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const statusColor = (status: string) => {
    if (status === 'COMPLETED') return 'text-emerald-600 dark:text-emerald-400';
    if (status === 'FAILED') return 'text-rose-600 dark:text-rose-400';
    return 'text-amber-600 dark:text-amber-400';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">{ah.heading}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{ah.subheading}</p>
        </div>
        <div className="flex items-center gap-2 self-start">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1">
            <button
              type="button"
              onClick={() => setTab('runs')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                tab === 'runs'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {ah.tabRuns}
            </button>
            <button
              type="button"
              onClick={() => setTab('usage')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                tab === 'usage'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {ah.tabUsage}
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}

      {tab === 'runs' && (
        <>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="">{ah.allTypes}</option>
              {GEN_TYPES.map((gt) => (
                <option key={gt} value={gt}>
                  {ah.generationTypeLabels[gt] ?? gt}
                </option>
              ))}
            </select>
            <select
              value={providerFilter}
              onChange={(e) => setProviderFilter(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="">{ah.allProviders}</option>
              <option value="gemini">Google Gemini</option>
              <option value="openai">OpenAI</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="">{ah.allStatuses}</option>
              {(['COMPLETED', 'FAILED', 'PROCESSING', 'QUEUED'] as const).map((st) => (
                <option key={st} value={st}>
                  {ah.statusLabels[st] ?? st}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 overflow-x-auto">
            {runs.length === 0 ? (
              <div className="p-10 text-center">
                <History className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <p className="text-xs text-slate-500">{ah.noRuns}</p>
              </div>
            ) : (
              <table className="w-full text-xs text-start">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2.5 px-4 text-start font-medium">{ah.colTime}</th>
                    <th className="py-2.5 px-3 text-start font-medium">{ah.colType}</th>
                    <th className="py-2.5 px-3 text-start font-medium">{ah.colProvider}</th>
                    <th className="py-2.5 px-3 text-start font-medium">{ah.colLanguage}</th>
                    <th className="py-2.5 px-3 text-start font-medium">{ah.colStatus}</th>
                    <th className="py-2.5 px-3 text-start font-medium">{ah.colTokens}</th>
                    <th className="py-2.5 px-3 text-start font-medium">{ah.colDuration}</th>
                    <th className="py-2.5 px-4 text-start font-medium">{ah.colDraft}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {runs.map((run) => (
                    <tr
                      key={run.id}
                      onClick={() => setSelectedRun(run)}
                      className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {new Date(run.createdAt).toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-US')}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">
                        {ah.generationTypeLabels[run.generationType] ?? run.generationType}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {run.providerId} / {run.model}
                      </td>
                      <td className="py-2.5 px-3 uppercase font-mono">{run.language}</td>
                      <td className={`py-2.5 px-3 font-semibold ${statusColor(run.status)}`}>
                        {ah.statusLabels[run.status] ?? run.status}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">
                        {run.totalTokens !== null ? run.totalTokens.toLocaleString() : '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">{run.durationMs}ms</td>
                      <td
                        className="py-2.5 px-4"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {run.draftId ? (
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate('draft-library', { draftId: run.draftId ?? undefined })
                            }
                            className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium"
                          >
                            <span>{run.draftTitle || ah.openDraft}</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      {tab === 'usage' && usage && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4">
              <p className="text-xs text-slate-500">{ah.totalCalls}</p>
              <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {usage.totalCalls.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4">
              <p className="text-xs text-slate-500">{ah.successRate}</p>
              <p className="text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                {usage.successCalls.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4">
              <p className="text-xs text-slate-500">{ah.totalTokens}</p>
              <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {usage.totalTokens.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4">
              <p className="text-xs text-slate-500">{ah.estCost}</p>
              <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {usage.totalEstimatedCostUsd !== null
                  ? `$${usage.totalEstimatedCostUsd.toFixed(4)}`
                  : '—'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-2.5">
              <h3 className="text-xs font-semibold uppercase text-slate-500">
                {ah.usageByProvider}
              </h3>
              {usage.byProvider.length === 0 ? (
                <p className="text-xs text-slate-500">{t.common.noDataYet}</p>
              ) : (
                usage.byProvider.map((p) => (
                  <div
                    key={p.providerId}
                    className="flex items-center justify-between text-xs border-b border-slate-100 dark:border-slate-800 pb-2 last:border-0"
                  >
                    <span className="font-mono font-medium">{p.providerId}</span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {p.calls} calls · {p.totalTokens.toLocaleString()} tokens
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-2.5">
              <h3 className="text-xs font-semibold uppercase text-slate-500">{ah.usageByTask}</h3>
              {usage.byTask.length === 0 ? (
                <p className="text-xs text-slate-500">{t.common.noDataYet}</p>
              ) : (
                usage.byTask.map((tk) => (
                  <div
                    key={tk.taskType}
                    className="flex items-center justify-between text-xs border-b border-slate-100 dark:border-slate-800 pb-2 last:border-0"
                  >
                    <span className="font-medium">
                      {t.tasks[tk.taskType as keyof typeof t.tasks] ?? tk.taskType}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {tk.calls} calls · {tk.totalTokens.toLocaleString()} tokens
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Safe Execution Detail Drawer */}
      {selectedRun && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border-s border-slate-200 dark:border-slate-800 h-full p-5 overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {ah.runDetailTitle}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedRun(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <dl className="space-y-2.5 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">ID</dt>
                <dd className="font-mono text-slate-800 dark:text-slate-200">{selectedRun.id}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">{ah.colType}</dt>
                <dd className="font-medium">
                  {ah.generationTypeLabels[selectedRun.generationType] ?? selectedRun.generationType}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">{ah.colProvider}</dt>
                <dd className="font-mono">
                  {selectedRun.providerId} / {selectedRun.model}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">{ah.colStatus}</dt>
                <dd className={`font-semibold ${statusColor(selectedRun.status)}`}>
                  {ah.statusLabels[selectedRun.status] ?? selectedRun.status}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">{ah.colDuration}</dt>
                <dd className="font-mono">{selectedRun.durationMs}ms</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">{ah.colTokens}</dt>
                <dd className="font-mono">
                  {selectedRun.totalTokens !== null ? selectedRun.totalTokens.toLocaleString() : '—'}
                </dd>
              </div>
              {selectedRun.safeSummary && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                  <dt className="text-slate-500 mb-1">Summary</dt>
                  <dd className="text-slate-800 dark:text-slate-200 leading-relaxed">
                    {selectedRun.safeSummary}
                  </dd>
                </div>
              )}
              {selectedRun.errorMessageSafe && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-rose-700 dark:text-rose-300">
                  <p className="font-semibold mb-0.5">{selectedRun.errorCategory || 'Error'}</p>
                  <p>{selectedRun.errorMessageSafe}</p>
                </div>
              )}
            </dl>

            {selectedRun.draftId && (
              <button
                type="button"
                onClick={() => {
                  const id = selectedRun.draftId!;
                  setSelectedRun(null);
                  onNavigate('draft-library', { draftId: id });
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{ah.openDraft}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
