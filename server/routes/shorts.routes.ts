import crypto from 'node:crypto';
import { Router, type RequestHandler, type Response } from 'express';
import { AiGatewayError } from '../ai/errors.ts';
import { getClientIp, type AuthenticatedRequest } from '../auth.ts';
import { ChaptersServiceError } from '../chapters/chapters.service.ts';
import {
  shortsService,
  ShortsServiceError,
  type ShortsService,
} from '../shorts/shorts.service.ts';
import type { AiProviderId, Locale, ShortsCropModeDto } from '../types.ts';

export interface ShortsRouterDeps {
  requireAuth: RequestHandler;
  service?: ShortsService;
}

const VALID_PROVIDERS = new Set<AiProviderId>([
  'gemini',
  'openai',
  'anthropic',
  'custom_openai_compat',
]);

const VALID_CROP_MODES = new Set<ShortsCropModeDto>([
  'CENTER',
  'CUSTOM_OFFSET',
  'BLUR_BACKGROUND',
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

function handleShortsError(res: Response, error: unknown, fallbackMessage: string) {
  if (error instanceof ShortsServiceError || error instanceof ChaptersServiceError) {
    sendError(res, error.httpStatus, error.code, error.message);
    return;
  }
  if (error instanceof AiGatewayError) {
    sendError(res, error.status, error.code, error.message);
    return;
  }
  console.error('[Shorts API Error]', error);
  sendError(res, 503, 'SHORTS_BACKEND_ERROR', fallbackMessage);
}

/**
 * Video-scoped Shorts Discovery router mounted at `/api/v1/videos`.
 * Endpoints:
 *  - POST /api/v1/videos/:videoId/shorts/discover
 *  - GET  /api/v1/videos/:videoId/shorts/candidates
 */
export function createVideoShortsRouter(deps: ShortsRouterDeps): Router {
  const router = Router();
  const requireAuth = deps.requireAuth;
  const service = deps.service ?? shortsService;

  router.post('/:videoId/shorts/discover', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body ?? {};
      const locale: Locale = body.locale === 'ar' || body.language === 'ar' ? 'ar' : 'en';
      const overrideProviderId =
        typeof body.providerId === 'string' && VALID_PROVIDERS.has(body.providerId as AiProviderId)
          ? (body.providerId as AiProviderId)
          : undefined;
      const overrideModel =
        typeof body.model === 'string' && body.model.trim() ? body.model.trim() : undefined;

      const result = await service.discoverShorts(
        {
          workspaceId: req.session!.workspaceId,
          userId: req.session!.sub,
          userEmail: req.session!.email,
          ipAddress: getClientIp(req),
        },
        req.params.videoId,
        {
          locale,
          maxCandidates: typeof body.maxCandidates === 'number' ? body.maxCandidates : undefined,
          minDurationSec: typeof body.minDurationSec === 'number' ? body.minDurationSec : undefined,
          maxDurationSec: typeof body.maxDurationSec === 'number' ? body.maxDurationSec : undefined,
          overrideProviderId,
          overrideModel,
        },
      );
      sendOk(res, result, 202);
    } catch (error) {
      handleShortsError(res, error, 'Failed to discover Shorts candidates.');
    }
  });

  router.get('/:videoId/shorts/candidates', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const result = await service.listCandidates(req.session!.workspaceId, req.params.videoId);
      sendOk(res, result);
    } catch (error) {
      handleShortsError(res, error, 'Failed to list Shorts candidates.');
    }
  });

  return router;
}

/**
 * Candidate-scoped Shorts router mounted at `/api/v1/shorts`.
 * Endpoints:
 *  - GET  /api/v1/shorts/candidates/:candidateId
 *  - PUT  /api/v1/shorts/candidates/:candidateId
 *  - POST /api/v1/shorts/candidates/:candidateId/approve
 *  - POST /api/v1/shorts/candidates/:candidateId/render
 *  - GET  /api/v1/shorts/candidates/:candidateId/jobs/:jobId
 *  - GET  /api/v1/shorts/candidates/:candidateId/output
 */
