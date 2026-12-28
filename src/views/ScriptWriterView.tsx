import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  Languages,
  RefreshCw,
  Save,
  Sparkles,
  Wand2,
} from 'lucide-react';
import {
  ChannelContextSelect,
  ProviderErrorBanner,
  copyToClipboard,
  downloadTextFile,
} from '../components/AiProviderBanner';
import type { TranslationDictionary } from '../i18n/translations';
import { ApiError, apiRequest } from '../lib/api';
import type {
  AiExecutionEnvelope,
  ContentDraftItem,
  GeneratedScript,
  Locale,
  ModuleId,
  YouTubeChannelItem,
} from '../types/studio';

interface ScriptWriterViewProps {
  t: TranslationDictionary;
  locale: Locale;
  initialDraftId?: string | null;
  onNavigate: (moduleId: ModuleId, options?: { draftId?: string }) => void;
}

const FORMAT_OPTIONS = [
  { id: 'educational', en: 'Educational / Explainer', ar: 'تعليمي / شرح' },
  { id: 'storytelling', en: 'Storytelling / Narrative', ar: 'قصصي / سردي' },
  { id: 'documentary', en: 'Documentary / Deep Dive', ar: 'وثائقي / استقصائي' },
  { id: 'tutorial', en: 'Step-by-Step Tutorial', ar: 'درس عملي خطوة بخطوة' },
  { id: 'listicle', en: 'Listicle / Top Breakdown', ar: 'قائمة / نقاط مرتبة' },
  { id: 'review', en: 'Product / Tech Review', ar: 'مراجعة تقنية / منتج' },
  { id: 'commentary', en: 'Commentary / Analysis', ar: 'تحليل وتعليق' },
  { id: 'case_study', en: 'Case Study', ar: 'دراسة حالة' },
];

const TONE_OPTIONS = [
  { id: 'conversational', en: 'Conversational', ar: 'حواري قريب من المشاهد' },
  { id: 'authoritative', en: 'Authoritative / Expert', ar: 'احترافي موثوق' },
  { id: 'analytical', en: 'Analytical / Structured', ar: 'تحليلي منهجي' },
  { id: 'inspiring', en: 'Inspiring / Energetic', ar: 'ملهم وحيوي' },
  { id: 'dramatic', en: 'Dramatic / Cinematic', ar: 'درامي سينمائي' },
  { id: 'humorous', en: 'Light & Humorous', ar: 'خفيف ومرح' },
];

const DURATION_OPTIONS = [
  { id: 'short_3_5m', en: '3–5 min (Tight)', ar: '3–5 دقائق (مكثّف)' },
  { id: 'medium_8_12m', en: '8–12 min (Standard)', ar: '8–12 دقيقة (قياسي)' },
  { id: 'long_15_25m', en: '15–25 min (Deep Dive)', ar: '15–25 دقيقة (متعمق)' },
  { id: 'deep_30m_plus', en: '30+ min (Documentary)', ar: '30+ دقيقة (وثائقي)' },
];

function formatScriptAsMarkdown(script: GeneratedScript): string {
  const lines: string[] = [
    `# ${script.suggestedTitle}`,
    '',
    `> Format: ${script.format} | Tone: ${script.tone} | Duration: ${script.expectedDuration} | Language: ${script.language}`,
    '',
    '## Opening Hook',
    script.mainHook,
    '',
    '## Introduction',
    script.introduction,
    '',
  ];

  script.mainSections.forEach((sec, idx) => {
    lines.push(`## ${idx + 1}. ${sec.heading}`);
    lines.push(sec.body);
    if (sec.talkingPoints.length > 0) {
      lines.push('');
      lines.push('### Talking Points');
      sec.talkingPoints.forEach((p) => lines.push(`- ${p}`));
    }
    if (sec.transition) {
      lines.push('');
      lines.push(`*Transition:* ${sec.transition}`);
    }
    lines.push('');
  });

  if (script.callToAction) {
    lines.push('## Call to Action');
    lines.push(script.callToAction);
    lines.push('');
  }
  if (script.closing) {
    lines.push('## Closing');
    lines.push(script.closing);
  }
  return lines.join('\n');
}

