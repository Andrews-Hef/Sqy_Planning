import { Menu, Smartphone } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { moduleForPath } from '../../app/modules'
import { usePageScroll } from '../../lib/pageScroll'
import { usePageTitle } from '../../lib/pageTitle'
import { useAppStore } from '../../store/useAppStore'
import { AccentZone } from '../ui/AccentZone'
import { Avatar } from '../ui/Avatar'
import { IconButton } from '../ui/Button'
import { NavDrawer } from './NavDrawer'
import { Logo, Sidebar } from './Sidebar'

/** Admin shell: sidebar + top bar. Sets --accent from the active module. */
export function AppLayout() {
  const { pathname } = useLocation()
  const mod = moduleForPath(pathname)
  const [mobileNav, setMobileNav] = useState(false)
  const main = useRef<HTMLElement>(null)
  usePageScroll(main)
  usePageTitle(mod.label)
  const me = useAppStore((s) => s.people.find((p) => p.id === s.currentUserId))

  return (
    <AccentZone color={mod.color} className="flex h-full accent-page">
      {/* Past the modules, for keyboard users: only seen when it has the focus */}
      <button
        type="button"
        onClick={() => main.current?.focus()}
        className="sr-only focus:not-sr-only focus:fixed focus:top-[calc(0.75rem+var(--banner,0px))] focus:left-3 focus:z-40 focus:rounded-full focus:accent-fill focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Aller au contenu
      </button>

      {/* Desktop sidebar */}
      <div className="hidden p-3 pr-0 lg:block">
        <Sidebar />
      </div>

      {/* Mobile drawer */}
      {mobileNav && <NavDrawer onClose={() => setMobileNav(false)} />}

      <div className="relative flex min-w-0 flex-1 flex-col">
        <header className="glass absolute inset-x-2 top-2 z-30 flex h-14 items-center gap-3 rounded-3xl px-3 lg:hidden">
          <IconButton aria-label="Ouvrir la navigation" onClick={() => setMobileNav(true)}>
            <Menu className="size-5" />
          </IconButton>
          <Logo />

          <div className="ml-auto flex items-center gap-3">
            <Link
              to="/portal"
              className="inline-flex h-9 items-center gap-2 rounded-2xl bg-white px-3 text-sm font-semibold text-ink shadow-clay-sm transition hover:text-(--accent)"
            >
              <Smartphone className="size-4 text-(--accent)" />
              <span className="sr-only sm:not-sr-only">Portail membre</span>
            </Link>
            {me && <Avatar person={me} size="sm" />}
          </div>
        </header>

        <main ref={main} tabIndex={-1} className="flex-1 scroll-pt-20 overflow-y-auto pt-14 outline-none lg:scroll-pt-0 lg:pt-0">
          <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
            <Outlet />
          </div>
        </main>
      </div>
    </AccentZone>
  )
}
