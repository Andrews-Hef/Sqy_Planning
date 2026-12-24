import { useSave } from '../../lib/useSave'
import type { ListCriteria, PersonList } from '@rassemble/shared'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { changesSince } from '../../lib/changes'
import { useAppStore } from '../../store/useAppStore'
import { ListCriteriaFields } from './ListCriteriaFields'
import { toCriteria, toListForm } from './listUtils'

/** A list to edit, or the criteria a new one starts with. */
export type ListDraft = PersonList | { id?: undefined; name?: undefined; criteria: ListCriteria }

interface Props {
  /** null: closed. */
  draft: ListDraft | null
  onClose: () => void
  onSaved: (id: string) => void
}

export function ListFormModal({ draft, onClose, onSaved }: Props) {
  return (
    <Modal open={!!draft} onClose={onClose} title={draft?.id ? 'Modifier la liste' : 'Nouvelle liste'} size="lg">
      {draft && <ListForm draft={draft} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  )
}

function ListForm({ draft: current, onClose, onSaved }: Props & { draft: ListDraft }) {
  /** As it was when the form opened. */
  const [draft] = useState(current)
  const addPersonList = useAppStore((s) => s.addPersonList)
  const updatePersonList = useAppStore((s) => s.updatePersonList)
  const [name, setName] = useState(draft.name ?? '')
  const [form, setForm] = useState(() => toListForm(draft.criteria))
  const { error, saving, save } = useSave()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const input = { name: name.trim(), criteria: toCriteria(form) }
    await save(async (id) => onSaved(await (draft.id ? updatePersonList(draft.id, changesSince<typeof input>(draft, input)) : addPersonList(input, id))))
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Nom de la liste *">
        <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Ex. Jeunes sans téléphone" />
      </Field>
      <p className="text-sm text-ink-soft">Une fiche doit remplir tous les critères choisis. La liste se met à jour toute seule : seuls les critères sont enregistrés.</p>
      <ListCriteriaFields value={form} onChange={setForm} />
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>
          {draft.id ? 'Enregistrer' : 'Créer la liste'}
        </Button>
      </div>
    </form>
  )
}
