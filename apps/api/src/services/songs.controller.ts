import { randomUUID } from 'node:crypto'
import { BadRequestException, Body, ConflictException, Controller, Delete, HttpCode, Injectable, InternalServerErrorException, Logger, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import { OmitType, PartialType, PickType } from '@nestjs/swagger'
import type { AuthUser, SongImportResult } from '@rassemble/shared'
import { Transform, Type } from 'class-transformer'
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator'
import { CurrentUser, Delegate, Roles } from '../auth/decorators'
import { lockPlansOf, lockRow } from '../common/locks'
import { checkPrevious } from '../common/previous'
import { trim } from '../common/requests'
import { updated } from '../common/updated'
import type { Prisma } from '../generated/prisma/client'
import { hasText, SECTION_TYPES, SONG_INCLUDE, toSections, toSong, toSongLinks } from '../common/mappers'
import { createOnce, idWithin, replayed } from '../common/once'
import { checkNewLink, checkNewLinks, IsWebLink } from '../common/web-link'
import { fold } from '../people/import'
import { PrismaService } from '../prisma/prisma.service'

export class SongSectionDto {
  @IsIn(SECTION_TYPES, { message: 'Type de section inconnu.' }) type: (typeof SECTION_TYPES)[number]
  @IsOptional() @IsInt() @Min(1) @Max(99) number?: number
  /** "x2": sung twice in a row. */
  @IsOptional() @IsInt() @Min(2) @Max(99) repeat?: number
  /** Kept as typed. 20 000: the old limit of free lyrics, which may now sit in a single section. */
  @IsString() @MaxLength(20_000) text: string
}

type Section = Pick<SongSectionDto, 'type' | 'number' | 'repeat' | 'text'>

const MAX_SECTIONS = 60

/** Name of the arrangement every new song starts with (as in the migration that created them). */
export const FIRST_ARRANGEMENT = 'Principal'

/**
 * Sections to store: blank ones are dropped. A new song needs lyrics; an existing song may stay
 * without lyrics only if it had none (songs created before sections existed).
 * Returns the error message, or the sections to save.
 */
export function checkSections(sections: Section[], previous?: Section[]): { error: string } | { sections: Section[] } {
  if (sections.length > MAX_SECTIONS) return { error: `Un chant a au plus ${MAX_SECTIONS} sections.` }
  const kept = sections.filter(hasText).map(({ type, number, repeat, text }) => ({ type, ...(number && { number }), ...(repeat && { repeat }), text }))
  const hadLyrics = previous ? previous.some(hasText) : true
  if (!kept.length && hadLyrics) return { error: 'Ajoutez au moins une section avec des paroles.' }
  return { sections: kept }
}

export const MAX_SONG_LINKS = 10

export class SongLinkDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Donnez un nom à chaque lien.' }) @MaxLength(60) label: string
  @Transform(trim) @IsString() @MaxLength(500) @IsWebLink('http', 'https') url: string
}

/** Checked in the service: only a new address has to be valid. */
export class UpdateSongLinkDto extends OmitType(SongLinkDto, ['url'] as const) {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(500) url: string
}

const TOO_MANY_LINKS = { message: `${MAX_SONG_LINKS} liens au plus par chant.` }

export class CreateSongDto {
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le titre est obligatoire.' }) @MaxLength(200) title: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) author?: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(20) key?: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(20) ccli?: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) @ValidateIf((_, v) => v !== '') @IsWebLink('http', 'https') link?: string
  /** Beside `link`, in display order. */
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_SONG_LINKS, TOO_MANY_LINKS) @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => SongLinkDto) links?: SongLinkDto[]
  @IsArray({ message: 'Ajoutez au moins une section avec des paroles.' })
  @ValidateNested({ each: true }) @Type(() => SongSectionDto) sections: SongSectionDto[]
}
export class UpdateSongDto extends PartialType(OmitType(CreateSongDto, ['link', 'links'] as const)) {
  /** Checked in the service: only a changed link has to be valid. */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) link?: string
  /** Replaces the whole list. */
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_SONG_LINKS, TOO_MANY_LINKS) @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => UpdateSongLinkDto) links?: UpdateSongLinkDto[]
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

const MAX_IMPORT = 100

export class ImportSongDto extends PickType(CreateSongDto, ['title', 'sections'] as const) {
  /** The admin saw that a song already has this title and wants another one. */
  @IsOptional() @IsBoolean() allowDuplicate?: boolean
}
export class ImportSongsDto {
  /** Id of this import: sent again after a lost answer, it creates nothing more. */
  @IsOptional() @IsUUID() id?: string
  @IsArray({ message: 'Aucun chant à importer.' })
  @ArrayMinSize(1, { message: 'Aucun chant à importer.' })
  @ArrayMaxSize(MAX_IMPORT, { message: `${MAX_IMPORT} chants au maximum par import.` })
  @ValidateNested({ each: true }) @Type(() => ImportSongDto) songs: ImportSongDto[]
}

/** Same title once accents, case and punctuation are ignored (œ = oe). Empty for a title without letters or digits. */
export const titleKey = (title: string) => fold(title).replace(/œ/g, 'oe').replace(/æ/g, 'ae')

