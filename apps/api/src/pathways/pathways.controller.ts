import { BadRequestException, Body, ConflictException, Controller, Delete, HttpCode, Injectable, Module, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common'
import { OmitType, PartialType } from '@nestjs/swagger'
import type { AuthUser, Pathway } from '@rassemble/shared'
import { Transform, Type } from 'class-transformer'
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator'
import { CurrentUser, Delegate, Roles } from '../auth/decorators'
import { lockFollowUpsOf, lockPathway } from '../common/locks'
import { checkLoss, ConfirmedLossDto } from '../common/loss'
import { PATHWAY_INCLUDE, toPathway } from '../common/mappers'
import { createOnce, replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import { tooLong, trim } from '../common/requests'
import { updated } from '../common/updated'
import type { Prisma } from '../generated/prisma/client'
import { nameKey, ONE_LINE } from '../people/custom-fields'
import { PrismaService } from '../prisma/prisma.service'
import { FollowUpsController, FollowUpsService, PlacementsController } from './follow-ups.controller'
import { DAYS_MAX, historyLossText, isOutdated, NAME_MAX, occupiedRefusal, removalRefusal, STEPS_MAX, stepsRefusal, type RemovedStep } from './rules'

type Tx = Prisma.TransactionClient

export class PathwayStepDto {
  /** An existing step keeps its id, so the people in it stay there; without one, or with a new one, it is added. */
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Une étape doit avoir un nom.' }) @MaxLength(NAME_MAX, { message: tooLong }) @Matches(ONE_LINE) name: string
  @IsOptional() @IsInt() @Min(1) @Max(DAYS_MAX) days?: number
}

export class RemovedStepDto implements RemovedStep {
  @IsUUID() stepId: string
  /** Required when there are people in the step. */
  @IsOptional() @IsUUID() toStepId?: string
}

export class CreatePathwayDto {
  /** Optional client-generated id. */
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le nom du parcours est obligatoire.' }) @MaxLength(NAME_MAX, { message: tooLong }) @Matches(ONE_LINE) name: string
  /** The whole list, in order. */
  @IsArray() @ArrayMinSize(1, { message: 'Ajoutez au moins une étape.' }) @ArrayMaxSize(STEPS_MAX) @ValidateNested({ each: true }) @Type(() => PathwayStepDto) steps: PathwayStepDto[]
}

export class UpdatePathwayDto extends PartialType(OmitType(CreatePathwayDto, ['id'])) {
  /** Every step left out of `steps`. */
  @IsOptional() @IsArray() @ArrayMaxSize(STEPS_MAX) @ArrayUnique((r?: RemovedStepDto) => r?.stepId) @ValidateNested({ each: true }) @Type(() => RemovedStepDto) removedSteps?: RemovedStepDto[]
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

/** `confirmedLoss`: number of finished follow-ups. */
export class RemovePathwayDto extends ConfirmedLossDto {}

const NOT_FOUND = 'Parcours introuvable'

/** The pathways and their steps. Who is in them: FollowUpsService. */
@Injectable()
export class PathwaysService {
  constructor(private readonly prisma: PrismaService) {}

  async create(user: AuthUser, dto: CreatePathwayDto): Promise<Pathway> {
    const { id, name, steps } = dto
    this.checkSteps(steps)
    return createOnce(
      this.prisma,
      { user, kind: 'pathway', request: dto },
      async (tx) => {
        await this.checkName(tx, name)
        const data = { id, name, steps: { create: steps.map((s, position) => ({ id: s.id, name: s.name, days: s.days, position })) } }
        return toPathway(await tx.pathway.create({ data, include: PATHWAY_INCLUDE }))
      },
      async (tx, id) => {
        const row = await tx.pathway.findUnique({ where: { id }, include: PATHWAY_INCLUDE })
        return row && toPathway(row)
      },
    )
  }

  async update(id: string, dto: UpdatePathwayDto): Promise<Pathway> {
    const { name, steps, removedSteps = [] } = dto
    if (steps) this.checkSteps(steps)
    else if (removedSteps.length) throw new BadRequestException('Envoyez aussi les étapes qui restent.')
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockPathway(tx, id))) throw new NotFoundException(NOT_FOUND)
      const current = toPathway(await tx.pathway.findUniqueOrThrow({ where: { id }, include: PATHWAY_INCLUDE }))
      const sent = { name, steps, previous: dto.previous }
      if (checkPrevious(sent, current) && !removedSteps.some((r) => current.steps.some((s) => s.id === r.stepId))) return replayed(current)
      if (name !== undefined) await this.checkName(tx, name, id)
      if (steps) await this.replaceSteps(tx, id, steps, removedSteps)
      return toPathway(updated(await tx.pathway.update({ where: { id }, data: { name }, include: PATHWAY_INCLUDE })))
    })
  }

  /** The follow-ups that are over go with it, once agreed; it is refused while some go on. */
  async remove(id: string, { confirmedLoss }: RemovePathwayDto) {
    await this.prisma.$transaction(async (tx) => {
      if (!(await lockPathway(tx, id))) throw new NotFoundException(NOT_FOUND)
      await lockFollowUpsOf(tx, id)
      const active = await tx.pathwayFollowUp.count({ where: { pathwayId: id, active: true } })
      if (active) throw new ConflictException(occupiedRefusal(active))
      const over = await tx.pathwayFollowUp.count({ where: { pathwayId: id } })
      checkLoss(over, confirmedLoss, historyLossText(over))
      await tx.pathway.delete({ where: { id } })
    })
  }

  private async replaceSteps(tx: Tx, pathwayId: string, steps: PathwayStepDto[], removed: RemovedStepDto[]) {
    const { steps: current } = toPathway(await tx.pathway.findUniqueOrThrow({ where: { id: pathwayId }, include: PATHWAY_INCLUDE }))
    if (isOutdated(current, steps, removed)) throw new ConflictException('Les étapes de ce parcours viennent d’être modifiées par quelqu’un d’autre. Fermez cette fenêtre et recommencez.')
    if (removed.length) await lockFollowUpsOf(tx, pathwayId)
    const inside = await tx.pathwayFollowUp.findMany({ where: { active: true, pathwayId, stepId: { in: removed.map((r) => r.stepId) } }, select: { id: true, stepId: true }, orderBy: { id: 'asc' } })
    const uses = new Map(removed.map((r) => [r.stepId, inside.filter((f) => f.stepId === r.stepId).length]))
    const refusal = removalRefusal(current, steps, removed, uses)
    if (refusal) throw new ConflictException(refusal)

    for (const [position, { id, name, days }] of steps.entries()) {
      if (current.some((s) => s.id === id)) await tx.pathwayStep.update({ where: { id }, data: { name, days: days ?? null, position } })
      else await tx.pathwayStep.create({ data: { id, pathwayId, name, days, position } })
    }
    // Moved once the new steps exist: they may be where the people go.
    const enteredAt = new Date()
    for (const { id, stepId } of inside) {
      const to = removed.find((r) => r.stepId === stepId)!.toStepId!
      await tx.pathwayFollowUp.update({ where: { id }, data: { stepId: to, enteredAt, events: { create: { kind: 'entered', stepId: to, at: enteredAt } } } })
    }
    await tx.pathwayStep.deleteMany({ where: { pathwayId, id: { in: removed.map((r) => r.stepId) } } })
  }

  private checkSteps(steps: PathwayStepDto[]) {
    const refusal = stepsRefusal(steps)
    if (refusal) throw new BadRequestException(refusal)
  }

  /** Two identical names sent at the same moment are stopped by the database. */
  private async checkName(tx: Tx, name: string, id?: string) {
    const others = await tx.pathway.findMany({ select: { id: true, name: true } })
    if (others.some((p) => p.id !== id && nameKey(p.name) === nameKey(name))) throw new ConflictException(`Un parcours porte déjà le nom « ${name} ».`)
  }
}

@Roles('admin')
@Delegate('pathways')
@Controller('pathways')
export class PathwaysController {
  constructor(private readonly service: PathwaysService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreatePathwayDto) {
    return this.service.create(user, dto)
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdatePathwayDto) {
    return this.service.update(id, dto)
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string, @Query() query: RemovePathwayDto) {
    return this.service.remove(id, query)
  }
}

@Module({ controllers: [PathwaysController, PlacementsController, FollowUpsController], providers: [PathwaysService, FollowUpsService] })
export class PathwaysModule {}
