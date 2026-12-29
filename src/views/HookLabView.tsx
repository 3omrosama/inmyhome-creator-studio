import React, { useEffect, useState } from 'react';
import { Bot, Check, Copy, Save, Sparkles, Wand2 } from 'lucide-react';
import {
  ChannelContextSelect,
  ProviderErrorBanner,
  copyToClipboard,
} from '../components/AiProviderBanner';
import type { TranslationDictionary } from '../i18n/translations';
import { ApiError, apiRequest } from '../lib/api';
import type {
  AiExecutionEnvelope,
  HookEvaluation,
  HookImprovement,
  HookToolkitScore,
  HookToolkitScoring,
  Locale,
  ModuleId,
  YouTubeChannelItem,
} from '../types/studio';

interface HookLabViewProps {
  t: TranslationDictionary;
  locale: Locale;
  onNavigate: (moduleId: ModuleId, options?: { draftId?: string }) => void;
}

const HOOK_STYLES = [
  { id: 'curiosity_gap', en: 'Curiosity Gap', ar: 'فجوة الفضول' },
  { id: 'bold_claim', en: 'Bold Claim / Result', ar: 'نتيجة جريئة ومباشرة' },
  { id: 'story_open', en: 'Story Open', ar: 'بداية قصصية' },
  { id: 'contrarian', en: 'Contrarian Take', ar: 'زاوية مخالفة للمألوف' },
  { id: 'direct_value', en: 'Direct Value Promise', ar: 'وعد قيمة مباشر' },
  { id: 'question_led', en: 'Question-Led', ar: 'سؤال افتتاحي' },
];

const CRITERION_LABELS: Record<string, { en: string; ar: string }> = {
  clarity: { en: 'Clarity', ar: 'الوضوح' },
  curiosity: { en: 'Curiosity', ar: 'الفضول والتشويق' },
  relevance: { en: 'Topic Relevance', ar: 'الصلة بالموضوع' },
  specificity: { en: 'Specificity', ar: 'الدقة والتحديد' },
  emotional_engagement: { en: 'Emotional Engagement', ar: 'التفاعل العاطفي' },
  audience_alignment: { en: 'Audience Alignment', ar: 'ملاءمة الجمهور' },
  opening_strength: { en: 'Opening Strength', ar: 'قوة الافتتاحية' },
  promise_alignment: { en: 'Promise Alignment', ar: 'صدق الوعد' },
};

