/**
 * Proposition d'affectations pour les places vides d'une célébration.
 * Règles pures, sans hasard : la lecture et l'écriture en base sont dans proposal.controller.ts.
 */
import type { Assignment, DayMoment, PlanProposal, ProposedAssignment } from '@rassemble/shared'
import { today } from '../calendar/rules'
import { dayMoment, isInTeam, isOffered } from './rules'

export interface Volunteer {
  id: string
  firstName: string
  lastName: string
  status: string
  tags: string[]
  /** Declared unavailable on the day of the plan. */
  unavailable: boolean
  /** Dates of their other services, past and upcoming, except those they declined. */
  services: Date[]
  /** Null: no limit. */
  maxPerMonth: number | null
  /** Empty: no preferred type. */
  preferredTypeIds: string[]
  /** Empty: no preferred part of the day. */
  preferredMoments: DayMoment[]
  householdId: string | null
  /** Prefers to serve on the same day as their household. */
  prefersHousehold: boolean
}

export interface ProposalTeam {
  id: string
  name: string
  tag: string
  leaderId: string | null
  positions: string[]
  serviceTypes: { id: string }[]
}

export interface Situation {
  plan: { date: Date; serviceTypeId: string; assignments: Omit<Assignment, 'id'>[]; openPositions: { teamId: string; position: string; seats: number }[] }
  /** In display order. */
  teams: ProposalTeam[]
  people: Volunteer[]
  /** Households with someone serving on the day of the plan, on this plan or another. */
  servingHouseholds: string[]
}

interface Seats {
  team: ProposalTeam
  position: string
  /** Seats still to fill. */
  count: number
}

/**
 * Positions with nobody, or with fewer people than the seats opened to sign-ups. As for sign-ups,
 * someone who declined takes no seat.
 */
export function emptySeats({ plan, teams }: Situation): Seats[] {
  return teams.flatMap((team) =>
    team.positions
      .filter((position) => isOffered({ position, plan, team }))
      .flatMap((position) => {
        const here = (x: { teamId: string; position: string }) => x.teamId === team.id && x.position === position
        const wanted = plan.openPositions.find(here)?.seats ?? 1
        const count = wanted - plan.assignments.filter((a) => here(a) && a.status !== 'declined').length
        return count > 0 ? [{ team, position, count }] : []
      }),
  )
}

type Obstacle = 'declined' | 'onPlan' | 'unavailable' | 'busy' | 'limit'

/** Said of one person, then of n people. */
const OBSTACLES: Record<Obstacle, { one: string; many: (n: number) => string }> = {
  declined: { one: 'a refusé de servir à cette célébration', many: (n) => `${n} ${n > 1 ? 'ont' : 'a'} refusé` },
  onPlan: { one: 'sert déjà à cette célébration', many: (n) => `${n} déjà à un autre poste` },
  unavailable: { one: 'est indisponible ce jour-là', many: (n) => `${n} indisponible${n > 1 ? 's' : ''}` },
  busy: { one: 'sert déjà ce jour-là', many: (n) => `${n} déjà en service ce jour-là` },
  limit: { one: 'a atteint son nombre de services souhaité pour ce mois', many: (n) => `${n} au maximum souhaité ce mois-ci` },
}

const month = (date: Date) => today(date).slice(0, 7)

/**
 * Why a team member cannot be suggested on this plan, or null. One assignment per person and plan:
 * whoever declined one is left alone for the whole plan, since their answer is never replaced.
 */
export function obstacle(person: Volunteer, plan: Situation['plan']): Obstacle | null {
  const existing = plan.assignments.find((a) => a.personId === person.id)
  if (existing) return existing.status === 'declined' ? 'declined' : 'onPlan'
  if (person.unavailable) return 'unavailable'
  if (person.services.some((d) => today(d) === today(plan.date))) return 'busy'
  if (person.maxPerMonth !== null && person.services.filter((d) => month(d) === month(plan.date)).length >= person.maxPerMonth) return 'limit'
  return null
}

const YEAR_MS = 365 * 24 * 3_600_000

function history({ services, preferredTypeIds, preferredMoments }: Volunteer, { date, serviceTypeId }: Situation['plan']) {
  const before = services.filter((d) => d < date)
  return {
    lastServedOn: before.map((d) => today(d)).sort().at(-1),
    servedCount: before.filter((d) => date.getTime() - d.getTime() <= YEAR_MS).length,
    prefersOtherTypes: preferredTypeIds.length > 0 && !preferredTypeIds.includes(serviceTypeId),
    prefersOtherMoments: preferredMoments.length > 0 && !preferredMoments.includes(dayMoment(date)),
  }
}

/** Negative, zero or positive, whatever the language of the server. */
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** Whether serving that day grants their wish to serve with their household. */
const joinsHousehold = ({ prefersHousehold, householdId }: Volunteer, serving: ReadonlySet<string>) => prefersHousehold && householdId !== null && serving.has(householdId)

/**
 * Who is asked first: those who do not prefer other types, then those who do not prefer other parts of
 * the day, then those who prefer to serve with their household when it serves that day, then the least recent service (never first), then the fewest
 * services. Ties: last name, first name, then id, so the order never changes.
 */
