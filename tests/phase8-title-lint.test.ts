import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { resetLocalRateLimitBuckets } from '../server/redis/client.ts';
import { EXPECTED_TOOLKIT_SCRIPTS } from '../server/toolkit/toolkit.paths.ts';
import { runToolkitTool } from '../server/toolkit/toolkit.runner.ts';
import {
  lintTitlePackage,
  mergeTitleLintIntoSection,
  parseTitleLintJson,
  ToolkitTitleLintError,
} from '../server/toolkit/toolkit.title.ts';
import { clearToolkitSkillsCache } from '../server/toolkit/toolkit.skills.ts';
import type { TitleAnalysisResultDto } from '../server/types.ts';
import { TRANSLATIONS } from '../src/i18n/translations.ts';
import { createInMemoryCoreAuthHarness } from './helpers/in-memory-phase3-repo.ts';

const tempDirs: string[] = [];

const FIXTURE_TITLE_PY = `#!/usr/bin/env python3
import argparse
import json
import re
import sys

def score_one(title, thumb=""):
    chars = len(title)
    score = 80
    issues = []
    good = []
    if chars > 60:
        score -= 15
        issues.append(["length", "Over 60 characters (desktop cut)."])
    else:
        good.append("Fits desktop title limit.")
    if title.isupper() and any(c.isalpha() for c in title):
        score -= 20
        issues.append(["all_caps", "Avoid all-caps shouting."])
    if re.search(r"\\d", title):
        score += 10
        good.append("Contains a specific number.")
    else:
        score -= 10
        issues.append(["no_number", "Consider adding a number, date, or name."])
    if thumb:
        t_words = set(re.findall(r"[a-z0-9]+", title.lower()))
        th_words = set(re.findall(r"[a-z0-9]+", thumb.lower()))
        overlap = t_words & th_words
        if overlap:
            score -= 15
            issues.append(["thumb_repeat", f"Thumbnail repeats title word(s): {', '.join(sorted(overlap))}."])
        else:
            good.append("Thumbnail complements title without repeating words.")
    score = max(0, min(100, score))
    return {"title": title, "chars": chars, "score": score, "issues": issues, "good": good}

def main():
    p = argparse.ArgumentParser()
    p.add_argument("file", nargs="?")
    p.add_argument("--title")
    p.add_argument("--thumb", default="")
    p.add_argument("--json", action="store_true")
    args = p.parse_args()
    if args.title:
        out = score_one(args.title, args.thumb)
    elif args.file:
        with open(args.file, "r", encoding="utf-8") as f:
            lines = [line.strip() for line in f if line.strip()]
        out = sorted([score_one(t) for t in lines], key=lambda x: x["score"], reverse=True)
    else:
        sys.stderr.write("Provide --title or file\\n")
        sys.exit(2)
    print(json.dumps(out))

if __name__ == "__main__":
    main()
`;

