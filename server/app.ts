import crypto from 'node:crypto';
import cookieParser from 'cookie-parser';
import express, { type Express, type Request, type Response } from 'express';
import {
  aiContentEngineService,
  type AiContentEngineService,
} from './ai/content-engine.service.ts';
import { aiOrchestrator, type AiOrchestrator } from './ai/orchestrator.ts';
import {
  bootstrapAdminAccount,
  clearAuthCookies,
  createRequireAuthMiddleware,
  getAuthStatus,
  getClientIp,
  loginAdminAccount,
  logoutAllUserSessions,
  logoutSession,
  setAuthCookies,
  type AuthDependencies,
  type AuthenticatedRequest,
} from './auth.ts';
import { getRuntimeConfig } from './config/env.ts';
import { isEncryptionKeyConfigured } from './crypto.ts';
import { checkDatabaseHealth } from './db/prisma.ts';
import {
  checkRedisHealth,
  consumeRateLimit,
  isRedisConfigured,
  listRegisteredQueueNames,
} from './redis/client.ts';
import { aiRepository, type AiRepository } from './repositories/ai.repository.ts';
import { auditRepository, type AuditRepository } from './repositories/audit.repository.ts';
import { authRepository, type AuthRepository } from './repositories/auth.repository.ts';
import {
  contentDraftRepository,
  type ContentDraftRepository,
} from './repositories/content-draft.repository.ts';
import {
  workspaceRepository,
  type WorkspaceRepository,
} from './repositories/workspace.repository.ts';
import {
  youtubeRepository,
  type YouTubeRepository,
} from './repositories/youtube.repository.ts';
import { enqueueCommentsAnalyzeBatchJob } from './ai/worker.ts';
import {
  channelAnalyticsService,
  type ChannelAnalyticsService,
} from './analytics/analytics.service.ts';
import {
  audienceRetentionService,
  type AudienceRetentionService,
} from './analytics/retention.service.ts';
import {
  CommentsIntelligenceService,
} from './intelligence/comments-intelligence.service.ts';
import {
  competitorService,
  type CompetitorService,
} from './intelligence/competitor.service.ts';
import { createAiContentRouter } from './routes/ai-content.routes.ts';
import { createAnalyticsRouter } from './routes/analytics.routes.ts';
import { createChaptersRouter } from './routes/chapters.routes.ts';
import { createCommentsIntelligenceRouter } from './routes/comments-intelligence.routes.ts';
import {
  createCompetitorRouter,
  createCompetitorSwipeRouter,
} from './routes/competitor.routes.ts';
import { createContentDraftsRouter } from './routes/content-drafts.routes.ts';
import { createMediaRouter } from './routes/media.routes.ts';
import {
  createShortsCandidatesRouter,
  createVideoShortsRouter,
} from './routes/shorts.routes.ts';
import { createYouTubeRouter } from './routes/youtube.routes.ts';
import { ChaptersService } from './chapters/chapters.service.ts';
import { checkFfmpegRuntime } from './media/ffmpeg.ts';
import { MediaService } from './media/media.service.ts';
import { ensureMediaStorageWritable } from './media/storage.ts';
import { enqueueVideoMediaJob, readMediaWorkerHeartbeat } from './media/worker.ts';
import { ShortsService } from './shorts/shorts.service.ts';
import { createPublishingRouter } from './routes/publishing.routes.ts';
import { PublishingService, publishingService } from './publishing/publishing.service.ts';
import { createContentStudioRouter } from './routes/content-studio.routes.ts';
import { createToolkitRouter, type ToolkitRouterDeps } from './routes/toolkit.routes.ts';
import { ContentStudioService, contentStudioService } from './studio/content-studio.service.ts';
import type { AiProviderId, AiTaskType, Locale, ThemeMode } from './types.ts';
import { youtubeOAuthService, type YouTubeOAuthService } from './youtube/oauth.service.ts';
import { youtubeQuotaService, type YouTubeQuotaService } from './youtube/quota.service.ts';
import {
  youtubeSyncOrchestrator,
  type YouTubeSyncOrchestrator,
} from './youtube/worker.ts';

const VALID_PROVIDER_IDS: AiProviderId[] = [
  'gemini',
  'openai',
  'anthropic',
  'custom_openai_compat',
];

