import crypto from 'node:crypto';
import express, {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';
import {
  aiContentEngineService,
  type AiContentEngineService,
} from '../ai/content-engine.service.ts';
import { AiGatewayError } from '../ai/errors.ts';
import {
  assertNoRemoteImageUrl,
  decodeBase64Image,
  parseMultipartFormData,
  THUMBNAIL_MAX_BYTES,
  validateThumbnailBuffer,
} from '../ai/image-security.ts';
import {
  validateHookEvaluateInput,
  validateHookImproveInput,
  validateScriptGenerateInput,
  validateScriptRegenerateInput,
  validateSeoGenerateInput,
  validateTitleAnalyzeInput,
} from '../ai/validation.ts';
import { getClientIp, type AuthenticatedRequest } from '../auth.ts';
import { consumeRateLimit, RateLimitBackendUnavailableError } from '../redis/client.ts';
import { aiRepository, type AiRepository } from '../repositories/ai.repository.ts';
import {
  contentDraftRepository,
  type ContentDraftRepository,
} from '../repositories/content-draft.repository.ts';
import type { AiGenerationRunStatusDto, AiProviderId, Locale } from '../types.ts';

export interface AiContentRouterDeps {
  requireAuth: RequestHandler;
  engineService?: AiContentEngineService;
  draftRepo?: ContentDraftRepository;
  aiRepo?: AiRepository;
  rateLimiter?: typeof consumeRateLimit;
}

const VALID_PROVIDERS: AiProviderId[] = ['gemini', 'openai', 'anthropic', 'custom_openai_compat'];
const VALID_RUN_STATUSES: AiGenerationRunStatusDto[] = [
  'QUEUED',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
];

function sendOk(res: Response, data: unknown, status = 200) {
  res.status(status).json({
    data,
    meta: {
      requestId: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
    },
  });
}

function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  extra?: Record<string, unknown>,
) {
  res.status(status).json({
    error: { code, message, ...(extra ?? {}) },
    meta: {
      requestId: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
    },
  });
}

function handleAiRouteError(res: Response, error: unknown) {
  if (error instanceof AiGatewayError) {
    if (error.retryAfterSeconds) {
      res.setHeader('Retry-After', String(error.retryAfterSeconds));
    }
    sendError(res, error.status, error.code, error.message, { category: error.category });
    return;
  }
  if (error instanceof RateLimitBackendUnavailableError) {
    sendError(res, 503, error.code, error.message);
    return;
  }
  console.error('[AI Content API Error]', error);
  sendError(res, 503, 'AI_BACKEND_ERROR', 'AI service encountered an unexpected backend error.');
}

