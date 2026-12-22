/**
 * Demandes faites par un membre et relues par un admin (annonces, événements) :
 * droits, retrait et refus sont les mêmes partout.
 */
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common'
import type { AuthUser } from '@rassemble/shared'
import { Transform } from 'class-transformer'
import { IsOptional, IsString, MaxLength } from 'class-validator'
import { isAdmin } from '../auth/decorators'

export const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value)
/** Validation message for a text over its limit. */
export const tooLong = ({ constraints }: { constraints: unknown[] }) => `Texte trop long (${constraints[0]} caractères au plus).`

export const REASON_MAX = 500

export class RefusalDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(REASON_MAX, { message: tooLong }) reason?: string
}

/** Columns written by a review: refusing needs a reason, accepting clears it. */
export function reviewColumns(status: 'accepted' | 'rejected', reason = '') {
  if (status === 'rejected' && !reason) throw new BadRequestException('Indiquez le motif du refus.')
  return { status, rejectionReason: status === 'rejected' ? reason : '', reviewedAt: new Date() }
}

/** Refuses a member acting on someone else's request, or on one already reviewed. */
export function checkOwnPending(user: AuthUser, request: { authorId: string | null; status: string }, verb: string) {
  if (request.authorId !== user.personId) throw new ForbiddenException('Vous ne pouvez agir que sur vos propres demandes.')
  if (request.status !== 'pending') throw new ConflictException(`Cette demande a déjà été traitée : elle ne peut plus être ${verb}.`)
}

/** Condition of a write: any request for an admin; for a member, theirs and only if it is still pending. */
export const writableWhere = (user: AuthUser, id: string) => ({ id, ...(!isAdmin(user) && { authorId: user.personId, status: 'pending' as const }) })

/** The part of a Prisma table used to remove a request. */
interface RequestTable {
  findUnique(args: { where: { id: string } }): PromiseLike<{ authorId: string | null; status: string } | null>
  deleteMany(args: { where: ReturnType<typeof writableWhere> }): PromiseLike<{ count: number }>
}

/** Admins remove any request. Members withdraw their own while it is still pending. */
export async function removeRequest(table: RequestTable, user: AuthUser, id: string, notFound: string) {
  const current = await table.findUnique({ where: { id } })
  if (!current) throw new NotFoundException(notFound)
  if (!isAdmin(user)) checkOwnPending(user, current, 'retirée')
  const { count } = await table.deleteMany({ where: writableWhere(user, id) })
  if (!count) throw new ConflictException('Cette demande vient d’être traitée : elle ne peut plus être retirée.')
}
