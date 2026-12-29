import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Phase4DataAvailability, YouTubeChannelConnectionStatus } from '@prisma/client';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiOrchestrator } from '../server/ai/orchestrator.ts';
import { AudienceRetentionService } from '../server/analytics/retention.service.ts';
import { createApiApp } from '../server/app.ts';
import { resetLocalRateLimitBuckets } from '../server/redis/client.ts';
import type {
  AnalyticsRepository,
  StoredRetentionReportRecord,
} from '../server/repositories/analytics.repository.ts';
import type {
  YouTubeChannelDto,
  YouTubeRepository,
  YouTubeVideoDto,
} from '../server/repositories/youtube.repository.ts';
import { EXPECTED_TOOLKIT_SCRIPTS } from '../server/toolkit/toolkit.paths.ts';
import { TOOLKIT_TOOLS } from '../server/toolkit/toolkit.registry.ts';
import {
  analyzeRetentionCsv,
  MAX_RETENTION_CSV_BYTES,
  parseRetentionCsvInput,
  parseRetentionJson,
  ToolkitRetentionError,
} from '../server/toolkit/toolkit.retention.ts';
import { runToolkitTool } from '../server/toolkit/toolkit.runner.ts';
import { clearToolkitSkillsCache } from '../server/toolkit/toolkit.skills.ts';
import { TRANSLATIONS } from '../src/i18n/translations.ts';
import {
  createInMemoryAiRepository,
  createInMemoryContentDraftRepository,
  createInMemoryCoreAuthHarness,
  createMockAiAdapter,
} from './helpers/in-memory-phase3-repo.ts';

const tempDirs: string[] = [];

const SAMPLE_STUDIO_CSV = [
  'Video position (%),Absolute audience retention (%)',
  '0,100.0',
  '10,72.5',
  '20,66.0',
  '30,63.5',
  '40,61.0',
  '50,48.0',
  '60,46.5',
  '70,45.0',
  '80,43.0',
  '90,41.5',
  '100,39.0',
].join('\n');

const FIXTURE_RETENTION_PY = `#!/usr/bin/env python3
import argparse
import csv
import json
import sys

def main():
    p = argparse.ArgumentParser()
    p.add_argument("file")
    p.add_argument("--duration", type=int, default=None)
    p.add_argument("--json", action="store_true")
    args = p.parse_args()

    points = []
    with open(args.file, "r", encoding="utf-8-sig") as f:
        reader = csv.reader(f)
        for idx, row in enumerate(reader):
            if len(row) < 2:
                continue
            try:
                pos = float(row[0].strip().rstrip("%"))
                watch = float(row[1].strip().rstrip("%"))
                points.append((pos, watch))
            except ValueError:
                if idx == 0:
                    continue

    if len(points) < 8:
        sys.stderr.write("Need at least 8 data points\\n")
        sys.exit(2)

    hook_leak = round(points[0][1] - points[1][1], 2)
    cliffs = []
    for i in range(1, len(points)):
        prev_pos, prev_w = points[i - 1]
        cur_pos, cur_w = points[i]
        lost = round(prev_w - cur_w, 2)
        if lost >= 5.0:
            at_sec = round((cur_pos / 100.0) * args.duration) if args.duration else None
            cliffs.append({
                "from": prev_pos,
                "to": cur_pos,
                "lost": lost,
                "at_seconds": at_sec,
            })

    mid_start = len(points) // 4
    mid_end = max(mid_start + 1, (len(points) * 3) // 4)
    mid_span = max(1.0, points[mid_end][0] - points[mid_start][0])
    slide = round((points[mid_start][1] - points[mid_end][1]) / mid_span, 3)

    payload = {
        "hook_leak": hook_leak,
        "cliffs": cliffs,
        "slide": slide,
        "points": [{"position": pos, "watch_pct": watch} for pos, watch in points],
    }
    print(json.dumps(payload))

if __name__ == "__main__":
    main()
`;

