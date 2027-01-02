import type { CalendarEvent, Plan, ServiceType } from '@rassemble/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { availabilityOn, calendarEntries, entriesByDay, firstOfSeries, monthGrid, otherDaysToCome, registrationOpen, toEventInput } from './calendarUtils'

const event: CalendarEvent = {
  id: 'e',
  title: 'Repas inventé',
  category: 'communaute',
  start: '2027-01-10T11:00:00Z',
  durationMin: 60,
  location: '',
  checkInEnabled: false,
  bookings: [],
  registration: { deadline: '2026-12-23', maxPerSignup: 1, question: '', confirmedSeats: 0, waitlistSeats: 0 },
}

describe('calendarEntries', () => {
  const plan: Plan = { id: 'p', serviceTypeId: 'st-priere', title: 'Soirée inventée', date: '2026-12-23T18:30:00Z', moment: 'evening', items: [], assignments: [] }

  const types: ServiceType[] = [
    { id: 'st-priere', name: 'Lundi', defaultTime: '19:30', category: 'priere', template: [] },
    { id: 'autre', name: 'Soirée de prière', defaultTime: '19:30', category: 'culte', template: [] },
  ]

  it('un culte a la catégorie de son type, jamais celle que son nom laisse penser, et aucun lieu', () => {
    const [prayer, other] = calendarEntries([], [plan, { ...plan, id: 'q', serviceTypeId: 'autre', date: '2026-12-27T09:00:00Z' }], types)
    expect(prayer).toMatchObject({ kind: 'plan', location: '', category: 'priere' })
    expect(other).toMatchObject({ kind: 'plan', location: '', category: 'culte' })
  })

  it('garde le lieu et la catégorie d’un événement, et trie par date', () => {
    const entries = calendarEntries([{ ...event, location: 'Salle 2', category: 'priere' }], [{ ...plan, serviceTypeId: 'autre', date: '2027-02-01T18:30:00Z' }], types)
    expect(entries.map((e) => [e.id, e.location, e.category])).toEqual([
      ['e', 'Salle 2', 'priere'],
      ['p', '', 'culte'],
    ])
  })
})

describe('événement sur plusieurs jours', () => {
  const day = (n: number, more: Partial<CalendarEvent> = {}): CalendarEvent => ({ ...event, id: `j${n}`, seriesId: 's', start: `2027-01-${n}T18:00:00Z`, ...more })

  it('les autres jours sont ceux à venir de la même série', () => {
    const days = [day(10), day(11), day(12), day(13, { seriesId: 'autre' }), event]
    expect(otherDaysToCome(days[1], days, Date.parse('2027-01-10T20:00:00Z')).map((e) => e.id)).toEqual(['j12'])
    expect(otherDaysToCome(event, days, 0)).toEqual([])
    expect(firstOfSeries(days).map((e) => e.id)).toEqual(['j10', 'j13', 'e'])
    expect(toEventInput(days[0])).not.toHaveProperty('seriesId')
  })

  it('une salle est libre si elle l’est tous les jours', () => {
    const room = { id: 'salle', name: 'Salle', kind: 'room' as const, description: '', quantity: 1 }
    const slots = [day(10), day(11)].map(({ start, durationMin }) => ({ start, durationMin }))
    const taken = day(11, { bookings: [{ resourceId: 'salle', quantity: 1 }] })
    expect(availabilityOn(room, slots, [taken])).toEqual({ free: 0, takenBy: [taken] })
    expect(availabilityOn(room, slots, [taken], ['j11'])).toEqual({ free: 1, takenBy: [] })
  })
})

describe('grille du mois', () => {
  afterEach(() => vi.unstubAllEnvs())

  it.each(['America/Martinique', 'Europe/Paris', 'Pacific/Auckland'])('commence un lundi et a 42 jours de suite, changement d’heure compris : %s', (device) => {
    vi.stubEnv('TZ', device)
    const days = monthGrid('2027-03-17')
    expect([days[0], days[27], days[28], days[41]]).toEqual(['2027-03-01', '2027-03-28', '2027-03-29', '2027-04-11'])
    expect(new Set(days).size).toBe(42)
    expect(monthGrid('2027-01-01')[0]).toBe('2026-12-28')
  })

  it.each(['America/Martinique', 'Pacific/Auckland'])('range un événement au jour de l’église : %s', (device) => {
    vi.stubEnv('TZ', device)
    // 00:15 on the 14th, then 23:45, at the church.
    const entries = calendarEntries([{ ...event, id: 'nuit', start: '2027-07-13T22:15:00Z' }, { ...event, id: 'soir', start: '2027-07-14T21:45:00Z' }], [], [])
    expect([...entriesByDay(entries, 'Europe/Paris')].map(([day, list]) => [day, list.map((e) => e.id)])).toEqual([['2027-07-14', ['nuit', 'soir']]])
  })
})

describe('registrationOpen', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('ferme à la fin du dernier jour à l’église, pas sur l’appareil', () => {
    vi.stubEnv('TZ', 'Pacific/Auckland')
    const evening = new Date('2026-12-23T18:00:00Z')
    expect(evening.getDate()).toBe(24)
    expect(registrationOpen(event, 'Europe/Paris', evening)).toBe(true)
    expect(registrationOpen(event, 'Europe/Paris', new Date('2026-12-23T23:00:00Z'))).toBe(false)
  })

  it('est fermé sans réglage d’inscription ou une fois l’événement commencé', () => {
    expect(registrationOpen({ ...event, registration: undefined }, 'Europe/Paris', new Date('2026-12-20T12:00:00Z'))).toBe(false)
    expect(registrationOpen({ ...event, registration: { ...event.registration!, deadline: undefined } }, 'Europe/Paris', new Date(event.start))).toBe(false)
  })
})
