import 'reflect-metadata'
import { BadRequestException, ForbiddenException, type ExecutionContext } from '@nestjs/common'
import { HEADERS_METADATA } from '@nestjs/common/constants'
import { Reflector } from '@nestjs/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RolesGuard } from '../auth/guards'
import { BootstrapService } from '../bootstrap/bootstrap.controller'
import { createValidationPipe } from '../common/validation.pipe'
import type { OrganizationService } from '../organization/organization.controller'
import { DEFAULT_CHOICES } from '../common/defaults'
import type { PrismaService } from '../prisma/prisma.service'
import { communityStats, MAX_MONTHS, periodRefusal, type StatsPerson, type StatsSource } from '../stats/rules'
import { StatsController, StatsQueryDto, StatsService } from '../stats/stats.controller'

const TODAY = '2026-12-22'
const YEAR = { from: '2026-01-01', to: '2026-12-31' }

const person = (id: string, patch: Partial<StatsPerson> = {}): StatsPerson => ({ id, status: 'membre', tags: [], joinedAt: '2020-06-15', ...patch })
const source = (patch: Partial<StatsSource> = {}): StatsSource => ({ today: TODAY, people: [], statuses: DEFAULT_CHOICES.statuses, teams: [], groupedIds: new Set(), housedIds: new Set(), headcounts: [], ...patch })

describe('période', () => {
  it('accepte un seul jour et cinq ans au plus', () => {
    expect(periodRefusal({ from: TODAY, to: TODAY }, TODAY)).toBeNull()
    expect(periodRefusal({ from: '2022-01-01', to: '2026-12-22' }, TODAY)).toBeNull()
    expect(periodRefusal({ from: '2021-12-31', to: '2026-12-22' }, TODAY)).toBe(`Choisissez une période de ${MAX_MONTHS} mois au plus.`)
  })

  it('refuse une période inversée ou qui commence dans le futur', () => {
    expect(periodRefusal({ from: '2026-02-01', to: '2026-01-31' }, TODAY)).toMatch('avant la date de début')
    expect(periodRefusal({ from: '2026-12-23', to: '2026-12-31' }, TODAY)).toMatch('dans le futur')
  })

  it('s’arrête à aujourd’hui : aucun mois à venir, et la limite ne compte pas ces mois', () => {
    const stats = communityStats({ from: '2026-11-01', to: '2030-12-31' }, source())
    expect([stats.from, stats.to]).toEqual(['2026-11-01', TODAY])
    expect(stats.months.map((m) => m.month)).toEqual(['2026-11', '2026-12'])
    expect(periodRefusal({ from: '2026-11-01', to: '2099-12-31' }, TODAY)).toBeNull()
  })
})

describe('arrivées par mois', () => {
  const arrivals = (period: { from: string; to: string }, days: string[]) =>
    communityStats(period, source({ people: days.map((joinedAt, i) => person(`p${i}`, { joinedAt })) })).months.map((m) => [m.month, m.arrivals, m.people])

  it('cumule les fiches arrivées avant la période, et garde les mois sans arrivée', () => {
    expect(arrivals({ from: '2025-11-01', to: '2026-02-28' }, ['2019-01-01', '2025-10-31', '2025-11-01', '2026-01-15', '2026-01-31', '2026-03-01'])).toEqual([
      ['2025-11', 1, 3],
      ['2025-12', 0, 3],
      ['2026-01', 2, 5],
      ['2026-02', 0, 5],
    ])
  })

  it('ne compte que les jours de la période dans le premier et le dernier mois', () => {
    expect(arrivals({ from: '2026-01-10', to: '2026-02-10' }, ['2026-01-09', '2026-01-10', '2026-02-10', '2026-02-11'])).toEqual([
      ['2026-01', 1, 2],
      ['2026-02', 1, 3],
    ])
  })
})

