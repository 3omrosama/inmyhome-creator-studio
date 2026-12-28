import crypto from 'node:crypto';
import {
  YouTubeMetricAvailability,
  YouTubeSyncMode,
  YouTubeSyncType,
} from '@prisma/client';
import { Router, type Request, type RequestHandler, type Response } from 'express';
import { getClientIp, type AuthenticatedRequest } from '../auth.ts';
import { getRuntimeConfig } from '../config/env.ts';
import { RedisStateStoreUnavailableError } from '../redis/client.ts';
import {
  youtubeRepository,
  type YouTubeAnalyticsDailyDto,
  type YouTubeRepository,
} from '../repositories/youtube.repository.ts';
import { YOUTUBE_OAUTH_STATE_COOKIE } from '../youtube/config.ts';
import { toSafeYouTubeErrorInfo, YouTubeBaseError } from '../youtube/errors.ts';
import { youtubeOAuthService, type YouTubeOAuthService } from '../youtube/oauth.service.ts';
import { youtubeQuotaService, type YouTubeQuotaService } from '../youtube/quota.service.ts';
import { getDefaultAnalyticsRange } from '../youtube/sync.service.ts';
import {
  youtubeSyncOrchestrator,
  type YouTubeSyncOrchestrator,
} from '../youtube/worker.ts';

export interface YouTubeRouterDeps {
  requireAuth: RequestHandler;
  youtubeRepo?: YouTubeRepository;
  oauthService?: YouTubeOAuthService;
  quotaService?: YouTubeQuotaService;
  syncOrchestrator?: YouTubeSyncOrchestrator;
}

