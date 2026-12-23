import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, type ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { AuthUser } from '@rassemble/shared'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { beforeEach, describe, expect, it } from 'vitest'
import { RolesGuard } from '../auth/guards'
import { BootstrapService } from '../bootstrap/bootstrap.controller'
import { CalendarService, CreateEventDto } from '../calendar/calendar.controller'
import type { RegistrationsService } from '../calendar/registrations.controller'
import { CreateEventRequestDto, EventRequestsController, EventRequestsService, MAX_PENDING } from '../event-requests/event-requests.controller'
import type * as db from '../generated/prisma/client'
import type { OrganizationService } from '../organization/organization.controller'
import type { PrismaService } from '../prisma/prisma.service'
import { creationTable } from './creations'

const admin: AuthUser = { id: 'u-admin', email: 'a@exemple.fr', role: 'admin', personId: 'p-admin' }
const sophie: AuthUser = { id: 'u1', email: 's@exemple.fr', role: 'member', personId: 'p1' }
const thomas: AuthUser = { id: 'u2', email: 't@exemple.fr', role: 'member', personId: 'p2' }

const valid = { title: 'Atelier peinture', start: '2099-01-10T14:00:00.000Z', durationMin: 120, roomId: 'salle-1' }
const asEvent = { title: 'Atelier peinture', category: 'communaute', start: valid.start, durationMin: 120, location: 'Salle 1', checkInEnabled: true, bookings: [{ resourceId: 'salle-1', quantity: 1 }] }

const dto = (over: object = {}) => plainToInstance(CreateEventRequestDto, { ...valid, ...over })
const eventDto = (over: object = {}) => plainToInstance(CreateEventDto, { ...asEvent, ...over })

async function errors(body: object) {
  const list = await validate(plainToInstance(CreateEventRequestDto, body), { whitelist: true, forbidNonWhitelisted: true })
  return list.map((e) => e.property)
}

describe('CreateEventRequestDto', () => {
  it('accepte une demande complète, ou sans lieu, description ni salle', async () => {
    expect(await errors({ ...valid, location: 'Salle 1', description: 'Matériel fourni' })).toEqual([])
    expect(await errors({ ...valid, roomId: undefined })).toEqual([])
  })

  it('exige titre, date réelle et durée entre 1 minute et 24 heures', async () => {
    expect((await errors({ title: ' ', start: 'demain' })).sort()).toEqual(['durationMin', 'start', 'title'])
    expect(await errors({ ...valid, start: '2099-02-30T10:00:00Z' })).toEqual(['start'])
    for (const durationMin of [0, 1441, 1.5]) expect(await errors({ ...valid, durationMin }), String(durationMin)).toEqual(['durationMin'])
  })

  it('refuse un auteur, un état ou un événement envoyés par le formulaire', async () => {
    for (const extra of [{ authorId: 'p2' }, { status: 'accepted' }, { eventId: 'e1' }]) expect(await errors({ ...valid, ...extra })).toEqual(Object.keys(extra))
  })
})

type Row = Record<string, unknown> & { id: string }

