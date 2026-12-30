import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, HttpCode, Injectable, NotFoundException, Param, Post } from '@nestjs/common'
import type { AuthUser } from '@rassemble/shared'
import { Transform } from 'class-transformer'
import { IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator'
import { can, CurrentUser } from '../auth/decorators'
import { lockEvent } from '../common/locks'
import { toRegistration } from '../common/mappers'
import { createOnce } from '../common/once'
import { trim } from '../common/requests'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { initialStatus, toPromote, today } from './rules'

export class CreateRegistrationDto {
  @IsOptional() @IsUUID() id?: string
  /** Admins only: who is signed up. Members always sign themselves up. */
  @IsOptional() @IsString() personId?: string
  @IsInt() @Min(1) @Max(100) seats: number
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) answer?: string
}

type Tx = Prisma.TransactionClient

@Injectable()
export class RegistrationsService {
  constructor(private readonly prisma: PrismaService) {}

  private async confirmedSeats(tx: Tx, eventId: string) {
    const { _sum } = await tx.registration.aggregate({ where: { eventId, status: 'confirmed' }, _sum: { seats: true } })
    return _sum.seats ?? 0
  }

  async register(user: AuthUser, eventId: string, dto: CreateRegistrationDto) {
    const managed = can(user, 'events')
    const personId = managed && dto.personId ? dto.personId : user.personId
    const create = async (tx: Tx) => {
      await lockEvent(tx, eventId)
      const event = await tx.calendarEvent.findUnique({ where: { id: eventId } })
      if (!event) throw new NotFoundException('Événement introuvable')
      if (!event.registrationEnabled) throw new BadRequestException('Les inscriptions ne sont pas ouvertes pour cet événement.')
      // Admins may still add someone late or with more seats (e.g. on the phone).
      if (!managed) {
        if (event.start <= new Date()) throw new BadRequestException('Cet événement a déjà commencé.')
        if (event.registrationDeadline && today() > event.registrationDeadline.toISOString().slice(0, 10)) {
          throw new BadRequestException('Les inscriptions sont closes.')
        }
        if (dto.seats > event.maxPerSignup) throw new BadRequestException(`Vous pouvez réserver au plus ${event.maxPerSignup} place(s).`)
      }
      const existing = await tx.registration.findUnique({ where: { eventId_personId: { eventId, personId } } })
      if (existing) throw new ConflictException(personId === user.personId ? 'Vous avez déjà une inscription pour cet événement.' : 'Cette personne a déjà une inscription.')

      const waiting = await tx.registration.count({ where: { eventId, status: 'waitlist' } })
      const status = initialStatus(event.capacity, await this.confirmedSeats(tx, eventId), waiting, dto.seats)
      const row = await tx.registration.create({ data: { id: dto.id, eventId, personId, seats: dto.seats, answer: dto.answer ?? '', status } })
      return toRegistration(row)
    }
    return createOnce(this.prisma, { user, kind: 'registration', request: { ...dto, eventId } }, create, async (tx, id) => {
      const row = await tx.registration.findUnique({ where: { id } })
      return row && (can(user, 'events') || row.personId === user.personId) ? toRegistration(row) : null
    })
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

  @Delete('registrations/:id') @HttpCode(204)
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.cancel(user, id)
  }
}
