import { ArrowLeft, Download, Music } from 'lucide-react'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { PeriodFields } from '../../components/ui/PeriodFields'
import { downloadCsv } from '../../lib/download'
import { periodError } from '../../lib/period'
import { usePeriod } from '../../lib/usePeriod'
import { useAppStore } from '../../store/useAppStore'
import { ServicesNav } from './ServicesNav'
import { buildSongReport, defaultPeriod, songReportCsv } from './songReport'
import { SongReportList } from './SongReportList'

/** Which songs were sung over a period, for copyright reporting. */
export function SongReportPage() {
  const plans = useAppStore((s) => s.plans)
  const songs = useAppStore((s) => s.songs)
  const timeZone = useAppStore((s) => s.timeZone)
  const { period, setPeriod } = usePeriod(defaultPeriod(timeZone))
  const { from, to } = period
  const error = periodError({ from, to })

  const report = useMemo(() => buildSongReport(plans, songs, { from, to }, timeZone), [plans, songs, from, to, timeZone])
  const empty = Object.values(report).every((rows) => rows.length === 0)

  return (
    <>
      <ServicesNav />
      <Link to="/services/songs" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Chants
      </Link>
      <PageHeader
        title="Rapport des chants"
        subtitle="Les chants chantés sur une période, avec leur auteur et leur numéro CCLI"
        actions={
          <Button variant="secondary" disabled={error !== undefined || empty} onClick={() => downloadCsv(songReportCsv(report), `rapport-chants-${from}-${to}.csv`)}>
            <Download className="size-4" /> Exporter (CSV)
          </Button>
        }
      />

      <PeriodFields period={period} onChange={setPeriod} />
      <p className="mb-6 max-w-2xl text-sm text-ink-soft">
        Un chant compte une fois par célébration, même s’il est plusieurs fois dans le même déroulé (« 2× » à côté de la date). Seules les célébrations passées comptent, à partir de trois heures après leur début. Les deux dates sont incluses (fuseau {timeZone}).
      </p>

      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : empty ? (
        <Card>
          <EmptyState icon={<Music className="size-6" />} title="Aucun chant sur cette période">
            Aucune célébration passée entre ces deux dates ne contient de chant.
          </EmptyState>
        </Card>
      ) : (
        <div className="space-y-6">
          <SongReportList title="Chants avec un numéro CCLI" rows={report.withCcli} />
          <SongReportList title="Chants sans numéro CCLI" subtitle="Ajoutez le numéro dans la fiche du chant, s’il en a un." rows={report.withoutCcli} />
          <SongReportList
            title="Éléments « chant » non reliés à la bibliothèque"
            subtitle="Regroupés par titre. Choisissez le chant dans le déroulé pour connaître son auteur et son numéro."
            rows={report.unlinked}
          />
        </div>
      )}
    </>
  )
}
