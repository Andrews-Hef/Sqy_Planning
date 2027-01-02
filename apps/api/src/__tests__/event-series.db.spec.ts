/**
 * Événement sur plusieurs jours, par les vraies routes : un événement par jour, modifiés ou supprimés ensemble ou un par un,
 * et l'inscription aux jours de son choix. Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run event-series.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { CalendarEvent, Registration } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { YEAR } from './future'
import { startApi, type Who } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const OPEN = { capacity: null, deadline: null, maxPerSignup: 2, question: '' }

describe.skipIf(!url)('événement sur plusieurs jours, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  const rooms: string[] = []

  // 19:00 in Paris in winter.
  const body = (more: object = {}) => ({ id: randomUUID(), title: RUN, category: 'priere', start: `${YEAR}-01-05T18:00:00.000Z`, durationMin: 60, location: 'Salle', checkInEnabled: true, dayCount: 4, ...more })
  const create = async (more?: object) => {
    const res = await api.call<CalendarEvent[]>('admin', 'POST', '/events/series', body(more))
    expect(res.status, res.text).toBe(201)
    return res.data
  }
  const signUp = (who: Who, eventIds: string[], more: object = {}) => api.call<Registration[]>(who, 'POST', '/registrations', { id: randomUUID(), eventIds, seats: 1, ...more })
  const inSeries = (seriesId?: string) => api.prisma.calendarEvent.findMany({ where: { seriesId }, orderBy: { start: 'asc' }, include: { bookings: true } })
  const starts = async (seriesId?: string) => (await inSeries(seriesId)).map((e) => e.start.toISOString().slice(5, 16))
  const room = async () => {
    const { id } = await api.prisma.resource.create({ data: { name: RUN, kind: 'room' } })
    rooms.push(id)
    return [{ resourceId: id, quantity: 1 }]
  }

  beforeAll(async () => {
    api = await startApi(url!, RUN)
  })
  afterAll(async () => {
    await api.prisma.announcement.deleteMany({ where: { title: RUN } })
    await api.prisma.calendarEvent.deleteMany({ where: { title: { startsWith: RUN } } })
    await api.prisma.resource.deleteMany({ where: { id: { in: rooms } } })
    await api.stop()
  })

  it('crée un événement par jour, à la même heure malgré le changement d’heure', async () => {
    // The last Sunday of March: 19:00 becomes one hour earlier in UTC.
    const lastSunday = 31 - new Date(Date.UTC(Number(YEAR), 2, 31)).getUTCDay()
    const days = await create({ start: `${YEAR}-03-${lastSunday - 1}T18:00:00.000Z`, dayCount: 3, registration: { ...OPEN, capacity: 5 } })
    expect(days.map((d) => d.start.slice(11, 16))).toEqual(['18:00', '17:00', '17:00'])
    expect(new Set(days.map((d) => d.seriesId)).size).toBe(1)
    expect(days.every((d) => d.registration?.capacity === 5)).toBe(true)
  })

  it('envoyé deux fois, ne crée qu’une série', async () => {
    const sent = body()
    const [a, b] = await Promise.all([api.call('admin', 'POST', '/events/series', sent), api.call('admin', 'POST', '/events/series', sent)])
    expect([a.status, b.status]).toEqual([201, 201])
    expect(b.data).toEqual(a.data)
    expect(await inSeries(sent.id)).toHaveLength(4)
  })

  it('une salle prise un des jours : rien n’est créé, et le jour est dit', async () => {
    const bookings = await room()
    await api.call('admin', 'POST', '/events', { ...body(), dayCount: undefined, start: `${YEAR}-01-07T18:30:00.000Z`, bookings })
    const sent = body({ bookings })
    const res = await api.call('admin', 'POST', '/events/series', sent)
    expect(res.status, res.text).toBe(409)
    expect(res.text).toContain('7 janv.')
    expect(await inSeries(sent.id)).toHaveLength(0)
  })

  it('refuse un seul jour, trop de jours, et un membre', async () => {
    expect((await api.call('admin', 'POST', '/events/series', body({ dayCount: 1 }))).status).toBe(400)
    expect((await api.call('admin', 'POST', '/events/series', body({ dayCount: 61 }))).status).toBe(400)
    expect((await api.call('member', 'POST', '/events/series', body())).status).toBe(403)
  })

  it('change toute la série sans effacer ce qui distingue un jour', async () => {
    const days = await create()
    await api.call('admin', 'PATCH', `/events/${days[2].id}`, { location: 'Dehors' })
    const res = await api.call<CalendarEvent[]>('admin', 'PATCH', `/events/${days[0].id}/series`, { description: 'Chaque soir', previous: { description: null } })
    expect(res.status, res.text).toBe(200)
    expect(res.data.map((d) => [d.location, d.description])).toEqual([['Salle', 'Chaque soir'], ['Salle', 'Chaque soir'], ['Dehors', 'Chaque soir'], ['Salle', 'Chaque soir']])
  })

  it('déplacée d’un jour avec sa salle, elle ne se gêne pas elle-même', async () => {
    const days = await create({ bookings: await room() })
    const { data: announced } = await api.call<{ id: string }>('admin', 'POST', '/announcements', { id: randomUUID(), title: RUN, body: 'Texte', contact: 'Accueil', startDate: `${YEAR}-01-01`, endDate: `${YEAR}-01-09`, channels: ['portail'], accept: true, eventId: days[1].id })
    const res = await api.call('admin', 'PATCH', `/events/${days[0].id}/series`, { start: `${YEAR}-01-06T19:30:00.000Z`, durationMin: 90 })
    expect(res.status, res.text).toBe(200)
    expect(await starts(days[0].seriesId)).toEqual(['01-06T19:30', '01-07T19:30', '01-08T19:30', '01-09T19:30'])
    expect((await inSeries(days[0].seriesId)).every((e) => e.bookings.length === 1 && e.durationMin === 90)).toBe(true)
    expect(await api.prisma.announcement.findUnique({ where: { id: announced.id } })).toMatchObject({ eventDate: new Date(`${YEAR}-01-07`), eventTime: '20:30' })
  })

  it('déplacée sur une salle prise : rien ne bouge', async () => {
    const bookings = await room()
    await api.call('admin', 'POST', '/events', { ...body(), dayCount: undefined, start: `${YEAR}-01-09T18:00:00.000Z`, bookings })
    const days = await create({ bookings })
    const res = await api.call('admin', 'PATCH', `/events/${days[0].id}/series`, { start: `${YEAR}-01-06T18:00:00.000Z`, durationMin: 60 })
    expect(res.status, res.text).toBe(409)
    expect(await starts(days[0].seriesId)).toEqual(['01-05T18:00', '01-06T18:00', '01-07T18:00', '01-08T18:00'])
  })

  it('une modification croisée est refusée, pour tous les jours', async () => {
    const days = await create()
    await api.call('admin', 'PATCH', `/events/${days[0].id}`, { location: 'Salle 2' })
    const res = await api.call('admin', 'PATCH', `/events/${days[0].id}/series`, { location: 'Salle 3', previous: { location: 'Salle' } })
    expect(res.status).toBe(409)
    expect((await inSeries(days[0].seriesId)).map((e) => e.location)).toEqual(['Salle 2', 'Salle', 'Salle', 'Salle'])
  })

  it('les jours passés ne sont ni modifiés ni supprimés avec les autres', async () => {
    const days = await create()
    await api.prisma.calendarEvent.update({ where: { id: days[0].id }, data: { start: new Date('2026-12-01T18:00:00Z') } })
    await api.call('admin', 'PATCH', `/events/${days[1].id}/series`, { location: 'Ailleurs' })
    expect((await inSeries(days[0].seriesId)).map((e) => e.location)).toEqual(['Salle', 'Ailleurs', 'Ailleurs', 'Ailleurs'])
    expect((await api.call('admin', 'DELETE', `/events/${days[1].id}/series`)).status).toBe(204)
    expect((await inSeries(days[0].seriesId)).map((e) => e.id)).toEqual([days[0].id])
  })

  it('un seul jour se supprime sans les autres ; un événement d’un jour n’a pas de série', async () => {
    const days = await create()
    expect((await api.call('admin', 'DELETE', `/events/${days[1].id}`)).status).toBe(204)
    expect(await inSeries(days[0].seriesId)).toHaveLength(3)
    const { data: alone } = await api.call<CalendarEvent>('admin', 'POST', '/events', { ...body(), dayCount: undefined })
    expect((await api.call('admin', 'PATCH', `/events/${alone.id}/series`, { location: 'x' })).status).toBe(400)
    expect((await api.call('admin', 'DELETE', `/events/${alone.id}/series`)).status).toBe(400)
  })

  it('un membre s’inscrit à plusieurs jours : chacun a ses places et sa liste d’attente', async () => {
    const days = await create({ registration: { ...OPEN, capacity: 1 } })
    await signUp('admin', [days[2].id])
    const sent = { id: randomUUID(), eventIds: [days[0].id, days[2].id], seats: 1, answer: 'Sans gluten' }
    const res = await api.call<Registration[]>('member', 'POST', '/registrations', sent)
    expect(res.status, res.text).toBe(201)
    const statusOf = (rows: Registration[]) => Object.fromEntries(rows.map((r) => [r.eventId, r.status]))
    expect(statusOf(res.data)).toEqual({ [days[0].id]: 'confirmed', [days[2].id]: 'waitlist' })
    expect(res.data.every((r) => r.personId === api.ids.member && r.answer === 'Sans gluten')).toBe(true)
    // The answer was lost: same thing again.
    const again = await api.call<Registration[]>('member', 'POST', '/registrations', sent)
    expect(statusOf(again.data)).toEqual(statusOf(res.data))
    expect(await api.prisma.registration.count({ where: { event: { seriesId: days[0].seriesId } } })).toBe(3)
  })

  it('un jour refusé refuse tout, et le dit', async () => {
    const days = await create({ registration: OPEN })
    await api.call('admin', 'PATCH', `/events/${days[1].id}`, { registration: null })
    const res = await signUp('member', days.map((d) => d.id))
    expect(res.status).toBe(400)
    expect(res.text).toContain('6 janv.')
    await signUp('member', [days[3].id])
    expect((await signUp('member', [days[0].id, days[3].id])).status).toBe(409)
    expect((await signUp('member', [])).status).toBe(400)
    expect((await signUp('member', [days[0].id, days[0].id])).status).toBe(400)
    expect(await api.prisma.registration.count({ where: { event: { seriesId: days[0].seriesId } } })).toBe(1)
  })

  it('un membre ne peut inscrire que lui-même', async () => {
    const days = await create({ registration: OPEN })
    const res = await signUp('member', [days[0].id], { personId: api.ids.admin })
    expect(res.data.map((r) => r.personId)).toEqual([api.ids.member])
  })

  it('mêmes jours choisis en même temps dans un ordre différent, et série modifiée : personne n’est bloqué', async () => {
    const days = await create({ registration: { ...OPEN, capacity: 1 } })
    const ids = days.map((d) => d.id)
    const answers = await Promise.all([signUp('admin', ids), signUp('member', [...ids].reverse()), api.call('admin', 'PATCH', `/events/${ids[1]}/series`, { location: 'Salle 2' })])
    expect(answers.map((a) => a.status)).toEqual([201, 201, 200])
    for (const eventId of ids) expect(await api.prisma.registration.count({ where: { eventId, status: 'confirmed' } })).toBe(1)
  })
})
