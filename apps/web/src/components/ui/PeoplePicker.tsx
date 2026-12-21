import { Check, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { cn, fullName, normalize } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import { Avatar } from './Avatar'
import { Button } from './Button'
import { Input } from './Field'

interface Props {
  /** People who can't be picked (already members…). */
  excludeIds?: string[]
  confirmLabel?: string
  /** One person only: picking someone else replaces the choice. */
  single?: boolean
  /** Also offer people whose status is « inactif ». */
  includeInactive?: boolean
  onConfirm: (personIds: string[]) => void
  onCancel: () => void
}

/** Searchable list of people, used inside a Modal. */
export function PeoplePicker({ excludeIds = [], confirmLabel = 'Ajouter', single = false, includeInactive = false, onConfirm, onCancel }: Props) {
  const people = useAppStore((s) => s.people)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string[]>([])

  const candidates = useMemo(() => {
    const excluded = new Set(excludeIds)
    const q = normalize(query.trim())
    return people
      .filter((p) => !excluded.has(p.id) && (includeInactive || p.status !== 'inactif'))
      .filter((p) => !q || normalize(fullName(p)).includes(q))
      .sort((a, b) => a.lastName.localeCompare(b.lastName, 'fr'))
  }, [people, excludeIds, includeInactive, query])

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : single ? [id] : [...s, id]))

  return (
    <div>
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
        <Input autoFocus type="search" aria-label="Rechercher" placeholder="Rechercher une personne…" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" />
      </div>
      <ul className="-mx-2 max-h-80 overflow-y-auto" role="listbox" aria-multiselectable={!single}>
        {candidates.map((p) => {
          const on = selected.includes(p.id)
          return (
            <li key={p.id} role="option" aria-selected={on}>
              <button
                type="button"
                onClick={() => toggle(p.id)}
                className={cn('flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition hover:bg-(--accent)/6', on && 'bg-(--accent)/8')}
              >
                <Avatar person={p} size="sm" />
                <span className="flex-1 text-sm font-medium">{fullName(p)}</span>
                <span
                  className={cn(
                    'flex size-5 items-center justify-center rounded-md border transition',
                    on ? 'border-(--accent) bg-(--accent) text-white' : 'border-line bg-white',
                  )}
                >
                  {on && <Check className="size-3.5" />}
                </span>
              </button>
            </li>
          )
        })}
        {candidates.length === 0 && <li className="px-2 py-6 text-center text-sm text-ink-soft">Aucune personne disponible</li>}
      </ul>
      <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-4">
        <span className="text-sm text-ink-soft">{selected.length} sélectionné(s)</span>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onCancel}>
            Annuler
          </Button>
          <Button disabled={selected.length === 0} onClick={() => onConfirm(selected)}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
