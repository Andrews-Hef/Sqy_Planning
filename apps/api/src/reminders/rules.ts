/** Rappels aux bénévoles : quand, et pour quelles affectations. Fonctions pures. */
import type { AssignmentStatus } from '@rassemble/shared'
import { wallClock, zonedInstant } from '../groups/rules'

const DAY_MS = 24 * 3600_000

/** At this time of the church, so that nobody is woken up. */
const SENT_AT = '18:00'

/** Announcements leave as soon as they are shown, but at a decent hour. */
const DAYTIME = { from: '09:00', to: '20:00' }

/** The church's day whose announcements may be told now, or null during the evening and the night. */
export function announcementsDay(now: Date): string | null {
  const { date, time } = wallClock(now)
  return time >= DAYTIME.from && time < DAYTIME.to ? date : null
}

export type ReminderKind = 'answer' | 'service'

/** answer: still waiting for a reply. service: whoever serves, or may still serve. */
export const REMINDERS: { kind: ReminderKind; daysBefore: number; statuses: AssignmentStatus[] }[] = [
  { kind: 'answer', daysBefore: 5, statuses: ['pending'] },
  { kind: 'service', daysBefore: 2, statuses: ['confirmed', 'pending'] },
]

export const FARTHEST_MS = (Math.max(...REMINDERS.map((r) => r.daysBefore)) + 1) * DAY_MS

/**
 * The reminder to send now for a service, if any. Each has one day to leave, in case the server was off; after
 * that it is dropped: too late, it would only surprise.
 */
export function reminderDue({ date, status }: { date: Date; status: AssignmentStatus }, now: Date): { kind: ReminderKind; day: string } | null {
  if (date <= now) return null
  const day = wallClock(date).date
  for (const { kind, daysBefore, statuses } of REMINDERS) {
    if (!statuses.includes(status)) continue
    const from = zonedInstant(new Date(Date.parse(day) - daysBefore * DAY_MS).toISOString().slice(0, 10), SENT_AT)
    if (now >= from && now.getTime() < from.getTime() + DAY_MS) return { kind, day }
  }
  return null
}
