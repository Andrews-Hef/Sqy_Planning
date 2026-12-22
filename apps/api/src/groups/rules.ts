import type { AuthUser, Group } from '@rassemble/shared'
import { APP_TIME_ZONE } from '../calendar/rules'
import type { Prisma } from '../generated/prisma/client'

const DAY_MS = 24 * 3_600_000

/** Admins and the group's leader (Group.leaderId) manage its meetings and requests. */
export const canManageGroup = (user: AuthUser, g: Pick<Group, 'leaderId'>) => user.role === 'admin' || g.leaderId === user.personId

/** A confidential group exists only for its members and those who manage it. */
export const canSeeGroup = (user: AuthUser, g: Pick<Group, 'access' | 'leaderId' | 'memberIds'>) =>
  g.access !== 'confidential' || canManageGroup(user, g) || g.memberIds.includes(user.personId)

/** Requests a user may load: their own, and the pending ones of the groups they manage. */
export const joinRequestsWhere = (user: AuthUser): Prisma.GroupJoinRequestWhereInput => ({
  OR: [{ personId: user.personId }, { status: 'pending', ...(user.role !== 'admin' && { group: { leaderId: user.personId } }) }],
})

const wallFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: APP_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

/** Date (YYYY-MM-DD) and time (HH:mm) shown by a clock at the church. */
export function wallClock(instant: Date): { date: string; time: string } {
  const parts = Object.fromEntries(wallFormat.formatToParts(instant).map((p) => [p.type, p.value]))
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` }
}

/** The clock's reading at `instant`, as if it were UTC (ms). */
const wallMs = (instant: number) => {
  const { date, time } = wallClock(new Date(instant))
  return Date.parse(`${date}T${time}:00Z`)
}

/**
 * Instant when the church's clock shows this date and time. On clock changes: a time
 * that happens twice is the first one; a time that is skipped moves one hour later.
 */
export function zonedInstant(date: string, time: string): Date {
  const wall = Date.parse(`${date}T${time}:00Z`)
  // The offset in force is the one of the day before or of the day after.
  const candidates = [wall - DAY_MS, wall + DAY_MS].map((t) => wall - (wallMs(t) - t))
  const exact = candidates.filter((t) => wallMs(t) === wall)
  return new Date(exact.length ? Math.min(...exact) : Math.max(...candidates))
}

/** False for dates such as 2027-02-30, and for years the clock above cannot write with four digits. */
export const isRealDay = (d: string) => d >= '1900' && d < '9000' && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d

/** Calendar dates of a series: the first one, then every `everyWeeks` weeks. */
export function seriesDates(first: string, everyWeeks: number, occurrences: number): string[] {
  return Array.from({ length: occurrences }, (_, i) => new Date(Date.parse(first) + i * everyWeeks * 7 * DAY_MS).toISOString().slice(0, 10))
}
