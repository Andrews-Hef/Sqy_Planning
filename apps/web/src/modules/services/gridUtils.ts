import type { Assignment, OpenPosition, Plan, Team } from '@rassemble/shared'
import { addDays, dayFormatter, todayIn } from '../../lib/churchTime'
import { isUpcoming } from '../../lib/format'
import { openPositionOf, neededPositions, positionsFor, seatsLeft, teamsForPlan } from './planUtils'

export const GRID_WEEKS = [4, 8, 12] as const

/** Upcoming plans until the end of the day `weeks` weeks from now at the church, in order; one service type or all. */
export function plansWithin(plans: Plan[], weeks: number, timeZone: string, serviceTypeId = '', now = new Date()) {
  const dayOf = dayFormatter(timeZone)
  const last = addDays(todayIn(timeZone, now), weeks * 7)
  return plans
    .filter((p) => isUpcoming(p.date) && dayOf(p.date) <= last && (!serviceTypeId || p.serviceTypeId === serviceTypeId))
    .sort((a, b) => a.date.localeCompare(b.date))
}

export interface GridCell {
  plan: Plan
  /** False when this position is not needed on this plan. */
  applicable: boolean
  assignments: Assignment[]
  /** Nobody scheduled, or everyone declined. */
  vacant: boolean
  /** Seats left when members may sign up for this position; absent when it is closed. */
  openSeats?: number
}

export interface GridRow {
  position: string
  /** No longer one of the team's positions, but someone is still scheduled on it. */
  removed: boolean
  cells: GridCell[]
}

/** One group per team serving on at least one plan, one row per position, one cell per plan. */
export function buildGrid(plans: Plan[], teams: Team[], openPositions: OpenPosition[] = []): { team: Team; rows: GridRow[] }[] {
  const teamsOf = new Map(plans.map((p) => [p.id, new Set(teamsForPlan(p, teams).map((t) => t.id))]))
  return teams
    .filter((team) => plans.some((p) => teamsOf.get(p.id)?.has(team.id)))
    .map((team) => {
      const needed = plans.map((p) => (teamsOf.get(p.id)?.has(team.id) ? positionsFor(team, p) : []))
      return {
        team,
        rows: [...new Set(needed.flat())].map((position) => ({
          position,
          removed: !team.positions.includes(position),
          cells: plans.map((plan, i) => {
            const applicable = needed[i].includes(position)
            const assignments = plan.assignments.filter((a) => a.teamId === team.id && a.position === position)
            const open = applicable ? openPositionOf(openPositions, plan, team, position) : undefined
            return {
              plan,
              applicable,
              assignments,
              vacant: applicable && neededPositions(team, plan).includes(position) && assignments.every((a) => a.status === 'declined'),
              ...(open && { openSeats: seatsLeft(open, plan) }),
            }
          }),
        })),
      }
    })
}

/** Positions still to fill, per plan id. */
export function vacancies(grid: { rows: GridRow[] }[]) {
  const counts = new Map<string, number>()
  for (const cell of grid.flatMap((g) => g.rows.flatMap((r) => r.cells))) {
    if (cell.vacant) counts.set(cell.plan.id, (counts.get(cell.plan.id) ?? 0) + 1)
  }
  return counts
}
