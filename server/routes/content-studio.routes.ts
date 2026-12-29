import crypto from 'node:crypto';
import { Router, type RequestHandler, type Response } from 'express';
import { AiGatewayError } from '../ai/errors.ts';
import { getClientIp, type AuthenticatedRequest } from '../auth.ts';
import {
  EXTERNAL_PUBLISHING_DISABLED_CODE,
  ExternalPublishingDisabledError,
} from '../publishing/guard.ts';
import { PublishingLifecycleError } from '../publishing/lifecycle.ts';
import { PublishingPermissionError } from '../publishing/permissions.ts';
import { PublishingServiceError } from '../publishing/publishing.service.ts';
import { consumeRateLimit } from '../redis/client.ts';
import {
  contentStudioService,
  ContentStudioServiceError,
  type ContentStudioService,
  type StudioActorContext,
} from '../studio/content-studio.service.ts';
import { ContentStudioLifecycleError, isValidTaskType } from '../studio/lifecycle.ts';
import type {
  AiProviderId,
  ContentStudioStatusDto,
  ContentStudioTaskTypeDto,
  UserRole,
} from '../types.ts';

export interface ContentStudioRouterDeps {
  requireAuth: RequestHandler;
  service?: ContentStudioService;
  rateLimiter?: typeof consumeRateLimit;
}

