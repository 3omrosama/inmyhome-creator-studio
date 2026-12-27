import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import {
  hashPassword,
  issueSessionToken,
  revokeSessionToken,
  timingSafeCompareSecret,
  verifyPassword,
  verifySessionToken,
  type SessionClaims,
} from './crypto.ts';
import { appendAuditLog, getStore, mutateStore } from './store.ts';

export interface AuthenticatedRequest extends Request {
  session?: SessionClaims;
}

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

export function getAuthStatus(): {
  bootstrapRequired: boolean;
  authMode: 'env_passcode' | 'local_admin_password';
  adminEmailHint: string | null;
} {
  if (isEnvPasscodeConfigured()) {
    return {
      bootstrapRequired: false,
      authMode: 'env_passcode',
      adminEmailHint: getStore().admin?.email ?? 'admin@nds-studio.local',
    };
  }
  const admin = getStore().admin;
  return {
    bootstrapRequired: admin === null,
    authMode: 'local_admin_password',
    adminEmailHint: admin ? admin.email : null,
  };
}

export function bootstrapAdminAccount(
  email: string,
  displayName: string,
  password: string,
  ipAddress: string,
): { ok: true; token: string; expiresAt: string; user: SessionClaims } | { ok: false; status: number; error: string } {
  if (isEnvPasscodeConfigured()) {
    return { ok: false, status: 409, error: 'Admin access is already governed by ADMIN_PASSCODE environment configuration.' };
  }
  const store = getStore();
  if (store.admin !== null) {
    return { ok: false, status: 409, error: 'Administrator account has already been initialized.' };
  }
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = displayName.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, status: 400, error: 'Enter a valid administrator email address.' };
  }
  if (cleanName.length < 2 || cleanName.length > 80) {
    return { ok: false, status: 400, error: 'Display name must be between 2 and 80 characters.' };
  }
  if (password.length < 8 || password.length > 128) {
    return { ok: false, status: 400, error: 'Password must be at least 8 characters long.' };
  }

  const now = new Date().toISOString();
  const adminId = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const passwordHash = hashPassword(password);

  mutateStore((s) => {
    s.admin = {
      id: adminId,
      email: cleanEmail,
      displayName: cleanName,
      role: 'OWNER',
      passwordHash,
      createdAt: now,
      lastLoginAt: now,
    };
  });

  const claimsBase = {
    sub: adminId,
    email: cleanEmail,
    displayName: cleanName,
    role: 'OWNER',
    workspaceId: store.settings.workspaceId,
  };
  const { token, expiresAt } = issueSessionToken(claimsBase);
  const verified = verifySessionToken(token)!;

  appendAuditLog({
    actorId: adminId,
    actorEmail: cleanEmail,
    action: 'auth.admin_bootstrapped',
    resourceType: 'user',
    resourceId: adminId,
    ipAddress,
    outcome: 'success',
    details: { role: 'OWNER', authMode: 'local_admin_password' },
  });

  return { ok: true, token, expiresAt, user: verified };
}

export function loginAdminAccount(
  email: string,
  password: string,
  ipAddress: string,
): { ok: true; token: string; expiresAt: string; user: SessionClaims } | { ok: false; status: number; error: string } {
  const store = getStore();
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();

  if (envPasscode) {
    if (!timingSafeCompareSecret(password, envPasscode)) {
      appendAuditLog({
        actorId: 'anonymous',
        actorEmail: email.trim().toLowerCase() || 'unknown',
        action: 'auth.login',
        resourceType: 'session',
        resourceId: 'env_passcode',
        ipAddress,
        outcome: 'denied',
        details: { reason: 'invalid_passcode' },
      });
      return { ok: false, status: 401, error: 'Invalid credentials.' };
    }

    const adminEmail = store.admin?.email ?? (email.trim().toLowerCase() || 'admin@nds-studio.local');
    const adminId = store.admin?.id ?? 'usr_env_admin';
    const displayName = store.admin?.displayName ?? 'Studio Administrator';
    const { token, expiresAt } = issueSessionToken({
      sub: adminId,
      email: adminEmail,
      displayName,
      role: 'OWNER',
      workspaceId: store.settings.workspaceId,
    });
    const verified = verifySessionToken(token)!;
    appendAuditLog({
      actorId: adminId,
      actorEmail: adminEmail,
      action: 'auth.login',
      resourceType: 'session',
      resourceId: verified.jti,
      ipAddress,
      outcome: 'success',
      details: { authMode: 'env_passcode' },
    });
    return { ok: true, token, expiresAt, user: verified };
  }

  const admin = store.admin;
  if (!admin) {
    return { ok: false, status: 400, error: 'Administrator account is not initialized yet.' };
  }

  const cleanEmail = email.trim().toLowerCase();
  const emailMatches = cleanEmail === admin.email;
  const passwordMatches = verifyPassword(password, admin.passwordHash);

  if (!emailMatches || !passwordMatches) {
    appendAuditLog({
      actorId: admin.id,
      actorEmail: cleanEmail || 'unknown',
      action: 'auth.login',
      resourceType: 'session',
      resourceId: admin.id,
      ipAddress,
      outcome: 'denied',
      details: { reason: 'invalid_credentials' },
    });
    return { ok: false, status: 401, error: 'Invalid email or password.' };
  }

  mutateStore((s) => {
    if (s.admin) {
      s.admin.lastLoginAt = new Date().toISOString();
    }
  });

  const { token, expiresAt } = issueSessionToken({
    sub: admin.id,
    email: admin.email,
    displayName: admin.displayName,
    role: admin.role,
    workspaceId: store.settings.workspaceId,
  });
  const verified = verifySessionToken(token)!;

  appendAuditLog({
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'auth.login',
    resourceType: 'session',
    resourceId: verified.jti,
    ipAddress,
    outcome: 'success',
    details: { authMode: 'local_admin_password' },
  });

  return { ok: true, token, expiresAt, user: verified };
}

export function logoutSession(session: SessionClaims, ipAddress: string): void {
  revokeSessionToken(session.jti);
  appendAuditLog({
    actorId: session.sub,
    actorEmail: session.email,
    action: 'auth.logout',
    resourceType: 'session',
    resourceId: session.jti,
    ipAddress,
    outcome: 'success',
    details: {},
  });
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
    });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const claims = verifySessionToken(token);
  if (!claims) {
    res.status(401).json({
      error: { code: 'SESSION_INVALID', message: 'Session is invalid or expired.' },
    });
    return;
  }
  req.session = claims;
  next();
}
