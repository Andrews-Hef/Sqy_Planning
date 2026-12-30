import { useAccess } from '../../app/useAccess'
import { CalendarDays, Grid3x3, Music, Settings2 } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { cn } from '../../lib/format'

const LINKS = [
  { to: '/services', label: 'Plans', icon: CalendarDays, end: true, permission: 'planning' },
  { to: '/services/grid', label: 'Grille', icon: Grid3x3, end: false, permission: 'planning' },
  { to: '/services/songs', label: 'Chants', icon: Music, end: false, permission: 'songs' },
  { to: '/services/setup', label: 'Équipes et types', icon: Settings2, end: false, permission: 'teams' },
] as const

/** Sub-navigation of the Services module, shown at the top of its pages. */
export function ServicesNav() {
  const { can } = useAccess()
  return (
    <nav aria-label="Célébrations" className="mb-6 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line">
      {LINKS.filter(({ permission }) => can(permission)).map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            cn(
              '-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-semibold transition',
              isActive ? 'border-(--accent) text-ink' : 'border-transparent text-ink-soft hover:text-ink',
            )
          }
        >
          <Icon className="size-4" /> {label}
        </NavLink>
      ))}
    </nav>
  )
}