describe('statuts, âges et participation', () => {
  it('compte chaque statut, même à zéro', () => {
    const stats = communityStats(YEAR, source({ people: [person('a'), person('b'), person('c', { status: 'inactif' })] }))
    expect(stats.total).toBe(3)
    expect(stats.statuses.map((s) => [s.name, s.count])).toEqual([['Membre', 2], ['Participant régulier', 0], ['Sympathisant', 0], ['Visiteur', 0], ['Inactif', 1]])
    expect(stats.active.total).toBe(2)
  })

  it('range chacun dans une seule tranche d’âge, à son âge d’aujourd’hui', () => {
    const born = ['2026-12-22', '2014-12-23', '2014-12-22', '2008-12-23', '2008-12-22', '1951-12-23', '1951-12-22', '1920-01-01']
    const { ages, withoutBirthdate } = communityStats(YEAR, source({ people: born.map((birthdate, i) => person(`p${i}`, { birthdate })) })).active
    expect(ages).toEqual([
      { min: 0, max: 11, count: 2 },
      { min: 12, max: 17, count: 2 },
      { min: 18, max: 29, count: 1 },
      { min: 30, max: 44, count: 0 },
      { min: 45, max: 59, count: 0 },
      { min: 60, max: 74, count: 1 },
      { min: 75, count: 2 },
    ])
    expect(withoutBirthdate).toBe(0)
  })

  it('compte à part les fiches sans date de naissance, ou avec une date future', () => {
    const { ages, withoutBirthdate } = communityStats(YEAR, source({ people: [person('a'), person('b', { birthdate: '2027-01-01' }), person('c', { birthdate: '1990-01-01' })] })).active
    expect(withoutBirthdate).toBe(2)
    expect(ages.reduce((n, a) => n + a.count, 0)).toBe(1)
  })

  it('compte une personne une fois, même dans plusieurs équipes, et jamais une fiche inactive', () => {
    const people = [person('a', { tags: ['Louange', 'Accueil'] }), person('chef'), person('b'), person('parti', { status: 'inactif', tags: ['Louange'], birthdate: '1990-01-01' })]
    const teams = [
      { tag: 'Louange', leaderId: 'chef' },
      { tag: 'Accueil', leaderId: null },
    ]
    const { active } = communityStats(YEAR, source({ people, teams, groupedIds: new Set(['a', 'parti']), housedIds: new Set(['a', 'b', 'parti']) }))
    expect(active).toMatchObject({ total: 3, inTeam: 2, inGroup: 1, inHousehold: 2, withoutBirthdate: 3 })
  })
})

describe('comptages par mois', () => {
  it('un mois sans comptage vaut null, un comptage à zéro vaut zéro', () => {
    const headcounts = [
      { day: '2026-01-04', total: 100 },
      { day: '2026-01-11', total: 81 },
      { day: '2026-03-01', total: 0 },
      { day: '2025-12-31', total: 999 },
    ]
    expect(communityStats({ from: '2026-01-01', to: '2026-03-31' }, source({ headcounts })).months.map(({ headcounts: n, attendance, averageAttendance }) => [n, attendance, averageAttendance])).toEqual([
      [2, 181, 91],
      [0, null, null],
      [1, 0, 0],
    ])
  })
})

