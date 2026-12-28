import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { Phase4DataAvailability } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AiOrchestrator } from '../server/ai/orchestrator.ts';
import { createApiApp } from '../server/app.ts';
import { ChaptersService } from '../server/chapters/chapters.service.ts';
import { buildClipSrtContent, checkFfmpegRuntime, probeMediaFile } from '../server/media/ffmpeg.ts';
import { MediaService } from '../server/media/media.service.ts';
import type {
  AnalyticsRepository,
  StoredRetentionReportRecord,
} from '../server/repositories/analytics.repository.ts';
import type { YouTubeRepository, YouTubeVideoDto } from '../server/repositories/youtube.repository.ts';
import {
  computeMeasuredClipSignals,
  ShortsService,
  validateClipBoundaries,
} from '../server/shorts/shorts.service.ts';
import {
  createInMemoryAiRepository,
  createInMemoryCoreAuthHarness,
  createMockAiAdapter,
} from './helpers/in-memory-phase3-repo.ts';
import {
  createInMemoryChaptersRepository,
  createInMemoryMediaRepository,
  createInMemoryShortsRepository,
} from './helpers/in-memory-phase5-repo.ts';

const execFileAsync = promisify(execFile);

let tempRoot = '';
let sampleMp4Buffer: Buffer = Buffer.alloc(0);
let ffmpegAvailable = false;

