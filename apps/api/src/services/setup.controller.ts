import { Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common'
import { PartialType } from '@nestjs/swagger'
import type { AuthUser, ServiceType } from '@rassemble/shared'
import { Transform, Type } from 'class-transformer'
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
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
import { can, CurrentUser, Delegate, isAdmin, Roles } from '../auth/decorators'
import { VisibleAs } from '../auth/view-as'
import { Clearable } from '../common/clearable'
import { SABBATH_TEMPLATE } from '../common/defaults'
import { POSTURES, TEAM_INCLUDE, TECHNICAL_NEEDS, toServiceType, toTeam } from '../common/mappers'
import { lockRow, lockServing, lockTypes } from '../common/locks'
import { checkLoss, ConfirmedLossDto } from '../common/loss'
import { MoveDto, moved } from '../common/move'
import { createOnce, replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import { goneMessage } from '../common/prisma-exception.filter'
import { trim } from '../common/requests'
import { updated } from '../common/updated'
import type { Prisma } from '../generated/prisma/client'
import { CHOICE_ID } from '../list-choices/rules'
import { PrismaService } from '../prisma/prisma.service'
import { checkTypes } from './preferences.controller'
import { servingFields, teamLossText, typeLossText, TYPES_ORDER } from './rules'

const trimAll = ({ value }: { value: unknown }) => (Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim() : v)) : value)

export class TemplateItemDto {
  @IsIn(['header', 'song', 'item', 'media']) kind: 'header' | 'song' | 'item' | 'media'
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(200) title: string
  @IsInt() @Min(0) @Max(600) durationMin: number
  @IsOptional() @IsString() @MaxLength(1000) description?: string
  @IsOptional() @IsString() songId?: string
  @IsOptional() @IsIn(POSTURES) posture?: (typeof POSTURES)[number]
  @IsOptional() @IsString() @MaxLength(80) role?: string
  @IsOptional() @IsArray() @ArrayUnique() @IsIn(TECHNICAL_NEEDS, { each: true }) needs?: (typeof TECHNICAL_NEEDS)[number][]
  @IsOptional() @IsString() @MaxLength(1000) technicalNotes?: string
}

export class CreateServiceTypeDto {
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le nom est obligatoire.' }) @MaxLength(80) name: string
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Heure invalide (HH:mm).' }) defaultTime: string
  /** 0 = Sunday … 6 = Saturday; null: no fixed day. */
  @Clearable() @IsInt() @Min(0) @Max(6) defaultWeekday?: number | null
  /** Absent at creation: « culte ». */
  @IsOptional() @Matches(CHOICE_ID) category?: string
  @IsOptional() @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => TemplateItemDto) template?: TemplateItemDto[]
  /** Teams serving on this type (replaces the current list). */
  @IsOptional() @IsArray() @ArrayUnique() @IsString({ each: true }) teamIds?: string[]
}
class UpdateServiceTypeDto extends PartialType(CreateServiceTypeDto) {
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

export class CreateTeamDto {
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le nom est obligatoire.' }) @MaxLength(80) name: string
  /** Defaults to the name. */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(80) tag?: string
  @Transform(trimAll)
  @IsArray()
  @ArrayMaxSize(40)
  @ArrayUnique({ message: 'Deux postes portent le même nom.' })
  @IsString({ each: true })
  @IsNotEmpty({ each: true, message: 'Un poste n’a pas de nom.' })
  @MaxLength(80, { each: true })
  positions: string[]
  @IsArray() @ArrayUnique() @IsString({ each: true }) serviceTypeIds: string[]
  /** null removes the leader. */
  @Clearable() @IsString() leaderId?: string | null
}
class UpdateTeamDto extends PartialType(CreateTeamDto) {
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

const TYPE_NOT_FOUND = 'Type de culte introuvable'
const TEAM_NOT_FOUND = 'Équipe introuvable'

@Injectable()
export class SetupService {
  constructor(private readonly prisma: PrismaService) {}

  private async nextSortOrder(tx: Prisma.TransactionClient, table: 'team' | 'serviceType') {
    const agg = table === 'team' ? await tx.team.aggregate({ _max: { sortOrder: true } }) : await tx.serviceType.aggregate({ _max: { sortOrder: true } })
    return (agg._max.sortOrder ?? -1) + 1
  }

  /** A form left open may still offer a team or a type deleted since. Call it under lockServing. */
  private async checkServing(tx: Prisma.TransactionClient, { teamIds, serviceTypeIds }: { teamIds?: string[]; serviceTypeIds?: string[] }) {
    if (teamIds && (await tx.team.count({ where: { id: { in: teamIds } } })) < new Set(teamIds).size) throw new ConflictException(goneMessage('teamId'))
    if (serviceTypeIds) await checkTypes(tx, serviceTypeIds)
  }

