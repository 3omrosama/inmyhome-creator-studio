import crypto from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApiApp, type AppDependencies } from '../server/app.ts';
import {
  AUDIT_GENESIS_HASH,
  computeAuditEntryHash,
  sanitizeAuditMetadata,
  verifyAuditChain,
} from '../server/crypto.ts';
import { resetLocalRateLimitBuckets } from '../server/redis/client.ts';
import type { AiRepository } from '../server/repositories/ai.repository.ts';
import type { AppendAuditInput, AuditRepository } from '../server/repositories/audit.repository.ts';
import type {
  AuthRepository,
  PersistedSession,
  PersistedUser,
} from '../server/repositories/auth.repository.ts';
import type { WorkspaceRepository } from '../server/repositories/workspace.repository.ts';
import type { AuditLogRecord, WorkspaceSettings } from '../server/types.ts';

/**
 * In-memory PostgreSQL repository test harness that survives Express app re-instantiation
 * to validate HTTP auth, session persistence across restarts, revocation, CSRF, rate limiting,
 * audit hash chaining, and health endpoints without requiring a live Postgres daemon in sandbox.
 */
function createStatefulRepositoryHarness() {
  const workspace: WorkspaceSettings = {
    workspaceId: 'ws_test_primary',
    workspaceName: 'NDS Creator Studio',
    defaultLocale: 'en',
    defaultTheme: 'dark',
    timezone: 'UTC',
    youtubeQuotaHardStopPct: 85,
    requireExplicitPublishApproval: true,
    invalidateApprovalOnEdit: true,
    updatedAt: new Date().toISOString(),
  };

  let adminUser: PersistedUser | null = null;
  const sessions = new Map<string, PersistedSession>();
  const auditLogs: AuditLogRecord[] = [];

  const workspaceRepo = {
    ensurePrimaryWorkspace: async () => ({ ...workspace }),
    getPrimarySettings: async () => ({ ...workspace }),
    updatePrimarySettings: async (input: Partial<WorkspaceSettings>) => {
      Object.assign(workspace, input, {
        requireExplicitPublishApproval: true,
        invalidateApprovalOnEdit: true,
        updatedAt: new Date().toISOString(),
      });
      return { ...workspace };
    },
  } as unknown as WorkspaceRepository;

  const authRepo = {
    findPrimaryAdmin: async () => (adminUser ? { ...adminUser } : null),
    createOwnerAdmin: async (input: {
      workspaceId: string;
      email: string;
      displayName: string;
      passwordHash: string;
    }) => {
      if (adminUser) throw new Error('ADMIN_ALREADY_EXISTS');
      adminUser = {
        id: 'usr_owner_1',
        email: input.email.toLowerCase(),
        displayName: input.displayName,
        passwordHash: input.passwordHash,
        role: 'OWNER',
        workspaceId: input.workspaceId,
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
      };
      return { ...adminUser };
    },
    touchUserLastLogin: async () => {
      if (adminUser) adminUser.lastLoginAt = new Date().toISOString();
    },
    createSession: async (input: {
      userId: string;
      workspaceId: string;
      tokenHash: string;
      csrfTokenHash: string;
      ipAddress: string;
      userAgent: string;
      expiresAt: Date;
    }) => {
      const id = `sess_${crypto.randomUUID().slice(0, 8)}`;
      const session: PersistedSession = {
        id,
        userId: input.userId,
        workspaceId: input.workspaceId,
        email: adminUser!.email,
        displayName: adminUser!.displayName,
        role: adminUser!.role,
        tokenHash: input.tokenHash,
        csrfTokenHash: input.csrfTokenHash,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        expiresAt: input.expiresAt,
        revokedAt: null,
        revokedReason: null,
        createdAt: new Date(),
        lastSeenAt: new Date(),
      };
      sessions.set(input.tokenHash, session);
      return { id, expiresAt: input.expiresAt };
    },
    findActiveSessionByTokenHash: async (tokenHash: string) => {
      const s = sessions.get(tokenHash);
      if (!s || s.revokedAt !== null || s.expiresAt.getTime() <= Date.now()) {
        return null;
      }
      return { ...s };
    },
    touchSession: async (sessionId: string) => {
      for (const s of sessions.values()) {
        if (s.id === sessionId) s.lastSeenAt = new Date();
      }
    },
    revokeSessionById: async (sessionId: string, reason = 'user_logout') => {
      for (const s of sessions.values()) {
        if (s.id === sessionId && !s.revokedAt) {
          s.revokedAt = new Date();
          s.revokedReason = reason;
        }
      }
    },
    revokeAllUserSessions: async (userId: string, reason = 'revoke_all') => {
      let count = 0;
      for (const s of sessions.values()) {
        if (s.userId === userId && !s.revokedAt) {
          s.revokedAt = new Date();
          s.revokedReason = reason;
          count += 1;
        }
      }
      return count;
    },
  } as unknown as AuthRepository;

  const auditRepo = {
    append: async (input: AppendAuditInput) => {
      const details = sanitizeAuditMetadata(input.details ?? {});
      const createdAtIso = new Date().toISOString();
      const previousHash =
        auditLogs.length > 0 ? auditLogs[auditLogs.length - 1].entryHash : AUDIT_GENESIS_HASH;
      const entryHash = computeAuditEntryHash({
        previousHash,
        workspaceId: input.workspaceId,
        actorEmail: input.actorEmail,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        outcome: input.outcome,
        metadataJson: details,
        createdAtIso,
      });
      const rec: AuditLogRecord = {
        id: `aud_${auditLogs.length + 1}`,
        workspaceId: input.workspaceId,
        actorId: input.actorUserId ?? 'system',
        actorEmail: input.actorEmail,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        ipAddress: input.ipAddress,
        outcome: input.outcome,
        details,
        previousHash,
        entryHash,
        createdAt: createdAtIso,
      };
      auditLogs.push(rec);
      return rec;
    },
    list: async () => ({ logs: [...auditLogs].reverse(), total: auditLogs.length }),
    count: async () => auditLogs.length,
    verifyIntegrity: async () => {
      const res = verifyAuditChain(
        auditLogs.map((r) => ({
          previousHash: r.previousHash,
          workspaceId: r.workspaceId,
          actorEmail: r.actorEmail,
          action: r.action,
          resourceType: r.resourceType,
          resourceId: r.resourceId,
          outcome: r.outcome,
          metadataJson: r.details,
          createdAtIso: r.createdAt,
          entryHash: r.entryHash,
        })),
      );
      return { ...res, checkedCount: auditLogs.length };
    },
  } as unknown as AuditRepository;

  const aiRepo = {
    countUsageLogs: async () => 0,
    listProviderStates: async () => ({}),
    listTaskRoutes: async () => [],
    listUsageLogs: async () => [],
  } as unknown as AiRepository;

  return {
    deps: {
      authRepo,
      workspaceRepo,
      auditRepo,
      aiRepo,
      checkDb: async () => ({ ok: true, latencyMs: 2 }),
      checkRedis: async () => ({ ok: true, configured: true, latencyMs: 1 }),
    } satisfies AppDependencies,
    auditLogs,
  };
}

