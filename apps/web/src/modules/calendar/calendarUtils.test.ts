import type { CalendarEvent } from '@rassemble/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { localDay } from '../../lib/format'
import { registrationOpen } from './calendarUtils'

describe('registrationOpen', () => {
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
