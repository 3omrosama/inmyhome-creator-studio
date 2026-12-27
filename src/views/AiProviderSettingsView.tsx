import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Play,
  RefreshCw,
  Shield,
  XCircle,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { apiRequest, ApiError } from '../lib/api';
import type {
  AiProviderId,
  AiProviderInfo,
  AiTaskRoute,
  AiTaskType,
  AiUsageRecord,
  Locale,
} from '../types/studio';

interface AiProviderSettingsViewProps {
  locale: Locale;
}

interface ProvidersPayload {
  providers: AiProviderInfo[];
  routes: AiTaskRoute[];
  usage: AiUsageRecord[];
}

interface VerifyResponsePayload {
  response: {
    providerId: AiProviderId;
    model: string;
    text: string;
    usage: { inputTokens: number; outputTokens: number; totalTokens: number };
    latencyMs: number;
  };
}

export const AiProviderSettingsView: React.FC<AiProviderSettingsViewProps> = ({ locale }) => {
  const t = TRANSLATIONS[locale];
  const [providers, setProviders] = useState<AiProviderInfo[]>([]);
  const [routes, setRoutes] = useState<AiTaskRoute[]>([]);
  const [usage, setUsage] = useState<AiUsageRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<AiProviderId | null>(null);
  const [testNotice, setTestNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Live Gateway Verifier state
  const [verifyTask, setVerifyTask] = useState<AiTaskType>('hook_generation_scoring');
  const [verifyPrompt, setVerifyPrompt] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyOutput, setVerifyOutput] = useState<VerifyResponsePayload['response'] | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<ProvidersPayload>('/api/v1/ai/providers');
      setProviders(data.providers);
      setRoutes(data.routes);
      setUsage(data.usage);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load AI provider settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleToggleProvider = async (provider: AiProviderInfo) => {
    if (provider.implementationStatus !== 'implemented') return;
    setError(null);
    try {
      const res = await apiRequest<{ providers: AiProviderInfo[] }>(
        `/api/v1/ai/providers/${provider.providerId}`,
        {
          method: 'PATCH',
          body: { enabled: !provider.enabled },
        },
      );
      setProviders(res.providers);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update provider.');
    }
  };

  const handleDefaultModelChange = async (providerId: AiProviderId, defaultModel: string) => {
    setError(null);
    try {
      const res = await apiRequest<{ providers: AiProviderInfo[] }>(
        `/api/v1/ai/providers/${providerId}`,
        {
          method: 'PATCH',
          body: { defaultModel },
        },
      );
      setProviders(res.providers);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update model.');
    }
  };

  const handleTestConnection = async (providerId: AiProviderId) => {
    setTestingId(providerId);
    setTestNotice(null);
    try {
      const res = await apiRequest<{
        result: { ok: boolean; message: string; latencyMs: number };
        providers: AiProviderInfo[];
      }>(`/api/v1/ai/providers/${providerId}/test`, { method: 'POST' });
      setProviders(res.providers);
      setTestNotice({
        ok: res.result.ok,
        text: `${res.result.message}${res.result.latencyMs ? ` (${res.result.latencyMs} ms)` : ''}`,
      });
      await loadData();
    } catch (err) {
      setTestNotice({
        ok: false,
        text: err instanceof ApiError ? err.message : 'Connection test failed.',
      });
    } finally {
      setTestingId(null);
    }
  };

  const handleRouteUpdate = async (taskType: AiTaskType, providerId: AiProviderId, model?: string) => {
    setError(null);
    try {
      const res = await apiRequest<{ routes: AiTaskRoute[] }>(`/api/v1/ai/routes/${taskType}`, {
        method: 'PATCH',
        body: { providerId, model },
      });
      setRoutes(res.routes);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update task route.');
    }
  };

  const handleVerifyGateway = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyPrompt.trim()) return;
    setVerifying(true);
    setVerifyError(null);
    setVerifyOutput(null);
    try {
      const res = await apiRequest<VerifyResponsePayload>('/api/v1/ai/verify-prompt', {
        method: 'POST',
        body: { taskType: verifyTask, prompt: verifyPrompt.trim(), locale },
      });
      setVerifyOutput(res.response);
      await loadData();
    } catch (err) {
      setVerifyError(err instanceof ApiError ? err.message : 'AI Gateway verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  const activeImplementedProviders = providers.filter((p) => p.implementationStatus === 'implemented');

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
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {t.aiSettings.heading}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.aiSettings.subheading}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{t.common.refresh}</span>
        </button>
      </div>

      {/* Security Boundary Callout */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex items-start gap-3">
        <Shield className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0 mt-0.5" />
        <div className="text-xs leading-relaxed">
          <div className="font-semibold text-slate-900 dark:text-slate-100">
            {t.aiSettings.envNoticeTitle}
          </div>
          <p className="mt-0.5 text-slate-600 dark:text-slate-400">{t.aiSettings.envNoticeBody}</p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="px-4 py-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {testNotice && (
        <div
          role="status"
          className={`px-4 py-3 rounded-lg border text-sm flex items-start gap-2.5 ${
            testNotice.ok
              ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
              : 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300'
          }`}
        >
          {testNotice.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{testNotice.text}</span>
        </div>
      )}

      {/* Provider Adapters Grid */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          {t.aiSettings.providersTitle}
        </h2>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {providers.map((provider) => {
            const isImplemented = provider.implementationStatus === 'implemented';
            const isTesting = testingId === provider.providerId;
            return (
              <div
                key={provider.providerId}
                className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {provider.displayName}
                      </h3>
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                        <span>{isImplemented ? t.common.implemented : t.common.planned}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            provider.configuredInEnv
                              ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                              : 'text-amber-600 dark:text-amber-400 font-medium'
                          }
                        >
                          {provider.configuredInEnv ? t.common.configured : t.common.notConfigured}
                        </span>
                        {provider.lastHealthLatencyMs !== null && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {provider.lastHealthLatencyMs} ms
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {isImplemented && (
                      <button
                        type="button"
                        onClick={() => void handleToggleProvider(provider)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          provider.enabled
                            ? 'border-[#2563EB] bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]'
                            : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {provider.enabled ? t.common.active : t.common.disabled}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
                    <div>
                      <div className="text-slate-500 dark:text-slate-400 mb-1">
                        {t.aiSettings.envVariable}
                      </div>
                      <code dir="ltr" className="font-mono text-slate-800 dark:text-slate-200">
                        {provider.envVarName}
                      </code>
                    </div>

                    <div>
                      <label className="block text-slate-500 dark:text-slate-400 mb-1">
                        {t.aiSettings.defaultModel}
                      </label>
                      <select
                        disabled={!isImplemented}
                        value={provider.defaultModel}
                        onChange={(e) => void handleDefaultModelChange(provider.providerId, e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 disabled:opacity-50"
                      >
                        {provider.supportedModels.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {t.aiSettings.capabilities}:
                    </span>
                    {provider.capabilities.streaming && <span>{t.aiSettings.capStreaming}</span>}
                    {provider.capabilities.structuredJson && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{t.aiSettings.capJson}</span>
                      </>
                    )}
                    {provider.capabilities.visionMultimodal && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{t.aiSettings.capVision}</span>
                      </>
                    )}
                    {provider.capabilities.audioInput && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{t.aiSettings.capAudio}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {provider.lastHealthMessage ||
                      (provider.lastHealthStatus === 'untested' ? t.common.untested : '')}
                  </span>
                  {isImplemented && (
                    <button
                      type="button"
                      disabled={isTesting}
                      onClick={() => void handleTestConnection(provider.providerId)}
                      className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] dark:hover:bg-[#3B82F6] text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isTesting ? t.aiSettings.testing : t.aiSettings.testConnection}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Task-to-Model Routing Matrix */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.aiSettings.routingTitle}
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t.aiSettings.routingDesc}
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-start text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-3 px-6 font-medium text-start">{t.aiSettings.taskColumn}</th>
                <th className="py-3 px-4 font-medium text-start">{t.aiSettings.providerColumn}</th>
                <th className="py-3 px-6 font-medium text-start">{t.aiSettings.modelColumn}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {routes.map((route) => {
                const selectedProvider = activeImplementedProviders.find(
                  (p) => p.providerId === route.providerId,
                );
                return (
                  <tr key={route.taskType} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="py-3 px-6 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {t.tasks[route.taskType]}
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={route.providerId}
                        onChange={(e) =>
                          void handleRouteUpdate(route.taskType, e.target.value as AiProviderId)
                        }
                        className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
                      >
                        {activeImplementedProviders.map((p) => (
                          <option key={p.providerId} value={p.providerId}>
                            {p.displayName}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-6">
                      <select
                        value={route.model}
                        onChange={(e) =>
                          void handleRouteUpdate(route.taskType, route.providerId, e.target.value)
                        }
                        className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
                      >
                        {(selectedProvider?.supportedModels ?? []).map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Live AI Gateway Verifier */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.aiSettings.verifierTitle}
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t.aiSettings.verifierDesc}
          </p>
        </div>

        <form onSubmit={handleVerifyGateway} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {t.aiSettings.taskColumn}
              </label>
              <select
                value={verifyTask}
                onChange={(e) => setVerifyTask(e.target.value as AiTaskType)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
              >
                {routes.map((r) => (
                  <option key={r.taskType} value={r.taskType}>
                    {t.tasks[r.taskType]} ({r.providerId} / {r.model})
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {t.aiSettings.verifierPromptLabel}
              </label>
              <textarea
                rows={2}
                required
                minLength={4}
                maxLength={2000}
                value={verifyPrompt}
                onChange={(e) => setVerifyPrompt(e.target.value)}
                placeholder={t.aiSettings.verifierPromptPlaceholder}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end">
            <button
              type="submit"
              disabled={verifying || verifyPrompt.trim().length < 4}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] dark:hover:bg-[#3B82F6] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{verifying ? t.aiSettings.verifierRunning : t.aiSettings.verifierRunBtn}</span>
            </button>
          </div>
        </form>

        {verifyError && (
          <div
            role="alert"
            className="px-4 py-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300"
          >
            {verifyError}
          </div>
        )}

        {verifyOutput && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {t.aiSettings.verifierResultLabel}
              </span>
              <span className="font-mono tabular-nums">
                {verifyOutput.providerId} / {verifyOutput.model} · {verifyOutput.latencyMs} ms ·{' '}
                {verifyOutput.usage.totalTokens} tokens
              </span>
            </div>
            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
              {verifyOutput.text}
            </div>
          </div>
        )}
      </section>

      {/* Verified AI Usage Telemetry */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.aiSettings.usageTitle}
          </h2>
        </div>

        {usage.length === 0 ? (
          <div className="p-6 text-sm text-slate-500 dark:text-slate-400">
            {t.aiSettings.usageEmpty}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 px-6 font-medium text-start">{t.aiSettings.colTime}</th>
                  <th className="py-2.5 px-4 font-medium text-start">{t.aiSettings.colTask}</th>
                  <th className="py-2.5 px-4 font-medium text-start">{t.aiSettings.colProviderModel}</th>
                  <th className="py-2.5 px-4 font-medium text-end">{t.aiSettings.colTokens}</th>
                  <th className="py-2.5 px-4 font-medium text-end">{t.aiSettings.colLatency}</th>
                  <th className="py-2.5 px-6 font-medium text-end">{t.aiSettings.colStatus}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {usage.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="py-2.5 px-6 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatTime(row.createdAt)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {row.taskType}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {row.providerId} / {row.model}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-end text-slate-700 dark:text-slate-300">
                      {row.totalTokens}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-end text-slate-700 dark:text-slate-300">
                      {row.latencyMs} ms
                    </td>
                    <td
                      className={`py-2.5 px-6 text-end font-medium whitespace-nowrap ${
                        row.status === 'success'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {row.status === 'success' ? t.common.success : t.common.error}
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
