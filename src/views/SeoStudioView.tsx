import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, Save, Search, Sparkles, Wand2 } from 'lucide-react';
import {
  ChannelContextSelect,
  ProviderErrorBanner,
  copyToClipboard,
  downloadTextFile,
} from '../components/AiProviderBanner';
import { BidiCounter } from '../components/BidiCounter';
import type { TranslationDictionary } from '../i18n/translations';
import { ApiError, apiRequest } from '../lib/api';
import type {
  AiExecutionEnvelope,
  Locale,
  ModuleId,
  SeoPackage,
  YouTubeChannelItem,
} from '../types/studio';

interface SeoStudioViewProps {
  t: TranslationDictionary;
  locale: Locale;
  onNavigate: (moduleId: ModuleId, options?: { draftId?: string }) => void;
}

function formatSeoExport(pkg: SeoPackage): string {
  return [
    `# ${pkg.recommendedTitle}`,
    '',
    '## Alternative Titles',
    ...pkg.alternativeTitles.map((t) => `- ${t}`),
    '',
    '## YouTube Description',
    pkg.description,
    '',
    `## Primary Keywords`,
    pkg.primaryKeywords.join(', '),
    '',
    `## Secondary Keywords`,
    pkg.secondaryKeywords.join(', '),
    '',
    `## Tags (${pkg.suggestedTags.join(',').length}/500 chars)`,
    pkg.suggestedTags.join(', '),
    '',
    '## Hashtags',
    pkg.hashtags.join(' '),
    '',
    '## Search Intents',
    ...pkg.audienceSearchIntents.map((i) => `- ${i}`),
  ].join('\n');
}