export const HookLabView: React.FC<HookLabViewProps> = ({ t, locale, onNavigate }) => {
  const hl = t.aiContent.hookLab;
  const [channels, setChannels] = useState<YouTubeChannelItem[]>([]);
  const [channelId, setChannelId] = useState('');
  const [hookText, setHookText] = useState('');
  const [videoTopic, setVideoTopic] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [outputLanguage, setOutputLanguage] = useState<Locale>(locale);
  const [style, setStyle] = useState('curiosity_gap');

  const [evaluation, setEvaluation] = useState<HookEvaluation | null>(null);
  const [improvement, setImprovement] = useState<HookImprovement | null>(null);
  const [lastRunId, setLastRunId] = useState<string | null>(null);

  const [busy, setBusy] = useState<'eval' | 'improve' | 'save' | null>(null);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ channels: YouTubeChannelItem[] }>('/api/v1/youtube/channels')
      .then((res) => setChannels(res.channels ?? []))
      .catch(() => {});
  }, []);

  const runEvaluate = async () => {
    setError(null);
    setNotice(null);
    setBusy('eval');
    try {
      const res = await apiRequest<AiExecutionEnvelope<HookEvaluation>>('/api/v1/ai/hooks/evaluate', {
        method: 'POST',
        body: {
          hookText,
          videoTopic,
          targetAudience: targetAudience || (outputLanguage === 'ar' ? 'مشاهدو يوتيوب' : 'YouTube viewers'),
          language: outputLanguage,
          videoStyle: style,
          channelId: channelId || undefined,
        },
      });
      setEvaluation(res.result);
      setLastRunId(res.run.id);
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Hook evaluation failed.',
        code: err instanceof ApiError ? err.code : undefined,
      });
    } finally {
      setBusy(null);
    }
  };

  const runImprove = async () => {
    setError(null);
    setNotice(null);
    setBusy('improve');
    try {
      const res = await apiRequest<AiExecutionEnvelope<HookImprovement>>('/api/v1/ai/hooks/improve', {
        method: 'POST',
        body: {
          hookText,
          videoTopic,
          targetAudience: targetAudience || (outputLanguage === 'ar' ? 'مشاهدو يوتيوب' : 'YouTube viewers'),
          language: outputLanguage,
          style,
          channelId: channelId || undefined,
        },
      });
      setImprovement(res.result);
      setLastRunId(res.run.id);
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Hook improvement failed.',
        code: err instanceof ApiError ? err.code : undefined,
      });
    } finally {
      setBusy(null);
    }
  };

  const saveDraft = async () => {
    if (!evaluation && !improvement) return;
    setError(null);
    setNotice(null);
    setBusy('save');
    try {
      await apiRequest('/api/v1/content/drafts', {
        method: 'POST',
        body: {
          type: 'HOOK',
          title: `${videoTopic.slice(0, 80) || 'Hook Lab Draft'}`,
          language: outputLanguage,
          content: {
            hookText,
            videoTopic,
            targetAudience,
            evaluation,
            improvement,
          },
          channelId: channelId || null,
          generationRunId: lastRunId,
          changeSummary: 'Saved from Hook Lab',
        },
      });
      setNotice(t.aiContent.savedDraftNotice);
    } catch (err) {
      setError({ message: err instanceof Error ? err.message : 'Failed to save hook draft.' });
    } finally {
      setBusy(null);
    }
  };

  const copyText = async (key: string, text: string) => {
    if (await copyToClipboard(text)) {
      setCopiedIdx(key);
      setTimeout(() => setCopiedIdx(null), 1500);
    }
  };

  const scoreTone = (score: number) => {
    if (score >= 75) return 'text-emerald-600 dark:text-emerald-400';
    if (score >= 55) return 'text-amber-600 dark:text-amber-400';
    return 'text-rose-600 dark:text-rose-400';
  };

  const findToolkitScore = (
    scoring: HookToolkitScoring | undefined,
    hookLine: string,
  ): HookToolkitScore | null => {
    if (!scoring?.scored || scoring.scores.length === 0) return null;
    const norm = hookLine.replace(/\s+/g, ' ').trim().toLowerCase();
    return (
      scoring.scores.find((s) => s.hook.replace(/\s+/g, ' ').trim().toLowerCase() === norm) ?? null
    );
  };

  const renderToolkitScoreBadge = (entry: HookToolkitScore | null) => {
    if (!entry) return null;
    return (
      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
        <span
          className={`text-[11px] font-semibold tabular-nums ${scoreTone(entry.score)}`}
          title={hl.toolkitScoreLabel}
        >
          <bdi dir="ltr">{entry.score} / 100</bdi>
        </span>
        {entry.isTopPick && (
          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
            {hl.toolkitTopPick}
          </span>
        )}
        {entry.formula && (
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {entry.formula}
          </span>
        )}
      </div>
    );
  };

  const outputDir = outputLanguage === 'ar' ? 'rtl' : 'ltr';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">{hl.heading}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{hl.subheading}</p>
        </div>
        {(evaluation || improvement) && (
          <button
            type="button"
            disabled={busy !== null}
            onClick={saveDraft}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium self-start"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{t.aiContent.saveDraft}</span>
          </button>
        )}
      </div>

      <ProviderErrorBanner error={error} t={t} onNavigate={onNavigate} />

      {notice && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left Input Card */}
        <div className="xl:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-4 h-fit">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              {hl.hookInputLabel} *
            </label>
            <textarea
              rows={4}
              value={hookText}
              onChange={(e) => setHookText(e.target.value)}
              placeholder={hl.hookInputPlaceholder}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              {hl.topicLabel} *
            </label>
            <input
              type="text"
              value={videoTopic}
              onChange={(e) => setVideoTopic(e.target.value)}
              placeholder={hl.topicPlaceholder}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              {hl.audienceLabel}
            </label>
            <input
              type="text"
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              placeholder={t.aiContent.scriptWriter.audiencePlaceholder}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                {hl.styleLabel}
              </label>
              <select
                value={style}
                onChange={(e) => setStyle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
              >
                {HOOK_STYLES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {locale === 'ar' ? s.ar : s.en}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <ChannelContextSelect channels={channels} value={channelId} onChange={setChannelId} t={t} />

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              disabled={busy !== null || hookText.trim().length < 5 || videoTopic.trim().length < 3}
              onClick={runEvaluate}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium"
            >
              <Sparkles className="w-4 h-4" />
              <span>{busy === 'eval' ? hl.evaluating : hl.evaluateBtn}</span>
            </button>
            <button
              type="button"
              disabled={busy !== null || hookText.trim().length < 5 || videoTopic.trim().length < 3}
              onClick={runImprove}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 text-slate-800 dark:text-slate-100 text-sm font-medium"
            >
              <Wand2 className="w-4 h-4" />
              <span>{busy === 'improve' ? hl.improving : hl.improveBtn}</span>
            </button>
          </div>
        </div>

        {/* Right Scorecard & Comparison */}
        <div className="xl:col-span-8 space-y-5">
          {!evaluation && !improvement ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900/40 p-10 text-center">
              <Bot className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                {hl.emptyState}
              </p>
            </div>
          ) : (
            <>
              {evaluation && (
                <div
                  dir={outputDir}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                    <div>
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {hl.overallScore}
                      </p>
                      <div className="flex items-baseline gap-2 mt-1">
                        <span className={`text-3xl font-bold tabular-nums ${scoreTone(evaluation.overallScore)}`}>
                          {evaluation.overallScore}
                        </span>
                        <bdi dir="ltr" className="text-sm text-slate-400 tabular-nums">
                          / 100
                        </bdi>
                      </div>
                    </div>
                    <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-1.5 max-w-sm">
                      {evaluation.disclaimer || t.aiContent.aiEstimateBadge}
                    </p>
                  </div>

                  {/* 8 Criteria Grid */}
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-3">
                      {hl.criteriaTitle}
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {evaluation.criteria.map((c) => {
                        const label = CRITERION_LABELS[c.criterion]
                          ? locale === 'ar'
                            ? CRITERION_LABELS[c.criterion].ar
                            : CRITERION_LABELS[c.criterion].en
                          : c.criterion;
                        return (
                          <div
                            key={c.criterion}
                            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3"
                          >
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                {label}
                              </span>
                              <span className={`text-xs font-bold tabular-nums ${scoreTone(c.score)}`}>
                                {c.score}
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden mb-1.5">
                              <div
                                className="h-full bg-blue-600 dark:bg-blue-500 rounded-full"
                                style={{ width: `${c.score}%` }}
                              />
                            </div>
                            {c.note && (
                              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                                {c.note}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {evaluation.explanation && (
                    <div className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {hl.explanation}:{' '}
                      </span>
                      {evaluation.explanation}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3.5">
                      <h4 className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-2">
                        {hl.strengths}
                      </h4>
                      <ul className="list-disc list-inside text-xs text-slate-700 dark:text-slate-300 space-y-1">
                        {evaluation.strengths.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-lg border border-rose-500/20 bg-rose-500/5 p-3.5">
                      <h4 className="text-xs font-semibold text-rose-700 dark:text-rose-400 mb-2">
                        {hl.weaknesses}
                      </h4>
                      <ul className="list-disc list-inside text-xs text-slate-700 dark:text-slate-300 space-y-1">
                        {evaluation.weaknesses.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {evaluation.improvementSuggestions.length > 0 && (
                    <div>
                      <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                        {hl.suggestions}
                      </h4>
                      <ul className="list-disc list-inside text-xs text-slate-600 dark:text-slate-400 space-y-1">
                        {evaluation.improvementSuggestions.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {evaluation.alternativeHooks.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {hl.alternatives}
                      </h4>
                      {evaluation.alternativeHooks.map((alt, i) => {
                        const toolkitScore = findToolkitScore(evaluation.toolkitScoring, alt);
                        return (
                        <div
                          key={i}
                          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                              {alt}
                            </p>
                            {renderToolkitScoreBadge(toolkitScore)}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setHookText(alt)}
                              className="px-2 py-1 rounded text-[11px] font-medium bg-blue-600/10 text-blue-600 dark:text-blue-400 hover:bg-blue-600/20"
                            >
                              {hl.useHook}
                            </button>
                            <button
                              type="button"
                              onClick={() => copyText(`eval-${i}`, alt)}
                              className="p-1.5 rounded border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                              aria-label={t.aiContent.copy}
                            >
                              {copiedIdx === `eval-${i}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {improvement && (
                <div
                  dir={outputDir}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {hl.compareTitle}
                    </h3>
                    <span className="text-[11px] text-amber-700 dark:text-amber-300">
                      {improvement.disclaimer}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5">
                      <p className="text-[11px] font-semibold uppercase text-slate-500 mb-1.5">
                        {hl.originalLabel}
                      </p>
                      <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        {improvement.originalHook}
                      </p>
                    </div>
                    <div className="rounded-lg border border-blue-500/30 bg-blue-500/5 p-3.5">
                      <div className="flex items-center justify-between mb-1.5">
                        <p className="text-[11px] font-semibold uppercase text-blue-600 dark:text-blue-400">
                          {hl.improvedLabel}
                        </p>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setHookText(improvement.improvedHook)}
                            className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            {hl.useHook}
                          </button>
                          <button
                            type="button"
                            onClick={() => copyText('improved', improvement.improvedHook)}
                            className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                          >
                            {copiedIdx === 'improved' ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                        {improvement.improvedHook}
                      </p>
                      {renderToolkitScoreBadge(
                        findToolkitScore(improvement.toolkitScoring, improvement.improvedHook),
                      )}
                    </div>
                  </div>

                  {improvement.rationale && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {improvement.rationale}
                    </p>
                  )}

                  {improvement.alternativeHooks.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {hl.alternatives}
                      </h4>
                      {improvement.alternativeHooks.map((alt, i) => {
                        const toolkitScore = findToolkitScore(improvement.toolkitScoring, alt);
                        return (
                        <div
                          key={i}
                          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm text-slate-800 dark:text-slate-200">{alt}</p>
                            {renderToolkitScoreBadge(toolkitScore)}
                          </div>
                          <button
                            type="button"
                            onClick={() => copyText(`imp-${i}`, alt)}
                            className="p-1.5 rounded border border-slate-200 dark:border-slate-800 text-slate-500 shrink-0"
                          >
                            {copiedIdx === `imp-${i}` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
