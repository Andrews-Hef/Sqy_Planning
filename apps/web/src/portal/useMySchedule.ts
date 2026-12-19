import { useMemo } from 'react'
import { isUpcoming } from '../lib/format'
import { useAppStore } from '../store/useAppStore'
import type { Assignment, Plan } from '@rassemble/shared'

export interface MyAssignment {
  plan: Plan
  assignment: Assignment
  teamName: string
}

/** The signed-in member's service assignments, upcoming first (chronological). */
export function useMySchedule() {
  const plans = useAppStore((s) => s.plans)
  const teams = useAppStore((s) => s.teams)
  const me = useAppStore((s) => s.currentUserId)

  return useMemo(() => {
    const teamName = new Map(teams.map((t) => [t.id, t.name]))
    const all: MyAssignment[] = plans.flatMap((plan) =>
      plan.assignments.filter((a) => a.personId === me).map((assignment) => ({ plan, assignment, teamName: teamName.get(assignment.teamId) ?? '' })),
    )
    return {
      upcoming: all.filter((x) => isUpcoming(x.plan.date)),
      past: all.filter((x) => !isUpcoming(x.plan.date)).reverse(),
    }
  }, [plans, teams, me])
}
