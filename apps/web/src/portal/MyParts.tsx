import type { Plan, PlanItem } from '@rassemble/shared'
import { ListOrdered, Pencil } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { Modal } from '../components/ui/Modal'
import { changesSince } from '../lib/changes'
import { addMinutes, formatLongDate, formatTime, isUpcoming } from '../lib/format'
import { useSave } from '../lib/useSave'
import { ItemNeeds } from '../modules/services/ItemNeeds'
import { ItemPartFields } from '../modules/services/ItemPartFields'
import { LiveLink } from '../modules/services/LiveLink'
import { cleanPart } from '../modules/services/planItems'
import { itemOffsets } from '../modules/services/planUtils'
import { RunSheetModal } from '../modules/services/RunSheetModal'
import { useAppStore } from '../store/useAppStore'

/** The moments of the services to come that the member leads, to prepare. Nothing without any. */
export function MyParts() {
  const plans = useAppStore((s) => s.plans)
  const me = useAppStore((s) => s.currentUserId)
  const mine = plans.filter((p) => isUpcoming(p.date) && p.items.some((it) => it.personId === me))
  if (!mine.length) return null
  return (
    <section>
      <h2 className="mb-1 font-semibold">Mes moments à préparer</h2>
      <p className="mb-3 text-sm text-ink-soft">Indiquez le contenu, les micros et les vidéos dont vous avez besoin : les responsables et la technique le verront.</p>
      <div className="space-y-3">
        {mine.map((plan) => (
          <PlanParts key={plan.id} plan={plan} me={me} />
        ))}
      </div>
    </section>
  )
}

function PlanParts({ plan, me }: { plan: Plan; me: string }) {
  const [editing, setEditing] = useState<PlanItem>()
  const [sheet, setSheet] = useState(false)
  const offsets = itemOffsets(plan)
  return (
    <Card className="p-4">
      <h3 className="font-semibold">{plan.title}</h3>
      <p className="text-sm text-ink-soft">{formatLongDate(plan.date)}</p>
      <LiveLink plan={plan} className="mt-2" />
      <ul className="mt-2 divide-y divide-line">
        {plan.items.map((it, i) =>
          it.personId !== me ? null : (
            <li key={it.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
              <div className="min-w-0 flex-1 basis-48 wrap-anywhere">
                <p className="font-medium">
                  {formatTime(addMinutes(plan.date, offsets[i]))} · {it.title}
                </p>
                {it.description && <p className="text-sm whitespace-pre-line text-ink-soft">{it.description}</p>}
                <ItemNeeds item={it} />
              </div>
              <Button size="sm" variant="secondary" aria-label={`Préparer : ${it.title}`} onClick={() => setEditing(it)}>
                <Pencil className="size-4" /> Préparer
              </Button>
            </li>
          ),
        )}
      </ul>
      <Button size="sm" variant="ghost" className="mt-1 -ml-3" aria-label={`Voir le déroulé : ${plan.title}, ${formatLongDate(plan.date)}`} onClick={() => setSheet(true)}>
        <ListOrdered className="size-4" /> Voir tout le déroulé
      </Button>
      <Modal open={!!editing} onClose={() => setEditing(undefined)} title={editing?.title ?? ''} size="lg">
        {editing && <PartForm planId={plan.id} item={editing} onDone={() => setEditing(undefined)} />}
      </Modal>
      <RunSheetModal open={sheet} onClose={() => setSheet(false)} plan={plan} />
    </Card>
  )
}

/** `item`: as it was when the form opened. */
export function PartForm({ planId, item, onDone }: { planId: string; item: PlanItem; onDone: () => void }) {
  const updatePart = useAppStore((s) => s.updatePlanItemPart)
  const [part, setPart] = useState(() => cleanPart(item))
  const { error, saving, save } = useSave()
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (await save(() => updatePart(planId, item.id, changesSince(cleanPart(item), cleanPart(part))))) onDone()
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <ItemPartFields part={part} kind={item.kind} onChange={setPart} />
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onDone}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>
          Enregistrer
        </Button>
      </div>
    </form>
  )
}
