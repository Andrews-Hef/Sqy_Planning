import { Controller, Get, Param } from '@nestjs/common'
import type { AuthUser, HistoryData } from '@rassemble/shared'
import { CurrentUser, Roles } from '../auth/decorators'
import { MEETING_INCLUDE, toCheckIn, toDonation, toGroupMeetingFor, toGroupMessage } from '../common/mappers'
import { PrismaService } from '../prisma/prisma.service'

/**
 * What grows year after year, for the page of an admin that shows it: /bootstrap leaves it out.
 * Same rows, order and shape as /bootstrap. Nothing found is an empty list, never a 404: what the
 * page shows may have just been deleted, and /bootstrap already says so.
 */
@Roles('admin')
@Controller('history')
export class HistoryController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('donations')
  async donations(): Promise<Partial<HistoryData>> {
    return { donations: (await this.prisma.donation.findMany({ orderBy: { date: 'desc' } })).map(toDonation) }
  }

  @Get('events/:id')
  async event(@Param('id') eventId: string): Promise<Partial<HistoryData>> {
    return { checkIns: (await this.prisma.checkIn.findMany({ where: { eventId } })).map(toCheckIn) }
  }

  @Get('people/:id')
  async person(@Param('id') personId: string): Promise<Partial<HistoryData>> {
    return { checkIns: (await this.prisma.checkIn.findMany({ where: { personId } })).map(toCheckIn) }
  }

  @Get('groups/:id')
  async group(@Param('id') groupId: string, @CurrentUser() user: AuthUser): Promise<Partial<HistoryData>> {
    const [messages, meetings] = await Promise.all([
      this.prisma.groupMessage.findMany({ where: { groupId }, orderBy: { sentAt: 'asc' } }),
      this.prisma.groupMeeting.findMany({ where: { groupId }, include: MEETING_INCLUDE, orderBy: { start: 'asc' } }),
    ])
    return { groupMessages: messages.map(toGroupMessage), groupMeetings: meetings.map(toGroupMeetingFor(user)) }
  }
}
