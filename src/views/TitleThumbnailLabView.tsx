import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Image as ImageIcon, Plus, Save, ShieldCheck, Sparkles, Trash2, Upload } from 'lucide-react';
import { ChannelContextSelect, ProviderErrorBanner } from '../components/AiProviderBanner';
import type { TranslationDictionary } from '../i18n/translations';
import { ApiError, apiRequest } from '../lib/api';
import type {
  AiExecutionEnvelope,
  Locale,
  ModuleId,
  ThumbnailAnalysisResult,
  TitleAnalysisResult,
  TitleCandidateLint,
  TitleLintSummary,
  YouTubeChannelItem,
} from '../types/studio';

interface TitleThumbnailLabViewProps {
  t: TranslationDictionary;
  locale: Locale;
  onNavigate: (moduleId: ModuleId, options?: { draftId?: string }) => void;
}

const TITLE_CRITERIA_LABELS: Record<string, { en: string; ar: string }> = {
  clarity: { en: 'Clarity', ar: 'الوضوح' },
  relevance: { en: 'Relevance', ar: 'الصلة بالموضوع' },
  curiosity: { en: 'Curiosity', ar: 'التشويق' },
  specificity: { en: 'Specificity', ar: 'التحديد' },
  readability: { en: 'Readability', ar: 'سهولة القراءة' },
  audience_alignment: { en: 'Audience Alignment', ar: 'ملاءمة الجمهور' },
  promise_accuracy: { en: 'Promise Accuracy', ar: 'دقة الوعد' },
  clickbait_risk: { en: 'Low Clickbait Risk', ar: 'الأمان من التضليل' },
};

const THUMB_CRITERIA_LABELS: Record<string, { en: string; ar: string }> = {
  visual_clarity: { en: 'Visual Clarity', ar: 'الوضوح البصري' },
  subject_visibility: { en: 'Subject Visibility', ar: 'بروز العنصر الرئيسي' },
  contrast: { en: 'Contrast', ar: 'التباين اللوني' },
  composition: { en: 'Composition', ar: 'التكوين البصري' },
  text_readability: { en: 'Text Readability', ar: 'وضوح النص' },
  visual_hierarchy: { en: 'Visual Hierarchy', ar: 'التسلسل البصري' },
  title_relevance: { en: 'Title Relevance', ar: 'التناسق مع العنوان' },
  topic_consistency: { en: 'Topic Consistency', ar: 'الاتساق مع الموضوع' },
};

