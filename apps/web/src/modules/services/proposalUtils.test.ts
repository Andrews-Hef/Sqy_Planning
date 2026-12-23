import type { Assignment, Plan } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { historyLabel, PREFERS_OTHER_MOMENTS, PREFERS_OTHERS, samePreference, servicesThatMonth, toPreference, unmetWishes } from './proposalUtils'

describe('préférences', () => {
  it('un nombre vide veut dire sans limite', () => {
    expect(toPreference('p', '', ['a'])).toEqual({ personId: 'p', serviceTypeIds: ['a'], moments: [], withHousehold: false })
    expect(toPreference('p', '2', [])).toEqual({ personId: 'p', maxPerMonth: 2, serviceTypeIds: [], moments: [], withHousehold: false })
  })

  it('compare sans tenir compte de l’ordre ; rien d’enregistré vaut une préférence vide', () => {
    expect(samePreference(undefined, toPreference('p', '', []))).toBe(true)
    expect(samePreference(undefined, toPreference('p', '1', []))).toBe(false)
    expect(samePreference(undefined, toPreference('p', '', [], [], true))).toBe(false)
    expect(samePreference(undefined, toPreference('p', '', [], ['morning']))).toBe(false)
    expect(samePreference(toPreference('p', '', [], ['morning', 'evening']), toPreference('p', '', [], ['evening', 'morning']))).toBe(true)
    expect(samePreference(toPreference('p', '', [], [], true), toPreference('p', '', [], [], true))).toBe(true)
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

const plan = (id: string, date: string, status: Assignment['status'] = 'confirmed', serviceTypeId = 'culte'): Plan => ({
  id,
  serviceTypeId,
  title: id,
  date,
  moment: 'morning',
  items: [],
  assignments: [{ id: `a-${id}`, personId: 'moi', teamId: 't', position: 'Chant', status }],
})

describe('servicesThatMonth', () => {
  const target = plan('cible', '2027-01-17T09:00:00Z')

  it('compte les autres services du mois, passés ou à venir, en attente compris, sans les refus', () => {
    const plans = [target, plan('a', '2027-01-03T09:00:00Z'), plan('b', '2027-01-24T09:00:00Z', 'pending', 'jeunes'), plan('c', '2027-01-10T09:00:00Z', 'declined'), plan('d', '2027-02-07T09:00:00Z'), plan('e', '2026-01-10T09:00:00Z')]
    expect([...servicesThatMonth(target, plans, 'Europe/Paris')]).toEqual([['moi', 2]])
  })

  it('coupe les mois au fuseau de l’église', () => {
    const newYear = [plan('minuit', '2026-12-31T23:30:00Z')]
    expect(servicesThatMonth(target, newYear, 'Europe/Paris').get('moi')).toBe(1)
    expect(servicesThatMonth(target, newYear, 'America/Montreal').get('moi')).toBeUndefined()
  })
})

describe('unmetWishes', () => {
  const target = plan('cible', '2027-01-17T09:00:00Z')

  it('signale le nombre atteint, pas avant', () => {
    const limit = toPreference('moi', '2', [])
    expect(unmetWishes(limit, target, 1)).toEqual([])
    expect(unmetWishes(limit, target, 2)).toEqual(['A atteint son nombre de services souhaité pour ce mois (2)'])
    expect(unmetWishes(limit, target, 3)).toHaveLength(1)
  })

  it('signale une préférence pour d’autres célébrations', () => {
    expect(unmetWishes(toPreference('moi', '', ['jeunes']), target, 9)).toEqual([PREFERS_OTHERS])
    expect(unmetWishes(toPreference('moi', '', ['jeunes', 'culte']), target, 9)).toEqual([])
    expect(unmetWishes(toPreference('moi', '1', ['jeunes']), target, 1)).toHaveLength(2)
  })

  it('signale une préférence pour un autre moment, selon le moment donné par l’API', () => {
    const evening = toPreference('moi', '', [], ['evening'])
    expect(unmetWishes(evening, target, 0)).toEqual([PREFERS_OTHER_MOMENTS])
    expect(unmetWishes(evening, { ...target, moment: 'evening' }, 0)).toEqual([])
    expect(unmetWishes(toPreference('moi', '1', ['jeunes'], ['afternoon']), target, 1)).toHaveLength(3)
  })

  it('ne dit rien sans préférence', () => {
    expect(unmetWishes(undefined, target, 9)).toEqual([])
    expect(unmetWishes(toPreference('moi', '', []), target, 9)).toEqual([])
  })
})
