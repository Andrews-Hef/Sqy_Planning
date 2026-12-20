import type { Plan, Team, Unavailability } from '@rassemble/shared'

/**
 * Teams shown on a plan: those serving on its service type, plus any team that
 * still has someone scheduled on it (so no assignment is ever hidden).
 */
export function teamsForPlan(plan: Plan, teams: Team[]) {
  const scheduled = new Set(plan.assignments.map((a) => a.teamId))
  return teams.filter((t) => t.serviceTypeIds.includes(plan.serviceTypeId) || scheduled.has(t.id))
}

/** A team's positions, plus positions removed from the team that still have someone scheduled. */
export function positionsFor(team: Team, plan: Plan) {
  const orphans = plan.assignments.filter((a) => a.teamId === team.id && !team.positions.includes(a.position)).map((a) => a.position)
  return [...team.positions, ...new Set(orphans)]
}

export function staffing(plan: Plan, teams: Team[]) {
  const needed = teamsForPlan(plan, teams).reduce((n, t) => n + positionsFor(t, plan).length, 0)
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

/** Local calendar day of an ISO date-time, YYYY-MM-DD. */
export function localDay(iso: string) {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export interface Conflict {
  /** Declared unavailable on that day. */
  unavailable?: Unavailability
  /** Already scheduled on another plan the same day. */
  otherPlan?: { plan: Plan; position: string }
}

/** Why someone might not be able to serve on `plan` (empty object when free). */
export function conflictFor(personId: string, plan: Plan, plans: Plan[], unavailabilities: Unavailability[]): Conflict {
  const day = localDay(plan.date)
  const unavailable = unavailabilities.find((u) => u.personId === personId && u.startDate <= day && day <= u.endDate)
  let otherPlan: Conflict['otherPlan']
  for (const p of plans) {
    if (p.id === plan.id || localDay(p.date) !== day) continue
    const a = p.assignments.find((x) => x.personId === personId && x.status !== 'declined')
    if (a) {
      otherPlan = { plan: p, position: a.position }
      break
    }
  }
  return { ...(unavailable && { unavailable }), ...(otherPlan && { otherPlan }) }
}

/** Short French label for a conflict, or '' when there is none. */
export function conflictLabel(c: Conflict) {
  if (c.unavailable) return c.unavailable.reason ? `Indisponible : ${c.unavailable.reason}` : 'Indisponible ce jour-là'
  if (c.otherPlan) return `Déjà en service ce jour-là (${c.otherPlan.plan.title})`
  return ''
}
