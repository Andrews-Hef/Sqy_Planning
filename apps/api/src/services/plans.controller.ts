import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, HttpCode, Injectable, Module, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import { PartialType } from '@nestjs/swagger'
import type { AuthUser } from '@rassemble/shared'
import { Transform, Type } from 'class-transformer'
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsDateString, IsIn, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator'
import { can, CurrentUser, Delegate, Roles } from '../auth/decorators'
import { today } from '../calendar/rules'
import { Clearable } from '../common/clearable'
import { lockPlan, lockSchedule } from '../common/locks'
import { PLAN_INCLUDE, POSTURES, TECHNICAL_NEEDS, toPlan, toPlanFor, toPlanItem, toTemplate } from '../common/mappers'
import { MoveDto, moved } from '../common/move'
import { createOnce, replayed } from '../common/once'
import { checkPrevious, OUTDATED_FORM } from '../common/previous'
import { trim } from '../common/requests'
import { IsWebLink } from '../common/web-link'
import type { Prisma } from '../generated/prisma/client'
import { checkCountedDate } from '../headcounts/rules'
import { PrismaService } from '../prisma/prisma.service'
import { ArrangementsController, ArrangementsService } from './arrangements.controller'
import { firstMoment, neighbour, NOT_LIVE, replacement } from './live'
import { OpenPositionsController, OpenPositionsService } from './open-positions.controller'
import { PreferencesController, PreferencesService } from './preferences.controller'
import { ProposalController, ProposalService } from './proposal.controller'
import { ServiceTypesController, SetupService, TeamsController } from './setup.controller'
import { SongsController, SongsService } from './songs.controller'
import { UnavailabilitiesController, UnavailabilitiesService } from './unavailabilities.controller'

const KINDS = ['header', 'song', 'item', 'media'] as const
const STATUSES = ['confirmed', 'pending', 'declined'] as const

class CreatePlanDto {
  @IsOptional() @IsUUID() id?: string
  @IsString() serviceTypeId: string
  @IsString() @MinLength(1) @MaxLength(120) title: string
  @Clearable() @IsString() @MaxLength(120) series?: string | null
  @IsDateString() date: string
}
class UpdatePlanDto extends PartialType(CreatePlanDto) {
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

class PlanMediaDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Dites ce qu’il faut projeter.' }) @MaxLength(120) label: string
  @IsOptional() @IsString() @MaxLength(500) @IsWebLink('https') url?: string
}

/** What the person leading an item fills in, as well as those in charge. */
class ItemPartDto {
  @Clearable() @IsString() @MaxLength(1000) description?: string | null
  @Clearable() @IsArray() @ArrayUnique() @IsIn(TECHNICAL_NEEDS, { each: true }) needs?: (typeof TECHNICAL_NEEDS)[number][] | null
  @Clearable() @IsString() @MaxLength(1000) technicalNotes?: string | null
  @Clearable() @IsArray() @ArrayMaxSize(10) @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => PlanMediaDto) media?: PlanMediaDto[] | null
}
export class UpdateItemPartDto extends ItemPartDto {
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

class LeadDto {
  @Clearable() @IsString() personId?: string | null
  @Clearable() @IsString() @MaxLength(200) leadName?: string | null
}
class RoleLeadDto extends LeadDto {
  @IsString() @IsNotEmpty() @MaxLength(80) role: string
  /** Who was shown for this role. An item given to somebody else keeps them. */
  @IsObject() @ValidateNested() @Type(() => LeadDto) previous: LeadDto
}
export class FillRolesDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @ArrayUnique((r?: RoleLeadDto) => r?.role) @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => RoleLeadDto) roles: RoleLeadDto[]
}

