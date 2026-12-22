import { Body, ConflictException, Controller, Delete, HttpCode, Injectable, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import { PartialType } from '@nestjs/swagger'
import type { AuthUser } from '@rassemble/shared'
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
import { CurrentUser, Roles } from '../auth/decorators'
import { EVENT_CATEGORIES } from '../calendar/rules'
import { Clearable } from '../common/clearable'
import { TEAM_INCLUDE, toServiceType, toTeam } from '../common/mappers'
import { lockRow } from '../common/locks'
import { createOnce } from '../common/once'
import { checkPrevious } from '../common/previous'
import { trim } from '../common/requests'
import { updated } from '../common/updated'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'

const trimAll = ({ value }: { value: unknown }) => (Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim() : v)) : value)

export class TemplateItemDto {
  @IsIn(['header', 'song', 'item', 'media']) kind: 'header' | 'song' | 'item' | 'media'
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(200) title: string
  @IsInt() @Min(0) @Max(600) durationMin: number
  @IsOptional() @IsString() @MaxLength(1000) description?: string
  @IsOptional() @IsString() songId?: string
}

export class CreateServiceTypeDto {
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le nom est obligatoire.' }) @MaxLength(80) name: string
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Heure invalide (HH:mm).' }) defaultTime: string
  /** Absent at creation: « culte ». */
  @IsOptional() @IsIn(EVENT_CATEGORIES) category?: (typeof EVENT_CATEGORIES)[number]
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

const TYPE_NOT_FOUND = 'Type de célébration introuvable'
const TEAM_NOT_FOUND = 'Équipe introuvable'

@Injectable()
export class SetupService {
  constructor(private readonly prisma: PrismaService) {}

  private async nextSortOrder(tx: Prisma.TransactionClient, table: 'team' | 'serviceType') {
    const agg = table === 'team' ? await tx.team.aggregate({ _max: { sortOrder: true } }) : await tx.serviceType.aggregate({ _max: { sortOrder: true } })
    return (agg._max.sortOrder ?? -1) + 1
  }

  // ── Service types ──

  createType(user: AuthUser, dto: CreateServiceTypeDto) {
    const { teamIds, template, ...rest } = dto
    const create = async (tx: Prisma.TransactionClient) => {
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
      await lockRow(tx, 'service_types', id)
      const current = await tx.serviceType.findUnique({ where: { id } })
      if (!current) throw new NotFoundException(TYPE_NOT_FOUND)
      checkPrevious(dto, toServiceType(current))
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

  async removeType(id: string) {
    await this.ensureType(id)
    const plans = await this.prisma.plan.count({ where: { serviceTypeId: id } })
    if (plans > 0) throw new ConflictException(`Ce type a encore ${plans} plan${plans > 1 ? 's' : ''} : supprimez-les ou changez-les de type avant.`)
    await this.prisma.serviceType.delete({ where: { id } })
  }

  private async ensureType(id: string) {
    if (!(await this.prisma.serviceType.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException(TYPE_NOT_FOUND)
  }

  // ── Teams ──

  createTeam(user: AuthUser, dto: CreateTeamDto) {
    const { serviceTypeIds, leaderId, tag, ...rest } = dto
    const create = async (tx: Prisma.TransactionClient) => {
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

  async updateTeam(id: string, dto: UpdateTeamDto) {
    const { id: _id, previous: _previous, serviceTypeIds, leaderId, tag, ...rest } = dto
    return this.prisma.$transaction(async (tx) => {
      await lockRow(tx, 'teams', id)
      const current = await tx.team.findUnique({ where: { id }, include: TEAM_INCLUDE })
      if (!current) throw new NotFoundException(TEAM_NOT_FOUND)
      checkPrevious(dto, toTeam(current))
      const team = await tx.team.update({
        where: { id },
        data: {
          ...rest,
          ...(tag !== undefined && { tag: tag || rest.name || undefined }),
          ...(leaderId !== undefined && { leaderId: leaderId || null }),
          ...(serviceTypeIds && { serviceTypes: { set: serviceTypeIds.map((typeId) => ({ id: typeId })) } }),
        },
        include: TEAM_INCLUDE,
      })
      return toTeam(updated(team))
    })
  }

  /** Deleting a team also deletes its assignments (cascade): the UI warns first. */
  async removeTeam(id: string) {
    await this.ensureTeam(id)
    await this.prisma.team.delete({ where: { id } })
  }

  private async ensureTeam(id: string) {
    if (!(await this.prisma.team.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException(TEAM_NOT_FOUND)
  }
}

@Roles('admin')
@Controller('service-types')
export class ServiceTypesController {
  constructor(private readonly service: SetupService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateServiceTypeDto) {
    return this.service.createType(user, dto)
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateServiceTypeDto) {
    return this.service.updateType(id, dto)
  }

  @Delete(':id') @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.service.removeType(id)
  }
}

@Roles('admin')
@Controller('teams')
export class TeamsController {
  constructor(private readonly service: SetupService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateTeamDto) {
    return this.service.createTeam(user, dto)
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateTeamDto) {
    return this.service.updateTeam(id, dto)
  }

  @Delete(':id') @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.service.removeTeam(id)
  }
}
