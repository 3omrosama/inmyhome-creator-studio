import crypto from 'node:crypto';
import { Router, type RequestHandler, type Response } from 'express';
import { AiGatewayError } from '../ai/errors.ts';
import { getClientIp, type AuthenticatedRequest } from '../auth.ts';
import type { AiProviderId, Locale } from '../types.ts';
import {
  AnalyticsInputError,
  channelAnalyticsService,
  type ChannelAnalyticsService,
} from '../analytics/analytics.service.ts';
import {
  audienceRetentionService,
  RetentionConflictError,
  type AudienceRetentionService,
} from '../analytics/retention.service.ts';

export interface AnalyticsRouterDeps {
  requireAuth: RequestHandler;
  analyticsService?: ChannelAnalyticsService;
  retentionService?: AudienceRetentionService;
}

const VALID_SORT_FIELDS = new Set([
  'views',
  'watchTime',
  'avgViewPercentage',
  'avgViewDuration',
  'subscribers',
  'publishedAt',
]);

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

function handleAnalyticsError(res: Response, error: unknown, fallbackMessage: string) {
  if (error instanceof AnalyticsInputError) {
    sendError(res, error.httpStatus, error.code, error.message);
    return;
  }
  if (error instanceof RetentionConflictError) {
    sendError(res, error.httpStatus, error.code, error.message);
    return;
  }
  if (error instanceof AiGatewayError) {
    sendError(res, error.status, error.code, error.message);
    return;
  }
  console.error('[Analytics API Error]', error);
  sendError(res, 503, 'ANALYTICS_ERROR', fallbackMessage);
}

/**
 * Phase 4 Modules A & B Router mounted at `/api/v1/analytics`.
 * Preserves Phase 2 `/api/v1/youtube/channels/:channelId/analytics` intact.
 */
export function createAnalyticsRouter(deps: AnalyticsRouterDeps): Router {
  const router = Router();
  const requireAuth = deps.requireAuth;
  const analyticsService = deps.analyticsService ?? channelAnalyticsService;
  const retentionService = deps.retentionService ?? audienceRetentionService;

  // Module A: Channel Overview with period comparisons & freshness
  router.get('/overview', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const overview = await analyticsService.getOverview({
        workspaceId: req.session!.workspaceId,
        channelId: typeof req.query.channelId === 'string' && req.query.channelId.trim()
          ? req.query.channelId.trim()
          : undefined,
        preset: typeof req.query.preset === 'string' ? req.query.preset : undefined,
        startDate: typeof req.query.startDate === 'string' ? req.query.startDate.trim() : undefined,
        endDate: typeof req.query.endDate === 'string' ? req.query.endDate.trim() : undefined,
      });
      sendOk(res, overview);
    } catch (error) {
      handleAnalyticsError(res, error, 'Failed to load channel analytics overview.');
    }
  });

  // Module A: Channel Daily Timeseries
  router.get('/timeseries', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const timeseries = await analyticsService.getTimeseries({
        workspaceId: req.session!.workspaceId,
        channelId: typeof req.query.channelId === 'string' && req.query.channelId.trim()
          ? req.query.channelId.trim()
          : undefined,
        preset: typeof req.query.preset === 'string' ? req.query.preset : undefined,
        startDate: typeof req.query.startDate === 'string' ? req.query.startDate.trim() : undefined,
        endDate: typeof req.query.endDate === 'string' ? req.query.endDate.trim() : undefined,
      });
      sendOk(res, timeseries);
    } catch (error) {
      handleAnalyticsError(res, error, 'Failed to load analytics timeseries.');
    }
  });

  // Module A: Searchable, sortable, paginated Video Analytics table
  router.get('/videos', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const sortRaw = typeof req.query.sort === 'string' ? req.query.sort : 'views';
      const sort = VALID_SORT_FIELDS.has(sortRaw)
        ? (sortRaw as
            | 'views'
            | 'watchTime'
            | 'avgViewPercentage'
            | 'avgViewDuration'
            | 'subscribers'
            | 'publishedAt')
        : 'views';
      const order = req.query.order === 'asc' ? 'asc' : 'desc';

      const result = await analyticsService.listVideos({
        workspaceId: req.session!.workspaceId,
        channelId: typeof req.query.channelId === 'string' && req.query.channelId.trim()
          ? req.query.channelId.trim()
          : undefined,
        preset: typeof req.query.preset === 'string' ? req.query.preset : undefined,
        startDate: typeof req.query.startDate === 'string' ? req.query.startDate.trim() : undefined,
        endDate: typeof req.query.endDate === 'string' ? req.query.endDate.trim() : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        sort,
        order,
        limit: Number(req.query.limit) || 25,
        offset: Number(req.query.offset) || 0,
      });
      sendOk(res, result);
    } catch (error) {
      handleAnalyticsError(res, error, 'Failed to load video analytics list.');
    }
  });

  // Module A: Video Analytics Detail drilldown
  router.get('/videos/:videoId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const detail = await analyticsService.getVideoDetail({
        workspaceId: req.session!.workspaceId,
        videoId: req.params.videoId,
        preset: typeof req.query.preset === 'string' ? req.query.preset : undefined,
        startDate: typeof req.query.startDate === 'string' ? req.query.startDate.trim() : undefined,
        endDate: typeof req.query.endDate === 'string' ? req.query.endDate.trim() : undefined,
      });
      sendOk(res, detail);
    } catch (error) {
      handleAnalyticsError(res, error, 'Failed to load video analytics detail.');
    }
  });

  // Module B: Audience Retention curve for an owned video
  router.get('/retention/:videoId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const refresh = req.query.refresh === 'true' || req.query.refresh === '1';
      const report = await retentionService.getVideoRetention({
        workspaceId: req.session!.workspaceId,
        videoId: req.params.videoId,
        refresh,
      });
      sendOk(res, report);
    } catch (error) {
      handleAnalyticsError(res, error, 'Failed to load audience retention report.');
    }
  });

  // Module B: Grounded AI Retention Insights (returns 409 when retention curve unavailable)
  router.post(
    '/retention/:videoId/insights',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = req.body ?? {};
        const locale: Locale = body.locale === 'ar' || body.language === 'ar' ? 'ar' : 'en';
        const overrideProviderId =
          typeof body.providerId === 'string' && VALID_PROVIDERS.has(body.providerId as AiProviderId)
            ? (body.providerId as AiProviderId)
            : undefined;
        const overrideModel =
          typeof body.model === 'string' && body.model.trim() ? body.model.trim() : undefined;

        const insights = await retentionService.generateRetentionInsights({
          workspaceId: req.session!.workspaceId,
          userId: req.session!.sub,
          userEmail: req.session!.email,
          ipAddress: getClientIp(req),
          videoId: req.params.videoId,
          locale,
          overrideProviderId,
          overrideModel,
        });
        sendOk(res, insights);
      } catch (error) {
        handleAnalyticsError(res, error, 'Failed to generate retention insights.');
      }
    },
  );

  return router;
}