describe('StatsService', () => {
  const asked: Record<string, unknown> = {}
  const prisma = new Proxy(
    {},
    {
      get: (_, model: string) => ({
        findMany: async (args: unknown) => {
          asked[model] = args
          if (model === 'person') return [{ id: 'id-secret', status: 'membre', tags: ['Louange'], birthdate: new Date('1990-05-01'), joinedAt: new Date('2026-12-01') }]
          if (model === 'team') return [{ tag: 'Louange', leaderId: null }]
          if (model === 'groupMember') return [{ personId: 'id-secret' }]
          // 23:30 UTC on 30 November is already December in Paris.
          if (model === 'headcount') return [{ total: 40, event: null, plan: { date: new Date('2026-11-30T23:30:00Z') } }]
          return []
        },
      }),
    },
  ) as unknown as PrismaService
  const service = new StatsService(prisma)

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-22T12:00:00Z'))
  })
  afterEach(() => vi.useRealTimers())

  it('ne renvoie que des totaux : ni nom, ni identifiant, ni étiquette, ni don', async () => {
    const stats = await service.community(YEAR)
    expect(stats.active).toMatchObject({ total: 1, inGroup: 1, inTeam: 1, inHousehold: 0 })
    expect(JSON.stringify(stats)).not.toMatch(/id-secret|Louange|1990/)
    expect(Object.keys(asked).sort()).toEqual(['groupMember', 'headcount', 'householdMember', 'membershipStatus', 'person', 'team'])
    expect(asked.person).toEqual({ select: { id: true, status: true, tags: true, birthdate: true, joinedAt: true } })
  })

  it('range un comptage au jour de l’église, et lit la période aux mêmes heures', async () => {
    const { months } = await service.community(YEAR)
    expect(months.at(-1)).toMatchObject({ month: '2026-12', headcounts: 1, attendance: 40 })
    expect(months.at(-2)).toMatchObject({ month: '2026-11', headcounts: 0, attendance: null })
    const range = { gte: new Date('2025-12-31T23:00:00Z'), lt: new Date('2026-12-22T23:00:00Z') }
    expect(asked.headcount).toMatchObject({ where: { OR: [{ event: { start: range } }, { plan: { date: range } }] } })
  })

  it('refuse une mauvaise période', async () => {
    await expect(service.community({ from: '2026-02-01', to: '2026-01-01' })).rejects.toThrow(BadRequestException)
  })
})

describe('requête', () => {
  const check = (query: object) =>
    createValidationPipe()
      .transform(query, { type: 'query', metatype: StatsQueryDto })
      .then(
        () => [],
        (err: BadRequestException) => (err.getResponse() as { message: string[] }).message,
      )

  it('exige deux vraies dates, et rien d’autre', async () => {
    expect(await check(YEAR)).toEqual([])
    expect(await check({ from: '2026-01-01' })).toEqual(['Au : champ obligatoire.'])
    expect(await check({ ...YEAR, to: '2026-02-31' })).toEqual(['Au : date invalide.'])
    expect(await check({ ...YEAR, from: '2026-01-01T00:00:00Z' })).toEqual(['Du : format invalide.'])
    expect(await check({ ...YEAR, from: ['2026-01-01', '2026-01-02'] })).toHaveLength(1)
    expect(await check({ ...YEAR, dons: '1' })).toEqual(['Champ non reconnu : « dons ».'])
  })
})

describe('droits', () => {
  it('admin seulement, et jamais en cache', () => {
    const context = (role: string) =>
      ({
        getHandler: () => StatsController.prototype.community,
        getClass: () => StatsController,
        switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
      }) as unknown as ExecutionContext
    const guard = new RolesGuard(new Reflector())
    expect(() => guard.canActivate(context('member'))).toThrow(ForbiddenException)
    expect(guard.canActivate(context('admin'))).toBe(true)
    expect(Reflect.getMetadata(HEADERS_METADATA, StatsController.prototype.community)).toEqual([{ name: 'cache-control', value: 'no-store' }])
  })

  it('/bootstrap ne contient aucune statistique', async () => {
    const empty = new Proxy({}, { get: (_, table) => table === '$queryRaw' ? async () => [] : ({ findMany: async () => [], groupBy: async () => [] }) }) as unknown as PrismaService
    const data = await new BootstrapService(empty, { get: async () => ({}) } as unknown as OrganizationService).load({ id: 'u', email: 'x@exemple.fr', role: 'member', personId: 'moi' })
    expect(Object.keys(data).filter((key) => /stat/i.test(key))).toEqual([])
  })
})
