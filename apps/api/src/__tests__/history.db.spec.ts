/**
 * L'historique lu page par page par un admin (GET /history/…), contre une vraie base : exactement les lignes que
 * /bootstrap envoyait en entier, donc les mêmes totaux. Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run history.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { AuthUser, BootstrapData, GroupMessage, HistoryData, HistoryScope } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MEETING_INCLUDE, PLAN_INCLUDE, toCheckIn, toDonation, toGroupMeetingFor, toGroupMessage, toPlan, toRegistration } from '../common/mappers'
import { zonedInstant } from '../groups/rules'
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
  const otherEvent = randomUUID()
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
    const events = [event, otherEvent]
    await api.prisma.calendarEvent.createMany({ data: events.map((id) => ({ id, title: RUN, category: 'communaute' as const, start: ago(700), durationMin: 60, registrationEnabled: true, capacity: 5, maxPerSignup: 5 })) })
    await api.prisma.registration.createMany({ data: [
      { eventId: event, personId: member, seats: 3, answer: 'Liste d’attente', status: 'waitlist', createdAt: ago(720) },
      { eventId: event, personId: admin, seats: 2, answer: 'Réponse de l’admin', status: 'confirmed', createdAt: ago(750) },
      { eventId: event, personId: other, seats: 3, answer: 'Réponse de l’autre', status: 'confirmed', createdAt: ago(730) },
      { eventId: otherEvent, personId: admin, seats: 4, answer: 'Autre événement', status: 'confirmed', createdAt: ago(740) },
      { eventId: otherEvent, personId: member, seats: 1, answer: '', status: 'confirmed', createdAt: ago(735) },
    ] })
    await api.prisma.checkIn.createMany({ data: events.flatMap((eventId, i) => [admin, member, other].map((personId) => ({ personId, eventId, eventName: RUN, date: ago(1500 - i) }))) })
    const given = await api.prisma.donation.createManyAndReturn({
      select: { id: true },
      data: [admin, member, other, null].flatMap((personId) => [1500, 400, 2].map((d) => ({ personId, amount: 10.25 + d, fund: 'missions' as const, method: 'cheque' as const, date: ago(d) }))),
    })
    gifts = given.map((d) => d.id)
    const { id: serviceTypeId } = await api.prisma.serviceType.create({ data: { name: RUN, defaultTime: '10:00', sortOrder: 999, template: [] } })
    const { id: teamId } = await api.prisma.team.create({ data: { name: RUN, tag: RUN, positions: ['a'], sortOrder: 999 } })
    // Two at the same time, as every year at Christmas.
    for (const [i, d] of [1500, 1500, 700, 100, 1, -7].entries()) {
      const items = { create: [1, 0].map((position) => ({ position, kind: 'item' as const, title: `moment ${position}`, durationMin: 5 })) }
      const assignments = { create: (i % 2 ? [member, other] : [other]).map((personId) => ({ personId, teamId, position: 'a', status: i === 2 ? ('declined' as const) : ('confirmed' as const) })) }
      await api.prisma.plan.create({ data: { serviceTypeId, title: RUN, date: new Date(ago(d).setMilliseconds(0)), items, assignments } })
    }
  })
  afterAll(async () => {
    await api.prisma.donation.deleteMany({ where: { id: { in: gifts } } })
    await api.prisma.group.deleteMany({ where: { name: RUN } })
    await api.prisma.calendarEvent.deleteMany({ where: { id: { in: [event, otherEvent] } } })
    await api.prisma.plan.deleteMany({ where: { title: RUN } })
    await api.prisma.team.deleteMany({ where: { name: RUN } })
    await api.prisma.serviceType.deleteMany({ where: { name: RUN } })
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

  it('inscriptions : toutes celles de l’événement demandé, dans l’ordre d’inscription', async () => {
    const all = (await api.prisma.registration.findMany({ orderBy: { createdAt: 'asc' } })).map(toRegistration)
    const { registrations } = await read(`events/${event}`)
    expect(registrations).toEqual(sent(all.filter((r) => r.eventId === event)))
    expect(registrations).toMatchObject([
      { personId: api.ids.admin, seats: 2, answer: 'Réponse de l’admin', status: 'confirmed' },
      { personId: other, seats: 3, answer: 'Réponse de l’autre', status: 'confirmed' },
      { personId: api.ids.member, seats: 3, answer: 'Liste d’attente', status: 'waitlist' },
    ])
    const next = await read(`events/${otherEvent}`)
    expect(next.registrations).toEqual(sent(all.filter((r) => r.eventId === otherEvent)))
    expect(next.registrations).toHaveLength(2)
  })

  it('groupe : toute la discussion et toutes les rencontres, avec les noms', async () => {
    const user = { role: 'admin', personId: api.ids.admin } as AuthUser
    const messages = (await api.prisma.groupMessage.findMany({ orderBy: [{ sentAt: 'asc' }, { id: 'asc' }] })).filter((m) => m.groupId === groups.theirs)
    const meetings = (await api.prisma.groupMeeting.findMany({ include: MEETING_INCLUDE, orderBy: { start: 'asc' } })).filter((m) => m.groupId === groups.theirs)
    expect(messages).toHaveLength(3)
    expect(await read(`groups/${groups.theirs}`)).toEqual(sent({ groupMessages: messages.map(toGroupMessage), groupMeetings: meetings.map(toGroupMeetingFor(user)) }))
    expect(meetings.map(toGroupMeetingFor(user))[0].responses).toEqual([{ personId: other, answer: 'yes' }])
  })

  it('cultes : tous, dans l’ordre, avec déroulé et affectations ; ceux de /bootstrap en sont, sans trou depuis plansSince', async () => {
    const all = sent((await api.prisma.plan.findMany({ include: PLAN_INCLUDE, orderBy: [{ date: 'asc' }, { id: 'asc' }] })).map(toPlan))
    expect((await read('plans')).plans).toEqual(all)
    expect(all.filter((p) => p.title === RUN).map((p) => [p.items.length, p.assignments.length])).toEqual(expect.arrayContaining([[2, 1], [2, 2]]))
    const { plans, plansSince } = await load('admin')
    const since = zonedInstant(plansSince!, '00:00').toISOString()
    const served = all.filter((p) => new Date(p.date) < new Date() && p.assignments.some((a) => a.personId === api.ids.admin)).slice(-6)
    expect(plans).toEqual(all.filter((p) => p.date >= since || served.some((x) => x.id === p.id)))
    expect(plans.length).toBeLessThan(all.length)
    expect((await read(`people/${other}`)).plans).toEqual(all.filter((p) => p.title === RUN))
    expect((await read(`people/${api.ids.member}`)).plans).toHaveLength(3)
  })

  it('un identifiant inconnu rend une liste vide', async () => {
    expect(await read(`groups/${randomUUID()}`)).toEqual({ groupMessages: [], groupMeetings: [] })
    expect(await read(`events/${randomUUID()}`)).toEqual({ events: [], checkIns: [], registrations: [], allocations: [] })
    expect(await read(`people/${randomUUID()}`)).toEqual({ checkIns: [], plans: [], pathwayFollowUps: [] })
  })

  it('un membre n’y a pas accès, même pour lui-même', async () => {
    for (const scope of ['donations', 'plans', 'events', `events/${event}`, `people/${api.ids.member}`, `groups/${groups.ours}`]) expect((await api.call('member', 'GET', `/history/${scope}`)).status).toBe(403)
  })

  it('/bootstrap : chacun, admin compris, reçoit sa part et le dernier message de ses groupes', async () => {
    for (const who of ['admin', 'member'] as const) {
      const data = await load(who)
      const me = api.ids[who]
      // Nothing shows them without GET /history: see bootstrap-recent.db.spec.ts for the events and sign-ups given.
      expect(data.checkIns).toEqual([])
      expect(data.registrations).toEqual([])
      expect(data.donations.map((d) => d.personId)).toEqual([me, me, me])
      const latest = await api.prisma.groupMessage.findFirstOrThrow({ where: { groupId: groups.ours }, orderBy: [{ sentAt: 'desc' }, { id: 'desc' }] })
      expect(data.groupMessages).toEqual(sent([toGroupMessage(latest)]))
      expect(data.groupMeetings.map((m) => m.groupId)).toEqual([groups.ours])
    }
  })

  it('discussion du portail : ordre, égalités, isolement et départ du groupe', async () => {
    const visible = randomUUID()
    const secret = randomUUID()
    const messageIds = [randomUUID(), randomUUID(), randomUUID()].sort()
    const readMessages = (who: Who, id: string) => api.call<{ groupMessages: GroupMessage[] }>(who, 'GET', `/groups/${id}/messages`)
    try {
      await api.prisma.group.create({ data: { id: visible, name: RUN, category: 'maison', access: 'open', members: { create: [{ personId: api.ids.member }, { personId: other }] } } })
      await api.prisma.group.create({ data: { id: secret, name: RUN, category: 'maison', access: 'confidential', members: { create: [{ personId: other }] } } })
      const at = new Date('2024-01-02T10:00:00.000Z')
      await api.prisma.groupMessage.createMany({ data: [
        { id: messageIds[2], groupId: visible, personId: other, text: 'dernier', sentAt: at },
        { id: messageIds[0], groupId: visible, personId: other, text: 'ancien', sentAt: new Date(at.getTime() - 1000) },
        { id: messageIds[1], groupId: visible, personId: other, text: 'avant-dernier', sentAt: at },
        { groupId: secret, personId: other, text: 'confidentiel', sentAt: at },
      ] })
      const expected = sent((await api.prisma.groupMessage.findMany({ where: { groupId: visible }, orderBy: [{ sentAt: 'asc' }, { id: 'asc' }] })).map(toGroupMessage))
      expect(expected.map((m) => m.id)).toEqual(messageIds)
      const result = await readMessages('member', visible)
      expect(result.status).toBe(200)
      expect(result.data).toEqual({ groupMessages: expected, groupMeetings: [] })
      const bootstrap = await load('member')
      expect(bootstrap.groupMessages.filter((m) => m.groupId === visible)).toEqual([expected[2]])
      // Even an admin must belong to the group to read its messages through the portal.
      expect((await readMessages('admin', visible)).data).toEqual({ groupMessages: [], groupMeetings: [] })
      expect((await readMessages('member', secret)).status).toBe(404)
      expect((await readMessages('member', randomUUID())).status).toBe(404)
      await api.prisma.groupMember.create({ data: { groupId: secret, personId: api.ids.member } })
      const previews = (await load('member')).groupMessages
      expect(previews.map((m) => m.groupId).sort()).toEqual([groups.ours, visible, secret].sort())
      expect((await readMessages('member', secret)).data.groupMessages).toMatchObject([{ groupId: secret, text: 'confidentiel' }])
      expect((await api.call('member', 'DELETE', `/groups/${secret}/members/${api.ids.member}`)).status).toBe(204)
      expect((await readMessages('member', secret)).status).toBe(404)
      expect((await load('member')).groupMessages.some((m) => m.groupId === secret)).toBe(false)
      await api.prisma.groupMember.create({ data: { groupId: visible, personId: api.ids.admin } })
      expect((await load('admin')).groupMessages.filter((m) => m.groupId === visible)).toEqual([expected[2]])
      expect((await readMessages('admin', visible)).data).toEqual({ groupMessages: expected, groupMeetings: [] })
      const departure = await api.call('member', 'DELETE', `/groups/${visible}/members/${api.ids.member}`)
      expect(departure.status).toBe(204)
      expect((await readMessages('member', visible)).data).toEqual({ groupMessages: [], groupMeetings: [] })
      expect((await load('member')).groupMessages.some((m) => m.groupId === visible)).toBe(false)
    } finally {
      await api.prisma.group.deleteMany({ where: { id: { in: [visible, secret] } } })
    }
  })

  it('le total des places confirmées et en attente reste global, dans la liste entière comme pour un seul événement', async () => {
    for (const scope of ['events', `events/${event}`] as const) {
      const { events = [] } = await read(scope)
      expect(events.find((e) => e.id === event)?.registration).toMatchObject({ confirmedSeats: 5, waitlistSeats: 3 })
      if (scope === 'events') expect(events.find((e) => e.id === otherEvent)?.registration).toMatchObject({ confirmedSeats: 5, waitlistSeats: 0 })
      else expect(events).toHaveLength(1)
    }
  })

  it('/bootstrap : le nombre de messages de chaque groupe, pour un admin seulement', async () => {
    const counts = (await load('admin')).messageCounts
    expect(counts?.find((c) => c.groupId === groups.theirs)).toEqual({ groupId: groups.theirs, messages: 3 })
    expect(await load('member')).not.toHaveProperty('messageCounts')
  })
})