export const TitleThumbnailLabView: React.FC<TitleThumbnailLabViewProps> = ({
  t,
  locale,
  onNavigate,
}) => {
  const tt = t.aiContent.titleThumbLab;
  const [tab, setTab] = useState<'titles' | 'thumbnail' | 'compare'>('titles');
  const [channels, setChannels] = useState<YouTubeChannelItem[]>([]);
  const [channelId, setChannelId] = useState('');
  const [videoTopic, setVideoTopic] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [outputLanguage, setOutputLanguage] = useState<Locale>(locale);

  // Titles state
  const [candidates, setCandidates] = useState<string[]>(['', '']);
  const [thumbText, setThumbText] = useState('');
  const [titleResult, setTitleResult] = useState<TitleAnalysisResult | null>(null);
  const [titleRunId, setTitleRunId] = useState<string | null>(null);
  const [lintSummary, setLintSummary] = useState<TitleLintSummary | null>(null);
  const [lintUnavailable, setLintUnavailable] = useState<string | null>(null);

  // Thumbnail state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [associatedTitle, setAssociatedTitle] = useState('');
  const [thumbResult, setThumbResult] = useState<ThumbnailAnalysisResult | null>(null);
  const [thumbRunId, setThumbRunId] = useState<string | null>(null);

  const [busy, setBusy] = useState<'titles' | 'lint' | 'thumbnail' | 'save' | null>(null);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ channels: YouTubeChannelItem[] }>('/api/v1/youtube/channels')
      .then((res) => setChannels(res.channels ?? []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileChange = (file: File | null) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(file ? URL.createObjectURL(file) : null);
    setError(null);
  };

  const handleAnalyzeTitles = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = candidates.map((c) => c.trim()).filter(Boolean);
    if (cleaned.length === 0) return;
    setError(null);
    setNotice(null);
    setBusy('titles');
    try {
      const res = await apiRequest<AiExecutionEnvelope<TitleAnalysisResult>>(
        '/api/v1/ai/titles/analyze',
        {
          method: 'POST',
          body: {
            titles: cleaned,
            videoTopic,
            targetAudience: targetAudience || 'YouTube viewers',
            language: outputLanguage,
            channelId: channelId || undefined,
          },
        },
      );
      setTitleResult(res.result);
      setTitleRunId(res.run.id);
      if (!associatedTitle && res.result.recommendedTitle) {
        setAssociatedTitle(res.result.recommendedTitle);
      }
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Title analysis failed.',
        code: err instanceof ApiError ? err.code : undefined,
      });
    } finally {
      setBusy(null);
    }
  };

  const handleLintTitles = async () => {
    const cleaned = candidates.map((c) => c.trim()).filter(Boolean);
    if (cleaned.length === 0) return;
    setError(null);
    setNotice(null);
    setLintUnavailable(null);
    setBusy('lint');
    try {
      const payload =
        cleaned.length === 1
          ? { title: cleaned[0], thumb: thumbText.trim() || undefined }
          : { titles: cleaned, thumb: thumbText.trim() || undefined };
      const res = await apiRequest<TitleLintSummary>('/api/v1/toolkit/title-lint', {
        method: 'POST',
        body: payload,
      });
      setLintSummary(res);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'TOOLKIT_NOT_INSTALLED') {
        setLintUnavailable(tt.lintUnavailableHint);
      } else {
        setLintUnavailable(err instanceof Error ? err.message : tt.lintUnavailableHint);
      }
      setLintSummary(null);
    } finally {
      setBusy(null);
    }
  };

  const lintScoreTone = (score: number) => {
    if (score >= 80) return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
    if (score >= 60) return 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300';
    return 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300';
  };

  const renderLintChip = (lint: TitleCandidateLint) => (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold tabular-nums shrink-0 ${lintScoreTone(lint.score)}`}
      title={tt.lintScoreLabel}
    >
      <bdi dir="ltr">{lint.score}/100</bdi>
      <span className="opacity-60">·</span>
      <bdi dir="ltr">{lint.chars}</bdi>
      <span>{tt.lintCharsUnit}</span>
    </span>
  );

  const renderLintDetails = (lint: TitleCandidateLint) => (
    <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
      {lint.issues.length > 0 ? (
        <div className="space-y-1">
          <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1">
            <AlertTriangle className="w-3 h-3 shrink-0" />
            <span>{tt.lintIssuesTitle}</span>
          </p>
          <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
            {lint.issues.map((issue, i) => (
              <li key={i} className="flex items-start gap-2">
                <bdi
                  dir="ltr"
                  className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-800 dark:text-amber-200 shrink-0"
                >
                  {issue.key}
                </bdi>
                <span className="leading-relaxed">{issue.message}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{tt.lintNoIssues}</span>
        </p>
      )}
      {lint.good.length > 0 && (
        <div className="space-y-1">
          <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3 shrink-0" />
            <span>{tt.lintGoodTitle}</span>
          </p>
          <ul className="list-disc list-inside text-xs text-slate-600 dark:text-slate-400 space-y-0.5">
            {lint.good.map((msg, i) => (
              <li key={i}>{msg}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );

  const handleAnalyzeThumbnail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    setError(null);
    setNotice(null);
    setBusy('thumbnail');
    try {
      const formData = new FormData();
      formData.append('image', selectedFile, selectedFile.name);
      formData.append('videoTopic', videoTopic);
      if (associatedTitle.trim()) formData.append('videoTitle', associatedTitle.trim());
      if (targetAudience.trim()) formData.append('targetAudience', targetAudience.trim());
      formData.append('language', outputLanguage);
      if (channelId) formData.append('channelId', channelId);

      const res = await apiRequest<AiExecutionEnvelope<ThumbnailAnalysisResult>>(
        '/api/v1/ai/thumbnails/analyze',
        {
          method: 'POST',
          body: formData,
        },
      );
      setThumbResult(res.result);
      setThumbRunId(res.run.id);
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Thumbnail analysis failed.',
        code: err instanceof ApiError ? err.code : undefined,
      });
    } finally {
      setBusy(null);
    }
  };

  const handleSaveDraft = async (kind: 'TITLE_ANALYSIS' | 'THUMBNAIL_ANALYSIS') => {
    setError(null);
    setNotice(null);
    setBusy('save');
    try {
      await apiRequest('/api/v1/content/drafts', {
        method: 'POST',
        body: {
          type: kind,
          title:
            kind === 'TITLE_ANALYSIS'
              ? titleResult?.recommendedTitle || videoTopic || 'Title Analysis'
              : associatedTitle || videoTopic || 'Thumbnail Critique',
          language: outputLanguage,
          content:
            kind === 'TITLE_ANALYSIS'
              ? { videoTopic, targetAudience, titleResult }
              : {
                  videoTopic,
                  associatedTitle,
                  filename: selectedFile?.name ?? null,
                  thumbResult,
                },
          channelId: channelId || null,
          generationRunId: kind === 'TITLE_ANALYSIS' ? titleRunId : thumbRunId,
          changeSummary: `Saved from ${kind === 'TITLE_ANALYSIS' ? 'Title Analyzer' : 'Thumbnail Critique'}`,
        },
      });
      setNotice(t.aiContent.savedDraftNotice);
    } catch (err) {
      setError({ message: err instanceof Error ? err.message : 'Failed to save draft.' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">{tt.heading}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{tt.subheading}</p>
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 self-start">
          {(
            [
              { id: 'titles', label: tt.tabTitles },
              { id: 'thumbnail', label: tt.tabThumbnail },
              { id: 'compare', label: tt.tabCompare },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                tab === item.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <ProviderErrorBanner error={error} t={t} onNavigate={onNavigate} />

      {notice && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* Shared Context Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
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
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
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
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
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
      </div>

      {/* TAB 1: TITLE ANALYZER */}
      {tab === 'titles' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <form
            onSubmit={handleAnalyzeTitles}
            className="xl:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-3 h-fit"
          >
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {tt.candidatesLabel}
              </label>
              {candidates.length < 8 && (
                <button
                  type="button"
                  onClick={() => setCandidates([...candidates, ''])}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{tt.addCandidate}</span>
                </button>
              )}
            </div>

            {candidates.map((val, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  value={val}
                  onChange={(e) => {
                    const next = [...candidates];
                    next[idx] = e.target.value;
                    setCandidates(next);
                  }}
                  placeholder={`#${idx + 1}`}
                  className="flex-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
                />
                {candidates.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setCandidates(candidates.filter((_, i) => i !== idx))}
                    className="p-2 text-slate-400 hover:text-rose-500"
                    aria-label="Remove candidate"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}

            <div className="pt-1">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {tt.thumbTextLabel}
              </label>
              <input
                type="text"
                value={thumbText}
                onChange={(e) => setThumbText(e.target.value)}
                placeholder={tt.thumbTextPlaceholder}
                maxLength={200}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                disabled={busy !== null || candidates.every((c) => c.trim().length === 0)}
                onClick={handleLintTitles}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-900 dark:text-slate-100 text-sm font-medium"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>{busy === 'lint' ? tt.linting : tt.lintTitlesBtn}</span>
              </button>
              <button
                type="submit"
                disabled={
                  busy !== null ||
                  videoTopic.trim().length < 3 ||
                  candidates.every((c) => c.trim().length === 0)
                }
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium"
              >
                <Sparkles className="w-4 h-4" />
                <span>{busy === 'titles' ? tt.analyzing : tt.analyzeTitlesBtn}</span>
              </button>
            </div>
          </form>

          <div className="xl:col-span-7 space-y-4">
            {(lintUnavailable || (titleResult?.toolkitLint && !titleResult.toolkitLint.available)) && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex items-start gap-3">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs space-y-0.5">
                  <p className="font-semibold text-amber-800 dark:text-amber-200">
                    {tt.lintUnavailableTitle}
                  </p>
                  <p className="text-amber-700 dark:text-amber-300">
                    {lintUnavailable || titleResult?.toolkitLint?.reason || tt.lintUnavailableHint}
                  </p>
                </div>
              </div>
            )}

            {lintSummary && (
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{tt.lintResultsTitle}</span>
                </h3>
                {lintSummary.ranked.map((item, idx) => (
                  <div
                    key={`${item.title}-${idx}`}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {item.title}
                      </h4>
                      {renderLintChip(item)}
                    </div>
                    {renderLintDetails(item)}
                  </div>
                ))}
              </div>
            )}

            {titleResult && (
              <>
                <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase text-blue-600 dark:text-blue-400">
                      {tt.recommendedTitle}
                    </p>
                    <p className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {titleResult.recommendedTitle}
                    </p>
                    <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-1">
                      {titleResult.disclaimer}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => handleSaveDraft('TITLE_ANALYSIS')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{tt.saveTitleDraft}</span>
                  </button>
                </div>

                {titleResult.candidates.map((cand, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {cand.title}
                      </h4>
                      <div className="flex items-center gap-2 shrink-0">
                        {cand.lint && renderLintChip(cand.lint)}
                        <span className="text-lg font-bold tabular-nums text-blue-600 dark:text-blue-400">
                          <bdi dir="ltr">{cand.overallScore}/100</bdi>
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {cand.criteria.map((cr) => {
                        const lbl = TITLE_CRITERIA_LABELS[cr.criterion]
                          ? locale === 'ar'
                            ? TITLE_CRITERIA_LABELS[cr.criterion].ar
                            : TITLE_CRITERIA_LABELS[cr.criterion].en
                          : cr.criterion;
                        return (
                          <div
                            key={cr.criterion}
                            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2"
                          >
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-slate-500 truncate">{lbl}</span>
                              <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                                {cr.score}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {cand.explanation && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {cand.explanation}
                      </p>
                    )}
                    {cand.lint && renderLintDetails(cand.lint)}
                  </div>
                ))}

                {titleResult.alternativeTitles.length > 0 && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4">
                    <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                      {tt.alternativeTitles}
                    </h4>
                    <ul className="list-disc list-inside text-sm text-slate-700 dark:text-slate-300 space-y-1">
                      {titleResult.alternativeTitles.map((alt, i) => (
                        <li key={i}>{alt}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: THUMBNAIL CRITIQUE */}
      {tab === 'thumbnail' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <form
            onSubmit={handleAnalyzeThumbnail}
            className="xl:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-4 h-fit"
          >
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                {tt.associatedTitleLabel}
              </label>
              <input
                type="text"
                value={associatedTitle}
                onChange={(e) => setAssociatedTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                {tt.uploadLabel}
              </label>
              <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-5 cursor-pointer hover:border-blue-500/60 transition-colors bg-slate-50 dark:bg-slate-950/60">
                <Upload className="w-6 h-6 text-slate-400 mb-2" />
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {selectedFile ? `${selectedFile.name} (${Math.round(selectedFile.size / 1024)} KB)` : tt.uploadLabel}
                </span>
                <span className="text-[11px] text-slate-500 mt-1 text-center">{tt.uploadHint}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
                  className="hidden"
                />
              </label>
            </div>

            {previewUrl && (
              <img
                src={previewUrl}
                alt="Thumbnail preview"
                className="w-full aspect-video object-cover rounded-lg border border-slate-200 dark:border-slate-800"
              />
            )}

            <button
              type="submit"
              disabled={busy !== null || !selectedFile || videoTopic.trim().length < 3}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium"
            >
              <ImageIcon className="w-4 h-4" />
              <span>{busy === 'thumbnail' ? tt.analyzing : tt.analyzeThumbBtn}</span>
            </button>
          </form>

          <div className="xl:col-span-7 space-y-4">
            {thumbResult && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                  <div>
                    <span className="text-3xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
                      {thumbResult.overallScore}
                    </span>
                    <bdi dir="ltr" className="text-sm text-slate-400 ms-1 tabular-nums">
                      / 100
                    </bdi>
                    <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-1">
                      {thumbResult.disclaimer}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => handleSaveDraft('THUMBNAIL_ANALYSIS')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{tt.saveThumbDraft}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {thumbResult.criteria.map((cr) => {
                    const lbl = THUMB_CRITERIA_LABELS[cr.criterion]
                      ? locale === 'ar'
                        ? THUMB_CRITERIA_LABELS[cr.criterion].ar
                        : THUMB_CRITERIA_LABELS[cr.criterion].en
                      : cr.criterion;
                    return (
                      <div
                        key={cr.criterion}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3"
                      >
                        <div className="flex items-center justify-between text-xs font-semibold mb-1">
                          <span className="text-slate-800 dark:text-slate-200">{lbl}</span>
                          <span className="tabular-nums text-blue-600 dark:text-blue-400">
                            {cr.score}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          {cr.observation}
                        </p>
                      </div>
                    );
                  })}
                </div>

                {thumbResult.titleThumbnailAlignment && (
                  <div className="rounded-lg border border-blue-500/20 bg-blue-500/5 p-3 text-xs text-slate-700 dark:text-slate-300">
                    <span className="font-semibold text-blue-700 dark:text-blue-400">
                      {tt.alignmentNotes}:{' '}
                    </span>
                    {thumbResult.titleThumbnailAlignment}
                  </div>
                )}

                {thumbResult.actionableSuggestions.length > 0 && (
                  <div>
                    <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      {tt.actionableSuggestions}
                    </h4>
                    <ul className="list-disc list-inside text-xs text-slate-600 dark:text-slate-400 space-y-1">
                      {thumbResult.actionableSuggestions.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SIDE-BY-SIDE COMPARISON */}
      {tab === 'compare' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5">
          {!titleResult && !thumbResult ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-8">
              {tt.compareEmpty}
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
              <div className="space-y-3">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="Thumbnail preview"
                    className="w-full aspect-video object-cover rounded-xl border border-slate-200 dark:border-slate-800"
                  />
                ) : (
                  <div className="aspect-video rounded-xl border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-xs text-slate-400">
                    No thumbnail uploaded yet
                  </div>
                )}
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {titleResult?.recommendedTitle || associatedTitle || videoTopic}
                </h3>
              </div>
              <div className="space-y-4 text-xs text-slate-600 dark:text-slate-300">
                {titleResult && (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5">
                    <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">
                      {tt.tabTitles}: {titleResult.candidates[0]?.overallScore ?? '--'}/100
                    </p>
                    <p>{titleResult.candidates[0]?.explanation}</p>
                  </div>
                )}
                {thumbResult && (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5">
                    <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">
                      {tt.tabThumbnail}: {thumbResult.overallScore}/100
                    </p>
                    <p>{thumbResult.titleThumbnailAlignment || thumbResult.explanation}</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
