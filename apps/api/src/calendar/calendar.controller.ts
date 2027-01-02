import { randomUUID } from 'node:crypto'
import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, HttpCode, Injectable, Module, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import { PartialType } from '@nestjs/swagger'
import type { AuthUser, CalendarEvent, ChildArrival } from '@rassemble/shared'
import { Transform, Type } from 'class-transformer'
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator'
import { fromEvent } from '../announcements/announcements.controller'
import { can, CurrentUser, Delegate, isAdmin, Roles } from '../auth/decorators'
import { Clearable } from '../common/clearable'
import { addDays, daysBetween } from '../common/days'
import { holdPeople, lockBookings, lockChildCodes, lockEvent, lockRow } from '../common/locks'
import { EVENT_INCLUDE, seatCounts, toCheckIn, toEvent } from '../common/mappers'
import { createOnce, idWithin, LONG, replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import { trim } from '../common/requests'
import type { CheckIn, Prisma } from '../generated/prisma/client'
import { wallClock, zonedInstant } from '../groups/rules'
import { checkCountedDate } from '../headcounts/rules'
import { CHOICE_ID } from '../list-choices/rules'
import { PrismaService } from '../prisma/prisma.service'
import { checkInAudience, Concerns } from '../realtime/audience'
import { newCode, readCode } from './child-code'
import { EventImportController, EventImportService } from './event-import.controller'
import { AllocationsController, AllocationsService } from './allocations.controller'
import { RegistrationsController, RegistrationsService } from './registrations.controller'
import { ResourcesController, ResourcesService } from './resources.controller'
import { bookingConflicts, eventFields, MAX_DURATION_MIN, MAX_SERIES_DAYS } from './rules'
import { SubscriptionController, SubscriptionService } from './subscription.controller'

const DAY = /^\d{4}-\d{2}-\d{2}$/

export class BookingDto {
  @IsString() resourceId: string
  @IsInt() @Min(1) @Max(10_000) quantity: number
}

export class RegistrationSettingsDto {
  /** Seats available; null or absent = unlimited. */
  @Clearable() @IsInt() @Min(1) @Max(100_000) capacity?: number | null
  /** Last day to sign up (inclusive); null or absent = until the event starts. */
  @Clearable() @Matches(DAY, { message: 'Date limite invalide.' }) @IsDateString({}, { message: 'Date limite invalide.' }) deadline?: string | null
  @IsInt() @Min(1) @Max(20) maxPerSignup: number
  @Transform(trim) @IsString() @MaxLength(200) question: string
}

export class CreateEventDto {
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le titre est obligatoire.' }) @MaxLength(120) title: string
  @Matches(CHOICE_ID) category: string
  @IsDateString() start: string
  @IsInt() @Min(0) @Max(MAX_DURATION_MIN) durationMin: number
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) location?: string
  @Clearable() @IsString() @MaxLength(1000) description?: string | null
  @IsBoolean() checkInEnabled: boolean
  /** Replaces all the event's bookings when present. */
  @IsOptional() @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => BookingDto) bookings?: BookingDto[]
  /** Settings to open sign-ups; null closes them. */
  @Clearable() @ValidateNested() @Type(() => RegistrationSettingsDto) registration?: RegistrationSettingsDto | null
}

export class CreateSeriesDto extends CreateEventDto {
  /** Days in a row, from `start`, at the same time by the church's clock. */
  @IsInt() @Min(2) @Max(MAX_SERIES_DAYS) dayCount: number
}

class UpdateEventDto extends PartialType(CreateEventDto) {
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

class CheckInDto {
  @IsOptional() @IsUUID() id?: string
  @IsString() personId: string
  /** Id of a CalendarEvent or a Plan. */
  @IsString() eventId: string
  @IsString() @MaxLength(200) eventName: string
  @IsDateString() date: string
}

class ChildCheckInDto extends CheckInDto {
  /** Check-in of a brother or sister: same code. */
  @IsOptional() @IsString() @MaxLength(64) withId?: string
}

class ChildCodeDto {
  @IsString() @MaxLength(64) eventId: string
  @IsString() @IsNotEmpty({ message: 'Entrez le code du parent.' }) @MaxLength(20) code: string
}

class PickupDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Indiquez à qui l’enfant est remis.' }) @MaxLength(100) pickedUpBy: string
}

