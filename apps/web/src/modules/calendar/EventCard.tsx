import type { CalendarEvent } from '@rassemble/shared'
import { CalendarDays, Clock, MapPin } from 'lucide-react'
import type { ReactNode } from 'react'
import { Card } from '../../components/ui/Card'
import { addMinutes, formatLongDate, formatTime } from '../../lib/format'

interface Props {
  event: Pick<CalendarEvent, 'title' | 'start' | 'durationMin' | 'location' | 'description'>
  badge?: ReactNode
  /** Shown under the description. */
  details?: ReactNode
  /** Actions, at the bottom. */
  children?: ReactNode
}

/** An event, or one proposed by a member. */
export function EventCard({ event, badge, details, children }: Props) {
  return (
    <Card className="p-4">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl accent-fill text-white shadow-clay-color">
          <CalendarDays className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start gap-2">
            <h3 className="min-w-0 flex-1 font-semibold break-words">{event.title}</h3>
            {badge}
          </div>
          <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-ink-soft">
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3.5" /> {formatLongDate(event.start)}, {formatTime(event.start)}–{formatTime(addMinutes(event.start, event.durationMin))}
            </span>
            {event.location && (
              <span className="inline-flex min-w-0 items-center gap-1">
                <MapPin className="size-3.5 shrink-0" /> <span className="min-w-0 break-words">{event.location}</span>
              </span>
            )}
          </p>
          {event.description && <p className="mt-2 text-sm break-words whitespace-pre-line">{event.description}</p>}
          {details}
        </div>
      </div>
      {children && <div className="mt-4 border-t border-line pt-3">{children}</div>}
    </Card>
  )
}
