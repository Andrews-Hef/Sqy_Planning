import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { JwtService } from '@nestjs/jwt'
import type { AuthUser, Permission, Role } from '@rassemble/shared'
import { isPermission } from '../access-roles/rules'
import type { User } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { can, DELEGATIONS, IS_PUBLIC, isPersonal, PERSONAL, ROLES } from './decorators'

/** Content of access and refresh tokens. `ver` must match User.tokenVersion. */
export interface TokenPayload {
  sub: string
  ver: number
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

export function toAuthUser(user: Pick<User, 'id' | 'email' | 'role' | 'personId'> & { seesDonations?: boolean; seesPastoral?: boolean; accessRoles?: { permissions: string[] }[] }): AuthUser {
  const delegated = user.role === 'member' ? [...new Set(user.accessRoles?.flatMap((role) => role.permissions))].filter(isPermission) : []
  const permissions: Permission[] = [...delegated, ...(user.seesDonations ? (['giving'] as const) : []), ...(user.seesPastoral ? (['pastoral'] as const) : [])].sort()
  return {
    id: user.id, email: user.email, role: user.role, personId: user.personId,
    ...(permissions.length && { permissions }),
  }
}

/**
 * Global guard: every route needs a valid access token unless marked @Public().
 * The user is reloaded on each request, so a role change, a removed access or a
 * password change (tokenVersion bump) takes effect immediately.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()])
    if (isPublic) return true

    const req = ctx.switchToHttp().getRequest()
    const [scheme, token] = (req.headers.authorization ?? '').split(' ')
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException('Authentification requise')

    let payload: TokenPayload
    try {
      payload = await this.jwt.verifyAsync<TokenPayload>(token, { secret: process.env.JWT_ACCESS_SECRET })
    } catch {
      throw new UnauthorizedException('Session expirée')
    }
    const user = await findSessionUser(this.prisma, payload.sub)
    if (!user || user.tokenVersion !== payload.ver) throw new UnauthorizedException('Session expirée')
    req.user = toAuthUser(user)
    return true
  }
}

/** Global guard: enforces @Roles(...) when present. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext) {
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, [ctx.getHandler(), ctx.getClass()])
    if (!roles?.length) return true
    const user: AuthUser | undefined = ctx.switchToHttp().getRequest().user
    const grants = this.reflector.getAllAndOverride<Permission[]>(DELEGATIONS, [ctx.getHandler(), ctx.getClass()])
    const personal = grants?.find(isPersonal)
    if (personal) {
      if (user && can(user, personal)) return true
      throw new ForbiddenException(`Accès réservé aux personnes qui ont le droit « ${PERSONAL[personal]} »`)
    }
    if (user && roles.includes(user.role)) return true
    if (user && roles.includes('admin') && grants?.some((grant) => can(user, grant))) return true
    throw new ForbiddenException('Accès réservé aux administrateurs')
  }
}
