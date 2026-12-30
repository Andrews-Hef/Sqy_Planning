import { Body, ConflictException, Controller, Delete, Injectable, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import { OmitType, PartialType } from '@nestjs/swagger'
import type { AuthUser } from '@rassemble/shared'
import { Transform } from 'class-transformer'
import { Equals, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateIf } from 'class-validator'
import { CurrentUser, Delegate, Roles } from '../auth/decorators'
import { lockPlansOf } from '../common/locks'
import { SONG_INCLUDE, toArrangement, toSong } from '../common/mappers'
import { createOnce, replayed } from '../common/once'
import { Clearable } from '../common/clearable'
import { checkPrevious } from '../common/previous'
import { trim } from '../common/requests'
import { checkNewLink, IsWebLink } from '../common/web-link'
import type { Arrangement, Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'

export class CreateArrangementDto {
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le nom de l’arrangement est obligatoire.' }) @MaxLength(80) name: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(20) key?: string
  /** null clears it. */
  @Clearable()
  @IsInt({ message: 'Le tempo est un nombre entier.' })
  @Min(20, { message: 'Le tempo est entre 20 et 400.' })
  @Max(400, { message: 'Le tempo est entre 20 et 400.' })
  tempo?: number | null
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) @ValidateIf((_, v) => v !== '') @IsWebLink('http', 'https') link?: string
  /** Kept as typed: spaces place the chords above the words. */
  @IsOptional() @IsString() @MaxLength(20_000, { message: 'La grille est trop longue.' }) chart?: string
}

export class UpdateArrangementDto extends PartialType(OmitType(CreateArrangementDto, ['link'] as const)) {
  /** Checked in the service: only a changed link has to be valid. */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) link?: string
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
  /** Makes this arrangement the song's default. */
  @IsOptional() @Equals(true) isDefault?: true
}

/** False when there was nothing to write. */
type Change = (tx: Prisma.TransactionClient, arrangements: Arrangement[]) => Promise<boolean | void>

/** Every write returns the whole song. */
@Injectable()
export class ArrangementsService {
  constructor(private readonly prisma: PrismaService) {}

  create(user: AuthUser, songId: string, dto: CreateArrangementDto) {
    const add: Change = async (tx, arrangements) => {
      const position = arrangements.length ? arrangements[arrangements.length - 1].position + 1 : 0
      await tx.arrangement.create({ data: { ...dto, songId, position } })
    }
    return createOnce(
      this.prisma,
      { user, kind: 'song', request: { ...dto, songId } },
      (tx) => this.writeIn(tx, songId, add),
      async (tx, id) => {
        const song = await tx.song.findFirst({ where: { id: songId, arrangements: { some: { id } } }, include: SONG_INCLUDE })
        return song && toSong(song)
      },
    )
  }

  async update(songId: string, id: string, dto: UpdateArrangementDto) {
    const { id: _id, previous: _previous, isDefault, ...data } = dto
    return this.write(songId, async (tx, arrangements) => {
      const current = this.find(arrangements, id)
      if (checkPrevious(dto, { ...toArrangement(current), isDefault: arrangements[0].id === id })) return false
      checkNewLink(data.link, current.link, 'http', 'https')
      // The default is the first one: only this row has to move.
      await tx.arrangement.update({ where: { id }, data: { ...data, ...(isDefault && arrangements[0].id !== id && { position: arrangements[0].position - 1 }) } })
    })
  }

  /** Plans played with this arrangement (chosen, or by default) fall back to the default one and keep their key. */
  async remove(songId: string, id: string) {
    return this.write(songId, async (tx, arrangements) => {
      const { key } = this.find(arrangements, id)
      if (arrangements.length === 1) throw new ConflictException('Un chant garde au moins un arrangement.')
      const wasDefault = arrangements[0].id === id
      if (key) {
        await tx.planItem.updateMany({
          where: { songId, songKey: null, OR: [{ arrangementId: id }, ...(wasDefault ? [{ arrangementId: null }] : [])] },
          data: { songKey: key },
        })
      }
      await tx.arrangement.delete({ where: { id } })
    })
  }

  private find<T extends { id: string }>(arrangements: T[], id: string): T {
    const found = arrangements.find((a) => a.id === id)
    if (!found) throw new NotFoundException('Arrangement introuvable')
    return found
  }

  /** One write at a time per song (row lock), so it never loses its last arrangement. */
  private write(songId: string, change: Change) {
    return this.prisma.$transaction(async (tx) => {
      await lockPlansOf(tx, songId)
      return this.writeIn(tx, songId, change)
    })
  }

  private async writeIn(tx: Prisma.TransactionClient, songId: string, change: Change) {
    await tx.$queryRaw`SELECT "id" FROM "songs" WHERE "id" = ${songId} FOR UPDATE`
    const song = await tx.song.findUnique({ where: { id: songId }, include: SONG_INCLUDE })
    if (!song) throw new NotFoundException('Chant introuvable')
    if ((await change(tx, song.arrangements)) === false) return replayed(toSong(song))
    return toSong(await tx.song.findUniqueOrThrow({ where: { id: songId }, include: SONG_INCLUDE }))
  }
}

@Roles('admin')
@Delegate('songs')
@Controller('songs/:songId/arrangements')
export class ArrangementsController {
  constructor(private readonly service: ArrangementsService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Param('songId') songId: string, @Body() dto: CreateArrangementDto) {
    return this.service.create(user, songId, dto)
  }

  @Patch(':id')
  update(@Param('songId') songId: string, @Param('id') id: string, @Body() dto: UpdateArrangementDto) {
    return this.service.update(songId, id, dto)
  }

  @Delete(':id')
  remove(@Param('songId') songId: string, @Param('id') id: string) {
    return this.service.remove(songId, id)
  }
}
