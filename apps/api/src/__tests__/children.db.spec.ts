/**
 * Sortie des enfants, par les vraies routes : le code donné à l'arrivée, demandé à la sortie, et jamais relu ensuite.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run children.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { CalendarEvent, CheckIn, ChildArrival, HistoryData } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { newCode, readCode } from '../calendar/child-code'
import { YEAR } from './future'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const START = `${YEAR}-01-06T09:00:00.000Z`

it('un code facile à lire, et relu comme il est tapé', () => {
  for (let i = 0; i < 200; i++) expect(newCode()).toMatch(/^[CDFGHJKMNPQRTVWX34679]{4}$/)
  expect(readCode(' k7-p4 ')).toBe('K7P4')
})

describe.skipIf(!url)('sortie des enfants, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>

  const newEvent = async () => {
    const res = await api.call<CalendarEvent>('admin', 'POST', '/events', { title: RUN, category: 'communaute', start: START, durationMin: 60, checkInEnabled: true })
    expect(res.status, res.text).toBe(201)
    return res.data.id
  }
  const body = (eventId: string, personId: string, more: object = {}) => ({ id: randomUUID(), personId, eventId, eventName: RUN, date: START, ...more })
  const arrive = async (eventId: string, more: object = {}) => {
    const res = await api.call<ChildArrival>('admin', 'POST', '/check-ins/children', body(eventId, await api.newPerson('Enfant'), more))
    expect(res.status, res.text).toBe(201)
    return res.data
  }
  const leave = (eventId: string, code: string) => api.call<CheckIn[]>('admin', 'POST', '/check-ins/children/leave', { eventId, code })

  beforeAll(async () => {
    api = await startApi(url!, RUN)
  })
  afterAll(async () => {
    await api.prisma.checkIn.deleteMany({ where: { eventName: RUN } })
    await api.prisma.calendarEvent.deleteMany({ where: { title: RUN } })
    await api.stop()
  })

  it('le bon code rend toute la fratrie, et elle seule ; il ne sert qu’une fois', async () => {
    const event = await newEvent()
    const lea = await arrive(event)
    const tom = await arrive(event, { withId: lea.id })
    const other = await arrive(event)
    expect(tom.code).toBe(lea.code)
    expect(other.code).not.toBe(lea.code)

    const wrong = ['CCCC', 'DDDD', 'FFFF'].find((c) => c !== lea.code && c !== other.code)!
    expect(await leave(event, wrong)).toMatchObject({ status: 404, text: expect.stringContaining('aucun enfant') })
    // The code of another event opens nothing here.
    expect((await leave(await newEvent(), lea.code)).status).toBe(404)

    const given = await leave(event, ` ${lea.code.toLowerCase()} `)
    expect(given.status, given.text).toBe(200)
    expect(given.data.map((c) => [c.id, !!c.child?.leftAt]).sort()).toEqual([[lea.id, true], [tom.id, true]].sort())
    expect((await leave(event, lea.code)).status).toBe(409)
    expect((await api.prisma.checkIn.findUniqueOrThrow({ where: { id: other.id } })).childLeftAt).toBeNull()
    // The family has gone: no one joins its code any more.
    expect((await api.call('admin', 'POST', '/check-ins/children', body(event, await api.newPerson('Tard'), { withId: lea.id }))).status).toBe(409)
  })

  it('le code n’est relu nulle part, ni donné une seconde fois', async () => {
    const event = await newEvent()
    const { id, personId, code } = await arrive(event)
    for (const path of [`/history/events/${event}`, `/history/people/${personId}`, `/people/${personId}/data`]) {
      const res = await api.call('admin', 'GET', path)
      expect(res.status, path).toBe(200)
      expect(res.text, path).not.toContain(`"${code}"`)
      expect(res.text, path).not.toContain('childCode')
    }
    expect((await api.call<HistoryData>('admin', 'GET', `/history/events/${event}`)).data.checkIns.find((c) => c.id === id)?.child).toEqual({})
    expect((await api.call('admin', 'POST', '/check-ins/children', body(event, personId))).status).toBe(409)
  })

  it('déjà pointé sans code : le même pointage reçoit un code', async () => {
    const event = await newEvent()
    const personId = await api.newPerson('Enfant')
    const { data: first } = await api.call<CheckIn>('admin', 'POST', '/check-ins', body(event, personId))
    expect(first).not.toHaveProperty('child')
    expect(await api.call('admin', 'POST', '/check-ins/children', body(event, personId))).toMatchObject({ status: 201, data: { id: first.id, code: expect.any(String) } })
    expect(await api.prisma.checkIn.count({ where: { eventId: event } })).toBe(1)
  })

  it('code perdu : un nom est exigé et gardé ; une sortie notée par erreur s’annule', async () => {
    const event = await newEvent()
    const { id, code } = await arrive(event)
    expect((await api.call('admin', 'POST', `/check-ins/${id}/leave`, { pickedUpBy: ' ' })).status).toBe(400)
    expect(await api.call('admin', 'POST', `/check-ins/${id}/leave`, { pickedUpBy: ' Sa tante ' })).toMatchObject({ status: 200, data: { child: { pickedUpBy: 'Sa tante', leftAt: expect.any(String) } } })
    expect(await api.call('admin', 'POST', `/check-ins/${id}/return`)).toMatchObject({ status: 200, data: { child: {} } })
    expect((await leave(event, code)).status).toBe(200)
  })

  it('deux personnes rendent le même enfant au même moment : une seule y arrive', async () => {
    const event = await newEvent()
    const { id, code } = await arrive(event)
    const answers = await Promise.all([leave(event, code), leave(event, code), api.call('admin', 'POST', `/check-ins/${id}/leave`, { pickedUpBy: 'x' })])
    expect(answers.map((a) => a.status).sort()).toEqual([200, 409, 409])
  })

  it('réservé à ceux qui gèrent les présences ; un adulte pointé n’a pas de sortie', async () => {
    const event = await newEvent()
    const { id, code } = await arrive(event)
    for (const [path, data] of [['/check-ins/children', body(event, api.ids.member)], ['/check-ins/children/leave', { eventId: event, code }], [`/check-ins/${id}/leave`, { pickedUpBy: 'x' }], [`/check-ins/${id}/return`, {}]] as const)
      expect((await api.call('member', 'POST', path, data)).status, path).toBe(403)
    const { data: adult } = await api.call<CheckIn>('admin', 'POST', '/check-ins', body(event, api.ids.member))
    expect((await api.call('admin', 'POST', `/check-ins/${adult.id}/leave`, { pickedUpBy: 'x' })).status).toBe(404)
  })
})
