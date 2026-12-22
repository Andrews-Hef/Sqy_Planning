import { AlertTriangle, Download } from 'lucide-react'
import type { ReactNode } from 'react'
import { BarList } from '../../components/charts/BarList'
import { ColumnChart } from '../../components/charts/ColumnChart'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/PageHeader'
import { downloadCsv } from '../../lib/download'
import { formatDateYear } from '../../lib/format'
import type { Period } from '../../lib/period'
import { dayIso } from '../announcements/announcementUtils'
import { ageRows, attendanceColumns, participationRows, peopleColumns, statsCsv, statusRows } from './statsUtils'
import { useStats } from './useStats'

const MAX_LABELS = 6

/** The charts of a valid period. */
export function StatsReport({ period }: { period: Period }) {
  const { data: stats, loading, error, retry } = useStats(period)

  if (loading) {
    return (
      <Card className="mb-6 p-5 text-sm text-ink-soft" role="status">
        Calcul des chiffres…
      </Card>
    )
  }
  if (error || !stats) {
    return (
      <Card role="alert" className="mb-6">
        <EmptyState icon={<AlertTriangle className="size-6" />} title="Les chiffres ne peuvent pas être affichés">
          <p className="mb-3">{error}</p>
          <Button variant="secondary" onClick={retry}>
            Réessayer
          </Button>
        </EmptyState>
      </Card>
    )
  }

  const { active, total, months } = stats
  const activeNote = `Aujourd’hui, sur ${active.total} fiches actives (sans les inactifs)`

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-soft">
          Du {formatDateYear(dayIso(stats.from))} au {formatDateYear(dayIso(stats.to))}. Le premier et le dernier mois ne comptent que les jours de la période.
        </p>
        <Button variant="secondary" onClick={() => downloadCsv(statsCsv(stats), `statistiques-${stats.from}-${stats.to}.csv`)}>
          <Download className="size-4" /> Exporter (CSV)
        </Button>
      </div>
      <div className="mb-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <ChartCard title="Fiches par date d’arrivée" subtitle="Nombre de fiches à la fin de chaque mois">
          <ColumnChart columns={peopleColumns(stats)} caption="Fiches par mois, selon la date d’arrivée" heading="Mois" maxLabels={MAX_LABELS} />
        </ChartCard>
        <ChartCard title="Présences comptées" subtitle="Total des comptages du mois, célébrations et événements ensemble">
          {months.some((m) => m.headcounts > 0) ? (
            <ColumnChart columns={attendanceColumns(stats)} caption="Présences comptées par mois" heading="Mois" maxLabels={MAX_LABELS} />
          ) : (
            <p className="py-6 text-center text-sm text-ink-soft">Aucun comptage sur la période.</p>
          )}
        </ChartCard>
        <ChartCard title="Statuts" subtitle={`Aujourd’hui, sur ${total} fiches`}>
          <BarList rows={statusRows(stats)} caption="Fiches par statut, aujourd’hui" headings={['Statut', 'Fiches']} />
        </ChartCard>
        <ChartCard title="Participation" subtitle={activeNote}>
          <BarList rows={participationRows(stats)} caption="Fiches actives dans un groupe, une équipe ou un foyer" headings={['Participation', 'Fiches']} max={active.total} />
          <p className="mt-4 text-sm text-ink-soft">Une personne peut être dans les trois : ces parts ne s’additionnent pas.</p>
        </ChartCard>
        <ChartCard title="Âges" subtitle={activeNote}>
          <BarList rows={ageRows(stats)} caption="Fiches actives par tranche d’âge, aujourd’hui" headings={['Tranche d’âge', 'Fiches']} />
        </ChartCard>
      </div>
    </>
  )
}

function ChartCard({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader title={title} subtitle={subtitle} />
      <div className="px-5 py-5">{children}</div>
    </Card>
  )
}
