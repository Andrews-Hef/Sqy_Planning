import { describe, expect, it } from 'vitest'
import { ForbiddenException, type ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { RolesGuard } from '../auth/guards'
import { GivingController } from '../giving/giving.controller'
import { toDonation, toPerson, toPublicPerson } from '../common/mappers'
import type * as db from '../generated/prisma/client'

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

describe('POST /donations', () => {
  // Real metadata of the route, read like Nest does for the global guard.
  const handlerCtx = (user: unknown) =>
    ({
      getHandler: () => GivingController.prototype.create,
      getClass: () => GivingController,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    }) as unknown as ExecutionContext

  it('refuse un membre : seul un admin enregistre un don', () => {
    expect(() => new RolesGuard(new Reflector()).canActivate(handlerCtx({ role: 'member' }))).toThrow(ForbiddenException)
  })

  it('autorise un admin', () => {
    expect(new RolesGuard(new Reflector()).canActivate(handlerCtx({ role: 'admin' }))).toBe(true)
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
    joinedAt: new Date('2015-09-13T00:00:00Z'),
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
    expect(p).toMatchObject({ firstName: 'Sophie', email: '', phone: '', address: '', city: '' })
    expect(p.birthdate).toBeUndefined()
    expect(p.notes).toBeUndefined()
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
