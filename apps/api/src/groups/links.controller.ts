import { Body, ConflictException, Controller, Delete, HttpCode, Injectable, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import { OmitType, PartialType } from '@nestjs/swagger'
import type { AuthUser } from '@rassemble/shared'
import { Transform } from 'class-transformer'
import { IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator'
import { CurrentUser } from '../auth/decorators'
import { toGroupLink } from '../common/mappers'
import { createOnce, replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import { trim } from '../common/requests'
import { IsWebLink } from '../common/web-link'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { checkGroupManager, lockVisibleGroup } from './access'

export const MAX_GROUP_LINKS = 20

export class CreateGroupLinkDto {
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Donnez un titre au lien.' }) @MaxLength(100) title: string
  @Transform(trim) @IsString() @MaxLength(500) @IsWebLink('http', 'https') url: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(300) note?: string
}
export class UpdateGroupLinkDto extends PartialType(OmitType(CreateGroupLinkDto, ['id'])) {
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

type Tx = Prisma.TransactionClient

@Injectable()
export class GroupLinksService {
  constructor(private readonly prisma: PrismaService) {}

  /** Runs `fn` for the group's leader or an admin, one write at a time per group: two additions cannot both take the last place. */
  private managed<T>(user: AuthUser, groupId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await this.hold(tx, user, groupId)
      return fn(tx)
    })
  }

  private async hold(tx: Tx, user: AuthUser, groupId: string) {
    checkGroupManager(user, await lockVisibleGroup(tx, user, groupId))
  }

  create(user: AuthUser, groupId: string, dto: CreateGroupLinkDto) {
    const create = async (tx: Tx) => {
      await this.hold(tx, user, groupId)
      if ((await tx.groupLink.count({ where: { groupId } })) >= MAX_GROUP_LINKS) throw new ConflictException(`${MAX_GROUP_LINKS} liens au plus par groupe.`)
      return toGroupLink(await tx.groupLink.create({ data: { ...dto, groupId } }))
    }
    return createOnce(this.prisma, { user, kind: 'groupLink', request: { ...dto, groupId } }, create, async (tx, id) => {
      await this.hold(tx, user, groupId)
      const row = await tx.groupLink.findUnique({ where: { id } })
      return row && toGroupLink(row)
    })
  }

  update(user: AuthUser, groupId: string, id: string, dto: UpdateGroupLinkDto) {
    return this.managed(user, groupId, async (tx) => {
      const { previous: _previous, ...data } = dto
      const current = await tx.groupLink.findFirst({ where: { id, groupId } })
      if (!current) throw new NotFoundException('Lien introuvable')
      if (checkPrevious(dto, toGroupLink(current))) return replayed(toGroupLink(current))
      return toGroupLink(await tx.groupLink.update({ where: { id }, data }))
    })
  }

  remove(user: AuthUser, groupId: string, id: string) {
    return this.managed(user, groupId, async (tx) => {
      const { count } = await tx.groupLink.deleteMany({ where: { id, groupId } })
      if (!count) throw new NotFoundException('Lien introuvable')
    })
  }
}

/** Open to members: the service checks who leads the group. Links are read in /bootstrap. */
@Controller('groups/:groupId/links')
export class GroupLinksController {
  constructor(private readonly service: GroupLinksService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Param('groupId') groupId: string, @Body() dto: CreateGroupLinkDto) {
    return this.service.create(user, groupId, dto)
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('groupId') groupId: string, @Param('id') id: string, @Body() dto: UpdateGroupLinkDto) {
    return this.service.update(user, groupId, id, dto)
  }

  @Delete(':id') @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('groupId') groupId: string, @Param('id') id: string) {
    return this.service.remove(user, groupId, id)
  }
}
