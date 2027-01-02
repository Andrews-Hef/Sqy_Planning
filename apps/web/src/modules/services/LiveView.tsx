import type { Person, Plan } from '@rassemble/shared'
import { ChevronLeft, ChevronRight, Play, CircleStop } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { addMinutes, cn, formatTime } from '../../lib/format'
import { delayLabel, delayMs, elapsedLabel, liveMoments, liveStatus } from './live'
import { leadNames } from './planItems'
import { itemOffsets } from './planUtils'

interface Props {
  plan: Plan
  /** The server's clock. */
  now: number
  timeZone: string
  peopleById: Map<string, Pick<Person, 'firstName' | 'lastName'>>
  /** Whether this account may change the plan: only then are there buttons. */
  canRun: boolean
  busy: boolean
  onStart: () => void
  onMove: (from: string, direction: -1 | 1) => void
  onStop: () => void
}

/** Where the service stands, readable from afar. */
export function LiveView({ plan, now, timeZone, peopleById, canRun, busy, onStart, onMove, onStop }: Props) {
  const status = liveStatus(plan, timeZone, now)
  const running = status === 'running'
  const { current, previous, next } = running ? liveMoments(plan) : {}
  const delay = running ? delayMs(plan, now) : undefined
  const offsets = itemOffsets(plan)
  const currentAt = current ? plan.items.indexOf(current) : -1
  const elapsed = running && plan.live ? now - Date.parse(plan.live.itemStartedAt) : 0
  const who = (item: Plan['items'][number]) => leadNames(item, peopleById) || item.role
  const over = !!current && elapsed > current.durationMin * 60_000

  return (
    <>
      {/* Announced when the moment changes; the counters are not, they would never stop. */}
      <p className="sr-only" aria-live="polite">
        {current ? `En cours : ${current.title}` : status === 'ended' ? 'Culte terminé' : ''}
      </p>

      {delay !== undefined && (
        <p
          className={cn(
            'mb-3 rounded-2xl px-4 py-2 text-center text-xl font-bold sm:text-2xl',
            delay >= 60_000 ? 'bg-amber-100 text-amber-900' : delay <= -60_000 ? 'bg-sky-100 text-sky-900' : 'bg-green-100 text-green-900',
          )}
        >
          {delayLabel(delay)}
        </p>
      )}

      {current ? (
        <Card className="p-4 wrap-anywhere sm:p-6">
          <p className="text-sm font-semibold text-(--accent)">En cours</p>
          <h2 className="mt-1 text-3xl font-bold tracking-tight sm:text-5xl">{current.title}</h2>
          {who(current) && <p className="mt-2 text-xl sm:text-2xl">{who(current)}</p>}
          <div role="timer" aria-label="Temps écoulé" className={cn('mt-3 text-6xl font-bold tabular-nums sm:text-8xl', over && 'text-amber-700')}>
            {elapsedLabel(elapsed)}
          </div>
          <p className="text-ink-soft">
            Durée prévue : {current.durationMin} min{over && ' (dépassée)'}
          </p>
        </Card>
      ) : (
        <Card className="p-6 text-center">
          <p className="text-lg font-semibold">
            {status === 'otherDay' && 'Le suivi en direct n’est possible que le jour du culte.'}
            {status === 'idle' && 'Le direct n’a pas encore commencé.'}
            {status === 'ended' && 'Culte terminé.'}
            {running && 'Aucun moment en cours.'}
          </p>
          {status === 'ended' && plan.live?.endedAt && (
            <p className="text-ink-soft">
              De {formatTime(plan.live.startedAt)} à {formatTime(plan.live.endedAt)}
            </p>
          )}
        </Card>
      )}

      {running && current && (
        <p className="mt-3 px-1 text-lg wrap-anywhere">
          <span className="font-semibold text-ink-soft">Ensuite : </span>
          {next ? `${next.title}${who(next) ? ` (${who(next)})` : ''}` : 'fin du culte'}
        </p>
      )}

      {canRun && status !== 'otherDay' && (
        <div className="mt-4 flex flex-wrap gap-2">
          {current ? (
            <>
              <Button variant="secondary" className="min-h-14 flex-1" disabled={busy || !previous} onClick={() => onMove(current.id, -1)}>
                <ChevronLeft className="size-5" aria-hidden /> Précédent
              </Button>
              {next && (
                <Button className="min-h-14 flex-2 text-lg" disabled={busy} onClick={() => onMove(current.id, 1)}>
                  Suivant <ChevronRight className="size-5" aria-hidden />
                </Button>
              )}
              <Button variant={next ? 'ghost' : 'primary'} className={cn('min-h-11', next ? 'w-full' : 'min-h-14 flex-2 text-lg')} disabled={busy} onClick={onStop}>
                <CircleStop className="size-4" aria-hidden /> Terminer
              </Button>
            </>
          ) : (
            <>
              <Button className="min-h-14 flex-1 text-lg" disabled={busy} onClick={onStart}>
                <Play className="size-5" aria-hidden /> {status === 'ended' ? 'Relancer' : running ? 'Reprendre au début' : 'Lancer le direct'}
              </Button>
              {running && (
                <Button variant="ghost" className="min-h-11 w-full" disabled={busy} onClick={onStop}>
                  <CircleStop className="size-4" aria-hidden /> Terminer
                </Button>
              )}
            </>
          )}
        </div>
      )}

      <h2 className="mt-8 mb-2 font-semibold">Déroulé</h2>
      <Card className="overflow-hidden p-1">
        <ol className="divide-y divide-line">
          {plan.items.map((item, i) => (
            <li
              key={item.id}
              aria-current={item === current ? 'step' : undefined}
              className={cn(
                'flex gap-3 px-3 py-2.5 wrap-anywhere',
                item.kind === 'header' && 'bg-(--accent)/5 text-sm font-bold',
                item === current && 'rounded-2xl bg-(--accent)/15',
                i < currentAt && 'text-ink-soft',
              )}
            >
              <span className="w-12 shrink-0 text-sm font-semibold tabular-nums">{formatTime(addMinutes(plan.date, offsets[i]))}</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{item.title}</p>
                {item.kind !== 'header' && <p className="text-sm text-ink-soft">{[who(item), `${item.durationMin} min`].filter(Boolean).join(' · ')}</p>}
              </div>
            </li>
          ))}
        </ol>
      </Card>
    </>
  )
}
