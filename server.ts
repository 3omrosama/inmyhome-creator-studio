import crypto from 'node:crypto';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { aiOrchestrator } from './server/ai/orchestrator.ts';
import {
  bootstrapAdminAccount,
  getAuthStatus,
  getClientIp,
  loginAdminAccount,
  logoutSession,
  requireAuth,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { isEncryptionKeyConfigured } from './server/crypto.ts';
import { appendAuditLog, getStore, mutateStore } from './server/store.ts';
import type { AiProviderId, AiTaskType, Locale, ThemeMode } from './server/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // ============================================================================
  // Health Checks (Docker / Orchestrator Ready)
  // ============================================================================
  app.get('/api/v1/health/live', (_req: Request, res: Response) => {
    sendOk(res, { status: 'live', service: 'nds-creator-studio' });
  });

  app.get('/api/v1/health/ready', (_req: Request, res: Response) => {
    const store = getStore();
    sendOk(res, {
      status: 'ready',
      schemaVersion: store.schemaVersion,
      encryptionKeyConfigured: isEncryptionKeyConfigured(),
    });
  });

  // ============================================================================
  // Authentication & Admin Bootstrap
  // ============================================================================
  app.get('/api/v1/auth/status', (_req: Request, res: Response) => {
    sendOk(res, getAuthStatus());
  });

  app.post('/api/v1/auth/bootstrap', (req: Request, res: Response) => {
    const { email, displayName, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof displayName !== 'string' || typeof password !== 'string') {
      sendError(res, 400, 'INVALID_INPUT', 'Email, display name, and password are required.');
      return;
    }
    const result = bootstrapAdminAccount(email, displayName, password, getClientIp(req));
    if (!result.ok) {
      sendError(res, result.status, 'BOOTSTRAP_FAILED', result.error);
      return;
    }
    sendOk(res, { token: result.token, expiresAt: result.expiresAt, user: result.user }, 201);
  });

  app.post('/api/v1/auth/login', (req: Request, res: Response) => {
    const { email, password } = req.body ?? {};
    if (typeof password !== 'string') {
      sendError(res, 400, 'INVALID_INPUT', 'Password is required.');
      return;
    }
    const result = loginAdminAccount(typeof email === 'string' ? email : '', password, getClientIp(req));
    if (!result.ok) {
      sendError(res, result.status, 'AUTH_FAILED', result.error);
      return;
    }
    sendOk(res, { token: result.token, expiresAt: result.expiresAt, user: result.user });
  });

  app.post('/api/v1/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    logoutSession(req.session!, getClientIp(req));
    sendOk(res, { loggedOut: true });
  });

  app.get('/api/v1/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    sendOk(res, { user: req.session });
  });

  // ============================================================================
  // System Overview & Integration Readiness (Zero Fabricated Metrics)
  // ============================================================================
  app.get('/api/v1/system/overview', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    const store = getStore();
    const providers = aiOrchestrator.listProviders();
    const configuredProviders = providers.filter(
      (p) => p.implementationStatus === 'implemented' && p.configuredInEnv && p.enabled,
    );
    const ytClientConfigured = Boolean(process.env.YOUTUBE_CLIENT_ID?.trim());
    const ytSecretConfigured = Boolean(process.env.YOUTUBE_CLIENT_SECRET?.trim());
    const ytRedirectConfigured = Boolean(process.env.YOUTUBE_REDIRECT_URI?.trim());

    sendOk(res, {
      phase: {
        currentPhase: 1,
        totalPhases: 7,
        implementedModulesCount: 3,
        totalModulesCount: 19,
      },
      security: {
        encryptionAlgorithm: 'AES-256-GCM',
        encryptionMasterKeyExternal: isEncryptionKeyConfigured(),
        secretsInBrowserStorage: false,
        requireExplicitPublishApproval: store.settings.requireExplicitPublishApproval,
        invalidateApprovalOnEdit: store.settings.invalidateApprovalOnEdit,
      },
      ai: {
        registeredProviders: providers.length,
        activeConfiguredProviders: configuredProviders.length,
        totalVerifiedCalls: store.aiUsage.length,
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
        connectedAccounts: 0,
        connectedChannels: 0,
        oauthConfigured: ytClientConfigured && ytSecretConfigured,
        oauthClientIdPresent: ytClientConfigured,
        oauthClientSecretPresent: ytSecretConfigured,
        redirectUriPresent: ytRedirectConfigured,
        complianceAuditRequiredForPublicUpload: true,
        phaseScheduled: 2,
      },
      audit: {
        totalEvents: store.auditLogs.length,
        recentEvents: store.auditLogs.slice(0, 8),
      },
      settings: store.settings,
    });
  });

  // ============================================================================
  // Module 18: AI Provider Settings & Gateway Verification
  // ============================================================================
  app.get('/api/v1/ai/providers', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    const store = getStore();
    sendOk(res, {
      providers: aiOrchestrator.listProviders(),
      routes: Object.values(store.routes),
      usage: store.aiUsage.slice(0, 50),
    });
  });

  app.patch('/api/v1/ai/providers/:providerId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const providerId = req.params.providerId as AiProviderId;
    if (!VALID_PROVIDER_IDS.includes(providerId)) {
      sendError(res, 400, 'INVALID_PROVIDER', 'Unsupported AI provider identifier.');
      return;
    }

    const adapter = aiOrchestrator.getAdapter(providerId);
    if (!adapter) {
      sendError(res, 404, 'PROVIDER_NOT_FOUND', 'Provider not found in registry.');
      return;
    }

    const { enabled, defaultModel } = req.body ?? {};
    const updates: Record<string, string | boolean> = {};

    mutateStore((s) => {
      const target = s.providers[providerId];
      if (typeof enabled === 'boolean') {
        if (enabled && adapter.implementationStatus !== 'implemented') {
          return;
        }
        target.enabled = enabled;
        updates.enabled = enabled;
      }
      if (typeof defaultModel === 'string' && defaultModel.trim().length > 0) {
        const isKnownModel = adapter.supportedModels.some((m) => m.id === defaultModel.trim());
        if (isKnownModel) {
          target.defaultModel = defaultModel.trim();
          updates.defaultModel = target.defaultModel;
        }
      }
    });

    appendAuditLog({
      actorId: req.session!.sub,
      actorEmail: req.session!.email,
      action: 'ai.provider_updated',
      resourceType: 'ai_provider',
      resourceId: providerId,
      ipAddress: getClientIp(req),
      outcome: 'success',
      details: updates,
    });

    sendOk(res, { providers: aiOrchestrator.listProviders() });
  });

  app.post('/api/v1/ai/providers/:providerId/test', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const providerId = req.params.providerId as AiProviderId;
    if (!VALID_PROVIDER_IDS.includes(providerId)) {
      sendError(res, 400, 'INVALID_PROVIDER', 'Unsupported AI provider identifier.');
      return;
    }

    try {
      const result = await aiOrchestrator.testProvider(providerId);
      appendAuditLog({
        actorId: req.session!.sub,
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
      sendOk(res, { result, providers: aiOrchestrator.listProviders() });
    } catch (error) {
      sendError(
        res,
        500,
        'HEALTH_CHECK_ERROR',
        error instanceof Error ? error.message : 'Provider health check failed.',
      );
    }
  });

  app.patch('/api/v1/ai/routes/:taskType', requireAuth, (req: AuthenticatedRequest, res: Response) => {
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

    const adapter = aiOrchestrator.getAdapter(providerId);
    if (!adapter || adapter.implementationStatus !== 'implemented') {
      sendError(res, 400, 'PROVIDER_NOT_ACTIVE', 'Only implemented providers can be assigned to active routes.');
      return;
    }

    const resolvedModel =
      typeof model === 'string' && adapter.supportedModels.some((m) => m.id === model)
        ? model
        : adapter.supportedModels[0].id;

    mutateStore((s) => {
      s.routes[taskType] = {
        taskType,
        providerId,
        model: resolvedModel,
        updatedAt: new Date().toISOString(),
      };
    });

    appendAuditLog({
      actorId: req.session!.sub,
      actorEmail: req.session!.email,
      action: 'ai.route_updated',
      resourceType: 'ai_task_route',
      resourceId: taskType,
      ipAddress: getClientIp(req),
      outcome: 'success',
      details: { providerId, model: resolvedModel },
    });

    sendOk(res, { routes: Object.values(getStore().routes) });
  });

  app.post('/api/v1/ai/verify-prompt', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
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
      const response = await aiOrchestrator.executeRoutedPrompt({
        taskType,
        prompt: prompt.trim(),
        locale: cleanLocale,
      });

      appendAuditLog({
        actorId: req.session!.sub,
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
  });

  // ============================================================================
  // Module 19: Application Settings & Immutable Audit Logs
  // ============================================================================
  app.get('/api/v1/settings', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    const store = getStore();
    sendOk(res, {
      settings: store.settings,
      environmentStatus: {
        nodeEnv: process.env.NODE_ENV || 'development',
        encryptionMasterKeyConfigured: isEncryptionKeyConfigured(),
        databaseUrlConfigured: Boolean(process.env.DATABASE_URL?.trim()),
        redisUrlConfigured: Boolean(process.env.REDIS_URL?.trim()),
        youtubeOAuthConfigured: Boolean(
          process.env.YOUTUBE_CLIENT_ID?.trim() && process.env.YOUTUBE_CLIENT_SECRET?.trim(),
        ),
        mediaStoragePath: process.env.MEDIA_STORAGE_PATH || '/data/media (planned Docker volume)',
      },
    });
  });

  app.patch('/api/v1/settings', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const {
      workspaceName,
      defaultLocale,
      defaultTheme,
      timezone,
      youtubeQuotaHardStopPct,
    } = req.body ?? {};

    const changedFields: Record<string, string | number | boolean> = {};

    const updated = mutateStore((s) => {
      if (typeof workspaceName === 'string' && workspaceName.trim().length >= 2 && workspaceName.trim().length <= 80) {
        s.settings.workspaceName = workspaceName.trim();
        changedFields.workspaceName = s.settings.workspaceName;
      }
      if (defaultLocale === 'en' || defaultLocale === 'ar') {
        s.settings.defaultLocale = defaultLocale as Locale;
        changedFields.defaultLocale = defaultLocale;
      }
      if (defaultTheme === 'dark' || defaultTheme === 'light') {
        s.settings.defaultTheme = defaultTheme as ThemeMode;
        changedFields.defaultTheme = defaultTheme;
      }
      if (typeof timezone === 'string' && timezone.trim().length >= 2 && timezone.trim().length <= 64) {
        s.settings.timezone = timezone.trim();
        changedFields.timezone = s.settings.timezone;
      }
      if (
        typeof youtubeQuotaHardStopPct === 'number' &&
        Number.isInteger(youtubeQuotaHardStopPct) &&
        youtubeQuotaHardStopPct >= 50 &&
        youtubeQuotaHardStopPct <= 95
      ) {
        s.settings.youtubeQuotaHardStopPct = youtubeQuotaHardStopPct;
        changedFields.youtubeQuotaHardStopPct = youtubeQuotaHardStopPct;
      }
      // Critical safety invariants remain locked true per architectural specification
      s.settings.requireExplicitPublishApproval = true;
      s.settings.invalidateApprovalOnEdit = true;
      s.settings.updatedAt = new Date().toISOString();
      return s.settings;
    });

    appendAuditLog({
      actorId: req.session!.sub,
      actorEmail: req.session!.email,
      action: 'settings.workspace_updated',
      resourceType: 'workspace_settings',
      resourceId: updated.workspaceId,
      ipAddress: getClientIp(req),
      outcome: 'success',
      details: changedFields,
    });

    sendOk(res, { settings: updated });
  });

  app.get('/api/v1/audit-logs', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = getStore();
    const outcomeFilter = typeof req.query.outcome === 'string' ? req.query.outcome : 'all';
    const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    let logs = store.auditLogs;
    if (outcomeFilter !== 'all') {
      logs = logs.filter((entry) => entry.outcome === outcomeFilter);
    }
    if (search) {
      logs = logs.filter(
        (entry) =>
          entry.action.toLowerCase().includes(search) ||
          entry.actorEmail.toLowerCase().includes(search) ||
          entry.resourceType.toLowerCase().includes(search) ||
          entry.resourceId.toLowerCase().includes(search),
      );
    }

    sendOk(res, { logs: logs.slice(0, 100), total: logs.length });
  });

  // ============================================================================
  // Frontend Serving (Vite Middleware in Dev / Static Dist in Production)
  // ============================================================================
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`NDS Creator Studio server listening on http://0.0.0.0:${port}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start NDS Creator Studio server:', err);
  process.exit(1);
});