async function createTempRetentionToolkit(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nds-yt-ret-'));
  for (const rel of EXPECTED_TOOLKIT_SCRIPTS) {
    const full = path.join(root, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    if (rel === 'skills/yt-retention/retention.py') {
      await fs.writeFile(full, FIXTURE_RETENTION_PY, { encoding: 'utf8', mode: 0o755 });
    } else {
      await fs.writeFile(full, '#!/usr/bin/env python3\n', { encoding: 'utf8', mode: 0o644 });
    }
  }
  await fs.writeFile(
    path.join(root, 'skills', 'yt-retention', 'SKILL.md'),
    '---\nname: yt-retention\ndescription: Audience retention analyzer\n---\nPrompt body\n',
    'utf8',
  );
  tempDirs.push(root);
  return root;
}

function makeChannel(workspaceId: string): YouTubeChannelDto {
  const now = new Date().toISOString();
  return {
    id: 'ch_ret_1',
    workspaceId,
    accountId: 'acc_ret_1',
    accountEmail: 'creator@example.com',
    accountStatus: 'ACTIVE',
    tokenExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
    grantedScopes: ['https://www.googleapis.com/auth/yt-analytics.readonly'],
    youtubeChannelId: 'UC9999999999999999999999',
    title: 'NDS Retention Channel',
    description: 'Channel description',
    handle: '@ndsret',
    customUrl: '@ndsret',
    thumbnailUrl: null,
    publishedAt: '2024-01-01T00:00:00.000Z',
    country: 'US',
    uploadsPlaylistId: 'UU9999999999999999999999',
    subscriberCount: 20000,
    subscriberCountExact: '20000',
    hiddenSubscriberCount: false,
    videoCount: 50,
    viewCount: 600000,
    viewCountExact: '600000',
    connectionStatus: YouTubeChannelConnectionStatus.CONNECTED,
    connectedAt: now,
    disconnectedAt: null,
    lastSyncedAt: now,
    lastSuccessfulSyncAt: now,
    lastSyncErrorCode: null,
    analyticsSyncedAt: now,
    commentsSyncedAt: now,
    updatedAt: now,
  };
}

function makeVideo(workspaceId: string): YouTubeVideoDto {
  const now = new Date().toISOString();
  return {
    id: 'vid_ret_1',
    workspaceId,
    channelId: 'ch_ret_1',
    youtubeVideoId: 'retVid00001',
    title: 'Deep Dive: Retention Fixes',
    description: 'Analyzing audience retention cliffs.',
    thumbnailUrl: null,
    publishedAt: '2026-10-01T00:00:00.000Z',
    durationIso: 'PT10M0S',
    durationSec: 600,
    categoryId: '28',
    tags: ['retention'],
    privacyStatus: 'public',
    viewCount: 15000,
    likeCount: 900,
    commentCount: 60,
    availabilityStatus: 'AVAILABLE',
    lastSyncedAt: now,
    updatedAt: now,
  };
}

function createInMemoryRetentionHarness(workspaceId: string) {
  const channel = makeChannel(workspaceId);
  const video = makeVideo(workspaceId);
  const reports = new Map<string, StoredRetentionReportRecord>();

  const existingReport: StoredRetentionReportRecord = {
    id: 'rep_1',
    workspaceId,
    channelId: channel.id,
    videoId: video.id,
    audienceType: 'ORGANIC',
    availabilityStatus: 'AVAILABLE',
    startDate: '2026-10-01',
    endDate: '2026-10-31',
    pointCount: 3,
    introRetentionRatio: 0.72,
    medianWatchRatio: 0.54,
    endRetentionRatio: 0.38,
    steepestDropRatio: 0.25,
    steepestDropDelta: -0.14,
    toolkitAnalysisJson: null,
    lastErrorCode: null,
    lastErrorMessageSafe: null,
    syncedAt: '2026-11-01T00:00:00.000Z',
    points: [
      { elapsedVideoTimeRatio: 0.0, audienceWatchRatio: 1.0, relativeRetentionPerformance: 0.6 },
      { elapsedVideoTimeRatio: 0.5, audienceWatchRatio: 0.54, relativeRetentionPerformance: 0.55 },
      { elapsedVideoTimeRatio: 1.0, audienceWatchRatio: 0.38, relativeRetentionPerformance: 0.5 },
    ],
  };
  reports.set(`${video.id}:ORGANIC`, existingReport);

  const youtubeRepo = {
    async listChannels(ws: string) {
      return ws === workspaceId ? [channel] : [];
    },
    async getChannelById(ws: string, id: string) {
      return ws === workspaceId && id === channel.id ? channel : null;
    },
    async getVideoById(ws: string, id: string) {
      return ws === workspaceId && id === video.id ? video : null;
    },
  } as unknown as YouTubeRepository;

  const analyticsRepo = {
    async getRetentionReport(ws: string, videoId: string, audienceType = 'ORGANIC') {
      if (ws !== workspaceId) return null;
      return reports.get(`${videoId}:${audienceType}`) ?? null;
    },
    async upsertRetentionReport(input: {
      workspaceId: string;
      channelId: string;
      videoId: string;
      audienceType?: string;
      availabilityStatus: Phase4DataAvailability;
      startDate?: string | null;
      endDate?: string | null;
      introRetentionRatio?: number | null;
      medianWatchRatio?: number | null;
      endRetentionRatio?: number | null;
      steepestDropRatio?: number | null;
      steepestDropDelta?: number | null;
      toolkitAnalysisJson?: StoredRetentionReportRecord['toolkitAnalysisJson'];
      lastErrorCode?: string | null;
      lastErrorMessageSafe?: string | null;
      points?: StoredRetentionReportRecord['points'];
    }) {
      const audienceType = input.audienceType ?? 'ORGANIC';
      const key = `${input.videoId}:${audienceType}`;
      const prev = reports.get(key);
      const nextPoints = input.points !== undefined ? input.points : (prev?.points ?? []);
      const next: StoredRetentionReportRecord = {
        id: prev?.id ?? 'rep_new',
        workspaceId: input.workspaceId,
        channelId: input.channelId,
        videoId: input.videoId,
        audienceType,
        availabilityStatus: input.availabilityStatus,
        startDate: input.startDate ?? null,
        endDate: input.endDate ?? null,
        pointCount: input.points !== undefined ? nextPoints.length : (prev?.pointCount ?? 0),
        introRetentionRatio: input.introRetentionRatio ?? null,
        medianWatchRatio: input.medianWatchRatio ?? null,
        endRetentionRatio: input.endRetentionRatio ?? null,
        steepestDropRatio: input.steepestDropRatio ?? null,
        steepestDropDelta: input.steepestDropDelta ?? null,
        toolkitAnalysisJson:
          input.toolkitAnalysisJson !== undefined
            ? input.toolkitAnalysisJson
            : (prev?.toolkitAnalysisJson ?? null),
        lastErrorCode: input.lastErrorCode ?? null,
        lastErrorMessageSafe: input.lastErrorMessageSafe ?? null,
        syncedAt: new Date().toISOString(),
        points: nextPoints,
      };
      reports.set(key, next);
      return next;
    },
  } as unknown as AnalyticsRepository;

  return { channel, video, youtubeRepo, analyticsRepo, reports };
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

describe('Phase 8 Part 7 — yt-retention Audience Retention CSV Integration', () => {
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
    it('intentionally excludes --transcript from yt-retention allowed flags', () => {
      const tool = TOOLKIT_TOOLS.find((t) => t.id === 'yt-retention') ?? null;
      expect(tool).not.toBeNull();
      expect(tool?.acceptedExtensions).toEqual(['.csv']);
      expect(tool?.flags.some((f) => f.key === 'transcript' || f.cliFlag === '--transcript')).toBe(
        false,
      );
    });
  });

  describe('parseRetentionCsvInput', () => {
    it('accepts valid CSV with or without a header row', () => {
      expect(parseRetentionCsvInput(SAMPLE_STUDIO_CSV).rowCount).toBe(11);
      const noHeader = SAMPLE_STUDIO_CSV.split('\n').slice(1).join('\n');
      expect(parseRetentionCsvInput(noHeader).rowCount).toBe(11);
    });

    it('rejects empty, malformed, oversized (> 1 MB), and < 8 data point CSVs with 400', () => {
      expect(() => parseRetentionCsvInput('')).toThrow(ToolkitRetentionError);
      expect(() => parseRetentionCsvInput('only_one_column\n1\n2\n3')).toThrow(ToolkitRetentionError);
      expect(() => parseRetentionCsvInput('pos,watch\nabc,def\nghi,jkl')).toThrow(
        ToolkitRetentionError,
      );

      const tooFew = [
        'pos,watch',
        '0,100',
        '10,80',
        '20,70',
        '30,65',
        '40,60',
        '50,55',
        '60,50',
      ].join('\n');
      try {
        parseRetentionCsvInput(tooFew);
        throw new Error('Should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ToolkitRetentionError);
        expect((err as ToolkitRetentionError).code).toBe('INVALID_RETENTION_CSV');
        expect((err as ToolkitRetentionError).httpStatus).toBe(400);
      }

      const oversized = 'pos,watch\n' + '10,50\n'.repeat(Math.ceil(MAX_RETENTION_CSV_BYTES / 5));
      try {
        parseRetentionCsvInput(oversized);
        throw new Error('Should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ToolkitRetentionError);
        expect((err as ToolkitRetentionError).code).toBe('INVALID_RETENTION_CSV');
        expect((err as ToolkitRetentionError).httpStatus).toBe(400);
      }
    });
  });

  describe('parseRetentionJson', () => {
    it('parses both snake_case and camelCase JSON shapes', () => {
      const snake = parseRetentionJson({
        hook_leak: 27.5,
        cliffs: [{ from: 40, to: 50, lost: 13.0, at_seconds: 300 }],
        slide_rate: 0.42,
        points: [
          { position: 0, watch_pct: 100 },
          { position: 50, watch_pct: 48 },
        ],
      });
      expect(snake.hookLeak).toBe(27.5);
      expect(snake.cliffs).toEqual([{ from: 40, to: 50, lost: 13, atSeconds: 300 }]);
      expect(snake.slide).toBe(0.42);
      expect(snake.points).toHaveLength(2);

      const camel = parseRetentionJson({
        hookLeak: 18.2,
        cliffs: [{ from: 10, to: 20, lost: 7.5, atSeconds: 120 }],
        slide: 0.25,
        points: [[0, 100], [100, 40]],
      });
      expect(camel.hookLeak).toBe(18.2);
      expect(camel.cliffs).toEqual([{ from: 10, to: 20, lost: 7.5, atSeconds: 120 }]);
      expect(camel.slide).toBe(0.25);
      expect(camel.points).toEqual([
        { position: 0, watchPct: 100 },
        { position: 100, watchPct: 40 },
      ]);
    });

    it('throws TOOLKIT_INVALID_OUTPUT for invalid or unexpected payloads', () => {
      expect(() => parseRetentionJson(null)).toThrow(ToolkitRetentionError);
      expect(() => parseRetentionJson([])).toThrow(ToolkitRetentionError);
      try {
        parseRetentionJson({ unrelated: true });
        throw new Error('Should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ToolkitRetentionError);
        expect((err as ToolkitRetentionError).code).toBe('TOOLKIT_INVALID_OUTPUT');
        expect((err as ToolkitRetentionError).httpStatus).toBe(502);
      }
    });
  });

  describe('analyzeRetentionCsv', () => {
    it('executes a real python3 retention.py fixture script through runToolkitTool with a .csv temp file', async () => {
      const root = await createTempRetentionToolkit();
      const result = await analyzeRetentionCsv(
        { csv: SAMPLE_STUDIO_CSV, duration: 600 },
        { root },
      );

      expect(result.hookLeak).toBe(27.5);
      expect(result.points).toHaveLength(11);
      expect(result.cliffs.some((c) => c.from === 40 && c.to === 50 && c.lost === 13 && c.atSeconds === 300)).toBe(true);
      expect(typeof result.slide).toBe('number');
    });

    it('throws typed ToolkitRetentionError for missing toolkit, bad duration, non-zero exit, invalid JSON, and timeout', async () => {
      await expect(
        analyzeRetentionCsv({ csv: SAMPLE_STUDIO_CSV }, { isAvailable: () => false }),
      ).rejects.toMatchObject({ code: 'TOOLKIT_NOT_INSTALLED', httpStatus: 503 });

      await expect(
        analyzeRetentionCsv({ csv: SAMPLE_STUDIO_CSV, duration: 0 }, { isAvailable: () => true }),
      ).rejects.toMatchObject({ code: 'INVALID_DURATION', httpStatus: 400 });

      const failRunner = vi.fn<typeof runToolkitTool>(async () => ({
        exitCode: 2,
        stdout: '',
        stderr: 'parse failure',
        timedOut: false,
        json: null,
      }));
      await expect(
        analyzeRetentionCsv({ csv: SAMPLE_STUDIO_CSV }, { isAvailable: () => true, runner: failRunner }),
      ).rejects.toMatchObject({ code: 'TOOLKIT_EXECUTION_ERROR', httpStatus: 502, exitCode: 2 });

      const badJsonRunner = vi.fn<typeof runToolkitTool>(async () => ({
        exitCode: 0,
        stdout: 'not json',
        stderr: '',
        timedOut: false,
        json: null,
      }));
      await expect(
        analyzeRetentionCsv({ csv: SAMPLE_STUDIO_CSV }, { isAvailable: () => true, runner: badJsonRunner }),
      ).rejects.toMatchObject({ code: 'TOOLKIT_INVALID_OUTPUT', httpStatus: 502 });

      const timeoutRunner = vi.fn<typeof runToolkitTool>(async () => ({
        exitCode: null,
        stdout: '',
        stderr: '',
        timedOut: true,
        json: null,
      }));
      await expect(
        analyzeRetentionCsv({ csv: SAMPLE_STUDIO_CSV }, { isAvailable: () => true, runner: timeoutRunner }),
      ).rejects.toMatchObject({ code: 'TOOLKIT_TIMEOUT', httpStatus: 504 });
    });
  });

  describe('AudienceRetentionService additive merge & metadata-only audit', () => {
    it('stores toolkitAnalysis alongside existing retention curve without losing points or pointCount', async () => {
      const root = await createTempRetentionToolkit();
      const core = createInMemoryCoreAuthHarness('ws_ret_svc');
      const harness = createInMemoryRetentionHarness('ws_ret_svc');
      const aiStore = createInMemoryAiRepository('ws_ret_svc');
      const draftStore = createInMemoryContentDraftRepository();
      const orchestrator = new AiOrchestrator({
        aiRepo: aiStore.repo,
        workspaceRepo: core.workspaceRepo,
        adapters: [createMockAiAdapter({ providerId: 'gemini', configured: true })],
      });

      const service = new AudienceRetentionService({
        youtubeRepo: harness.youtubeRepo,
        analyticsRepo: harness.analyticsRepo,
        orchestrator,
        draftRepo: draftStore.repo,
        auditRepo: core.auditRepo,
        toolkitRoot: root,
      });

      const result = await service.analyzeStudioRetentionCsv({
        workspaceId: 'ws_ret_svc',
        userId: 'u_1',
        userEmail: 'owner@nds.local',
        ipAddress: '127.0.0.1',
        videoId: harness.video.id,
        csv: SAMPLE_STUDIO_CSV,
      });

      expect(result.persisted).toBe(true);
      expect(result.videoId).toBe(harness.video.id);
      expect(result.hookLeak).toBe(27.5);
      expect(result.cliffs.some((c) => c.atSeconds === 300)).toBe(true);

      const report = await service.getVideoRetention({
        workspaceId: 'ws_ret_svc',
        videoId: harness.video.id,
        refresh: false,
      });
      // Every existing curve field preserved alongside additive toolkitAnalysis
      expect(report.availabilityStatus).toBe('AVAILABLE');
      expect(report.summary.pointCount).toBe(3);
      expect(report.points).toHaveLength(3);
      expect(report.summary.medianWatchPct).toBe(54);
      expect(report.toolkitAnalysis?.hookLeak).toBe(27.5);
      expect(report.toolkitAnalysis?.points).toHaveLength(11);

      const auditEntry = core.auditLogs.find((e) => e.action === 'analytics.retention_toolkit_analyzed');
      expect(auditEntry).toBeDefined();
      expect(auditEntry?.details).toMatchObject({
        toolId: 'yt-retention',
        persisted: true,
        durationSec: 600,
        pointCount: 11,
      });
      expect(JSON.stringify(auditEntry)).not.toContain('Video position (%)');
      expect(JSON.stringify(auditEntry)).not.toContain('100.0');
    });
  });

  describe('POST /api/v1/analytics/retention/toolkit', () => {
    it('enforces auth, validates CSV/duration/size, maps missing toolkit to 503, and returns analysis on 200', async () => {
      const root = await createTempRetentionToolkit();
      const core = createInMemoryCoreAuthHarness('ws_ret_route');
      const harness = createInMemoryRetentionHarness('ws_ret_route');
      const aiStore = createInMemoryAiRepository('ws_ret_route');
      const draftStore = createInMemoryContentDraftRepository();
      const orchestrator = new AiOrchestrator({
        aiRepo: aiStore.repo,
        workspaceRepo: core.workspaceRepo,
        adapters: [createMockAiAdapter({ providerId: 'gemini', configured: true })],
      });

      const retentionService = new AudienceRetentionService({
        youtubeRepo: harness.youtubeRepo,
        analyticsRepo: harness.analyticsRepo,
        orchestrator,
        draftRepo: draftStore.repo,
        auditRepo: core.auditRepo,
        toolkitRoot: root,
      });

      const app = createApiApp({
        authRepo: core.authRepo,
        workspaceRepo: core.workspaceRepo,
        auditRepo: core.auditRepo,
        retentionService,
      });

      expect(
        (await request(app).post('/api/v1/analytics/retention/toolkit').send({ csv: SAMPLE_STUDIO_CSV }))
          .status,
      ).toBe(401);

      const token = await bootstrapOwner(app);

      // Malformed / too few points -> 400
      const badCsvRes = await request(app)
        .post('/api/v1/analytics/retention/toolkit')
        .set('Authorization', `Bearer ${token}`)
        .send({ csv: 'pos,watch\n0,100\n10,80' });
      expect(badCsvRes.status).toBe(400);
      expect(badCsvRes.body.error.code).toBe('INVALID_RETENTION_CSV');

      // Invalid duration -> 400
      const badDurRes = await request(app)
        .post('/api/v1/analytics/retention/toolkit')
        .set('Authorization', `Bearer ${token}`)
        .send({ csv: SAMPLE_STUDIO_CSV, duration: -5 });
      expect(badDurRes.status).toBe(400);
      expect(badDurRes.body.error.code).toBe('INVALID_DURATION');

      // Valid request -> 200
      const okRes = await request(app)
        .post('/api/v1/analytics/retention/toolkit')
        .set('Authorization', `Bearer ${token}`)
        .send({ videoId: harness.video.id, csv: SAMPLE_STUDIO_CSV, duration: 600 });
      expect(okRes.status).toBe(200);
      expect(okRes.body.data.persisted).toBe(true);
      expect(okRes.body.data.hookLeak).toBe(27.5);
      expect(okRes.body.data.points).toHaveLength(11);
      expect(okRes.body.data.cliffs.length).toBeGreaterThan(0);

      // Missing toolkit -> 503
      const missingService = new AudienceRetentionService({
        youtubeRepo: harness.youtubeRepo,
        analyticsRepo: harness.analyticsRepo,
        orchestrator,
        draftRepo: draftStore.repo,
        auditRepo: core.auditRepo,
        toolkitRoot: path.join(os.tmpdir(), 'nds-missing-toolkit-retention'),
      });
      const missingApp = createApiApp({
        authRepo: core.authRepo,
        workspaceRepo: core.workspaceRepo,
        auditRepo: core.auditRepo,
        retentionService: missingService,
      });
      const loginRes = await request(missingApp)
        .post('/api/v1/auth/login')
        .send({ email: 'owner@nds.local', password: 'StrongPassword!123' });
      const missingRes = await request(missingApp)
        .post('/api/v1/analytics/retention/toolkit')
        .set('Authorization', `Bearer ${loginRes.body.data.token}`)
        .send({ csv: SAMPLE_STUDIO_CSV });
      expect(missingRes.status).toBe(503);
      expect(missingRes.body.error.code).toBe('TOOLKIT_NOT_INSTALLED');
    });
  });

  describe('Bilingual Translations', () => {
    it('defines EN and AR copy for retention CSV analyzer and fallback notice', () => {
      for (const locale of ['en', 'ar'] as const) {
        const ret = TRANSLATIONS[locale].phase4.retention;
        expect(ret.csvPanelTitle).toBeTruthy();
        expect(ret.csvAnalyzeBtn).toBeTruthy();
        expect(ret.csvHookLeakLabel).toBeTruthy();
        expect(ret.csvSlideLabel).toBeTruthy();
        expect(ret.csvCliffsTitle).toBeTruthy();
        expect(ret.csvToolkitUnavailableTitle).toBeTruthy();
        expect(ret.csvToolkitUnavailableHint).toBeTruthy();
      }
    });
  });
});
