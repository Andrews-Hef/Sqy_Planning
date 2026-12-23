import 'reflect-metadata'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, type ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { beforeEach, describe, expect, it } from 'vitest'
import { RolesGuard } from '../auth/guards'
import { BootstrapService } from '../bootstrap/bootstrap.controller'
import { CalendarService } from '../calendar/calendar.controller'
import type { RegistrationsService } from '../calendar/registrations.controller'
import { Prisma } from '../generated/prisma/client'
import { CreateHeadcountDto, HeadcountsController, HeadcountsService } from '../headcounts/headcounts.controller'
import { headcountsCsv } from '../headcounts/rules'
import type { OrganizationService } from '../organization/organization.controller'
import type { PrismaService } from '../prisma/prisma.service'
import type { OpenPositionsService } from '../services/open-positions.controller'
import { PlansService } from '../services/plans.controller'
import { creationTable } from './creations'
import { ADMIN } from './users'

const PAST = new Date('2020-01-05T09:00:00Z')
const FUTURE = '2099-01-04T09:00:00.000Z'

type Row = { id: string; eventId: string | null; planId: string | null; total: number; adults: number | null; children: number | null }
type Dated = Record<string, unknown> & { id: string }

/** In-memory tables with the unique keys of the database, and a real rollback. */
class FakeDb {
  counts: Row[] = []
  events: Dated[] = [
    { id: 'e-past', title: '=Concert', start: PAST, durationMin: 60, bookings: [] },
    { id: 'e-future', title: 'Repas', start: new Date(FUTURE), durationMin: 60, bookings: [] },
  ]
  plans: Dated[] = [
    { id: 'p-past', title: 'Culte', date: PAST, items: [], assignments: [] },
    { id: 'p-future', title: 'Culte', date: new Date(FUTURE), items: [], assignments: [] },
  ]

  private table(name: 'events' | 'plans') {
    const find = async ({ where }: { where: { id: string } }) => this[name].find((r) => r.id === where.id) ?? null
    return {
      findUnique: find,
      findUniqueOrThrow: find,
      update: async ({ where, data }: { where: { id: string }; data: object }) => {
        this[name] = this[name].map((r) => (r.id === where.id ? { ...r, ...data } : r))
        return find({ where })
      },
    }
  }
  calendarEvent = this.table('events')
  plan = this.table('plans')
  registration = { groupBy: async () => [] }
  headcount = {
    create: async ({ data }: { data: Partial<Row> & { total: number } }) => {
      const row = { eventId: null, planId: null, adults: null, children: null, ...data, id: data.id ?? `h${this.counts.length}` }
      if (this.counts.some((c) => (row.eventId && c.eventId === row.eventId) || (row.planId && c.planId === row.planId))) {
        throw new Prisma.PrismaClientKnownRequestError('Unique', { code: 'P2002', clientVersion: 'test' })
      }
      this.counts = [...this.counts, row]
      return row
    },
    updateMany: async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => {
      const count = this.counts.filter((c) => c.id === where.id).length
      this.counts = this.counts.map((c) => (c.id === where.id ? { ...c, ...data } : c))
      return { count }
    },
    deleteMany: async ({ where }: { where: { id: string } }) => {
      const before = this.counts.length
      this.counts = this.counts.filter((c) => c.id !== where.id)
      return { count: before - this.counts.length }
    },
    findUniqueOrThrow: async ({ where }: { where: { id: string } }) => this.counts.find((c) => c.id === where.id),
    findFirst: async ({ where }: { where: Partial<Row> }) => this.counts.find((c) => (where.eventId ? c.eventId === where.eventId : c.planId === where.planId)) ?? null,
    findMany: async () =>
      this.counts.map((c) => ({ ...c, event: this.events.find((e) => e.id === c.eventId) ?? null, plan: this.plans.find((p) => p.id === c.planId) ?? null })),
  }
  $queryRaw = async () => []
  creation = creationTable()
  $transaction = async <T>(fn: (tx: this) => Promise<T>) => {
    const before = [this.counts, this.events, this.plans] as const
    try {
      return await fn(this)
    } catch (err) {
      ;[this.counts, this.events, this.plans] = before
      throw err
    }
  }
}

let db: FakeDb
let service: HeadcountsService
beforeEach(() => {
  db = new FakeDb()
  service = new HeadcountsService(db as unknown as PrismaService)
})