interface MetricSummaryItem {
  value: number | null;
  availability: YouTubeMetricAvailability;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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

function handleYouTubeRouteError(res: Response, error: unknown, fallbackMessage: string) {
  if (error instanceof YouTubeBaseError) {
    sendError(res, error.httpStatus, error.code, error.message);
    return;
  }
  if (error instanceof RedisStateStoreUnavailableError) {
    sendError(res, 503, error.code, error.message);
    return;
  }
  const safe = toSafeYouTubeErrorInfo(error);
  sendError(res, 503, safe.code, fallbackMessage);
}

function aggregateSumMetric(
  rows: YouTubeAnalyticsDailyDto[],
  pickValue: (r: YouTubeAnalyticsDailyDto) => number | null,
  pickAvailability: (r: YouTubeAnalyticsDailyDto) => YouTubeMetricAvailability,
  decimals = 0,
): MetricSummaryItem {
  let hasAvailable = false;
  let hasUnauthorized = false;
  let sum = 0;

  for (const r of rows) {
    const avail = pickAvailability(r);
    const val = pickValue(r);
    if (avail === YouTubeMetricAvailability.AVAILABLE && val !== null) {
      hasAvailable = true;
      sum += val;
    } else if (avail === YouTubeMetricAvailability.UNAUTHORIZED) {
      hasUnauthorized = true;
    }
  }

  if (hasAvailable) {
    return {
      value: decimals > 0 ? Number(sum.toFixed(decimals)) : Math.round(sum),
      availability: YouTubeMetricAvailability.AVAILABLE,
    };
  }
  return {
    value: null,
    availability: hasUnauthorized
      ? YouTubeMetricAvailability.UNAUTHORIZED
      : YouTubeMetricAvailability.UNAVAILABLE,
  };
}

function aggregateAverageMetric(
  rows: YouTubeAnalyticsDailyDto[],
  pickValue: (r: YouTubeAnalyticsDailyDto) => number | null,
  pickAvailability: (r: YouTubeAnalyticsDailyDto) => YouTubeMetricAvailability,
): MetricSummaryItem {
  let count = 0;
  let sum = 0;
  let hasUnauthorized = false;

  for (const r of rows) {
    const avail = pickAvailability(r);
    const val = pickValue(r);
    if (avail === YouTubeMetricAvailability.AVAILABLE && val !== null) {
      count += 1;
      sum += val;
    } else if (avail === YouTubeMetricAvailability.UNAUTHORIZED) {
      hasUnauthorized = true;
    }
  }

  if (count > 0) {
    return {
      value: Number((sum / count).toFixed(2)),
      availability: YouTubeMetricAvailability.AVAILABLE,
    };
  }
  return {
    value: null,
    availability: hasUnauthorized
      ? YouTubeMetricAvailability.UNAUTHORIZED
      : YouTubeMetricAvailability.UNAVAILABLE,
  };
}

function buildAnalyticsSummary(daily: YouTubeAnalyticsDailyDto[]) {
  const views = aggregateSumMetric(
    daily,
    (r) => r.views,
    (r) => r.metricAvailability.views,
  );
  const estimatedMinutesWatched = aggregateSumMetric(
    daily,
    (r) => r.estimatedMinutesWatched,
    (r) => r.metricAvailability.estimatedMinutesWatched,
  );
  const averageViewDurationSec = aggregateAverageMetric(
    daily,
    (r) => r.averageViewDurationSec,
    (r) => r.metricAvailability.averageViewDurationSec,
  );
  const averageViewPercentage = aggregateAverageMetric(
    daily,
    (r) => r.averageViewPercentage,
    (r) => r.metricAvailability.averageViewPercentage,
  );
  const subscribersGained = aggregateSumMetric(
    daily,
    (r) => r.subscribersGained,
    (r) => r.metricAvailability.subscribersGained,
  );
  const subscribersLost = aggregateSumMetric(
    daily,
    (r) => r.subscribersLost,
    (r) => r.metricAvailability.subscribersLost,
  );
  const netSubscribers: MetricSummaryItem =
    subscribersGained.availability === YouTubeMetricAvailability.AVAILABLE &&
    subscribersLost.availability === YouTubeMetricAvailability.AVAILABLE &&
    subscribersGained.value !== null &&
    subscribersLost.value !== null
      ? {
          value: subscribersGained.value - subscribersLost.value,
          availability: YouTubeMetricAvailability.AVAILABLE,
        }
      : {
          value: null,
          availability: YouTubeMetricAvailability.UNAVAILABLE,
        };
  const estimatedRevenueUsd = aggregateSumMetric(
    daily,
    (r) => r.estimatedRevenueUsd,
    (r) => r.revenueAvailability,
    2,
  );

  return {
    daysWithData: daily.length,
    views,
    estimatedMinutesWatched,
    averageViewDurationSec,
    averageViewPercentage,
    subscribersGained,
    subscribersLost,
    netSubscribers,
    estimatedRevenueUsd,
  };
}

/**
 * Phase 2 YouTube API router mounted at `/api/v1/youtube`.
 * Strictly read-only with respect to YouTube content (no upload, edit, delete, or comment reply/moderation routes).
 */
export function createYouTubeRouter(deps: YouTubeRouterDeps): Router {
  const router = Router();
  const requireAuth = deps.requireAuth;
  const youtubeRepo = deps.youtubeRepo ?? youtubeRepository;
  const oauthService = deps.oauthService ?? youtubeOAuthService;
  const quotaService = deps.quotaService ?? youtubeQuotaService;
  const syncOrchestrator = deps.syncOrchestrator ?? youtubeSyncOrchestrator;

  // 1. Safe OAuth & quota public configuration check
  router.get('/config', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    sendOk(res, oauthService.getPublicConfig());
  });

