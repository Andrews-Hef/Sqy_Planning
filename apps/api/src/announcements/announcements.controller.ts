import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common'
import { OmitType, PartialType } from '@nestjs/swagger'
import type { AuthUser } from '@rassemble/shared'
import { Transform } from 'class-transformer'
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator'
import { can, CurrentUser, Delegate, Roles } from '../auth/decorators'
import { today } from '../calendar/rules'
import { Clearable } from '../common/clearable'
import { isRealDay } from '../common/days'
import { lockRow } from '../common/locks'
import { toAnnouncement } from '../common/mappers'
import { createOnce, replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import { checkOwnPending, REASON_MAX, RefusalDto, removeRequest, reviewColumns, tooLong, trim } from '../common/requests'
import { checkNewLink, IsWebLink } from '../common/web-link'
import { wallClock } from '../groups/rules'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { changesForMembers } from './rules'

const DAY = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const KINDS = ['information', 'priere'] as const
const CHANNELS = ['culte', 'portail', 'site'] as const

/** Lengths, shared with the forms. */
export const LIMITS = { title: 120, body: 2000, contact: 200, location: 200, audience: 200, link: 500, reason: REASON_MAX } as const

export class CreateAnnouncementDto {
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le titre est obligatoire.' }) @MaxLength(LIMITS.title, { message: tooLong }) title: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le texte est obligatoire.' }) @MaxLength(LIMITS.body, { message: tooLong }) body: string
  @Matches(DAY, { message: 'Date de début invalide.' }) startDate: string
  @Matches(DAY, { message: 'Date de fin invalide.' }) endDate: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'La personne à contacter est obligatoire.' }) @MaxLength(LIMITS.contact, { message: tooLong }) contact: string
  @IsOptional() @IsIn(KINDS) kind?: (typeof KINDS)[number]
  /** Those who manage announcements only. Its date, time and place replace those sent. null: no longer about it. */
  @Clearable() @IsString() @MaxLength(64) eventId?: string | null
  /** null clears it. */
  @Clearable() @Matches(DAY, { message: 'Date de l’événement invalide.' }) eventDate?: string | null
  @Clearable() @Matches(TIME, { message: 'Heure invalide.' }) eventTime?: string | null
  @IsOptional() @Transform(trim) @IsString() @MaxLength(LIMITS.location, { message: tooLong }) location?: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(LIMITS.audience, { message: tooLong }) audience?: string
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(LIMITS.link, { message: tooLong })
  @ValidateIf((_, v) => v !== '')
  @IsWebLink('https')
  link?: string
  @IsArray()
  @ArrayMinSize(1, { message: 'Choisissez au moins un lieu de diffusion.' })
  @ArrayMaxSize(CHANNELS.length)
  @ArrayUnique()
  @IsIn(CHANNELS, { each: true })
  channels: (typeof CHANNELS)[number][]
  /** Admins only: create the announcement already accepted. */
  @IsOptional() @IsBoolean() accept?: boolean
}

export class UpdateAnnouncementDto extends PartialType(OmitType(CreateAnnouncementDto, ['link'] as const)) {
  /** Checked in the service: only a changed link has to be valid. */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(LIMITS.link, { message: tooLong }) link?: string
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

export class ReviewAnnouncementDto extends RefusalDto {
  @IsIn(['accepted', 'rejected']) status: 'accepted' | 'rejected'
  /** The announcement as it was read, its status included: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

type Fields = Omit<CreateAnnouncementDto, 'id' | 'accept'>

/** Checks the dates once merged with the stored values; returns the columns to write. */
function columns(dto: Partial<Fields>, current?: { startDate: string; endDate: string; eventDate?: string | null; eventTime?: string | null }) {
  const startDate = dto.startDate ?? current?.startDate
  const endDate = dto.endDate ?? current?.endDate
  for (const d of [dto.startDate, dto.endDate, dto.eventDate]) if (d && !isRealDay(d)) throw new BadRequestException('Date invalide.')
  if (startDate && endDate && endDate < startDate) throw new BadRequestException('La date de fin doit être après la date de début.')
  const eventDate = dto.eventDate === undefined ? current?.eventDate : dto.eventDate
  // Removing the date also removes the time.
  const eventTime = dto.eventDate === null ? null : dto.eventTime === undefined ? current?.eventTime : dto.eventTime
  if (eventTime && !eventDate) throw new BadRequestException('Indiquez la date de l’événement avec son heure.')

  const { startDate: s, endDate: e, eventDate: ed, eventTime: et, ...rest } = dto
  return {
    ...rest,
    ...(s !== undefined && { startDate: new Date(s) }),
    ...(e !== undefined && { endDate: new Date(e) }),
    ...(ed !== undefined && { eventDate: ed ? new Date(ed) : null }),
    ...((et !== undefined || ed === null) && { eventTime: eventTime || null }),
  } satisfies Prisma.AnnouncementUncheckedUpdateInput
}

/** What an announcement takes from the event it is about. */
export const fromEvent = (event: { start: Date; location: string }) => {
  const { date, time } = wallClock(event.start)
  return { eventDate: date, eventTime: time, location: event.location }
}

/** Held, so that it is neither moved nor removed meanwhile: always before the announcement, as when an event is saved. */
async function eventFields(tx: Prisma.TransactionClient, id: string) {
  const [event] = await tx.$queryRaw<{ start: Date; location: string }[]>`SELECT "start", "location" FROM "events" WHERE "id" = ${id} FOR SHARE`
  if (!event) throw new NotFoundException('Cet événement n’est plus dans l’agenda.')
  return fromEvent(event)
}

const NO_LINK = 'Seuls les responsables des annonces peuvent choisir un événement de l’agenda.'

const day = (d: Date) => d.toISOString().slice(0, 10)

@Injectable()
export class AnnouncementsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Anyone signed in may propose; the author is always the session's person. Only admins create it accepted. */
  async create(user: AuthUser, dto: CreateAnnouncementDto) {
    const { id, accept, ...fields } = dto
    const managed = can(user, 'announcements')
    if (accept && !managed) throw new ForbiddenException('Vous n’avez pas le droit d’accepter une annonce.')
    if (fields.eventId && !managed) throw new ForbiddenException(NO_LINK)
    if (!managed && fields.endDate < today()) throw new BadRequestException('La date de fin de diffusion est déjà passée.')
    const accepted = managed && accept === true
    const data = (fields: Fields): Prisma.AnnouncementUncheckedCreateInput => ({
      ...columns(fields),
      id,
      title: fields.title,
      body: fields.body,
      contact: fields.contact,
      channels: fields.channels,
      startDate: new Date(fields.startDate),
      endDate: new Date(fields.endDate),
      authorId: user.personId,
      status: accepted ? 'accepted' : 'pending',
      reviewedAt: accepted ? new Date() : null,
    })
    return createOnce(
      this.prisma,
      { user, kind: 'announcement', request: dto },
      async (tx) => toAnnouncement(await tx.announcement.create({ data: data(fields.eventId ? { ...fields, ...(await eventFields(tx, fields.eventId)) } : fields) })),
      async (tx, id) => {
        const row = await tx.announcement.findUnique({ where: { id } })
        return row && toAnnouncement(row)
      },
    )
  }

