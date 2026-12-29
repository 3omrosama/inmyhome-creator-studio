import crypto from 'node:crypto';
import fs from 'node:fs';
import { Router, type RequestHandler, type Response } from 'express';
import { getClientIp, type AuthenticatedRequest } from '../auth.ts';
import { consumeRateLimit, RateLimitBackendUnavailableError } from '../redis/client.ts';
import type {
  MediaAssetKindDto,
  MediaAssetStatusDto,
  MediaProcessingProfileCodeDto,
  ProcessingJobStatusDto,
  ShortsCropModeDto,
} from '../types.ts';
import { FfmpegExecutionError } from '../media/ffmpeg.ts';
import { mediaService, MediaServiceError, type MediaService } from '../media/media.service.ts';
import { MediaStorageError } from '../media/storage.ts';
import {
  MAX_DEADAIR_FLOOR,
  MIN_DEADAIR_FLOOR,
  ToolkitDeadAirError,
} from '../toolkit/toolkit.deadair.ts';

export interface MediaRouterDeps {
  requireAuth: RequestHandler;
  service?: MediaService;
  rateLimiter?: typeof consumeRateLimit;
}

const VALID_PROFILE_CODES = new Set<MediaProcessingProfileCodeDto>([
  'ORIGINAL',
  'WEB_1080P',
  'WEB_720P',
  'SHORTS_VERTICAL',
  'AUDIO_ONLY',
  'THUMBNAIL_FRAME',
]);

const VALID_CROP_MODES = new Set<ShortsCropModeDto>([
  'CENTER',
  'CUSTOM_OFFSET',
  'BLUR_BACKGROUND',
]);

const VALID_ASSET_KINDS = new Set<MediaAssetKindDto>([
  'SOURCE',
  'DERIVATIVE',
  'THUMBNAIL',
  'AUDIO',
  'SUBTITLE',
]);

const VALID_ASSET_STATUSES = new Set<MediaAssetStatusDto>([
  'UPLOADING',
  'UPLOADED',
  'QUEUED',
  'PROBING',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
]);

const VALID_JOB_STATUSES = new Set<ProcessingJobStatusDto>([
  'QUEUED',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
]);

function sendOk(res: Response, data: unknown, status = 200) {
  res.status(status).json({
    data,
    meta: {
      requestId: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
    },
  });
}

function sendError(res: Response, status: number, code: string, message: string) {
  res.status(status).json({
    error: { code, message },
    meta: {
      requestId: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
    },
  });
}

function handleMediaError(res: Response, error: unknown, fallbackMessage: string) {
  if (
    error instanceof MediaStorageError ||
    error instanceof MediaServiceError ||
    error instanceof FfmpegExecutionError ||
    error instanceof ToolkitDeadAirError
  ) {
    sendError(res, error.httpStatus, error.code, error.message);
    return;
  }
  if (error instanceof RateLimitBackendUnavailableError) {
    sendError(res, 503, error.code, error.message);
    return;
  }
  console.error('[Media API Error]', error);
  sendError(res, 503, 'MEDIA_BACKEND_ERROR', fallbackMessage);
}

/**
 * Phase 5 Module 1 Router mounted at `/api/v1/media`.
 * All endpoints require authenticated workspace sessions (`requireAuth`).
 */
