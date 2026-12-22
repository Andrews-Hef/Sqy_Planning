import { useMemo, useState } from 'react'
import { BackLink } from '../../components/ui/BackLink'
import { Card } from '../../components/ui/Card'
import { PageHeader } from '../../components/ui/PageHeader'
import { useAppStore } from '../../store/useAppStore'
import { JournalFiltersForm } from './JournalFiltersForm'
import { JournalList } from './JournalList'
import { NO_FILTER, toFilters } from './journalUtils'

/** Who changed what, and when. Read-only, loaded when the page opens. */
export function JournalPage() {
  const timeZone = useAppStore((s) => s.timeZone)
  const [form, setForm] = useState(NO_FILTER)
  const filters = useMemo(() => toFilters(form, timeZone), [form, timeZone])

  return (
    <div className="mx-auto max-w-3xl">
      <BackLink to="/settings">Réglages</BackLink>
      <PageHeader title="Journal des modifications" subtitle="Qui a fait quoi, et quand. Le contenu modifié n’est jamais enregistré ici." />
      <Card>
        <JournalFiltersForm value={form} onChange={setForm} />
        <JournalList key={JSON.stringify(filters)} filters={filters} />
      </Card>
    </div>
  )
}