const VALID_TASK_TYPES: AiTaskType[] = [
  'content_ideation',
  'script_writing',
  'hook_generation_scoring',
  'title_thumbnail_analysis',
  'seo_optimization',
  'comment_intelligence',
  'chapters_generation',
  'shorts_discovery',
];

export interface AppDependencies {
  authRepo?: AuthRepository;
  workspaceRepo?: WorkspaceRepository;
  aiRepo?: AiRepository;
  auditRepo?: AuditRepository;
  orchestrator?: AiOrchestrator;
  contentDraftRepo?: ContentDraftRepository;
  aiContentEngine?: AiContentEngineService;
  youtubeRepo?: YouTubeRepository;
  youtubeOAuth?: YouTubeOAuthService;
  youtubeQuota?: YouTubeQuotaService;
  youtubeOrchestrator?: YouTubeSyncOrchestrator;
  analyticsService?: ChannelAnalyticsService;
  retentionService?: AudienceRetentionService;
  commentsIntelligenceService?: CommentsIntelligenceService;
  competitorService?: CompetitorService;
  mediaService?: MediaService;
  chaptersService?: ChaptersService;
  shortsService?: ShortsService;
  publishingService?: PublishingService;
  contentStudioService?: ContentStudioService;
  toolkitDeps?: Partial<Omit<ToolkitRouterDeps, 'requireAuth'>>;
  checkDb?: typeof checkDatabaseHealth;
  checkRedis?: typeof checkRedisHealth;
  rateLimiter?: typeof consumeRateLimit;
}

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

function handleRouteFailure(res: Response, error: unknown, fallbackMessage: string) {
  console.error('[API Error]', error);
  sendError(res, 503, 'BACKEND_ERROR', fallbackMessage);
}