/** The announcements of an event follow it; members are told that those already published have changed. */
async function moveAnnouncements(tx: Prisma.TransactionClient, eventId: string, { eventDate, ...rest }: ReturnType<typeof fromEvent>) {
  const data = { ...rest, eventDate: new Date(eventDate) }
  await tx.announcement.updateMany({ where: { eventId, status: 'accepted' }, data: { ...data, changedAt: new Date() } })
  await tx.announcement.updateMany({ where: { eventId, status: { not: 'accepted' } }, data })
}

const NO_EVENT = 'Événement introuvable'
const NO_CHECK_IN = 'Pointage introuvable'

type Tx = Prisma.TransactionClient

/** When each day of a series takes place once `opened` starts at `start`: same time for all, and moved by as many days. */
function slotsAfter(opened: Date, start?: string, durationMin?: number) {
  const after = start ? wallClock(new Date(start)) : undefined
  const shift = after ? daysBetween(wallClock(opened).date, after.date) : 0
  return (event: { start: Date; durationMin: number }) => ({
    start: after ? zonedInstant(addDays(wallClock(event.start).date, shift), after.time) : event.start,
    durationMin: durationMin ?? event.durationMin,
  })
}

/** Columns for the sign-up settings: undefined = unchanged, null = closed. */
function registrationColumns(reg: RegistrationSettingsDto | null | undefined) {
  if (reg === undefined) return {}
  if (reg === null) return { registrationEnabled: false }
  return {
    registrationEnabled: true,
    capacity: reg.capacity ?? null,
    registrationDeadline: reg.deadline ? new Date(reg.deadline) : null,
    maxPerSignup: reg.maxPerSignup,
    registrationQuestion: reg.question,
  }
}

