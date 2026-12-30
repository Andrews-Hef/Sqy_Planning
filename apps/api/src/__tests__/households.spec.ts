import 'reflect-metadata'
import { ConflictException, ForbiddenException, NotFoundException, type ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { AuthUser } from '@rassemble/shared'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { beforeEach, describe, expect, it } from 'vitest'
import { RolesGuard } from '../auth/guards'
import { BootstrapService } from '../bootstrap/bootstrap.controller'
import type { RegistrationsService } from '../calendar/registrations.controller'
import type { OrganizationService } from '../organization/organization.controller'
import { CreateHouseholdDto, HouseholdsController, HouseholdsService } from '../people/households.controller'
import { PeopleService } from '../people/people.controller'
import type { PrismaService } from '../prisma/prisma.service'
import { creationTable } from './creations'

const admin: AuthUser = { id: 'u', email: 'admin@exemple.fr', role: 'admin', personId: 'admin' }

type Member = { personId: string; householdId: string; role: 'adulte' | 'enfant' }

/** In-memory tables, with the two database rules used here: one household per person, cascade on delete. */
class FakeDb {
  people = new Set<string>()
  households = new Map<string, string>()
  members: Member[] = []
  /** Households locked, in order. */
  locks: string[] = []

  private add(rows: Member[]) {
    for (const m of rows) {
      if (this.members.some((x) => x.personId === m.personId)) throw new Error('household_members_pkey')
      this.members.push(m)
    }
  }
  private row(id: string) {
    return { id, name: this.households.get(id)!, createdAt: new Date(), members: this.members.filter((m) => m.householdId === id) }
  }

  user = { count: async () => 1 }
  registration = { count: async () => 0 }
  person = {
    findUnique: async ({ where }: { where: { id: string } }) => (this.people.has(where.id) ? { id: where.id } : null),
    delete: async ({ where }: { where: { id: string } }) => {
      this.people.delete(where.id)
      this.members = this.members.filter((m) => m.personId !== where.id)
    },
  }
  household = {
    create: async ({ data }: { data: { id: string; name: string; members: { create: Omit<Member, 'householdId'>[] } } }) => {
      this.add(data.members.create.map((m) => ({ ...m, householdId: data.id })))
      this.households.set(data.id, data.name)
      return this.row(data.id)
    },
    update: async ({ where, data }: { where: { id: string }; data: { name: string } }) => {
      this.households.set(where.id, data.name)
      return this.row(where.id)
    },
    findUnique: async ({ where }: { where: { id: string } }) => (this.households.has(where.id) ? this.row(where.id) : null),
    findUniqueOrThrow: async ({ where }: { where: { id: string } }) => this.row(where.id),
    deleteMany: async ({ where }: { where: { id: string; members?: { none: object } } }) => {
      if (!this.households.has(where.id) || (where.members && this.members.some((m) => m.householdId === where.id))) return { count: 0 }
      this.households.delete(where.id)
      this.members = this.members.filter((m) => m.householdId !== where.id)
      return { count: 1 }
    },
  }
  householdMember = {
    count: async ({ where }: { where: { personId: string; householdId: { notIn: string[] } } }) => this.members.filter((m) => m.personId === where.personId && !where.householdId.notIn.includes(m.householdId)).length,
    findMany: async ({ where }: { where: { personId: { in: string[] } } }) =>
      this.members.filter((m) => where.personId.in.includes(m.personId)).map((m) => ({ ...m, person: { firstName: m.personId.toUpperCase(), lastName: 'Essai' }, household: { name: this.households.get(m.householdId) } })),
    createMany: async ({ data }: { data: Member[] }) => this.add(data),
    updateMany: async ({ where, data }: { where: Omit<Member, 'role'>; data: Pick<Member, 'role'> }) => {
      const found = this.members.filter((m) => m.personId === where.personId && m.householdId === where.householdId)
      for (const m of found) m.role = data.role
      return { count: found.length }
    },
    deleteMany: async ({ where }: { where: Omit<Member, 'role'> }) => {
      const before = this.members.length
      this.members = this.members.filter((m) => m.personId !== where.personId || m.householdId !== where.householdId)
      return { count: before - this.members.length }
    },
  }
  $queryRaw = async (sql: TemplateStringsArray, id: string | string[]) => {
    if (typeof id !== 'string') {
      // Before a fiche is deleted: its household is held.
      const held = sql[0].includes('"households"') ? this.members.filter((m) => id.includes(m.personId)).map((m) => ({ id: m.householdId })) : []
      this.locks.push(...held.map((h) => h.id))
      return held
    }
    if (!sql[0].includes('"households"')) return []
    this.locks.push(id)
    return this.households.has(id) ? [{ id }] : []
  }
  creation = creationTable()
  $transaction = <T>(fn: (tx: this) => Promise<T>) => fn(this)
}

let db: FakeDb
let service: HouseholdsService
let people: PeopleService

beforeEach(async () => {
  db = new FakeDb()
  for (const id of ['a', 'b', 'c']) db.people.add(id)
  service = new HouseholdsService(db as unknown as PrismaService)
  people = new PeopleService(db as unknown as PrismaService, { promote: async () => undefined } as unknown as RegistrationsService)
  await service.create(admin, { id: 'f1', name: 'Foyer Test', members: [{ personId: 'a', role: 'adulte' }, { personId: 'b', role: 'enfant' }] })
})

describe('foyers', () => {
  it('crée, renomme, ajoute et change un rôle', async () => {
    expect(await service.rename('f1', { name: 'Foyer Renommé' })).toMatchObject({ name: 'Foyer Renommé' })
    await service.addMembers('f1', { members: [{ personId: 'c', role: 'adulte' }] })
    expect(await service.setRole('f1', 'c', { role: 'enfant' })).toEqual({
      id: 'f1',
      name: 'Foyer Renommé',
      members: [
        { personId: 'a', role: 'adulte' },
        { personId: 'b', role: 'enfant' },
        { personId: 'c', role: 'enfant' },
      ],
    })
  })

  it('refuse une personne qui a déjà un foyer', async () => {
    await expect(service.create(admin, { id: 'f3', name: 'Autre', members: [{ personId: 'a', role: 'adulte' }] })).rejects.toThrow(ConflictException)
    await service.create(admin, { id: 'f2', name: 'Autre', members: [{ personId: 'c', role: 'adulte' }] })
    await expect(service.addMembers('f2', { members: [{ personId: 'b', role: 'adulte' }] })).rejects.toThrow('B Essai fait déjà partie d’un autre foyer (« Foyer Test »).')
  })

  it('supprimer un foyer garde les fiches', async () => {
    await service.remove('f1')
    expect(db.households.size).toBe(0)
    expect(db.members).toEqual([])
    expect([...db.people]).toEqual(['a', 'b', 'c'])
  })

  it('retirer le dernier membre fait disparaître le foyer, jamais les fiches', async () => {
    await service.removeMember('f1', 'a')
    expect(db.households.has('f1')).toBe(true)
    await service.removeMember('f1', 'b')
    expect(db.households.has('f1')).toBe(false)
    expect(db.people.size).toBe(3)
  })

  it('supprimer une fiche la retire du foyer, et le foyer vide disparaît', async () => {
    await people.remove(admin, 'a')
    expect(db.members.map((m) => m.personId)).toEqual(['b'])
    expect(db.households.has('f1')).toBe(true)
    await people.remove(admin, 'b')
    expect(db.households.has('f1')).toBe(false)
  })

  it('un foyer rejoint juste avant la suppression de la fiche : refus, au lieu d’un foyer vide', async () => {
    const lock = db.$queryRaw
    // The fiche had no household yet when those to hold were read.
    db.$queryRaw = async (sql, id) => {
      const held = await lock(sql, id)
      if (sql[0].includes('"households"') && typeof id !== 'string') await service.create(admin, { id: 'f2', name: 'Nouveau', members: [{ personId: 'c', role: 'adulte' }] })
      return held
    }
    await expect(people.remove(admin, 'c')).rejects.toThrow('vient de rejoindre un foyer')
    expect(db.people.has('c')).toBe(true)
    expect(db.members.at(-1)).toEqual({ personId: 'c', householdId: 'f2', role: 'adulte' })
  })

  it('verrouille le foyer avant chaque changement de membres', async () => {
    await service.addMembers('f1', { members: [{ personId: 'c', role: 'adulte' }] })
    await service.removeMember('f1', 'c')
    await people.remove(admin, 'a')
    expect(db.locks).toEqual(['f1', 'f1', 'f1'])
  })

  it('répond 404 pour un foyer ou un membre inconnu', async () => {
    await expect(service.remove('x')).rejects.toThrow(NotFoundException)
    await expect(service.addMembers('x', { members: [{ personId: 'c', role: 'adulte' }] })).rejects.toThrow(NotFoundException)
    await expect(service.removeMember('f1', 'c')).rejects.toThrow(NotFoundException)
    await expect(service.setRole('f1', 'c', { role: 'adulte' })).rejects.toThrow(NotFoundException)
  })

  it('refuse un foyer sans nom, sans membre, avec un rôle inconnu ou une personne en double', async () => {
    const errors = async (patch: object) =>
      (await validate(plainToInstance(CreateHouseholdDto, { name: 'Foyer', members: [{ personId: 'a', role: 'adulte' }], ...patch }))).map((e) => e.property)
    expect(await errors({})).toEqual([])
    expect(await errors({ name: '   ' })).toEqual(['name'])
    expect(await errors({ members: [] })).toEqual(['members'])
    expect(await errors({ members: [{ personId: 'a', role: 'parent' }] })).toEqual(['members'])
    expect(await errors({ members: [{ personId: 'a', role: 'adulte' }, { personId: 'a', role: 'enfant' }] })).toEqual(['members'])
  })
})

describe('foyers : droits', () => {
  const ctx = (handler: keyof HouseholdsController, role: string) =>
    ({
      getHandler: () => HouseholdsController.prototype[handler],
      getClass: () => HouseholdsController,
      switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
    }) as unknown as ExecutionContext

  it.each(['create', 'rename', 'remove', 'addMembers', 'setRole', 'removeMember'] as const)('%s : admin seulement', (handler) => {
    const guard = new RolesGuard(new Reflector())
    expect(() => guard.canActivate(ctx(handler, 'member'))).toThrow(ForbiddenException)
    expect(guard.canActivate(ctx(handler, 'admin'))).toBe(true)
  })

  it('/bootstrap : les foyers pour un admin, rien pour un membre, pas même le sien', async () => {
    const asked: string[] = []
    const prisma = new Proxy(
      {},
      {
        get: (_, model) => model === '$queryRaw' ? async () => [] : ({
          findMany: async () => {
            asked.push(String(model))
            return model === 'household' ? [{ id: 'f1', name: 'Foyer Test', createdAt: new Date(), members: [{ personId: 'moi', role: 'adulte' }] }] : []
          },
          groupBy: async () => [],
        }),
      },
    ) as unknown as PrismaService
    const load = (role: 'admin' | 'member') =>
      new BootstrapService(prisma, { get: async () => ({}) } as unknown as OrganizationService).load({ id: 'u', email: 'x@exemple.fr', role, personId: 'moi' })

    const member = await load('member')
    expect('households' in member).toBe(false)
    expect(JSON.stringify(member)).not.toContain('Foyer Test')
    expect(asked).not.toContain('household')
    expect((await load('admin')).households).toEqual([{ id: 'f1', name: 'Foyer Test', members: [{ personId: 'moi', role: 'adulte' }] }])
  })
})
