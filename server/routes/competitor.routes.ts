import crypto from 'node:crypto';
import express, { Router, type RequestHandler, type Response } from 'express';
import { AiGatewayError } from '../ai/errors.ts';
import { getClientIp, type AuthenticatedRequest } from '../auth.ts';
import { InvalidCompetitorIdentifierError } from '../intelligence/competitor-identifier.ts';
import {
  competitorService,
  CompetitorServiceError,
  type CompetitorService,
} from '../intelligence/competitor.service.ts';
import {
  MAX_SWIPE_PAYLOAD_BYTES,
  ToolkitSwipeError,
} from '../toolkit/toolkit.swipe.ts';
import type { AiProviderId, Locale } from '../types.ts';
import { YouTubeBaseError } from '../youtube/errors.ts';

export interface CompetitorRouterDeps {
  requireAuth: RequestHandler;
  service?: CompetitorService;
}

const VALID_PROVIDERS = new Set<AiProviderId>([
  'gemini',
  'openai',
  'anthropic',
  'custom_openai_compat',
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

function handleCompetitorError(res: Response, error: unknown, fallbackMessage: string) {
  if (error instanceof InvalidCompetitorIdentifierError) {
    sendError(res, error.httpStatus, error.code, error.message);
    return;
  }
  if (error instanceof CompetitorServiceError) {
    sendError(res, error.httpStatus, error.code, error.message);
    return;
  }
  if (error instanceof ToolkitSwipeError) {
    sendError(res, error.httpStatus, error.code, error.message);
    return;
  }
  if (error instanceof YouTubeBaseError) {
    sendError(res, error.httpStatus, error.code, error.message);
    return;
  }
  if (error instanceof AiGatewayError) {
    sendError(res, error.status, error.code, error.message);
    return;
  }
  console.error('[Competitor Intelligence API Error]', error);
  sendError(res, 503, 'COMPETITOR_INTELLIGENCE_ERROR', fallbackMessage);
}

/**
 * Phase 4 Module D Router mounted at `/api/v1/intelligence/competitors`.
 * Strictly public YouTube Data API v3 records only.
 */
export function createCompetitorRouter(deps: CompetitorRouterDeps): Router {
  const router = Router();
  const requireAuth = deps.requireAuth;
  const service = deps.service ?? competitorService;

  // 1. List tracked competitors
  router.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const competitors = await service.listCompetitors(req.session!.workspaceId);
      sendOk(res, { competitors });
    } catch (error) {
      handleCompetitorError(res, error, 'Failed to load tracked competitors.');
    }
  });

  // 2. Add a tracked competitor (201 Created / 409 Conflict)
  router.post('/', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const body = req.body ?? {};
    const identifier =
      typeof body.identifier === 'string'
        ? body.identifier
        : typeof body.channelUrl === 'string'
          ? body.channelUrl
          : typeof body.youtubeChannelId === 'string'
            ? body.youtubeChannelId
            : '';

    try {
      const competitor = await service.addCompetitor({
        workspaceId: req.session!.workspaceId,
        userId: req.session!.sub,
        userEmail: req.session!.email,
        ipAddress: getClientIp(req),
        identifier,
        notes: typeof body.notes === 'string' ? body.notes : undefined,
        tags: Array.isArray(body.tags) ? body.tags : undefined,
      });
      sendOk(res, { competitor }, 201);
    } catch (error) {
      handleCompetitorError(res, error, 'Failed to add competitor channel.');
    }
  });

  // 3. Public-only comparison (registered BEFORE /:competitorId so /compare is never shadowed)
  router.get('/compare', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const rawIds = typeof req.query.competitorIds === 'string' ? req.query.competitorIds : '';
      const competitorIds = rawIds
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const comparison = await service.comparePublicMetrics({
        workspaceId: req.session!.workspaceId,
        channelId:
          typeof req.query.channelId === 'string' && req.query.channelId.trim()
            ? req.query.channelId.trim()
            : undefined,
        competitorIds: competitorIds.length > 0 ? competitorIds : undefined,
      });
      sendOk(res, comparison);
    } catch (error) {
      handleCompetitorError(res, error, 'Failed to load public competitor comparison.');
    }
  });

  // 4. Competitor detail with snapshots & recent public videos
  router.get('/:competitorId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const detail = await service.getCompetitorDetail(
        req.session!.workspaceId,
        req.params.competitorId,
      );
      sendOk(res, detail);
    } catch (error) {
      handleCompetitorError(res, error, 'Failed to load competitor channel detail.');
    }
  });

  // 5. Update competitor notes, tags, or tracking status
  router.patch('/:competitorId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const body = req.body ?? {};
    try {
      const competitor = await service.updateCompetitor({
        workspaceId: req.session!.workspaceId,
        userId: req.session!.sub,
        userEmail: req.session!.email,
        ipAddress: getClientIp(req),
        competitorId: req.params.competitorId,
        notes: body.notes !== undefined ? (body.notes === null ? null : String(body.notes)) : undefined,
        tags: Array.isArray(body.tags) ? body.tags : undefined,
        status: body.status === 'ACTIVE' || body.status === 'PAUSED' ? body.status : undefined,
      });
      sendOk(res, { competitor });
    } catch (error) {
      handleCompetitorError(res, error, 'Failed to update competitor.');
    }
  });

  // 6. Delete tracked competitor (204 No Content)
  router.delete('/:competitorId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      await service.deleteCompetitor({
        workspaceId: req.session!.workspaceId,
        userId: req.session!.sub,
        userEmail: req.session!.email,
        ipAddress: getClientIp(req),
        competitorId: req.params.competitorId,
      });
      res.status(204).send();
    } catch (error) {
      handleCompetitorError(res, error, 'Failed to remove competitor.');
    }
  });

  // 7. Paginated public videos for a competitor
  router.get(
    '/:competitorId/videos',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const sortRaw = typeof req.query.sort === 'string' ? req.query.sort : 'publishedAt';
        const sort =
          sortRaw === 'views' || sortRaw === 'likes' || sortRaw === 'publishedAt'
            ? sortRaw
            : 'publishedAt';
        const result = await service.listCompetitorVideos({
          workspaceId: req.session!.workspaceId,
          competitorId: req.params.competitorId,
          sort,
          limit: Number(req.query.limit) || 25,
          offset: Number(req.query.offset) || 0,
        });
        sendOk(res, result);
      } catch (error) {
        handleCompetitorError(res, error, 'Failed to load competitor public videos.');
      }
    },
  );

  // 8. Trigger public competitor sync (202 Accepted / 409 Conflict)
  router.post(
    '/:competitorId/sync',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const result = await service.triggerCompetitorSync({
          workspaceId: req.session!.workspaceId,
          userId: req.session!.sub,
          userEmail: req.session!.email,
          ipAddress: getClientIp(req),
          competitorId: req.params.competitorId,
        });
        sendOk(res, result, 202);
      } catch (error) {
        handleCompetitorError(res, error, 'Failed to trigger competitor sync.');
      }
    },
  );

  // 9. Grounded AI content pattern summary for tracked public records
  router.post(
    '/:competitorId/insights',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const body = req.body ?? {};
      const locale: Locale = body.locale === 'ar' || body.language === 'ar' ? 'ar' : 'en';
      const overrideProviderId =
        typeof body.providerId === 'string' && VALID_PROVIDERS.has(body.providerId as AiProviderId)
          ? (body.providerId as AiProviderId)
          : undefined;
      const overrideModel =
        typeof body.model === 'string' && body.model.trim() ? body.model.trim() : undefined;

      try {
        const insights = await service.generateCompetitorInsights({
          workspaceId: req.session!.workspaceId,
          userId: req.session!.sub,
          userEmail: req.session!.email,
          ipAddress: getClientIp(req),
          competitorId: req.params.competitorId,
          locale,
          overrideProviderId,
          overrideModel,
        });
        sendOk(res, insights);
      } catch (error) {
        handleCompetitorError(res, error, 'Failed to generate competitor pattern insights.');
      }
    },
  );

  return router;
}

