/**
 * Centralized platform permission map.
 *
 * Roles are never trusted from the client — the authenticated user's
 * `platformRole` is re-read from the database on every request by
 * AccessTokenGuard, then resolved to permissions here.
 */
export const PLATFORM_PERMISSIONS = [
  'platform:overview',
  'users:read',
  'users:suspend',
  'roles:manage',
  'plans:manage',
  'organizations:read',
  'organizations:manage',
  'workspaces:read',
  'workflows:read',
  'workflows:manage',
  'executions:read',
  'executions:manage',
  'executions:dead-letter',
  'analytics:read',
  'tickets:read',
  'tickets:manage',
  'audit:read',
  'system:health',
  'announcements:manage',
] as const;

export type PlatformPermission = (typeof PLATFORM_PERMISSIONS)[number];

const ALL = [...PLATFORM_PERMISSIONS] as PlatformPermission[];

export const ROLE_PERMISSIONS: Record<string, readonly PlatformPermission[]> = {
  USER: [],
  SUPERADMIN: ALL,
  PLATFORM_ADMIN: [
    'platform:overview',
    'users:read',
    'users:suspend',
    'organizations:read',
    'workspaces:read',
    'workflows:read',
    'executions:read',
    'tickets:read',
    'audit:read',
    'announcements:manage',
  ],
  ANALYST: [
    'analytics:read',
    'executions:read',
    'workflows:read',
    'organizations:read',
    'users:read',
  ],
  SUPPORT_AGENT: [
    'tickets:read',
    'tickets:manage',
    'users:read',
    'organizations:read',
  ],
};

export function permissionsForRole(role: string | undefined | null): readonly PlatformPermission[] {
  return ROLE_PERMISSIONS[role ?? ''] ?? [];
}

export function roleHasPermission(role: string | undefined | null, permission: PlatformPermission): boolean {
  return permissionsForRole(role).includes(permission);
}
