import { useAccess } from '../../app/useAccess'
import { CalendarDays, DoorOpen, Inbox, UserCheck, Users } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { cn } from '../../lib/format'

/** Switches between the calendar and the check-in station. */
export function CalendarTabs() {
  const { can } = useAccess()
  const attendance = can('attendance')
  const events = can('events')
  const tabs = [
    { to: '/calendar', label: 'Calendrier', icon: CalendarDays, end: true, shown: true },
    { to: '/calendar/check-in', label: 'Check-in', icon: UserCheck, end: false, shown: attendance },
    { to: '/calendar/headcounts', label: 'Comptages', icon: Users, end: false, shown: attendance },
    { to: '/calendar/resources', label: 'Salles et matériel', icon: DoorOpen, end: false, shown: events },
    { to: '/calendar/requests', label: 'Demandes', icon: Inbox, end: false, shown: events },
  ]
  return (
    <nav aria-label="Vues de l’agenda" className="mb-6 inline-flex max-w-full overflow-x-auto rounded-full bg-(--accent)/6 p-1.5 shadow-clay-in">
      {tabs.filter((t) => t.shown).map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.end}
          className={({ isActive }) =>
            cn(
              'inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold transition',
              isActive ? 'bg-(--accent) text-white shadow-clay-color' : 'text-ink-soft hover:text-ink',
            )
          }
        >
          <t.icon className="size-4" /> {t.label}
        </NavLink>
      ))}
    </nav>
  )
}
