import { Prisma, type PrismaClient } from '@prisma/client';
import {
  AUDIT_GENESIS_HASH,
  computeAuditEntryHash,
  sanitizeAuditMetadata,
  verifyAuditChain,
} from '../crypto.ts';
import { prisma as defaultPrisma } from '../db/prisma.ts';
import type { AuditLogRecord } from '../types.ts';

export interface AppendAuditInput {
  workspaceId: string;
  actorUserId?: string | null;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId: string;
  ipAddress: string;
  outcome: 'success' | 'denied' | 'error';
  details?: Record<string, unknown>;
}

export class AuditRepository {
  private readonly db: PrismaClient;

  constructor(db: PrismaClient = defaultPrisma) {
    this.db = db;
  }

  /**
   * Appends a tamper-evident hash-chained audit record to PostgreSQL.
   * Never truncates history, never mutates or deletes prior rows, and redacts sensitive fields.
   */
  async append(input: AppendAuditInput): Promise<AuditLogRecord> {
    const sanitizedDetails = sanitizeAuditMetadata(input.details ?? {});
    const createdAt = new Date();
    const createdAtIso = createdAt.toISOString();

    const record = await this.db.$transaction(
      async (tx) => {
        const latest = await tx.auditLog.findFirst({
          where: { workspaceId: input.workspaceId },
          orderBy: { sequence: 'desc' },
          select: { entryHash: true },
        });

        const previousHash = latest?.entryHash ?? AUDIT_GENESIS_HASH;
        const entryHash = computeAuditEntryHash({
          previousHash,
          workspaceId: input.workspaceId,
          actorEmail: input.actorEmail,
          action: input.action,
          resourceType: input.resourceType,
          resourceId: input.resourceId,
          outcome: input.outcome,
          metadataJson: sanitizedDetails,
          createdAtIso,
        });

        return tx.auditLog.create({
          data: {
            workspaceId: input.workspaceId,
            actorUserId: input.actorUserId ?? null,
            actorEmail: input.actorEmail,
            action: input.action,
            resourceType: input.resourceType,
            resourceId: input.resourceId,
            ipAddress: input.ipAddress,
            outcome: input.outcome,
            metadataJson: sanitizedDetails as Prisma.InputJsonValue,
            previousHash,
            entryHash,
            createdAt,
          },
        });
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );

    return {
      id: record.id,
      workspaceId: record.workspaceId,
      actorId: record.actorUserId ?? 'system',
      actorEmail: record.actorEmail,
      action: record.action,
      resourceType: record.resourceType,
      resourceId: record.resourceId,
      ipAddress: record.ipAddress,
      outcome:
        record.outcome === 'denied'
          ? 'denied'
          : record.outcome === 'error'
            ? 'error'
            : 'success',
      details: (record.metadataJson ?? {}) as Record<string, string | number | boolean | null>,
      previousHash: record.previousHash,
      entryHash: record.entryHash,
      createdAt: record.createdAt.toISOString(),
    };
  }

  async list(params: {
    workspaceId: string;
    outcome?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ logs: AuditLogRecord[]; total: number }> {
    const where: Prisma.AuditLogWhereInput = {
      workspaceId: params.workspaceId,
    };

    if (params.outcome && params.outcome !== 'all') {
      where.outcome = params.outcome;
    }

    if (params.search && params.search.trim().length > 0) {
      const q = params.search.trim();
      where.OR = [
        { action: { contains: q, mode: 'insensitive' } },
        { actorEmail: { contains: q, mode: 'insensitive' } },
        { resourceType: { contains: q, mode: 'insensitive' } },
        { resourceId: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.db.auditLog.findMany({
        where,
        orderBy: { sequence: 'desc' },
        take: Math.min(Math.max(params.limit ?? 100, 1), 500),
        skip: Math.max(params.offset ?? 0, 0),
      }),
      this.db.auditLog.count({ where }),
    ]);

    return {
      total,
      logs: rows.map((row) => ({
        id: row.id,
        workspaceId: row.workspaceId,
        actorId: row.actorUserId ?? 'system',
        actorEmail: row.actorEmail,
        action: row.action,
        resourceType: row.resourceType,
        resourceId: row.resourceId,
        ipAddress: row.ipAddress,
        outcome:
          row.outcome === 'denied' ? 'denied' : row.outcome === 'error' ? 'error' : 'success',
        details: (row.metadataJson ?? {}) as Record<string, string | number | boolean | null>,
        previousHash: row.previousHash,
        entryHash: row.entryHash,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  async count(workspaceId: string): Promise<number> {
    return this.db.auditLog.count({ where: { workspaceId } });
  }

  async verifyIntegrity(workspaceId: string): Promise<{
    valid: boolean;
    checkedCount: number;
    brokenAtIndex?: number;
    reason?: string;
  }> {
    const rows = await this.db.auditLog.findMany({
      where: { workspaceId },
      orderBy: { sequence: 'asc' },
    });

    const result = verifyAuditChain(
      rows.map((r) => ({
        previousHash: r.previousHash,
        workspaceId: r.workspaceId,
        actorEmail: r.actorEmail,
        action: r.action,
        resourceType: r.resourceType,
        resourceId: r.resourceId,
        outcome: r.outcome,
        metadataJson: r.metadataJson,
        createdAtIso: r.createdAt.toISOString(),
        entryHash: r.entryHash,
      })),
    );

    return {
      ...result,
      checkedCount: rows.length,
    };
  }
}

export const auditRepository = new AuditRepository();
