import { ConflictException, ForbiddenException } from '@nestjs/common'
import type { AuthUser, Permission } from '@rassemble/shared'
import { describe, expect, it, vi } from 'vitest'
import type { PrismaService } from '../prisma/prisma.service'
import { CalendarService } from '../calendar/calendar.controller'
import { RegistrationsService } from '../calendar/registrations.controller'

const member = (...permissions: Permission[]): AuthUser => ({ id: 'u', email: 'u@example.fr', role: 'member', personId: 'p', permissions })

describe('délégations de l’agenda', () => {
  it('ne supprime pas un événement compté pour un responsable qui ne gère pas les présences', async () => {
    const del = vi.fn(async () => ({}))
    const tx = {
      $queryRaw: async () => [{ id: 'event' }],
      calendarEvent: { deleteMany: del },
      headcount: { count: async () => 1 },
      checkIn: { count: async () => 0 },
    }
    const db = { $transaction: async (run: (t: typeof tx) => unknown) => run(tx) } as unknown as PrismaService
    const service = new CalendarService(db, {} as RegistrationsService)
    await expect(service.removeEvent(member('events'), 'event')).rejects.toThrow(ForbiddenException)
    expect(del).not.toHaveBeenCalled()
    await service.removeEvent(member('events', 'attendance'), 'event')
    expect(del).toHaveBeenCalledOnce()
  })

  it('un nouvel envoi ne donne plus une inscription étrangère après le retrait de la délégation', async () => {
    const dto = { id: 'registration', personId: 'other', seats: 1 }
    const row = { ...dto, eventId: 'event', status: 'confirmed', createdAt: new Date(), answer: '' }
    let creation: unknown
    const tx = {
      $queryRaw: async () => [],
      creation: {
        createMany: async ({ data }: { data: unknown[] }) => {
          if (creation) return { count: 0 }
          creation = data[0]
          return { count: 1 }
        },
        findUnique: async () => creation,
        deleteMany: async () => ({ count: 0 }),
      },
      calendarEvent: { findUnique: async () => ({ registrationEnabled: true, start: new Date(Date.now() + 100_000), capacity: null }) },
      registration: {
        findUnique: async ({ where }: { where: { id?: string } }) => where.id ? row : null,
        count: async () => 0,
        aggregate: async () => ({ _sum: { seats: 0 } }),
        create: async () => row,
      },
    }
    const db = { ...tx, $transaction: async (run: (t: typeof tx) => unknown) => run(tx) } as unknown as PrismaService
    const service = new RegistrationsService(db)
    expect(await service.register(member('events'), 'event', dto)).toMatchObject({ personId: 'other' })
    await expect(service.register(member(), 'event', dto)).rejects.toThrow(ConflictException)
  })
})
