import type {
  AiProviderId,
  ContentDraftStatusDto,
  ContentDraftTypeDto,
  GeneratedScriptDto,
  HookCriterionScoreDto,
  HookEvaluationDto,
  HookImprovementDto,
  Locale,
  ScriptSectionDto,
  SeoPackageDto,
  ThumbnailAnalysisResultDto,
  ThumbnailCriterionDto,
  TitleAnalysisResultDto,
  TitleCandidateAnalysisDto,
  TitleCriterionScoreDto,
} from '../types.ts';
import { AiMalformedOutputError } from './errors.ts';
import { SCRIPT_FORMATS, SCRIPT_LENGTHS, SCRIPT_TONES } from './prompts.ts';

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string };

const VALID_PROVIDERS: AiProviderId[] = ['gemini', 'openai', 'anthropic', 'custom_openai_compat'];
export const VALID_DRAFT_TYPES: ContentDraftTypeDto[] = [
  'SCRIPT',
  'HOOK',
  'TITLE_ANALYSIS',
  'THUMBNAIL_ANALYSIS',
  'SEO_PACKAGE',
];
export const VALID_DRAFT_STATUSES: ContentDraftStatusDto[] = [
  'DRAFT',
  'IN_REVIEW',
  'APPROVED',
  'ARCHIVED',
];

function asTrimmedString(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

function asLocale(val: unknown, fallback: Locale = 'en'): Locale {
  return val === 'ar' ? 'ar' : val === 'en' ? 'en' : fallback;
}

function asOptionalProvider(val: unknown): AiProviderId | undefined {
  if (typeof val !== 'string' || !val.trim()) return undefined;
  return VALID_PROVIDERS.includes(val as AiProviderId) ? (val as AiProviderId) : undefined;
}

function asOptionalString(val: unknown, maxLen = 200): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, maxLen) : undefined;
}

function asStringArray(val: unknown, maxItems = 20, maxItemLen = 300): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((item) => item.length > 0)
    .slice(0, maxItems)
    .map((item) => item.slice(0, maxItemLen));
}

function clampScore(value: unknown, fallback = 50): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

// ============================================================================
// Request Input Validators
// ============================================================================

export interface ScriptGenerateInput {
  topic: string;
  targetAudience: string;
  language: Locale;
  tone: string;
  expectedDuration: string;
  format: string;
  keyPoints: string[];
  ctaGoal?: string;
  channelId?: string;
  videoId?: string;
  providerId?: AiProviderId;
  model?: string;
  saveAsDraft?: boolean;
}

export function validateScriptGenerateInput(body: unknown): ValidationResult<ScriptGenerateInput> {
  const rec = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const topic = asTrimmedString(rec.topic);
  if (topic.length < 3 || topic.length > 500) {
    return { ok: false, error: 'Topic must be between 3 and 500 characters.' };
  }
  const targetAudience = asTrimmedString(rec.targetAudience) || 'YouTube viewers';
  if (targetAudience.length > 300) {
    return { ok: false, error: 'Target audience must be at most 300 characters.' };
  }
  const format = asTrimmedString(rec.format) || 'educational';
  const tone = asTrimmedString(rec.tone) || 'conversational';
  const expectedDuration = asTrimmedString(rec.expectedDuration) || 'medium_8_12m';

  return {
    ok: true,
    value: {
      topic,
      targetAudience,
      language: asLocale(rec.language, 'en'),
      tone: SCRIPT_TONES.includes(tone as (typeof SCRIPT_TONES)[number]) ? tone : tone.slice(0, 60),
      expectedDuration: SCRIPT_LENGTHS.includes(expectedDuration as (typeof SCRIPT_LENGTHS)[number])
        ? expectedDuration
        : expectedDuration.slice(0, 60),
      format: SCRIPT_FORMATS.includes(format as (typeof SCRIPT_FORMATS)[number])
        ? format
        : format.slice(0, 60),
      keyPoints: asStringArray(rec.keyPoints, 12, 240),
      ctaGoal: asOptionalString(rec.ctaGoal, 240),
      channelId: asOptionalString(rec.channelId, 80),
      videoId: asOptionalString(rec.videoId, 80),
      providerId: asOptionalProvider(rec.providerId),
      model: asOptionalString(rec.model, 80),
      saveAsDraft: Boolean(rec.saveAsDraft),
    },
  };
}

