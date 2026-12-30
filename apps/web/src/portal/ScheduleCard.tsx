import { Check, Clock, Music, X } from 'lucide-react'
import { useState } from 'react'
import { AssignmentBadge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { formatLongDate, formatTime } from '../lib/format'
import { PlanChartsModal } from '../modules/services/PlanChartsModal'
import { useAppStore } from '../store/useAppStore'
import type { MyAssignment } from './useMySchedule'

/** One service the member is scheduled for, with accept / decline when pending. */
export function ScheduleCard({ item, readOnly }: { item: MyAssignment; readOnly?: boolean }) {
  const setStatus = useAppStore((s) => s.setAssignmentStatus)
  const { plan, assignment, teamName } = item
  const [charts, setCharts] = useState(false)
  // Several cards share the same buttons.
  const about = `${plan.title}, ${formatLongDate(plan.date)}`

  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold tracking-wide text-(--accent) uppercase">{formatLongDate(plan.date)}</div>
          <div className="mt-0.5 font-semibold">{plan.title}</div>
          <div className="mt-0.5 flex items-center gap-1.5 text-sm text-ink-soft">
            <Clock className="size-3.5 shrink-0" /> <span className="min-w-0">{formatTime(plan.date)} · {assignment.position} ({teamName})</span>
          </div>
        </div>
        <AssignmentBadge status={assignment.status} />
      </div>
      {!readOnly && assignment.status === 'pending' && (
        <div className="mt-3 flex gap-2">
          <Button size="sm" className="flex-1" aria-label={`J’accepte : ${about}`} onClick={() => setStatus(plan.id, assignment.id, 'confirmed')}>
            <Check className="size-4" /> J’accepte
          </Button>
          <Button size="sm" variant="secondary" className="flex-1" aria-label={`Je ne peux pas : ${about}`} onClick={() => setStatus(plan.id, assignment.id, 'declined')}>
            <X className="size-4" /> Je ne peux pas
          </Button>
        </div>
      )}
      {!readOnly && assignment.status !== 'pending' && (
        <button
          type="button"
          onClick={() => setStatus(plan.id, assignment.id, assignment.status === 'confirmed' ? 'declined' : 'confirmed')}
          className="mt-2 text-xs font-semibold text-ink-soft hover:text-ink hover:underline"
        >
          {assignment.status === 'confirmed' ? 'Finalement, je ne suis plus disponible' : 'Finalement, je suis disponible'}
          <span className="sr-only"> : {about}</span>
        </button>
      )}
      {plan.items.some((it) => it.kind === 'song') && (
        <Button size="sm" variant="ghost" className="mt-2" aria-label={`Chants et accords : ${about}`} onClick={() => setCharts(true)}>
          <Music className="size-4" /> Chants et accords
        </Button>
      )}
      <PlanChartsModal open={charts} onClose={() => setCharts(false)} plan={plan} />
    </Card>
  )
}
