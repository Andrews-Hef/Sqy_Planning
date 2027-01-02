import { Controller, Get, Injectable, Module } from '@nestjs/common'
import type { AuthUser, BootstrapData } from '@rassemble/shared'
import { toAccountRequest, toAccountRequestSettings } from '../account-requests/rules'
import { toAccessRole } from '../access-roles/rules'
import { can, CurrentUser, isAdmin } from '../auth/decorators'
import { VisibleAs } from '../auth/view-as'
import {
  EVENT_INCLUDE,
  FOLLOW_UP_INCLUDE,
  FORM_INCLUDE,
  GROUP_INCLUDE,
  HOUSEHOLD_INCLUDE,
  MEETING_INCLUDE,
  PATHWAY_INCLUDE,
  PLAN_INCLUDE,
  PREFERENCE_INCLUDE,
  RESPONSE_INCLUDE,
  SONG_INCLUDE,
  TEAM_INCLUDE,
  seatCounts,
  toAnnouncementFor,
  toDonation,
  toEvent,
  toEventRequest,
  toFollowUp,
  toForm,
  toFormResponse,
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
  toServicePreference,
  toServiceType,
  toSongFor,
  toAutomation,
  toStoredFile,
  toTask,
  toTeam,
  toUnavailability,
} from '../common/mappers'
import { ANNOUNCEMENTS_ORDER, announcementsWhere } from '../announcements/rules'
import { turns } from '../common/in-turn'
import { filesWhere } from '../files/rules'
import { AUTOMATIONS_ORDER } from '../automations/rules'
import { APP_TIME_ZONE, today } from '../calendar/rules'
import { formsWhere } from '../forms/rules'
import { FOLLOW_UPS_ORDER } from '../pathways/rules'
import type { GroupMessage } from '../generated/prisma/client'
import { canSeeGroup, joinRequestsWhere } from '../groups/rules'
import { API_KEYS_ORDER, toApiKey } from '../external/rules'
import { ACCOUNT_INCLUDE, toAccount } from '../accounts/accounts.controller'
import { OrganizationModule, OrganizationService } from '../organization/organization.controller'
import { toPublicPageSettings } from '../organization/public-page.controller'
import { loadCustomData } from '../people/custom-values'
import { listChoices } from '../list-choices/choices'
import { isMinor } from '../directory/rules'
import { countUnread, reportsFor } from '../private-messages/private-messages.service'
import { PrismaService } from '../prisma/prisma.service'
import { isInTeam, isOffered, lastServed, PLANS_ORDER, plansSince, plansWhere, songsWhere, TYPES_ORDER } from '../services/rules'
import { HistoryController } from './history.controller'
import { eventRequestsWhere, eventsWhere, meetingsWhere, unavailabilitiesWhere } from './rules'

/** Each one sends some thirty queries: beyond a few, they only delay the writes, which need a connection too. */
const LOADS_AT_ONCE = 4

@Injectable()
export class BootstrapService {
  private readonly inTurn = turns(LOADS_AT_ONCE)
  /** Loads not started yet, by account, rights and who looks: « Voir comme » never shares the answer of the person. */
  private readonly waiting = new Map<string, Promise<BootstrapData>>()

  constructor(
    private readonly prisma: PrismaService,
    private readonly organization: OrganizationService,
  ) {}

  /**
   * The open screens of an account all ask again at each change, and one opened before mission 78 does not even wait
   * for its previous answer. On a server running late, those requests would pile up: one that finds a load of the same account still
   * waiting shares its answer. It is as recent as its own would be, since nothing has been read yet.
   */
  load(user: AuthUser): Promise<BootstrapData> {
    const key = JSON.stringify(user)
    const started = async () => {
      // Lets `waiting` be filled first when there is no wait at all.
      await null
      this.waiting.delete(key)
      return this.read(user)
    }
    const load = this.waiting.get(key) ?? this.inTurn(started)
    this.waiting.set(key, load)
    return load
  }

