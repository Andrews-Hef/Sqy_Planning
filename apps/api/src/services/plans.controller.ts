import { Body, Controller, Delete, ForbiddenException, HttpCode, Injectable, Module, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import { PartialType } from '@nestjs/swagger'
import type { AuthUser } from '@rassemble/shared'
import { IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator'
import { CurrentUser, isAdmin, Roles } from '../auth/decorators'
import { PLAN_INCLUDE, toPlan } from '../common/mappers'
import { PrismaService } from '../prisma/prisma.service'

const KINDS = ['header', 'song', 'item', 'media'] as const
const STATUSES = ['confirmed', 'pending', 'declined'] as const

/** Default order of service for new Sunday plans. */
const SUNDAY_TEMPLATE: { kind: (typeof KINDS)[number]; title: string; durationMin: number }[] = [
  { kind: 'header', title: 'Accueil', durationMin: 0 },
  { kind: 'media', title: 'Compte à rebours', durationMin: 5 },
  { kind: 'item', title: 'Mot de bienvenue', durationMin: 3 },
  { kind: 'header', title: 'Louange', durationMin: 0 },
  { kind: 'song', title: 'Chant d’ouverture', durationMin: 5 },
  { kind: 'song', title: 'Chant 2', durationMin: 5 },
  { kind: 'item', title: 'Prière', durationMin: 3 },
  { kind: 'header', title: 'Message', durationMin: 0 },
  { kind: 'item', title: 'Lecture biblique', durationMin: 4 },
  { kind: 'item', title: 'Prédication', durationMin: 30 },
  { kind: 'header', title: 'Envoi', durationMin: 0 },
  { kind: 'song', title: 'Chant de réponse', durationMin: 5 },
  { kind: 'item', title: 'Annonces & bénédiction', durationMin: 5 },
]
const SUNDAY_TYPE_ID = 'st-dimanche'

class CreatePlanDto {
  @IsOptional() @IsUUID() id?: string
  @IsString() serviceTypeId: string
  @IsString() @MinLength(1) @MaxLength(120) title: string
  @IsOptional() @IsString() @MaxLength(120) series?: string
  @IsDateString() date: string
}
class UpdatePlanDto extends PartialType(CreatePlanDto) {}

class CreateItemDto {
  @IsOptional() @IsUUID() id?: string
  @IsIn(KINDS) kind: (typeof KINDS)[number]
  @IsString() @MinLength(1) @MaxLength(200) title: string
  @IsInt() @Min(0) @Max(600) durationMin: number
  @IsOptional() @IsString() @MaxLength(1000) description?: string
  @IsOptional() @IsString() personId?: string
}
class UpdateItemDto extends PartialType(CreateItemDto) {}

class MoveItemDto {
  @IsIn([-1, 1]) direction: -1 | 1
}

class CreateAssignmentDto {
  @IsOptional() @IsUUID() id?: string
  @IsString() personId: string
  @IsString() teamId: string
  @IsString() @MaxLength(80) position: string
}

class AssignmentStatusDto {
  @IsIn(STATUSES) status: (typeof STATUSES)[number]
}

@Injectable()
export class PlansService {
  constructor(private readonly prisma: PrismaService) {}

  private async get(id: string) {
    const plan = await this.prisma.plan.findUnique({ where: { id }, include: PLAN_INCLUDE })
    if (!plan) throw new NotFoundException('Plan introuvable')
    return toPlan(plan)
  }

  async create(dto: CreatePlanDto) {
    const template = dto.serviceTypeId === SUNDAY_TYPE_ID ? SUNDAY_TEMPLATE : [{ kind: 'header' as const, title: 'Déroulé', durationMin: 0 }]
    const plan = await this.prisma.plan.create({
      data: {
        id: dto.id,
        serviceTypeId: dto.serviceTypeId,
        title: dto.title,
        series: dto.series || null,
        date: new Date(dto.date),
        items: { create: template.map((it, position) => ({ ...it, position })) },
      },
    })
    return this.get(plan.id)
  }

  async update(id: string, dto: UpdatePlanDto) {
    await this.get(id)
    const { id: _id, date, series, ...rest } = dto
    await this.prisma.plan.update({
      where: { id },
      data: { ...rest, ...(date && { date: new Date(date) }), ...(series !== undefined && { series: series || null }) },
    })
    return this.get(id)
  }

  async remove(id: string) {
    await this.get(id)
    await this.prisma.plan.delete({ where: { id } })
  }

  // ── Order of service ──

  async addItem(planId: string, dto: CreateItemDto) {
    await this.get(planId)
    const last = await this.prisma.planItem.aggregate({ where: { planId }, _max: { position: true } })
    await this.prisma.planItem.create({
      data: { ...dto, planId, position: (last._max.position ?? -1) + 1, durationMin: dto.kind === 'header' ? 0 : dto.durationMin },
    })
    return this.get(planId)
  }

  async updateItem(planId: string, itemId: string, dto: UpdateItemDto) {
    await this.ensureItem(planId, itemId)
    const { id: _id, personId, description, ...rest } = dto
    await this.prisma.planItem.update({
      where: { id: itemId },
      data: {
        ...rest,
        ...(rest.kind === 'header' && { durationMin: 0 }),
        ...(personId !== undefined && { personId: personId || null }),
        ...(description !== undefined && { description: description || null }),
      },
    })
    return this.get(planId)
  }

  async removeItem(planId: string, itemId: string) {
    await this.ensureItem(planId, itemId)
    await this.prisma.$transaction(async (tx) => {
      await tx.planItem.delete({ where: { id: itemId } })
      // Keep positions contiguous.
      const items = await tx.planItem.findMany({ where: { planId }, orderBy: { position: 'asc' }, select: { id: true } })
      await Promise.all(items.map((it, position) => tx.planItem.update({ where: { id: it.id }, data: { position } })))
    })
    return this.get(planId)
  }

  async moveItem(planId: string, itemId: string, direction: -1 | 1) {
    await this.ensureItem(planId, itemId)
    await this.prisma.$transaction(async (tx) => {
      const items = await tx.planItem.findMany({ where: { planId }, orderBy: { position: 'asc' }, select: { id: true } })
      const from = items.findIndex((it) => it.id === itemId)
      const to = from + direction
      if (to < 0 || to >= items.length) return
      ;[items[from], items[to]] = [items[to], items[from]]
      await Promise.all(items.map((it, position) => tx.planItem.update({ where: { id: it.id }, data: { position } })))
    })
    return this.get(planId)
  }

  private async ensureItem(planId: string, itemId: string) {
    const item = await this.prisma.planItem.findUnique({ where: { id: itemId }, select: { planId: true } })
    if (!item || item.planId !== planId) throw new NotFoundException('Élément introuvable')
  }

  // ── Volunteers ──

  async assign(planId: string, dto: CreateAssignmentDto) {
    await this.get(planId)
    await this.prisma.assignment.create({ data: { ...dto, planId, status: 'pending' } })
    return this.get(planId)
  }

  /** Admins change any status; a member may only answer for themselves. */
  async setStatus(user: AuthUser, planId: string, assignmentId: string, status: (typeof STATUSES)[number]) {
    const a = await this.prisma.assignment.findUnique({ where: { id: assignmentId } })
    if (!a || a.planId !== planId) throw new NotFoundException('Affectation introuvable')
    if (!isAdmin(user) && a.personId !== user.personId) throw new ForbiddenException('Vous ne pouvez répondre que pour vous-même')
    await this.prisma.assignment.update({ where: { id: assignmentId }, data: { status } })
    return this.get(planId)
  }

  async unassign(planId: string, assignmentId: string) {
    const a = await this.prisma.assignment.findUnique({ where: { id: assignmentId } })
    if (!a || a.planId !== planId) throw new NotFoundException('Affectation introuvable')
    await this.prisma.assignment.delete({ where: { id: assignmentId } })
    return this.get(planId)
  }
}

@Controller('plans')
export class PlansController {
  constructor(private readonly service: PlansService) {}

  @Roles('admin') @Post()
  create(@Body() dto: CreatePlanDto) {
    return this.service.create(dto)
  }

  @Roles('admin') @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdatePlanDto) {
    return this.service.update(id, dto)
  }

  @Roles('admin') @Delete(':id') @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.service.remove(id)
  }

  @Roles('admin') @Post(':id/items')
  addItem(@Param('id') id: string, @Body() dto: CreateItemDto) {
    return this.service.addItem(id, dto)
  }

  @Roles('admin') @Patch(':id/items/:itemId')
  updateItem(@Param('id') id: string, @Param('itemId') itemId: string, @Body() dto: UpdateItemDto) {
    return this.service.updateItem(id, itemId, dto)
  }

  @Roles('admin') @Post(':id/items/:itemId/move') @HttpCode(200)
  moveItem(@Param('id') id: string, @Param('itemId') itemId: string, @Body() dto: MoveItemDto) {
    return this.service.moveItem(id, itemId, dto.direction)
  }

  @Roles('admin') @Delete(':id/items/:itemId')
  removeItem(@Param('id') id: string, @Param('itemId') itemId: string) {
    return this.service.removeItem(id, itemId)
  }

  @Roles('admin') @Post(':id/assignments')
  assign(@Param('id') id: string, @Body() dto: CreateAssignmentDto) {
    return this.service.assign(id, dto)
  }

  /** Open to members (for their own assignments). */
  @Patch(':id/assignments/:assignmentId')
  setStatus(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('assignmentId') assignmentId: string, @Body() dto: AssignmentStatusDto) {
    return this.service.setStatus(user, id, assignmentId, dto.status)
  }

  @Roles('admin') @Delete(':id/assignments/:assignmentId')
  unassign(@Param('id') id: string, @Param('assignmentId') assignmentId: string) {
    return this.service.unassign(id, assignmentId)
  }
}

@Module({ controllers: [PlansController], providers: [PlansService] })
export class ServicesModule {}
