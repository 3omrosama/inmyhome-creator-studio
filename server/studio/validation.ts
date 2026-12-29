import crypto from 'node:crypto';
import { AiMalformedOutputError } from '../ai/errors.ts';
import { SCRIPT_FORMATS, SCRIPT_LENGTHS, SCRIPT_TONES } from '../ai/prompts.ts';
import type {
  ContentStudioBriefAnalysisDto,
  ContentStudioBriefDto,
  ContentStudioOutlineItemDto,
  ContentStudioThumbnailConceptDto,
  ContentStudioThumbnailConceptsDto,
  Locale,
} from '../types.ts';

export const STUDIO_MAX_INPUT_CHARS = 24_000;

export interface BriefValidationIssue {
  field: string;
  code: string;
  message: string;
}

export interface StudioValidationResult<T> {
  ok: boolean;
  value?: T;
  issues: BriefValidationIssue[];
}

function cleanStr(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<\/?(user_input|source_context|channel_context)>/gi, '')
    .trim()
    .slice(0, maxLen);
}

function cleanStringArray(raw: unknown, maxItems = 15, maxItemLen = 200): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const cleaned = cleanStr(item, maxItemLen);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function normalizeBriefInput(
  raw: unknown,
  fallbackLanguage: Locale = 'en',
): ContentStudioBriefDto {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const language: Locale = rec.language === 'ar' ? 'ar' : rec.language === 'en' ? 'en' : fallbackLanguage;
  const levelRaw = typeof rec.audienceLevel === 'string' ? rec.audienceLevel : 'all';
  const audienceLevel: ContentStudioBriefDto['audienceLevel'] =
    levelRaw === 'beginner' || levelRaw === 'intermediate' || levelRaw === 'advanced'
      ? levelRaw
      : 'all';

  const formatRaw = cleanStr(rec.contentFormat, 60) || 'educational';
  const toneRaw = cleanStr(rec.tone, 60) || 'conversational';
  const durationRaw = cleanStr(rec.estimatedDuration, 60) || 'medium_8_12m';

  return {
    contentIdea: cleanStr(rec.contentIdea, 1200),
    workingTitle: cleanStr(rec.workingTitle, 160),
    mainTopic: cleanStr(rec.mainTopic, 500),
    intendedAudience: cleanStr(rec.intendedAudience, 300),
    audienceLevel,
    primaryObjective: cleanStr(rec.primaryObjective, 300),
    desiredOutcome: cleanStr(rec.desiredOutcome, 300),
    keyMessage: cleanStr(rec.keyMessage, 400),
    contentFormat: (SCRIPT_FORMATS as readonly string[]).includes(formatRaw) ? formatRaw : formatRaw,
    estimatedDuration: (SCRIPT_LENGTHS as readonly string[]).includes(durationRaw) ? durationRaw : durationRaw,
    tone: (SCRIPT_TONES as readonly string[]).includes(toneRaw) ? toneRaw : toneRaw,
    language,
    primaryKeywords: cleanStringArray(rec.primaryKeywords, 10, 80),
    secondaryKeywords: cleanStringArray(rec.secondaryKeywords, 15, 80),
    supportingPoints: cleanStringArray(rec.supportingPoints, 15, 240),
    excludedTopics: cleanStringArray(rec.excludedTopics, 12, 160),
    referenceNotes: cleanStr(rec.referenceNotes, 4000),
    userInstructions: cleanStr(rec.userInstructions, 1200),
  };
}

