import React, { useState } from 'react';
import { Globe, Lock, Moon, ShieldCheck, Sun } from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { apiRequest, ApiError } from '../lib/api';
import type { AuthStatusResponse, Locale, SessionUser, ThemeMode } from '../types/studio';

interface AuthGateProps {
  authStatus: AuthStatusResponse;
  locale: Locale;
  theme: ThemeMode;
  onToggleLocale: () => void;
  onToggleTheme: () => void;
  onAuthenticated: (token: string, user: SessionUser, csrfToken?: string) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  authStatus,
  locale,
  theme,
  onToggleLocale,
  onToggleTheme,
  onAuthenticated,
}) => {
  const t = TRANSLATIONS[locale];
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState(authStatus.adminEmailHint ?? '');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isBootstrap = authStatus.bootstrapRequired;
  const isEnvPasscode = authStatus.authMode === 'env_passcode';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (isBootstrap) {
        const res = await apiRequest<{ token: string; csrfToken?: string; user: SessionUser }>(
          '/api/v1/auth/bootstrap',
          {
            method: 'POST',
            body: { email, displayName, password },
            skipAuth: true,
          },
        );
        onAuthenticated(res.token, res.user, res.csrfToken);
      } else {
        const res = await apiRequest<{ token: string; csrfToken?: string; user: SessionUser }>(
          '/api/v1/auth/login',
          {
            method: 'POST',
            body: { email, password },
            skipAuth: true,
          },
        );
        onAuthenticated(res.token, res.user, res.csrfToken);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC]">
      <header className="w-full border-b border-slate-200 dark:border-slate-800 px-6 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#2563EB] flex items-center justify-center text-white font-bold text-sm shrink-0">
            N
          </div>
          <span className="font-semibold text-base tracking-tight whitespace-nowrap">
            {t.brand.name}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleLocale}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <span>{t.common.language}</span>
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-slate-600" />
            )}
            <span>{theme === 'dark' ? t.common.lightMode : t.common.darkMode}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-8">
          <div className="mb-6">
            <div className="w-10 h-10 rounded-lg bg-[#2563EB]/10 text-[#2563EB] dark:text-[#3B82F6] flex items-center justify-center mb-4">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-semibold tracking-tight mb-2">
              {isBootstrap ? t.auth.bootstrapTitle : t.auth.loginTitle}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {isBootstrap
                ? t.auth.bootstrapDesc
                : isEnvPasscode
                  ? t.auth.passcodeDesc
                  : t.auth.loginDesc}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 px-4 py-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {isBootstrap && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {t.auth.displayName}
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={locale === 'ar' ? 'مدير الاستوديو' : 'Studio Administrator'}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                />
              </div>
            )}

            {!isEnvPasscode && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {t.auth.email}
                </label>
                <input
                  type="email"
                  required
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@studio.local"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB] text-start"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {isEnvPasscode ? t.auth.passcode : t.auth.password}
              </label>
              <input
                type="password"
                required
                minLength={isBootstrap ? 8 : 1}
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB] text-start"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] dark:hover:bg-[#3B82F6] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {submitting
                ? t.common.loading
                : isBootstrap
                  ? t.auth.createAdminBtn
                  : t.auth.signInBtn}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 flex items-start gap-2.5 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-[#2563EB] dark:text-[#3B82F6] shrink-0 mt-0.5" />
            <p className="leading-relaxed">{t.auth.securityNote}</p>
          </div>
        </div>
      </main>
    </div>
  );
};
