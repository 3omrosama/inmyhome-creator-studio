import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Lock,
  RefreshCw,
  ShieldCheck,
  Youtube,
} from 'lucide-react';
import { BidiCounter } from '../components/BidiCounter';
import { TRANSLATIONS } from '../i18n/translations';
import { apiRequest, ApiError } from '../lib/api';
import type { Locale, ModuleId, SystemOverviewData } from '../types/studio';

interface DashboardViewProps {
  locale: Locale;
  onNavigate: (moduleId: ModuleId) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ locale, onNavigate }) => {
  const t = TRANSLATIONS[locale];
  const [data, setData] = useState<SystemOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<SystemOverviewData>('/api/v1/system/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load system overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const formatTime = (iso: string) => {
    try {
      return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="h-14 bg-slate-200/70 dark:bg-slate-800/60 rounded-xl animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-slate-200/70 dark:bg-slate-800/60 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-64 bg-slate-200/70 dark:bg-slate-800/60 rounded-xl animate-pulse" />
          <div className="h-64 bg-slate-200/70 dark:bg-slate-800/60 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {t.dashboard.heading}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.dashboard.subheading}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadOverview()}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{t.common.refresh}</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="px-4 py-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {data && (
        <>
          {/* KPI Strip — 4 Equal Columns */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.dashboard.kpiPhase}
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  <BidiCounter
                    current={data.phase.currentPhase}
                    total={data.phase.totalPhases}
                    separator=" / "
                  />
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  (
                  <BidiCounter
                    current={data.phase.implementedModulesCount}
                    total={data.phase.totalModulesCount}
                    separator="/"
                  />
                  )
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                {t.dashboard.kpiPhaseDetail}
              </p>
            </div>

            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.dashboard.kpiAiProviders}
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  <BidiCounter
                    current={data.ai.activeConfiguredProviders}
                    total={data.ai.registeredProviders}
                    separator=" / "
                  />
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                {t.dashboard.kpiAiDetail}
              </p>
            </div>

            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.dashboard.kpiYoutube}
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {data.youtube.connectedChannels}
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                {t.dashboard.kpiYoutubeDetail}
              </p>
            </div>

            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.dashboard.kpiAudit}
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {data.audit.totalEvents}
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                {t.dashboard.kpiAuditDetail}
              </p>
            </div>
          </div>

          {/* Primary Operational Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            {/* AI Provider Gateway Summary */}
            <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Cpu className="w-4 h-4 text-[#2563EB] dark:text-[#3B82F6] shrink-0" />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {t.dashboard.providerSectionTitle}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('ai-provider-settings')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{t.dashboard.providerSectionAction}</span>
                  <ArrowRight className="w-3.5 h-3.5 rtl:scale-x-[-1]" />
                </button>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 flex-1">
                {data.ai.providers.map((provider) => (
                  <div
                    key={provider.providerId}
                    className="px-6 py-3.5 flex items-center justify-between gap-4 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {provider.displayName}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        <span>
                          {provider.implementationStatus === 'implemented'
                            ? t.common.implemented
                            : t.common.planned}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {provider.configuredInEnv ? t.common.configured : t.common.notConfigured}
                        </span>
                      </div>
                    </div>

                    <div className="text-end shrink-0">
                      <div
                        className={`text-xs font-medium ${
                          provider.lastHealthStatus === 'healthy'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : provider.lastHealthStatus === 'error'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {provider.lastHealthStatus === 'healthy'
                          ? t.common.healthy
                          : provider.lastHealthStatus === 'error'
                            ? t.common.failed
                            : t.common.untested}
                      </div>
                      {provider.lastHealthLatencyMs !== null && (
                        <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {provider.lastHealthLatencyMs} ms
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* YouTube Integration Status */}
            <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Youtube className="w-4 h-4 text-[#2563EB] dark:text-[#3B82F6] shrink-0" />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {t.dashboard.youtubeReadinessTitle}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('youtube-accounts')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{t.youtube.openYouTubeHub}</span>
                  <ArrowRight className="w-3.5 h-3.5 rtl:scale-x-[-1]" />
                </button>
              </div>

              <div className="p-6 flex-1 flex flex-col justify-between gap-5">
                <div className="space-y-4">
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {data.youtube.connectedChannels > 0
                      ? locale === 'ar'
                        ? `متصل حالياً بـ ${data.youtube.connectedChannels} قناة عبر ${data.youtube.connectedAccounts} حساب Google OAuth. يمكنك إدارة المزامنة والتحليلات والتعليقات من مركز يوتيوب.`
                        : `Currently connected to ${data.youtube.connectedChannels} channel(s) across ${data.youtube.connectedAccounts} Google OAuth account(s). Manage sync jobs, analytics, and comments from the YouTube Hub.`
                      : t.dashboard.youtubeReadinessEmpty}
                  </p>

                  <dl className="space-y-2.5 text-xs pt-3 border-t border-slate-200 dark:border-slate-800">
                    {(
                      [
                        {
                          key: 'YOUTUBE_CLIENT_ID',
                          present: data.youtube.oauthClientIdPresent,
                        },
                        {
                          key: 'YOUTUBE_CLIENT_SECRET',
                          present: data.youtube.oauthClientSecretPresent,
                        },
                        {
                          key: 'YOUTUBE_REDIRECT_URI',
                          present: data.youtube.redirectUriPresent,
                        },
                      ] as const
                    ).map((item) => (
                      <div
                        key={item.key}
                        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800/80"
                      >
                        <dt dir="ltr" className="text-slate-600 dark:text-slate-300 font-mono break-all">
                          {item.key}
                        </dt>
                        <dd
                          className={`font-medium shrink-0 ${
                            item.present
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {item.present ? t.common.configured : t.common.notConfigured}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>

                <div className="p-4 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 flex items-start gap-3">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                    <div className="font-semibold mb-1">{t.dashboard.youtubeAuditNoticeTitle}</div>
                    <p>{t.dashboard.youtubeAuditNoticeBody}</p>
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Security Invariants + Recent Audit Activity */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#2563EB] dark:text-[#3B82F6] shrink-0" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.dashboard.securityPostureTitle}
                </h2>
              </div>

              <ul className="space-y-3 text-xs">
                <li className="flex items-start gap-2.5 text-slate-700 dark:text-slate-300">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    {locale === 'ar'
                      ? `تشفير بيانات الاعتماد بـ ${data.security.encryptionAlgorithm}`
                      : `Token & secret encryption via ${data.security.encryptionAlgorithm}`}
                  </span>
                </li>
                <li className="flex items-start gap-2.5 text-slate-700 dark:text-slate-300">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    {locale === 'ar'
                      ? 'صفر مفاتيح API أو رموز OAuth في localStorage'
                      : 'Zero API keys or OAuth tokens in browser localStorage'}
                  </span>
                </li>
                <li className="flex items-start gap-2.5 text-slate-700 dark:text-slate-300">
                  <Lock className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0 mt-0.5" />
                  <span>
                    {locale === 'ar'
                      ? 'النشر مقيّد بموافقة صريحة وتبطل تلقائياً عند التعديل'
                      : 'Explicit publish approval enforced with SHA-256 edit invalidation'}
                  </span>
                </li>
                <li className="flex items-start gap-2.5 text-slate-700 dark:text-slate-300">
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      data.security.encryptionMasterKeyExternal
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  />
                  <span>
                    {data.security.encryptionMasterKeyExternal
                      ? locale === 'ar'
                        ? 'ENCRYPTION_MASTER_KEY مضبوط خارجياً'
                        : 'ENCRYPTION_MASTER_KEY pinned via external environment'
                      : locale === 'ar'
                        ? 'ENCRYPTION_MASTER_KEY مؤقت — ثبّته في ملف .env قبل الإنتاج'
                        : 'ENCRYPTION_MASTER_KEY using ephemeral dev key — pin in .env before production'}
                  </span>
                </li>
              </ul>
            </section>

            <section className="lg:col-span-2 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.dashboard.recentAuditTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('application-settings')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{t.dashboard.viewAllLogs}</span>
                  <ArrowRight className="w-3.5 h-3.5 rtl:scale-x-[-1]" />
                </button>
              </div>

              {data.audit.recentEvents.length === 0 ? (
                <div className="p-6 text-sm text-slate-500 dark:text-slate-400">
                  {t.dashboard.noAuditYet}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs">
                    <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="py-2.5 px-6 font-medium text-start">{t.aiSettings.colTime}</th>
                        <th className="py-2.5 px-4 font-medium text-start">{t.appSettings.colAction}</th>
                        <th className="py-2.5 px-4 font-medium text-start">{t.appSettings.colActor}</th>
                        <th className="py-2.5 px-6 font-medium text-end">{t.appSettings.colOutcome}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {data.audit.recentEvents.map((ev) => (
                        <tr key={ev.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-6 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {formatTime(ev.createdAt)}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {ev.action}
                          </td>
                          <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 truncate max-w-[180px]">
                            {ev.actorEmail}
                          </td>
                          <td
                            className={`py-2.5 px-6 text-end font-medium whitespace-nowrap ${
                              ev.outcome === 'success'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : ev.outcome === 'denied'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {ev.outcome === 'success'
                              ? t.common.success
                              : ev.outcome === 'denied'
                                ? t.common.denied
                                : t.common.error}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
};