@Injectable()
export class CalendarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly registrations: RegistrationsService,
  ) {}

  /** One event as the client sees it, with its seat counts. */
  async load(tx: Tx, id: string) {
    const event = await tx.calendarEvent.findUniqueOrThrow({ where: { id }, include: EVENT_INCLUDE })
    const rows = await tx.registration.groupBy({ by: ['eventId', 'status'], where: { eventId: id }, _sum: { seats: true } })
    return toEvent(event, seatCounts(rows))
  }

  /** Same for several, in order. */
  private async loadAll(tx: Tx, where: Prisma.CalendarEventWhereInput) {
    const events = await tx.calendarEvent.findMany({ where, include: EVENT_INCLUDE, orderBy: { start: 'asc' } })
    const rows = await tx.registration.groupBy({ by: ['eventId', 'status'], where: { event: where }, _sum: { seats: true } })
    const counts = seatCounts(rows)
    return events.map((e) => toEvent(e, counts))
  }

  /**
   * Refuses bookings that clash with other events on the same slot. Runs under a
   * transaction-wide lock so two simultaneous requests cannot both take the last room.
   */
  private async checkBookings(tx: Tx, eventId: string | null, start: Date, durationMin: number, bookings: BookingDto[]) {
    if (bookings.length === 0) return []
    await lockBookings(tx)
    const ids = bookings.map((b) => b.resourceId)
    if (new Set(ids).size !== ids.length) throw new BadRequestException('La même salle ou le même matériel apparaît deux fois.')
    const resources = await tx.resource.findMany({ where: { id: { in: ids } } })
    if (resources.length !== ids.length) throw new BadRequestException('Salle ou matériel introuvable.')
    // A room is booked once, whatever quantity was sent.
    const normalized = bookings.map((b) => ({ ...b, quantity: resources.find((r) => r.id === b.resourceId)?.kind === 'room' ? 1 : b.quantity }))

    const end = new Date(start.getTime() + Math.max(1, durationMin) * 60_000)
    const others = await tx.resourceBooking.findMany({
      where: {
        resourceId: { in: ids },
        event: { id: eventId ? { not: eventId } : undefined, start: { lt: end, gt: new Date(start.getTime() - MAX_DURATION_MIN * 60_000) } },
      },
      include: { event: true },
    })
    const problems = bookingConflicts(
      { start, durationMin },
      normalized,
      resources,
      // No event: just deleted, it holds nothing any more (common/snapshot.ts).
      others
        .filter((o) => (o.event as unknown) !== null)
        .map((o) => ({ resourceId: o.resourceId, quantity: o.quantity, title: o.event.title, start: o.event.start, durationMin: o.event.durationMin })),
    )
    if (problems.length) throw new ConflictException(problems.join(' '))
    return normalized
  }

  createEvent(user: AuthUser, dto: CreateEventDto) {
    return createOnce(
      this.prisma,
      { user, kind: 'event', request: dto },
      (tx) => this.createEventIn(tx, dto),
      async (tx, id) => ((await tx.calendarEvent.count({ where: { id } })) ? this.load(tx, id) : null),
    )
  }

  /** An event that lasts several days: one event a day, all of them or none. `id` is the one of the series. */
  createSeries(user: AuthUser, dto: CreateSeriesDto) {
    return createOnce<CalendarEvent[], CreateSeriesDto>(
      this.prisma,
      { user, kind: 'event', request: dto },
      async (tx) => {
        const { id: seriesId = randomUUID(), dayCount, start, ...event } = dto
        const { date, time } = wallClock(new Date(start))
        // In order, so that a room taken is refused for the first day it is missing.
        for (let n = 0; n < dayCount; n++) {
          await this.createEventIn(tx, { ...event, id: idWithin(seriesId, n), start: zonedInstant(addDays(date, n), time).toISOString() }, seriesId)
        }
        return this.loadAll(tx, { seriesId })
      },
      async (tx, id) => {
        const left = await this.loadAll(tx, { seriesId: id })
        return left.length ? left : null
      },
    )
  }

  /** Creates the event inside the caller's transaction, after checking its bookings. */
  async createEventIn(tx: Tx, dto: CreateEventDto, seriesId?: string) {
    // A check-in refers to either an event or a plan by id. createOnce serializes client-chosen ids.
    if (dto.id && ((await tx.plan.count({ where: { id: dto.id } })) || (await tx.checkIn.count({ where: { eventId: dto.id } })))) {
      throw new ConflictException('Cet élément existe déjà.')
    }
    const { bookings = [], registration, start, ...rest } = dto
    const startDate = new Date(start)
    const checked = await this.checkBookings(tx, null, startDate, dto.durationMin, bookings)
    const created = await tx.calendarEvent.create({
      data: { ...rest, seriesId, start: startDate, ...registrationColumns(registration), bookings: { create: checked } },
    })
    return this.load(tx, created.id)
  }

  async updateEvent(id: string, dto: UpdateEventDto) {
    const { id: _id, previous = {}, bookings, registration, start, ...rest } = dto
    return this.prisma.$transaction(async (tx) => {
      // The three before reading, in this order (common/locks.ts): the bookings checked are those that will be saved.
      await lockBookings(tx)
      await lockEvent(tx, id)
      await lockRow(tx, 'events', id)
      const current = await tx.calendarEvent.findUnique({ where: { id }, include: EVENT_INCLUDE })
      if (!current) throw new NotFoundException(NO_EVENT)
      if (checkPrevious({ ...eventFields(dto), previous: eventFields(previous) }, eventFields({ registration: null, ...toEvent(current) }))) return replayed(await this.load(tx, id))
      const startDate = start ? new Date(start) : current.start
      const durationMin = dto.durationMin ?? current.durationMin
      // New time or new bookings: check the bookings that will apply.
      const wanted = bookings ?? current.bookings
      const checked = await this.checkBookings(tx, id, startDate, durationMin, wanted)
      if (bookings) await tx.resourceBooking.deleteMany({ where: { eventId: id } })
      await tx.calendarEvent.update({
        where: { id },
        data: {
          ...rest,
          ...(start && { start: startDate }),
          ...registrationColumns(registration),
          ...(bookings && { bookings: { create: checked } }),
        },
      })
      await checkCountedDate(tx, { eventId: id }, startDate)
      const location = dto.location ?? current.location
      if (startDate.getTime() !== current.start.getTime() || location !== current.location) await moveAnnouncements(tx, id, fromEvent({ start: startDate, location }))
      // More seats may now be available for people on the waiting list.
      await this.registrations.promote(tx, id)
      return this.load(tx, id)
    })
  }

  /**
   * The same change on this day and on every day of the series still to come: those already past keep what took
   * place. Only the fields sent are written, so a day that differs on another point keeps it. A new day for this
   * event moves the others by as much.
   */
  updateSeries(id: string, dto: UpdateEventDto) {
    const { id: _id, previous = {}, bookings, registration, start, ...rest } = dto
    return this.prisma.$transaction(async (tx) => {
      await lockBookings(tx)
      const ids = await this.holdDays(tx, id)
      const days = await tx.calendarEvent.findMany({ where: { id: { in: ids } }, include: EVENT_INCLUDE, orderBy: { start: 'asc' } })
      const opened = days.find((e) => e.id === id)!
      // Even when this day already holds everything, the others may not.
      checkPrevious({ ...eventFields(dto), previous: eventFields(previous) }, eventFields({ registration: null, ...toEvent(opened) }))

      const slotOf = slotsAfter(opened.start, start, dto.durationMin)
      // Every slot first: a day takes the place of the next one, which has moved too.
      for (const e of days) await tx.calendarEvent.update({ where: { id: e.id }, data: slotOf(e) })
      if (bookings) await tx.resourceBooking.deleteMany({ where: { eventId: { in: ids } } })
      for (const e of days) {
        const slot = slotOf(e)
        const checked = await this.checkBookings(tx, e.id, slot.start, slot.durationMin, bookings ?? e.bookings)
        await tx.calendarEvent.update({ where: { id: e.id }, data: { ...rest, ...registrationColumns(registration), ...(bookings && { bookings: { create: checked } }) } })
        await checkCountedDate(tx, { eventId: e.id }, slot.start)
        const location = dto.location ?? e.location
        if (slot.start.getTime() !== e.start.getTime() || location !== e.location) await moveAnnouncements(tx, e.id, fromEvent({ start: slot.start, location }))
        await this.registrations.promote(tx, e.id)
      }
      return this.loadAll(tx, { id: { in: ids } })
    }, LONG)
  }

  /** Holds this day and those of its series still to come, sign-ups then rows, and gives their ids. */
  private async holdDays(tx: Tx, id: string) {
    const event = await tx.calendarEvent.findUnique({ where: { id }, select: { seriesId: true } })
    if (!event) throw new NotFoundException(NO_EVENT)
    if (!event.seriesId) throw new BadRequestException('Cet événement ne dure qu’un jour.')
    const days = await tx.calendarEvent.findMany({ where: { OR: [{ id }, { seriesId: event.seriesId, start: { gt: new Date() } }] }, select: { id: true }, orderBy: { id: 'asc' } })
    for (const day of days) await lockEvent(tx, day.id)
    const held = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "events" WHERE "id" = ANY(${days.map((d) => d.id)}) ORDER BY "id" FOR UPDATE`
    // Deleted while waiting.
    if (!held.some((d) => d.id === id)) throw new NotFoundException(NO_EVENT)
    return held.map((d) => d.id)
  }

  async removeEvent(user: AuthUser, id: string) {
    await this.prisma.$transaction(async (tx) => {
      await lockEvent(tx, id)
      const events = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "events" WHERE "id" = ${id} FOR UPDATE`
      if (!events.length) throw new NotFoundException(NO_EVENT)
      await this.removeHeld(tx, user, [id])
    })
  }

  /** This day and every day of its series still to come, all of them or none. */
  async removeSeries(user: AuthUser, id: string) {
    await this.prisma.$transaction(async (tx) => this.removeHeld(tx, user, await this.holdDays(tx, id)), LONG)
  }

  private async removeHeld(tx: Tx, user: AuthUser, ids: string[]) {
    const eventId = { in: ids }
    if (!can(user, 'attendance')) {
      const headcount = await tx.headcount.count({ where: { eventId } })
      const checkIns = await tx.checkIn.count({ where: { eventId } })
      if (headcount || checkIns) throw new ForbiddenException('Des présences ont été saisies pour cet événement. Le droit de gestion des présences est nécessaire pour le supprimer.')
    }
    await tx.calendarEvent.deleteMany({ where: { id: eventId } })
  }

  /** Idempotent: checking someone in twice returns the existing check-in. */
  checkIn(user: AuthUser, dto: CheckInDto) {
    return createOnce(
      this.prisma,
      { user, kind: 'checkIn', request: dto },
      async (tx) => toCheckIn(await this.arrive(tx, user, dto)),
      async (tx) => {
        const row = await this.findCheckIn(tx, dto)
        return row && toCheckIn(row)
      },
    )
  }

  private findCheckIn(tx: Tx, { personId, eventId }: CheckInDto) {
    return tx.checkIn.findUnique({ where: { personId_eventId: { personId, eventId } } })
  }

  private async arrive(tx: Tx, user: AuthUser, { id, personId, eventId, eventName, date }: CheckInDto) {
    // Hold the target so it cannot be deleted while recording attendance on it.
    const events = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "events" WHERE "id" = ${eventId} FOR SHARE`
    if (!events.length) {
      const plans = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "plans" WHERE "id" = ${eventId} FOR SHARE`
      if (!plans.length && !isAdmin(user)) throw new NotFoundException(NO_EVENT)
    }
    // Two tablets may send the same person at the same time.
    await holdPeople(tx, [personId])
    return (await this.findCheckIn(tx, { personId, eventId, eventName, date })) ?? (await tx.checkIn.create({ data: { id, personId, eventId, eventName, date: new Date(date), checkedInAt: new Date() } }))
  }

  /** Checks a child in, already counted or not, and gives the code for the parent. */
  childArrives(user: AuthUser, dto: ChildCheckInDto) {
    const answer = (row: CheckIn) => ({ ...toCheckIn(row), code: row.childCode! })
    return createOnce<ChildArrival, ChildCheckInDto>(
      this.prisma,
      { user, kind: 'checkIn', request: dto },
      async (tx) => {
        const row = await this.arrive(tx, user, dto)
        await lockChildCodes(tx, dto.eventId)
        const current = await tx.checkIn.findUniqueOrThrow({ where: { id: row.id } })
        if (current.childCode) throw new ConflictException('Cet enfant a déjà un code pour cet événement.')
        return answer(await tx.checkIn.update({ where: { id: row.id }, data: { childCode: dto.withId ? await this.codeOf(tx, dto.eventId, dto.withId) : await this.freeCode(tx, dto.eventId) } }))
      },
      async (tx) => {
        const row = await this.findCheckIn(tx, dto)
        return row?.childCode ? answer(row) : null
      },
    )
  }

  private async codeOf(tx: Tx, eventId: string, id: string) {
    const sibling = await tx.checkIn.findFirst({ where: { id, eventId, childLeftAt: null } })
    if (!sibling?.childCode) throw new ConflictException('Le premier enfant de cette famille n’est plus là : donnez un nouveau code.')
    return sibling.childCode
  }

  private async freeCode(tx: Tx, eventId: string) {
    const taken = new Set((await tx.checkIn.findMany({ where: { eventId, childCode: { not: null } }, select: { childCode: true } })).map((c) => c.childCode))
    let code = newCode()
    while (taken.has(code)) code = newCode()
    return code
  }

  /** Every child of this code who is still here is given back. */
  async childrenLeave({ eventId, code }: ChildCodeDto) {
    return this.prisma.$transaction(async (tx) => {
      await lockChildCodes(tx, eventId)
      const rows = await tx.checkIn.findMany({ where: { eventId, childCode: readCode(code) }, orderBy: { checkedInAt: 'asc' } })
      if (!rows.length) throw new NotFoundException('Ce code ne correspond à aucun enfant. Ne laissez pas partir l’enfant sans avoir vérifié.')
      const here = rows.filter((r) => !r.childLeftAt)
      if (!here.length) throw new ConflictException('Ce code a déjà servi : les enfants sont notés comme partis.')
      const left = []
      for (const { id } of here) left.push(toCheckIn(await tx.checkIn.update({ where: { id }, data: { childLeftAt: new Date(), childPickedUpBy: '' } })))
      return left
    })
  }

  /** The code was lost: whoever takes the child is written down. */
  childLeaves(id: string, { pickedUpBy }: PickupDto) {
    return this.changeChild(id, (row) => {
      if (row.childLeftAt) throw new ConflictException('Cet enfant est déjà noté comme parti.')
      return { childLeftAt: new Date(), childPickedUpBy: pickedUpBy }
    })
  }

  /** Noted as gone by mistake. The code works again. */
  childStays(id: string) {
    return this.changeChild(id, (row) => (row.childLeftAt ? { childLeftAt: null, childPickedUpBy: '' } : null))
  }

  private changeChild(id: string, change: (row: CheckIn) => Prisma.CheckInUpdateInput | null) {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.checkIn.findUnique({ where: { id } })
      if (!found?.eventId || !found.childCode) throw new NotFoundException(NO_CHECK_IN)
      await lockChildCodes(tx, found.eventId)
      const row = await tx.checkIn.findUnique({ where: { id } })
      if (!row) throw new NotFoundException(NO_CHECK_IN)
      const data = change(row)
      return data ? toCheckIn(await tx.checkIn.update({ where: { id }, data })) : replayed(toCheckIn(row))
    })
  }

  async undoCheckIn(id: string) {
    const { count } = await this.prisma.checkIn.deleteMany({ where: { id } })
    if (!count) throw new NotFoundException(NO_CHECK_IN)
  }
}

