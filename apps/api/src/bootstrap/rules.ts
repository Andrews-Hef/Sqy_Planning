import type { AuthUser } from '@rassemble/shared'
import { can } from '../auth/decorators'
import type { Prisma } from '../generated/prisma/client'
import { zonedInstant } from '../groups/rules'
import { plansSince } from '../services/rules'

const DAY_MS = 24 * 3_600_000

/** Requests a user may load: their own, or everyone's for those who manage events. */
export const eventRequestsWhere = (user: AuthUser): Prisma.EventRequestWhereInput => (can(user, 'events') ? {} : { authorId: user.personId })

/**
 * Events /bootstrap gives: those of `eventsSince` (same day as `plansSince`) on, and the older ones that came from a
 * request the user sees, which says when they take place. An event lasts one day at most (MAX_DURATION_MIN):
 * starting a day earlier brings those still running at the bound, so rooms are never shown free by mistake.
 */
export const eventsWhere = (user: AuthUser, now = new Date()): Prisma.CalendarEventWhereInput => ({
  OR: [{ start: { gte: new Date(zonedInstant(plansSince(now), '00:00').getTime() - DAY_MS) } }, { request: { is: eventRequestsWhere(user) } }],
})

/** Meetings /bootstrap gives: those of the user's groups that are not over, or only since yesterday. The page of a group reads the others. */
export const meetingsWhere = (user: AuthUser, now = new Date()): Prisma.GroupMeetingWhereInput => ({
  group: { members: { some: { personId: user.personId } } },
  end: { gte: new Date(now.getTime() - DAY_MS) },
})

/** Unavailabilities /bootstrap gives: those that reach a plan it holds. */
export const unavailabilitiesWhere = (user: AuthUser, now = new Date()): Prisma.UnavailabilityWhereInput => ({
  ...(!can(user, 'planning') && { personId: user.personId }),
  endDate: { gte: new Date(plansSince(now)) },
})
