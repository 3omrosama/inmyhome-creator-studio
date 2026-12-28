import type { CookieOptions, NextFunction, Request, Response } from 'express';
import { getRuntimeConfig } from './config/env.ts';
import {
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
  timingSafeCompareSecret,
  verifyPassword,
} from './crypto.ts';
import {
  consumeRateLimit,
  RateLimitBackendUnavailableError,
  type RateLimitResult,
} from './redis/client.ts';
import { auditRepository, type AuditRepository } from './repositories/audit.repository.ts';
import { authRepository, type AuthRepository } from './repositories/auth.repository.ts';
import {
  workspaceRepository,
  type WorkspaceRepository,
} from './repositories/workspace.repository.ts';

export const SESSION_COOKIE_NAME = 'nds_session';
export const CSRF_COOKIE_NAME = 'nds_csrf';

export interface ActiveSessionUser {
  sessionId: string;
  sub: string;
  email: string;
  displayName: string;
  role: string;
  workspaceId: string;
  authTransport: 'cookie' | 'bearer';
  csrfTokenHash: string;
}

export interface AuthenticatedRequest extends Request {
  session?: ActiveSessionUser;
}

export interface AuthDependencies {
  authRepo: AuthRepository;
  workspaceRepo: WorkspaceRepository;
  auditRepo: AuditRepository;
  rateLimiter?: (
    bucketKey: string,
    maxAttempts: number,
    windowSeconds: number,
  ) => Promise<RateLimitResult>;
}

const defaultDeps: AuthDependencies = {
  authRepo: authRepository,
  workspaceRepo: workspaceRepository,
  auditRepo: auditRepository,
  rateLimiter: consumeRateLimit,
};

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

export function isEnvPasscodeConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
}

function buildCookieOptions(httpOnly: boolean, maxAgeMs: number): CookieOptions {
  const cfg = getRuntimeConfig();
  return {
    httpOnly,
    secure: cfg.cookieSecure,
    sameSite: cfg.cookieSameSite,
    path: '/',
    maxAge: maxAgeMs,
  };
}

export function setAuthCookies(res: Response, rawToken: string, csrfToken: string): void {
  const cfg = getRuntimeConfig();
  const maxAgeMs = cfg.sessionTtlHours * 60 * 60 * 1000;
  res.cookie(SESSION_COOKIE_NAME, rawToken, buildCookieOptions(true, maxAgeMs));
  res.cookie(CSRF_COOKIE_NAME, csrfToken, buildCookieOptions(false, maxAgeMs));
}

export function clearAuthCookies(res: Response): void {
  const cfg = getRuntimeConfig();
  const base: CookieOptions = {
    path: '/',
    secure: cfg.cookieSecure,
    sameSite: cfg.cookieSameSite,
  };
  res.clearCookie(SESSION_COOKIE_NAME, { ...base, httpOnly: true });
  res.clearCookie(CSRF_COOKIE_NAME, { ...base, httpOnly: false });
}

export async function getAuthStatus(deps: AuthDependencies = defaultDeps): Promise<{
  bootstrapRequired: boolean;
  authMode: 'env_passcode' | 'local_admin_password';
  adminEmailHint: string | null;
}> {
  const workspace = await deps.workspaceRepo.ensurePrimaryWorkspace();
  const admin = await deps.authRepo.findPrimaryAdmin(workspace.workspaceId);

  if (isEnvPasscodeConfigured()) {
    return {
      bootstrapRequired: false,
      authMode: 'env_passcode',
      adminEmailHint: admin?.email ?? 'admin@nds-studio.local',
    };
  }

  return {
    bootstrapRequired: admin === null,
    authMode: 'local_admin_password',
    adminEmailHint: admin ? admin.email : null,
  };
}

export interface AuthActionResult {
  ok: true;
  token: string;
  csrfToken: string;
  expiresAt: string;
  user: {
    sub: string;
    email: string;
    displayName: string;
    role: string;
    workspaceId: string;
  };
}

export interface AuthActionError {
  ok: false;
  status: number;
  code: string;
  error: string;
  retryAfterSeconds?: number;
}