export interface ScriptRegenerateInput {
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
  instructions?: string;
  existingScript?: Record<string, unknown>;
  providerId?: AiProviderId;
  model?: string;
  saveNewVersion?: boolean;
}

const VALID_SCRIPT_OPS = [
  'regenerate_full',
  'improve_section',
  'expand_section',
  'shorten_section',
  'change_tone',
  'change_language',
] as const;

export function validateScriptRegenerateInput(
  body: unknown,
): ValidationResult<ScriptRegenerateInput> {
  const rec = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const rawOp = asTrimmedString(rec.operation) || 'regenerate_full';
  if (!VALID_SCRIPT_OPS.includes(rawOp as (typeof VALID_SCRIPT_OPS)[number])) {
    return { ok: false, error: 'Unsupported script regeneration operation.' };
  }
  const operation = rawOp as ScriptRegenerateInput['operation'];

  if (
    (operation === 'improve_section' ||
      operation === 'expand_section' ||
      operation === 'shorten_section') &&
    !asOptionalString(rec.sectionId, 80)
  ) {
    return { ok: false, error: 'sectionId is required for section-level operations.' };
  }

  return {
    ok: true,
    value: {
      operation,
      sectionId: asOptionalString(rec.sectionId, 80),
      targetTone: asOptionalString(rec.targetTone, 60),
      targetLanguage:
        rec.targetLanguage === 'ar' || rec.targetLanguage === 'en' ? rec.targetLanguage : undefined,
      instructions: asOptionalString(rec.instructions, 500),
      existingScript:
        rec.existingScript && typeof rec.existingScript === 'object'
          ? (rec.existingScript as Record<string, unknown>)
          : undefined,
      providerId: asOptionalProvider(rec.providerId),
      model: asOptionalString(rec.model, 80),
      saveNewVersion: Boolean(rec.saveNewVersion),
    },
  };
}

export interface HookEvaluateInput {
  hookText: string;
  videoTopic: string;
  targetAudience: string;
  language: Locale;
  videoStyle?: string;
  channelId?: string;
  videoId?: string;
  providerId?: AiProviderId;
  model?: string;
}

export function validateHookEvaluateInput(body: unknown): ValidationResult<HookEvaluateInput> {
  const rec = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const hookText = asTrimmedString(rec.hookText);
  if (hookText.length < 5 || hookText.length > 1500) {
    return { ok: false, error: 'Hook text must be between 5 and 1500 characters.' };
  }
  const videoTopic = asTrimmedString(rec.videoTopic);
  if (videoTopic.length < 3 || videoTopic.length > 400) {
    return { ok: false, error: 'Video topic must be between 3 and 400 characters.' };
  }
  const targetAudience = asTrimmedString(rec.targetAudience) || 'YouTube viewers';
  return {
    ok: true,
    value: {
      hookText,
      videoTopic,
      targetAudience: targetAudience.slice(0, 300),
      language: asLocale(rec.language, 'en'),
      videoStyle: asOptionalString(rec.videoStyle, 80),
      channelId: asOptionalString(rec.channelId, 80),
      videoId: asOptionalString(rec.videoId, 80),
      providerId: asOptionalProvider(rec.providerId),
      model: asOptionalString(rec.model, 80),
    },
  };
}

export interface HookImproveInput extends HookEvaluateInput {
  style?: string;
  goal?: string;
}

export function validateHookImproveInput(body: unknown): ValidationResult<HookImproveInput> {
  const base = validateHookEvaluateInput(body);
  if (!base.ok) return base;
  const rec = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  return {
    ok: true,
    value: {
      ...base.value,
      style: asOptionalString(rec.style, 60),
      goal: asOptionalString(rec.goal, 300),
    },
  };
}

export interface TitleAnalyzeInput {
  titles: string[];
  videoTopic: string;
  targetAudience: string;
  language: Locale;
  channelId?: string;
  videoId?: string;
  providerId?: AiProviderId;
  model?: string;
}