  // ── Service types ──

  createType(user: AuthUser, dto: CreateServiceTypeDto) {
    const { teamIds, template, ...rest } = dto
    const create = async (tx: Prisma.TransactionClient) => {
      await lockServing(tx)
      await this.checkServing(tx, { teamIds })
      const type = await tx.serviceType.create({
        data: {
          ...rest,
          sortOrder: await this.nextSortOrder(tx, 'serviceType'),
          template: (template ?? []) as unknown as Prisma.InputJsonValue,
          ...(teamIds && { teams: { connect: teamIds.map((id) => ({ id })) } }),
        },
      })
      return toServiceType(type)
    }
    return createOnce(this.prisma, { user, kind: 'serviceType', request: dto }, create, async (tx, id) => {
      const type = await tx.serviceType.findUnique({ where: { id } })
      return type && toServiceType(type)
    })
  }

  async updateType(id: string, dto: UpdateServiceTypeDto) {
    const { id: _id, previous: _previous, teamIds, template, ...rest } = dto
    return this.prisma.$transaction(async (tx) => {
      if (teamIds) await lockServing(tx)
      await lockRow(tx, 'service_types', id)
      const current = await tx.serviceType.findUnique({ where: { id }, include: { teams: { select: { id: true } } } })
      if (!current) throw new NotFoundException(TYPE_NOT_FOUND)
      const now = { ...toServiceType(current), teamIds: current.teams.map((t) => t.id) }
      if (checkPrevious({ ...servingFields(dto, 'teamIds'), previous: dto.previous && servingFields(dto.previous, 'teamIds') }, servingFields(now, 'teamIds'))) return replayed(toServiceType(current))
      await this.checkServing(tx, { teamIds })
      const type = await tx.serviceType.update({
        where: { id },
        data: {
          ...rest,
          ...(template && { template: template as unknown as Prisma.InputJsonValue }),
          ...(teamIds && { teams: { set: teamIds.map((teamId) => ({ id: teamId })) } }),
        },
      })
      return toServiceType(updated(type))
    })
  }

  /** Swaps the type with its neighbour; nothing happens at either end. A new plan offers the first one. Returns every type, in order. */
  moveType(id: string, move: MoveDto): Promise<ServiceType[]> {
    return this.prisma.$transaction(async (tx) => {
      // As when a type is added or removed: none of that meanwhile.
      await lockServing(tx)
      await lockTypes(tx)
      const types = (await tx.serviceType.findMany({ orderBy: TYPES_ORDER })).map(toServiceType)
      if (!types.some((t) => t.id === id)) throw new NotFoundException(TYPE_NOT_FOUND)
      const ordered = moved(types, id, move)
      if (ordered === types) return replayed(types)
      for (const [sortOrder, t] of ordered.entries()) await tx.serviceType.update({ where: { id: t.id }, data: { sortOrder } })
      return ordered
    })
  }

