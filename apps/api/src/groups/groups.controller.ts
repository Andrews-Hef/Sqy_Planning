import { Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, Module, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import { PartialType } from '@nestjs/swagger'
import type { AuthUser, Group, HistoryData } from '@rassemble/shared'
import { Transform } from 'class-transformer'
import { ArrayMaxSize, IsArray, IsIn, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator'
import { CurrentUser, isAdmin, Roles } from '../auth/decorators'
import { VisibleAs } from '../auth/view-as'
import { Clearable } from '../common/clearable'
import { holdPeople } from '../common/locks'
import { MEETING_INCLUDE, toGroupMeetingFor, toGroupMessage, toJoinRequest } from '../common/mappers'
import { createOnce, replayed } from '../common/once'
import { checkPrevious } from '../common/previous'
import { trim } from '../common/requests'
import { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { Concerns, messageAudience } from '../realtime/audience'
import { checkGroupManager, findVisibleGroup, lockVisibleGroup } from './access'
import { GroupLinksController, GroupLinksService } from './links.controller'
import { GroupMeetingsController, GroupMeetingsService } from './meetings.controller'

const CATEGORIES = ['maison', 'jeunes', 'etude', 'equipe', 'formation'] as const
const ACCESS = ['open', 'request', 'confidential'] as const

class CreateGroupDto {
  @IsOptional() @IsUUID() id?: string
  @IsString() @MinLength(1) @MaxLength(120) name: string
  @IsIn(CATEGORIES) category: (typeof CATEGORIES)[number]
  @IsOptional() @IsString() @MaxLength(1000) description?: string
  @Clearable() @IsString() leaderId?: string | null
  @IsOptional() @IsString() @MaxLength(120) schedule?: string
  @IsOptional() @IsString() @MaxLength(200) location?: string
  @IsOptional() @IsIn(ACCESS) access?: (typeof ACCESS)[number]
}
class UpdateGroupDto extends PartialType(CreateGroupDto) {
  /** What the changed fields held when the form opened: see checkPrevious. */
  @IsOptional() @IsObject() previous?: object
}

class AddMembersDto {
  @IsArray() @ArrayMaxSize(500) @IsString({ each: true }) personIds: string[]
}

export class MessageDto {
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Écrivez un message.' }) @MaxLength(2000) text: string
}

/** No person here: a request is always for the signed-in user. */
export class JoinRequestDto {
  @IsOptional() @IsUUID() id?: string
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500, { message: 'Message trop long (500 caractères au plus).' })
  message?: string
}

export class ReviewRequestDto {
  @IsIn(['accepted', 'rejected'], { message: 'Réponse invalide.' }) status: 'accepted' | 'rejected'
}

type Tx = Prisma.TransactionClient

const ALREADY_IN = 'Vous faites déjà partie de ce groupe.'
const REQUEST_REFUSED = 'Cette demande a déjà été refusée.'
const REQUEST_GONE = 'Cette demande n’est plus en attente : elle a déjà été acceptée, ou retirée par son auteur.'

/** The database allows one request per person and group. */
function rethrowPending(err: unknown): never {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConflictException('Vous avez déjà une demande en attente pour ce groupe.')
  throw err
}

@Injectable()
export class GroupsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Runs `fn` while holding the group until the end of the transaction, with the group as it is
   * under the lock. Everything that changes members, access or requests goes through here: two
   * answers to one request, or a request sent while an admin adds the person, happen in turn.
   */
  private locked<T>(user: AuthUser, id: string, fn: (tx: Tx, group: Group) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => fn(tx, await lockVisibleGroup(tx, user, id)))
  }

  /** New members no longer have a request. False when they were all there already. */
  private async addTo(tx: Tx, groupId: string, personIds: string[]) {
    await holdPeople(tx, personIds)
    const added = await tx.groupMember.createMany({ data: personIds.map((personId) => ({ groupId, personId })), skipDuplicates: true })
    const answered = await tx.groupJoinRequest.deleteMany({ where: { groupId, personId: { in: personIds } } })
    return added.count + answered.count > 0
  }

  /** The leader is always a member. */
  create(user: AuthUser, dto: CreateGroupDto) {
    const create = async (tx: Tx) => {
      const { id, leaderId } = await tx.group.create({ data: { ...dto, leaderId: dto.leaderId || null } })
      if (leaderId) await this.addTo(tx, id, [leaderId])
      return findVisibleGroup(tx, user, id)
    }
    return createOnce(this.prisma, { user, kind: 'group', request: dto }, create, async (tx, id) => ((await tx.group.count({ where: { id } })) ? findVisibleGroup(tx, user, id) : null))
  }

  /** A group that becomes confidential forgets its requests: their authors must no longer see it. */
  update(user: AuthUser, id: string, dto: UpdateGroupDto) {
    return this.locked(user, id, async (tx, group) => {
      const { id: _id, previous: _previous, leaderId, ...rest } = dto
      if (checkPrevious(dto, group)) return replayed(group)
      await tx.group.update({ where: { id }, data: { ...rest, ...(leaderId !== undefined && { leaderId: leaderId || null }) } })
      if (leaderId) await this.addTo(tx, id, [leaderId])
      if (dto.access === 'confidential') await tx.groupJoinRequest.deleteMany({ where: { groupId: id } })
      return findVisibleGroup(tx, user, id)
    })
  }

  async remove(user: AuthUser, id: string) {
    await findVisibleGroup(this.prisma, user, id)
    await this.prisma.group.delete({ where: { id } })
  }

  /** Admins add people anywhere; a leader, only to a confidential group (nobody can ask to join it). */
  addMembers(user: AuthUser, id: string, personIds: string[]) {
    return this.locked(user, id, async (tx, group) => {
      if (group.access === 'confidential') checkGroupManager(user, group)
      else if (!isAdmin(user)) throw new ForbiddenException('Action réservée aux administrateurs')
      const changed = await this.addTo(tx, id, personIds)
      const saved = await findVisibleGroup(tx, user, id)
      return changed ? saved : replayed(saved)
    })
  }

  join(user: AuthUser, id: string) {
    return this.locked(user, id, async (tx, group) => {
      if (group.access === 'request') throw new ForbiddenException('Ce groupe se rejoint sur demande.')
      if (group.access === 'confidential') throw new ForbiddenException('Seuls le responsable et les administrateurs ajoutent des membres à ce groupe.')
      const changed = await this.addTo(tx, id, [user.personId])
      const saved = await findVisibleGroup(tx, user, id)
      return changed ? saved : replayed(saved)
    })
  }

  /** Asks to join. Replaces an earlier refusal; a second pending request is refused by the database. */
  async requestJoin(user: AuthUser, groupId: string, dto: JoinRequestDto) {
    const { personId } = user
    const create = async (tx: Tx) => {
      const group = await lockVisibleGroup(tx, user, groupId)
      if (group.memberIds.includes(personId)) throw new ConflictException(ALREADY_IN)
      if (group.access !== 'request') throw new ConflictException('Ce groupe ne prend pas de demandes.')
      await tx.groupJoinRequest.deleteMany({ where: { groupId, personId, status: 'rejected' } })
      return toJoinRequest(await tx.groupJoinRequest.create({ data: { id: dto.id, groupId, personId, message: dto.message ?? '' } }))
    }
    return createOnce(this.prisma, { user, kind: 'group', request: { ...dto, groupId } }, create, async (tx, id) => {
      const row = await tx.groupJoinRequest.findUnique({ where: { id } })
      // Accepted before this second sending: the request is gone.
      if (!row && (await tx.groupMember.count({ where: { groupId, personId } }))) throw new ConflictException(ALREADY_IN)
      return row && toJoinRequest(row)
    }).catch(rethrowPending)
  }

  /** The author takes back their request, or clears a refusal. For anyone else it does not exist. */
  async withdrawRequest(user: AuthUser, groupId: string, id: string) {
    const { count } = await this.prisma.groupJoinRequest.deleteMany({ where: { id, groupId, personId: user.personId } })
    if (!count) throw new NotFoundException('Demande introuvable')
  }

  /** Accepting adds the person in the same transaction; a second answer finds nothing left to answer. */
  reviewRequest(user: AuthUser, groupId: string, id: string, status: ReviewRequestDto['status']) {
    return this.locked(user, groupId, async (tx, group) => {
      checkGroupManager(user, group)
      const request = await tx.groupJoinRequest.findFirst({ where: { id, groupId } })
      if (!request) throw new ConflictException(REQUEST_GONE)
      if (request.status !== 'pending') throw new ConflictException(REQUEST_REFUSED)
      // A withdrawal does not take the group's lock: write only if the request is still there.
      const pending = { id, status: 'pending' } as const
      const { count } =
        status === 'accepted'
          ? await tx.groupJoinRequest.deleteMany({ where: pending })
          : await tx.groupJoinRequest.updateMany({ where: pending, data: { status, reviewedAt: new Date() } })
      if (!count) throw new ConflictException(REQUEST_GONE)
      if (status === 'accepted') await this.addTo(tx, groupId, [request.personId])
      return findVisibleGroup(tx, user, groupId)
    })
  }

  /** Admins remove anyone; a member may leave. Their answers to upcoming meetings go too. */
  removeMember(user: AuthUser, id: string, personId: string) {
    return this.locked(user, id, async (tx, group) => {
      if (!isAdmin(user) && personId !== user.personId) throw new ForbiddenException('Action réservée aux administrateurs')
      const { count } = await tx.groupMember.deleteMany({ where: { groupId: id, personId } })
      await tx.groupMeetingResponse.deleteMany({ where: { personId, meeting: { groupId: id, start: { gt: new Date() } } } })
      if (group.leaderId === personId) await tx.group.update({ where: { id }, data: { leaderId: null } })
      else if (!count) return replayed({})
    })
  }

  /** What the portal page of a group shows: its discussion and all its meetings, past ones included. Only for members of the group, admins too. */
  async messages(user: AuthUser, groupId: string): Promise<Pick<HistoryData, 'groupMessages' | 'groupMeetings'>> {
    await findVisibleGroup(this.prisma, user, groupId)
    // Check membership in the queries themselves: it may have changed since the visibility check.
    const where = { groupId, group: { members: { some: { personId: user.personId } } } }
    const [messages, meetings] = await Promise.all([
      this.prisma.groupMessage.findMany({ where, orderBy: [{ sentAt: 'asc' }, { id: 'asc' }] }),
      this.prisma.groupMeeting.findMany({ where, include: MEETING_INCLUDE, orderBy: { start: 'asc' } }),
    ])
    return { groupMessages: messages.map(toGroupMessage), groupMeetings: meetings.map(toGroupMeetingFor(user)) }
  }

  async send(user: AuthUser, groupId: string, dto: MessageDto) {
    const group = await findVisibleGroup(this.prisma, user, groupId)
    if (!isAdmin(user) && !group.memberIds.includes(user.personId)) throw new ForbiddenException('Rejoignez le groupe pour écrire')
    return createOnce(
      this.prisma,
      { user, kind: 'message', request: { ...dto, groupId } },
      async (tx) => toGroupMessage(await tx.groupMessage.create({ data: { id: dto.id, groupId, personId: user.personId, text: dto.text } })),
      async (tx, id) => {
        const row = await tx.groupMessage.findUnique({ where: { id } })
        return row && toGroupMessage(row)
      },
    )
  }
}

