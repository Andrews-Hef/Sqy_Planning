import type { GroupMeeting, MeetingAnswer } from '@rassemble/shared'
import { formatLongDate } from '../../lib/format'

/** Most meetings created at once (same limit as the API). */
export const MAX_OCCURRENCES = 26

export const ANSWERS: { value: MeetingAnswer; label: string; plural: string; active: string }[] = [
  { value: 'yes', label: 'Présent', plural: 'présents', active: 'border-green-600 bg-green-600 text-white' },
  { value: 'maybe', label: 'Peut-être', plural: 'peut-être', active: 'border-amber-600 bg-amber-600 text-white' },
  { value: 'no', label: 'Absent', plural: 'absents', active: 'border-slate-600 bg-slate-600 text-white' },
]

/** "3 présents · 1 peut-être · 0 absent" */
export const countsLabel = (counts: GroupMeeting['counts']) =>
  ANSWERS.map((a) => `${counts[a.value]} ${counts[a.value] > 1 ? a.plural : a.label.toLowerCase()}`).join(' · ')

/** "Mardi 5 janvier", with the year when it is not the current one. Dates are calendar days: no time zone involved. */
export function formatMeetingDay(date: string, now = new Date()): string {
  const year = date.slice(0, 4)
  return formatLongDate(`${date}T12:00:00`) + (year === String(now.getFullYear()) ? '' : ` ${year}`)
}

/** Last date of a series, YYYY-MM-DD. */
export const lastDate = (first: string, everyWeeks: number, occurrences: number) =>
  new Date(Date.parse(first) + (occurrences - 1) * everyWeeks * 7 * 86_400_000).toISOString().slice(0, 10)

export const hasStarted = (m: GroupMeeting, now = new Date()) => new Date(m.start) <= now
export const isPast = (m: GroupMeeting, now = new Date()) => new Date(m.end) <= now

/** Upcoming (or under way) meetings, soonest first, and past ones, latest first. */
export function splitMeetings(meetings: GroupMeeting[], now = new Date()) {
  const sorted = [...meetings].sort((a, b) => a.start.localeCompare(b.start))
  return { upcoming: sorted.filter((m) => !isPast(m, now)), past: sorted.filter((m) => isPast(m, now)).reverse() }
}
