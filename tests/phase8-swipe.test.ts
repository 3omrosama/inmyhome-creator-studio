import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiOrchestrator } from '../server/ai/orchestrator.ts';
import { createApiApp } from '../server/app.ts';
import { CompetitorService } from '../server/intelligence/competitor.service.ts';
import { resetLocalRateLimitBuckets } from '../server/redis/client.ts';
import type { CompetitorRepository } from '../server/repositories/competitor.repository.ts';
import type { YouTubeRepository } from '../server/repositories/youtube.repository.ts';
import { EXPECTED_TOOLKIT_SCRIPTS } from '../server/toolkit/toolkit.paths.ts';
import { TOOLKIT_TOOLS } from '../server/toolkit/toolkit.registry.ts';
import { runToolkitTool } from '../server/toolkit/toolkit.runner.ts';
import { clearToolkitSkillsCache } from '../server/toolkit/toolkit.skills.ts';
import {
  analyzeSwipeVideos,
  MAX_SWIPE_VIDEOS,
  parseSwipeJson,
  ToolkitSwipeError,
  validateSwipeMin,
  validateSwipeVideosInput,
} from '../server/toolkit/toolkit.swipe.ts';
import { TRANSLATIONS } from '../src/i18n/translations.ts';
import {
  createInMemoryAiRepository,
  createInMemoryContentDraftRepository,
  createInMemoryCoreAuthHarness,
  createMockAiAdapter,
} from './helpers/in-memory-phase3-repo.ts';

const tempDirs: string[] = [];

const SAMPLE_VIDEOS = [
  {
    channel: 'Alpha Lab',
    title: 'Standard Update Video 1',
    views: 10000,
    url: 'https://www.youtube.com/watch?v=alpha1',
    duration: 480,
  },
  {
    channel: 'Alpha Lab',
    title: 'Standard Update Video 2',
    views: 12000,
    url: 'https://www.youtube.com/watch?v=alpha2',
    duration: 500,
  },
  {
    channel: 'Alpha Lab',
    title: 'Standard Update Video 3',
    views: 11000,
    url: 'https://www.youtube.com/watch?v=alpha3',
    duration: 510,
  },
  {
    channel: 'Alpha Lab',
    title: 'How I Built a Studio in 24 Hours',
    views: 55000,
    url: 'https://www.youtube.com/watch?v=alpha4',
    duration: 613,
  },
  {
    channel: 'Thin Channel',
    title: 'Only Video One',
    views: 90000,
    url: 'https://www.youtube.com/watch?v=thin1',
    duration: 300,
  },
  {
    channel: 'Thin Channel',
    title: 'Only Video Two',
    views: 10000,
    url: 'https://www.youtube.com/watch?v=thin2',
    duration: 310,
  },
];

const FIXTURE_HOOKS_JSON = {
  formulas: [
    { name: 'how_i_built', pattern: 'how i built' },
    { name: 'stop_doing', pattern: 'stop doing' },
  ],
};

const FIXTURE_SWIPE_PY = `#!/usr/bin/env python3
import argparse
import json
import os
import statistics
import sys
from collections import defaultdict

def classify(title, hooks_path):
    t = title.lower()
    if os.path.exists(hooks_path):
        with open(hooks_path, "r", encoding="utf-8") as f:
            data = json.load(f)
        for item in data.get("formulas", []):
            if item.get("pattern", "").lower() in t:
                return item.get("name")
    return "unclassified"

def main():
    p = argparse.ArgumentParser()
    p.add_argument("file")
    p.add_argument("--min", type=float, default=1.5)
    p.add_argument("--json", action="store_true")
    args = p.parse_args()

    with open(args.file, "r", encoding="utf-8") as f:
        videos = json.load(f)

    if not isinstance(videos, list):
        sys.stderr.write("Expected JSON array\\n")
        sys.exit(2)

    by_channel = defaultdict(list)
    for v in videos:
        by_channel[v["channel"]].append(v)

    hooks_path = os.path.normpath(os.path.join(os.path.dirname(__file__), "..", "yt-script", "hooks.json"))
    outliers = []
    skipped = []

    for ch, items in by_channel.items():
        if len(items) < 4:
            skipped.append([ch, len(items)])
            continue
        med = statistics.median([float(x["views"]) for x in items])
        if med <= 0:
            continue
        for x in items:
            mult = float(x["views"]) / med
            if mult >= args.min:
                outliers.append({
                    "channel": ch,
                    "title": x["title"],
                    "views": x["views"],
                    "median": round(med, 1),
                    "multiple": round(mult, 2),
                    "formula": classify(x["title"], hooks_path),
                    "url": x.get("url"),
                })

    outliers.sort(key=lambda o: o["multiple"], reverse=True)
    print(json.dumps({"outliers": outliers, "skipped_thin_channels": skipped}))

if __name__ == "__main__":
    main()
`;

