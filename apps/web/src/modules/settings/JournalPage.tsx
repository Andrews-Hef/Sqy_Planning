import { ArrowLeft } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card } from '../../components/ui/Card'
import { PageHeader } from '../../components/ui/PageHeader'
import { JournalFiltersForm } from './JournalFiltersForm'
import { JournalList } from './JournalList'
import { NO_FILTER, toFilters } from './journalUtils'

/** Who changed what, and when. Read-only, loaded when the page opens. */
export function JournalPage() {
  const [form, setForm] = useState(NO_FILTER)
  const filters = useMemo(() => toFilters(form), [form])

  return (
    <div className="mx-auto max-w-3xl">
      <Link to="/settings" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Réglages
      </Link>
      <PageHeader title="Journal des modifications" subtitle="Qui a fait quoi, et quand. Le contenu modifié n’est jamais enregistré ici." />
      <Card>
        <JournalFiltersForm value={form} onChange={setForm} />
        <JournalList key={JSON.stringify(filters)} filters={filters} />
      </Card>
    </div>
  )
}
