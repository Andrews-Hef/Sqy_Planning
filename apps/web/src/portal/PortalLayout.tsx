import { ArrowLeft, CalendarCheck, HandCoins, House, MessagesSquare } from 'lucide-react'
import type { CSSProperties } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { Logo } from '../components/layout/Sidebar'
import { Avatar } from '../components/ui/Avatar'
import { cn, fullName } from '../lib/format'
import { useAppStore } from '../store/useAppStore'

export const PORTAL_TABS = [
  { to: '/portal', label: 'Accueil', icon: House, color: '#2563eb', end: true },
  { to: '/portal/schedule', label: 'Planning', icon: CalendarCheck, color: '#16a34a', end: false },
  { to: '/portal/groups', label: 'Groupes', icon: MessagesSquare, color: '#7c3aed', end: false },
  { to: '/portal/give', label: 'Don', icon: HandCoins, color: '#ea580c', end: false },
]

/** Member-facing shell: phone-width column, tab bar at the bottom on mobile, on top on desktop. */
export function PortalLayout() {
  const { pathname } = useLocation()
  const people = useAppStore((s) => s.people)
  const currentUserId = useAppStore((s) => s.currentUserId)
  const setCurrentUser = useAppStore((s) => s.setCurrentUser)
  const me = people.find((p) => p.id === currentUserId) ?? people[0]
  const tab = [...PORTAL_TABS].reverse().find((t) => (t.end ? pathname === t.to : pathname.startsWith(t.to))) ?? PORTAL_TABS[0]

  return (
    <div className="min-h-full bg-linear-to-b from-amber-50/70 via-canvas to-sky-50/60 pb-24 sm:pb-10" style={{ '--accent': tab.color } as CSSProperties}>
      <header className="sticky top-0 z-30 border-b border-line bg-white/85 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          <Logo />
          <Link to="/" className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-ink-soft hover:text-ink">
            <ArrowLeft className="size-3.5" /> Admin
          </Link>
          {me && (
            <label className="flex items-center gap-2">
              <Avatar person={me} size="sm" />
              <span className="sr-only">Connecté en tant que</span>
              <select
                value={me.id}
                onChange={(e) => setCurrentUser(e.target.value)}
                className="max-w-32 truncate rounded-lg border-none bg-transparent text-sm font-semibold focus:outline-none"
                title="Démo : changer de membre"
              >
                {[...people]
                  .filter((p) => p.status !== 'inactif')
                  .sort((a, b) => a.firstName.localeCompare(b.firstName, 'fr'))
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {fullName(p)}
                    </option>
                  ))}
              </select>
            </label>
          )}
        </div>
        {/* Desktop tabs */}
        <nav aria-label="Portail" className="mx-auto hidden max-w-2xl gap-1 px-4 pb-2 sm:flex">
          {PORTAL_TABS.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.end}
              style={{ '--tab': t.color } as CSSProperties}
              className={({ isActive }) =>
                cn(
                  'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold transition',
                  isActive ? 'bg-(--tab) text-white' : 'text-ink-soft hover:bg-slate-100 hover:text-ink',
                )
              }
            >
              <t.icon className="size-4" /> {t.label}
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-6">
        <Outlet />
      </main>

      {/* Mobile tab bar */}
      <nav aria-label="Portail" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-white/95 backdrop-blur sm:hidden">
        {PORTAL_TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            style={{ '--tab': t.color } as CSSProperties}
            className={({ isActive }) =>
              cn('flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold', isActive ? 'text-(--tab)' : 'text-ink-soft')
            }
          >
            <t.icon className="size-5" />
            {t.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
