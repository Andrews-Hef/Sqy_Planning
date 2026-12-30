import type { AccessRole, RolePermission } from '@rassemble/shared'

export const PERMISSIONS = ['songs', 'teams', 'planning', 'announcements', 'attendance', 'people', 'pathways', 'stats', 'forms', 'events'] as const satisfies readonly RolePermission[]

/** Ignore a permission unknown to this version of the application. */
export const isPermission = (value: string): value is RolePermission => (PERMISSIONS as readonly string[]).includes(value)

export function toAccessRole(role: { id: string; name: string; permissions: string[] }): AccessRole {
  return { id: role.id, name: role.name, permissions: role.permissions.filter(isPermission).sort() }
}
