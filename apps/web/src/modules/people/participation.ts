import type { AssignmentStatus, CheckIn, Plan, Team } from '@rassemble/shared'
import { isUpcoming } from '../../lib/format'
import { countsAsService } from '../services/planUtils'

export type Participation =
  | { kind: 'serve'; date: string; planId: string; planTitle: string; label: string; status: AssignmentStatus }
  | { kind: 'checkin'; date: string; eventName: string }

/** Someone's services, those to come included, and check-ins, most recent first. */
export function participation(personId: string, plans: Plan[], teams: Team[], checkIns: CheckIn[]): Participation[] {
  const teamName = new Map(teams.map((t) => [t.id, t.name]))
  const serve = plans.flatMap((plan) =>
    plan.assignments
      .filter((a) => a.personId === personId)
      .map((a) => ({
        kind: 'serve' as const,
        date: plan.date,
        planId: plan.id,
        planTitle: plan.title,
        label: `${a.position} · ${teamName.get(a.teamId) ?? ''}`,
        status: a.status,
      })),
  )
  const attended = checkIns.filter((c) => c.personId === personId).map((c) => ({ kind: 'checkin' as const, date: c.date, eventName: c.eventName }))
  return [...serve, ...attended].sort((a, b) => b.date.localeCompare(a.date))
}

/** The two lists and counters shown on someone's fiche. */
export function participationSummary(history: Participation[]) {
  const upcoming = history.filter((h) => h.kind === 'serve' && isUpcoming(h.date)).reverse()
  const past = history.filter((h) => !isUpcoming(h.date) && (h.kind === 'checkin' || countsAsService(h.status)))
  const servedCount = past.filter((h) => h.kind === 'serve').length
  const attendedCount = past.filter((h) => h.kind === 'checkin').length
  return { upcoming, past, servedCount, attendedCount }
}
