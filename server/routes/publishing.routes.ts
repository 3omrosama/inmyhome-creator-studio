import crypto from 'node:crypto';
import { Router, type RequestHandler, type Response } from 'express';
import { getClientIp, type AuthenticatedRequest } from '../auth.ts';
import {
  EXTERNAL_PUBLISHING_DISABLED_CODE,
  ExternalPublishingDisabledError,
} from '../publishing/guard.ts';
import { PublishingLifecycleError } from '../publishing/lifecycle.ts';
import { PublishingPermissionError } from '../publishing/permissions.ts';
import {
  publishingService,
  PublishingServiceError,
  type PublishingActorContext,
  type PublishingService,
} from '../publishing/publishing.service.ts';
import type {
  PublishingContentTypeDto,
  PublishingExportFormatDto,
  PublishingPackageStatusDto,
  PublishingScheduleStatusDto,
  UserRole,
} from '../types.ts';

export interface PublishingRouterDeps {
  requireAuth: RequestHandler;
  service?: PublishingService;
}

const VALID_PACKAGE_STATUSES = new Set<PublishingPackageStatusDto>([
  'DRAFT',
  'IN_REVIEW',
  'CHANGES_REQUESTED',
  'APPROVED',
  'SCHEDULED',
  'READY_TO_PUBLISH',
  'EXTERNAL_PUBLISHING_DISABLED',
  'CANCELLED',
  'ARCHIVED',
]);

