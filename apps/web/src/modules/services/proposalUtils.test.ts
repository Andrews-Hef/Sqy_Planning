import { describe, expect, it } from 'vitest'
import { historyLabel, samePreference, toPreference } from './proposalUtils'

describe('préférences', () => {
  it('un nombre vide veut dire sans limite', () => {
    expect(toPreference('p', '', ['a'])).toEqual({ personId: 'p', serviceTypeIds: ['a'] })
    expect(toPreference('p', '2', [])).toEqual({ personId: 'p', maxPerMonth: 2, serviceTypeIds: [] })
  })

  it('compare sans tenir compte de l’ordre ; rien d’enregistré vaut une préférence vide', () => {
    expect(samePreference(undefined, toPreference('p', '', []))).toBe(true)
    expect(samePreference(undefined, toPreference('p', '1', []))).toBe(false)
    expect(samePreference(toPreference('p', '1', ['a', 'b']), toPreference('p', '1', ['b', 'a']))).toBe(true)
    expect(samePreference(toPreference('p', '1', ['a']), toPreference('p', '1', ['b']))).toBe(false)
  })
})

describe('historyLabel', () => {
  it('dit le dernier service et leur nombre', () => {
    expect(historyLabel({ servedCount: 0 })).toBe('Aucun service avant celui-ci')
    expect(historyLabel({ lastServedOn: '2026-12-06', servedCount: 3 })).toBe('Dernier service avant celui-ci : 6 décembre 2026 (3 en un an)')
    expect(historyLabel({ lastServedOn: '2024-12-06', servedCount: 0 })).toBe('Dernier service avant celui-ci : 6 décembre 2024')
  })
})
