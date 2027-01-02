import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { JwtService } from '@nestjs/jwt'
import type { AuthUser, Permission, Role } from '@rassemble/shared'
import { PrismaService } from '../prisma/prisma.service'
import { can, DELEGATIONS, IS_PUBLIC, isPersonal, PERSONAL, ROLES } from './decorators'
import { findSessionUser, toAuthUser, type TokenPayload } from './session'
import { checkViewAs, isViewAs, viewedUser, VISIBLE_AS, type ViewAsPayload } from './view-as'

/**
 * Global guard: every route needs a valid access token unless marked @Public().
 * The user is reloaded on each request, so a role change, a removed access or a
 * password change (tokenVersion bump) takes effect immediately.
 * In « Voir comme » (view-as.ts), both accounts are reloaded and only the reads marked @VisibleAs() answer.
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

    let payload: TokenPayload | ViewAsPayload
    try {
      payload = await this.jwt.verifyAsync<TokenPayload | ViewAsPayload>(token, { secret: process.env.JWT_ACCESS_SECRET })
    } catch {
      throw new UnauthorizedException('Session expirée')
    }
    if (isViewAs(payload)) {
      req.user = viewedUser(payload, await findSessionUser(this.prisma, payload.viewed), await findSessionUser(this.prisma, payload.by))
      checkViewAs(req.method, this.reflector.get<boolean>(VISIBLE_AS, ctx.getHandler()))
      ctx.switchToHttp().getResponse().setHeader('cache-control', 'no-store')
      return true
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