export class CreateItemDto extends ItemPartDto {
  @IsOptional() @IsUUID() id?: string
  @IsIn(KINDS) kind: (typeof KINDS)[number]
  @IsString() @MinLength(1) @MaxLength(200) title: string
  @IsInt() @Min(0) @Max(600) durationMin: number
  @Clearable() @IsIn(POSTURES) posture?: (typeof POSTURES)[number] | null
  @Clearable() @IsString() @MaxLength(80) role?: string | null
  @Clearable() @IsString() @MaxLength(200) leadName?: string | null
  @Clearable() @IsString() personId?: string | null
  @Clearable() @IsString() songId?: string | null
  /** For that day only. Empty: the song's default arrangement, and the arrangement's key. */
  @Clearable() @IsString() arrangementId?: string | null
  @Clearable() @IsString() @MaxLength(20) songKey?: string | null
}
export class UpdateItemDto extends PartialType(CreateItemDto) {
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

class LiveMoveDto {
  /** The moment the sender sees under way: if another one is by now, nothing moves. */
  @IsString() @IsNotEmpty() from: string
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

type Tx = Prisma.TransactionClient

const LIVE_SELECT = {
  date: true,
  liveItemId: true,
  liveStartedAt: true,
  liveItemStartedAt: true,
  liveEndedAt: true,
  liveLeftStartedAt: true,
  items: { orderBy: [{ position: 'asc' }, { id: 'asc' }], select: { id: true, kind: true } },
} satisfies Prisma.PlanSelect
type LiveState = Prisma.PlanGetPayload<{ select: typeof LIVE_SELECT }>

/** Columns of an item that hold what is typed: empty is null. Undefined: unchanged. */
function partColumns({ description, needs, technicalNotes, media }: ItemPartDto) {
  return {
    ...(description !== undefined && { description: description || null }),
    ...(needs !== undefined && { needs: needs ?? [] }),
    ...(technicalNotes !== undefined && { technicalNotes: technicalNotes || null }),
    ...(media !== undefined && { media: (media ?? []).map(({ label, url }) => ({ label, ...(url && { url }) })) }),
  }
}
const sameLead = (a: LeadDto, b: LeadDto) => (a.personId || null) === (b.personId || null) && (a.leadName || null) === (b.leadName || null)

@Injectable()
export class PlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly openPositions: OpenPositionsService,
  ) {}

  private async find(tx: Tx, id: string) {
    const plan = await tx.plan.findUnique({ where: { id }, include: PLAN_INCLUDE })
    return plan && toPlan(plan)
  }

  private async get(id: string, tx: Tx = this.prisma) {
    const plan = await this.find(tx, id)
    if (!plan) throw new NotFoundException('Plan introuvable')
    return plan
  }

  /** A new plan starts from its service type's template (or a single section when there is none). */
  create(user: AuthUser, dto: CreatePlanDto) {
    return createOnce(
      this.prisma,
      { user, kind: 'plan', request: dto },
      (tx) => this.createIn(tx, dto),
      (tx, id) => this.find(tx, id),
    )
  }

  private async createIn(tx: Tx, dto: CreatePlanDto) {
    // A check-in refers to either an event or a plan by id. createOnce serializes client-chosen ids.
    if (dto.id && ((await tx.calendarEvent.count({ where: { id: dto.id } })) || (await tx.checkIn.count({ where: { eventId: dto.id } })))) {
      throw new ConflictException('Cet élément existe déjà.')
    }
    const type = await tx.serviceType.findUnique({ where: { id: dto.serviceTypeId }, select: { template: true } })
    if (!type) throw new NotFoundException('Type de culte introuvable')
    const fromType = toTemplate(type.template)
    // A song deleted from the library since the template was saved keeps its title only.
    const songIds = new Set((await tx.song.findMany({ where: { id: { in: fromType.flatMap((it) => it.songId ?? []) } }, select: { id: true } })).map((x) => x.id))
    const template = fromType.length
      ? fromType.map((it) => ({ ...it, songId: it.songId && songIds.has(it.songId) ? it.songId : undefined }))
      : [{ kind: 'header' as const, title: 'Déroulé', durationMin: 0 }]
    const plan = await tx.plan.create({
      data: {
        id: dto.id,
        serviceTypeId: dto.serviceTypeId,
        title: dto.title,
        series: dto.series || null,
        date: new Date(dto.date),
        items: { create: template.map((it, position) => ({ ...it, position })) },
      },
    })
    return this.get(plan.id, tx)
  }

  async update(id: string, dto: UpdatePlanDto) {
    const { id: _id, previous: _previous, date, series, ...rest } = dto
    return this.prisma.$transaction(async (tx) => {
      await lockPlan(tx, id)
      const current = await this.get(id, tx)
      if (checkPrevious(dto, current)) return replayed(current)
      const plan = await tx.plan.update({
        where: { id },
        data: {
          ...rest,
          ...(date && { date: new Date(date) }),
          // Moved to another day: what was followed on the former one is over.
          ...(date && today(new Date(date)) !== today(new Date(current.date)) && NOT_LIVE),
          ...(series !== undefined && { series: series || null }),
        },
      })
      await checkCountedDate(tx, { planId: id }, plan.date)
      return this.get(id, tx)
    })
  }

