import { describe, expect, it } from 'vitest'
import { authorLabel, NO_FILTER, objectPath, toFilters } from './journalUtils'

describe('toFilters', () => {
  it('n’envoie rien sans filtre', () => {
    expect(toFilters(NO_FILTER, 'Europe/Paris')).toEqual({})
  })

  it('comprend le premier et le dernier jour en entier', () => {
    const { from, to } = toFilters({ ...NO_FILTER, firstDay: '2026-12-20', lastDay: '2026-12-31' }, 'Europe/Paris')
    expect(from).toBe('2026-12-19T23:00:00.000Z')
    expect(to).toBe('2026-12-31T23:00:00.000Z')
  })

  it('suit le jour, pas 24 heures, au changement d’heure', () => {
    expect(toFilters({ ...NO_FILTER, lastDay: '2026-10-25' }, 'Europe/Paris').to).toBe('2026-10-25T23:00:00.000Z')
  })

  it('ignore une date incomplète ou impossible', () => {
    expect(toFilters({ ...NO_FILTER, firstDay: '2026-1', lastDay: '12026-01-01' }, 'Europe/Paris')).toEqual({})
  })

  it('garde le type et l’auteur', () => {
    expect(toFilters({ ...NO_FILTER, type: 'song', author: 'u-1' }, 'Europe/Paris')).toEqual({ type: 'song', author: 'u-1' })
  })
})

describe('authorLabel', () => {
  it('distingue un compte, un compte supprimé et l’absence de compte', () => {
    expect(authorLabel({ author: { id: 'u-1', name: 'Ada Test' } })).toBe('Ada Test')
    expect(authorLabel({ author: { id: 'u-1' } })).toBe('Compte supprimé')
    expect(authorLabel({})).toBe('Sans compte')
  })
})

describe('objectPath', () => {
  it('mène à la page de l’objet quand elle existe', () => {
    expect(objectPath({ type: 'person', objectId: 'p-1', action: 'update' })).toBe('/people/p-1')
    expect(objectPath({ type: 'plan', objectId: 'pl-1', action: 'create' })).toBe('/services/plans/pl-1')
  })

  it('ne propose pas de lien pour un objet supprimé, sans page ou sans identifiant', () => {
    expect(objectPath({ type: 'person', objectId: 'p-1', action: 'delete' })).toBeUndefined()
    expect(objectPath({ type: 'donation', objectId: 'd-1', action: 'create' })).toBeUndefined()
    expect(objectPath({ type: 'person', action: 'create' })).toBeUndefined()
  })
})