export async function bootstrapAdminAccount(
  params: {
    email: string;
    displayName: string;
    password: string;
    ipAddress: string;
    userAgent: string;
  },
  deps: AuthDependencies = defaultDeps,
): Promise<AuthActionResult | AuthActionError> {
  const checkRate = deps.rateLimiter ?? consumeRateLimit;
  let rate: RateLimitResult;
  try {
    rate = await checkRate(`auth:bootstrap:${params.ipAddress}`, 5, 900);
  } catch (err) {
    if (err instanceof RateLimitBackendUnavailableError) {
      return {
        ok: false,
        status: 503,
        code: 'RATE_LIMIT_UNAVAILABLE',
        error: 'Authentication service is temporarily unavailable. Please try again shortly.',
      };
    }
    throw err;
  }
  if (!rate.allowed) {
    return {
      ok: false,
      status: 429,
      code: 'RATE_LIMITED',
      error: 'Too many administrator setup attempts. Please retry later.',
      retryAfterSeconds: rate.retryAfterSeconds,
    };
  }

  if (isEnvPasscodeConfigured()) {
    return {
      ok: false,
      status: 409,
      code: 'BOOTSTRAP_DISABLED',
      error: 'Admin access is governed by ADMIN_PASSCODE environment configuration.',
    };
  }

  const cleanEmail = params.email.trim().toLowerCase();
  const cleanName = params.displayName.trim();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 160) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_EMAIL',
      error: 'Enter a valid administrator email address.',
    };
  }
  if (cleanName.length < 2 || cleanName.length > 80) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_DISPLAY_NAME',
      error: 'Display name must be between 2 and 80 characters.',
    };
  }
  if (params.password.length < 8 || params.password.length > 128) {
    return {
      ok: false,
      status: 400,
      code: 'WEAK_PASSWORD',
      error: 'Password must be between 8 and 128 characters.',
    };
  }

  const workspace = await deps.workspaceRepo.ensurePrimaryWorkspace();
  const passwordHash = hashPassword(params.password);

  let admin;
  try {
    admin = await deps.authRepo.createOwnerAdmin({
      workspaceId: workspace.workspaceId,
      email: cleanEmail,
      displayName: cleanName,
      passwordHash,
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'ADMIN_ALREADY_EXISTS') {
      return {
        ok: false,
        status: 409,
        code: 'ALREADY_INITIALIZED',
        error: 'Administrator account has already been initialized.',
      };
    }
    throw err;
  }

  const cfg = getRuntimeConfig();
  const rawToken = generateOpaqueToken(32);
  const csrfToken = generateOpaqueToken(24);
  const expiresAt = new Date(Date.now() + cfg.sessionTtlHours * 60 * 60 * 1000);

  const session = await deps.authRepo.createSession({
    userId: admin.id,
    workspaceId: workspace.workspaceId,
    tokenHash: sha256Hex(rawToken),
    csrfTokenHash: sha256Hex(csrfToken),
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    expiresAt,
  });

  await deps.auditRepo.append({
    workspaceId: workspace.workspaceId,
    actorUserId: admin.id,
    actorEmail: admin.email,
    action: 'auth.admin_bootstrapped',
    resourceType: 'user',
    resourceId: admin.id,
    ipAddress: params.ipAddress,
    outcome: 'success',
    details: { role: admin.role, sessionId: session.id, authMode: 'local_admin_password' },
  });

  return {
    ok: true,
    token: rawToken,
    csrfToken,
    expiresAt: session.expiresAt.toISOString(),
    user: {
      sub: admin.id,
      email: admin.email,
      displayName: admin.displayName,
      role: admin.role,
      workspaceId: workspace.workspaceId,
    },
  };
}

