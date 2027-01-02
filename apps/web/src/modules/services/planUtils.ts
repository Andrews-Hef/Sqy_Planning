import { dayFormatter } from '../../lib/churchTime'
import { plural } from '../../lib/format'
import type { AssignmentStatus, OpenPosition, Person, Plan, Team, Unavailability } from '@rassemble/shared'

/** As in the API's scheduling rules, both confirmed and pending assignments count as services. */
export const countsAsService = (status: AssignmentStatus) => status !== 'declined'

/** What deleting a team takes away from the plans. */
export const assignmentCount = (plans: Plan[], teamId: string) => plans.reduce((n, p) => n + p.assignments.filter((a) => a.teamId === teamId).length, 0)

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

/** Added when confirming the deletion of a plan: refusals are not worth a warning. */
export function assignmentsNotice(plan: Plan): string {
  const n = plan.assignments.filter((a) => countsAsService(a.status)).length
  return n ? ` ${plural(n, 'affectation sera supprimée', 'affectations seront supprimées')}, sans que les bénévoles soient prévenus.` : ''
}

/** The positions a plan needs: one removed from the team no longer has to be filled once everyone asked has declined. */
export const neededPositions = (team: Team, plan: Plan) =>
  positionsFor(team, plan).filter((position) => team.positions.includes(position) || plan.assignments.some((a) => a.teamId === team.id && a.position === position && countsAsService(a.status)))

export function staffing(plan: Plan, teams: Team[]) {
  const needed = teamsForPlan(plan, teams).reduce((n, t) => n + neededPositions(t, plan).length, 0)
  const confirmed = plan.assignments.filter((a) => a.status === 'confirmed').length
  const pending = plan.assignments.filter((a) => a.status === 'pending').length
  const declined = plan.assignments.filter((a) => a.status === 'declined').length
  return { needed, confirmed, pending, declined }
}

export type PostState = AssignmentStatus | 'empty'

/** Every post of a plan, those answered first. A post counts once, whoever is asked for it; a refusal only shows while nobody else is asked. */
export function postStates(plan: Plan, teams: Team[]): PostState[] {
  const order: PostState[] = ['confirmed', 'pending', 'declined', 'empty']
  return teamsForPlan(plan, teams)
    .flatMap((team) =>
      neededPositions(team, plan).map((position) => {
        const answers = plan.assignments.filter((a) => a.teamId === team.id && a.position === position).map((a) => a.status)
        return order.find((state) => answers.some((a) => a === state)) ?? 'empty'
      }),
    )
    .sort((a, b) => order.indexOf(a) - order.indexOf(b))
}

/** Whether this start is from before the day from which the store holds every plan: other plans of its month may be missing. */
export const isBeforePlans = (date: string, plansSince: string | undefined, timeZone: string) => plansSince !== undefined && dayFormatter(timeZone)(date) < plansSince

/** Its volunteers can no longer be asked for. */
export const hasStarted = (plan: Plan, now = new Date()) => new Date(plan.date) <= now

/** Whether an admin may open this position to sign-ups: upcoming plan, position still in a team serving on its type. */
export function canOpen(plan: Plan, team: Team, position: string, now = new Date()) {
  return !hasStarted(plan, now) && team.serviceTypeIds.includes(plan.serviceTypeId) && team.positions.includes(position)
}

/** The sign-up opening of a position, if any. */
export const openPositionOf = (openPositions: OpenPosition[], plan: Plan, team: Team, position: string) =>
  openPositions.find((o) => o.planId === plan.id && o.teamId === team.id && o.position === position)

/** Seats left on an open position. Someone who declined takes no seat. */
export function seatsLeft(open: OpenPosition, plan: Plan) {
  const taken = plan.assignments.filter((a) => a.teamId === open.teamId && a.position === open.position && countsAsService(a.status)).length
  return Math.max(0, open.seats - taken)
}

export const seatsLeftLabel = (left: number) => (left === 0 ? 'complet' : plural(left, 'place libre', 'places libres'))

/** Same rule as the API: whoever carries the team's tag, plus its leader. */
export const isInTeam = (person: Person, team: Team) => person.status !== 'inactif' && (!!person.tags?.includes(team.tag) || team.leaderId === person.id)

export interface Offer {
  open: OpenPosition
  plan: Plan
  team: Team
  left: number
}

/** Open positions of someone's teams, by date, on plans where they are not already serving. */
export function offersFor(person: Person, openPositions: OpenPosition[], plans: Plan[], teams: Team[]): Offer[] {
  return openPositions
    .flatMap((open) => {
      const plan = plans.find((p) => p.id === open.planId)
      const team = teams.find((t) => t.id === open.teamId)
      if (!plan || !team || !isInTeam(person, team)) return []
      if (plan.assignments.some((a) => a.personId === person.id && countsAsService(a.status))) return []
      return [{ open, plan, team, left: seatsLeft(open, plan) }]
    })
    .sort((a, b) => a.plan.date.localeCompare(b.plan.date))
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

export interface Conflict {
  /** Declared unavailable on that day. */
  unavailable?: Unavailability
  /** Already scheduled on another plan the same day. */
  otherPlan?: { plan: Plan; position: string }
}

const HOUR_MS = 3_600_000

/**
 * The plans that start at most `hours` from this one, itself left out. Cheap: finding the church's day of a plan is slow,
 * and the screens that compare days do it for each volunteer, with years of plans.
 */
export function plansAround(plan: Plan, plans: Plan[], hours: number) {
  const start = Date.parse(plan.date)
  return plans.filter((p) => p.id !== plan.id && Math.abs(Date.parse(p.date) - start) <= hours * HOUR_MS)
}

/** The longest day, when the clocks go back. */
const DAY_HOURS = 25

/** Why someone might not be able to serve on `plan` (empty object when free). Days are those of the church, as in the API. */
export function conflictFor(personId: string, plan: Plan, plans: Plan[], unavailabilities: Unavailability[], timeZone: string): Conflict {
  const dayOf = dayFormatter(timeZone)
  const day = dayOf(plan.date)
  const unavailable = unavailabilities.find((u) => u.personId === personId && u.startDate <= day && day <= u.endDate)
  let otherPlan: Conflict['otherPlan']
  for (const p of plansAround(plan, plans, DAY_HOURS)) {
    if (dayOf(p.date) !== day) continue
    const a = p.assignments.find((x) => x.personId === personId && countsAsService(x.status))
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
