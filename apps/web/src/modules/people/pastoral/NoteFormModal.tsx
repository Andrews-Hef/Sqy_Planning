import type { PastoralNote } from '@rassemble/shared'
import { useState, type FormEvent } from 'react'
import { Button } from '../../../components/ui/Button'
import { ErrorMessage } from '../../../components/ui/ErrorMessage'
import { Field, Textarea } from '../../../components/ui/Field'
import { Modal } from '../../../components/ui/Modal'
import { changesSince } from '../../../lib/changes'
import { fullName } from '../../../lib/format'
import { useSave } from '../../../lib/useSave'
import { useAppStore, usePeopleById } from '../../../store/useAppStore'

/** Same limit as the API. */
const MAX_LENGTH = 4000

/** A note to edit, or who a new one is about. */
export type NoteDraft = PastoralNote | { id?: undefined; personId: string }

interface Props {
  /** null: closed. */
  draft: NoteDraft | null
  onClose: () => void
}

export function NoteFormModal({ draft, onClose }: Props) {
  const person = usePeopleById().get(draft?.personId ?? '')
  return (
    <Modal open={!!draft} onClose={onClose} title={`${draft?.id ? 'Modifier la note' : 'Nouvelle note'}${person ? ` sur ${fullName(person)}` : ''}`}>
      {draft && <NoteForm draft={draft} onClose={onClose} />}
    </Modal>
  )
}

function NoteForm({ draft, onClose }: { draft: NoteDraft; onClose: () => void }) {
  const addNote = useAppStore((s) => s.addPastoralNote)
  const updateNote = useAppStore((s) => s.updatePastoralNote)
  /** The note as it was when the form opened. */
  const [initial] = useState(draft.id ? draft : undefined)
  const [text, setText] = useState(initial?.text ?? '')
  const { error, saving, save } = useSave()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const input = { text: text.trim() }
    if (!input.text) return
    const write = (id: string) => {
      if (!initial) return addNote({ ...input, personId: draft.personId }, id)
      return input.text === initial.text ? Promise.resolve() : updateNote(initial.id, changesSince<Pick<PastoralNote, 'text'>>(initial, input))
    }
    if (await save(write)) onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Note *">
        <Textarea required autoFocus rows={7} maxLength={MAX_LENGTH} value={text} onChange={(e) => setText(e.target.value)} />
        <span className="mt-1 block text-xs text-ink-soft">Lue seulement par les personnes qui ont le droit « Suivi pastoral ». Écrivez-la comme si la personne pouvait la lire : elle a le droit de la demander.</span>
      </Field>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving || !text.trim()}>
          Enregistrer
        </Button>
      </div>
    </form>
  )
}
