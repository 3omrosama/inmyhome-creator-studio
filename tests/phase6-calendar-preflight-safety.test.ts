import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { EXTERNAL_PUBLISHING_DISABLED_CODE } from '../server/publishing/guard.ts';
import { PublishingService } from '../server/publishing/publishing.service.ts';
import { resetLocalRateLimitBuckets } from '../server/redis/client.ts';
import { createInMemoryCoreAuthHarness } from './helpers/in-memory-phase3-repo.ts';
import { createInMemoryPublishingRepository } from './helpers/in-memory-phase6-repo.ts';

function buildSafetyApp() {
  const core = createInMemoryCoreAuthHarness('ws_safety');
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

describe('Phase 6 — Calendar Scheduling, Preflight, Safe Export & Mandatory External Publishing Safety', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetLocalRateLimitBuckets();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('makes ZERO external YouTube network calls across approve, schedule, preflight, export, and blocked POST /publish', async () => {
    const fetchSpy = vi.fn(async () => {
      throw new Error('UNEXPECTED_EXTERNAL_NETWORK_CALL');
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const { app, core, p6 } = buildSafetyApp();
    const boot = await request(app).post('/api/v1/auth/bootstrap').send({
      email: 'safety@nds.local',
      displayName: 'Safety Admin',
      password: 'StrongPassword#2026!',
    });
    const token = boot.body.data.token as string;

    p6.seed.mediaAssets.set('vid_safe', {
      id: 'vid_safe',
      workspaceId: 'ws_safety',
      title: 'Safe Master',
      status: 'COMPLETED',
      mimeType: 'video/mp4',
      durationSec: 90,
      width: 1920,
      height: 1080,
      aspectRatio: '16:9',
    });
    p6.seed.mediaAssets.set('th_safe', {
      id: 'th_safe',
      workspaceId: 'ws_safety',
      title: 'Safe Thumb',
      status: 'COMPLETED',
      mimeType: 'image/jpeg',
      durationSec: null,
      width: 1280,
      height: 720,
      aspectRatio: '16:9',
    });

    const createRes = await request(app)
      .post('/api/v1/publishing/packages')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Safety Verified Package',
        description: 'Internal handoff only.',
        tags: ['safety'],
        videoAssetId: 'vid_safe',
        thumbnailAssetId: 'th_safe',
        timezone: 'Africa/Cairo',
      });
    expect(createRes.status).toBe(201);
    const pkgId = createRes.body.data.package.id as string;

    // Cannot schedule before approval
    const futureIso = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const unapprovedSchedule = await request(app)
      .post(`/api/v1/publishing/packages/${pkgId}/schedule`)
      .set('Authorization', `Bearer ${token}`)
      .send({ scheduledAt: futureIso, timezone: 'Africa/Cairo' });
    expect(unapprovedSchedule.status).toBe(409);

    // Submit & approve
    await request(app)
      .post(`/api/v1/publishing/packages/${pkgId}/submit-review`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    await request(app)
      .post(`/api/v1/publishing/packages/${pkgId}/approve`)
      .set('Authorization', `Bearer ${token}`)
      .send({ expectedVersion: 1 });

    // Schedule in Africa/Cairo timezone
    const schedRes = await request(app)
      .post(`/api/v1/publishing/packages/${pkgId}/schedule`)
      .set('Authorization', `Bearer ${token}`)
      .send({ scheduledAt: futureIso, timezone: 'Africa/Cairo', durationMinutes: 60 });
    expect(schedRes.status).toBe(201);
    const schedId = schedRes.body.data.schedule.id as string;
    expect(schedRes.body.data.notice).toContain('Internal schedule only');

    // Second package conflicting in the same slot returns 409
    const create2 = await request(app)
      .post('/api/v1/publishing/packages')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Second Package', description: 'desc' });
    const pkg2Id = create2.body.data.package.id as string;
    await request(app)
      .post(`/api/v1/publishing/packages/${pkg2Id}/submit-review`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    await request(app)
      .post(`/api/v1/publishing/packages/${pkg2Id}/approve`)
      .set('Authorization', `Bearer ${token}`)
      .send({ expectedVersion: 1 });
    const conflictRes = await request(app)
      .post(`/api/v1/publishing/packages/${pkg2Id}/schedule`)
      .set('Authorization', `Bearer ${token}`)
      .send({ scheduledAt: futureIso, timezone: 'Africa/Cairo', durationMinutes: 60 });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.error.code).toBe('SCHEDULE_CONFLICT');

    // Calendar endpoint exposes notice and schedules
    const calRes = await request(app)
      .get('/api/v1/publishing/calendar?view=month&timezone=Africa/Cairo')
      .set('Authorization', `Bearer ${token}`);
    expect(calRes.status).toBe(200);
    expect(calRes.body.data.externalPublishingState).toBe(EXTERNAL_PUBLISHING_DISABLED_CODE);
    expect(calRes.body.data.schedules.length).toBe(1);

    // Reschedule & Cancel
    const reschedRes = await request(app)
      .post(`/api/v1/publishing/schedules/${schedId}/reschedule`)
      .set('Authorization', `Bearer ${token}`)
      .send({ scheduledAt: new Date(Date.now() + 4 * 86_400_000).toISOString(), timezone: 'UTC' });
    expect(reschedRes.status).toBe(200);

    // Preflight run
    const pfRes = await request(app)
      .post(`/api/v1/publishing/packages/${pkgId}/preflight`)
      .set('Authorization', `Bearer ${token}`);
    expect(pfRes.status).toBe(200);
    expect(pfRes.body.data.run.checks.some((c: { checkId: string }) => c.checkId === 'external_publishing_guard')).toBe(true);

    // Safe local exports (json, markdown, text) contain no secrets and include disabled notice
    for (const fmt of ['json', 'markdown', 'text'] as const) {
      const expRes = await request(app)
        .get(`/api/v1/publishing/packages/${pkgId}/export?format=${fmt}`)
        .set('Authorization', `Bearer ${token}`);
      expect(expRes.status).toBe(200);
      expect(expRes.body.data.content).toContain(EXTERNAL_PUBLISHING_DISABLED_CODE);
      expect(expRes.body.data.content).not.toContain('accessToken');
      expect(expRes.body.data.content).not.toContain('refreshToken');
    }

    // HARD GUARD: POST /publish ALWAYS returns 403 EXTERNAL_PUBLISHING_DISABLED
    const publishAttempt = await request(app)
      .post(`/api/v1/publishing/packages/${pkgId}/publish`)
      .set('Authorization', `Bearer ${token}`)
      .send({ force: true, bypassGuard: true });
    expect(publishAttempt.status).toBe(403);
    expect(publishAttempt.body.error.code).toBe(EXTERNAL_PUBLISHING_DISABLED_CODE);
    expect(publishAttempt.body.error.details.networkCallAttempted).toBe(false);

    // Audit log recorded the blocked attempt
    const auditLogs = await core.auditRepo.list({ workspaceId: 'ws_safety', limit: 50 });
    expect(
      auditLogs.logs.some(
        (l) => l.action === 'publishing.external_publish_blocked' && l.outcome === 'denied',
      ),
    ).toBe(true);

    // Cancel schedule succeeds
    const cancelRes = await request(app)
      .post(`/api/v1/publishing/schedules/${schedId}/cancel`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Holding for review' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.schedule.status).toBe('CANCELLED');

    // MANDATORY SAFETY ASSERTION: Zero outbound fetch() calls happened!
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
