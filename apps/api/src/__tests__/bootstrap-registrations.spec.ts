import { describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '@rassemble/shared'
import { BootstrapService } from '../bootstrap/bootstrap.controller'
import { HistoryController } from '../bootstrap/history.controller'
import type { OrganizationService } from '../organization/organization.controller'
import type { PrismaService } from '../prisma/prisma.service'

const organization = { get: async () => ({}) } as unknown as OrganizationService

describe('GET /bootstrap : inscriptions', () => {
  it.each(['admin', 'member'] as const)('charge uniquement les inscriptions du compte %s, mais compte toutes les places', async (role) => {
    const registration = { findMany: vi.fn(async () => []), groupBy: vi.fn(async () => []) }
    const prisma = new Proxy(
      { registration },
      { get: (tables, table) => table === '$queryRaw' ? async () => [] : table === 'registration' ? tables.registration : { findMany: async () => [], groupBy: async () => [] } },
    ) as unknown as PrismaService
    const user: AuthUser = { id: 'u1', email: 'u1@exemple.fr', personId: 'p1', role }
    await new BootstrapService(prisma, organization).load(user)
    expect(registration.findMany).toHaveBeenCalledExactlyOnceWith({ where: { personId: 'p1' }, orderBy: { createdAt: 'asc' } })
    expect(registration.groupBy).toHaveBeenCalledExactlyOnceWith({ by: ['eventId', 'status'], _sum: { seats: true } })
  })
})

describe('GET /history/events/:id : inscriptions', () => {
  it('limite les lignes à l’événement demandé et garde les listes vides', async () => {
    const user: AuthUser = { id: 'u1', email: 'u1@exemple.fr', personId: 'p1', role: 'admin' }
    const registration = { findMany: vi.fn(async () => []) }
    const checkIn = { findMany: vi.fn(async () => []) }
    const prisma = { registration, checkIn } as unknown as PrismaService
    expect(await new HistoryController(prisma).event(user, 'e1')).toEqual({ checkIns: [], registrations: [] })
    expect(checkIn.findMany).toHaveBeenCalledExactlyOnceWith({ where: { eventId: 'e1' } })
    expect(registration.findMany).toHaveBeenCalledExactlyOnceWith({ where: { eventId: 'e1' }, orderBy: { createdAt: 'asc' } })
  })

  it('un responsable des événements ne lit que les inscriptions ; le responsable des présences peut lire les deux', async () => {
    const user: AuthUser = { id: 'u1', email: 'u1@exemple.fr', personId: 'p1', role: 'member', permissions: ['events'] }
    const registration = { findMany: vi.fn(async () => []) }
    const checkIn = { findMany: vi.fn(async () => []) }
    const controller = new HistoryController({ registration, checkIn } as unknown as PrismaService)
    expect(await controller.event(user, 'e1')).toEqual({ registrations: [] })
    expect(checkIn.findMany).not.toHaveBeenCalled()
    expect(registration.findMany).toHaveBeenCalledExactlyOnceWith({ where: { eventId: 'e1' }, orderBy: { createdAt: 'asc' } })
    expect(await controller.event({ ...user, permissions: ['attendance'] }, 'e1')).toEqual({ checkIns: [], registrations: [] })
    expect(checkIn.findMany).toHaveBeenCalledExactlyOnceWith({ where: { eventId: 'e1' } })
  })
})
