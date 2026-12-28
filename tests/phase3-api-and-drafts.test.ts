import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { AiContentEngineService } from '../server/ai/content-engine.service.ts';
import { THUMBNAIL_MAX_BYTES } from '../server/ai/image-security.ts';
import { AiOrchestrator } from '../server/ai/orchestrator.ts';
import { createApiApp } from '../server/app.ts';
import { resetLocalRateLimitBuckets } from '../server/redis/client.ts';
import {
  createInMemoryAiRepository,
  createInMemoryContentDraftRepository,
  createInMemoryCoreAuthHarness,
  createMockAiAdapter,
  SAMPLE_HOOK_EVAL_JSON,
  SAMPLE_HOOK_IMPROVE_JSON,
  SAMPLE_SCRIPT_JSON,
  SAMPLE_SEO_JSON,
  SAMPLE_THUMBNAIL_ANALYSIS_JSON,
  SAMPLE_TITLE_ANALYSIS_JSON,
} from './helpers/in-memory-phase3-repo.ts';
import { createInMemoryYouTubeHarness } from './helpers/in-memory-youtube-repo.ts';

const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
  0xde, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
  0x44, 0xae, 0x42, 0x60, 0x82,
]);

function buildTestApp(options?: { configured?: boolean }) {
  const configured = options?.configured ?? true;
  const core = createInMemoryCoreAuthHarness('ws_test_primary');
  const aiStore = createInMemoryAiRepository('ws_test_primary');
  const draftStore = createInMemoryContentDraftRepository();
  const ytHarness = createInMemoryYouTubeHarness();

  const orchestrator = new AiOrchestrator({
    aiRepo: aiStore.repo,
    workspaceRepo: core.workspaceRepo,
    adapters: [
      createMockAiAdapter({
        providerId: 'gemini',
        configured,
        onGenerate: async (req, model) => {
          if (req.taskType === 'script_writing') {
            return {
              providerId: 'gemini',
              model,
              text: JSON.stringify(SAMPLE_SCRIPT_JSON),
              usage: { inputTokens: 200, outputTokens: 500, totalTokens: 700 },
              latencyMs: 35,
              finishReason: 'stop',
            };
          }
          if (req.taskType === 'hook_generation_scoring') {
            return {
              providerId: 'gemini',
              model,
              text: JSON.stringify(
                req.systemInstruction.includes('"improvedHook"')
                  ? SAMPLE_HOOK_IMPROVE_JSON
                  : SAMPLE_HOOK_EVAL_JSON,
              ),
              usage: { inputTokens: 120, outputTokens: 220, totalTokens: 340 },
              latencyMs: 22,
              finishReason: 'stop',
            };
          }
          if (req.taskType === 'title_thumbnail_analysis') {
            return {
              providerId: 'gemini',
              model,
              text: JSON.stringify(
                req.image ? SAMPLE_THUMBNAIL_ANALYSIS_JSON : SAMPLE_TITLE_ANALYSIS_JSON,
              ),
              usage: { inputTokens: 180, outputTokens: 260, totalTokens: 440 },
              latencyMs: 40,
              finishReason: 'stop',
            };
          }
          return {
            providerId: 'gemini',
            model,
            text: JSON.stringify(SAMPLE_SEO_JSON),
            usage: { inputTokens: 160, outputTokens: 340, totalTokens: 500 },
            latencyMs: 31,
            finishReason: 'stop',
          };
        },
      }),
      createMockAiAdapter({ providerId: 'openai', configured }),
    ],
  });

  const aiContentEngine = new AiContentEngineService({
    orchestrator,
    draftRepo: draftStore.repo,
    youtubeRepo: ytHarness.youtubeRepo,
    auditRepo: core.auditRepo,
  });

  const app = createApiApp({
    authRepo: core.authRepo,
    workspaceRepo: core.workspaceRepo,
    aiRepo: aiStore.repo,
    auditRepo: core.auditRepo,
    orchestrator,
    contentDraftRepo: draftStore.repo,
    aiContentEngine,
    youtubeRepo: ytHarness.youtubeRepo,
    checkDb: async () => ({ ok: true, latencyMs: 1 }),
    checkRedis: async () => ({ ok: true, configured: true, latencyMs: 1 }),
    rateLimiter: async () => ({
      allowed: true,
      remaining: 99,
      retryAfterSeconds: 0,
      backend: 'memory_fallback',
    }),
  });

  return { app, core, aiStore, draftStore, ytHarness };
}