  // 2. Start Google OAuth 2.0 Authorization Code + PKCE flow
  router.post('/oauth/start', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const includeMonetaryScope =
        typeof req.body?.includeMonetaryScope === 'boolean'
          ? req.body.includeMonetaryScope
          : undefined;
      const result = await oauthService.startAuthorizationFlow({
        workspaceId: req.session!.workspaceId,
        userId: req.session!.sub,
        userEmail: req.session!.email,
        includeMonetaryScope,
      });

      const cfg = getRuntimeConfig();
      res.cookie(YOUTUBE_OAUTH_STATE_COOKIE, result.browserNonce, {
        httpOnly: true,
        secure: cfg.cookieSecure,
        sameSite: 'lax',
        path: '/api/v1/youtube/oauth/callback',
        maxAge: result.expiresInSeconds * 1000,
      });

      sendOk(res, {
        authorizationUrl: result.authorizationUrl,
        expiresInSeconds: result.expiresInSeconds,
      });
    } catch (error) {
      handleYouTubeRouteError(res, error, 'Failed to initialize YouTube OAuth flow.');
    }
  });

  // 3. Google OAuth 2.0 callback (validates single-use Redis state + browser nonce cookie)
  router.get('/oauth/callback', async (req: Request, res: Response) => {
    const cfg = getRuntimeConfig();
    const browserNonceCookie =
      typeof req.cookies?.[YOUTUBE_OAUTH_STATE_COOKIE] === 'string'
        ? req.cookies[YOUTUBE_OAUTH_STATE_COOKIE]
        : undefined;

    res.clearCookie(YOUTUBE_OAUTH_STATE_COOKIE, {
      httpOnly: true,
      secure: cfg.cookieSecure,
      sameSite: 'lax',
      path: '/api/v1/youtube/oauth/callback',
    });

    try {
      const state = typeof req.query.state === 'string' ? req.query.state : undefined;
      const code = typeof req.query.code === 'string' ? req.query.code : undefined;
      const errorParam = typeof req.query.error === 'string' ? req.query.error : undefined;

      const result = await oauthService.handleCallback({
        state,
        code,
        errorParam,
        browserNonceCookie,
        ipAddress: getClientIp(req),
      });

      // Best-effort enqueue initial channel & video syncs for discovered channels
      for (const ch of result.channels) {
        await syncOrchestrator
          .enqueueSyncJob({
            workspaceId: result.workspaceId,
            channelId: ch.id,
            syncType: YouTubeSyncType.VIDEO_SYNC,
            mode: YouTubeSyncMode.INITIAL,
          })
          .catch(() => {});
      }

      res.redirect(
        302,
        `/?module=youtube-accounts&oauth=connected&channels=${result.channels.length}`,
      );
    } catch (error) {
      const safe = toSafeYouTubeErrorInfo(error);
      res.redirect(
        302,
        `/?module=youtube-accounts&oauth=error&reason=${encodeURIComponent(safe.code.toLowerCase())}`,
      );
    }
  });

  // 4. List channels in current workspace
  router.get('/channels', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const channels = await youtubeRepo.listChannels(req.session!.workspaceId);
      sendOk(res, { channels });
    } catch (error) {
      handleYouTubeRouteError(res, error, 'Failed to load YouTube channels.');
    }
  });

  // 5. Channel detail (workspace-scoped)
  router.get(
    '/channels/:channelId',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const workspaceId = req.session!.workspaceId;
        const channel = await youtubeRepo.getChannelById(workspaceId, req.params.channelId);
        if (!channel) {
          sendError(res, 404, 'CHANNEL_NOT_FOUND', 'YouTube channel was not found.');
          return;
        }
        const recentSyncJobs = await youtubeRepo.listSyncJobs({
          workspaceId,
          channelId: channel.id,
          limit: 10,
        });
        sendOk(res, { channel, recentSyncJobs });
      } catch (error) {
        handleYouTubeRouteError(res, error, 'Failed to load YouTube channel details.');
      }
    },
  );

  // 6. Soft-disconnect channel & revoke tokens (preserves historical data)
  router.post(
    '/channels/:channelId/disconnect',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const result = await oauthService.disconnectChannel({
          workspaceId: req.session!.workspaceId,
          channelId: req.params.channelId,
          actorUserId: req.session!.sub,
          actorEmail: req.session!.email,
          ipAddress: getClientIp(req),
        });
        sendOk(res, result);
      } catch (error) {
        handleYouTubeRouteError(res, error, 'Failed to disconnect YouTube channel.');
      }
    },
  );

  // 7. Paginated videos for a channel (workspace-scoped)
  router.get(
    '/channels/:channelId/videos',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const workspaceId = req.session!.workspaceId;
        const channel = await youtubeRepo.getChannelById(workspaceId, req.params.channelId);
        if (!channel) {
          sendError(res, 404, 'CHANNEL_NOT_FOUND', 'YouTube channel was not found.');
          return;
        }

        const sortRaw = typeof req.query.sort === 'string' ? req.query.sort : 'publishedAt';
        const sort =
          sortRaw === 'views' || sortRaw === 'likes' || sortRaw === 'publishedAt'
            ? sortRaw
            : 'publishedAt';

        const result = await youtubeRepo.listVideos({
          workspaceId,
          channelId: channel.id,
          search: typeof req.query.search === 'string' ? req.query.search : undefined,
          privacyStatus:
            typeof req.query.privacyStatus === 'string' ? req.query.privacyStatus : undefined,
          availabilityStatus:
            typeof req.query.availabilityStatus === 'string'
              ? req.query.availabilityStatus
              : undefined,
          sort,
          limit: Number(req.query.limit) || 25,
          offset: Number(req.query.offset) || 0,
        });

        sendOk(res, {
          channelId: channel.id,
          videos: result.videos,
          total: result.total,
        });
      } catch (error) {
        handleYouTubeRouteError(res, error, 'Failed to load channel videos.');
      }
    },
  );

  // 8. Single video detail (workspace-scoped)
  router.get('/videos/:videoId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const video = await youtubeRepo.getVideoById(req.session!.workspaceId, req.params.videoId);
      if (!video) {
        sendError(res, 404, 'VIDEO_NOT_FOUND', 'YouTube video was not found.');
        return;
      }
      sendOk(res, { video });
    } catch (error) {
      handleYouTubeRouteError(res, error, 'Failed to load video details.');
    }
  });

  // 9. Channel & video-level analytics report (explicit 0 vs UNAVAILABLE vs UNAUTHORIZED)
  router.get(
    '/channels/:channelId/analytics',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const workspaceId = req.session!.workspaceId;
        const channel = await youtubeRepo.getChannelById(workspaceId, req.params.channelId);
        if (!channel) {
          sendError(res, 404, 'CHANNEL_NOT_FOUND', 'YouTube channel was not found.');
          return;
        }

        const defaults = getDefaultAnalyticsRange();
        const startDate =
          typeof req.query.startDate === 'string' && req.query.startDate.trim()
            ? req.query.startDate.trim()
            : defaults.startDate;
        const endDate =
          typeof req.query.endDate === 'string' && req.query.endDate.trim()
            ? req.query.endDate.trim()
            : defaults.endDate;

        if (!DATE_RE.test(startDate) || !DATE_RE.test(endDate) || startDate > endDate) {
          sendError(
            res,
            400,
            'INVALID_DATE_RANGE',
            'startDate and endDate must be valid YYYY-MM-DD dates with startDate <= endDate.',
          );
          return;
        }

        const report = await youtubeRepo.getChannelAnalyticsReport({
          workspaceId,
          channelId: channel.id,
          startDate,
          endDate,
        });

        sendOk(res, {
          channelId: channel.id,
          startDate,
          endDate,
          daily: report.daily,
          summary: buildAnalyticsSummary(report.daily),
          videoPerformance: report.videoPerformance,
        });
      } catch (error) {
        handleYouTubeRouteError(res, error, 'Failed to load channel analytics.');
      }
    },
  );

  // 10. Read-only comments & replies explorer (strictly GET; no write/moderation routes exist)
  router.get(
    '/channels/:channelId/comments',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const workspaceId = req.session!.workspaceId;
        const channel = await youtubeRepo.getChannelById(workspaceId, req.params.channelId);
        if (!channel) {
          sendError(res, 404, 'CHANNEL_NOT_FOUND', 'YouTube channel was not found.');
          return;
        }

        const result = await youtubeRepo.listCommentsWithReplies({
          workspaceId,
          channelId: channel.id,
          videoId: typeof req.query.videoId === 'string' ? req.query.videoId : undefined,
          search: typeof req.query.search === 'string' ? req.query.search : undefined,
          limit: Number(req.query.limit) || 25,
          offset: Number(req.query.offset) || 0,
        });

        sendOk(res, {
          channelId: channel.id,
          readOnly: true,
          comments: result.comments,
          total: result.total,
        });
      } catch (error) {
        handleYouTubeRouteError(res, error, 'Failed to load comments.');
      }
    },
  );

  // 11. List YouTubeSyncJob records
  router.get('/sync/jobs', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const jobs = await youtubeRepo.listSyncJobs({
        workspaceId: req.session!.workspaceId,
        channelId: typeof req.query.channelId === 'string' ? req.query.channelId : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        syncType: typeof req.query.syncType === 'string' ? req.query.syncType : undefined,
        limit: Number(req.query.limit) || 50,
      });
      sendOk(res, { jobs });
    } catch (error) {
      handleYouTubeRouteError(res, error, 'Failed to load sync jobs.');
    }
  });

  // 12. Trigger a manual background sync job (with deduplication & quota guard)
  router.post('/sync/trigger', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const { channelId, syncType, mode, startDate, endDate, videoId } = req.body ?? {};
    if (typeof channelId !== 'string' || !channelId.trim()) {
      sendError(res, 400, 'INVALID_INPUT', 'channelId is required.');
      return;
    }
    const triggerableTypes: YouTubeSyncType[] = [
      YouTubeSyncType.CHANNEL_SYNC,
      YouTubeSyncType.VIDEO_SYNC,
      YouTubeSyncType.ANALYTICS_SYNC,
      YouTubeSyncType.COMMENTS_SYNC,
    ];
    if (!triggerableTypes.includes(syncType)) {
      sendError(
        res,
        400,
        'INVALID_SYNC_TYPE',
        'syncType must be CHANNEL_SYNC, VIDEO_SYNC, ANALYTICS_SYNC, or COMMENTS_SYNC.',
      );
      return;
    }
    const resolvedMode: YouTubeSyncMode =
      mode === YouTubeSyncMode.INITIAL || mode === YouTubeSyncMode.MANUAL
        ? mode
        : YouTubeSyncMode.INCREMENTAL;

    if (
      (startDate !== undefined && (typeof startDate !== 'string' || !DATE_RE.test(startDate))) ||
      (endDate !== undefined && (typeof endDate !== 'string' || !DATE_RE.test(endDate)))
    ) {
      sendError(res, 400, 'INVALID_DATE_RANGE', 'Optional startDate/endDate must be YYYY-MM-DD.');
      return;
    }
    if (startDate && endDate && startDate > endDate) {
      sendError(res, 400, 'INVALID_DATE_RANGE', 'startDate must be <= endDate.');
      return;
    }

    try {
      const result = await syncOrchestrator.enqueueSyncJob({
        workspaceId: req.session!.workspaceId,
        channelId: channelId.trim(),
        syncType,
        mode: resolvedMode,
        options: {
          startDate,
          endDate,
          videoId: typeof videoId === 'string' && videoId.trim() ? videoId.trim() : undefined,
        },
        actorUserId: req.session!.sub,
        actorEmail: req.session!.email,
        ipAddress: getClientIp(req),
      });
      sendOk(res, result, result.deduplicated ? 200 : 202);
    } catch (error) {
      handleYouTubeRouteError(res, error, 'Failed to enqueue YouTube sync job.');
    }
  });

  // 13. Retry a failed or quota-deferred sync job
  router.post(
    '/sync/jobs/:jobId/retry',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const result = await syncOrchestrator.retrySyncJob({
          workspaceId: req.session!.workspaceId,
          jobId: req.params.jobId,
          actorUserId: req.session!.sub,
          actorEmail: req.session!.email,
          ipAddress: getClientIp(req),
        });
        sendOk(res, result, result.deduplicated ? 200 : 202);
      } catch (error) {
        handleYouTubeRouteError(res, error, 'Failed to retry sync job.');
      }
    },
  );

  // 14. Pacific Time daily quota monitoring report
  router.get('/quota', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const quota = await quotaService.getDailyReport(req.session!.workspaceId);
      sendOk(res, { quota });
    } catch (error) {
      handleYouTubeRouteError(res, error, 'Failed to load YouTube quota metrics.');
    }
  });

  return router;
}
