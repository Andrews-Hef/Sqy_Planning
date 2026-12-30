import type { Task } from '@rassemble/shared'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input, Select, Textarea } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { changesSince } from '../../lib/changes'
import { fullName } from '../../lib/format'
import type { TaskInput } from '../../lib/api'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { AssigneeSelect } from './AssigneeSelect'
import { TASK_LIMITS } from './taskUtils'

/** A task to edit, or what a new one starts with. */
export type TaskDraft = Task | { id?: undefined; personId?: string }

interface Props {
  /** null: closed. */
  draft: TaskDraft | null
  onClose: () => void
}

export function TaskFormModal({ draft, onClose }: Props) {
  return (
    <Modal open={!!draft} onClose={onClose} title={draft?.id ? 'Modifier la tâche' : 'Nouvelle tâche'}>
      {draft && <TaskForm draft={draft} onClose={onClose} />}
    </Modal>
  )
}

function TaskForm({ draft, onClose }: { draft: TaskDraft; onClose: () => void }) {
  const people = useAppStore((s) => s.people)
  const addTask = useAppStore((s) => s.addTask)
  const updateTask = useAppStore((s) => s.updateTask)
  /** The task as it was when the form opened. */
  const [initial] = useState(draft.id ? draft : undefined)
  const [title, setTitle] = useState(initial?.title ?? '')
  const [details, setDetails] = useState(initial?.details ?? '')
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? '')
  const [assigneeId, setAssigneeId] = useState(initial?.assigneeId ?? '')
  const [personId, setPersonId] = useState(draft.personId ?? '')
  const { error, saving, save } = useSave()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const input = {
      title: title.trim(),
      details: details.trim(),
      dueDate: dueDate || undefined,
      assigneeId: assigneeId || undefined,
      personId: personId || undefined,
    }
    if (await save((id) => (initial ? updateTask(initial.id, changesSince<TaskInput>(initial, input)) : addTask(input, id)))) onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Titre *">
        <Input required autoFocus maxLength={TASK_LIMITS.title} pattern=".*\S.*" title="Indiquez un titre" value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="Détail">
        <Textarea maxLength={TASK_LIMITS.details} value={details} onChange={(e) => setDetails(e.target.value)} />
        <span className="mt-1 block text-xs text-ink-soft">Visible des administrateurs seulement. Il figure dans le fichier de données de la personne concernée quand un administrateur le télécharge.</span>
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Date limite">
          <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </Field>
        <Field label="Confiée à">
          <AssigneeSelect value={assigneeId} onChange={setAssigneeId} />
        </Field>
      </div>
      <Field label="Personne concernée">
        <Select value={personId} onChange={(e) => setPersonId(e.target.value)}>
          <option value="">Aucune</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {fullName(p)}
            </option>
          ))}
        </Select>
      </Field>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>
          {draft.id ? 'Enregistrer' : 'Créer la tâche'}
        </Button>
      </div>
    </form>
  )
}
