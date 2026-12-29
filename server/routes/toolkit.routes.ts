import crypto from 'node:crypto';
import express, { Router, type RequestHandler, type Response } from 'express';
import { AiConfigurationError, AiGatewayError } from '../ai/errors.ts';
import { getClientIp, type AuthenticatedRequest } from '../auth.ts';
import { auditRepository, type AuditRepository } from '../repositories/audit.repository.ts';
import type { AiProviderId, Locale } from '../types.ts';
import { getToolkitRoot, toolkitAvailable } from '../toolkit/toolkit.paths.ts';
import { TOOLKIT_TOOLS, validateToolkitRunRequest } from '../toolkit/toolkit.registry.ts';
import { runToolkitTool } from '../toolkit/toolkit.runner.ts';
import {
  MAX_SKILL_INPUT_CHARS,
  runSkill,
  ToolkitSkillRunnerError,
  VALID_AI_PROVIDER_IDS,
  type ToolkitSkillOrchestratorLike,
} from '../toolkit/toolkit.skill-runner.ts';
import {
  getToolkitSkill,
  listToolkitSkills,
  ToolkitMissingError,
} from '../toolkit/toolkit.skills.ts';
import {
  lintTitlePackage,
  ToolkitTitleLintError,
} from '../toolkit/toolkit.title.ts';

export interface ToolkitRouterDeps {
  requireAuth: RequestHandler;
  auditRepo?: AuditRepository;
  orchestrator?: ToolkitSkillOrchestratorLike;
  root?: string;
  isAvailable?: (root?: string) => boolean;
  runner?: typeof runToolkitTool;
  skillRunner?: typeof runSkill;
  titleLinter?: typeof lintTitlePackage;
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

/**
 * Phase 8 Toolkit Bridge router mounted at `/api/v1/toolkit`.
 * Strictly exposes read-only vendored youtube-agent-skill prompts and executes only
 * the six whitelisted Python scripts via spawn without shell invocation.
 */
export function createToolkitRouter(deps: ToolkitRouterDeps): Router {
  const router = Router();
  const requireAuth = deps.requireAuth;
  const auditRepo = deps.auditRepo ?? auditRepository;
  const checkAvailable = deps.isAvailable ?? toolkitAvailable;
  const runner = deps.runner ?? runToolkitTool;
  const executeSkill = deps.skillRunner ?? runSkill;
  const titleLinter = deps.titleLinter ?? lintTitlePackage;

  router.get('/tools', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    const root = deps.root ?? getToolkitRoot();
    sendOk(res, {
      available: checkAvailable(root),
      tools: TOOLKIT_TOOLS,
    });
  });

  router.get('/skills', requireAuth, async (_req: AuthenticatedRequest, res: Response) => {
    const root = deps.root ?? getToolkitRoot();
    try {
      const skills = await listToolkitSkills(root);
      sendOk(res, {
        available: true,
        skills,
      });
    } catch (error) {
      if (error instanceof ToolkitMissingError) {
        sendError(res, error.httpStatus, error.code, error.message);
        return;
      }
      console.error('[Toolkit API Error]', error instanceof Error ? error.name : 'UnknownError');
      sendError(res, 500, 'TOOLKIT_SKILLS_ERROR', 'Failed to load toolkit skills.');
    }
  });

