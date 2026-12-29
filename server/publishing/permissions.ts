import type { UserRole } from '../types.ts';

export type PublishingPermission =
  | 'package:read'
  | 'package:create'
  | 'package:edit'
  | 'package:delete'
  | 'package:submit_review'
  | 'package:withdraw_review'
  | 'approval:approve'
  | 'approval:request_changes'
  | 'approval:cancel'
  | 'schedule:manage'
  | 'calendar:read'
  | 'preflight:run'
  | 'package:export';

/**
 * Explicit, fail-closed role-based permission matrix for Phase 6.
 * Zero fallbacks: missing or unknown roles always deny with 403 INSUFFICIENT_PERMISSION.
 * Single-admin workspaces (OWNER / ADMIN) can execute the entire internal workflow.
 */
export const PUBLISHING_ROLE_PERMISSIONS: Readonly<Record<UserRole, ReadonlySet<PublishingPermission>>> = {
  OWNER: new Set<PublishingPermission>([
    'package:read',
    'package:create',
    'package:edit',
    'package:delete',
    'package:submit_review',
    'package:withdraw_review',
    'approval:approve',
    'approval:request_changes',
    'approval:cancel',
    'schedule:manage',
    'calendar:read',
    'preflight:run',
    'package:export',
  ]),
  ADMIN: new Set<PublishingPermission>([
    'package:read',
    'package:create',
    'package:edit',
    'package:delete',
    'package:submit_review',
    'package:withdraw_review',
    'approval:approve',
    'approval:request_changes',
    'approval:cancel',
    'schedule:manage',
    'calendar:read',
    'preflight:run',
    'package:export',
  ]),
  EDITOR: new Set<PublishingPermission>([
    'package:read',
    'package:create',
    'package:edit',
    'package:submit_review',
    'package:withdraw_review',
    'schedule:manage',
    'calendar:read',
    'preflight:run',
    'package:export',
  ]),
  APPROVER: new Set<PublishingPermission>([
    'package:read',
    'approval:approve',
    'approval:request_changes',
    'approval:cancel',
    'calendar:read',
    'preflight:run',
    'package:export',
  ]),
  VIEWER: new Set<PublishingPermission>(['package:read', 'calendar:read']),
};

export class PublishingPermissionError extends Error {
  readonly code = 'INSUFFICIENT_PERMISSION';
  readonly httpStatus = 403;
  readonly permission: PublishingPermission;
  readonly role: string | null;

  constructor(permission: PublishingPermission, role: string | null) {
    super(`Role "${role ?? 'UNKNOWN'}" is not permitted to perform "${permission}".`);
    this.permission = permission;
    this.role = role;
  }
}

export function hasPublishingPermission(
  role: string | null | undefined,
  permission: PublishingPermission,
): boolean {
  if (!role || !Object.prototype.hasOwnProperty.call(PUBLISHING_ROLE_PERMISSIONS, role)) {
    return false;
  }
  return PUBLISHING_ROLE_PERMISSIONS[role as UserRole].has(permission);
}

export function assertPublishingPermission(
  role: string | null | undefined,
  permission: PublishingPermission,
): asserts role is UserRole {
  if (!hasPublishingPermission(role, permission)) {
    throw new PublishingPermissionError(permission, role ?? null);
  }
}
