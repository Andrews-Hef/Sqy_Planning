import { Controller, Get, Param } from '@nestjs/common'
import type { AuthUser, HistoryData } from '@rassemble/shared'
import { allAnnouncementsWhere, ANNOUNCEMENTS_ORDER, isOver } from '../announcements/rules'
import { can, CurrentUser, Delegate, Roles } from '../auth/decorators'
import { VisibleAs } from '../auth/view-as'
import { today } from '../calendar/rules'
import { ALLOCATION_INCLUDE, EVENT_INCLUDE, FOLLOW_UP_INCLUDE, MEETING_INCLUDE, NOTE_INCLUDE, PLAN_INCLUDE, seatCounts, toAllocation, toAnnouncementFor, toCheckIn, toDonation, toEvent, toFollowUp, toGroupMeetingFor, toGroupMessage, toHistoricalPlanFor, toPastoralNote, toPlan, toRegistration, toSongLyrics, toTask, toUnavailability } from '../common/mappers'
import type { Prisma } from '../generated/prisma/client'
import { NOTES_ORDER, notesWhere } from '../pastoral/rules'
import { FOLLOW_UPS_ORDER } from '../pathways/rules'
import { PrismaService } from '../prisma/prisma.service'
import { PLANS_ORDER, pastPlansWhere } from '../services/rules'

/**
 * What grows year after year, for the page of an admin that shows it: /bootstrap leaves it out.
 * Same order and shape as /bootstrap, with the full history. Nothing found is an empty list, never a 404: what the
 * page shows may have just been deleted, and /bootstrap already says so.
 */
@Roles('admin')
@Controller('history')
export class HistoryController {
  constructor(private readonly prisma: PrismaService) {}

  @Delegate('giving')
  @Get('donations')
  async donations(): Promise<Partial<HistoryData>> {
    return { donations: (await this.prisma.donation.findMany({ orderBy: { date: 'desc' } })).map(toDonation) }
  }

  @Delegate('pastoral')
  @Get('pastoral')
  async pastoral(@CurrentUser() user: AuthUser): Promise<Partial<HistoryData>> {
    return { pastoralNotes: (await this.prisma.pastoralNote.findMany({ where: notesWhere(user), include: NOTE_INCLUDE, orderBy: NOTES_ORDER })).map(toPastoralNote) }
  }

  /** With everyone's unavailabilities for those who schedule: an old plan warns of them too. */
  @Delegate('planning', 'songs', 'teams', 'attendance', 'events')
  @VisibleAs()
  @Get('plans')
  async plans(@CurrentUser() user: AuthUser): Promise<Partial<HistoryData>> {
    const [plans, unavailabilities] = await Promise.all([
      this.prisma.plan.findMany({ where: pastPlansWhere(user), include: PLAN_INCLUDE, orderBy: PLANS_ORDER }),
      can(user, 'planning') ? this.prisma.unavailability.findMany({ orderBy: { startDate: 'asc' } }) : undefined,
    ])
    return { plans: plans.map(toHistoricalPlanFor(user)), ...(unavailabilities && { unavailabilities: unavailabilities.map(toUnavailability) }) }
  }

  @Delegate('events', 'attendance')
  @VisibleAs()
  @Get('events')
  async events(): Promise<Partial<HistoryData>> {
    return { events: await this.readEvents() }
  }

  @Get('tasks')
  async tasks(): Promise<Partial<HistoryData>> {
    return { tasks: (await this.prisma.task.findMany({ orderBy: { createdAt: 'asc' } })).map(toTask) }
  }

  /** Open to every account (no role asked): members read those of the portal, without the contact (often a name and a number) once over. */
  @Roles()
  @VisibleAs()
  @Get('announcements')
  async announcements(@CurrentUser() user: AuthUser): Promise<Partial<HistoryData>> {
    const rows = await this.prisma.announcement.findMany({ where: allAnnouncementsWhere(user), orderBy: ANNOUNCEMENTS_ORDER })
    const day = today()
    const full = (authorId?: string | null) => can(user, 'announcements') || authorId === user.personId
    return { announcements: rows.map(toAnnouncementFor(user)).map((a) => (full(a.authorId) || !isOver(a, day) ? a : { ...a, contact: '' })) }
  }

  /** The follow-ups of one pathway, those over included. */
  @Delegate('pathways')
  @VisibleAs()
  @Get('pathways/:id')
  async pathway(@Param('id') pathwayId: string): Promise<Partial<HistoryData>> {
    return { pathwayFollowUps: await this.readFollowUps({ pathwayId }) }
  }

  @Delegate('events', 'attendance')
  @VisibleAs()
  @Get('events/:id')
  async event(@CurrentUser() user: AuthUser, @Param('id') eventId: string): Promise<Partial<HistoryData>> {
    const [events, checkIns, registrations, allocations] = await Promise.all([
      this.readEvents(eventId),
      can(user, 'attendance') ? this.prisma.checkIn.findMany({ where: { eventId } }) : undefined,
      this.prisma.registration.findMany({ where: { eventId }, orderBy: { createdAt: 'asc' } }),
      this.prisma.allocation.findMany({ where: { eventId }, include: ALLOCATION_INCLUDE, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
    ])
    return { events, ...(checkIns && { checkIns: checkIns.map(toCheckIn) }), registrations: registrations.map(toRegistration), allocations: allocations.map(toAllocation) }
  }

  /** With their seats, as in /bootstrap. */
  private async readEvents(id?: string) {
    const [events, seats] = await Promise.all([
      this.prisma.calendarEvent.findMany({ where: { id }, include: EVENT_INCLUDE, orderBy: { start: 'asc' } }),
      this.prisma.registration.groupBy({ by: ['eventId', 'status'], where: { eventId: id }, _sum: { seats: true } }),
    ])
    const counts = seatCounts(seats)
    return events.map((e) => toEvent(e, counts))
  }

  private async readFollowUps(where: Prisma.PathwayFollowUpWhereInput) {
    return (await this.prisma.pathwayFollowUp.findMany({ where, include: FOLLOW_UP_INCLUDE, orderBy: FOLLOW_UPS_ORDER })).map(toFollowUp)
  }

  /** The lyrics /bootstrap leaves out, for those who may read the whole library. */
  @Delegate('songs', 'planning')
  @VisibleAs()
  @Get('songs/:id')
  async song(@Param('id') id: string): Promise<Partial<HistoryData>> {
    return { songLyrics: await this.readLyrics({ id }) }
  }

  /** The same for every song of a plan, in one request. */
  @Delegate('songs', 'planning')
  @VisibleAs()
  @Get('plans/:id/songs')
  async planSongs(@Param('id') planId: string): Promise<Partial<HistoryData>> {
    return { songLyrics: await this.readLyrics({ planItems: { some: { planId } } }) }
  }

  private async readLyrics(where: Prisma.SongWhereInput) {
    return (await this.prisma.song.findMany({ where, select: { id: true, sections: true }, orderBy: { title: 'asc' } })).map(toSongLyrics)
  }

  @Get('people/:id')
  async person(@Param('id') personId: string): Promise<Partial<HistoryData>> {
    const [checkIns, plans, pathwayFollowUps] = await Promise.all([
      this.prisma.checkIn.findMany({ where: { personId } }),
      this.prisma.plan.findMany({ where: { assignments: { some: { personId } } }, include: PLAN_INCLUDE, orderBy: PLANS_ORDER }),
      this.readFollowUps({ personId }),
    ])
    return { checkIns: checkIns.map(toCheckIn), plans: plans.map(toPlan), pathwayFollowUps }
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
