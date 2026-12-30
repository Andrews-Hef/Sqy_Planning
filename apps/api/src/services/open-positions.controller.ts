import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, HttpCode, Injectable, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import { PartialType } from '@nestjs/swagger'
import type { AuthUser } from '@rassemble/shared'
import { IsInt, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator'
import { CurrentUser, Delegate, Roles } from '../auth/decorators'
import { today } from '../calendar/rules'
import { lockRow, lockSchedule } from '../common/locks'
import { PLAN_INCLUDE, TEAM_INCLUDE, toOpenPosition, toPlanFor } from '../common/mappers'
import { createOnce, replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import type { Assignment, Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { isInTeam, isOffered, signUpRefusal } from './rules'

export class SeatsDto {
  @IsInt() @Min(1) @Max(50) seats: number
}

export class UpdateSeatsDto extends PartialType(SeatsDto) {
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

export class CreateOpenPositionDto extends SeatsDto {
  @IsOptional() @IsUUID() id?: string
  @IsString() teamId: string
  @IsString() @MaxLength(80) position: string
}

/** No person here: a sign-up is always for the signed-in user. */
export class SignUpDto {
  /** Id of the assignment to create. */
  @IsOptional() @IsUUID() id?: string
}

type Tx = Prisma.TransactionClient

const DURATIONS = { items: { select: { durationMin: true } } } as const
const OPEN_INCLUDE = { plan: { include: DURATIONS }, team: { include: TEAM_INCLUDE } } as const
type OpenRow = Prisma.OpenPositionGetPayload<{ include: typeof OPEN_INCLUDE }>

const toSlot = (plan: { date: Date; items: { durationMin: number }[] }) => ({ start: plan.date, durationMin: plan.items.reduce((n, it) => n + it.durationMin, 0) })

const CLOSED = 'Ce poste n’est plus ouvert aux inscriptions.'

@Injectable()
export class OpenPositionsService {
  constructor(private readonly prisma: PrismaService) {}

  open(user: AuthUser, planId: string, dto: CreateOpenPositionDto) {
    const create = async (tx: Tx) => {
      const plan = await tx.plan.findUnique({ where: { id: planId } })
      const team = await tx.team.findUnique({ where: { id: dto.teamId }, include: TEAM_INCLUDE })
      if (!plan) throw new NotFoundException('Plan introuvable')
      if (!team) throw new NotFoundException('Équipe introuvable')
      if (plan.date <= new Date()) throw new BadRequestException('Cette célébration a déjà commencé.')
      if (!isOffered({ position: dto.position, plan, team })) throw new BadRequestException('Cette équipe n’a pas ce poste sur cette célébration.')
      return toOpenPosition(await tx.openPosition.create({ data: { ...dto, planId } }))
    }
    return createOnce(this.prisma, { user, kind: 'openPosition', request: { ...dto, planId } }, create, async (tx, id) => {
      const row = await tx.openPosition.findUnique({ where: { id } })
      return row && toOpenPosition(row)
    })
  }

  /** Fewer seats than people already there: nobody is removed, the position is simply full. */
  setSeats(id: string, dto: UpdateSeatsDto) {
    return this.prisma.$transaction(async (tx) => {
      await lockRow(tx, 'open_positions', id)
      const current = await tx.openPosition.findUnique({ where: { id } })
      if (!current) throw new NotFoundException(CLOSED)
      if (checkPrevious(dto, toOpenPosition(current))) return replayed(toOpenPosition(current))
      return toOpenPosition(await tx.openPosition.update({ where: { id }, data: { seats: dto.seats } }))
    })
  }

  /** People already signed up stay scheduled. */
  async close(id: string) {
    const { count } = await this.prisma.openPosition.deleteMany({ where: { id } })
    if (!count) throw new NotFoundException(CLOSED)
  }

  async signUp(user: AuthUser, id: string, dto: SignUpDto) {
    const target = await this.prisma.openPosition.findUnique({ where: { id }, select: { planId: true } })
    if (!target) throw new NotFoundException(CLOSED)
    const { planId } = target
    const { personId } = user
    const create = async (tx: Tx) => {
      await lockSchedule(tx, planId, [personId])
      // Read again under the lock: it may have just been closed or filled.
      const open = await this.findOpen(tx, { id })
      if (!open || !isOffered(open)) throw new NotFoundException(CLOSED)
      const person = await tx.person.findUniqueOrThrow({ where: { id: personId } })
      if (!isInTeam(person, open.team)) throw new ForbiddenException('Ce poste est réservé aux membres de l’équipe.')

      const existing = await tx.assignment.findUnique({ where: { planId_personId: { planId, personId } } })
      if (existing && existing.status !== 'declined') throw new ConflictException('Vous êtes déjà en service sur cette célébration.')
      await this.checkSeat(tx, open, personId)

      const data = { teamId: open.teamId, position: open.position, status: 'confirmed' as const }
      // One assignment per person and plan: signing up replaces an earlier refusal.
      if (existing) await tx.assignment.update({ where: { id: existing.id }, data })
      else await tx.assignment.create({ data: { ...data, id: dto.id, planId, personId } })
      return toPlanFor(user)(await tx.plan.findUniqueOrThrow({ where: { id: planId }, include: PLAN_INCLUDE }))
    }
    // The id may not be the assignment's: an earlier refusal keeps its own.
    return createOnce(this.prisma, { user, kind: 'assignment', request: { ...dto, openPositionId: id } }, create, async (tx) => {
      const plan = await tx.plan.findFirst({ where: { id: planId, assignments: { some: { personId } } }, include: PLAN_INCLUDE })
      return plan && toPlanFor(user)(plan)
    })
  }

  /**
   * A member who declined changes their mind. Their seat may have been taken since: on
   * an open position, coming back follows the same rules as signing up. Call it under the lock.
   */
  async checkReturn(tx: Tx, { planId, personId, status, teamId, position }: Assignment) {
    if (status !== 'declined') return
    const open = await this.findOpen(tx, { planId_teamId_position: { planId, teamId, position } })
    if (open && isOffered(open)) await this.checkSeat(tx, open, personId)
  }

  /** Null too when its team has just been deleted (common/snapshot.ts). Call it under the lock, which keeps the plan. */
  private async findOpen(tx: Tx, where: Prisma.OpenPositionWhereUniqueInput): Promise<OpenRow | null> {
    const open = await tx.openPosition.findUnique({ where, include: OPEN_INCLUDE })
    return open?.team ? open : null
  }

  /** Throws when the person cannot take a seat. Call it under the lock. */
  private async checkSeat(tx: Tx, open: OpenRow, personId: string) {
    const { planId, teamId, position, seats } = open
    const day = new Date(today(open.plan.date))
    // One at a time: a transaction has a single connection.
    const taken = await tx.assignment.count({ where: { planId, teamId, position, status: { not: 'declined' } } })
    const unavailable = await tx.unavailability.count({ where: { personId, startDate: { lte: day }, endDate: { gte: day } } })
    const others = await tx.assignment.findMany({ where: { personId, planId: { not: planId }, status: { not: 'declined' } }, select: { plan: { select: { date: true, ...DURATIONS } } } })
    const refusal = signUpRefusal({ plan: toSlot(open.plan), seats, taken, unavailable: unavailable > 0, otherServices: others.flatMap((a) => (a.plan ? toSlot(a.plan) : [])) })
    if (refusal) throw new ConflictException(refusal)
  }
}

@Controller()
export class OpenPositionsController {
  constructor(private readonly service: OpenPositionsService) {}

  @Roles('admin') @Delegate('planning') @Post('plans/:planId/open-positions')
  open(@CurrentUser() user: AuthUser, @Param('planId') planId: string, @Body() dto: CreateOpenPositionDto) {
    return this.service.open(user, planId, dto)
  }

  @Roles('admin') @Delegate('planning') @Patch('open-positions/:id')
  setSeats(@Param('id') id: string, @Body() dto: UpdateSeatsDto) {
    return this.service.setSeats(id, dto)
  }

  @Roles('admin') @Delegate('planning') @Delete('open-positions/:id') @HttpCode(204)
  close(@Param('id') id: string) {
    return this.service.close(id)
  }

  /** Open to members, for themselves (their team is checked in the service). */
  @Post('open-positions/:id/sign-up')
  signUp(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: SignUpDto) {
    return this.service.signUp(user, id, dto)
  }
}
