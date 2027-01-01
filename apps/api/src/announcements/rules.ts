import type { Announcement, AuthUser } from '@rassemble/shared'
import { can } from '../auth/decorators'
import type { Prisma } from '../generated/prisma/client'

/** What the portal may show to everyone. */
const PORTAL = { status: 'accepted', channels: { has: 'portail' } } satisfies Prisma.AnnouncementWhereInput

/** Order of /bootstrap and /history. */
export const ANNOUNCEMENTS_ORDER = [{ startDate: 'asc' }, { createdAt: 'asc' }] satisfies Prisma.AnnouncementOrderByWithRelationInput[]

/** True when an accepted portal announcement is shown on `day` (YYYY-MM-DD): first and last day included. */
export function isShownOn(a: { status: string; channels: string[]; startDate: string; endDate: string }, day: string): boolean {
  return a.status === 'accepted' && a.channels.includes('portail') && a.startDate <= day && day <= a.endDate
}

/** What the portal shows everyone on `day`: first and last day included, like isShownOn. */
export const shownOnPortalWhere = (day: string): Prisma.AnnouncementWhereInput => ({ ...PORTAL, startDate: { lte: new Date(day) }, endDate: { gte: new Date(day) } })

/** Announcements the public page may show on `day`: accepted, for the website, first and last day included. */
export function siteAnnouncementsWhere(day: string): Prisma.AnnouncementWhereInput {
  const d = new Date(day)
  return { status: 'accepted', channels: { has: 'site' }, startDate: { lte: d }, endDate: { gte: d } }
}

/**
 * Announcements /bootstrap gives. Those who manage them: the requests to review, those whose dates reach `since`
 * and their own; GET /history/announcements has the others. Members: their own requests, plus the accepted
 * portal announcements that are not over on `day` (the church's today), those to come included.
 */
export function announcementsWhere(user: AuthUser, day: string, since: string): Prisma.AnnouncementWhereInput {
  if (can(user, 'announcements')) return { OR: [{ status: 'pending' }, { endDate: { gte: new Date(since) } }, { authorId: user.personId }] }
  const d = new Date(day)
  return { OR: [{ authorId: user.personId }, { ...PORTAL, OR: [{ endDate: { gte: d } }, { eventDate: { gte: d } }] }] }
}

/** Every announcement this account may read, those over included. */
export const allAnnouncementsWhere = (user: AuthUser): Prisma.AnnouncementWhereInput => (can(user, 'announcements') ? {} : { OR: [{ authorId: user.personId }, PORTAL] })

/** Neither shown any more nor still to take place. */
export const isOver = (a: Pick<Announcement, 'endDate' | 'eventDate'>, day: string) => a.endDate < day && (a.eventDate ?? '') < day

/** What members read: changing the rest (days shown, channels) is no news to them. */
const READ_FIELDS = ['title', 'body', 'contact', 'eventDate', 'eventTime', 'location', 'audience', 'link'] as const
export const changesForMembers = (before: Announcement, after: Announcement) => READ_FIELDS.some((field) => (before[field] || '') !== (after[field] || ''))
