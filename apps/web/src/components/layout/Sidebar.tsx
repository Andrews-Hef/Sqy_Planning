import { KeyRound, LogOut, Smartphone } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { currentEntry, delegatedModules } from '../../app/delegations'
import { PERMISSION_LABELS } from '../../lib/permissions'
import { useIsAdmin } from '../../store/useAuthStore'
import { MODULES, SETTINGS, type ModuleDef } from '../../app/modules'
import { churchLabel, cn } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import { useAuthStore } from '../../store/useAuthStore'
import { ChangePasswordModal } from '../../auth/ChangePasswordModal'
import { Avatar } from '../ui/Avatar'

/** `onBoard`: on the dark navigation. */
export function Logo({ onBoard = false }: { onBoard?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span aria-hidden className={cn('grid size-8 place-items-center rounded-lg', onBoard ? 'bg-white' : 'bg-board')}>
        <span className={cn('grid h-5.5 w-4.5 place-items-center rounded-sm text-sm font-extrabold', onBoard ? 'bg-board text-white' : 'bg-white text-board')}>R</span>
      </span>
      <span className={cn('text-lg font-bold tracking-tight', onBoard ? 'text-white' : 'text-ink')}>Rassemble</span>
    </div>
  )
}

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const me = useAppStore((s) => s.people.find((p) => p.id === s.currentUserId))
  const organization = useAppStore((s) => s.organization)
  const full = useIsAdmin()
  const permissions = useAppStore((s) => s.permissions)
  const modules = full ? MODULES : delegatedModules(permissions, PERMISSION_LABELS)
  const { pathname } = useLocation()
  const current = currentEntry([...modules, SETTINGS].map((m) => m.path), pathname)
  const email = useAuthStore((s) => s.session?.user.email)
  const logout = useAuthStore((s) => s.logout)
  const [changingPassword, setChangingPassword] = useState(false)

  return (
    <aside className="flex h-full w-60 flex-col bg-board text-white [&_a]:outline-offset-[-2px] [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-white">
      <div className="px-5 py-5">
        <Logo onBoard />
        <p className="mt-1 truncate pl-[42px] text-xs text-board-soft" title={churchLabel(organization)}>
          {churchLabel(organization)}
        </p>
      </div>

      <nav aria-label="Modules" className="flex-1 space-y-0.5 overflow-y-auto px-3">
        {modules.map((m) => (
          <ModuleLink key={m.path} current={m.path === current} m={m} onNavigate={onNavigate} />
        ))}
        {full && <div className="mt-3 border-t border-white/15 pt-3">
          <ModuleLink current={SETTINGS.path === current} m={SETTINGS} onNavigate={onNavigate} />
        </div>}
      </nav>

      <Link to="/portal" className="mx-3 mb-3 hidden items-center gap-3 rounded-lg border border-white/25 px-3 py-2 text-sm font-medium transition hover:bg-white/10 lg:flex">
        <Smartphone className="size-4 text-board-soft" aria-hidden /> Portail membre
      </Link>

      <div className="flex items-center gap-2.5 border-t border-white/15 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {me && <Avatar person={me} size="sm" />}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{me ? `${me.firstName} ${me.lastName}` : email}</p>
          <p className="text-xs text-board-soft">{full ? 'Super-administrateur' : 'Responsable'}</p>
        </div>
        <button
          type="button"
          onClick={() => setChangingPassword(true)}
          aria-label="Changer mon mot de passe"
          title="Changer mon mot de passe"
          className="rounded-lg p-2 text-board-soft transition hover:bg-white/10 hover:text-white"
        >
          <KeyRound className="size-4" />
        </button>
        <button
          type="button"
          onClick={logout}
          aria-label="Se déconnecter"
          title="Se déconnecter"
          className="rounded-lg p-2 text-board-soft transition hover:bg-white/10 hover:text-white"
        >
          <LogOut className="size-4" />
        </button>
        <ChangePasswordModal open={changingPassword} onClose={() => setChangingPassword(false)} />
      </div>
    </aside>
  )
}

function ModuleLink({ m, onNavigate, current }: { m: ModuleDef; current: boolean; onNavigate?: () => void }) {
  // Show how many requests wait for a review.
  const pending = useAppStore((s) => {
    const requests = m.id === 'announcements' ? s.announcements : m.path === '/calendar' ? s.eventRequests : []
    return requests.filter((r) => r.status === 'pending').length
  })
  return (
    <Link
      to={m.path}
      aria-current={current ? 'page' : undefined}
      onClick={onNavigate}
      className={cn(
        'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition',
        current ? 'bg-white text-board' : 'text-board-soft hover:bg-white/10 hover:text-white',
      )}
    >
      <m.icon className="size-4.5 shrink-0" aria-hidden />
      <span className="flex-1">{m.label}</span>
      {pending > 0 && (
        <span className="rounded-md bg-amber-300 px-1.5 py-0.5 text-xs font-bold text-board tabular-nums">
          {pending}
          <span className="sr-only"> demande{pending > 1 && 's'} à traiter</span>
        </span>
      )}
      {!m.ready && <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">Bientôt</span>}
    </Link>
  )
}
