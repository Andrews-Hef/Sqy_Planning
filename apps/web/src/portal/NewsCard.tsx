import type { Announcement } from '@rassemble/shared'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { colorOf, moduleById, type ModuleId } from '../app/modules'
import { AccentZone } from '../components/ui/AccentZone'
import { Card } from '../components/ui/Card'
import { DateTile } from '../components/ui/DateTile'
import { addMinutes, formatTime } from '../lib/format'
import { eventLine } from '../modules/announcements/announcementUtils'
import { NewsBadge } from '../modules/announcements/NewsBadge'
import type { CalendarEntry } from '../modules/calendar/calendarUtils'

const SHOWN = 3

/** What is going on in the church, in a single card: the announcements of the day, then the next dates. */
export function NewsCard({ announcements, events }: { announcements: Announcement[]; events: CalendarEntry[] }) {
  return (
    <section>
      <h2 className="mb-3 text-lg font-bold">En ce moment</h2>
      <Card className="divide-y divide-line">
        <Part
          module="announcements"
          title="Annonces"
          link="/portal/announcements"
          linkLabel="Toutes les annonces"
        >
          {announcements.length === 0 ? (
            <p className="text-sm text-ink-soft">Aucune annonce en ce moment.</p>
          ) : (
            <ul className="space-y-4">
              {announcements.slice(0, SHOWN).map((a) => (
                <li key={a.id}>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h4 className="font-semibold wrap-anywhere">{a.title}</h4>
                    <NewsBadge announcement={a} />
                  </div>
                  {eventLine(a) && <p className="text-sm font-medium text-(--accent) wrap-anywhere">{eventLine(a)}</p>}
                  <p className="line-clamp-2 text-sm text-ink-soft wrap-anywhere">{a.body}</p>
                </li>
              ))}
            </ul>
          )}
        </Part>
        <Part module="calendar" title="Agenda" link="/portal/events" linkLabel="Tous les événements">
          {events.length === 0 ? (
            <p className="text-sm text-ink-soft">Aucun événement à venir.</p>
          ) : (
            <ul className="space-y-3">
              {events.slice(0, SHOWN).map((e) => (
                <li key={e.id} className="flex gap-4">
                  <DateTile date={e.start} />
                  <div className="min-w-0 flex-1 self-center wrap-anywhere">
                    <h4 className="font-semibold">{e.title}</h4>
                    <p className="text-sm text-ink-soft">
                      De {formatTime(e.start)} à {formatTime(addMinutes(e.start, e.durationMin))}
                    </p>
                    {e.location && <p className="text-sm text-ink-soft">{e.location}</p>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Part>
      </Card>
    </section>
  )
}

/** One half of the card, in the colour of its category. */
function Part({ module, title, link, linkLabel, children }: { module: ModuleId; title: string; link: string; linkLabel: string; children: ReactNode }) {
  const Icon = moduleById(module).icon
  return (
    <AccentZone color={colorOf(module)}>
      <div className="p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h3 className="flex items-center gap-2 font-bold">
            <Icon aria-hidden className="size-4.5 text-(--accent)" />
            {title}
          </h3>
          <Link to={link} className="text-sm font-semibold text-(--accent) hover:underline">
            {linkLabel}
          </Link>
        </div>
        {children}
      </div>
    </AccentZone>
  )
}
