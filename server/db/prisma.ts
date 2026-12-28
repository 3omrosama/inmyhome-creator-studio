import { PrismaClient } from '@prisma/client';

declare global {
  var __ndsPrismaClient: PrismaClient | undefined;
}

export function getPrismaClient(): PrismaClient {
  if (!global.__ndsPrismaClient) {
    global.__ndsPrismaClient = new PrismaClient({
      log: process.env.NODE_ENV === 'production' ? ['error', 'warn'] : ['error'],
    });
  }
  return global.__ndsPrismaClient;
}

export const prisma = getPrismaClient();

export interface HealthProbeResult {
  ok: boolean;
  latencyMs: number;
  error?: string;
}

export async function checkDatabaseHealth(client: PrismaClient = prisma): Promise<HealthProbeResult> {
  if (!process.env.DATABASE_URL?.trim()) {
    return {
      ok: false,
      latencyMs: 0,
      error: 'DATABASE_URL is not configured.',
    };
  }
  const started = Date.now();
  try {
    await client.$queryRaw`SELECT 1`;
    return {
      ok: true,
      latencyMs: Date.now() - started,
    };
  } catch (error) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: error instanceof Error ? error.message : 'Database connectivity check failed.',
    };
  }
}

/**
 * Waits gracefully for PostgreSQL readiness during container startup using
 * bounded exponential backoff. Never loops infinitely.
 */
export async function waitForDatabaseReady(options: {
  maxAttempts?: number;
  baseDelayMs?: number;
  client?: PrismaClient;
} = {}): Promise<HealthProbeResult> {
  const maxAttempts = options.maxAttempts ?? 10;
  const baseDelayMs = options.baseDelayMs ?? 1000;
  const client = options.client ?? prisma;

  let lastResult: HealthProbeResult = {
    ok: false,
    latencyMs: 0,
    error: 'Database check not executed.',
  };

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    lastResult = await checkDatabaseHealth(client);
    if (lastResult.ok) {
      return lastResult;
    }
    if (attempt < maxAttempts) {
      const delay = Math.min(baseDelayMs * Math.pow(1.5, attempt - 1), 8000);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  return lastResult;
}

export async function disconnectDatabase(): Promise<void> {
  if (global.__ndsPrismaClient) {
    await global.__ndsPrismaClient.$disconnect();
    global.__ndsPrismaClient = undefined;
  }
}