@Controller('groups')
export class GroupsController {
  constructor(private readonly service: GroupsService) {}

  @Roles('admin') @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateGroupDto) {
    return this.service.create(user, dto)
  }

  @Roles('admin') @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateGroupDto) {
    return this.service.update(user, id, dto)
  }

  @Roles('admin') @Delete(':id') @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.remove(user, id)
  }

  /** Open to the leader of a confidential group (checked in the service). */
  @Post(':id/members')
  addMembers(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: AddMembersDto) {
    return this.service.addMembers(user, id, dto.personIds)
  }

  /** Members join an open group themselves. */
  @Post(':id/join') @HttpCode(200)
  join(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.join(user, id)
  }

  @Post(':id/requests')
  requestJoin(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: JoinRequestDto) {
    return this.service.requestJoin(user, id, dto)
  }

  @Delete(':id/requests/:requestId') @HttpCode(204)
  withdrawRequest(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('requestId') requestId: string) {
    return this.service.withdrawRequest(user, id, requestId)
  }

  /** For the group's leader and admins (checked in the service). */
  @Post(':id/requests/:requestId/review') @HttpCode(200)
  reviewRequest(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('requestId') requestId: string, @Body() dto: ReviewRequestDto) {
    return this.service.reviewRequest(user, id, requestId, dto.status)
  }

  /** No body: whoever leaves a confidential group no longer sees it. */
  @Delete(':id/members/:personId') @HttpCode(204)
  removeMember(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('personId') personId: string) {
    return this.service.removeMember(user, id, personId)
  }

  @VisibleAs()
  @Get(':id/messages')
  messages(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.messages(user, id)
  }

  @Concerns(messageAudience)
  @Post(':id/messages')
  send(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: MessageDto) {
    return this.service.send(user, id, dto)
  }
}

@Module({ controllers: [GroupsController, GroupMeetingsController, GroupLinksController], providers: [GroupsService, GroupMeetingsService, GroupLinksService] })
export class GroupsModule {}