export function validateTitleAnalyzeInput(body: unknown): ValidationResult<TitleAnalyzeInput> {
  const rec = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const titles = asStringArray(rec.titles, 8, 160);
  if (titles.length === 0) {
    return { ok: false, error: 'Provide at least 1 candidate title (up to 8).' };
  }
  const videoTopic = asTrimmedString(rec.videoTopic);
  if (videoTopic.length < 3 || videoTopic.length > 400) {
    return { ok: false, error: 'Video topic must be between 3 and 400 characters.' };
  }
  const targetAudience = asTrimmedString(rec.targetAudience) || 'YouTube viewers';
  return {
    ok: true,
    value: {
      titles,
      videoTopic,
      targetAudience: targetAudience.slice(0, 300),
      language: asLocale(rec.language, 'en'),
      channelId: asOptionalString(rec.channelId, 80),
      videoId: asOptionalString(rec.videoId, 80),
      providerId: asOptionalProvider(rec.providerId),
      model: asOptionalString(rec.model, 80),
    },
  };
}

export interface SeoGenerateInput {
  videoTopic: string;
  workingTitle?: string;
  scriptSummary?: string;
  targetAudience: string;
  language: Locale;
  mode: 'full' | 'improve_description' | 'alternative_titles';
  existingDescription?: string;
  channelId?: string;
  videoId?: string;
  providerId?: AiProviderId;
  model?: string;
}

export function validateSeoGenerateInput(body: unknown): ValidationResult<SeoGenerateInput> {
  const rec = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const videoTopic = asTrimmedString(rec.videoTopic);
  if (videoTopic.length < 3 || videoTopic.length > 400) {
    return { ok: false, error: 'Video topic must be between 3 and 400 characters.' };
  }
  const rawMode = asTrimmedString(rec.mode);
  const mode: SeoGenerateInput['mode'] =
    rawMode === 'improve_description' || rawMode === 'alternative_titles' ? rawMode : 'full';

  return {
    ok: true,
    value: {
      videoTopic,
      workingTitle: asOptionalString(rec.workingTitle, 180),
      scriptSummary: asOptionalString(rec.scriptSummary, 3000),
      targetAudience: (asTrimmedString(rec.targetAudience) || 'YouTube viewers').slice(0, 300),
      language: asLocale(rec.language, 'en'),
      mode,
      existingDescription: asOptionalString(rec.existingDescription, 3500),
      channelId: asOptionalString(rec.channelId, 80),
      videoId: asOptionalString(rec.videoId, 80),
      providerId: asOptionalProvider(rec.providerId),
      model: asOptionalString(rec.model, 80),
    },
  };
}

// ============================================================================
// Structured AI Output Parsers & Validators
// ============================================================================

export function parseJsonFromAiOutput(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new AiMalformedOutputError('AI provider returned an empty response.');
  }

  // Strip optional markdown code fences (```json ... ```)
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const tryParse = (candidate: string): Record<string, unknown> | null => {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(unfenced);
  if (direct) return direct;

  // Fallback: locate outermost JSON object braces
  const firstBrace = unfenced.indexOf('{');
  const lastBrace = unfenced.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const sliced = tryParse(unfenced.slice(firstBrace, lastBrace + 1));
    if (sliced) return sliced;
  }

  throw new AiMalformedOutputError(
    'AI provider returned malformed JSON that could not be parsed into a structured draft.',
  );
}

