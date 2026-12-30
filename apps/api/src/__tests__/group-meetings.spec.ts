import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common'
import type { AuthUser, GroupMeeting } from '@rassemble/shared'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { beforeEach, describe, expect, it } from 'vitest'
import { BootstrapService } from '../bootstrap/bootstrap.controller'
import { HistoryController } from '../bootstrap/history.controller'
import { isRealDay } from '../common/days'
import { toGroupMeetingFor } from '../common/mappers'
import { GroupsService } from '../groups/groups.controller'
import { CreateMeetingDto, GroupMeetingsService, MAX_OCCURRENCES, MeetingResponseDto, UpdateMeetingDto } from '../groups/meetings.controller'
import { seriesDates, wallClock, zonedInstant } from '../groups/rules'
import type { OrganizationService } from '../organization/organization.controller'
import type { PrismaService } from '../prisma/prisma.service'

const user = (personId: string, role: AuthUser['role'] = 'member'): AuthUser => ({ id: `u-${personId}`, email: `${personId}@exemple.fr`, role, personId })
const admin = user('admin', 'admin') // not a member of the group
const leader = user('resp')
const sophie = user('sophie')
const paul = user('paul')
const outsider = user('dehors')

type Row = { id: string; groupId: string; start: Date; end: Date; location: string; note: string; cancelled: boolean; createdAt: Date }
type Answer = { meetingId: string; personId: string; answer: 'yes' | 'no' | 'maybe' }

/** In-memory stand-in for the few Prisma calls made on groups g1 (led by "resp") and g2 (led by "dehors"). */
function setup() {
  const leaders: Record<string, string | null> = { g1: 'resp', g2: 'dehors' }
  let members = [
    ['g1', 'resp'],
    ['g1', 'sophie'],
    ['g1', 'paul'],
    ['g2', 'dehors'],
  ]
  let meetings: Row[] = []
  let answers: Answer[] = []
  const isMember = (groupId: string, personId: string) => members.some(([g, p]) => g === groupId && p === personId)
  const full = (m: Row) => ({ ...m, responses: answers.filter((a) => a.meetingId === m.id), group: { leaderId: leaders[m.groupId] } })
  const none = new Proxy({}, { get: () => async () => [] })
  const models: Record<string, unknown> = {
    group: {
      findUnique: async ({ where }: any) =>
        where.id in leaders ? { id: where.id, leaderId: leaders[where.id], members: members.filter(([g]) => g === where.id).map(([, personId]) => ({ personId })) } : null,
      findMany: async () => [],
      update: async ({ where, data }: any) => void (leaders[where.id] = data.leaderId),
    },
    groupMember: {
      findUnique: async ({ where: { groupId_personId: k } }: any) => (isMember(k.groupId, k.personId) ? k : null),
      deleteMany: async ({ where }: any) => {
        const before = members.length
        members = members.filter(([g, p]) => !(g === where.groupId && p === where.personId))
        return { count: before - members.length }
      },
    },
    groupMeeting: {
      createManyAndReturn: async ({ data }: any) => {
        const rows = data.map((d: any, i: number): Row => ({ id: `m${meetings.length + i + 1}`, cancelled: false, createdAt: new Date(), ...d }))
        meetings.push(...rows)
        return rows
      },
      findFirst: async ({ where }: any) => {
        const m = meetings.find((x) => x.id === where.id && x.groupId === where.groupId)
        return m ? full(m) : null
      },
      findMany: async ({ where }: any) => meetings.filter((m) => (where.groupId ? m.groupId === where.groupId : isMember(m.groupId, where.group.members.some.personId))).map(full),
      update: async ({ where, data }: any) => {
        const defined = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined))
        meetings = meetings.map((m) => (m.id === where.id ? { ...m, ...defined } : m))
      },
      deleteMany: async ({ where }: any) => {
        const before = meetings.length
        meetings = meetings.filter((m) => !(m.id === where.id && m.groupId === where.groupId))
        return { count: before - meetings.length }
      },
    },
    groupMeetingResponse: {
      upsert: async ({ where: { meetingId_personId: k }, create }: any) => {
        answers = [...answers.filter((a) => !(a.meetingId === k.meetingId && a.personId === k.personId)), create]
      },
      deleteMany: async ({ where }: any) => {
        answers = answers.filter((a) => {
          const m = meetings.find((x) => x.id === a.meetingId)!
          return !(
            (!where.meetingId || a.meetingId === where.meetingId) &&
            (!where.personId || a.personId === where.personId) &&
            (!where.meeting || (m.groupId === where.meeting.groupId && m.start > where.meeting.start.gt))
          )
        })
      },
    },
    $queryRaw: async () => [],
    $transaction: (run: Promise<unknown>[] | ((tx: unknown) => Promise<unknown>)) => (typeof run === 'function' ? run(prisma) : Promise.all(run)),
  }
  const prisma: PrismaService = new Proxy(models, { get: (t, k: string) => t[k] ?? none }) as unknown as PrismaService
  const organization = { get: async () => ({}) } as unknown as OrganizationService
  return {
    service: new GroupMeetingsService(prisma),
    groups: new GroupsService(prisma),
    bootstrap: async (u: AuthUser) => (await new BootstrapService(prisma, organization).load(u)).groupMeetings,
    history: async (u: AuthUser) => (await new HistoryController(prisma).group('g1', u)).groupMeetings!,
    addPast: (id = 'passee') => meetings.push({ id, groupId: 'g1', start: new Date(Date.now() - 7_200_000), end: new Date(Date.now() - 3_600_000), location: '', note: '', cancelled: false, createdAt: new Date() }),
    addAnswer: (a: Answer) => answers.push(a),
    setLeader: (id: string | null) => void (leaders.g1 = id),
    answers: () => answers,
    meetings: () => meetings,
  }
}