/** In-memory tables with real rollback: a transaction that throws leaves them untouched. */
function fakePrisma() {
  let requests: Row[] = []
  let events: Row[] = []
  const matches = (r: Row, where: Record<string, unknown>) => Object.entries(where).every(([k, v]) => r[k] === v)
  const resources = [
    { id: 'salle-1', name: 'Salle 1', kind: 'room', quantity: 1 },
    { id: 'sono', name: 'Sono', kind: 'equipment', quantity: 1 },
  ]
  const find = async ({ where }: { where: { id: string } }) => requests.find((r) => r.id === where.id) ?? null
  const prisma = {
    $queryRaw: async () => [],
    creation: creationTable(),
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      const before = [requests, events]
      try {
        return await fn(prisma)
      } catch (err) {
        ;[requests, events] = before
        throw err
      }
    },
    resource: {
      count: async ({ where }: { where: Record<string, unknown> }) => resources.filter((r) => matches(r, where)).length,
      findMany: async ({ where }: { where: { id: { in: string[] } } }) => resources.filter((r) => where.id.in.includes(r.id)),
    },
    resourceBooking: {
      findMany: async () => events.flatMap((event) => (event.bookings as object[]).map((b) => ({ ...b, event }))),
    },
    registration: { groupBy: async () => [] },
    calendarEvent: {
      create: async ({ data }: { data: Row & { bookings: { create: object[] } } }) => {
        const event = { ...data, id: data.id ?? `ev-${events.length + 1}`, description: data.description ?? null, bookings: data.bookings.create }
        events = [...events, event]
        return event
      },
      findUniqueOrThrow: async ({ where }: { where: { id: string } }) => events.find((e) => e.id === where.id)!,
    },
    eventRequest: {
      count: async ({ where }: { where: Record<string, unknown> }) => requests.filter((r) => matches(r, where)).length,
      create: async ({ data }: { data: Partial<db.EventRequest> }) => {
        const r = { location: '', description: '', roomId: null, eventId: null, status: 'pending', rejectionReason: '', reviewedAt: null, createdAt: new Date(), ...data, id: data.id ?? `r-${requests.length + 1}` }
        requests = [...requests, r]
        return r
      },
      findUnique: find,
      findUniqueOrThrow: find,
      update: async ({ where, data }: { where: { id: string }; data: object }) => {
        requests = requests.map((r) => (r.id === where.id ? { ...r, ...data } : r))
        return find({ where })
      },
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: object }) => {
        const count = requests.filter((r) => matches(r, where)).length
        requests = requests.map((r) => (matches(r, where) ? { ...r, ...data } : r))
        return { count }
      },
      deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
        const count = requests.filter((r) => matches(r, where)).length
        requests = requests.filter((r) => !matches(r, where))
        return { count }
      },
    },
  }
  const client = prisma as unknown as PrismaService
  const calendar = new CalendarService(client, {} as RegistrationsService)
  return { service: new EventRequestsService(client, calendar), calendar, request: (id: string) => requests.find((r) => r.id === id), events: () => events }
}