@Roles('admin')
@Controller()
export class CalendarController {
  constructor(private readonly service: CalendarService) {}

  @Delegate('events')
  @Post('events')
  createEvent(@CurrentUser() user: AuthUser, @Body() dto: CreateEventDto) {
    return this.service.createEvent(user, dto)
  }

  @Delegate('events')
  @Post('events/series')
  createSeries(@CurrentUser() user: AuthUser, @Body() dto: CreateSeriesDto) {
    return this.service.createSeries(user, dto)
  }

  @Delegate('events')
  @Patch('events/:id/series')
  updateSeries(@Param('id') id: string, @Body() dto: UpdateEventDto) {
    return this.service.updateSeries(id, dto)
  }

  @Delegate('events')
  @Delete('events/:id/series') @HttpCode(204)
  removeSeries(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.removeSeries(user, id)
  }

  @Delegate('events')
  @Patch('events/:id')
  updateEvent(@Param('id') id: string, @Body() dto: UpdateEventDto) {
    return this.service.updateEvent(id, dto)
  }

  @Delegate('events')
  @Delete('events/:id') @HttpCode(204)
  removeEvent(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.removeEvent(user, id)
  }

  @Delegate('attendance')
  @Concerns(checkInAudience)
  @Post('check-ins')
  checkIn(@CurrentUser() user: AuthUser, @Body() dto: CheckInDto) {
    return this.service.checkIn(user, dto)
  }

