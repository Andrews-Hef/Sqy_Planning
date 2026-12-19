import { ArrowDown, ArrowUp, FileText, Heading, Music, Pencil, Plus, Trash2, Video } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Avatar } from '../../components/ui/Avatar'
import { Button, IconButton } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Field, Input, Select, Textarea } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { addMinutes, cn, formatDuration, formatTime, fullName } from '../../lib/format'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import type { Plan, PlanItem, PlanItemKind } from '@rassemble/shared'
import { itemOffsets, totalDuration } from './planUtils'

const KIND_META: Record<PlanItemKind, { label: string; icon: typeof Music; className: string }> = {
  header: { label: 'Section', icon: Heading, className: 'bg-slate-100 text-slate-600' },
  song: { label: 'Chant', icon: Music, className: 'bg-violet-50 text-violet-600' },
  item: { label: 'Élément', icon: FileText, className: 'bg-blue-50 text-blue-600' },
  media: { label: 'Média', icon: Video, className: 'bg-orange-50 text-orange-600' },
}

/** Minute-by-minute run sheet: computed start times, reorder, edit, add. */
export function OrderOfService({ plan }: { plan: Plan }) {
  const movePlanItem = useAppStore((s) => s.movePlanItem)
  const removePlanItem = useAppStore((s) => s.removePlanItem)
  const addPlanItem = useAppStore((s) => s.addPlanItem)
  const peopleById = usePeopleById()
  const [editing, setEditing] = useState<PlanItem | null>(null)

  const offsets = itemOffsets(plan)
  const total = totalDuration(plan)

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
        <div>
          <h2 className="font-semibold">Déroulé</h2>
          <p className="text-sm text-ink-soft">
            {formatTime(plan.date)} → {formatTime(addMinutes(plan.date, total))} · durée totale {formatDuration(total)}
          </p>
        </div>
      </div>

      <ol>
        {plan.items.map((it, i) => {
          const meta = KIND_META[it.kind]
          const person = it.personId ? peopleById.get(it.personId) : undefined
          const actions = (
            <div className="flex shrink-0 items-center opacity-60 transition group-hover:opacity-100 group-focus-within:opacity-100">
              <IconButton aria-label="Monter" disabled={i === 0} onClick={() => movePlanItem(plan.id, it.id, -1)}>
                <ArrowUp className="size-4" />
              </IconButton>
              <IconButton aria-label="Descendre" disabled={i === plan.items.length - 1} onClick={() => movePlanItem(plan.id, it.id, 1)}>
                <ArrowDown className="size-4" />
              </IconButton>
              <IconButton aria-label="Modifier" onClick={() => setEditing(it)}>
                <Pencil className="size-4" />
              </IconButton>
              <IconButton aria-label="Supprimer" className="hover:text-red-600" onClick={() => removePlanItem(plan.id, it.id)}>
                <Trash2 className="size-4" />
              </IconButton>
            </div>
          )

          if (it.kind === 'header') {
            return (
              <li key={it.id} className="group flex items-center gap-3 border-b border-line bg-slate-50/80 px-5 py-2">
                <span className="flex-1 text-xs font-bold tracking-wider text-ink-soft uppercase">{it.title}</span>
                {actions}
              </li>
            )
          }

          return (
            <li key={it.id} className="group flex items-center gap-4 border-b border-line px-5 py-3 last:border-b-0">
              <div className="w-12 shrink-0 text-right">
                <div className="text-sm font-semibold tabular-nums">{formatTime(addMinutes(plan.date, offsets[i]))}</div>
                <div className="text-xs text-ink-soft tabular-nums">{it.durationMin} min</div>
              </div>
              <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', meta.className)} title={meta.label}>
                <meta.icon className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{it.title}</div>
                {it.description && <div className="truncate text-sm text-ink-soft">{it.description}</div>}
              </div>
              {person && (
                <div className="hidden items-center gap-2 text-sm text-ink-soft sm:flex">
                  <Avatar person={person} size="sm" />
                  {fullName(person)}
                </div>
              )}
              {actions}
            </li>
          )
        })}
      </ol>

      <QuickAdd onAdd={(item) => addPlanItem(plan.id, item)} />

      <Modal open={editing !== null} onClose={() => setEditing(null)} title="Modifier l’élément">
        {editing && <ItemEditor plan={plan} item={editing} onDone={() => setEditing(null)} />}
      </Modal>
    </Card>
  )
}

