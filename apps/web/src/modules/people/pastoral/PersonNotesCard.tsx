import type { Person } from '@rassemble/shared'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { Card, CardHeader } from '../../../components/ui/Card'
import { HistoryPending } from '../../../components/ui/HistoryPending'
import { useHistory } from '../../../lib/useHistory'
import { useAppStore } from '../../../store/useAppStore'
import { NoteFormModal, type NoteDraft } from './NoteFormModal'
import { NoteList } from './NoteList'

/** The pastoral notes about a person, on their page. Shown only to those who have the right. */
export function PersonNotesCard({ person }: { person: Person }) {
  const { ready, error, retry } = useHistory('pastoral')
  const all = useAppStore((s) => s.pastoralNotes)
  const notes = all.filter((n) => n.personId === person.id)
  const [draft, setDraft] = useState<NoteDraft | null>(null)

  return (
    <Card>
      <CardHeader
        title="Suivi pastoral"
        subtitle="Lu seulement par les personnes autorisées une par une"
        action={
          <Button size="sm" variant="secondary" className="shrink-0" aria-label="Ajouter une note de suivi" disabled={!ready} onClick={() => setDraft({ personId: person.id })}>
            <Plus className="size-4" /> Ajouter
          </Button>
        }
      />
      {!ready ? (
        <HistoryPending error={error} retry={retry} />
      ) : notes.length ? (
        <NoteList notes={notes} onEdit={setDraft} />
      ) : (
        <p className="px-5 py-6 text-center text-sm text-ink-soft">Aucune note à son sujet.</p>
      )}
      <NoteFormModal draft={draft} onClose={() => setDraft(null)} />
    </Card>
  )
}
