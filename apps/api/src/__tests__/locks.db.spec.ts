/**
 * Écritures au même instant contre une vraie base : l'ordre des verrous de common/locks.ts évite tout interblocage.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run locks.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import { setTimeout } from 'node:timers/promises'
import type { AuthUser } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { AnnouncementsService } from '../announcements/announcements.controller'
import { CalendarService } from '../calendar/calendar.controller'
import { RegistrationsService } from '../calendar/registrations.controller'
import { ResourcesService } from '../calendar/resources.controller'
import { GroupsService } from '../groups/groups.controller'
import { GroupMeetingsService } from '../groups/meetings.controller'
import { HeadcountsService } from '../headcounts/headcounts.controller'
import { FollowUpsService } from '../pathways/follow-ups.controller'
import { PathwaysService } from '../pathways/pathways.controller'
import { HouseholdsService } from '../people/households.controller'
import { MergeService } from '../people/merge.controller'
import { PeopleService } from '../people/people.controller'
import { PrismaService } from '../prisma/prisma.service'
import { ArrangementsService } from '../services/arrangements.controller'
import { OpenPositionsService } from '../services/open-positions.controller'
import { PlansService } from '../services/plans.controller'
import { PreferencesService } from '../services/preferences.controller'
import { SetupService } from '../services/setup.controller'
import { SongsService } from '../services/songs.controller'
import { YEAR } from './future'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const ROUNDS = 10
const admin: AuthUser = { id: randomUUID(), email: 'essai@exemple.fr', role: 'admin', personId: randomUUID() }
const KEEP = { firstName: 'kept', lastName: 'kept', gender: 'kept', email: 'kept', phone: 'kept', address: 'kept', city: 'kept', birthdate: 'kept', status: 'kept', joinedAt: 'kept', tags: 'kept', notes: 'kept' } as const

describe.skipIf(!url)('écritures au même instant, vraie base', () => {
  let prisma: PrismaService
  let registrations: RegistrationsService
  let merge: MergeService
  let people: PeopleService
  let groups: GroupsService
  let plans: PlansService
  let typeId: string

  const person = async (role?: 'admin') =>
    (await prisma.person.create({ data: { firstName: 'Test', lastName: RUN, gender: 'F', status: 'membre', tags: [], joinedAt: new Date('2026-01-01'), ...(role && { user: { create: { email: `${randomUUID()}@exemple.fr`, role, passwordHash: 'x' } } }) } })).id
  const plan = async (items: { personId?: string }[] = []) =>
    prisma.plan.create({
      data: { serviceTypeId: typeId, title: RUN, date: new Date(`${YEAR}-01-06T09:00:00Z`), items: { create: items.map((it, position) => ({ ...it, position, kind: 'item' as const, title: RUN, durationMin: 1 })) } },
      include: { items: true },
    })
  /** Runs them together. Refusals are expected (a fiche is gone…), a deadlock never is. */
  async function together(...writes: Promise<unknown>[]) {
    const errors = (await Promise.allSettled(writes)).flatMap((r) => (r.status === 'rejected' ? [String(r.reason)] : []))
    expect(errors.filter((e) => /deadlock|write conflict|expired transaction/i.test(e))).toEqual([])
  }

  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', url)
    prisma = new PrismaService()
    registrations = new RegistrationsService(prisma)
    merge = new MergeService(prisma, registrations)
    people = new PeopleService(prisma, registrations)
    groups = new GroupsService(prisma)
    plans = new PlansService(prisma, new OpenPositionsService(prisma))
    typeId = (await prisma.serviceType.create({ data: { name: RUN, defaultTime: '10:00', sortOrder: 999, template: [] } })).id
    await person('admin') // Deleting a fiche requires that an admin remains.
  })
  afterAll(async () => {
    await prisma.plan.deleteMany({ where: { title: RUN } })
    await prisma.serviceType.deleteMany({ where: { name: RUN } })
    await prisma.song.deleteMany({ where: { title: RUN } })
    await prisma.resource.deleteMany({ where: { name: RUN } })
    await prisma.announcement.deleteMany({ where: { title: RUN } })
    await prisma.pathway.deleteMany({ where: { name: { startsWith: RUN } } })
    await prisma.group.deleteMany({ where: { name: RUN } })
    await prisma.calendarEvent.deleteMany({ where: { title: RUN } })
    await prisma.person.deleteMany({ where: { lastName: RUN } })
    await prisma.$disconnect()
    vi.unstubAllEnvs()
  })

  it('fusion ou suppression d’une fiche, pendant que son déroulé et ses groupes changent', async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const [kept, absorbed] = [await person(), await person()]
      const { id: planId, items } = await plan([{ personId: absorbed }, { personId: absorbed }, { personId: kept }, { personId: absorbed }])
      const group = await prisma.group.create({ data: { name: RUN, category: 'maison', leaderId: absorbed, members: { create: [{ personId: absorbed }] } } })
      await together(
        i % 2 ? people.remove(admin, absorbed) : merge.merge(admin, kept, { absorbedId: absorbed, choices: KEEP }),
        ...items.map((it) => plans.updateItem(planId, it.id, { personId: kept })),
        groups.addMembers(admin, group.id, [kept, absorbed]),
        groups.update(admin, group.id, { leaderId: kept }),
      )
      expect(await prisma.person.count({ where: { id: absorbed } })).toBe(0)
    }
  })

  it('fusion pendant que les deux fiches sont affectées à la même célébration', async () => {
    const team = await prisma.team.create({ data: { name: RUN, tag: RUN, positions: ['a'], sortOrder: 999 } })
    try {
      for (let i = 0; i < ROUNDS; i++) {
        const [kept, absorbed] = [await person(), await person()]
        const { id: planId } = await plan()
        const post = { teamId: team.id, position: 'a' }
        await prisma.assignment.create({ data: { ...post, planId, personId: absorbed, status: 'pending' } })
        await together(merge.merge(admin, kept, { absorbedId: absorbed, choices: KEEP }), plans.assign(admin, planId, { ...post, personId: kept }))
        expect(await prisma.assignment.findMany({ where: { planId }, select: { personId: true } })).toEqual([{ personId: kept }])
      }
    } finally {
      await prisma.team.delete({ where: { id: team.id } })
    }
  })

  const event = () => prisma.calendarEvent.create({ data: { title: RUN, category: 'communaute', start: new Date(`${YEAR}-01-06T09:00:00Z`), durationMin: 60, checkInEnabled: false, registrationEnabled: true, capacity: 2, maxPerSignup: 2 } })
  const signUp = (eventId: string, personId: string, seats = 1) => registrations.register(admin, eventId, { personId, seats })
  const statuses = async (eventId: string) => (await prisma.registration.findMany({ where: { eventId }, orderBy: { createdAt: 'asc' } })).map((r) => [r.personId, r.status])

  it('supprimer une fiche donne ses places à la liste d’attente, dans l’ordre, pour chaque événement', async () => {
    const [leaving, a, b, c] = [await person(), await person(), await person(), await person()]
    const [first, second] = [await event(), await event()]
    for (const { id } of [first, second]) await signUp(id, leaving, 2)
    for (const id of [a, b, c]) await signUp(first.id, id)
    await signUp(second.id, c, 2)
    expect(await statuses(first.id)).toEqual([[leaving, 'confirmed'], [a, 'waitlist'], [b, 'waitlist'], [c, 'waitlist']])
    await people.remove(admin, leaving)
    expect(await statuses(first.id)).toEqual([[a, 'confirmed'], [b, 'confirmed'], [c, 'waitlist']])
    expect(await statuses(second.id)).toEqual([[c, 'confirmed']])
  })

  it('fiches supprimées ou fusionnées pendant des inscriptions : ni interblocage, ni place libre avec des gens en attente', async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const [x, y, kept, waiting] = [await person(), await person(), await person(), await person()]
      const [e1, e2] = [(await event()).id, (await event()).id]
      for (const e of [e1, e2]) for (const id of [x, y, waiting]) await signUp(e, id)
      const [late1, late2] = [await person(), await person()]
      await together(
        people.remove(admin, x),
        i % 2 ? people.remove(admin, y) : merge.merge(admin, kept, { absorbedId: y, choices: KEEP }),
        signUp(e1, late1),
        signUp(e2, late1),
        signUp(e2, late2),
        signUp(e1, kept),
        people.remove(admin, late2),
      )
      for (const e of [e1, e2]) {
        const rows = await prisma.registration.findMany({ where: { eventId: e } })
        const seats = rows.filter((r) => r.status === 'confirmed').length
        expect(seats).toBeLessThanOrEqual(2)
        if (rows.some((r) => r.status === 'waitlist')) expect(seats).toBe(2)
      }
    }
  })

  it('préférences enregistrées pendant une fusion ou une suppression de la fiche : rien d’orphelin, un doublon ne bloque pas', async () => {
    const preferences = new PreferencesService(prisma)
    for (let i = 0; i < ROUNDS; i++) {
      const [kept, absorbed] = [await person(), await person()]
      const save = (id: string, maxPerMonth: number) => preferences.save(admin, id, { maxPerMonth, serviceTypeIds: [typeId] })
      await save(absorbed, 1)
      await together(
        i % 2 ? people.remove(admin, absorbed) : merge.merge(admin, kept, { absorbedId: absorbed, choices: KEEP }),
        save(absorbed, 2),
        save(kept, 3),
        save(absorbed, 4),
      )
      expect(await prisma.servicePreference.count({ where: { personId: absorbed } })).toBe(0)
      expect(await prisma.servicePreference.count({ where: { personId: kept } })).toBe(1)
    }
  })

  it('type supprimé pendant que des préférences qui le citent sont enregistrées ou fusionnées', async () => {
    const [preferences, setup] = [new PreferencesService(prisma), new SetupService(prisma)]
    for (const merged of [false, true]) {
      // Whichever type the database looks at first.
      for (const waitsFirst of [0, 1]) {
        const types = await Promise.all([0, 1].map((n) => prisma.serviceType.create({ data: { name: `${RUN} préféré ${n}`, defaultTime: '10:00', sortOrder: 999, template: [] } })))
        const typeIds = types.map((t) => t.id)
        const [kept, absorbed] = [await person(), await person()]
        for (const id of merged ? [kept, absorbed] : [kept]) await preferences.save(admin, id, { serviceTypeIds: typeIds })
        let writes: Promise<unknown>[] = []
        // Stops the preference half-way, on the other type, long enough for the deletion to start.
        await prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT "id" FROM "service_types" WHERE "id" = ${typeIds[waitsFirst]} FOR UPDATE`
          writes = [merged ? merge.merge(admin, kept, { absorbedId: absorbed, choices: KEEP }) : preferences.save(admin, kept, { serviceTypeIds: typeIds, maxPerMonth: 2 })]
          await setTimeout(200)
          writes.push(setup.removeType(typeIds[1 - waitsFirst], { confirmedLoss: merged ? 2 : 1 }))
          await setTimeout(200)
        })
        try {
          await together(...writes)
        } finally {
          await prisma.serviceType.deleteMany({ where: { id: { in: typeIds } } })
        }
      }
    }
  })

  it('foyer rejoint pendant la suppression de la fiche : jamais de foyer vide', async () => {
    const households = new HouseholdsService(prisma)
    try {
      for (let i = 0; i < ROUNDS * 3; i++) {
        const [leaving, other] = [await person(), await person()]
        const member = (personId: string) => ({ personId, role: 'adulte' as const })
        const { id } = await households.create(admin, { name: RUN, members: [member(other)] })
        await together(
          people.remove(admin, leaving),
          i % 2 ? households.create(admin, { name: RUN, members: [member(leaving)] }) : households.addMembers(id, { members: [member(leaving)] }),
          households.removeMember(id, other),
        )
        expect(await prisma.household.count({ where: { name: RUN, members: { none: {} } } })).toBe(0)
      }
    } finally {
      await prisma.household.deleteMany({ where: { name: RUN } })
    }
  })

  it('quitter un groupe pendant qu’on répond à ses rencontres : aucune réponse ne reste', async () => {
    const meetings = new GroupMeetingsService(prisma)
    for (let i = 0; i < ROUNDS; i++) {
      const member: AuthUser = { ...admin, role: 'member', personId: await person() }
      const start = new Date(`${YEAR}-01-06T09:00:00Z`)
      const { id, meetings: rows } = await prisma.group.create({
        data: { name: RUN, category: 'maison', members: { create: { personId: member.personId } }, meetings: { create: Array.from({ length: 4 }, () => ({ start, end: new Date(`${YEAR}-01-06T10:00:00Z`) })) } },
        include: { meetings: true },
      })
      await together(...rows.map((m) => meetings.respond(member, id, m.id, 'yes')), groups.removeMember(member, id, member.personId))
      expect(await prisma.groupMeetingResponse.count({ where: { personId: member.personId } })).toBe(0)
    }
  })

  it('déroulé changé par plusieurs personnes : aucune place en double', async () => {
    const { id: planId, items } = await plan(Array.from({ length: 10 }, () => ({})))
    await together(...items.slice(0, 6).map((it, i) => plans.moveItem(planId, it.id, { direction: i % 2 ? 1 : -1 })), plans.removeItem(planId, items[8].id), plans.addItem(admin, planId, { kind: 'item', title: RUN, durationMin: 1 }))
    const places = await prisma.planItem.findMany({ where: { planId }, orderBy: { position: 'asc' }, select: { position: true } })
    expect(places.map((p) => p.position)).toEqual([...Array(10).keys()])
  })

  it('événement modifié pendant des inscriptions, un comptage et la suppression d’une salle, d’une fiche ou de l’événement', async () => {
    const calendar = new CalendarService(prisma, registrations)
    const resources = new ResourcesService(prisma)
    const headcounts = new HeadcountsService(prisma)
    for (let i = 0; i < ROUNDS; i++) {
      const [first, second, leaving, late] = [await person(), await person(), await person(), await person()]
      const { id } = await event()
      await prisma.calendarEvent.update({ where: { id }, data: { start: new Date('2026-01-06T09:00:00Z') } })
      const room = await prisma.resource.create({ data: { name: RUN, kind: 'room' } })
      const other = await prisma.resource.create({ data: { name: RUN, kind: 'room' } })
      for (const p of [first, leaving, second]) await signUp(id, p)
      const { id: signedUp } = await prisma.registration.findFirstOrThrow({ where: { eventId: id, personId: first } })
      const settings = { maxPerSignup: 2, question: '' }
      const gone = i % 3 === 2
      await together(
        calendar.updateEvent(id, { start: '2026-01-07T09:00:00.000Z', durationMin: 90, previous: { start: '2026-01-06T09:00:00.000Z', durationMin: 60 } }),
        calendar.updateEvent(id, { bookings: [{ resourceId: room.id, quantity: 1 }, { resourceId: other.id, quantity: 1 }], previous: { bookings: [] } }),
        calendar.updateEvent(id, { registration: { ...settings, capacity: 3 }, previous: { registration: { ...settings, capacity: 2 } } }),
        signUp(id, late),
        registrations.cancel(admin, signedUp),
        people.remove(admin, leaving),
        resources.remove(room.id),
        headcounts.create(admin, { eventId: id, total: 3 }),
        ...(gone ? [calendar.removeEvent(admin, id)] : []),
      )
      const rows = await prisma.registration.findMany({ where: { eventId: id } })
      if (gone) expect(rows).toEqual([])
      // Three seats, two people left: nobody waits.
      else expect(rows.map((r) => [r.personId, r.status]).sort()).toEqual([[second, 'confirmed'], [late, 'confirmed']].sort())
    }
  })

  it('célébration et déroulé modifiés pendant des affectations et des suppressions (fiche, chant, arrangement, plan)', async () => {
    const [songs, arrangements] = [new SongsService(prisma), new ArrangementsService(prisma)]
    const team = await prisma.team.create({ data: { name: RUN, tag: RUN, positions: ['a'], sortOrder: 999 } })
    try {
      for (let i = 0; i < ROUNDS * 6; i++) {
        const [leaving, staying] = [await person(), await person()]
        const song = await prisma.song.create({ data: { title: RUN, author: '', ccli: '', arrangements: { create: [{ name: 'A', key: 'Do', position: 0 }, { name: 'B', key: 'Ré', position: 1 }] } }, include: { arrangements: { orderBy: { position: 'asc' } } } })
        const { id: planId, items } = await plan([{ personId: leaving }, {}, {}, {}, {}])
        await prisma.planItem.updateMany({ where: { id: { in: items.slice(1).map((it) => it.id) } }, data: { kind: 'song', songId: song.id } })
        const { id: assigned } = (await plans.assign(admin, planId, { teamId: team.id, position: 'a', personId: leaving })).assignments[0]
        const played = { kind: 'song' as const, songId: song.id }
        await together(
          plans.update(planId, { date: `${YEAR}-01-13T09:00:00.000Z`, previous: { date: `${YEAR}-01-06T09:00:00.000Z` } }),
          ...items.slice(1).map((it, n) => plans.updateItem(planId, it.id, { ...played, arrangementId: song.arrangements[n % 2].id, previous: { ...played, arrangementId: null } })),
          plans.updateItem(planId, items[0].id, { personId: staying, previous: { personId: leaving } }),
          plans.setStatus(admin, planId, assigned, 'confirmed'),
          plans.assign(admin, planId, { teamId: team.id, position: 'a', personId: staying }),
          people.remove(admin, leaving),
          ...[
            () => [songs.remove(song.id)],
            () => [arrangements.remove(song.id, song.arrangements[1].id)],
            () => [plans.remove(admin, planId), plans.moveItem(planId, items[2].id, { direction: -1 }), plans.removeItem(planId, items[4].id)],
          ][i % 3](),
        )
      }
    } finally {
      await prisma.team.delete({ where: { id: team.id } })
    }
  })

  it('chant ou arrangement supprimé pendant que les célébrations qui le jouent sont supprimées ou réordonnées', async () => {
    const [songs, arrangements] = [new SongsService(prisma), new ArrangementsService(prisma)]
    for (let i = 0; i < ROUNDS * 3; i++) {
      const song = await prisma.song.create({ data: { title: RUN, author: '', ccli: '', arrangements: { create: [{ name: 'A', key: 'Do', position: 0 }, { name: 'B', key: 'Ré', position: 1 }] } }, include: { arrangements: { orderBy: { position: 'asc' } } } })
      const [first, second] = [await plan(Array.from({ length: 6 }, () => ({}))), await plan(Array.from({ length: 6 }, () => ({})))]
      const played = [...first.items, ...second.items].map((it) => it.id)
      await prisma.planItem.updateMany({ where: { id: { in: played } }, data: { kind: 'song', songId: song.id, arrangementId: song.arrangements[1].id } })
      await together(
        arrangements.remove(song.id, song.arrangements[1].id),
        ...(i % 2 ? [songs.remove(song.id)] : []),
        plans.remove(admin, first.id),
        plans.moveItem(second.id, second.items[5].id, { direction: -1 }),
        plans.moveItem(second.id, second.items[1].id, { direction: 1 }),
        plans.removeItem(second.id, second.items[0].id),
        plans.updateItem(second.id, second.items[3].id, { kind: 'song', songId: song.id, arrangementId: song.arrangements[0].id }),
      )
      const left = await prisma.planItem.findMany({ where: { planId: second.id } })
      expect(left.map((it) => it.position).sort()).toEqual([0, 1, 2, 3, 4])
      if (i % 2) expect(left.filter((it) => it.songId || it.arrangementId)).toEqual([])
    }
  })

  it('équipe ou type supprimé pendant que leurs liens changent des deux côtés', async () => {
    const setup = new SetupService(prisma)
    for (let i = 0; i < ROUNDS * 3; i++) {
      const types = await Promise.all([0, 1].map((n) => prisma.serviceType.create({ data: { name: `${RUN} ${i} ${n}`, defaultTime: '10:00', sortOrder: 999, template: [] } })))
      const typeIds = types.map((t) => t.id)
      const teams = await Promise.all([0, 1, 2].map((n) => prisma.team.create({ data: { name: `${RUN} ${n}`, tag: `${RUN} ${n}`, positions: ['a'], sortOrder: 999, serviceTypes: { connect: typeIds.map((id) => ({ id })) } } })))
      const teamIds = teams.map((t) => t.id)
      try {
        await together(
          setup.updateType(typeIds[0], { teamIds: [teamIds[1]] }),
          setup.updateType(typeIds[1], { teamIds: [teamIds[2]] }),
          setup.updateTeam(admin, teamIds[1], { serviceTypeIds: [typeIds[1]] }),
          setup.removeTeam(admin, teamIds[0], {}),
          setup.removeTeam(admin, teamIds[2], {}),
          setup.removeType(typeIds[0], {}),
        )
      } finally {
        await prisma.team.deleteMany({ where: { id: { in: teamIds } } })
        await prisma.serviceType.deleteMany({ where: { id: { in: typeIds } } })
      }
    }
  })

  it('rencontre déplacée pendant des réponses et des suppressions : aucune réponse donnée pour l’ancien jour', async () => {
    const meetings = new GroupMeetingsService(prisma)
    for (let i = 0; i < ROUNDS; i++) {
      const members = await Promise.all([person(), person(), person(), person()])
      const old = { date: `${YEAR}-01-06`, startTime: '19:00', endTime: '21:00' }
      const group = await prisma.group.create({ data: { name: RUN, category: 'maison', members: { create: members.map((personId) => ({ personId })) } } })
      const [{ id }] = await meetings.create(admin, group.id, old)
      const answer = (personId: string) => meetings.respond({ ...admin, role: 'member', personId }, group.id, id, 'yes')
      const given: { date: string; personId: string }[] = []
      await together(
        ...members.map(async (personId) => given.push({ personId, date: (await answer(personId)).date })),
        meetings.update(admin, group.id, id, { ...old, date: `${YEAR}-01-08`, previous: old }),
        people.remove(admin, members[0]),
        groups.update(admin, group.id, { leaderId: members[1] }),
        ...(i % 3 === 2 ? [meetings.remove(admin, group.id, id)] : []),
      )
      const kept = (await prisma.groupMeetingResponse.findMany({ where: { meetingId: id } })).map((r) => r.personId)
      for (const personId of kept) expect(given.find((g) => g.personId === personId)?.date).toBe(`${YEAR}-01-08`)
    }
  })

  it('annonce, comptage et parcours modifiés pendant la suppression de ce qui y touche', async () => {
    const [announcements, headcounts, calendar, pathways, followUps] = [new AnnouncementsService(prisma), new HeadcountsService(prisma), new CalendarService(prisma, registrations), new PathwaysService(prisma), new FollowUpsService(prisma)]
    for (let i = 0; i < ROUNDS; i++) {
      const [author, kept] = [await person(), await person()]
      const { id } = await prisma.announcement.create({ data: { title: RUN, body: 'Texte', contact: 'c', startDate: new Date(`${YEAR}-01-01`), endDate: new Date(`${YEAR}-01-02`), channels: ['portail'], authorId: author } })
      const counted = await prisma.calendarEvent.create({ data: { title: RUN, category: 'communaute', start: new Date('2026-01-06T09:00:00Z'), durationMin: 60, checkInEnabled: false, headcount: { create: { total: 3 } } }, include: { headcount: true } })
      const pathway = await pathways.create(admin, { name: `${RUN} ${i}`, steps: [{ name: 'Un' }, { name: 'Deux' }] })
      const followUp = await followUps.place(admin, pathway.id, { personId: author, stepId: pathway.steps[0].id })
      await together(
        announcements.update({ ...admin, role: 'member', personId: author }, id, { body: 'Autre', previous: { body: 'Texte' } }),
        announcements.update(admin, id, { location: 'Salle', previous: { location: '' } }),
        announcements.review(id, { status: 'accepted' }),
        headcounts.update(counted.headcount!.id, { total: 4, previous: { total: 3, adults: null, children: null } }),
        ...(i % 2 ? [calendar.removeEvent(admin, counted.id)] : [calendar.updateEvent(counted.id, { title: RUN, durationMin: 30 })]),
        pathways.update(pathway.id, { name: `${RUN} ${i} b`, previous: { name: pathway.name } }),
        pathways.update(pathway.id, { steps: [pathway.steps[1]], removedSteps: [{ stepId: pathway.steps[0].id, toStepId: pathway.steps[1].id }], previous: { steps: pathway.steps } }),
        followUps.move(followUp.id, { fromStepId: pathway.steps[0].id, stepId: pathway.steps[1].id }),
        i % 3 ? people.remove(admin, author) : merge.merge(admin, kept, { absorbedId: author, choices: KEEP }),
      )
    }
  })
})
