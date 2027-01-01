/** Ce qui est confié à un admin (tâches, automatisations, suivis d'un parcours) : par son compte, tant qu'il est admin. */
import { BadRequestException } from '@nestjs/common'
import type { Prisma } from '../generated/prisma/client'
import { lockAssigned } from './locks'

type Tx = Prisma.TransactionClient

/** Holds the account until the end of the transaction: it cannot lose its role between the check and the write. */
export async function checkAssignee(tx: Tx, id: string | null | undefined, refusal: string) {
  if (!id) return
  const admins = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "users" WHERE "id" = ${id} AND "role" = 'admin' FOR SHARE`
  if (!admins.length) throw new BadRequestException(refusal)
}

/** The account is removed, or no longer an admin's: what was given to it stays, without anyone in charge. */
export async function releaseAssigned(tx: Tx, accountId: string) {
  await lockAssigned(tx, accountId)
  await tx.task.updateMany({ where: { assigneeId: accountId }, data: { assigneeId: null } })
  await tx.automation.updateMany({ where: { assigneeId: accountId }, data: { assigneeId: null } })
  await tx.pathwayFollowUp.updateMany({ where: { assigneeId: accountId }, data: { assigneeId: null } })
}