  /**
   * Admins get everything but what grows year after year (HistoryData): the page that shows it reads it with
   * GET /history/…. Members get the shared data (plans, groups, events…) and other people's names only.
   * Of the history, both get what their portal shows: their gifts, their latest services, their registrations to the events
   * given, the latest message of each of their groups and the meetings to come. Events and unavailabilities are recent ones.
   * Admins get all open tasks, the follow-ups going on and the announcements to review, recent or to come.
   */
  private async read(user: AuthUser): Promise<BootstrapData> {
    const admin = isAdmin(user)
    const now = new Date()
    const own = { personId: user.personId }
    const planning = can(user, 'planning')
    const managePeople = can(user, 'people')
    const mine = planning ? {} : own
    const events = eventsWhere(user, now)
    const served = (await this.prisma.assignment.findMany(lastServed(user, now))).map((a) => a.planId)

    const [organization, people, teams, serviceTypes, plans, songs, unavailabilities, groups, groupMessages, eventRows, seats, resources, registrations, donations, accounts, announcements, households, groupMeetings, openPositions, eventRequests, joinRequests, personLists] = await Promise.all([
      this.organization.get(),
      this.prisma.person.findMany({ orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }] }),
      this.prisma.team.findMany({ include: TEAM_INCLUDE, orderBy: { sortOrder: 'asc' } }),
      this.prisma.serviceType.findMany({ orderBy: TYPES_ORDER }),
      this.prisma.plan.findMany({ where: plansWhere(user, served, now), include: PLAN_INCLUDE, orderBy: PLANS_ORDER }),
      // Members only get the songs they serve on: the whole library weighs far more than the rest.
      this.prisma.song.findMany({ where: songsWhere(user, served, now), include: SONG_INCLUDE, orderBy: { title: 'asc' } }),
      this.prisma.unavailability.findMany({ where: unavailabilitiesWhere(user, now), orderBy: { startDate: 'asc' } }),
      this.prisma.group.findMany({ include: GROUP_INCLUDE, orderBy: { name: 'asc' } }),
      // The index on (groupId, sentAt) lets PostgreSQL find the latest message of each membership.
      // One query, without loading all the message bodies from the discussions.
      this.prisma.$queryRaw<GroupMessage[]>`
        SELECT message.*
        FROM "group_members" AS membership
        CROSS JOIN LATERAL (
          SELECT * FROM "group_messages"
          WHERE "groupId" = membership."groupId"
          ORDER BY "sentAt" DESC, "id" DESC
          LIMIT 1
        ) AS message
        WHERE membership."personId" = ${user.personId}
        ORDER BY message."sentAt" ASC, message."id" ASC
      `,
      this.prisma.calendarEvent.findMany({ where: events, include: EVENT_INCLUDE, orderBy: { start: 'asc' } }),
      this.prisma.registration.groupBy({ by: ['eventId', 'status'], where: { event: events }, _sum: { seats: true } }),
      this.prisma.resource.findMany({ orderBy: [{ kind: 'asc' }, { name: 'asc' }] }),
      this.prisma.registration.findMany({ where: { ...own, event: events }, orderBy: { createdAt: 'asc' } }),
      // Theirs only: not even for a super-admin who looks through their account.
      user.viewedBy ? [] : this.prisma.donation.findMany({ where: own, orderBy: { date: 'desc' } }),
      admin ? this.prisma.user.findMany({ include: ACCOUNT_INCLUDE }) : Promise.resolve(null),
      // Members: their own requests and what the portal shows today, never others' requests or refusals.
      this.prisma.announcement.findMany({ where: announcementsWhere(user, today(), plansSince(now)), orderBy: ANNOUNCEMENTS_ORDER }),
      // Members never receive households, not even their own.
      admin ? this.prisma.household.findMany({ include: HOUSEHOLD_INCLUDE, orderBy: { name: 'asc' } }) : Promise.resolve(null),
      this.prisma.groupMeeting.findMany({ where: meetingsWhere(user, now), include: MEETING_INCLUDE, orderBy: { start: 'asc' } }),
      this.prisma.openPosition.findMany({ where: { plan: { date: { gt: now } } } }),
      // Members: their own only. A request is never in `events` before it is accepted.
      this.prisma.eventRequest.findMany({ where: eventRequestsWhere(user), orderBy: { createdAt: 'asc' } }),
      this.prisma.groupJoinRequest.findMany({ where: joinRequestsWhere(user), orderBy: { createdAt: 'asc' } }),
      admin ? this.prisma.personList.findMany({ orderBy: { name: 'asc' } }) : Promise.resolve(null),
    ])

    // Theirs only, and only of the splits shown to those signed up: never the slot of someone else.
    const myPlaces = await this.prisma.allocationPlacement.findMany({
      where: { registration: { ...own, status: 'confirmed', event: events }, slot: { allocation: { shown: true } } },
      orderBy: [{ slot: { allocation: { createdAt: 'asc' } } }, { allocationId: 'asc' }],
      select: { registrationId: true, slot: { select: { name: true, allocation: { select: { name: true } } } } },
    })
    // Members: their own only.
    const servicePreferences = await this.prisma.servicePreference.findMany({ where: mine, include: PREFERENCE_INCLUDE })
    // Members never receive headcounts.
    const headcounts = can(user, 'attendance') ? await this.prisma.headcount.findMany() : null
    const messageCounts = admin ? await this.prisma.groupMessage.groupBy({ by: ['groupId'], _count: true }) : null
    // Members only see the links of the groups they belong to.
    const groupLinks = await this.prisma.groupLink.findMany({
      where: admin ? {} : { group: { members: { some: own } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    })
    const files = await this.prisma.storedFile.findMany({ where: filesWhere(user, served, now), orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
    // Admins get open tasks only. Members never receive tasks, not even those about them.
    const tasks = admin ? await this.prisma.task.findMany({ where: { doneAt: null }, orderBy: { createdAt: 'asc' } }) : null
    const automations = admin ? await this.prisma.automation.findMany({ orderBy: AUTOMATIONS_ORDER }) : null
    // Same for the pathways: a member finds their own in GET /me/data only.
    const pathways = can(user, 'pathways') ? await this.prisma.pathway.findMany({ include: PATHWAY_INCLUDE, orderBy: { name: 'asc' } }) : null
    const followUps = can(user, 'pathways') ? await this.prisma.pathwayFollowUp.findMany({ where: { active: true }, include: FOLLOW_UP_INCLUDE, orderBy: FOLLOW_UPS_ORDER }) : null
    // Members receive neither the custom fields, not even their names, nor any value: only GET /me/data gives them their own.
    const custom = admin ? await loadCustomData(this.prisma) : null
    // Members: the forms open today, never a draft nor a closed one; their own responses to those. How many people answered is for the admins.
    const forms = await this.prisma.form.findMany({ where: formsWhere(user, today()), include: FORM_INCLUDE, orderBy: { createdAt: 'desc' } })
    const formResponses = await this.prisma.formResponse.findMany({ where: { personId: user.personId, formId: { in: forms.map((f) => f.id) } }, include: RESPONSE_INCLUDE })
    const formCounts = can(user, 'forms') ? await this.prisma.formResponse.groupBy({ by: ['formId'], _count: true }) : null
    // Requests for an account: admins only. They concern no one else, and nobody has checked who sent them.
    const accountRequests = admin ? await this.prisma.accountRequest.findMany({ omit: { passwordHash: true }, orderBy: { createdAt: 'asc' } }) : null
    const accountRequestSettings = admin ? toAccountRequestSettings((await this.prisma.organization.findMany({ where: { id: 1 } }))[0]) : null
    // The hash stays in the database.
    const apiKeys = admin ? await this.prisma.apiKey.findMany({ omit: { keyHash: true }, orderBy: API_KEYS_ORDER }) : null
    // Single row, admins only.
    const publicPage = admin ? await this.prisma.publicPage.findMany() : null

    const eventCategories = await listChoices(this.prisma, 'eventCategories')
    const groupCategories = await listChoices(this.prisma, 'groupCategories')
    const accessRoles = admin ? await this.prisma.accessRole.findMany({ orderBy: { name: 'asc' } }) : null
    const counts = seatCounts(seats)
    const visibleGroups = groups.map(toGroup).filter((g) => canSeeGroup(user, g))
    const choosesPeople = (['teams', 'events', 'attendance'] as const).some((right) => can(user, right))
    const statuses = managePeople || planning || choosesPeople ? await listChoices(this.prisma, 'statuses') : null
    const me = people.find((p) => p.id === user.personId)
    // Their plans and teams are already here. One missing was created or deleted meanwhile: the next reload has both.
    const planById = new Map(plans.map((p) => [p.id, p]))
    const teamById = new Map(teams.map((t) => [t.id, t]))
    const offered = openPositions.filter(({ planId, teamId, position }) => {
      const plan = planById.get(planId)
      const team = teamById.get(teamId)
      return plan && team && isOffered({ position, plan, team }) && (planning || (me && isInTeam(me, team)))
    })
    // Never a text, nor with whom. Nothing at all for a minor, nor for a super-admin who looks through this account.
    const privateUnread = me && !user.viewedBy && !isMinor(me.birthdate, today()) ? await countUnread(this.prisma, me.id) : undefined
    const privateReports = admin && !user.viewedBy ? (await this.prisma.privateMessageReport.findMany({ where: { ...reportsFor(user), handledAt: null }, select: { id: true } })).length : undefined
    return {
      currentUserId: user.personId,
      ...(accessRoles && { accessRoles: accessRoles.map(toAccessRole) }),
      ...(user.permissions?.length && { permissions: user.permissions }),
      timeZone: APP_TIME_ZONE,
      organization,
      people: people.map((p) => {
        if (managePeople) return toPerson(p)
        if (p.id === user.personId) return { ...toPerson(p), notes: undefined }
        // Only team tags are needed to identify volunteers, never the rest of the fiche.
        if (planning) return { ...toPublicPerson(p), status: p.status, tags: p.tags.filter((tag) => teams.some((t) => t.tag === tag)) }
        // To leave inactive people out of a choice, and to count the visitors at the check-in.
        return choosesPeople ? { ...toPublicPerson(p), status: p.status } : toPublicPerson(p)
      }),
      // Only for those who receive the status of other people, above.
      ...(statuses && { statuses }),
      eventCategories,
      groupCategories,
      teams: teams.map(toTeam),
      serviceTypes: serviceTypes.map(toServiceType),
      plans: plans.map(toPlanFor(user)),
      ...(planning && { plansSince: plansSince(now) }),
      ...((can(user, 'events') || can(user, 'attendance')) && { eventsSince: plansSince(now) }),
      openPositions: offered.map(toOpenPosition),
      songs: songs.map(toSongFor(user)),
      unavailabilities: unavailabilities.map(toUnavailability),
      servicePreferences: servicePreferences.map(toServicePreference).map((pref) =>
        admin || pref.personId === user.personId ? pref : { ...pref, withHousehold: false },
      ),
      groups: visibleGroups,
      groupMessages: groupMessages.map(toGroupMessage),
      groupMeetings: groupMeetings.map(toGroupMeetingFor(user)),
      groupLinks: groupLinks.map(toGroupLink),
      files: files.map(toStoredFile),
      groupRequests: joinRequests.filter((r) => visibleGroups.some((g) => g.id === r.groupId)).map(toJoinRequest),
      events: eventRows.map((e) => toEvent(e, counts)),
      resources: resources.map(toResource),
      registrations: registrations.map(toRegistration),
      myPlaces: myPlaces.map((p) => ({ registrationId: p.registrationId, allocation: p.slot.allocation.name, slot: p.slot.name })),
      checkIns: [],
      donations: donations.map(toDonation),
      announcements: announcements.map(toAnnouncementFor(user)),
      eventRequests: eventRequests.map(toEventRequest),
      forms: forms.map(toForm),
      formResponses: formResponses.map(toFormResponse),
      ...(formCounts && { formCounts: formCounts.map((c) => ({ formId: c.formId, responses: c._count })) }),
      ...(messageCounts && { messageCounts: messageCounts.map((c) => ({ groupId: c.groupId, messages: c._count })) }),
      ...(accounts && { accounts: accounts.map(toAccount) }),
      ...(accountRequests && { accountRequests: accountRequests.map(toAccountRequest) }),
      ...(accountRequestSettings && { accountRequestSettings }),
      ...(apiKeys && { apiKeys: apiKeys.map(toApiKey) }),
      ...(households && { households: households.map(toHousehold) }),
      ...(headcounts && { headcounts: headcounts.map(toHeadcount) }),
      ...(personLists && { personLists: personLists.map(toPersonList) }),
      ...(tasks && { tasks: tasks.map(toTask) }),
      ...(automations && { automations: automations.map(toAutomation) }),
      ...(pathways && { pathways: pathways.map(toPathway) }),
      ...(followUps && { pathwayFollowUps: followUps.map(toFollowUp) }),
      ...(custom && { customFields: custom.fields, customValues: custom.values }),
      ...(publicPage && { publicPage: toPublicPageSettings(publicPage[0]) }),
      ...(privateUnread !== undefined && { privateUnread }),
      ...(privateReports !== undefined && { privateReports }),
    }
  }
}

@Controller('bootstrap')
export class BootstrapController {
  constructor(private readonly service: BootstrapService) {}

  @VisibleAs()
  @Get()
  load(@CurrentUser() user: AuthUser) {
    return this.service.load(user)
  }
}

@Module({ imports: [OrganizationModule], controllers: [BootstrapController, HistoryController], providers: [BootstrapService] })
export class BootstrapModule {}
