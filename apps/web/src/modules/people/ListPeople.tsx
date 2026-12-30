import type { PersonList } from '@rassemble/shared'
import { AlertTriangle } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/PageHeader'
import { PeopleDirectory } from './PeopleDirectory'
import { useListPeople } from './useListPeople'

/** The fiches of a saved list. Shows none rather than wrong ones when the list cannot be worked out. */
export function ListPeople({ list, onEdit }: { list: PersonList; onEdit: () => void }) {
  const { loading, error, problems, people, retry } = useListPeople(list.id)

  if (loading) {
    return (
      <Card className="p-5 text-sm text-ink-soft" role="status">
        Recherche des fiches…
      </Card>
    )
  }
  if (error || problems.length > 0) {
    return (
      <Card role="alert">
        <EmptyState icon={<AlertTriangle className="size-6" />} title="Cette liste ne peut pas être affichée">
          <p className="mb-3">{error || problems.join(' ')}</p>
          {error ? (
            <Button variant="secondary" onClick={retry}>
              Réessayer
            </Button>
          ) : (
            <Button onClick={onEdit}>Modifier la liste</Button>
          )}
        </EmptyState>
      </Card>
    )
  }
  return <PeopleDirectory people={people} />
}
