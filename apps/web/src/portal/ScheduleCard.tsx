import { Check, ListOrdered, Music, X } from 'lucide-react'
import { useState } from 'react'
import { AssignmentBadge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { DateTile } from '../components/ui/DateTile'
import { cn, formatLongDate, formatTime } from '../lib/format'
import { LiveLink } from '../modules/services/LiveLink'
import { PlanChartsModal } from '../modules/services/PlanChartsModal'
import { RunSheetModal } from '../modules/services/RunSheetModal'
import { useAppStore } from '../store/useAppStore'
import type { MyAssignment } from './useMySchedule'

/** One service the member is scheduled for, with accept / decline when pending. */
export function ScheduleCard({ item, readOnly }: { item: MyAssignment; readOnly?: boolean }) {
  const setStatus = useAppStore((s) => s.setAssignmentStatus)
  const { plan, assignment, teamName } = item
  const [charts, setCharts] = useState(false)
  const [sheet, setSheet] = useState(false)
  // Several cards share the same buttons.
  const about = `${plan.title}, ${formatLongDate(plan.date)}`

  return (
    <Card className="p-4">
      <div className="flex gap-4">
        <DateTile date={plan.date} size={readOnly ? 'md' : 'lg'} />
        <div className="min-w-0 flex-1 self-center">
          <div className={cn('font-semibold', !readOnly && 'text-lg leading-snug')}>{plan.title}</div>
          <div className="mt-0.5 text-ink-soft">
            {assignment.position}, {teamName}
          </div>
          <div className="text-ink-soft">À {formatTime(plan.date)}</div>
          {(readOnly || assignment.status !== 'pending') && (
            <div className="mt-1.5">
              <AssignmentBadge status={assignment.status} />
            </div>
          )}
        </div>
      </div>
      {!readOnly && assignment.status === 'pending' && (
        <div className="mt-4 flex gap-2">
          <Button className="min-h-11 flex-1" aria-label={`J’accepte : ${about}`} onClick={() => setStatus(plan.id, assignment.id, 'confirmed')}>
            <Check className="size-4" /> J’accepte
          </Button>
          <Button variant="secondary" className="min-h-11 flex-1" aria-label={`Je ne peux pas : ${about}`} onClick={() => setStatus(plan.id, assignment.id, 'declined')}>
            <X className="size-4" /> Je ne peux pas
          </Button>
        </div>
      )}
      {!readOnly && assignment.status !== 'pending' && (
        <button
          type="button"
          onClick={() => setStatus(plan.id, assignment.id, assignment.status === 'confirmed' ? 'declined' : 'confirmed')}
          className="mt-3 block min-h-8 text-left text-sm font-semibold text-ink-soft underline decoration-line underline-offset-4 hover:text-ink hover:decoration-current"
        >
          {assignment.status === 'confirmed' ? 'Finalement, je ne suis plus disponible' : 'Finalement, je suis disponible'}
          <span className="sr-only"> : {about}</span>
        </button>
      )}
      <LiveLink plan={plan} className="mt-3 w-full" />
      {plan.items.some((it) => it.kind === 'song') && (
        <Button size="sm" variant="ghost" className="mt-2 -ml-3" aria-label={`Chants et accords : ${about}`} onClick={() => setCharts(true)}>
          <Music className="size-4" /> Chants et accords
        </Button>
      )}
      {!readOnly && plan.items.length > 0 && (
        <Button size="sm" variant="ghost" className="mt-2 -ml-3" aria-label={`Déroulé et technique : ${about}`} onClick={() => setSheet(true)}>
          <ListOrdered className="size-4" /> Déroulé et technique
        </Button>
      )}
      <RunSheetModal open={sheet} onClose={() => setSheet(false)} plan={plan} />
      <PlanChartsModal open={charts} onClose={() => setCharts(false)} plan={plan} />
    </Card>
  )
}
