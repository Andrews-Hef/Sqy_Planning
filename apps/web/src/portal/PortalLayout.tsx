import { ArrowLeft, CalendarCheck, HandCoins, House, KeyRound, LogOut, MessagesSquare, Ticket } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { BRAND } from '../app/modules'
import { ChangePasswordModal } from '../auth/ChangePasswordModal'
import { Logo } from '../components/layout/Sidebar'
import { AccentZone } from '../components/ui/AccentZone'
import { Avatar } from '../components/ui/Avatar'
import { IconButton } from '../components/ui/Button'
import { cn, fullName } from '../lib/format'
import { usePageScroll } from '../lib/pageScroll'
import { usePageTitle } from '../lib/pageTitle'
import { useAppStore } from '../store/useAppStore'
import { useAuthStore, useIsAdmin } from '../store/useAuthStore'
import { InstallHelp } from './InstallHelp'

const PORTAL_TABS = [
  { to: '/portal', label: 'Accueil', icon: House, end: true },
  { to: '/portal/schedule', label: 'Planning', icon: CalendarCheck, end: false },
  { to: '/portal/events', label: 'Événements', icon: Ticket, end: false },
  { to: '/portal/groups', label: 'Groupes', icon: MessagesSquare, end: false },
  { to: '/portal/give', label: 'Don', icon: HandCoins, end: false },
]

/** Member-facing shell: phone-width column, tab bar at the bottom on mobile, on top on desktop. */
export function PortalLayout() {
  const { pathname } = useLocation()
  usePageScroll()
  const people = useAppStore((s) => s.people)
  const currentUserId = useAppStore((s) => s.currentUserId)
  const donationUrl = useAppStore((s) => s.organization.donationUrl)
  const isAdmin = useIsAdmin()
  const delegated = useAppStore((s) => s.permissions.length > 0)
  const logout = useAuthStore((s) => s.logout)
  const [changingPassword, setChangingPassword] = useState(false)
  const me = people.find((p) => p.id === currentUserId)
  // The Give tab only exists when a payment link is set.
  const tabs = donationUrl ? PORTAL_TABS : PORTAL_TABS.filter((t) => t.to !== '/portal/give')
  const tab = [...tabs].reverse().find((t) => (t.end ? pathname === t.to : pathname.startsWith(t.to))) ?? tabs[0]
  // Announcements are opened from the home page, without a tab of their own.
  usePageTitle(pathname === '/portal/announcements' ? 'Annonces' : tab.label)

  return (
    <AccentZone color={BRAND} className="min-h-full pb-[calc(6rem+env(safe-area-inset-bottom))] sm:pb-10">
      <header className="sticky top-0 z-30 border-b border-line bg-white pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-2xl items-center gap-2 px-4 sm:gap-3 py-3">
          <Logo />
          {(isAdmin || delegated) && (
            <Link to="/" className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-ink-soft hover:text-ink">
              <ArrowLeft className="size-3.5" /> {isAdmin ? 'Admin' : 'Gestion'}
            </Link>
          )}
          {me && (
            <div className={cn('flex min-w-0 items-center gap-2', !isAdmin && !delegated && 'ml-auto')}>
              <Avatar person={me} size="sm" />
              <span className="truncate text-sm font-semibold sm:hidden">{me.firstName}</span>
              <span className="hidden max-w-32 truncate text-sm font-semibold sm:inline">{fullName(me)}</span>
            </div>
          )}
          <IconButton onClick={() => setChangingPassword(true)} aria-label="Changer mon mot de passe" title="Changer mon mot de passe">
            <KeyRound className="size-4" />
          </IconButton>
          <ChangePasswordModal open={changingPassword} onClose={() => setChangingPassword(false)} />
          <IconButton onClick={logout} aria-label="Se déconnecter" title="Se déconnecter">
            <LogOut className="size-4" />
          </IconButton>
        </div>
        {/* Desktop tabs */}
        <nav aria-label="Portail" className="mx-auto hidden max-w-2xl gap-1 px-4 pb-2 sm:flex">
          {tabs.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.end}
              className={({ isActive }) =>
                cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition',
                  isActive ? 'bg-(--accent) text-white' : 'text-ink-soft hover:bg-slate-100 hover:text-ink',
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
        {pathname === '/portal' && <InstallHelp />}
      </main>

      {/* Mobile tab bar */}
      <nav aria-label="Portail" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-white pb-[env(safe-area-inset-bottom)] sm:hidden">
        {tabs.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            className={({ isActive }) =>
              cn('flex flex-1 flex-col items-center gap-0.5 py-2.5 text-xs font-semibold', isActive ? 'text-(--accent)' : 'text-ink-soft')
            }
          >
            <t.icon className="size-5" />
            {t.label}
          </NavLink>
        ))}
      </nav>
    </AccentZone>
  )
}
