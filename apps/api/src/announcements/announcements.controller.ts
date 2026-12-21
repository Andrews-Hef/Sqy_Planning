import {
  BadRequestException,
  Body,
  ConflictException,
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
import { PartialType } from '@nestjs/swagger'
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
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator'
import { CurrentUser, isAdmin, Roles } from '../auth/decorators'
import { today } from '../calendar/rules'
import { toAnnouncement } from '../common/mappers'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'

const DAY = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
/** https:// followed by a host, no spaces. */
const HTTPS_URL = /^https:\/\/[^\s/?#]+\.[^\s/?#]+(?:[/?#]\S*)?$/
const CHANNELS = ['culte', 'portail', 'site'] as const
/** Validation message for a text over its limit. */
const tooLong = ({ constraints }: { constraints: unknown[] }) => `Texte trop long (${constraints[0]} caractères au plus).`
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value)

/** Lengths, shared with the forms. */
export const LIMITS = { title: 120, body: 2000, contact: 200, location: 200, audience: 200, link: 500, reason: 500 } as const

export class CreateAnnouncementDto {
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le titre est obligatoire.' }) @MaxLength(LIMITS.title, { message: tooLong }) title: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le texte est obligatoire.' }) @MaxLength(LIMITS.body, { message: tooLong }) body: string
  @Matches(DAY, { message: 'Date de début invalide.' }) startDate: string
  @Matches(DAY, { message: 'Date de fin invalide.' }) endDate: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'La personne à contacter est obligatoire.' }) @MaxLength(LIMITS.contact, { message: tooLong }) contact: string
  /** null clears it. */
  @IsOptional() @ValidateIf((_, v) => v !== null) @Matches(DAY, { message: 'Date de l’événement invalide.' }) eventDate?: string | null
  @IsOptional() @ValidateIf((_, v) => v !== null) @Matches(TIME, { message: 'Heure invalide.' }) eventTime?: string | null
  @IsOptional() @Transform(trim) @IsString() @MaxLength(LIMITS.location, { message: tooLong }) location?: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(LIMITS.audience, { message: tooLong }) audience?: string
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(LIMITS.link, { message: tooLong })
  @ValidateIf((_, v) => v !== '')
  @Matches(HTTPS_URL, { message: 'Le lien doit commencer par https://' })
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

export class UpdateAnnouncementDto extends PartialType(CreateAnnouncementDto) {}

export class ReviewAnnouncementDto {
  @IsIn(['accepted', 'rejected']) status: 'accepted' | 'rejected'
  @IsOptional() @Transform(trim) @IsString() @MaxLength(LIMITS.reason, { message: tooLong }) reason?: string
}

type Fields = Omit<CreateAnnouncementDto, 'id' | 'accept'>

const isRealDay = (d: string) => !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d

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
  } satisfies Prisma.AnnouncementUpdateInput
}

const day = (d: Date) => d.toISOString().slice(0, 10)

@Injectable()
export class AnnouncementsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Anyone signed in may propose; the author is always the session's person. Only admins create it accepted. */
  async create(user: AuthUser, dto: CreateAnnouncementDto) {
    const { id, accept, ...fields } = dto
    const admin = isAdmin(user)
    if (accept && !admin) throw new ForbiddenException('Seul un administrateur peut accepter une annonce.')
    if (!admin && fields.endDate < today()) throw new BadRequestException('La date de fin de diffusion est déjà passée.')
    const accepted = admin && accept === true
    const row = await this.prisma.announcement.create({
      data: {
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
      },
    })
    return toAnnouncement(row)
  }

  /** Admins correct any announcement. Members change their own while it is still pending. */
  async update(user: AuthUser, id: string, dto: UpdateAnnouncementDto) {
    const { id: _id, accept, ...fields } = dto
    if (accept !== undefined) throw new BadRequestException('Utilisez l’acceptation ou le refus pour changer l’état.')
    const current = await this.prisma.announcement.findUnique({ where: { id } })
    if (!current) throw new NotFoundException('Annonce introuvable')
    const admin = isAdmin(user)
    if (!admin) {
      this.checkOwnPending(user, current)
      if (fields.endDate && fields.endDate < today()) throw new BadRequestException('La date de fin de diffusion est déjà passée.')
    }
    const data = columns(fields, {
      startDate: day(current.startDate),
      endDate: day(current.endDate),
      eventDate: current.eventDate && day(current.eventDate),
      eventTime: current.eventTime,
    })
    // Conditional write: if an admin reviews it meanwhile, the member's change is refused.
    const { count } = await this.prisma.announcement.updateMany({ where: { id, ...(!admin && { authorId: user.personId, status: 'pending' }) }, data })
    if (!count) throw new ConflictException('Cette demande vient d’être traitée : elle ne peut plus être modifiée.')
    return toAnnouncement(await this.prisma.announcement.findUniqueOrThrow({ where: { id } }))
  }

  /** Admins accept, or refuse with a reason. */
  async review(id: string, dto: ReviewAnnouncementDto) {
    const reason = dto.reason ?? ''
    if (dto.status === 'rejected' && !reason) throw new BadRequestException('Indiquez le motif du refus.')
    const { count } = await this.prisma.announcement.updateMany({
      where: { id },
      data: { status: dto.status, rejectionReason: dto.status === 'rejected' ? reason : '', reviewedAt: new Date() },
    })
    if (!count) throw new NotFoundException('Annonce introuvable')
    return toAnnouncement(await this.prisma.announcement.findUniqueOrThrow({ where: { id } }))
  }

  /** Admins remove any announcement. Members withdraw their own while it is still pending. */
  async remove(user: AuthUser, id: string) {
    const current = await this.prisma.announcement.findUnique({ where: { id } })
    if (!current) throw new NotFoundException('Annonce introuvable')
    const admin = isAdmin(user)
    if (!admin) this.checkOwnPending(user, current, 'retirée')
    const { count } = await this.prisma.announcement.deleteMany({ where: { id, ...(!admin && { authorId: user.personId, status: 'pending' }) } })
    if (!count) throw new ConflictException('Cette demande vient d’être traitée : elle ne peut plus être retirée.')
  }

  private checkOwnPending(user: AuthUser, a: { authorId: string | null; status: string }, verb = 'modifiée') {
    if (a.authorId !== user.personId) throw new ForbiddenException('Vous ne pouvez agir que sur vos propres demandes.')
    if (a.status !== 'pending') throw new ConflictException(`Cette demande a déjà été traitée : elle ne peut plus être ${verb}.`)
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

  @Roles('admin')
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
