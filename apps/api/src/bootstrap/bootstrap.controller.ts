import { Controller, Get, Injectable, Module } from '@nestjs/common'
import type { AuthUser, BootstrapData } from '@rassemble/shared'
import { CurrentUser, isAdmin } from '../auth/decorators'
import {
  EVENT_INCLUDE,
  FOLLOW_UP_INCLUDE,
  GROUP_INCLUDE,
  HOUSEHOLD_INCLUDE,
  MEETING_INCLUDE,
  PATHWAY_INCLUDE,
  PLAN_INCLUDE,
  PREFERENCE_INCLUDE,
  SONG_INCLUDE,
  TEAM_INCLUDE,
  toCheckIn,
  toDonation,
  toEvent,
  toFollowUp,
  toGroup,
  toGroupLink,
  toGroupMeetingFor,
  toGroupMessage,
  toHeadcount,
  toHousehold,
  toJoinRequest,
  toOpenPosition,
  toPathway,
  toPerson,
  toPersonList,
  toPlanFor,
  toPublicPerson,
  toRegistration,
  toResource,
  seatCounts,
  toServicePreference,
  toServiceType,
  toSongFor,
  toTask,
  toTeam,
  toUnavailability,
} from '../common/mappers'
import { announcementsWhere } from '../announcements/rules'
import { APP_TIME_ZONE, today } from '../calendar/rules'
import { FORM_INCLUDE, RESPONSE_INCLUDE, toAnnouncementFor, toEventRequest, toForm, toFormResponse } from '../common/mappers'
import { formsWhere } from '../forms/rules'
import { canSeeGroup, joinRequestsWhere } from '../groups/rules'
import { toAccount } from '../accounts/accounts.controller'
import { OrganizationModule, OrganizationService } from '../organization/organization.controller'
import { toPublicPageSettings } from '../organization/public-page.controller'
import { loadCustomData } from '../people/custom-values'
import { PrismaService } from '../prisma/prisma.service'
import { isInTeam, isOffered, plansWhere, songsWhere } from '../services/rules'
import { HistoryController } from './history.controller'