export function parseGeneratedScript(
  rawText: string,
  defaults: { format: string; tone: string; language: Locale; expectedDuration: string },
): GeneratedScriptDto {
  const obj = parseJsonFromAiOutput(rawText);
  const suggestedTitle = asTrimmedString(obj.suggestedTitle);
  const mainHook = asTrimmedString(obj.mainHook);
  const introduction = asTrimmedString(obj.introduction);

  if (!suggestedTitle || !mainHook) {
    throw new AiMalformedOutputError(
      'Generated script response is missing required title or hook fields.',
    );
  }

  const rawSections = Array.isArray(obj.mainSections) ? obj.mainSections : [];
  const mainSections: ScriptSectionDto[] = rawSections
    .map((sec, idx) => {
      const s = (sec && typeof sec === 'object' ? sec : {}) as Record<string, unknown>;
      const heading = asTrimmedString(s.heading);
      const body = asTrimmedString(s.body);
      if (!heading && !body) return null;
      return {
        id: asTrimmedString(s.id) || `sec-${idx + 1}`,
        heading: heading || `Section ${idx + 1}`,
        body,
        talkingPoints: asStringArray(s.talkingPoints, 10, 400),
        transition: asTrimmedString(s.transition),
      };
    })
    .filter((s): s is ScriptSectionDto => s !== null);

  if (mainSections.length === 0) {
    throw new AiMalformedOutputError('Generated script response did not include any main sections.');
  }

  return {
    suggestedTitle,
    mainHook,
    introduction,
    mainSections,
    supportingTalkingPoints: asStringArray(obj.supportingTalkingPoints, 15, 400),
    transitions: asStringArray(obj.transitions, 12, 300),
    callToAction: asTrimmedString(obj.callToAction),
    closing: asTrimmedString(obj.closing),
    format: asTrimmedString(obj.format) || defaults.format,
    tone: asTrimmedString(obj.tone) || defaults.tone,
    language: asLocale(obj.language, defaults.language),
    expectedDuration: asTrimmedString(obj.expectedDuration) || defaults.expectedDuration,
  };
}

const HOOK_CRITERIA_ORDER: HookCriterionScoreDto['criterion'][] = [
  'clarity',
  'curiosity',
  'relevance',
  'specificity',
  'emotional_engagement',
  'audience_alignment',
  'opening_strength',
  'promise_alignment',
];

export function parseHookEvaluation(
  rawText: string,
  originalHook: string,
  locale: Locale,
): HookEvaluationDto {
  const obj = parseJsonFromAiOutput(rawText);
  const rawCriteria = Array.isArray(obj.criteria) ? obj.criteria : [];
  if (rawCriteria.length === 0) {
    throw new AiMalformedOutputError('Hook evaluation response is missing criteria scores.');
  }

  const byKey = new Map<string, { score: number; note: string }>();
  for (const item of rawCriteria) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const key = asTrimmedString(rec.criterion);
    if (key) {
      byKey.set(key, {
        score: clampScore(rec.score),
        note: asTrimmedString(rec.note),
      });
    }
  }

  const criteria: HookCriterionScoreDto[] = HOOK_CRITERIA_ORDER.map((criterion) => {
    const found = byKey.get(criterion);
    return {
      criterion,
      score: found ? found.score : clampScore(obj.overallScore, 60),
      note: found?.note || '',
    };
  });

  const avg = Math.round(criteria.reduce((sum, c) => sum + c.score, 0) / criteria.length);
  const overallScore =
    obj.overallScore !== undefined ? clampScore(obj.overallScore, avg) : avg;

  const defaultDisclaimer =
    locale === 'ar'
      ? 'تقييم استرشادي بالذكاء الاصطناعي فقط وليس قياساً فعلياً لنسبة النقر (CTR) أو الاحتفاظ بالجمهور.'
      : 'AI-assisted estimate only — not a real CTR or audience retention measurement.';

  return {
    hookText: asTrimmedString(obj.hookText) || originalHook,
    overallScore,
    criteria,
    strengths: asStringArray(obj.strengths, 8, 300),
    weaknesses: asStringArray(obj.weaknesses, 8, 300),
    explanation: asTrimmedString(obj.explanation),
    improvementSuggestions: asStringArray(obj.improvementSuggestions, 8, 300),
    alternativeHooks: asStringArray(obj.alternativeHooks, 5, 500),
    disclaimer: asTrimmedString(obj.disclaimer) || defaultDisclaimer,
  };
}