function parseOptionalDate(raw: unknown): Date | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const parsed = new Date(raw.trim());
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export function createAiContentRouter(deps: AiContentRouterDeps): Router {
  const router = Router();
  const engine = deps.engineService ?? aiContentEngineService;
  const draftRepo = deps.draftRepo ?? contentDraftRepository;
  const aiRepo = deps.aiRepo ?? aiRepository;
  const rateLimiter = deps.rateLimiter ?? consumeRateLimit;

  const enforceAiRateLimit = async (req: AuthenticatedRequest, res: Response): Promise<boolean> => {
    const workspaceId = req.session!.workspaceId;
    const rl = await rateLimiter(`ai:gen:${workspaceId}`, 30, 60);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSeconds));
      sendError(
        res,
        429,
        'AI_RATE_LIMITED',
        'Too many AI generation requests in a short period. Please wait and try again.',
      );
      return false;
    }
    return true;
  };

  const actorFromReq = (req: AuthenticatedRequest) => ({
    workspaceId: req.session!.workspaceId,
    userId: req.session!.sub,
    userEmail: req.session!.email,
    ipAddress: getClientIp(req),
  });

  // ----------------------------------------------------------------------------
  // Module A: AI Script Writer
  // ----------------------------------------------------------------------------
  router.post(
    '/scripts/generate',
    deps.requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const validation = validateScriptGenerateInput(req.body);
      if (!validation.ok) {
        sendError(res, 400, 'INVALID_INPUT', validation.error);
        return;
      }
      try {
        if (!(await enforceAiRateLimit(req, res))) return;
        const envelope = await engine.generateScript(actorFromReq(req), validation.value);
        sendOk(res, envelope, validation.value.saveAsDraft ? 201 : 200);
      } catch (error) {
        handleAiRouteError(res, error);
      }
    },
  );

  router.post(
    '/scripts/:id/regenerate',
    deps.requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const draftId = String(req.params.id || '').trim();
      if (!draftId) {
        sendError(res, 400, 'INVALID_ID', 'Draft ID is required.');
        return;
      }
      const validation = validateScriptRegenerateInput(req.body);
      if (!validation.ok) {
        sendError(res, 400, 'INVALID_INPUT', validation.error);
        return;
      }
      try {
        if (!(await enforceAiRateLimit(req, res))) return;
        const envelope = await engine.regenerateScript(
          actorFromReq(req),
          draftId,
          validation.value,
        );
        sendOk(res, envelope);
      } catch (error) {
        handleAiRouteError(res, error);
      }
    },
  );

  // ----------------------------------------------------------------------------
  // Module B: Hook Lab
  // ----------------------------------------------------------------------------
  router.post(
    '/hooks/evaluate',
    deps.requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const validation = validateHookEvaluateInput(req.body);
      if (!validation.ok) {
        sendError(res, 400, 'INVALID_INPUT', validation.error);
        return;
      }
      try {
        if (!(await enforceAiRateLimit(req, res))) return;
        const envelope = await engine.evaluateHook(actorFromReq(req), validation.value);
        sendOk(res, envelope);
      } catch (error) {
        handleAiRouteError(res, error);
      }
    },
  );

  router.post(
    '/hooks/improve',
    deps.requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const validation = validateHookImproveInput(req.body);
      if (!validation.ok) {
        sendError(res, 400, 'INVALID_INPUT', validation.error);
        return;
      }
      try {
        if (!(await enforceAiRateLimit(req, res))) return;
        const envelope = await engine.improveHook(actorFromReq(req), validation.value);
        sendOk(res, envelope);
      } catch (error) {
        handleAiRouteError(res, error);
      }
    },
  );

  // ----------------------------------------------------------------------------
  // Module C: Title & Thumbnail Lab
  // ----------------------------------------------------------------------------
  router.post(
    '/titles/analyze',
    deps.requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const validation = validateTitleAnalyzeInput(req.body);
      if (!validation.ok) {
        sendError(res, 400, 'INVALID_INPUT', validation.error);
        return;
      }
      try {
        if (!(await enforceAiRateLimit(req, res))) return;
        const envelope = await engine.analyzeTitles(actorFromReq(req), validation.value);
        sendOk(res, envelope);
      } catch (error) {
        handleAiRouteError(res, error);
      }
    },
  );

  const thumbnailMultipartParser = express.raw({
    type: 'multipart/form-data',
    limit: '8mb',
  });
  const thumbnailJsonParser = express.json({
    limit: '10mb',
  });

  const parseThumbnailPayload = (req: Request, res: Response, next: NextFunction) => {
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    const handleBodyError = (err: unknown) => {
      if (!err) {
        next();
        return;
      }
      const rec = err as { status?: number; type?: string };
      if (rec.status === 413 || rec.type === 'entity.too.large') {
        sendError(
          res,
          413,
          'PAYLOAD_TOO_LARGE',
          `Thumbnail image exceeds the maximum allowed size of ${Math.round(THUMBNAIL_MAX_BYTES / (1024 * 1024))} MB.`,
        );
        return;
      }
      sendError(res, 400, 'INVALID_UPLOAD_BODY', 'Malformed thumbnail upload request body.');
    };

    if (contentType.includes('multipart/form-data')) {
      thumbnailMultipartParser(req, res, handleBodyError);
      return;
    }
    if (contentType.includes('application/json') && !req.body) {
      thumbnailJsonParser(req, res, handleBodyError);
      return;
    }
    next();
  };

  router.post(
    '/thumbnails/analyze',
    deps.requireAuth,
    parseThumbnailPayload,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const contentType = String(req.headers['content-type'] || '').toLowerCase();
        let fields: Record<string, unknown> = {};
        let validatedImage;

        if (contentType.includes('multipart/form-data')) {
          const rawBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
          const parsed = parseMultipartFormData(rawBuf, String(req.headers['content-type'] || ''));
          fields = parsed.fields;
          assertNoRemoteImageUrl(fields.imageUrl ?? fields.url);
          if (!parsed.file) {
            sendError(
              res,
              400,
              'IMAGE_REQUIRED',
              'Attach a PNG, JPEG, or WEBP thumbnail image file.',
            );
            return;
          }
          validatedImage = validateThumbnailBuffer(parsed.file.buffer, parsed.file.filename);
        } else {
          const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
            string,
            unknown
          >;
          fields = body;
          assertNoRemoteImageUrl(body.imageUrl ?? body.url);
          if (typeof body.imageBase64 !== 'string' || !body.imageBase64.trim()) {
            sendError(
              res,
              400,
              'IMAGE_REQUIRED',
              'Provide a base64-encoded PNG, JPEG, or WEBP image or upload via multipart/form-data.',
            );
            return;
          }
          validatedImage = decodeBase64Image(
            body.imageBase64,
            typeof body.filename === 'string' ? body.filename : undefined,
          );
        }

        const videoTopic =
          typeof fields.videoTopic === 'string' ? fields.videoTopic.trim() : '';
        if (videoTopic.length < 3 || videoTopic.length > 400) {
          sendError(res, 400, 'INVALID_INPUT', 'Video topic must be between 3 and 400 characters.');
          return;
        }

        const language: Locale = fields.language === 'ar' ? 'ar' : 'en';
        const videoTitle =
          typeof fields.videoTitle === 'string' && fields.videoTitle.trim()
            ? fields.videoTitle.trim().slice(0, 180)
            : undefined;
        const targetAudience =
          typeof fields.targetAudience === 'string' && fields.targetAudience.trim()
            ? fields.targetAudience.trim().slice(0, 300)
            : undefined;
        const providerId =
          typeof fields.providerId === 'string' &&
          VALID_PROVIDERS.includes(fields.providerId as AiProviderId)
            ? (fields.providerId as AiProviderId)
            : undefined;
        const model =
          typeof fields.model === 'string' && fields.model.trim()
            ? fields.model.trim().slice(0, 80)
            : undefined;
        const channelId =
          typeof fields.channelId === 'string' && fields.channelId.trim()
            ? fields.channelId.trim().slice(0, 80)
            : undefined;
        const videoId =
          typeof fields.videoId === 'string' && fields.videoId.trim()
            ? fields.videoId.trim().slice(0, 80)
            : undefined;

        if (!(await enforceAiRateLimit(req, res))) return;

        const envelope = await engine.analyzeThumbnail(actorFromReq(req), {
          image: validatedImage,
          videoTopic,
          videoTitle,
          targetAudience,
          language,
          channelId,
          videoId,
          providerId,
          model,
        });

        sendOk(res, {
          ...envelope,
          imageMeta: {
            mimeType: validatedImage.mimeType,
            sizeBytes: validatedImage.sizeBytes,
            filename: validatedImage.filename,
          },
        });
      } catch (error) {
        handleAiRouteError(res, error);
      }
    },
  );

  // ----------------------------------------------------------------------------
  // Module D: SEO Studio
  // ----------------------------------------------------------------------------
  router.post(
    '/seo/generate',
    deps.requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const validation = validateSeoGenerateInput(req.body);
      if (!validation.ok) {
        sendError(res, 400, 'INVALID_INPUT', validation.error);
        return;
      }
      try {
        if (!(await enforceAiRateLimit(req, res))) return;
        const envelope = await engine.generateSeo(actorFromReq(req), validation.value);
        sendOk(res, envelope);
      } catch (error) {
        handleAiRouteError(res, error);
      }
    },
  );

  // ----------------------------------------------------------------------------
  // Module F: AI Generation History & Usage
  // ----------------------------------------------------------------------------
  router.get('/history', deps.requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const generationType =
        typeof req.query.generationType === 'string' && req.query.generationType.trim()
          ? req.query.generationType.trim()
          : undefined;
      const providerId =
        typeof req.query.providerId === 'string' &&
        VALID_PROVIDERS.includes(req.query.providerId as AiProviderId)
          ? (req.query.providerId as AiProviderId)
          : undefined;
      const status =
        typeof req.query.status === 'string' &&
        VALID_RUN_STATUSES.includes(req.query.status as AiGenerationRunStatusDto)
          ? (req.query.status as AiGenerationRunStatusDto)
          : undefined;

      const limit = Number(req.query.limit) || 30;
      const offset = Number(req.query.offset) || 0;

      const result = await draftRepo.listRuns({
        workspaceId: req.session!.workspaceId,
        generationType,
        providerId,
        status,
        startDate: parseOptionalDate(req.query.startDate),
        endDate: parseOptionalDate(req.query.endDate),
        limit,
        offset,
      });

      sendOk(res, result);
    } catch (error) {
      handleAiRouteError(res, error);
    }
  });

  router.get('/history/:id', deps.requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const run = await draftRepo.getRunById(req.session!.workspaceId, String(req.params.id));
      if (!run) {
        sendError(res, 404, 'RUN_NOT_FOUND', 'AI generation run was not found in this workspace.');
        return;
      }
      sendOk(res, { run });
    } catch (error) {
      handleAiRouteError(res, error);
    }
  });

  router.get('/usage', deps.requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const providerId =
        typeof req.query.providerId === 'string' &&
        VALID_PROVIDERS.includes(req.query.providerId as AiProviderId)
          ? (req.query.providerId as AiProviderId)
          : undefined;

      const summary = await aiRepo.getUsageSummary(req.session!.workspaceId, {
        providerId,
        startDate: parseOptionalDate(req.query.startDate),
        endDate: parseOptionalDate(req.query.endDate),
      });
      sendOk(res, summary);
    } catch (error) {
      handleAiRouteError(res, error);
    }
  });

  return router;
}
