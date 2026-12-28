import { WorkspaceRole, type PrismaClient } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { sha256Hex } from '../server/crypto.ts';
import { AuthRepository } from '../server/repositories/auth.repository.ts';
import type { AuditRepository } from '../server/repositories/audit.repository.ts';
import type { WorkspaceRepository } from '../server/repositories/workspace.repository.ts';

interface MockMembershipRecord {
  id: string;
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
  createdAt: Date;
}

interface MockSessionRecord {
  id: string;
  userId: string;
  workspaceId: string;
  tokenHash: string;
  csrfTokenHash: string;
  ipAddress: string;
  userAgent: string;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: string | null;
  createdAt: Date;
  lastSeenAt: Date;
  workspace: { id: string } | null;
  user: {
    id: string;
    email: string;
    displayName: string;
    memberships: MockMembershipRecord[];
  } | null;
}

function createMockPrismaForSessions(records: Map<string, MockSessionRecord>): PrismaClient {
  return {
    authSession: {
      findUnique: async ({ where }: { where: { tokenHash: string } }) => {
        return records.get(where.tokenHash) ?? null;
      },
      update: async () => ({}),
    },
  } as unknown as PrismaClient;
}

function buildSessionRecord(overrides: Partial<MockSessionRecord> = {}): MockSessionRecord {
  const rawToken = 'session-token-valid-1234567890';
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 60 * 60 * 1000);
  const workspaceId = overrides.workspaceId ?? 'ws_primary';
  const userId = overrides.userId ?? 'usr_1';

  return {
    id: 'sess_1',
    userId,
    workspaceId,
    tokenHash: sha256Hex(rawToken),
    csrfTokenHash: sha256Hex('csrf-token-1234567890'),
    ipAddress: '127.0.0.1',
    userAgent: 'vitest',
    expiresAt,
    revokedAt: null,
    revokedReason: null,
    createdAt: now,
    lastSeenAt: now,
    workspace: { id: workspaceId },
    user: {
      id: userId,
      email: 'member@nds-studio.local',
      displayName: 'Studio Member',
      memberships: [
        {
          id: 'mem_1',
          workspaceId,
          userId,
          role: WorkspaceRole.OWNER,
          createdAt: now,
        },
      ],
    },
    ...overrides,
  };
}

function createMinimalAppWithAuthRepo(authRepo: AuthRepository) {
  const workspaceRepo = {
    ensurePrimaryWorkspace: async () => ({
      workspaceId: 'ws_primary',
      workspaceName: 'NDS Creator Studio',
      defaultLocale: 'en' as const,
      defaultTheme: 'dark' as const,
      timezone: 'UTC',
      youtubeQuotaHardStopPct: 85,
      requireExplicitPublishApproval: true,
      invalidateApprovalOnEdit: true,
      updatedAt: new Date().toISOString(),
    }),
    getPrimarySettings: async () => ({
      workspaceId: 'ws_primary',
      workspaceName: 'NDS Creator Studio',
      defaultLocale: 'en' as const,
      defaultTheme: 'dark' as const,
      timezone: 'UTC',
      youtubeQuotaHardStopPct: 85,
      requireExplicitPublishApproval: true,
      invalidateApprovalOnEdit: true,
      updatedAt: new Date().toISOString(),
    }),
  } as unknown as WorkspaceRepository;

  const auditRepo = {
    append: async () => ({}),
    list: async () => ({ logs: [], total: 0 }),
  } as unknown as AuditRepository;

  return createApiApp({
    authRepo,
    workspaceRepo,
    auditRepo,
  });
}

