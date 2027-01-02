import type { Permission } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { ForbiddenException, type ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { RolesGuard } from '../auth/guards'
import { BootstrapService } from '../bootstrap/bootstrap.controller'
import { GivingController } from '../giving/giving.controller'
import { toDonation, toPerson, toPublicPerson } from '../common/mappers'
import type * as db from '../generated/prisma/client'
import type { OrganizationService } from '../organization/organization.controller'
import type { PrismaService } from '../prisma/prisma.service'

const ctx = (user: unknown) =>
  ({
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  }) as unknown as ExecutionContext

describe('RolesGuard', () => {
  const reflectorFor = (roles?: string[]) => ({ getAllAndOverride: () => roles }) as unknown as Reflector

  it('laisse passer une route sans @Roles', () => {
    expect(new RolesGuard(reflectorFor()).canActivate(ctx({ role: 'member' }))).toBe(true)
  })

  it('autorise un admin sur une route admin', () => {
    expect(new RolesGuard(reflectorFor(['admin'])).canActivate(ctx({ role: 'admin' }))).toBe(true)
  })

  it('refuse un membre sur une route admin', () => {
    expect(() => new RolesGuard(reflectorFor(['admin'])).canActivate(ctx({ role: 'member' }))).toThrow(ForbiddenException)
  })
})

describe.each(['create', 'update', 'remove'] as const)('dons : %s', (route) => {
  // Real metadata of the route, read like Nest does for the global guard.
  const handlerCtx = (user: unknown) =>
    ({
      getHandler: () => GivingController.prototype[route],
      getClass: () => GivingController,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    }) as unknown as ExecutionContext

  it.each(['admin', 'member'])('refuse sans le droit « Dons » : %s', (role) => {
    expect(() => new RolesGuard(new Reflector()).canActivate(handlerCtx({ role, permissions: ['people', 'stats'] }))).toThrow(ForbiddenException)
  })

  it.each(['admin', 'member'])('autorise avec le droit « Dons » : %s', (role) => {
    expect(new RolesGuard(new Reflector()).canActivate(handlerCtx({ role, permissions: ['giving'] }))).toBe(true)
  })
})

describe('mappers', () => {
  const person: db.Person = {
    id: 'p1',
    firstName: 'Sophie',
    lastName: 'Martin',
    gender: 'F',
    email: 'sophie@exemple.fr',
    phone: '06 00 00 00 00',
    address: '2 rue X',
    city: 'Lyon',
    birthdate: new Date('1984-04-12T00:00:00Z'),
    status: 'membre',
    tags: ['Louange'],
    joinedAt: new Date('2015-09-13T00:00:00Z'), keptSince: new Date('2026-01-01'),
    notes: null,
  }

  it('convertit les dates en YYYY-MM-DD et retire les null', () => {
    const p = toPerson(person)
    expect(p.birthdate).toBe('1984-04-12')
    expect(p.joinedAt).toBe('2015-09-13')
    expect('notes' in p && p.notes !== undefined).toBe(false)
  })

  it('masque les coordonnées pour la vue publique', () => {
    const p = toPublicPerson({ ...person, notes: 'privé' })
    for (const field of ['email', 'phone', 'address', 'city', 'birthdate', 'notes']) expect(field in p, field).toBe(false)
  })

  it('ne transmet ni le genre, ni les étiquettes, ni la date d’arrivée dans la vue publique', () => {
    const p = toPublicPerson(person)
    for (const field of ['gender', 'tags', 'joinedAt', 'birthdate', 'notes'] as const) expect(field in p, field).toBe(false)
    expect(JSON.stringify(p)).not.toMatch(/Louange|2015-09-13|"F"/)
  })

  it('ne garde que le nom dans la vue publique', () => {
    expect(toPublicPerson(person)).toEqual({ id: 'p1', firstName: 'Sophie', lastName: 'Martin' })
  })

  it('convertit un Decimal en nombre', () => {
    const d = toDonation({
      id: 'd1',
      personId: null,
      amount: { toString: () => '12.50' } as unknown as db.Donation['amount'],
      fund: 'missions',
      method: 'carte',
      date: new Date('2026-01-01T10:00:00Z'),
      recurring: false,
    })
    expect(d.amount).toBe(12.5)
    expect(d.personId).toBeUndefined()
  })
})

describe('GET /bootstrap : fiches des personnes', () => {
  const row = (id: string, firstName: string, patch: Partial<db.Person> = {}): db.Person => ({
    id,
    firstName,
    lastName: 'Test',
    gender: 'M',
    email: `${id}@exemple.fr`,
    phone: '06 11 11 11 11',
    address: '1 rue Y',
    city: 'Lyon',
    birthdate: new Date('1990-01-02T00:00:00Z'),
    status: 'participant',
    tags: ['Accueil'],
    joinedAt: new Date('2020-03-04T00:00:00Z'),
    keptSince: new Date('2026-01-01'),
    notes: 'note admin',
    ...patch,
  })
  const people = [row('moi', 'Sophie', { gender: 'F', tags: ['Louange'] }), row('autre', 'Marc')]

  /** Prisma stub: people as above, every other list empty. */
  const prisma = new Proxy(
    {},
    {
      get: (_, model) => model === '$queryRaw' ? async () => [] : ({
        findMany: async () => (model === 'person' ? people : []),
        groupBy: async () => [],
      }),
    },
  ) as unknown as PrismaService
  const organization = { get: async () => ({ name: 'Église', city: '', email: '', phone: '', website: '', address: '', donationUrl: '' }) } as unknown as OrganizationService
  const load = (role: 'admin' | 'member', permissions?: Permission[]) =>
    new BootstrapService(prisma, organization).load({ id: 'u1', email: 'x@exemple.fr', role, personId: 'moi', permissions })

  it('un membre voit les autres sans genre, étiquettes, date d’arrivée, coordonnées ni statut', async () => {
    const other = (await load('member')).people.find((p) => p.id === 'autre')!
    expect(other).toEqual({ id: 'autre', firstName: 'Marc', lastName: 'Test' })
  })

  it.each([
    ['planning', true],
    ['teams', true],
    ['events', true],
    ['attendance', true],
    ['songs', false],
    ['announcements', false],
  ] as const)('le droit « %s » donne le statut des autres : %s', async (permission, seen) => {
    const other = (await load('member', [permission])).people.find((p) => p.id === 'autre')!
    expect('status' in other).toBe(seen)
    expect('email' in other).toBe(false)
  })

  it('un membre garde sa propre fiche complète', async () => {
    const me = (await load('member')).people.find((p) => p.id === 'moi')!
    expect(me).toMatchObject({ gender: 'F', tags: ['Louange'], joinedAt: '2020-03-04', email: 'moi@exemple.fr', birthdate: '1990-01-02' })
  })

  it('un admin voit toutes les fiches complètes', async () => {
    const other = (await load('admin')).people.find((p) => p.id === 'autre')!
    expect(other).toMatchObject({ gender: 'M', tags: ['Accueil'], joinedAt: '2020-03-04', email: 'autre@exemple.fr', notes: 'note admin' })
  })

  it('donne le fuseau de l’application, dont dépendent les bornes du rapport des chants', async () => {
    expect((await load('admin')).timeZone).toBe('Europe/Paris')
  })
})
