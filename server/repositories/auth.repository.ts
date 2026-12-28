import { WorkspaceRole, type PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../db/prisma.ts';
import type { UserRole } from '../types.ts';

export interface PersistedUser {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  role: UserRole;
  workspaceId: string;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface PersistedSession {
  id: string;
  userId: string;
  workspaceId: string;
  email: string;
  displayName: string;
  role: UserRole;
  tokenHash: string;
  csrfTokenHash: string;
  ipAddress: string;
  userAgent: string;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: string | null;
  createdAt: Date;
  lastSeenAt: Date;
}

export class AuthRepository {
  private readonly db: PrismaClient;

  constructor(db: PrismaClient = defaultPrisma) {
    this.db = db;
  }

  async findPrimaryAdmin(workspaceId: string): Promise<PersistedUser | null> {
    const member = await this.db.workspaceMember.findFirst({
      where: {
        workspaceId,
        role: { in: [WorkspaceRole.OWNER, WorkspaceRole.ADMIN] },
      },
      include: { user: true },
      orderBy: { createdAt: 'asc' },
    });

    if (!member) return null;
    return {
      id: member.user.id,
      email: member.user.email,
      displayName: member.user.displayName,
      passwordHash: member.user.passwordHash,
      role: member.role as UserRole,
      workspaceId: member.workspaceId,
      createdAt: member.user.createdAt.toISOString(),
      lastLoginAt: member.user.lastLoginAt ? member.user.lastLoginAt.toISOString() : null,
    };
  }

  async findUserByEmail(email: string, workspaceId: string): Promise<PersistedUser | null> {
    const user = await this.db.user.findUnique({
      where: { email: email.toLowerCase() },
      include: {
        memberships: {
          where: { workspaceId },
          take: 1,
        },
      },
    });
    if (!user || user.memberships.length === 0) {
      return null;
    }
    const membership = user.memberships[0];
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      passwordHash: user.passwordHash,
      role: membership.role as UserRole,
      workspaceId: membership.workspaceId,
      createdAt: user.createdAt.toISOString(),
      lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    };
  }

  async createOwnerAdmin(input: {
    workspaceId: string;
    email: string;
    displayName: string;
    passwordHash: string;
  }): Promise<PersistedUser> {
    const now = new Date();
    const created = await this.db.$transaction(async (tx) => {
      const existingOwner = await tx.workspaceMember.findFirst({
        where: {
          workspaceId: input.workspaceId,
          role: WorkspaceRole.OWNER,
        },
      });
      if (existingOwner) {
        throw new Error('ADMIN_ALREADY_EXISTS');
      }

      const user = await tx.user.create({
        data: {
          email: input.email.toLowerCase(),
          displayName: input.displayName,
          passwordHash: input.passwordHash,
          lastLoginAt: now,
        },
      });

      const membership = await tx.workspaceMember.create({
        data: {
          workspaceId: input.workspaceId,
          userId: user.id,
          role: WorkspaceRole.OWNER,
        },
      });

      return { user, membership };
    });

    return {
      id: created.user.id,
      email: created.user.email,
      displayName: created.user.displayName,
      passwordHash: created.user.passwordHash,
      role: created.membership.role as UserRole,
      workspaceId: created.membership.workspaceId,
      createdAt: created.user.createdAt.toISOString(),
      lastLoginAt: created.user.lastLoginAt ? created.user.lastLoginAt.toISOString() : null,
    };
  }

  /**
   * Ensures a persistent user row exists when ADMIN_PASSCODE environment mode is used,
   * so AuthSession and AuditLog foreign keys always remain valid in PostgreSQL.
   */
  async ensureEnvPasscodeAdmin(input: {
    workspaceId: string;
    email: string;
    placeholderPasswordHash: string;
  }): Promise<PersistedUser> {
    const existingOwner = await this.findPrimaryAdmin(input.workspaceId);
    if (existingOwner) {
      await this.touchUserLastLogin(existingOwner.id);
      return existingOwner;
    }

    return this.createOwnerAdmin({
      workspaceId: input.workspaceId,
      email: input.email,
      displayName: 'Studio Administrator',
      passwordHash: input.placeholderPasswordHash,
    });
  }

  async touchUserLastLogin(userId: string): Promise<void> {
    await this.db.user.update({
      where: { id: userId },
      data: { lastLoginAt: new Date() },
    });
  }

  async createSession(input: {
    userId: string;
    workspaceId: string;
    tokenHash: string;
    csrfTokenHash: string;
    ipAddress: string;
    userAgent: string;
    expiresAt: Date;
  }): Promise<{ id: string; expiresAt: Date }> {
    const session = await this.db.authSession.create({
      data: {
        userId: input.userId,
        workspaceId: input.workspaceId,
        tokenHash: input.tokenHash,
        csrfTokenHash: input.csrfTokenHash,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent.slice(0, 255),
        expiresAt: input.expiresAt,
      },
      select: { id: true, expiresAt: true },
    });
    return session;
  }

  async findActiveSessionByTokenHash(tokenHash: string): Promise<PersistedSession | null> {
    const validRoles = new Set<WorkspaceRole>([
      WorkspaceRole.OWNER,
      WorkspaceRole.ADMIN,
      WorkspaceRole.EDITOR,
      WorkspaceRole.APPROVER,
      WorkspaceRole.VIEWER,
    ]);

    const session = await this.db.authSession.findUnique({
      where: { tokenHash },
      include: {
        workspace: {
          select: { id: true },
        },
        user: {
          include: {
            memberships: true,
          },
        },
      },
    });

    if (!session) return null;
    if (session.revokedAt !== null) return null;
    if (session.expiresAt.getTime() <= Date.now()) return null;
    if (!session.user || !session.workspace || session.workspace.id !== session.workspaceId) {
      return null;
    }

    const membership = session.user.memberships.find(
      (m) => m.workspaceId === session.workspaceId && m.userId === session.userId,
    );
    if (!membership || !validRoles.has(membership.role)) {
      return null;
    }

    return {
      id: session.id,
      userId: session.userId,
      workspaceId: session.workspaceId,
      email: session.user.email,
      displayName: session.user.displayName,
      role: membership.role as UserRole,
      tokenHash: session.tokenHash,
      csrfTokenHash: session.csrfTokenHash,
      ipAddress: session.ipAddress,
      userAgent: session.userAgent,
      expiresAt: session.expiresAt,
      revokedAt: session.revokedAt,
      revokedReason: session.revokedReason,
      createdAt: session.createdAt,
      lastSeenAt: session.lastSeenAt,
    };
  }

  async touchSession(sessionId: string): Promise<void> {
    await this.db.authSession
      .update({
        where: { id: sessionId },
        data: { lastSeenAt: new Date() },
      })
      .catch(() => {});
  }

  async revokeSessionById(sessionId: string, reason = 'user_logout'): Promise<void> {
    await this.db.authSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: {
        revokedAt: new Date(),
        revokedReason: reason,
      },
    });
  }

  async revokeAllUserSessions(userId: string, reason = 'revoke_all'): Promise<number> {
    const result = await this.db.authSession.updateMany({
      where: { userId, revokedAt: null },
      data: {
        revokedAt: new Date(),
        revokedReason: reason,
      },
    });
    return result.count;
  }

  async purgeExpiredSessions(): Promise<number> {
    const result = await this.db.authSession.deleteMany({
      where: {
        expiresAt: { lt: new Date() },
      },
    });
    return result.count;
  }
}

export const authRepository = new AuthRepository();
