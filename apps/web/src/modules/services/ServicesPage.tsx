import { CalendarPlus, CalendarX, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { DateTile } from '../../components/ui/DateTile'
import { HistoryPending } from '../../components/ui/HistoryPending'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { Tabs } from '../../components/ui/Tabs'
import { dayFormatter } from '../../lib/churchTime'
import { formatDuration, formatMonth, formatTime, isUpcoming } from '../../lib/format'
import { usePastPlans } from '../../lib/useHistory'
import { useAppStore } from '../../store/useAppStore'
import type { Plan } from '@rassemble/shared'
import { PlanFormModal } from './PlanFormModal'
import { PostArches } from './PostArches'
import { ServicesNav } from './ServicesNav'
import { totalDuration } from './planUtils'

const TABS = [
  { id: 'upcoming', label: 'À venir' },
  { id: 'past', label: 'Passées' },
] as const

export function ServicesPage() {
  const plans = useAppStore((s) => s.plans)
  const serviceTypes = useAppStore((s) => s.serviceTypes)
  const timeZone = useAppStore((s) => s.timeZone)
  const navigate = useNavigate()
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming')
  const [creating, setCreating] = useState(false)

  const { ready, error, retry } = usePastPlans(tab === 'past')
  const visible = plans.filter((p) => (tab === 'upcoming' ? isUpcoming(p.date) : !isUpcoming(p.date)))
  if (tab === 'past') visible.reverse()
  const day = dayFormatter(timeZone)
  const monthOf = (p: Plan) => day(p.date).slice(0, 7)
  const months = [...new Set(visible.map(monthOf))]

  return (
    <>
      <ServicesNav />
      <PageHeader
        title="Célébrations"
        subtitle="Planifiez les déroulés et coordonnez les équipes de bénévoles"
        actions={
          <Button onClick={() => setCreating(true)}>
            <CalendarPlus className="size-4" /> Nouveau plan
          </Button>
        }
      />

      <Tabs label="Période" tabs={TABS} value={tab} onChange={setTab} look="segmented">
        {!ready && <HistoryPending error={error} retry={retry} />}
        <div className="space-y-8" hidden={!ready}>
          {months.map((month) => (
            <section key={month}>
              <h2 className="mb-3 text-lg font-bold first-letter:uppercase">{formatMonth(month)}</h2>
              <Card className="overflow-hidden">
                <ul className="divide-y divide-line">
                  {visible
                    .filter((p) => monthOf(p) === month)
                    .map((plan) => (
                      <li key={plan.id}>
                        <PlanRow plan={plan} typeName={serviceTypes.find((type) => type.id === plan.serviceTypeId)?.name} past={tab === 'past'} />
                      </li>
                    ))}
                </ul>
              </Card>
            </section>
          ))}
          {visible.length === 0 && (
            <Card>
              <EmptyState icon={<CalendarX className="size-6" />} title={tab === 'upcoming' ? 'Aucun plan à venir' : 'Aucun plan passé'}>
                Créez un plan pour commencer à organiser une célébration.
              </EmptyState>
            </Card>
          )}
        </div>
      </Tabs>

      <PlanFormModal open={creating} onClose={() => setCreating(false)} onSaved={(id) => navigate(`/services/plans/${id}`)} />
    </>
  )
}

function PlanRow({ plan, typeName, past }: { plan: Plan; typeName?: string; past: boolean }) {
  return (
    <Link
      to={`/services/plans/${plan.id}`}
      className="group flex items-center gap-4 px-4 py-3.5 transition hover:bg-(--accent)/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--accent)"
    >
      <DateTile date={plan.date} />
      <div className="grid min-w-0 flex-1 grid-cols-1 gap-x-6 gap-y-2.5 md:grid-cols-2 md:items-center">
        <div className="min-w-0">
          <div className="font-semibold group-hover:text-(--accent)">{plan.title}</div>
          {typeName && typeName !== plan.title && <div className="text-sm text-ink-soft">{typeName}</div>}
          {plan.series && <div className="text-sm text-ink-soft">{plan.series}</div>}
          <div className="text-sm text-ink-soft">
            {formatTime(plan.date)}, durée {formatDuration(totalDuration(plan))}
          </div>
        </div>
        <PostArches plan={plan} past={past} />
      </div>
      <ChevronRight className="hidden size-4 shrink-0 text-ink-soft sm:block" aria-hidden />
    </Link>
  )
}
