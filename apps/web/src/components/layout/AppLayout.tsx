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
    <AccentZone color={mod.color} className="flex h-full">
      {/* Past the modules, for keyboard users: only seen when it has the focus */}
      <button
        type="button"
        onClick={() => main.current?.focus()}
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-40 focus:rounded-full focus:bg-(--accent) focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Aller au contenu
      </button>

      {/* Desktop sidebar */}
      <div className="hidden lg:block">
        <Sidebar />
      </div>

      {/* Mobile drawer */}
      {mobileNav && <NavDrawer onClose={() => setMobileNav(false)} />}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-white/80 px-4 backdrop-blur sm:px-6">
          <IconButton className="lg:hidden" aria-label="Ouvrir la navigation" onClick={() => setMobileNav(true)}>
            <Menu className="size-5" />
          </IconButton>
          <div className="lg:hidden">
            <Logo />
          </div>

          <div className="hidden items-center gap-2 lg:flex">
            <span className="flex size-7 items-center justify-center rounded-lg bg-(--accent) text-white">
              <mod.icon className="size-4" />
            </span>
            <span className="font-semibold">{mod.label}</span>
          </div>

          <div className="ml-auto flex items-center gap-3">
            <Link
              to="/portal"
              className="inline-flex h-9 items-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-semibold text-ink shadow-sm transition hover:border-slate-300 hover:bg-slate-50"
            >
              <Smartphone className="size-4 text-(--accent)" />
              <span className="sr-only sm:not-sr-only">Portail membre</span>
            </Link>
            {me && <Avatar person={me} size="sm" />}
          </div>
        </header>

        <main ref={main} tabIndex={-1} className="flex-1 overflow-y-auto outline-none">
          <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
            <Outlet />
          </div>
        </main>
      </div>
    </AccentZone>
  )
}
