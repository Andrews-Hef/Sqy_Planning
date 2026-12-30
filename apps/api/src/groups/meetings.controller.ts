import { createHash, randomUUID } from 'node:crypto'
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  HttpCode,
  Injectable,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common'
import { OmitType, PartialType } from '@nestjs/swagger'
import type { AuthUser } from '@rassemble/shared'
import { Transform } from 'class-transformer'
import { IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator'
import { CurrentUser } from '../auth/decorators'
import { isRealDay } from '../common/days'
import { MEETING_INCLUDE, toGroupMeetingFor } from '../common/mappers'
import { createOnce, replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import { trim } from '../common/requests'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { checkGroupManager, findVisibleGroup, lockVisibleGroup } from './access'
import { seriesDates, wallClock, zonedInstant } from './rules'

const DAY = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const ANSWERS = ['yes', 'no', 'maybe'] as const
/** Half a year of weekly meetings, a year of fortnightly ones. */
export const MAX_OCCURRENCES = 26

export class CreateMeetingDto {
  /** Id of the first meeting of the series. */
  @IsOptional() @IsUUID() id?: string
  /** Date and times as read on the church's clock (APP_TIME_ZONE). */
  @Matches(DAY, { message: 'Date invalide.' }) date: string
  @Matches(TIME, { message: 'Heure de début invalide.' }) startTime: string
  @Matches(TIME, { message: 'Heure de fin invalide.' }) endTime: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200, { message: 'Lieu trop long (200 caractères au plus).' }) location?: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(300, { message: 'Note trop longue (300 caractères au plus).' }) note?: string
  /** Repeat every week (1) or every two weeks (2), `occurrences` meetings in all. */
  @IsOptional() @IsIn([1, 2], { message: 'Répétition invalide.' }) everyWeeks?: 1 | 2
  @IsOptional()
  @IsInt({ message: 'Nombre de rencontres invalide.' })
  @Min(1, { message: 'Nombre de rencontres invalide.' })
  @Max(MAX_OCCURRENCES, { message: `${MAX_OCCURRENCES} rencontres au plus en une fois.` })
  occurrences?: number
}

export class UpdateMeetingDto extends PartialType(OmitType(CreateMeetingDto, ['id', 'everyWeeks', 'occurrences'] as const)) {
  @IsOptional() @IsBoolean() cancelled?: boolean
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

export class MeetingResponseDto {
  @IsIn(ANSWERS, { message: 'Réponse invalide.' }) answer: (typeof ANSWERS)[number]
}

/** Start and end instants of one meeting; refuses impossible dates and times. */
function slot(date: string, startTime: string, endTime: string) {
  if (!isRealDay(date)) throw new BadRequestException('Date invalide.')
  const start = zonedInstant(date, startTime)
  const end = zonedInstant(date, endTime)
  if (endTime <= startTime || end <= start) throw new BadRequestException('L’heure de fin doit être après l’heure de début.')
  return { start, end }
}

/** Ids of a series, always the same for the same first one: sent twice, its meetings are found again. */
export function seriesIds(first: string, count: number): string[] {
  const next = (i: number) => createHash('sha256').update(`${first}:${i}`).digest('hex').replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, '$1-$2-8$3-8$4-$5')
  return Array.from({ length: count }, (_, i) => (i ? next(i) : first))
}

@Injectable()
export class GroupMeetingsService {
  constructor(private readonly prisma: PrismaService) {}

  private async checkManager(user: AuthUser, groupId: string) {
    const group = await findVisibleGroup(this.prisma, user, groupId)
    checkGroupManager(user, group)
    return { leaderId: group.leaderId ?? null }
  }

  private async get(db: Pick<Prisma.TransactionClient, 'groupMeeting'>, groupId: string, id: string) {
    const meeting = await db.groupMeeting.findFirst({ where: { id, groupId }, include: MEETING_INCLUDE })
    if (!meeting) throw new NotFoundException('Rencontre introuvable')
    return meeting
  }

  /** Creates one meeting, or a series of independent meetings (all or nothing). */
  async create(user: AuthUser, groupId: string, dto: CreateMeetingDto) {
    const group = await this.checkManager(user, groupId)
    const occurrences = dto.occurrences ?? 1
    if (occurrences > 1 && !dto.everyWeeks) throw new BadRequestException('Choisissez une répétition chaque semaine ou toutes les deux semaines.')
    if (!isRealDay(dto.date)) throw new BadRequestException('Date invalide.')
    // Each date is converted on its own: 19:00 stays 19:00 across a clock change.
    const slots = seriesDates(dto.date, dto.everyWeeks ?? 1, occurrences).map((date) => slot(date, dto.startTime, dto.endTime))
    const ids = seriesIds(dto.id ?? randomUUID(), occurrences)
    const create = async (tx: Prisma.TransactionClient) => {
      if (slots[0].start <= new Date()) throw new BadRequestException('La rencontre doit être dans le futur.')
      const rows = await tx.groupMeeting.createManyAndReturn({
        data: slots.map((s, i) => ({ ...s, id: ids[i], groupId, location: dto.location ?? '', note: dto.note ?? '' })),
      })
      return rows.map((r) => toGroupMeetingFor(user)({ ...r, responses: [], group }))
    }
    return createOnce(this.prisma, { user, kind: 'meeting', request: { ...dto, groupId } }, create, async (tx) => {
      const rows = await tx.groupMeeting.findMany({ where: { id: { in: ids } }, include: MEETING_INCLUDE, orderBy: { start: 'asc' } })
      return rows.length ? rows.map(toGroupMeetingFor(user)) : null
    })
  }

  /**
   * Changes this meeting only. A new day clears the answers: they were given for another date. The group is
   * held, as for an answer: none can be given for the old day once they are cleared.
   */
  update(user: AuthUser, groupId: string, id: string, dto: UpdateMeetingDto) {
    return this.prisma.$transaction(async (tx) => {
      checkGroupManager(user, await lockVisibleGroup(tx, user, groupId))
      const current = await this.get(tx, groupId, id)
      if (checkPrevious(dto, toGroupMeetingFor(user)(current))) return replayed(toGroupMeetingFor(user)(current))
      const now = new Date()
      const from = wallClock(current.start)
      const date = dto.date ?? from.date
      const startTime = dto.startTime ?? from.time
      const endTime = dto.endTime ?? wallClock(current.end).time
      const moved = date !== from.date || startTime !== from.time || endTime !== wallClock(current.end).time
      const times = moved ? slot(date, startTime, endTime) : undefined
      if (times && (current.end <= now || times.end <= now)) throw new BadRequestException('Une rencontre passée ne peut pas être déplacée, ni une rencontre mise dans le passé.')
      const cancelled = dto.cancelled ?? current.cancelled
      if (cancelled !== current.cancelled && current.end <= now) throw new ConflictException('Cette rencontre est passée.')

      // The meeting before its answers: see common/locks.ts.
      await tx.groupMeeting.update({
        where: { id },
        data: { ...times, location: dto.location ?? undefined, note: dto.note ?? undefined, cancelled },
      })
      if (date !== from.date) await tx.groupMeetingResponse.deleteMany({ where: { meetingId: id } })
      return toGroupMeetingFor(user)(await this.get(tx, groupId, id))
    })
  }

  async remove(user: AuthUser, groupId: string, id: string) {
    await this.checkManager(user, groupId)
    const { count } = await this.prisma.groupMeeting.deleteMany({ where: { id, groupId } })
    if (!count) throw new NotFoundException('Rencontre introuvable')
  }

  /** A member of the group answers for themself, admins included. The group is held: leaving it at the same moment would keep the answer. */
  respond(user: AuthUser, groupId: string, id: string, answer: MeetingResponseDto['answer']) {
    return this.prisma.$transaction(async (tx) => {
      const group = await lockVisibleGroup(tx, user, groupId)
      if (!group.memberIds.includes(user.personId)) throw new ForbiddenException('Seuls les membres du groupe peuvent répondre')
      const meeting = await this.get(tx, groupId, id)
      if (meeting.cancelled) throw new ConflictException('Cette rencontre est annulée.')
      if (meeting.start <= new Date()) throw new ConflictException('Cette rencontre a déjà commencé ou est passée.')
      if (meeting.responses.some((r) => r.personId === user.personId && r.answer === answer)) return replayed(toGroupMeetingFor(user)(meeting))
      await tx.groupMeetingResponse.upsert({
        where: { meetingId_personId: { meetingId: id, personId: user.personId } },
        create: { meetingId: id, personId: user.personId, answer },
        update: { answer },
      })
      return toGroupMeetingFor(user)(await this.get(tx, groupId, id))
    })
  }
}

/** Open to members: the service checks who leads the group and who belongs to it. */
@Controller('groups/:groupId/meetings')
export class GroupMeetingsController {
  constructor(private readonly service: GroupMeetingsService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Param('groupId') groupId: string, @Body() dto: CreateMeetingDto) {
    return this.service.create(user, groupId, dto)
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('groupId') groupId: string, @Param('id') id: string, @Body() dto: UpdateMeetingDto) {
    return this.service.update(user, groupId, id, dto)
  }

  @Delete(':id') @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('groupId') groupId: string, @Param('id') id: string) {
    return this.service.remove(user, groupId, id)
  }

  @Put(':id/response')
  respond(@CurrentUser() user: AuthUser, @Param('groupId') groupId: string, @Param('id') id: string, @Body() dto: MeetingResponseDto) {
    return this.service.respond(user, groupId, id, dto.answer)
  }
}