  /** Admins correct any announcement. Members change their own while it is still pending. */
  async update(user: AuthUser, id: string, dto: UpdateAnnouncementDto) {
    const { id: _id, previous: _previous, accept, ...fields } = dto
    if (accept !== undefined) throw new BadRequestException('Utilisez l’acceptation ou le refus pour changer l’état.')
    if (fields.eventId && !can(user, 'announcements')) throw new ForbiddenException(NO_LINK)
    return this.prisma.$transaction(async (tx) => {
      if (fields.eventId) Object.assign(fields, await eventFields(tx, fields.eventId))
      // A review waits until the end: a member never changes a request already accepted or refused.
      await lockRow(tx, 'announcements', id)
      const current = await tx.announcement.findUnique({ where: { id } })
      if (!current) throw new NotFoundException('Annonce introuvable')
      if (!can(user, 'announcements')) {
        checkOwnPending(user, current, 'modifiée')
        if (fields.endDate && fields.endDate < today()) throw new BadRequestException('La date de fin de diffusion est déjà passée.')
      }
      if (checkPrevious(dto, toAnnouncement(current))) return replayed(toAnnouncement(current))
      if (current.eventId && fields.eventId === undefined && (fields.eventDate !== undefined || fields.eventTime !== undefined || fields.location !== undefined)) {
        throw new BadRequestException('La date, l’heure et le lieu viennent de l’événement : changez-les dans l’agenda.')
      }
      checkNewLink(fields.link, current.link, 'https')
      const data = columns(fields, {
        startDate: day(current.startDate),
        endDate: day(current.endDate),
        eventDate: current.eventDate && day(current.eventDate),
        eventTime: current.eventTime,
      })
      // Written once: a second update of the row would also lock its author's fiche, and cross with its deletion.
      const sent = Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined))
      const changed = current.status === 'accepted' && changesForMembers(toAnnouncement(current), toAnnouncement({ ...current, ...sent }))
      return toAnnouncement(await tx.announcement.update({ where: { id }, data: { ...data, ...(changed && { changedAt: new Date() }) } }))
    })
  }

  /** Admins accept, or refuse with a reason. Refused when it is no longer what they read. */
  async review(id: string, { status, reason, previous }: ReviewAnnouncementDto) {
    const data = reviewColumns(status, reason)
    return this.prisma.$transaction(async (tx) => {
      await lockRow(tx, 'announcements', id)
      const current = await tx.announcement.findUnique({ where: { id } })
      if (!current) throw new NotFoundException('Annonce introuvable')
      const decision = { status, rejectionReason: data.rejectionReason || null, previous }
      const decided = checkPrevious(
        decision,
        toAnnouncement(current),
        'Cette annonce a changé depuis que vous l’avez lue. Rien n’a été enregistré : revenez à la liste, relisez-la, puis acceptez-la ou refusez-la.',
      )
      if (decided) return replayed(toAnnouncement(current))
      return toAnnouncement(await tx.announcement.update({ where: { id }, data }))
    })
  }

  /** Admins remove any announcement. Members withdraw their own while it is still pending. */
  remove(user: AuthUser, id: string) {
    return removeRequest(this.prisma.announcement, user, id, 'Annonce introuvable', can(user, 'announcements'))
  }
}

/** Open to members for their own requests (checked in the service); review is for admins. */
@Controller('announcements')
export class AnnouncementsController {
  constructor(private readonly service: AnnouncementsService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateAnnouncementDto) {
    return this.service.create(user, dto)
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateAnnouncementDto) {
    return this.service.update(user, id, dto)
  }

  @Roles('admin') @Delegate('announcements')
  @Post(':id/review')
  review(@Param('id') id: string, @Body() dto: ReviewAnnouncementDto) {
    return this.service.review(id, dto)
  }

  @Delete(':id') @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.remove(user, id)
  }
}

@Module({ controllers: [AnnouncementsController], providers: [AnnouncementsService] })
export class AnnouncementsModule {}