export function parseHookImprovement(
  rawText: string,
  originalHook: string,
  locale: Locale,
): HookImprovementDto {
  const obj = parseJsonFromAiOutput(rawText);
  const improvedHook = asTrimmedString(obj.improvedHook);
  if (!improvedHook) {
    throw new AiMalformedOutputError('Hook improvement response is missing improvedHook text.');
  }
  const defaultDisclaimer =
    locale === 'ar'
      ? 'اقتراحات تحريرية بالذكاء الاصطناعي فقط وليست ضماناً لنسبة النقر أو المشاهدات.'
      : 'AI-assisted editorial suggestions only — not guaranteed CTR or retention results.';

  return {
    originalHook: asTrimmedString(obj.originalHook) || originalHook,
    improvedHook,
    rationale: asTrimmedString(obj.rationale),
    alternativeHooks: asStringArray(obj.alternativeHooks, 5, 500),
    disclaimer: asTrimmedString(obj.disclaimer) || defaultDisclaimer,
  };
}

const TITLE_CRITERIA_ORDER: TitleCriterionScoreDto['criterion'][] = [
  'clarity',
  'relevance',
  'curiosity',
  'specificity',
  'readability',
  'audience_alignment',
  'promise_accuracy',
  'clickbait_risk',
];

export function parseTitleAnalysis(
  rawText: string,
  inputTitles: string[],
  locale: Locale,
): TitleAnalysisResultDto {
  const obj = parseJsonFromAiOutput(rawText);
  const rawCandidates = Array.isArray(obj.candidates) ? obj.candidates : [];
  if (rawCandidates.length === 0) {
    throw new AiMalformedOutputError('Title analysis response did not include candidate evaluations.');
  }

  const candidates: TitleCandidateAnalysisDto[] = rawCandidates.map((cand, idx) => {
    const rec = (cand && typeof cand === 'object' ? cand : {}) as Record<string, unknown>;
    const rawCrit = Array.isArray(rec.criteria) ? rec.criteria : [];
    const byKey = new Map<string, { score: number; note: string }>();
    for (const c of rawCrit) {
      if (!c || typeof c !== 'object') continue;
      const cr = c as Record<string, unknown>;
      const key = asTrimmedString(cr.criterion);
      if (key) {
        byKey.set(key, { score: clampScore(cr.score), note: asTrimmedString(cr.note) });
      }
    }

    const criteria: TitleCriterionScoreDto[] = TITLE_CRITERIA_ORDER.map((criterion) => {
      const found = byKey.get(criterion);
      return {
        criterion,
        score: found ? found.score : clampScore(rec.overallScore, 60),
        note: found?.note || '',
      };
    });
    const avg = Math.round(criteria.reduce((s, c) => s + c.score, 0) / criteria.length);

    return {
      title: asTrimmedString(rec.title) || inputTitles[idx] || `Candidate ${idx + 1}`,
      overallScore: rec.overallScore !== undefined ? clampScore(rec.overallScore, avg) : avg,
      criteria,
      explanation: asTrimmedString(rec.explanation),
      strengths: asStringArray(rec.strengths, 6, 300),
      weaknesses: asStringArray(rec.weaknesses, 6, 300),
      suggestedImprovements: asStringArray(rec.suggestedImprovements, 6, 300),
    };
  });

  const defaultDisclaimer =
    locale === 'ar'
      ? 'تقييم استرشادي بالذكاء الاصطناعي فقط وليس قياساً فعلياً لنسبة النقر (CTR).'
      : 'AI-assisted estimate only — not a real YouTube CTR measurement.';

  return {
    candidates,
    recommendedTitle:
      asTrimmedString(obj.recommendedTitle) || candidates[0]?.title || inputTitles[0] || '',
    alternativeTitles: asStringArray(obj.alternativeTitles, 6, 160),
    disclaimer: asTrimmedString(obj.disclaimer) || defaultDisclaimer,
  };
}

const THUMBNAIL_CRITERIA_ORDER: ThumbnailCriterionDto['criterion'][] = [
  'visual_clarity',
  'subject_visibility',
  'contrast',
  'composition',
  'text_readability',
  'visual_hierarchy',
  'title_relevance',
  'topic_consistency',
];

