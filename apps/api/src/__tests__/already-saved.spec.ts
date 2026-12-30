import { describe, expect, it } from 'vitest'
import { moved } from '../common/move'
import { checkPrevious } from '../common/previous'

describe('checkPrevious : déjà enregistré ?', () => {
  const now = { name: 'b', day: undefined, options: [{ id: '1', name: 'x' }] }
  it.each<[string, object, boolean]>([
    ['le même envoi', { name: 'b', previous: { name: 'a' } }, true],
    ['un champ vidé, déjà vide', { day: null, previous: { day: '2026-01-01' } }, true],
    ['un choix ajouté sans id', { options: [{ name: 'x' }] }, true],
    ['le même nom, sur un autre choix', { options: [{ id: '2', name: 'x' }] }, false],
    ['un choix de plus', { options: [{ id: '1', name: 'x' }, { name: 'y' }] }, false],
    ['un seul des deux champs', { name: 'b', day: '2026-01-01' }, false],
    ['un champ que l’état actuel ne montre pas', { name: 'b', secret: 'x' }, false],
  ])('%s', (_, sent, expected) => {
    expect(checkPrevious(sent, now)).toBe(expected)
  })
})

describe('déplacer d’une place', () => {
  const list = ['a', 'b', 'c', 'd'].map((id) => ({ id }))
  const order = (id: string, direction: -1 | 1, past?: string) => moved(list, id, { direction, past }).map((x) => x.id).join('')
  it('dépasse le voisin affiché, une seule fois, même si l’ordre a changé entre-temps', () => {
    expect([order('b', 1), order('b', 1, 'c'), order('b', -1, 'c'), order('d', -1, 'b'), order('a', -1), order('d', 1)]).toEqual(['acbd', 'acbd', 'abcd', 'adbc', 'abcd', 'abcd'])
    expect(() => order('b', 1, 'z')).toThrow('l’élément voisin vient d’être supprimé')
  })
})
