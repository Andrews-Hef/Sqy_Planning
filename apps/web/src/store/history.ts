import type { BootstrapData, HistoryData, HistoryScope } from '@rassemble/shared'
import { withMessageCount } from '../modules/groups/groupUtils'
import { byDate, byStart } from './slice'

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
      // The discussion replaces this group's preview and removes messages no longer present.
      groupMessages: part.groupMessages && (scope.startsWith('messages/') || scope.startsWith('groups/'))
        ? [...part.groupMessages, ...all.groupMessages.filter((m) => m.groupId !== scope.slice(scope.indexOf('/') + 1))]
        : all.groupMessages,
      groupMeetings: merged(part.groupMeetings, all.groupMeetings),
      donations: merged(part.donations, all.donations),
      events: part.events ? merged(part.events, all.events).sort(byStart) : all.events,
      unavailabilities: merged(part.unavailabilities, all.unavailabilities),
      plans: part.plans ? merged(part.plans, all.plans).sort(byDate) : all.plans,
      // A full list also drops tasks deleted elsewhere, even when it is empty.
      tasks: scope === 'tasks' && part.tasks ? part.tasks : all.tasks,
      announcements: part.announcements ?? all.announcements,
      // Same for the follow-ups of a pathway, or of a person.
      pathwayFollowUps: part.pathwayFollowUps
        ? [...part.pathwayFollowUps, ...all.pathwayFollowUps.filter((f) => scope !== `pathways/${f.pathwayId}` && scope !== `people/${f.personId}`)]
        : all.pathwayFollowUps,
      // A song deleted elsewhere loses its lyrics too.
      songLyrics: part.songLyrics ? merged(part.songLyrics, all.songLyrics.filter((l) => scope !== `songs/${l.id}`)) : all.songLyrics,
      pastoralNotes: part.pastoralNotes ?? all.pastoralNotes,
      // The event's full list replaces its previous one, even when everyone has cancelled.
      registrations: part.registrations && scope.startsWith('events/')
        ? [...part.registrations, ...all.registrations.filter((r) => r.eventId !== scope.slice('events/'.length))]
        : all.registrations,
      allocations: part.allocations && scope.startsWith('events/')
        ? [...part.allocations, ...all.allocations.filter((a) => a.eventId !== scope.slice('events/'.length))]
        : all.allocations,
    }),
    { checkIns: data.checkIns, groupMessages: data.groupMessages, groupMeetings: data.groupMeetings, donations: data.donations, plans: data.plans, registrations: data.registrations, events: data.events, unavailabilities: data.unavailabilities, tasks: data.tasks ?? [], announcements: data.announcements, pathwayFollowUps: data.pathwayFollowUps ?? [], songLyrics: data.songLyrics ?? [], pastoralNotes: data.pastoralNotes ?? [], allocations: data.allocations ?? [] },
  )

/** A full discussion can be newer than the count returned with the previews. */
export function pageData(data: BootstrapData, parts: ReadonlyMap<HistoryScope, Partial<HistoryData>>) {
  let messageCounts = data.messageCounts ?? []
  for (const [scope, part] of parts) {
    if (!part.groupMessages) continue
    const id = scope.slice(scope.indexOf('/') + 1)
    const adminPortal = scope.startsWith('messages/') && data.accounts?.length && data.groups.some((g) => g.id === id && g.memberIds.includes(data.currentUserId))
    if (scope.startsWith('groups/') || adminPortal) messageCounts = withMessageCount(messageCounts, id, part.groupMessages.length)
  }
  return { ...withHistory(data, parts), messageCounts }
}
