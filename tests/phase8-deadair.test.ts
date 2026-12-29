import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { MediaService } from '../server/media/media.service.ts';
import { resetLocalRateLimitBuckets } from '../server/redis/client.ts';
import type { ChaptersRepository } from '../server/repositories/chapters.repository.ts';
import type { MediaRepository } from '../server/repositories/media.repository.ts';
import type { YouTubeRepository } from '../server/repositories/youtube.repository.ts';
import {
  analyzeDeadAir,
  detectTranscriptExtension,
  parseDeadAirJson,
  ToolkitDeadAirError,
  validateDeadAirFloor,
} from '../server/toolkit/toolkit.deadair.ts';
import { EXPECTED_TOOLKIT_SCRIPTS } from '../server/toolkit/toolkit.paths.ts';
import { runToolkitTool } from '../server/toolkit/toolkit.runner.ts';
import { clearToolkitSkillsCache } from '../server/toolkit/toolkit.skills.ts';
import type { MediaAssetDto, VideoTranscriptDto } from '../server/types.ts';
import { TRANSLATIONS } from '../src/i18n/translations.ts';
import { createInMemoryCoreAuthHarness } from './helpers/in-memory-phase3-repo.ts';

const tempDirs: string[] = [];

const SAMPLE_SRT = [
  '1',
  '00:00:00,000 --> 00:00:04,000',
  'Welcome back to the channel.',
  '',
  '2',
  '00:00:06,500 --> 00:00:10,000',
  'Today we fix dead air automatically.',
  '',
  '3',
  '00:00:11,200 --> 00:00:15,000',
  'Let us jump straight into the timeline.',
].join('\n');

const FIXTURE_DEADAIR_PY = `#!/usr/bin/env python3
import argparse
import json
import re
import sys

def to_sec(ts):
    ts = ts.replace(",", ".")
    parts = ts.split(":")
    if len(parts) == 3:
        return int(parts[0]) * 3600 + int(parts[1]) * 60 + float(parts[2])
    return int(parts[0]) * 60 + float(parts[1])

def main():
    p = argparse.ArgumentParser()
    p.add_argument("file")
    p.add_argument("--floor", type=float, default=0.6)
    p.add_argument("--json", action="store_true")
    args = p.parse_args()

    with open(args.file, "r", encoding="utf-8-sig") as f:
        text = f.read()

    pattern = re.compile(r"(\\d{2}:\\d{2}:\\d{2}[,.]\\d{3})\\s*-->\\s*(\\d{2}:\\d{2}:\\d{2}[,.]\\d{3})")
    spans = [(to_sec(a), to_sec(b)) for a, b in pattern.findall(text)]
    if not spans:
        sys.stderr.write("No timed cues found\\n")
        sys.exit(2)

    cuts = []
    for i in range(1, len(spans)):
        gap = round(spans[i][0] - spans[i - 1][1], 3)
        if gap >= args.floor:
            cuts.append({
                "start": round(spans[i - 1][1], 3),
                "end": round(spans[i][0], 3),
                "seconds": gap,
            })

    total = round(spans[-1][1], 3)
    removed = round(sum(c["seconds"] for c in cuts), 3)
    pct = round((removed / total) * 100.0, 2) if total > 0 else 0.0
    print(json.dumps({
        "cuts": cuts,
        "removed_seconds": removed,
        "percent_shorter": pct,
        "total_seconds": total,
    }))

if __name__ == "__main__":
    main()
`;