const VALID_SCHEDULE_STATUSES = new Set<PublishingScheduleStatusDto>([
  'SCHEDULED',
  'CANCELLED',
  'INVALIDATED',
  'RESCHEDULED',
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

function actorFromReq(req: AuthenticatedRequest): PublishingActorContext {
  const s = req.session!;
  return {
    workspaceId: s.workspaceId,
    userId: s.sub,
    userEmail: s.email,
    userRole: s.role as UserRole,
    ipAddress: getClientIp(req),
  };
}

function handlePublishingError(res: Response, error: unknown, fallbackMessage: string) {
  if (error instanceof ExternalPublishingDisabledError) {
    sendError(res, 403, EXTERNAL_PUBLISHING_DISABLED_CODE, error.message, {
      externalPublishingState: EXTERNAL_PUBLISHING_DISABLED_CODE,
      networkCallAttempted: false,
    });
    return;
  }
  if (error instanceof PublishingPermissionError) {
    sendError(res, 403, error.code, error.message, {
      permission: error.permission,
    });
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
  console.error('[Publishing API Error]', error);
  sendError(res, 503, 'PUBLISHING_BACKEND_ERROR', fallbackMessage);
}

/**
 * Phase 6 Publishing Workflow Router mounted at `/api/v1/publishing`.
 * Strictly internal: NO external YouTube upload, metadata mutation, or publishing worker exists.
 */
export function createPublishingRouter(deps: PublishingRouterDeps): Router {
  const router = Router();
  const requireAuth = deps.requireAuth;
  const service = deps.service ?? publishingService;

  // --------------------------------------------------------------------------
  // Publishing Packages CRUD, Versioning & Safe Local Export
  // --------------------------------------------------------------------------
  router.post('/packages', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const pkg = await service.createPackage(actorFromReq(req), req.body ?? {});
      sendOk(res, { package: pkg }, 201);
    } catch (error) {
      handlePublishingError(res, error, 'Failed to create publishing package.');
    }
  });

  router.get('/packages', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const statusRaw = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : undefined;
      const status =
        statusRaw && VALID_PACKAGE_STATUSES.has(statusRaw as PublishingPackageStatusDto)
          ? (statusRaw as PublishingPackageStatusDto)
          : undefined;
      const contentTypeRaw =
        typeof req.query.contentType === 'string' ? req.query.contentType.toUpperCase() : undefined;
      const contentType: PublishingContentTypeDto | undefined =
        contentTypeRaw === 'VIDEO' || contentTypeRaw === 'SHORT' ? contentTypeRaw : undefined;

      const result = await service.listPackages(actorFromReq(req), {
        status,
        contentType,
        targetChannelId:
          typeof req.query.targetChannelId === 'string' && req.query.targetChannelId.trim()
            ? req.query.targetChannelId.trim()
            : undefined,
        search: typeof req.query.q === 'string' ? req.query.q.trim() : undefined,
        includeArchived: req.query.includeArchived === 'true',
        limit: Number(req.query.limit) || undefined,
        offset: Number(req.query.offset) || undefined,
      });
      sendOk(res, result);
    } catch (error) {
      handlePublishingError(res, error, 'Failed to list publishing packages.');
    }
  });

  router.get('/packages/:packageId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const pkg = await service.getPackage(actorFromReq(req), req.params.packageId);
      sendOk(res, { package: pkg });
    } catch (error) {
      handlePublishingError(res, error, 'Failed to load publishing package.');
    }
  });

  router.put('/packages/:packageId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const pkg = await service.updatePackage(actorFromReq(req), req.params.packageId, req.body ?? {});
      sendOk(res, { package: pkg });
    } catch (error) {
      handlePublishingError(res, error, 'Failed to update publishing package.');
    }
  });

  router.delete('/packages/:packageId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      await service.deletePackage(actorFromReq(req), req.params.packageId);
      res.status(204).send();
    } catch (error) {
      handlePublishingError(res, error, 'Failed to delete publishing package.');
    }
  });

  router.get(
    '/packages/:packageId/history',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const versions = await service.getPackageHistory(actorFromReq(req), req.params.packageId);
        sendOk(res, { versions });
      } catch (error) {
        handlePublishingError(res, error, 'Failed to load publishing package history.');
      }
    },
  );

  router.get(
    '/packages/:packageId/export',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const fmtRaw = typeof req.query.format === 'string' ? req.query.format.toLowerCase() : 'json';
        const format: PublishingExportFormatDto =
          fmtRaw === 'markdown' || fmtRaw === 'md'
            ? 'markdown'
            : fmtRaw === 'text' || fmtRaw === 'txt'
              ? 'text'
              : 'json';
        const exported = await service.exportPackage(actorFromReq(req), req.params.packageId, format);
        sendOk(res, exported);
      } catch (error) {
        handlePublishingError(res, error, 'Failed to export publishing package.');
      }
    },
  );

  // --------------------------------------------------------------------------
  // Approval Management (Explicit, Immutable, Version-Bound)
  // --------------------------------------------------------------------------
  router.post(
    '/packages/:packageId/submit-review',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const comment = typeof req.body?.comment === 'string' ? req.body.comment : undefined;
        const pkg = await service.submitForReview(actorFromReq(req), req.params.packageId, comment);
        sendOk(res, { package: pkg });
      } catch (error) {
        handlePublishingError(res, error, 'Failed to submit publishing package for review.');
      }
    },
  );

  router.post(
    '/packages/:packageId/approve',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const pkg = await service.approvePackage(actorFromReq(req), req.params.packageId, {
          comment: typeof req.body?.comment === 'string' ? req.body.comment : undefined,
          expectedVersion:
            typeof req.body?.expectedVersion === 'number' ? req.body.expectedVersion : undefined,
        });
        sendOk(res, { package: pkg });
      } catch (error) {
        handlePublishingError(res, error, 'Failed to approve publishing package.');
      }
    },
  );

  router.post(
    '/packages/:packageId/request-changes',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const comment = typeof req.body?.comment === 'string' ? req.body.comment : '';
        const pkg = await service.requestChanges(actorFromReq(req), req.params.packageId, comment);
        sendOk(res, { package: pkg });
      } catch (error) {
        handlePublishingError(res, error, 'Failed to request changes on publishing package.');
      }
    },
  );

  router.post(
    '/packages/:packageId/withdraw-review',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const comment = typeof req.body?.comment === 'string' ? req.body.comment : undefined;
        const pkg = await service.withdrawReview(actorFromReq(req), req.params.packageId, comment);
        sendOk(res, { package: pkg });
      } catch (error) {
        handlePublishingError(res, error, 'Failed to withdraw review.');
      }
    },
  );

  router.post(
    '/packages/:packageId/cancel-approval',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const comment = typeof req.body?.comment === 'string' ? req.body.comment : undefined;
        const pkg = await service.cancelApproval(actorFromReq(req), req.params.packageId, comment);
        sendOk(res, { package: pkg });
      } catch (error) {
        handlePublishingError(res, error, 'Failed to cancel approval.');
      }
    },
  );

  router.get(
    '/packages/:packageId/approvals',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const approvals = await service.getPackageApprovals(actorFromReq(req), req.params.packageId);
        sendOk(res, { approvals });
      } catch (error) {
        handlePublishingError(res, error, 'Failed to load package approvals.');
      }
    },
  );

  router.get('/approvals/pending', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const items = await service.listPendingApprovals(actorFromReq(req));
      sendOk(res, { items });
    } catch (error) {
      handlePublishingError(res, error, 'Failed to load pending approvals.');
    }
  });

  router.get('/approvals/history', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const history = await service.listApprovalHistory(actorFromReq(req));
      sendOk(res, { history });
    } catch (error) {
      handlePublishingError(res, error, 'Failed to load approval history.');
    }
  });

  // --------------------------------------------------------------------------
  // Internal Scheduling & Calendar
  // --------------------------------------------------------------------------
  router.post(
    '/packages/:packageId/schedule',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = req.body ?? {};
        const result = await service.createSchedule(actorFromReq(req), req.params.packageId, {
          scheduledAt: typeof body.scheduledAt === 'string' ? body.scheduledAt : '',
          timezone: typeof body.timezone === 'string' ? body.timezone : undefined,
          durationMinutes: typeof body.durationMinutes === 'number' ? body.durationMinutes : undefined,
          notes: typeof body.notes === 'string' ? body.notes : null,
          allowConflict: body.allowConflict === true,
        });
        sendOk(res, result, 201);
      } catch (error) {
        handlePublishingError(res, error, 'Failed to create internal schedule.');
      }
    },
  );

  router.get('/schedules', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const statusRaw = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : undefined;
      const status =
        statusRaw && VALID_SCHEDULE_STATUSES.has(statusRaw as PublishingScheduleStatusDto)
          ? (statusRaw as PublishingScheduleStatusDto)
          : undefined;
      const schedules = await service.listSchedules(actorFromReq(req), {
        status,
        targetChannelId:
          typeof req.query.targetChannelId === 'string' && req.query.targetChannelId.trim()
            ? req.query.targetChannelId.trim()
            : undefined,
        from: typeof req.query.from === 'string' ? req.query.from : undefined,
        to: typeof req.query.to === 'string' ? req.query.to : undefined,
      });
      sendOk(res, { schedules });
    } catch (error) {
      handlePublishingError(res, error, 'Failed to list internal schedules.');
    }
  });

  router.get(
    '/schedules/:scheduleId',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const result = await service.getSchedule(actorFromReq(req), req.params.scheduleId);
        sendOk(res, result);
      } catch (error) {
        handlePublishingError(res, error, 'Failed to load internal schedule.');
      }
    },
  );

  router.put(
    '/schedules/:scheduleId',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const schedule = await service.updateSchedule(
          actorFromReq(req),
          req.params.scheduleId,
          req.body ?? {},
        );
        sendOk(res, { schedule });
      } catch (error) {
        handlePublishingError(res, error, 'Failed to update internal schedule.');
      }
    },
  );

  router.post(
    '/schedules/:scheduleId/cancel',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
        const schedule = await service.cancelSchedule(actorFromReq(req), req.params.scheduleId, reason);
        sendOk(res, { schedule });
      } catch (error) {
        handlePublishingError(res, error, 'Failed to cancel internal schedule.');
      }
    },
  );

  router.post(
    '/schedules/:scheduleId/reschedule',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = req.body ?? {};
        const result = await service.reschedule(actorFromReq(req), req.params.scheduleId, {
          scheduledAt: typeof body.scheduledAt === 'string' ? body.scheduledAt : '',
          timezone: typeof body.timezone === 'string' ? body.timezone : undefined,
          durationMinutes: typeof body.durationMinutes === 'number' ? body.durationMinutes : undefined,
          reason: typeof body.reason === 'string' ? body.reason : undefined,
          allowConflict: body.allowConflict === true,
        });
        sendOk(res, result);
      } catch (error) {
        handlePublishingError(res, error, 'Failed to reschedule item.');
      }
    },
  );

  router.get('/calendar', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const calendar = await service.getCalendar(actorFromReq(req), {
        view: typeof req.query.view === 'string' ? req.query.view : undefined,
        from: typeof req.query.from === 'string' ? req.query.from : undefined,
        to: typeof req.query.to === 'string' ? req.query.to : undefined,
        timezone: typeof req.query.timezone === 'string' ? req.query.timezone : undefined,
        targetChannelId:
          typeof req.query.targetChannelId === 'string' && req.query.targetChannelId.trim()
            ? req.query.targetChannelId.trim()
            : undefined,
      });
      sendOk(res, calendar);
    } catch (error) {
      handlePublishingError(res, error, 'Failed to load internal publishing calendar.');
    }
  });

  // --------------------------------------------------------------------------
  // Preflight Readiness & Validation
  // --------------------------------------------------------------------------
  router.post(
    '/packages/:packageId/preflight',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const result = await service.runPreflight(actorFromReq(req), req.params.packageId);
        sendOk(res, result);
      } catch (error) {
        handlePublishingError(res, error, 'Failed to run preflight readiness check.');
      }
    },
  );

  router.get(
    '/packages/:packageId/preflight',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const run = await service.getLatestPreflight(actorFromReq(req), req.params.packageId);
        sendOk(res, { run });
      } catch (error) {
        handlePublishingError(res, error, 'Failed to load latest preflight run.');
      }
    },
  );

  router.get(
    '/packages/:packageId/preflight/history',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const runs = await service.getPreflightHistory(actorFromReq(req), req.params.packageId);
        sendOk(res, { runs });
      } catch (error) {
        handlePublishingError(res, error, 'Failed to load preflight history.');
      }
    },
  );

  // --------------------------------------------------------------------------
  // Hard External Publishing Guard (ALWAYS returns 403 EXTERNAL_PUBLISHING_DISABLED)
  // --------------------------------------------------------------------------
  router.post(
    '/packages/:packageId/publish',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        await service.attemptExternalPublish(actorFromReq(req), req.params.packageId);
      } catch (error) {
        handlePublishingError(res, error, 'External publishing is disabled.');
      }
    },
  );

  return router;
}
