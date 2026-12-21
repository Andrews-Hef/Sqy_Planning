import { BadRequestException, Body, Controller, Delete, HttpCode, Injectable, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import { PartialType } from '@nestjs/swagger'
import { Transform, Type } from 'class-transformer'
import { IsArray, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator'
import { Roles } from '../auth/decorators'
import type { Prisma } from '../generated/prisma/client'
import { SECTION_TYPES, toSections, toSong } from '../common/mappers'
import { PrismaService } from '../prisma/prisma.service'

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value)

export class SongSectionDto {
  @IsIn(SECTION_TYPES, { message: 'Type de section inconnu.' }) type: (typeof SECTION_TYPES)[number]
  @IsOptional() @IsInt() @Min(1) @Max(99) number?: number
  /** Kept as typed. 20 000: the old limit of free lyrics, which may now sit in a single section. */
  @IsString() @MaxLength(20_000) text: string
}

type Section = Pick<SongSectionDto, 'type' | 'number' | 'text'>

const MAX_SECTIONS = 60

const hasText = (s: Section) => s.text.trim() !== ''

/**
 * Sections to store: blank ones are dropped. A new song needs lyrics; an existing song may stay
 * without lyrics only if it had none (songs created before sections existed).
 * Returns the error message, or the sections to save.
 */
export function checkSections(sections: Section[], previous?: Section[]): { error: string } | { sections: Section[] } {
  if (sections.length > MAX_SECTIONS) return { error: `Un chant a au plus ${MAX_SECTIONS} sections.` }
  const kept = sections.filter(hasText).map(({ type, number, text }) => ({ type, ...(number && { number }), text }))
  const hadLyrics = previous ? previous.some(hasText) : true
  if (!kept.length && hadLyrics) return { error: 'Ajoutez au moins une section avec des paroles.' }
  return { sections: kept }
}

export class CreateSongDto {
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le titre est obligatoire.' }) @MaxLength(200) title: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) author?: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(20) key?: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(20) ccli?: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) link?: string
  @IsArray({ message: 'Ajoutez au moins une section avec des paroles.' })
  @ValidateNested({ each: true }) @Type(() => SongSectionDto) sections: SongSectionDto[]
}
export class UpdateSongDto extends PartialType(CreateSongDto) {}

@Injectable()
export class SongsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateSongDto) {
    const sections = this.sections(dto.sections)
    return toSong(await this.prisma.song.create({ data: { ...dto, sections } }))
  }

  async update(id: string, dto: UpdateSongDto) {
    const current = await this.prisma.song.findUnique({ where: { id }, select: { sections: true } })
    if (!current) throw new NotFoundException('Chant introuvable')
    const { id: _id, sections, ...data } = dto
    return toSong(
      await this.prisma.song.update({
        where: { id },
        data: { ...data, ...(sections && { sections: this.sections(sections, toSections(current.sections)) }) },
      }),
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
    await this.prisma.song.delete({ where: { id } })
  }

  private async ensure(id: string) {
    if (!(await this.prisma.song.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('Chant introuvable')
  }
}

@Roles('admin')
@Controller('songs')
export class SongsController {
  constructor(private readonly service: SongsService) {}

  @Post()
  create(@Body() dto: CreateSongDto) {
    return this.service.create(dto)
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