describe('HTTP Auth, Session Persistence Across Restart, CSRF, Rate Limit & Health', () => {
  beforeEach(() => {
    delete process.env.ADMIN_PASSCODE;
    process.env.NODE_ENV = 'test';
    process.env.COOKIE_SECURE = 'false';
    resetLocalRateLimitBuckets();
  });

  it('reports live and ready health statuses accurately', async () => {
    const { deps } = createStatefulRepositoryHarness();
    const healthyApp = createApiApp(deps);

    const liveRes = await request(healthyApp).get('/api/v1/health/live');
    expect(liveRes.status).toBe(200);
    expect(liveRes.body.data.status).toBe('live');

    const readyRes = await request(healthyApp).get('/api/v1/health/ready');
    expect(readyRes.status).toBe(200);
    expect(readyRes.body.data.status).toBe('ready');
    expect(readyRes.body.data.database.ok).toBe(true);

    const degradedApp = createApiApp({
      ...deps,
      checkDb: async () => ({ ok: false, latencyMs: 5, error: 'Connection refused' }),
    });
    const degradedRes = await request(degradedApp).get('/api/v1/health/ready');
    expect(degradedRes.status).toBe(503);
    expect(degradedRes.body.error.code).toBe('SERVICE_NOT_READY');
  });

  it('persists HttpOnly session across server restart, enforces CSRF on mutations, and revokes permanently on logout', async () => {
    const { deps } = createStatefulRepositoryHarness();

    // Boot #1: Bootstrap administrator
    const appInstance1 = createApiApp(deps);
    const bootRes = await request(appInstance1).post('/api/v1/auth/bootstrap').send({
      email: 'admin@nds-studio.local',
      displayName: 'NDS Owner',
      password: 'SuperSecurePassword#1',
    });

    expect(bootRes.status).toBe(201);
    const setCookies = bootRes.headers['set-cookie'] as unknown as string[];
    expect(setCookies.some((c) => c.startsWith('nds_session=') && c.includes('HttpOnly'))).toBe(true);
    const csrfToken = bootRes.body.data.csrfToken as string;
    const cookieHeader = setCookies.map((c) => c.split(';')[0]).join('; ');

    // Second bootstrap must fail with 409
    const duplicateBoot = await request(appInstance1).post('/api/v1/auth/bootstrap').send({
      email: 'attacker@example.com',
      displayName: 'Attacker',
      password: 'AnotherPassword#1',
    });
    expect(duplicateBoot.status).toBe(409);

    // Boot #2 (Simulated server restart — brand new Express instance backed by same DB)
    const appInstance2 = createApiApp(deps);
    const meAfterRestart = await request(appInstance2)
      .get('/api/v1/auth/me')
      .set('Cookie', cookieHeader);
    expect(meAfterRestart.status).toBe(200);
    expect(meAfterRestart.body.data.user.email).toBe('admin@nds-studio.local');

    // Cookie-authenticated mutation WITHOUT X-CSRF-Token must be blocked (403)
    const missingCsrf = await request(appInstance2)
      .patch('/api/v1/settings')
      .set('Cookie', cookieHeader)
      .send({ workspaceName: 'Hacked Studio' });
    expect(missingCsrf.status).toBe(403);
    expect(missingCsrf.body.error.code).toBe('CSRF_TOKEN_INVALID');

    // Cookie-authenticated mutation WITH valid X-CSRF-Token succeeds
    const validMutation = await request(appInstance2)
      .patch('/api/v1/settings')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrfToken)
      .send({ workspaceName: 'NDS Production Studio' });
    expect(validMutation.status).toBe(200);
    expect(validMutation.body.data.settings.workspaceName).toBe('NDS Production Studio');

    // Verify tamper-evident audit hash chain integrity via API
    const verifyRes = await request(appInstance2)
      .get('/api/v1/audit-logs/verify')
      .set('Cookie', cookieHeader);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.valid).toBe(true);
    expect(verifyRes.body.data.checkedCount).toBeGreaterThanOrEqual(2);

    // Logout revokes session in persistent store
    const logoutRes = await request(appInstance2)
      .post('/api/v1/auth/logout')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrfToken);
    expect(logoutRes.status).toBe(200);

    // Boot #3 (Another restart): revoked session cookie must remain permanently rejected
    const appInstance3 = createApiApp(deps);
    const afterRevoke = await request(appInstance3)
      .get('/api/v1/auth/me')
      .set('Cookie', cookieHeader);
    expect(afterRevoke.status).toBe(401);
    expect(afterRevoke.body.error.code).toBe('SESSION_INVALID');
  });

  it('enforces rate limiting on repeated failed login attempts', async () => {
    const { deps } = createStatefulRepositoryHarness();
    const app = createApiApp(deps);

    await request(app).post('/api/v1/auth/bootstrap').send({
      email: 'owner@nds.local',
      displayName: 'Owner',
      password: 'CorrectPassword#1',
    });

    for (let i = 0; i < 10; i += 1) {
      const res = await request(app).post('/api/v1/auth/login').send({
        email: 'owner@nds.local',
        password: 'WrongPassword',
      });
      expect(res.status).toBe(401);
    }

    const blocked = await request(app).post('/api/v1/auth/login').send({
      email: 'owner@nds.local',
      password: 'WrongPassword',
    });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(blocked.headers['retry-after']).toBeTruthy();
  });
});