/** Titles of `songs` already taken by the library or by an earlier song of the list, unless allowed. */
export function takenTitles(songs: Pick<ImportSongDto, 'title' | 'allowDuplicate'>[], library: string[]): string[] {
  const seen = new Set(library.map(titleKey))
  const taken: string[] = []
  for (const { title, allowDuplicate } of songs) {
    const key = titleKey(title)
    if (key && seen.has(key) && !allowDuplicate) taken.push(title)
    seen.add(key)
  }
  return taken
}

const asJson = (links: SongLinkDto[]): Prisma.InputJsonValue => links.map(({ label, url }) => ({ label, url }))

/** Lock held while an import checks titles then writes, so two imports can't cross (people import: …001). */
const IMPORT_LOCK = 4_742_002

@Injectable()
export class SongsService {
  private readonly logger = new Logger(SongsService.name)

  constructor(private readonly prisma: PrismaService) {}

  async create(user: AuthUser, dto: CreateSongDto) {
    const { key, link, links, sections, ...rest } = dto
    const data = { ...rest, ...(links && { links: asJson(links) }), sections: this.sections(sections), arrangements: { create: { name: FIRST_ARRANGEMENT, key, link } } }
    return createOnce(
      this.prisma,
      { user, kind: 'song', request: dto },
      async (tx) => toSong(await tx.song.create({ data, include: SONG_INCLUDE })),
      async (tx, id) => {
        const row = await tx.song.findUnique({ where: { id }, include: SONG_INCLUDE })
        return row && toSong(row)
      },
    )
  }

  /** The key and the link belong to the default arrangement. */
  async update(id: string, dto: UpdateSongDto) {
    const { id: _id, previous: _previous, sections, key, link, links, ...data } = dto
    return this.prisma.$transaction(async (tx) => {
      await lockRow(tx, 'songs', id)
      const current = await tx.song.findUnique({ where: { id }, include: SONG_INCLUDE })
      // A song always has an arrangement: without one, it is being deleted.
      if (!current?.arrangements.length) throw new NotFoundException('Chant introuvable')
      if (checkPrevious(dto, toSong(current))) return replayed(toSong(current))
      checkNewLink(link, current.arrangements[0].link, 'http', 'https')
      if (links) checkNewLinks(links, toSongLinks(current.links), 'http', 'https')
      const song = await tx.song.update({
        where: { id },
        data: {
          ...data,
          ...(links && { links: asJson(links) }),
          ...(sections && { sections: this.sections(sections, toSections(current.sections)) }),
          ...((key !== undefined || link !== undefined) && { arrangements: { update: { where: { id: current.arrangements[0].id }, data: { key, link } } } }),
        },
        include: SONG_INCLUDE,
      })
      return toSong(updated(song))
    })
  }

  /** Creates every song in one transaction, or none. Existing songs are never modified. */
  async import(user: AuthUser, dto: ImportSongsDto): Promise<SongImportResult> {
    const { id: importId = randomUUID(), songs } = dto
    const data = songs.map(({ title, sections }, i) => {
      const r = checkSections(sections)
      if ('error' in r) throw new BadRequestException(`« ${title} » : ${r.error} Aucun chant n’a été importé.`)
      return { id: idWithin(importId, i), title, sections: r.sections as unknown as Prisma.InputJsonValue }
    })
    return createOnce<SongImportResult, ImportSongsDto>(
      this.prisma,
      { user, kind: 'song', request: dto },
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${IMPORT_LOCK})`
        const library = await tx.song.findMany({ select: { title: true } })
        const taken = takenTitles(songs, library.map((s) => s.title))
        if (taken.length) {
          const names = taken.slice(0, 5).map((t) => `« ${t} »`).join(', ')
          throw new ConflictException(`Déjà dans la bibliothèque ou en double dans l’import : ${names}${taken.length > 5 ? '…' : ''}. Aucun chant n’a été importé.`)
        }
        try {
          const { count } = await tx.song.createMany({ data })
          await tx.arrangement.createMany({ data: data.map((s) => ({ songId: s.id, name: FIRST_ARRANGEMENT })) })
          return { created: count }
        } catch (err) {
          // Prisma messages can quote the lyrics: log only the error code.
          this.logger.error(`Import des chants refusé par la base (${(err as { code?: string }).code ?? (err as Error).name})`)
          throw new InternalServerErrorException('L’import a échoué : aucun chant n’a été importé.')
        }
      },
      async (tx) => {
        const created = await tx.song.count({ where: { id: { in: data.map((s) => s.id) } } })
        return created ? { created } : null
      },
    )
  }

  private sections(sections: Section[], previous?: Section[]) {
    const r = checkSections(sections, previous)
    if ('error' in r) throw new BadRequestException(r.error)
    return r.sections as unknown as Prisma.InputJsonValue
  }

  /** Plan items keep their title; only the link to the library is removed. */
  async remove(id: string) {
    await this.ensure(id)
    await this.prisma.$transaction(async (tx) => {
      await lockPlansOf(tx, id)
      await tx.song.delete({ where: { id } })
    })
  }

  private async ensure(id: string) {
    if (!(await this.prisma.song.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('Chant introuvable')
  }
}

@Roles('admin')
@Delegate('songs')
@Controller('songs')
export class SongsController {
  constructor(private readonly service: SongsService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateSongDto) {
    return this.service.create(user, dto)
  }

  @Post('import')
  importSongs(@CurrentUser() user: AuthUser, @Body() dto: ImportSongsDto) {
    return this.service.import(user, dto)
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateSongDto) {
    return this.service.update(id, dto)
  }

  @Delete(':id') @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.service.remove(id)
  }
}
