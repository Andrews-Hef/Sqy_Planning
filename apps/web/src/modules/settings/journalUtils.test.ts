import { describe, expect, it } from 'vitest'
import { authorLabel, NO_FILTER, objectPath, toFilters } from './journalUtils'

describe('toFilters', () => {
  it('n’envoie rien sans filtre', () => {
    expect(toFilters(NO_FILTER)).toEqual({})
  })

  it('comprend le premier et le dernier jour en entier', () => {
    const { from, to } = toFilters({ ...NO_FILTER, firstDay: '2026-12-20', lastDay: '2026-12-31' })
    expect(new Date(from!)).toEqual(new Date(2026, 11, 20))
    expect(new Date(to!)).toEqual(new Date(2027, 0, 1))
  })

  it('suit le jour, pas 24 heures, au changement d’heure', () => {
    expect(new Date(toFilters({ ...NO_FILTER, lastDay: '2026-10-25' }).to!)).toEqual(new Date(2026, 9, 26))
  })

  it('ignore une date incomplète ou impossible', () => {
    expect(toFilters({ ...NO_FILTER, firstDay: '2026-1', lastDay: '12026-01-01' })).toEqual({})
  })

  it('garde le type et l’auteur', () => {
    expect(toFilters({ ...NO_FILTER, type: 'song', author: 'u-1' })).toEqual({ type: 'song', author: 'u-1' })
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
