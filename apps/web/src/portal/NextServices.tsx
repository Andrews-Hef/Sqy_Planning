import type { Plan } from '@rassemble/shared'
import { Church } from 'lucide-react'
import { formatLongDate, formatTime, isUpcoming } from '../lib/format'
import { useAppStore } from '../store/useAppStore'

const SOON = 14 * 86_400_000

/**
 * The next service, then the next of each other kind within two weeks: the weekly prayer evening is not hidden
 * behind the worship service, and next year's Christmas vigil can wait.
 */
function nextOfEachType(plans: Plan[]): Plan[] {
  const next = new Map<string, Plan>()
  for (const plan of plans.filter((p) => isUpcoming(p.date)).sort((a, b) => a.date.localeCompare(b.date))) {
    if (!next.has(plan.serviceTypeId)) next.set(plan.serviceTypeId, plan)
  }
  return [...next.values()].filter((p, i) => i === 0 || Date.parse(p.date) < Date.now() + SOON)
}

/** The next services, a line each. Open to all: they are not events one signs up for. */
export function NextServices() {
  const plans = nextOfEachType(useAppStore((s) => s.plans))
  if (plans.length === 0) return null
  return (
    <div className="flex items-start gap-2 text-sm wrap-anywhere">
      <Church className="mt-0.5 size-4 shrink-0 text-(--accent)" aria-hidden />
      <div className="space-y-1">
        {plans.map((p) => (
          <p key={p.id}>
            <span className="font-semibold">{p.title}</span> : {formatLongDate(p.date).toLowerCase()} à {formatTime(p.date)}
          </p>
        ))}
        <p className="text-ink-soft">Ouvert à tous, sans inscription.</p>
      </div>
    </div>
  )
}
