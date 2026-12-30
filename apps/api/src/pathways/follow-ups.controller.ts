import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, HttpCode, Injectable, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import type { AuthUser, PathwayFollowUp, PathwayOutcome } from '@rassemble/shared'
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator'
import { CurrentUser, Delegate, isAdmin, Roles } from '../auth/decorators'
import { checkAssignee } from '../common/assignee'
import { Clearable } from '../common/clearable'
import { holdPeople, lockFollowUp, lockPathway } from '../common/locks'
import { FOLLOW_UP_INCLUDE, toFollowUp } from '../common/mappers'
import { createOnce, replayed } from '../common/once'
import { updated } from '../common/updated'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'

type Tx = Prisma.TransactionClient

export class CreateFollowUpDto {
  /** Optional client-generated id. */
  @IsOptional() @IsUUID() id?: string
  @IsString() @MaxLength(64) personId: string
  /** Default: the first step. */
  @IsOptional() @IsUUID() stepId?: string
  @Clearable() @IsString() @MaxLength(64) assigneeId?: string | null
}

export class UpdateFollowUpDto {
  @Clearable() @IsString() @MaxLength(64) assigneeId?: string | null
}

export class MoveFollowUpDto {
  /** Step the person was in when the admin clicked: a second click, or another admin's, does not move them twice. */
  @IsUUID() fromStepId: string
  @IsUUID() stepId: string
}

export class EndFollowUpDto {
  @IsIn(['completed', 'stopped'] satisfies PathwayOutcome[]) outcome: PathwayOutcome
}

const NOT_FOUND = 'Suivi introuvable'
const NOT_ADMIN = 'Un suivi ne peut être confié qu’à un administrateur.'
const ALREADY_IN = 'Cette personne suit déjà ce parcours.'
const OVER = 'Ce suivi est déjà fini.'
const NO_STEP = 'Cette étape ne fait pas partie du parcours, ou vient d’être retirée.'

/** Someone in a pathway. Every change of step holds the pathway, then the follow-up, and reads again: see common/locks.ts. */
@Injectable()
export class FollowUpsService {
  constructor(private readonly prisma: PrismaService) {}

  place(user: AuthUser, pathwayId: string, dto: CreateFollowUpDto): Promise<PathwayFollowUp> {
    const { id, personId, stepId, assigneeId } = dto
    if (assigneeId && !isAdmin(user)) throw new ForbiddenException('Seul un administrateur peut choisir le responsable du suivi.')
    return createOnce(
      this.prisma,
      { user, kind: 'pathwayEntry', request: { ...dto, pathwayId } },
      async (tx) => {
        await checkAssignee(tx, assigneeId, NOT_ADMIN)
        if (!(await lockPathway(tx, pathwayId))) throw new NotFoundException('Parcours introuvable')
        const step = await this.step(tx, pathwayId, stepId)
        await holdPeople(tx, [personId])
        if (!(await tx.person.count({ where: { id: personId } }))) throw new NotFoundException('Personne introuvable')
        await this.checkFree(tx, pathwayId, personId)
        const at = new Date()
        const data = { id, pathwayId, personId, stepId: step.id, assigneeId, enteredAt: at, events: { create: { kind: 'entered' as const, stepId: step.id, at } } }
        return toFollowUp(await tx.pathwayFollowUp.create({ data, include: FOLLOW_UP_INCLUDE }))
      },
      async (tx, id) => {
        const row = await tx.pathwayFollowUp.findUnique({ where: { id }, include: FOLLOW_UP_INCLUDE })
        return row && toFollowUp(row)
      },
    )
  }

  assign(id: string, { assigneeId }: UpdateFollowUpDto): Promise<PathwayFollowUp> {
    return this.prisma.$transaction(async (tx) => {
      await checkAssignee(tx, assigneeId, NOT_ADMIN)
      await lockFollowUp(tx, id)
      if ((await this.find(tx, id)).assigneeId === assigneeId) return this.unchanged(tx, id)
      return this.write(tx, id, { assigneeId })
    })
  }

  move(id: string, { fromStepId, stepId }: MoveFollowUpDto): Promise<PathwayFollowUp> {
    return this.change(id, async (tx, current) => {
      if (!current.active) throw new ConflictException(OVER)
      if (current.stepId === stepId && stepId !== fromStepId) return this.unchanged(tx, id)
      if (current.stepId !== fromStepId) throw new ConflictException('Cette personne vient de changer d’étape. Vérifiez où elle en est avant de recommencer.')
      if (stepId === fromStepId) throw new BadRequestException('La personne est déjà dans cette étape.')
      return this.enter(tx, id, (await this.step(tx, current.pathwayId, stepId)).id)
    })
  }