export function validateStudioBrief(
  raw: unknown,
  fallbackLanguage: Locale = 'en',
): StudioValidationResult<ContentStudioBriefDto> {
  const issues: BriefValidationIssue[] = [];
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  if (typeof rec.language === 'string' && rec.language !== 'en' && rec.language !== 'ar') {
    issues.push({
      field: 'language',
      code: 'UNSUPPORTED_LANGUAGE',
      message: 'Language must be "en" or "ar".',
    });
  }

  const totalSerializedLength = JSON.stringify(rec).length;
  if (totalSerializedLength > STUDIO_MAX_INPUT_CHARS) {
    issues.push({
      field: 'brief',
      code: 'INPUT_TOO_LARGE',
      message: `Content brief payload exceeds maximum allowed size (${STUDIO_MAX_INPUT_CHARS} chars).`,
    });
  }

  const brief = normalizeBriefInput(rec, fallbackLanguage);

  if (!brief.contentIdea && !brief.mainTopic) {
    issues.push({
      field: 'mainTopic',
      code: 'TOPIC_REQUIRED',
      message: 'Provide either a content idea or a main topic.',
    });
  } else {
    const effective = brief.mainTopic || brief.contentIdea;
    if (effective.length < 3) {
      issues.push({
        field: 'mainTopic',
        code: 'TOPIC_TOO_SHORT',
        message: 'Content idea or topic must be at least 3 characters.',
      });
    }
  }

  if (
    typeof rec.contentFormat === 'string' &&
    rec.contentFormat.trim().length > 0 &&
    !(SCRIPT_FORMATS as readonly string[]).includes(rec.contentFormat.trim()) &&
    rec.contentFormat.trim() !== 'short'
  ) {
    issues.push({
      field: 'contentFormat',
      code: 'INVALID_FORMAT',
      message: `Content format must be one of: ${[...SCRIPT_FORMATS, 'short'].join(', ')}.`,
    });
  }

  if (
    typeof rec.estimatedDuration === 'string' &&
    rec.estimatedDuration.trim().length > 0 &&
    !(SCRIPT_LENGTHS as readonly string[]).includes(rec.estimatedDuration.trim()) &&
    rec.estimatedDuration.trim() !== 'short_under_60s'
  ) {
    issues.push({
      field: 'estimatedDuration',
      code: 'INVALID_DURATION',
      message: `Estimated duration must be one of: ${[...SCRIPT_LENGTHS, 'short_under_60s'].join(', ')}.`,
    });
  }

  return {
    ok: issues.length === 0,
    value: brief,
    issues,
  };
}

export function validateOutlineItems(raw: unknown): StudioValidationResult<ContentStudioOutlineItemDto[]> {
  if (!Array.isArray(raw)) {
    return {
      ok: false,
      issues: [{ field: 'outline', code: 'OUTLINE_NOT_ARRAY', message: 'Outline must be an array of sections.' }],
    };
  }
  if (raw.length === 0) {
    return {
      ok: false,
      issues: [{ field: 'outline', code: 'OUTLINE_EMPTY', message: 'Outline must contain at least one item.' }],
    };
  }
  if (raw.length > 25) {
    return {
      ok: false,
      issues: [{ field: 'outline', code: 'OUTLINE_TOO_LONG', message: 'Outline cannot exceed 25 items.' }],
    };
  }

  const validKinds = new Set<ContentStudioOutlineItemDto['kind']>([
    'intro',
    'section',
    'transition',
    'conclusion',
    'cta',
  ]);
  const issues: BriefValidationIssue[] = [];
  const items: ContentStudioOutlineItemDto[] = [];

  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') {
      issues.push({ field: `outline[${i}]`, code: 'INVALID_ITEM', message: `Outline item ${i + 1} is invalid.` });
      continue;
    }
    const r = entry as Record<string, unknown>;
    const heading = cleanStr(r.heading, 180);
    if (!heading) {
      issues.push({
        field: `outline[${i}].heading`,
        code: 'HEADING_REQUIRED',
        message: `Outline item ${i + 1} requires a heading.`,
      });
      continue;
    }
    const kindRaw = typeof r.kind === 'string' ? r.kind : 'section';
    const kind = validKinds.has(kindRaw as ContentStudioOutlineItemDto['kind'])
      ? (kindRaw as ContentStudioOutlineItemDto['kind'])
      : 'section';
    const est = typeof r.estimatedSeconds === 'number' && Number.isFinite(r.estimatedSeconds)
      ? Math.max(0, Math.min(7200, Math.round(r.estimatedSeconds)))
      : null;

    items.push({
      id: cleanStr(r.id, 64) || `out-${crypto.randomUUID().slice(0, 8)}`,
      kind,
      heading,
      summary: cleanStr(r.summary, 600),
      supportingPoints: cleanStringArray(r.supportingPoints, 8, 220),
      estimatedSeconds: est,
    });
  }

  return {
    ok: issues.length === 0 && items.length > 0,
    value: items,
    issues,
  };
}