function formatScriptAsPlainText(script: GeneratedScript): string {
  return formatScriptAsMarkdown(script)
    .replace(/^#+\s*/gm, '')
    .replace(/^\*Transition:\*\s*/gm, 'Transition: ');
}

export const ScriptWriterView: React.FC<ScriptWriterViewProps> = ({
  t,
  locale,
  initialDraftId,
  onNavigate,
}) => {
  const sw = t.aiContent.scriptWriter;
  const [channels, setChannels] = useState<YouTubeChannelItem[]>([]);
  const [channelId, setChannelId] = useState('');
  const [topic, setTopic] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [outputLanguage, setOutputLanguage] = useState<Locale>(locale);
  const [format, setFormat] = useState('educational');
  const [tone, setTone] = useState('conversational');
  const [expectedDuration, setExpectedDuration] = useState('medium_8_12m');
  const [keyPointsRaw, setKeyPointsRaw] = useState('');
  const [ctaGoal, setCtaGoal] = useState('');

  const [script, setScript] = useState<GeneratedScript | null>(null);
  const [activeDraft, setActiveDraft] = useState<ContentDraftItem | null>(null);
  const [lastRunId, setLastRunId] = useState<string | null>(null);
  const [lastUsageMeta, setLastUsageMeta] = useState<{
    providerId: string;
    model: string;
    totalTokens: number;
    latencyMs: number;
  } | null>(null);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    apiRequest<{ channels: YouTubeChannelItem[] }>('/api/v1/youtube/channels')
      .then((res) => setChannels(res.channels ?? []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!initialDraftId) return;
    apiRequest<{ draft: ContentDraftItem }>(`/api/v1/content/drafts/${encodeURIComponent(initialDraftId)}`)
      .then((res) => {
        if (res.draft?.type === 'SCRIPT') {
          setActiveDraft(res.draft);
          setOutputLanguage(res.draft.language);
          if (res.draft.channelId) setChannelId(res.draft.channelId);
          const content = res.draft.content as unknown as GeneratedScript;
          if (content && Array.isArray(content.mainSections)) {
            setScript(content);
            setTopic(content.suggestedTitle || res.draft.title);
            setFormat(content.format || 'educational');
            setTone(content.tone || 'conversational');
            setExpectedDuration(content.expectedDuration || 'medium_8_12m');
          }
        }
      })
      .catch(() => {});
  }, [initialDraftId]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusyAction('generate');
    try {
      const keyPoints = keyPointsRaw
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);

      const res = await apiRequest<AiExecutionEnvelope<GeneratedScript>>('/api/v1/ai/scripts/generate', {
        method: 'POST',
        body: {
          topic,
          targetAudience: targetAudience || (outputLanguage === 'ar' ? 'مشاهدو يوتيوب' : 'YouTube viewers'),
          language: outputLanguage,
          tone,
          expectedDuration,
          format,
          keyPoints,
          ctaGoal: ctaGoal || undefined,
          channelId: channelId || undefined,
        },
      });
      setScript(res.result);
      setLastRunId(res.run.id);
      setLastUsageMeta({
        providerId: res.providerId,
        model: res.model,
        totalTokens: res.usage.totalTokens,
        latencyMs: res.usage.latencyMs,
      });
      setActiveDraft(null);
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Script generation failed.',
        code: err instanceof ApiError ? err.code : undefined,
      });
    } finally {
      setBusyAction(null);
    }
  };

  const ensureDraftSaved = async (): Promise<ContentDraftItem | null> => {
    if (!script) return null;
    if (activeDraft) return activeDraft;
    const created = await apiRequest<{ draft: ContentDraftItem }>('/api/v1/content/drafts', {
      method: 'POST',
      body: {
        type: 'SCRIPT',
        title: script.suggestedTitle || topic || 'Untitled Script',
        language: script.language,
        content: script,
        channelId: channelId || null,
        generationRunId: lastRunId,
        changeSummary: 'Saved from AI Script Writer',
      },
    });
    setActiveDraft(created.draft);
    return created.draft;
  };

  const handleSaveDraft = async () => {
    if (!script) return;
    setError(null);
    setNotice(null);
    setBusyAction('save_draft');
    try {
      if (!activeDraft) {
        await ensureDraftSaved();
        setNotice(t.aiContent.savedDraftNotice);
      } else {
        const updated = await apiRequest<{ draft: ContentDraftItem }>(
          `/api/v1/content/drafts/${encodeURIComponent(activeDraft.id)}`,
          {
            method: 'PATCH',
            body: {
              title: script.suggestedTitle || activeDraft.title,
              language: script.language,
              content: script,
              channelId: channelId || null,
            },
          },
        );
        setActiveDraft(updated.draft);
        setNotice(t.common.saved);
      }
    } catch (err) {
      setError({ message: err instanceof Error ? err.message : 'Failed to save draft.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveNewVersion = async () => {
    if (!script) return;
    setError(null);
    setNotice(null);
    setBusyAction('save_version');
    try {
      const target = await ensureDraftSaved();
      if (!target) return;
      const res = await apiRequest<{ draft: ContentDraftItem }>(
        `/api/v1/content/drafts/${encodeURIComponent(target.id)}/versions`,
        {
          method: 'POST',
          body: {
            title: script.suggestedTitle || target.title,
            content: script,
            changeSummary: 'Manual edit snapshot',
            generationRunId: lastRunId,
          },
        },
      );
      setActiveDraft(res.draft);
      setNotice(`${t.aiContent.savedVersionNotice} (v${res.draft.currentVersionNumber})`);
    } catch (err) {
      setError({ message: err instanceof Error ? err.message : 'Failed to create new version.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAiRevise = async (params: {
    operation:
      | 'regenerate_full'
      | 'improve_section'
      | 'expand_section'
      | 'shorten_section'
      | 'change_tone'
      | 'change_language';
    sectionId?: string;
    targetTone?: string;
    targetLanguage?: Locale;
  }) => {
    if (!script) return;
    setError(null);
    setNotice(null);
    setBusyAction(params.sectionId ? `${params.operation}:${params.sectionId}` : params.operation);
    try {
      const draft = await ensureDraftSaved();
      if (!draft) return;

      const res = await apiRequest<AiExecutionEnvelope<GeneratedScript>>(
        `/api/v1/ai/scripts/${encodeURIComponent(draft.id)}/regenerate`,
        {
          method: 'POST',
          body: {
            operation: params.operation,
            sectionId: params.sectionId,
            targetTone: params.targetTone,
            targetLanguage: params.targetLanguage ?? script.language,
            existingScript: script,
            saveNewVersion: true,
          },
        },
      );
      setScript(res.result);
      setOutputLanguage(res.result.language);
      setLastRunId(res.run.id);
      setLastUsageMeta({
        providerId: res.providerId,
        model: res.model,
        totalTokens: res.usage.totalTokens,
        latencyMs: res.usage.latencyMs,
      });
      if (res.draft) {
        setActiveDraft(res.draft);
      }
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Script revision failed.',
        code: err instanceof ApiError ? err.code : undefined,
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopy = async () => {
    if (!script) return;
    const ok = await copyToClipboard(formatScriptAsPlainText(script));
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const scriptDir = script?.language === 'ar' ? 'rtl' : 'ltr';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">{sw.heading}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{sw.subheading}</p>
        </div>
        {activeDraft && (
          <div className="flex items-center gap-2 text-xs font-mono text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-1.5">
            <span>v{activeDraft.currentVersionNumber}</span>
            <span>·</span>
            <button
              type="button"
              onClick={() => onNavigate('draft-library', { draftId: activeDraft.id })}
              className="text-blue-600 dark:text-blue-400 hover:underline font-sans font-medium"
            >
              {t.modules['draft-library'].title}
            </button>
          </div>
        )}
      </div>

      <ProviderErrorBanner error={error} t={t} onNavigate={onNavigate} />

      {notice && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left Configuration Form */}
        <form
          onSubmit={handleGenerate}
          className="xl:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-4 h-fit"
        >
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              {sw.topicLabel} *
            </label>
            <textarea
              required
              rows={2}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={sw.topicPlaceholder}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              {sw.audienceLabel}
            </label>
            <input
              type="text"
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              placeholder={sw.audiencePlaceholder}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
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
                {sw.durationLabel}
              </label>
              <select
                value={expectedDuration}
                onChange={(e) => setExpectedDuration(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
              >
                {DURATION_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {locale === 'ar' ? opt.ar : opt.en}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                {sw.formatLabel}
              </label>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
              >
                {FORMAT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {locale === 'ar' ? opt.ar : opt.en}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                {sw.toneLabel}
              </label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
              >
                {TONE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {locale === 'ar' ? opt.ar : opt.en}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              {sw.keyPointsLabel}
            </label>
            <textarea
              rows={3}
              value={keyPointsRaw}
              onChange={(e) => setKeyPointsRaw(e.target.value)}
              placeholder={sw.keyPointsPlaceholder}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              {sw.ctaLabel}
            </label>
            <input
              type="text"
              value={ctaGoal}
              onChange={(e) => setCtaGoal(e.target.value)}
              placeholder={sw.ctaPlaceholder}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <ChannelContextSelect channels={channels} value={channelId} onChange={setChannelId} t={t} />

          <button
            type="submit"
            disabled={busyAction !== null || topic.trim().length < 3}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium transition-colors"
          >
            <Sparkles className="w-4 h-4" />
            <span>{busyAction === 'generate' ? sw.generating : sw.generateBtn}</span>
          </button>
        </form>

        {/* Right Structured Script Editor */}
        <div className="xl:col-span-8 space-y-4">
          {!script ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900/40 p-10 text-center">
              <FileText className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                {sw.emptyState}
              </p>
            </div>
          ) : (
            <div
              dir={scriptDir}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-5"
            >
              {/* Action Toolbar */}
              <div
                dir={locale === 'ar' ? 'rtl' : 'ltr'}
                className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSaveDraft}
                    disabled={busyAction !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{t.aiContent.saveDraft}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveNewVersion}
                    disabled={busyAction !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>{t.aiContent.saveNewVersion}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAiRevise({ operation: 'regenerate_full' })}
                    disabled={busyAction !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'regenerate_full' ? 'animate-spin' : ''}`} />
                    <span>{sw.regenerateBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleAiRevise({
                        operation: 'change_tone',
                        targetTone: tone,
                      })
                    }
                    disabled={busyAction !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>{sw.changeTone}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleAiRevise({
                        operation: 'change_language',
                        targetLanguage: script.language === 'ar' ? 'en' : 'ar',
                      })
                    }
                    disabled={busyAction !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    <Languages className="w-3.5 h-3.5" />
                    <span>{sw.switchLanguage}</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? t.aiContent.copied : t.aiContent.copy}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        `${(script.suggestedTitle || 'script').slice(0, 40)}.txt`,
                        formatScriptAsPlainText(script),
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>TXT</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        `${(script.suggestedTitle || 'script').slice(0, 40)}.md`,
                        formatScriptAsMarkdown(script),
                        'text/markdown;charset=utf-8',
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>MD</span>
                  </button>
                </div>
              </div>

              {lastUsageMeta && (
                <div
                  dir="ltr"
                  className="text-[11px] font-mono text-slate-500 dark:text-slate-400 flex flex-wrap gap-4"
                >
                  <span>
                    {lastUsageMeta.providerId} / {lastUsageMeta.model}
                  </span>
                  <span>{lastUsageMeta.totalTokens.toLocaleString()} tokens</span>
                  <span>{lastUsageMeta.latencyMs}ms</span>
                </div>
              )}

              {/* Working Title */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5">
                  {sw.workingTitle}
                </label>
                <input
                  type="text"
                  value={script.suggestedTitle}
                  onChange={(e) => setScript({ ...script, suggestedTitle: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-base font-semibold text-slate-900 dark:text-slate-100"
                />
              </div>

              {/* Main Hook */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400 mb-1.5">
                  {sw.hookSection}
                </label>
                <textarea
                  rows={3}
                  value={script.mainHook}
                  onChange={(e) => setScript({ ...script, mainHook: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 leading-relaxed"
                />
              </div>

              {/* Introduction */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5">
                  {sw.introSection}
                </label>
                <textarea
                  rows={3}
                  value={script.introduction}
                  onChange={(e) => setScript({ ...script, introduction: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 leading-relaxed"
                />
              </div>

              {/* Main Sections with section-level AI actions */}
              <div className="space-y-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {sw.mainSections}
                </h3>
                {script.mainSections.map((sec, idx) => (
                  <div
                    key={sec.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <input
                        type="text"
                        value={sec.heading}
                        onChange={(e) => {
                          const next = [...script.mainSections];
                          next[idx] = { ...sec, heading: e.target.value };
                          setScript({ ...script, mainSections: next });
                        }}
                        className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-slate-100"
                      />
                      <div className="flex items-center gap-1.5">
                        {(['improve_section', 'expand_section', 'shorten_section'] as const).map(
                          (op) => (
                            <button
                              key={op}
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => handleAiRevise({ operation: op, sectionId: sec.id })}
                              className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-300 disabled:opacity-50"
                            >
                              {op === 'improve_section'
                                ? sw.improveSection
                                : op === 'expand_section'
                                  ? sw.expandSection
                                  : sw.shortenSection}
                            </button>
                          ),
                        )}
                      </div>
                    </div>

                    <textarea
                      rows={4}
                      value={sec.body}
                      onChange={(e) => {
                        const next = [...script.mainSections];
                        next[idx] = { ...sec, body: e.target.value };
                        setScript({ ...script, mainSections: next });
                      }}
                      className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 leading-relaxed"
                    />

                    {sec.talkingPoints.length > 0 && (
                      <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                        <span className="font-semibold text-slate-500 dark:text-slate-400">
                          {sw.talkingPoints}:
                        </span>
                        <ul className="list-disc list-inside space-y-0.5">
                          {sec.talkingPoints.map((pt, pIdx) => (
                            <li key={pIdx}>{pt}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {sec.transition && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                        {sec.transition}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              {/* CTA & Closing */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5">
                    {sw.ctaSection}
                  </label>
                  <textarea
                    rows={3}
                    value={script.callToAction}
                    onChange={(e) => setScript({ ...script, callToAction: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5">
                    {sw.closingSection}
                  </label>
                  <textarea
                    rows={3}
                    value={script.closing}
                    onChange={(e) => setScript({ ...script, closing: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