const valid = { date: '2099-01-06', startTime: '19:00', endTime: '21:00' }
const dto = (over: object = {}) => plainToInstance(CreateMeetingDto, { ...valid, ...over })
const patch = (over: object) => plainToInstance(UpdateMeetingDto, over)
const errorsOf = async <T extends object>(cls: new () => T, body: object) =>
  (await validate(plainToInstance(cls, body), { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property)

describe('heures au fuseau de l’église (Europe/Paris)', () => {
  it('convertit l’heure d’hiver et l’heure d’été', () => {
    expect(zonedInstant('2027-01-05', '19:00').toISOString()).toBe('2027-01-05T18:00:00.000Z')
    expect(zonedInstant('2027-07-06', '19:00').toISOString()).toBe('2027-07-06T17:00:00.000Z')
  })

  it('le jour du changement : heure sautée décalée d’une heure, heure doublée prise la première fois', () => {
    expect(wallClock(zonedInstant('2027-03-28', '02:30'))).toEqual({ date: '2027-03-28', time: '03:30' })
    expect(zonedInstant('2027-03-28', '19:00').toISOString()).toBe('2027-03-28T17:00:00.000Z')
    expect(zonedInstant('2027-10-31', '02:30').toISOString()).toBe('2027-10-31T00:30:00.000Z')
    expect(zonedInstant('2027-10-31', '19:00').toISOString()).toBe('2027-10-31T18:00:00.000Z')
  })

  it('relit la même date et la même heure, minuit compris', () => {
    for (const [date, time] of [['2027-01-05', '00:00'], ['2027-07-06', '23:59'], ['2027-12-31', '23:30']]) expect(wallClock(zonedInstant(date, time))).toEqual({ date, time })
  })

  it('calcule les dates d’une série et repère les dates impossibles', () => {
    expect(seriesDates('2027-12-24', 1, 3)).toEqual(['2027-12-24', '2027-12-31', '2028-01-07'])
    expect(seriesDates('2027-03-16', 2, 3)).toEqual(['2027-03-16', '2027-03-30', '2027-04-13'])
    expect(isRealDay('2028-02-29')).toBe(true)
    for (const day of ['2027-02-29', '0050-06-01', '9999-12-31']) expect(isRealDay(day), day).toBe(false)
  })
})

describe('DTO', () => {
  it('accepte une rencontre et une série', async () => {
    expect(await errorsOf(CreateMeetingDto, valid)).toEqual([])
    expect(await errorsOf(CreateMeetingDto, { ...valid, location: 'Salle 2', note: 'x', everyWeeks: 2, occurrences: MAX_OCCURRENCES })).toEqual([])
  })

  it('limite la série et refuse les valeurs invalides', async () => {
    expect(await errorsOf(CreateMeetingDto, { ...valid, everyWeeks: 1, occurrences: MAX_OCCURRENCES + 1 })).toEqual(['occurrences'])
    expect(await errorsOf(CreateMeetingDto, { ...valid, everyWeeks: 3, occurrences: 2 })).toEqual(['everyWeeks'])
    expect(await errorsOf(CreateMeetingDto, { date: 'demain', startTime: '25:00', endTime: '9h' })).toEqual(['date', 'startTime', 'endTime'])
    expect(await errorsOf(CreateMeetingDto, { ...valid, note: 'x'.repeat(301) })).toEqual(['note'])
  })

  it('ne laisse pas répondre au nom d’un autre ni répéter une modification', async () => {
    expect(await errorsOf(MeetingResponseDto, { answer: 'yes', personId: 'paul' })).toEqual(['personId'])
    expect(await errorsOf(MeetingResponseDto, { answer: 'peut-être' })).toEqual(['answer'])
    expect(await errorsOf(UpdateMeetingDto, { occurrences: 3 })).toEqual(['occurrences'])
  })
})

describe('GroupMeetingsService', () => {
  let t: ReturnType<typeof setup>
  beforeEach(() => {
    t = setup()
  })

  it('le responsable et un admin créent ; un membre, un responsable d’un autre groupe et un inconnu non', async () => {
    expect(await t.service.create(leader, 'g1', dto())).toHaveLength(1)
    expect(await t.service.create(admin, 'g1', dto())).toHaveLength(1)
    await expect(t.service.create(sophie, 'g1', dto())).rejects.toThrow(ForbiddenException)
    await expect(t.service.create(outsider, 'g1', dto())).rejects.toThrow(ForbiddenException)
    await expect(t.service.create(admin, 'inconnu', dto())).rejects.toThrow(NotFoundException)
    expect(t.meetings()).toHaveLength(2)
  })

  it('un membre ne peut ni modifier, ni annuler, ni supprimer', async () => {
    const [m] = await t.service.create(leader, 'g1', dto())
    await expect(t.service.update(sophie, 'g1', m.id, patch({ note: 'x' }))).rejects.toThrow(ForbiddenException)
    await expect(t.service.update(sophie, 'g1', m.id, patch({ cancelled: true }))).rejects.toThrow(ForbiddenException)
    await expect(t.service.remove(sophie, 'g1', m.id)).rejects.toThrow(ForbiddenException)
  })

  it('un responsable n’atteint pas la rencontre d’un autre groupe en passant par le sien', async () => {
    const [m] = await t.service.create(leader, 'g1', dto())
    await expect(t.service.update(outsider, 'g2', m.id, patch({ note: 'x' }))).rejects.toThrow(NotFoundException)
    await expect(t.service.remove(outsider, 'g2', m.id)).rejects.toThrow(NotFoundException)
    await expect(t.service.respond(outsider, 'g2', m.id, 'yes')).rejects.toThrow(NotFoundException)
    expect(t.meetings()).toHaveLength(1)
  })

  it('un ancien responsable perd ses droits', async () => {
    const [m] = await t.service.create(leader, 'g1', dto())
    t.setLeader('sophie')
    await expect(t.service.update(leader, 'g1', m.id, patch({ note: 'x' }))).rejects.toThrow(ForbiddenException)
    expect(await t.service.update(sophie, 'g1', m.id, patch({ note: 'x' }))).toMatchObject({ note: 'x' })
  })

  it('une série garde 19 h après le passage à l’heure d’été puis à l’heure d’hiver', async () => {
    // In 2099, Paris clocks change on 29 March and 25 October.
    const spring = await t.service.create(leader, 'g1', dto({ date: '2099-03-24', everyWeeks: 1, occurrences: 2 }))
    expect(spring.map((m) => [m.date, m.startTime, m.endTime])).toEqual([
      ['2099-03-24', '19:00', '21:00'],
      ['2099-03-31', '19:00', '21:00'],
    ])
    expect(spring.map((m) => m.start)).toEqual(['2099-03-24T18:00:00.000Z', '2099-03-31T17:00:00.000Z'])
    const autumn = await t.service.create(leader, 'g1', dto({ date: '2099-10-20', everyWeeks: 2, occurrences: 2 }))
    expect(autumn.map((m) => [m.date, m.startTime])).toEqual([
      ['2099-10-20', '19:00'],
      ['2099-11-03', '19:00'],
    ])
    expect(autumn.map((m) => m.start)).toEqual(['2099-10-20T17:00:00.000Z', '2099-11-03T18:00:00.000Z'])
  })

  it('modifier une rencontre d’une série ne touche pas les autres', async () => {
    const [a, b] = await t.service.create(leader, 'g1', dto({ everyWeeks: 1, occurrences: 2 }))
    expect(await t.service.update(leader, 'g1', a.id, patch({ startTime: '18:30', location: 'Salle 1' }))).toMatchObject({ date: a.date, startTime: '18:30', endTime: '21:00', location: 'Salle 1' })
    expect((await t.bootstrap(leader)).find((m) => m.id === b.id)).toMatchObject({ startTime: '19:00', location: '' })
  })

  it('refuse une fin avant le début, une date passée ou impossible, une série sans rythme', async () => {
    for (const over of [{ endTime: '19:00' }, { endTime: '18:00' }, { date: '2020-01-01' }, { date: '2099-02-30' }, { occurrences: 3 }])
      await expect(t.service.create(leader, 'g1', dto(over)), JSON.stringify(over)).rejects.toThrow(BadRequestException)
    const [m] = await t.service.create(leader, 'g1', dto())
    await expect(t.service.update(leader, 'g1', m.id, patch({ endTime: '18:00' }))).rejects.toThrow(BadRequestException)
    await expect(t.service.update(leader, 'g1', m.id, patch({ date: '2020-01-01' }))).rejects.toThrow(BadRequestException)
  })

  it('chaque membre répond pour lui-même et peut changer d’avis', async () => {
    const [m] = await t.service.create(leader, 'g1', dto())
    await t.service.respond(paul, 'g1', m.id, 'yes')
    await t.service.respond(sophie, 'g1', m.id, 'yes')
    const mine = await t.service.respond(sophie, 'g1', m.id, 'maybe')
    expect(mine).toMatchObject({ myAnswer: 'maybe', counts: { yes: 1, no: 0, maybe: 1 } })
  })

  it('refuse la réponse d’une personne hors du groupe, même admin', async () => {
    const [m] = await t.service.create(leader, 'g1', dto())
    await expect(t.service.respond(outsider, 'g1', m.id, 'yes')).rejects.toThrow(ForbiddenException)
    await expect(t.service.respond(admin, 'g1', m.id, 'yes')).rejects.toThrow(ForbiddenException)
    expect(t.answers()).toEqual([])
  })

  it('refuse la réponse à une rencontre annulée, puis l’accepte si elle est rétablie', async () => {
    const [m] = await t.service.create(leader, 'g1', dto())
    await t.service.update(leader, 'g1', m.id, patch({ cancelled: true }))
    await expect(t.service.respond(sophie, 'g1', m.id, 'yes')).rejects.toThrow(ConflictException)
    await t.service.update(leader, 'g1', m.id, patch({ cancelled: false }))
    expect(await t.service.respond(sophie, 'g1', m.id, 'yes')).toMatchObject({ myAnswer: 'yes' })
  })

  it('refuse de répondre à une rencontre passée, de la déplacer ou de l’annuler, mais laisse corriger sa note', async () => {
    t.addPast()
    await expect(t.service.respond(sophie, 'g1', 'passee', 'yes')).rejects.toThrow(ConflictException)
    await expect(t.service.update(leader, 'g1', 'passee', patch({ date: '2099-01-01', startTime: '10:00', endTime: '11:00' }))).rejects.toThrow(BadRequestException)
    await expect(t.service.update(leader, 'g1', 'passee', patch({ cancelled: true }))).rejects.toThrow(ConflictException)
    expect(await t.service.update(leader, 'g1', 'passee', patch({ note: 'Bilan' }))).toMatchObject({ note: 'Bilan' })
  })

  it('changer le jour efface les réponses, changer l’heure les garde', async () => {
    const [m] = await t.service.create(leader, 'g1', dto())
    await t.service.respond(sophie, 'g1', m.id, 'yes')
    expect((await t.service.update(leader, 'g1', m.id, patch({ startTime: '19:30' }))).counts.yes).toBe(1)
    expect((await t.service.update(leader, 'g1', m.id, patch({ date: '2099-01-07' }))).counts.yes).toBe(0)
  })

  it('quitter le groupe retire ses réponses à venir, garde les passées et celles des autres', async () => {
    const [m] = await t.service.create(leader, 'g1', dto())
    t.addPast()
    t.addAnswer({ meetingId: 'passee', personId: 'sophie', answer: 'yes' })
    await t.service.respond(sophie, 'g1', m.id, 'yes')
    await t.service.respond(paul, 'g1', m.id, 'no')
    await t.groups.removeMember(sophie, 'g1', 'sophie')
    expect(t.answers().map((a) => [a.meetingId, a.personId])).toEqual([
      ['passee', 'sophie'],
      [m.id, 'paul'],
    ])
    expect(await t.bootstrap(sophie)).toEqual([])
    await expect(t.service.respond(sophie, 'g1', m.id, 'yes')).rejects.toThrow(ForbiddenException)
  })
})

describe('GET /bootstrap : rencontres', () => {
  it('rien hors du groupe ; totaux et sa réponse pour un membre ; les noms pour le responsable et l’admin', async () => {
    const t = setup()
    const [m] = await t.service.create(leader, 'g1', dto())
    await t.service.respond(paul, 'g1', m.id, 'no')
    await t.service.respond(sophie, 'g1', m.id, 'yes')

    expect(await t.bootstrap(outsider)).toEqual([])

    const [seen] = await t.bootstrap(sophie)
    expect(seen).toMatchObject({ myAnswer: 'yes', counts: { yes: 1, no: 1, maybe: 0 } })
    expect('responses' in seen).toBe(false)
    expect(JSON.stringify(seen)).not.toContain('paul')

    const names = (list: GroupMeeting[]) => list[0].responses?.map((r) => `${r.personId}:${r.answer}`).sort()
    expect(names(await t.bootstrap(leader))).toEqual(['paul:no', 'sophie:yes'])
    // An admin outside the group reads them from its page.
    expect(await t.bootstrap(admin)).toEqual([])
    expect(names(await t.history(admin))).toEqual(['paul:no', 'sophie:yes'])
  })

  it('le responsable d’un autre groupe ne voit pas les noms', () => {
    const row = { id: 'm', groupId: 'g1', start: new Date(), end: new Date(), location: '', note: '', cancelled: false, createdAt: new Date(), responses: [{ personId: 'paul', answer: 'yes' as const }], group: { leaderId: 'resp' } }
    expect(toGroupMeetingFor(outsider)(row).responses).toBeUndefined()
  })
})
