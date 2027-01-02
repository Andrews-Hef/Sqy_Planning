import { useState, type FormEvent } from 'react'
import { Button } from '../components/ui/Button'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { Field, Input, Select, Textarea } from '../components/ui/Field'
import { draftInput, draftProblems, EMPTY_DRAFT, REQUEST_LIMITS, type EventRequestDraft } from '../modules/calendar/eventRequestUtils'
import { useSave } from '../lib/useSave'
import { useAppStore } from '../store/useAppStore'

/** A member proposes an event. What was typed is kept if the server refuses it. */
export function EventRequestForm({ onSent, onCancel }: { onSent: () => void; onCancel: () => void }) {
  const resources = useAppStore((s) => s.resources)
  const timeZone = useAppStore((s) => s.timeZone)
  const proposeEvent = useAppStore((s) => s.proposeEvent)
  const [draft, setDraft] = useState(EMPTY_DRAFT)
  const [tried, setTried] = useState(false)
  const { error, setError, saving: sending, save } = useSave()
  const rooms = resources.filter((r) => r.kind === 'room')
  const errors = tried ? draftProblems(draft, timeZone) : {}
  const set = <K extends keyof EventRequestDraft>(k: K, v: EventRequestDraft[K]) => setDraft((d) => ({ ...d, [k]: v }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTried(true)
    setError('')
    if (Object.keys(draftProblems(draft, timeZone)).length) return
    if (await save((id) => proposeEvent(draftInput(draft, timeZone), id))) onSent()
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label="Titre *" error={errors.title}>
        <Input autoFocus value={draft.title} onChange={(e) => set('title', e.target.value)} maxLength={REQUEST_LIMITS.title} />
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Date *" error={errors.date}>
          <Input type="date" value={draft.date} onChange={(e) => set('date', e.target.value)} />
        </Field>
        <Field label="Heure *" error={errors.time}>
          <Input type="time" value={draft.time} onChange={(e) => set('time', e.target.value)} />
        </Field>
        <Field label="Durée (min) *" error={errors.durationMin}>
          <Input type="number" min={1} max={REQUEST_LIMITS.durationMin} value={draft.durationMin || ''} onChange={(e) => set('durationMin', Number(e.target.value))} />
        </Field>
      </div>
      {rooms.length > 0 && (
        <Field label="Salle souhaitée (à confirmer par les responsables)">
          <Select value={draft.roomId} onChange={(e) => set('roomId', e.target.value)}>
            <option value="">Aucune</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
                {r.capacity ? ` (${r.capacity} pers.)` : ''}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field label="Lieu, si ce n’est pas une salle de l’église">
        <Input value={draft.location} onChange={(e) => set('location', e.target.value)} maxLength={REQUEST_LIMITS.location} />
      </Field>
      <Field label="Description">
        <Textarea rows={4} value={draft.description} onChange={(e) => set('description', e.target.value)} maxLength={REQUEST_LIMITS.description} />
      </Field>
      {Object.keys(errors).length > 0 && <p className="text-sm text-red-600">Vérifiez les champs signalés.</p>}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onCancel}>
          Annuler
        </Button>
        <Button type="submit" disabled={sending}>
          Envoyer la demande
        </Button>
      </div>
    </form>
  )
}
