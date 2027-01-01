import { useAccess } from '../../app/useAccess'
import { ChartColumn, Download, FileUp, NotebookPen, Route, SearchX, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, ButtonLink } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { api } from '../../lib/api'
import { fileSlug } from '../../lib/download'
import { plural } from '../../lib/format'
import { useCsvExport } from '../../lib/useCsvExport'
import { useAppStore } from '../../store/useAppStore'
import { ImportPeopleModal } from './ImportPeopleModal'
import { InactiveNotice } from './InactiveNotice'
import { ListBar } from './ListBar'
import { ListFormModal, type ListDraft } from './ListFormModal'
import { ListPeople } from './ListPeople'
import { PeopleDirectory } from './PeopleDirectory'
import { PersonForm } from './PersonForm'

export function PeoplePage() {
  const { can, full } = useAccess()
  const people = useAppStore((s) => s.people)
  const addPerson = useAppStore((s) => s.addPerson)
  const navigate = useNavigate()

  const [params, setParams] = useSearchParams()
  const listId = params.get('list')
  const list = useAppStore((s) => s.personLists.find((l) => l.id === listId))
  const openList = (id?: string) => setParams(id ? { list: id } : {})

  /** List being created or edited. */
  const [draft, setDraft] = useState<ListDraft | null>(null)
  const [adding, setAdding] = useState(false)
  const [importing, setImporting] = useState(false)
  const { exporting, exportCsv } = useCsvExport(() => api.people.exportCsv(list?.id), list ? `liste-${fileSlug(list.name)}` : 'personnes')

  return (
    <>
      <PageHeader
        title="Personnes"
        subtitle={`${plural(people.length, 'personne')} dans l’annuaire`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {can('stats') && <ButtonLink to="/people/stats" variant="secondary" className="min-h-10 py-2">
              <ChartColumn className="size-4" aria-hidden /> Statistiques
            </ButtonLink>}
            {can('pastoral') && <ButtonLink to="/people/notes" variant="secondary" className="min-h-10 py-2">
              <NotebookPen className="size-4" aria-hidden /> Suivi pastoral
            </ButtonLink>}
            {can('pathways') && <ButtonLink to="/people/pathways" variant="secondary" className="min-h-10 py-2">
              <Route className="size-4" aria-hidden /> Parcours
            </ButtonLink>}
            {full && <><Button variant="secondary" onClick={exportCsv} disabled={exporting || (!!listId && !list)}>
              <Download className="size-4" /> {list ? 'Exporter la liste' : 'Exporter'}
            </Button>
            <Button variant="secondary" onClick={() => setImporting(true)}>
              <FileUp className="size-4" /> Importer
            </Button></>}
            <Button onClick={() => setAdding(true)}>
              <UserPlus className="size-4" /> Ajouter une personne
            </Button>
          </div>
        }
      />

      {full && <InactiveNotice className="mb-5" />}

      {full && <ListBar list={list} onOpen={openList} onCreate={() => setDraft({ criteria: {} })} onEdit={() => list && setDraft(list)} />}

      {!full ? <PeopleDirectory people={people} /> : list ? (
        <ListPeople key={JSON.stringify([list.id, list.criteria])} list={list} onEdit={() => setDraft(list)} />
      ) : listId ? (
        <Card>
          <EmptyState icon={<SearchX className="size-6" />} title="Cette liste n’existe plus">
            <Button variant="secondary" className="mt-2" onClick={() => openList()}>
              Voir toutes les personnes
            </Button>
          </EmptyState>
        </Card>
      ) : (
        <PeopleDirectory people={people} onSaveAsList={(criteria) => setDraft({ criteria })} />
      )}

      <Modal open={adding} onClose={() => setAdding(false)} title="Ajouter une personne" size="lg">
        <PersonForm
          onCancel={() => setAdding(false)}
          onSubmit={async (draft, customValues, id) => {
            await addPerson(draft, id, customValues)
            setAdding(false)
            navigate(`/people/${id}`)
          }}
        />
      </Modal>

      <ListFormModal
        draft={draft}
        onClose={() => setDraft(null)}
        onSaved={(id) => {
          setDraft(null)
          openList(id)
        }}
      />

      <ImportPeopleModal open={importing} onClose={() => setImporting(false)} />
    </>
  )
}
