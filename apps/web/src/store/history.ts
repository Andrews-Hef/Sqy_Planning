import type { HistoryData } from '@rassemble/shared'
import { byDate } from './slice'

/** The rows read, then those already there that were not read: a check-in still being sent stays on screen. */
const merged = <T extends { id: string }>(read: T[] | undefined, there: T[]): T[] => {
  if (!read) return there
  const ids = new Set(read.map((x) => x.id))
  return [...read, ...there.filter((x) => !ids.has(x.id))]
}

/** `data` completed with parts of the history. A row read replaces the one already there. */
export const withHistory = (data: HistoryData, parts: Partial<HistoryData>[]): HistoryData =>
  parts.reduce<HistoryData>(
    (all, part) => ({
      checkIns: merged(part.checkIns, all.checkIns),
      groupMessages: merged(part.groupMessages, all.groupMessages),
      groupMeetings: merged(part.groupMeetings, all.groupMeetings),
      donations: merged(part.donations, all.donations),
      plans: part.plans ? merged(part.plans, all.plans).sort(byDate) : all.plans,
    }),
    { checkIns: data.checkIns, groupMessages: data.groupMessages, groupMeetings: data.groupMeetings, donations: data.donations, plans: data.plans },
  )