export async function loginAdminAccount(
  params: {
    email: string;
    password: string;
    ipAddress: string;
    userAgent: string;
  },
  deps: AuthDependencies = defaultDeps,
): Promise<AuthActionResult | AuthActionError> {
  const cleanEmail = params.email.trim().toLowerCase();
  const rateKey = `auth:login:${params.ipAddress}:${cleanEmail || 'env'}`;
  const checkRate = deps.rateLimiter ?? consumeRateLimit;
  let rate: RateLimitResult;
  try {
    rate = await checkRate(rateKey, 10, 900);
  } catch (err) {
    if (err instanceof RateLimitBackendUnavailableError) {
      return {
        ok: false,
        status: 503,
        code: 'RATE_LIMIT_UNAVAILABLE',
        error: 'Authentication service is temporarily unavailable. Please try again shortly.',
      };
    }
    throw err;
  }

  const workspace = await deps.workspaceRepo.ensurePrimaryWorkspace();

  if (!rate.allowed) {
    await deps.auditRepo.append({
      workspaceId: workspace.workspaceId,
      actorUserId: null,
      actorEmail: cleanEmail || 'unknown',
      action: 'auth.login_rate_limited',
      resourceType: 'session',
      resourceId: params.ipAddress,
      ipAddress: params.ipAddress,
      outcome: 'denied',
      details: { retryAfterSeconds: rate.retryAfterSeconds },
    });
    return {
      ok: false,
      status: 429,
      code: 'RATE_LIMITED',
      error: 'Too many login attempts. Please wait before trying again.',
      retryAfterSeconds: rate.retryAfterSeconds,
    };
  }

  if (params.password.length === 0 || params.password.length > 128) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_INPUT',
      error: 'Password is required.',
    };
  }

  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  const cfg = getRuntimeConfig();

  if (envPasscode) {
    if (!timingSafeCompareSecret(params.password, envPasscode)) {
      await deps.auditRepo.append({
        workspaceId: workspace.workspaceId,
        actorUserId: null,
        actorEmail: cleanEmail || 'env-admin',
        action: 'auth.login',
        resourceType: 'session',
        resourceId: 'env_passcode',
        ipAddress: params.ipAddress,
        outcome: 'denied',
        details: { reason: 'invalid_passcode' },
      });
      return {
        ok: false,
        status: 401,
        code: 'INVALID_CREDENTIALS',
        error: 'Invalid credentials.',
      };
    }

    const admin = await deps.authRepo.ensureEnvPasscodeAdmin({
      workspaceId: workspace.workspaceId,
      email: cleanEmail || 'admin@nds-studio.local',
      placeholderPasswordHash: hashPassword(generateOpaqueToken(24)),
    });

    const rawToken = generateOpaqueToken(32);
    const csrfToken = generateOpaqueToken(24);
    const expiresAt = new Date(Date.now() + cfg.sessionTtlHours * 60 * 60 * 1000);

    const session = await deps.authRepo.createSession({
      userId: admin.id,
      workspaceId: workspace.workspaceId,
      tokenHash: sha256Hex(rawToken),
      csrfTokenHash: sha256Hex(csrfToken),
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      expiresAt,
    });

    await deps.auditRepo.append({
      workspaceId: workspace.workspaceId,
      actorUserId: admin.id,
      actorEmail: admin.email,
      action: 'auth.login',
      resourceType: 'session',
      resourceId: session.id,
      ipAddress: params.ipAddress,
      outcome: 'success',
      details: { authMode: 'env_passcode' },
    });

    return {
      ok: true,
      token: rawToken,
      csrfToken,
      expiresAt: session.expiresAt.toISOString(),
      user: {
        sub: admin.id,
        email: admin.email,
        displayName: admin.displayName,
        role: admin.role,
        workspaceId: workspace.workspaceId,
      },
    };
  }

  const admin = await deps.authRepo.findPrimaryAdmin(workspace.workspaceId);
  if (!admin) {
    return {
      ok: false,
      status: 400,
      code: 'NOT_INITIALIZED',
      error: 'Administrator account is not initialized yet.',
    };
  }

  const emailMatches = cleanEmail === admin.email;
  const passwordMatches = verifyPassword(params.password, admin.passwordHash);

  if (!emailMatches || !passwordMatches) {
    await deps.auditRepo.append({
      workspaceId: workspace.workspaceId,
      actorUserId: admin.id,
      actorEmail: cleanEmail || 'unknown',
      action: 'auth.login',
      resourceType: 'session',
      resourceId: admin.id,
      ipAddress: params.ipAddress,
      outcome: 'denied',
      details: { reason: 'invalid_credentials' },
    });
    return {
      ok: false,
      status: 401,
      code: 'INVALID_CREDENTIALS',
      error: 'Invalid email or password.',
    };
  }

  await deps.authRepo.touchUserLastLogin(admin.id);

  const rawToken = generateOpaqueToken(32);
  const csrfToken = generateOpaqueToken(24);
  const expiresAt = new Date(Date.now() + cfg.sessionTtlHours * 60 * 60 * 1000);

  const session = await deps.authRepo.createSession({
    userId: admin.id,
    workspaceId: workspace.workspaceId,
    tokenHash: sha256Hex(rawToken),
    csrfTokenHash: sha256Hex(csrfToken),
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    expiresAt,
  });

  await deps.auditRepo.append({
    workspaceId: workspace.workspaceId,
    actorUserId: admin.id,
    actorEmail: admin.email,
    action: 'auth.login',
    resourceType: 'session',
    resourceId: session.id,
    ipAddress: params.ipAddress,
    outcome: 'success',
    details: { authMode: 'local_admin_password' },
  });

  return {
    ok: true,
    token: rawToken,
    csrfToken,
    expiresAt: session.expiresAt.toISOString(),
    user: {
      sub: admin.id,
      email: admin.email,
      displayName: admin.displayName,
      role: admin.role,
      workspaceId: workspace.workspaceId,
    },
  };
}