  router.get('/skills/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const root = deps.root ?? getToolkitRoot();
    const skillId = req.params.id?.trim() ?? '';
    if (!/^yt-[a-z0-9-]+$/i.test(skillId)) {
      sendError(res, 400, 'INVALID_SKILL_ID', 'Invalid skill identifier.');
      return;
    }
    try {
      const skill = await getToolkitSkill(skillId, root);
      if (!skill) {
        sendError(res, 404, 'SKILL_NOT_FOUND', `Skill "${skillId}" was not found.`);
        return;
      }
      sendOk(res, { skill });
    } catch (error) {
      if (error instanceof ToolkitMissingError) {
        sendError(res, error.httpStatus, error.code, error.message);
        return;
      }
      console.error('[Toolkit API Error]', error instanceof Error ? error.name : 'UnknownError');
      sendError(res, 500, 'TOOLKIT_SKILL_ERROR', 'Failed to read toolkit skill.');
    }
  });

  router.post(
    '/skills/:id/run',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const root = deps.root ?? getToolkitRoot();
      const skillId = req.params.id?.trim() ?? '';
      if (!/^yt-[a-z0-9-]+$/i.test(skillId)) {
        sendError(res, 400, 'INVALID_SKILL_ID', 'Invalid skill identifier.');
        return;
      }

      const body = (req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? req.body
        : {}) as Record<string, unknown>;

      if (typeof body.input !== 'string' || body.input.trim().length === 0) {
        sendError(res, 400, 'INVALID_INPUT', 'Input text must be a non-empty string.');
        return;
      }
      const trimmedInput = body.input.trim();
      if (trimmedInput.length > MAX_SKILL_INPUT_CHARS) {
        sendError(
          res,
          400,
          'INPUT_TOO_LARGE',
          `Input text exceeds the ${MAX_SKILL_INPUT_CHARS.toLocaleString()} character limit.`,
        );
        return;
      }

      let providerId: AiProviderId | undefined;
      if (body.providerId !== undefined && body.providerId !== null && body.providerId !== '') {
        if (typeof body.providerId !== 'string') {
          sendError(res, 400, 'INVALID_PROVIDER', 'providerId must be a string.');
          return;
        }
        const candidate = body.providerId.trim();
        if (!VALID_AI_PROVIDER_IDS.includes(candidate as AiProviderId)) {
          sendError(res, 400, 'INVALID_PROVIDER', 'Unsupported AI provider identifier.');
          return;
        }
        providerId = candidate as AiProviderId;
      }

      let model: string | undefined;
      if (body.model !== undefined && body.model !== null && body.model !== '') {
        if (typeof body.model !== 'string') {
          sendError(res, 400, 'INVALID_MODEL', 'model must be a string.');
          return;
        }
        model = body.model.trim() || undefined;
      }

      const locale: Locale = body.locale === 'ar' ? 'ar' : 'en';
      const session = req.session!;

      try {
        const result = await executeSkill(
          {
            skillId,
            input: trimmedInput,
            workspaceId: session.workspaceId,
            locale,
            providerId,
            model,
          },
          {
            root,
            orchestrator: deps.orchestrator,
          },
        );

        // Never log prompt text, user input, or AI completion in audit logs.
        await auditRepo.append({
          workspaceId: session.workspaceId,
          actorUserId: session.sub,
          actorEmail: session.email,
          action: 'toolkit.skill_executed',
          resourceType: 'toolkit_skill',
          resourceId: result.skillId,
          ipAddress: getClientIp(req),
          outcome: 'success',
          details: {
            skillId: result.skillId,
            providerId: result.providerId,
            model: result.model,
            inputChars: trimmedInput.length,
            outputChars: result.text.length,
            latencyMs: result.latencyMs,
          },
        });

        sendOk(res, result);
      } catch (error) {
        const errorCode =
          error instanceof ToolkitSkillRunnerError ||
          error instanceof ToolkitMissingError ||
          error instanceof AiGatewayError
            ? error.code
            : 'TOOLKIT_SKILL_EXECUTION_ERROR';

        await auditRepo
          .append({
            workspaceId: session.workspaceId,
            actorUserId: session.sub,
            actorEmail: session.email,
            action: 'toolkit.skill_executed',
            resourceType: 'toolkit_skill',
            resourceId: skillId,
            ipAddress: getClientIp(req),
            outcome: 'error',
            details: {
              skillId,
              providerId: providerId ?? null,
              model: model ?? null,
              inputChars: trimmedInput.length,
              outputChars: 0,
              errorCode,
            },
          })
          .catch(() => {});

        if (error instanceof ToolkitSkillRunnerError) {
          sendError(res, error.httpStatus, error.code, error.message);
          return;
        }
        if (error instanceof ToolkitMissingError) {
          sendError(res, error.httpStatus, error.code, error.message);
          return;
        }
        if (error instanceof AiConfigurationError) {
          const msg = error.message.toLowerCase().includes('ai provider settings')
            ? error.message
            : `${error.message} Configure and enable a provider in AI Provider Settings.`;
          sendError(res, 422, error.code, msg);
          return;
        }
        if (error instanceof AiGatewayError) {
          sendError(res, error.status, error.code, error.message);
          return;
        }
        console.error('[Toolkit API Error]', error instanceof Error ? error.name : 'UnknownError');
        sendError(res, 500, 'TOOLKIT_SKILL_EXECUTION_ERROR', 'Failed to run toolkit skill.');
      }
    },
  );

  router.post(
    '/run',
    requireAuth,
    express.json({ limit: '3mb' }),
    async (req: AuthenticatedRequest, res: Response) => {
    const validation = validateToolkitRunRequest(req.body);
    if (!validation.ok) {
      sendError(res, 400, validation.code, validation.message);
      return;
    }

    const root = deps.root ?? getToolkitRoot();
    if (!checkAvailable(root)) {
      sendError(
        res,
        503,
        'TOOLKIT_NOT_INSTALLED',
        'The vendored youtube-agent-skill toolkit is not installed on this server.',
      );
      return;
    }

    const session = req.session!;
    const started = Date.now();
    try {
      const result = await runner(validation.value, { root });
      const durationMs = Date.now() - started;

      // Never log user input text or file contents in audit logs.
      await auditRepo.append({
        workspaceId: session.workspaceId,
        actorUserId: session.sub,
        actorEmail: session.email,
        action: 'toolkit.tool_executed',
        resourceType: 'toolkit_tool',
        resourceId: validation.value.tool.id,
        ipAddress: getClientIp(req),
        outcome: result.timedOut || result.exitCode !== 0 ? 'error' : 'success',
        details: {
          toolId: validation.value.tool.id,
          exitCode: result.exitCode,
          timedOut: result.timedOut,
          durationMs,
        },
      });

      sendOk(res, result);
    } catch (error) {
      const durationMs = Date.now() - started;
      await auditRepo
        .append({
          workspaceId: session.workspaceId,
          actorUserId: session.sub,
          actorEmail: session.email,
          action: 'toolkit.tool_executed',
          resourceType: 'toolkit_tool',
          resourceId: validation.value.tool.id,
          ipAddress: getClientIp(req),
          outcome: 'error',
          details: {
            toolId: validation.value.tool.id,
            exitCode: null,
            timedOut: false,
            durationMs,
          },
        })
        .catch(() => {});

      console.error('[Toolkit API Error]', error instanceof Error ? error.name : 'UnknownError');
      sendError(
        res,
        500,
        'TOOLKIT_EXECUTION_ERROR',
        'Failed to execute toolkit script on server.',
      );
    }
  });

  router.post(
    '/title-lint',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? req.body
        : {}) as Record<string, unknown>;

      if (body.title !== undefined && body.title !== null && typeof body.title !== 'string') {
        sendError(res, 400, 'INVALID_TITLE_INPUT', 'title must be a string.');
        return;
      }
      if (body.thumb !== undefined && body.thumb !== null && typeof body.thumb !== 'string') {
        sendError(res, 400, 'INVALID_TITLE_INPUT', 'thumb must be a string.');
        return;
      }
      if (body.titles !== undefined && body.titles !== null && !Array.isArray(body.titles)) {
        sendError(res, 400, 'INVALID_TITLE_INPUT', 'titles must be an array of strings.');
        return;
      }

      const rawTitles = Array.isArray(body.titles) ? body.titles : undefined;
      if (rawTitles && rawTitles.some((item) => typeof item !== 'string')) {
        sendError(res, 400, 'INVALID_TITLE_INPUT', 'Every entry in titles must be a string.');
        return;
      }

      const root = deps.root ?? getToolkitRoot();
      const session = req.session!;
      const mode = typeof body.title === 'string' && body.title.trim().length > 0 ? 'single' : 'batch';
      const titleCount =
        mode === 'single'
          ? 1
          : (rawTitles as string[] | undefined)?.filter((t) => t.trim().length > 0).length ?? 0;

      try {
        const result = await titleLinter(
          {
            title: typeof body.title === 'string' ? body.title : undefined,
            thumb: typeof body.thumb === 'string' ? body.thumb : undefined,
            titles: rawTitles as string[] | undefined,
          },
          {
            root,
            isAvailable: checkAvailable,
            runner: deps.runner,
          },
        );

        // Metadata only — never log title or thumbnail text.
        await auditRepo.append({
          workspaceId: session.workspaceId,
          actorUserId: session.sub,
          actorEmail: session.email,
          action: 'toolkit.title_linted',
          resourceType: 'toolkit_tool',
          resourceId: 'yt-package',
          ipAddress: getClientIp(req),
          outcome: 'success',
          details: {
            toolId: 'yt-package',
            mode,
            titleCount,
            topScore: result.score,
          },
        });

        sendOk(res, result);
      } catch (error) {
        const errorCode =
          error instanceof ToolkitTitleLintError ? error.code : 'TOOLKIT_TITLE_LINT_ERROR';
        await auditRepo
          .append({
            workspaceId: session.workspaceId,
            actorUserId: session.sub,
            actorEmail: session.email,
            action: 'toolkit.title_linted',
            resourceType: 'toolkit_tool',
            resourceId: 'yt-package',
            ipAddress: getClientIp(req),
            outcome: 'error',
            details: {
              toolId: 'yt-package',
              mode,
              titleCount,
              errorCode,
            },
          })
          .catch(() => {});

        if (error instanceof ToolkitTitleLintError) {
          sendError(res, error.httpStatus, error.code, error.message);
          return;
        }
        console.error('[Toolkit API Error]', error instanceof Error ? error.name : 'UnknownError');
        sendError(res, 500, 'TOOLKIT_TITLE_LINT_ERROR', 'Failed to lint title package.');
      }
    },
  );

  return router;
}
