import { ArrowLeft, Download, Music } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Field, Input } from '../../components/ui/Field'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { downloadCsv } from '../../lib/download'
import { useAppStore } from '../../store/useAppStore'
import { ServicesNav } from './ServicesNav'
import { buildSongReport, defaultPeriod, periodError, songReportCsv } from './songReport'
import { SongReportList } from './SongReportList'

/** Which songs were sung over a period, for copyright reporting. */
export function SongReportPage() {
  const plans = useAppStore((s) => s.plans)
  const songs = useAppStore((s) => s.songs)
  const timeZone = useAppStore((s) => s.timeZone)
  // Kept in the address, so that coming back from a plan finds the same period.
  const [params, setParams] = useSearchParams()
  const initial = defaultPeriod(timeZone)
  const from = params.get('du') ?? initial.from
  const to = params.get('au') ?? initial.to
  const error = periodError({ from, to })
  const setPeriod = (du: string, au: string) => setParams({ du, au }, { replace: true })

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

      <div className="mb-3 flex flex-wrap gap-4">
        <Field label="Du">
          <Input type="date" value={from} onChange={(e) => setPeriod(e.target.value, to)} />
        </Field>
        <Field label="Au">
          <Input type="date" value={to} onChange={(e) => setPeriod(from, e.target.value)} />
        </Field>
      </div>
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