describe('comptages', () => {
  it('note un total, avec ou sans détail, pour un événement ou une célébration', async () => {
    expect(await service.create(ADMIN, { id: 'h1', eventId: 'e-past', total: 80 })).toEqual({ id: 'h1', eventId: 'e-past', planId: undefined, total: 80, adults: undefined, children: undefined })
    expect(await service.create(ADMIN, { planId: 'p-past', total: 80, adults: 60, children: 20 })).toMatchObject({ planId: 'p-past', adults: 60, children: 20 })
  })

  it('un seul comptage par événement ou célébration', async () => {
    await service.create(ADMIN, { planId: 'p-past', total: 80 })
    await expect(service.create(ADMIN, { planId: 'p-past', total: 90 })).rejects.toThrow('Un comptage existe déjà')
    expect(db.counts).toMatchObject([{ total: 80 }])
  })

  it('refuse un événement ou une célébration à venir, inconnu, ou les deux à la fois', async () => {
    await expect(service.create(ADMIN, { eventId: 'e-future', total: 1 })).rejects.toThrow(ConflictException)
    await expect(service.create(ADMIN, { planId: 'p-future', total: 1 })).rejects.toThrow(ConflictException)
    await expect(service.create(ADMIN, { planId: 'e-past', total: 1 })).rejects.toThrow(NotFoundException)
    await expect(service.create(ADMIN, { total: 1 })).rejects.toThrow(BadRequestException)
    await expect(service.create(ADMIN, { eventId: 'e-past', planId: 'p-past', total: 1 })).rejects.toThrow(BadRequestException)
    expect(db.counts).toEqual([])
  })

  it('le détail complet fait le total ; partiel, il ne le dépasse pas', async () => {
    await expect(service.create(ADMIN, { eventId: 'e-past', total: 80, adults: 60, children: 10 })).rejects.toThrow('Adultes et enfants font 70, pas 80.')
    await expect(service.create(ADMIN, { eventId: 'e-past', total: 80, children: 81 })).rejects.toThrow('Le détail dépasse le total.')
    expect(await service.create(ADMIN, { eventId: 'e-past', total: 80, children: 0 })).toMatchObject({ children: 0, adults: undefined })
  })

  it('se modifie (un détail absent est effacé) et se supprime', async () => {
    await service.create(ADMIN, { id: 'h1', eventId: 'e-past', total: 80, adults: 60, children: 20 })
    expect(await service.update('h1', { total: 85, adults: 70 })).toMatchObject({ total: 85, adults: 70, children: undefined })
    await expect(service.update('h1', { total: 10, adults: 11 })).rejects.toThrow(BadRequestException)
    await service.remove('h1')
    await expect(service.remove('h1')).rejects.toThrow(NotFoundException)
    await expect(service.update('h1', { total: 1 })).rejects.toThrow(NotFoundException)
  })

  it('le formulaire exige un total entier positif', async () => {
    const errors = async (body: object) => (await validate(plainToInstance(CreateHeadcountDto, body))).map((e) => e.property)
    expect(await errors({ eventId: 'e1', total: 0, adults: null })).toEqual([])
    for (const total of [undefined, null, -1, 1.5, '12', 100_001]) expect(await errors({ eventId: 'e1', total }), String(total)).toEqual(['total'])
    expect(await errors({ eventId: 'e1', total: 5, adults: -1, children: 0.5 })).toEqual(['adults', 'children'])
  })
})

