import { BadRequestException, Body, ConflictException, Controller, Delete, HttpCode, Injectable, Module, NotFoundException, Param, Post } from '@nestjs/common'
import type { AuthUser } from '@rassemble/shared'
import { Transform } from 'class-transformer'
import { IsDateString, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator'
import { can, CurrentUser, Delegate, Roles } from '../auth/decorators'
import { CalendarModule, CalendarService, CreateEventDto } from '../calendar/calendar.controller'
import { MAX_DURATION_MIN } from '../calendar/rules'
import { Clearable } from '../common/clearable'
import { lockBookings } from '../common/locks'
import { toEventRequest } from '../common/mappers'
import { createOnce } from '../common/once'
import { RefusalDto, removeRequest, reviewColumns, tooLong, trim } from '../common/requests'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'

/** Requests one person may have waiting for a review. */
export const MAX_PENDING = 5

/** Same limits as an event (CreateEventDto), so a request can always be accepted as it is. */
export class CreateEventRequestDto {
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le titre est obligatoire.' }) @MaxLength(120, { message: tooLong }) title: string
  @IsDateString({ strict: true }, { message: 'Date invalide.' }) start: string
  @IsInt() @Min(1, { message: 'Indiquez la durée.' }) @Max(MAX_DURATION_MIN, { message: 'Un événement dure 24 heures au plus.' }) durationMin: number
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200, { message: tooLong }) location?: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(1000, { message: tooLong }) description?: string
  /** Room wished for: checked against the calendar only when an admin accepts. */
  @Clearable() @IsString() roomId?: string | null
}

@Injectable()
export class EventRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly calendar: CalendarService,
  ) {}

  /** Anyone signed in may propose; the author is always the session's person. */
  async create(user: AuthUser, dto: CreateEventRequestDto) {
    const start = new Date(dto.start)
    if (Number.isNaN(start.getTime())) throw new BadRequestException('Date invalide.')
    const create = async (tx: Prisma.TransactionClient) => {
      if (start.getTime() < Date.now()) throw new BadRequestException('Cette date est déjà passée.')
      // One request at a time per person, so two sent together cannot both take the last place.
      await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtext(${`event-requests:${user.personId}`}))) AS l`
      const pending = await tx.eventRequest.count({ where: { authorId: user.personId, status: 'pending' } })
      if (pending >= MAX_PENDING) throw new ConflictException(`Vous avez déjà ${MAX_PENDING} demandes en attente. Attendez une réponse ou retirez-en une.`)
      if (dto.roomId && !(await tx.resource.count({ where: { id: dto.roomId, kind: 'room' } }))) throw new BadRequestException('Salle introuvable.')
      return toEventRequest(await tx.eventRequest.create({ data: { ...dto, start, authorId: user.personId } }))
    }
    return createOnce(this.prisma, { user, kind: 'eventRequest', request: dto }, create, async (tx, id) => {
      const row = await tx.eventRequest.findUnique({ where: { id } })
      return row && toEventRequest(row)
    })
  }

  /**
   * Creates the event as the admin confirmed it, in the same transaction as the review: if a room
   * is taken, nothing is written and the request stays pending. Taking the request first locks its
   * row, so of two simultaneous reviews (or a withdrawal) only one succeeds.
   */
  accept(user: AuthUser, id: string, dto: CreateEventDto) {
    const create = async (tx: Prisma.TransactionClient) => {
      // Before the request's row: deleting a room takes both too (see common/locks.ts).
      if (dto.bookings?.length) await lockBookings(tx)
      await this.review(tx, id, reviewColumns('accepted'))
      const event = await this.calendar.createEventIn(tx, dto)
      const request = await tx.eventRequest.update({ where: { id }, data: { eventId: event.id } })
      return { request: toEventRequest(request), event }
    }
    return createOnce(this.prisma, { user, kind: 'event', request: { ...dto, requestId: id } }, create, async (tx, eventId) => {
      const request = await tx.eventRequest.findFirst({ where: { id, eventId } })
      return request && { request: toEventRequest(request), event: await this.calendar.load(tx, eventId) }
    })
  }

  async reject(id: string, dto: RefusalDto) {
    await this.review(this.prisma, id, reviewColumns('rejected', dto.reason))
    return toEventRequest(await this.prisma.eventRequest.findUniqueOrThrow({ where: { id } }))
  }

  /** Removing a request never removes the event it created. */
  remove(user: AuthUser, id: string) {
    return removeRequest(this.prisma.eventRequest, user, id, 'Demande introuvable', can(user, 'events'))
  }

  /** Only a pending request can be reviewed, once. */
  private async review(tx: Prisma.TransactionClient, id: string, data: ReturnType<typeof reviewColumns>) {
    const { count } = await tx.eventRequest.updateMany({ where: { id, status: 'pending' }, data })
    if (count) return
    const request = await tx.eventRequest.findUnique({ where: { id }, select: { status: true } })
    if (!request) throw new NotFoundException('Demande introuvable')
    throw new ConflictException(`Cette demande a déjà été ${request.status === 'accepted' ? 'acceptée' : 'refusée'}.`)
  }
}

/** Open to members for their own requests (checked in the service); review is for admins. */
@Controller('event-requests')
export class EventRequestsController {
  constructor(private readonly service: EventRequestsService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateEventRequestDto) {
    return this.service.create(user, dto)
  }

  /** The body is the event to create: the request, corrected if needed. */
  @Roles('admin') @Delegate('events')
  @Post(':id/accept')
  accept(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CreateEventDto) {
    return this.service.accept(user, id, dto)
  }

  @Roles('admin') @Delegate('events')
  @Post(':id/reject')
  reject(@Param('id') id: string, @Body() dto: RefusalDto) {
    return this.service.reject(id, dto)
  }

  @Delete(':id') @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.remove(user, id)
  }
}

@Module({ imports: [CalendarModule], controllers: [EventRequestsController], providers: [EventRequestsService] })
export class EventRequestsModule {}
