import type { Permission } from '@rassemble/shared'
import { moduleById, type ModuleDef, type ModuleId } from './modules'

/** One link per delegated responsibility, including when several use the same parent module. */
export const WORKSPACES: Record<Permission, { module: ModuleId; path: string }> = {
  planning: { module: 'services', path: '/services' },
  songs: { module: 'services', path: '/services/songs' },
  teams: { module: 'services', path: '/services/setup' },
  announcements: { module: 'announcements', path: '/announcements' },
  attendance: { module: 'calendar', path: '/calendar/check-in' },
  events: { module: 'calendar', path: '/calendar' },
  people: { module: 'people', path: '/people' },
  pathways: { module: 'people', path: '/people/pathways' },
  stats: { module: 'people', path: '/people/stats' },
  forms: { module: 'forms', path: '/forms' },
}

export function delegatedModules(permissions: Permission[], labels: Record<Permission, string>): ModuleDef[] {
  return (Object.keys(WORKSPACES) as Permission[]).filter((key) => permissions.includes(key)).map((key) => {
    const { module, path } = WORKSPACES[key]
    return { ...moduleById(module), path, label: labels[key] }
  })
}
