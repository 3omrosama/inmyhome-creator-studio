import { afterAll, describe, expect, it } from 'vitest';
import { checkDatabaseHealth, disconnectDatabase, prisma } from '../server/db/prisma.ts';
import {
  cacheDelete,
  cacheGetJson,
  cacheSetJson,
  checkRedisHealth,
  consumeRateLimit,
  disconnectRedis,
  getQueue,
  QUEUE_NAMES,
} from '../server/redis/client.ts';
import { aiRepository } from '../server/repositories/ai.repository.ts';
import { auditRepository } from '../server/repositories/audit.repository.ts';
import { authRepository } from '../server/repositories/auth.repository.ts';
import { workspaceRepository } from '../server/repositories/workspace.repository.ts';
import { generateOpaqueToken, sha256Hex } from '../server/crypto.ts';

/**
 * Live Infrastructure Integration Suite (PostgreSQL 16 + Redis 7 + BullMQ).
 * Executed when RUN_INFRA_TESTS=true on a host/CI with live PostgreSQL and Redis services.
 */
const runLiveInfra = process.env.RUN_INFRA_TESTS === 'true';

describe.skipIf(!runLiveInfra)('Live PostgreSQL (Prisma) & Redis Infrastructure Tests', () => {
  afterAll(async () => {
    await disconnectRedis();
    await disconnectDatabase();
  });

  it('connects to live PostgreSQL and persists workspace, session, AI config, and immutable hash-chained audit logs', async () => {
    const dbHealth = await checkDatabaseHealth();
    expect(dbHealth.ok).toBe(true);

    const workspace = await workspaceRepository.ensurePrimaryWorkspace();
    expect(workspace.workspaceId).toBeTruthy();

    // Verify AI provider & route persistence in PostgreSQL
    const providers = await aiRepository.listProviderStates(workspace.workspaceId);
    expect(providers.gemini).toBeDefined();
    expect(providers.openai).toBeDefined();

    // Verify append-only AuditLog hash chaining & PostgreSQL immutability trigger
    const auditEntry = await auditRepository.append({
      workspaceId: workspace.workspaceId,
      actorUserId: null,
      actorEmail: 'infra-test@nds.local',
      action: 'test.infra_verification',
      resourceType: 'system',
      resourceId: 'phase1',
      ipAddress: '127.0.0.1',
      outcome: 'success',
      details: { secret: 'must-be-redacted', phase: 1 },
    });
    expect(auditEntry.details.secret).toBe('[REDACTED]');

    // Verify PostgreSQL trigger rejects UPDATE/DELETE on AuditLog
    await expect(
      prisma.$executeRaw`UPDATE "AuditLog" SET outcome = 'tampered' WHERE id = ${auditEntry.id}`,
    ).rejects.toThrow(/append-only/i);

    const integrity = await auditRepository.verifyIntegrity(workspace.workspaceId);
    expect(integrity.valid).toBe(true);

    // Verify persistent AuthSession lookup & revocation if an admin user exists
    const admin = await authRepository.findPrimaryAdmin(workspace.workspaceId);
    if (admin) {
      const tokenHash = sha256Hex(generateOpaqueToken(32));
      const session = await authRepository.createSession({
        userId: admin.id,
        workspaceId: workspace.workspaceId,
        tokenHash,
        csrfTokenHash: sha256Hex(generateOpaqueToken(16)),
        ipAddress: '127.0.0.1',
        userAgent: 'vitest-infra',
        expiresAt: new Date(Date.now() + 60_000),
      });
      const active = await authRepository.findActiveSessionByTokenHash(tokenHash);
      expect(active?.id).toBe(session.id);

      await authRepository.revokeSessionById(session.id, 'infra_test_cleanup');
      const revoked = await authRepository.findActiveSessionByTokenHash(tokenHash);
      expect(revoked).toBeNull();
    }
  });

  it('connects to live Redis for PING, TTL caching, atomic rate limiting, and BullMQ queue setup', async () => {
    const redisHealth = await checkRedisHealth();
    expect(redisHealth.ok).toBe(true);

    const cacheKey = `test:${Date.now()}`;
    const stored = await cacheSetJson(cacheKey, { verified: true }, 30);
    expect(stored).toBe(true);

    const fetched = await cacheGetJson<{ verified: boolean }>(cacheKey);
    expect(fetched).toEqual({ verified: true });
    await cacheDelete(cacheKey);

    const rl = await consumeRateLimit(`infra_rl:${Date.now()}`, 5, 60);
    expect(rl.allowed).toBe(true);
    expect(rl.backend).toBe('redis');

    const queue = getQueue(QUEUE_NAMES.VIDEO_MEDIA);
    expect(queue).not.toBeNull();
  });
});
