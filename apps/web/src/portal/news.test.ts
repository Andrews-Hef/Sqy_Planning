import type { Announcement, CalendarEvent, EventCategory, Group, GroupMeeting, Registration } from '@rassemble/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextOf } from '../modules/announcements/announcementUtils'
import { isAbout, newsItems, type NewsTopic } from './news'
import { agendaItems } from './useMyAgenda'
import type { MyAssignment } from './useMySchedule'

const NOW = Date.parse('2027-01-02T12:00:00Z')
const announcement = (id: string, more: Partial<Announcement> = {}) =>
  ({ id, kind: 'information', title: id, startDate: '2027-01-01', endDate: '2027-01-31', status: 'accepted', channels: ['portail'], ...more }) as Announcement
const event = (id: string, start: string, category: EventCategory = 'communaute') => ({ id, title: id, start, durationMin: 60, category, location: '' }) as CalendarEvent
const ids = (items: { id: string }[]) => items.map((n) => n.id)

describe('actualités', () => {
  const news = (announcements: Announcement[], events: CalendarEvent[]) => newsItems(announcements, events, 'Europe/Paris', NOW)

  it('un événement annoncé n’apparaît qu’une fois, avec son annonce', () => {
    const { infos, dated } = news([announcement('annonce', { eventId: 'repas', eventDate: '2027-01-10' })], [event('repas', '2027-01-10T11:00:00Z')])
    expect(infos).toEqual([])
    expect(dated).toMatchObject([{ id: 'repas', event: { id: 'repas' }, announcement: { id: 'annonce' } }])
  })

  it('avant et après sa diffusion, l’annonce ne montre pas son texte ; l’événement fini emporte la sienne', () => {
    const linked = (more: Partial<Announcement>) => announcement('a', { eventId: 'e', eventDate: '2027-01-10', ...more })
    expect(news([linked({ startDate: '2027-01-05' })], [event('e', '2027-01-10T11:00:00Z')]).dated[0].announcement).toBeUndefined()
    expect(news([linked({ eventDate: '2027-01-01' })], [event('e', '2027-01-01T11:00:00Z')])).toEqual({ infos: [], dated: [] })
  })

  it('un événement sur plusieurs jours n’apparaît qu’une fois, avec ses jours à venir et l’annonce de n’importe lequel', () => {
    const day = (n: number) => ({ ...event(`jour ${n}`, `2027-01-0${n}T18:00:00Z`), seriesId: 'prière' })
    const { dated } = news([announcement('a', { eventId: 'jour 1', eventDate: '2027-01-01' })], [day(4), day(1), day(3), event('repas', '2027-01-03T20:00:00Z')])
    expect(ids(dated)).toEqual(['jour 3', 'repas'])
    expect(dated[0]).toMatchObject({ announcement: { id: 'a' }, days: [{ id: 'jour 3' }, { id: 'jour 4' }] })
    // The last day is an event like any other.
    expect(news([], [day(1), day(4)]).dated[0].days).toBeUndefined()
  })

  it('range par date les événements et les annonces datées, les autres à part', () => {
    const { infos, dated } = news(
      [announcement('info'), announcement('datée', { eventDate: '2027-01-08', eventTime: '19:00' }), announcement('date passée', { eventDate: '2027-01-01' }), announcement('refusée', { status: 'rejected' })],
      [event('tard', '2027-01-20T10:00:00Z'), event('fini', '2027-01-02T09:00:00Z'), event('tôt', '2027-01-08T17:30:00Z'), event('en cours', '2027-01-02T11:30:00Z')],
    )
    expect(ids(infos).sort()).toEqual(['date passée', 'info'])
    expect(ids(dated)).toEqual(['en cours', 'tôt', 'datée', 'tard'])
  })

  it('une soirée de prière se trouve dans Événements et dans Prière, un sujet de prière dans Prière seulement', () => {
    const { infos, dated } = news([announcement('info'), announcement('familles', { kind: 'priere' })], [event('soirée', '2027-01-08T18:00:00Z', 'priere'), event('repas', '2027-01-09T18:00:00Z')])
    const shown = (topic: NewsTopic) => ids([...infos, ...dated].filter((n) => isAbout(topic, n)))
    expect(shown('all')).toEqual(['familles', 'info', 'soirée', 'repas'])
    expect(shown('events')).toEqual(['soirée', 'repas'])
    expect(shown('infos')).toEqual(['info'])
    expect(shown('prayer')).toEqual(['familles', 'soirée'])
  })
})

it('reprendre une annonce : même texte et même durée, à la suite, sans l’ancienne date', () => {
  const families = announcement('familles', { kind: 'priere', body: 'Noms', startDate: '2026-12-28', endDate: '2027-01-03', eventDate: '2027-01-01', eventTime: '19:00' })
  expect(nextOf(families, '2027-01-02')).toMatchObject({ kind: 'priere', body: 'Noms', startDate: '2027-01-04', endDate: '2027-01-10', eventDate: undefined, eventTime: undefined })
  expect(nextOf(families, '2027-02-01')).toMatchObject({ startDate: '2027-02-01', endDate: '2027-02-07' })
})

describe('mon agenda', () => {
  beforeEach(() => void vi.useFakeTimers({ now: NOW }))
  afterEach(() => void vi.useRealTimers())

  it('ne garde que ce à quoi j’ai dit oui, dans l’ordre', () => {
    const service = (id: string, date: string, status: string) => ({ plan: { date }, assignment: { id, status }, teamName: '' }) as MyAssignment
    const registration = (id: string, eventId: string, personId = 'moi') => ({ id, eventId, personId, status: 'confirmed', seats: 1 }) as Registration
    const meeting = (id: string, start: string, myAnswer?: 'yes' | 'no' | 'maybe', cancelled = false) => ({ id, groupId: 'g', start, myAnswer, cancelled }) as GroupMeeting
    const items = agendaItems({
      me: 'moi',
      services: [service('accepté', '2027-01-09T09:00:00Z', 'confirmed'), service('en attente', '2027-01-09T09:00:00Z', 'pending'), service('refusé', '2027-01-09T09:00:00Z', 'declined')],
      events: [event('prière', '2027-01-05T18:00:00Z'), event('autre', '2027-01-06T18:00:00Z'), event('fini', '2026-12-05T18:00:00Z')],
      registrations: [registration('inscrit', 'prière'), registration('quelqu’un', 'autre', 'x'), registration('ancien', 'fini')],
      meetings: [meeting('oui', '2027-01-07T18:00:00Z', 'yes'), meeting('annulée', '2027-01-08T18:00:00Z', 'maybe', true), meeting('non', '2027-01-07T18:00:00Z', 'no'), meeting('sans réponse', '2027-01-07T18:00:00Z')],
      groups: [{ id: 'g', name: 'Maison' } as Group],
    })
    expect(ids(items)).toEqual(['inscrit', 'oui', 'annulée', 'accepté'])
  })
})
