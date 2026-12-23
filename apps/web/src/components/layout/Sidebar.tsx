import { KeyRound, LogOut } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { NavLink } from 'react-router-dom'
import { delegatedModules } from '../../app/delegations'
import { PERMISSION_LABELS } from '../../lib/permissions'
import { useIsAdmin } from '../../store/useAuthStore'
import { MODULES, SETTINGS, type ModuleDef } from '../../app/modules'
import { churchLabel, cn } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import { useAuthStore } from '../../store/useAuthStore'
import { ChangePasswordModal } from '../../auth/ChangePasswordModal'
import { Avatar } from '../ui/Avatar'

export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex size-8 items-center justify-center rounded-xl bg-linear-to-br from-blue-500 via-violet-500 to-orange-400 text-sm font-black text-white shadow-sm">
        R
      </span>
      <span className="text-lg font-bold tracking-tight text-ink">Rassemble</span>
    </div>
  )
}

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const me = useAppStore((s) => s.people.find((p) => p.id === s.currentUserId))
  const organization = useAppStore((s) => s.organization)
  const full = useIsAdmin()
  const permissions = useAppStore((s) => s.permissions)
  const modules = full ? MODULES : delegatedModules(permissions, PERMISSION_LABELS)
  const email = useAuthStore((s) => s.session?.user.email)
  const logout = useAuthStore((s) => s.logout)
  const [changingPassword, setChangingPassword] = useState(false)

  return (
    <aside className="flex h-full w-64 flex-col border-r border-line bg-white/70 backdrop-blur">
      <div className="px-5 py-5">
        <Logo />
        <p className="mt-1 truncate pl-[42px] text-xs text-ink-soft" title={churchLabel(organization)}>
          {churchLabel(organization)}
        </p>
      </div>

      <nav aria-label="Modules" className="flex-1 space-y-0.5 overflow-y-auto px-3">
        {modules.map((m) => (
          <ModuleLink key={m.path} exact={!full} m={m} onNavigate={onNavigate} />
        ))}
        {full && <div className="mt-3 border-t border-line pt-3">
          <ModuleLink m={SETTINGS} onNavigate={onNavigate} />
        </div>}
      </nav>

      <div className="flex items-center gap-2.5 border-t border-line p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {me && <Avatar person={me} size="sm" />}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{me ? `${me.firstName} ${me.lastName}` : email}</p>
          <p className="text-xs text-ink-soft">{full ? 'Super administrateur' : 'Responsable'}</p>
        </div>
        <button
          type="button"
          onClick={() => setChangingPassword(true)}
          aria-label="Changer mon mot de passe"
          title="Changer mon mot de passe"
          className="rounded-lg p-2 text-ink-soft transition hover:bg-slate-100 hover:text-ink"
        >
          <KeyRound className="size-4" />
        </button>
        <button
          type="button"
          onClick={logout}
          aria-label="Se déconnecter"
          title="Se déconnecter"
          className="rounded-lg p-2 text-ink-soft transition hover:bg-slate-100 hover:text-ink"
        >
          <LogOut className="size-4" />
        </button>
        <ChangePasswordModal open={changingPassword} onClose={() => setChangingPassword(false)} />
      </div>
    </aside>
  )
}

function ModuleLink({ m, onNavigate, exact }: { m: ModuleDef; exact?: boolean; onNavigate?: () => void }) {
  // Show how many requests wait for a review.
  const pending = useAppStore((s) => {
    const requests = m.id === 'announcements' ? s.announcements : m.path === '/calendar' ? s.eventRequests : []
    return requests.filter((r) => r.status === 'pending').length
  })
  return (
    <NavLink
      to={m.path}
      end={exact || m.path === '/'}
      onClick={onNavigate}
      style={{ '--mod': m.color } as CSSProperties}
      className={({ isActive }) =>
        cn(
          'group flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition',
          isActive ? 'bg-(--mod)/10 text-ink' : 'text-ink-soft hover:bg-slate-100 hover:text-ink',
        )
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={cn(
              'flex size-7 items-center justify-center rounded-lg transition',
              isActive ? 'bg-(--mod) text-white' : 'bg-(--mod)/10 text-(--mod)',
            )}
          >
            <m.icon className="size-4" />
          </span>
          <span className="flex-1">{m.label}</span>
          {pending > 0 && (
            <span className="rounded-full bg-(--mod) px-1.5 py-0.5 text-[11px] font-bold text-white tabular-nums">
              {pending}
              <span className="sr-only"> demande{pending > 1 && 's'} à traiter</span>
            </span>
          )}
          {!m.ready && <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">Bientôt</span>}
        </>
      )}
    </NavLink>
  )
}
