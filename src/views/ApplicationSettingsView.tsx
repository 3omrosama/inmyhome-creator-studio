import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Lock, Search, ShieldCheck } from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { apiRequest, ApiError } from '../lib/api';
import type { AuditLogRecord, Locale, ThemeMode, WorkspaceSettings } from '../types/studio';

interface ApplicationSettingsViewProps {
  locale: Locale;
  onSettingsSaved: (settings: WorkspaceSettings) => void;
}

interface SettingsPayload {
  settings: WorkspaceSettings;
  environmentStatus: {
    nodeEnv: string;
    encryptionMasterKeyConfigured: boolean;
    databaseUrlConfigured: boolean;
    redisUrlConfigured: boolean;
    youtubeOAuthConfigured: boolean;
    mediaStoragePath: string;
  };
}

export const ApplicationSettingsView: React.FC<ApplicationSettingsViewProps> = ({
  locale,
  onSettingsSaved,
}) => {
  const t = TRANSLATIONS[locale];
  const [settings, setSettings] = useState<WorkspaceSettings | null>(null);
  const [envStatus, setEnvStatus] = useState<SettingsPayload['environmentStatus'] | null>(null);
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [search, setSearch] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | 'success' | 'denied' | 'error'>('all');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSettingsAndLogs = useCallback(async () => {
    setError(null);
    try {
      const [settingsRes, logsRes] = await Promise.all([
        apiRequest<SettingsPayload>('/api/v1/settings'),
        apiRequest<{ logs: AuditLogRecord[]; total: number }>(
          `/api/v1/audit-logs?outcome=${encodeURIComponent(outcomeFilter)}&q=${encodeURIComponent(search)}`,
        ),
      ]);
      setSettings(settingsRes.settings);
      setEnvStatus(settingsRes.environmentStatus);
      setLogs(logsRes.logs);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load application settings.');
    }
  }, [outcomeFilter, search]);

  useEffect(() => {
    void loadSettingsAndLogs();
  }, [loadSettingsAndLogs]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setSavedNotice(false);
    setError(null);
    try {
      const res = await apiRequest<{ settings: WorkspaceSettings }>('/api/v1/settings', {
        method: 'PATCH',
        body: {
          workspaceName: settings.workspaceName,
          defaultLocale: settings.defaultLocale,
          defaultTheme: settings.defaultTheme,
          timezone: settings.timezone,
          youtubeQuotaHardStopPct: settings.youtubeQuotaHardStopPct,
        },
      });
      setSettings(res.settings);
      onSettingsSaved(res.settings);
      setSavedNotice(true);
      await loadSettingsAndLogs();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save workspace settings.');
    } finally {
      setSaving(false);
    }
  };

  const formatTime = (iso: string) => {
    try {
      return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          {t.appSettings.heading}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {t.appSettings.subheading}
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="px-4 py-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Workspace Preferences */}
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-5">
            {t.appSettings.workspaceSection}
          </h2>

          {settings && (
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {t.appSettings.workspaceName}
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={settings.workspaceName}
                  onChange={(e) =>
                    setSettings({ ...settings, workspaceName: e.target.value })
                  }
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.appSettings.defaultLocale}
                  </label>
                  <select
                    value={settings.defaultLocale}
                    onChange={(e) =>
                      setSettings({ ...settings, defaultLocale: e.target.value as Locale })
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
                  >
                    <option value="en">English (LTR)</option>
                    <option value="ar">العربية (RTL)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.appSettings.defaultTheme}
                  </label>
                  <select
                    value={settings.defaultTheme}
                    onChange={(e) =>
                      setSettings({ ...settings, defaultTheme: e.target.value as ThemeMode })
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
                  >
                    <option value="dark">{t.common.darkMode}</option>
                    <option value="light">{t.common.lightMode}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.appSettings.timezone}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={settings.timezone}
                    onChange={(e) => setSettings({ ...settings, timezone: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 text-start"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.appSettings.quotaHardStop}
                  </label>
                  <input
                    type="number"
                    min={50}
                    max={95}
                    value={settings.youtubeQuotaHardStopPct}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        youtubeQuotaHardStopPct: Number(e.target.value),
                      })
                    }
                    className="w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.appSettings.quotaHardStopHint}
              </p>

              <div className="pt-2 flex items-center justify-between gap-3">
                <div className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                  {savedNotice && (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{t.common.saved}</span>
                    </>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] dark:hover:bg-[#3B82F6] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {saving ? t.common.saving : t.common.save}
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Governance Invariants + External Environment */}
        <div className="space-y-6">
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t.appSettings.governanceSection}
              </h2>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              <div className="py-3 first:pt-0 flex items-start justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {t.appSettings.requireApprovalLabel}
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {t.appSettings.requireApprovalDesc}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0">
                  <Lock className="w-3 h-3" />
                  <span>{t.appSettings.lockedInvariant}</span>
                </span>
              </div>

              <div className="py-3 last:pb-0 flex items-start justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {t.appSettings.invalidateEditLabel}
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {t.appSettings.invalidateEditDesc}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0">
                  <Lock className="w-3 h-3" />
                  <span>{t.appSettings.lockedInvariant}</span>
                </span>
              </div>
            </div>
          </section>

          {envStatus && (
            <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t.appSettings.envSection}
              </h2>
              <dl className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="font-mono text-slate-500 dark:text-slate-400">ENCRYPTION_MASTER_KEY</dt>
                  <dd
                    className={`font-medium ${
                      envStatus.encryptionMasterKeyConfigured
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {envStatus.encryptionMasterKeyConfigured ? t.common.configured : t.common.notConfigured}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="font-mono text-slate-500 dark:text-slate-400">DATABASE_URL (PostgreSQL)</dt>
                  <dd
                    className={`font-medium ${
                      envStatus.databaseUrlConfigured
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {envStatus.databaseUrlConfigured ? t.common.configured : t.common.notConfigured}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="font-mono text-slate-500 dark:text-slate-400">REDIS_URL (BullMQ)</dt>
                  <dd
                    className={`font-medium ${
                      envStatus.redisUrlConfigured
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {envStatus.redisUrlConfigured ? t.common.configured : t.common.notConfigured}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="font-mono text-slate-500 dark:text-slate-400">YOUTUBE_OAUTH_CREDENTIALS</dt>
                  <dd
                    className={`font-medium ${
                      envStatus.youtubeOAuthConfigured
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {envStatus.youtubeOAuthConfigured ? t.common.configured : t.common.notConfigured}
                  </dd>
                </div>
              </dl>
            </section>
          )}
        </div>
      </div>

      {/* Immutable Audit Log Viewer */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.appSettings.auditSection}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {t.appSettings.auditDesc}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.common.searchPlaceholder}
                className="ps-8 pe-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB] w-56"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0B1120] rounded-lg border border-slate-200 dark:border-slate-800">
              {(['all', 'success', 'denied', 'error'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setOutcomeFilter(status)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    outcomeFilter === status
                      ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-slate-100'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {status === 'all'
                    ? t.common.allOutcomes
                    : status === 'success'
                      ? t.common.success
                      : status === 'denied'
                        ? t.common.denied
                        : t.common.error}
                </button>
              ))}
            </div>
          </div>
        </div>

        {logs.length === 0 ? (
          <div className="p-6 text-sm text-slate-500 dark:text-slate-400">{t.common.noDataYet}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 px-6 font-medium text-start">{t.aiSettings.colTime}</th>
                  <th className="py-2.5 px-4 font-medium text-start">{t.appSettings.colAction}</th>
                  <th className="py-2.5 px-4 font-medium text-start">{t.appSettings.colActor}</th>
                  <th className="py-2.5 px-4 font-medium text-start">{t.appSettings.colResource}</th>
                  <th className="py-2.5 px-6 font-medium text-end">{t.appSettings.colOutcome}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {logs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="py-2.5 px-6 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatTime(entry.createdAt)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {entry.action}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {entry.actorEmail}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {entry.resourceType}:{entry.resourceId}
                    </td>
                    <td
                      className={`py-2.5 px-6 text-end font-medium whitespace-nowrap ${
                        entry.outcome === 'success'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : entry.outcome === 'denied'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {entry.outcome === 'success'
                        ? t.common.success
                        : entry.outcome === 'denied'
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
  );
};
