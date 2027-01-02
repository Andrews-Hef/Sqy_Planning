import type { AccessRole, Account } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { accessLevel, assignedRoles, effectivePermissions, matchesAccount, matchesRole, sameSelection, someMissing } from './accessRoles'

const roles: AccessRole[] = [
  { id: 'a', name: 'Équipe de louange', permissions: ['teams', 'songs'] },
  { id: 'b', name: 'Cultes', permissions: ['planning', 'songs'] },
]
const account: Account = { id: 'u', personId: 'p', email: 'membre@example.org', role: 'member', status: 'active', accessRoleIds: ['a', 'b'] }

describe('rôles délégués', () => {
  it('dit le niveau d’accès : un membre sans rôle n’a pas de responsabilité', () => {
    expect(accessLevel(account)).toBe('delegated')
    expect(accessLevel({ ...account, accessRoleIds: [] })).toBe('member')
    expect(accessLevel({ ...account, accessRoleIds: undefined })).toBe('member')
    expect(accessLevel({ ...account, role: 'admin', accessRoleIds: [] })).toBe('admin')
  })

  it('repère un rôle supprimé entre-temps', () => {
    expect(someMissing(roles, ['a', 'absent'])).toBe(true)
    expect(someMissing(roles, ['a', 'b'])).toBe(false)
  })

  it('cumule les droits sans compter deux fois le même droit', () => {
    expect(effectivePermissions(roles, ['b', 'a', 'absent'])).toEqual(['songs', 'teams', 'planning'])
    expect(effectivePermissions(roles, ['b'])).toEqual(['songs', 'planning'])
    expect(effectivePermissions(roles, [])).toEqual([])
  })

  it('reconnaît les anciennes fiches sans rôles et trie les rôles attribués', () => {
    expect(assignedRoles(roles, account)).toEqual([roles[1], roles[0]])
    expect(assignedRoles(roles, { ...account, accessRoleIds: undefined })).toEqual([])
  })

  it('cherche un rôle par nom ou droit, et un compte par nom ou adresse', () => {
    expect(matchesRole(roles[0], 'equipe de louange')).toBe(true)
    expect(matchesRole(roles[1], 'chants')).toBe(true)
    expect(matchesRole(roles[1], 'formulaires')).toBe(false)
    expect(matchesAccount(account, 'Élie Essai', 'ELIE')).toBe(true)
    expect(matchesAccount(account, 'Élie Essai', 'example.org')).toBe(true)
    expect(matchesAccount(account, 'Élie Essai', 'absent')).toBe(false)
  })

  it('détecte une sélection modifiée indépendamment de l’ordre des droits', () => {
    expect(sameSelection(['a', 'b'], ['b', 'a'])).toBe(true)
    expect(sameSelection(['a', 'b'], ['a'])).toBe(false)
    expect(sameSelection(['a', 'b'], ['a', 'c'])).toBe(false)
  })
})
