import { SetMetadata } from '@nestjs/common'
import type { CheckIn, GroupMessage, Permission } from '@rassemble/shared'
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

/** Same accounts as `can(user, permission)`. */
const holds = (permission: Permission): Prisma.UserWhereInput[] => [{ role: 'admin' }, { accessRoles: { some: { permissions: { has: permission } } } }]

/** Those who manage attendance, and the person who arrived. */
export const checkInAudience: Audience<Pick<CheckIn, 'personId'>> = ({ personId }) => ({ OR: [...holds('attendance'), { personId }] })

/** The members of the group, and the admins, who see every discussion and its number of messages. */
export const messageAudience: Audience<Pick<GroupMessage, 'groupId'>> = ({ groupId }) => ({ OR: [{ role: 'admin' }, { person: { memberships: { some: { groupId } } } }] })
