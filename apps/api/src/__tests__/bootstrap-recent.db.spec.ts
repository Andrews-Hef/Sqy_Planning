/**
 * /bootstrap n'envoie que le récent ; le reste se lit à la demande. Contre une vraie base : rien ne manque quand on
 * réunit les deux, et personne ne lit dans l'historique plus que ce que /bootstrap lui envoyait en entier avant.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run bootstrap-recent.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { AuthUser, BootstrapData, HistoryData, Permission } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EVENT_INCLUDE, MEETING_INCLUDE, seatCounts, toEvent, toGroupMeetingFor } from '../common/mappers'
import { zonedInstant } from '../groups/rules'
import { plansSince } from '../services/rules'
import { startApi } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const HOUR = 3_600_000
const DAY = 24 * HOUR

describe.skipIf(!url)('/bootstrap récent et historique, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  /** Access token and fiche of each account. */
  const who: Record<string, { token: string; personId: string }> = {}
  const groups = { open: randomUUID(), secret: randomUUID() }
  const ids = { old: randomUUID(), running: randomUUID(), next: randomUUID(), asked: randomUUID() }
  const since = zonedInstant(plansSince(), '00:00').getTime()
  const sent = <T>(value: T) => JSON.parse(JSON.stringify(value)) as T
  const get = <T>(name: string, path: string) => api.callAs<T>(who[name].token, 'GET', path)
  const load = async (name: string) => (await get<BootstrapData>(name, '/bootstrap')).data
  const read = async (name: string, path: string) => (await get<HistoryData>(name, path)).data
  const mine = <T extends { title: string }>(rows: T[]) => rows.filter((x) => x.title.startsWith(RUN)).map((x) => x.title.slice(RUN.length + 1))

  async function account(name: string, permissions: Permission[] = [], role: 'admin' | 'member' = 'member') {
    const personId = await api.newPerson(name)
    const token = await api.signIn(personId, role)
    if (permissions.length) await api.prisma.accessRole.create({ data: { name: `${RUN} ${name}`, permissions, users: { connect: { personId } } } })
    who[name] = { token, personId }
  }

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    await account('admin', [], 'admin')
    await account('membre')
    await account('étranger')
    await account('responsable')
    for (const p of ['events', 'attendance', 'planning', 'songs', 'people'] as const) await account(p, [p])
    const { membre, responsable, events, planning } = who

    const event = (id: string, title: string, at: number, more = {}) => api.prisma.calendarEvent.create({ data: { id, title: `${RUN} ${title}`, category: 'communaute', start: new Date(at), durationMin: 120, ...more } })
    await event(ids.old, 'ancien', since - 400 * DAY, { registrationEnabled: true, capacity: 9 })
    await event(ids.asked, 'ancien proposé', since - 300 * DAY)
    // Still running at the first instant of the period: it takes a room that day.
    await event(ids.running, 'à cheval', since - HOUR)
    await event(ids.next, 'à venir', Date.now() + 3 * DAY, { registrationEnabled: true })
    await api.prisma.registration.createMany({ data: [ids.old, ids.next].flatMap((eventId) => [{ eventId, personId: membre.personId, seats: 2 }, { eventId, personId: responsable.personId, seats: 1 }]) })
    await api.prisma.eventRequest.create({ data: { title: RUN, start: new Date(since - 300 * DAY), durationMin: 60, status: 'accepted', authorId: membre.personId, eventId: ids.asked } })

    for (const [id, access] of [[groups.open, 'open'], [groups.secret, 'confidential']] as const) {
      await api.prisma.group.create({ data: { id, name: RUN, category: 'maison', access, leaderId: responsable.personId, members: { create: [membre, responsable].map(({ personId }) => ({ personId })) } } })
      for (const at of [-900 * DAY, -2 * DAY, -3 * HOUR, 5 * DAY]) {
        const start = new Date(Date.now() + at)
        await api.prisma.groupMeeting.create({ data: { groupId: id, start, end: new Date(start.getTime() + HOUR), responses: { create: { personId: membre.personId, answer: 'yes' } } } })
      }
    }

    const { id: serviceTypeId } = await api.prisma.serviceType.create({ data: { name: RUN, defaultTime: '10:00', sortOrder: 999, template: [] } })
    const { id: teamId } = await api.prisma.team.create({ data: { name: RUN, tag: RUN, positions: ['a'], sortOrder: 999 } })
    const servants = [membre, events, planning]
    for (let n = 1; n <= 9; n++) {
      const song = await api.prisma.song.create({ data: { title: `${RUN} chant ${n}` } })
      await api.prisma.plan.create({
        data: {
          serviceTypeId, title: `${RUN} servi ${n}`, date: new Date(since - n * 30 * DAY),
          items: { create: { position: 0, kind: 'song', title: 'chant', durationMin: 5, songId: song.id } },
          assignments: { create: servants.map(({ personId }) => ({ personId, teamId, position: 'a', status: 'confirmed' as const })) },
        },
      })
    }
    await api.prisma.plan.create({ data: { serviceTypeId, title: `${RUN} sans eux`, date: new Date(since - 45 * DAY) } })
    const day = (at: number) => new Date(new Date(at).toISOString().slice(0, 10))
    await api.prisma.unavailability.createMany({ data: [since - 100 * DAY, Date.now() + 10 * DAY].map((at) => ({ personId: membre.personId, startDate: day(at), endDate: day(at) })) })
  })
  afterAll(async () => {
    await api.prisma.eventRequest.deleteMany({ where: { title: RUN } })
    await api.prisma.calendarEvent.deleteMany({ where: { id: { in: Object.values(ids) } } })
    await api.prisma.group.deleteMany({ where: { name: RUN } })
    await api.prisma.plan.deleteMany({ where: { title: { startsWith: RUN } } })
    await api.prisma.song.deleteMany({ where: { title: { startsWith: RUN } } })
    await api.prisma.team.deleteMany({ where: { name: RUN } })
    await api.prisma.serviceType.deleteMany({ where: { name: RUN } })
    await api.prisma.accessRole.deleteMany({ where: { name: { startsWith: RUN } } })
    await api.stop()
  })

  it('événements : les récents pour tous, et l’ancien né d’une demande pour qui voit la demande', async () => {
    for (const name of ['membre', 'admin', 'events']) expect(mine((await load(name)).events), name).toEqual(['ancien proposé', 'à cheval', 'à venir'])
    for (const name of ['étranger', 'attendance']) expect(mine((await load(name)).events), name).toEqual(['à cheval', 'à venir'])
    for (const name of ['admin', 'events', 'attendance']) expect((await load(name)).eventsSince, name).toBe(plansSince())
    for (const name of ['membre', 'planning']) expect(await load(name), name).not.toHaveProperty('eventsSince')
  })

  it('événements : l’historique rend tous les événements, comme /bootstrap avant, aux seuls responsables de l’agenda', async () => {
    const seats = await api.prisma.registration.groupBy({ by: ['eventId', 'status'], _sum: { seats: true } })
    const rows = await api.prisma.calendarEvent.findMany({ include: EVENT_INCLUDE, orderBy: { start: 'asc' } })
    const byId = <T extends { id: string }>(list: T[]) => [...list].sort((a, b) => a.id.localeCompare(b.id))
    const all = byId(sent(rows.map((e) => toEvent(e, seatCounts(seats)))))
    for (const name of ['admin', 'events', 'attendance']) {
      expect(byId((await read(name, '/history/events')).events), name).toEqual(all)
      expect((await read(name, `/history/events/${ids.old}`)).events, name).toEqual(all.filter((e) => e.id === ids.old))
    }
    expect(all.find((e) => e.id === ids.old)?.registration).toMatchObject({ confirmedSeats: 3 })
    for (const name of ['membre', 'responsable', 'planning', 'people']) {
      for (const path of ['/history/events', `/history/events/${ids.old}`]) expect((await get(name, path)).status, `${name} ${path}`).toBe(403)
    }
  })

  it('inscriptions : les siennes aux événements envoyés, et le total des places pour chacun', async () => {
    const { registrations, events } = await load('membre')
    expect(registrations.map((r) => [r.eventId, r.personId])).toEqual([[ids.next, who.membre.personId]])
    expect(events.find((e) => e.id === ids.next)?.registration).toMatchObject({ confirmedSeats: 3 })
    expect((await load('étranger')).registrations).toEqual([])
  })

  it('rencontres : à venir ou finies depuis moins d’un jour au démarrage, toutes sur la page du groupe', async () => {
    for (const name of ['membre', 'responsable']) {
      const { personId } = who[name]
      const user = { role: 'member', personId } as AuthUser
      const { groupMeetings } = await load(name)
      for (const groupId of Object.values(groups)) {
        const rows = await api.prisma.groupMeeting.findMany({ where: { groupId }, include: MEETING_INCLUDE, orderBy: { start: 'asc' } })
        const all = sent(rows.map(toGroupMeetingFor(user)))
        expect(groupMeetings.filter((m) => m.groupId === groupId), name).toEqual(all.slice(2))
        const page = await read(name, `/groups/${groupId}/messages`)
        expect(page.groupMeetings, name).toEqual(all)
        // Names for the leader only.
        expect(page.groupMeetings.every((m) => 'responses' in m), name).toBe(name === 'responsable')
      }
    }
  })

  it('rencontres : rien pour qui n’est pas du groupe, admin et responsables délégués compris ; un groupe confidentiel n’existe pas', async () => {
    for (const name of ['étranger', 'admin', 'events', 'planning', 'people']) {
      expect((await load(name)).groupMeetings, name).toEqual([])
      expect(await read(name, `/groups/${groups.open}/messages`), name).toEqual({ groupMessages: [], groupMeetings: [] })
      if (name !== 'admin') expect((await get(name, `/groups/${groups.secret}/messages`)).status, name).toBe(404)
      if (name !== 'admin') expect((await get(name, `/history/groups/${groups.open}`)).status, name).toBe(403)
    }
    expect(await read('admin', `/groups/${groups.secret}/messages`)).toEqual({ groupMessages: [], groupMeetings: [] })
    expect((await read('admin', `/history/groups/${groups.secret}`)).groupMeetings).toHaveLength(4)
  })

  it('services : les six derniers et leurs chants seulement ; l’historique d’un responsable des événements n’a que les siens', async () => {
    const latest = [6, 5, 4, 3, 2, 1].map((n) => `servi ${n}`)
    const member = await load('membre')
    expect(mine(member.plans)).toEqual(latest)
    expect(mine(member.songs).sort()).toEqual([1, 2, 3, 4, 5, 6].map((n) => `chant ${n}`))
    expect(mine((await load('planning')).plans)).toEqual(latest)
    expect((await get('membre', '/history/plans')).status).toBe(403)
    const own = await read('events', '/history/plans')
    expect(mine(own.plans)).toEqual([9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => `servi ${n}`))
    expect(own.plans.every((p) => p.assignments.some((a) => a.personId === who.events.personId))).toBe(true)
    expect(mine((await read('attendance', '/history/plans')).plans)).toContain('sans eux')
  })

  it('indisponibilités : les anciennes avec l’historique du planning, pour qui affecte seulement', async () => {
    const count = (rows: HistoryData['unavailabilities']) => rows.filter((u) => u.personId === who.membre.personId).length
    for (const name of ['admin', 'planning', 'membre']) expect(count((await load(name)).unavailabilities), name).toBe(1)
    for (const name of ['admin', 'planning']) expect(count((await read(name, '/history/plans')).unavailabilities), name).toBe(2)
    for (const name of ['events', 'attendance', 'songs']) {
      expect(count((await load(name)).unavailabilities), name).toBe(0)
      expect(await read(name, '/history/plans'), name).not.toHaveProperty('unavailabilities')
    }
  })
})
