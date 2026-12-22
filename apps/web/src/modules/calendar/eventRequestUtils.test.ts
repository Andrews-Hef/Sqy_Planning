import type { EventRequest } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { draftInput, draftProblems, EMPTY_DRAFT, eventFromRequest, splitRequests } from './eventRequestUtils'

const now = new Date('2026-12-21T11:00:00Z') // 12:00 at the church
const PARIS = 'Europe/Paris'
const draft = { ...EMPTY_DRAFT, title: ' Atelier ', date: '2027-01-10', time: '14:30' }
const request: EventRequest = { id: 'r1', title: 'Atelier', start: '2027-01-10T13:30:00.000Z', durationMin: 60, location: '', description: '', roomId: 'salle-1', status: 'pending' }

describe('draftProblems', () => {
  it('accepte une demande sans lieu, description ni salle', () => {
    expect(draftProblems(draft, PARIS, now)).toEqual({})
  })

  it('signale le titre et la date manquants', () => {
    expect(Object.keys(draftProblems(EMPTY_DRAFT, PARIS, now))).toEqual(['title', 'date'])
    expect(Object.keys(draftProblems({ ...draft, time: '' }, PARIS, now))).toEqual(['time'])
  })

  it('refuse un moment passé, même aujourd’hui', () => {
    expect(draftProblems({ ...draft, date: '2026-12-21', time: '11:59' }, PARIS, now).date).toBeDefined()
    expect(draftProblems({ ...draft, date: '2026-12-21', time: '12:01' }, PARIS, now)).toEqual({})
  })

  it('refuse une date impossible au lieu d’échouer à l’envoi', () => {
    expect(draftProblems({ ...draft, date: '12027-01-10' }, PARIS, now).date).toBe('Date impossible.')
  })

  it('limite la durée à 24 heures', () => {
    for (const durationMin of [0, 1441, 1.5, Number.NaN]) expect(draftProblems({ ...draft, durationMin }, PARIS, now).durationMin, String(durationMin)).toBeDefined()
    expect(draftProblems({ ...draft, durationMin: 1440 }, PARIS, now)).toEqual({})
  })
})

it('draftInput retire les espaces, réunit date et heure, et n’envoie pas de salle vide', () => {
  expect(draftInput(draft, PARIS)).toEqual({ title: 'Atelier', start: '2027-01-10T13:30:00.000Z', durationMin: 90, location: '', description: '', roomId: undefined })
})

it('eventFromRequest réserve la salle souhaitée, s’il y en a une', () => {
  expect(eventFromRequest(request)).toMatchObject({ title: 'Atelier', start: request.start, bookings: [{ resourceId: 'salle-1', quantity: 1 }] })
  expect(eventFromRequest({ ...request, roomId: undefined }).bookings).toEqual([])
})

it('splitRequests met les plus anciennes à traiter d’abord, les dernières traitées d’abord', () => {
  const at = (id: string, status: EventRequest['status'], createdAt: string) => ({ ...request, id, status, createdAt })
  const { pending, reviewed } = splitRequests([at('c', 'rejected', '3'), at('b', 'pending', '2'), at('d', 'accepted', '4'), at('a', 'pending', '1')])
  expect(pending.map((r) => r.id)).toEqual(['a', 'b'])
  expect(reviewed.map((r) => r.id)).toEqual(['d', 'c'])
})
