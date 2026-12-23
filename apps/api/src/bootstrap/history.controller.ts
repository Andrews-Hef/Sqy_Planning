import { Controller, Get, Param } from '@nestjs/common'
import type { AuthUser, HistoryData } from '@rassemble/shared'
import { can, CurrentUser, Delegate, Roles } from '../auth/decorators'
import { MEETING_INCLUDE, PLAN_INCLUDE, toCheckIn, toDonation, toGroupMeetingFor, toGroupMessage, toHistoricalPlanFor, toPlan, toRegistration, toTask } from '../common/mappers'
import { PrismaService } from '../prisma/prisma.service'
import { PLANS_ORDER } from '../services/rules'

/**
 * What grows year after year, for the page of an admin that shows it: /bootstrap leaves it out.
 * Same order and shape as /bootstrap, with the full history. Nothing found is an empty list, never a 404: what the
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

  @Delegate('planning', 'songs', 'teams', 'attendance')
  @Get('plans')
  async plans(@CurrentUser() user: AuthUser): Promise<Partial<HistoryData>> {
    return { plans: (await this.prisma.plan.findMany({ include: PLAN_INCLUDE, orderBy: PLANS_ORDER })).map(toHistoricalPlanFor(user)) }
  }

  @Get('tasks')
  async tasks(): Promise<Partial<HistoryData>> {
    return { tasks: (await this.prisma.task.findMany({ orderBy: { createdAt: 'asc' } })).map(toTask) }
  }

  @Delegate('events', 'attendance')
  @Get('events/:id')
  async event(@CurrentUser() user: AuthUser, @Param('id') eventId: string): Promise<Partial<HistoryData>> {
    const [checkIns, registrations] = await Promise.all([
      can(user, 'attendance') ? this.prisma.checkIn.findMany({ where: { eventId } }) : undefined,
      this.prisma.registration.findMany({ where: { eventId }, orderBy: { createdAt: 'asc' } }),
    ])
    return { ...(checkIns && { checkIns: checkIns.map(toCheckIn) }), registrations: registrations.map(toRegistration) }
  }

  @Get('people/:id')
  async person(@Param('id') personId: string): Promise<Partial<HistoryData>> {
    const [checkIns, plans] = await Promise.all([
      this.prisma.checkIn.findMany({ where: { personId } }),
      this.prisma.plan.findMany({ where: { assignments: { some: { personId } } }, include: PLAN_INCLUDE, orderBy: PLANS_ORDER }),
    ])
    return { checkIns: checkIns.map(toCheckIn), plans: plans.map(toPlan) }
  }

  @Get('groups/:id')
  async group(@Param('id') groupId: string, @CurrentUser() user: AuthUser): Promise<Partial<HistoryData>> {
    const [messages, meetings] = await Promise.all([
      this.prisma.groupMessage.findMany({ where: { groupId }, orderBy: [{ sentAt: 'asc' }, { id: 'asc' }] }),
      this.prisma.groupMeeting.findMany({ where: { groupId }, include: MEETING_INCLUDE, orderBy: { start: 'asc' } }),
    ])
    return { groupMessages: messages.map(toGroupMessage), groupMeetings: meetings.map(toGroupMeetingFor(user)) }
  }
}
