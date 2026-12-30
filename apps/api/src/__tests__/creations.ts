import type { Creation } from '../generated/prisma/client'

type Claim = Omit<Creation, 'createdAt'>

/** In-memory `prisma.creation`, for the fakes given to createOnce. */
export function creationTable() {
  const rows = new Map<string, Claim>()
  return {
    createMany: async ({ data: [claim] }: { data: Claim[] }) => {
      if (rows.has(claim.id)) return { count: 0 }
      rows.set(claim.id, claim)
      return { count: 1 }
    },
    findUnique: async ({ where }: { where: { id: string } }) => rows.get(where.id) ?? null,
    deleteMany: async () => ({ count: 0 }),
  }
}
