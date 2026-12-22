import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common'
import type { AuthUser } from '@rassemble/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { ROLES } from '../auth/decorators'
import type * as db from '../generated/prisma/client'
import type { PrismaService } from '../prisma/prisma.service'
import { OpenPositionsService } from '../services/open-positions.controller'
import { PlansController, PlansService } from '../services/plans.controller'
import { creationTable } from './creations'

const member = (personId: string): AuthUser => ({ id: `u-${personId}`, email: `${personId}@exemple.fr`, role: 'member', personId })
const admin: AuthUser = { ...member('julien'), role: 'admin' }
const row = (id: string, personId: string, over: Partial<db.Assignment> = {}): db.Assignment => ({ id, planId: 'plan', personId, teamId: 'louange', position: 'Chant', status: 'pending', ...over })

const inAWeek = new Date(Date.now() + 7 * 24 * 3_600_000)
const plan = { id: 'plan', serviceTypeId: 'culte', title: 'Culte', series: null, date: inAWeek, items: [] }
const team = { id: 'louange', name: 'Louange', tag: 'Louange', positions: ['Chant'], sortOrder: 0, leaderId: null, serviceTypes: [{ id: 'culte' }] }
const tick = () => new Promise((resolve) => setTimeout(resolve))

/** One open seat. Advisory locks really make transactions wait, and every read or write takes a moment. */
class FakeDb {
  assignments: db.Assignment[] = []
  private held = new Map<string, Promise<void>>()

  private slow = <A extends unknown[], T>(fn: (...args: A) => T) => async (...args: A) => {
    await tick()
    return fn(...args)
  }

  $transaction = async <T>(fn: (tx: object) => Promise<T>) => {
    const mine = new Set<string>()
    let release = () => {}
    const end = new Promise<void>((resolve) => (release = resolve))
    const lock = async (_: TemplateStringsArray, key: string) => {
      if (mine.has(key)) return
      mine.add(key)
      const previous = this.held.get(key)
      this.held.set(key, end)
      await previous
    }
    try {
      return await fn({ ...this, $queryRaw: lock })
    } finally {
      release()
    }
  }

  creation = creationTable()
  private by = (where: { id?: string; planId_personId?: { personId: string } }) => this.assignments.find((a) => (where.id ? a.id === where.id : a.personId === where.planId_personId?.personId))
  plan = {
    findUnique: this.slow(({ where }: any) => (where.id === 'plan' ? plan : null)),
    findUniqueOrThrow: this.slow(() => ({ ...plan, assignments: [...this.assignments] })),
  }
  openPosition = { findUnique: this.slow(() => ({ id: 'open', planId: 'plan', teamId: 'louange', position: 'Chant', seats: 1, plan, team })) }
  person = { findUniqueOrThrow: this.slow(({ where }: any) => ({ id: where.id, status: 'membre', tags: ['Louange'] })) }
  unavailability = { count: this.slow(() => 0) }
  assignment = {
    findUnique: this.slow(({ where }: any) => structuredClone(this.by(where)) ?? null),
    findMany: this.slow(() => []),
    count: this.slow(() => this.assignments.filter((a) => a.status !== 'declined').length),
    create: this.slow(({ data }: any) => {
      if (this.by({ planId_personId: data })) throw new Error('P2002')
      this.assignments.push({ ...data, id: data.id ?? `n${this.assignments.length}` })
    }),
    update: this.slow(({ where, data }: any) => {
      const found = this.by(where)
      if (!found) throw new Error('P2025')
      Object.assign(found, data)
    }),
    delete: this.slow(({ where }: any) => {
      if (!this.by(where)) throw new Error('P2025')
      this.assignments = this.assignments.filter((a) => a.id !== where.id)
    }),
  }
}

let fake: FakeDb
let plans: PlansService
let open: OpenPositionsService
beforeEach(() => {
  fake = new FakeDb()
  open = new OpenPositionsService(fake as unknown as PrismaService)
  plans = new PlansService(fake as unknown as PrismaService, open)
})

