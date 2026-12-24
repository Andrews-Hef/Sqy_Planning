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
  const day = formatLongDate(date)
  return year === String(now.getFullYear()) || day.endsWith(year) ? day : `${day} ${year}`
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

/** The current user's answer applied at once, before the server confirms it. */
export function withAnswer(m: GroupMeeting, me: string, answer: MeetingAnswer): GroupMeeting {
  const counts = { ...m.counts }
  if (m.myAnswer) counts[m.myAnswer]--
  counts[answer]++
  return { ...m, counts, myAnswer: answer, ...(m.responses && { responses: [...m.responses.filter((r) => r.personId !== me), { personId: me, answer }] }) }
}

/** Forget the answer of someone removed from the directory (admin view: every name is known). */
export function withoutPerson(m: GroupMeeting, personId: string): GroupMeeting {
  const answer = m.responses?.find((r) => r.personId === personId)?.answer
  if (!answer) return m
  return { ...m, counts: { ...m.counts, [answer]: m.counts[answer] - 1 }, responses: m.responses?.filter((r) => r.personId !== personId) }
}

/**
 * Person ids behind each answer, then the members who have not answered. That last line
 * is left out for a past meeting, since the group's members may have changed since.
 */
export function answerLines(m: GroupMeeting, memberIds: string[], now = new Date()): { label: string; ids: string[] }[] {
  const responses = m.responses ?? []
  const answered = new Set(responses.map((r) => r.personId))
  return [
    ...ANSWERS.map((a) => ({ label: a.label, ids: responses.filter((r) => r.answer === a.value).map((r) => r.personId) })),
    { label: 'Sans réponse', ids: isPast(m, now) ? [] : memberIds.filter((id) => !answered.has(id)) },
  ].filter((line) => line.ids.length > 0)
}