async function createTempPackageToolkit(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nds-yt-pkg-'));
  for (const rel of EXPECTED_TOOLKIT_SCRIPTS) {
    const full = path.join(root, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    if (rel === 'skills/yt-package/title.py') {
      await fs.writeFile(full, FIXTURE_TITLE_PY, { encoding: 'utf8', mode: 0o755 });
    } else {
      await fs.writeFile(full, '#!/usr/bin/env python3\n', { encoding: 'utf8', mode: 0o644 });
    }
  }
  await fs.writeFile(
    path.join(root, 'skills', 'yt-package', 'SKILL.md'),
    '---\nname: yt-package\ndescription: Title & thumbnail checker\n---\nPrompt body\n',
    'utf8',
  );
  tempDirs.push(root);
  return root;
}

async function bootstrapOwner(app: ReturnType<typeof createApiApp>) {
  const res = await request(app).post('/api/v1/auth/bootstrap').send({
    email: 'owner@nds.local',
    password: 'StrongPassword!123',
    displayName: 'Studio Owner',
    workspaceName: 'NDS Studio',
  });
  expect(res.status).toBe(201);
  return res.body.data.token as string;
}

function makeSampleAiResult(): TitleAnalysisResultDto {
  return {
    recommendedTitle: 'How to Edit Videos Faster',
    alternativeTitles: ['3 Tips to Edit Videos in Half the Time'],
    disclaimer: 'AI scores are editorial estimates.',
    candidates: [
      {
        title: 'How to Edit Videos Faster',
        overallScore: 84,
        criteria: [
          { criterion: 'clarity', score: 85, note: 'Clear topic' },
        ],
        explanation: 'AI prefers this title for clarity.',
        strengths: ['Direct value'],
        weaknesses: ['Generic phrasing'],
        suggestedImprovements: ['Add a number'],
      },
      {
        title: 'Cut Editing Time 50% With 3 Steps',
        overallScore: 80,
        criteria: [
          { criterion: 'clarity', score: 80, note: 'Strong specificity' },
        ],
        explanation: 'Strong number-led hook.',
        strengths: ['Specific numbers'],
        weaknesses: [],
        suggestedImprovements: [],
      },
    ],
  };
}

describe('Phase 8 Part 6 — yt-package Title Linter Integration', () => {
  beforeEach(() => {
    clearToolkitSkillsCache();
    resetLocalRateLimitBuckets();
  });

  afterEach(async () => {
    clearToolkitSkillsCache();
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  describe('parseTitleLintJson', () => {
    it('parses single-object JSON and ranked array JSON with tuple or object issues', () => {
      const single = parseTitleLintJson({
        title: '5 Editing Fixes That Save 3 Hours',
        chars: 33,
        score: 90,
        issues: [['thumb_repeat', 'Thumbnail repeats "editing".']],
        good: ['Contains a number.', 'Fits desktop limit.'],
      });

      expect(single.score).toBe(90);
      expect(single.chars).toBe(33);
      expect(single.issues).toEqual([{ key: 'thumb_repeat', message: 'Thumbnail repeats "editing".' }]);
      expect(single.good).toEqual(['Contains a number.', 'Fits desktop limit.']);
      expect(single.ranked).toHaveLength(1);

      const batch = parseTitleLintJson([
        { title: 'Lower Score Title', chars: 17, score: 62, issues: [{ key: 'no_number', message: 'No number.' }], good: [] },
        { title: '7 Proven YouTube Tips', chars: 21, score: 91, issues: [], good: ['Has number.'] },
      ]);

      expect(batch.score).toBe(91);
      expect(batch.ranked[0].title).toBe('7 Proven YouTube Tips');
      expect(batch.ranked[1].title).toBe('Lower Score Title');
    });

    it('throws TOOLKIT_INVALID_OUTPUT on malformed JSON structures or empty arrays', () => {
      expect(() => parseTitleLintJson(null)).toThrow(ToolkitTitleLintError);
      expect(() => parseTitleLintJson([])).toThrow(ToolkitTitleLintError);
      expect(() => parseTitleLintJson({ title: 'Missing score', chars: 13 })).toThrow(
        ToolkitTitleLintError,
      );
      try {
        parseTitleLintJson({ title: 'Bad score', score: 'high' });
      } catch (err) {
        expect(err).toBeInstanceOf(ToolkitTitleLintError);
        expect((err as ToolkitTitleLintError).code).toBe('TOOLKIT_INVALID_OUTPUT');
      }
    });
  });

  describe('lintTitlePackage', () => {
    it('executes a real python3 title.py script through runToolkitTool for single and batch modes', async () => {
      const root = await createTempPackageToolkit();

      const single = await lintTitlePackage(
        { title: 'How I Cut Edit Time 50%', thumb: '3X FASTER' },
        { root },
      );
      expect(single.score).toBe(90);
      expect(single.chars).toBe(23);
      expect(single.issues).toEqual([]);
      expect(single.good.length).toBeGreaterThanOrEqual(2);
      expect(single.ranked[0].title).toBe('How I Cut Edit Time 50%');

      const overlap = await lintTitlePackage(
        { title: '5 EDITING TIPS', thumb: 'editing tips' },
        { root },
      );
      expect(overlap.issues.some((i) => i.key === 'all_caps')).toBe(true);
      expect(overlap.issues.some((i) => i.key === 'thumb_repeat')).toBe(true);
      expect(overlap.score).toBeLessThan(single.score);

      const batch = await lintTitlePackage(
        {
          titles: [
            'How to Edit Videos Faster',
            'Cut Editing Time 50% With 3 Steps',
          ],
        },
        { root },
      );
      expect(batch.ranked).toHaveLength(2);
      expect(batch.ranked[0].title).toBe('Cut Editing Time 50% With 3 Steps');
      expect(batch.ranked[0].score).toBeGreaterThan(batch.ranked[1].score);
    });

    it('throws typed ToolkitTitleLintError for missing toolkit, non-zero exit, invalid JSON, timeout, and bad input', async () => {
      // Missing toolkit -> 503
      await expect(
        lintTitlePackage({ title: 'Hello' }, { isAvailable: () => false }),
      ).rejects.toMatchObject({ code: 'TOOLKIT_NOT_INSTALLED', httpStatus: 503 });

      // Empty input -> 400
      await expect(
        lintTitlePackage({ titles: ['   '] }, { isAvailable: () => true }),
      ).rejects.toMatchObject({ code: 'INVALID_TITLE_INPUT', httpStatus: 400 });

      // Non-zero exit -> 502
      const failRunner = vi.fn<typeof runToolkitTool>(async () => ({
        exitCode: 2,
        stdout: '',
        stderr: 'boom',
        timedOut: false,
        json: null,
      }));
      await expect(
        lintTitlePackage({ title: 'Hello' }, { isAvailable: () => true, runner: failRunner }),
      ).rejects.toMatchObject({ code: 'TOOLKIT_EXECUTION_ERROR', httpStatus: 502, exitCode: 2 });

      // Invalid JSON stdout -> 502
      const badJsonRunner = vi.fn<typeof runToolkitTool>(async () => ({
        exitCode: 0,
        stdout: 'not json at all',
        stderr: '',
        timedOut: false,
        json: null,
      }));
      await expect(
        lintTitlePackage({ title: 'Hello' }, { isAvailable: () => true, runner: badJsonRunner }),
      ).rejects.toMatchObject({ code: 'TOOLKIT_INVALID_OUTPUT', httpStatus: 502 });

      // Timeout -> 504
      const timeoutRunner = vi.fn<typeof runToolkitTool>(async () => ({
        exitCode: null,
        stdout: '',
        stderr: '',
        timedOut: true,
        json: null,
      }));
      await expect(
        lintTitlePackage({ title: 'Hello' }, { isAvailable: () => true, runner: timeoutRunner }),
      ).rejects.toMatchObject({ code: 'TOOLKIT_TIMEOUT', httpStatus: 504 });
    });
  });

  describe('mergeTitleLintIntoSection', () => {
    it('adds lint per candidate additively and picks recommendedTitle by title.py score first, AI rank as tie-break', () => {
      const ai = makeSampleAiResult();
      const merged = mergeTitleLintIntoSection(ai, {
        score: 92,
        chars: 33,
        issues: [],
        good: ['Contains number'],
        ranked: [
          {
            title: 'Cut Editing Time 50% With 3 Steps',
            chars: 33,
            score: 92,
            issues: [],
            good: ['Contains number'],
          },
          {
            title: 'How to Edit Videos Faster',
            chars: 25,
            score: 70,
            issues: [{ key: 'no_number', message: 'Missing number.' }],
            good: ['Fits desktop limit.'],
          },
        ],
      });

      // Every existing AI field preserved
      expect(merged.disclaimer).toBe(ai.disclaimer);
      expect(merged.alternativeTitles).toEqual(ai.alternativeTitles);
      expect(merged.candidates[0].overallScore).toBe(84);
      expect(merged.candidates[0].lint?.score).toBe(70);
      expect(merged.candidates[1].lint?.score).toBe(92);
      // Recommended title switched to highest title.py score
      expect(merged.recommendedTitle).toBe('Cut Editing Time 50% With 3 Steps');
      expect(merged.toolkitLint?.available).toBe(true);

      // Tie-break test: equal title.py scores keep AI's recommendedTitle
      const tied = mergeTitleLintIntoSection(ai, {
        score: 85,
        chars: 25,
        issues: [],
        good: ['Good'],
        ranked: [
          { title: 'Cut Editing Time 50% With 3 Steps', chars: 33, score: 85, issues: [], good: ['Good'] },
          { title: 'How to Edit Videos Faster', chars: 25, score: 85, issues: [], good: ['Good'] },
        ],
      });
      expect(tied.recommendedTitle).toBe('How to Edit Videos Faster');
    });
  });

  describe('POST /api/v1/toolkit/title-lint', () => {
    it('enforces auth, validates input, maps missing toolkit to 503, and logs metadata only', async () => {
      const root = await createTempPackageToolkit();
      const core = createInMemoryCoreAuthHarness('ws_title_lint');
      const app = createApiApp({
        authRepo: core.authRepo,
        workspaceRepo: core.workspaceRepo,
        auditRepo: core.auditRepo,
        toolkitDeps: { root },
      });

      // Unauthenticated -> 401
      expect((await request(app).post('/api/v1/toolkit/title-lint').send({ title: 'Hi' })).status).toBe(401);

      const token = await bootstrapOwner(app);

      // Invalid body -> 400
      expect(
        (
          await request(app)
            .post('/api/v1/toolkit/title-lint')
            .set('Authorization', `Bearer ${token}`)
            .send({})
        ).status,
      ).toBe(400);

      // Valid single lint with secret title/thumb -> 200, metadata-only audit
      const secretTitle = 'SECRET_TITLE_XYZ_991';
      const secretThumb = 'SECRET_THUMB_ABC_772';
      const okRes = await request(app)
        .post('/api/v1/toolkit/title-lint')
        .set('Authorization', `Bearer ${token}`)
        .send({ title: `${secretTitle} 5 Tips`, thumb: secretThumb });

      expect(okRes.status).toBe(200);
      expect(okRes.body.data.score).toBeGreaterThan(0);
      expect(Array.isArray(okRes.body.data.issues)).toBe(true);
      expect(Array.isArray(okRes.body.data.good)).toBe(true);

      const auditEntry = core.auditLogs.find((e) => e.action === 'toolkit.title_linted');
      expect(auditEntry).toBeDefined();
      expect(auditEntry?.details).toMatchObject({ toolId: 'yt-package', mode: 'single', titleCount: 1 });
      const serialized = JSON.stringify(auditEntry);
      expect(serialized).not.toContain(secretTitle);
      expect(serialized).not.toContain(secretThumb);

      // Missing toolkit -> 503
      const missingApp = createApiApp({
        authRepo: core.authRepo,
        workspaceRepo: core.workspaceRepo,
        auditRepo: core.auditRepo,
        toolkitDeps: { root: path.join(os.tmpdir(), 'nds-missing-toolkit-title-lint') },
      });
      const missingToken = await request(missingApp)
        .post('/api/v1/auth/login')
        .send({ email: 'owner@nds.local', password: 'StrongPassword!123' });
      const missingRes = await request(missingApp)
        .post('/api/v1/toolkit/title-lint')
        .set('Authorization', `Bearer ${missingToken.body.data.token}`)
        .send({ title: 'Test title' });
      expect(missingRes.status).toBe(503);
      expect(missingRes.body.error.code).toBe('TOOLKIT_NOT_INSTALLED');
    });
  });

  describe('Bilingual Translations', () => {
    it('defines EN and AR copy for title lint UI labels and fallback banner', () => {
      for (const locale of ['en', 'ar'] as const) {
        const tt = TRANSLATIONS[locale].aiContent.titleThumbLab;
        expect(tt.lintTitlesBtn).toBeTruthy();
        expect(tt.lintResultsTitle).toBeTruthy();
        expect(tt.lintIssuesTitle).toBeTruthy();
        expect(tt.lintGoodTitle).toBeTruthy();
        expect(tt.lintUnavailableTitle).toBeTruthy();
        expect(tt.lintUnavailableHint).toBeTruthy();
      }
    });
  });
});
