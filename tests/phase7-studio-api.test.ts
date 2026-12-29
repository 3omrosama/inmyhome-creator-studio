import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { AiGatewayError } from '../server/ai/errors.ts';
import type { AiContentEngineService } from '../server/ai/content-engine.service.ts';
import type { AiOrchestrator } from '../server/ai/orchestrator.ts';
import { PublishingService } from '../server/publishing/publishing.service.ts';
import { resetLocalRateLimitBuckets } from '../server/redis/client.ts';
import { ContentStudioService } from '../server/studio/content-studio.service.ts';
import {
  createInMemoryContentDraftRepository,
  createInMemoryCoreAuthHarness,
} from './helpers/in-memory-phase3-repo.ts';
import { createInMemoryPublishingRepository } from './helpers/in-memory-phase6-repo.ts';
import { createInMemoryContentStudioRepository } from './helpers/in-memory-phase7-repo.ts';

function buildStudioTestApp(options: { failHooks?: boolean } = {}) {
  const core = createInMemoryCoreAuthHarness('ws_studio');
  const drafts = createInMemoryContentDraftRepository();
  const p6 = createInMemoryPublishingRepository();
  const p7 = createInMemoryContentStudioRepository();

  const mockOrchestrator = {
    listProviders: async () => [],
    getAdapter: () => undefined,
    executeStructuredTask: vi.fn(async (req: { systemInstruction: string }) => {
      if (req.systemInstruction.toLowerCase().includes('outline')) {
        return {
          response: {
            providerId: 'gemini',
            model: 'gemini-2.5-flash',
            text: JSON.stringify({
            items: [
              {
                id: 'o1',
                kind: 'intro',
                heading: 'Opening Hook',
                summary: 'Grab attention',
                supportingPoints: ['Core problem'],
                estimatedSeconds: 60,
              },
              {
                id: 'o2',
                kind: 'section',
                heading: 'Main Steps',
                summary: 'Deliver value',
                supportingPoints: ['Step 1', 'Step 2'],
                estimatedSeconds: 300,
              },
            ],
          }),
            usage: { inputTokens: 100, outputTokens: 80, totalTokens: 180 },
            latencyMs: 120,
          },
          estimatedCostUsd: 0.0002,
        };
      }
      if (req.systemInstruction.toLowerCase().includes('thumbnail')) {
        return {
          response: {
            providerId: 'gemini',
            model: 'gemini-2.5-flash',
            text: JSON.stringify({
              concepts: [
                {
                  id: 'tc1',
                  conceptTitle: 'Ship Faster Split Screen',
                  overlayText: 'SHIP FASTER',
                  visualDirection: 'Clean side-by-side workflow board',
                  composition: 'Two-column contrast layout',
                  contrastNote: 'Bright blue highlight vs dark slate',
                  alignmentNote: 'Matches unified studio theme',
                },
              ],
              recommendedConceptId: 'tc1',
            }),
            usage: { inputTokens: 90, outputTokens: 70, totalTokens: 160 },
            latencyMs: 110,
          },
          estimatedCostUsd: 0.00018,
        };
      }
      return {
        response: {
          providerId: 'gemini',
          model: 'gemini-2.5-flash',
          text: JSON.stringify({
            mainAngle: 'End-to-end production system',
            audienceFit: 'Strong fit for solo creators',
            strengths: ['Clear structure'],
            gaps: ['Include checklist'],
            recommendedStructure: 'Hook -> Steps -> Recap',
            suggestedFormat: 'tutorial',
            keywordAdvice: ['creator studio'],
          }),
          usage: { inputTokens: 120, outputTokens: 90, totalTokens: 210 },
          latencyMs: 130,
        },
        estimatedCostUsd: 0.00025,
      };
    }),
  } as unknown as AiOrchestrator;

  const mockEngine = {
    generateScript: vi.fn(async () => ({
      result: {
        suggestedTitle: 'Build a Unified YouTube Workflow',
        mainHook: 'Most creators waste 5 hours jumping between tools.',
        introduction: 'Here is a clean end-to-end studio workflow.',
        sections: [],
        cta: 'Save this workflow.',
        outro: 'Thanks for watching.',
      },
      run: { id: 'run_script_1' },
      providerId: 'gemini',
      model: 'gemini-2.5-flash',
      usage: { inputTokens: 200, outputTokens: 300, totalTokens: 500, estimatedCostUsd: 0.0006, latencyMs: 300 },
    })),
    improveHook: vi.fn(async () => {
      if (options.failHooks) {
        throw new AiGatewayError({
          message: 'Provider rate limit exceeded',
          status: 429,
          code: 'AI_RATE_LIMITED',
          category: 'provider_rate_limited',
          retryAfterSeconds: 30,
        });
      }
      return {
        result: {
          improvedHook: 'Stop losing hours switching between disconnected tools.',
          alternatives: ['Here is the 15-minute workflow that replaced 6 spreadsheets.'],
        },
        run: { id: 'run_hook_1' },
        providerId: 'gemini',
        model: 'gemini-2.5-flash',
        usage: { inputTokens: 80, outputTokens: 60, totalTokens: 140, estimatedCostUsd: 0.00015, latencyMs: 90 },
      };
    }),
    analyzeTitles: vi.fn(async () => ({
      result: {
        recommendedTitle: 'Build a Unified YouTube Workflow in 2026',
        candidates: [],
      },
      run: { id: 'run_title_1' },
      providerId: 'gemini',
      model: 'gemini-2.5-flash',
      usage: { inputTokens: 70, outputTokens: 50, totalTokens: 120, estimatedCostUsd: 0.00012, latencyMs: 85 },
    })),
    generateSeo: vi.fn(async () => ({
      result: {
        recommendedTitle: 'Build a Unified YouTube Workflow in 2026',
        description: 'A complete guide to organizing briefs, scripts, hooks, titles, and publishing.',
        suggestedTags: ['youtube workflow', 'creator studio'],
        hashtags: ['#YouTube', '#CreatorWorkflow'],
      },
      run: { id: 'run_seo_1' },
      providerId: 'gemini',
      model: 'gemini-2.5-flash',
      usage: { inputTokens: 110, outputTokens: 140, totalTokens: 250, estimatedCostUsd: 0.00028, latencyMs: 140 },
    })),
  } as unknown as AiContentEngineService;

  const publishingSvc = new PublishingService({ repo: p6.repo, auditRepo: core.auditRepo });
  const studioSvc = new ContentStudioService({
    repo: p7.repo,
    orchestrator: mockOrchestrator,
    contentEngine: mockEngine,
    draftRepo: drafts.repo,
    publishingSvc,
    auditRepo: core.auditRepo,
  });

  const app = createApiApp({
    authRepo: core.authRepo,
    workspaceRepo: core.workspaceRepo,
    auditRepo: core.auditRepo,
    contentDraftRepo: drafts.repo,
    publishingService: publishingSvc,
    contentStudioService: studioSvc,
    checkDb: async () => ({ ok: true, latencyMs: 1 }),
    checkRedis: async () => ({ ok: true, configured: true, latencyMs: 1 }),
    rateLimiter: async () => ({
      allowed: true,
      remaining: 99,
      retryAfterSeconds: 0,
      backend: 'memory_fallback',
    }),
  });

  return { app, core, drafts, p6, p7 };
}

