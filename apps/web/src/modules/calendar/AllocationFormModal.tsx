import type { Allocation, AllocationSlot } from '@rassemble/shared'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button, IconButton } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { changesSince } from '../../lib/changes'
import { moveItem } from '../../lib/links'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { withLossConfirmed } from '../forms/formUtils'

/** As in the API. */
const MAX_SLOTS = 60

interface SlotDraft {
  id: string
  name: string
  capacity: string
}

const newSlot = (): SlotDraft => ({ id: crypto.randomUUID(), name: '', capacity: '' })
const toDraft = (s: AllocationSlot): SlotDraft => ({ id: s.id, name: s.name, capacity: s.capacity ? String(s.capacity) : '' })
const toSlot = (s: SlotDraft): AllocationSlot => ({ id: s.id, name: s.name.trim(), ...(s.capacity && { capacity: Number(s.capacity) }) })

/** Creates a split of the people signed up, or changes the one given. */
export function AllocationFormModal({ eventId, allocation, onClose }: { eventId: string; allocation?: Allocation; onClose: () => void }) {
  const addAllocation = useAppStore((s) => s.addAllocation)
  const updateAllocation = useAppStore((s) => s.updateAllocation)
  // As it was when the form opened.
  const [opened] = useState(allocation)
  const [name, setName] = useState(opened?.name ?? '')
  const [slots, setSlots] = useState(() => opened?.slots.map(toDraft) ?? [newSlot()])
  const { error, saving, save } = useSave()
  const change = (id: string, patch: Partial<SlotDraft>) => setSlots((all) => all.map((s) => (s.id === id ? { ...s, ...patch } : s)))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const input = { name: name.trim(), slots: slots.map(toSlot) }
    let done = true
    const saved = await save(async (id) => {
      if (!opened) return addAllocation(eventId, input, id)
      const changes = changesSince({ name: opened.name, slots: opened.slots }, input)
      done = await withLossConfirmed((confirmedLoss) => updateAllocation(opened.id, { ...changes, confirmedLoss }), (question) => window.confirm(question))
    })
    if (saved && done) onClose()
  }

  return (
    <Modal open onClose={onClose} title={opened ? 'Modifier la répartition' : 'Nouvelle répartition'}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nom de la répartition">
          <Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} placeholder="Bus, chambres, tables…" />
        </Field>
        <fieldset className="rounded-2xl border border-line p-3">
          <legend className="px-1 text-sm font-semibold">Emplacements</legend>
          <p className="mb-3 text-xs text-ink-soft">Places vides : sans limite. {MAX_SLOTS} emplacements au plus.</p>
          <ol className="mb-3 space-y-3">
            {slots.map((slot, i) => {
              const label = `emplacement ${i + 1}`
              return (
                <li key={slot.id} className="flex flex-wrap items-center gap-2">
                  <Input aria-label={`Nom de l’${label}`} placeholder="Nom" className="min-w-0 flex-1 basis-32" value={slot.name} onChange={(e) => change(slot.id, { name: e.target.value })} required maxLength={60} />
                  <Input aria-label={`Places de l’${label}`} placeholder="Places" className="w-24" type="number" min={1} max={10000} value={slot.capacity} onChange={(e) => change(slot.id, { capacity: e.target.value })} />
                  <div className="ml-auto flex">
                    <IconButton aria-label={`Monter l’${label}`} disabled={i === 0} onClick={() => setSlots(moveItem(slots, i, -1))}>
                      <ArrowUp className="size-4" />
                    </IconButton>
                    <IconButton aria-label={`Descendre l’${label}`} disabled={i === slots.length - 1} onClick={() => setSlots(moveItem(slots, i, 1))}>
                      <ArrowDown className="size-4" />
                    </IconButton>
                    <IconButton aria-label={`Retirer l’${label}`} disabled={slots.length === 1} className="hover:text-red-600" onClick={() => setSlots(slots.filter((s) => s.id !== slot.id))}>
                      <Trash2 className="size-4" />
                    </IconButton>
                  </div>
                </li>
              )
            })}
          </ol>
          <Button variant="secondary" size="sm" disabled={slots.length >= MAX_SLOTS} onClick={() => setSlots([...slots, newSlot()])}>
            <Plus className="size-4" /> Ajouter un emplacement
          </Button>
        </fieldset>
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" disabled={saving}>
            Enregistrer
          </Button>
        </div>
      </form>
    </Modal>
  )
}
