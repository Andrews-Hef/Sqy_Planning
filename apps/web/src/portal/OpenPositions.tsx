import { Clock, TriangleAlert } from 'lucide-react'
import { useMemo } from 'react'
import { Button } from '../components/ui/Button'
import { Card, EmptyCard } from '../components/ui/Card'
import { formatLongDate, formatTime } from '../lib/format'
import { conflictFor, conflictLabel, offersFor, seatsLeftLabel, type Offer } from '../modules/services/planUtils'
import { useAppStore } from '../store/useAppStore'

/** Positions the signed-in person may take themselves, in the teams they belong to. */
export function OpenPositions() {
  const me = useAppStore((s) => s.people.find((p) => p.id === s.currentUserId))
  const openPositions = useAppStore((s) => s.openPositions)
  const plans = useAppStore((s) => s.plans)
  const teams = useAppStore((s) => s.teams)
  const offers = useMemo(() => (me ? offersFor(me, openPositions, plans, teams) : []), [me, openPositions, plans, teams])

  if (offers.length === 0) return <EmptyCard>Aucun poste ouvert dans vos équipes pour le moment.</EmptyCard>
  return (
    <ul className="space-y-3">
      {offers.map((offer) => (
        <li key={offer.open.id}>
          <OfferCard offer={offer} />
        </li>
      ))}
    </ul>
  )
}

function OfferCard({ offer: { open, plan, team, left } }: { offer: Offer }) {
  const me = useAppStore((s) => s.currentUserId)
  const plans = useAppStore((s) => s.plans)
  const unavailabilities = useAppStore((s) => s.unavailabilities)
  const timeZone = useAppStore((s) => s.timeZone)
  const signUp = useAppStore((s) => s.signUp)
  // Another service the same day is only a warning: the API refuses it when the times overlap.
  const conflict = conflictFor(me, plan, plans, unavailabilities, timeZone)
  const warning = conflictLabel(conflict)

  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="min-w-0">
        <div className="text-xs font-semibold tracking-wide text-(--accent) uppercase">{formatLongDate(plan.date)}</div>
        <div className="mt-0.5 font-semibold">
          {open.position} ({team.name})
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 text-sm text-ink-soft">
          <Clock aria-hidden className="size-3.5 shrink-0" /> <span className="min-w-0">{formatTime(plan.date)} · {plan.title} · {seatsLeftLabel(left)}</span>
        </div>
        {warning && (
          <div className="mt-1 flex items-center gap-1 text-xs text-amber-700">
            <TriangleAlert aria-hidden className="size-3 shrink-0" /> {warning}
          </div>
        )}
      </div>
      <Button size="sm" disabled={left === 0 || !!conflict.unavailable} aria-label={`Je m’inscris : ${open.position}, ${formatLongDate(plan.date)}`} onClick={() => signUp(open.id)}>
        Je m’inscris
      </Button>
    </Card>
  )
}
