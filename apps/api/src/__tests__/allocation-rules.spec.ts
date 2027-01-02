import { describe, expect, it } from 'vitest'
import { autoPlace, type SignedUp, type SlotRoom } from '../calendar/allocation-rules'

const slot = (id: string, capacity: number | null = null): SlotRoom => ({ id, capacity })
const one = (id: string, seats = 1, householdId?: string): SignedUp => ({ id, seats, householdId })
const place = (slots: SlotRoom[], signUps: SignedUp[], placed: Record<string, string> = {}) => Object.fromEntries(autoPlace(slots, signUps, new Map(Object.entries(placed))))

describe('répartition automatique', () => {
  it('ne dépasse jamais, ne coupe pas une inscription, et laisse de côté ce qui ne tient pas', () => {
    expect(place([slot('1', 3), slot('2', 2)], [one('a', 2), one('b', 2), one('c'), one('d', 3)])).toEqual({ d: '1', a: '2' })
  })

  it('ne déplace personne et compte les places déjà prises', () => {
    expect(place([slot('1', 3), slot('2', 5)], [one('a', 2), one('b', 2), one('c')], { a: '1' })).toEqual({ b: '2', c: '1' })
    // Already over its number of places, by hand: nothing more goes in.
    expect(place([slot('1', 1)], [one('a', 3), one('b')], { a: '1' })).toEqual({})
  })

  it('garde un foyer ensemble quand il tient quelque part', () => {
    const family = [one('p', 1, 'f'), one('m', 2, 'f')]
    expect(place([slot('1', 4), slot('2', 4)], [one('a', 2), ...family])).toEqual({ p: '1', m: '1', a: '2' })
  })

  it('rejoint les membres du foyer déjà placés', () => {
    expect(place([slot('1', 5), slot('2', 5)], [one('p', 1, 'f'), one('m', 1, 'f')], { p: '2' })).toEqual({ m: '2' })
  })

  it('sépare un foyer qui ne tient nulle part, sans couper ses inscriptions', () => {
    expect(place([slot('1', 2), slot('2', 2)], [one('p', 2, 'f'), one('m', 1, 'f'), one('e', 1, 'f')])).toEqual({ p: '1', m: '2', e: '2' })
  })

  it('équilibre les emplacements sans limite, après ceux qui en ont une', () => {
    expect(place([slot('t1'), slot('t2')], [one('a'), one('b'), one('c')])).toEqual({ a: 't1', b: 't2', c: 't1' })
    expect(place([slot('libre'), slot('1', 1)], [one('a'), one('b')])).toEqual({ a: '1', b: 'libre' })
  })

  it('donne toujours le même résultat', () => {
    const slots = [slot('1', 4), slot('2', 4)]
    const signUps = [one('a', 2), one('b', 2), one('c', 2), one('d', 2)]
    expect(place(slots, signUps)).toEqual(place(slots, signUps))
    expect(place(slots, signUps)).toEqual({ a: '1', b: '1', c: '2', d: '2' })
  })
})
