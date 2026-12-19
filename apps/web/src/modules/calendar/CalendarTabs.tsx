import { CalendarDays, UserCheck } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { cn } from '../../lib/format'

/** Switches between the calendar and the check-in station. */
export function CalendarTabs() {
  const tabs = [
    { to: '/calendar', label: 'Calendrier', icon: CalendarDays, end: true },
    { to: '/calendar/check-in', label: 'Check-in', icon: UserCheck, end: false },
  ]
  return (
    <nav aria-label="Vues de l’agenda" className="mb-6 inline-flex rounded-full border border-line bg-white p-1">
      {tabs.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.end}
          className={({ isActive }) =>
            cn(
              'inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold transition',
              isActive ? 'bg-(--accent) text-white shadow-sm' : 'text-ink-soft hover:text-ink',
            )
          }
        >
          <t.icon className="size-4" /> {t.label}
        </NavLink>
      ))}
    </nav>
  )
}
