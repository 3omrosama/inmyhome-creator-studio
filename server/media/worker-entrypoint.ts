import { getRuntimeConfig } from '../config/env.ts';
import { disconnectDatabase } from '../db/prisma.ts';
import { disconnectRedis, isRedisConfigured } from '../redis/client.ts';
import { checkFfmpegRuntime } from './ffmpeg.ts';
import { ensureMediaStorageWritable } from './storage.ts';
import { startVideoMediaWorker, stopVideoMediaWorker } from './worker.ts';

/**
 * Dedicated standalone entrypoint for the `worker-media` Docker service.
 * Keeps FFmpeg/FFprobe CPU/memory workload isolated from the HTTP web server container.
 */
async function main() {
  const cfg = getRuntimeConfig();
  const [storage, runtime] = await Promise.all([
    ensureMediaStorageWritable(),
    checkFfmpegRuntime(),
  ]);

  console.log(
    `[worker-media] Booting NDS Creator Studio media worker (concurrency=${cfg.ffmpegConcurrency}, storageOk=${storage.ok}, ffmpeg=${runtime.ffmpegAvailable}, ffprobe=${runtime.ffprobeAvailable})`,
  );

  if (!storage.ok) {
    console.error(`[worker-media] Media storage path is not writable (${storage.root}): ${storage.error}`);
    process.exit(1);
  }

  if (!isRedisConfigured()) {
    console.error('[worker-media] REDIS_URL is required for the standalone video-media worker.');
    process.exit(1);
  }

  const worker = startVideoMediaWorker();
  if (!worker) {
    console.error('[worker-media] Failed to initialize BullMQ video-media worker.');
    process.exit(1);
  }

  console.log('[worker-media] Listening on BullMQ queue "video-media".');

  const shutdown = async (signal: string) => {
    console.log(`[worker-media] Received ${signal}, draining active FFmpeg jobs...`);
    await stopVideoMediaWorker();
    await disconnectRedis();
    await disconnectDatabase();
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('[worker-media] Fatal startup error:', err);
  process.exit(1);
});