function extractJsonObject(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    const parsed = JSON.parse(candidate);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        const parsed = JSON.parse(candidate.slice(start, end + 1));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        // Fall through to error
      }
    }
  }
  throw new AiMalformedOutputError('AI returned malformed JSON that could not be parsed safely.');
}

export function parseBriefAnalysisOutput(
  rawText: string,
  language: Locale,
): ContentStudioBriefAnalysisDto {
  const obj = extractJsonObject(rawText);
  const mainAngle = cleanStr(obj.mainAngle, 600);
  if (!mainAngle) {
    throw new AiMalformedOutputError('Brief analysis output is missing required field "mainAngle".');
  }
  return {
    mainAngle,
    audienceIntent: cleanStr(obj.audienceIntent, 500),
    keyQuestions: cleanStringArray(obj.keyQuestions, 10, 220),
    narrativeStructure: cleanStr(obj.narrativeStructure, 500),
    talkingPoints: cleanStringArray(obj.talkingPoints, 12, 220),
    informationGaps: cleanStringArray(obj.informationGaps, 8, 220),
    recommendedFormat: cleanStr(obj.recommendedFormat, 80) || 'educational',
    sourceBackedInsights: cleanStringArray(obj.sourceBackedInsights, 10, 260),
    aiSuggestions: cleanStringArray(obj.aiSuggestions, 10, 260),
    disclaimer:
      language === 'ar'
        ? 'تحليل واقتراحات استرشادية بالذكاء الاصطناعي فقط. يتم فصل الإشارات المستندة لمصادر حقيقية عن المقترحات التحريرية.'
        : 'AI-assisted brief analysis only. Source-backed observations are strictly separated from editorial AI suggestions.',
  };
}

export function parseOutlineOutput(rawText: string): ContentStudioOutlineItemDto[] {
  const obj = extractJsonObject(rawText);
  const itemsRaw = obj.items ?? obj.outline;
  const validated = validateOutlineItems(itemsRaw);
  if (!validated.ok || !validated.value) {
    throw new AiMalformedOutputError('AI outline output failed structural validation.');
  }
  return validated.value;
}

export function parseThumbnailConceptsOutput(
  rawText: string,
  language: Locale,
): ContentStudioThumbnailConceptsDto {
  const obj = extractJsonObject(rawText);
  const rawConcepts = Array.isArray(obj.concepts) ? obj.concepts : [];
  const concepts: ContentStudioThumbnailConceptDto[] = [];

  for (let i = 0; i < Math.min(rawConcepts.length, 6); i += 1) {
    const item = rawConcepts[i];
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const conceptTitle = cleanStr(r.conceptTitle, 140);
    if (!conceptTitle) continue;
    concepts.push({
      id: cleanStr(r.id, 40) || `thumb-${i + 1}`,
      conceptTitle,
      overlayText: cleanStr(r.overlayText, 80),
      visualDirection: cleanStr(r.visualDirection, 400),
      composition: cleanStr(r.composition, 300),
      contrastNote: cleanStr(r.contrastNote, 240),
      alignmentNote: cleanStr(r.alignmentNote, 240),
    });
  }

  if (concepts.length === 0) {
    throw new AiMalformedOutputError('AI thumbnail concepts output returned no valid concepts.');
  }

  const requestedRec = cleanStr(obj.recommendedConceptId, 40);
  const recommendedConceptId = concepts.some((c) => c.id === requestedRec)
    ? requestedRec
    : concepts[0].id;

  return {
    concepts,
    recommendedConceptId,
    disclaimer:
      language === 'ar'
        ? 'أفكار بصرية بالذكاء الاصطناعي فقط — لا توجد تقديرات CTR حقيقية أو ضمانات أداء.'
        : 'AI-generated visual concepts only — no measured CTR predictions or performance guarantees.',
  };
}
