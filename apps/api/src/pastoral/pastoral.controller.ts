import { Body, Controller, Delete, ForbiddenException, HttpCode, Injectable, Module, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import type { AuthUser } from '@rassemble/shared'
import { Transform } from 'class-transformer'
import { IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator'
import { CurrentUser, Delegate, Roles } from '../auth/decorators'
import { lockRow } from '../common/locks'
import { NOTE_INCLUDE, toPastoralNote } from '../common/mappers'
import { createOnce, replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import { tooLong, trim } from '../common/requests'
import { updated } from '../common/updated'
import { PrismaService } from '../prisma/prisma.service'
import { Concerns, pastoralAudience } from '../realtime/audience'
import { notesWhere } from './rules'

class NoteTextDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'La note est vide.' }) @MaxLength(4000, { message: tooLong }) text: string
}

export class CreatePastoralNoteDto extends NoteTextDto {
  @IsOptional() @IsUUID() id?: string
  @IsString() @MaxLength(64) personId: string
}

export class UpdatePastoralNoteDto extends NoteTextDto {
  /** What the text was when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

const NOT_FOUND = 'Note introuvable'

/** Notes about people, for the accounts given the right one by one. The person never reads them here, even with the right. */
@Injectable()
export class PastoralService {
  constructor(private readonly prisma: PrismaService) {}

  create(user: AuthUser, dto: CreatePastoralNoteDto) {
    const { id, personId, text } = dto
    if (personId === user.personId) throw new ForbiddenException('Vous ne pouvez pas écrire une note de suivi sur vous-même.')
    return createOnce(
      this.prisma,
      { user, kind: 'pastoralNote', request: dto },
      async (tx) => toPastoralNote(await tx.pastoralNote.create({ data: { id, personId, text, authorId: user.id }, include: NOTE_INCLUDE })),
      async (tx, id) => {
        const row = await tx.pastoralNote.findFirst({ where: { id, ...notesWhere(user) }, include: NOTE_INCLUDE })
        return row && toPastoralNote(row)
      },
    )
  }

  /** Only by its author: nobody puts words in someone else's mouth. */
  update(user: AuthUser, id: string, dto: UpdatePastoralNoteDto) {
    return this.prisma.$transaction(async (tx) => {
      await lockRow(tx, 'pastoral_notes', id)
      const row = await tx.pastoralNote.findFirst({ where: { id, ...notesWhere(user) }, include: NOTE_INCLUDE })
      if (!row) throw new NotFoundException(NOT_FOUND)
      if (row.authorId !== user.id) throw new ForbiddenException('Seul l’auteur d’une note peut la modifier.')
      const current = toPastoralNote(row)
      if (checkPrevious(dto, current)) return replayed(current)
      return toPastoralNote(updated(await tx.pastoralNote.update({ where: { id }, data: { text: dto.text, editedAt: new Date() }, include: NOTE_INCLUDE })))
    })
  }

  /** By anyone with the right: a note must be removable once its author has left. */
  async remove(user: AuthUser, id: string) {
    const { count } = await this.prisma.pastoralNote.deleteMany({ where: { id, ...notesWhere(user) } })
    if (!count) throw new NotFoundException(NOT_FOUND)
  }
}

@Roles('admin')
@Delegate('pastoral')
@Concerns(pastoralAudience)
@Controller('pastoral-notes')
export class PastoralController {
  constructor(private readonly service: PastoralService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreatePastoralNoteDto) {
    return this.service.create(user, dto)
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdatePastoralNoteDto) {
    return this.service.update(user, id, dto)
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.remove(user, id)
  }
}

@Module({ controllers: [PastoralController], providers: [PastoralService] })
export class PastoralModule {}
