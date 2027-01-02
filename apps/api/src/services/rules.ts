import type { AuthUser, DayMoment } from '@rassemble/shared'
import { can } from '../auth/decorators'
import { overlaps, today, type Slot } from '../calendar/rules'
import type { Prisma } from '../generated/prisma/client'
import { wallClock, zonedInstant } from '../groups/rules'

/** In the order of the day. */
export const DAY_MOMENTS = ['morning', 'afternoon', 'evening'] as const satisfies readonly DayMoment[]

/** A volunteer's preference as `checkPrevious` compares it: types and moments are sets, in no order. It may come from the request. */
export function preferenceFields(preference: object): object {
  const inOrder = ([field, value]: [string, unknown]) => [field, Array.isArray(value) ? value.map(String).sort() : value]
  return Object.fromEntries(Object.entries(preference).map(inOrder))
}

/** A team or a type as `checkPrevious` compares it: the types a team serves on, or the teams of a type, are a set (`field`). It may come from the request. */
export function servingFields<T extends object>(row: T, field: 'serviceTypeIds' | 'teamIds'): T {
  const ids = (row as Record<string, unknown>)[field]
  return Array.isArray(ids) ? { ...row, [field]: ids.map(String).sort() } : row
}

const count = (n: number, one: string, many: string) => (n > 1 ? `${n} ${many}` : `1 ${one}`)

/** What goes with a team. `positions`: those open to sign-ups on plans to come. */
export function teamLossText(assignments: number, positions: number) {
  const lost = [
    ...(assignments ? [`${count(assignments, 'affectation', 'affectations')}, cultes passés compris`] : []),
    ...(positions ? [count(positions, 'poste ouvert aux inscriptions', 'postes ouverts aux inscriptions')] : []),
  ]
  return `Supprimer cette équipe efface aussi ${lost.join(', et ')}.`
}

/** Without any preferred type left, a volunteer is suggested for all of them. */
export const typeLossText = (preferences: number) =>
  `Supprimer ce type le retire aussi des préférences de ${count(preferences, 'bénévole', 'bénévoles')}. Qui n’avait choisi que lui pourra être proposé pour tous les autres types.`

/** Part of the day a plan starts in, on the church's clock. The only place with these limits: the web app receives the result. */
export function dayMoment(start: Date): DayMoment {
  const { time } = wallClock(start)
  if (time < '12:00') return 'morning'
  return time < '18:00' ? 'afternoon' : 'evening'
}

const DAY_MS = 24 * 3_600_000
/** Earliest plan visible to a member who is not scheduled on it. */
export const memberPlansSince = (now = new Date()) => new Date(now.getTime() - DAY_MS)

/**
 * First day from which an admin's /bootstrap holds every plan: the first of last month, at the church. Whole
 * months, so that a day's conflicts and a month's number of services are complete for every plan it holds.
 */
export function plansSince(now = new Date()): string {
  const [year, month] = today(now).split('-').map(Number)
  return new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10)
}

/**
 * Plans /bootstrap gives. Admins get those from `plansSince` on, and read the older ones with GET /history/plans.
 * Members get those to come and those of the last day, which the portal still shows once started. Both get the
 * latest ones where they were scheduled (`served`, see `lastServed`), even if they declined.
 */
export const plansWhere = (user: AuthUser, served: string[], now = new Date()): Prisma.PlanWhereInput => {
  const since = can(user, 'planning') ? zonedInstant(plansSince(now), '00:00') : memberPlansSince(now)
  return { OR: [{ date: { gte: since } }, { id: { in: served } }] }
}

/** The past services the portal shows (« Déjà servis », PortalSchedule): the plans of the user's latest assignments. */
export const lastServed = (user: AuthUser, now = new Date()) =>
  ({ where: { personId: user.personId, plan: { date: { lt: now } } }, orderBy: [{ plan: { date: 'desc' } }, { planId: 'desc' }], take: 6, select: { planId: true } }) satisfies Prisma.AssignmentFindManyArgs

/** Songs a user may load: the library for songs and planning managers, otherwise those of the plans they receive and are assigned to. */
export const songsWhere = (user: AuthUser, served: string[], now = new Date()): Prisma.SongWhereInput =>
  can(user, 'songs') || can(user, 'planning') ? {} : { planItems: { some: { plan: { ...plansWhere(user, served, now), assignments: { some: { personId: user.personId } } } } } }

/**
 * Plans GET /history/plans gives: every one, reduced by `toHistoricalPlanFor` to what each responsibility needs. For
 * someone who only manages events, the calendar shows their own services only, as /bootstrap does.
 */
export const pastPlansWhere = (user: AuthUser): Prisma.PlanWhereInput =>
  (['planning', 'songs', 'teams', 'attendance'] as const).some((p) => can(user, p)) ? {} : { assignments: { some: { personId: user.personId } } }

/** As an admin arranged them. Before they could, several had the same place. */
export const TYPES_ORDER = [{ sortOrder: 'asc' }, { id: 'asc' }] satisfies Prisma.ServiceTypeOrderByWithRelationInput[]

/** Two plans at the same time always come in the same order. */
export const PLANS_ORDER = [{ date: 'asc' }, { id: 'asc' }] satisfies Prisma.PlanOrderByWithRelationInput[]

/**
 * Who belongs to a team. There is no membership table: as for the suggestions in
 * the planning, it is whoever carries the team's tag, plus its leader. Only admins
 * edit tags and leaders, so nobody can add themselves.
 */
export function isInTeam(person: { id: string; status: string; tags: string[] }, team: { tag: string; leaderId: string | null }): boolean {
  return person.status !== 'inactif' && (person.tags.includes(team.tag) || team.leaderId === person.id)
}

/** False once the position left the team, or the team no longer serves on this type of plan. */
export function isOffered(open: { position: string; plan: { serviceTypeId: string }; team: { positions: string[]; serviceTypes: { id: string }[] } }): boolean {
  return open.team.positions.includes(open.position) && open.team.serviceTypes.some((t) => t.id === open.plan.serviceTypeId)
}

export interface SignUpContext {
  plan: Slot
  seats: number
  /** People on this position who have not declined. */
  taken: number
  /** The person declared this day as unavailable. */
  unavailable: boolean
  /** The person's other services, except those they declined. */
  otherServices: Slot[]
}

/** Why someone cannot take a seat on an open position, or null when they can. */
export function signUpRefusal({ plan, seats, taken, unavailable, otherServices }: SignUpContext, now = new Date()): string | null {
  if (plan.start <= now) return 'Ce culte a déjà commencé.'
  if (unavailable) return 'Vous avez indiqué être indisponible ce jour-là.'
  if (otherServices.some((s) => overlaps(plan, s))) return 'Vous êtes déjà en service à cet horaire.'
  if (taken >= seats) return 'Ce poste est complet.'
  return null
}
