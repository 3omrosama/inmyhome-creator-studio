import crypto from 'node:crypto';
import express, { Router, type RequestHandler, type Response } from 'express';
import { getClientIp, type AuthenticatedRequest } from '../auth.ts';
import { auditRepository, type AuditRepository } from '../repositories/audit.repository.ts';
import { getToolkitRoot, toolkitAvailable } from '../toolkit/toolkit.paths.ts';
import { TOOLKIT_TOOLS, validateToolkitRunRequest } from '../toolkit/toolkit.registry.ts';
import { runToolkitTool } from '../toolkit/toolkit.runner.ts';
import {
  getToolkitSkill,
  listToolkitSkills,
  ToolkitMissingError,
} from '../toolkit/toolkit.skills.ts';

export interface ToolkitRouterDeps {
  requireAuth: RequestHandler;
  auditRepo?: AuditRepository;
  root?: string;
  isAvailable?: (root?: string) => boolean;
  runner?: typeof runToolkitTool;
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

  return router;
}
