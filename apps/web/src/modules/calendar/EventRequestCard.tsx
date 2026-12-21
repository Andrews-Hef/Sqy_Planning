import type { EventRequest } from '@rassemble/shared'
import type { ReactNode } from 'react'
import { RejectionReason, RequestStatusBadge } from '../../components/requests/RequestStatus'
import { formatLongDate, formatTime } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import { EventCard } from './EventCard'

/** An event proposed by a member: what was asked, and what became of it. */
export function EventRequestCard({ request, meta, children }: { request: EventRequest; meta?: ReactNode; children?: ReactNode }) {
  const room = useAppStore((s) => s.resources.find((r) => r.id === request.roomId))
  const event = useAppStore((s) => s.events.find((e) => e.id === request.eventId))
  return (
    <EventCard
      event={request}
      badge={<RequestStatusBadge status={request.status} />}
      details={
        <div className="mt-2 space-y-1 text-sm text-ink-soft">
          {room && <p>Salle souhaitée : {room.name}</p>}
          {request.status === 'accepted' && (
            <p>{event ? `Dans l’agenda : « ${event.title} », ${formatLongDate(event.start)} à ${formatTime(event.start)}` : 'L’événement n’est plus dans l’agenda.'}</p>
          )}
          {meta && <p className="text-xs">{meta}</p>}
          <RejectionReason request={request} />
        </div>
      }
    >
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </EventCard>
  )
}
