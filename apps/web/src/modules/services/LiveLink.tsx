import type { Plan } from '@rassemble/shared'
import { Radio } from 'lucide-react'
import { ButtonLink } from '../../components/ui/Button'
import { serverNow } from '../../lib/serverClock'
import { useAppStore } from '../../store/useAppStore'
import { isLiveDay } from './live'

/** Only on the day of the service. Shown wherever its order of service can be opened. */
export function LiveLink({ plan, className }: { plan: Plan; className?: string }) {
  const timeZone = useAppStore((s) => s.timeZone)
  if (!isLiveDay(plan, timeZone, serverNow())) return null
  return (
    <ButtonLink to={`/live/${plan.id}`} className={className}>
      <Radio className="size-4" aria-hidden /> Suivre en direct
    </ButtonLink>
  )
}
