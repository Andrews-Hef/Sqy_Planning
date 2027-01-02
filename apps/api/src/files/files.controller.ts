import { createHash } from 'node:crypto'
import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Header, HttpCode, Injectable, Module, NotFoundException, Param, Post, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import type { AuthUser } from '@rassemble/shared'
import { Transform } from 'class-transformer'
import { IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator'
import { CurrentUser, Delegate, Roles } from '../auth/decorators'
import { VisibleAs } from '../auth/view-as'
import { lockFiles, lockRow } from '../common/locks'
import { toStoredFile } from '../common/mappers'
import { createOnce } from '../common/once'
import { trim } from '../common/requests'
import type { Prisma } from '../generated/prisma/client'
import { checkGroupManager, lockVisibleGroup } from '../groups/access'
import { PrismaService } from '../prisma/prisma.service'
import { lastServed } from '../services/rules'
import { filesWhere, fileType, MAX_FILE_MB, MAX_GROUP_FILES, MAX_SONG_FILES, MAX_TOTAL_MB, MB } from './rules'

/** The fields sent along the file, in a form (multipart). */
export class CreateFileDto {
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le fichier n’a pas de nom.' }) @MaxLength(200) name: string
}

type Tx = Prisma.TransactionClient
type Owner = { songId: string } | { groupId: string }
type Sent = { buffer: Uint8Array<ArrayBuffer>; size: number } | undefined

/** Kept in memory: read only once the guards have let the request in. */
const OneFile = () => UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_FILE_MB * MB, files: 1, fields: 2, fieldSize: 1000 } }))

@Injectable()
export class FilesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Holds the song or the group, and checks that the user may change its files. */
  private async hold(tx: Tx, user: AuthUser, owner: Owner) {
    if ('groupId' in owner) return checkGroupManager(user, await lockVisibleGroup(tx, user, owner.groupId))
    await lockRow(tx, 'songs', owner.songId)
    if (!(await tx.song.count({ where: { id: owner.songId } }))) throw new NotFoundException('Chant introuvable')
  }

  async create(user: AuthUser, owner: Owner, { id, name }: CreateFileDto, sent: Sent) {
    if (!sent?.size) throw new BadRequestException('Aucun fichier reçu, ou fichier vide.')
    const { buffer: bytes, size } = sent
    const type = fileType(bytes)
    if (!type) throw new BadRequestException('Seuls les fichiers PDF, MP3 et M4A sont acceptés.')
    const max = 'songId' in owner ? MAX_SONG_FILES : MAX_GROUP_FILES
    return createOnce(
      this.prisma,
      { user, kind: 'file', request: { id, name, ...owner, content: createHash('sha256').update(bytes).digest('hex') } },
      async (tx) => {
        await this.hold(tx, user, owner)
        await lockFiles(tx)
        if ((await tx.storedFile.count({ where: owner })) >= max) throw new ConflictException(`${max} fichiers au plus : supprimez-en un d’abord.`)
        const { _sum: total } = await tx.storedFile.aggregate({ _sum: { size: true } })
        if ((total.size ?? 0) + size > MAX_TOTAL_MB * MB) throw new ConflictException('Plus de place pour les fichiers de l’église : supprimez-en d’abord.')
        const file = await tx.storedFile.create({ data: { id, ...owner, name, type, size } })
        await tx.fileContent.create({ data: { fileId: file.id, bytes }, select: { fileId: true } })
        return toStoredFile(file)
      },
      async (tx, fileId) => {
        await this.hold(tx, user, owner)
        const row = await tx.storedFile.findUnique({ where: { id: fileId } })
        return row && toStoredFile(row)
      },
    )
  }

  remove(user: AuthUser, owner: Owner, id: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.hold(tx, user, owner)
      const { count } = await tx.storedFile.deleteMany({ where: { id, ...owner } })
      if (!count) throw new NotFoundException('Fichier introuvable')
    })
  }

  /** Same answer for a file that does not exist and for one the user may not read. */
  async read(user: AuthUser, id: string) {
    const now = new Date()
    const served = (await this.prisma.assignment.findMany(lastServed(user, now))).map((a) => a.planId)
    const file = await this.prisma.storedFile.findFirst({ where: { AND: [{ id }, filesWhere(user, served, now)] }, include: { content: true } })
    if (!file?.content) throw new NotFoundException('Fichier introuvable')
    return new StreamableFile(file.content.bytes, { type: file.type, length: file.size, disposition: 'attachment' })
  }
}

@Roles('admin')
@Delegate('songs')
@Controller('songs/:songId/files')
export class SongFilesController {
  constructor(private readonly service: FilesService) {}

  @Post()
  @OneFile()
  create(@CurrentUser() user: AuthUser, @Param('songId') songId: string, @Body() dto: CreateFileDto, @UploadedFile() file: Sent) {
    return this.service.create(user, { songId }, dto, file)
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('songId') songId: string, @Param('id') id: string) {
    return this.service.remove(user, { songId }, id)
  }
}

/** Open to members: the service checks who leads the group. */
@Controller('groups/:groupId/files')
export class GroupFilesController {
  constructor(private readonly service: FilesService) {}

  @Post()
  @OneFile()
  create(@CurrentUser() user: AuthUser, @Param('groupId') groupId: string, @Body() dto: CreateFileDto, @UploadedFile() file: Sent) {
    return this.service.create(user, { groupId }, dto, file)
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('groupId') groupId: string, @Param('id') id: string) {
    return this.service.remove(user, { groupId }, id)
  }
}

/** Open to members: the service gives only the files they also see in /bootstrap. */
@Controller('files')
export class FilesController {
  constructor(private readonly service: FilesService) {}

  @VisibleAs()
  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  read(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.read(user, id)
  }
}

@Module({ controllers: [SongFilesController, GroupFilesController, FilesController], providers: [FilesService] })
export class FilesModule {}