  async remove(user: AuthUser, id: string) {
    await this.prisma.$transaction(async (tx) => {
      await lockSchedule(tx, id, [])
      const plans = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "plans" WHERE "id" = ${id} FOR UPDATE`
      if (!plans.length) throw new NotFoundException('Plan introuvable')
      if (!can(user, 'attendance')) {
        const headcount = await tx.headcount.count({ where: { planId: id } })
        const checkIns = await tx.checkIn.count({ where: { eventId: id } })
        if (headcount || checkIns) throw new ForbiddenException('Des présences ont été saisies pour ce plan. Le droit de gestion des présences est nécessaire pour le supprimer.')
      }
      await tx.plan.delete({ where: { id } })
    })
  }

  // ── Order of service ──

  async addItem(user: AuthUser, planId: string, dto: CreateItemDto) {
    const create = async (tx: Tx) => {
      const song = await this.songChoice(dto, undefined, tx)
      if (!(await lockPlan(tx, planId))) throw new NotFoundException('Plan introuvable')
      const last = await tx.planItem.aggregate({ where: { planId }, _max: { position: true } })
      await tx.planItem.create({ data: { ...dto, role: dto.role || null, leadName: dto.leadName || null, personId: dto.personId || null, songId: dto.songId || null, needs: [], media: [], ...partColumns(dto), ...song, planId, position: (last._max.position ?? -1) + 1, durationMin: dto.kind === 'header' ? 0 : dto.durationMin } })
      return this.get(planId, tx)
    }
    return createOnce(this.prisma, { user, kind: 'planItem', request: { ...dto, planId } }, create, async (tx, id) => ((await tx.planItem.count({ where: { id, planId } })) ? this.find(tx, planId) : null))
  }

  async updateItem(planId: string, itemId: string, dto: UpdateItemDto) {
    const { id: _id, previous: _previous, personId, songId, description, needs, technicalNotes, media, role, leadName, arrangementId, songKey, ...rest } = dto
    return this.prisma.$transaction(async (tx) => {
      await lockPlan(tx, planId)
      const current = await this.ensureItem(planId, itemId, tx)
      if (checkPrevious(dto, toPlanItem(current))) return replayed(await this.get(planId, tx))
      await tx.planItem.update({
        where: { id: itemId },
        data: {
          ...rest,
          ...(rest.kind === 'header' && { durationMin: 0 }),
          ...(personId !== undefined && { personId: personId || null }),
          ...(songId !== undefined && { songId: songId || null }),
          ...(await this.songChoice({ kind: dto.kind, songId, arrangementId, songKey }, current, tx)),
          ...(role !== undefined && { role: role || null }),
          ...(leadName !== undefined && { leadName: leadName || null }),
          ...partColumns({ description, needs, technicalNotes, media }),
        },
      })
      return this.get(planId, tx)
    })
  }

  /** Whoever leads an item prepares it: its content and what it needs, never its time, its title or who leads it. */
  async updatePart(user: AuthUser, planId: string, itemId: string, dto: UpdateItemPartDto) {
    const { previous: _previous, ...part } = dto
    return this.prisma.$transaction(async (tx) => {
      await lockPlan(tx, planId)
      const read = async () => toPlanFor(user)(await tx.plan.findUniqueOrThrow({ where: { id: planId }, include: PLAN_INCLUDE }))
      const current = await this.ensureItem(planId, itemId, tx)
      if (!can(user, 'planning')) {
        if (current.personId !== user.personId) throw new ForbiddenException('Vous ne pouvez préparer que les moments qui vous sont confiés.')
        const { date } = await tx.plan.findUniqueOrThrow({ where: { id: planId }, select: { date: true } })
        if (date <= new Date()) throw new BadRequestException('Ce culte a déjà commencé.')
      }
      if (checkPrevious(dto, toPlanItem(current))) return replayed(await read())
      await tx.planItem.update({ where: { id: itemId }, data: partColumns(part) })
      return read()
    })
  }

  /** Who leads each role, for all its items at once. All or nothing. */
  async fillRoles(planId: string, { roles }: FillRolesDto) {
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockPlan(tx, planId))) throw new NotFoundException('Plan introuvable')
      const items = await tx.planItem.findMany({ where: { planId, role: { in: roles.map((r) => r.role) } }, select: { id: true, role: true, personId: true, leadName: true } })
      let written = false
      for (const next of roles) {
        const ofRole = items.filter((it) => it.role === next.role)
        const ids = ofRole.filter((it) => sameLead(it, next.previous) && !sameLead(it, next)).map((it) => it.id)
        if (!ids.length && !ofRole.some((it) => sameLead(it, next))) throw new ConflictException(OUTDATED_FORM)
        if (!ids.length) continue
        await tx.planItem.updateMany({ where: { id: { in: ids } }, data: { personId: next.personId || null, leadName: next.leadName || null } })
        written = true
      }
      const plan = await this.get(planId, tx)
      return written ? plan : replayed(plan)
    })
  }

  async removeItem(planId: string, itemId: string) {
    await this.ensureItem(planId, itemId)
    await this.reorder(planId, async (tx, ids) => {
      const live = await tx.plan.findUnique({ where: { id: planId }, select: LIVE_SELECT })
      if (live?.liveItemId === itemId) await tx.plan.update({ where: { id: planId }, data: { liveItemId: replacement(live.items, itemId), liveItemStartedAt: new Date(), liveLeftStartedAt: null } })
      await tx.planItem.delete({ where: { id: itemId } })
      return ids.filter((id) => id !== itemId)
    })
    return this.get(planId)
  }

  async moveItem(planId: string, itemId: string, move: MoveDto) {
    await this.ensureItem(planId, itemId)
    const changed = await this.reorder(planId, async (_tx, ids) => {
      if (!ids.includes(itemId)) throw new NotFoundException('Élément introuvable')
      const items = ids.map((id) => ({ id }))
      return moved(items, itemId, move).map((it) => it.id)
    })
    const plan = await this.get(planId)
    return changed ? plan : replayed(plan)
  }

  /**
   * Gives every item its place, 0 to n, in the order `change` returns. One change at a time per plan:
   * two quick clicks would otherwise read the same order, and leave two items at the same place.
   * False when nothing moved.
   */
  private reorder(planId: string, change: (tx: Prisma.TransactionClient, ids: string[]) => Promise<string[]>) {
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockPlan(tx, planId))) throw new NotFoundException('Plan introuvable')
      const items = await tx.planItem.findMany({ where: { planId }, orderBy: [{ position: 'asc' }, { id: 'asc' }], select: { id: true, position: true } })
      const places = new Map(items.map((it) => [it.id, it.position]))
      const ids = await change(tx, items.map((it) => it.id))
      const wrong = [...ids.entries()].filter(([position, id]) => places.get(id) !== position)
      for (const [position, id] of wrong) await tx.planItem.update({ where: { id }, data: { position } })
      return wrong.length > 0
    })
  }

  /**
   * Arrangement and key to save for an item (undefined: unchanged). They only exist on songs, and
   * another song starts again from its own default. The arrangement must be one of the song's.
   */
  private async songChoice(dto: Pick<UpdateItemDto, 'kind' | 'songId' | 'arrangementId' | 'songKey'>, current?: { kind: string; songId: string | null }, tx: Tx = this.prisma) {
    if ((dto.kind ?? current?.kind) !== 'song') return { arrangementId: null, songKey: null }
    const songId = dto.songId === undefined ? (current?.songId ?? null) : dto.songId || null
    const unchosen = current && songId === current.songId ? undefined : null
    const arrangementId = dto.arrangementId === undefined ? unchosen : dto.arrangementId || null
    if (arrangementId) {
      const arrangement = await tx.arrangement.findUnique({ where: { id: arrangementId }, select: { songId: true } })
      if (!arrangement || arrangement.songId !== songId) throw new BadRequestException('Cet arrangement n’existe pas pour ce chant.')
    }
    return { arrangementId, songKey: dto.songKey === undefined ? unchosen : dto.songKey?.trim() || null }
  }

  private async ensureItem(planId: string, itemId: string, tx: Tx = this.prisma) {
    const item = await tx.planItem.findUnique({ where: { id: itemId } })
    if (!item || item.planId !== planId) throw new NotFoundException('Élément introuvable')
    return item
  }

  // ── Following it live ──

  /** Starts, resumes after a mistaken end, or goes back to the first moment when none is left under way. */
  startLive(planId: string) {
    return this.changeLive(planId, (live, items, now) => {
      const running = live.liveStartedAt && !live.liveEndedAt
      if (live.liveStartedAt && live.liveItemId) return running ? null : { liveEndedAt: null }
      const first = firstMoment(items)
      if (!first) throw new BadRequestException('Ce déroulé n’a aucun moment à suivre.')
      return { liveItemId: first, liveStartedAt: live.liveStartedAt ?? now, liveItemStartedAt: now, liveEndedAt: null, liveLeftStartedAt: null }
    })
  }

  /**
   * One step from the moment the sender sees: sent twice, or after somebody else, it moves once.
   * Back right after a step forward is a mistake put right: the moment never stopped, its time goes on.
   */
  moveLive(planId: string, { from, direction }: LiveMoveDto) {
    return this.changeLive(planId, (live, items, now) => {
      if (!live.liveStartedAt || live.liveEndedAt || live.liveItemId !== from) return null
      const next = neighbour(items, from, direction)
      if (!next) return null
      return direction === 1
        ? { liveItemId: next, liveItemStartedAt: now, liveLeftStartedAt: live.liveItemStartedAt }
        : { liveItemId: next, liveItemStartedAt: live.liveLeftStartedAt ?? now, liveLeftStartedAt: null }
    })
  }

  stopLive(planId: string) {
    return this.changeLive(planId, (live, _items, now) => (live.liveStartedAt && !live.liveEndedAt ? { liveEndedAt: now } : null))
  }

  /** Only on the day of the service, at the church. Null: nothing to write. */
  private changeLive(planId: string, change: (live: LiveState, items: LiveState['items'], now: Date) => Prisma.PlanUpdateInput | null) {
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockPlan(tx, planId))) throw new NotFoundException('Plan introuvable')
      const live = await tx.plan.findUniqueOrThrow({ where: { id: planId }, select: LIVE_SELECT })
      const now = new Date()
      if (today(live.date) !== today(now)) throw new BadRequestException('Le suivi en direct n’est possible que le jour du culte.')
      const data = change(live, live.items, now)
      if (data) await tx.plan.update({ where: { id: planId }, data })
      const plan = await this.get(planId, tx)
      return data ? plan : replayed(plan)
    })
  }

  // ── Volunteers ──

  /**
   * An admin may schedule anyone, whatever the seats, unavailabilities or preferences. Only a second
   * assignment on the same plan is refused, even after a refusal: that answer is changed, not replaced.
   */
  async assign(user: AuthUser, planId: string, dto: CreateAssignmentDto) {
    const create = async (tx: Tx) => {
      await lockSchedule(tx, planId, [dto.personId])
      const plan = await tx.plan.findUnique({ where: { id: planId }, select: { id: true } })
      if (!plan) throw new NotFoundException('Plan introuvable')
      const existing = await tx.assignment.findUnique({ where: { planId_personId: { planId, personId: dto.personId } } })
      if (existing) throw new ConflictException(`Cette personne est déjà affectée à ce culte (${existing.position}).`)
      await tx.assignment.create({ data: { ...dto, planId, status: 'pending' } })
      return toPlan(await tx.plan.findUniqueOrThrow({ where: { id: planId }, include: PLAN_INCLUDE }))
    }
    return createOnce(this.prisma, { user, kind: 'assignment', request: { ...dto, planId } }, create, async (tx, id) => ((await tx.assignment.count({ where: { id, planId } })) ? this.find(tx, planId) : null))
  }

  /** The assignment, read again once its plan and its person are locked until the end of the transaction. */
  private async lockAssignment(tx: Prisma.TransactionClient, planId: string, id: string) {
    const find = async () => {
      const a = await tx.assignment.findUnique({ where: { id } })
      if (!a || a.planId !== planId) throw new NotFoundException('Affectation introuvable')
      return a
    }
    await lockSchedule(tx, planId, [(await find()).personId])
    return find()
  }

  /** Admins change any status; a member may only answer for themselves. */
  async setStatus(user: AuthUser, planId: string, assignmentId: string, status: (typeof STATUSES)[number]) {
    const { plan, same } = await this.prisma.$transaction(async (tx) => {
      const read = () => tx.plan.findUniqueOrThrow({ where: { id: planId }, include: PLAN_INCLUDE })
      const a = await this.lockAssignment(tx, planId, assignmentId)
      if (!can(user, 'planning') && a.personId !== user.personId) throw new ForbiddenException('Vous ne pouvez répondre que pour vous-même')
      if (a.status === status) return { plan: await read(), same: true }
      if (!can(user, 'planning') && status !== 'declined') await this.openPositions.checkReturn(tx, a)
      await tx.assignment.update({ where: { id: assignmentId }, data: { status } })
      return { plan: await read(), same: false }
    })
    return same ? replayed(toPlanFor(user)(plan)) : toPlanFor(user)(plan)
  }

  async unassign(planId: string, assignmentId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockAssignment(tx, planId, assignmentId)
      await tx.assignment.delete({ where: { id: assignmentId } })
      return toPlan(await tx.plan.findUniqueOrThrow({ where: { id: planId }, include: PLAN_INCLUDE }))
    })
  }
}

@Controller('plans')
export class PlansController {
  constructor(private readonly service: PlansService) {}

  @Roles('admin') @Delegate('planning') @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreatePlanDto) {
    return this.service.create(user, dto)
  }

  @Roles('admin') @Delegate('planning') @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdatePlanDto) {
    return this.service.update(id, dto)
  }

  @Roles('admin') @Delegate('planning') @Delete(':id') @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.remove(user, id)
  }

  @Roles('admin') @Delegate('planning') @Post(':id/items')
  addItem(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CreateItemDto) {
    return this.service.addItem(user, id, dto)
  }

  @Roles('admin') @Delegate('planning') @Patch(':id/items/:itemId')
  updateItem(@Param('id') id: string, @Param('itemId') itemId: string, @Body() dto: UpdateItemDto) {
    return this.service.updateItem(id, itemId, dto)
  }

  /** Open to members, for the items they lead. */
  @Patch(':id/items/:itemId/part')
  updatePart(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('itemId') itemId: string, @Body() dto: UpdateItemPartDto) {
    return this.service.updatePart(user, id, itemId, dto)
  }

  @Roles('admin') @Delegate('planning') @Patch(':id/roles')
  fillRoles(@Param('id') id: string, @Body() dto: FillRolesDto) {
    return this.service.fillRoles(id, dto)
  }

  @Roles('admin') @Delegate('planning') @Post(':id/items/:itemId/move') @HttpCode(200)
  moveItem(@Param('id') id: string, @Param('itemId') itemId: string, @Body() dto: MoveDto) {
    return this.service.moveItem(id, itemId, dto)
  }

  @Roles('admin') @Delegate('planning') @Delete(':id/items/:itemId')
  removeItem(@Param('id') id: string, @Param('itemId') itemId: string) {
    return this.service.removeItem(id, itemId)
  }

  @Roles('admin') @Delegate('planning') @Post(':id/live/start') @HttpCode(200)
  startLive(@Param('id') id: string) {
    return this.service.startLive(id)
  }

  @Roles('admin') @Delegate('planning') @Post(':id/live/move') @HttpCode(200)
  moveLive(@Param('id') id: string, @Body() dto: LiveMoveDto) {
    return this.service.moveLive(id, dto)
  }

  @Roles('admin') @Delegate('planning') @Post(':id/live/stop') @HttpCode(200)
  stopLive(@Param('id') id: string) {
    return this.service.stopLive(id)
  }

  @Roles('admin') @Delegate('planning') @Post(':id/assignments')
  assign(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CreateAssignmentDto) {
    return this.service.assign(user, id, dto)
  }

  /** Open to members (for their own assignments). */
  @Patch(':id/assignments/:assignmentId')
  setStatus(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('assignmentId') assignmentId: string, @Body() dto: AssignmentStatusDto) {
    return this.service.setStatus(user, id, assignmentId, dto.status)
  }

  @Roles('admin') @Delegate('planning') @Delete(':id/assignments/:assignmentId')
  unassign(@Param('id') id: string, @Param('assignmentId') assignmentId: string) {
    return this.service.unassign(id, assignmentId)
  }
}

@Module({
  controllers: [PlansController, OpenPositionsController, ServiceTypesController, TeamsController, SongsController, ArrangementsController, UnavailabilitiesController, PreferencesController, ProposalController],
  providers: [PlansService, OpenPositionsService, SetupService, SongsService, ArrangementsService, UnavailabilitiesService, PreferencesService, ProposalService],
})
export class ServicesModule {}
