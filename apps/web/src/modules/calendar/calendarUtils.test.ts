import type { CalendarEvent, Plan } from '@rassemble/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { localDay } from '../../lib/format'
import { calendarEntries, registrationOpen } from './calendarUtils'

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
  const plan: Plan = { id: 'p', serviceTypeId: 'st-priere', title: 'Soirée inventée', date: '2026-12-23T18:30:00Z', items: [], assignments: [] }

  it('n’invente ni lieu ni catégorie pour une célébration', () => {
    const [prayer, other] = calendarEntries([], [plan, { ...plan, id: 'q', serviceTypeId: 'autre', date: '2026-12-27T09:00:00Z' }])
    expect(prayer).toMatchObject({ kind: 'plan', location: '', category: 'culte' })
    expect(other).toMatchObject({ kind: 'plan', location: '', category: 'culte' })
  })

  it('garde le lieu et la catégorie d’un événement, et trie par date', () => {
    const entries = calendarEntries([{ ...event, location: 'Salle 2', category: 'priere' }], [{ ...plan, date: '2027-02-01T18:30:00Z' }])
    expect(entries.map((e) => [e.id, e.location, e.category])).toEqual([
      ['e', 'Salle 2', 'priere'],
      ['p', '', 'culte'],
    ])
  })
})

describe('registrationOpen', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('ferme à la fin du dernier jour à l’église, pas sur l’appareil', () => {
    vi.stubEnv('TZ', 'Pacific/Auckland')
    const evening = new Date('2026-12-23T18:00:00Z')
    expect(localDay(evening)).toBe('2026-12-24')
    expect(registrationOpen(event, 'Europe/Paris', evening)).toBe(true)
    expect(registrationOpen(event, 'Europe/Paris', new Date('2026-12-23T23:00:00Z'))).toBe(false)
  })

  it('est fermé sans réglage d’inscription ou une fois l’événement commencé', () => {
    expect(registrationOpen({ ...event, registration: undefined }, 'Europe/Paris', new Date('2026-12-20T12:00:00Z'))).toBe(false)
    expect(registrationOpen({ ...event, registration: { ...event.registration!, deadline: undefined } }, 'Europe/Paris', new Date(event.start))).toBe(false)
  })
})