const assign = (personId: string, over = {}) => plans.assign(admin, 'plan', { personId, teamId: 'louange', position: 'Chant', ...over })
const outcomes = async (...requests: Promise<unknown>[]) => (await Promise.allSettled(requests)).map((r) => (r.status === 'fulfilled' ? 'ok' : (r.reason as Error).message))

describe('affectation à la main', () => {
  it('crée une demande en attente et renvoie la célébration', async () => {
    expect((await assign('sophie', { id: 'neuf' })).assignments).toEqual([{ id: 'neuf', personId: 'sophie', teamId: 'louange', position: 'Chant', status: 'pending' }])
    await expect(plans.assign(admin, 'inconnu', { personId: 'sophie', teamId: 'louange', position: 'Chant' })).rejects.toThrow(NotFoundException)
  })

  it('un admin dépasse librement les places ouvertes', async () => {
    for (const id of ['sophie', 'marc', 'paul']) await assign(id)
    expect(fake.assignments).toHaveLength(3)
  })

  it.each(['pending', 'confirmed', 'declined'] as const)('refuse un doublon et ne touche pas à la réponse déjà donnée (%s)', async (status) => {
    fake.assignments = [row('a', 'sophie', { position: 'Piano', status })]
    await expect(assign('sophie')).rejects.toThrow(new ConflictException('Cette personne est déjà affectée à cette célébration (Piano).'))
    expect(fake.assignments).toEqual([row('a', 'sophie', { position: 'Piano', status })])
  })

  it('deux envois en même temps : un seul est enregistré, l’autre reçoit le message du doublon', async () => {
    expect((await outcomes(assign('sophie'), assign('sophie'))).sort()).toEqual(['Cette personne est déjà affectée à cette célébration (Chant).', 'ok'])
    expect(fake.assignments).toHaveLength(1)
  })

  it('une inscription libre envoyée en même temps voit la place prise', async () => {
    expect(await outcomes(assign('marc'), open.signUp(member('sophie'), 'open', {}))).toEqual(['ok', 'Ce poste est complet.'])
    expect(fake.assignments.map((a) => a.personId)).toEqual(['marc'])
  })
})

describe('statut et retrait', () => {
  it('un statut remis par un admin prend la place avant une inscription envoyée en même temps', async () => {
    fake.assignments = [row('a', 'marc', { status: 'declined' })]
    expect(await outcomes(plans.setStatus(admin, 'plan', 'a', 'confirmed'), open.signUp(member('sophie'), 'open', {}))).toEqual(['ok', 'Ce poste est complet.'])
  })

  it('une inscription envoyée pendant un retrait trouve la place libre', async () => {
    fake.assignments = [row('a', 'marc')]
    expect(await outcomes(plans.unassign('plan', 'a'), open.signUp(member('sophie'), 'open', {}))).toEqual(['ok', 'ok'])
    expect(fake.assignments.map((a) => a.personId)).toEqual(['sophie'])
  })

  it('une affectation retirée entre-temps : « introuvable », jamais une erreur de base', async () => {
    fake.assignments = [row('a', 'sophie')]
    expect(await outcomes(plans.unassign('plan', 'a'), plans.setStatus(member('sophie'), 'plan', 'a', 'confirmed'), plans.unassign('plan', 'a'))).toEqual(['ok', 'Affectation introuvable', 'Affectation introuvable'])
  })

  it('un membre ne répond que pour lui-même, et l’adresse doit être celle de la célébration', async () => {
    fake.assignments = [row('a', 'marc')]
    await expect(plans.setStatus(member('sophie'), 'plan', 'a', 'declined')).rejects.toThrow(ForbiddenException)
    await expect(plans.setStatus(admin, 'autre', 'a', 'declined')).rejects.toThrow('Affectation introuvable')
    await expect(plans.unassign('autre', 'a')).rejects.toThrow('Affectation introuvable')
    expect(fake.assignments).toEqual([row('a', 'marc')])
  })

  it('affecter et retirer restent réservés aux admins', () => {
    const roles = (method: 'assign' | 'unassign' | 'setStatus') => Reflect.getMetadata(ROLES, PlansController.prototype[method])
    expect([roles('assign'), roles('unassign'), roles('setStatus')]).toEqual([['admin'], ['admin'], undefined])
  })
})