function QuickAdd({ onAdd }: { onAdd: (item: Omit<PlanItem, 'id'>) => void }) {
  const [kind, setKind] = useState<PlanItemKind>('item')
  const [title, setTitle] = useState('')
  const [duration, setDuration] = useState(5)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    onAdd({ kind, title: title.trim(), durationMin: kind === 'header' ? 0 : Math.max(0, duration) })
    setTitle('')
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2 rounded-b-2xl border-t border-line bg-slate-50/60 px-5 py-3">
      <Select aria-label="Type" value={kind} onChange={(e) => setKind(e.target.value as PlanItemKind)} className="w-auto">
        {Object.entries(KIND_META).map(([k, m]) => (
          <option key={k} value={k}>
            {m.label}
          </option>
        ))}
      </Select>
      <Input aria-label="Titre" placeholder="Ajouter un élément au déroulé…" value={title} onChange={(e) => setTitle(e.target.value)} className="min-w-48 flex-1" />
      {kind !== 'header' && (
        <div className="flex items-center gap-1.5">
          <Input
            aria-label="Durée en minutes"
            type="number"
            min={0}
            value={duration}
            onChange={(e) => setDuration(Number(e.target.value))}
            className="w-20 tabular-nums"
          />
          <span className="text-sm text-ink-soft">min</span>
        </div>
      )}
      <Button type="submit" disabled={!title.trim()}>
        <Plus className="size-4" /> Ajouter
      </Button>
    </form>
  )
}

function ItemEditor({ plan, item, onDone }: { plan: Plan; item: PlanItem; onDone: () => void }) {
  const updatePlanItem = useAppStore((s) => s.updatePlanItem)
  const people = useAppStore((s) => s.people)
  const [draft, setDraft] = useState(item)

  // Suggest people serving on this plan first.
  const serving = new Set(plan.assignments.map((a) => a.personId))
  const sorted = [...people].sort((a, b) => Number(serving.has(b.id)) - Number(serving.has(a.id)) || a.lastName.localeCompare(b.lastName, 'fr'))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!draft.title.trim()) return
    const { id: _id, ...patch } = draft
    updatePlanItem(plan.id, item.id, { ...patch, title: draft.title.trim(), durationMin: draft.kind === 'header' ? 0 : draft.durationMin })
    onDone()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-3 gap-4">
        <Field label="Type">
          <Select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as PlanItemKind })}>
            {Object.entries(KIND_META).map(([k, m]) => (
              <option key={k} value={k}>
                {m.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Titre" className="col-span-2">
          <Input autoFocus value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        </Field>
      </div>
      {draft.kind !== 'header' && (
        <>
          <div className="grid grid-cols-3 gap-4">
            <Field label="Durée (min)">
              <Input type="number" min={0} value={draft.durationMin} onChange={(e) => setDraft({ ...draft, durationMin: Math.max(0, Number(e.target.value)) })} />
            </Field>
            <Field label="Responsable" className="col-span-2">
              <Select value={draft.personId ?? ''} onChange={(e) => setDraft({ ...draft, personId: e.target.value || undefined })}>
                <option value="">— Aucun —</option>
                {sorted.map((p) => (
                  <option key={p.id} value={p.id}>
                    {fullName(p)}
                    {serving.has(p.id) ? ' (en service)' : ''}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Notes">
            <Textarea value={draft.description ?? ''} onChange={(e) => setDraft({ ...draft, description: e.target.value || undefined })} placeholder="Tonalité, consignes techniques…" />
          </Field>
        </>
      )}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onDone}>
          Annuler
        </Button>
        <Button type="submit">Enregistrer</Button>
      </div>
    </form>
  )
}
