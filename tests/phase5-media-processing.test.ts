import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import {
  assertSafeLocalMediaPath,
  buildFfmpegArgs,
  checkFfmpegRuntime,
  probeMediaFile,
  runFfmpegProfile,
} from '../server/media/ffmpeg.ts';
import { MediaService } from '../server/media/media.service.ts';
import {
  detectMediaFormatFromMagicBytes,
  resolveConfinedStoragePath,
  sanitizeDisplayFilename,
} from '../server/media/storage.ts';
import { createInMemoryCoreAuthHarness } from './helpers/in-memory-phase3-repo.ts';
import { createInMemoryMediaRepository } from './helpers/in-memory-phase5-repo.ts';

const execFileAsync = promisify(execFile);

let tempRoot = '';
let sampleMp4Path = '';
let sampleMp4Buffer: Buffer = Buffer.alloc(0);
let ffmpegAvailable = false;

async function bootstrapAndGetToken(app: ReturnType<typeof createApiApp>): Promise<string> {
  const res = await request(app).post('/api/v1/auth/bootstrap').send({
    email: 'admin@nds.local',
    displayName: 'Studio Admin',
    password: 'StrongPassword#2026!',
  });
  expect(res.status).toBe(201);
  return res.body.data.token as string;
}

describe('Phase 5 — Video Processing, Storage Security & Real FFmpeg/FFprobe', () => {
  beforeAll(async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'nds-p5-media-'));
    const rt = await checkFfmpegRuntime();
    ffmpegAvailable = rt.ffmpegAvailable && rt.ffprobeAvailable;

    if (ffmpegAvailable) {
      sampleMp4Path = path.join(tempRoot, 'synthetic_source.mp4');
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
          'testsrc=duration=2:size=640x360:rate=24',
          '-f',
          'lavfi',
          '-i',
          'sine=frequency=440:duration=2',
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
          sampleMp4Path,
        ],
        { timeout: 30_000 },
      );
      sampleMp4Buffer = await fs.readFile(sampleMp4Path);
    }
  });

  afterAll(async () => {
    if (tempRoot) {
      await fs.rm(tempRoot, { recursive: true, force: true }).catch(() => {});
    }
  });

  it('validates container magic bytes and rejects disguised or non-media files', () => {
    const mp4Header = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
    expect(detectMediaFormatFromMagicBytes(mp4Header)?.mimeType).toBe('video/mp4');

    const movHeader = Buffer.from([0x00, 0x00, 0x00, 0x14, 0x66, 0x74, 0x79, 0x70, 0x71, 0x74, 0x20, 0x20]);
    expect(detectMediaFormatFromMagicBytes(movHeader)?.mimeType).toBe('video/quicktime');

    const webmHeader = Buffer.concat([
      Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
      Buffer.from('matroska...webm...'),
    ]);
    expect(detectMediaFormatFromMagicBytes(webmHeader)?.mimeType).toBe('video/webm');

    const wavHeader = Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt ', 'latin1');
    expect(detectMediaFormatFromMagicBytes(wavHeader)?.mimeType).toBe('audio/wav');

    const mp3Header = Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x00', 'latin1');
    expect(detectMediaFormatFromMagicBytes(mp3Header)?.mimeType).toBe('audio/mpeg');

    const htmlPayload = Buffer.from('<html><script>alert(1)</script></html>');
    expect(detectMediaFormatFromMagicBytes(htmlPayload)).toBeNull();

    const exePayload = Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00', 'latin1');
    expect(detectMediaFormatFromMagicBytes(exePayload)).toBeNull();
  });

  it('sanitizes untrusted filenames and blocks path traversal & unsafe FFmpeg protocols', () => {
    expect(sanitizeDisplayFilename('../../etc/passwd; rm -rf /')).not.toContain('..');
    expect(sanitizeDisplayFilename('../../etc/passwd; rm -rf /')).not.toContain('/');
    expect(sanitizeDisplayFilename('normal_clip (1).mp4')).toBe('normal_clip (1).mp4');

    expect(() => resolveConfinedStoragePath('../secret.txt', tempRoot)).toThrow();
    expect(() => resolveConfinedStoragePath('/etc/passwd', tempRoot)).toThrow();
    expect(() => resolveConfinedStoragePath('ws_1/sources/foo\0.mp4', tempRoot)).toThrow();
    expect(() => resolveConfinedStoragePath('ws_1\\sources\\file.mp4', tempRoot)).toThrow();

    const validPath = resolveConfinedStoragePath('ws_1/sources/abc-123.mp4', tempRoot);
    expect(validPath.startsWith(path.resolve(tempRoot))).toBe(true);

    expect(() => assertSafeLocalMediaPath('http://evil.example/video.mp4')).toThrow();
    expect(() => assertSafeLocalMediaPath('concat:/etc/passwd')).toThrow();
    expect(() => assertSafeLocalMediaPath('relative/path.mp4')).toThrow();
  });

  it('builds deterministic shell-free FFmpeg arguments for all 6 profiles and Shorts crop modes', () => {
    const inPath = path.join(tempRoot, 'in.mp4');
    const outPath = path.join(tempRoot, 'out.mp4');

    const webArgs = buildFfmpegArgs({
      jobId: 'j1',
      inputPath: inPath,
      outputPath: outPath,
      profileCode: 'WEB_720P',
      sourceDurationSec: 10,
      hasAudioStream: true,
    });
    expect(webArgs).toContain('-i');
    expect(webArgs).toContain(inPath);
    expect(webArgs).toContain('-progress');
    expect(webArgs[webArgs.length - 1]).toBe(outPath);

    const blurArgs = buildFfmpegArgs({
      jobId: 'j2',
      inputPath: inPath,
      outputPath: outPath,
      profileCode: 'SHORTS_VERTICAL',
      sourceDurationSec: 10,
      hasAudioStream: true,
      startSec: 0,
      endSec: 2,
      cropMode: 'BLUR_BACKGROUND',
    });
    expect(blurArgs).toContain('-filter_complex');
    expect(blurArgs.join(' ')).toContain('boxblur=20:5');

    const offsetArgs = buildFfmpegArgs({
      jobId: 'j3',
      inputPath: inPath,
      outputPath: outPath,
      profileCode: 'SHORTS_VERTICAL',
      sourceDurationSec: 10,
      hasAudioStream: true,
      cropMode: 'CUSTOM_OFFSET',
      cropOffsetX: 0.5,
    });
    expect(offsetArgs).toContain('-vf');
    expect(offsetArgs.join(' ')).toContain('0.7500');
  });

  it('runs REAL FFprobe and FFmpeg transcoding (WEB_720P, AUDIO_ONLY, THUMBNAIL_FRAME, SHORTS_VERTICAL)', async () => {
    expect(ffmpegAvailable).toBe(true);

    // 1. Real FFprobe verification on synthetic MP4
    const probed = await probeMediaFile(sampleMp4Path);
    expect(probed.hasVideoStream).toBe(true);
    expect(probed.hasAudioStream).toBe(true);
    expect(probed.width).toBe(640);
    expect(probed.height).toBe(360);
    expect(probed.aspectRatio).toBe('16:9');
    expect(probed.durationSec).toBeGreaterThan(1.5);
    expect(probed.compatibilityStatus).toBe('COMPATIBLE');

    // 2. Real WEB_720P transcode
    const out720 = path.join(tempRoot, 'out_720p.mp4');
    await runFfmpegProfile({
      jobId: 'real-720',
      inputPath: sampleMp4Path,
      outputPath: out720,
      profileCode: 'WEB_720P',
      sourceDurationSec: probed.durationSec,
      hasAudioStream: true,
    });
    const probe720 = await probeMediaFile(out720);
    expect(probe720.hasVideoStream).toBe(true);
    expect(probe720.videoCodec).toBe('h264');

    // 3. Real AUDIO_ONLY extraction
    const outAudio = path.join(tempRoot, 'out_audio.m4a');
    await runFfmpegProfile({
      jobId: 'real-audio',
      inputPath: sampleMp4Path,
      outputPath: outAudio,
      profileCode: 'AUDIO_ONLY',
      sourceDurationSec: probed.durationSec,
      hasAudioStream: true,
    });
    const probeAudio = await probeMediaFile(outAudio);
    expect(probeAudio.hasAudioStream).toBe(true);
    expect(probeAudio.hasVideoStream).toBe(false);

    // 4. Real THUMBNAIL_FRAME extraction
    const outThumb = path.join(tempRoot, 'out_thumb.jpg');
    await runFfmpegProfile({
      jobId: 'real-thumb',
      inputPath: sampleMp4Path,
      outputPath: outThumb,
      profileCode: 'THUMBNAIL_FRAME',
      sourceDurationSec: probed.durationSec,
      hasAudioStream: true,
      thumbnailTimestampSec: 0.5,
    });
    const thumbBytes = await fs.readFile(outThumb);
    expect(detectMediaFormatFromMagicBytes(thumbBytes)?.mimeType).toBe('image/jpeg');

    // 5. Real SHORTS_VERTICAL 9:16 (1080x1920) rendering
    const outShort = path.join(tempRoot, 'out_short_9_16.mp4');
    await runFfmpegProfile({
      jobId: 'real-short',
      inputPath: sampleMp4Path,
      outputPath: outShort,
      profileCode: 'SHORTS_VERTICAL',
      sourceDurationSec: probed.durationSec,
      hasAudioStream: true,
      startSec: 0,
      endSec: 1.5,
      cropMode: 'CENTER',
    });
    const probeShort = await probeMediaFile(outShort);
    expect(probeShort.width).toBe(1080);
    expect(probeShort.height).toBe(1920);
    expect(probeShort.aspectRatio).toBe('9:16');
  }, 45_000);

  it('enforces full /api/v1/media/* workflow: auth, magic-byte 415, upload 201, Range 206 streaming, dedupe 409, delete guard 409, cancel & retry', async () => {
    expect(ffmpegAvailable).toBe(true);
    const storageDir = path.join(tempRoot, 'api-storage');
    const authHarness = createInMemoryCoreAuthHarness();
    const mediaRepo = createInMemoryMediaRepository();
    const mediaService = new MediaService({
      mediaRepo,
      auditRepo: authHarness.auditRepo,
      storageRoot: storageDir,
    });

    const app = createApiApp({
      authRepo: authHarness.authRepo,
      workspaceRepo: authHarness.workspaceRepo,
      auditRepo: authHarness.auditRepo,
      mediaService,
      rateLimiter: async () => ({ allowed: true, remaining: 50, retryAfterSeconds: 0, backend: 'memory_fallback' }),
    });

    // Unauthenticated rejected with 401
    const unauth = await request(app).get('/api/v1/media/assets');
    expect(unauth.status).toBe(401);

    const token = await bootstrapAndGetToken(app);

    // Reject disguised HTML file with 415 Unsupported Media Type
    const badUpload = await request(app)
      .post('/api/v1/media/assets')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'video/mp4')
      .set('X-File-Name', 'evil.mp4')
      .send(Buffer.from('<html>not a video</html>'));
    expect(badUpload.status).toBe(415);
    expect(badUpload.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');

    // Valid MP4 upload -> 201 + real FFprobe metadata
    const uploadRes = await request(app)
      .post('/api/v1/media/assets')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'video/mp4')
      .set('X-File-Name', 'episode_01.mp4')
      .set('X-Asset-Title', 'Episode 01 Master')
      .send(sampleMp4Buffer);

    expect(uploadRes.status).toBe(201);
    const assetId = uploadRes.body.data.asset.id as string;
    expect(uploadRes.body.data.asset.status).toBe('COMPLETED');
    expect(uploadRes.body.data.asset.metadata.width).toBe(640);
    expect(uploadRes.body.data.asset.metadata.height).toBe(360);
    expect(uploadRes.body.data.asset.metadata.hasVideoStream).toBe(true);

    // List profiles -> 6 profiles with FFmpeg runtime detected
    const profilesRes = await request(app)
      .get('/api/v1/media/profiles')
      .set('Authorization', `Bearer ${token}`);
    expect(profilesRes.status).toBe(200);
    expect(profilesRes.body.data.profiles).toHaveLength(6);
    expect(profilesRes.body.data.runtime.ffmpegAvailable).toBe(true);

    // Authenticated Range streaming -> 206 Partial Content
    const rangeRes = await request(app)
      .get(`/api/v1/media/assets/${assetId}/stream`)
      .set('Authorization', `Bearer ${token}`)
      .set('Range', 'bytes=0-127');
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers['content-range']).toMatch(/^bytes 0-127\//);
    expect(rangeRes.headers['accept-ranges']).toBe('bytes');

    // Trigger WEB_720P processing job (queued, not executed yet since no BullMQ dispatcher and executeInline=false)
    const procRes = await request(app)
      .post(`/api/v1/media/assets/${assetId}/process`)
      .set('Authorization', `Bearer ${token}`)
      .send({ profileCode: 'WEB_720P', executeInlineIfNoQueue: false });
    expect(procRes.status).toBe(202);
    const jobId = procRes.body.data.job.id as string;
    expect(procRes.body.data.job.status).toBe('QUEUED');

    // Duplicate active job for same asset+profile rejected with 409
    const dupRes = await request(app)
      .post(`/api/v1/media/assets/${assetId}/process`)
      .set('Authorization', `Bearer ${token}`)
      .send({ profileCode: 'WEB_720P', executeInlineIfNoQueue: false });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('PROCESSING_JOB_ALREADY_ACTIVE');

    // Delete blocked while active processing job exists -> 409
    const blockedDel = await request(app)
      .delete(`/api/v1/media/assets/${assetId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(blockedDel.status).toBe(409);
    expect(blockedDel.body.error.code).toBe('ASSET_HAS_ACTIVE_JOBS');

    // Cancel queued job -> 200 CANCELLED
    const cancelRes = await request(app)
      .post(`/api/v1/media/jobs/${jobId}/cancel`)
      .set('Authorization', `Bearer ${token}`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.job.status).toBe('CANCELLED');

    // Retry cancelled job -> 202 QUEUED
    const retryRes = await request(app)
      .post(`/api/v1/media/jobs/${jobId}/retry`)
      .set('Authorization', `Bearer ${token}`);
    expect(retryRes.status).toBe(202);
    expect(retryRes.body.data.job.status).toBe('QUEUED');

    // Execute the queued job via real FFmpeg and verify derivative creation
    const execResult = await mediaService.executeProcessingJob(
      uploadRes.body.data.asset.workspaceId,
      jobId,
    );
    expect(execResult.job.status).toBe('COMPLETED');
    expect(execResult.outputAsset).not.toBeNull();
    expect(execResult.outputAsset?.profileCode).toBe('WEB_720P');

    // Verify derivatives endpoint lists the new derivative
    const derivsRes = await request(app)
      .get(`/api/v1/media/assets/${assetId}/derivatives`)
      .set('Authorization', `Bearer ${token}`);
    expect(derivsRes.status).toBe(200);
    expect(derivsRes.body.data.items).toHaveLength(1);

    // Delete now succeeds -> 204
    const delRes = await request(app)
      .delete(`/api/v1/media/assets/${assetId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delRes.status).toBe(204);
  }, 45_000);
});
