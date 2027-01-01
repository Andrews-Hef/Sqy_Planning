import type { AuthUser } from '@rassemble/shared'
import type { Prisma } from '../generated/prisma/client'

/** What someone with the right reads: never the notes about themselves. */
export const notesWhere = (user: AuthUser): Prisma.PastoralNoteWhereInput => ({ personId: { not: user.personId } })

export const NOTES_ORDER = [{ createdAt: 'desc' }, { id: 'asc' }] satisfies Prisma.PastoralNoteOrderByWithRelationInput[]
