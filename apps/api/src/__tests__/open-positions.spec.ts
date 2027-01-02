import type { AuthUser } from '@rassemble/shared'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ROLES } from '../auth/decorators'
import { BootstrapService } from '../bootstrap/bootstrap.controller'
import { toPlanFor } from '../common/mappers'
import type * as db from '../generated/prisma/client'
import type { OrganizationService } from '../organization/organization.controller'
import type { PrismaService } from '../prisma/prisma.service'
import { CreateOpenPositionDto, OpenPositionsController, OpenPositionsService, SignUpDto } from '../services/open-positions.controller'
import { PlansService } from '../services/plans.controller'
import { isInTeam, isOffered, signUpRefusal, type SignUpContext } from '../services/rules'
import { creationTable } from './creations'

const NOW = new Date('2026-12-21T12:00:00Z')
const member: AuthUser = { id: 'u1', email: 's@exemple.fr', role: 'member', personId: 'sophie' }
const admin: AuthUser = { id: 'u2', email: 'j@exemple.fr', role: 'admin', personId: 'julien' }

describe('règles des postes ouverts', () => {
  const team = { tag: 'Louange', leaderId: 'chef' }

  it('relie une personne à une équipe par l’étiquette ou la responsabilité', () => {
    expect(isInTeam({ id: 'a', status: 'membre', tags: ['Louange'] }, team)).toBe(true)
    expect(isInTeam({ id: 'chef', status: 'membre', tags: [] }, team)).toBe(true)
    expect(isInTeam({ id: 'a', status: 'membre', tags: ['Accueil'] }, team)).toBe(false)
    expect(isInTeam({ id: 'a', status: 'inactif', tags: ['Louange'] }, team)).toBe(false)
  })

  it('ne propose plus un poste retiré de l’équipe, ni une équipe retirée du type', () => {
    const open = { position: 'Chant', plan: { serviceTypeId: 'culte' }, team: { positions: ['Chant'], serviceTypes: [{ id: 'culte' }] } }
    expect(isOffered(open)).toBe(true)
    expect(isOffered({ ...open, position: 'Piano' })).toBe(false)
    expect(isOffered({ ...open, plan: { serviceTypeId: 'jeunes' } })).toBe(false)
  })

  const at = (iso: string, durationMin = 60) => ({ start: new Date(iso), durationMin })
  const free: SignUpContext = { plan: at('2026-12-27T09:00:00Z'), seats: 2, taken: 1, unavailable: false, otherServices: [] }

  it('accepte tant qu’il reste une place', () => {
    expect(signUpRefusal(free, NOW)).toBeNull()
    expect(signUpRefusal({ ...free, taken: 2 }, NOW)).toMatch(/complet/)
    expect(signUpRefusal({ ...free, taken: 3 }, NOW)).toMatch(/complet/)
  })

  it('refuse un culte commencé et une indisponibilité', () => {
    expect(signUpRefusal(free, new Date('2026-12-27T09:00:00Z'))).toMatch(/commencé/)
    expect(signUpRefusal({ ...free, unavailable: true }, NOW)).toMatch(/indisponible/)
  })

  it('refuse un service au même horaire, accepte le même jour à une autre heure', () => {
    expect(signUpRefusal({ ...free, otherServices: [at('2026-12-27T09:30:00Z')] }, NOW)).toMatch(/horaire/)
    expect(signUpRefusal({ ...free, otherServices: [at('2026-12-27T10:00:00Z')] }, NOW)).toBeNull()
  })
})

