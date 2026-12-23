import { UserX } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/PageHeader'

export function PersonNotFound() {
  return (
    <Card>
      <EmptyState icon={<UserX className="size-6" />} title="Personne introuvable" page>
        <Link to="/people" className="font-semibold text-(--accent) hover:underline">
          Retour à l’annuaire
        </Link>
      </EmptyState>
    </Card>
  )
}
