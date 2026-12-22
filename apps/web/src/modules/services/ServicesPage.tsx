import { CalendarPlus, CalendarX, ChevronRight, Clock } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { cn, formatDuration, formatLongDate, formatTime, isUpcoming } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import type { Plan } from '@rassemble/shared'
import { PlanFormModal } from './PlanFormModal'
import { ServicesNav } from './ServicesNav'
import { staffing, totalDuration } from './planUtils'

export function ServicesPage() {
  const plans = useAppStore((s) => s.plans)
  const serviceTypes = useAppStore((s) => s.serviceTypes)
  const navigate = useNavigate()
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming')
  const [creating, setCreating] = useState(false)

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

      <div className="mb-6 inline-flex rounded-full border border-line bg-white p-1" role="tablist" aria-label="Période">
        {(
          [
            ['upcoming', 'À venir'],
            ['past', 'Passées'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              'rounded-full px-4 py-1.5 text-sm font-semibold transition',
              tab === key ? 'bg-(--accent) text-white shadow-sm' : 'text-ink-soft hover:text-ink',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="space-y-8">
        {serviceTypes.map((type) => {
          const typePlans = visible.filter((p) => p.serviceTypeId === type.id)
          if (typePlans.length === 0) return null
          return (
            <section key={type.id}>
              <h2 className="mb-3 flex items-baseline gap-2 font-semibold">
                {type.name}
                <span className="text-sm font-normal text-ink-soft">{typePlans.length} plan{typePlans.length > 1 ? 's' : ''}</span>
              </h2>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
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
          <div>
            <div className="text-xs font-semibold tracking-wide text-(--accent) uppercase">{formatLongDate(plan.date)}</div>
            <div className="mt-1 font-semibold">{plan.title}</div>
            {plan.series && <div className="text-sm text-ink-soft">{plan.series}</div>}
          </div>
          <ChevronRight className="size-4 text-slate-300 transition group-hover:text-(--accent)" />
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
            {declined > 0 && <span className="text-red-600">{declined} refusé{declined > 1 ? 's' : ''}</span>}
          </div>
        </div>
      </Card>
    </Link>
  )
}
