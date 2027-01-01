import type { PastoralNote } from '@rassemble/shared'
import { Pencil, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAccess } from '../../../app/useAccess'
import { Button } from '../../../components/ui/Button'
import { ErrorMessage } from '../../../components/ui/ErrorMessage'
import { formatDateYear, fullName } from '../../../lib/format'
import { useSave } from '../../../lib/useSave'
import { useAppStore, usePeopleById } from '../../../store/useAppStore'

interface Props {
  notes: PastoralNote[]
  /** Says who each note is about: for a list that mixes people. */
  named?: boolean
  onEdit: (note: PastoralNote) => void
}

/** Notes, in the order given. Only its author edits one; anyone who reads it may delete it. */
export function NoteList({ notes, named = false, onEdit }: Props) {
  const me = useAppStore((s) => s.currentUserId)
  const removeNote = useAppStore((s) => s.removePastoralNote)
  const peopleById = usePeopleById()
  const { full } = useAccess()
  const { error, saving, save } = useSave()
  const nameOf = (id: string | undefined) => {
    const person = id === undefined ? undefined : peopleById.get(id)
    return person && fullName(person)
  }

  const remove = (note: PastoralNote) => {
    if (confirm('Supprimer cette note de suivi ? Elle sera effacée pour tout le monde, définitivement.')) void save(() => removeNote(note.id))
  }

  return (
    <>
      {error && <ErrorMessage className="mx-5 mt-4">{error}</ErrorMessage>}
      <ul className="divide-y divide-line">
        {notes.map((note) => {
          const about = nameOf(note.personId) ?? 'Fiche supprimée'
          const which = `la note du ${formatDateYear(note.createdAt)} sur ${about}`
          return (
            <li key={note.id} className="px-5 py-4 text-sm">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  {named && <p className="font-semibold">{full ? <Link to={`/people/${note.personId}`} className="hover:underline">{about}</Link> : about}</p>}
                  <p className="text-xs text-ink-soft">
                    {formatDateYear(note.createdAt)}, par {note.authorId === me ? 'vous' : (nameOf(note.authorId) ?? 'un compte retiré')}
                    {note.editedAt && ` (modifiée le ${formatDateYear(note.editedAt)})`}
                  </p>
                </div>
                {note.authorId === me && (
                  <Button variant="ghost" size="sm" disabled={saving} onClick={() => onEdit(note)} aria-label={`Modifier ${which}`}>
                    <Pencil className="size-4" />
                  </Button>
                )}
                <Button variant="ghost" size="sm" disabled={saving} onClick={() => remove(note)} aria-label={`Supprimer ${which}`}>
                  <Trash2 className="size-4" />
                </Button>
              </div>
              <p className="mt-2 break-words whitespace-pre-line">{note.text}</p>
            </li>
          )
        })}
      </ul>
    </>
  )
}
