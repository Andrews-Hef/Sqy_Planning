import { useAccess } from '../../app/useAccess'
import { BackLink } from '../../components/ui/BackLink'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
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
  const { can } = useAccess()
  const timeZone = useAppStore((s) => s.timeZone)
  const { period, setPeriod } = usePeriod(lastTwelveMonths(timeZone))
  const error = periodError(period)

  return (
    <>
      {can('people') && <BackLink to="/people">Personnes</BackLink>}
      <PageHeader title="Statistiques" subtitle="La communauté en chiffres : des totaux seulement, aucun nom" />
      <PeriodFields period={period} onChange={setPeriod} />
      {error ? (
        <ErrorMessage className="mb-6">{error}</ErrorMessage>
      ) : (
        <StatsReport key={`${period.from} ${period.to}`} period={period} />
      )}
      <StatsLimits />
    </>
  )
}
