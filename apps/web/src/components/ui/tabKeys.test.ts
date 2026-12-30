import { describe, expect, it } from 'vitest'
import { tabAfterKey } from './tabKeys'

describe('tabAfterKey', () => {
  it('passe à l’onglet voisin et revient au bout de la liste', () => {
    expect([0, 1, 2].map((i) => tabAfterKey('ArrowRight', i, 3))).toEqual([1, 2, 0])
    expect([0, 1, 2].map((i) => tabAfterKey('ArrowLeft', i, 3))).toEqual([2, 0, 1])
  })

  it('va au premier avec Début, au dernier avec Fin', () => {
    expect([tabAfterKey('Home', 2, 4), tabAfterKey('End', 1, 4)]).toEqual([0, 3])
  })

  it('laisse les autres touches', () => {
    expect(['Tab', 'Enter', ' ', 'ArrowDown', 'a'].map((k) => tabAfterKey(k, 1, 3))).toEqual(Array(5).fill(undefined))
  })
})