@Injectable()
export class BootstrapService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly organization: OrganizationService,
  ) {}

  /**
   * Admins get everything. Members get the shared data (plans, groups, events…),
   * other people's names only, and only their own check-ins and gifts.
   */
  async load(user: AuthUser): Promise<BootstrapData> {
    const admin = isAdmin(user)
    const mine = admin ? {} : { personId: user.personId }

    const [organization, people, teams, serviceTypes, plans, songs, unavailabilities, groups, groupMessages, events, seats, resources, registrations, checkIns, donations, accounts, announcements, households, groupMeetings, openPositions, eventRequests, joinRequests, personLists] = await Promise.all([
      this.organization.get(),
      this.prisma.person.findMany({ orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }] }),
      this.prisma.team.findMany({ include: TEAM_INCLUDE, orderBy: { sortOrder: 'asc' } }),
      this.prisma.serviceType.findMany({ orderBy: { sortOrder: 'asc' } }),
      // Years of past plans were most of what a member received.
      this.prisma.plan.findMany({ where: plansWhere(user), include: PLAN_INCLUDE, orderBy: { date: 'asc' } }),
      // Members only get the songs they serve on: the whole library weighs far more than the rest.
      this.prisma.song.findMany({ where: songsWhere(user), include: SONG_INCLUDE, orderBy: { title: 'asc' } }),
      this.prisma.unavailability.findMany({ where: mine, orderBy: { startDate: 'asc' } }),
      this.prisma.group.findMany({ include: GROUP_INCLUDE, orderBy: { name: 'asc' } }),
      // Members only read the chat of the groups they belong to.
      this.prisma.groupMessage.findMany({
        where: admin ? {} : { group: { members: { some: { personId: user.personId } } } },
        orderBy: { sentAt: 'asc' },
      }),
      this.prisma.calendarEvent.findMany({ include: EVENT_INCLUDE, orderBy: { start: 'asc' } }),
      this.prisma.registration.groupBy({ by: ['eventId', 'status'], _sum: { seats: true } }),
      this.prisma.resource.findMany({ orderBy: [{ kind: 'asc' }, { name: 'asc' }] }),
      this.prisma.registration.findMany({ where: mine, orderBy: { createdAt: 'asc' } }),
      this.prisma.checkIn.findMany({ where: mine }),
      this.prisma.donation.findMany({ where: mine, orderBy: { date: 'desc' } }),
      admin ? this.prisma.user.findMany() : Promise.resolve(null),
      // Members: their own requests and what the portal shows today, never others' requests or refusals.
      this.prisma.announcement.findMany({ where: announcementsWhere(user, today()), orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }] }),
      // Members never receive households, not even their own.
      admin ? this.prisma.household.findMany({ include: HOUSEHOLD_INCLUDE, orderBy: { name: 'asc' } }) : Promise.resolve(null),
      // Members only see the meetings of the groups they belong to.
      this.prisma.groupMeeting.findMany({
        where: admin ? {} : { group: { members: { some: { personId: user.personId } } } },
        include: MEETING_INCLUDE,
        orderBy: { start: 'asc' },
      }),
      this.prisma.openPosition.findMany({ where: { plan: { date: { gt: new Date() } } }, include: { plan: true, team: { include: TEAM_INCLUDE } } }),
      // Members: their own only. A request is never in `events` before it is accepted.
      this.prisma.eventRequest.findMany({ where: admin ? {} : { authorId: user.personId }, orderBy: { createdAt: 'asc' } }),
      this.prisma.groupJoinRequest.findMany({ where: joinRequestsWhere(user), orderBy: { createdAt: 'asc' } }),
      admin ? this.prisma.personList.findMany({ orderBy: { name: 'asc' } }) : Promise.resolve(null),
    ])

    // Members: their own only.
    const servicePreferences = await this.prisma.servicePreference.findMany({ where: mine, include: PREFERENCE_INCLUDE })
    // Members never receive headcounts.
    const headcounts = admin ? await this.prisma.headcount.findMany() : null
    const messageCounts = admin ? await this.prisma.groupMessage.groupBy({ by: ['groupId'], _count: true }) : null
    // Same readers as the meetings: members of the group, and admins.
    const groupLinks = await this.prisma.groupLink.findMany({
      where: admin ? {} : { group: { members: { some: { personId: user.personId } } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    })
    // Members never receive tasks, not even those about them.
    const tasks = admin ? await this.prisma.task.findMany({ orderBy: { createdAt: 'asc' } }) : null
    // Same for the pathways: a member finds their own in GET /me/data only.
    const pathways = admin ? await this.prisma.pathway.findMany({ include: PATHWAY_INCLUDE, orderBy: { name: 'asc' } }) : null
    const followUps = admin ? await this.prisma.pathwayFollowUp.findMany({ include: FOLLOW_UP_INCLUDE, orderBy: [{ enteredAt: 'asc' }, { id: 'asc' }] }) : null
    // Members receive neither the custom fields, not even their names, nor any value: only GET /me/data gives them their own.
    const custom = admin ? await loadCustomData(this.prisma) : null
    // Members: the forms open today, never a draft nor a closed one; their own responses to those. How many people answered is for the admins.
    const forms = await this.prisma.form.findMany({ where: formsWhere(user, today()), include: FORM_INCLUDE, orderBy: { createdAt: 'desc' } })
    const formResponses = await this.prisma.formResponse.findMany({ where: { personId: user.personId, formId: { in: forms.map((f) => f.id) } }, include: RESPONSE_INCLUDE })
    const formCounts = admin ? await this.prisma.formResponse.groupBy({ by: ['formId'], _count: true }) : null
    // Single row, admins only.
    const publicPage = admin ? await this.prisma.publicPage.findMany() : null

    const counts = seatCounts(seats)
    const visibleGroups = groups.map(toGroup).filter((g) => canSeeGroup(user, g))
    const me = people.find((p) => p.id === user.personId)
    return {
      currentUserId: user.personId,
      timeZone: APP_TIME_ZONE,
      organization,
      // The follow-up notes are written for the admins: members don't get them, not even their own.
      people: people.map((p) => (admin ? toPerson(p) : p.id === user.personId ? { ...toPerson(p), notes: undefined } : toPublicPerson(p))),
      teams: teams.map(toTeam),
      serviceTypes: serviceTypes.map(toServiceType),
      plans: plans.map(toPlanFor(user)),
      openPositions: openPositions.filter((o) => isOffered(o) && (admin || (me && isInTeam(me, o.team)))).map(toOpenPosition),
      songs: songs.map(toSongFor(user)),
      unavailabilities: unavailabilities.map(toUnavailability),
      servicePreferences: servicePreferences.map(toServicePreference),
      groups: visibleGroups,
      groupMessages: groupMessages.map(toGroupMessage),
      groupMeetings: groupMeetings.map(toGroupMeetingFor(user)),
      groupLinks: groupLinks.map(toGroupLink),
      groupRequests: joinRequests.filter((r) => visibleGroups.some((g) => g.id === r.groupId)).map(toJoinRequest),
      events: events.map((e) => toEvent(e, counts)),
      resources: resources.map(toResource),
      registrations: registrations.map(toRegistration),
      checkIns: checkIns.map(toCheckIn),
      donations: donations.map(toDonation),
      announcements: announcements.map(toAnnouncementFor(user)),
      eventRequests: eventRequests.map(toEventRequest),
      forms: forms.map(toForm),
      formResponses: formResponses.map(toFormResponse),
      ...(formCounts && { formCounts: formCounts.map((c) => ({ formId: c.formId, responses: c._count })) }),
      ...(messageCounts && { messageCounts: messageCounts.map((c) => ({ groupId: c.groupId, messages: c._count })) }),
      ...(accounts && { accounts: accounts.map(toAccount) }),
      ...(households && { households: households.map(toHousehold) }),
      ...(headcounts && { headcounts: headcounts.map(toHeadcount) }),
      ...(personLists && { personLists: personLists.map(toPersonList) }),
      ...(tasks && { tasks: tasks.map(toTask) }),
      ...(pathways && { pathways: pathways.map(toPathway) }),
      ...(followUps && { pathwayFollowUps: followUps.map(toFollowUp) }),
      ...(custom && { customFields: custom.fields, customValues: custom.values }),
      ...(publicPage && { publicPage: toPublicPageSettings(publicPage[0]) }),
    }
  }
}

@Controller('bootstrap')
export class BootstrapController {
  constructor(private readonly service: BootstrapService) {}

  @Get()
  load(@CurrentUser() user: AuthUser) {
    return this.service.load(user)
  }
}

@Module({ imports: [OrganizationModule], controllers: [BootstrapController, HistoryController], providers: [BootstrapService] })
export class BootstrapModule {}