export function ranked(people: Volunteer[], plan: Situation['plan'], serving: ReadonlySet<string> = new Set()) {
  return people
    .map((person) => ({ person, ...history(person, plan) }))
    .sort(
      (a, b) =>
        Number(a.prefersOtherTypes) - Number(b.prefersOtherTypes) ||
        Number(a.prefersOtherMoments) - Number(b.prefersOtherMoments) ||
        Number(joinsHousehold(b.person, serving)) - Number(joinsHousehold(a.person, serving)) ||
        compare(a.lastServedOn ?? '', b.lastServedOn ?? '') ||
        a.servedCount - b.servedCount ||
        compare(a.person.lastName, b.person.lastName) ||
        compare(a.person.firstName, b.person.firstName) ||
        compare(a.person.id, b.person.id),
    )
}

/** Why seats stay empty. `free`: members nothing prevents, so already suggested elsewhere on this plan. */
function emptyReason(team: ProposalTeam, { plan, people }: Situation): string {
  const members = people.filter((p) => isInTeam(p, team))
  if (members.length === 0) return 'L’équipe n’a aucun membre actif.'
  const found = members.map((p) => obstacle(p, plan))
  const count = (o: Obstacle | null) => found.filter((x) => x === o).length
  const details = (Object.keys(OBSTACLES) as Obstacle[]).flatMap((o) => (count(o) ? [OBSTACLES[o].many(count(o))] : []))
  const free = count(null)
  if (free) details.push(`${free} déjà proposé${free > 1 ? 's' : ''} à un autre poste`)
  return `Aucun membre de l’équipe disponible : ${details.join(', ')}.`
}

/**
 * Fills as many seats as possible, asking people in the order of ranked(). When every seat someone
 * could take is already suggested to others, those move to another empty seat they can take, if any:
 * nobody asked earlier loses their place, and existing assignments are never touched.
 * Once someone is suggested, their household counts as serving that day for those still waiting.
 */
export function propose(situation: Situation): PlanProposal {
  const { plan, people } = situation
  const groups = emptySeats(situation)
  const seats = groups.flatMap((g) => Array.from({ length: g.count }, () => g))
  const serving = new Set(situation.servingHouseholds)
  let waiting = ranked(people.filter((p) => obstacle(p, plan) === null), plan, serving)
  /** Person suggested on each seat. */
  const taken = new Map<number, (typeof waiting)[number]>()

  const place = (who: (typeof waiting)[number], tried: Set<number>): boolean => {
    const possible = seats.flatMap(({ team }, i) => (isInTeam(who.person, team) ? [i] : []))
    // A free seat first: nobody moves without need.
    for (const i of [...possible.filter((s) => !taken.has(s)), ...possible.filter((s) => taken.has(s))]) {
      if (tried.has(i)) continue
      tried.add(i)
      const current = taken.get(i)
      if (current && !place(current, tried)) continue
      taken.set(i, who)
      return true
    }
    return false
  }
  while (waiting.length) {
    const [who, ...others] = waiting
    const { householdId } = who.person
    waiting = others
    if (place(who, new Set()) && householdId !== null && !serving.has(householdId)) {
      serving.add(householdId)
      waiting = ranked(others.map((o) => o.person), plan, serving)
    }
  }

  /** Why their wish to serve with their household is granted, if it is. */
  const household = ({ person }: (typeof waiting)[number]): Pick<ProposedAssignment, 'withHousehold'> => {
    if (joinsHousehold(person, new Set(situation.servingHouseholds))) return { withHousehold: 'serving' }
    const relatives = [...taken.values()].flatMap((t) => (t.person.id !== person.id && t.person.householdId ? [t.person.householdId] : []))
    return joinsHousehold(person, new Set(relatives)) ? { withHousehold: 'suggested' } : {}
  }

  return {
    lines: seats.flatMap(({ team, position }, i): ProposedAssignment[] => {
      const who = taken.get(i)
      if (!who) return []
      const { person, lastServedOn, servedCount, prefersOtherTypes, prefersOtherMoments } = who
      return [{ personId: person.id, teamId: team.id, position, ...(lastServedOn && { lastServedOn }), servedCount, prefersOtherTypes, prefersOtherMoments, ...household(who) }]
    }),
    empty: groups.flatMap((group) => {
      const left = seats.filter((s, i) => s === group && !taken.has(i)).length
      return left ? [{ teamId: group.team.id, position: group.position, seats: left, reason: emptyReason(group.team, situation) }] : []
    }),
  }
}

/** What makes the lines an admin kept impossible now, one message each. Empty: they can all be saved. */
export function lineProblems(lines: Omit<Assignment, 'id' | 'status'>[], situation: Situation): string[] {
  const { plan, people } = situation
  const seats = emptySeats(situation)
  return lines.flatMap(({ personId, teamId, position }, index) => {
    const seat = seats.find((s) => s.team.id === teamId && s.position === position)
    const earlier = lines.slice(0, index).filter((l) => l.teamId === teamId && l.position === position).length
    if (!seat || earlier >= seat.count) return [`${position} : ce poste n’est plus à pourvoir.`]
    const person = people.find((p) => p.id === personId)
    if (!person || !isInTeam(person, seat.team)) return [`${position} (${seat.team.name}) : la personne choisie ne fait plus partie de l’équipe.`]
    const problem = obstacle(person, plan)
    return problem ? [`${position} (${seat.team.name}) : ${person.firstName} ${person.lastName} ${OBSTACLES[problem].one}.`] : []
  })
}
