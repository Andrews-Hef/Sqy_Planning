import type { EventCategory, Headcount } from '@rassemble/shared'
import { Download, Plus, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { Field, Select } from '../../components/ui/Field'
import { HistoryPending } from '../../components/ui/HistoryPending'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { api } from '../../lib/api'
import { useCsvExport } from '../../lib/useCsvExport'
import { bothHistories, usePastEvents, usePastPlans } from '../../lib/useHistory'
import { useAppStore } from '../../store/useAppStore'
import { CalendarTabs } from './CalendarTabs'
import { EVENT_CATEGORIES, useCalendarEntries, type CalendarEntry } from './calendarUtils'
import { HeadcountFormModal } from './HeadcountFormModal'
import { HeadcountList } from './HeadcountList'
import { HeadcountTrend } from './HeadcountTrend'
import { countableEntries, headcountRows } from './headcountUtils'

const TREND_SIZE = 12
const PAGE_SIZE = 20

/** Admin: how many people came, without names. Never mixed with the check-ins. */
export function HeadcountsPage() {
  const entries = useCalendarEntries()
  const headcounts = useAppStore((s) => s.headcounts)
  const { exporting, exportCsv } = useCsvExport(api.headcounts.exportCsv, 'comptages')
  const [category, setCategory] = useState<EventCategory | ''>('')
  const [shown, setShown] = useState(PAGE_SIZE)
  /** The open form: a new headcount, or the one being edited. */
  const [form, setForm] = useState<{ entries: CalendarEntry[]; headcount?: Headcount } | null>(null)

  const past = bothHistories(usePastPlans(), usePastEvents())
  const all = useMemo(() => headcountRows(headcounts, entries), [headcounts, entries])
  const rows = all.filter((r) => !category || r.entry.category === category)

  return (
    <>
      <PageHeader
        title="Agenda & présences"
        subtitle="Nombre de présents, sans aucun nom. Ces comptages ne s’ajoutent pas au check-in."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={exportCsv} disabled={exporting || headcounts.length === 0}>
              <Download className="size-4" /> Tout exporter (CSV)
            </Button>
            <Button disabled={!past.ready} onClick={() => setForm({ entries: countableEntries(entries, headcounts, new Date()) })}>
              <Plus className="size-4" /> Nouveau comptage
            </Button>
          </div>
        }
      />
      <CalendarTabs />

      {!past.ready ? (
        <HistoryPending error={past.error} retry={past.retry} />
      ) : all.length === 0 ? (
        <Card>
          <EmptyState icon={<Users className="size-6" />} title="Aucun comptage">
            Notez combien de personnes étaient là : un total suffit.
          </EmptyState>
        </Card>
      ) : (
        <>
          <Field label="Catégorie" className="mb-6 max-w-xs">
            <Select value={category} onChange={(e) => setCategory(e.target.value as EventCategory | '')}>
              <option value="">Toutes</option>
              {Object.entries(EVENT_CATEGORIES).map(([key, { label }]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          {rows.length === 0 ? (
            <Card>
              <EmptyState icon={<Users className="size-6" />} title="Aucun comptage dans cette catégorie" />
            </Card>
          ) : (
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader title="Évolution" subtitle={`Du plus ancien au plus récent, ${TREND_SIZE} derniers comptages au plus`} />
                <HeadcountTrend rows={rows.slice(0, TREND_SIZE).reverse()} />
              </Card>
              <Card>
                <CardHeader title="Derniers comptages" />
                <HeadcountList rows={rows.slice(0, shown)} onEdit={({ headcount, entry }) => setForm({ headcount, entries: [entry] })} />
                {rows.length > shown && (
                  <div className="border-t border-line p-3 text-center">
                    <Button variant="ghost" size="sm" onClick={() => setShown(shown + PAGE_SIZE)}>
                      Afficher plus
                    </Button>
                  </div>
                )}
              </Card>
            </div>
          )}
        </>
      )}

      <HeadcountFormModal open={form !== null} onClose={() => setForm(null)} entries={form?.entries ?? []} headcount={form?.headcount} />
    </>
  )
}
