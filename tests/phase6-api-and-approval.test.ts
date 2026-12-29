import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { PublishingService } from '../server/publishing/publishing.service.ts';
import { resetLocalRateLimitBuckets } from '../server/redis/client.ts';
import { createInMemoryCoreAuthHarness } from './helpers/in-memory-phase3-repo.ts';
import { createInMemoryPublishingRepository } from './helpers/in-memory-phase6-repo.ts';

function buildPhase6App() {
  const core = createInMemoryCoreAuthHarness('ws_phase6');
  const p6 = createInMemoryPublishingRepository();
  const svc = new PublishingService({ repo: p6.repo, auditRepo: core.auditRepo });
  const app = createApiApp({
    authRepo: core.authRepo,
    workspaceRepo: core.workspaceRepo,
    auditRepo: core.auditRepo,
    publishingService: svc,
    checkDb: async () => ({ ok: true, latencyMs: 1 }),
    checkRedis: async () => ({ ok: true, configured: true, latencyMs: 1 }),
    rateLimiter: async () => ({
      allowed: true,
      remaining: 99,
      retryAfterSeconds: 0,
      backend: 'memory_fallback',
    }),
  });
  return { app, core, p6 };
}

async function loginAdmin(app: ReturnType<typeof createApiApp>) {
  const boot = await request(app).post('/api/v1/auth/bootstrap').send({
    email: 'owner@nds.local',
    displayName: 'Owner',
    password: 'StrongPassword#2026!',
  });
  expect(boot.status).toBe(201);
  return {
    token: boot.body.data.token as string,
    csrf: boot.body.data.csrfToken as string,
  };
}

describe('Phase 6 — Publishing Package API, Optimistic Locking & Approval Workflow', () => {
  beforeEach(() => {
    resetLocalRateLimitBuckets();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const { app } = buildPhase6App();
    const res = await request(app).get('/api/v1/publishing/packages');
    expect(res.status).toBe(401);
  });

  it('creates, updates with optimistic concurrency (409 on stale), approves, and invalidates approval on substantive edit', async () => {
    const { app, p6 } = buildPhase6App();
    const { token } = await loginAdmin(app);

    p6.seed.channels.set('ch_1', {
      id: 'ch_1',
      workspaceId: 'ws_phase6',
      youtubeChannelId: 'UC_TEST_1',
      title: 'NDS Main',
      connectionStatus: 'CONNECTED',
    });
    p6.seed.mediaAssets.set('asset_1', {
      id: 'asset_1',
      workspaceId: 'ws_phase6',
      title: 'Episode Master',
      status: 'COMPLETED',
      mimeType: 'video/mp4',
      durationSec: 180,
      width: 1920,
      height: 1080,
      aspectRatio: '16:9',
    });

    // Create package v1
    const createRes = await request(app)
      .post('/api/v1/publishing/packages')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Launch Episode',
        description: 'Grounded studio release.',
        tags: ['studio', 'phase6'],
        targetChannelId: 'ch_1',
        videoAssetId: 'asset_1',
      });
    expect(createRes.status).toBe(201);
    const pkgId = createRes.body.data.package.id as string;
    expect(createRes.body.data.package.version).toBe(1);
    expect(createRes.body.data.package.externalPublishingState).toBe('EXTERNAL_PUBLISHING_DISABLED');

    // Submit for review
    const submitRes = await request(app)
      .post(`/api/v1/publishing/packages/${pkgId}/submit-review`)
      .set('Authorization', `Bearer ${token}`)
      .send({ comment: 'Ready for review' });
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.data.package.status).toBe('IN_REVIEW');

    // Request changes requires comment
    const badChanges = await request(app)
      .post(`/api/v1/publishing/packages/${pkgId}/request-changes`)
      .set('Authorization', `Bearer ${token}`)
      .send({ comment: '   ' });
    expect(badChanges.status).toBe(400);

    // Approve v1
    const approveRes = await request(app)
      .post(`/api/v1/publishing/packages/${pkgId}/approve`)
      .set('Authorization', `Bearer ${token}`)
      .send({ comment: 'Approved for internal handoff', expectedVersion: 1 });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.package.status).toBe('APPROVED');
    expect(approveRes.body.data.package.hasValidApproval).toBe(true);

    // Run preflight -> WARNING (no thumbnail attached) or READY
    const pfRes = await request(app)
      .post(`/api/v1/publishing/packages/${pkgId}/preflight`)
      .set('Authorization', `Bearer ${token}`);
    expect(pfRes.status).toBe(200);
    expect(pfRes.body.data.run.packageVersion).toBe(1);

    // Substantive edit bumps v1 -> v2, invalidates approval, marks preflight stale
    const editRes = await request(app)
      .put(`/api/v1/publishing/packages/${pkgId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        expectedVersion: 1,
        title: 'Launch Episode — Revised Title',
      });
    expect(editRes.status).toBe(200);
    expect(editRes.body.data.package.version).toBe(2);
    expect(editRes.body.data.package.status).toBe('DRAFT');
    expect(editRes.body.data.package.hasValidApproval).toBe(false);
    expect(editRes.body.data.package.isApprovalStale).toBe(true);

    // Stale write with expectedVersion 1 MUST return 409 Conflict
    const staleRes = await request(app)
      .put(`/api/v1/publishing/packages/${pkgId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        expectedVersion: 1,
        title: 'Should fail',
      });
    expect(staleRes.status).toBe(409);

    // History retains immutable version entries & approval decisions
    const historyRes = await request(app)
      .get(`/api/v1/publishing/packages/${pkgId}/history`)
      .set('Authorization', `Bearer ${token}`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.versions.length).toBe(2);

    const approvalsRes = await request(app)
      .get(`/api/v1/publishing/packages/${pkgId}/approvals`)
      .set('Authorization', `Bearer ${token}`);
    expect(approvalsRes.status).toBe(200);
    expect(approvalsRes.body.data.approvals.some((a: { decision: string }) => a.decision === 'INVALIDATED')).toBe(
      true,
    );

    const pfHist = await request(app)
      .get(`/api/v1/publishing/packages/${pkgId}/preflight/history`)
      .set('Authorization', `Bearer ${token}`);
    expect(pfHist.status).toBe(200);
    expect(pfHist.body.data.runs[0].isStale).toBe(true);

    // Delete returns 204
    const delRes = await request(app)
      .delete(`/api/v1/publishing/packages/${pkgId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delRes.status).toBe(204);
  });

  it('prevents cross-workspace resource linking', async () => {
    const { app, p6 } = buildPhase6App();
    const { token } = await loginAdmin(app);
    p6.seed.channels.set('ch_other', {
      id: 'ch_other',
      workspaceId: 'ws_other',
      youtubeChannelId: 'UC_OTHER',
      title: 'Other WS Channel',
      connectionStatus: 'CONNECTED',
    });

    const res = await request(app)
      .post('/api/v1/publishing/packages')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Cross-WS test',
        targetChannelId: 'ch_other',
      });
    expect(res.status).toBe(404);
  });
});
