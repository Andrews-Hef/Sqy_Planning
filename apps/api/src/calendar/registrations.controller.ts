import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, HttpCode, Injectable, NotFoundException, Param, Post } from '@nestjs/common'
import type { AuthUser, Registration } from '@rassemble/shared'
import { Transform } from 'class-transformer'
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator'
import { can, CurrentUser } from '../auth/decorators'
import { lockEvent } from '../common/locks'
import { toRegistration } from '../common/mappers'
import { createOnce, idWithin } from '../common/once'
import { trim } from '../common/requests'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { formatDay, initialStatus, MAX_SERIES_DAYS, toPromote, today } from './rules'

export class CreateRegistrationDto {
  @IsOptional() @IsUUID() id?: string
  /** Admins only: who is signed up. Members always sign themselves up. */
  @IsOptional() @IsString() personId?: string
  @IsInt() @Min(1) @Max(100) seats: number
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) answer?: string
}

export class CreateRegistrationsDto extends CreateRegistrationDto {
  /** The days chosen of an event that lasts several days. */
  @IsArray() @ArrayMinSize(1, { message: 'Choisissez au moins un jour.' }) @ArrayMaxSize(MAX_SERIES_DAYS) @ArrayUnique() @IsString({ each: true }) @MaxLength(64, { each: true }) eventIds: string[]
}

type Tx = Prisma.TransactionClient

@Injectable()
export class RegistrationsService {
  constructor(private readonly prisma: PrismaService) {}

  private async confirmedSeats(tx: Tx, eventId: string) {
    const { _sum } = await tx.registration.aggregate({ where: { eventId, status: 'confirmed' }, _sum: { seats: true } })
    return _sum.seats ?? 0
  }

  register(user: AuthUser, eventId: string, dto: CreateRegistrationDto) {
    return createOnce(
      this.prisma,
      { user, kind: 'registration', request: { ...dto, eventId } },
      (tx) => this.signUp(tx, user, eventId, dto),
      async (tx, id) => {
        const row = await tx.registration.findUnique({ where: { id } })
        return row && (can(user, 'events') || row.personId === user.personId) ? toRegistration(row) : null
      },
    )
  }

  /** Several days at once: all of them or none. Each has its own places: some may be confirmed, others waiting. */
  registerAll(user: AuthUser, dto: CreateRegistrationsDto) {
    const rowId = (id: string, eventId: string) => idWithin(id, dto.eventIds.indexOf(eventId))
    return createOnce<Registration[], CreateRegistrationsDto>(
      this.prisma,
      { user, kind: 'registration', request: dto },
      async (tx) => {
        const rows: Registration[] = []
        // Always in this order, or two people choosing the same days could wait for each other.
        for (const eventId of [...dto.eventIds].sort()) rows.push(await this.signUp(tx, user, eventId, { ...dto, id: dto.id && rowId(dto.id, eventId) }, true))
        return rows
      },
      async (tx, id) => {
        const rows = await tx.registration.findMany({ where: { id: { in: dto.eventIds.map((eventId) => rowId(id, eventId)) }, ...(!can(user, 'events') && { personId: user.personId }) } })
        return rows.length ? rows.map(toRegistration) : null
      },
    )
  }

  /** `named`: one day among several, which a refusal has to name. */
  private async signUp(tx: Tx, user: AuthUser, eventId: string, dto: CreateRegistrationDto, named = false) {
    const managed = can(user, 'events')
    const personId = managed && dto.personId ? dto.personId : user.personId
    await lockEvent(tx, eventId)
    const event = await tx.calendarEvent.findUnique({ where: { id: eventId } })
    if (!event) throw new NotFoundException(named ? 'Un des jours choisis n’existe plus. Rechargez la page.' : 'Événement introuvable')
    const day = named ? `${formatDay(event.start)} : ` : ''
    if (!event.registrationEnabled) throw new BadRequestException(`${day}Les inscriptions ne sont pas ouvertes pour cet événement.`)
    // Admins may still add someone late or with more seats (e.g. on the phone).
    if (!managed) {
      if (event.start <= new Date()) throw new BadRequestException(`${day}Cet événement a déjà commencé.`)
      if (event.registrationDeadline && today() > event.registrationDeadline.toISOString().slice(0, 10)) throw new BadRequestException(`${day}Les inscriptions sont closes.`)
      if (dto.seats > event.maxPerSignup) throw new BadRequestException(`${day}Vous pouvez réserver au plus ${event.maxPerSignup} place(s).`)
    }
    const existing = await tx.registration.findUnique({ where: { eventId_personId: { eventId, personId } } })
    if (existing) throw new ConflictException(`${day}${personId === user.personId ? 'Vous avez déjà une inscription pour cet événement.' : 'Cette personne a déjà une inscription.'}`)

    const waiting = await tx.registration.count({ where: { eventId, status: 'waitlist' } })
    const status = initialStatus(event.capacity, await this.confirmedSeats(tx, eventId), waiting, dto.seats)
    return toRegistration(await tx.registration.create({ data: { id: dto.id, eventId, personId, seats: dto.seats, answer: dto.answer ?? '', status } }))
  }

  /** Admins cancel anyone's sign-up; members only their own. Frees seats for the waiting list. */
  async cancel(user: AuthUser, id: string) {
    const row = await this.prisma.registration.findUnique({ where: { id } })
    if (!row) throw new NotFoundException('Inscription introuvable')
    if (!can(user, 'events') && row.personId !== user.personId) throw new ForbiddenException('Vous ne pouvez annuler que vos propres inscriptions')
    await this.prisma.$transaction(async (tx) => {
      await lockEvent(tx, row.eventId)
      await tx.registration.delete({ where: { id } })
      await this.promote(tx, row.eventId)
    })
  }

  /** Confirms people on the waiting list, in order of arrival, while seats are free. */
  async promote(tx: Tx, eventId: string) {
    await lockEvent(tx, eventId)
    const event = await tx.calendarEvent.findUnique({ where: { id: eventId } })
    if (!event?.registrationEnabled) return
    const waiting = await tx.registration.findMany({ where: { eventId, status: 'waitlist' }, orderBy: { createdAt: 'asc' }, select: { id: true, seats: true } })
    if (waiting.length === 0) return
    const ids = toPromote(event.capacity, await this.confirmedSeats(tx, eventId), waiting)
    if (ids.length) await tx.registration.updateMany({ where: { id: { in: ids } }, data: { status: 'confirmed' } })
  }
}

/** Open to members, for their own sign-ups (checked in the service). */
@Controller()
export class RegistrationsController {
  constructor(private readonly service: RegistrationsService) {}

  @Post('events/:eventId/registrations')
  register(@CurrentUser() user: AuthUser, @Param('eventId') eventId: string, @Body() dto: CreateRegistrationDto) {
    return this.service.register(user, eventId, dto)
  }

  @Post('registrations')
  registerAll(@CurrentUser() user: AuthUser, @Body() dto: CreateRegistrationsDto) {
    return this.service.registerAll(user, dto)
  }

  @Delete('registrations/:id') @HttpCode(204)
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.cancel(user, id)
  }
}
