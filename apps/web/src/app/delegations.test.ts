import type { Permission } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { PERMISSION_LABELS } from '../lib/permissions'
import { currentEntry, delegatedModules } from './delegations'
import { MODULES, SETTINGS } from './modules'

const menu = (...permissions: Permission[]) => delegatedModules(permissions, PERMISSION_LABELS).map((m) => m.path)

describe('entrée de menu de la page ouverte', () => {
  it('reste marquée sur une page qui n’a pas sa propre entrée', () => {
    expect(currentEntry(menu('planning'), '/services/plans/p1')).toBe('/services')
    expect(currentEntry(menu('people', 'pathways'), '/people/p1')).toBe('/people')
    expect(currentEntry(menu('songs'), '/services/songs/report')).toBe('/services/songs')
  })

  it('une seule entrée, la plus proche, quand deux responsabilités partagent un module', () => {
    expect(currentEntry(menu('planning', 'songs', 'teams'), '/services/songs')).toBe('/services/songs')
    expect(currentEntry(menu('people', 'pathways'), '/people/pathways')).toBe('/people/pathways')
  })

  it('aucune entrée sans rapport, et l’accueil seulement sur l’accueil', () => {
    const full = [...MODULES, SETTINGS].map((m) => m.path)
    expect(currentEntry(full, '/')).toBe('/')
    expect(currentEntry(full, '/settings/journal')).toBe('/settings')
    expect(currentEntry(menu('attendance'), '/calendar')).toBeUndefined()
    expect(currentEntry(menu('people'), '/peoples')).toBeUndefined()
  })
})
