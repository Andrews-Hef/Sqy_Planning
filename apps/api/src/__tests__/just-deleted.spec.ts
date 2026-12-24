import 'reflect-metadata'
import { describe, expect, it } from 'vitest'
import type { AuthUser } from '@rassemble/shared'
import { CalendarService } from '../calendar/calendar.controller'
import { toGroupMeetingFor } from '../common/mappers'
import { toFormAnswers } from '../forms/rules'
import type { PrismaService } from '../prisma/prisma.service'
import { OpenPositionsService } from '../services/open-positions.controller'
import { YEAR } from './future'

/** Ce que Prisma rend quand la ligne désignée vient d'être supprimée, malgré ses types : null. Voir common/snapshot.ts. */
const DELETED = null as never
const date = new Date(`${YEAR}-01-06T10:00:00Z`)

describe('ligne désignée supprimée entre deux lectures', () => {
  it('réservation dont l’événement vient d’être supprimé : la salle est libre', async () => {
    const tx = {
      $queryRaw: async () => [],
      $executeRaw: async () => 0,
      resource: { findMany: async () => [{ id: 'salle', name: 'Salle', kind: 'room', quantity: 1 }] },
      resourceBooking: { findMany: async () => [{ resourceId: 'salle', quantity: 1, event: DELETED }] },
    }
    const service = new CalendarService({} as PrismaService, {} as never)
    const bookings = [{ resourceId: 'salle', quantity: 1 }]
    expect(await service['checkBookings'](tx as never, null, date, 60, bookings)).toEqual(bookings)
  })

  it('autre service dont le plan vient d’être supprimé : il n’empêche pas de prendre un poste', async () => {
    const tx = {
      assignment: { count: async () => 0, findMany: async () => [{ plan: DELETED }] },
      unavailability: { count: async () => 0 },
    }
    const open = { planId: 'p', teamId: 't', position: 'son', seats: 1, plan: { date, items: [] } }
    await expect(new OpenPositionsService({} as PrismaService)['checkSeat'](tx as never, open as never, 'x')).resolves.toBeUndefined()
  })

  it('rencontre dont le groupe vient d’être supprimé, réponse dont la question vient de l’être', () => {
    const meeting = { id: 'm', groupId: 'g', start: date, end: date, responses: [], group: DELETED }
    expect(toGroupMeetingFor({ role: 'member', personId: 'x' } as AuthUser)(meeting as never)).not.toHaveProperty('responses')
    expect(toFormAnswers([{ questionId: 'q', question: DELETED } as never])).toEqual([])
  })
})
