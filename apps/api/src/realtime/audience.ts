import { SetMetadata } from '@nestjs/common'
import type { Allocation, GroupMessage, PastoralNote, Permission } from '@rassemble/shared'
import type { Prisma } from '../generated/prisma/client'

export const AUDIENCE = 'realtimeAudience'

/** The accounts that receive something else from the API after this write, given its answer. */
export type Audience<T = unknown> = (result: T) => Prisma.UserWhereInput

/**
 * Tells only these accounts that something changed. Without it, everyone is told: a reload too many costs
 * less than a screen left out of date. Use it only when the reading side (/bootstrap, /history…) gives the
 * written row to nobody else, and change both together.
 */
export const Concerns = <T>(audience: Audience<T>) => SetMetadata(AUDIENCE, audience)

const concerned = new WeakMap<object, string[]>()

/** For an answer that must not name the accounts it concerns: kept aside, for `namedAudience`. Return this very object. */
export function concerning<T extends object>(result: T, accountIds: string[]): T {
  concerned.set(result, accountIds)
  return result
}

/** The accounts given to `concerning`; everyone if it was forgotten. */
export const namedAudience: Audience<object> = (result) => {
  const ids = concerned.get(result)
  return ids ? { id: { in: ids } } : {}
}

/** Same accounts as `can(user, permission)`. */
const holds = (permission: Permission): Prisma.UserWhereInput[] => [{ role: 'admin' }, { accessRoles: { some: { permissions: { has: permission } } } }]

/** Those who have full access. */
export const adminAudience: Audience = () => ({ role: 'admin' })

/** Those who manage attendance. Nobody receives their own check-ins: they are only read with GET /history. */
export const checkInAudience: Audience = () => ({ OR: holds('attendance') })

/** The members of the group, and the admins, who see every discussion and its number of messages. */
export const messageAudience: Audience<Pick<GroupMessage, 'groupId'>> = ({ groupId }) => ({ OR: [{ role: 'admin' }, { person: { memberships: { some: { groupId } } } }] })

/** Those given the right, but not about themselves. A deletion answers nothing: everyone with the right is told. */
export const pastoralAudience: Audience<Pick<PastoralNote, 'personId'> | undefined> = (note) => ({ seesPastoral: true, ...(note && { personId: { not: note.personId } }) })

/** Those who read every sign-up of the event, and those signed up to it, who may see their own place. */
export const allocationAudience: Audience<Pick<Allocation, 'eventId'>> = ({ eventId }) => ({ OR: [...holds('events'), ...holds('attendance'), { person: { registrations: { some: { eventId } } } }] })