async function createTempEditToolkit(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nds-yt-edit-'));
  for (const rel of EXPECTED_TOOLKIT_SCRIPTS) {
    const full = path.join(root, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    if (rel === 'skills/yt-edit/deadair.py') {
      await fs.writeFile(full, FIXTURE_DEADAIR_PY, { encoding: 'utf8', mode: 0o755 });
    } else {
      await fs.writeFile(full, '#!/usr/bin/env python3\n', { encoding: 'utf8', mode: 0o644 });
    }
  }
  await fs.writeFile(
    path.join(root, 'skills', 'yt-edit', 'SKILL.md'),
    '---\nname: yt-edit\ndescription: Dead air cut-list analyzer\n---\nPrompt body\n',
    'utf8',
  );
  tempDirs.push(root);
  return root;
}

function makeAsset(workspaceId: string, id = 'asset_1'): MediaAssetDto {
  const now = new Date().toISOString();
  return {
    id,
    workspaceId,
    youtubeVideoId: null,
    parentAssetId: null,
    title: 'Studio Recording Ep 1',
    originalFileName: 'ep1.mp4',
    assetKind: 'SOURCE',
    profileCode: 'ORIGINAL',
    status: 'COMPLETED',
    mimeType: 'video/mp4',
    sha256Checksum: 'a'.repeat(64),
    sizeBytes: 1024,
    sizeBytesExact: '1024',
    metadata: {
      durationSec: 15,
      width: 1920,
      height: 1080,
      aspectRatio: '16:9',
      frameRate: 30,
      videoCodec: 'h264',
      audioCodec: 'aac',
      containerFormat: 'mp4',
      hasAudioStream: true,
      hasVideoStream: true,
      compatibilityStatus: 'COMPATIBLE',
      compatibilityNotes: null,
      probedAt: now,
    },
    derivativesCount: 0,
    jobsCount: 0,
    streamUrl: `/api/v1/media/assets/${id}/stream`,
    createdAt: now,
    updatedAt: now,
  };
}

function makeTranscript(workspaceId: string, mediaAssetId: string): VideoTranscriptDto {
  const now = new Date().toISOString();
  return {
    id: 'tr_deadair_1',
    workspaceId,
    youtubeVideoId: null,
    mediaAssetId,
    sourceType: 'USER_UPLOADED',
    language: 'en',
    durationSec: 15,
    segmentCount: 3,
    fullText:
      'Welcome back to SECRET_TRANSCRIPT_LINE_881. Today we fix dead air automatically. Let us jump straight into the timeline.',
    createdAt: now,
    updatedAt: now,
    segments: [
      { id: 's1', position: 0, startSec: 0, endSec: 4, text: 'Welcome back to SECRET_TRANSCRIPT_LINE_881.', speaker: null },
      { id: 's2', position: 1, startSec: 6.5, endSec: 10, text: 'Today we fix dead air automatically.', speaker: null },
      { id: 's3', position: 2, startSec: 11.2, endSec: 15, text: 'Let us jump straight into the timeline.', speaker: null },
    ],
  };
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

describe('Phase 8 Part 9 — yt-edit Dead Air / Cut List Integration', () => {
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

  describe('detectTranscriptExtension & validateDeadAirFloor', () => {
    it('detects .srt, .vtt, and .json formats and validates floor bounds', () => {
      expect(detectTranscriptExtension(SAMPLE_SRT)).toBe('.srt');
      expect(detectTranscriptExtension('WEBVTT\n\n00:00.000 --> 00:02.000\nHi')).toBe('.vtt');
      expect(detectTranscriptExtension('{"segments": []}')).toBe('.json');
      expect(detectTranscriptExtension(SAMPLE_SRT, 'vtt')).toBe('.vtt');

      expect(validateDeadAirFloor(undefined)).toBe(0.6);
      expect(validateDeadAirFloor(0.35)).toBe(0.35);

      for (const bad of [0, -1, 0.01, 31, Number.NaN]) {
        try {
          validateDeadAirFloor(bad);
          throw new Error('Should have thrown');
        } catch (err) {
          expect(err).toBeInstanceOf(ToolkitDeadAirError);
          expect((err as ToolkitDeadAirError).code).toBe('INVALID_DEADAIR_INPUT');
          expect((err as ToolkitDeadAirError).httpStatus).toBe(400);
        }
      }
    });
  });

  describe('parseDeadAirJson', () => {
    it('parses snake_case and camelCase JSON shapes including timestamp strings', () => {
      const snake = parseDeadAirJson({
        cuts: [
          { start: 4.0, end: 6.5, seconds: 2.5 },
          { start: '00:00:10,000', end: '00:00:11,200' },
        ],
        removed_seconds: 3.7,
        percent_shorter: 24.67,
        total_seconds: 15.0,
      });

      expect(snake.cuts).toEqual([
        { start: 4, end: 6.5, seconds: 2.5 },
        { start: 10, end: 11.2, seconds: 1.2 },
      ]);
      expect(snake.removedSeconds).toBe(3.7);
      expect(snake.percentShorter).toBe(24.67);
      expect(snake.totalSeconds).toBe(15);

      const camel = parseDeadAirJson({
        cuts: [{ start: 1, end: 2.5, duration: 1.5 }],
        totalSeconds: 10,
      });
      expect(camel.removedSeconds).toBe(1.5);
      expect(camel.percentShorter).toBe(15);
    });

    it('throws TOOLKIT_INVALID_OUTPUT for invalid JSON structures', () => {
      expect(() => parseDeadAirJson(null)).toThrow(ToolkitDeadAirError);
      expect(() => parseDeadAirJson([])).toThrow(ToolkitDeadAirError);
      try {
        parseDeadAirJson({ cuts: 'invalid' });
        throw new Error('Should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ToolkitDeadAirError);
        expect((err as ToolkitDeadAirError).code).toBe('TOOLKIT_INVALID_OUTPUT');
        expect((err as ToolkitDeadAirError).httpStatus).toBe(502);
      }
    });
  });

  describe('analyzeDeadAir', () => {
    it('executes a real python3 deadair.py fixture script through runToolkitTool', async () => {
      const root = await createTempEditToolkit();
      const result = await analyzeDeadAir(
        { transcript: SAMPLE_SRT, format: 'srt', floor: 0.6 },
        { root },
      );

      expect(result.floor).toBe(0.6);
      expect(result.totalSeconds).toBe(15);
      expect(result.removedSeconds).toBe(3.7);
      expect(result.percentShorter).toBe(24.67);
      expect(result.cuts).toEqual([
        { start: 4, end: 6.5, seconds: 2.5 },
        { start: 10, end: 11.2, seconds: 1.2 },
      ]);

      // Raising floor filters out the 1.2s pause
      const stricter = await analyzeDeadAir(
        { transcript: SAMPLE_SRT, format: 'srt', floor: 2.0 },
        { root },
      );
      expect(stricter.cuts).toHaveLength(1);
      expect(stricter.removedSeconds).toBe(2.5);
    });

    it('throws typed ToolkitDeadAirError for missing toolkit, floor out of range, non-zero exit, invalid JSON, and timeout', async () => {
      await expect(
        analyzeDeadAir({ transcript: SAMPLE_SRT }, { isAvailable: () => false }),
      ).rejects.toMatchObject({ code: 'TOOLKIT_NOT_INSTALLED', httpStatus: 503 });

      await expect(
        analyzeDeadAir({ transcript: SAMPLE_SRT, floor: 99 }, { isAvailable: () => true }),
      ).rejects.toMatchObject({ code: 'INVALID_DEADAIR_INPUT', httpStatus: 400 });

      const failRunner = vi.fn<typeof runToolkitTool>(async () => ({
        exitCode: 2,
        stdout: '',
        stderr: 'parse error',
        timedOut: false,
        json: null,
      }));
      await expect(
        analyzeDeadAir({ transcript: SAMPLE_SRT }, { isAvailable: () => true, runner: failRunner }),
      ).rejects.toMatchObject({ code: 'TOOLKIT_EXECUTION_ERROR', httpStatus: 502, exitCode: 2 });

      const badJsonRunner = vi.fn<typeof runToolkitTool>(async () => ({
        exitCode: 0,
        stdout: 'not json',
        stderr: '',
        timedOut: false,
        json: null,
      }));
      await expect(
        analyzeDeadAir({ transcript: SAMPLE_SRT }, { isAvailable: () => true, runner: badJsonRunner }),
      ).rejects.toMatchObject({ code: 'TOOLKIT_INVALID_OUTPUT', httpStatus: 502 });

      const timeoutRunner = vi.fn<typeof runToolkitTool>(async () => ({
        exitCode: null,
        stdout: '',
        stderr: '',
        timedOut: true,
        json: null,
      }));
      await expect(
        analyzeDeadAir({ transcript: SAMPLE_SRT }, { isAvailable: () => true, runner: timeoutRunner }),
      ).rejects.toMatchObject({ code: 'TOOLKIT_TIMEOUT', httpStatus: 504 });
    });
  });

  describe('MediaService.analyzeAssetDeadAir & POST /api/v1/media/assets/:id/deadair', () => {
    it('enforces auth, 404 unknown asset, 400 no transcript/bad floor, 503 missing toolkit, and returns cut list with metadata-only audit', async () => {
      const root = await createTempEditToolkit();
      const core = createInMemoryCoreAuthHarness('ws_deadair');
      const assetWithTranscript = makeAsset('ws_deadair', 'asset_with_tr');
      const assetNoTranscript = makeAsset('ws_deadair', 'asset_no_tr');
      const transcript = makeTranscript('ws_deadair', assetWithTranscript.id);

      const mediaRepo = {
        async getAssetById(ws: string, id: string) {
          if (ws !== 'ws_deadair') return null;
          if (id === assetWithTranscript.id) return assetWithTranscript;
          if (id === assetNoTranscript.id) return assetNoTranscript;
          return null;
        },
      } as unknown as MediaRepository;

      const chaptersRepo = {
        async getLatestTranscriptForTarget(
          ws: string,
          target: { mediaAssetId?: string | null; youtubeVideoId?: string | null },
        ) {
          if (ws === 'ws_deadair' && target.mediaAssetId === assetWithTranscript.id) {
            return transcript;
          }
          return null;
        },
      } as unknown as ChaptersRepository;

      const mediaService = new MediaService({
        mediaRepo,
        chaptersRepo,
        youtubeRepo: {} as YouTubeRepository,
        auditRepo: core.auditRepo,
        toolkitRoot: root,
      });

      const app = createApiApp({
        authRepo: core.authRepo,
        workspaceRepo: core.workspaceRepo,
        auditRepo: core.auditRepo,
        mediaService,
      });

      // Unauthenticated -> 401
      expect(
        (await request(app).post(`/api/v1/media/assets/${assetWithTranscript.id}/deadair`).send({}))
          .status,
      ).toBe(401);

      const token = await bootstrapOwner(app);

      // Unknown asset -> 404
      const notFoundRes = await request(app)
        .post('/api/v1/media/assets/missing_asset/deadair')
        .set('Authorization', `Bearer ${token}`)
        .send({});
      expect(notFoundRes.status).toBe(404);

      // Asset without transcript -> 400
      const noTrRes = await request(app)
        .post(`/api/v1/media/assets/${assetNoTranscript.id}/deadair`)
        .set('Authorization', `Bearer ${token}`)
        .send({});
      expect(noTrRes.status).toBe(400);
      expect(noTrRes.body.error.code).toBe('TRANSCRIPT_REQUIRED');

      // Floor out of range -> 400
      const badFloorRes = await request(app)
        .post(`/api/v1/media/assets/${assetWithTranscript.id}/deadair`)
        .set('Authorization', `Bearer ${token}`)
        .send({ floor: 50 });
      expect(badFloorRes.status).toBe(400);
      expect(badFloorRes.body.error.code).toBe('INVALID_DEADAIR_INPUT');

      // Valid request -> 200
      const okRes = await request(app)
        .post(`/api/v1/media/assets/${assetWithTranscript.id}/deadair`)
        .set('Authorization', `Bearer ${token}`)
        .send({ floor: 0.6 });
      expect(okRes.status).toBe(200);
      expect(okRes.body.data.assetId).toBe(assetWithTranscript.id);
      expect(okRes.body.data.cuts).toEqual([
        { start: 4, end: 6.5, seconds: 2.5 },
        { start: 10, end: 11.2, seconds: 1.2 },
      ]);
      expect(okRes.body.data.removedSeconds).toBe(3.7);
      expect(okRes.body.data.percentShorter).toBe(24.67);

      const auditEntry = core.auditLogs.find((e) => e.action === 'media.asset_deadair_analyzed');
      expect(auditEntry).toBeDefined();
      expect(auditEntry?.details).toMatchObject({
        toolId: 'yt-edit',
        floor: 0.6,
        cutCount: 2,
        removedSeconds: 3.7,
      });
      expect(JSON.stringify(auditEntry)).not.toContain('SECRET_TRANSCRIPT_LINE_881');

      // Missing toolkit -> 503
      const missingMediaService = new MediaService({
        mediaRepo,
        chaptersRepo,
        youtubeRepo: {} as YouTubeRepository,
        auditRepo: core.auditRepo,
        toolkitRoot: path.join(os.tmpdir(), 'nds-missing-toolkit-deadair'),
      });
      const missingApp = createApiApp({
        authRepo: core.authRepo,
        workspaceRepo: core.workspaceRepo,
        auditRepo: core.auditRepo,
        mediaService: missingMediaService,
      });
      const loginRes = await request(missingApp)
        .post('/api/v1/auth/login')
        .send({ email: 'owner@nds.local', password: 'StrongPassword!123' });
      const missingRes = await request(missingApp)
        .post(`/api/v1/media/assets/${assetWithTranscript.id}/deadair`)
        .set('Authorization', `Bearer ${loginRes.body.data.token}`)
        .send({});
      expect(missingRes.status).toBe(503);
      expect(missingRes.body.error.code).toBe('TOOLKIT_NOT_INSTALLED');
    });
  });

  describe('Bilingual Translations', () => {
    it('defines EN and AR copy for the Dead air / cut list panel and fallback notice', () => {
      for (const locale of ['en', 'ar'] as const) {
        const m = TRANSLATIONS[locale].phase5.media;
        expect(m.deadAirTitle).toBeTruthy();
        expect(m.deadAirRunBtn).toBeTruthy();
        expect(m.deadAirSummaryRemoved).toBeTruthy();
        expect(m.deadAirSummaryShorter).toBeTruthy();
        expect(m.deadAirUnavailableTitle).toBeTruthy();
        expect(m.deadAirUnavailableHint).toBeTruthy();
      }
    });
  });
});
