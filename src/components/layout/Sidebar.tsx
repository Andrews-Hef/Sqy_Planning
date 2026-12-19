import { RotateCcw } from 'lucide-react'
import type { CSSProperties } from 'react'
import { NavLink } from 'react-router-dom'
import { MODULES } from '../../app/modules'
import { cn } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'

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
  const resetDemoData = useAppStore((s) => s.resetDemoData)

  const reset = () => {
    if (confirm('Réinitialiser toutes les données de démonstration ? Vos modifications seront perdues.')) resetDemoData()
  }

  return (
    <aside className="flex h-full w-64 flex-col border-r border-line bg-white/70 backdrop-blur">
      <div className="px-5 py-5">
        <Logo />
        <p className="mt-1 pl-[42px] text-xs text-ink-soft">Église Saint-Jean · Lyon</p>
      </div>

      <nav aria-label="Modules" className="flex-1 space-y-0.5 px-3">
        {MODULES.map((m) => (
          <NavLink
            key={m.id}
            to={m.path}
            end={m.path === '/'}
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
                {!m.ready && <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">Bientôt</span>}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-line p-3">
        <button
          type="button"
          onClick={reset}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs whitespace-nowrap font-medium text-ink-soft transition hover:bg-slate-100 hover:text-ink"
        >
          <RotateCcw className="size-3.5" />
          Réinitialiser les données démo
        </button>
      </div>
    </aside>
  )
}
