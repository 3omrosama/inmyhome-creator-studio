import React from 'react';
import { AlertTriangle, CheckCircle2, KeyRound, Layers, ShieldAlert } from 'lucide-react';
import { getModuleById } from '../config/modules';
import { TRANSLATIONS } from '../i18n/translations';
import type { Locale, ModuleId } from '../types/studio';

interface PlannedModuleViewProps {
  moduleId: ModuleId;
  locale: Locale;
  onNavigate: (moduleId: ModuleId) => void;
}

export const PlannedModuleView: React.FC<PlannedModuleViewProps> = ({
  moduleId,
  locale,
  onNavigate,
}) => {
  const t = TRANSLATIONS[locale];
  const blueprint = getModuleById(moduleId);
  const meta = t.modules[moduleId];
  const Icon = blueprint.icon;

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-3">
          <span className="font-mono tabular-nums">
            {t.common.moduleNumber} {blueprint.number}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-[#2563EB] dark:text-[#60A5FA] font-medium">
            {t.common.phaseLabel} {blueprint.phase}
          </span>
          <span aria-hidden="true">·</span>
          <span>{t.plannedView.statusBanner}</span>
        </div>

        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-xl bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
            <Icon className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {meta.title}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {meta.shortDesc}
            </p>
          </div>
        </div>

        <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 flex items-start gap-3 text-xs text-slate-600 dark:text-slate-400">
          <ShieldAlert className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0 mt-0.5" />
          <p className="leading-relaxed">{t.plannedView.noMockGuarantee}</p>
        </div>
      </div>

      {/* Planned Scope & Dependencies */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.plannedView.capabilitiesTitle}
            </h2>
          </div>
          <ul className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
            {blueprint.capabilities[locale].map((item, idx) => (
              <li key={idx} className="leading-relaxed">
                • {item}
              </li>
            ))}
          </ul>
        </section>

        <div className="space-y-6">
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.plannedView.dependenciesTitle}
              </h2>
            </div>
            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
              {blueprint.dependencies[locale].map((dep, idx) => (
                <li key={idx} className="leading-relaxed">
                  • {dep}
                </li>
              ))}
            </ul>
          </section>

          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.plannedView.credentialsTitle}
              </h2>
            </div>
            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
              {blueprint.externalCredentials[locale].map((cred, idx) => (
                <li key={idx} className="leading-relaxed">
                  • {cred}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      {/* Optional YouTube Compliance Callout */}
      {blueprint.youtubeComplianceNote && (
        <div className="p-5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs leading-relaxed text-amber-900 dark:text-amber-200">
            <div className="font-semibold mb-1">{t.plannedView.complianceTitle}</div>
            <p>{blueprint.youtubeComplianceNote[locale]}</p>
          </div>
        </div>
      )}

      {/* Honest Working Navigation Actions */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] dark:hover:bg-[#3B82F6] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {t.plannedView.goToDashboard}
        </button>
        <button
          type="button"
          onClick={() => onNavigate('ai-provider-settings')}
          className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {t.plannedView.goToAiSettings}
        </button>
      </div>
    </div>
  );
};
