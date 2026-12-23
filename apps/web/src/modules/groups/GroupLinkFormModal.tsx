import type { GroupLinkInput } from '../../lib/api'
import { changesSince } from '../../lib/changes'
import { useSave } from '../../lib/useSave'
import type { GroupLink } from '@rassemble/shared'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input, Textarea } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { useAppStore } from '../../store/useAppStore'

interface Props {
  open: boolean
  onClose: () => void
  groupId: string
  /** Link to edit; omitted to add one. */
  link?: GroupLink
}

export function GroupLinkFormModal({ open, onClose, groupId, link }: Props) {
  return (
    <Modal open={open} onClose={onClose} title={link ? 'Modifier le lien' : 'Nouveau lien'}>
      {open && <GroupLinkForm onClose={onClose} groupId={groupId} link={link} />}
    </Modal>
  )
}

/** The address is checked by the API only, whose message is shown here. */
function GroupLinkForm({ onClose, groupId, link }: Omit<Props, 'open'>) {
  const addGroupLink = useAppStore((s) => s.addGroupLink)
  const updateGroupLink = useAppStore((s) => s.updateGroupLink)
  const [title, setTitle] = useState(link?.title ?? '')
  const [url, setUrl] = useState(link?.url ?? '')
  const [note, setNote] = useState(link?.note ?? '')
  const { error, setError, saving, save } = useSave()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const input = { title: title.trim(), url: url.trim(), note: note.trim() }
    if (!input.title || !input.url) return setError('Le titre et l’adresse sont requis.')
    if (await save((id) => (link ? updateGroupLink(link, changesSince<GroupLinkInput>(link, input)) : addGroupLink(groupId, input, id)))) onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Titre *">
        <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder="Tableau des repas" />
      </Field>
      <Field label="Adresse web *">
        <Input type="url" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={500} placeholder="https://…" />
      </Field>
      <Field label="Note">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      </Field>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>
          {link ? 'Enregistrer' : 'Ajouter le lien'}
        </Button>
      </div>
    </form>
  )
}