describe('EventRequestsService', () => {
  let fake: ReturnType<typeof fakePrisma>
  let service: EventRequestsService
  beforeEach(() => {
    fake = fakePrisma()
    service = fake.service
  })

  it('un membre crée une demande en attente, à son nom, sans créer d’événement', async () => {
    expect(await service.create(sophie, dto({ id: 'x1' }))).toMatchObject({ status: 'pending', authorId: 'p1', roomId: 'salle-1' })
    expect(fake.events()).toEqual([])
  })

  it('refuse une date passée et une salle inconnue ou qui est du matériel', async () => {
    await expect(service.create(sophie, dto({ start: '2000-01-01T10:00:00Z' }))).rejects.toThrow(BadRequestException)
    await expect(service.create(sophie, dto({ roomId: 'inconnue' }))).rejects.toThrow('Salle introuvable')
    await expect(service.create(sophie, dto({ roomId: 'sono' }))).rejects.toThrow('Salle introuvable')
  })

  it('limite les demandes en attente par personne ; une demande traitée ou retirée libère une place', async () => {
    for (let i = 1; i <= MAX_PENDING; i++) await service.create(sophie, dto({ id: `x${i}` }))
    await expect(service.create(sophie, dto())).rejects.toThrow(ConflictException)
    await service.create(thomas, dto())
    await service.reject('x1', { reason: 'Complet' })
    await service.create(sophie, dto({ id: 'y1' }))
    await expect(service.create(sophie, dto())).rejects.toThrow(ConflictException)
    await service.remove(sophie, 'x2')
    await service.create(sophie, dto({ id: 'y2' }))
  })

  it('un membre retire sa demande, pas celle d’un autre, et plus une fois traitée', async () => {
    await service.create(sophie, dto({ id: 'x1' }))
    await expect(service.remove(thomas, 'x1')).rejects.toThrow(ForbiddenException)
    await service.reject('x1', { reason: 'Complet' })
    await expect(service.remove(sophie, 'x1')).rejects.toThrow(ConflictException)
    await service.create(sophie, dto({ id: 'x2' }))
    await service.remove(sophie, 'x2')
    expect(fake.request('x2')).toBeUndefined()
    await expect(service.remove(sophie, 'x2')).rejects.toThrow(NotFoundException)
  })

  it('l’acceptation crée l’événement tel que corrigé par l’admin et le relie à la demande', async () => {
    await service.create(sophie, dto({ id: 'x1' }))
    const { request, event } = await service.accept(admin, 'x1', eventDto({ title: 'Atelier dessin', durationMin: 60 }))
    expect(event).toMatchObject({ title: 'Atelier dessin', durationMin: 60, bookings: [{ resourceId: 'salle-1', quantity: 1 }] })
    expect(request).toMatchObject({ status: 'accepted', eventId: event.id, title: 'Atelier peinture' })
    expect(fake.events()).toHaveLength(1)
  })

  it('une salle déjà prise laisse la demande en attente, sans événement ; une autre heure passe ensuite', async () => {
    await fake.calendar.createEvent(admin, eventDto({ title: 'Répétition' }))
    await service.create(sophie, dto({ id: 'x1' }))
    await expect(service.accept(admin, 'x1', eventDto())).rejects.toThrow('« Salle 1 » est déjà réservée pour « Répétition »')
    expect(fake.request('x1')).toMatchObject({ status: 'pending', eventId: null, reviewedAt: null })
    expect(fake.events()).toHaveLength(1)
    expect((await service.accept(admin, 'x1', eventDto({ start: '2099-01-10T17:00:00.000Z' }))).request.status).toBe('accepted')
  })

  it('une demande n’est traitée qu’une fois', async () => {
    await service.create(sophie, dto({ id: 'x1' }))
    await service.accept(admin, 'x1', eventDto({ bookings: [] }))
    await expect(service.accept(admin, 'x1', eventDto({ bookings: [] }))).rejects.toThrow(ConflictException)
    await expect(service.reject('x1', { reason: 'Trop tard' })).rejects.toThrow(ConflictException)
    expect(fake.events()).toHaveLength(1)
    await expect(service.accept(admin, 'inconnue', eventDto())).rejects.toThrow(NotFoundException)
  })

  it('un refus exige un motif, que l’auteur reçoit', async () => {
    await service.create(sophie, dto({ id: 'x1' }))
    await expect(service.reject('x1', {})).rejects.toThrow(BadRequestException)
    expect(fake.request('x1')?.status).toBe('pending')
    expect(await service.reject('x1', { reason: 'Déjà prévu' })).toMatchObject({ status: 'rejected', rejectionReason: 'Déjà prévu' })
  })

  it('un admin supprime une demande acceptée sans toucher à l’événement', async () => {
    await service.create(sophie, dto({ id: 'x1' }))
    await service.accept(admin, 'x1', eventDto())
    await service.remove(admin, 'x1')
    expect(fake.request('x1')).toBeUndefined()
    expect(fake.events()).toHaveLength(1)
  })
})

describe('Droits', () => {
  const can = (handler: 'create' | 'accept' | 'reject' | 'remove', role: string) =>
    new RolesGuard(new Reflector()).canActivate({
      getHandler: () => EventRequestsController.prototype[handler],
      getClass: () => EventRequestsController,
      switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
    } as unknown as ExecutionContext)

  it('seul un admin accepte ou refuse', () => {
    for (const handler of ['accept', 'reject'] as const) {
      expect(() => can(handler, 'member')).toThrow(ForbiddenException)
      expect(can(handler, 'admin')).toBe(true)
    }
    for (const handler of ['create', 'remove'] as const) expect(can(handler, 'member')).toBe(true)
  })

  it('/bootstrap ne charge pour un membre que ses propres demandes, et tout pour un admin', async () => {
    const asked: unknown[] = []
    const prisma = new Proxy(
      {},
      {
        get: (_, table) => table === '$queryRaw' ? async () => [] : ({
          findMany: async (args?: { where?: unknown }) => {
            if (table === 'eventRequest') asked.push(args?.where)
            return []
          },
          groupBy: async () => [],
        }),
      },
    ) as unknown as PrismaService
    const bootstrap = new BootstrapService(prisma, { get: async () => ({}) } as unknown as OrganizationService)
    await bootstrap.load(sophie)
    await bootstrap.load(admin)
    expect(asked).toEqual([{ authorId: 'p1' }, {}])
  })
})
