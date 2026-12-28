import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startAiBatchWorker, stopAiBatchWorker } from './server/ai/worker.ts';
import { createApiApp } from './server/app.ts';
import { getRuntimeConfig, validateProductionEnvironment } from './server/config/env.ts';
import { disconnectDatabase, waitForDatabaseReady } from './server/db/prisma.ts';
import { checkRedisHealth, disconnectRedis } from './server/redis/client.ts';
import { startVideoMediaWorker, stopVideoMediaWorker } from './server/media/worker.ts';
import { workspaceRepository } from './server/repositories/workspace.repository.ts';
import { startYouTubeSyncWorker, stopYouTubeSyncWorker } from './server/youtube/worker.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  // 1. Validate mandatory production secrets and connection configuration upfront.
  validateProductionEnvironment();

  const cfg = getRuntimeConfig();

  // 2. Gracefully wait for PostgreSQL readiness (handles temporary DB startup lag in Docker).
  if (cfg.databaseUrl) {
    const dbReady = await waitForDatabaseReady({
      maxAttempts: cfg.isProduction ? 12 : 3,
      baseDelayMs: cfg.isProduction ? 1000 : 300,
    });
    if (dbReady.ok) {
      await workspaceRepository.ensurePrimaryWorkspace();
      console.log(`[PostgreSQL] Connected and primary workspace verified (${dbReady.latencyMs}ms).`);
    } else if (cfg.isProduction) {
      throw new Error(
        `PostgreSQL did not become ready during startup: ${dbReady.error ?? 'unknown error'}`,
      );
    } else {
      console.warn(
        `[PostgreSQL] Not reachable in development mode (${dbReady.error}). API routes will return 503 until PostgreSQL is available.`,
      );
    }
  } else {
    console.warn(
      '[PostgreSQL] DATABASE_URL is not configured. Set DATABASE_URL to connect to PostgreSQL.',
    );
  }

  // 3. Check Redis connectivity (non-fatal warning in dev; logged clearly in prod).
  const redisHealth = await checkRedisHealth();
  if (redisHealth.ok) {
    console.log(`[Redis] Connected (${redisHealth.latencyMs}ms).`);
    if (cfg.youtubeWorkersEnabled) {
      const worker = startYouTubeSyncWorker();
      if (worker) {
        console.log(
          `[YouTubeWorker] BullMQ worker started (queue=youtube-sync, concurrency=${cfg.youtubeWorkerConcurrency}).`,
        );
      }
    }
    const aiWorker = startAiBatchWorker();
    if (aiWorker) {
      console.log('[AiBatchWorker] BullMQ worker started (queue=ai-batch, concurrency=2).');
    }
    if (cfg.mediaWorkersEnabled) {
      const mediaWorker = startVideoMediaWorker();
      if (mediaWorker) {
        console.log(
          `[VideoMediaWorker] BullMQ worker started (queue=video-media, concurrency=${cfg.ffmpegConcurrency}).`,
        );
      }
    }
  } else if (redisHealth.configured) {
    console.warn(`[Redis] Configured but unreachable during startup: ${redisHealth.error}`);
  }

  // 4. Create Express application and attach Vite / static SPA serving.
  const app = createApiApp();

  if (!cfg.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(cfg.port, '0.0.0.0', () => {
    console.log(
      `NDS Creator Studio server listening on http://0.0.0.0:${cfg.port} (NODE_ENV=${cfg.nodeEnv})`,
    );
  });

  // 5. Graceful shutdown closing HTTP server, BullMQ/Redis, and Prisma PostgreSQL pool cleanly.
  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[Shutdown] Received ${signal}. Closing server connections cleanly...`);
    server.close(async () => {
      await Promise.allSettled([
        stopYouTubeSyncWorker(),
        stopAiBatchWorker(),
        stopVideoMediaWorker(),
      ]);
      await Promise.allSettled([disconnectRedis(), disconnectDatabase()]);
      console.log('[Shutdown] Workers, PostgreSQL, and Redis connections closed. Exiting.');
      process.exit(0);
    });
    setTimeout(() => {
      console.error('[Shutdown] Forced exit after timeout.');
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start NDS Creator Studio server:', err);
  process.exit(1);
});