const VALID_STUDIO_STATUSES = new Set<ContentStudioStatusDto>([
  'IDEA',
  'BRIEF_READY',
  'GENERATING',
  'DRAFT_READY',
  'REFINING',
  'CONTENT_REVIEW',
  'SAVED',
  'READY_FOR_PUBLISHING',
  'ARCHIVED',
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

function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>,
) {
  res.status(status).json({
    error: { code, message, ...(details ? { details } : {}) },
    meta: {
      requestId: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
    },
  });
}

function actorFromReq(req: AuthenticatedRequest): StudioActorContext {
  const s = req.session!;
  return {
    workspaceId: s.workspaceId,
    userId: s.sub,
    userEmail: s.email,
    userRole: s.role as UserRole,
    ipAddress: getClientIp(req),
  };
}

function parseProviderOverride(raw: unknown): AiProviderId | undefined {
  if (typeof raw !== 'string') return undefined;
  return VALID_PROVIDERS.has(raw as AiProviderId) ? (raw as AiProviderId) : undefined;
}

function parseModelOverride(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 && trimmed.length <= 120 ? trimmed : undefined;
}

function handleStudioError(res: Response, error: unknown, fallbackMessage: string) {
  if (error instanceof ExternalPublishingDisabledError) {
    sendError(res, 403, EXTERNAL_PUBLISHING_DISABLED_CODE, error.message, {
      externalPublishingState: EXTERNAL_PUBLISHING_DISABLED_CODE,
      networkCallAttempted: false,
    });
    return;
  }
  if (error instanceof PublishingPermissionError) {
    sendError(res, 403, error.code, error.message, { permission: error.permission });
    return;
  }
  if (error instanceof PublishingLifecycleError) {
    sendError(res, error.httpStatus, error.code, error.message, error.details);
    return;
  }
  if (error instanceof PublishingServiceError) {
    sendError(res, error.httpStatus, error.code, error.message, error.details);
    return;
  }
  if (error instanceof ContentStudioLifecycleError) {
    sendError(res, error.httpStatus, error.code, error.message, error.details);
    return;
  }
  if (error instanceof ContentStudioServiceError) {
    sendError(res, error.httpStatus, error.code, error.message, error.details);
    return;
  }
  if (error instanceof AiGatewayError) {
    sendError(res, error.status, error.code, error.message);
    return;
  }
  console.error('[Content Studio API Error]', error instanceof Error ? error.name : 'UnknownError');
  sendError(res, 503, 'STUDIO_BACKEND_ERROR', fallbackMessage);
}

/**
 * Phase 7 AI Content Studio Router mounted at `/api/v1/studio`.
 * Orchestrates existing Phase 2–6 services (AI Gateway, Script/Hook/Title/SEO engines,
 * Draft Library, and Publishing Package creation). Never creates duplicate engines or
 * enables external YouTube publishing.
 */
export function createContentStudioRouter(deps: ContentStudioRouterDeps): Router {
  const router = Router();
  const requireAuth = deps.requireAuth;
  const service = deps.service ?? contentStudioService;
  const rateLimiter = deps.rateLimiter ?? consumeRateLimit;

  async function enforceGenerationRateLimit(
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<boolean> {
    const workspaceId = req.session!.workspaceId;
    const rl = await rateLimiter(`ai:studio:${workspaceId}`, 30, 60);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSeconds));
      sendError(
        res,
        429,
        'AI_RATE_LIMITED',
        'Too many AI Content Studio generation requests. Please wait and try again.',
      );
      return false;
    }
    return true;
  }

  // --------------------------------------------------------------------------
  // 15.1 Projects CRUD, History & Sources
  // --------------------------------------------------------------------------
  router.get('/projects', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const statusRaw = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : undefined;
      const status =
        statusRaw && VALID_STUDIO_STATUSES.has(statusRaw as ContentStudioStatusDto)
          ? (statusRaw as ContentStudioStatusDto)
          : undefined;
      const langRaw = typeof req.query.language === 'string' ? req.query.language.toLowerCase() : undefined;
      const language = langRaw === 'en' || langRaw === 'ar' ? langRaw : undefined;
      const result = await service.listProjects(actorFromReq(req), {
        status,
        language,
        search: typeof req.query.q === 'string' ? req.query.q.trim() : undefined,
        includeArchived: req.query.includeArchived === 'true',
        limit: Number(req.query.limit) || undefined,
        offset: Number(req.query.offset) || undefined,
      });
      sendOk(res, result);
    } catch (error) {
      handleStudioError(res, error, 'Failed to list AI Content Studio projects.');
    }
  });

  router.post('/projects', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const project = await service.createProject(actorFromReq(req), req.body ?? {});
      sendOk(res, { project }, 201);
    } catch (error) {
      handleStudioError(res, error, 'Failed to create AI Content Studio project.');
    }
  });

  router.get('/projects/:projectId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const detail = await service.getProject(actorFromReq(req), req.params.projectId);
      sendOk(res, detail);
    } catch (error) {
      handleStudioError(res, error, 'Failed to load AI Content Studio project.');
    }
  });

  router.put('/projects/:projectId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const project = await service.updateProject(actorFromReq(req), req.params.projectId, req.body ?? {});
      sendOk(res, { project });
    } catch (error) {
      handleStudioError(res, error, 'Failed to update AI Content Studio project.');
    }
  });

  router.delete('/projects/:projectId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      await service.deleteProject(actorFromReq(req), req.params.projectId);
      res.status(204).send();
    } catch (error) {
      handleStudioError(res, error, 'Failed to delete AI Content Studio project.');
    }
  });

  router.get(
    '/projects/:projectId/history',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const history = await service.getProjectHistory(actorFromReq(req), req.params.projectId);
        sendOk(res, history);
      } catch (error) {
        handleStudioError(res, error, 'Failed to load project history.');
      }
    },
  );

  router.get(
    '/projects/:projectId/sources',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const sources = await service.getProjectSources(actorFromReq(req), req.params.projectId);
        sendOk(res, { sources });
      } catch (error) {
        handleStudioError(res, error, 'Failed to load project source references.');
      }
    },
  );

  // --------------------------------------------------------------------------
  // 15.2 Brief & Outline
  // --------------------------------------------------------------------------
  router.put(
    '/projects/:projectId/brief',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = req.body ?? {};
        const project = await service.updateBrief(actorFromReq(req), req.params.projectId, {
          expectedVersion: body.expectedVersion,
          brief: body.brief ?? body,
          title: typeof body.title === 'string' ? body.title : undefined,
        });
        sendOk(res, { project });
      } catch (error) {
        handleStudioError(res, error, 'Failed to save content brief.');
      }
    },
  );

  router.post(
    '/projects/:projectId/brief/validate',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = req.body ?? {};
        const result = await service.validateBrief(
          actorFromReq(req),
          req.params.projectId,
          body.brief ?? (Object.keys(body).length > 0 ? body : undefined),
        );
        sendOk(res, result);
      } catch (error) {
        handleStudioError(res, error, 'Failed to validate content brief.');
      }
    },
  );

  router.post(
    '/projects/:projectId/analyze',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        if (!(await enforceGenerationRateLimit(req, res))) return;
        const job = await service.runGenerationJob(actorFromReq(req), req.params.projectId, {
          taskTypes: ['brief_analysis'],
          overrideProviderId: parseProviderOverride(req.body?.providerId),
          overrideModel: parseModelOverride(req.body?.model),
        });
        sendOk(res, { job }, 202);
      } catch (error) {
        handleStudioError(res, error, 'Failed to analyze content brief.');
      }
    },
  );

  router.get(
    '/projects/:projectId/outline',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const result = await service.getOutline(actorFromReq(req), req.params.projectId);
        sendOk(res, result);
      } catch (error) {
        handleStudioError(res, error, 'Failed to load content outline.');
      }
    },
  );

  router.put(
    '/projects/:projectId/outline',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = req.body ?? {};
        const project = await service.updateOutline(actorFromReq(req), req.params.projectId, {
          expectedVersion: body.expectedVersion,
          outline: body.outline ?? body.items,
        });
        sendOk(res, { project });
      } catch (error) {
        handleStudioError(res, error, 'Failed to update content outline.');
      }
    },
  );

  router.post(
    '/projects/:projectId/outline/generate',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        if (!(await enforceGenerationRateLimit(req, res))) return;
        const job = await service.runGenerationJob(actorFromReq(req), req.params.projectId, {
          taskTypes: ['outline'],
          overrideProviderId: parseProviderOverride(req.body?.providerId),
          overrideModel: parseModelOverride(req.body?.model),
        });
        sendOk(res, { job }, 202);
      } catch (error) {
        handleStudioError(res, error, 'Failed to generate content outline.');
      }
    },
  );

  // --------------------------------------------------------------------------
  // 15.3 Generation Jobs
  // --------------------------------------------------------------------------
  router.post(
    '/projects/:projectId/generate',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        if (!(await enforceGenerationRateLimit(req, res))) return;
        const rawTasks = Array.isArray(req.body?.taskTypes) ? req.body.taskTypes : undefined;
        const taskTypes: ContentStudioTaskTypeDto[] | undefined = rawTasks
          ? rawTasks.filter(
              (t: unknown): t is ContentStudioTaskTypeDto =>
                typeof t === 'string' && isValidTaskType(t),
            )
          : undefined;
        if (rawTasks && rawTasks.length > 0 && (!taskTypes || taskTypes.length === 0)) {
          sendError(res, 400, 'INVALID_TASK_TYPE', 'No valid generation task types provided.');
          return;
        }
        const job = await service.runGenerationJob(actorFromReq(req), req.params.projectId, {
          taskTypes,
          overrideProviderId: parseProviderOverride(req.body?.providerId),
          overrideModel: parseModelOverride(req.body?.model),
          forceRegenerate: req.body?.forceRegenerate === true,
        });
        sendOk(res, { job }, 202);
      } catch (error) {
        handleStudioError(res, error, 'Failed to run content generation pipeline.');
      }
    },
  );

  router.post(
    '/projects/:projectId/generate/:taskType',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const taskType = req.params.taskType;
        if (!isValidTaskType(taskType)) {
          sendError(res, 400, 'INVALID_TASK_TYPE', `Unsupported studio task type "${taskType}".`);
          return;
        }
        if (!(await enforceGenerationRateLimit(req, res))) return;
        const job = await service.runGenerationJob(actorFromReq(req), req.params.projectId, {
          taskTypes: [taskType],
          overrideProviderId: parseProviderOverride(req.body?.providerId),
          overrideModel: parseModelOverride(req.body?.model),
          forceRegenerate: req.body?.forceRegenerate === true,
        });
        sendOk(res, { job }, 202);
      } catch (error) {
        handleStudioError(res, error, 'Failed to execute generation task.');
      }
    },
  );

  router.get(
    '/projects/:projectId/jobs',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const jobs = await service.listJobs(actorFromReq(req), req.params.projectId);
        sendOk(res, { jobs });
      } catch (error) {
        handleStudioError(res, error, 'Failed to list generation jobs.');
      }
    },
  );

  router.get('/jobs/:jobId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const job = await service.getJob(actorFromReq(req), req.params.jobId);
      sendOk(res, { job });
    } catch (error) {
      handleStudioError(res, error, 'Failed to load generation job.');
    }
  });

  router.post(
    '/jobs/:jobId/retry',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        if (!(await enforceGenerationRateLimit(req, res))) return;
        const job = await service.retryJob(actorFromReq(req), req.params.jobId);
        sendOk(res, { job }, 202);
      } catch (error) {
        handleStudioError(res, error, 'Failed to retry generation job.');
      }
    },
  );

  router.post(
    '/jobs/:jobId/cancel',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const job = await service.cancelJob(actorFromReq(req), req.params.jobId);
        sendOk(res, { job });
      } catch (error) {
        handleStudioError(res, error, 'Failed to cancel generation job.');
      }
    },
  );

  // --------------------------------------------------------------------------
  // 15.4 Sections & Variants
  // --------------------------------------------------------------------------
  router.get(
    '/projects/:projectId/sections',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const sections = await service.listSections(actorFromReq(req), req.params.projectId);
        sendOk(res, { sections });
      } catch (error) {
        handleStudioError(res, error, 'Failed to list project sections.');
      }
    },
  );

  router.get(
    '/projects/:projectId/sections/:sectionId',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const section = await service.getSection(
          actorFromReq(req),
          req.params.projectId,
          req.params.sectionId,
        );
        sendOk(res, { section });
      } catch (error) {
        handleStudioError(res, error, 'Failed to load project section.');
      }
    },
  );

  router.put(
    '/projects/:projectId/sections/:sectionId',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = req.body ?? {};
        const result = await service.updateSection(
          actorFromReq(req),
          req.params.projectId,
          req.params.sectionId,
          {
            expectedVersion: body.expectedVersion,
            contentJson: body.contentJson,
            changeSummary: typeof body.changeSummary === 'string' ? body.changeSummary : undefined,
          },
        );
        sendOk(res, result);
      } catch (error) {
        handleStudioError(res, error, 'Failed to update project section.');
      }
    },
  );

  router.get(
    '/projects/:projectId/sections/:sectionId/variants',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const variants = await service.listSectionVariants(
          actorFromReq(req),
          req.params.projectId,
          req.params.sectionId,
        );
        sendOk(res, { variants });
      } catch (error) {
        handleStudioError(res, error, 'Failed to list section variants.');
      }
    },
  );

  router.post(
    '/projects/:projectId/sections/:sectionId/variants/:variantId/select',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const section = await service.selectSectionVariant(
          actorFromReq(req),
          req.params.projectId,
          req.params.sectionId,
          req.params.variantId,
        );
        sendOk(res, { section });
      } catch (error) {
        handleStudioError(res, error, 'Failed to select section variant.');
      }
    },
  );

  router.post(
    '/projects/:projectId/sections/:sectionId/regenerate',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        if (!(await enforceGenerationRateLimit(req, res))) return;
        const job = await service.regenerateSection(
          actorFromReq(req),
          req.params.projectId,
          req.params.sectionId,
          {
            overrideProviderId: parseProviderOverride(req.body?.providerId),
            overrideModel: parseModelOverride(req.body?.model),
          },
        );
        sendOk(res, { job }, 202);
      } catch (error) {
        handleStudioError(res, error, 'Failed to regenerate project section.');
      }
    },
  );

  // --------------------------------------------------------------------------
  // 15.5 Final Assembly, Draft Save, Publishing Handoff & Usage
  // --------------------------------------------------------------------------
  router.get(
    '/projects/:projectId/assembly',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const assembly = await service.buildAssembly(actorFromReq(req), req.params.projectId);
        sendOk(res, { assembly });
      } catch (error) {
        handleStudioError(res, error, 'Failed to assemble project content.');
      }
    },
  );

  router.post(
    '/projects/:projectId/assembly/validate',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const validation = await service.validateAssembly(actorFromReq(req), req.params.projectId);
        sendOk(res, validation);
      } catch (error) {
        handleStudioError(res, error, 'Failed to validate project assembly.');
      }
    },
  );

  router.post(
    '/projects/:projectId/save-draft',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const result = await service.saveToDraftLibrary(actorFromReq(req), req.params.projectId, {
          expectedDraftVersion:
            typeof req.body?.expectedDraftVersion === 'number'
              ? req.body.expectedDraftVersion
              : undefined,
          changeSummary:
            typeof req.body?.changeSummary === 'string' ? req.body.changeSummary : undefined,
        });
        sendOk(res, result, result.created ? 201 : 200);
      } catch (error) {
        handleStudioError(res, error, 'Failed to save project to Draft Library.');
      }
    },
  );

  router.post(
    '/projects/:projectId/prepare-publishing',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const result = await service.preparePublishingPackage(
          actorFromReq(req),
          req.params.projectId,
        );
        sendOk(res, result, 201);
      } catch (error) {
        handleStudioError(res, error, 'Failed to prepare publishing package.');
      }
    },
  );

  router.get(
    '/projects/:projectId/usage',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const usage = await service.getProjectUsage(actorFromReq(req), req.params.projectId);
        sendOk(res, { usage });
      } catch (error) {
        handleStudioError(res, error, 'Failed to load AI usage summary.');
      }
    },
  );

  return router;
}