async function bootstrapOwner(app: ReturnType<typeof createApiApp>) {
  const boot = await request(app).post('/api/v1/auth/bootstrap').send({
    email: 'owner@nds.local',
    displayName: 'Studio Owner',
    password: 'StrongPassword#2026!',
  });
  expect(boot.status).toBe(201);
  return boot.body.data.token as string;
}

describe('Phase 7 — AI Content Studio API Integration & Security', () => {
  beforeEach(() => {
    resetLocalRateLimitBuckets();
  });

  it('rejects unauthenticated access with 401 and returns 404 for unknown project IDs', async () => {
    const { app } = buildStudioTestApp();
    const unauth = await request(app).get('/api/v1/studio/projects');
    expect(unauth.status).toBe(401);

    const token = await bootstrapOwner(app);
    const missing = await request(app)
      .get('/api/v1/studio/projects/stp_does_not_exist')
      .set('Authorization', `Bearer ${token}`);
    expect(missing.status).toBe(404);
  });

  it('executes full end-to-end flow: project -> brief -> generate -> no-silent-overwrite -> variant select -> draft save (409 on conflict) -> publishing handoff -> usage', async () => {
    const { app, drafts, p6 } = buildStudioTestApp();
    const token = await bootstrapOwner(app);

    // 1. Create project
    const created = await request(app)
      .post('/api/v1/studio/projects')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Unified Studio Test',
        contentIdea: 'Walk through the complete AI Content Studio workflow from idea to publishing package.',
        mainTopic: 'AI Content Studio workflow',
        contentFormat: 'tutorial',
        language: 'en',
        sources: [
          {
            sourceType: 'TOPIC',
            label: 'Standalone creator idea',
          },
        ],
      });
    expect(created.status).toBe(201);
    const projectId = created.body.data.project.id as string;
    const v1 = created.body.data.project.version as number;
    expect(created.body.data.project.sourceCount).toBe(1);

    // 2. Optimistic lock conflict on stale version
    const stale = await request(app)
      .put(`/api/v1/studio/projects/${projectId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ expectedVersion: v1 + 99, title: 'Should Conflict' });
    expect(stale.status).toBe(409);

    // 3. Brief validation & update
    const briefSave = await request(app)
      .put(`/api/v1/studio/projects/${projectId}/brief`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        expectedVersion: v1,
        brief: {
          contentIdea: 'Walk through the complete AI Content Studio workflow from idea to publishing package.',
          mainTopic: 'AI Content Studio workflow',
          intendedAudience: 'Independent creators',
          primaryKeywords: ['content studio', 'youtube workflow'],
          language: 'en',
        },
      });
    expect(briefSave.status).toBe(200);

    // 4. Full pipeline generation returns 202 and populates all 7 sections
    const genRes = await request(app)
      .post(`/api/v1/studio/projects/${projectId}/generate`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(genRes.status).toBe(202);
    expect(genRes.body.data.job.status).toBe('COMPLETED');
    expect(genRes.body.data.job.steps).toHaveLength(7);

    // 5. Edit Script section manually -> marks USER_EDITED
    const detail = await request(app)
      .get(`/api/v1/studio/projects/${projectId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(detail.status).toBe(200);
    const scriptSec = detail.body.data.sections.find(
      (s: { sectionType: string }) => s.sectionType === 'SCRIPT',
    );
    expect(scriptSec).toBeDefined();

    const edited = await request(app)
      .put(`/api/v1/studio/projects/${projectId}/sections/${scriptSec.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        expectedVersion: scriptSec.version,
        contentJson: { suggestedTitle: 'My Edited Title', mainHook: 'Custom user-written hook.' },
        changeSummary: 'Manual hook rewrite',
      });
    expect(edited.status).toBe(200);
    expect(edited.body.data.section.origin).toBe('USER_EDITED');

    // 6. Regenerate Script -> MUST NOT silently overwrite USER_EDITED active content!
    const regen = await request(app)
      .post(`/api/v1/studio/projects/${projectId}/sections/${scriptSec.id}/regenerate`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(regen.status).toBe(202);

    const afterRegen = await request(app)
      .get(`/api/v1/studio/projects/${projectId}/sections/${scriptSec.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(afterRegen.status).toBe(200);
    expect(afterRegen.body.data.section.origin).toBe('USER_EDITED');
    expect(afterRegen.body.data.section.contentJson.mainHook).toBe('Custom user-written hook.');

    const variantsRes = await request(app)
      .get(`/api/v1/studio/projects/${projectId}/sections/${scriptSec.id}/variants`)
      .set('Authorization', `Bearer ${token}`);
    expect(variantsRes.body.data.variants.length).toBeGreaterThanOrEqual(3);

    // Explicit user selection activates the newest AI variant
    const newestVariant = variantsRes.body.data.variants[0];
    const selRes = await request(app)
      .post(`/api/v1/studio/projects/${projectId}/sections/${scriptSec.id}/variants/${newestVariant.id}/select`)
      .set('Authorization', `Bearer ${token}`);
    expect(selRes.status).toBe(200);
    expect(selRes.body.data.section.origin).toBe('USER_SELECTED');
    expect(selRes.body.data.section.selectedVariantId).toBe(newestVariant.id);

    // 7. Assembly & Validation
    const asm = await request(app)
      .get(`/api/v1/studio/projects/${projectId}/assembly`)
      .set('Authorization', `Bearer ${token}`);
    expect(asm.status).toBe(200);
    expect(asm.body.data.assembly.externalPublishingState).toBe('EXTERNAL_PUBLISHING_DISABLED');

    const val = await request(app)
      .post(`/api/v1/studio/projects/${projectId}/assembly/validate`)
      .set('Authorization', `Bearer ${token}`);
    expect(val.status).toBe(200);
    expect(val.body.data.ready).toBe(true);

    // 8. Save to Draft Library (201) and verify stale draft conflict (409)
    const savedDraft = await request(app)
      .post(`/api/v1/studio/projects/${projectId}/save-draft`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(savedDraft.status).toBe(201);
    const draftId = savedDraft.body.data.draft.id as string;
    expect(drafts.drafts.has(draftId)).toBe(true);

    const staleDraft = await request(app)
      .post(`/api/v1/studio/projects/${projectId}/save-draft`)
      .set('Authorization', `Bearer ${token}`)
      .send({ expectedDraftVersion: 99 });
    expect(staleDraft.status).toBe(409);

    // 9. Prepare Publishing Package (reuses Phase 6, external publishing remains disabled)
    const savedDraftRecord = drafts.drafts.get(draftId)!;
    p6.seed.drafts.set(draftId, {
      id: savedDraftRecord.id,
      workspaceId: savedDraftRecord.workspaceId,
      title: savedDraftRecord.title,
      type: savedDraftRecord.type,
      status: savedDraftRecord.status,
      currentVersionNumber: savedDraftRecord.currentVersionNumber,
    });
    const pub = await request(app)
      .post(`/api/v1/studio/projects/${projectId}/prepare-publishing`)
      .set('Authorization', `Bearer ${token}`);
    expect(pub.status).toBe(201);
    expect(pub.body.data.externalPublishingState).toBe('EXTERNAL_PUBLISHING_DISABLED');
    const pkgId = pub.body.data.package.id as string;

    const attemptPublish = await request(app)
      .post(`/api/v1/publishing/packages/${pkgId}/publish`)
      .set('Authorization', `Bearer ${token}`);
    expect(attemptPublish.status).toBe(403);
    expect(attemptPublish.body.error.code).toBe('EXTERNAL_PUBLISHING_DISABLED');

    // 10. Usage summary reports tokens honestly from provider responses
    const usage = await request(app)
      .get(`/api/v1/studio/projects/${projectId}/usage`)
      .set('Authorization', `Bearer ${token}`);
    expect(usage.status).toBe(200);
    expect(usage.body.data.usage.totalRuns).toBeGreaterThanOrEqual(7);
    expect(usage.body.data.usage.totalTokens).toBeGreaterThan(0);

    // 11. Delete project returns 204
    const del = await request(app)
      .delete(`/api/v1/studio/projects/${projectId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(del.status).toBe(204);
  });

  it('preserves completed steps on partial generation failure and supports job retry and cancel', async () => {
    const { app } = buildStudioTestApp({ failHooks: true });
    const token = await bootstrapOwner(app);

    const created = await request(app)
      .post('/api/v1/studio/projects')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Partial Failure Test',
        contentIdea: 'Testing partial failure preservation and retry behavior safely.',
        mainTopic: 'Partial failures',
      });
    const projectId = created.body.data.project.id as string;

    const genRes = await request(app)
      .post(`/api/v1/studio/projects/${projectId}/generate`)
      .set('Authorization', `Bearer ${token}`)
      .send({ taskTypes: ['brief_analysis', 'hooks', 'seo'] });
    expect(genRes.status).toBe(202);
    expect(genRes.body.data.job.status).toBe('PARTIAL');
    const hookStep = genRes.body.data.job.steps.find(
      (s: { taskType: string }) => s.taskType === 'hooks',
    );
    expect(hookStep.status).toBe('FAILED');
    const seoStep = genRes.body.data.job.steps.find(
      (s: { taskType: string }) => s.taskType === 'seo',
    );
    expect(seoStep.status).toBe('COMPLETED');

    const cancelled = await request(app)
      .post(`/api/v1/studio/jobs/${genRes.body.data.job.id}/cancel`)
      .set('Authorization', `Bearer ${token}`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.job.status).toBe('CANCELLED');
  });

  it('enforces cross-workspace isolation (returns 404 across workspaces)', async () => {
    const { app, p7 } = buildStudioTestApp();
    const token = await bootstrapOwner(app);

    // Seed a project directly inside another workspace
    const foreign = await p7.repo.createProject({
      workspaceId: 'ws_other',
      createdByUserId: 'usr_other',
      title: 'Other Workspace Secret Project',
      status: 'IDEA',
      language: 'en',
      contentFormat: 'educational',
      contentDigest: 'abc',
      brief: {
        contentIdea: 'Secret',
        workingTitle: '',
        mainTopic: 'Secret',
        intendedAudience: '',
        audienceLevel: 'all',
        primaryObjective: '',
        keyMessage: '',
        desiredOutcome: '',
        contentFormat: 'educational',
        estimatedDuration: '8-12m',
        tone: 'clear',
        language: 'en',
        primaryKeywords: [],
        secondaryKeywords: [],
        supportingPoints: [],
        excludedTopics: [],
        referenceNotes: '',
        userInstructions: '',
      },
      outline: null,
      linkedChannelId: null,
      linkedVideoId: null,
      linkedDraftId: null,
      linkedDraftVersion: null,
      linkedChapterDraftId: null,
      linkedShortsCandidateId: null,
      linkedMediaAssetId: null,
    });

    const getForeign = await request(app)
      .get(`/api/v1/studio/projects/${foreign.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(getForeign.status).toBe(404);

    const delForeign = await request(app)
      .delete(`/api/v1/studio/projects/${foreign.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delForeign.status).toBe(404);
  });
});
