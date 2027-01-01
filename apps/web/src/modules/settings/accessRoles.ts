import type { AccessRole, Account, RolePermission } from '@rassemble/shared'
import { byName, normalize } from '../../lib/format'
import { PERMISSION_LABELS } from '../../lib/permissions'

export const ROLE_NAME_MAX = 100

export const PERMISSION_DETAILS: Record<RolePermission, string> = {
  songs: 'Gérer la bibliothèque de chants, les arrangements et les imports.',
  teams: 'Gérer les équipes et les types de célébrations.',
  planning: 'Préparer les célébrations, affecter les bénévoles, consulter leurs disponibilités et préférences, consulter les chants.',
  announcements: 'Gérer les annonces et relire les propositions.',
  attendance: 'Pointer et compter les présences, consulter les inscriptions aux événements.',
  people: 'Créer et modifier les fiches des personnes, y compris les remarques, mais pas les notes de suivi pastoral. Les comptes, champs personnalisés, listes, imports, exports, suppressions et fusions restent réservés aux super-administrateurs.',
  pathways: 'Gérer les parcours et les suivis des personnes.',
  stats: 'Consulter les statistiques de la communauté.',
  forms: 'Gérer les formulaires, lire et exporter toutes leurs réponses.',
  events: 'Gérer les événements, les salles et le matériel, les demandes et les inscriptions.',
}

export const PERMISSIONS = Object.keys(PERMISSION_DETAILS) as RolePermission[]

/** A role may add rights already granted by another one. Count and describe each permission once. */
export function effectivePermissions(roles: AccessRole[], roleIds: string[]): RolePermission[] {
  const held = new Set(roles.filter((r) => roleIds.includes(r.id)).flatMap((r) => r.permissions))
  return PERMISSIONS.filter((permission) => held.has(permission))
}

export const assignedRoles = (roles: AccessRole[], account: Account) =>
  roles.filter((role) => account.accessRoleIds?.includes(role.id)).sort(byName)

export const matchesRole = (role: AccessRole, query: string) =>
  normalize([role.name, ...role.permissions.map((permission) => PERMISSION_LABELS[permission])].join(' ')).includes(normalize(query.trim()))

export const matchesAccount = (account: Account, name: string, query: string) =>
  normalize([name, account.email].join(' ')).includes(normalize(query.trim()))

export const sameSelection = (a: string[], b: string[]) => a.length === b.length && a.every((value) => b.includes(value))
