import type { CalendarEvent, Group, GroupMeeting, Registration } from '@rassemble/shared'
import { useMemo } from 'react'
import { isUpcoming } from '../lib/format'
import { useAppStore } from '../store/useAppStore'
import { useMySchedule, type MyAssignment } from './useMySchedule'

/** Something I said I would come to. */
export type AgendaItem = { id: string; start: string } & (
  | { kind: 'service'; service: MyAssignment }
  | { kind: 'event'; event: CalendarEvent; registration: Registration }
  | { kind: 'meeting'; meeting: GroupMeeting; group: Group }
)

interface Source {
  services: MyAssignment[]
  events: CalendarEvent[]
  registrations: Registration[]
  meetings: GroupMeeting[]
  groups: Group[]
  me: string
}

/** The services accepted, the events signed up for and the group meetings answered, in order. */
export function agendaItems({ services, events, registrations, meetings, groups, me }: Source): AgendaItem[] {
  const mine = new Map(registrations.filter((r) => r.personId === me).map((r) => [r.eventId, r]))
  const groupOf = new Map(groups.map((g) => [g.id, g]))
  return [
    ...services.filter((s) => s.assignment.status === 'confirmed').map((service): AgendaItem => ({ kind: 'service', id: service.assignment.id, start: service.plan.date, service })),
    ...events.flatMap((event): AgendaItem[] => {
      const registration = mine.get(event.id)
      return registration ? [{ kind: 'event', id: registration.id, start: event.start, event, registration }] : []
    }),
    // A meeting called off stays: whoever said they would come has to know.
    ...meetings.flatMap((meeting): AgendaItem[] => {
      const group = groupOf.get(meeting.groupId)
      return group && (meeting.myAnswer === 'yes' || meeting.myAnswer === 'maybe') ? [{ kind: 'meeting', id: meeting.id, start: meeting.start, meeting, group }] : []
    }),
  ]
    .filter((item) => isUpcoming(item.start))
    .sort((a, b) => a.start.localeCompare(b.start))
}

export function useMyAgenda() {
  const schedule = useMySchedule()
  const events = useAppStore((s) => s.events)
  const registrations = useAppStore((s) => s.registrations)
  const meetings = useAppStore((s) => s.groupMeetings)
  const groups = useAppStore((s) => s.groups)
  const me = useAppStore((s) => s.currentUserId)
  const { upcoming, past } = schedule
  const items = useMemo(() => agendaItems({ services: upcoming, events, registrations, meetings, groups, me }), [upcoming, events, registrations, meetings, groups, me])
  return {
    items,
    /** Services still waiting for my answer. */
    toAnswer: upcoming.filter((x) => x.assignment.status === 'pending'),
    declined: upcoming.filter((x) => x.assignment.status === 'declined'),
    served: past,
  }
}
