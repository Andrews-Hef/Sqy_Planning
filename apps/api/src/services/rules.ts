import type { AuthUser } from '@rassemble/shared'
import { overlaps, type Slot } from '../calendar/rules'
import type { Prisma } from '../generated/prisma/client'

/** Songs a user may load: all of them for admins, those of the plans they are scheduled on for a member. */
export const songsWhere = (user: AuthUser): Prisma.SongWhereInput =>
  user.role === 'admin' ? {} : { planItems: { some: { plan: { assignments: { some: { personId: user.personId } } } } } }

const DAY_MS = 24 * 3_600_000

/**
 * Plans a user may load: all of them for admins. Members get those to come, those of the last day, which
 * the portal still shows once started, and every one where they are scheduled, even if they declined.
 */
export const plansWhere = (user: AuthUser, now = new Date()): Prisma.PlanWhereInput =>
  user.role === 'admin' ? {} : { OR: [{ date: { gte: new Date(now.getTime() - DAY_MS) } }, { assignments: { some: { personId: user.personId } } }] }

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
  if (plan.start <= now) return 'Cette célébration a déjà commencé.'
  if (unavailable) return 'Vous avez indiqué être indisponible ce jour-là.'
  if (otherServices.some((s) => overlaps(plan, s))) return 'Vous êtes déjà en service à cet horaire.'
  if (taken >= seats) return 'Ce poste est complet.'
  return null
}