export const SeoStudioView: React.FC<SeoStudioViewProps> = ({ t, locale, onNavigate }) => {
  const seo = t.aiContent.seoStudio;
  const [channels, setChannels] = useState<YouTubeChannelItem[]>([]);
  const [channelId, setChannelId] = useState('');
  const [videoTopic, setVideoTopic] = useState('');
  const [workingTitle, setWorkingTitle] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [scriptSummary, setScriptSummary] = useState('');
  const [outputLanguage, setOutputLanguage] = useState<Locale>(locale);

  const [pkg, setPkg] = useState<SeoPackage | null>(null);
  const [tagsInput, setTagsInput] = useState('');
  const [lastRunId, setLastRunId] = useState<string | null>(null);

  const [busy, setBusy] = useState<'full' | 'desc' | 'titles' | 'save' | null>(null);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    apiRequest<{ channels: YouTubeChannelItem[] }>('/api/v1/youtube/channels')
      .then((res) => setChannels(res.channels ?? []))
      .catch(() => {});
  }, []);

  const runGenerate = async (mode: 'full' | 'improve_description' | 'alternative_titles') => {
    setError(null);
    setNotice(null);
    setBusy(mode === 'full' ? 'full' : mode === 'improve_description' ? 'desc' : 'titles');
    try {
      const res = await apiRequest<AiExecutionEnvelope<SeoPackage>>('/api/v1/ai/seo/generate', {
        method: 'POST',
        body: {
          videoTopic,
          workingTitle: workingTitle || pkg?.recommendedTitle || undefined,
          scriptSummary: scriptSummary || undefined,
          targetAudience: targetAudience || 'YouTube viewers',
          language: outputLanguage,
          mode,
          existingDescription: mode === 'improve_description' ? pkg?.description : undefined,
          channelId: channelId || undefined,
        },
      });
      setPkg(res.result);
      setTagsInput(res.result.suggestedTags.join(', '));
      setLastRunId(res.run.id);
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'SEO generation failed.',
        code: err instanceof ApiError ? err.code : undefined,
      });
    } finally {
      setBusy(null);
    }
  };

  const parsedTags = tagsInput
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const tagCharCount = parsedTags.join(',').length;

  const saveDraft = async () => {
    if (!pkg) return;
    setError(null);
    setNotice(null);
    setBusy('save');
    try {
      await apiRequest('/api/v1/content/drafts', {
        method: 'POST',
        body: {
          type: 'SEO_PACKAGE',
          title: pkg.recommendedTitle || videoTopic || 'SEO Package',
          language: outputLanguage,
          content: {
            ...pkg,
            suggestedTags: parsedTags,
          },
          channelId: channelId || null,
          generationRunId: lastRunId,
          changeSummary: 'Saved from SEO Studio',
        },
      });
      setNotice(t.aiContent.savedDraftNotice);
    } catch (err) {
      setError({ message: err instanceof Error ? err.message : 'Failed to save SEO draft.' });
    } finally {
      setBusy(null);
    }
  };

  const handleCopy = async () => {
    if (!pkg) return;
    if (await copyToClipboard(formatSeoExport({ ...pkg, suggestedTags: parsedTags }))) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }
  };

  const outputDir = outputLanguage === 'ar' ? 'rtl' : 'ltr';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">{seo.heading}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{seo.subheading}</p>
        </div>
      </div>

      <ProviderErrorBanner error={error} t={t} onNavigate={onNavigate} />

      {notice && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-4 h-fit">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              {t.aiContent.hookLab.topicLabel} *
            </label>
            <input
              type="text"
              value={videoTopic}
              onChange={(e) => setVideoTopic(e.target.value)}
              placeholder={t.aiContent.scriptWriter.topicPlaceholder}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              {seo.workingTitleLabel}
            </label>
            <input
              type="text"
              value={workingTitle}
              onChange={(e) => setWorkingTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              {t.aiContent.hookLab.audienceLabel}
            </label>
            <input
              type="text"
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              placeholder={t.aiContent.scriptWriter.audiencePlaceholder}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              {seo.summaryLabel}
            </label>
            <textarea
              rows={4}
              value={scriptSummary}
              onChange={(e) => setScriptSummary(e.target.value)}
              placeholder={seo.summaryPlaceholder}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              {t.aiContent.outputLanguage}
            </label>
            <select
              value={outputLanguage}
              onChange={(e) => setOutputLanguage(e.target.value as Locale)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="en">{t.aiContent.englishLabel}</option>
              <option value="ar">{t.aiContent.arabicLabel}</option>
            </select>
          </div>

          <ChannelContextSelect channels={channels} value={channelId} onChange={setChannelId} t={t} />

          <button
            type="button"
            disabled={busy !== null || videoTopic.trim().length < 3}
            onClick={() => runGenerate('full')}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium"
          >
            <Sparkles className="w-4 h-4" />
            <span>{busy === 'full' ? seo.generating : seo.generateBtn}</span>
          </button>
        </div>

        <div className="xl:col-span-8">
          {!pkg ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900/40 p-10 text-center">
              <Search className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                {seo.emptyState}
              </p>
            </div>
          ) : (
            <div
              dir={outputDir}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-5"
            >
              <div
                dir={locale === 'ar' ? 'rtl' : 'ltr'}
                className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={saveDraft}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{t.aiContent.saveDraft}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => runGenerate('improve_description')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>{seo.improveDescBtn}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => runGenerate('alternative_titles')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{seo.altTitlesBtn}</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? t.aiContent.copied : t.aiContent.copy}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        `seo-package.md`,
                        formatSeoExport({ ...pkg, suggestedTags: parsedTags }),
                        'text/markdown;charset=utf-8',
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>MD</span>
                  </button>
                </div>
              </div>

              <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-700 dark:text-amber-300">
                {pkg.disclaimer || t.aiContent.aiRecommendationBadge}
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-500 mb-1.5">
                  {seo.recommendedTitle}
                </label>
                <input
                  type="text"
                  value={pkg.recommendedTitle}
                  onChange={(e) => setPkg({ ...pkg, recommendedTitle: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-base font-semibold text-slate-900 dark:text-slate-100"
                />
              </div>

              {pkg.alternativeTitles.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold uppercase text-slate-500 mb-1.5">
                    {seo.altTitles}
                  </h4>
                  <ul className="space-y-1.5">
                    {pkg.alternativeTitles.map((title, i) => (
                      <li
                        key={i}
                        className="flex items-center justify-between gap-2 text-sm text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-1.5"
                      >
                        <span>{title}</span>
                        <button
                          type="button"
                          onClick={() => setPkg({ ...pkg, recommendedTitle: title })}
                          className="text-xs text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                        >
                          {t.aiContent.hookLab.useHook}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-500 mb-1.5">
                  {seo.description}
                </label>
                <textarea
                  rows={7}
                  value={pkg.description}
                  onChange={(e) => setPkg({ ...pkg, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 leading-relaxed"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold uppercase text-slate-500">
                    {seo.tagsLabel}
                  </label>
                  <span
                    className={`text-xs font-mono ${
                      tagCharCount > 500
                        ? 'text-rose-500 font-semibold'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {seo.tagBudgetLabel}: <BidiCounter current={tagCharCount} total={500} />
                  </span>
                </div>
                <textarea
                  rows={2}
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                    {seo.primaryKeywords}
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {pkg.primaryKeywords.join(' · ')}
                  </p>
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mt-3 mb-1.5">
                    {seo.secondaryKeywords}
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {pkg.secondaryKeywords.join(' · ')}
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-3">
                  <div>
                    <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {seo.hashtagsLabel}
                    </h4>
                    <p className="text-xs font-mono text-blue-600 dark:text-blue-400">
                      {pkg.hashtags.join(' ')}
                    </p>
                  </div>
                  {pkg.audienceSearchIntents.length > 0 && (
                    <div>
                      <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        {seo.searchIntentsLabel}
                      </h4>
                      <ul className="list-disc list-inside text-xs text-slate-600 dark:text-slate-400 space-y-0.5">
                        {pkg.audienceSearchIntents.map((intent, idx) => (
                          <li key={idx}>{intent}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
