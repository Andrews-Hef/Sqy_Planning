import { Prisma } from '../generated/prisma/client'

/**
 * What the log may keep of an error. When Prisma refuses a query, its message repeats everything the query
 * was to write (names, notes…): only the reason, its last paragraph, and the place in the code are kept.
 */
export function logSafe(err: unknown): unknown {
  if (!(err instanceof Prisma.PrismaClientValidationError)) return err
  const frames = err.stack?.split('\n').filter((line) => /^\s+at /.test(line)) ?? []
  return [`${err.name} : ${err.message.trim().split(/\n\s*\n/).at(-1)}`, ...frames].join('\n')
}
