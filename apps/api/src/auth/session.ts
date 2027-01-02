import type { JwtService } from '@nestjs/jwt'
import type { AuthUser, Permission } from '@rassemble/shared'
import { isPermission } from '../access-roles/rules'
import type { User } from '../generated/prisma/client'
import type { PrismaService } from '../prisma/prisma.service'

/** Content of access and refresh tokens. `ver` must match User.tokenVersion. */
export interface TokenPayload {
  sub: string
  ver: number
}

/** The session of the person themself. A « Voir comme » token holds none (view-as.ts). */
export async function readSession(jwt: JwtService, token: string, secret?: string): Promise<TokenPayload> {
  const payload = await jwt.verifyAsync<TokenPayload>(token, { secret })
  if (!payload.sub) throw new Error('Pas de session dans ce jeton')
  return payload
}

/** Rights and token version must be read from the same database snapshot. */
export const SESSION_SELECT = {
  id: true, email: true, role: true, personId: true, tokenVersion: true, seesDonations: true, seesPastoral: true,
  accessRoles: { select: { permissions: true } },
} as const

export const findSessionUser = (prisma: PrismaService, id: string) => prisma.$transaction(
  (tx) => tx.user.findUnique({ where: { id }, select: SESSION_SELECT }),
  { isolationLevel: 'RepeatableRead' },
)

export type SessionUser = NonNullable<Awaited<ReturnType<typeof findSessionUser>>>

export function toAuthUser(user: Pick<User, 'id' | 'email' | 'role' | 'personId'> & { seesDonations?: boolean; seesPastoral?: boolean; accessRoles?: { permissions: string[] }[] }): AuthUser {
  const delegated = user.role === 'member' ? [...new Set(user.accessRoles?.flatMap((role) => role.permissions))].filter(isPermission) : []
  const permissions: Permission[] = [...delegated, ...(user.seesDonations ? (['giving'] as const) : []), ...(user.seesPastoral ? (['pastoral'] as const) : [])].sort()
  return {
    id: user.id, email: user.email, role: user.role, personId: user.personId,
    ...(permissions.length && { permissions }),
  }
}