describe('Workspace Membership Authorization (Fix #2 Regression Tests)', () => {
  beforeEach(() => {
    process.env.NODE_ENV = 'test';
  });

  it('resolves exact workspace role for valid OWNER and non-owner memberships without fallback', async () => {
    const roles: WorkspaceRole[] = [
      WorkspaceRole.OWNER,
      WorkspaceRole.ADMIN,
      WorkspaceRole.EDITOR,
      WorkspaceRole.APPROVER,
      WorkspaceRole.VIEWER,
    ];

    for (const expectedRole of roles) {
      const rawToken = `token-for-${expectedRole}`;
      const tokenHash = sha256Hex(rawToken);
      const record = buildSessionRecord({
        tokenHash,
        user: {
          id: 'usr_role_test',
          email: `${expectedRole.toLowerCase()}@nds-studio.local`,
          displayName: `User ${expectedRole}`,
          memberships: [
            {
              id: `mem_${expectedRole}`,
              workspaceId: 'ws_primary',
              userId: 'usr_role_test',
              role: expectedRole,
              createdAt: new Date(),
            },
          ],
        },
        userId: 'usr_role_test',
      });

      const store = new Map<string, MockSessionRecord>([[tokenHash, record]]);
      const repo = new AuthRepository(createMockPrismaForSessions(store));

      const resolved = await repo.findActiveSessionByTokenHash(tokenHash);
      expect(resolved).not.toBeNull();
      expect(resolved?.role).toBe(expectedRole);

      const app = createMinimalAppWithAuthRepo(repo);
      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${rawToken}`);

      expect(meRes.status).toBe(200);
      expect(meRes.body.data.user.role).toBe(expectedRole);
    }
  });

  it('rejects a session when the user has no membership in the session workspace (never defaults to OWNER)', async () => {
    const rawToken = 'token-no-membership';
    const tokenHash = sha256Hex(rawToken);
    const record = buildSessionRecord({
      tokenHash,
      user: {
        id: 'usr_1',
        email: 'orphan@nds-studio.local',
        displayName: 'Orphan User',
        memberships: [],
      },
    });

    const store = new Map<string, MockSessionRecord>([[tokenHash, record]]);
    const repo = new AuthRepository(createMockPrismaForSessions(store));

    const resolved = await repo.findActiveSessionByTokenHash(tokenHash);
    expect(resolved).toBeNull();

    const app = createMinimalAppWithAuthRepo(repo);
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${rawToken}`);
    expect(meRes.status).toBe(401);
    expect(meRes.body.error.code).toBe('SESSION_INVALID');

    const settingsRes = await request(app)
      .get('/api/v1/settings')
      .set('Authorization', `Bearer ${rawToken}`);
    expect(settingsRes.status).toBe(401);
    expect(settingsRes.body.error.code).toBe('SESSION_INVALID');
  });

  it('rejects a session when membership exists only for a different workspace', async () => {
    const rawToken = 'token-wrong-workspace';
    const tokenHash = sha256Hex(rawToken);
    const record = buildSessionRecord({
      tokenHash,
      workspaceId: 'ws_target',
      workspace: { id: 'ws_target' },
      user: {
        id: 'usr_1',
        email: 'cross-workspace@nds-studio.local',
        displayName: 'Cross Workspace User',
        memberships: [
          {
            id: 'mem_other',
            workspaceId: 'ws_other',
            userId: 'usr_1',
            role: WorkspaceRole.OWNER,
            createdAt: new Date(),
          },
        ],
      },
    });

    const store = new Map<string, MockSessionRecord>([[tokenHash, record]]);
    const repo = new AuthRepository(createMockPrismaForSessions(store));

    expect(await repo.findActiveSessionByTokenHash(tokenHash)).toBeNull();

    const app = createMinimalAppWithAuthRepo(repo);
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${rawToken}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('SESSION_INVALID');
  });

  it('rejects a session when workspace record is missing or membership role is invalid', async () => {
    const missingWsToken = sha256Hex('token-missing-ws');
    const invalidRoleToken = sha256Hex('token-invalid-role');

    const store = new Map<string, MockSessionRecord>([
      [
        missingWsToken,
        buildSessionRecord({
          tokenHash: missingWsToken,
          workspace: null,
        }),
      ],
      [
        invalidRoleToken,
        buildSessionRecord({
          tokenHash: invalidRoleToken,
          user: {
            id: 'usr_1',
            email: 'invalid-role@nds-studio.local',
            displayName: 'Invalid Role User',
            memberships: [
              {
                id: 'mem_invalid',
                workspaceId: 'ws_primary',
                userId: 'usr_1',
                role: 'SUPER_ROOT' as unknown as WorkspaceRole,
                createdAt: new Date(),
              },
            ],
          },
        }),
      ],
    ]);

    const repo = new AuthRepository(createMockPrismaForSessions(store));
    expect(await repo.findActiveSessionByTokenHash(missingWsToken)).toBeNull();
    expect(await repo.findActiveSessionByTokenHash(invalidRoleToken)).toBeNull();
  });

  it('immediately revokes authenticated access when a user membership is removed while session is still active', async () => {
    const rawToken = 'token-membership-revoked-mid-session';
    const tokenHash = sha256Hex(rawToken);
    const record = buildSessionRecord({
      tokenHash,
      user: {
        id: 'usr_editor',
        email: 'editor@nds-studio.local',
        displayName: 'Channel Editor',
        memberships: [
          {
            id: 'mem_editor',
            workspaceId: 'ws_primary',
            userId: 'usr_editor',
            role: WorkspaceRole.EDITOR,
            createdAt: new Date(),
          },
        ],
      },
      userId: 'usr_editor',
    });

    const store = new Map<string, MockSessionRecord>([[tokenHash, record]]);
    const repo = new AuthRepository(createMockPrismaForSessions(store));
    const app = createMinimalAppWithAuthRepo(repo);

    // Initially authorized with exact EDITOR role
    const beforeRemoval = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${rawToken}`);
    expect(beforeRemoval.status).toBe(200);
    expect(beforeRemoval.body.data.user.role).toBe('EDITOR');

    // Remove workspace membership while session remains unexpired and unrevoked
    record.user!.memberships = [];

    const afterRemoval = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${rawToken}`);
    expect(afterRemoval.status).toBe(401);
    expect(afterRemoval.body.error.code).toBe('SESSION_INVALID');
  });

  it('continues rejecting revoked and expired sessions even when valid membership exists', async () => {
    const revokedToken = sha256Hex('token-revoked');
    const expiredToken = sha256Hex('token-expired');

    const store = new Map<string, MockSessionRecord>([
      [
        revokedToken,
        buildSessionRecord({
          tokenHash: revokedToken,
          revokedAt: new Date(Date.now() - 1000),
          revokedReason: 'user_logout',
        }),
      ],
      [
        expiredToken,
        buildSessionRecord({
          tokenHash: expiredToken,
          expiresAt: new Date(Date.now() - 1000),
        }),
      ],
    ]);

    const repo = new AuthRepository(createMockPrismaForSessions(store));
    expect(await repo.findActiveSessionByTokenHash(revokedToken)).toBeNull();
    expect(await repo.findActiveSessionByTokenHash(expiredToken)).toBeNull();
  });
});
