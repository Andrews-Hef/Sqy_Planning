import type { CalendarEvent, Registration, RegistrationSettings } from '@rassemble/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { EMPTY } from '../store/state'
import { useAppStore } from '../store/useAppStore'
import { SeriesSignUp } from './SeriesSignUp'

// What React reads when it renders to a string.
const initial = useAppStore.getInitialState()
beforeEach(() => vi.useFakeTimers({ now: new Date('2027-01-02T12:00:00Z') }))
afterEach(() => {
  Object.assign(initial, EMPTY)
  vi.useRealTimers()
})

const day = (n: number, settings: Partial<RegistrationSettings> | null = {}, more: Partial<CalendarEvent> = {}) =>
  ({
    id: `j${n}`,
    title: 'Jours de prière',
    start: `2027-01-${String(n).padStart(2, '0')}T18:00:00.000Z`,
    durationMin: 60,
    location: '',
    registration: settings ? { maxPerSignup: 1, question: '', confirmedSeats: 0, waitlistSeats: 0, ...settings } : undefined,
    ...more,
  }) as CalendarEvent
const html = (days: CalendarEvent[]) => renderToStaticMarkup(<SeriesSignUp days={days} />)
const text = (days: CalendarEvent[]) => html(days).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

it('dit pour chaque jour ma place, ce qui reste, ou pourquoi il n’est pas proposé', () => {
  Object.assign(initial, { currentUserId: 'moi', registrations: [{ id: 'r', eventId: 'j5', personId: 'moi', seats: 2, answer: '', status: 'confirmed' }, { id: 's', eventId: 'j6', personId: 'autre', seats: 1, answer: '', status: 'confirmed' }] as Registration[] })
  const days = [day(5), day(6, { capacity: 3, confirmedSeats: 1 }), day(7, { capacity: 1, confirmedSeats: 1 }), day(8, { deadline: '2027-01-01' }), day(9, null)]
  expect(text(days)).toMatch(/Mardi 5 janvier Place réservée · 2 places Annuler.*Mercredi 6 janvier 2 places.*Jeudi 7 janvier Liste d’attente.*Vendredi 8 janvier Inscriptions closes.*Samedi 9 janvier Sans inscription/)
  expect(html(days).match(/type="checkbox" disabled=""/g)).toHaveLength(2)
})

it('montre l’heure seulement si elle change d’un jour à l’autre', () => {
  expect(text([day(5), day(6)])).not.toContain('19:00')
  expect(text([day(5), day(6, {}, { durationMin: 90 })])).toMatch(/19:00 – 20:00.*19:00 – 20:30/)
})

it('une longue série ne remplit pas l’écran, et sans jour ouvert il n’y a rien à envoyer', () => {
  const long = Array.from({ length: 14 }, (_, i) => day(i + 5))
  expect(text(long)).toContain('Voir les 4 autres jours')
  expect(text([day(5, { deadline: '2027-01-01' }), day(6, null)])).not.toContain('Je m’inscris')
})
