import type { Prisma, PrismaClient } from '../generated/prisma/client'

type Tx = Prisma.TransactionClient

/**
 * Reads everything as it was at one instant. For a read that uses what its rows point to (the plan of an assignment):
 * Prisma reads the rows, then what they point to, which may be deleted in between; it then gives null, whatever its types say.
 * Only to read: a write must see what others have just saved, hence no snapshot, and expect that null (`a.plan?.date`).
 */
export const snapshot = <T>(prisma: PrismaClient, read: (tx: Tx) => Promise<T>): Promise<T> => prisma.$transaction(read, { isolationLevel: 'RepeatableRead' })
