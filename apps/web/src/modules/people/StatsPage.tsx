import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PageHeader } from '../../components/ui/PageHeader'
import { PeriodFields } from '../../components/ui/PeriodFields'
import { periodError } from '../../lib/period'
import { usePeriod } from '../../lib/usePeriod'
import { useAppStore } from '../../store/useAppStore'
import { StatsLimits } from './StatsLimits'
import { StatsReport } from './StatsReport'
import { lastTwelveMonths } from './statsUtils'

/** Admin: the community in figures. Totals only, and nothing about the gifts. */
export function StatsPage() {
  const timeZone = useAppStore((s) => s.timeZone)
  const { period, setPeriod } = usePeriod(lastTwelveMonths(timeZone))
  const error = periodError(period)

  return (
    <>
      <Link to="/people" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Personnes
      </Link>
      <PageHeader title="Statistiques" subtitle="La communauté en chiffres : des totaux seulement, aucun nom" />
      <PeriodFields period={period} onChange={setPeriod} />
      {error ? (
        <p role="alert" className="mb-6 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : (
        <StatsReport key={`${period.from} ${period.to}`} period={period} />
      )}
      <StatsLimits />
    </>
  )
}