describe('Phase 5 — Shorts Discovery, Measured Signals Separation & Vertical 9:16 Rendering', () => {
  beforeAll(async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'nds-p5-shorts-'));
    const rt = await checkFfmpegRuntime();
    ffmpegAvailable = rt.ffmpegAvailable && rt.ffprobeAvailable;

    if (ffmpegAvailable) {
      const mp4Path = path.join(tempRoot, 'source_10s.mp4');
      await execFileAsync(
        'ffmpeg',
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-y',
          '-f',
          'lavfi',
          '-i',
          'testsrc=duration=10:size=640x360:rate=24',
          '-f',
          'lavfi',
          '-i',
          'sine=frequency=440:duration=10',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-shortest',
          '-movflags',
          '+faststart',
          mp4Path,
        ],
        { timeout: 30_000 },
      );
      sampleMp4Buffer = await fs.readFile(mp4Path);
    }
  });

  afterAll(async () => {
    if (tempRoot) {
      await fs.rm(tempRoot, { recursive: true, force: true }).catch(() => {});
    }
  });

  it('validates clip boundaries against duration and platform limits', () => {
    expect(validateClipBoundaries(0, 20, 120).valid).toBe(true);
    expect(validateClipBoundaries(-1, 20, 120).valid).toBe(false);
    expect(validateClipBoundaries(20, 15, 120).valid).toBe(false);
    expect(validateClipBoundaries(0, 3, 120).valid).toBe(false); // < 5s
    expect(validateClipBoundaries(0, 200, 300).valid).toBe(false); // > 180s
    expect(validateClipBoundaries(100, 130, 120).valid).toBe(false); // exceeds video duration
  });

  it('strictly separates measured signals from AI assessment and never coerces unavailable retention to 0', () => {
    const segments = [
      { id: 's1', position: 0, startSec: 0, endSec: 8, text: 'Stop paying for five separate tools today.', speaker: null },
      { id: 's2', position: 1, startSec: 8, endSec: 20, text: 'Here is the exact self hosted Docker workflow.', speaker: null },
    ];

    // Case A: Retention NO_DATA -> retentionDataAvailable MUST be false and numbers MUST be null
    const noDataRetention: StoredRetentionReportRecord = {
      id: 'ret_1',
      workspaceId: 'ws_1',
      videoId: 'vid_1',
      channelId: 'ch_1',
      audienceType: 'ORGANIC',
      availabilityStatus: Phase4DataAvailability.NO_DATA,
      startDate: null,
      endDate: null,
      pointCount: 0,
      introRetentionRatio: null,
      medianWatchRatio: null,
      endRetentionRatio: null,
      steepestDropRatio: null,
      steepestDropDelta: null,
      lastErrorCode: 'NO_RETENTION_DATA',
      lastErrorMessageSafe: 'Not enough views',
      syncedAt: new Date().toISOString(),
      points: [],
    };

    const resUnavailable = computeMeasuredClipSignals({
      startSec: 0,
      endSec: 20,
      videoDurationSec: 120,
      transcriptSegments: segments,
      chapterStarts: [0, 30, 80],
      hasLocalSourceMedia: false,
      retentionReport: noDataRetention,
    });
    expect(resUnavailable.signals.retentionDataAvailable).toBe(false);
    expect(resUnavailable.signals.retentionAvgWatchPct).toBeNull();
    expect(resUnavailable.signals.retentionPeakWatchPct).toBeNull();
    expect(resUnavailable.signals.hasLocalSourceMedia).toBe(false);
    expect(resUnavailable.signals.transcriptWordCount).toBeGreaterThan(10);

    // Case B: Retention AVAILABLE -> real average & peak watch % computed
    const availableRetention: StoredRetentionReportRecord = {
      ...noDataRetention,
      availabilityStatus: Phase4DataAvailability.AVAILABLE,
      pointCount: 3,
      points: [
        { elapsedVideoTimeRatio: 0.01, audienceWatchRatio: 0.84, relativeRetentionPerformance: 0.52 },
        { elapsedVideoTimeRatio: 0.08, audienceWatchRatio: 0.78, relativeRetentionPerformance: 0.55 },
        { elapsedVideoTimeRatio: 0.16, audienceWatchRatio: 0.72, relativeRetentionPerformance: 0.51 },
      ],
    };

    const resAvailable = computeMeasuredClipSignals({
      startSec: 0,
      endSec: 20,
      videoDurationSec: 120,
      transcriptSegments: segments,
      chapterStarts: [0, 10, 80],
      hasLocalSourceMedia: true,
      retentionReport: availableRetention,
    });
    expect(resAvailable.signals.retentionDataAvailable).toBe(true);
    expect(resAvailable.signals.retentionAvgWatchPct).toBe(78);
    expect(resAvailable.signals.retentionPeakWatchPct).toBe(84);
    expect(resAvailable.signals.overlapsChapterBoundary).toBe(true);
  });

  it('builds relative SRT subtitle file clipped cleanly to [clipStartSec, clipEndSec]', () => {
    const srt = buildClipSrtContent(
      [
        { startSec: 5, endSec: 12, text: 'First overlapping line' },
        { startSec: 12, endSec: 22, text: 'Second line inside clip' },
        { startSec: 40, endSec: 50, text: 'Outside clip' },
      ],
      10,
      20,
    );
    expect(srt).toContain('00:00:00,000 --> 00:00:02,000');
    expect(srt).toContain('First overlapping line');
    expect(srt).toContain('00:00:02,000 --> 00:00:10,000');
    expect(srt).not.toContain('Outside clip');
  });

  it('executes full Shorts workflow: discover (202), fail render without local media (422), edit/approve, and render REAL 9:16 vertical MP4 via FFmpeg', async () => {
    expect(ffmpegAvailable).toBe(true);
    const storageDir = path.join(tempRoot, 'shorts-storage');
    const authHarness = createInMemoryCoreAuthHarness();
    const { repo: aiRepo } = createInMemoryAiRepository();
    const mediaRepo = createInMemoryMediaRepository();
    const chaptersRepo = createInMemoryChaptersRepository();
    const shortsRepo = createInMemoryShortsRepository();

    let workspaceId = '';
    const youtubeRepo = {
      async getVideoById(wsId: string, videoId: string): Promise<YouTubeVideoDto | null> {
        if (videoId === 'yt_vid_no_media' && wsId === workspaceId) {
          const now = new Date().toISOString();
          return {
            id: 'yt_vid_no_media',
            workspaceId: wsId,
            channelId: 'ch_1',
            youtubeVideoId: 'nomedia1234',
            title: 'YouTube Only Video (No Local Source)',
            description: 'Synced metadata only',
            thumbnailUrl: null,
            publishedAt: now,
            durationIso: 'PT10S',
            durationSec: 10,
            categoryId: '28',
            tags: [],
            privacyStatus: 'public',
            viewCount: 1000,
            likeCount: 50,
            commentCount: 5,
            availabilityStatus: 'AVAILABLE',
            lastSyncedAt: now,
            updatedAt: now,
          };
        }
        return null;
      },
      async countConnectedSummary() {
        return { connectedAccounts: 0, connectedChannels: 0 };
      },
    } as unknown as YouTubeRepository;

    const analyticsRepo = {
      async getRetentionReport() {
        return null;
      },
    } as unknown as AnalyticsRepository;

    const mockAdapter = createMockAiAdapter({
      providerId: 'gemini',
      onGenerate: async () => ({
        providerId: 'gemini',
        model: 'gemini-2.5-flash',
        text: JSON.stringify({
          candidates: [
            {
              startSec: 1,
              endSec: 7,
              title: 'Self-Hosted Architecture Hook',
              explanation: 'Tight standalone 6-second demonstration with a clear opening.',
              reasons: ['Strong opening hook', 'Self-contained insight'],
              aiAssessmentScore: 86,
              hookStrength: 89,
              standaloneClarity: 85,
              pacingFit: 84,
            },
          ],
        }),
        usage: { inputTokens: 280, outputTokens: 160, totalTokens: 440 },
        latencyMs: 95,
        finishReason: 'stop',
      }),
    });

    const orchestrator = new AiOrchestrator({
      aiRepo,
      adapters: [mockAdapter],
    });

    const mediaService = new MediaService({
      mediaRepo,
      youtubeRepo,
      auditRepo: authHarness.auditRepo,
      storageRoot: storageDir,
    });
    const chaptersService = new ChaptersService({
      chaptersRepo,
      mediaRepo,
      youtubeRepo,
      orchestrator,
      auditRepo: authHarness.auditRepo,
    });
    const shortsService = new ShortsService({
      shortsRepo,
      chaptersRepo,
      chaptersSvc: chaptersService,
      mediaRepo,
      analyticsRepo,
      orchestrator,
      auditRepo: authHarness.auditRepo,
      storageRoot: storageDir,
    });

    const app = createApiApp({
      authRepo: authHarness.authRepo,
      workspaceRepo: authHarness.workspaceRepo,
      auditRepo: authHarness.auditRepo,
      aiRepo,
      orchestrator,
      youtubeRepo,
      mediaService,
      chaptersService,
      shortsService,
      rateLimiter: async () => ({ allowed: true, remaining: 50, retryAfterSeconds: 0, backend: 'memory_fallback' }),
    });

    const boot = await request(app).post('/api/v1/auth/bootstrap').send({
      email: 'admin@nds.local',
      displayName: 'Admin',
      password: 'StrongPassword#2026!',
    });
    const token = boot.body.data.token as string;
    workspaceId = boot.body.data.user.workspaceId as string;

    // Part A: YouTube-only video without local media -> discovery works, rendering fails honestly with 422 LOCAL_MEDIA_REQUIRED
    await request(app)
      .post('/api/v1/videos/yt_vid_no_media/transcript')
      .set('Authorization', `Bearer ${token}`)
      .send({
        segments: [
          { startSec: 0, endSec: 5, text: 'Opening hook on self-hosted media workflows.' },
          { startSec: 5, endSec: 10, text: 'Complete summary of why local media matters.' },
        ],
      });

    const ytDisc = await request(app)
      .post('/api/v1/videos/yt_vid_no_media/shorts/discover')
      .set('Authorization', `Bearer ${token}`)
      .send({ locale: 'en' });
    expect(ytDisc.status).toBe(202);
    const ytCandId = ytDisc.body.data.candidates[0].id as string;
    expect(ytDisc.body.data.candidates[0].measuredSignals.hasLocalSourceMedia).toBe(false);
    expect(ytDisc.body.data.candidates[0].measuredSignals.retentionDataAvailable).toBe(false);

    const blockedRender = await request(app)
      .post(`/api/v1/shorts/candidates/${ytCandId}/render`)
      .set('Authorization', `Bearer ${token}`)
      .send({ cropMode: 'CENTER' });
    expect(blockedRender.status).toBe(422);
    expect(blockedRender.body.error.code).toBe('LOCAL_MEDIA_REQUIRED');

    // Part B: Upload local 10s MP4, save transcript, discover, edit/approve, and render REAL 9:16 vertical Short
    const uploadRes = await request(app)
      .post('/api/v1/media/assets')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'video/mp4')
      .set('X-File-Name', 'long_episode.mp4')
      .send(sampleMp4Buffer);
    expect(uploadRes.status).toBe(201);
    const assetId = uploadRes.body.data.asset.id as string;

    await request(app)
      .post(`/api/v1/videos/${assetId}/transcript`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        segments: [
          { startSec: 0, endSec: 5, text: 'Why self-hosting beats five SaaS subscriptions.' },
          { startSec: 5, endSec: 10, text: 'Render vertical 9:16 Shorts right from your studio.' },
        ],
      });

    const discRes = await request(app)
      .post(`/api/v1/videos/${assetId}/shorts/discover`)
      .set('Authorization', `Bearer ${token}`)
      .send({ locale: 'en' });
    expect(discRes.status).toBe(202);
    const candId = discRes.body.data.candidates[0].id as string;
    expect(discRes.body.data.candidates[0].measuredSignals.hasLocalSourceMedia).toBe(true);

    // Edit crop mode & boundaries
    const editRes = await request(app)
      .put(`/api/v1/shorts/candidates/${candId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        expectedVersion: 1,
        startSec: 1,
        endSec: 6.5,
        cropMode: 'BLUR_BACKGROUND',
      });
    expect(editRes.status).toBe(200);
    expect(editRes.body.data.candidate.cropMode).toBe('BLUR_BACKGROUND');
    expect(editRes.body.data.candidate.durationSec).toBe(5.5);

    // Approve candidate
    const approveRes = await request(app)
      .post(`/api/v1/shorts/candidates/${candId}/approve`)
      .set('Authorization', `Bearer ${token}`);
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.candidate.status).toBe('APPROVED');

    // Enqueue render -> 202, then run real FFmpeg vertical render
    const renderRes = await request(app)
      .post(`/api/v1/shorts/candidates/${candId}/render`)
      .set('Authorization', `Bearer ${token}`)
      .send({ cropMode: 'BLUR_BACKGROUND', executeInlineIfNoQueue: false });
    expect(renderRes.status).toBe(202);
    const renderJobId = renderRes.body.data.renderJob.id as string;

    const executed = await shortsService.executeShortsRenderJob(workspaceId, candId, renderJobId);
    expect(executed.renderJob.status).toBe('COMPLETED');
    expect(executed.outputAsset).not.toBeNull();
    expect(executed.outputAsset?.metadata.width).toBe(1080);
    expect(executed.outputAsset?.metadata.height).toBe(1920);
    expect(executed.outputAsset?.metadata.aspectRatio).toBe('9:16');

    // Verify GET /api/v1/shorts/candidates/:id/output returns real output metadata + stream URL
    const outRes = await request(app)
      .get(`/api/v1/shorts/candidates/${candId}/output`)
      .set('Authorization', `Bearer ${token}`);
    expect(outRes.status).toBe(200);
    expect(outRes.body.data.outputAsset.profileCode).toBe('SHORTS_VERTICAL');
    expect(outRes.body.data.streamUrl).toContain('/api/v1/media/assets/');

    // Double-check physical rendered MP4 via FFprobe
    const storedOut = await mediaRepo.getAssetWithStorageKey(
      workspaceId,
      outRes.body.data.outputAsset.id,
    );
    expect(storedOut).not.toBeNull();
    const physicalProbe = await probeMediaFile(path.join(storageDir, storedOut!.storageKey));
    expect(physicalProbe.width).toBe(1080);
    expect(physicalProbe.height).toBe(1920);
  }, 45_000);
});