  @Delegate('attendance')
  @Concerns(checkInAudience)
  @Post('check-ins/children')
  childArrives(@CurrentUser() user: AuthUser, @Body() dto: ChildCheckInDto) {
    return this.service.childArrives(user, dto)
  }

  @Delegate('attendance')
  @Concerns(checkInAudience)
  @Post('check-ins/children/leave') @HttpCode(200)
  childrenLeave(@Body() dto: ChildCodeDto) {
    return this.service.childrenLeave(dto)
  }

  @Delegate('attendance')
  @Concerns(checkInAudience)
  @Post('check-ins/:id/leave') @HttpCode(200)
  childLeaves(@Param('id') id: string, @Body() dto: PickupDto) {
    return this.service.childLeaves(id, dto)
  }

  @Delegate('attendance')
  @Concerns(checkInAudience)
  @Post('check-ins/:id/return') @HttpCode(200)
  childStays(@Param('id') id: string) {
    return this.service.childStays(id)
  }

  @Delegate('attendance')
  @Delete('check-ins/:id') @HttpCode(204)
  undoCheckIn(@Param('id') id: string) {
    return this.service.undoCheckIn(id)
  }
}

@Module({
  controllers: [CalendarController, EventImportController, ResourcesController, RegistrationsController, AllocationsController, SubscriptionController],
  providers: [CalendarService, EventImportService, ResourcesService, RegistrationsService, AllocationsService, SubscriptionService],
  exports: [CalendarService, RegistrationsService],
})
export class CalendarModule {}
