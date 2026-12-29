import type { HookToolkitScoreDto, HookToolkitScoringDto } from '../types.ts';
import { getToolkitRoot, toolkitAvailable } from './toolkit.paths.ts';
import { validateToolkitRunRequest } from './toolkit.registry.ts';
import { runToolkitTool } from './toolkit.runner.ts';

export interface ScoreHooksOptions {
  root?: string;
  runner?: typeof runToolkitTool;
  isAvailable?: (root?: string) => boolean;
}

function normalizeLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function normalizeForMatch(text: string): string {
  return normalizeLine(text)
    .toLowerCase()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .replace(/[^a-z0-9\u0600-\u06ff]+/gi, ' ')
    .trim();
}

interface ParsedRawHookEntry {
  score: number;
  hookText: string | null;
  formula: string | null;
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function extractEntriesFromJson(payload: unknown): ParsedRawHookEntry[] {
  const list = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object'
      ? Array.isArray((payload as { results?: unknown[] }).results)
        ? (payload as { results: unknown[] }).results
        : Array.isArray((payload as { hooks?: unknown[] }).hooks)
          ? (payload as { hooks: unknown[] }).hooks
          : Array.isArray((payload as { scores?: unknown[] }).scores)
            ? (payload as { scores: unknown[] }).scores
            : []
      : [];

  const out: ParsedRawHookEntry[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawScore = rec.score ?? rec.verdict ?? rec.total ?? rec.total_score ?? rec.overallScore;
    if (typeof rawScore !== 'number' || !Number.isFinite(rawScore)) continue;
    const rawHook = rec.hook ?? rec.text ?? rec.line;
    const rawFormula = rec.formula ?? rec.pattern ?? rec.archetype ?? rec.match;
    out.push({
      score: clampScore(rawScore),
      hookText: typeof rawHook === 'string' && rawHook.trim() ? normalizeLine(rawHook) : null,
      formula: typeof rawFormula === 'string' && rawFormula.trim() ? rawFormula.trim() : null,
    });
  }
  return out;
}

function extractEntriesFromText(stdout: string): ParsedRawHookEntry[] {
  const lines = stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^[-=─]{3,}$/.test(l));

  const entries: ParsedRawHookEntry[] = [];

