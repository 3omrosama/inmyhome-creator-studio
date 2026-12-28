import crypto from 'node:crypto';
import { Router, type RequestHandler, type Response } from 'express';
import { AiGatewayError } from '../ai/errors.ts';
import { getClientIp, type AuthenticatedRequest } from '../auth.ts';
import {
  chaptersService,
  ChaptersServiceError,
  type ChaptersService,
} from '../chapters/chapters.service.ts';
import { TranscriptError } from '../media/transcript.ts';
import type { AiProviderId, Locale, TranscriptSourceTypeDto } from '../types.ts';

export interface ChaptersRouterDeps {
  requireAuth: RequestHandler;
  service?: ChaptersService;
}

const VALID_PROVIDERS = new Set<AiProviderId>([
  'gemini',
  'openai',
  'anthropic',
  'custom_openai_compat',
]);

const VALID_TRANSCRIPT_SOURCES = new Set<TranscriptSourceTypeDto>([
  'USER_UPLOADED',
  'LOCAL_MEDIA_GENERATED',
  'YOUTUBE_IMPORTED',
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

function sendError(res: Response, status: number, code: string, message: string, details?: Record<string, unknown>) {
  res.status(status).json({
    error: { code, message, ...(details ? { details } : {}) },
    meta: {
      requestId: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
    },
  });
}

function handleChaptersError(res: Response, error: unknown, fallbackMessage: string) {
  if (error instanceof ChaptersServiceError) {
    sendError(res, error.httpStatus, error.code, error.message, error.details);
    return;
  }
  if (error instanceof TranscriptError) {
    sendError(res, error.httpStatus, error.code, error.message);
    return;
  }
  if (error instanceof AiGatewayError) {
    sendError(res, error.status, error.code, error.message);
    return;
  }
  console.error('[Chapters API Error]', error);
  sendError(res, 503, 'CHAPTERS_BACKEND_ERROR', fallbackMessage);
}

/**
 * Phase 5 Module 2 Router mounted at `/api/v1/videos`.
 * Covers Transcripts + Chapters Generator lifecycle.
 */
export function createChaptersRouter(deps: ChaptersRouterDeps): Router {
  const router = Router();
  const requireAuth = deps.requireAuth;
  const service = deps.service ?? chaptersService;

  // Get latest transcript + STT provider status for a video or media asset
  router.get('/:videoId/transcript', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const result = await service.getTranscript(req.session!.workspaceId, req.params.videoId);
      sendOk(res, result);
    } catch (error) {
      handleChaptersError(res, error, 'Failed to load video transcript.');
    }
  });

  // Upload or save a timestamped transcript (SRT, WebVTT, MM:SS lines, or segments JSON)
  router.post('/:videoId/transcript', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body ?? {};
      const sourceRaw = typeof body.sourceType === 'string' ? body.sourceType.toUpperCase() : 'USER_UPLOADED';
      const sourceType = VALID_TRANSCRIPT_SOURCES.has(sourceRaw as TranscriptSourceTypeDto)
        ? (sourceRaw as TranscriptSourceTypeDto)
        : 'USER_UPLOADED';

      const transcript = await service.saveTranscript(
        {
          workspaceId: req.session!.workspaceId,
          userId: req.session!.sub,
          userEmail: req.session!.email,
          ipAddress: getClientIp(req),
        },
        req.params.videoId,
        {
          rawText: typeof body.rawText === 'string' ? body.rawText : typeof body.text === 'string' ? body.text : undefined,
          format:
            body.format === 'srt' || body.format === 'vtt' || body.format === 'lines' || body.format === 'json'
              ? body.format
              : 'auto',
          segments: Array.isArray(body.segments) ? body.segments : undefined,
          language: typeof body.language === 'string' ? body.language : undefined,
          sourceType,
          requestAutomaticStt: body.requestAutomaticStt === true,
        },
      );
      sendOk(res, { transcript }, 201);
    } catch (error) {
      handleChaptersError(res, error, 'Failed to save video transcript.');
    }
  });

  // Generate AI chapters grounded in saved transcript
  router.post('/:videoId/chapters/generate', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body ?? {};
      const locale: Locale = body.locale === 'ar' || body.language === 'ar' ? 'ar' : 'en';
      const overrideProviderId =
        typeof body.providerId === 'string' && VALID_PROVIDERS.has(body.providerId as AiProviderId)
          ? (body.providerId as AiProviderId)
          : undefined;
      const overrideModel =
        typeof body.model === 'string' && body.model.trim() ? body.model.trim() : undefined;

      const result = await service.generateChapters(
        {
          workspaceId: req.session!.workspaceId,
          userId: req.session!.sub,
          userEmail: req.session!.email,
          ipAddress: getClientIp(req),
        },
        req.params.videoId,
        {
          locale,
          maxChapters: typeof body.maxChapters === 'number' ? body.maxChapters : undefined,
          draftTitle: typeof body.title === 'string' ? body.title : undefined,
          overrideProviderId,
          overrideModel,
        },
      );
      sendOk(res, result, 202);
    } catch (error) {
      handleChaptersError(res, error, 'Failed to generate video chapters.');
    }
  });

  // Get latest chapters draft + transcript state
  router.get('/:videoId/chapters', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const result = await service.getLatestChapters(req.session!.workspaceId, req.params.videoId);
      sendOk(res, result);
    } catch (error) {
      handleChaptersError(res, error, 'Failed to load chapters.');
    }
  });

  // List chapter draft versions
  router.get('/:videoId/chapters/drafts', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const result = await service.listDrafts(req.session!.workspaceId, req.params.videoId);
      sendOk(res, result);
    } catch (error) {
      handleChaptersError(res, error, 'Failed to list chapter drafts.');
    }
  });

  // Get single chapter draft
  router.get('/:videoId/chapters/drafts/:draftId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const draft = await service.getDraft(req.session!.workspaceId, req.params.draftId);
      sendOk(res, { draft });
    } catch (error) {
      handleChaptersError(res, error, 'Failed to load chapter draft.');
    }
  });

  // Edit chapter draft (with optimistic version check + automatic approval invalidation)
  router.put('/:videoId/chapters/drafts/:draftId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body ?? {};
      const draft = await service.updateDraft(
        {
          workspaceId: req.session!.workspaceId,
          userId: req.session!.sub,
          userEmail: req.session!.email,
          ipAddress: getClientIp(req),
        },
        req.params.draftId,
        {
          title: typeof body.title === 'string' ? body.title : undefined,
          expectedVersion: typeof body.expectedVersion === 'number' ? body.expectedVersion : undefined,
          items: Array.isArray(body.items) ? body.items : [],
        },
      );
      sendOk(res, { draft });
    } catch (error) {
      handleChaptersError(res, error, 'Failed to update chapter draft.');
    }
  });

  // Validate chapter draft against YouTube rules
  router.post('/:videoId/chapters/drafts/:draftId/validate', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const result = await service.validateDraft(req.session!.workspaceId, req.params.draftId);
      sendOk(res, result);
    } catch (error) {
      handleChaptersError(res, error, 'Failed to validate chapter draft.');
    }
  });

  // Explicitly approve a valid chapter draft
  router.post('/:videoId/chapters/drafts/:draftId/approve', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const draft = await service.approveDraft(
        {
          workspaceId: req.session!.workspaceId,
          userId: req.session!.sub,
          userEmail: req.session!.email,
          ipAddress: getClientIp(req),
        },
        req.params.draftId,
      );
      sendOk(res, { draft });
    } catch (error) {
      handleChaptersError(res, error, 'Failed to approve chapter draft.');
    }
  });

  // Export plain-text YouTube chapters block
  router.get('/:videoId/chapters/drafts/:draftId/export', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const exported = await service.exportDraft(req.session!.workspaceId, req.params.draftId);
      sendOk(res, exported);
    } catch (error) {
      handleChaptersError(res, error, 'Failed to export chapter draft.');
    }
  });

  return router;
}
