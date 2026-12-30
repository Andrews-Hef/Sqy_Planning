import { NotFoundException } from '@nestjs/common'

/**
 * Wrap a Prisma `update` that includes relations: it reads the row again after writing it, and
 * answers null (whatever its type says) when someone deletes the row in between.
 */
export function updated<T>(row: T | null): T {
  if (!row) throw new NotFoundException('Élément introuvable.')
  return row
}