  for (const line of lines) {
    // Pattern 1: "#1  82/100  [Formula]  Hook text..." or "1. 82/100  Hook text..."
    const rankedSlash = line.match(
      /^(?:#?\d+[.)]?\s+)?(?:\[)?(\d{1,3}(?:\.\d+)?)\s*\/\s*100(?:\])?(?:\s+\[([^\]]+)\])?\s*(?:[-|:—]\s*)?(.*)$/,
    );
    if (rankedSlash) {
      entries.push({
        score: clampScore(Number(rankedSlash[1])),
        formula: rankedSlash[2]?.trim() || null,
        hookText: rankedSlash[3]?.trim() ? normalizeLine(rankedSlash[3].replace(/^["']|["']$/g, '')) : null,
      });
      continue;
    }

    // Pattern 2: "SCORE 82 | Hook text" or "Score: 82 - Hook text" or "[82] Hook text"
    const labeledScore = line.match(
      /^(?:score|verdict|total)[:\s=]+(\d{1,3}(?:\.\d+)?)(?:\s*\/\s*100)?(?:\s*\|?\s*\[([^\]]+)\])?(?:\s*[-|:—]\s*(.*))?$/i,
    );
    if (labeledScore) {
      entries.push({
        score: clampScore(Number(labeledScore[1])),
        formula: labeledScore[2]?.trim() || null,
        hookText: labeledScore[3]?.trim() ? normalizeLine(labeledScore[3].replace(/^["']|["']$/g, '')) : null,
      });
      continue;
    }

    // Pattern 3: "#1 [82] Hook text" or "1. (82) Hook text"
    const bracketedRank = line.match(
      /^(?:#?\d+[.)]?\s+)?[\[(](\d{1,3}(?:\.\d+)?)[\])]\s*(?:\[([^\]]+)\]\s*)?(.+)$/,
    );
    if (bracketedRank) {
      const scoreNum = Number(bracketedRank[1]);
      if (scoreNum >= 0 && scoreNum <= 100) {
        entries.push({
          score: clampScore(scoreNum),
          formula: bracketedRank[2]?.trim() || null,
          hookText: normalizeLine(bracketedRank[3].replace(/^["']|["']$/g, '')),
        });
        continue;
      }
    }

    // Pattern 4: trailing "82/100" like "Hook text ... — 82/100"
    const trailingSlash = line.match(/^(.+?)\s*(?:[-|:—]\s*)(\d{1,3}(?:\.\d+)?)\s*\/\s*100$/);
    if (trailingSlash) {
      entries.push({
        score: clampScore(Number(trailingSlash[2])),
        formula: null,
        hookText: normalizeLine(trailingSlash[1].replace(/^["']|["']$/g, '')),
      });
      continue;
    }

    // Pattern 5: attach "Formula: X" / "Hook: Y" lines to the most recent parsed entry
    if (entries.length > 0) {
      const last = entries[entries.length - 1];
      const formulaLine = line.match(/^(?:formula|pattern|type|match)[:\s]+(.+)$/i);
      if (formulaLine && !last.formula) {
        last.formula = formulaLine[1].trim();
        continue;
      }
      const hookLine = line.match(/^hook[:\s]+(.+)$/i);
      if (hookLine && !last.hookText) {
        last.hookText = normalizeLine(hookLine[1].replace(/^["']|["']$/g, ''));
      }
    }
  }

  return entries;
}

/**
 * Parses `skills/yt-script/hookscore.py` JSON or plain-text stdout output and maps
 * scores back to the submitted hooks list.
 */
export function parseHookScoreOutput(
  hooks: string[],
  jsonOutput: unknown,
  stdout: string,
): HookToolkitScoringDto | null {
  if (hooks.length === 0) return null;

  let rawEntries: ParsedRawHookEntry[] = [];
  if (jsonOutput !== null && jsonOutput !== undefined) {
    rawEntries = extractEntriesFromJson(jsonOutput);
  }
  if (
    rawEntries.length === 0 &&
    (stdout.trim().startsWith('{') || stdout.trim().startsWith('['))
  ) {
    try {
      rawEntries = extractEntriesFromJson(JSON.parse(stdout));
    } catch {
      rawEntries = [];
    }
  }
  if (rawEntries.length === 0) {
    rawEntries = extractEntriesFromText(stdout);
  }
  if (rawEntries.length === 0) {
    return null;
  }

  const normalizedHooks = hooks.map((h) => normalizeForMatch(h));
  const usedHookIndices = new Set<number>();
  const matched: Array<{ index: number; hook: string; score: number; formula: string | null }> = [];

  // Pass 1: exact / substring match by hook text
  for (const entry of rawEntries) {
    if (!entry.hookText) continue;
    const normEntry = normalizeForMatch(entry.hookText);
    if (!normEntry) continue;

    let bestIdx = -1;
    for (let i = 0; i < normalizedHooks.length; i += 1) {
      if (usedHookIndices.has(i)) continue;
      if (normalizedHooks[i] === normEntry) {
        bestIdx = i;
        break;
      }
    }
    if (bestIdx === -1) {
      for (let i = 0; i < normalizedHooks.length; i += 1) {
        if (usedHookIndices.has(i)) continue;
        if (
          normalizedHooks[i].includes(normEntry) ||
          normEntry.includes(normalizedHooks[i])
        ) {
          bestIdx = i;
          break;
        }
      }
    }

    if (bestIdx >= 0) {
      usedHookIndices.add(bestIdx);
      matched.push({
        index: bestIdx,
        hook: hooks[bestIdx],
        score: entry.score,
        formula: entry.formula,
      });
    }
  }

  // Pass 2: positional fallback for unmatched entries when counts align
  if (matched.length === 0) {
    const count = Math.min(rawEntries.length, hooks.length);
    for (let i = 0; i < count; i += 1) {
      matched.push({
        index: i,
        hook: hooks[i],
        score: rawEntries[i].score,
        formula: rawEntries[i].formula,
      });
    }
  }

  if (matched.length === 0) return null;

  const ranked = [...matched].sort((a, b) => b.score - a.score || a.index - b.index);
  const ranking = ranked.map((r) => r.index);
  const topIndex = ranked[0].index;

  const scores: HookToolkitScoreDto[] = ranked.map((entry, idx) => ({
    hook: entry.hook,
    score: entry.score,
    rank: idx + 1,
    formula: entry.formula,
    isTopPick: entry.index === topIndex,
  }));

  return {
    scored: true,
    scores,
    ranking,
    topPickHook: ranked[0].hook,
    exitCode: 0,
  };
}

/**
 * Scores a list of generated hook lines using the vendored `yt-script` toolkit tool
 * (`skills/yt-script/hookscore.py`, one hook per line). Never throws: returns
 * `{ scored: false, reason, ... }` when the toolkit is unavailable or execution fails.
 */
export async function scoreHooksWithToolkit(
  rawHooks: string[],
  options: ScoreHooksOptions = {},
): Promise<HookToolkitScoringDto> {
  const seen = new Set<string>();
  const hooks: string[] = [];
  for (const raw of rawHooks) {
    const clean = normalizeLine(raw);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    hooks.push(clean);
  }

  if (hooks.length === 0) {
    return {
      scored: false,
      reason: 'No hook lines available to score.',
      scores: [],
      ranking: [],
      topPickHook: null,
      exitCode: null,
    };
  }

  const root = options.root ?? getToolkitRoot();
  const isAvailable = options.isAvailable ?? toolkitAvailable;
  if (!isAvailable(root)) {
    return {
      scored: false,
      reason: 'Toolkit is not installed on this server.',
      scores: [],
      ranking: [],
      topPickHook: null,
      exitCode: null,
    };
  }

  const validation = validateToolkitRunRequest({
    toolId: 'yt-script',
    text: hooks.join('\n'),
    filename: 'hooks.txt',
    flags: {},
  });
  if (!validation.ok) {
    return {
      scored: false,
      reason: validation.message,
      scores: [],
      ranking: [],
      topPickHook: null,
      exitCode: null,
    };
  }

  const runner = options.runner ?? runToolkitTool;
  try {
    const result = await runner(validation.value, { root });
    if (result.timedOut) {
      return {
        scored: false,
        reason: 'Hook scoring timed out.',
        scores: [],
        ranking: [],
        topPickHook: null,
        exitCode: result.exitCode,
      };
    }
    if (result.exitCode !== 0) {
      return {
        scored: false,
        reason: 'Hook scoring script exited with a non-zero status.',
        scores: [],
        ranking: [],
        topPickHook: null,
        exitCode: result.exitCode,
      };
    }
    const parsed = parseHookScoreOutput(hooks, result.json, result.stdout);
    if (!parsed) {
      return {
        scored: false,
        reason: 'Could not parse scores from hookscore output.',
        scores: [],
        ranking: [],
        topPickHook: null,
        exitCode: result.exitCode,
      };
    }
    return {
      ...parsed,
      exitCode: result.exitCode,
    };
  } catch {
    return {
      scored: false,
      reason: 'Failed to execute hookscore tool.',
      scores: [],
      ranking: [],
      topPickHook: null,
      exitCode: null,
    };
  }
}