describe('événement ou plan déjà compté', () => {
  const events = () => new CalendarService(db as unknown as PrismaService, { promote: async () => undefined } as unknown as RegistrationsService)
  const plans = () => new PlansService(db as unknown as PrismaService, {} as OpenPositionsService)

  it('ne peut pas être déplacé dans le futur, et garde alors son ancienne date', async () => {
    await service.create(ADMIN, { id: 'h1', eventId: 'e-past', total: 80 })
    await service.create(ADMIN, { id: 'h2', planId: 'p-past', total: 80 })
    await expect(events().updateEvent('e-past', { start: FUTURE })).rejects.toThrow('Un comptage est déjà noté')
    await expect(plans().update('p-past', { date: FUTURE })).rejects.toThrow('Un comptage est déjà noté')
    expect([db.events[0].start, db.plans[0].date]).toEqual([PAST, PAST])
  })

  it('reste modifiable, et déplaçable une fois le comptage supprimé', async () => {
    await service.create(ADMIN, { id: 'h1', planId: 'p-past', total: 80 })
    await plans().update('p-past', { title: 'Culte de Noël', date: '2020-01-12T09:00:00Z' })
    expect(db.plans[0].title).toBe('Culte de Noël')
    await service.remove('h1')
    await plans().update('p-past', { date: FUTURE })
    expect(db.plans[0].date).toEqual(new Date(FUTURE))
  })

  it('ne change pas l’identifiant d’un événement ou d’un plan lors d’une modification', async () => {
    await events().updateEvent('e-past', { id: 'p-past', title: 'Concert renommé' })
    await plans().update('p-past', { id: 'e-past', title: 'Culte renommé' })
    expect(db.events[0]).toMatchObject({ id: 'e-past', title: 'Concert renommé' })
    expect(db.plans[0]).toMatchObject({ id: 'p-past', title: 'Culte renommé' })
  })
})

/** The rules above only hold if the database enforces them: the migration must keep them. */
describe('migration', () => {
  const sql = readFileSync(join(__dirname, '../../prisma/migrations/20261224140000_comptage/migration.sql'), 'utf8')

  it.each(['eventId', 'planId'])('%s : unique, et le comptage est supprimé avec son événement ou son plan', (column) => {
    expect(sql).toContain(`CREATE UNIQUE INDEX "headcounts_${column}_key" ON "headcounts"("${column}")`)
    expect(sql).toMatch(new RegExp(`FOREIGN KEY \\("${column}"\\) REFERENCES "\\w+"\\("id"\\) ON DELETE CASCADE`))
  })

  it('exactement une des deux références', () => {
    expect(sql).toContain('CHECK (num_nonnulls("eventId", "planId") = 1)')
  })
})

describe('export CSV', () => {
  it('du plus récent au plus ancien, à l’heure de l’église, formules neutralisées, détail absent laissé vide', async () => {
    await service.create(ADMIN, { eventId: 'e-past', total: 80, children: 0 })
    expect(await service.exportCsv()).toBe('\uFEFF"Date";"Heure";"Type";"Titre";"Total";"Adultes";"Enfants"\r\n"2020-01-05";"10:00";"Événement";"\'=Concert";"80";"";"0"\r\n')
    const csv = headcountsCsv([
      { start: PAST, kind: 'plan', title: 'Ancien', total: 1 },
      { start: new Date('2021-01-01T09:00:00Z'), kind: 'plan', title: 'Récent', total: 2 },
    ])
    expect(csv.indexOf('Récent')).toBeLessThan(csv.indexOf('Ancien'))
  })
})

describe('droits', () => {
  it.each(['create', 'update', 'remove', 'exportCsv'] as const)('%s : admin seulement', (handler) => {
    const can = (role: string) =>
      new RolesGuard(new Reflector()).canActivate({
        getHandler: () => HeadcountsController.prototype[handler],
        getClass: () => HeadcountsController,
        switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
      } as unknown as ExecutionContext)
    expect(() => can('member')).toThrow(ForbiddenException)
    expect(can('admin')).toBe(true)
  })

  it('/bootstrap : un admin reçoit les comptages, un membre rien, et la table n’est même pas lue pour lui', async () => {
    const read: string[] = []
    const prisma = new Proxy(
      {},
      {
        get: (_, table: string) => table === '$queryRaw' ? async () => [] : ({
          findMany: async () => {
            read.push(table)
            return table === 'headcount' ? [{ id: 'h1', eventId: 'e1', planId: null, total: 80, adults: null, children: null }] : []
          },
          groupBy: async () => [],
        }),
      },
    ) as unknown as PrismaService
    const load = (role: 'admin' | 'member') =>
      new BootstrapService(prisma, { get: async () => ({}) } as unknown as OrganizationService).load({ id: 'u1', email: 'x@exemple.fr', role, personId: 'p1' })
    expect('headcounts' in (await load('member'))).toBe(false)
    expect(read).not.toContain('headcount')
    expect((await load('admin')).headcounts).toEqual([{ id: 'h1', eventId: 'e1', total: 80 }])
  })
})
