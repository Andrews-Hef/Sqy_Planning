/**
 * Annonce liée à un événement de l'agenda, par les vraies routes : sa date, son heure et son lieu viennent de
 * l'événement et le suivent. Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run event-announcement.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { Announcement, CalendarEvent } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { YEAR } from './future'
import { startApi, type Who } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`

describe.skipIf(!url)('annonce d’un événement, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>

  // 19:00 in Paris in winter.
  const newEvent = async () => (await api.call<CalendarEvent>('admin', 'POST', '/events', { title: RUN, category: 'priere', start: `${YEAR}-01-06T18:00:00.000Z`, durationMin: 60, location: 'Salle 1', checkInEnabled: false })).data
  const announce = (more: object, who: Who = 'admin') =>
    api.call<Announcement>(who, 'POST', '/announcements', { id: randomUUID(), title: RUN, body: 'Texte', contact: 'Accueil', startDate: `${YEAR}-01-01`, endDate: `${YEAR}-01-06`, channels: ['portail'], ...(who === 'admin' && { accept: true }), ...more })
  const read = (id: string) => api.prisma.announcement.findUnique({ where: { id } })

  beforeAll(async () => {
    api = await startApi(url!, RUN)
  })
  afterAll(async () => {
    await api.prisma.announcement.deleteMany({ where: { title: RUN } })
    await api.prisma.calendarEvent.deleteMany({ where: { title: RUN } })
    await api.stop()
  })

  it('reprend la date, l’heure et le lieu, quoi qu’on envoie', async () => {
    const event = await newEvent()
    const res = await announce({ eventId: event.id, kind: 'priere', eventDate: `${YEAR}-02-02`, location: 'Ailleurs' })
    expect(res, res.text).toMatchObject({ status: 201, data: { eventId: event.id, kind: 'priere', eventDate: `${YEAR}-01-06`, eventTime: '19:00', location: 'Salle 1' } })
  })

  it('suit l’événement déplacé, et le signale aux membres seulement si c’est utile', async () => {
    const event = await newEvent()
    const { data: a } = await announce({ eventId: event.id })
    const { data: waiting } = await announce({ eventId: event.id, accept: undefined })
    await api.call('admin', 'PATCH', `/events/${event.id}`, { description: 'Précision' })
    expect((await read(a.id))?.changedAt).toBeNull()
    const moved = await api.call('admin', 'PATCH', `/events/${event.id}`, { start: `${YEAR}-01-07T19:30:00.000Z`, location: 'Salle 2' })
    expect(moved.status, moved.text).toBe(200)
    expect(await read(a.id)).toMatchObject({ eventDate: new Date(`${YEAR}-01-07`), eventTime: '20:30', location: 'Salle 2', changedAt: expect.any(Date) })
    expect(await read(waiting.id)).toMatchObject({ eventTime: '20:30', changedAt: null })
  })

  it('sa date se change dans l’agenda ; détachée, elle la garde et redevient libre', async () => {
    const event = await newEvent()
    const { data: a } = await announce({ eventId: event.id })
    const change = (body: object) => api.call<Announcement>('admin', 'PATCH', `/announcements/${a.id}`, body)
    expect(await change({ eventTime: '08:00' })).toMatchObject({ status: 400, text: expect.stringContaining('dans l’agenda') })
    expect(await change({ body: 'Autre texte' })).toMatchObject({ status: 200, data: { body: 'Autre texte', eventTime: '19:00' } })
    const freed = await change({ eventId: null })
    expect(freed).toMatchObject({ status: 200, data: { eventTime: '19:00', location: 'Salle 1' } })
    expect(freed.data.eventId).toBeUndefined()
    expect(await change({ eventTime: '08:00' })).toMatchObject({ status: 200, data: { eventTime: '08:00' } })
    expect(await change({ eventId: event.id })).toMatchObject({ status: 200, data: { eventId: event.id, eventTime: '19:00' } })
  })

  it('disparaît avec l’événement ; un événement inconnu est refusé', async () => {
    const event = await newEvent()
    const { data: a } = await announce({ eventId: event.id })
    expect((await api.call('admin', 'DELETE', `/events/${event.id}`)).status).toBe(204)
    expect(await read(a.id)).toBeNull()
    expect((await announce({ eventId: event.id })).status).toBe(404)
  })

  it('un membre propose un texte ou un sujet de prière, sans choisir d’événement', async () => {
    const event = await newEvent()
    expect((await announce({ eventId: event.id }, 'member')).status).toBe(403)
    const mine = await announce({ kind: 'priere' }, 'member')
    expect(mine).toMatchObject({ status: 201, data: { kind: 'priere', status: 'pending' } })
    expect((await api.call('member', 'PATCH', `/announcements/${mine.data.id}`, { eventId: event.id })).status).toBe(403)
  })

  it('événement déplacé ou supprimé pendant qu’on l’annonce : aucune annonce ne reste à l’ancienne date', async () => {
    for (let i = 0; i < 6; i++) {
      const event = await newEvent()
      const { data: first } = await announce({ eventId: event.id })
      const answers = await Promise.all([
        announce({ eventId: event.id }),
        api.call('admin', 'PATCH', `/events/${event.id}`, { start: `${YEAR}-01-08T18:00:00.000Z` }),
        api.call('admin', 'PATCH', `/announcements/${first.id}`, { eventId: event.id, body: 'Autre' }),
        ...(i % 2 ? [api.call('admin', 'DELETE', `/events/${event.id}`)] : []),
      ])
      for (const { status, text } of answers) expect([200, 201, 204, 404], text).toContain(status)
      const left = await api.prisma.announcement.findMany({ where: { eventId: event.id } })
      if (i % 2) expect(left).toEqual([])
      else expect(left.map((a) => a.eventDate)).toEqual([new Date(`${YEAR}-01-08`), new Date(`${YEAR}-01-08`)])
    }
  })
})
