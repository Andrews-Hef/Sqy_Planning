/**
 * L'historique lu page par page par un admin (GET /history/…), contre une vraie base : exactement les lignes que
 * /bootstrap envoyait en entier, donc les mêmes totaux. Ignoré sans TEST_DATABASE_URL (la CI n'a pas de base).
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run history.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { AuthUser, BootstrapData, HistoryData, HistoryScope } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MEETING_INCLUDE, toCheckIn, toDonation, toGroupMeetingFor, toGroupMessage } from '../common/mappers'
import { startApi, type Who } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const DAY = 86_400_000

describe.skipIf(!url)('GET /history, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  let other: string
  let gifts: string[] = []
  const groups = { ours: randomUUID(), theirs: randomUUID() }
  const event = randomUUID()
  const read = async (scope: HistoryScope) => (await api.call<Partial<HistoryData>>('admin', 'GET', `/history/${scope}`)).data
  const load = async (who: Who) => (await api.call<BootstrapData>(who, 'GET', '/bootstrap')).data
  const byId = <T extends { id: string }>(rows: T[] = []) => [...rows].sort((a, b) => a.id.localeCompare(b.id))
  /** As JSON carries it: without the undefined fields. */
  const sent = <T>(value: T) => JSON.parse(JSON.stringify(value)) as T

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    other = await api.newPerson('autre')
    const { admin, member } = api.ids
    const ago = (days: number) => new Date(Date.now() - days * DAY)
    for (const [id, people] of [[groups.ours, [admin, member]], [groups.theirs, [other]]] as const) {
      await api.prisma.group.create({ data: { id, name: RUN, category: 'maison', members: { create: people.map((personId) => ({ personId })) } } })
      await api.prisma.groupMessage.createMany({ data: [1500, 700, 1].map((d) => ({ groupId: id, personId: people[0], text: `il y a ${d} jours`, sentAt: ago(d) })) })
      for (const d of [1500, 700, -7]) {
        await api.prisma.groupMeeting.create({ data: { groupId: id, start: ago(d), end: new Date(ago(d).getTime() + 3_600_000), responses: { create: people.map((personId) => ({ personId, answer: 'yes' as const })) } } })
      }
    }
    const events = [event, randomUUID()]
    await api.prisma.checkIn.createMany({ data: events.flatMap((eventId, i) => [admin, member, other].map((personId) => ({ personId, eventId, eventName: RUN, date: ago(1500 - i) }))) })
    const given = await api.prisma.donation.createManyAndReturn({
      select: { id: true },
      data: [admin, member, other, null].flatMap((personId) => [1500, 400, 2].map((d) => ({ personId, amount: 10.25 + d, fund: 'missions' as const, method: 'cheque' as const, date: ago(d) }))),
    })
    gifts = given.map((d) => d.id)
  })
  afterAll(async () => {
    await api.prisma.donation.deleteMany({ where: { id: { in: gifts } } })
    await api.prisma.group.deleteMany({ where: { name: RUN } })
    await api.stop()
  })

  it('dons : tous, du plus récent au plus ancien, au centime près', async () => {
    const { donations = [] } = await read('donations')
    const all = (await api.prisma.donation.findMany({ orderBy: { date: 'desc' } })).map(toDonation)
    expect(byId(donations)).toEqual(byId(sent(all)))
    expect(donations.map((d) => d.date)).toEqual(all.map((d) => d.date))
    expect(donations.filter((d) => d.personId === other).map((d) => d.amount)).toEqual([12.25, 410.25, 1510.25])
  })

  it('présences : toutes celles d’un événement, toutes celles d’une personne', async () => {
    const all = (await api.prisma.checkIn.findMany()).map(toCheckIn)
    expect(byId((await read(`events/${event}`)).checkIns)).toEqual(byId(sent(all.filter((c) => c.eventId === event))))
    expect((await read(`events/${event}`)).checkIns).toHaveLength(3)
    expect(byId((await read(`people/${other}`)).checkIns)).toEqual(byId(sent(all.filter((c) => c.personId === other))))
    expect((await read(`people/${other}`)).checkIns).toHaveLength(2)
  })

  it('groupe : toute la discussion et toutes les rencontres, avec les noms', async () => {
    const user = { role: 'admin', personId: api.ids.admin } as AuthUser
    const messages = (await api.prisma.groupMessage.findMany({ orderBy: { sentAt: 'asc' } })).filter((m) => m.groupId === groups.theirs)
    const meetings = (await api.prisma.groupMeeting.findMany({ include: MEETING_INCLUDE, orderBy: { start: 'asc' } })).filter((m) => m.groupId === groups.theirs)
    expect(messages).toHaveLength(3)
    expect(await read(`groups/${groups.theirs}`)).toEqual(sent({ groupMessages: messages.map(toGroupMessage), groupMeetings: meetings.map(toGroupMeetingFor(user)) }))
    expect(meetings.map(toGroupMeetingFor(user))[0].responses).toEqual([{ personId: other, answer: 'yes' }])
  })

  it('un identifiant inconnu rend une liste vide', async () => {
    expect(await read(`groups/${randomUUID()}`)).toEqual({ groupMessages: [], groupMeetings: [] })
    expect(await read(`events/${randomUUID()}`)).toEqual({ checkIns: [] })
  })

  it('un membre n’y a pas accès, même pour lui-même', async () => {
    for (const scope of ['donations', `events/${event}`, `people/${api.ids.member}`, `groups/${groups.ours}`]) expect((await api.call('member', 'GET', `/history/${scope}`)).status).toBe(403)
  })

  it('/bootstrap : chacun, admin compris, y reçoit sa part seulement, en entier', async () => {
    for (const who of ['admin', 'member'] as const) {
      const data = await load(who)
      const me = api.ids[who]
      expect(data.checkIns.map((c) => c.personId)).toEqual([me, me])
      expect(data.donations.map((d) => d.personId)).toEqual([me, me, me])
      expect(data.groupMessages.map((m) => m.groupId)).toEqual(Array(3).fill(groups.ours))
      expect(data.groupMeetings.map((m) => m.groupId)).toEqual(Array(3).fill(groups.ours))
    }
  })

  it('/bootstrap : le nombre de messages de chaque groupe, pour un admin seulement', async () => {
    const counts = (await load('admin')).messageCounts
    expect(counts?.find((c) => c.groupId === groups.theirs)).toEqual({ groupId: groups.theirs, messages: 3 })
    expect(await load('member')).not.toHaveProperty('messageCounts')
  })
})
