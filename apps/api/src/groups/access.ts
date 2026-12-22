import { ForbiddenException, NotFoundException } from '@nestjs/common'
import type { AuthUser, Group } from '@rassemble/shared'
import { GROUP_INCLUDE, toGroup } from '../common/mappers'
import type { Prisma } from '../generated/prisma/client'
import { canManageGroup, canSeeGroup } from './rules'

/** Same 404 for an unknown id and for a confidential group the user must not know about. */
export async function findVisibleGroup(db: Pick<Prisma.TransactionClient, 'group'>, user: AuthUser, id: string): Promise<Group> {
  const row = await db.group.findUnique({ where: { id }, include: GROUP_INCLUDE })
  const group = row && toGroup(row)
  if (!group || !canSeeGroup(user, group)) throw new NotFoundException('Groupe introuvable')
  return group
}

/** Same, and holds the group until the end of the transaction: writes on one group happen in turn. */
export async function lockVisibleGroup(tx: Prisma.TransactionClient, user: AuthUser, id: string): Promise<Group> {
  await tx.$queryRaw`SELECT "id" FROM "groups" WHERE "id" = ${id} FOR UPDATE`
  return findVisibleGroup(tx, user, id)
}

/** Call it after findVisibleGroup: a 403 tells that the group exists. */
export function checkGroupManager(user: AuthUser, group: Group) {
  if (!canManageGroup(user, group)) throw new ForbiddenException('Action réservée au responsable du groupe et aux administrateurs')
}
