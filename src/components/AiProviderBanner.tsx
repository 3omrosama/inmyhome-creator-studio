import React from 'react';
import { AlertTriangle, Settings2 } from 'lucide-react';
import type { TranslationDictionary } from '../i18n/translations';
import type { ModuleId, YouTubeChannelItem } from '../types/studio';

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

interface ProviderErrorBannerProps {
  error: { message: string; code?: string } | null;
  t: TranslationDictionary;
  onNavigate: (moduleId: ModuleId) => void;
}

export const ProviderErrorBanner: React.FC<ProviderErrorBannerProps> = ({
  error,
  t,
  onNavigate,
}) => {
  if (!error) return null;
  const isConfigIssue =
    error.code === 'AI_PROVIDER_NOT_CONFIGURED' ||
    error.code === 'AI_CAPABILITY_UNSUPPORTED';

  return (
    <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-amber-700 dark:text-amber-300">
            {isConfigIssue
              ? error.code === 'AI_CAPABILITY_UNSUPPORTED'
                ? t.aiContent.titleThumbLab.visionUnsupportedTitle
                : t.aiContent.providerNotConfiguredTitle
              : t.common.error}
          </p>
          <p className="text-xs text-amber-800 dark:text-amber-200/90 mt-1 leading-relaxed">
            {error.message}
          </p>
        </div>
      </div>
      {isConfigIssue && (
        <button
          type="button"
          onClick={() => onNavigate('ai-provider-settings')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium shrink-0 transition-colors"
        >
          <Settings2 className="w-3.5 h-3.5" />
          <span>{t.aiContent.openAiSettings}</span>
        </button>
      )}
    </div>
  );
};

interface ChannelContextSelectProps {
  channels: YouTubeChannelItem[];
  value: string;
  onChange: (channelId: string) => void;
  t: TranslationDictionary;
}

export const ChannelContextSelect: React.FC<ChannelContextSelectProps> = ({
  channels,
  value,
  onChange,
  t,
}) => {
  return (
    <div>
      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
        {t.aiContent.optionalContextLabel}
      </label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
      >
        <option value="">{t.aiContent.noChannelContext}</option>
        {channels.map((ch) => (
          <option key={ch.id} value={ch.id}>
            {ch.title} {ch.handle ? `(${ch.handle})` : ''}
          </option>
        ))}
      </select>
    </div>
  );
};