describe('requêtes', () => {
  const errors = async (cls: new () => object, body: object) =>
    (await validate(plainToInstance(cls, body), { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property)

  it('exige un nombre de places entre 1 et 50', async () => {
    const body = { teamId: 't', position: 'Chant' }
    expect(await errors(CreateOpenPositionDto, { ...body, seats: 1 })).toEqual([])
    for (const seats of [0, 51, 1.5, '2', undefined]) expect(await errors(CreateOpenPositionDto, { ...body, seats })).toEqual(['seats'])
  })

  it('refuse qu’une inscription nomme une autre personne', async () => {
    expect(await errors(SignUpDto, {})).toEqual([])
    expect(await errors(SignUpDto, { personId: 'autre' })).toEqual(['personId'])
  })

  it('réserve l’ouverture, les places et la fermeture aux admins, pas l’inscription', () => {
    const roles = (method: 'open' | 'setSeats' | 'close' | 'signUp') => Reflect.getMetadata(ROLES, OpenPositionsController.prototype[method])
    expect([roles('open'), roles('setSeats'), roles('close'), roles('signUp')]).toEqual([['admin'], ['admin'], ['admin'], undefined])
  })
})

const assignment = (id: string, personId: string, over: Partial<db.Assignment> = {}): db.Assignment => ({ id, planId: 'plan', personId, teamId: 'louange', position: 'Chant', status: 'confirmed', ...over })
const planRow = (over: Partial<db.Plan> = {}) => ({ id: 'plan', serviceTypeId: 'culte', title: 'Culte', series: null, date: new Date('2026-12-27T09:00:00Z'), items: [], liveItemId: null, liveStartedAt: null, liveItemStartedAt: null, liveEndedAt: null, liveLeftStartedAt: null, ...over })
const teamRow = { id: 'louange', name: 'Louange', tag: 'Louange', positions: ['Chant'], sortOrder: 0, leaderId: null, serviceTypes: [{ id: 'culte' }] }

describe('ce qu’un membre reçoit', () => {
  const rows = [assignment('a1', 'sophie', { status: 'declined' }), assignment('a2', 'marc', { status: 'declined' }), assignment('a3', 'paul')]

  it('cache les refus des autres, garde le sien ; un admin voit tout', () => {
    const plan = { ...planRow(), assignments: rows }
    expect(toPlanFor(member)(plan).assignments.map((a) => a.id)).toEqual(['a1', 'a3'])
    expect(toPlanFor(admin)(plan).assignments).toHaveLength(3)
  })

  it('ne charge que les postes ouverts de ses équipes', async () => {
    const open = (id: string, teamId: string, position = 'Chant') => ({ id, planId: 'plan', teamId, position, seats: 1 })
    const lists: Record<string, unknown[]> = {
      person: [{ id: 'sophie', status: 'membre', tags: ['Louange'], joinedAt: NOW, birthdate: null, notes: null }],
      openPosition: [open('mien', 'louange'), open('autre équipe', 'accueil'), open('retiré', 'louange', 'Flûte'), open('équipe supprimée', 'inconnue')],
      plan: [{ ...planRow(), assignments: [] }],
      team: [teamRow, { ...teamRow, id: 'accueil', tag: 'Accueil' }],
    }
    const prisma = new Proxy({}, { get: (_, model: string) => model === '$queryRaw' ? async () => [] : ({ findMany: async () => lists[model] ?? [], groupBy: async () => [] }) }) as unknown as PrismaService
    const service = new BootstrapService(prisma, { get: async () => ({}) } as unknown as OrganizationService)
    expect((await service.load(member)).openPositions).toEqual([{ id: 'mien', planId: 'plan', teamId: 'louange', position: 'Chant', seats: 1 }])
    expect((await service.load(admin)).openPositions.map((o) => o.id)).toEqual(['mien', 'autre équipe'])
  })
})

/** One plan and its assignments: enough of Prisma for the sign-up and return paths. */
class FakeDb {
  seats: number | null = 1
  tags = ['Louange']
  assignments: db.Assignment[] = []
  $queryRaw = vi.fn(async () => [])
  creation = creationTable()
  $transaction = <T>(fn: (tx: this) => Promise<T>) => fn(this)

  private openRow = () => (this.seats === null ? null : { id: 'open', planId: 'plan', teamId: 'louange', position: 'Chant', seats: this.seats, plan: planRow(), team: teamRow })
  openPosition = { findUnique: async () => this.openRow() }
  person = { findUniqueOrThrow: async ({ where }: { where: { id: string } }) => ({ id: where.id, status: 'membre', tags: this.tags }) }
  unavailability = { count: async () => 0 }
  plan = { findUniqueOrThrow: async () => ({ ...planRow(), assignments: this.assignments }) }
  assignment = {
    findUnique: async ({ where }: { where: { id?: string; planId_personId?: { personId: string } } }) =>
      this.assignments.find((a) => (where.id ? a.id === where.id : a.personId === where.planId_personId?.personId)) ?? null,
    findUniqueOrThrow: async ({ where }: { where: { id: string } }) => this.assignments.find((a) => a.id === where.id)!,
    findMany: async () => [],
    count: async () => this.assignments.filter((a) => a.position === 'Chant' && a.status !== 'declined').length,
    create: async ({ data }: { data: db.Assignment }) => void this.assignments.push(data),
    update: async ({ where, data }: { where: { id: string }; data: Partial<db.Assignment> }) => void Object.assign(this.assignments.find((a) => a.id === where.id)!, data),
  }
}

describe('inscription et retrait', () => {
  let fake: FakeDb
  let open: OpenPositionsService
  let plans: PlansService

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
    fake = new FakeDb()
    open = new OpenPositionsService(fake as unknown as PrismaService)
    plans = new PlansService(fake as unknown as PrismaService, open)
    return () => vi.useRealTimers()
  })

  it('crée une affectation confirmée pour la personne connectée, sous verrou', async () => {
    const plan = await open.signUp(member, 'open', { id: 'neuf' })
    expect(plan.assignments).toEqual([{ id: 'neuf', personId: 'sophie', teamId: 'louange', position: 'Chant', status: 'confirmed' }])
    expect(fake.$queryRaw).toHaveBeenCalledTimes(2)
  })

  it('remplace un ancien refus sur le même culte', async () => {
    fake.assignments = [assignment('ancien', 'sophie', { position: 'Piano', status: 'declined' })]
    await open.signUp(member, 'open', { id: 'neuf' })
    expect(fake.assignments).toEqual([assignment('ancien', 'sophie')])
  })

  it('refuse un poste fermé, complet, d’une autre équipe, ou une personne déjà prévue', async () => {
    fake.assignments = [assignment('a', 'marc')]
    await expect(open.signUp(member, 'open', {})).rejects.toThrow('Ce poste est complet.')
    fake.assignments = [assignment('a', 'sophie', { position: 'Piano', status: 'pending' })]
    await expect(open.signUp(member, 'open', {})).rejects.toThrow('déjà en service')
    fake.assignments = []
    fake.tags = ['Accueil']
    await expect(open.signUp(member, 'open', {})).rejects.toThrow('réservé aux membres')
    fake.seats = null
    await expect(open.signUp(member, 'open', {})).rejects.toThrow('plus ouvert')
    expect(fake.assignments).toEqual([])
  })

  it('se retirer libère la place ; revenir est refusé si elle a été reprise', async () => {
    await open.signUp(member, 'open', { id: 'moi' })
    await plans.setStatus(member, 'plan', 'moi', 'declined')
    await open.signUp({ ...member, personId: 'marc' }, 'open', { id: 'marc' })
    await expect(plans.setStatus(member, 'plan', 'moi', 'confirmed')).rejects.toThrow('Ce poste est complet.')
    expect(fake.assignments.map((a) => a.status)).toEqual(['declined', 'confirmed'])
  })

  it('sur un poste fermé, revenir sur son refus marche comme avant', async () => {
    fake.seats = null
    fake.assignments = [assignment('moi', 'sophie', { status: 'declined' })]
    await plans.setStatus(member, 'plan', 'moi', 'confirmed')
    expect(fake.assignments[0].status).toBe('confirmed')
  })

  it('accepter une demande en attente n’exige pas de place en plus', async () => {
    fake.assignments = [assignment('moi', 'sophie', { status: 'pending' })]
    await plans.setStatus(member, 'plan', 'moi', 'confirmed')
    expect(fake.assignments[0].status).toBe('confirmed')
  })
})
