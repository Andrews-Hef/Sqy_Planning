import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { colorOf, type ModuleId } from '../app/modules'
import { AccentZone } from '../components/ui/AccentZone'
import { Badge } from '../components/ui/Badge'
import { Card } from '../components/ui/Card'
import { DateTile } from '../components/ui/DateTile'
import { formatTimes } from '../lib/format'
import { ScheduleCard } from './ScheduleCard'
import { MyRegistration } from './SignUp'
import type { AgendaItem } from './useMyAgenda'

const MODULE: Record<AgendaItem['kind'], ModuleId> = { service: 'services', event: 'calendar', meeting: 'groups' }

/** One engagement, in the colour of where it comes from. */
export function AgendaItemCard({ item }: { item: AgendaItem }) {
  return <AccentZone color={colorOf(MODULE[item.kind])}>{content(item)}</AccentZone>
}

function content(item: AgendaItem) {
  if (item.kind === 'service') return <ScheduleCard item={item.service} />
  if (item.kind === 'event') {
    const { event, registration } = item
    return (
      <Dated start={event.start} title={event.title} lines={[formatTimes(event.start, event.durationMin), event.location]}>
        <MyRegistration event={event} registration={registration} />
      </Dated>
    )
  }
  const { meeting, group } = item
  return (
    <Dated start={meeting.start} title={group.name} lines={[`${meeting.startTime} – ${meeting.endTime}`, meeting.location]}>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {meeting.cancelled ? <Badge tone="red">Rencontre annulée</Badge> : <Badge tone={meeting.myAnswer === 'yes' ? 'green' : 'amber'}>{meeting.myAnswer === 'yes' ? 'Je viens' : 'Peut-être'}</Badge>}
        <Link to={`/portal/groups/${group.id}`} className="ml-auto font-semibold text-(--accent) hover:underline">
          Voir le groupe
        </Link>
      </div>
    </Dated>
  )
}

function Dated({ start, title, lines, children }: { start: string; title: string; lines: string[]; children: ReactNode }) {
  return (
    <Card className="p-4">
      <div className="flex gap-4">
        <DateTile date={start} size="lg" />
        <div className="min-w-0 flex-1 self-center">
          <h3 className="text-lg leading-snug font-semibold wrap-anywhere">{title}</h3>
          {lines.filter(Boolean).map((line) => (
            <p key={line} className="text-ink-soft wrap-anywhere">
              {line}
            </p>
          ))}
        </div>
      </div>
      <div className="mt-4 border-t border-line pt-3">{children}</div>
    </Card>
  )
}
