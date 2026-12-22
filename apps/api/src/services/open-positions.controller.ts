import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, HttpCode, Injectable, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import type { AuthUser } from '@rassemble/shared'
import { IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator'
import { CurrentUser, Roles } from '../auth/decorators'
import { today } from '../calendar/rules'
import { PLAN_INCLUDE, TEAM_INCLUDE, toOpenPosition, toPlanFor } from '../common/mappers'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { isInTeam, isOffered, signUpRefusal } from './rules'

export class SeatsDto {
  @IsInt() @Min(1) @Max(50) seats: number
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

/**
 * Held until the end of the transaction. The plan's lock keeps two people from taking
 * the same last seat; a person's keeps them from being scheduled twice at the same time
 * on two plans. Always taken in this order, people sorted by id.
 */
export async function lockSchedule(tx: Tx, planId: string, personIds: string[]) {
  for (const key of [`plan:${planId}`, ...[...personIds].sort().map((id) => `service:${id}`)]) {
    await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtext(${key}))) AS l`
  }
}

@Injectable()
export class OpenPositionsService {
  constructor(private readonly prisma: PrismaService) {}

  async open(planId: string, dto: CreateOpenPositionDto) {
    const [plan, team] = await Promise.all([
      this.prisma.plan.findUnique({ where: { id: planId } }),
      this.prisma.team.findUnique({ where: { id: dto.teamId }, include: TEAM_INCLUDE }),
    ])
    if (!plan) throw new NotFoundException('Plan introuvable')
    if (!team) throw new NotFoundException('Équipe introuvable')
    if (plan.date <= new Date()) throw new BadRequestException('Cette célébration a déjà commencé.')
    if (!isOffered({ position: dto.position, plan, team })) throw new BadRequestException('Cette équipe n’a pas ce poste sur cette célébration.')
    return toOpenPosition(await this.prisma.openPosition.create({ data: { ...dto, planId } }))
  }

  /** Fewer seats than people already there: nobody is removed, the position is simply full. */
  async setSeats(id: string, seats: number) {
    return toOpenPosition(await this.prisma.openPosition.update({ where: { id }, data: { seats } }))
  }

  /** People already signed up stay scheduled. */
  async close(id: string) {
    await this.prisma.openPosition.delete({ where: { id } })
  }

  async signUp(user: AuthUser, id: string, dto: SignUpDto) {
    const target = await this.prisma.openPosition.findUnique({ where: { id }, select: { planId: true } })
    if (!target) throw new NotFoundException(CLOSED)
    const { planId } = target
    const { personId } = user
    const plan = await this.prisma.$transaction(async (tx) => {
      await lockSchedule(tx, planId, [personId])
      // Read again under the lock: it may have just been closed or filled.
      const open = await tx.openPosition.findUnique({ where: { id }, include: OPEN_INCLUDE })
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
      return tx.plan.findUniqueOrThrow({ where: { id: planId }, include: PLAN_INCLUDE })
    })
    return toPlanFor(user)(plan)
  }

  /**
   * A member who declined changes their mind. Their seat may have been taken since: on
   * an open position, coming back follows the same rules as signing up.
   */
  async checkReturn(tx: Tx, planId: string, assignmentId: string) {
    const { personId } = await tx.assignment.findUniqueOrThrow({ where: { id: assignmentId }, select: { personId: true } })
    await lockSchedule(tx, planId, [personId])
    const { status, teamId, position } = await tx.assignment.findUniqueOrThrow({ where: { id: assignmentId } })
    if (status !== 'declined') return
    const open = await tx.openPosition.findUnique({ where: { planId_teamId_position: { planId, teamId, position } }, include: OPEN_INCLUDE })
    if (open && isOffered(open)) await this.checkSeat(tx, open, personId)
  }

  /** Throws when the person cannot take a seat. Call it under the lock. */
  private async checkSeat(tx: Tx, open: OpenRow, personId: string) {
    const { planId, teamId, position, seats } = open
    const day = new Date(today(open.plan.date))
    const [taken, unavailable, others] = await Promise.all([
      tx.assignment.count({ where: { planId, teamId, position, status: { not: 'declined' } } }),
      tx.unavailability.count({ where: { personId, startDate: { lte: day }, endDate: { gte: day } } }),
      tx.assignment.findMany({ where: { personId, planId: { not: planId }, status: { not: 'declined' } }, select: { plan: { select: { date: true, ...DURATIONS } } } }),
    ])
    const refusal = signUpRefusal({ plan: toSlot(open.plan), seats, taken, unavailable: unavailable > 0, otherServices: others.map((a) => toSlot(a.plan)) })
    if (refusal) throw new ConflictException(refusal)
  }
}

@Controller()
export class OpenPositionsController {
  constructor(private readonly service: OpenPositionsService) {}

  @Roles('admin') @Post('plans/:planId/open-positions')
  open(@Param('planId') planId: string, @Body() dto: CreateOpenPositionDto) {
    return this.service.open(planId, dto)
  }

  @Roles('admin') @Patch('open-positions/:id')
  setSeats(@Param('id') id: string, @Body() dto: SeatsDto) {
    return this.service.setSeats(id, dto.seats)
  }

  @Roles('admin') @Delete('open-positions/:id') @HttpCode(204)
  close(@Param('id') id: string) {
    return this.service.close(id)
  }

  /** Open to members, for themselves (their team is checked in the service). */
  @Post('open-positions/:id/sign-up')
  signUp(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: SignUpDto) {
    return this.service.signUp(user, id, dto)
  }
}