  /** Refused while it has plans. The volunteers who prefer it lose that choice, once agreed. */
  async removeType(id: string, { confirmedLoss }: ConfirmedLossDto) {
    await this.prisma.$transaction(async (tx) => {
      await lockServing(tx)
      // Hold the foreign key: no plan or preference can name it after the check.
      const type = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "service_types" WHERE "id" = ${id} FOR UPDATE`
      if (!type.length) throw new NotFoundException(TYPE_NOT_FOUND)
      const plans = await tx.plan.count({ where: { serviceTypeId: id } })
      if (plans > 0) throw new ConflictException(`Ce type a encore ${plans} plan${plans > 1 ? 's' : ''} : ${plans > 1 ? 'supprimez-les ou changez-les' : 'supprimez-le ou changez-le'} de type avant.`)
      const preferences = await tx.servicePreference.count({ where: { serviceTypes: { some: { id } } } })
      checkLoss(preferences, confirmedLoss, typeLossText(preferences))
      await tx.serviceType.delete({ where: { id } })
    })
  }

  // ── Teams ──

  /** A team label makes the fiches carrying it known to planning and team managers. */
  private async checkTeamTag(tx: Prisma.TransactionClient, user: AuthUser, tag: string) {
    if (!isAdmin(user) && !(await tx.team.count({ where: { tag } }))) {
      throw new ForbiddenException('Seul un administrateur peut associer une équipe à une nouvelle étiquette.')
    }
  }

  createTeam(user: AuthUser, dto: CreateTeamDto) {
    const { serviceTypeIds, leaderId, tag, ...rest } = dto
    const create = async (tx: Prisma.TransactionClient) => {
      await this.checkTeamTag(tx, user, tag || rest.name)
      await lockServing(tx)
      await this.checkServing(tx, { serviceTypeIds })
      const team = await tx.team.create({
        data: {
          ...rest,
          tag: tag || rest.name,
          leaderId: leaderId || null,
          sortOrder: await this.nextSortOrder(tx, 'team'),
          serviceTypes: { connect: serviceTypeIds.map((id) => ({ id })) },
        },
        include: TEAM_INCLUDE,
      })
      return toTeam(team)
    }
    return createOnce(this.prisma, { user, kind: 'team', request: dto }, create, async (tx, id) => {
      const team = await tx.team.findUnique({ where: { id }, include: TEAM_INCLUDE })
      return team && toTeam(team)
    })
  }

  async updateTeam(user: AuthUser, id: string, dto: UpdateTeamDto) {
    const { id: _id, previous: _previous, serviceTypeIds, leaderId, tag, ...rest } = dto
    return this.prisma.$transaction(async (tx) => {
      if (serviceTypeIds) await lockServing(tx)
      await lockRow(tx, 'teams', id)
      const current = await tx.team.findUnique({ where: { id }, include: TEAM_INCLUDE })
      if (!current) throw new NotFoundException(TEAM_NOT_FOUND)
      if (checkPrevious({ ...servingFields(dto, 'serviceTypeIds'), previous: dto.previous && servingFields(dto.previous, 'serviceTypeIds') }, servingFields(toTeam(current), 'serviceTypeIds'))) return replayed(toTeam(current))
      await this.checkServing(tx, { serviceTypeIds })
      const newTag = tag === undefined ? undefined : tag || rest.name || undefined
      if (newTag !== undefined && newTag !== current.tag) await this.checkTeamTag(tx, user, newTag)
      const team = await tx.team.update({
        where: { id },
        data: {
          ...rest,
          ...(newTag !== undefined && { tag: newTag }),
          ...(leaderId !== undefined && { leaderId: leaderId || null }),
          ...(serviceTypeIds && { serviceTypes: { set: serviceTypeIds.map((typeId) => ({ id: typeId })) } }),
        },
        include: TEAM_INCLUDE,
      })
      return toTeam(updated(team))
    })
  }

  /** Deleting a team also deletes its assignments and open positions (cascade), once agreed. */
  async removeTeam(user: AuthUser, id: string, { confirmedLoss }: ConfirmedLossDto) {
    await this.prisma.$transaction(async (tx) => {
      await lockServing(tx)
      // Hold the foreign key so another plan cannot attach an assignment or position after the check.
      const team = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "teams" WHERE "id" = ${id} FOR UPDATE`
      if (!team.length) throw new NotFoundException(TEAM_NOT_FOUND)
      const assignments = await tx.assignment.count({ where: { teamId: id } })
      if (!can(user, 'planning')) {
        const positions = await tx.openPosition.count({ where: { teamId: id } })
        if (assignments || positions) throw new ForbiddenException('Cette équipe comporte des affectations ou des postes ouverts. Le droit de gestion du planning est nécessaire pour la supprimer.')
      }
      const upcoming = await tx.openPosition.count({ where: { teamId: id, plan: { date: { gt: new Date() } } } })
      checkLoss(assignments + upcoming, confirmedLoss, teamLossText(assignments, upcoming))
      await tx.team.delete({ where: { id } })
    })
  }
}

@Roles('admin')
@Delegate('teams')
@Controller('service-types')
export class ServiceTypesController {
  constructor(private readonly service: SetupService) {}

  /** The order of service to start from, for a type that already exists. */
  @VisibleAs()
  @Get('sabbath-template')
  sabbathTemplate() {
    return SABBATH_TEMPLATE
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateServiceTypeDto) {
    return this.service.createType(user, dto)
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateServiceTypeDto) {
    return this.service.updateType(id, dto)
  }

  @Post(':id/move')
  @HttpCode(200)
  move(@Param('id') id: string, @Body() dto: MoveDto) {
    return this.service.moveType(id, dto)
  }

  @Delete(':id') @HttpCode(204)
  remove(@Param('id') id: string, @Query() query: ConfirmedLossDto) {
    return this.service.removeType(id, query)
  }
}

@Roles('admin')
@Delegate('teams')
@Controller('teams')
export class TeamsController {
  constructor(private readonly service: SetupService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateTeamDto) {
    return this.service.createTeam(user, dto)
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateTeamDto) {
    return this.service.updateTeam(user, id, dto)
  }

  @Delete(':id') @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string, @Query() query: ConfirmedLossDto) {
    return this.service.removeTeam(user, id, query)
  }
}