  end(id: string, { outcome }: EndFollowUpDto): Promise<PathwayFollowUp> {
    return this.change(id, async (tx, current) => {
      if (!current.active) throw new ConflictException(OVER)
      const at = new Date()
      return this.write(tx, id, { active: null, outcome, endedAt: at, events: { create: { kind: outcome, at } } })
    })
  }

  /** Goes on from the step left, or from the first one if it was removed; the suggested delay starts again. */
  resume(id: string): Promise<PathwayFollowUp> {
    return this.change(id, async (tx, current) => {
      if (current.active) throw new ConflictException('Ce suivi est déjà en cours.')
      await this.checkFree(tx, current.pathwayId, current.personId)
      return this.enter(tx, id, (await this.step(tx, current.pathwayId, current.stepId ?? undefined)).id)
    })
  }

  /** Runs `fn` alone on this follow-up, with its pathway's steps as they are now. */
  private change<T>(id: string, fn: (tx: Tx, current: Awaited<ReturnType<FollowUpsService['find']>>) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      // A follow-up never changes pathway: this can be read before the locks.
      const { pathwayId } = await this.find(tx, id)
      await lockPathway(tx, pathwayId)
      await lockFollowUp(tx, id)
      return fn(tx, await this.find(tx, id))
    })
  }

  private async find(tx: Tx, id: string) {
    const row = await tx.pathwayFollowUp.findUnique({ where: { id }, select: { pathwayId: true, personId: true, stepId: true, assigneeId: true, active: true } })
    if (!row) throw new NotFoundException(NOT_FOUND)
    return row
  }

  private async step(tx: Tx, pathwayId: string, id?: string) {
    const step = await tx.pathwayStep.findFirst({ where: { pathwayId, id }, orderBy: { position: 'asc' }, select: { id: true } })
    if (!step) throw new ConflictException(NO_STEP)
    return step
  }

  private async checkFree(tx: Tx, pathwayId: string, personId: string) {
    if (await tx.pathwayFollowUp.count({ where: { pathwayId, personId, active: true } })) throw new ConflictException(ALREADY_IN)
  }

  private enter(tx: Tx, id: string, stepId: string) {
    const at = new Date()
    return this.write(tx, id, { active: true, outcome: null, endedAt: null, stepId, enteredAt: at, events: { create: { kind: 'entered', stepId, at } } })
  }

  private async unchanged(tx: Tx, id: string) {
    return replayed(toFollowUp(await tx.pathwayFollowUp.findUniqueOrThrow({ where: { id }, include: FOLLOW_UP_INCLUDE })))
  }

  private async write(tx: Tx, id: string, data: Prisma.PathwayFollowUpUncheckedUpdateInput) {
    return toFollowUp(updated(await tx.pathwayFollowUp.update({ where: { id }, data, include: FOLLOW_UP_INCLUDE })))
  }
}

@Roles('admin')
@Delegate('pathways')
@Controller('pathways')
export class PlacementsController {
  constructor(private readonly service: FollowUpsService) {}

  @Post(':id/follow-ups')
  place(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CreateFollowUpDto) {
    return this.service.place(user, id, dto)
  }
}

@Roles('admin')
@Controller('pathway-follow-ups')
export class FollowUpsController {
  constructor(private readonly service: FollowUpsService) {}

  @Patch(':id')
  assign(@Param('id') id: string, @Body() dto: UpdateFollowUpDto) {
    return this.service.assign(id, dto)
  }

  @Delegate('pathways')
  @Post(':id/move')
  @HttpCode(200)
  move(@Param('id') id: string, @Body() dto: MoveFollowUpDto) {
    return this.service.move(id, dto)
  }

  @Delegate('pathways')
  @Post(':id/end')
  @HttpCode(200)
  end(@Param('id') id: string, @Body() dto: EndFollowUpDto) {
    return this.service.end(id, dto)
  }

  @Delegate('pathways')
  @Post(':id/resume')
  @HttpCode(200)
  resume(@Param('id') id: string) {
    return this.service.resume(id)
  }
}
