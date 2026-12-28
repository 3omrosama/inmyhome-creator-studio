import crypto from 'node:crypto';
import { Router, type RequestHandler, type Response } from 'express';
import { getClientIp, type AuthenticatedRequest } from '../auth.ts';
import {
  CommentsIntelligenceError,
  commentsIntelligenceService,
  type CommentsIntelligenceService,
} from '../intelligence/comments-intelligence.service.ts';
import type { AiProviderId, CommentSentimentDto, Locale, SpamRiskLevelDto } from '../types.ts';

export interface CommentsIntelligenceRouterDeps {
  requireAuth: RequestHandler;
  service?: CommentsIntelligenceService;
}

const VALID_SENTIMENTS = new Set<CommentSentimentDto>([
  'POSITIVE',
  'NEUTRAL',
  'NEGATIVE',
  'MIXED',
  'UNKNOWN',
]);

const VALID_SPAM = new Set<SpamRiskLevelDto>(['LOW', 'MEDIUM', 'HIGH', 'UNKNOWN']);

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

function handleCommentsError(res: Response, error: unknown, fallbackMessage: string) {
  if (error instanceof CommentsIntelligenceError) {
    sendError(res, error.httpStatus, error.code, error.message);
    return;
  }
  console.error('[Comments Intelligence API Error]', error);
  sendError(res, 503, 'COMMENTS_INTELLIGENCE_ERROR', fallbackMessage);
}

/**
 * Phase 4 Module C Router mounted at `/api/v1/intelligence/comments`.
 * STRICTLY READ-ONLY regarding YouTube comments:
 * NO reply posting, NO deletion, NO hiding, NO moderation actions exist.
 */
export function createCommentsIntelligenceRouter(deps: CommentsIntelligenceRouterDeps): Router {
  const router = Router();
  const requireAuth = deps.requireAuth;
  const service = deps.service ?? commentsIntelligenceService;

  router.get('/summary', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const summary = await service.getSummary({
        workspaceId: req.session!.workspaceId,
        channelId: typeof req.query.channelId === 'string' && req.query.channelId.trim()
          ? req.query.channelId.trim()
          : undefined,
        videoId: typeof req.query.videoId === 'string' && req.query.videoId.trim() && req.query.videoId !== 'all'
          ? req.query.videoId.trim()
          : undefined,
      });
      sendOk(res, summary);
    } catch (error) {
      handleCommentsError(res, error, 'Failed to load comments intelligence summary.');
    }
  });

  router.get('/sentiment', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const rawSentiment = typeof req.query.sentiment === 'string' ? req.query.sentiment.toUpperCase() : '';
      const rawSpam = typeof req.query.spamRisk === 'string' ? req.query.spamRisk.toUpperCase() : '';
      const result = await service.getSentimentList({
        workspaceId: req.session!.workspaceId,
        channelId: typeof req.query.channelId === 'string' && req.query.channelId.trim()
          ? req.query.channelId.trim()
          : undefined,
        videoId: typeof req.query.videoId === 'string' && req.query.videoId.trim() && req.query.videoId !== 'all'
          ? req.query.videoId.trim()
          : undefined,
        sentiment: VALID_SENTIMENTS.has(rawSentiment as CommentSentimentDto)
          ? (rawSentiment as CommentSentimentDto)
          : undefined,
        spamRisk: VALID_SPAM.has(rawSpam as SpamRiskLevelDto)
          ? (rawSpam as SpamRiskLevelDto)
          : undefined,
        limit: Number(req.query.limit) || 25,
        offset: Number(req.query.offset) || 0,
      });
      sendOk(res, result);
    } catch (error) {
      handleCommentsError(res, error, 'Failed to load comment sentiment analysis.');
    }
  });

  router.get('/topics', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const result = await service.getTopics({
        workspaceId: req.session!.workspaceId,
        channelId: typeof req.query.channelId === 'string' && req.query.channelId.trim()
          ? req.query.channelId.trim()
          : undefined,
        videoId: typeof req.query.videoId === 'string' && req.query.videoId.trim() && req.query.videoId !== 'all'
          ? req.query.videoId.trim()
          : undefined,
        limit: Number(req.query.limit) || 30,
      });
      sendOk(res, result);
    } catch (error) {
      handleCommentsError(res, error, 'Failed to load comment topic clusters.');
    }
  });

  router.get('/questions', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const result = await service.getQuestions({
        workspaceId: req.session!.workspaceId,
        channelId: typeof req.query.channelId === 'string' && req.query.channelId.trim()
          ? req.query.channelId.trim()
          : undefined,
        videoId: typeof req.query.videoId === 'string' && req.query.videoId.trim() && req.query.videoId !== 'all'
          ? req.query.videoId.trim()
          : undefined,
        limit: Number(req.query.limit) || 25,
        offset: Number(req.query.offset) || 0,
      });
      sendOk(res, result);
    } catch (error) {
      handleCommentsError(res, error, 'Failed to load viewer questions.');
    }
  });

  router.post('/analyze', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const body = req.body ?? {};
    if (typeof body.channelId !== 'string' || !body.channelId.trim()) {
      sendError(res, 400, 'INVALID_INPUT', 'channelId is required to trigger comment analysis.');
      return;
    }

    const locale: Locale = body.locale === 'ar' || body.language === 'ar' ? 'ar' : 'en';
    const overrideProviderId =
      typeof body.providerId === 'string' && VALID_PROVIDERS.has(body.providerId as AiProviderId)
        ? (body.providerId as AiProviderId)
        : undefined;
    const overrideModel =
      typeof body.model === 'string' && body.model.trim() ? body.model.trim() : undefined;

    try {
      const result = await service.triggerAnalysisJob({
        workspaceId: req.session!.workspaceId,
        userId: req.session!.sub,
        userEmail: req.session!.email,
        ipAddress: getClientIp(req),
        channelId: body.channelId.trim(),
        videoId:
          typeof body.videoId === 'string' && body.videoId.trim() && body.videoId !== 'all'
            ? body.videoId.trim()
            : null,
        locale,
        forceReanalyze: Boolean(body.forceReanalyze),
        limit: typeof body.limit === 'number' ? body.limit : undefined,
        overrideProviderId,
        overrideModel,
      });
      sendOk(res, result, 202);
    } catch (error) {
      handleCommentsError(res, error, 'Failed to enqueue comment intelligence analysis job.');
    }
  });

  router.get('/jobs/:jobId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const job = await service.getJobStatus(req.session!.workspaceId, req.params.jobId);
      sendOk(res, { job });
    } catch (error) {
      handleCommentsError(res, error, 'Failed to load comment analysis job status.');
    }
  });

  router.get('/:commentId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const comment = await service.getSourceComment(
        req.session!.workspaceId,
        req.params.commentId,
      );
      sendOk(res, { comment });
    } catch (error) {
      handleCommentsError(res, error, 'Failed to load comment inspection details.');
    }
  });

  return router;
}
