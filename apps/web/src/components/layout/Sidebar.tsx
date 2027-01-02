import { KeyRound, LogOut, Smartphone } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { currentEntry, delegatedModules } from '../../app/delegations'
import { PERMISSION_LABELS } from '../../lib/permissions'
import { BRAND, MODULES, SETTINGS, type ModuleDef } from '../../app/modules'
import { accentStyle } from '../../lib/accent'
import { churchLabel, cn } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import { useAuthStore, useCurrentUser, useIsAdmin } from '../../store/useAuthStore'
import { useViewing } from '../../store/useViewAsStore'
import { ChangePasswordModal } from '../../auth/ChangePasswordModal'
import { Avatar } from '../ui/Avatar'

/** `compact`: the sign alone on the narrowest screens, to leave room for what is beside it. */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      {/* The logo keeps its colour in every category */}
      <span aria-hidden style={accentStyle(BRAND)} className="grid size-8 place-items-center rounded-xl accent-fill shadow-clay-color">
        <span className="grid h-5.5 w-4.5 place-items-center rounded-md bg-white text-sm font-extrabold text-brand">R</span>
      </span>
      <span className={cn('text-lg font-bold tracking-tight text-ink', compact && 'max-[25rem]:sr-only')}>Rassemble</span>
    </div>
  )
}

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const me = useAppStore((s) => s.people.find((p) => p.id === s.currentUserId))
  const organization = useAppStore((s) => s.organization)
  const full = useIsAdmin()
  const permissions = useAppStore((s) => s.permissions)
  const modules = full ? MODULES.filter((m) => m.id !== 'giving' || permissions.includes('giving')) : delegatedModules(permissions, PERMISSION_LABELS)
  const { pathname } = useLocation()
  const current = currentEntry([...modules, SETTINGS].map((m) => m.path), pathname)
  const email = useCurrentUser()?.email
  const viewing = useViewing()
  const logout = useAuthStore((s) => s.logout)
  const [changingPassword, setChangingPassword] = useState(false)

  return (
    <aside className="flex h-full w-60 flex-col glass rounded-r-4xl lg:rounded-4xl [&_:focus-visible]:outline-2 [&_:focus-visible]:-outline-offset-2 [&_:focus-visible]:outline-(--accent)">
      <div className="px-5 py-5">
        <Logo />
        <p className="mt-1 truncate pl-[42px] text-xs text-ink-soft" title={churchLabel(organization)}>
          {churchLabel(organization)}
        </p>
      </div>

      <nav aria-label="Modules" className="flex-1 space-y-1 overflow-y-auto px-3 py-1">
        {modules.map((m) => (
          <ModuleLink key={m.path} current={m.path === current} m={m} onNavigate={onNavigate} />
        ))}
        {full && <div className="mt-3 border-t border-ink/10 pt-3">
          <ModuleLink current={SETTINGS.path === current} m={SETTINGS} onNavigate={onNavigate} />
        </div>}
      </nav>

      <Link to="/portal" className="mx-3 mb-3 hidden items-center gap-3 rounded-2xl bg-white px-3 py-2.5 text-sm font-semibold shadow-clay-sm transition hover:text-(--accent) lg:flex">
        <Smartphone className="size-4 text-ink-soft" aria-hidden /> Portail membre
      </Link>

      <div className="flex items-center gap-2.5 border-t border-ink/10 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {me && <Avatar person={me} size="sm" />}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{me ? `${me.firstName} ${me.lastName}` : email}</p>
          <p className="text-xs text-ink-soft">{full ? 'Super-administrateur' : 'Responsable'}</p>
        </div>
        {/* Theirs, not ours to touch: the banner leaves this mode. */}
        {!viewing && (
          <>
            <button
              type="button"
              onClick={() => setChangingPassword(true)}
              aria-label="Changer mon mot de passe"
              title="Changer mon mot de passe"
              className="rounded-lg p-2 text-ink-soft transition hover:bg-white/60 hover:text-ink"
            >
              <KeyRound className="size-4" />
            </button>
            <button
              type="button"
              onClick={logout}
              aria-label="Se déconnecter"
              title="Se déconnecter"
              className="rounded-lg p-2 text-ink-soft transition hover:bg-white/60 hover:text-ink"
            >
              <LogOut className="size-4" />
            </button>
            <ChangePasswordModal open={changingPassword} onClose={() => setChangingPassword(false)} />
          </>
        )}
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
      style={accentStyle(m.color)}
      className={cn(
        'flex items-center gap-3 rounded-2xl px-2.5 py-1.5 text-sm font-medium transition',
        current ? 'accent-fill font-semibold text-white shadow-clay-color [&:focus-visible]:outline-white' : 'text-ink-soft hover:bg-white/60 hover:text-ink',
      )}
    >
      <span aria-hidden className={cn('grid size-8 shrink-0 place-items-center rounded-xl text-white', current ? 'bg-white/20' : 'accent-fill shadow-clay-dot')}>
        <m.icon className="size-4.5" />
      </span>
      <span className="flex-1">{m.label}</span>
      {pending > 0 && (
        <span className="rounded-full bg-amber-300 px-2 py-0.5 text-xs font-bold text-ink tabular-nums">
          {pending}
          <span className="sr-only"> demande{pending > 1 && 's'} à traiter</span>
        </span>
      )}
      {!m.ready && <span className="rounded-full bg-(--accent)/8 px-1.5 py-0.5 text-[10px] font-semibold text-ink-soft">Bientôt</span>}
    </Link>
  )
}
