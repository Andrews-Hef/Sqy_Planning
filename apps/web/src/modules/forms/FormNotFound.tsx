import { FileQuestion } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/PageHeader'

export function FormNotFound() {
  return (
    <Card>
      <EmptyState icon={<FileQuestion className="size-6" />} page title="Formulaire introuvable">
        <Link to="/forms" className="font-semibold text-(--accent) hover:underline">
          Retour aux formulaires
        </Link>
      </EmptyState>
    </Card>
  )
}
