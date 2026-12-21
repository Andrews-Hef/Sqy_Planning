import { Body, Controller, Delete, ForbiddenException, HttpCode, Injectable, Module, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import { PartialType } from '@nestjs/swagger'
import type { AuthUser } from '@rassemble/shared'
import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator'
import { CurrentUser, isAdmin, Roles } from '../auth/decorators'
import { Clearable } from '../common/clearable'
import { GROUP_INCLUDE, toGroup, toGroupMessage } from '../common/mappers'
import { PrismaService } from '../prisma/prisma.service'
import { GroupMeetingsController, GroupMeetingsService } from './meetings.controller'

const CATEGORIES = ['maison', 'jeunes', 'etude', 'equipe', 'formation'] as const

class CreateGroupDto {
  @IsOptional() @IsUUID() id?: string
  @IsString() @MinLength(1) @MaxLength(120) name: string
  @IsIn(CATEGORIES) category: (typeof CATEGORIES)[number]
  @IsOptional() @IsString() @MaxLength(1000) description?: string
  @Clearable() @IsString() leaderId?: string | null
  @IsOptional() @IsString() @MaxLength(120) schedule?: string
  @IsOptional() @IsString() @MaxLength(200) location?: string
}
class UpdateGroupDto extends PartialType(CreateGroupDto) {}

class AddMembersDto {
  @IsArray() @ArrayMaxSize(500) @IsString({ each: true }) personIds: string[]
}

class MessageDto {
  @IsOptional() @IsUUID() id?: string
  @IsString() @MinLength(1) @MaxLength(2000) text: string
}

@Injectable()
export class GroupsService {
  constructor(private readonly prisma: PrismaService) {}

  private async get(id: string) {
    const group = await this.prisma.group.findUnique({ where: { id }, include: GROUP_INCLUDE })
    if (!group) throw new NotFoundException('Groupe introuvable')
    return toGroup(group)
  }

  /** The leader is always a member. */
  private async ensureLeaderIsMember(groupId: string, leaderId?: string | null) {
    if (!leaderId) return
    await this.prisma.groupMember.upsert({
      where: { groupId_personId: { groupId, personId: leaderId } },
      create: { groupId, personId: leaderId },
      update: {},
    })
  }

  async create(dto: CreateGroupDto) {
    const group = await this.prisma.group.create({ data: { ...dto, leaderId: dto.leaderId || null } })
    await this.ensureLeaderIsMember(group.id, group.leaderId)
    return this.get(group.id)
  }

  async update(id: string, dto: UpdateGroupDto) {
    await this.get(id)
    const { id: _id, leaderId, ...rest } = dto
    const group = await this.prisma.group.update({
      where: { id },
      data: { ...rest, ...(leaderId !== undefined && { leaderId: leaderId || null }) },
    })
    await this.ensureLeaderIsMember(id, group.leaderId)
    return this.get(id)
  }

  async remove(id: string) {
    await this.get(id)
    await this.prisma.group.delete({ where: { id } })
  }

  async addMembers(id: string, personIds: string[]) {
    await this.get(id)
    await this.prisma.groupMember.createMany({ data: personIds.map((personId) => ({ groupId: id, personId })), skipDuplicates: true })
    return this.get(id)
  }

  /** Admins remove anyone; a member may leave. Their answers to upcoming meetings go too. */
  async removeMember(user: AuthUser, id: string, personId: string) {
    if (!isAdmin(user) && personId !== user.personId) throw new ForbiddenException('Action réservée aux administrateurs')
    const group = await this.get(id)
    await this.prisma.$transaction([
      this.prisma.groupMember.deleteMany({ where: { groupId: id, personId } }),
      this.prisma.groupMeetingResponse.deleteMany({ where: { personId, meeting: { groupId: id, start: { gt: new Date() } } } }),
      ...(group.leaderId === personId ? [this.prisma.group.update({ where: { id }, data: { leaderId: null } })] : []),
    ])
    return this.get(id)
  }

  async send(user: AuthUser, groupId: string, dto: MessageDto) {
    const group = await this.get(groupId)
    if (!isAdmin(user) && !group.memberIds.includes(user.personId)) throw new ForbiddenException('Rejoignez le groupe pour écrire')
    const message = await this.prisma.groupMessage.create({ data: { id: dto.id, groupId, personId: user.personId, text: dto.text.trim() } })
    return toGroupMessage(message)
  }
}

@Controller('groups')
export class GroupsController {
  constructor(private readonly service: GroupsService) {}

  @Roles('admin') @Post()
  create(@Body() dto: CreateGroupDto) {
    return this.service.create(dto)
  }

  @Roles('admin') @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateGroupDto) {
    return this.service.update(id, dto)
  }

  @Roles('admin') @Delete(':id') @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.service.remove(id)
  }

  @Roles('admin') @Post(':id/members')
  addMembers(@Param('id') id: string, @Body() dto: AddMembersDto) {
    return this.service.addMembers(id, dto.personIds)
  }

  /** Members join a group themselves. */
  @Post(':id/join') @HttpCode(200)
  join(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.addMembers(id, [user.personId])
  }

  @Delete(':id/members/:personId')
  removeMember(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('personId') personId: string) {
    return this.service.removeMember(user, id, personId)
  }

  @Post(':id/messages')
  send(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: MessageDto) {
    return this.service.send(user, id, dto)
  }
}

@Module({ controllers: [GroupsController, GroupMeetingsController], providers: [GroupsService, GroupMeetingsService] })
export class GroupsModule {}
