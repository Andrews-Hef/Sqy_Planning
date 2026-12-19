import type { Plan, Team } from '@rassemble/shared'

export function staffing(plan: Plan, teams: Team[]) {
  const needed = teams.reduce((n, t) => n + t.positions.length, 0)
  const confirmed = plan.assignments.filter((a) => a.status === 'confirmed').length
  const pending = plan.assignments.filter((a) => a.status === 'pending').length
  const declined = plan.assignments.filter((a) => a.status === 'declined').length
  return { needed, confirmed, pending, declined }
}

export const totalDuration = (plan: Plan) => plan.items.reduce((n, it) => n + it.durationMin, 0)

/** Start offset in minutes of every item, in order. */
export function itemOffsets(plan: Plan) {
  let t = 0
  return plan.items.map((it) => {
    const start = t
    t += it.durationMin
    return start
  })
}
