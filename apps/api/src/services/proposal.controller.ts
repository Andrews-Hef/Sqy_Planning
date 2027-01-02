import { BadRequestException, Body, ConflictException, Controller, Get, Injectable, NotFoundException, Param, Post } from '@nestjs/common'
import type { AuthUser, Plan, PlanProposal } from '@rassemble/shared'
import { Type } from 'class-transformer'
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsString, MaxLength, ValidateNested } from 'class-validator'
import { CurrentUser, Delegate, isAdmin, Roles } from '../auth/decorators'
import { VisibleAs } from '../auth/view-as'
import { today } from '../calendar/rules'
import { lockSchedule } from '../common/locks'
import { PLAN_INCLUDE, TEAM_INCLUDE, toPlan } from '../common/mappers'
import { replayed } from '../common/once'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { lineProblems, propose, type Situation } from './proposal'

export class ProposalLineDto {
  @IsString() personId: string
  @IsString() teamId: string
  @IsString() @MaxLength(80) position: string
}

export class ProposalDto {
  /** The lines the admin kept. */
  @IsArray()
  @ArrayMinSize(1, { message: 'Gardez au moins une ligne.' })
  @ArrayMaxSize(200)
  @ArrayUnique((line?: ProposalLineDto) => line?.personId, { message: 'Une personne n’a qu’un poste par culte.' })
  @ValidateNested({ each: true })
  @Type(() => ProposalLineDto)
  assignments: ProposalLineDto[]
}

type Tx = Prisma.TransactionClient

/** Longer than any day, even when the clocks go back. */
const DAY_MARGIN_MS = 25 * 3_600_000

@Injectable()
export class ProposalService {
  constructor(private readonly prisma: PrismaService) {}

  /** Everything the rules need, read now. */
  private async situation(tx: Tx, planId: string, withHouseholds: boolean): Promise<Situation> {
    const plan = await tx.plan.findUnique({ where: { id: planId }, include: { assignments: true, openPositions: true } })
    if (!plan) throw new NotFoundException('Plan introuvable')
    if (plan.date <= new Date()) throw new BadRequestException('Ce culte a déjà commencé.')

    const teams = await tx.team.findMany({ where: { serviceTypes: { some: { id: plan.serviceTypeId } } }, include: TEAM_INCLUDE, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] })
    const day = new Date(today(plan.date))
    const people = await tx.person.findMany({
      where: { OR: [{ tags: { hasSome: teams.map((t) => t.tag) } }, { id: { in: teams.flatMap((t) => t.leaderId ?? []) } }] },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        status: true,
        tags: true,
        unavailabilities: { where: { startDate: { lte: day }, endDate: { gte: day } }, select: { id: true } },
        assignments: { where: { planId: { not: planId }, status: { not: 'declined' } }, select: { plan: { select: { date: true } } } },
        servicePreference: { select: { maxPerMonth: true, moments: true, withHousehold: withHouseholds, serviceTypes: { select: { id: true } } } },
        household: withHouseholds && { select: { householdId: true } },
      },
    })
    // Anyone's, not only the volunteers': a relative may serve in a team this plan does not have.
    const relatives = withHouseholds ? await tx.assignment.findMany({
      where: {
        status: { not: 'declined' },
        person: { household: { isNot: null } },
        plan: { date: { gte: new Date(plan.date.getTime() - DAY_MARGIN_MS), lte: new Date(plan.date.getTime() + DAY_MARGIN_MS) } },
      },
      select: { plan: { select: { date: true } }, person: { select: { household: { select: { householdId: true } } } } },
    }) : []
    return {
      plan,
      teams,
      people: people.map(({ unavailabilities, assignments, servicePreference, household, ...person }) => ({
        ...person,
        unavailable: unavailabilities.length > 0,
        // No plan: just deleted (common/snapshot.ts).
        services: assignments.flatMap((a) => a.plan?.date ?? []),
        maxPerMonth: servicePreference?.maxPerMonth ?? null,
        preferredTypeIds: servicePreference?.serviceTypes.map((t) => t.id) ?? [],
        preferredMoments: servicePreference?.moments ?? [],
        householdId: withHouseholds ? household?.householdId ?? null : null,
        prefersHousehold: withHouseholds && (servicePreference?.withHousehold ?? false),
      })),
      servingHouseholds: relatives.filter((a) => a.plan && today(a.plan.date) === today(plan.date)).flatMap((a) => a.person?.household?.householdId ?? []),
    }
  }

  /** Read-only. */
  async preview(user: AuthUser, planId: string): Promise<PlanProposal> {
    return propose(await this.situation(this.prisma, planId, isAdmin(user)))
  }

  /** All or nothing: the lines are checked again under the lock, with the same rules as the proposal. */
  async accept(planId: string, { assignments }: ProposalDto): Promise<Plan> {
    return this.prisma.$transaction(async (tx) => {
      await lockSchedule(tx, planId, assignments.map((a) => a.personId))
      // Already accepted, the answer was lost. Someone who has refused since is no longer scheduled: the rules below say it.
      const scheduled = await tx.assignment.findMany({ where: { planId, status: { not: 'declined' } } })
      if (assignments.every((line) => scheduled.some((a) => a.personId === line.personId && a.teamId === line.teamId && a.position === line.position))) {
        return replayed(toPlan(await tx.plan.findUniqueOrThrow({ where: { id: planId }, include: PLAN_INCLUDE })))
      }
      const problems = lineProblems(assignments, await this.situation(tx, planId, false))
      if (problems.length) throw new ConflictException(`Rien n’a été enregistré, la situation a changé. ${problems.join(' ')}`)
      await tx.assignment.createMany({ data: assignments.map(({ personId, teamId, position }) => ({ planId, personId, teamId, position, status: 'pending' as const })) })
      return toPlan(await tx.plan.findUniqueOrThrow({ where: { id: planId }, include: PLAN_INCLUDE }))
    })
  }
}

@Roles('admin')
@Delegate('planning')
@Controller('plans/:id/proposal')
export class ProposalController {
  constructor(private readonly service: ProposalService) {}

  @VisibleAs()
  @Get()
  preview(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.preview(user, id)
  }

  @Post()
  accept(@Param('id') id: string, @Body() dto: ProposalDto) {
    return this.service.accept(id, dto)
  }
}
