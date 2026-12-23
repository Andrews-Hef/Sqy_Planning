import type { HistoryData, HistoryScope } from '@rassemble/shared'
import { byDate } from './slice'

/** The rows read, then those already there that were not read: a check-in still being sent stays on screen. */
const merged = <T extends { id: string }>(read: T[] | undefined, there: T[]): T[] => {
  if (!read) return there
  const ids = new Set(read.map((x) => x.id))
  return [...read, ...there.filter((x) => !ids.has(x.id))]
}

/** `data` completed with parts of the history. A row read replaces the one already there. */
export const withHistory = (data: HistoryData, parts: ReadonlyMap<HistoryScope, Partial<HistoryData>>): Required<HistoryData> =>
  [...parts].reduce<Required<HistoryData>>(
    (all, [scope, part]) => ({
      checkIns: merged(part.checkIns, all.checkIns),
      groupMessages: merged(part.groupMessages, all.groupMessages),
      groupMeetings: merged(part.groupMeetings, all.groupMeetings),
      donations: merged(part.donations, all.donations),
      plans: part.plans ? merged(part.plans, all.plans).sort(byDate) : all.plans,
      // A full list also drops tasks deleted elsewhere, even when it is empty.
      tasks: scope === 'tasks' && part.tasks ? part.tasks : all.tasks,
      // The event's full list replaces its previous one, even when everyone has cancelled.
      registrations: part.registrations && scope.startsWith('events/')
        ? [...part.registrations, ...all.registrations.filter((r) => r.eventId !== scope.slice('events/'.length))]
        : all.registrations,
    }),
    { checkIns: data.checkIns, groupMessages: data.groupMessages, groupMeetings: data.groupMeetings, donations: data.donations, plans: data.plans, registrations: data.registrations, tasks: data.tasks ?? [] },
  )
