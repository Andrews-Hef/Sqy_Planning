import { CalendarX } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { colorOf } from '../../app/modules'
import { useAccess } from '../../app/useAccess'
import { AccentZone } from '../../components/ui/AccentZone'
import { BackLink } from '../../components/ui/BackLink'
import { Card } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { EmptyState } from '../../components/ui/PageHeader'
import { formatLongDate } from '../../lib/format'
import { usePageTitle } from '../../lib/pageTitle'
import { serverNow } from '../../lib/serverClock'
import { useSave } from '../../lib/useSave'
import { useWakeLock } from '../../lib/useWakeLock'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { liveStatus } from './live'
import { LiveView } from './LiveView'

/** After the moment changes, the buttons wait: a second tap meant for the former one would skip one. */
const SETTLE_MS = 700

/** The order of service followed live, for those who lead it and those who watch. Reloaded like every page (lib/realtime.ts). */
export function LivePage() {
  const { planId } = useParams()
  const plan = useAppStore((s) => s.plans.find((p) => p.id === planId))
  const timeZone = useAppStore((s) => s.timeZone)
  const startLive = useAppStore((s) => s.startLive)
  const moveLive = useAppStore((s) => s.moveLive)
  const stopLive = useAppStore((s) => s.stopLive)
  const peopleById = usePeopleById()
  const planning = useAccess().can('planning')
  const { error, saving, save } = useSave()
  const [now, setNow] = useState(() => serverNow())
  const [settled, setSettled] = useState<string>()
  const moment = `${plan?.live?.itemId} ${plan?.live?.endedAt}`

  useEffect(() => {
    const timer = setInterval(() => setNow(serverNow()), 500)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    const timer = setTimeout(() => setSettled(moment), SETTLE_MS)
    return () => clearTimeout(timer)
  }, [moment])

  const status = plan && liveStatus(plan, timeZone, now)
  useWakeLock(status === 'idle' || status === 'running')
  usePageTitle('En direct')

  return (
    <AccentZone color={colorOf('services')} className="min-h-full accent-page">
      <main className="mx-auto max-w-2xl px-4 pt-[max(1rem,var(--banner,0px),env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <BackLink to={planning ? `/services/plans/${planId}` : '/portal'}>{planning ? 'Retour au culte' : 'Retour au portail'}</BackLink>
        {!plan ? (
          <Card>
            <EmptyState icon={<CalendarX className="size-6" />} title="Culte introuvable" page />
          </Card>
        ) : (
          <>
            <h1 className="mb-4 text-xl font-bold wrap-anywhere">
              {plan.title} <span className="block text-sm font-normal text-ink-soft">{formatLongDate(plan.date)}</span>
            </h1>
            {error && <ErrorMessage className="mb-3">{error}</ErrorMessage>}
            <LiveView
              plan={plan}
              now={now}
              timeZone={timeZone}
              peopleById={peopleById}
              canRun={planning}
              busy={saving || settled !== moment}
              onStart={() => void save(() => startLive(plan.id))}
              onMove={(from, direction) => void save(() => moveLive(plan.id, from, direction))}
              onStop={() => void save(() => stopLive(plan.id))}
            />
          </>
        )}
      </main>
    </AccentZone>
  )
}
