import type { Headcount } from '@rassemble/shared'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input, Select } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { formatDateYear, formatTime } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import type { CalendarEntry } from './calendarUtils'
import { draftFrom, readDraft, targetOf } from './headcountUtils'

interface Props {
  open: boolean
  onClose: () => void
  /** Events and services to choose from; the one counted when editing. */
  entries: CalendarEntry[]
  /** Headcount to edit; omitted to create one. */
  headcount?: Headcount
}

export function HeadcountFormModal({ open, onClose, entries, headcount }: Props) {
  return (
    <Modal open={open} onClose={onClose} title={headcount ? 'Modifier le comptage' : 'Nouveau comptage'}>
      {entries.length > 0 ? (
        <HeadcountForm onClose={onClose} entries={entries} headcount={headcount} />
      ) : (
        <p className="text-sm text-ink-soft">Tous les événements et célébrations déjà commencés sont comptés.</p>
      )}
    </Modal>
  )
}

function HeadcountForm({ onClose, entries, headcount }: Omit<Props, 'open'>) {
  const addHeadcount = useAppStore((s) => s.addHeadcount)
  const updateHeadcount = useAppStore((s) => s.updateHeadcount)
  const [entryId, setEntryId] = useState(entries[0]?.id ?? '')
  const [draft, setDraft] = useState(() => draftFrom(headcount))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const entry = entries.find((x) => x.id === entryId)
    const result = readDraft(draft)
    if (!entry) return setError('Choisissez un événement ou une célébration.')
    if ('problem' in result) return setError(result.problem)
    setError('')
    setSaving(true)
    try {
      if (headcount) await updateHeadcount(headcount.id, result.values)
      else await addHeadcount({ ...targetOf(entry), ...result.values })
      onClose()
    } catch (err) {
      setError((err as Error).message)
      setSaving(false)
    }
  }

  const numberInput = (field: keyof typeof draft) => (
    <Input type="number" inputMode="numeric" min={0} value={draft[field]} onChange={(e) => setDraft({ ...draft, [field]: e.target.value })} autoFocus={field === 'total'} />
  )

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Événement ou célébration">
        <Select value={entryId} onChange={(e) => setEntryId(e.target.value)} disabled={!!headcount}>
          {entries.map((e) => (
            <option key={e.id} value={e.id}>
              {formatDateYear(e.start)} · {formatTime(e.start)} — {e.title}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Total des présents *">{numberInput('total')}</Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Adultes (facultatif)">{numberInput('adults')}</Field>
        <Field label="Enfants (facultatif)">{numberInput('children')}</Field>
      </div>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>
          Enregistrer
        </Button>
      </div>
    </form>
  )
}
