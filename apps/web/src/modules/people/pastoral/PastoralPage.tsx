import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useAccess } from '../../../app/useAccess'
import { BackLink } from '../../../components/ui/BackLink'
import { Button } from '../../../components/ui/Button'
import { Card, EmptyCard } from '../../../components/ui/Card'
import { HistoryPending } from '../../../components/ui/HistoryPending'
import { Modal } from '../../../components/ui/Modal'
import { PageHeader } from '../../../components/ui/PageHeader'
import { PeoplePicker } from '../../../components/ui/PeoplePicker'
import { SearchInput } from '../../../components/ui/SearchInput'
import { fullName, normalize } from '../../../lib/format'
import { useHistory } from '../../../lib/useHistory'
import { useAppStore, usePeopleById } from '../../../store/useAppStore'
import { NoteFormModal, type NoteDraft } from './NoteFormModal'
import { NoteList } from './NoteList'

/** Every pastoral note, the latest first. Also the whole workspace of a member given only this right. */
export function PastoralPage() {
  const { can } = useAccess()
  const { ready, error, retry } = useHistory('pastoral')
  const notes = useAppStore((s) => s.pastoralNotes)
  const me = useAppStore((s) => s.currentUserId)
  const peopleById = usePeopleById()
  const [query, setQuery] = useState('')
  const [choosing, setChoosing] = useState(false)
  const [draft, setDraft] = useState<NoteDraft | null>(null)

  const q = normalize(query.trim())
  const found = notes.filter((n) => {
    const person = peopleById.get(n.personId)
    return !q || normalize(`${person ? fullName(person) : ''} ${n.text}`).includes(q)
  })

  return (
    <>
      {can('people') && <BackLink to="/people">Personnes</BackLink>}
      <PageHeader
        title="Suivi pastoral"
        subtitle="Notes lues seulement par les personnes autorisées une par une. Celles qui parlent de vous ne s’affichent pas."
        actions={
          <Button onClick={() => setChoosing(true)} disabled={!ready}>
            <Plus className="size-4" /> Écrire une note
          </Button>
        }
      />
      {!ready ? (
        <Card>
          <HistoryPending error={error} retry={retry} />
        </Card>
      ) : notes.length === 0 ? (
        <EmptyCard>Aucune note de suivi pour le moment.</EmptyCard>
      ) : (
        <>
          <SearchInput className="mb-4 max-w-md" aria-label="Rechercher une personne ou un mot" placeholder="Rechercher une personne ou un mot…" value={query} onChange={(e) => setQuery(e.target.value)} />
          {found.length ? (
            <Card>
              <NoteList notes={found} named onEdit={setDraft} />
            </Card>
          ) : (
            <EmptyCard>Aucune note ne correspond à cette recherche.</EmptyCard>
          )}
        </>
      )}
      <Modal open={choosing} onClose={() => setChoosing(false)} title="Sur qui écrire une note ?">
        <PeoplePicker
          single
          includeInactive
          excludeIds={[me]}
          confirmLabel="Continuer"
          onCancel={() => setChoosing(false)}
          onConfirm={([personId]) => {
            setChoosing(false)
            setDraft({ personId })
          }}
        />
      </Modal>
      <NoteFormModal draft={draft} onClose={() => setDraft(null)} />
    </>
  )
}