export async function logoutSession(
  session: ActiveSessionUser,
  ipAddress: string,
  deps: AuthDependencies = defaultDeps,
): Promise<void> {
  await deps.authRepo.revokeSessionById(session.sessionId, 'user_logout');
  await deps.auditRepo.append({
    workspaceId: session.workspaceId,
    actorUserId: session.sub,
    actorEmail: session.email,
    action: 'auth.logout',
    resourceType: 'session',
    resourceId: session.sessionId,
    ipAddress,
    outcome: 'success',
    details: {},
  });
}

export async function logoutAllUserSessions(
  session: ActiveSessionUser,
  ipAddress: string,
  deps: AuthDependencies = defaultDeps,
): Promise<number> {
  const revokedCount = await deps.authRepo.revokeAllUserSessions(session.sub, 'user_revoke_all');
  await deps.auditRepo.append({
    workspaceId: session.workspaceId,
    actorUserId: session.sub,
    actorEmail: session.email,
    action: 'auth.logout_all_sessions',
    resourceType: 'user',
    resourceId: session.sub,
    ipAddress,
    outcome: 'success',
    details: { revokedCount },
  });
  return revokedCount;
}

function isMutatingMethod(method: string): boolean {
  const upper = method.toUpperCase();
  return upper === 'POST' || upper === 'PUT' || upper === 'PATCH' || upper === 'DELETE';
}

function isOriginAllowed(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const parsedOrigin = new URL(origin);
    const forwardedHost = req.headers['x-forwarded-host'];
    const expectedHost =
      (typeof forwardedHost === 'string' && forwardedHost.split(',')[0].trim()) ||
      req.headers.host ||
      '';
    return parsedOrigin.host === expectedHost;
  } catch {
    return false;
  }
}

export function createRequireAuthMiddleware(deps: AuthDependencies = defaultDeps) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    const cookieToken =
      typeof req.cookies?.[SESSION_COOKIE_NAME] === 'string'
        ? req.cookies[SESSION_COOKIE_NAME].trim()
        : '';
    const authHeader = req.headers.authorization;
    const bearerToken =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice('Bearer '.length).trim()
        : '';

    const rawToken = cookieToken || bearerToken;
    const authTransport: 'cookie' | 'bearer' = cookieToken ? 'cookie' : 'bearer';

    if (!rawToken) {
      res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
      });
      return;
    }

    try {
      const persisted = await deps.authRepo.findActiveSessionByTokenHash(sha256Hex(rawToken));
      if (!persisted) {
        res.status(401).json({
          error: { code: 'SESSION_INVALID', message: 'Session is invalid, expired, or revoked.' },
        });
        return;
      }

      // Enforce CSRF verification on mutating cookie-authenticated requests
      if (authTransport === 'cookie' && isMutatingMethod(req.method)) {
        if (!isOriginAllowed(req)) {
          res.status(403).json({
            error: { code: 'CSRF_ORIGIN_MISMATCH', message: 'Request origin validation failed.' },
          });
          return;
        }
        const csrfHeader =
          typeof req.headers['x-csrf-token'] === 'string'
            ? req.headers['x-csrf-token'].trim()
            : '';
        if (!csrfHeader || !timingSafeCompareSecret(sha256Hex(csrfHeader), persisted.csrfTokenHash)) {
          res.status(403).json({
            error: { code: 'CSRF_TOKEN_INVALID', message: 'Missing or invalid CSRF token.' },
          });
          return;
        }
      }

      req.session = {
        sessionId: persisted.id,
        sub: persisted.userId,
        email: persisted.email,
        displayName: persisted.displayName,
        role: persisted.role,
        workspaceId: persisted.workspaceId,
        authTransport,
        csrfTokenHash: persisted.csrfTokenHash,
      };

      void deps.authRepo.touchSession(persisted.id);
      next();
    } catch (error) {
      console.error('[Auth] session verification failed:', error);
      res.status(503).json({
        error: {
          code: 'AUTH_BACKEND_UNAVAILABLE',
          message: 'Authentication service is temporarily unavailable.',
        },
      });
    }
  };
}

export const requireAuth = createRequireAuthMiddleware();