export function createShortsCandidatesRouter(deps: ShortsRouterDeps): Router {
  const router = Router();
  const requireAuth = deps.requireAuth;
  const service = deps.service ?? shortsService;

  router.get('/candidates/:candidateId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const candidate = await service.getCandidate(req.session!.workspaceId, req.params.candidateId);
      sendOk(res, { candidate });
    } catch (error) {
      handleShortsError(res, error, 'Failed to load Shorts candidate.');
    }
  });

  router.put('/candidates/:candidateId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body ?? {};
      const cropModeRaw = typeof body.cropMode === 'string' ? body.cropMode.toUpperCase() : undefined;
      if (cropModeRaw && !VALID_CROP_MODES.has(cropModeRaw as ShortsCropModeDto)) {
        sendError(res, 400, 'INVALID_CROP_MODE', 'cropMode must be CENTER, CUSTOM_OFFSET, or BLUR_BACKGROUND.');
        return;
      }

      const statusRaw =
        body.status === 'DISCOVERED' || body.status === 'REJECTED' ? body.status : undefined;

      const candidate = await service.updateCandidate(
        {
          workspaceId: req.session!.workspaceId,
          userId: req.session!.sub,
          userEmail: req.session!.email,
          ipAddress: getClientIp(req),
        },
        req.params.candidateId,
        {
          expectedVersion: typeof body.expectedVersion === 'number' ? body.expectedVersion : undefined,
          startSec: typeof body.startSec === 'number' ? body.startSec : undefined,
          endSec: typeof body.endSec === 'number' ? body.endSec : undefined,
          title: typeof body.title === 'string' ? body.title : undefined,
          explanation: typeof body.explanation === 'string' ? body.explanation : undefined,
          transcriptExcerpt: typeof body.transcriptExcerpt === 'string' ? body.transcriptExcerpt : undefined,
          cropMode: cropModeRaw as ShortsCropModeDto | undefined,
          cropOffsetX: typeof body.cropOffsetX === 'number' ? body.cropOffsetX : undefined,
          burnSubtitles: typeof body.burnSubtitles === 'boolean' ? body.burnSubtitles : undefined,
          status: statusRaw,
        },
      );
      sendOk(res, { candidate });
    } catch (error) {
      handleShortsError(res, error, 'Failed to update Shorts candidate.');
    }
  });

  router.post('/candidates/:candidateId/approve', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const candidate = await service.approveCandidate(
        {
          workspaceId: req.session!.workspaceId,
          userId: req.session!.sub,
          userEmail: req.session!.email,
          ipAddress: getClientIp(req),
        },
        req.params.candidateId,
      );
      sendOk(res, { candidate });
    } catch (error) {
      handleShortsError(res, error, 'Failed to approve Shorts candidate.');
    }
  });

  router.post('/candidates/:candidateId/render', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body ?? {};
      const cropModeRaw = typeof body.cropMode === 'string' ? body.cropMode.toUpperCase() : undefined;
      if (cropModeRaw && !VALID_CROP_MODES.has(cropModeRaw as ShortsCropModeDto)) {
        sendError(res, 400, 'INVALID_CROP_MODE', 'cropMode must be CENTER, CUSTOM_OFFSET, or BLUR_BACKGROUND.');
        return;
      }

      const result = await service.renderCandidate(
        {
          workspaceId: req.session!.workspaceId,
          userId: req.session!.sub,
          userEmail: req.session!.email,
          ipAddress: getClientIp(req),
        },
        req.params.candidateId,
        {
          sourceAssetId: typeof body.sourceAssetId === 'string' ? body.sourceAssetId : undefined,
          cropMode: cropModeRaw as ShortsCropModeDto | undefined,
          cropOffsetX: typeof body.cropOffsetX === 'number' ? body.cropOffsetX : undefined,
          burnSubtitles: typeof body.burnSubtitles === 'boolean' ? body.burnSubtitles : undefined,
        },
      );
      sendOk(res, result, 202);
    } catch (error) {
      handleShortsError(res, error, 'Failed to enqueue vertical Shorts render.');
    }
  });

  router.get('/candidates/:candidateId/jobs/:jobId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const renderJob = await service.getRenderJob(
        req.session!.workspaceId,
        req.params.candidateId,
        req.params.jobId,
      );
      sendOk(res, { renderJob });
    } catch (error) {
      handleShortsError(res, error, 'Failed to load Shorts render job.');
    }
  });

  router.get('/candidates/:candidateId/output', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const output = await service.getCandidateOutput(
        req.session!.workspaceId,
        req.params.candidateId,
      );
      sendOk(res, output);
    } catch (error) {
      handleShortsError(res, error, 'Failed to load rendered Short output.');
    }
  });

  return router;
}