async function createTempViralToolkit(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nds-yt-viral-'));
  for (const rel of EXPECTED_TOOLKIT_SCRIPTS) {
    const full = path.join(root, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    if (rel === 'skills/yt-viral/swipe.py') {
      await fs.writeFile(full, FIXTURE_SWIPE_PY, { encoding: 'utf8', mode: 0o755 });
    } else {
      await fs.writeFile(full, '#!/usr/bin/env python3\n', { encoding: 'utf8', mode: 0o644 });
    }
  }
  await fs.writeFile(
    path.join(root, 'skills', 'yt-script', 'hooks.json'),
    JSON.stringify(FIXTURE_HOOKS_JSON),
    'utf8',
  );
  await fs.writeFile(
    path.join(root, 'skills', 'yt-viral', 'SKILL.md'),
    '---\nname: yt-viral\ndescription: Viral outlier finder\n---\nPrompt body\n',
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

describe('Phase 8 Part 8 — yt-viral Swipe Outlier Integration', () => {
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

  describe('registry contract', () => {
    it('enables --json and .json file input for yt-viral', () => {
      const tool = TOOLKIT_TOOLS.find((t) => t.id === 'yt-viral') ?? null;
      expect(tool).not.toBeNull();
      expect(tool?.supportsJson).toBe(true);
      expect(tool?.acceptedExtensions).toEqual(['.json']);
      expect(tool?.flags.some((f) => f.key === 'json' && f.cliFlag === '--json')).toBe(true);
      expect(tool?.flags.some((f) => f.key === 'min' && f.cliFlag === '--min')).toBe(true);
    });
  });

  describe('validateSwipeVideosInput & validateSwipeMin', () => {
    it('accepts valid video lists and strips unsafe non-http(s) URLs', () => {
      const validated = validateSwipeVideosInput([
        {
          channel: 'Alpha Lab',
          title: 'Safe link video',
          views: 12000,
          url: 'https://youtube.com/watch?v=abc',
          duration: 300,
        },
        {
          channel: 'Alpha Lab',
          title: 'Unsafe link video',
          views: 8000,
          url: 'javascript:alert(1)',
        },
      ]);

      expect(validated.videos).toHaveLength(2);
      expect(validated.videos[0].url).toBe('https://youtube.com/watch?v=abc');
      expect(validated.videos[1].url).toBeUndefined();
      expect(validateSwipeMin(undefined)).toBe(1.5);
      expect(validateSwipeMin(2.5)).toBe(2.5);
    });

    it('rejects empty, over-500, malformed entries, and out-of-range min with 400', () => {
      expect(() => validateSwipeVideosInput('not-an-array')).toThrow(ToolkitSwipeError);
      expect(() => validateSwipeVideosInput([])).toThrow(ToolkitSwipeError);
      expect(() =>
        validateSwipeVideosInput([{ channel: '', title: 'T', views: 100 }]),
      ).toThrow(ToolkitSwipeError);
      expect(() =>
        validateSwipeVideosInput([{ channel: 'C', title: '', views: 100 }]),
      ).toThrow(ToolkitSwipeError);
      expect(() =>
        validateSwipeVideosInput([{ channel: 'C', title: 'T', views: -5 }]),
      ).toThrow(ToolkitSwipeError);
      expect(() => validateSwipeMin(0)).toThrow(ToolkitSwipeError);

      const overCap = Array.from({ length: MAX_SWIPE_VIDEOS + 1 }, (_, i) => ({
        channel: 'C',
        title: `Video ${i}`,
        views: 1000,
      }));
      try {
        validateSwipeVideosInput(overCap);
        throw new Error('Should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ToolkitSwipeError);
        expect((err as ToolkitSwipeError).code).toBe('INVALID_SWIPE_INPUT');
        expect((err as ToolkitSwipeError).httpStatus).toBe(400);
      }
    });
  });

  describe('parseSwipeJson', () => {
    it('parses valid snake_case and camelCase swipe output', () => {
      const snake = parseSwipeJson({
        outliers: [
          {
            channel: 'Alpha Lab',
            title: 'How I Built It',
            views: 55000,
            median: 11500,
            multiple: 4.78,
            formula: 'how_i_built',
            url: 'https://www.youtube.com/watch?v=alpha4',
          },
        ],
        skipped_thin_channels: [['Thin Channel', 2]],
      });
      expect(snake.outliers).toHaveLength(1);
      expect(snake.outliers[0].multiple).toBe(4.78);
      expect(snake.outliers[0].formula).toBe('how_i_built');
      expect(snake.skippedThinChannels).toEqual([{ channel: 'Thin Channel', count: 2 }]);

      const camel = parseSwipeJson({
        outliers: [],
        skippedThinChannels: [{ channel: 'Tiny Ch', count: 3 }],
      });
      expect(camel.outliers).toEqual([]);
      expect(camel.skippedThinChannels).toEqual([{ channel: 'Tiny Ch', count: 3 }]);
    });

    it('throws TOOLKIT_INVALID_OUTPUT on invalid JSON shapes', () => {
      expect(() => parseSwipeJson(null)).toThrow(ToolkitSwipeError);
      expect(() => parseSwipeJson([])).toThrow(ToolkitSwipeError);
      try {
        parseSwipeJson({ outliers: 'nope' });
        throw new Error('Should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ToolkitSwipeError);
        expect((err as ToolkitSwipeError).code).toBe('TOOLKIT_INVALID_OUTPUT');
        expect((err as ToolkitSwipeError).httpStatus).toBe(502);
      }
    });
  });

  describe('analyzeSwipeVideos', () => {
    it('executes a real python3 swipe.py fixture script through runToolkitTool with >= 4 videos per channel', async () => {
      const root = await createTempViralToolkit();
      const result = await analyzeSwipeVideos(
        { videos: SAMPLE_VIDEOS, min: 1.5 },
        { root },
      );

      expect(result.videoCount).toBe(6);
      expect(result.minMultiple).toBe(1.5);
      expect(result.outliers).toHaveLength(1);
      expect(result.outliers[0].channel).toBe('Alpha Lab');
      expect(result.outliers[0].title).toBe('How I Built a Studio in 24 Hours');
      expect(result.outliers[0].formula).toBe('how_i_built');
      expect(result.outliers[0].multiple).toBeGreaterThan(4);
      expect(result.skippedThinChannels).toEqual([{ channel: 'Thin Channel', count: 2 }]);
    });

    it('throws typed ToolkitSwipeError for missing toolkit, non-zero exit, invalid JSON, and timeout', async () => {
      await expect(
        analyzeSwipeVideos({ videos: SAMPLE_VIDEOS }, { isAvailable: () => false }),
      ).rejects.toMatchObject({ code: 'TOOLKIT_NOT_INSTALLED', httpStatus: 503 });

      const failRunner = vi.fn<typeof runToolkitTool>(async () => ({
        exitCode: 2,
        stdout: '',
        stderr: 'boom',
        timedOut: false,
        json: null,
      }));
      await expect(
        analyzeSwipeVideos({ videos: SAMPLE_VIDEOS }, { isAvailable: () => true, runner: failRunner }),
      ).rejects.toMatchObject({ code: 'TOOLKIT_EXECUTION_ERROR', httpStatus: 502, exitCode: 2 });

      const badJsonRunner = vi.fn<typeof runToolkitTool>(async () => ({
        exitCode: 0,
        stdout: 'not json',
        stderr: '',
        timedOut: false,
        json: null,
      }));
      await expect(
        analyzeSwipeVideos({ videos: SAMPLE_VIDEOS }, { isAvailable: () => true, runner: badJsonRunner }),
      ).rejects.toMatchObject({ code: 'TOOLKIT_INVALID_OUTPUT', httpStatus: 502 });

      const timeoutRunner = vi.fn<typeof runToolkitTool>(async () => ({
        exitCode: null,
        stdout: '',
        stderr: '',
        timedOut: true,
        json: null,
      }));
      await expect(
        analyzeSwipeVideos({ videos: SAMPLE_VIDEOS }, { isAvailable: () => true, runner: timeoutRunner }),
      ).rejects.toMatchObject({ code: 'TOOLKIT_TIMEOUT', httpStatus: 504 });
    });
  });

  describe('CompetitorService.analyzeSwipeWithToolkit', () => {
    it('returns ranked outliers and skipped thin channels while logging metadata only', async () => {
      const root = await createTempViralToolkit();
      const core = createInMemoryCoreAuthHarness('ws_swipe_svc');
      const aiStore = createInMemoryAiRepository('ws_swipe_svc');
      const draftStore = createInMemoryContentDraftRepository();
      const orchestrator = new AiOrchestrator({
        aiRepo: aiStore.repo,
        workspaceRepo: core.workspaceRepo,
        adapters: [createMockAiAdapter({ providerId: 'gemini', configured: true })],
      });

      const service = new CompetitorService({
        competitorRepo: {} as CompetitorRepository,
        youtubeRepo: {} as YouTubeRepository,
        orchestrator,
        draftRepo: draftStore.repo,
        auditRepo: core.auditRepo,
        toolkitRoot: root,
      });

      const secretTitle = 'How I Built SECRET_SWIPE_TITLE_774';
      const videos = SAMPLE_VIDEOS.map((v, idx) =>
        idx === 3 ? { ...v, title: secretTitle } : v,
      );

      const res = await service.analyzeSwipeWithToolkit({
        workspaceId: 'ws_swipe_svc',
        userId: 'u_1',
        userEmail: 'owner@nds.local',
        ipAddress: '127.0.0.1',
        videos,
        min: 1.5,
      });

      expect(res.outliers).toHaveLength(1);
      expect(res.outliers[0].title).toBe(secretTitle);
      expect(res.skippedThinChannels).toEqual([{ channel: 'Thin Channel', count: 2 }]);
      expect(res.videoCount).toBe(6);

      const auditEntry = core.auditLogs.find(
        (e) => e.action === 'intelligence.competitor_swipe_analyzed',
      );
      expect(auditEntry).toBeDefined();
      expect(auditEntry?.details).toMatchObject({
        toolId: 'yt-viral',
        videoCount: 6,
        outlierCount: 1,
        skippedChannelCount: 1,
        minMultiple: 1.5,
      });
      expect(JSON.stringify(auditEntry)).not.toContain(secretTitle);
      expect(JSON.stringify(auditEntry)).not.toContain('alpha4');
    });
  });

  describe('POST /api/v1/intelligence/competitor/swipe-toolkit', () => {
    it('enforces auth, validates input, maps missing toolkit to 503, and returns outliers on 200', async () => {
      const root = await createTempViralToolkit();
      const core = createInMemoryCoreAuthHarness('ws_swipe_route');
      const aiStore = createInMemoryAiRepository('ws_swipe_route');
      const draftStore = createInMemoryContentDraftRepository();
      const orchestrator = new AiOrchestrator({
        aiRepo: aiStore.repo,
        workspaceRepo: core.workspaceRepo,
        adapters: [createMockAiAdapter({ providerId: 'gemini', configured: true })],
      });

      const compService = new CompetitorService({
        competitorRepo: {} as CompetitorRepository,
        youtubeRepo: {} as YouTubeRepository,
        orchestrator,
        draftRepo: draftStore.repo,
        auditRepo: core.auditRepo,
        toolkitRoot: root,
      });

      const app = createApiApp({
        authRepo: core.authRepo,
        workspaceRepo: core.workspaceRepo,
        auditRepo: core.auditRepo,
        competitorService: compService,
      });

      expect(
        (
          await request(app)
            .post('/api/v1/intelligence/competitor/swipe-toolkit')
            .send({ videos: SAMPLE_VIDEOS })
        ).status,
      ).toBe(401);

      const token = await bootstrapOwner(app);

      // Empty array -> 400
      const emptyRes = await request(app)
        .post('/api/v1/intelligence/competitor/swipe-toolkit')
        .set('Authorization', `Bearer ${token}`)
        .send({ videos: [] });
      expect(emptyRes.status).toBe(400);
      expect(emptyRes.body.error.code).toBe('INVALID_SWIPE_INPUT');

      // Missing required field -> 400
      const badItemRes = await request(app)
        .post('/api/v1/intelligence/competitor/swipe-toolkit')
        .set('Authorization', `Bearer ${token}`)
        .send({ videos: [{ channel: 'A', title: 'No views' }] });
      expect(badItemRes.status).toBe(400);

      // Valid request -> 200
      const okRes = await request(app)
        .post('/api/v1/intelligence/competitor/swipe-toolkit')
        .set('Authorization', `Bearer ${token}`)
        .send({ videos: SAMPLE_VIDEOS, min: 1.5 });
      expect(okRes.status).toBe(200);
      expect(okRes.body.data.outliers).toHaveLength(1);
      expect(okRes.body.data.outliers[0].formula).toBe('how_i_built');
      expect(okRes.body.data.skippedThinChannels).toEqual([{ channel: 'Thin Channel', count: 2 }]);

      // Missing toolkit -> 503
      const missingService = new CompetitorService({
        competitorRepo: {} as CompetitorRepository,
        youtubeRepo: {} as YouTubeRepository,
        orchestrator,
        draftRepo: draftStore.repo,
        auditRepo: core.auditRepo,
        toolkitRoot: path.join(os.tmpdir(), 'nds-missing-toolkit-swipe'),
      });
      const missingApp = createApiApp({
        authRepo: core.authRepo,
        workspaceRepo: core.workspaceRepo,
        auditRepo: core.auditRepo,
        competitorService: missingService,
      });
      const loginRes = await request(missingApp)
        .post('/api/v1/auth/login')
        .send({ email: 'owner@nds.local', password: 'StrongPassword!123' });
      const missingRes = await request(missingApp)
        .post('/api/v1/intelligence/competitor/swipe-toolkit')
        .set('Authorization', `Bearer ${loginRes.body.data.token}`)
        .send({ videos: SAMPLE_VIDEOS });
      expect(missingRes.status).toBe(503);
      expect(missingRes.body.error.code).toBe('TOOLKIT_NOT_INSTALLED');
    });
  });

  describe('Bilingual Translations', () => {
    it('defines EN and AR copy for swipe outlier analyzer and fallback banner', () => {
      for (const locale of ['en', 'ar'] as const) {
        const cp = TRANSLATIONS[locale].phase4.competitors;
        expect(cp.tabSwipe).toBeTruthy();
        expect(cp.swipePanelTitle).toBeTruthy();
        expect(cp.swipeAnalyzeBtn).toBeTruthy();
        expect(cp.swipeOutliersTitle).toBeTruthy();
        expect(cp.swipeSkippedTitle).toBeTruthy();
        expect(cp.swipeToolkitUnavailableTitle).toBeTruthy();
        expect(cp.swipeToolkitUnavailableHint).toBeTruthy();
      }
    });
  });
});
