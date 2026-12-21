import { Controller, Get, Injectable, Module } from '@nestjs/common'
import type { AuthUser, BootstrapData } from '@rassemble/shared'
import { CurrentUser, isAdmin } from '../auth/decorators'
import {
  EVENT_INCLUDE,
  GROUP_INCLUDE,
  PLAN_INCLUDE,
  TEAM_INCLUDE,
  toCheckIn,
  toDonation,
  toEvent,
  toGroup,
  toGroupMessage,
  toOpenPosition,
  toPerson,
  toPlanFor,
  toPublicPerson,
  toRegistration,
  toResource,
  seatCounts,
  toServiceType,
  toSong,
  toTeam,
  toUnavailability,
} from '../common/mappers'
import { announcementsWhere } from '../announcements/rules'
import { today } from '../calendar/rules'
import { toAnnouncementFor } from '../common/mappers'
import { toAccount } from '../accounts/accounts.controller'
import { OrganizationModule, OrganizationService } from '../organization/organization.controller'
import { PrismaService } from '../prisma/prisma.service'
import { isInTeam, isOffered } from '../services/rules'

@Injectable()
export class BootstrapService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly organization: OrganizationService,
  ) {}

  /**
   * Admins get everything. Members get the shared data (plans, groups, events…),
   * other people without contact details, and only their own check-ins and gifts.
   */
  async load(user: AuthUser): Promise<BootstrapData> {
    const admin = isAdmin(user)
    const mine = admin ? {} : { personId: user.personId }

    const [organization, people, teams, serviceTypes, plans, songs, unavailabilities, groups, groupMessages, events, seats, resources, registrations, checkIns, donations, accounts, announcements, openPositions] = await Promise.all([
      this.organization.get(),
      this.prisma.person.findMany({ orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }] }),
      this.prisma.team.findMany({ include: TEAM_INCLUDE, orderBy: { sortOrder: 'asc' } }),
      this.prisma.serviceType.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.plan.findMany({ include: PLAN_INCLUDE, orderBy: { date: 'asc' } }),
      this.prisma.song.findMany({ orderBy: { title: 'asc' } }),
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
      this.prisma.openPosition.findMany({ where: { plan: { date: { gt: new Date() } } }, include: { plan: true, team: { include: TEAM_INCLUDE } } }),
    ])

    const counts = seatCounts(seats)
    const me = people.find((p) => p.id === user.personId)
    return {
      currentUserId: user.personId,
      organization,
      people: people.map((p) => (admin || p.id === user.personId ? toPerson(p) : toPublicPerson(p))),
      teams: teams.map(toTeam),
      serviceTypes: serviceTypes.map(toServiceType),
      plans: plans.map(toPlanFor(user)),
      openPositions: openPositions.filter((o) => isOffered(o) && (admin || (me && isInTeam(me, o.team)))).map(toOpenPosition),
      songs: songs.map(toSong),
      unavailabilities: unavailabilities.map(toUnavailability),
      groups: groups.map(toGroup),
      groupMessages: groupMessages.map(toGroupMessage),
      events: events.map((e) => toEvent(e, counts)),
      resources: resources.map(toResource),
      registrations: registrations.map(toRegistration),
      checkIns: checkIns.map(toCheckIn),
      donations: donations.map(toDonation),
      announcements: announcements.map(toAnnouncementFor(user)),
      ...(accounts && { accounts: accounts.map(toAccount) }),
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

@Module({ imports: [OrganizationModule], controllers: [BootstrapController], providers: [BootstrapService] })
export class BootstrapModule {}