export function createMediaRouter(deps: MediaRouterDeps): Router {
  const router = Router();
  const requireAuth = deps.requireAuth;
  const service = deps.service ?? mediaService;
  const rateLimiter = deps.rateLimiter ?? consumeRateLimit;

  // Upload a local video/audio file (supports multipart/form-data OR raw binary stream)
  router.post('/assets', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const rl = await rateLimiter(`media:upload:${req.session!.workspaceId}`, 30, 3600);
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSeconds));
        sendError(res, 429, 'RATE_LIMIT_EXCEEDED', 'Upload rate limit exceeded. Please wait before uploading more files.');
        return;
      }

      const result = await service.uploadAsset(
        {
          workspaceId: req.session!.workspaceId,
          userId: req.session!.sub,
          userEmail: req.session!.email,
          ipAddress: getClientIp(req),
        },
        req,
      );
      sendOk(res, result, 201);
    } catch (error) {
      handleMediaError(res, error, 'Failed to upload media asset.');
    }
  });

  // List workspace media assets
  router.get('/assets', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const kindRaw = typeof req.query.kind === 'string' ? req.query.kind.toUpperCase() : undefined;
      const statusRaw = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : undefined;
      const includeDerivatives =
        req.query.includeDerivatives === 'true' || req.query.includeDerivatives === '1';

      const result = await service.listAssets({
        workspaceId: req.session!.workspaceId,
        assetKind: kindRaw && VALID_ASSET_KINDS.has(kindRaw as MediaAssetKindDto)
          ? (kindRaw as MediaAssetKindDto)
          : undefined,
        status: statusRaw && VALID_ASSET_STATUSES.has(statusRaw as MediaAssetStatusDto)
          ? (statusRaw as MediaAssetStatusDto)
          : undefined,
        youtubeVideoId:
          typeof req.query.youtubeVideoId === 'string' && req.query.youtubeVideoId.trim()
            ? req.query.youtubeVideoId.trim()
            : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        includeDerivatives,
        limit: Number(req.query.limit) || 25,
        offset: Number(req.query.offset) || 0,
      });
      sendOk(res, result);
    } catch (error) {
      handleMediaError(res, error, 'Failed to list media assets.');
    }
  });

  // Media asset detail (with derivatives & recent processing jobs)
  router.get('/assets/:assetId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const detail = await service.getAssetDetail(req.session!.workspaceId, req.params.assetId);
      sendOk(res, detail);
    } catch (error) {
      handleMediaError(res, error, 'Failed to load media asset detail.');
    }
  });

  // Delete media asset (blocked with 409 if active processing jobs exist)
  router.delete('/assets/:assetId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      await service.deleteAsset(
        {
          workspaceId: req.session!.workspaceId,
          userId: req.session!.sub,
          userEmail: req.session!.email,
          ipAddress: getClientIp(req),
        },
        req.params.assetId,
      );
      res.status(204).send();
    } catch (error) {
      handleMediaError(res, error, 'Failed to delete media asset.');
    }
  });

  // FFprobe extracted metadata
  router.get('/assets/:assetId/metadata', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const result = await service.getAssetMetadata(req.session!.workspaceId, req.params.assetId);
      sendOk(res, result);
    } catch (error) {
      handleMediaError(res, error, 'Failed to load media metadata.');
    }
  });

  // List generated derivatives for a source asset
  router.get('/assets/:assetId/derivatives', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const derivatives = await service.listDerivatives(req.session!.workspaceId, req.params.assetId);
      sendOk(res, { items: derivatives });
    } catch (error) {
      handleMediaError(res, error, 'Failed to list asset derivatives.');
    }
  });

  // Phase 8 Part 9: Analyze saved transcript for dead air / cut list via vendored yt-edit/deadair.py
  router.post('/assets/:id/deadair', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = (req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? req.body
        : {}) as Record<string, unknown>;

      let floor: number | undefined;
      if (body.floor !== undefined && body.floor !== null && body.floor !== '') {
        const parsedFloor = typeof body.floor === 'number' ? body.floor : Number(body.floor);
        if (
          !Number.isFinite(parsedFloor) ||
          parsedFloor < MIN_DEADAIR_FLOOR ||
          parsedFloor > MAX_DEADAIR_FLOOR
        ) {
          sendError(
            res,
            400,
            'INVALID_DEADAIR_INPUT',
            `floor threshold must be a finite number between ${MIN_DEADAIR_FLOOR} and ${MAX_DEADAIR_FLOOR} seconds.`,
          );
          return;
        }
        floor = parsedFloor;
      }

      const result = await service.analyzeAssetDeadAir(
        {
          workspaceId: req.session!.workspaceId,
          userId: req.session!.sub,
          userEmail: req.session!.email,
          ipAddress: getClientIp(req),
        },
        req.params.id,
        { floor },
      );
      sendOk(res, result);
    } catch (error) {
      handleMediaError(res, error, 'Failed to analyze dead air with toolkit.');
    }
  });

  // Authenticated Range-capable media stream / download endpoint
  router.get('/assets/:assetId/stream', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const info = await service.getAssetStreamInfo(req.session!.workspaceId, req.params.assetId);
      const isDownload = req.query.download === '1' || req.query.download === 'true';

      res.setHeader('Content-Type', info.mimeType);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (isDownload) {
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${info.downloadFileName.replace(/"/g, '')}"`,
        );
      }

      const rangeHeader = req.headers.range;
      if (typeof rangeHeader === 'string' && rangeHeader.startsWith('bytes=')) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
        if (!match) {
          res.status(416).setHeader('Content-Range', `bytes */${info.sizeBytes}`).end();
          return;
        }
        const start = match[1] ? Number(match[1]) : 0;
        const end = match[2] ? Math.min(Number(match[2]), info.sizeBytes - 1) : info.sizeBytes - 1;
        if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= info.sizeBytes) {
          res.status(416).setHeader('Content-Range', `bytes */${info.sizeBytes}`).end();
          return;
        }

        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${info.sizeBytes}`);
        res.setHeader('Content-Length', String(end - start + 1));
        fs.createReadStream(info.absPath, { start, end }).pipe(res);
        return;
      }

      res.status(200);
      res.setHeader('Content-Length', String(info.sizeBytes));
      fs.createReadStream(info.absPath).pipe(res);
    } catch (error) {
      handleMediaError(res, error, 'Failed to stream media asset.');
    }
  });

  // Reusable media processing profiles + honest FFmpeg runtime status
  router.get('/profiles', requireAuth, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const result = await service.listProfiles();
      sendOk(res, result);
    } catch (error) {
      handleMediaError(res, error, 'Failed to load media processing profiles.');
    }
  });

  // Enqueue a processing job for a source media asset
  router.post('/assets/:assetId/process', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const rl = await rateLimiter(`media:process:${req.session!.workspaceId}`, 40, 3600);
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSeconds));
        sendError(res, 429, 'RATE_LIMIT_EXCEEDED', 'Processing job rate limit exceeded. Please retry later.');
        return;
      }

      const body = req.body ?? {};
      const profileRaw = typeof body.profileCode === 'string' ? body.profileCode.toUpperCase() : '';
      if (!VALID_PROFILE_CODES.has(profileRaw as MediaProcessingProfileCodeDto)) {
        sendError(
          res,
          400,
          'INVALID_PROFILE',
          'Valid profileCode is required (ORIGINAL, WEB_1080P, WEB_720P, SHORTS_VERTICAL, AUDIO_ONLY, THUMBNAIL_FRAME).',
        );
        return;
      }

      const cropModeRaw = typeof body.cropMode === 'string' ? body.cropMode.toUpperCase() : undefined;
      if (cropModeRaw && !VALID_CROP_MODES.has(cropModeRaw as ShortsCropModeDto)) {
        sendError(res, 400, 'INVALID_CROP_MODE', 'cropMode must be CENTER, CUSTOM_OFFSET, or BLUR_BACKGROUND.');
        return;
      }

      const result = await service.enqueueProcessingJob(
        {
          workspaceId: req.session!.workspaceId,
          userId: req.session!.sub,
          userEmail: req.session!.email,
          ipAddress: getClientIp(req),
        },
        {
          assetId: req.params.assetId,
          profileCode: profileRaw as MediaProcessingProfileCodeDto,
          startSec: typeof body.startSec === 'number' ? body.startSec : undefined,
          endSec: typeof body.endSec === 'number' ? body.endSec : undefined,
          thumbnailTimestampSec:
            typeof body.thumbnailTimestampSec === 'number' ? body.thumbnailTimestampSec : undefined,
          cropMode: cropModeRaw as ShortsCropModeDto | undefined,
          cropOffsetX: typeof body.cropOffsetX === 'number' ? body.cropOffsetX : undefined,
        },
      );
      sendOk(res, result, 202);
    } catch (error) {
      handleMediaError(res, error, 'Failed to enqueue media processing job.');
    }
  });

  // List processing jobs
  router.get('/jobs', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const statusRaw = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : undefined;
      const result = await service.listJobs({
        workspaceId: req.session!.workspaceId,
        mediaAssetId:
          typeof req.query.mediaAssetId === 'string' && req.query.mediaAssetId.trim()
            ? req.query.mediaAssetId.trim()
            : undefined,
        status: statusRaw && VALID_JOB_STATUSES.has(statusRaw as ProcessingJobStatusDto)
          ? (statusRaw as ProcessingJobStatusDto)
          : undefined,
        limit: Number(req.query.limit) || 30,
        offset: Number(req.query.offset) || 0,
      });
      sendOk(res, result);
    } catch (error) {
      handleMediaError(res, error, 'Failed to list processing jobs.');
    }
  });

  // Get single processing job status
  router.get('/jobs/:jobId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const job = await service.getJob(req.session!.workspaceId, req.params.jobId);
      sendOk(res, { job });
    } catch (error) {
      handleMediaError(res, error, 'Failed to load processing job.');
    }
  });

  // Retry a FAILED or CANCELLED processing job
  router.post('/jobs/:jobId/retry', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const result = await service.retryJob(
        {
          workspaceId: req.session!.workspaceId,
          userId: req.session!.sub,
          userEmail: req.session!.email,
          ipAddress: getClientIp(req),
        },
        req.params.jobId,
      );
      sendOk(res, result, 202);
    } catch (error) {
      handleMediaError(res, error, 'Failed to retry processing job.');
    }
  });

  // Cancel a QUEUED or PROCESSING job
  router.post('/jobs/:jobId/cancel', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const job = await service.cancelJob(
        {
          workspaceId: req.session!.workspaceId,
          userId: req.session!.sub,
          userEmail: req.session!.email,
          ipAddress: getClientIp(req),
        },
        req.params.jobId,
      );
      sendOk(res, { job });
    } catch (error) {
      handleMediaError(res, error, 'Failed to cancel processing job.');
    }
  });

  return router;
}
