import type { AuthUser } from '@rassemble/shared'
import type { Prisma } from '../generated/prisma/client'

/** True when an accepted portal announcement is shown on `day` (YYYY-MM-DD): first and last day included. */
export function isShownOn(a: { status: string; channels: string[]; startDate: string; endDate: string }, day: string): boolean {
  return a.status === 'accepted' && a.channels.includes('portail') && a.startDate <= day && day <= a.endDate
}

/**
 * Announcements a user may load. Admins: all. Members: their own requests,
 * plus the accepted portal announcements whose dates include `day` (the church's today).
 */
export function announcementsWhere(user: AuthUser, day: string): Prisma.AnnouncementWhereInput {
  if (user.role === 'admin') return {}
  const d = new Date(day)
  return {
    OR: [{ authorId: user.personId }, { status: 'accepted', channels: { has: 'portail' }, startDate: { lte: d }, endDate: { gte: d } }],
  }
}
