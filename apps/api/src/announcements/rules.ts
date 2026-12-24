import type { AuthUser } from '@rassemble/shared'
import { can } from '../auth/decorators'
import type { Prisma } from '../generated/prisma/client'

/** Order of /bootstrap and /history. */
export const ANNOUNCEMENTS_ORDER = [{ startDate: 'asc' }, { createdAt: 'asc' }] satisfies Prisma.AnnouncementOrderByWithRelationInput[]

/** True when an accepted portal announcement is shown on `day` (YYYY-MM-DD): first and last day included. */
export function isShownOn(a: { status: string; channels: string[]; startDate: string; endDate: string }, day: string): boolean {
  return a.status === 'accepted' && a.channels.includes('portail') && a.startDate <= day && day <= a.endDate
}

/** Announcements the public page may show on `day`: accepted, for the website, first and last day included. */
export function siteAnnouncementsWhere(day: string): Prisma.AnnouncementWhereInput {
  const d = new Date(day)
  return { status: 'accepted', channels: { has: 'site' }, startDate: { lte: d }, endDate: { gte: d } }
}

/**
 * Announcements /bootstrap gives. Those who manage them: the requests to review, those whose dates reach `since`
 * and their own; GET /history/announcements has the others. Members: their own requests, plus the accepted
 * portal announcements whose dates include `day` (the church's today).
 */
export function announcementsWhere(user: AuthUser, day: string, since: string): Prisma.AnnouncementWhereInput {
  if (can(user, 'announcements')) return { OR: [{ status: 'pending' }, { endDate: { gte: new Date(since) } }, { authorId: user.personId }] }
  const d = new Date(day)
  return {
    OR: [{ authorId: user.personId }, { status: 'accepted', channels: { has: 'portail' }, startDate: { lte: d }, endDate: { gte: d } }],
  }
}
