/**
 * Écritures au même instant contre une vraie base : l'ordre des verrous de common/locks.ts évite tout interblocage.
 * Ignoré sans TEST_DATABASE_URL (la CI n'a pas de base). La base doit être migrée ; ce que le test crée est effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run locks.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { AuthUser } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { RegistrationsService } from '../calendar/registrations.controller'
import { GroupsService } from '../groups/groups.controller'
import { GroupMeetingsService } from '../groups/meetings.controller'
import { HouseholdsService } from '../people/households.controller'
import { MergeService } from '../people/merge.controller'
import { PeopleService } from '../people/people.controller'
import { PrismaService } from '../prisma/prisma.service'
import { OpenPositionsService } from '../services/open-positions.controller'
import { PlansService } from '../services/plans.controller'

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
      data: { serviceTypeId: typeId, title: RUN, date: new Date('2030-01-06T09:00:00Z'), items: { create: items.map((it, position) => ({ ...it, position, kind: 'item' as const, title: RUN, durationMin: 1 })) } },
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

  const event = () => prisma.calendarEvent.create({ data: { title: RUN, category: 'communaute', start: new Date('2030-01-06T09:00:00Z'), durationMin: 60, checkInEnabled: false, registrationEnabled: true, capacity: 2, maxPerSignup: 2 } })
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
      const start = new Date('2030-01-06T09:00:00Z')
      const { id, meetings: rows } = await prisma.group.create({
        data: { name: RUN, category: 'maison', members: { create: { personId: member.personId } }, meetings: { create: Array.from({ length: 4 }, () => ({ start, end: new Date('2030-01-06T10:00:00Z') })) } },
        include: { meetings: true },
      })
      await together(...rows.map((m) => meetings.respond(member, id, m.id, 'yes')), groups.removeMember(member, id, member.personId))
      expect(await prisma.groupMeetingResponse.count({ where: { personId: member.personId } })).toBe(0)
    }
  })

  it('déroulé changé par plusieurs personnes : aucune place en double', async () => {
    const { id: planId, items } = await plan(Array.from({ length: 10 }, () => ({})))
    await together(...items.slice(0, 6).map((it, i) => plans.moveItem(planId, it.id, i % 2 ? 1 : -1)), plans.removeItem(planId, items[8].id), plans.addItem(admin, planId, { kind: 'item', title: RUN, durationMin: 1 }))
    const places = await prisma.planItem.findMany({ where: { planId }, orderBy: { position: 'asc' }, select: { position: true } })
    expect(places.map((p) => p.position)).toEqual([...Array(10).keys()])
  })
})