/**
 * Phase 8 Part 8 Router mounted at `/api/v1/intelligence/competitor`.
 * Exposes `POST /swipe-toolkit` backed by the vendored `yt-viral/swipe.py` script.
 */
export function createCompetitorSwipeRouter(deps: CompetitorRouterDeps): Router {
  const router = Router();
  const requireAuth = deps.requireAuth;
  const service = deps.service ?? competitorService;

  router.post(
    '/swipe-toolkit',
    requireAuth,
    express.json({ limit: '1.2mb' }),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = (req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? req.body
          : {}) as Record<string, unknown>;

        if (body.videos === undefined) {
          sendError(res, 400, 'INVALID_SWIPE_INPUT', 'videos must be a non-empty JSON array.');
          return;
        }

        const rawBytes = Buffer.byteLength(JSON.stringify(body), 'utf8');
        if (rawBytes > MAX_SWIPE_PAYLOAD_BYTES) {
          sendError(res, 400, 'INVALID_SWIPE_INPUT', 'Request payload exceeds the 1 MB size limit.');
          return;
        }

        let min: number | undefined;
        if (body.min !== undefined && body.min !== null && body.min !== '') {
          const parsedMin = typeof body.min === 'number' ? body.min : Number(body.min);
          if (!Number.isFinite(parsedMin) || parsedMin < 0.1 || parsedMin > 1000) {
            sendError(
              res,
              400,
              'INVALID_SWIPE_INPUT',
              'min threshold must be a finite number between 0.1 and 1000.',
            );
            return;
          }
          min = parsedMin;
        }

        const result = await service.analyzeSwipeWithToolkit({
          workspaceId: req.session!.workspaceId,
          userId: req.session!.sub,
          userEmail: req.session!.email,
          ipAddress: getClientIp(req),
          videos: body.videos,
          min,
        });

        sendOk(res, result);
      } catch (error) {
        handleCompetitorError(res, error, 'Failed to rank outlier videos with toolkit.');
      }
    },
  );

  return router;
}
