import { ArrowLeft, CalendarCheck, HandCoins, House, KeyRound, LogOut, Megaphone, MessagesSquare, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { colorOf, type ModuleId } from '../app/modules'
import { ChangePasswordModal } from '../auth/ChangePasswordModal'
import { Logo } from '../components/layout/Sidebar'
import { AccentZone } from '../components/ui/AccentZone'
import { Avatar } from '../components/ui/Avatar'
import { IconButton } from '../components/ui/Button'
import { accentStyle } from '../lib/accent'
import { cn, fullName } from '../lib/format'
import { usePageScroll } from '../lib/pageScroll'
import { usePageTitle } from '../lib/pageTitle'
import { useAppStore } from '../store/useAppStore'
import { useAuthStore, useIsAdmin } from '../store/useAuthStore'
import { useViewing } from '../store/useViewAsStore'
import { InstallHelp } from './InstallHelp'
import { MessagesEntry } from './messages/MessagesEntry'

const PORTAL_TABS: { to: string; label: string; icon: LucideIcon; end: boolean; module: ModuleId }[] = [
  { to: '/portal', label: 'Accueil', icon: House, end: true, module: 'home' },
  { to: '/portal/agenda', label: 'Mon agenda', icon: CalendarCheck, end: false, module: 'calendar' },
  { to: '/portal/news', label: 'Actualités', icon: Megaphone, end: false, module: 'announcements' },
  { to: '/portal/groups', label: 'Groupes', icon: MessagesSquare, end: false, module: 'groups' },
  { to: '/portal/give', label: 'Don', icon: HandCoins, end: false, module: 'giving' },
]

/** Pages opened from the home page, without a tab of their own but in the colour of their category. */
const PORTAL_PAGES: { to: string; label: string; module: ModuleId }[] = [
  { to: '/portal/forms', label: 'Formulaire', module: 'forms' },
  { to: '/portal/directory', label: 'Annuaire', module: 'people' },
  { to: '/portal/requests', label: 'Demandes', module: 'home' },
  { to: '/portal/messages', label: 'Messages', module: 'groups' },
]

/** Member-facing shell: phone-width column, tab bar at the bottom on mobile, on top on desktop. */
export function PortalLayout() {
  const { pathname } = useLocation()
  usePageScroll()
  const people = useAppStore((s) => s.people)
  const currentUserId = useAppStore((s) => s.currentUserId)
  const donationUrl = useAppStore((s) => s.organization.donationUrl)
  const isAdmin = useIsAdmin()
  const viewing = useViewing()
  const delegated = useAppStore((s) => s.permissions.length > 0)
  const logout = useAuthStore((s) => s.logout)
  const [changingPassword, setChangingPassword] = useState(false)
  const me = people.find((p) => p.id === currentUserId)
  // The Give tab only exists when a payment link is set.
  const tabs = donationUrl ? PORTAL_TABS : PORTAL_TABS.filter((t) => t.to !== '/portal/give')
  const tab = [...tabs].reverse().find((t) => (t.end ? pathname === t.to : pathname.startsWith(t.to))) ?? tabs[0]
  const page = PORTAL_PAGES.find((p) => pathname.startsWith(p.to)) ?? tab
  const color = colorOf(page.module)
  usePageTitle(page.label)

  return (
    <AccentZone color={color} className="min-h-full accent-page pb-[calc(7.5rem+env(safe-area-inset-bottom))] sm:pb-10">
      <header className="glass sticky top-[calc(0.5rem+max(var(--banner,0px),env(safe-area-inset-top)))] z-30 mx-2 mt-2 max-w-2xl rounded-3xl sm:mx-auto">
        <div className="mx-auto flex max-w-2xl items-center gap-2 px-3 py-2.5 sm:gap-3 sm:px-4">
          <Logo compact={isAdmin || delegated} />
          {(isAdmin || delegated) && (
            <Link to="/" className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-ink-soft hover:text-ink">
              <ArrowLeft className="size-3.5" /> {isAdmin ? 'Admin' : 'Gestion'}
            </Link>
          )}
          {me && (
            <div className={cn('flex min-w-0 items-center gap-2', !isAdmin && !delegated && 'ml-auto')}>
              <Avatar person={me} size="sm" />
              {/* No room beside the link to the administration */}
              {!isAdmin && !delegated && <span className="truncate text-sm font-semibold sm:hidden">{me.firstName}</span>}
              <span className="hidden max-w-32 truncate text-sm font-semibold sm:inline">{fullName(me)}</span>
            </div>
          )}
          <MessagesEntry />
          {/* Theirs, not ours to touch: the banner leaves this mode. */}
          {!viewing && (
            <>
              <IconButton onClick={() => setChangingPassword(true)} aria-label="Changer mon mot de passe" title="Changer mon mot de passe">
                <KeyRound className="size-4" />
              </IconButton>
              <ChangePasswordModal open={changingPassword} onClose={() => setChangingPassword(false)} />
              <IconButton onClick={logout} aria-label="Se déconnecter" title="Se déconnecter">
                <LogOut className="size-4" />
              </IconButton>
            </>
          )}
        </div>
        {/* Desktop tabs */}
        <nav aria-label="Portail" className="mx-auto hidden max-w-2xl gap-1 px-4 pb-2 sm:flex">
          {tabs.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.end}
              style={accentStyle(colorOf(t.module))}
              className={({ isActive }) =>
                cn(
                  'inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-sm font-semibold transition',
                  isActive ? 'accent-fill text-white shadow-clay-color' : 'text-ink-soft hover:bg-(--accent)/8 hover:text-ink',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <t.icon className={cn('size-4', !isActive && 'text-(--accent)')} /> {t.label}
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-6">
        <Outlet />
        {pathname === '/portal' && <InstallHelp />}
      </main>

      {/* Mobile tab bar */}
      <nav aria-label="Portail" className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-30 flex glass rounded-4xl p-1.5 sm:hidden">
        {tabs.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            style={accentStyle(colorOf(t.module))}
            className={({ isActive }) =>
              cn('flex flex-auto flex-col items-center gap-0.5 py-1 text-xs font-semibold whitespace-nowrap', isActive ? 'text-(--accent)' : 'text-ink-soft')
            }
          >
            {({ isActive }) => (
              <>
                <span className={cn('rounded-full px-4 py-1 transition', isActive ? 'accent-fill text-white shadow-clay-color' : 'text-(--accent)')}>
                  <t.icon className="size-5" />
                </span>
                {t.label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </AccentZone>
  )
}
