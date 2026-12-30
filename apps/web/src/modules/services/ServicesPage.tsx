import { CalendarPlus, CalendarX, ChevronRight, Clock } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { HistoryPending } from '../../components/ui/HistoryPending'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { Tabs } from '../../components/ui/Tabs'
import { formatDuration, formatLongDate, formatTime, isUpcoming, plural } from '../../lib/format'
import { usePastPlans } from '../../lib/useHistory'
import { useAppStore } from '../../store/useAppStore'
import type { Plan } from '@rassemble/shared'
import { PlanFormModal } from './PlanFormModal'
import { ServicesNav } from './ServicesNav'
import { staffing, totalDuration } from './planUtils'

const TABS = [
  { id: 'upcoming', label: 'À venir' },
  { id: 'past', label: 'Passées' },
] as const

export function ServicesPage() {
  const plans = useAppStore((s) => s.plans)
  const serviceTypes = useAppStore((s) => s.serviceTypes)
  const navigate = useNavigate()
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming')
  const [creating, setCreating] = useState(false)

  const { ready, error, retry } = usePastPlans(tab === 'past')
  const visible = plans.filter((p) => (tab === 'upcoming' ? isUpcoming(p.date) : !isUpcoming(p.date)))
  if (tab === 'past') visible.reverse()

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
          {serviceTypes.map((type) => {
            const typePlans = visible.filter((p) => p.serviceTypeId === type.id)
            if (typePlans.length === 0) return null
            return (
              <section key={type.id}>
                <h2 className="mb-3 flex items-baseline gap-2 font-semibold">
                  <span className="min-w-0">{type.name}</span>
                  <span className="shrink-0 text-sm font-normal text-ink-soft">{plural(typePlans.length, 'plan')}</span>
                </h2>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {typePlans.map((plan) => (
                    <PlanCard key={plan.id} plan={plan} />
                  ))}
                </div>
              </section>
            )
          })}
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

function PlanCard({ plan }: { plan: Plan }) {
  const teams = useAppStore((s) => s.teams)
  const { needed, confirmed, pending, declined } = staffing(plan, teams)
  const pct = (n: number) => `${(n / needed) * 100}%`

  return (
    <Link to={`/services/plans/${plan.id}`} className="group block">
      <Card className="h-full p-4 transition group-hover:border-(--accent)/40 group-hover:shadow-md">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold tracking-wide text-(--accent) uppercase">{formatLongDate(plan.date)}</div>
            <div className="mt-1 font-semibold">{plan.title}</div>
            {plan.series && <div className="text-sm text-ink-soft">{plan.series}</div>}
          </div>
          <ChevronRight className="size-4 shrink-0 text-slate-300 transition group-hover:text-(--accent)" />
        </div>
        <div className="mt-3 flex items-center gap-1.5 text-sm text-ink-soft">
          <Clock className="size-3.5" /> {formatTime(plan.date)} · {formatDuration(totalDuration(plan))}
        </div>

        {/* Staffing bar: confirmed / pending / declined out of needed positions */}
        <div className="mt-4">
          <div className="flex h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden>
            <div className="bg-green-500" style={{ width: pct(confirmed) }} />
            <div className="bg-amber-400" style={{ width: pct(pending) }} />
            <div className="bg-red-400" style={{ width: pct(declined) }} />
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 text-xs text-ink-soft">
            <span>
              <b className="text-ink">{confirmed}</b>/{needed} confirmés
            </span>
            {pending > 0 && <span className="text-amber-700">{pending} en attente</span>}
            {declined > 0 && <span className="text-red-600">{plural(declined, 'refusé')}</span>}
          </div>
        </div>
      </Card>
    </Link>
  )
}
