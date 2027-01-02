import type { Allocation, Registration } from '@rassemble/shared'
import { Pencil, Plus, Trash2, Wand2 } from 'lucide-react'
import { useState } from 'react'
import { useAccess } from '../../app/useAccess'
import { Badge } from '../../components/ui/Badge'
import { Button, IconButton } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Select } from '../../components/ui/Field'
import { fullName, plural } from '../../lib/format'
import { useSave } from '../../lib/useSave'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { withLossConfirmed } from '../forms/formUtils'
import { AllocationFormModal } from './AllocationFormModal'
import { autoText, excess, fill, filling, seatsOf, type FilledSlot } from './allocationUtils'

/** As in the API. */
const MAX_ALLOCATIONS = 5

/** Who goes in which bus, room or table. Read with the sign-ups; changed with the right « events ». */
export function AllocationsSection({ eventId, confirmed }: { eventId: string; confirmed: Registration[] }) {
  const { can } = useAccess()
  const all = useAppStore((s) => s.allocations)
  const allocations = all.filter((a) => a.eventId === eventId)
  /** The form open: a new split, or the one being changed. */
  const [form, setForm] = useState<{ allocation?: Allocation }>()
  const manages = can('events')
  if (!manages && allocations.length === 0) return null

  return (
    <section aria-labelledby="repartitions" className="mt-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="repartitions" className="text-xl font-bold">
            Répartitions
          </h2>
          <p className="text-sm text-ink-soft">Par bus, chambre ou table. Les accompagnants restent avec la personne inscrite.</p>
        </div>
        {manages && allocations.length < MAX_ALLOCATIONS && (
          <Button variant="secondary" onClick={() => setForm({})}>
            <Plus className="size-4" /> Nouvelle répartition
          </Button>
        )}
      </div>
      {allocations.map((a) => (
        <AllocationCard key={a.id} allocation={a} confirmed={confirmed} manages={manages} onEdit={() => setForm({ allocation: a })} />
      ))}
      {form && <AllocationFormModal eventId={eventId} allocation={form.allocation} onClose={() => setForm(undefined)} />}
    </section>
  )
}

function AllocationCard({ allocation, confirmed, manages, onEdit }: { allocation: Allocation; confirmed: Registration[]; manages: boolean; onEdit: () => void }) {
  const peopleById = usePeopleById()
  const showAllocation = useAppStore((s) => s.showAllocation)
  const removeAllocation = useAppStore((s) => s.removeAllocation)
  const autoPlace = useAppStore((s) => s.autoPlace)
  const { error, saving, save } = useSave()
  const [done, setDone] = useState('')
  const { slots, unplaced } = fill(allocation, confirmed, peopleById)
  const { name } = allocation
  const everyone = confirmed.length ? 'Tout le monde est placé' : 'Personne n’est encore inscrit'
  const subtitle = unplaced.length ? `${plural(seatsOf(unplaced), 'personne')} à placer` : everyone

  const auto = () => {
    setDone('')
    void save(async () => {
      const result = await autoPlace(allocation.id)
      setDone(autoText(result.placed, result.unplaced))
    })
  }
  const remove = () => {
    // With people placed, the API asks to confirm and says how many.
    if (seatsOf(confirmed) === seatsOf(unplaced) && !window.confirm(`Supprimer la répartition « ${name} » ?`)) return
    void save(() => withLossConfirmed((loss) => removeAllocation(allocation.id, loss), (question) => window.confirm(question)))
  }
  const rows = (list: Registration[]) => <Rows allocation={allocation} slots={slots} rows={list} manages={manages} />

  return (
    <Card>
      <CardHeader title={<span className="wrap-anywhere">{name}</span>} subtitle={subtitle} />
      {manages && (
        <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
          <Button size="sm" disabled={saving || unplaced.length === 0} aria-label={`Répartir automatiquement : ${name}`} onClick={auto}>
            <Wand2 className="size-4" /> Répartir automatiquement
          </Button>
          <Button variant="secondary" size="sm" aria-label={`Modifier la répartition ${name}`} onClick={onEdit}>
            <Pencil className="size-4" /> Modifier
          </Button>
          <IconButton aria-label={`Supprimer la répartition ${name}`} className="hover:text-red-600" disabled={saving} onClick={remove}>
            <Trash2 className="size-4" />
          </IconButton>
          <label className="flex items-center gap-2 text-sm font-medium sm:ml-auto">
            <input type="checkbox" aria-label={`Montrer aux inscrits : ${name}`} checked={allocation.shown} onChange={(e) => showAllocation(allocation.id, e.target.checked)} className="size-4 shrink-0 accent-(--accent)" />
            Montrer aux inscrits
          </label>
        </div>
      )}
      <div className="px-5">
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <p role="status" className="text-sm font-medium">
          {done}
        </p>
      </div>
      <div className="grid grid-cols-1 gap-4 px-5 pt-3 pb-5 lg:grid-cols-2">
        {unplaced.length > 0 && (
          <div className="min-w-0 rounded-2xl border border-dashed border-line p-3 lg:col-span-2">
            <h3 className="font-semibold">
              À placer <span className="font-normal text-ink-soft tabular-nums">{seatsOf(unplaced)}</span>
            </h3>
            {rows(unplaced)}
          </div>
        )}
        {slots.map((filled) => (
          <div key={filled.slot.id} className="min-w-0 rounded-2xl border border-line p-3">
            <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
              <span className="min-w-0 wrap-anywhere">{filled.slot.name}</span>
              <span className="font-normal text-ink-soft tabular-nums">{filling(filled)}</span>
              {excess(filled) && <Badge tone="red">{excess(filled)}</Badge>}
            </h3>
            {filled.rows.length ? rows(filled.rows) : <p className="mt-1 text-sm text-ink-soft">Personne pour l’instant.</p>}
          </div>
        ))}
      </div>
    </Card>
  )
}

/** One line a sign-up, with the list that says where it goes. */
function Rows({ allocation, slots, rows, manages }: { allocation: Allocation; slots: FilledSlot[]; rows: Registration[]; manages: boolean }) {
  const peopleById = usePeopleById()
  const place = useAppStore((s) => s.placeRegistration)
  return (
    <ul className="mt-1 divide-y divide-line">
      {rows.map((r) => {
        const person = peopleById.get(r.personId)
        const who = person ? fullName(person) : 'Personne supprimée'
        const current = slots.find((s) => s.rows.includes(r))?.slot.id ?? ''
        return (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span className="min-w-0 flex-1 basis-32 wrap-anywhere">
              <span className="font-medium">{who}</span>
              {r.seats > 1 && <span className="text-ink-soft"> · {r.seats} places</span>}
            </span>
            {manages && (
              <Select aria-label={`${allocation.name} : emplacement de ${who}`} className="w-full sm:w-48" value={current} onChange={(e) => place(allocation.id, r.id, e.target.value || null)}>
                <option value="">À placer</option>
                {slots.map((s) => (
                  <option key={s.slot.id} value={s.slot.id}>
                    {s.slot.name} ({filling(s)})
                  </option>
                ))}
              </Select>
            )}
          </li>
        )
      })}
    </ul>
  )
}