export function createApiApp(overrides: AppDependencies = {}): Express {
  const authDeps: AuthDependencies = {
    authRepo: overrides.authRepo ?? authRepository,
    workspaceRepo: overrides.workspaceRepo ?? workspaceRepository,
    auditRepo: overrides.auditRepo ?? auditRepository,
    rateLimiter: overrides.rateLimiter ?? consumeRateLimit,
  };
  const aiRepo = overrides.aiRepo ?? aiRepository;
  const orchestrator = overrides.orchestrator ?? aiOrchestrator;
  const draftRepo = overrides.contentDraftRepo ?? contentDraftRepository;
  const contentEngine =
    overrides.aiContentEngine ??
    (overrides.orchestrator || overrides.contentDraftRepo || overrides.youtubeRepo || overrides.auditRepo
      ? new (aiContentEngineService.constructor as typeof AiContentEngineService)({
          orchestrator,
          draftRepo,
          youtubeRepo: overrides.youtubeRepo ?? youtubeRepository,
          auditRepo: authDeps.auditRepo,
        })
      : aiContentEngineService);
  const ytRepo = overrides.youtubeRepo ?? youtubeRepository;
  const ytOAuth = overrides.youtubeOAuth ?? youtubeOAuthService;
  const ytQuota = overrides.youtubeQuota ?? youtubeQuotaService;
  const ytOrchestrator = overrides.youtubeOrchestrator ?? youtubeSyncOrchestrator;
  const analyticsSvc = overrides.analyticsService ?? channelAnalyticsService;
  const retentionSvc = overrides.retentionService ?? audienceRetentionService;
  const commentsIntelSvc =
    overrides.commentsIntelligenceService ??
    new CommentsIntelligenceService({
      youtubeRepo: ytRepo,
      orchestrator,
      draftRepo,
      auditRepo: authDeps.auditRepo,
      queueDispatcher: {
        enqueueCommentsAnalyzeJob: (payload) => enqueueCommentsAnalyzeBatchJob(payload),
      },
    });
  const competitorSvc = overrides.competitorService ?? competitorService;
  const mediaSvc =
    overrides.mediaService ??
    new MediaService({
      youtubeRepo: ytRepo,
      auditRepo: authDeps.auditRepo,
      queueDispatcher: {
        enqueueMediaProcessingJob: (payload) =>
          enqueueVideoMediaJob({ kind: 'media_process', ...payload }),
      },
    });
  const chaptersSvc =
    overrides.chaptersService ??
    new ChaptersService({
      youtubeRepo: ytRepo,
      orchestrator,
      auditRepo: authDeps.auditRepo,
    });
  const shortsSvc =
    overrides.shortsService ??
    new ShortsService({
      chaptersSvc,
      orchestrator,
      auditRepo: authDeps.auditRepo,
      queueDispatcher: {
        enqueueShortsRenderJob: (payload) =>
          enqueueVideoMediaJob({ kind: 'shorts_render', ...payload }),
      },
    });
  const publishingSvc = overrides.publishingService ?? publishingService;
  const contentStudioSvc =
    overrides.contentStudioService ??
    (overrides.orchestrator ||
    overrides.contentDraftRepo ||
    overrides.publishingService ||
    overrides.auditRepo
      ? new ContentStudioService({
          orchestrator,
          contentEngine,
          draftRepo,
          publishingSvc,
          auditRepo: authDeps.auditRepo,
        })
      : contentStudioService);
  const dbHealthCheck = overrides.checkDb ?? checkDatabaseHealth;
  const redisHealthCheck = overrides.checkRedis ?? checkRedisHealth;
  const requireAuth = createRequireAuthMiddleware(authDeps);

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  const defaultJsonParser = express.json({ limit: '1mb' });
  app.use((req, res, next) => {
    if (
      req.path === '/api/v1/ai/thumbnails/analyze' ||
      req.path === '/api/v1/toolkit/run' ||
      (req.path === '/api/v1/media/assets' && req.method === 'POST')
    ) {
      next();
      return;
    }
    defaultJsonParser(req, res, next);
  });
  app.use(cookieParser());

  // ============================================================================
  // Health Checks (Liveness + Real PostgreSQL & Redis Readiness)
  // ============================================================================
  app.get('/api/v1/health/live', (_req: Request, res: Response) => {
    sendOk(res, {
      status: 'live',
      service: 'nds-creator-studio',
      uptimeSec: Math.floor(process.uptime()),
    });
  });

  app.get('/api/v1/health/ready', async (_req: Request, res: Response) => {
    const [db, redis, mediaStorage, workerHeartbeat, localFfmpeg] = await Promise.all([
      dbHealthCheck(),
      redisHealthCheck(),
      ensureMediaStorageWritable(),
      readMediaWorkerHeartbeat().catch(() => null),
      checkFfmpegRuntime().catch(() => ({
        ffmpegAvailable: false,
        ffprobeAvailable: false,
        ffmpegVersion: null,
        ffprobeVersion: null,
      })),
    ]);
    const cfg = getRuntimeConfig();
    const encryptionReady = isEncryptionKeyConfigured();

    // Production readiness requires PostgreSQL + Redis + explicit encryption key.
    // Non-production readiness requires PostgreSQL connectivity.
    const isReady = cfg.isProduction ? db.ok && redis.ok && encryptionReady : db.ok;

    const payload = {
      status: isReady ? 'ready' : 'degraded',
      database: {
        engine: 'postgresql',
        ok: db.ok,
        latencyMs: db.latencyMs,
        ...(db.error ? { error: db.error } : {}),
      },
      redis: {
        ok: redis.ok,
        configured: redis.configured,
        latencyMs: redis.latencyMs,
        registeredQueues: listRegisteredQueueNames(),
        ...(redis.error ? { error: redis.error } : {}),
      },
      media: {
        storageWritable: mediaStorage.ok,
        workerActive: Boolean(workerHeartbeat?.alive),
        workerFfmpegAvailable: workerHeartbeat
          ? workerHeartbeat.ffmpegAvailable
          : localFfmpeg.ffmpegAvailable,
        workerFfprobeAvailable: workerHeartbeat
          ? workerHeartbeat.ffprobeAvailable
          : localFfmpeg.ffprobeAvailable,
        workerLastHeartbeatAt: workerHeartbeat?.updatedAt ?? null,
      },
      security: {
        encryptionKeyConfigured: encryptionReady,
      },
    };

    if (!isReady) {
      res.status(503).json({
        data: payload,
        error: {
          code: 'SERVICE_NOT_READY',
          message: 'One or more required backend dependencies are not ready.',
        },
        meta: {
          requestId: crypto.randomUUID(),
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    sendOk(res, payload);
  });

  // ============================================================================
  // Authentication & Persistent PostgreSQL Sessions
  // ============================================================================
  app.get('/api/v1/auth/status', async (_req: Request, res: Response) => {
    try {
      const status = await getAuthStatus(authDeps);
      sendOk(res, status);
    } catch (error) {
      handleRouteFailure(
        res,
        error,
        'PostgreSQL database is unavailable. Verify DATABASE_URL and ensure PostgreSQL is running.',
      );
    }
  });

  app.post('/api/v1/auth/bootstrap', async (req: Request, res: Response) => {
    const { email, displayName, password } = req.body ?? {};
    if (
      typeof email !== 'string' ||
      typeof displayName !== 'string' ||
      typeof password !== 'string'
    ) {
      sendError(res, 400, 'INVALID_INPUT', 'Email, display name, and password are required.');
      return;
    }
    try {
      const result = await bootstrapAdminAccount(
        {
          email,
          displayName,
          password,
          ipAddress: getClientIp(req),
          userAgent: String(req.headers['user-agent'] || ''),
        },
        authDeps,
      );
      if (!result.ok) {
        if (result.retryAfterSeconds) {
          res.setHeader('Retry-After', String(result.retryAfterSeconds));
        }
        sendError(res, result.status, result.code, result.error);
        return;
      }
      setAuthCookies(res, result.token, result.csrfToken);
      sendOk(
        res,
        {
          token: result.token,
          csrfToken: result.csrfToken,
          expiresAt: result.expiresAt,
          user: result.user,
        },
        201,
      );
    } catch (error) {
      handleRouteFailure(res, error, 'Failed to initialize administrator account.');
    }
  });

  app.post('/api/v1/auth/login', async (req: Request, res: Response) => {
    const { email, password } = req.body ?? {};
    if (typeof password !== 'string') {
      sendError(res, 400, 'INVALID_INPUT', 'Password is required.');
      return;
    }
    try {
      const result = await loginAdminAccount(
        {
          email: typeof email === 'string' ? email : '',
          password,
          ipAddress: getClientIp(req),
          userAgent: String(req.headers['user-agent'] || ''),
        },
        authDeps,
      );
      if (!result.ok) {
        if (result.retryAfterSeconds) {
          res.setHeader('Retry-After', String(result.retryAfterSeconds));
        }
        sendError(res, result.status, result.code, result.error);
        return;
      }
      setAuthCookies(res, result.token, result.csrfToken);
      sendOk(res, {
        token: result.token,
        csrfToken: result.csrfToken,
        expiresAt: result.expiresAt,
        user: result.user,
      });
    } catch (error) {
      handleRouteFailure(res, error, 'Authentication failed due to backend error.');
    }
  });

  app.post('/api/v1/auth/logout', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      await logoutSession(req.session!, getClientIp(req), authDeps);
      clearAuthCookies(res);
      sendOk(res, { loggedOut: true });
    } catch (error) {
      handleRouteFailure(res, error, 'Failed to revoke session.');
    }
  });

  app.post(
    '/api/v1/auth/logout-all',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const revokedCount = await logoutAllUserSessions(req.session!, getClientIp(req), authDeps);
        clearAuthCookies(res);
        sendOk(res, { loggedOutAll: true, revokedCount });
      } catch (error) {
        handleRouteFailure(res, error, 'Failed to revoke sessions.');
      }
    },
  );

  app.get('/api/v1/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const s = req.session!;
    sendOk(res, {
      user: {
        sub: s.sub,
        email: s.email,
        displayName: s.displayName,
        role: s.role,
        workspaceId: s.workspaceId,
      },
    });
  });

  // ============================================================================
  // System Overview & Integration Readiness (Backed by PostgreSQL + Redis)
  // ============================================================================
  app.get(
    '/api/v1/system/overview',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const workspaceId = req.session!.workspaceId;
        const [
          settings,
          providers,
          usageCount,
          auditSummary,
          ytConnectedSummary,
          dbHealth,
          redisHealth,
        ] = await Promise.all([
          authDeps.workspaceRepo.getPrimarySettings(),
          orchestrator.listProviders(workspaceId),
          aiRepo.countUsageLogs(workspaceId),
          authDeps.auditRepo.list({ workspaceId, limit: 8 }),
          ytRepo.countConnectedSummary(workspaceId).catch(() => ({
            connectedAccounts: 0,
            connectedChannels: 0,
          })),
          dbHealthCheck(),
          redisHealthCheck(),
        ]);

        const configuredProviders = providers.filter(
          (p) => p.implementationStatus === 'implemented' && p.configuredInEnv && p.enabled,
        );

        const ytClientConfigured = Boolean(process.env.YOUTUBE_CLIENT_ID?.trim());
        const ytSecretConfigured = Boolean(process.env.YOUTUBE_CLIENT_SECRET?.trim());
        const ytRedirectConfigured = Boolean(process.env.YOUTUBE_REDIRECT_URI?.trim());

        sendOk(res, {
          phase: {
            currentPhase: 7,
            totalPhases: 7,
            implementedModulesCount: 21,
            totalModulesCount: 21,
          },
          infrastructure: {
            databaseEngine: 'PostgreSQL (Prisma)',
            databaseHealthy: dbHealth.ok,
            redisHealthy: redisHealth.ok,
            registeredQueues: listRegisteredQueueNames(),
          },
          security: {
            encryptionAlgorithm: 'AES-256-GCM',
            encryptionMasterKeyExternal: isEncryptionKeyConfigured(),
            secretsInBrowserStorage: false,
            requireExplicitPublishApproval: settings.requireExplicitPublishApproval,
            invalidateApprovalOnEdit: settings.invalidateApprovalOnEdit,
          },
          ai: {
            registeredProviders: providers.length,
            activeConfiguredProviders: configuredProviders.length,
            totalVerifiedCalls: usageCount,
            providers: providers.map((p) => ({
              providerId: p.providerId,
              displayName: p.displayName,
              configuredInEnv: p.configuredInEnv,
              enabled: p.enabled,
              implementationStatus: p.implementationStatus,
              lastHealthStatus: p.lastHealthStatus,
              lastHealthLatencyMs: p.lastHealthLatencyMs,
            })),
          },
          youtube: {
            connectedAccounts: ytConnectedSummary.connectedAccounts,
            connectedChannels: ytConnectedSummary.connectedChannels,
            oauthConfigured: ytClientConfigured && ytSecretConfigured && ytRedirectConfigured,
            oauthClientIdPresent: ytClientConfigured,
            oauthClientSecretPresent: ytSecretConfigured,
            redirectUriPresent: ytRedirectConfigured,
            complianceAuditRequiredForPublicUpload: true,
            phaseScheduled: 2,
          },
          audit: {
            totalEvents: auditSummary.total,
            recentEvents: auditSummary.logs,
          },
          settings,
        });
      } catch (error) {
        handleRouteFailure(res, error, 'Failed to load system overview from PostgreSQL.');
      }
    },
  );

  // ============================================================================
  // Module 18: AI Provider Settings & Gateway Verification
  // ============================================================================
  app.get(
    '/api/v1/ai/providers',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const workspaceId = req.session!.workspaceId;
        const [providers, routes, usage] = await Promise.all([
          orchestrator.listProviders(workspaceId),
          aiRepo.listTaskRoutes(workspaceId),
          aiRepo.listUsageLogs(workspaceId, 50),
        ]);
        sendOk(res, { providers, routes, usage });
      } catch (error) {
        handleRouteFailure(res, error, 'Failed to load AI provider settings.');
      }
    },
  );

  app.patch(
    '/api/v1/ai/providers/:providerId',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const providerId = req.params.providerId as AiProviderId;
      if (!VALID_PROVIDER_IDS.includes(providerId)) {
        sendError(res, 400, 'INVALID_PROVIDER', 'Unsupported AI provider identifier.');
        return;
      }

      const adapter = orchestrator.getAdapter(providerId);
      if (!adapter) {
        sendError(res, 404, 'PROVIDER_NOT_FOUND', 'Provider not found in registry.');
        return;
      }

      const { enabled, defaultModel } = req.body ?? {};
      const updates: { enabled?: boolean; defaultModel?: string } = {};

      if (typeof enabled === 'boolean') {
        if (enabled && adapter.implementationStatus !== 'implemented') {
          sendError(
            res,
            400,
            'PROVIDER_NOT_IMPLEMENTED',
            'Planned providers cannot be enabled before implementation.',
          );
          return;
        }
        updates.enabled = enabled;
      }

      if (typeof defaultModel === 'string' && defaultModel.trim().length > 0) {
        const isKnownModel = adapter.supportedModels.some((m) => m.id === defaultModel.trim());
        if (isKnownModel) {
          updates.defaultModel = defaultModel.trim();
        }
      }

      try {
        const workspaceId = req.session!.workspaceId;
        await aiRepo.updateProviderConfig(workspaceId, providerId, updates);
        await authDeps.auditRepo.append({
          workspaceId,
          actorUserId: req.session!.sub,
          actorEmail: req.session!.email,
          action: 'ai.provider_updated',
          resourceType: 'ai_provider',
          resourceId: providerId,
          ipAddress: getClientIp(req),
          outcome: 'success',
          details: updates,
        });

        const providers = await orchestrator.listProviders(workspaceId);
        sendOk(res, { providers });
      } catch (error) {
        handleRouteFailure(res, error, 'Failed to update AI provider configuration.');
      }
    },
  );

  app.post(
    '/api/v1/ai/providers/:providerId/test',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const providerId = req.params.providerId as AiProviderId;
      if (!VALID_PROVIDER_IDS.includes(providerId)) {
        sendError(res, 400, 'INVALID_PROVIDER', 'Unsupported AI provider identifier.');
        return;
      }

      try {
        const workspaceId = req.session!.workspaceId;
        const result = await orchestrator.testProvider(workspaceId, providerId);
        await authDeps.auditRepo.append({
          workspaceId,
          actorUserId: req.session!.sub,
          actorEmail: req.session!.email,
          action: 'ai.provider_health_checked',
          resourceType: 'ai_provider',
          resourceId: providerId,
          ipAddress: getClientIp(req),
          outcome: result.ok ? 'success' : 'error',
          details: {
            model: result.model,
            latencyMs: result.latencyMs,
            ok: result.ok,
          },
        });
        const providers = await orchestrator.listProviders(workspaceId);
        sendOk(res, { result, providers });
      } catch (error) {
        sendError(
          res,
          500,
          'HEALTH_CHECK_ERROR',
          error instanceof Error ? error.message : 'Provider health check failed.',
        );
      }
    },
  );

  app.patch(
    '/api/v1/ai/routes/:taskType',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const taskType = req.params.taskType as AiTaskType;
      if (!VALID_TASK_TYPES.includes(taskType)) {
        sendError(res, 400, 'INVALID_TASK_TYPE', 'Unsupported AI task route.');
        return;
      }

      const { providerId, model } = req.body ?? {};
      if (!VALID_PROVIDER_IDS.includes(providerId)) {
        sendError(res, 400, 'INVALID_PROVIDER', 'Unsupported AI provider identifier.');
        return;
      }

      const adapter = orchestrator.getAdapter(providerId);
      if (!adapter || adapter.implementationStatus !== 'implemented') {
        sendError(
          res,
          400,
          'PROVIDER_NOT_ACTIVE',
          'Only implemented providers can be assigned to active routes.',
        );
        return;
      }

      const resolvedModel =
        typeof model === 'string' && adapter.supportedModels.some((m) => m.id === model)
          ? model
          : adapter.supportedModels[0].id;

      try {
        const workspaceId = req.session!.workspaceId;
        await aiRepo.upsertTaskRoute(workspaceId, taskType, providerId, resolvedModel);
        await authDeps.auditRepo.append({
          workspaceId,
          actorUserId: req.session!.sub,
          actorEmail: req.session!.email,
          action: 'ai.route_updated',
          resourceType: 'ai_task_route',
          resourceId: taskType,
          ipAddress: getClientIp(req),
          outcome: 'success',
          details: { providerId, model: resolvedModel },
        });
        const routes = await aiRepo.listTaskRoutes(workspaceId);
        sendOk(res, { routes });
      } catch (error) {
        handleRouteFailure(res, error, 'Failed to update task routing.');
      }
    },
  );

  app.post(
    '/api/v1/ai/verify-prompt',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const { taskType, prompt, locale } = req.body ?? {};
      if (!VALID_TASK_TYPES.includes(taskType)) {
        sendError(res, 400, 'INVALID_TASK_TYPE', 'Select a valid task route to verify.');
        return;
      }
      if (typeof prompt !== 'string' || prompt.trim().length < 4 || prompt.length > 2000) {
        sendError(res, 400, 'INVALID_PROMPT', 'Prompt must be between 4 and 2000 characters.');
        return;
      }
      const cleanLocale: Locale = locale === 'ar' ? 'ar' : 'en';

      try {
        const workspaceId = req.session!.workspaceId;
        const response = await orchestrator.executeRoutedPrompt({
          workspaceId,
          taskType,
          prompt: prompt.trim(),
          locale: cleanLocale,
        });

        await authDeps.auditRepo.append({
          workspaceId,
          actorUserId: req.session!.sub,
          actorEmail: req.session!.email,
          action: 'ai.gateway_verified',
          resourceType: 'ai_task_route',
          resourceId: taskType,
          ipAddress: getClientIp(req),
          outcome: 'success',
          details: {
            providerId: response.providerId,
            model: response.model,
            totalTokens: response.usage.totalTokens,
            latencyMs: response.latencyMs,
          },
        });

        sendOk(res, { response });
      } catch (error) {
        sendError(
          res,
          502,
          'AI_EXECUTION_FAILED',
          error instanceof Error ? error.message : 'AI provider call failed.',
        );
      }
    },
  );

  // ============================================================================
  // Module 19: Application Settings & Tamper-Evident Audit Logs
  // ============================================================================
  app.get('/api/v1/settings', requireAuth, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const settings = await authDeps.workspaceRepo.getPrimarySettings();
      const cfg = getRuntimeConfig();
      sendOk(res, {
        settings,
        environmentStatus: {
          nodeEnv: cfg.nodeEnv,
          encryptionMasterKeyConfigured: cfg.encryptionMasterKeyConfigured,
          databaseUrlConfigured: Boolean(cfg.databaseUrl),
          redisUrlConfigured: isRedisConfigured(),
          youtubeOAuthConfigured: Boolean(
            process.env.YOUTUBE_CLIENT_ID?.trim() && process.env.YOUTUBE_CLIENT_SECRET?.trim(),
          ),
          mediaStoragePath: cfg.mediaStoragePath,
        },
      });
    } catch (error) {
      handleRouteFailure(res, error, 'Failed to load workspace settings.');
    }
  });

  app.patch(
    '/api/v1/settings',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const {
        workspaceName,
        defaultLocale,
        defaultTheme,
        timezone,
        youtubeQuotaHardStopPct,
      } = req.body ?? {};

      const updates: {
        workspaceName?: string;
        defaultLocale?: Locale;
        defaultTheme?: ThemeMode;
        timezone?: string;
        youtubeQuotaHardStopPct?: number;
      } = {};

      if (
        typeof workspaceName === 'string' &&
        workspaceName.trim().length >= 2 &&
        workspaceName.trim().length <= 80
      ) {
        updates.workspaceName = workspaceName.trim();
      }
      if (defaultLocale === 'en' || defaultLocale === 'ar') {
        updates.defaultLocale = defaultLocale;
      }
      if (defaultTheme === 'dark' || defaultTheme === 'light') {
        updates.defaultTheme = defaultTheme;
      }
      if (
        typeof timezone === 'string' &&
        timezone.trim().length >= 2 &&
        timezone.trim().length <= 64
      ) {
        updates.timezone = timezone.trim();
      }
      if (
        typeof youtubeQuotaHardStopPct === 'number' &&
        Number.isInteger(youtubeQuotaHardStopPct) &&
        youtubeQuotaHardStopPct >= 50 &&
        youtubeQuotaHardStopPct <= 95
      ) {
        updates.youtubeQuotaHardStopPct = youtubeQuotaHardStopPct;
      }

      try {
        const updated = await authDeps.workspaceRepo.updatePrimarySettings(updates);
        await authDeps.auditRepo.append({
          workspaceId: updated.workspaceId,
          actorUserId: req.session!.sub,
          actorEmail: req.session!.email,
          action: 'settings.workspace_updated',
          resourceType: 'workspace_settings',
          resourceId: updated.workspaceId,
          ipAddress: getClientIp(req),
          outcome: 'success',
          details: updates,
        });
        sendOk(res, { settings: updated });
      } catch (error) {
        handleRouteFailure(res, error, 'Failed to save workspace settings.');
      }
    },
  );

  app.get('/api/v1/audit-logs', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const outcome = typeof req.query.outcome === 'string' ? req.query.outcome : 'all';
      const search = typeof req.query.q === 'string' ? req.query.q : '';
      const limit = Number(req.query.limit) || 100;
      const offset = Number(req.query.offset) || 0;

      const result = await authDeps.auditRepo.list({
        workspaceId: req.session!.workspaceId,
        outcome,
        search,
        limit,
        offset,
      });
      sendOk(res, result);
    } catch (error) {
      handleRouteFailure(res, error, 'Failed to query audit logs.');
    }
  });

  app.get(
    '/api/v1/audit-logs/verify',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const integrity = await authDeps.auditRepo.verifyIntegrity(req.session!.workspaceId);
        sendOk(res, integrity);
      } catch (error) {
        handleRouteFailure(res, error, 'Failed to verify audit log hash chain.');
      }
    },
  );

  // ============================================================================
  // Phase 2: YouTube OAuth, Channels, Videos, Analytics v2, Comments & Quota
  // ============================================================================
  app.use(
    '/api/v1/youtube',
    createYouTubeRouter({
      requireAuth,
      youtubeRepo: ytRepo,
      oauthService: ytOAuth,
      quotaService: ytQuota,
      syncOrchestrator: ytOrchestrator,
    }),
  );

  // ============================================================================
  // Phase 3: AI Content Engine & Content Draft Library
  // ============================================================================
  app.use(
    '/api/v1/ai',
    createAiContentRouter({
      requireAuth,
      engineService: contentEngine,
      draftRepo,
      aiRepo,
      rateLimiter: authDeps.rateLimiter,
    }),
  );

  app.use(
    '/api/v1/content/drafts',
    createContentDraftsRouter({
      requireAuth,
      draftRepo,
      auditRepo: authDeps.auditRepo,
    }),
  );

  // ============================================================================
  // Phase 4: Advanced Analytics, Retention, Comments & Competitor Intelligence
  // ============================================================================
  app.use(
    '/api/v1/analytics',
    createAnalyticsRouter({
      requireAuth,
      analyticsService: analyticsSvc,
      retentionService: retentionSvc,
    }),
  );

  app.use(
    '/api/v1/intelligence/comments',
    createCommentsIntelligenceRouter({
      requireAuth,
      service: commentsIntelSvc,
    }),
  );

  app.use(
    '/api/v1/intelligence/competitor',
    createCompetitorSwipeRouter({
      requireAuth,
      service: competitorSvc,
    }),
  );

  app.use(
    '/api/v1/intelligence/competitors',
    createCompetitorRouter({
      requireAuth,
      service: competitorSvc,
    }),
  );

  // ============================================================================
  // Phase 5: Video Processing, Chapters Generator & Shorts Discovery
  // ============================================================================
  app.use(
    '/api/v1/media',
    createMediaRouter({
      requireAuth,
      service: mediaSvc,
      rateLimiter: authDeps.rateLimiter,
    }),
  );

  app.use(
    '/api/v1/videos',
    createChaptersRouter({
      requireAuth,
      service: chaptersSvc,
    }),
  );

  app.use(
    '/api/v1/videos',
    createVideoShortsRouter({
      requireAuth,
      service: shortsSvc,
    }),
  );

  app.use(
    '/api/v1/shorts',
    createShortsCandidatesRouter({
      requireAuth,
      service: shortsSvc,
    }),
  );

  // ============================================================================
  // Phase 6: Publishing Workflow, Approval Management, Calendar & Preflight
  // (External YouTube publishing is hard-disabled in this phase.)
  // ============================================================================
  app.use(
    '/api/v1/publishing',
    createPublishingRouter({
      requireAuth,
      service: publishingSvc,
    }),
  );

  // ============================================================================
  // Phase 7: AI Content Studio (Module 3 — Final Planned Module)
  // Orchestrates existing AI Gateway, Draft Library, and Publishing services.
  // ============================================================================
  app.use(
    '/api/v1/studio',
    createContentStudioRouter({
      requireAuth,
      service: contentStudioSvc,
      rateLimiter: authDeps.rateLimiter,
    }),
  );

  // ============================================================================
  // Phase 8: Toolkit Bridge (vendored youtube-agent-skill tools & prompts)
  // ============================================================================
  app.use(
    '/api/v1/toolkit',
    createToolkitRouter({
      requireAuth,
      auditRepo: authDeps.auditRepo,
      orchestrator,
      ...overrides.toolkitDeps,
    }),
  );

  // Ensure unknown /api/* routes always return JSON 404 instead of falling through to SPA HTML
  app.all('/api/*', (_req: Request, res: Response) => {
    sendError(res, 404, 'API_ROUTE_NOT_FOUND', 'The requested API endpoint does not exist.');
  });

  return app;
}
