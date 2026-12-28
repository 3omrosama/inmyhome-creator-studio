import crypto from 'node:crypto';
import { Router, type RequestHandler, type Response } from 'express';
import { VALID_DRAFT_STATUSES, VALID_DRAFT_TYPES } from '../ai/validation.ts';
import { getClientIp, type AuthenticatedRequest } from '../auth.ts';
import { auditRepository, type AuditRepository } from '../repositories/audit.repository.ts';
import {
  contentDraftRepository,
  type ContentDraftRepository,
} from '../repositories/content-draft.repository.ts';
import type { ContentDraftStatusDto, ContentDraftTypeDto, Locale } from '../types.ts';

export interface ContentDraftsRouterDeps {
  requireAuth: RequestHandler;
  draftRepo?: ContentDraftRepository;
  auditRepo?: AuditRepository;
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

export function createContentDraftsRouter(deps: ContentDraftsRouterDeps): Router {
  const router = Router();
  const draftRepo = deps.draftRepo ?? contentDraftRepository;
  const auditRepo = deps.auditRepo ?? auditRepository;

  // ----------------------------------------------------------------------------
  // GET /api/v1/content/drafts — List & filter workspace drafts
  // ----------------------------------------------------------------------------
  router.get('/', deps.requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const type =
        typeof req.query.type === 'string' &&
        VALID_DRAFT_TYPES.includes(req.query.type as ContentDraftTypeDto)
          ? (req.query.type as ContentDraftTypeDto)
          : undefined;
      const status =
        typeof req.query.status === 'string' &&
        VALID_DRAFT_STATUSES.includes(req.query.status as ContentDraftStatusDto)
          ? (req.query.status as ContentDraftStatusDto)
          : undefined;
      const language =
        req.query.language === 'ar' || req.query.language === 'en'
          ? (req.query.language as Locale)
          : undefined;
      const search = typeof req.query.q === 'string' ? req.query.q : undefined;
      const includeArchived = req.query.includeArchived === 'true';
      const limit = Number(req.query.limit) || 30;
      const offset = Number(req.query.offset) || 0;

      const result = await draftRepo.listDrafts({
        workspaceId: req.session!.workspaceId,
        type,
        status,
        language,
        search,
        includeArchived,
        limit,
        offset,
      });

      sendOk(res, result);
    } catch (error) {
      console.error('[Drafts List Error]', error);
      sendError(res, 503, 'DRAFTS_QUERY_FAILED', 'Failed to list content drafts.');
    }
  });

  // ----------------------------------------------------------------------------
  // POST /api/v1/content/drafts — Create draft (or duplicate existing draft)
  // ----------------------------------------------------------------------------
  router.post('/', deps.requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;

    try {
      const workspaceId = req.session!.workspaceId;
      const userId = req.session!.sub;

      // Support clean server-side duplication within workspace boundaries
      if (typeof body.duplicateFromId === 'string' && body.duplicateFromId.trim()) {
        const source = await draftRepo.getDraftById(workspaceId, body.duplicateFromId.trim());
        if (!source) {
          sendError(res, 404, 'DRAFT_NOT_FOUND', 'Source draft to duplicate was not found.');
          return;
        }
        const copyTitle =
          typeof body.title === 'string' && body.title.trim().length >= 2
            ? body.title.trim()
            : `${source.title} (Copy)`;
        const created = await draftRepo.createDraft({
          workspaceId,
          createdByUserId: userId,
          type: source.type,
          title: copyTitle,
          language: source.language,
          status: 'DRAFT',
          content: source.content,
          channelId: source.channelId,
          videoId: source.videoId,
          changeSummary: `Duplicated from draft ${source.id}`,
        });

        await auditRepo.append({
          workspaceId,
          actorUserId: userId,
          actorEmail: req.session!.email,
          action: 'content_draft.duplicated',
          resourceType: 'content_draft',
          resourceId: created.draft.id,
          ipAddress: getClientIp(req),
          outcome: 'success',
          details: { sourceDraftId: source.id, type: source.type },
        });

        sendOk(res, created, 201);
        return;
      }

      const type = body.type as ContentDraftTypeDto;
      if (!VALID_DRAFT_TYPES.includes(type)) {
        sendError(res, 400, 'INVALID_DRAFT_TYPE', 'Unsupported content draft type.');
        return;
      }

      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (title.length < 2 || title.length > 240) {
        sendError(res, 400, 'INVALID_TITLE', 'Draft title must be between 2 and 240 characters.');
        return;
      }

      const language: Locale = body.language === 'ar' ? 'ar' : 'en';
      const status: ContentDraftStatusDto =
        typeof body.status === 'string' &&
        VALID_DRAFT_STATUSES.includes(body.status as ContentDraftStatusDto)
          ? (body.status as ContentDraftStatusDto)
          : 'DRAFT';

      const content =
        body.content && typeof body.content === 'object' && !Array.isArray(body.content)
          ? (body.content as Record<string, unknown>)
          : null;
      if (!content) {
        sendError(res, 400, 'INVALID_CONTENT', 'Draft content must be a valid JSON object.');
        return;
      }

      const created = await draftRepo.createDraft({
        workspaceId,
        createdByUserId: userId,
        type,
        title,
        language,
        status,
        content,
        channelId: typeof body.channelId === 'string' && body.channelId.trim() ? body.channelId.trim() : null,
        videoId: typeof body.videoId === 'string' && body.videoId.trim() ? body.videoId.trim() : null,
        changeSummary:
          typeof body.changeSummary === 'string' ? body.changeSummary.trim().slice(0, 240) : null,
        generationRunId:
          typeof body.generationRunId === 'string' && body.generationRunId.trim()
            ? body.generationRunId.trim()
            : null,
      });

      await auditRepo.append({
        workspaceId,
        actorUserId: userId,
        actorEmail: req.session!.email,
        action: 'content_draft.created',
        resourceType: 'content_draft',
        resourceId: created.draft.id,
        ipAddress: getClientIp(req),
        outcome: 'success',
        details: { type, language, status },
      });

      sendOk(res, created, 201);
    } catch (error) {
      console.error('[Draft Create Error]', error);
      sendError(res, 503, 'DRAFT_CREATE_FAILED', 'Failed to create content draft.');
    }
  });

  // ----------------------------------------------------------------------------
  // GET /api/v1/content/drafts/:id — Get draft + versions
  // ----------------------------------------------------------------------------
  router.get('/:id', deps.requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const workspaceId = req.session!.workspaceId;
      const draftId = String(req.params.id);
      const draft = await draftRepo.getDraftById(workspaceId, draftId);
      if (!draft) {
        sendError(res, 404, 'DRAFT_NOT_FOUND', 'Content draft was not found in this workspace.');
        return;
      }
      const versions = (await draftRepo.listVersions(workspaceId, draftId)) ?? [];
      sendOk(res, { draft, versions });
    } catch (error) {
      console.error('[Draft Get Error]', error);
      sendError(res, 503, 'DRAFT_FETCH_FAILED', 'Failed to load content draft.');
    }
  });

  // ----------------------------------------------------------------------------
  // PATCH /api/v1/content/drafts/:id — Update draft metadata/content/status
  // ----------------------------------------------------------------------------
  router.patch('/:id', deps.requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;

    const updates: {
      title?: string;
      language?: Locale;
      status?: ContentDraftStatusDto;
      content?: Record<string, unknown>;
      channelId?: string | null;
      videoId?: string | null;
      expectedVersion?: number;
    } = {};

    if (body.title !== undefined) {
      if (typeof body.title !== 'string' || body.title.trim().length < 2 || body.title.trim().length > 240) {
        sendError(res, 400, 'INVALID_TITLE', 'Draft title must be between 2 and 240 characters.');
        return;
      }
      updates.title = body.title.trim();
    }

    if (body.language !== undefined) {
      if (body.language !== 'ar' && body.language !== 'en') {
        sendError(res, 400, 'INVALID_LANGUAGE', 'Language must be "en" or "ar".');
        return;
      }
      updates.language = body.language;
    }

    if (body.status !== undefined) {
      if (!VALID_DRAFT_STATUSES.includes(body.status as ContentDraftStatusDto)) {
        sendError(res, 400, 'INVALID_STATUS', 'Unsupported draft status.');
        return;
      }
      updates.status = body.status as ContentDraftStatusDto;
    }

    if (body.content !== undefined) {
      if (!body.content || typeof body.content !== 'object' || Array.isArray(body.content)) {
        sendError(res, 400, 'INVALID_CONTENT', 'Draft content must be a JSON object.');
        return;
      }
      updates.content = body.content as Record<string, unknown>;
    }

    if (body.channelId !== undefined) {
      updates.channelId = typeof body.channelId === 'string' && body.channelId.trim() ? body.channelId.trim() : null;
    }
    if (body.videoId !== undefined) {
      updates.videoId = typeof body.videoId === 'string' && body.videoId.trim() ? body.videoId.trim() : null;
    }
    if (body.expectedVersion !== undefined) {
      if (typeof body.expectedVersion !== 'number' || !Number.isInteger(body.expectedVersion)) {
        sendError(res, 400, 'INVALID_VERSION', 'expectedVersion must be an integer.');
        return;
      }
      updates.expectedVersion = body.expectedVersion;
    }

    try {
      const workspaceId = req.session!.workspaceId;
      const draftId = String(req.params.id);
      const outcome = await draftRepo.updateDraft({
        workspaceId,
        draftId,
        ...updates,
      });

      if (outcome.status === 'not_found') {
        sendError(res, 404, 'DRAFT_NOT_FOUND', 'Content draft was not found in this workspace.');
        return;
      }
      if (outcome.status === 'conflict') {
        sendError(
          res,
          409,
          'VERSION_CONFLICT',
          'Draft has been updated to a newer version. Reload before saving.',
        );
        return;
      }

      await auditRepo.append({
        workspaceId,
        actorUserId: req.session!.sub,
        actorEmail: req.session!.email,
        action: 'content_draft.updated',
        resourceType: 'content_draft',
        resourceId: draftId,
        ipAddress: getClientIp(req),
        outcome: 'success',
        details: {
          status: outcome.draft.status,
          currentVersionNumber: outcome.draft.currentVersionNumber,
        },
      });

      sendOk(res, { draft: outcome.draft });
    } catch (error) {
      console.error('[Draft Update Error]', error);
      sendError(res, 503, 'DRAFT_UPDATE_FAILED', 'Failed to update content draft.');
    }
  });

  // ----------------------------------------------------------------------------
  // DELETE /api/v1/content/drafts/:id — Permanently delete workspace draft (204)
  // ----------------------------------------------------------------------------
  router.delete('/:id', deps.requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const workspaceId = req.session!.workspaceId;
      const draftId = String(req.params.id);
      const deleted = await draftRepo.deleteDraft(workspaceId, draftId);
      if (!deleted) {
        sendError(res, 404, 'DRAFT_NOT_FOUND', 'Content draft was not found in this workspace.');
        return;
      }

      await auditRepo.append({
        workspaceId,
        actorUserId: req.session!.sub,
        actorEmail: req.session!.email,
        action: 'content_draft.deleted',
        resourceType: 'content_draft',
        resourceId: draftId,
        ipAddress: getClientIp(req),
        outcome: 'success',
        details: {},
      });

      res.status(204).end();
    } catch (error) {
      console.error('[Draft Delete Error]', error);
      sendError(res, 503, 'DRAFT_DELETE_FAILED', 'Failed to delete content draft.');
    }
  });

  // ----------------------------------------------------------------------------
  // GET /api/v1/content/drafts/:id/versions — List immutable versions
  // ----------------------------------------------------------------------------
  router.get('/:id/versions', deps.requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const versions = await draftRepo.listVersions(req.session!.workspaceId, String(req.params.id));
      if (!versions) {
        sendError(res, 404, 'DRAFT_NOT_FOUND', 'Content draft was not found in this workspace.');
        return;
      }
      sendOk(res, { versions });
    } catch (error) {
      console.error('[Draft Versions List Error]', error);
      sendError(res, 503, 'DRAFT_VERSIONS_FAILED', 'Failed to list draft versions.');
    }
  });

  // ----------------------------------------------------------------------------
  // POST /api/v1/content/drafts/:id/versions — Create immutable version snapshot
  // ----------------------------------------------------------------------------
  router.post(
    '/:id/versions',
    deps.requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
        string,
        unknown
      >;
      if (!body.content || typeof body.content !== 'object' || Array.isArray(body.content)) {
        sendError(res, 400, 'INVALID_CONTENT', 'Version content must be a JSON object.');
        return;
      }

      const expectedVersion =
        body.expectedVersion !== undefined
          ? typeof body.expectedVersion === 'number' && Number.isInteger(body.expectedVersion)
            ? body.expectedVersion
            : NaN
          : undefined;
      if (expectedVersion !== undefined && Number.isNaN(expectedVersion)) {
        sendError(res, 400, 'INVALID_VERSION', 'expectedVersion must be an integer.');
        return;
      }

      try {
        const workspaceId = req.session!.workspaceId;
        const draftId = String(req.params.id);
        const outcome = await draftRepo.createVersion({
          workspaceId,
          draftId,
          createdByUserId: req.session!.sub,
          title:
            typeof body.title === 'string' && body.title.trim().length >= 2
              ? body.title.trim()
              : undefined,
          content: body.content as Record<string, unknown>,
          changeSummary:
            typeof body.changeSummary === 'string'
              ? body.changeSummary.trim().slice(0, 240)
              : null,
          generationRunId:
            typeof body.generationRunId === 'string' && body.generationRunId.trim()
              ? body.generationRunId.trim()
              : null,
          expectedVersion,
        });

        if (outcome.status === 'not_found') {
          sendError(res, 404, 'DRAFT_NOT_FOUND', 'Content draft was not found in this workspace.');
          return;
        }
        if (outcome.status === 'conflict') {
          sendError(
            res,
            409,
            'VERSION_CONFLICT',
            'Draft has changed since it was opened. Reload before saving a new version.',
          );
          return;
        }

        await auditRepo.append({
          workspaceId,
          actorUserId: req.session!.sub,
          actorEmail: req.session!.email,
          action: 'content_draft.version_created',
          resourceType: 'content_draft',
          resourceId: draftId,
          ipAddress: getClientIp(req),
          outcome: 'success',
          details: { versionNumber: outcome.version.versionNumber },
        });

        sendOk(res, { draft: outcome.draft, version: outcome.version }, 201);
      } catch (error) {
        console.error('[Draft Version Create Error]', error);
        sendError(res, 503, 'DRAFT_VERSION_FAILED', 'Failed to create draft version.');
      }
    },
  );

  return router;
}