async function bootstrapAndGetToken(app: ReturnType<typeof createApiApp>): Promise<string> {
  const res = await request(app).post('/api/v1/auth/bootstrap').send({
    email: 'admin@nds.local',
    displayName: 'Studio Owner',
    password: 'StrongPassword#2026!',
  });
  expect(res.status).toBe(201);
  return res.body.data.token as string;
}

describe('Phase 3 — AI Content & Draft Library HTTP API Integration', () => {
  beforeEach(() => {
    resetLocalRateLimitBuckets();
  });

  it('enforces 401 auth across all Phase 3 AI, Draft, and Phase 2 YouTube routes and returns JSON 404 on unknown /api/*', async () => {
    const { app } = buildTestApp();

    const endpoints = [
      { method: 'post' as const, path: '/api/v1/ai/scripts/generate' },
      { method: 'post' as const, path: '/api/v1/ai/hooks/evaluate' },
      { method: 'post' as const, path: '/api/v1/ai/hooks/improve' },
      { method: 'post' as const, path: '/api/v1/ai/titles/analyze' },
      { method: 'post' as const, path: '/api/v1/ai/thumbnails/analyze' },
      { method: 'post' as const, path: '/api/v1/ai/seo/generate' },
      { method: 'get' as const, path: '/api/v1/ai/history' },
      { method: 'get' as const, path: '/api/v1/ai/usage' },
      { method: 'get' as const, path: '/api/v1/content/drafts' },
      { method: 'post' as const, path: '/api/v1/content/drafts' },
      { method: 'get' as const, path: '/api/v1/youtube/channels' },
    ];

    for (const ep of endpoints) {
      const res = await request(app)[ep.method](ep.path);
      expect(res.status).toBe(401);
    }

    // Unknown /api/* must return JSON 404, never SPA HTML
    const missing = await request(app).get('/api/v1/nonexistent-endpoint');
    expect(missing.status).toBe(404);
    expect(missing.headers['content-type']).toContain('application/json');
    expect(missing.body.error.code).toBe('API_ROUTE_NOT_FOUND');
  });

  it('executes full script -> draft -> immutable version -> optimistic lock 409 -> delete 204 workflow', async () => {
    const { app, aiStore } = buildTestApp();
    const token = await bootstrapAndGetToken(app);

    // System overview reports current platform phase accurately
    const overview = await request(app)
      .get('/api/v1/system/overview')
      .set('Authorization', `Bearer ${token}`);
    expect(overview.status).toBe(200);
    expect(overview.body.data.phase.currentPhase).toBe(4);
    expect(overview.body.data.phase.implementedModulesCount).toBe(14);

    // 1. Generate script with auto-save draft
    const genRes = await request(app)
      .post('/api/v1/ai/scripts/generate')
      .set('Authorization', `Bearer ${token}`)
      .send({
        topic: 'Self-Hosted Creator Workflows in 2026',
        targetAudience: 'YouTube creators',
        language: 'en',
        format: 'educational',
        tone: 'authoritative',
        expectedDuration: 'medium_8_12m',
        saveAsDraft: true,
      });
    expect(genRes.status).toBe(201);
    expect(genRes.body.data.result.suggestedTitle).toBe(SAMPLE_SCRIPT_JSON.suggestedTitle);
    expect(genRes.body.data.draft.currentVersionNumber).toBe(1);
    const draftId = genRes.body.data.draft.id as string;

    // 2. Regenerate section creates immutable version 2 while version 1 remains intact
    const regenRes = await request(app)
      .post(`/api/v1/ai/scripts/${draftId}/regenerate`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        operation: 'improve_section',
        sectionId: 'sec_1',
        instructions: 'Open with a sharper hook',
        saveNewVersion: true,
      });
    expect(regenRes.status).toBe(200);
    expect(regenRes.body.data.draft.currentVersionNumber).toBe(2);

    // 3. Verify versions endpoint returns v2 and immutable v1
    const versionsRes = await request(app)
      .get(`/api/v1/content/drafts/${draftId}/versions`)
      .set('Authorization', `Bearer ${token}`);
    expect(versionsRes.status).toBe(200);
    expect(versionsRes.body.data.versions.length).toBe(2);
    expect(versionsRes.body.data.versions[0].versionNumber).toBe(2);
    expect(versionsRes.body.data.versions[1].versionNumber).toBe(1);

    // 4. Stale expectedVersion triggers 409 CONFLICT
    const conflictRes = await request(app)
      .patch(`/api/v1/content/drafts/${draftId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Stale Update',
        expectedVersion: 1,
      });
    expect(conflictRes.status).toBe(409);

    // 5. Fresh expectedVersion succeeds and manual version snapshot creates v3
    const snapRes = await request(app)
      .post(`/api/v1/content/drafts/${draftId}/versions`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Final Polish Script',
        content: { ...SAMPLE_SCRIPT_JSON, suggestedTitle: 'Final Polish Script' },
        changeSummary: 'Manual human edit',
        expectedVersion: 2,
      });
    expect(snapRes.status).toBe(201);
    expect(snapRes.body.data.draft.currentVersionNumber).toBe(3);

    // 6. History & usage endpoints reflect exact single-authoritative logs (2 AI runs)
    expect(aiStore.usageLogs.length).toBe(2);
    const historyRes = await request(app)
      .get('/api/v1/ai/history')
      .set('Authorization', `Bearer ${token}`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.runs.length).toBe(2);

    const usageRes = await request(app)
      .get('/api/v1/ai/usage')
      .set('Authorization', `Bearer ${token}`);
    expect(usageRes.status).toBe(200);
    expect(usageRes.body.data.totalCalls).toBe(2);
    expect(usageRes.body.data.totalTokens).toBe(1400);

    // 7. Delete draft returns 204 No Content
    const delRes = await request(app)
      .delete(`/api/v1/content/drafts/${draftId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delRes.status).toBe(204);

    const afterDel = await request(app)
      .get(`/api/v1/content/drafts/${draftId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(afterDel.status).toBe(404);
  });

  it('enforces cross-workspace anti-IDOR isolation on drafts and generation runs', async () => {
    const { app, draftStore } = buildTestApp();
    const token = await bootstrapAndGetToken(app);

    const foreignDraft = await draftStore.repo.createDraft({
      workspaceId: 'ws_other_tenant',
      createdByUserId: 'usr_other',
      type: 'SCRIPT',
      title: 'Confidential Other Workspace Script',
      language: 'en',
      content: SAMPLE_SCRIPT_JSON,
    });
    const foreignRun = await draftStore.repo.createRun({
      workspaceId: 'ws_other_tenant',
      taskType: 'script_writing',
      generationType: 'script_generate',
      providerId: 'gemini',
      model: 'gemini-2.5-flash',
      language: 'en',
    });

    expect(
      (
        await request(app)
          .get(`/api/v1/content/drafts/${foreignDraft.draft.id}`)
          .set('Authorization', `Bearer ${token}`)
      ).status,
    ).toBe(404);

    expect(
      (
        await request(app)
          .patch(`/api/v1/content/drafts/${foreignDraft.draft.id}`)
          .set('Authorization', `Bearer ${token}`)
          .send({ title: 'Hijacked' })
      ).status,
    ).toBe(404);

    expect(
      (
        await request(app)
          .delete(`/api/v1/content/drafts/${foreignDraft.draft.id}`)
          .set('Authorization', `Bearer ${token}`)
      ).status,
    ).toBe(404);

    expect(
      (
        await request(app)
          .get(`/api/v1/ai/history/${foreignRun.id}`)
          .set('Authorization', `Bearer ${token}`)
      ).status,
    ).toBe(404);
  });

  it('handles Hook, Title, Thumbnail (valid 200 / spoofed 415 / >5MB 413 / SSRF 400), SEO, and unconfigured 503', async () => {
    const { app } = buildTestApp({ configured: true });
    const token = await bootstrapAndGetToken(app);

    // Hook evaluate & improve
    const hookEval = await request(app)
      .post('/api/v1/ai/hooks/evaluate')
      .set('Authorization', `Bearer ${token}`)
      .send({
        hookText: 'Stop paying for 5 YouTube apps.',
        videoTopic: 'Self-hosted workflow',
        language: 'en',
      });
    expect(hookEval.status).toBe(200);
    expect(hookEval.body.data.result.overallScore).toBe(84);

    const hookImprove = await request(app)
      .post('/api/v1/ai/hooks/improve')
      .set('Authorization', `Bearer ${token}`)
      .send({
        hookText: 'Stop paying for 5 YouTube apps.',
        videoTopic: 'Self-hosted workflow',
        language: 'en',
        style: 'curiosity_gap',
      });
    expect(hookImprove.status).toBe(200);
    expect(hookImprove.body.data.result.improvedHook).toBeTruthy();

    // Title analyze
    const titleRes = await request(app)
      .post('/api/v1/ai/titles/analyze')
      .set('Authorization', `Bearer ${token}`)
      .send({
        videoTopic: 'Self-hosted studio',
        titles: ['How I Replaced 5 Creator Subscriptions With One Self-Hosted Studio'],
        language: 'en',
      });
    expect(titleRes.status).toBe(200);
    expect(titleRes.body.data.result.candidates.length).toBe(1);

    // Thumbnail multipart valid PNG -> 200
    const thumbOk = await request(app)
      .post('/api/v1/ai/thumbnails/analyze')
      .set('Authorization', `Bearer ${token}`)
      .field('videoTopic', 'Creator Studio Architecture')
      .field('language', 'en')
      .attach('image', VALID_PNG_BYTES, { filename: 'thumb.png', contentType: 'image/png' });
    expect(thumbOk.status).toBe(200);
    expect(thumbOk.body.data.result.overallScore).toBe(81);

    // Thumbnail spoofed SVG claiming image/png -> 415
    const thumbSpoofed = await request(app)
      .post('/api/v1/ai/thumbnails/analyze')
      .set('Authorization', `Bearer ${token}`)
      .field('videoTopic', 'Spoof test')
      .attach('image', Buffer.from('<svg><script>alert(1)</script></svg>'), {
        filename: 'evil.png',
        contentType: 'image/png',
      });
    expect(thumbSpoofed.status).toBe(415);

    // Thumbnail oversized > 5MB -> 413
    const bigPng = Buffer.concat([VALID_PNG_BYTES, Buffer.alloc(THUMBNAIL_MAX_BYTES + 128)]);
    const thumbBig = await request(app)
      .post('/api/v1/ai/thumbnails/analyze')
      .set('Authorization', `Bearer ${token}`)
      .field('videoTopic', 'Oversized test')
      .attach('image', bigPng, { filename: 'big.png', contentType: 'image/png' });
    expect(thumbBig.status).toBe(413);

    // Thumbnail SSRF external URL rejection -> 400
    const thumbSsrf = await request(app)
      .post('/api/v1/ai/thumbnails/analyze')
      .set('Authorization', `Bearer ${token}`)
      .send({
        videoTopic: 'SSRF test',
        imageUrl: 'http://127.0.0.1:8080/internal-secret.png',
        imageBase64: VALID_PNG_BYTES.toString('base64'),
      });
    expect(thumbSsrf.status).toBe(400);

    // SEO generate
    const seoRes = await request(app)
      .post('/api/v1/ai/seo/generate')
      .set('Authorization', `Bearer ${token}`)
      .send({ videoTopic: 'Self-Hosted YouTube Creator Studio', language: 'en', mode: 'full' });
    expect(seoRes.status).toBe(200);
    expect(seoRes.body.data.result.hashtags.length).toBeGreaterThan(0);

    // Unconfigured AI provider returns 503 and NEVER fabricates content
    const { app: unconfApp } = buildTestApp({ configured: false });
    const unconfToken = await bootstrapAndGetToken(unconfApp);
    const failRes = await request(unconfApp)
      .post('/api/v1/ai/seo/generate')
      .set('Authorization', `Bearer ${unconfToken}`)
      .send({ videoTopic: 'No key test', language: 'en', mode: 'full' });
    expect(failRes.status).toBe(503);
    expect(failRes.body.error.code).toBe('AI_PROVIDER_NOT_CONFIGURED');
    expect(failRes.body.data).toBeUndefined();
  });
});
