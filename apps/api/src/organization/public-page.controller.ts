import { Body, Controller, Get, Injectable, Patch, UseGuards } from '@nestjs/common'
import { Throttle, ThrottlerGuard } from '@nestjs/throttler'
import type { PublicAnnouncement, PublicLink, PublicPage, PublicPageSettings } from '@rassemble/shared'
import { Transform, Type } from 'class-transformer'
import { ArrayMaxSize, IsArray, IsBoolean, IsNotEmpty, IsObject, IsString, MaxLength, ValidateIf, ValidateNested } from 'class-validator'
import { siteAnnouncementsWhere } from '../announcements/rules'
import { Public, Roles } from '../auth/decorators'
import { today } from '../calendar/rules'
import { lockRow } from '../common/locks'
import { checkPrevious } from '../common/previous'
import { IsWebLink } from '../common/web-link'
import type * as db from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'

/** Lengths, shared with the form. */
export const LIMITS = { intro: 2000, schedule: 1000, links: 8, label: 60, url: 500 } as const
/** The page is public: never send an unbounded list. */
const MAX_ANNOUNCEMENTS = 50

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value)
const tooLong = ({ constraints }: { constraints: unknown[] }) => `Texte trop long (${constraints[0]} caractères au plus).`
/** Absent is fine in a PATCH; null is not (unlike @IsOptional). */
const IfPresent = () => ValidateIf((_, v) => v !== undefined)

export class PublicLinkDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Donnez un nom à chaque lien.' }) @MaxLength(LIMITS.label, { message: tooLong }) label: string
  /** https only: visitors open it from a public page. */
  @Transform(trim)
  @IsString()
  @MaxLength(LIMITS.url, { message: tooLong })
  @IsWebLink('https')
  url: string
}

export class UpdatePublicPageDto {
  @IfPresent() @IsBoolean() enabled?: boolean
  @IfPresent() @Transform(trim) @IsString() @MaxLength(LIMITS.intro, { message: tooLong }) intro?: string
  @IfPresent() @Transform(trim) @IsString() @MaxLength(LIMITS.schedule, { message: tooLong }) schedule?: string
  @IfPresent() @IsBoolean() showDonation?: boolean
  @IfPresent() @IsBoolean() showAnnouncements?: boolean
  @IfPresent()
  @IsArray()
  @ArrayMaxSize(LIMITS.links, { message: `${LIMITS.links} liens au plus.` })
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => PublicLinkDto)
  links?: PublicLinkDto[]
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IfPresent() @IsObject() previous?: object
}

const isHttps = (url: string) => /^https:\/\/\S+$/i.test(url)

/** No row (deleted by hand): everything off. */
export const toPublicPageSettings = (p?: db.PublicPage | null): PublicPageSettings => ({
  enabled: p?.enabled ?? false,
  intro: p?.intro ?? '',
  schedule: p?.schedule ?? '',
  showDonation: p?.showDonation ?? false,
  showAnnouncements: p?.showAnnouncements ?? false,
  links: ((p?.links ?? []) as unknown as PublicLink[]).map(({ label, url }) => ({ label, url })),
})

/** The only announcement columns read for the public page: the contact, author and review never leave the database. */
const PUBLIC_ANNOUNCEMENT = { title: true, body: true, eventDate: true, eventTime: true, location: true, audience: true, link: true } as const

const toPublicAnnouncement = (a: Pick<db.Announcement, keyof typeof PUBLIC_ANNOUNCEMENT>): PublicAnnouncement => ({
  title: a.title,
  body: a.body,
  eventDate: a.eventDate?.toISOString().slice(0, 10),
  eventTime: a.eventTime ?? undefined,
  location: a.location,
  audience: a.audience,
  link: a.link,
})

@Injectable()
export class PublicPageService {
  constructor(private readonly prisma: PrismaService) {}

  /** What anyone may read. Off: nothing but that. Each option adds its own field. */
  async getPublic(): Promise<PublicPage> {
    const page = toPublicPageSettings(await this.prisma.publicPage.findUnique({ where: { id: 1 } }))
    if (!page.enabled) return { enabled: false }

    const [organization, announcements] = await Promise.all([
      this.prisma.organization.findUnique({ where: { id: 1 }, select: { name: true, city: true, address: true, donationUrl: page.showDonation } }),
      page.showAnnouncements
        ? this.prisma.announcement.findMany({
            where: siteAnnouncementsWhere(today()),
            select: PUBLIC_ANNOUNCEMENT,
            orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }],
            take: MAX_ANNOUNCEMENTS,
          })
        : null,
    ])
    const donationUrl = page.showDonation ? organization?.donationUrl : undefined
    return {
      enabled: true,
      name: organization?.name ?? '',
      city: organization?.city ?? '',
      address: organization?.address ?? '',
      intro: page.intro,
      schedule: page.schedule,
      links: page.links.filter((l) => isHttps(l.url)),
      ...(donationUrl && isHttps(donationUrl) && { donationUrl }),
      ...(announcements && { announcements: announcements.map(toPublicAnnouncement) }),
    }
  }

  async update(dto: UpdatePublicPageDto): Promise<PublicPageSettings> {
    const { links, previous: _previous, ...rest } = dto
    const data = { ...rest, ...(links && { links: links.map(({ label, url }) => ({ label, url })) }) }
    return this.prisma.$transaction(async (tx) => {
      await lockRow(tx, 'public_page', 1)
      checkPrevious(dto, toPublicPageSettings(await tx.publicPage.findUnique({ where: { id: 1 } })))
      return toPublicPageSettings(await tx.publicPage.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data }))
    })
  }
}

@Controller('public-page')
export class PublicPageController {
  constructor(private readonly service: PublicPageService) {}

  /** No sign-in: rate-limited by IP. A whole church may share one address (Wi-Fi). */
  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Get()
  get() {
    return this.service.getPublic()
  }

  @Roles('admin')
  @Patch()
  update(@Body() dto: UpdatePublicPageDto) {
    return this.service.update(dto)
  }
}