export function parseThumbnailAnalysis(
  rawText: string,
  locale: Locale,
): ThumbnailAnalysisResultDto {
  const obj = parseJsonFromAiOutput(rawText);
  const rawCriteria = Array.isArray(obj.criteria) ? obj.criteria : [];
  if (rawCriteria.length === 0) {
    throw new AiMalformedOutputError('Thumbnail analysis response is missing visual criteria.');
  }

  const byKey = new Map<string, { score: number; observation: string }>();
  for (const item of rawCriteria) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const key = asTrimmedString(rec.criterion);
    if (key) {
      byKey.set(key, {
        score: clampScore(rec.score),
        observation: asTrimmedString(rec.observation || rec.note),
      });
    }
  }

  const criteria: ThumbnailCriterionDto[] = THUMBNAIL_CRITERIA_ORDER.map((criterion) => {
    const found = byKey.get(criterion);
    return {
      criterion,
      score: found ? found.score : clampScore(obj.overallScore, 60),
      observation: found?.observation || '',
    };
  });
  const avg = Math.round(criteria.reduce((s, c) => s + c.score, 0) / criteria.length);

  const defaultDisclaimer =
    locale === 'ar'
      ? 'تقييم بصري استرشادي بالذكاء الاصطناعي فقط وليس قياساً فعلياً لنسبة النقر (CTR).'
      : 'AI-assisted visual critique only — not a real YouTube CTR measurement.';

  return {
    overallScore: obj.overallScore !== undefined ? clampScore(obj.overallScore, avg) : avg,
    criteria,
    explanation: asTrimmedString(obj.explanation),
    strengths: asStringArray(obj.strengths, 8, 300),
    weaknesses: asStringArray(obj.weaknesses, 8, 300),
    actionableSuggestions: asStringArray(obj.actionableSuggestions, 8, 300),
    titleThumbnailAlignment: asOptionalString(obj.titleThumbnailAlignment, 500),
    disclaimer: asTrimmedString(obj.disclaimer) || defaultDisclaimer,
  };
}

/**
 * Enforces YouTube's 500-character total tag budget cleanly.
 */
export function enforceYouTubeTagBudget(tags: string[], maxTotalChars = 500): string[] {
  const result: string[] = [];
  let runningChars = 0;
  const seen = new Set<string>();
  for (const raw of tags) {
    const clean = raw.replace(/,/g, ' ').trim();
    if (!clean) continue;
    const lower = clean.toLowerCase();
    if (seen.has(lower)) continue;
    const cost = result.length === 0 ? clean.length : clean.length + 1;
    if (runningChars + cost > maxTotalChars) break;
    seen.add(lower);
    result.push(clean);
    runningChars += cost;
  }
  return result;
}

export function parseSeoPackage(rawText: string, locale: Locale): SeoPackageDto {
  const obj = parseJsonFromAiOutput(rawText);
  const recommendedTitle = asTrimmedString(obj.recommendedTitle);
  const description = asTrimmedString(obj.description);
  if (!recommendedTitle && !description) {
    throw new AiMalformedOutputError(
      'SEO package response is missing recommended title and description.',
    );
  }

  const rawHashtags = asStringArray(obj.hashtags, 8, 60).map((h) =>
    h.startsWith('#') ? h : `#${h.replace(/\s+/g, '')}`,
  );

  const defaultDisclaimer =
    locale === 'ar'
      ? 'توصيات SEO بالذكاء الاصطناعي فقط — لا تعتمد على بيانات حجم بحث مباشرة أو Google Trends.'
      : 'AI-assisted SEO recommendations only — does not include live search volume or Google Trends data.';

  return {
    recommendedTitle,
    alternativeTitles: asStringArray(obj.alternativeTitles, 6, 160),
    description,
    primaryKeywords: asStringArray(obj.primaryKeywords, 10, 80),
    secondaryKeywords: asStringArray(obj.secondaryKeywords, 15, 80),
    suggestedTags: enforceYouTubeTagBudget(asStringArray(obj.suggestedTags, 30, 80), 500),
    hashtags: rawHashtags,
    descriptionStructure: asStringArray(obj.descriptionStructure, 10, 200),
    audienceSearchIntents: asStringArray(obj.audienceSearchIntents, 8, 200),
    disclaimer: asTrimmedString(obj.disclaimer) || defaultDisclaimer,
  };
}
